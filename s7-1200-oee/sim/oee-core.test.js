'use strict';

/**
 * Automated verification of the OEE ladder logic model.
 * Run with: npm test   (or: node --test sim/oee-core.test.js)
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { OeePlc } = require('./oee-core');

/** Small test rig: explicit scans, button taps, 1 Hz ticks and free-running time. */
class Rig {
  constructor(opts = {}) {
    this.plc = new OeePlc(opts);
    this.inputs = this.plc.inputs;
    this.db = this.plc.db;
  }
  scan(clock = false, dt = 10) {
    return this.plc.scan(clock, dt);
  }
  set(name, value) {
    this.inputs[name] = value;
    return this.scan();
  }
  tap(name) {
    this.inputs[name] = true;
    this.scan();
    this.inputs[name] = false;
    this.scan();
  }
  /** n 1 Hz rising edges (e.g. 5 ticks = 5 accumulated seconds). */
  tick(n = 1) {
    for (let i = 0; i < n; i++) {
      this.scan(true, 10);
      this.scan(false, 10);
    }
  }
  /** Free-running scans without clock pulses (for TON cycle-time tests). */
  advance(ms, step = 50) {
    const n = Math.round(ms / step);
    for (let i = 0; i < n; i++) this.scan(false, step);
  }
  pulseCycle(partOK = true) {
    this.inputs.PartOK = !!partOK;
    this.inputs.CycleDone = true;
    this.scan();
    this.inputs.CycleDone = false;
    this.scan();
  }
  /** Start a shift and the machine: shift start, then start PB. */
  startSession() {
    this.tap('ShiftStartPB');
    this.tap('StartPB');
  }
}

function near(actual, expected, tol = 1e-9) {
  assert.ok(Math.abs(actual - expected) <= tol, `expected ${actual} ≈ ${expected} (±${tol})`);
}

