'use strict';

const { EventEmitter } = require('events');
const { ALARMS, HISTORY_FIELDS, MODBUS, decodeRaw } = require('./tags');
const { Simulator } = require('./simulator');
const { PlcClient } = require('./plcClient');

/**
 * Multi-machine fleet poller for the IMM-01…IMM-NN DVP-10SX single-wire setup.
 *
 * Each machine n (1..machineCount) is one Delta DVP-10SX on the same Modbus bus:
 *   - slave address n (PLC program variant n: D1121 = n, D2000 = n)
 *   - same D2000–D2009 register block + X0 input.
 *
 * Serial mode shares ONE RS-485 port and polls slaves 1..N round-robin.
 * TCP mode shares one Modbus TCP gateway connection and uses unit IDs 1..N.
 * Simulator mode runs one independent X0-only simulator per machine.
 */

const HISTORY_WINDOW_MS = 15 * 60 * 1000;
const PLC_RETRY_MS = 2500;
const MAX_MACHINES = 32;
const SERIAL_FRAME_GAP_MS = 12;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
function num(v) {
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}
function severityRank(alarm) {
  return alarm.severity === 'critical' ? 0 : 1;
}
function errorText(err) {
  return err && err.message ? err.message : String(err);
}
function pad2(n) {
  return String(n).padStart(2, '0');
}
function machineName(id) {
  return `IMM-${pad2(id)}`;
}

/** Machine n pulse input: octal X0, X1 … X7, X10 … (machine 1 -> X0, 2 -> X1, …). */
function machineInput(id) {
  return 'X' + (id - 1).toString(8);
}

/** Machine list derived from settings.machineCount (default 15). */
function buildMachineList(settings) {
  const raw = Number(settings && settings.machineCount);
  const count = Number.isInteger(raw) ? Math.min(MAX_MACHINES, Math.max(1, raw)) : 15;
  const list = [];
  for (let id = 1; id <= count; id++) {
    list.push({
      id,
      name: machineName(id),
      slaveId: id,
      input: machineInput(id),
      inputIndex: id - 1,
      enabled: true,
    });
  }
  return list;
}

/**
 * Deterministic simulation conditions so the fleet overview shows a realistic
 * mix: IMM-06 Idle (no pulse yet), IMM-09 and IMM-14 stopped/Stalled (no X0
 * pulses -> pulse-stall alarm), the rest staggered across the molding cycle
 * with slow cycles spread over different cycle numbers.
 */
function slowOffsetFor(id) {
  // Machines 09 and 14 start stalled inside their slow 5th cycle (offset 0);
  // the others spread slow cycles across 4 different cycle numbers.
  if (id === 9 || id === 14) return 0;
  return ((id - 1) % 4) + 1;
}

function simOptionsForMachine(id) {
  if (id === 6) {
    return { machineId: id, totalParts: 0, lastCycleCs: 0, pulseSeen: 0, slowOffset: slowOffsetFor(id) };
  }
  const base = {
    machineId: id,
    totalParts: 12845 + (id - 1) * 137,
    lastCycleCs: 1375,
    pulseSeen: 1,
    slowOffset: slowOffsetFor(id),
  };
  if (id === 9 || id === 14) {
    // Stopped machine: no X0 pulses -> Stalled with the 20 s pulse-stall alarm.
    return { ...base, completedCycles: 4, cycleElapsedS: id === 14 ? 20.9 : 20.6, noPulses: true };
  }
  return { ...base, cycleElapsedS: ((id - 1) * 0.85) % 13.75 };
}

