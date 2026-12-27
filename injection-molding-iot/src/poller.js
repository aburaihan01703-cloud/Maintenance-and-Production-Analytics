'use strict';

const { EventEmitter } = require('events');
const { ALARMS, HISTORY_FIELDS, decodeRaw } = require('./tags');
const { Simulator } = require('./simulator');
const { PlcClient } = require('./plcClient');

const HISTORY_WINDOW_MS = 15 * 60 * 1000;
const PLC_RETRY_MS = 2500;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
function num(v) {
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}
function severityRank(alarm) {
  return alarm.severity === 'critical' ? 0 : 1;
}

/**
 * Owns the data source (simulator or Delta DVP-10SX over Modbus), polls it,
 * keeps rolling history + alarm log, and emits a "snapshot" event per poll.
 */
class Poller extends EventEmitter {
  constructor(settings) {
    super();
    this.settings = { ...settings };
    this.running = false;
    this.gen = 0;

    this.connected = false;
    this.lastError = null;

    this.history = [];
    this.maxHistory = this._maxHistory();

    this.lastValues = {};
    this.lastBadTags = [];
    this.prevShot = null;
    this.recentCycles = [];
    this.activeAlarms = new Map();
    this.alarmHistory = [];
    this.lastSnapshot = null;

    this.sim = null;
    this.client = null;
  }

  _maxHistory() {
    return Math.round(HISTORY_WINDOW_MS / this.settings.pollMs) + 60;
  }

  start() {
    if (this.running) return;
    this.running = true;
    this._launch();
  }

  async stop() {
    this.running = false;
    this.gen += 1;
    if (this.sim) {
      this.sim.stop();
      this.sim = null;
    }
    await this._dropClient();
  }

  updateSettings(partial) {
    this.settings = { ...this.settings, ...partial };
    this._launch();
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

  getSnapshot() {
    return this.lastSnapshot;
  }

  _dropClient() {
    const client = this.client;
    this.client = null;
    if (!client) return Promise.resolve();
    return client.drop().catch(() => {});
  }

  async _launch() {
    const gen = ++this.gen;

    // Stop whatever source is currently running.
    if (this.sim) {
      this.sim.stop();
      this.sim = null;
    }
    await this._dropClient();
    if (!this.running || gen !== this.gen) return;

    // Reset derived state for the new source.
    this.connected = false;
    this.lastError = null;
    this.history = [];
    this.maxHistory = this._maxHistory();
    this.lastValues = {};
    this.lastBadTags = [];
    this.prevShot = null;
    this.recentCycles = [];
    this.activeAlarms.clear();
    this.alarmHistory = [];
    this.lastSnapshot = null;

    if (this.settings.mode === 'sim') {
      this._runSim(gen);
    } else {
      this._runPlc(gen);
    }
  }

  async _runSim(gen) {
    const sim = new Simulator();
    this.sim = sim;
    sim.start();
    this.connected = true;
    this.lastError = null;

    while (this.running && gen === this.gen) {
      if (gen !== this.gen) break;
      this._process(sim.read(), []);
      await sleep(this.settings.pollMs);
    }
  }

  _sourceLabel() {
    const s = this.settings;
    if (s.transport === 'tcp') return `${s.host}:${s.port} (Modbus TCP, slave ${s.slaveId})`;
    return `${s.serialPort} ${s.baud} ${s.dataBits}${s.parity[0].toUpperCase()}${s.stopBits} (Modbus RTU, slave ${s.slaveId})`;
  }

  async _runPlc(gen) {
    const label = this._sourceLabel();

    while (this.running && gen === this.gen) {
      let client = null;
      try {
        // Show "connecting / offline" state while we try to reach the PLC.
        this.connected = false;
        this._emitConnectionState();

        client = new PlcClient(this.settings);
        await client.connect();
        if (!this.running || gen !== this.gen) {
          await client.drop();
          return;
        }

        this.client = client;
        this.connected = true;
        this.lastError = null;
        console.log(`[plc] connected: ${label}`);

        while (this.running && gen === this.gen) {
          const t0 = Date.now();
          const raw = await client.read();
          if (gen !== this.gen) break;

          this.connected = true;
          this.lastError = null;
          this._process(raw, []);

          await sleep(Math.max(0, this.settings.pollMs - (Date.now() - t0)));
        }
      } catch (err) {
        if (gen !== this.gen) break;
        const wasConnected = this.connected;
        this.connected = false;
        this.lastError = err && err.message ? err.message : String(err);
        if (wasConnected) console.warn('[plc] connection lost:', this.lastError);
        else console.warn('[plc] connect failed:', this.lastError);
        this._emitConnectionState();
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

  _process(raw, badTags) {
    const ts = Date.now();
    const values = decodeRaw(raw);
    this.lastValues = values;
    this.lastBadTags = Array.isArray(badTags) ? badTags : [];

    if (this.connected) {
      this._trackProduction(values);

      const avgCycleTime = this.recentCycles.length
        ? this.recentCycles.reduce((a, b) => a + b, 0) / this.recentCycles.length
        : num(values.lastCycleTime);
      values.avgCycleTime = avgCycleTime;
      values.throughput = avgCycleTime > 0 ? 3600 / avgCycleTime : 0;

      if (typeof values.alarmWord === 'number') this._updateAlarms(values.alarmWord, ts);
      this._pushHistory(ts, values);
    }

    const snapshot = this._buildSnapshot(ts);
    this.lastSnapshot = snapshot;
    this.emit('snapshot', snapshot);
  }

  _emitConnectionState() {
    const snapshot = this._buildSnapshot(Date.now());
    this.lastSnapshot = snapshot;
    this.emit('snapshot', snapshot);
  }

  _trackProduction(values) {
    const total = values.totalParts;
    if (typeof total !== 'number' || !Number.isFinite(total)) return;

    if (this.prevShot !== null) {
      if (total > this.prevShot) {
        const cyc = values.lastCycleTime;
        if (typeof cyc === 'number' && Number.isFinite(cyc) && cyc > 0) {
          this.recentCycles.push(cyc);
          if (this.recentCycles.length > 20) this.recentCycles.shift();
        }
      } else if (total < this.prevShot) {
        // PLC counter was reset (new batch / cleared registers).
        this.recentCycles = [];
      }
    }
    this.prevShot = total;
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

  _buildSnapshot(ts) {
    const values = this.lastValues;
    const totalParts = num(values.totalParts);
    const avgCycleTime = num(values.avgCycleTime);
    const s = this.settings;

    return {
      type: 'snapshot',
      ts,
      mode: s.mode,
      connected: !!this.connected,
      error: this.lastError,
      plc: {
        transport: s.transport,
        serialPort: s.serialPort,
        baud: s.baud,
        dataBits: s.dataBits,
        parity: s.parity,
        stopBits: s.stopBits,
        slaveId: s.slaveId,
        host: s.host,
        port: s.port,
      },
      pollMs: s.pollMs,
      values,
      badTags: this.lastBadTags,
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

module.exports = { Poller };
