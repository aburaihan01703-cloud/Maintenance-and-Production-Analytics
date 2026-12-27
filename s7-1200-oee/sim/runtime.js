'use strict';

/**
 * Live simulation runtime used by sim/server.js and testable on its own.
 *
 * It wraps the scan-faithful OeePlc model with:
 *   - a preloaded 42-minute demo shift (sim/warmup.js)
 *   - a real-time-ish 1 Hz clock memory bit
 *   - momentary pushbutton pulses (Start, Stop, Shift Start/End, Reset, Cycle)
 *   - an optional automatic part generator (simulation aid only)
 *   - an event log for the HMI
 */

const { OeePlc } = require('./oee-core');
const { warmUpDemo } = require('./warmup');
const { REASON_LABELS, REASON_SHORT } = require('../plc/project');

const PULSE_MS = 180;
const LEVEL_INPUTS = ['EStop_OK', 'DoorClosed', 'AutoMode', 'FaultActive', 'MaterialLow', 'QualityHold', 'PlannedBreak'];
const PULSE_INPUTS = ['StartPB', 'StopPB', 'ShiftStartPB', 'ShiftEndPB', 'ResetPB'];
const MAX_EVENTS = 80;

function httpError(statusCode, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class OeeRuntime {
  constructor() {
    const warm = warmUpDemo(new OeePlc());
    this.plc = warm.plc;
    this.baseShiftSec = warm.shiftSec;
    this.simMs = 0;
    this.lastTickWall = null;

    this.events = [];
    for (const e of warm.events) this.events.unshift({ shiftSec: e.simT, kind: e.kind, text: e.text });
    this._log('sim', `Demo shift preloaded — ${Math.round(warm.shiftSec / 60)} min of simulated production`);
    if (this.events.length > MAX_EVENTS) this.events.length = MAX_EVENTS;

    this.pulseUntil = new Map();
    this.actions = [];
    this.autoCycle = true;
    this.nextCycleAtMs = warm.nextCycleDelaySec * 1000;
    this._rng = mulberry32(0xc0ffee);
    this._lastClock = false;
  }

  /** Log an event at the current simulated shift time (newest first). */
  _log(kind, text) {
    const shiftSec = Math.round((this.baseShiftSec + this.simMs / 1000) * 10) / 10;
    this.events.unshift({ shiftSec, kind, text });
    if (this.events.length > MAX_EVENTS) this.events.length = MAX_EVENTS;
  }

  _schedulePulse(key, durationMs = PULSE_MS) {
    this.plc.inputs[key] = true;
    this.pulseUntil.set(key, this.simMs + durationMs);
  }

  /**
   * Advance the simulation by one PLC scan.
   * @param {number} [now=Date.now()] wall-clock / monotonic milliseconds
   */
  tick(now = Date.now()) {
    if (this.lastTickWall === null) this.lastTickWall = now;
    let dt = now - this.lastTickWall;
    this.lastTickWall = now;
    if (!Number.isFinite(dt) || dt < 0) dt = 0;
    if (dt > 250) dt = 250; // avoid huge jumps after a suspended process
    this.simMs += dt;

    // Release momentary pulses whose hold time has elapsed.
    for (const [name, until] of [...this.pulseUntil.entries()]) {
      if (this.simMs >= until) {
        this.plc.inputs[name] = false;
        this.pulseUntil.delete(name);
      }
    }

    // Execute queued simulator actions (used by freshShift).
    if (this.actions.length) {
      this.actions.sort((a, b) => a.at - b.at);
      while (this.actions.length && this.actions[0].at <= this.simMs) {
        this.actions.shift().fn();
      }
    }

    const prev = { ...this.plc.db };

    // Automatic part generator (simulation only).
    if (this.autoCycle) {
      if (!prev.machineRunning) {
        this.nextCycleAtMs = null;
      } else {
        if (this.nextCycleAtMs === null) this.nextCycleAtMs = this.simMs + 15200 + this._rng() * 900;
        if (this.simMs >= this.nextCycleAtMs && !this.pulseUntil.has('CycleDone')) {
          this.plc.inputs.PartOK = this._rng() > 0.03; // 97 % good
          this.plc.inputs.CycleDone = true;
          this.pulseUntil.set('CycleDone', this.simMs + 150);
          this.nextCycleAtMs = this.simMs + 15200 + this._rng() * 900;
        }
      }
    }

    // 1 Hz clock memory bit: TRUE during the second half of every simulated second.
    const clock = this.simMs % 1000 >= 500;
    this._lastClock = clock;

    this.plc.scan(clock, dt);
    const D = this.plc.db;

    // ------------------------- event log -------------------------
    const newEvents = [];
    const add = (kind, text) => newEvents.push({ kind, text });

    if (!prev.shiftActive && D.shiftActive) {
      add('shift', D.resetActive ? 'Shift started — previous session auto-cleared' : 'Shift started');
    }
    if (prev.shiftActive && !D.shiftActive) add('shift', 'Shift ended — data frozen');
    if (D.resetActive && !prev.resetActive && !(!prev.shiftActive && D.shiftActive)) add('shift', 'Session cleared');
    if (!prev.plannedStopActive && D.plannedStopActive) add('planned', 'Planned break started');
    if (prev.plannedStopActive && !D.plannedStopActive) add('planned', 'Planned break ended');
    if (!prev.unplannedStop && D.unplannedStop) {
      add('stop', `Unplanned stop: ${REASON_LABELS[D.activeStopReason] || 'reason ' + D.activeStopReason}`);
    }
    if (!prev.machineRunning && D.machineRunning) {
      const cause = prev.unplannedStop && prev.activeStopReason
        ? ` — stop cause: ${REASON_LABELS[prev.activeStopReason]}`
        : '';
      add('run', `Machine running${cause}`);
    }
    if (D.totalCount > prev.totalCount) {
      const rejected = D.rejectCount > prev.rejectCount;
      add(
        rejected ? 'reject' : 'good',
        `${rejected ? 'Reject' : 'Good'} part counted (cycle ${D.cycleTimeSec.toFixed(2)} s) — total ${D.totalCount}`
      );
    }
    if (newEvents.length) {
      const shiftSec = Math.round((this.baseShiftSec + this.simMs / 1000) * 10) / 10;
      for (let i = newEvents.length - 1; i >= 0; i--) {
        this.events.unshift({ shiftSec, ...newEvents[i] });
      }
      if (this.events.length > MAX_EVENTS) this.events.length = MAX_EVENTS;
    }

    return this.getState();
  }

  /** Set a level-type input (allowed list only). */
  setInput(key, value) {
    if (!LEVEL_INPUTS.includes(key)) throw httpError(400, `Unknown level input "${key}"`);
    if (typeof value !== 'boolean') throw httpError(400, `Value for ${key} must be true or false`);
    this.plc.inputs[key] = value;
    return this.getState();
  }

  /** Fire a momentary input or a manual part pulse. */
  pulse(key) {
    if (key === 'CycleGood' || key === 'CycleReject') {
      const ok = key === 'CycleGood';
      this.plc.inputs.PartOK = ok;
      this._schedulePulse('CycleDone', 150);
      if (this.autoCycle && this.plc.db.machineRunning) {
        this.nextCycleAtMs = this.simMs + 15200 + this._rng() * 900;
      }
      return this.getState();
    }
    if (!PULSE_INPUTS.includes(key)) throw httpError(400, `Unknown pulse "${key}"`);
    this._schedulePulse(key, PULSE_MS);
    return this.getState();
  }

  /** Enable or disable the automatic part generator. */
  setAutoCycle(enabled) {
    if (typeof enabled !== 'boolean') throw httpError(400, 'enabled must be true or false');
    if (enabled !== this.autoCycle) {
      this.autoCycle = enabled;
      if (enabled) {
        this.nextCycleAtMs = this.plc.db.machineRunning ? this.simMs + 15500 : null;
        this._log('sim', 'Auto-cycle enabled (simulation aid)');
      } else {
        this.nextCycleAtMs = null;
        this._log('sim', 'Auto-cycle disabled (simulation aid)');
      }
    }
    return this.getState();
  }

  /**
   * End the current shift, clear data and start a fresh shift + machine,
   * keeping the simulator inputs healthy. Runs as a short queued sequence.
   */
  freshShift() {
    this.actions = [];
    this.pulseUntil.clear();
    this.nextCycleAtMs = null;
    this.autoCycle = true;

    Object.assign(this.plc.inputs, {
      EStop_OK: true,
      DoorClosed: true,
      AutoMode: true,
      FaultActive: false,
      MaterialLow: false,
      QualityHold: false,
      PlannedBreak: false,
      StartPB: false,
      StopPB: false,
      ShiftStartPB: false,
      ShiftEndPB: false,
      ResetPB: false,
      CycleDone: false,
      PartOK: true,
    });

    const at = (delay, fn) => this.actions.push({ at: this.simMs + delay, fn });
    at(0, () => this._schedulePulse('ShiftEndPB', 220));
    at(300, () => this._schedulePulse('ResetPB', 220));
    at(600, () => this._schedulePulse('ShiftStartPB', 220));
    at(900, () => this._schedulePulse('StartPB', 220));

    this._log('sim', 'Fresh shift requested — ending, clearing and restarting');
    return this.getState();
  }

  /** Plain state object for /api/state and the browser HMI. */
  getState() {
    const snap = this.plc.snapshot();
    return {
      type: 'state',
      ts: Date.now(),
      mode: 'simulator',
      autoCycle: this.autoCycle,
      simMs: this.simMs,
      shiftSec: Math.round((this.baseShiftSec + this.simMs / 1000) * 10) / 10,
      clock1Hz: this._lastClock,
      db: snap.db,
      mem: snap.mem,
      inputs: snap.inputs,
      outputs: snap.outputs,
      ton: snap.ton,
      events: this.events.slice(0, 40),
      meta: {
        reasons: REASON_LABELS,
        reasonShort: REASON_SHORT,
        warmedUp: true,
      },
    };
  }
}

module.exports = { OeeRuntime, httpError, LEVEL_INPUTS, PULSE_INPUTS, PULSE_MS };