/** Plant-level rollup over the per-machine snapshots. */
function summarize(machines) {
  const out = {
    total: machines.length,
    online: 0,
    offline: 0,
    producing: 0,
    idle: 0,
    stalled: 0,
    unknown: 0,
    totalParts: 0,
    throughput: 0,
    avgCycleTime: 0,
    activeAlarms: 0,
  };
  let cycleSum = 0;
  let cycleCount = 0;

  for (const m of machines) {
    const v = m.values || {};
    if (typeof v.totalParts === 'number' && Number.isFinite(v.totalParts)) out.totalParts += v.totalParts;
    out.activeAlarms += m.alarms && Array.isArray(m.alarms.active) ? m.alarms.active.length : 0;
    if (!m.connected) {
      out.offline += 1;
      continue;
    }
    out.online += 1;
    const st = v.machineState;
    if (st === 2) out.producing += 1;
    else if (st === 0) out.idle += 1;
    else if (st === 7) out.stalled += 1;
    else out.unknown += 1;

    const tp = m.kpis && Number.isFinite(m.kpis.throughput) ? m.kpis.throughput : 0;
    out.throughput += tp;
    const avg = m.kpis && Number.isFinite(m.kpis.avgCycleTime) ? m.kpis.avgCycleTime : 0;
    if (avg > 0) {
      cycleSum += avg;
      cycleCount += 1;
    }
  }
  out.avgCycleTime = cycleCount ? cycleSum / cycleCount : 0;
  return out;
}

/** Per-machine derived state: rolling cycles, alarms, history and snapshot. */
class MachineTracker {
  constructor({ id, name, slaveId, input, inputIndex, pollMs = 500 }) {
    this.id = id;
    this.name = name;
    this.slaveId = slaveId;
    this.input = input || machineInput(id);
    this.inputIndex = Number.isInteger(inputIndex) ? inputIndex : id - 1;
    this.maxHistory = Math.round(HISTORY_WINDOW_MS / Math.max(200, pollMs)) + 60;

    this.history = [];
    this.lastValues = {};
    this.prevParts = null;
    this.recentCycles = [];
    this.activeAlarms = new Map();
    this.alarmHistory = [];
    this.connected = false;
    this.error = null;
    this.lastSeenTs = null;
    this.lastSnapshot = null;
  }

  /**
   * Process one poll result. raw = { registers, inputs } when the machine
   * answered; otherwise raw is null and { connected: false, error } marks it
   * offline while keeping the last known values as stale.
   */
  process(raw, { ts = Date.now(), connected = true, error = null } = {}) {
    if (connected && raw) {
      const values = decodeRaw(raw);
      this.connected = true;
      this.error = null;
      this.lastSeenTs = ts;
      this.lastValues = values;

      this._trackProduction(values);
      const avgCycleTime = this.recentCycles.length
        ? this.recentCycles.reduce((a, b) => a + b, 0) / this.recentCycles.length
        : num(values.lastCycleTime);
      values.avgCycleTime = avgCycleTime;
      values.throughput = avgCycleTime > 0 ? 3600 / avgCycleTime : 0;

      if (typeof values.alarmWord === 'number') this._updateAlarms(values.alarmWord, ts);
      this._pushHistory(ts, values);
    } else {
      this.connected = false;
      if (error) this.error = error;
    }

    this.lastSnapshot = this.snapshot(ts);
    return this.lastSnapshot;
  }

  _trackProduction(values) {
    const total = values.totalParts;
    if (typeof total !== 'number' || !Number.isFinite(total)) return;
    if (this.prevParts !== null) {
      if (total > this.prevParts) {
        const cyc = values.lastCycleTime;
        if (typeof cyc === 'number' && Number.isFinite(cyc) && cyc > 0) {
          this.recentCycles.push(cyc);
          if (this.recentCycles.length > 20) this.recentCycles.shift();
        }
      } else if (total < this.prevParts) {
        this.recentCycles = [];
      }
    }
    this.prevParts = total;
  }

  _updateAlarms(word, ts) {
    for (const def of ALARMS) {
      const on = ((word >> def.bit) & 1) === 1;
      const existing = this.activeAlarms.get(def.code);
      if (on && !existing) {
        this.activeAlarms.set(def.code, {
          code: def.code,
          label: def.label,
          severity: def.severity,
          bit: def.bit,
          since: ts,
        });
      } else if (!on && existing) {
        this.activeAlarms.delete(def.code);
        this.alarmHistory.unshift({ ...existing, clearedAt: ts });
        if (this.alarmHistory.length > 40) this.alarmHistory.length = 40;
      }
    }
  }

