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

class Simulator {
  constructor() {
    this.running = false;
    this.timer = null;
    this.lastTick = 0;
    this.snapshot = { registers: new Array(10).fill(0), inputs: [false] };
    this._init();
  }

  _init() {
    const now = Date.now();
    this.phaseIndex = 0;
    this.phaseElapsed = 0;
    this.durations = this._durationsForCycle(1);
    this.cycleElapsed = 0;
    this.completedCycles = 0;
    this.totalParts = 12845;
    this.lastCycleCs = 1375;
    this.liveCycleCs = 0;
    this.pulseSeen = 1;
    this.pulseInputUntil = 0;
    this._compute(now);
  }

  _durationsForCycle(cycleNumber) {
    // cycleNumber 1..4 and 6..9 are normal; every 5th cycle (5, 10, ...) is slow.
    const slow = cycleNumber > 0 && cycleNumber % 5 === 0;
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
        1, // D2000 machine ID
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
