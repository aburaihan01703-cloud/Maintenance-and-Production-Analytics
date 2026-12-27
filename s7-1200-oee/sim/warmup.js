'use strict';

/**
 * Deterministic 42-minute demo shift for the live simulator.
 *
 * It runs the same 50-network model (sim/oee-core.js) through a scripted shift
 * with production, planned breaks and unplanned stops, so the dashboard opens
 * with realistic OEE, runtime and downtime Pareto data instead of all zeros.
 *
 * This is only a demo-data generator. The PLC ladder program never contains
 * any of these scripted events.
 */

const { OeePlc } = require('./oee-core');
const { REASON_LABELS } = require('../plc/project');

const WARMUP_SEC = 2520; // 42 minutes
const STEP_MS = 100;

// mulberry32 — small deterministic PRNG so every start shows the same demo shift.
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

/**
 * Scripted shift timeline (simulated seconds from shift start).
 * set  -> level inputs; pulse -> held TRUE for 0.2 s (two scans).
 */
const TIMELINE = [
  { t: 0.0, set: { ShiftStartPB: true, StartPB: true } },
  { t: 0.2, set: { ShiftStartPB: false, StartPB: false } },

  // Fault 180 s → 220 s, restart delayed to 232 s (root cause stays 3)
  { t: 180.0, set: { FaultActive: true } },
  { t: 220.0, set: { FaultActive: false } },
  { t: 232.0, pulse: 'StartPB' },

  // Planned break 420 s → 520 s, restart at 530 s (10 s unplanned reason 6 afterwards)
  { t: 420.0, set: { PlannedBreak: true } },
  { t: 520.0, set: { PlannedBreak: false } },
  { t: 530.0, pulse: 'StartPB' },

  // Guard door opened 640 s → 662 s, restart 670 s (reason 2)
  { t: 640.0, set: { DoorClosed: false } },
  { t: 662.0, set: { DoorClosed: true } },
  { t: 670.0, pulse: 'StartPB' },

  // Material shortage 780 s → 805 s, restart 812 s (reason 4)
  { t: 780.0, set: { MaterialLow: true } },
  { t: 805.0, set: { MaterialLow: false } },
  { t: 812.0, pulse: 'StartPB' },

  // Manual stop 1080 s, restart 1118 s (reason 6)
  { t: 1080.0, pulse: 'StopPB' },
  { t: 1118.0, pulse: 'StartPB' },

  // E-stop 1420 s → 1448 s, restart 1460 s (reason 1)
  { t: 1420.0, set: { EStop_OK: false } },
  { t: 1448.0, set: { EStop_OK: true } },
  { t: 1460.0, pulse: 'StartPB' },

  // Fault 1750 s → 1802 s, restart 1815 s (reason 3)
  { t: 1750.0, set: { FaultActive: true } },
  { t: 1802.0, set: { FaultActive: false } },
  { t: 1815.0, pulse: 'StartPB' },

  // Planned break 2100 s → 2200 s, restart 2208 s (8 s unplanned reason 6 afterwards)
  { t: 2100.0, set: { PlannedBreak: true } },
  { t: 2200.0, set: { PlannedBreak: false } },
  { t: 2208.0, pulse: 'StartPB' },

  // Quality hold 2350 s → 2370 s, restart 2372 s (reason 5)
  { t: 2350.0, set: { QualityHold: true } },
  { t: 2370.0, set: { QualityHold: false } },
  { t: 2372.0, pulse: 'StartPB' },
];

/**
 * Run the demo shift on the supplied OeePlc instance and leave it running at
 * t = 42:00 with the shift active and the machine producing.
 *
 * @param {OeePlc} [plc]
 * @returns {{ plc: OeePlc, events: Array<{simT:number, kind:string, text:string}>, shiftSec:number }}
 */
