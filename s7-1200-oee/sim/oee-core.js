'use strict';

/**
 * Scan-faithful JavaScript model of the S7-1200 Machine OEE ladder program.
 *
 * Every scan executes the same 50 networks, in the same order, as
 * docs/OEE_LADDER.md. It is used by:
 *   - the automated test-suite (sim/oee-core.test.js)
 *   - the zero-dependency live simulator / HMI (sim/server.js)
 *
 * It is NOT PLC code. The authoritative PLC program is the 50-network LAD
 * reference in docs/OEE_LADDER.md.
 *
 * Usage:
 *   const { OeePlc } = require('./oee-core');
 *   const plc = new OeePlc();
 *   plc.inputs.ShiftStartPB = true; plc.scan(false, 10);  // one PLC scan
 *   plc.scan(true, 10);                                   // 1 Hz rising edge -> +1.0 s
 */

const { REASON_LABELS, REASON_SHORT } = require('../plc/project');

const TON_PT_MS = 3600000; // T#1h

function defaultInputs() {
  return {
    EStop_OK: true, // I0.0  NC field contact: 1 = healthy
    DoorClosed: true, // I0.1
    StartPB: false, // I0.2
    StopPB: false, // I0.3
    AutoMode: true, // I0.4
    CycleDone: false, // I0.5
    PartOK: true, // I0.6
    FaultActive: false, // I0.7
    MaterialLow: false, // I1.0
    QualityHold: false, // I1.1
    PlannedBreak: false, // I1.2
    ShiftStartPB: false, // I1.3
    ShiftEndPB: false, // I1.4
    ResetPB: false, // I1.5
  };
}

function defaultDb() {
  return {
    // setpoints
    idealCycleTimeSec: 13.5,
    oeeTargetPct: 85.0,
    // time registers
    plannedTimeSec: 0,
    plannedProdTimeSec: 0,
    runTimeSec: 0,
    plannedStopTimeSec: 0,
    unplannedStopTimeSec: 0,
    currentStopTimeSec: 0,
    downtimeReason1Sec: 0,
    downtimeReason2Sec: 0,
    downtimeReason3Sec: 0,
    downtimeReason4Sec: 0,
    downtimeReason5Sec: 0,
    downtimeReason6Sec: 0,
    // KPIs
    availabilityPct: 0,
    performancePct: 0,
    qualityPct: 0,
    oeePct: 0,
    rejectRatePct: 0,
    cycleTimeSec: 0,
    // counters
    totalCount: 0,
    goodCount: 0,
    rejectCount: 0,
    unplannedStopCount: 0,
    plannedStopCount: 0,
    stopCountReason1: 0,
    stopCountReason2: 0,
    stopCountReason3: 0,
    stopCountReason4: 0,
    stopCountReason5: 0,
    stopCountReason6: 0,
    // reasons
    activeStopReason: 0,
    lastStopReason: 0,
    // status bools
    shiftActive: false,
    machineRunning: false,
    plannedStopActive: false,
    unplannedStop: false,
    oeeTargetMet: false,
    idealCycleValid: false,
    ready: false,
    faultActive: false,
    materialLow: false,
    qualityHold: false,
    plannedBreak: false,
    resetActive: false,
    eStopOk: true,
    doorClosed: true,
    autoMode: false,
  };
}

class OeePlc {
  /**
   * @param {object} [opts]
   * @param {number} [opts.idealCycleTimeSec]
   * @param {number} [opts.oeeTargetPct]
   */
  constructor(opts = {}) {
    this.db = defaultDb();
    this.inputs = defaultInputs();
    this.mem = {
      Tick1s: false,
      CycleDoneEdge: false,
      CyclePulse: false,
      ResetActive: false,
      UnplannedStopEdge: false,
      PlannedStopEdge: false,
      ResetCycleTimer: false,
    };
    this.outputs = { RunningLamp: false, UnplannedStopLamp: false, PlannedStopLamp: false, ShiftActiveLamp: false };
    this.ton = { etMs: 0, q: false };
    this._rt = { hz: false, cycleDone: false, unplanned: false, planned: false };
    this.scanCount = 0;
    this.simTimeMs = 0;

    if (opts.idealCycleTimeSec !== undefined) this.db.idealCycleTimeSec = Number(opts.idealCycleTimeSec);
    if (opts.oeeTargetPct !== undefined) this.db.oeeTargetPct = Number(opts.oeeTargetPct);
  }