  _pushHistory(ts, values) {
    const sample = { t: ts };
    for (const f of HISTORY_FIELDS) {
      const v = values[f];
      sample[f] = typeof v === 'number' && Number.isFinite(v) ? v : null;
    }
    this.history.push(sample);
    if (this.history.length > this.maxHistory) {
      this.history.splice(0, this.history.length - this.maxHistory);
    }
  }

  getHistory(maxPoints = 1900) {
    const h = this.history;
    if (h.length <= maxPoints) return h.slice();
    const step = h.length / maxPoints;
    const out = [];
    for (let i = 0; i < maxPoints; i++) {
      out.push(h[Math.min(h.length - 1, Math.floor(i * step))]);
    }
    out.push(h[h.length - 1]);
    return out;
  }

  snapshot(ts = Date.now()) {
    const values = this.lastValues || {};
    const totalParts = num(values.totalParts);
    const avgCycleTime = num(values.avgCycleTime);
    return {
      id: this.id,
      name: this.name,
      slaveId: this.slaveId,
      input: this.input,
      inputIndex: this.inputIndex,
      ts,
      lastSeenTs: this.lastSeenTs,
      connected: !!this.connected,
      error: this.error,
      values,
      kpis: {
        avgCycleTime,
        throughput: num(values.throughput),
        cyclesTracked: this.recentCycles.length,
        totalParts,
      },
      alarms: {
        active: [...this.activeAlarms.values()].sort(
          (a, b) => severityRank(a) - severityRank(b) || a.since - b.since
        ),
        history: this.alarmHistory.slice(0, 30),
      },
    };
  }
}

class FleetPoller extends EventEmitter {
  constructor(settings) {
    super();
    this.settings = { ...settings };
    this.running = false;
    this.gen = 0;
    this.trackers = new Map();
    this.simulators = new Map();
    this.client = null;
    this.lastError = null;
    this.lastSnapshot = null;
  }

  _machines() {
    return buildMachineList(this.settings);
  }

  start() {
    if (this.running) return;
    this.running = true;
    this._launch();
  }

  async stop() {
    this.running = false;
    this.gen += 1;
    this._stopSims();
    await this._dropClient();
  }

  updateSettings(partial) {
    this.settings = { ...this.settings, ...partial };
    this._launch();
  }

  getSnapshot() {
    return this.lastSnapshot;
  }

  getHistory(machineId, maxPoints = 1900) {
    const tracker = this.trackers.get(Number(machineId));
    return tracker ? tracker.getHistory(maxPoints) : null;
  }

  _stopSims() {
    for (const sim of this.simulators.values()) sim.stop();
    this.simulators = new Map();
  }

  _dropClient() {
    const client = this.client;
    this.client = null;
    if (!client) return Promise.resolve();
    return client.drop().catch(() => {});
  }

  async _launch() {
    const gen = ++this.gen;
    this._stopSims();
    await this._dropClient();
    if (!this.running || gen !== this.gen) return;

    this.lastError = null;
    this.lastSnapshot = null;
    this.trackers = new Map();
    for (const m of this._machines()) {
      this.trackers.set(m.id, new MachineTracker({ ...m, pollMs: this.settings.pollMs }));
    }

    if (this.settings.mode === 'sim') this._runSim(gen);
    else this._runPlc(gen);
  }

  async _runSim(gen) {
    const machines = this._machines();
    const sims = new Map();
    for (const m of machines) {
      const sim = new Simulator(simOptionsForMachine(m.id));
      sim.start();
      sims.set(m.id, sim);
    }
    this.simulators = sims;
    this.lastError = null;

    while (this.running && gen === this.gen) {
      const ts = Date.now();
      for (const [id, sim] of sims) {
        const tracker = this.trackers.get(id);
        if (tracker) tracker.process(sim.read(), { ts, connected: true });
      }
      this._emitFleet(ts);
      await sleep(this.settings.pollMs);
    }
  }