function reasonTimeSum(db) {
  return db.downtimeReason1Sec + db.downtimeReason2Sec + db.downtimeReason3Sec +
    db.downtimeReason4Sec + db.downtimeReason5Sec + db.downtimeReason6Sec;
}
function reasonCountSum(db) {
  return db.stopCountReason1 + db.stopCountReason2 + db.stopCountReason3 +
    db.stopCountReason4 + db.stopCountReason5 + db.stopCountReason6;
}
function checkInvariants(db, label = '') {
  const p = label ? `[${label}] ` : '';
  assert.ok(Number.isFinite(db.availabilityPct) && db.availabilityPct >= 0 && db.availabilityPct <= 100, `${p}availability range`);
  assert.ok(Number.isFinite(db.performancePct) && db.performancePct >= 0 && db.performancePct <= 100, `${p}performance range`);
  assert.ok(Number.isFinite(db.qualityPct) && db.qualityPct >= 0 && db.qualityPct <= 100, `${p}quality range`);
  assert.ok(Number.isFinite(db.oeePct) && db.oeePct >= 0 && db.oeePct <= 100, `${p}oee range`);
  assert.equal(db.totalCount, db.goodCount + db.rejectCount, `${p}total = good + reject`);
  near(db.plannedProdTimeSec, db.runTimeSec + db.unplannedStopTimeSec, 1e-9);
  near(db.plannedTimeSec, db.plannedProdTimeSec + db.plannedStopTimeSec, 1e-9);
  near(reasonTimeSum(db), db.unplannedStopTimeSec, 1e-9);
  assert.equal(reasonCountSum(db), db.unplannedStopCount, `${p}stop count by reason = total unplanned stops`);
  if (db.unplannedStop) {
    assert.ok(db.activeStopReason >= 1 && db.activeStopReason <= 6, `${p}active reason while stopped`);
  } else {
    assert.equal(db.activeStopReason, 0, `${p}active reason cleared while not stopped`);
  }
  assert.ok(!(db.plannedStopActive && db.unplannedStop), `${p}planned and unplanned stop exclusive`);
  assert.ok(!(db.machineRunning && db.unplannedStop), `${p}running and unplanned stop exclusive`);
  if (db.machineRunning && db.shiftActive) {
    assert.equal(db.plannedStopActive, false, `${p}no planned stop while running`);
  }
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

test('T1: shift start auto-clears and waits in unplanned stop reason 6 until StartPB', () => {
  const rig = new Rig();
  rig.scan();
  rig.tap('ShiftStartPB');

  assert.equal(rig.db.shiftActive, true);
  assert.equal(rig.db.machineRunning, false);
  assert.equal(rig.db.unplannedStop, true);
  assert.equal(rig.db.activeStopReason, 6);
  assert.equal(rig.db.lastStopReason, 6);
  assert.equal(rig.db.unplannedStopCount, 1);
  assert.equal(rig.db.stopCountReason6, 1);
  assert.equal(rig.db.ready, true);
  assert.equal(rig.plc.outputs.ShiftActiveLamp, true);
  assert.equal(rig.plc.outputs.RunningLamp, false);
  assert.equal(rig.plc.outputs.UnplannedStopLamp, true);
  assert.equal(rig.plc.outputs.PlannedStopLamp, false);

  rig.tick(3);
  assert.equal(rig.db.plannedTimeSec, 3);
  assert.equal(rig.db.unplannedStopTimeSec, 3);
  assert.equal(rig.db.runTimeSec, 0);
  assert.equal(rig.db.plannedProdTimeSec, 3);
  assert.equal(rig.db.downtimeReason6Sec, 3);
  assert.equal(rig.db.currentStopTimeSec, 3);
  assert.equal(rig.db.availabilityPct, 0);
  assert.equal(rig.db.performancePct, 0);
  assert.equal(rig.db.qualityPct, 0);
  assert.equal(rig.db.oeePct, 0);

  rig.tap('StartPB');
  assert.equal(rig.db.machineRunning, true);
  assert.equal(rig.db.unplannedStop, false);
  assert.equal(rig.db.activeStopReason, 0);
  assert.equal(rig.db.lastStopReason, 6);
  assert.equal(rig.db.currentStopTimeSec, 0);
  assert.equal(rig.plc.outputs.RunningLamp, true);
  assert.equal(rig.plc.outputs.UnplannedStopLamp, false);
  checkInvariants(rig.db, 'T1');
});

test('T2: production counters, cycle time, OEE math (A=100 %, P=50 %, Q=80 % → OEE=40 %)', () => {
  const rig = new Rig({ idealCycleTimeSec: 1.0, oeeTargetPct: 85.0 });
  rig.startSession(); // shift start (stop event reason 6), start PB
  rig.tick(10); // 10 s running

  assert.equal(rig.db.plannedTimeSec, 10);
  assert.equal(rig.db.runTimeSec, 10);
  assert.equal(rig.db.unplannedStopTimeSec, 0);
  assert.equal(rig.db.plannedStopTimeSec, 0);
  assert.equal(rig.db.plannedProdTimeSec, 10);

  // 5 parts: 4 good, 1 reject (PartOK sampled on the rising edge)
  rig.pulseCycle(true);
  rig.pulseCycle(true);
  rig.pulseCycle(true);
  rig.pulseCycle(true);
  rig.pulseCycle(false);

  assert.equal(rig.db.totalCount, 5);
  assert.equal(rig.db.goodCount, 4);
  assert.equal(rig.db.rejectCount, 1);
  assert.ok(rig.db.cycleTimeSec > 0 && rig.db.cycleTimeSec < 0.1, 'consecutive pulses 20 ms apart give a ~0.01 s cycle time');
  assert.equal(rig.db.availabilityPct, 100);
  assert.equal(rig.db.performancePct, 50);
  assert.equal(rig.db.qualityPct, 80);
  assert.equal(rig.db.rejectRatePct, 20);
  near(rig.db.oeePct, 40, 1e-9);
  assert.equal(rig.db.oeeTargetMet, false);
  assert.equal(rig.db.idealCycleValid, true);

  rig.db.oeeTargetPct = 40.0;
  rig.scan();
  assert.equal(rig.db.oeeTargetMet, true, 'target met uses >= and updates immediately');

  rig.db.oeeTargetPct = 0;
  rig.scan();
  assert.equal(rig.db.oeeTargetMet, false, 'target 0 disables the flag');
  checkInvariants(rig.db, 'T2');
});

test('T3: performance clamps at 100 %, ideal cycle 0 invalidates performance and OEE', () => {
  const rig = new Rig({ idealCycleTimeSec: 10.0, oeeTargetPct: 50.0 });
  rig.startSession();
  rig.tick(10);
  for (let i = 0; i < 10; i++) rig.pulseCycle(true); // raw P = 10*10*100/10 = 1000 %

  assert.equal(rig.db.availabilityPct, 100);
  assert.equal(rig.db.performancePct, 100, 'clamped by MIN');
  assert.equal(rig.db.qualityPct, 100);
  assert.equal(rig.db.oeePct, 100);
  assert.equal(rig.db.oeeTargetMet, true);

  rig.db.idealCycleTimeSec = 0;
  rig.scan();
  assert.equal(rig.db.idealCycleValid, false);
  assert.equal(rig.db.performancePct, 0);
  assert.equal(rig.db.oeePct, 0);
  assert.equal(rig.db.oeeTargetMet, false);
  assert.equal(rig.db.availabilityPct, 100, 'availability does not depend on ideal cycle');
  assert.equal(rig.db.qualityPct, 100, 'quality does not depend on ideal cycle');
  checkInvariants(rig.db, 'T3');
});

test('T4: planned break is excluded from Planned Production Time and counted once', () => {
  const rig = new Rig();
  rig.startSession();
  rig.tick(3); // 3 s running

  rig.set('PlannedBreak', true); // latch drops immediately
  assert.equal(rig.db.machineRunning, false);
  assert.equal(rig.db.plannedStopActive, true);
  assert.equal(rig.db.unplannedStop, false);
  assert.equal(rig.db.plannedStopCount, 1);
  assert.equal(rig.db.activeStopReason, 0);
  assert.equal(rig.db.lastStopReason, 6, 'last reason is still the shift-start stop');
  assert.equal(rig.plc.outputs.PlannedStopLamp, true);

  rig.tick(10); // 10 s planned stop
  assert.equal(rig.db.plannedTimeSec, 13);
  assert.equal(rig.db.runTimeSec, 3);
  assert.equal(rig.db.plannedStopTimeSec, 10);
  assert.equal(rig.db.unplannedStopTimeSec, 0);
  assert.equal(rig.db.plannedProdTimeSec, 3);
  assert.equal(rig.db.currentStopTimeSec, 10);
  assert.equal(rig.db.availabilityPct, 100);
  assert.equal(rig.db.plannedStopCount, 1, 'no new planned stop event while the break stays on');
  assert.equal(rig.db.unplannedStopCount, 1, 'only the shift-start stop so far');

  rig.set('PlannedBreak', false); // machine stays stopped; now it is an unplanned stop
  assert.equal(rig.db.plannedStopActive, false);
  assert.equal(rig.db.unplannedStop, true);
  assert.equal(rig.db.activeStopReason, 6);
  assert.equal(rig.db.unplannedStopCount, 2);
  assert.equal(rig.db.stopCountReason6, 2);

  rig.set('PlannedBreak', true); // back to planned before any tick
  rig.tick(1);
  assert.equal(rig.db.plannedStopTimeSec, 11);
  assert.equal(rig.db.unplannedStopTimeSec, 0);

  rig.set('PlannedBreak', false);
  rig.tap('StartPB');
  assert.equal(rig.db.machineRunning, true);
  assert.equal(rig.db.currentStopTimeSec, 0);
  rig.tick(2);
  assert.equal(rig.db.runTimeSec, 5);
  assert.equal(rig.db.plannedTimeSec, 16);
  assert.equal(rig.db.plannedStopTimeSec, 11);
  assert.equal(rig.db.plannedProdTimeSec, 5);
  assert.equal(rig.db.availabilityPct, 100);
  checkInvariants(rig.db, 'T4');
});

test('T5: fault stop latches reason 3 through cause clear until restart; seconds/timeout math', () => {
  const rig = new Rig();
  rig.startSession();
  rig.tick(3); // 3 s run

  rig.set('FaultActive', true);
  assert.equal(rig.db.machineRunning, false);
  assert.equal(rig.db.unplannedStop, true);
  assert.equal(rig.db.activeStopReason, 3);
  assert.equal(rig.db.lastStopReason, 3);
  assert.equal(rig.db.unplannedStopCount, 2);
  assert.equal(rig.db.stopCountReason3, 1);
  assert.equal(rig.db.stopCountReason6, 1, 'shift-start stop was reason 6');
  assert.equal(rig.plc.outputs.UnplannedStopLamp, true);

  rig.tick(5);
  rig.set('FaultActive', false);
  assert.equal(rig.db.activeStopReason, 3, 'root cause stays latched after the fault clears');
  rig.tick(2);
  assert.equal(rig.db.downtimeReason3Sec, 7);
  assert.equal(rig.db.unplannedStopTimeSec, 7);
  assert.equal(rig.db.currentStopTimeSec, 7);
  assert.equal(rig.db.unplannedStopCount, 2, 'still one fault event');
  assert.equal(rig.db.stopCountReason3, 1);

  // Start is required: clearing the fault alone does not restart.
  rig.scan();
  assert.equal(rig.db.machineRunning, false);

  rig.tap('StartPB');
  assert.equal(rig.db.machineRunning, true);
  assert.equal(rig.db.activeStopReason, 0);
  assert.equal(rig.db.lastStopReason, 3);
  assert.equal(rig.db.currentStopTimeSec, 0);
  rig.tick(4);
  assert.equal(rig.db.runTimeSec, 7);
  assert.equal(rig.db.unplannedStopTimeSec, 7);
  assert.equal(rig.db.plannedTimeSec, 14);
  assert.equal(rig.db.plannedProdTimeSec, 14);
  near(rig.db.availabilityPct, 50, 1e-9);
  assert.equal(rig.db.performancePct, 0);

  // Manual stop (StopPB) uses reason 6 and also needs a restart.
  rig.tap('StopPB');
  assert.equal(rig.db.machineRunning, false);
  assert.equal(rig.db.activeStopReason, 6);
  assert.equal(rig.db.lastStopReason, 6);
  assert.equal(rig.db.unplannedStopCount, 3);
  assert.equal(rig.db.stopCountReason6, 2);
  checkInvariants(rig.db, 'T5');
});

test('T6: stop reason priority and latched overrides (E-stop > door > fault > material > quality)', () => {
  const rig = new Rig();
  rig.startSession();
  rig.tick(1);

  // All causes at once while running.
  rig.inputs.EStop_OK = false;
  rig.inputs.DoorClosed = false;
  rig.inputs.FaultActive = true;
  rig.inputs.MaterialLow = true;
  rig.inputs.QualityHold = true;
  rig.scan();

  assert.equal(rig.db.machineRunning, false);
  assert.equal(rig.db.activeStopReason, 1, 'E-stop has highest priority');
  assert.equal(rig.db.lastStopReason, 1);
  assert.equal(rig.db.unplannedStopCount, 2);
  assert.equal(rig.db.stopCountReason1, 1);
  rig.tick(1);
  assert.equal(rig.db.downtimeReason1Sec, 1);

  rig.set('EStop_OK', true);
  assert.equal(rig.db.activeStopReason, 2, 'door open is next');
  rig.tick(1);
  assert.equal(rig.db.downtimeReason2Sec, 1);

  rig.set('DoorClosed', true);
  assert.equal(rig.db.activeStopReason, 3, 'fault beats material and quality');
  rig.tick(1);
  assert.equal(rig.db.downtimeReason3Sec, 1);

  rig.set('FaultActive', false);
  assert.equal(rig.db.activeStopReason, 5, 'quality hold beats material shortage');
  rig.tick(1);
  assert.equal(rig.db.downtimeReason5Sec, 1);

  rig.set('QualityHold', false);
  assert.equal(rig.db.activeStopReason, 4, 'material shortage remains');
  rig.tick(1);
  assert.equal(rig.db.downtimeReason4Sec, 1);

  rig.set('MaterialLow', false);
  assert.equal(rig.db.activeStopReason, 4, 'once a specific cause latched it stays until restart');
  rig.tick(1);
  assert.equal(rig.db.downtimeReason4Sec, 2);
  assert.equal(rig.db.lastStopReason, 4);
  assert.equal(rig.db.stopCountReason1, 1, 'one event, counted under the first (highest-priority) cause');
  assert.equal(reasonCountSum(rig.db), rig.db.unplannedStopCount);

  rig.tap('StartPB');
  assert.equal(rig.db.machineRunning, true);
  assert.equal(rig.db.activeStopReason, 0);
  assert.equal(rig.db.lastStopReason, 4);
  checkInvariants(rig.db, 'T6');
});

test('T7: reset is ignored mid-shift; end shift freezes; idle reset clears; new shift auto-clears', () => {
  const rig = new Rig({ idealCycleTimeSec: 1.0, oeeTargetPct: 50 });
  rig.startSession();
  rig.tick(6);
  rig.pulseCycle(true);
  rig.pulseCycle(true);
  rig.pulseCycle(false);
  const before = { ...rig.db };
  near(before.runTimeSec, 6);
  assert.ok(before.oeePct > 0);

  // Reset while active is ignored.
  rig.inputs.ResetPB = true;
  rig.scan();
  assert.equal(rig.db.resetActive, false);
  assert.equal(rig.db.shiftActive, true);
  assert.equal(rig.db.machineRunning, true);
  rig.inputs.ResetPB = false;
  rig.scan();
  assert.equal(rig.db.totalCount, before.totalCount);
  assert.equal(rig.db.runTimeSec, before.runTimeSec);
  rig.tick(1);
  assert.equal(rig.db.runTimeSec, 7, 'run continues after the ignored reset');

  // End shift: freezes everything and drops the run latch.
  rig.tap('ShiftEndPB');
  assert.equal(rig.db.shiftActive, false);
  assert.equal(rig.db.machineRunning, false);
  assert.equal(rig.db.unplannedStop, false);
  assert.equal(rig.db.activeStopReason, 0);
  assert.equal(rig.db.lastStopReason, before.lastStopReason);
  const frozen = { ...rig.db };
  rig.tick(5);
  assert.equal(rig.db.plannedTimeSec, frozen.plannedTimeSec);
  assert.equal(rig.db.runTimeSec, frozen.runTimeSec);
  assert.equal(rig.db.unplannedStopTimeSec, frozen.unplannedStopTimeSec);
  assert.equal(rig.db.oeePct, frozen.oeePct);
  assert.equal(rig.db.totalCount, frozen.totalCount);

  // Idle reset clears session data but not setpoints.
  rig.tap('ResetPB');
  assert.equal(rig.db.totalCount, 0);
  assert.equal(rig.db.goodCount, 0);
  assert.equal(rig.db.rejectCount, 0);
  assert.equal(rig.db.runTimeSec, 0);
  assert.equal(rig.db.plannedTimeSec, 0);
  assert.equal(rig.db.plannedProdTimeSec, 0);
  assert.equal(rig.db.unplannedStopTimeSec, 0);
  assert.equal(rig.db.plannedStopTimeSec, 0);
  assert.equal(rig.db.currentStopTimeSec, 0);
  assert.equal(rig.db.unplannedStopCount, 0);
  assert.equal(rig.db.plannedStopCount, 0);
  assert.equal(reasonTimeSum(rig.db), 0);
  assert.equal(reasonCountSum(rig.db), 0);
  assert.equal(rig.db.activeStopReason, 0);
  assert.equal(rig.db.lastStopReason, 0);
  assert.equal(rig.db.oeePct, 0);
  assert.equal(rig.db.availabilityPct, 0);
  assert.equal(rig.db.performancePct, 0);
  assert.equal(rig.db.qualityPct, 0);
  assert.equal(rig.db.cycleTimeSec, 0);
  assert.equal(rig.db.idealCycleTimeSec, 1.0, 'setpoint retained');
  assert.equal(rig.db.oeeTargetPct, 50.0, 'setpoint retained');

  // New shift started without ResetPB auto-clears the previous session.
  rig.tap('ShiftStartPB');
  rig.tap('StartPB');
  rig.tick(2);
  rig.pulseCycle(true);
  rig.tap('ShiftEndPB');
  assert.equal(rig.db.totalCount, 1);
  assert.ok(rig.db.runTimeSec >= 2);

  rig.tap('ShiftStartPB'); // auto-clear here
  assert.equal(rig.db.shiftActive, true);
  assert.equal(rig.db.machineRunning, false);
  assert.equal(rig.db.totalCount, 0);
  assert.equal(rig.db.goodCount, 0);
  assert.equal(rig.db.runTimeSec, 0);
  assert.equal(rig.db.plannedTimeSec, 0);
  assert.equal(rig.db.unplannedStopTimeSec, 0);
  assert.equal(rig.db.unplannedStopCount, 1, 'fresh shift begins in stop reason 6');
  assert.equal(rig.db.stopCountReason6, 1);
  assert.equal(rig.db.activeStopReason, 6);
  assert.equal(rig.db.lastStopReason, 6);
  assert.equal(rig.db.cycleTimeSec, 0);
  checkInvariants(rig.db, 'T7');
});

test('T8: ShiftEnd wins over ShiftStart; ResetPB blocks starting from idle', () => {
  const rig = new Rig();
  rig.inputs.ShiftStartPB = true;
  rig.inputs.ShiftEndPB = true;
  rig.scan();
  assert.equal(rig.db.shiftActive, false, 'ShiftEnd has priority');
  rig.inputs.ShiftEndPB = false;
  rig.inputs.ShiftStartPB = false;
  rig.scan();
  assert.equal(rig.db.shiftActive, false);

  rig.inputs.ResetPB = true;
  rig.inputs.ShiftStartPB = true;
  rig.scan();
  assert.equal(rig.db.shiftActive, false, 'ResetPB blocks a start from idle');
  rig.inputs.ResetPB = false;
  rig.inputs.ShiftStartPB = false;
  rig.scan();

  rig.tap('ShiftStartPB');
  rig.tap('StartPB');
  rig.tick(1);
  // ShiftStart held together with ResetPB mid-shift must not end or clear the shift.
  rig.inputs.ShiftStartPB = true;
  rig.inputs.ResetPB = true;
  rig.scan();
  assert.equal(rig.db.shiftActive, true);
  assert.equal(rig.db.machineRunning, true);
  assert.equal(rig.db.runTimeSec, 1);
  rig.inputs.ShiftStartPB = false;
  rig.inputs.ResetPB = false;
  rig.scan();
  assert.equal(rig.db.machineRunning, true);

  // ShiftEnd ends it, ShiftStartPB alone on the next scan starts a fresh one.
  rig.inputs.ShiftEndPB = true;
  rig.scan();
  assert.equal(rig.db.shiftActive, false);
  assert.equal(rig.db.machineRunning, false);
  rig.inputs.ShiftEndPB = false;
  rig.inputs.ShiftStartPB = true;
  rig.scan();
  assert.equal(rig.db.shiftActive, true, 'start works on the next scan after end');
  assert.equal(rig.db.runTimeSec, 0, 'auto-cleared');
  rig.inputs.ShiftStartPB = false;
  rig.scan();
  checkInvariants(rig.db, 'T8');
});

test('T9: run latch permissives — door, AUTO, E-stop, material, quality, planned break, StopPB', () => {
  const blockers = [
    ['DoorClosed', false, 2],
    ['AutoMode', false, null],
    ['EStop_OK', false, 1],
    ['MaterialLow', true, 4],
    ['QualityHold', true, 5],
    ['PlannedBreak', true, 'planned'],
    ['FaultActive', true, 3],
  ];
  for (const [input, runValue, expectedReason] of blockers) {
    const rig = new Rig();
    rig.startSession();
    rig.tick(1);
    assert.equal(rig.db.machineRunning, true, input);
    rig.set(input, runValue);
    assert.equal(rig.db.machineRunning, false, `${input} must drop the run latch`);
    if (expectedReason === 'planned') {
      assert.equal(rig.db.plannedStopActive, true, input);
      assert.equal(rig.db.unplannedStop, false, input);
    } else if (expectedReason === null) {
      assert.equal(rig.db.unplannedStop, true, input);
      assert.equal(rig.db.stopCountReason6, 2, `${input}: no specific cause => reason 6`);
    } else {
      assert.equal(rig.db.activeStopReason, expectedReason, input);
    }
    // Restore the input; the machine must NOT restart automatically.
    rig.set(input, !runValue);
    rig.scan();
    assert.equal(rig.db.machineRunning, false, `${input}: restart requires StartPB`);
    rig.tap('StartPB');
    assert.equal(rig.db.machineRunning, true, `${input}: restarts after StartPB`);
    checkInvariants(rig.db, `T9-${input}`);
  }

  // StopPB is momentary: drops the latch and keeps it off.
  const rig = new Rig();
  rig.startSession();
  rig.tick(1);
  rig.inputs.StopPB = true;
  rig.scan();
  assert.equal(rig.db.machineRunning, false);
  rig.inputs.StopPB = false;
  rig.scan();
  assert.equal(rig.db.machineRunning, false);
  assert.equal(rig.db.activeStopReason, 6);
  rig.tap('StartPB');
  assert.equal(rig.db.machineRunning, true);
  checkInvariants(rig.db, 'T9-StopPB');
});

test('T10: part counting filters non-running pulses, uses rising edge only, samples PartOK on the edge', () => {
  const rig = new Rig();
  rig.tap('ShiftStartPB');
  rig.pulseCycle(true);
  rig.pulseCycle(false);
  assert.equal(rig.db.totalCount, 0, 'no count while stopped');

  rig.tap('StartPB');

  // Hold CycleDone high for several scans, change PartOK after the first scan.
  rig.inputs.PartOK = false;
  rig.inputs.CycleDone = true;
  rig.scan();
  assert.equal(rig.db.totalCount, 1);
  assert.equal(rig.db.rejectCount, 1);
  assert.equal(rig.db.goodCount, 0);
  rig.inputs.PartOK = true;
  rig.scan();
  rig.scan();
  rig.inputs.CycleDone = false;
  rig.scan();
  assert.equal(rig.db.totalCount, 1, 'holding CycleDone high does not create more parts');
  assert.equal(rig.db.goodCount, 0, 'PartOK sampled on the edge scan');
  assert.equal(rig.db.rejectCount, 1);

  rig.pulseCycle(true);
  assert.equal(rig.db.totalCount, 2);
  assert.equal(rig.db.goodCount, 1);
  assert.equal(rig.db.rejectCount, 1);

  // A CycleDone edge in the same scan as StopPB must not count.
  rig.inputs.StopPB = true;
  rig.inputs.CycleDone = true;
  rig.inputs.PartOK = true;
  rig.scan();
  assert.equal(rig.db.totalCount, 2, 'pulse ignored when the run latch drops in the same scan');
  assert.equal(rig.db.machineRunning, false);
  rig.inputs.StopPB = false;
  rig.inputs.CycleDone = false;
  rig.scan();
  checkInvariants(rig.db, 'T10');
});

test('T11: cycle time TON capture/reset sequence measures ~10 s then ~5 s', () => {
  const rig = new Rig();
  rig.startSession(); // 4 scans (40 ms) -> TON already counting
  rig.advance(10000, 50);
  rig.pulseCycle(true);
  const first = rig.db.cycleTimeSec;
  assert.ok(first > 9.9 && first < 10.2, `first cycle time expected ≈10 s, got ${first}`);

  rig.advance(5000, 50);
  rig.pulseCycle(true);
  const second = rig.db.cycleTimeSec;
  assert.ok(second > 4.95 && second < 5.1, `second cycle time expected ≈5 s, got ${second}`);
  assert.equal(rig.db.totalCount, 2);

  // A stop resets the TON; the next cycle is measured from the restart.
  rig.tap('StopPB');
  rig.advance(3000, 50);
  rig.tap('StartPB');
  rig.advance(2000, 50);
  rig.pulseCycle(true);
  const third = rig.db.cycleTimeSec;
  assert.ok(third > 1.95 && third < 2.1, `cycle after restart expected ≈2 s, got ${third}`);
  checkInvariants(rig.db, 'T11');
});

test('T12: no-parts / no-time states keep denominators safe', () => {
  // No shift at all: defaults 0, never stale or NaN.
  const rig = new Rig();
  for (let i = 0; i < 5; i++) rig.scan();
  assert.equal(rig.db.oeePct, 0);
  assert.equal(rig.db.availabilityPct, 0);
  assert.equal(rig.db.performancePct, 0);
  assert.equal(rig.db.qualityPct, 0);
  assert.equal(rig.db.rejectRatePct, 0);

  // Shift + running time but zero parts: Availability > 0, P = Q = OEE = 0.
  rig.startSession();
  rig.tick(4);
  assert.equal(rig.db.availabilityPct, 100);
  assert.equal(rig.db.performancePct, 0);
  assert.equal(rig.db.qualityPct, 0);
  assert.equal(rig.db.oeePct, 0);
  assert.equal(rig.db.rejectRatePct, 0);
  assert.equal(rig.db.idealCycleValid, true);

  // A stale KPI value cannot survive when a denominator becomes zero (idle reset).
  rig.pulseCycle(true);
  rig.tap('ShiftEndPB');
  assert.ok(rig.db.oeePct > 0);
  rig.tap('ResetPB');
  assert.equal(rig.db.oeePct, 0);
  assert.equal(rig.db.availabilityPct, 0);
  assert.equal(rig.db.performancePct, 0);
  assert.equal(rig.db.qualityPct, 0);
  assert.equal(rig.db.rejectRatePct, 0);
  checkInvariants(rig.db, 'T12');
});

test('T13: randomized 12,000-scan property test — invariants always hold', () => {
  const rig = new Rig({ idealCycleTimeSec: 2.5, oeeTargetPct: 60 });
  rig.inputs.EStop_OK = true;
  rig.inputs.DoorClosed = true;
  rig.inputs.AutoMode = true;

  // Deterministic PRNG (xorshift32) so failures are reproducible.
  let seed = 0x9e3779b9;
  const rnd = () => {
    seed ^= seed << 13; seed >>>= 0;
    seed ^= seed >>> 17;
    seed ^= seed << 5; seed >>>= 0;
    return seed / 0x100000000;
  };

  const prevInputs = rig.plc.inputs;
  const coverage = { running: 0, unplanned: 0, planned: 0, parts: 0, stops: 0, resets: 0, reasons: new Set() };
  let tMs = 0;
  let prevPlanned = 0;
  let prevReset = false;

  for (let i = 0; i < 12000; i++) {
    // Occasionally flip level inputs; pulses are cleared after each scan unless re-triggered.
    for (const k of ['EStop_OK', 'DoorClosed', 'AutoMode', 'FaultActive', 'MaterialLow', 'QualityHold', 'PlannedBreak', 'PartOK']) {
      if (rnd() < 0.018) prevInputs[k] = rnd() < (k === 'PartOK' || k === 'AutoMode' || k === 'EStop_OK' || k === 'DoorClosed' ? 0.85 : 0.3);
    }
    for (const k of ['StartPB', 'StopPB', 'ShiftStartPB', 'ShiftEndPB', 'ResetPB', 'CycleDone']) {
      prevInputs[k] = rnd() < 0.022;
    }

    const clock = tMs % 1000 >= 500; // one rising edge per simulated second
    const snap = rig.scan(clock, 100);
    const D = snap.db;

    checkInvariants(D, `random scan ${i}`);
    if (!D.shiftActive) {
      // Without an active shift, planned time can only freeze or be cleared, never increase.
      assert.ok(D.plannedTimeSec <= prevPlanned + 1e-9, `plannedTime increased without an active shift at scan ${i}`);
    }
    prevPlanned = D.plannedTimeSec;
    if (D.resetActive && !prevReset) coverage.resets++;
    prevReset = D.resetActive;

    if (D.machineRunning) coverage.running++;
    if (D.unplannedStop) { coverage.unplanned++; coverage.reasons.add(D.activeStopReason); }
    if (D.plannedStopActive) coverage.planned++;
    if (D.totalCount > 0) coverage.parts = D.totalCount;
    if (D.unplannedStopCount > 0) coverage.stops = D.unplannedStopCount;
    tMs += 100;
  }

  // The random run must actually exercise every part of the state machine.
  assert.ok(coverage.running > 100, `running scans: ${coverage.running}`);
  assert.ok(coverage.unplanned > 100, `unplanned scans: ${coverage.unplanned}`);
  assert.ok(coverage.planned > 20, `planned scans: ${coverage.planned}`);
  assert.ok(coverage.parts > 0, 'at least one part was counted');
  assert.ok(coverage.stops > 0, 'at least one unplanned stop was counted');
  assert.ok(coverage.resets > 0, 'at least one session reset occurred');
  for (const r of [1, 2, 3, 4, 5, 6]) assert.ok(coverage.reasons.has(r), `reason ${r} was exercised`);
});