  /**
   * Execute one OB1 scan.
   * @param {boolean} clock1Hz - level of the 1 Hz clock memory bit during this scan
   * @param {number} [dtMs=10] - elapsed time since the previous scan (TON time base)
   * @returns {object} snapshot { db, mem, inputs, outputs, ton }
   */
  scan(clock1Hz = false, dtMs = 10) {
    const I = this.inputs;
    const D = this.db;
    const M = this.mem;
    const dt = Math.max(0, Number.isFinite(dtMs) ? dtMs : 0);
    this.scanCount += 1;
    this.simTimeMs += dt;

    // ===================== SECTION 1 — session, state, edges =====================
    // N1 — ResetActive
    M.ResetActive = !D.shiftActive && (I.ResetPB || (I.ShiftStartPB && !I.ShiftEndPB));

    // N2 — shiftActive latch
    D.shiftActive = (I.ShiftStartPB || D.shiftActive) && !I.ShiftEndPB && (!I.ResetPB || D.shiftActive);

    // N3 — machineRunning latch
    D.machineRunning =
      (I.StartPB || D.machineRunning) &&
      D.shiftActive &&
      I.EStop_OK &&
      I.DoorClosed &&
      I.AutoMode &&
      !I.FaultActive &&
      !I.MaterialLow &&
      !I.QualityHold &&
      !I.PlannedBreak &&
      !I.StopPB;

    // N4 — operating-state flags
    D.plannedStopActive = D.shiftActive && I.PlannedBreak;
    D.unplannedStop = D.shiftActive && !I.PlannedBreak && !D.machineRunning;
    D.ready = I.EStop_OK && I.DoorClosed && I.AutoMode;

    // N5 — P contact on "Clock_1Hz" (edge memory M21.0) → Tick1s
    const c1 = !!clock1Hz;
    M.Tick1s = c1 && !this._rt.hz;
    this._rt.hz = c1;

    // N6 — P contact on CycleDone (edge memory M21.1) → CycleDoneEdge
    const cd = !!I.CycleDone;
    M.CycleDoneEdge = cd && !this._rt.cycleDone;
    this._rt.cycleDone = cd;

    // N7 — CyclePulse
    M.CyclePulse = M.CycleDoneEdge && D.machineRunning;

    // N8 — P contacts on unplannedStop / plannedStopActive (edge memories M21.2 / M21.3) → edges
    const us = !!D.unplannedStop;
    M.UnplannedStopEdge = us && !this._rt.unplanned;
    this._rt.unplanned = us;

    const ps = !!D.plannedStopActive;
    M.PlannedStopEdge = ps && !this._rt.planned;
    this._rt.planned = ps;

    // ===================== SECTION 2 — session reset (N9–N12) =====================
    if (M.ResetActive) {
      // N9 — time registers
      D.plannedTimeSec = 0;
      D.plannedProdTimeSec = 0;
      D.runTimeSec = 0;
      D.plannedStopTimeSec = 0;
      D.unplannedStopTimeSec = 0;
      D.currentStopTimeSec = 0;
      D.downtimeReason1Sec = 0;
      D.downtimeReason2Sec = 0;
      D.downtimeReason3Sec = 0;
      D.downtimeReason4Sec = 0;
      D.downtimeReason5Sec = 0;
      D.downtimeReason6Sec = 0;
      // N10 — production & stop counters
      D.totalCount = 0;
      D.goodCount = 0;
      D.rejectCount = 0;
      D.unplannedStopCount = 0;
      D.plannedStopCount = 0;
      D.stopCountReason1 = 0;
      D.stopCountReason2 = 0;
      D.stopCountReason3 = 0;
      D.stopCountReason4 = 0;
      D.stopCountReason5 = 0;
      D.stopCountReason6 = 0;
      // N11 — stop reasons
      D.activeStopReason = 0;
      D.lastStopReason = 0;
      // N12 — KPI & cycle-time fields
      D.availabilityPct = 0;
      D.performancePct = 0;
      D.qualityPct = 0;
      D.oeePct = 0;
      D.rejectRatePct = 0;
      D.cycleTimeSec = 0;
    }

    // ===================== SECTION 3 — time accounting (N13–N15) =====================
    if (M.Tick1s) {
      if (D.shiftActive) D.plannedTimeSec += 1;
      if (D.plannedStopActive) D.plannedStopTimeSec += 1;
      if (D.machineRunning) D.runTimeSec += 1;
      if (D.unplannedStop) D.unplannedStopTimeSec += 1;
      if (D.shiftActive && !D.machineRunning) D.currentStopTimeSec += 1;
    }

    // N14 — reset current stop clock
    if (D.machineRunning || !D.shiftActive) D.currentStopTimeSec = 0;

    // N15 — planned production time
    D.plannedProdTimeSec = D.runTimeSec + D.unplannedStopTimeSec;

    // ===================== SECTION 4 — production & cycle data (N16–N21) =====================
    // N16 — part counters
    if (M.CyclePulse) {
      D.totalCount += 1;
      if (I.PartOK) D.goodCount += 1;
      else D.rejectCount += 1;
    }

    // N17–N19 — capture cycle time before the TON is reset
    if (M.CyclePulse) {
      const tCycleMs = Math.floor(this.ton.etMs); // TIME_TO_DINT("TON_CycleTime".ET)
      const tCycleReal = tCycleMs; // DINT_TO_REAL
      D.cycleTimeSec = tCycleReal / 1000.0; // DIV 1000.0
    }

    // N20 — reset timer request (one-scan coil)
    M.ResetCycleTimer = M.CyclePulse;

    // N21 — TON "TON_CycleTime" (PT = T#1h)
    const tonIn = D.machineRunning && !M.ResetCycleTimer;
    if (!tonIn) {
      this.ton.etMs = 0;
      this.ton.q = false;
    } else {
      this.ton.etMs = Math.min(TON_PT_MS, this.ton.etMs + dt);
      this.ton.q = this.ton.etMs >= TON_PT_MS;
    }

    // ===================== SECTION 5 — stop events, reasons, Pareto (N22–N32) =====================
    // N22 — stop event counters
    if (M.UnplannedStopEdge) D.unplannedStopCount += 1;
    if (M.PlannedStopEdge) D.plannedStopCount += 1;

    // N23 — clear active reason while not in an unplanned stop
    if (!D.unplannedStop) D.activeStopReason = 0;

    // N24 — default reason 6 while not already latched to a specific cause
    if (D.unplannedStop && (D.activeStopReason === 0 || D.activeStopReason === 6)) D.activeStopReason = 6;

    // N25–N29 — priority overrides (last true one wins)
    if (D.unplannedStop && I.MaterialLow) D.activeStopReason = 4;
    if (D.unplannedStop && I.QualityHold) D.activeStopReason = 5;
    if (D.unplannedStop && I.FaultActive) D.activeStopReason = 3;
    if (D.unplannedStop && !I.DoorClosed) D.activeStopReason = 2;
    if (D.unplannedStop && !I.EStop_OK) D.activeStopReason = 1;

    // N30 — remember last stop reason
    if (D.unplannedStop && D.activeStopReason !== 0) D.lastStopReason = D.activeStopReason;

    // N31 — downtime seconds by reason
    if (M.Tick1s && D.unplannedStop) {
      const r = D.activeStopReason;
      if (r === 1) D.downtimeReason1Sec += 1;
      else if (r === 2) D.downtimeReason2Sec += 1;
      else if (r === 3) D.downtimeReason3Sec += 1;
      else if (r === 4) D.downtimeReason4Sec += 1;
      else if (r === 5) D.downtimeReason5Sec += 1;
      else if (r === 6) D.downtimeReason6Sec += 1;
    }

    // N32 — stop event count by reason
    if (M.UnplannedStopEdge) {
      const r = D.activeStopReason;
      if (r === 1) D.stopCountReason1 += 1;
      else if (r === 2) D.stopCountReason2 += 1;
      else if (r === 3) D.stopCountReason3 += 1;
      else if (r === 4) D.stopCountReason4 += 1;
      else if (r === 5) D.stopCountReason5 += 1;
      else if (r === 6) D.stopCountReason6 += 1;
    }

    // ===================== SECTION 6 — OEE calculation (N33–N48) =====================
    // N33 — defaults
    D.availabilityPct = 0;
    D.performancePct = 0;
    D.qualityPct = 0;
    D.oeePct = 0;
    D.rejectRatePct = 0;

    // N34 — DINT → REAL conversions
    const tCountReal = D.totalCount;
    const tGoodReal = D.goodCount;
    let tRatio = 0; // #t_Ratio (a Temp variable that survives across networks within one OB1 scan)

    // N35–N36 — Availability
    if (D.plannedProdTimeSec > 0) {
      tRatio = D.runTimeSec / D.plannedProdTimeSec;
      D.availabilityPct = tRatio * 100.0;
    }

    // N37–N40 — Performance
    if (D.runTimeSec > 0 && D.totalCount > 0 && D.idealCycleTimeSec > 0) {
      tRatio = D.idealCycleTimeSec * tCountReal;
      tRatio = tRatio * 100.0;
      tRatio = tRatio / D.runTimeSec;
      D.performancePct = Math.min(tRatio, 100.0);
    }

    // N41–N44 — Quality & reject rate
    if (D.totalCount > 0) {
      tRatio = tGoodReal / tCountReal;
      tRatio = tRatio * 100.0;
      D.qualityPct = Math.min(tRatio, 100.0);
      D.rejectRatePct = 100.0 - D.qualityPct;
    }

    // N45–N47 — OEE
    if (D.plannedProdTimeSec > 0) {
      tRatio = D.availabilityPct * D.performancePct;
      tRatio = tRatio * D.qualityPct;
      D.oeePct = tRatio / 10000.0;
    }

    // N48 — OEE status flags
    D.oeeTargetMet = D.oeeTargetPct > 0.0 && D.oeePct >= D.oeeTargetPct;
    D.idealCycleValid = D.idealCycleTimeSec > 0.0;

    // ===================== SECTION 7 — mirrors & lamps (N49–N50) =====================
    // N49 — input status mirrors
    D.faultActive = !!I.FaultActive;
    D.materialLow = !!I.MaterialLow;
    D.qualityHold = !!I.QualityHold;
    D.plannedBreak = !!I.PlannedBreak;
    D.resetActive = M.ResetActive;
    D.eStopOk = !!I.EStop_OK;
    D.doorClosed = !!I.DoorClosed;
    D.autoMode = !!I.AutoMode;

    // N50 — panel lamps
    this.outputs.RunningLamp = D.machineRunning;
    this.outputs.UnplannedStopLamp = D.unplannedStop;
    this.outputs.PlannedStopLamp = D.plannedStopActive;
    this.outputs.ShiftActiveLamp = D.shiftActive;

    return this.snapshot();
  }

  /** Plain deep-enough copy of the current state. */
  snapshot() {
    return {
      ts: Date.now(),
      simTimeMs: this.simTimeMs,
      scanCount: this.scanCount,
      db: { ...this.db },
      mem: { ...this.mem },
      inputs: { ...this.inputs },
      outputs: { ...this.outputs },
      ton: { etMs: this.ton.etMs, q: this.ton.q },
    };
  }
}

/** Format seconds as hh:mm:ss (for the simulator UI and tests). */
function formatDuration(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

module.exports = { OeePlc, defaultInputs, defaultDb, formatDuration, REASON_LABELS, REASON_SHORT, TON_PT_MS };