function warmUpDemo(plc = new OeePlc()) {
  const rng = mulberry32(0x0ee2026);
  const I = plc.inputs;

  // Clean, ready machine.
  Object.assign(I, {
    EStop_OK: true,
    DoorClosed: true,
    StartPB: false,
    StopPB: false,
    AutoMode: true,
    CycleDone: false,
    PartOK: true,
    FaultActive: false,
    MaterialLow: false,
    QualityHold: false,
    PlannedBreak: false,
    ShiftStartPB: false,
    ShiftEndPB: false,
    ResetPB: false,
  });
  plc.scan(false, 0);

  const events = [];
  const pulseUntil = new Map();
  let ti = 0;
  let nextCycleAt = Infinity;
  let cycleUntil = -1;

  const clearPulse = (name) => {
    I[name] = false;
    pulseUntil.delete(name);
  };

  for (let step = 0; step * STEP_MS < WARMUP_SEC * 1000; step++) {
    const t = (step * STEP_MS) / 1000;

    // Release timeline pulses that have expired.
    for (const [name, until] of [...pulseUntil.entries()]) {
      if (t >= until - 1e-9) clearPulse(name);
    }

    // Apply scheduled actions due at this scan.
    while (ti < TIMELINE.length && TIMELINE[ti].t <= t + 1e-9) {
      const ev = TIMELINE[ti++];
      if (ev.set) Object.assign(I, ev.set);
      if (ev.pulse) {
        I[ev.pulse] = true;
        pulseUntil.set(ev.pulse, t + 0.2);
      }
    }

    // Release the auto-cycle pulse after 0.2 s.
    if (I.CycleDone && t >= cycleUntil - 1e-9) I.CycleDone = false;

    // Start a new cycle when the machine is running and the next cycle is due.
    if (plc.db.machineRunning && t >= nextCycleAt - 1e-9 && !I.CycleDone) {
      I.PartOK = rng() > 0.03; // 97 % good parts
      I.CycleDone = true;
      cycleUntil = t + 0.2;
      nextCycleAt = t + 15.2 + rng() * 0.9; // realistic cycle: 15.2–16.1 s
      if (cycleUntil > WARMUP_SEC) cycleUntil = WARMUP_SEC + 1; // resolved by final cleanup
    }

    // Clock memory bit: one rising edge per simulated second (TRUE during 0.5–1.0 s).
    const clock = ((step * STEP_MS) % 1000) >= 500;
    const before = { ...plc.db };
    plc.scan(clock, STEP_MS);
    const D = plc.db;

    // Event log (shift-relative time).
    const simT = Math.round(t * 10) / 10;
    if (!before.shiftActive && D.shiftActive) events.push({ simT, kind: 'shift', text: 'Shift started — previous session cleared' });
    if (before.shiftActive && !D.shiftActive) events.push({ simT, kind: 'shift', text: 'Shift ended — data frozen' });
    if (!before.machineRunning && D.machineRunning) {
      const cause = before.unplannedStop && before.activeStopReason ? ` — stop cause: ${REASON_LABELS[before.activeStopReason]}` : '';
      events.push({ simT, kind: 'run', text: `Machine running${cause}` });
    }
    if (!before.unplannedStop && D.unplannedStop) {
      events.push({ simT, kind: 'stop', text: `Unplanned stop: ${REASON_LABELS[D.activeStopReason] || 'reason ' + D.activeStopReason}` });
    }
    if (!before.plannedStopActive && D.plannedStopActive) events.push({ simT, kind: 'planned', text: 'Planned break started' });
    if (before.plannedStopActive && !D.plannedStopActive) events.push({ simT, kind: 'planned', text: 'Planned break ended' });
    if (D.totalCount > before.totalCount) {
      const rejected = D.rejectCount > before.rejectCount;
      events.push({
        simT,
        kind: rejected ? 'reject' : 'good',
        text: `${rejected ? 'Reject' : 'Good'} part counted (cycle ${D.cycleTimeSec.toFixed(2)} s) — total ${D.totalCount}`,
      });
    }

    // Detect a new run start and schedule the first automatic cycle of that run.
    if (!before.machineRunning && D.machineRunning) {
      nextCycleAt = t + 0.1 + 15.2 + rng() * 0.8;
    }
  }

  // Clean transient inputs; hand a running, shift-active machine to the live loop.
  for (const k of [...pulseUntil.keys()]) clearPulse(k);
  I.CycleDone = false;
  I.PartOK = true;

  // When the next simulated part would have been due after the warm-up window.
  const delay = Number.isFinite(nextCycleAt)
    ? Math.min(20, Math.max(0.5, nextCycleAt - WARMUP_SEC))
    : 15.5;

  return { plc, events, shiftSec: WARMUP_SEC, nextCycleDelaySec: delay };
}

module.exports = { warmUpDemo, WARMUP_SEC, TIMELINE };

// Allow running directly to inspect the warm-up result: node sim/warmup.js
if (require.main === module) {
  const { plc, events } = warmUpDemo();
  const d = plc.db;
  console.log('Warm-up demo shift (42 min)');
  console.log({
    shiftActive: d.shiftActive, machineRunning: d.machineRunning,
    plannedTimeSec: d.plannedTimeSec, plannedProdTimeSec: d.plannedProdTimeSec,
    runTimeSec: d.runTimeSec, unplannedStopTimeSec: d.unplannedStopTimeSec, plannedStopTimeSec: d.plannedStopTimeSec,
    totalCount: d.totalCount, goodCount: d.goodCount, rejectCount: d.rejectCount,
    availabilityPct: +d.availabilityPct.toFixed(2), performancePct: +d.performancePct.toFixed(2),
    qualityPct: +d.qualityPct.toFixed(2), oeePct: +d.oeePct.toFixed(2),
    activeStopReason: d.activeStopReason, lastStopReason: d.lastStopReason,
    unplannedStopCount: d.unplannedStopCount, plannedStopCount: d.plannedStopCount,
  });
  console.log('Last 8 events:');
  for (const e of events.slice(-8)) console.log(`  +${e.simT}s  [${e.kind}] ${e.text}`);
}
