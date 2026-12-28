'use strict';

/**
 * Built-in IMM-01 simulator for the single-wire Delta DVP-10SX profile.
 *
 * Only ONE signal exists: X0 = part-complete pulse (01 pulse per part).
 * The simulator produces the same raw Modbus snapshot shape as PlcClient.read():
 *   registers[10]  D2000..D2009
 *   inputs[1]      X0
 *
 * Every ~13.75 s a molding cycle completes and one X0 pulse is generated.
 * Every 5th cycle is deliberately stretched to ~21.7 s so the dashboard can
 * demonstrate the 20 s pulse-stall alarm and the 18 s cycle-time-high alarm.
 */

const PHASES = [
  { key: 'clampClose', duration: 1.9 },
  { key: 'injection', duration: 1.25 },
  { key: 'holding', duration: 2.5 },
  { key: 'cooling', duration: 5.3 },
  { key: 'moldOpen', duration: 1.6 },
  { key: 'eject', duration: 1.2 },
];
const SLOW_CYCLE_EXTRA_S = 8.0;
const PULSE_INPUT_MS = 300;

function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

function optionInt(value, fallback, lo, hi) {
  const n = Number(value);
  return Number.isFinite(n) ? clamp(Math.round(n), lo, hi) : fallback;
}

class Simulator {
  /**
   * options (all optional; defaults reproduce IMM-01):
   *   machineId, totalParts, lastCycleCs, pulseSeen (0/1),
   *   completedCycles, cycleElapsedS (start part-way through the current cycle)
   */
  constructor(options = {}) {
    this.options = {
      machineId: optionInt(options.machineId, 1, 1, 65535),
      totalParts: optionInt(options.totalParts, 12845, 0, 0xffffffff),
      lastCycleCs: optionInt(options.lastCycleCs, 1375, 0, 32767),
      pulseSeen: options.pulseSeen === undefined ? 1 : options.pulseSeen ? 1 : 0,
      completedCycles: optionInt(options.completedCycles, 0, 0, 10000000),
      cycleElapsedS: Math.max(
        0,
        Number.isFinite(Number(options.cycleElapsedS)) ? Number(options.cycleElapsedS) : 0
      ),
      // 0..4: shifts which cycle number is the slow cycle (staggers a fleet).
      slowOffset: optionInt(options.slowOffset, 0, 0, 4),
      // true: machine is stopped (no further X0 pulses -> Stalled after 20 s).
      noPulses: options.noPulses === true,
    };
    this.running = false;
    this.timer = null;
    this.lastTick = 0;
    this.snapshot = { registers: new Array(10).fill(0), inputs: [false] };
    this._init();
  }

  _init() {
    const now = Date.now();
    const o = this.options;
    this.phaseIndex = 0;
    this.phaseElapsed = 0;
    this.completedCycles = o.completedCycles;
    this.durations = this._durationsForCycle(this.completedCycles + 1);
    this.cycleElapsed = 0;
    this.totalParts = o.totalParts >>> 0;
    this.lastCycleCs = o.lastCycleCs;
    this.liveCycleCs = 0;
    this.pulseSeen = o.pulseSeen;
    this.pulseInputUntil = 0;

    // Optionally start part-way through the current cycle (staggers a fleet of simulators).
    const total = this.durations.reduce((a, b) => a + b, 0);
    let remaining = clamp(o.cycleElapsedS, 0, Math.max(0, total - 0.001));
    while (remaining > 1e-9) {
      const dur = this.durations[this.phaseIndex];
      const left = dur - this.phaseElapsed;
      if (remaining < left) {
        this.phaseElapsed += remaining;
        this.cycleElapsed += remaining;
        remaining = 0;
      } else {
        remaining -= left;
        this.cycleElapsed += left;
        this.phaseIndex = (this.phaseIndex + 1) % PHASES.length;
        this.phaseElapsed = 0;
      }
    }
    this._compute(now);
  }

  _durationsForCycle(cycleNumber) {
    // With slowOffset 0 every 5th cycle (5, 10, ...) is slow; slowOffset shifts it.
    const offset = (this.options && this.options.slowOffset) || 0;
    const slow = cycleNumber > 0 && (cycleNumber + offset) % 5 === 0;
    return PHASES.map((p, i) => (slow && i === 3 ? p.duration + SLOW_CYCLE_EXTRA_S : p.duration));
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.lastTick = Date.now();
    this.timer = setInterval(() => this._tick(), 100);
  }

  stop() {
    this.running = false;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** Raw Modbus-shaped snapshot (defensive copy). */
  read() {
    return {
      registers: this.snapshot.registers.slice(),
      inputs: this.snapshot.inputs.slice(),
    };
  }

  _tick() {
    const now = Date.now();
    let dt = (now - this.lastTick) / 1000;
    this.lastTick = now;
    if (dt <= 0) return;
    dt = Math.min(dt, 0.5);

    if (this.options.noPulses) {
      // Machine stopped: no X0 pulses, the live timer just keeps counting up.
      this.cycleElapsed = Math.min(this.cycleElapsed + dt, 327.67);
      this._compute(now);
      return;
    }

    this._advancePhases(now, dt);
    this._compute(now);
  }

  _advancePhases(now, dt) {
    let remaining = dt;
    let guard = 0;

    while (remaining > 0 && guard++ < 10) {
      const dur = this.durations[this.phaseIndex];
      const left = dur - this.phaseElapsed;

      if (remaining < left) {
        this.phaseElapsed += remaining;
        this.cycleElapsed += remaining;
        remaining = 0;
        break;
      }

      // Finish current phase.
      this.phaseElapsed = 0;
      this.cycleElapsed += left;
      remaining -= left;
      this.phaseIndex = (this.phaseIndex + 1) % PHASES.length;

      if (this.phaseIndex === 0) {
        // End of cycle -> 01 pulse on X0 only.
        this.lastCycleCs = clamp(Math.round(this.cycleElapsed * 100), 0, 32767);
        this.cycleElapsed = 0;
        this.totalParts = (this.totalParts + 1) >>> 0;
        this.completedCycles += 1;
        this.pulseSeen = 1;
        this.pulseInputUntil = now + PULSE_INPUT_MS;
        this.durations = this._durationsForCycle(this.completedCycles + 1);
      }
    }
  }

  _compute(now) {
    this.liveCycleCs = clamp(Math.round(this.cycleElapsed * 100), 0, 32767);
    const stallAlarm = this.pulseSeen === 1 && this.liveCycleCs >= 2000;
    const cycleHighAlarm = this.lastCycleCs > 1800;
    const state = this.pulseSeen !== 1 ? 0 : this.liveCycleCs < 2000 ? 2 : 7;

    const total = this.totalParts >>> 0;
    this.snapshot = {
      registers: [
        this.options.machineId, // D2000 machine ID
        102, // D2001 program version 1.02
        state, // D2002 machine state
        total & 0xffff, // D2003 total pulses low
        (total >>> 16) & 0xffff, // D2004 total pulses high
        this.lastCycleCs, // D2005 last cycle time x0.01 s
        this.liveCycleCs, // D2006 time since last pulse x0.01 s
        this.pulseSeen, // D2007 pulse seen flag
        stallAlarm ? 1 : 0, // D2008 alarm 0
        cycleHighAlarm ? 1 : 0, // D2009 alarm 1
      ],
      inputs: [now < this.pulseInputUntil], // X0
    };
  }
}

module.exports = { Simulator };