  _sourceLabel() {
    const s = this.settings;
    const n = this._machines().length;
    if (s.transport === 'tcp') return `${s.host}:${s.port} (Modbus TCP, slaves 1–${n})`;
    return `${s.serialPort} ${s.baud} ${s.dataBits}${s.parity[0].toUpperCase()}${s.stopBits} (Modbus RTU, slaves 1–${n})`;
  }

  async _runPlc(gen) {
    const machines = this._machines();
    const s = this.settings;

    while (this.running && gen === this.gen) {
      let client = null;
      try {
        // First snapshot while opening the port: shows "connecting…".
        if (!this.lastSnapshot) this._emitFleet(Date.now());

        client = new PlcClient({ ...s, readTimeoutMs: s.readTimeoutMs || 500 });
        await client.open();
        if (!this.running || gen !== this.gen) {
          await client.drop();
          return;
        }
        this.client = client;
        console.log(`[plc] transport open: ${this._sourceLabel()}`);

        let failRounds = 0;
        while (this.running && gen === this.gen) {
          const roundStart = Date.now();
          let online = 0;
          let lastRoundError = null;
          let sentFrame = false;

          for (const m of machines) {
            if (!this.running || gen !== this.gen) break;
            if (sentFrame && s.transport !== 'tcp') await sleep(SERIAL_FRAME_GAP_MS);
            sentFrame = true;

            const tracker = this.trackers.get(m.id);
            try {
              const raw = await client.read(m.slaveId, MODBUS.discreteInputs.start + m.inputIndex);
              if (gen !== this.gen) break;
              tracker.process(raw, { ts: Date.now(), connected: true });
              online += 1;
            } catch (err) {
              if (gen !== this.gen) break;
              const msg = errorText(err);
              tracker.process(null, { ts: Date.now(), connected: false, error: msg });
              lastRoundError = msg;
              // Transport closed underneath us -> reconnect with a fresh client.
              if (!client.connected || !client.link) throw err;
            }
          }
          if (gen !== this.gen) break;

          this.lastError = online > 0 ? null : lastRoundError;
          failRounds = online > 0 ? 0 : failRounds + 1;
          this._emitFleet(Date.now());
          if (failRounds >= 3) throw new Error(lastRoundError || 'No PLC responding on the bus');

          const elapsed = Date.now() - roundStart;
          await sleep(Math.max(0, s.pollMs - elapsed));
        }
      } catch (err) {
        if (gen !== this.gen) break;
        this.lastError = errorText(err);
        console.warn('[plc] transport error:', this.lastError);
        const ts = Date.now();
        for (const tracker of this.trackers.values()) {
          if (tracker.connected || !tracker.error) {
            tracker.process(null, { ts, connected: false, error: this.lastError });
          }
        }
        this._emitFleet(ts);
      } finally {
        if (this.client === client) this.client = null;
        if (client) {
          try {
            await client.drop();
          } catch (_) {
            /* ignore */
          }
        }
      }

      if (this.running && gen === this.gen) await sleep(PLC_RETRY_MS);
    }
  }

  _emitFleet(ts = Date.now()) {
    const snapshot = this._buildFleetSnapshot(ts);
    this.lastSnapshot = snapshot;
    this.emit('snapshot', snapshot);
  }

  _buildFleetSnapshot(ts) {
    const s = this.settings;
    const machines = this._machines().map((m) => this.trackers.get(m.id).snapshot(ts));
    const summary = summarize(machines);
    return {
      type: 'fleet',
      ts,
      mode: s.mode,
      pollMs: s.pollMs,
      source: {
        transport: s.transport,
        serialPort: s.serialPort,
        baud: s.baud,
        dataBits: s.dataBits,
        parity: s.parity,
        stopBits: s.stopBits,
        host: s.host,
        port: s.port,
        machineCount: machines.length,
        readTimeoutMs: s.readTimeoutMs,
      },
      connected: summary.online > 0,
      online: summary.online,
      total: summary.total,
      error: this.lastError || null,
      machines,
      summary,
    };
  }
}

module.exports = {
  FleetPoller,
  MachineTracker,
  buildMachineList,
  summarize,
  simOptionsForMachine,
  machineName,
  MAX_MACHINES,
};
