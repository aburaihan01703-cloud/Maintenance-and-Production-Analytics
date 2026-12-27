'use strict';

/**
 * Project master data for the S7-1200 Machine OEE ladder program.
 * This file is the single source of truth for:
 *   - tools/build-docs.js  -> docs/OEE_LADDER.md + docs/ladder.html
 *   - sim/server.js        -> labels / metadata for the browser simulator
 *   - sim/oee-core.js      -> reason labels + defaults
 */

const META = {
  id: 's7-1200-oee',
  title: 'S7-1200 Machine OEE',
  subtitle: 'Shift OEE, production data, runtime and downtime — pure Ladder (LAD) for Siemens SIMATIC S7-1200',
  controller: 'Siemens SIMATIC S7-1200 · CPU 1214C / 1215C (FW V4.4+)',
  software: 'TIA Portal V16 or newer (LAD)',
  program: 'OB1 "Main" · LAD · 50 networks',
  dataBlock: 'DB1 "OEE_Data" · non-optimized · 130 bytes',
  timeBase: '1 Hz clock-memory pulse (P contact) + 1 ms TON for cycle time',
  version: '1.0.0',
};

const SECTION_LIST = [
  {
    id: 'session',
    no: '1',
    title: 'Session, machine state & edge detection',
    range: 'Networks 1–8',
    blurb: 'Shift latch, automatic session reset, run latch, stop states and the edge detectors that drive everything else.',
  },
  {
    id: 'reset',
    no: '2',
    title: 'Session reset',
    range: 'Networks 9–12',
    blurb: 'Clears the previous shift on Start Shift (idle) or on ResetPB while idle. Ignored while a shift is active. Setpoints are never cleared.',
  },
  {
    id: 'time',
    no: '3',
    title: 'Time accounting',
    range: 'Networks 13–15',
    blurb: 'Adds exactly 1.0 s per 1 Hz pulse to planned, run, planned-stop and unplanned-stop registers. Planned production time is derived as Run + Unplanned Stop.',
  },
  {
    id: 'production',
    no: '4',
    title: 'Production & cycle data',
    range: 'Networks 16–21',
    blurb: 'Counts valid parts, good / reject split, measures cycle time with a TON, and resets the timer for the next cycle.',
  },
  {
    id: 'downtime',
    no: '5',
    title: 'Stop events, reasons & downtime Pareto',
    range: 'Networks 22–32',
    blurb: 'Counts stop events, latches the stop cause with a fixed priority, and accumulates seconds and event counts for each of the six reasons.',
  },
  {
    id: 'kpi',
    no: '6',
    title: 'OEE calculation',
    range: 'Networks 33–48',
    blurb: 'Availability, Performance, Quality, Reject Rate and OEE, computed every scan in LAD with limit handling for division by zero and >100 % performance.',
  },
  {
    id: 'outputs',
    no: '7',
    title: 'HMI status mirrors & lamps',
    range: 'Networks 49–50',
    blurb: 'Mirrors the raw inputs into DB1 for the HMI and drives four optional panel lamps from the four operating states.',
  },
];

const INPUTS = [
  { address: 'I0.0', symbol: 'EStop_OK', field: 'NC contact (1 = circuit healthy)', role: 'Drops machineRunning and ShiftActive-running when 0. Stop reason 1.', kind: 'Safety' },
  { address: 'I0.1', symbol: 'DoorClosed', field: 'NO contact (1 = guard closed)', role: 'Drops machineRunning when 0. Stop reason 2.', kind: 'Safety' },
  { address: 'I0.2', symbol: 'StartPB', field: 'NO momentary pushbutton', role: 'Sets the machineRunning latch if all run conditions are healthy.', kind: 'Control' },
  { address: 'I0.3', symbol: 'StopPB', field: 'NO momentary pushbutton', role: 'Breaks the machineRunning latch while pressed. No stop reason input is latched for it -> reason 6 unless a higher-priority cause is active.', kind: 'Control' },
  { address: 'I0.4', symbol: 'AutoMode', field: 'Selector (1 = AUTO)', role: 'Must be 1 to run; mirrored to DB1.autoMode.', kind: 'Control' },
  { address: 'I0.5', symbol: 'CycleDone', field: 'NO, one pulse per completed cycle', role: 'Rising edge = one part produced. Filtered by machineRunning (N7).', kind: 'Production' },
  { address: 'I0.6', symbol: 'PartOK', field: 'Level (1 = good, 0 = reject)', role: 'Sampled in the same scan as the CycleDone rising edge.', kind: 'Production' },
  { address: 'I0.7', symbol: 'FaultActive', field: 'NO (1 = machine / drive fault)', role: 'Drops machineRunning. Stop reason 3.', kind: 'Stop cause' },
  { address: 'I1.0', symbol: 'MaterialLow', field: 'NO (1 = material shortage)', role: 'Drops machineRunning. Stop reason 4.', kind: 'Stop cause' },
  { address: 'I1.1', symbol: 'QualityHold', field: 'NO (1 = quality hold / blocked)', role: 'Drops machineRunning. Stop reason 5.', kind: 'Stop cause' },
  { address: 'I1.2', symbol: 'PlannedBreak', field: 'Selector (1 = planned stop)', role: 'Planned downtime (break, no demand, planned maintenance). Drops machineRunning; time goes to plannedStopTimeSec, not unplanned.', kind: 'Planned stop' },
  { address: 'I1.3', symbol: 'ShiftStartPB', field: 'NO momentary pushbutton (or HMI bit)', role: 'Sets shiftActive. Starting from idle automatically clears the previous shift data.', kind: 'Session' },
  { address: 'I1.4', symbol: 'ShiftEndPB', field: 'NO momentary pushbutton (or HMI bit)', role: 'Resets shiftActive and machineRunning; all session values freeze. Has priority over ShiftStartPB.', kind: 'Session' },
  { address: 'I1.5', symbol: 'ResetPB', field: 'NO momentary pushbutton (or HMI bit)', role: 'Clears session data only while shiftActive = 0; ignored during an active shift.', kind: 'Session' },
];

const OUTPUTS = [
  { address: 'Q0.0', symbol: 'RunningLamp', role: 'machineRunning = 1' },
  { address: 'Q0.1', symbol: 'UnplannedStopLamp', role: 'unplannedStop = 1' },
  { address: 'Q0.2', symbol: 'PlannedStopLamp', role: 'plannedStopActive = 1' },
  { address: 'Q0.3', symbol: 'ShiftActiveLamp', role: 'shiftActive = 1' },
];

const MEMORY = [
  { address: 'M20.0', symbol: 'Tick1s', role: 'One-scan pulse on every rising edge of "Clock_1Hz" (once per second).' },
  { address: 'M20.1', symbol: 'CycleDoneEdge', role: 'One-scan pulse on the rising edge of CycleDone (I0.5).' },
  { address: 'M20.2', symbol: 'CyclePulse', role: 'CycleDoneEdge AND machineRunning = valid part pulse.' },
  { address: 'M20.3', symbol: 'ResetActive', role: 'Session clear is active (idle reset, or the first scan of a new shift from idle).' },
  { address: 'M20.4', symbol: 'UnplannedStopEdge', role: 'One-scan pulse when unplannedStop rises.' },
  { address: 'M20.5', symbol: 'PlannedStopEdge', role: 'One-scan pulse when plannedStopActive rises.' },
  { address: 'M20.6', symbol: 'ResetCycleTimer', role: 'TRUE for the CyclePulse scan; resets TON_CycleTime after the cycle time has been captured.' },
  { address: 'M20.7', symbol: '(spare)', role: 'Not used. Keep MB20 free of other logic.' },
  { address: 'M21.0', symbol: 'Edge_1Hz', role: 'Edge memory bit of the positive-edge contact (P) on "Clock_1Hz" in N5. Use only here.' },
  { address: 'M21.1', symbol: 'Edge_CycleDone', role: 'Edge memory bit of the P contact on I0.5 CycleDone in N6. Use only here.' },
  { address: 'M21.2', symbol: 'Edge_UnplannedStop', role: 'Edge memory bit of the P contact on DB.unplannedStop in N8. Use only here.' },
  { address: 'M21.3', symbol: 'Edge_PlannedStop', role: 'Edge memory bit of the P contact on DB.plannedStopActive in N8. Use only here.' },
];

const INSTANCES = [
  { name: '"TON_CycleTime"', type: 'TON', purpose: 'The only IEC instance DB. Measures elapsed time between valid CyclePulse edges. PT = T#1h; ET is read by N17–N19 and reset via M20.6.' },
];

const TEMP_VARS = [
  { name: '#t_CycleMs', type: 'DINT', purpose: 'TON_CycleTime.ET converted from TIME to milliseconds (N17).' },
  { name: '#t_CycleReal', type: 'REAL', purpose: 'Cycle time in milliseconds as REAL (N18), divided by 1000 in N19.' },
  { name: '#t_CountReal', type: 'REAL', purpose: 'totalCount converted to REAL for the Performance formula (N34).' },
  { name: '#t_GoodReal', type: 'REAL', purpose: 'goodCount converted to REAL for the Quality formula (N34).' },
  { name: '#t_Ratio', type: 'REAL', purpose: 'Shared scratch REAL for the multi-step KPI networks (N35–N47). Networks execute top-to-bottom, so sequential reuse is safe.' },
];

/**
 * DB1 "OEE_Data" — non-optimized layout.
 * Every offset is a byte.bit offset. REAL / DINT must stay on 4-byte boundaries,
 * INT on 2-byte boundaries.
 */
const DB_LAYOUT = [
  { offset: '0.0', bytes: 4, name: 'idealCycleTimeSec', type: 'REAL', access: 'HMI R/W', start: '13.5', purpose: 'Ideal cycle time for Performance (seconds). Set to 0 to flag invalid master data.' },
  { offset: '4.0', bytes: 4, name: 'oeeTargetPct', type: 'REAL', access: 'HMI R/W', start: '85.0', purpose: 'OEE target in percent (0 disables targetMet).' },

  { offset: '8.0', bytes: 4, name: 'plannedTimeSec', type: 'REAL', access: 'R', start: '0.0', purpose: 'Total time while shiftActive = 1 (seconds).' },
  { offset: '12.0', bytes: 4, name: 'plannedProdTimeSec', type: 'REAL', access: 'R', start: '0.0', purpose: 'Planned Production Time = runTimeSec + unplannedStopTimeSec.' },
  { offset: '16.0', bytes: 4, name: 'runTimeSec', type: 'REAL', access: 'R', start: '0.0', purpose: 'Time while machineRunning = 1 (seconds).' },
  { offset: '20.0', bytes: 4, name: 'plannedStopTimeSec', type: 'REAL', access: 'R', start: '0.0', purpose: 'Time while plannedStopActive = 1 (seconds).' },
  { offset: '24.0', bytes: 4, name: 'unplannedStopTimeSec', type: 'REAL', access: 'R', start: '0.0', purpose: 'Time while unplannedStop = 1 (seconds).' },
  { offset: '28.0', bytes: 4, name: 'currentStopTimeSec', type: 'REAL', access: 'R', start: '0.0', purpose: 'Duration of the stop currently in progress (planned or unplanned). Resets to 0 when running or when the shift is inactive.' },

  { offset: '32.0', bytes: 4, name: 'downtimeReason1Sec', type: 'REAL', access: 'R', start: '0.0', purpose: 'Unplanned stop seconds attributed to reason 1 — Emergency stop.' },
  { offset: '36.0', bytes: 4, name: 'downtimeReason2Sec', type: 'REAL', access: 'R', start: '0.0', purpose: 'Unplanned stop seconds attributed to reason 2 — Guard door open.' },
  { offset: '40.0', bytes: 4, name: 'downtimeReason3Sec', type: 'REAL', access: 'R', start: '0.0', purpose: 'Unplanned stop seconds attributed to reason 3 — Machine fault.' },
  { offset: '44.0', bytes: 4, name: 'downtimeReason4Sec', type: 'REAL', access: 'R', start: '0.0', purpose: 'Unplanned stop seconds attributed to reason 4 — Material shortage.' },
  { offset: '48.0', bytes: 4, name: 'downtimeReason5Sec', type: 'REAL', access: 'R', start: '0.0', purpose: 'Unplanned stop seconds attributed to reason 5 — Quality hold.' },
  { offset: '52.0', bytes: 4, name: 'downtimeReason6Sec', type: 'REAL', access: 'R', start: '0.0', purpose: 'Unplanned stop seconds attributed to reason 6 — Stopped / manual / awaiting start.' },

  { offset: '56.0', bytes: 4, name: 'availabilityPct', type: 'REAL', access: 'R', start: '0.0', purpose: 'Availability = runTimeSec / plannedProdTimeSec × 100.' },
  { offset: '60.0', bytes: 4, name: 'performancePct', type: 'REAL', access: 'R', start: '0.0', purpose: 'Performance = min(100, idealCycleTimeSec × totalCount × 100 / runTimeSec).' },
  { offset: '64.0', bytes: 4, name: 'qualityPct', type: 'REAL', access: 'R', start: '0.0', purpose: 'Quality = min(100, goodCount / totalCount × 100).' },
  { offset: '68.0', bytes: 4, name: 'oeePct', type: 'REAL', access: 'R', start: '0.0', purpose: 'OEE = availabilityPct × performancePct × qualityPct / 10000.' },
  { offset: '72.0', bytes: 4, name: 'rejectRatePct', type: 'REAL', access: 'R', start: '0.0', purpose: 'Reject rate = 100 − qualityPct (0 when no parts).' },
  { offset: '76.0', bytes: 4, name: 'cycleTimeSec', type: 'REAL', access: 'R', start: '0.0', purpose: 'Last valid cycle time between two CycleDone pulses (seconds), measured by "TON_CycleTime".' },

  { offset: '80.0', bytes: 4, name: 'totalCount', type: 'DINT', access: 'R', start: '0', purpose: 'Total parts counted on valid CyclePulse edges.' },
  { offset: '84.0', bytes: 4, name: 'goodCount', type: 'DINT', access: 'R', start: '0', purpose: 'Good parts: CyclePulse AND PartOK = 1.' },
  { offset: '88.0', bytes: 4, name: 'rejectCount', type: 'DINT', access: 'R', start: '0', purpose: 'Reject parts: CyclePulse AND PartOK = 0.' },
  { offset: '92.0', bytes: 4, name: 'unplannedStopCount', type: 'DINT', access: 'R', start: '0', purpose: 'Number of unplanned stop events in the session.' },
  { offset: '96.0', bytes: 4, name: 'plannedStopCount', type: 'DINT', access: 'R', start: '0', purpose: 'Number of planned stop events in the session.' },
  { offset: '100.0', bytes: 4, name: 'stopCountReason1', type: 'DINT', access: 'R', start: '0', purpose: 'Unplanned stop events attributed to reason 1 — Emergency stop.' },
  { offset: '104.0', bytes: 4, name: 'stopCountReason2', type: 'DINT', access: 'R', start: '0', purpose: 'Unplanned stop events attributed to reason 2 — Guard door open.' },
  { offset: '108.0', bytes: 4, name: 'stopCountReason3', type: 'DINT', access: 'R', start: '0', purpose: 'Unplanned stop events attributed to reason 3 — Machine fault.' },
  { offset: '112.0', bytes: 4, name: 'stopCountReason4', type: 'DINT', access: 'R', start: '0', purpose: 'Unplanned stop events attributed to reason 4 — Material shortage.' },
  { offset: '116.0', bytes: 4, name: 'stopCountReason5', type: 'DINT', access: 'R', start: '0', purpose: 'Unplanned stop events attributed to reason 5 — Quality hold.' },
  { offset: '120.0', bytes: 4, name: 'stopCountReason6', type: 'DINT', access: 'R', start: '0', purpose: 'Unplanned stop events attributed to reason 6 — Stopped / manual / awaiting start.' },

  { offset: '124.0', bytes: 2, name: 'activeStopReason', type: 'INT', access: 'R', start: '0', purpose: '0 = no unplanned stop. Otherwise the latched cause (1–6) of the current unplanned stop.' },
  { offset: '126.0', bytes: 2, name: 'lastStopReason', type: 'INT', access: 'R', start: '0', purpose: 'Cause of the current / most recent unplanned stop; retained after restart until the next stop or reset.' },

  { offset: '128.0', bytes: 1, name: 'shiftActive', type: 'BOOL', access: 'R', start: 'FALSE', purpose: 'Shift latch.' },
  { offset: '128.1', bytes: 1, name: 'machineRunning', type: 'BOOL', access: 'R', start: 'FALSE', purpose: 'Machine run latch.' },
  { offset: '128.2', bytes: 1, name: 'plannedStopActive', type: 'BOOL', access: 'R', start: 'FALSE', purpose: 'shiftActive AND PlannedBreak.' },
  { offset: '128.3', bytes: 1, name: 'unplannedStop', type: 'BOOL', access: 'R', start: 'FALSE', purpose: 'shiftActive AND NOT PlannedBreak AND NOT machineRunning.' },
  { offset: '128.4', bytes: 1, name: 'oeeTargetMet', type: 'BOOL', access: 'R', start: 'FALSE', purpose: 'oeeTargetPct > 0 AND oeePct >= oeeTargetPct.' },
  { offset: '128.5', bytes: 1, name: 'idealCycleValid', type: 'BOOL', access: 'R', start: 'FALSE', purpose: 'idealCycleTimeSec > 0.' },
  { offset: '128.6', bytes: 1, name: 'ready', type: 'BOOL', access: 'R', start: 'FALSE', purpose: 'EStop_OK AND DoorClosed AND AutoMode.' },
  { offset: '128.7', bytes: 1, name: 'faultActive', type: 'BOOL', access: 'R', start: 'FALSE', purpose: 'Mirror of I0.7 FaultActive.' },
  { offset: '129.0', bytes: 1, name: 'materialLow', type: 'BOOL', access: 'R', start: 'FALSE', purpose: 'Mirror of I1.0 MaterialLow.' },
  { offset: '129.1', bytes: 1, name: 'qualityHold', type: 'BOOL', access: 'R', start: 'FALSE', purpose: 'Mirror of I1.1 QualityHold.' },
  { offset: '129.2', bytes: 1, name: 'plannedBreak', type: 'BOOL', access: 'R', start: 'FALSE', purpose: 'Mirror of I1.2 PlannedBreak.' },
  { offset: '129.3', bytes: 1, name: 'resetActive', type: 'BOOL', access: 'R', start: 'FALSE', purpose: 'Mirror of M20.3 ResetActive.' },
  { offset: '129.4', bytes: 1, name: 'eStopOk', type: 'BOOL', access: 'R', start: 'TRUE', purpose: 'Mirror of I0.0 EStop_OK.' },
  { offset: '129.5', bytes: 1, name: 'doorClosed', type: 'BOOL', access: 'R', start: 'TRUE', purpose: 'Mirror of I0.1 DoorClosed.' },
  { offset: '129.6', bytes: 1, name: 'autoMode', type: 'BOOL', access: 'R', start: 'FALSE', purpose: 'Mirror of I0.4 AutoMode.' },
  { offset: '129.7', bytes: 1, name: '(spare)', type: 'BOOL', access: '—', start: 'FALSE', purpose: 'Unused bit. DB ends at byte 129; total size 130 bytes.' },
];

const REASONS = [
  { code: 1, key: 'ESTOP', label: 'Emergency stop', input: 'I0.0 EStop_OK = 0', kind: 'Unplanned', timeField: 'downtimeReason1Sec', countField: 'stopCountReason1' },
  { code: 2, key: 'DOOR_OPEN', label: 'Guard door open', input: 'I0.1 DoorClosed = 0', kind: 'Unplanned', timeField: 'downtimeReason2Sec', countField: 'stopCountReason2' },
  { code: 3, key: 'MACHINE_FAULT', label: 'Machine fault', input: 'I0.7 FaultActive = 1', kind: 'Unplanned', timeField: 'downtimeReason3Sec', countField: 'stopCountReason3' },
  { code: 4, key: 'MATERIAL_LOW', label: 'Material shortage', input: 'I1.0 MaterialLow = 1', kind: 'Unplanned', timeField: 'downtimeReason4Sec', countField: 'stopCountReason4' },
  { code: 5, key: 'QUALITY_HOLD', label: 'Quality hold', input: 'I1.1 QualityHold = 1', kind: 'Unplanned', timeField: 'downtimeReason5Sec', countField: 'stopCountReason5' },
  { code: 0, key: 'NONE', label: 'No unplanned stop', input: '—', kind: '—', timeField: '—', countField: '—' },
  { code: 6, key: 'STOPPED', label: 'Stopped / manual / awaiting start', input: 'StopPB pressed, or shift active with no specific cause', kind: 'Unplanned', timeField: 'downtimeReason6Sec', countField: 'stopCountReason6' },
];

/** Reason code -> short label (codes 1..6). Used by the simulator / HMI. */
const REASON_LABELS = {
  1: 'Emergency stop',
  2: 'Guard door open',
  3: 'Machine fault',
  4: 'Material shortage',
  5: 'Quality hold',
  6: 'Stopped / awaiting start',
};

const REASON_SHORT = {
  1: 'E-STOP',
  2: 'DOOR OPEN',
  3: 'FAULT',
  4: 'MATERIAL',
  5: 'QUALITY HOLD',
  6: 'STOPPED / MANUAL',
};

const FORMULAS = [
  {
    key: 'planned',
    label: 'Planned Time',
    formula: 'plannedTimeSec += 1.0 s  while shiftActive',
    note: 'The whole shift clock, including planned stops.',
  },
  {
    key: 'ppt',
    label: 'Planned Production Time',
    formula: 'plannedProdTimeSec = runTimeSec + unplannedStopTimeSec',
    note: 'Equal to plannedTimeSec − plannedStopTimeSec, because each 1 Hz tick falls into exactly one bucket.',
  },
  {
    key: 'availability',
    label: 'Availability',
    formula: 'Availability % = runTimeSec / plannedProdTimeSec × 100',
    note: '0 when plannedProdTimeSec = 0. Never exceeds 100 % by construction.',
  },
  {
    key: 'performance',
    label: 'Performance',
    formula: 'Performance % = MIN(100, idealCycleTimeSec × totalCount × 100 / runTimeSec)',
    note: '0 when runTimeSec = 0, totalCount = 0 or idealCycleTimeSec ≤ 0. Clamped at 100 %; if the raw value exceeds 100 %, review the ideal cycle time master data.',
  },
  {
    key: 'quality',
    label: 'Quality',
    formula: 'Quality % = MIN(100, goodCount / totalCount × 100)',
    note: '0 when totalCount = 0. Reject Rate % = 100 − Quality %.',
  },
  {
    key: 'oee',
    label: 'OEE',
    formula: 'OEE % = Availability % × Performance % × Quality % / 10000',
    note: '0 when plannedProdTimeSec = 0. With percentages as whole numbers: 90 × 95 × 99 / 10000 = 84.645 %.',
  },
];

const ASSUMPTIONS = [
  'A shift is a manual session: press ShiftStartPB at the beginning and ShiftEndPB at the end. There is no real-time clock or calendar shift schedule in the PLC, so daylight-saving time and time zones cannot affect OEE.',
  'Starting a new shift from idle automatically clears the previous shift data on the first scan of the new shift. ResetPB clears data only while the shift is inactive; it is ignored during an active shift so production data cannot be wiped accidentally.',
  'All stop causes are active-high and drop the run latch. The operator must clear the cause and press StartPB again; there is no automatic restart after a fault, material shortage, quality hold or planned break.',
  'PlannedBreak is planned downtime and is excluded from Planned Production Time. Everything else while a shift is active and the machine is not running is unplanned downtime.',
  'The ideal cycle time and OEE target are DB1 setpoints written by the HMI. Start values are 13.5 s and 85.0 %.',
  'Time is accumulated on the 1 Hz clock-memory pulse (1.0 s resolution). For shift totals this is far below the noise of a real OEE number; cycle time is measured separately with a millisecond TON.',
  'The program is a measurement / OEE reference, not a safety function. The E-stop and guard-door signals are used for classification and run-latch interlocking only. Keep the machine\'s certified safety circuit independent.',
];

const TIA_STEPS = [
  {
    n: 1,
    title: 'Create the project and CPU',
    text: 'Create a new TIA Portal project, add your S7-1200 CPU (CPU 1214C or 1215C, FW V4.4 or newer), set its PROFINET IP address, and open OB1 "Main".',
  },
  {
    n: 2,
    title: 'Enable the clock memory byte',
    text: 'CPU properties → System and clock memory → enable clock memory and set the clock memory byte to MB10 (any free byte; MB20 is used by this program). TIA creates the system tag "Clock_1Hz"; use that symbolic tag in Network 5. Also enable "Permit access with PUT/GET communication from remote partner" if an HMI, dashboard or S7comm client will read DB1.',
  },
  {
    n: 3,
    title: 'Create PLC tags',
    text: 'Add the 14 digital inputs I0.0–I1.5, the four optional lamp outputs Q0.0–Q0.3, the memory bits M20.0–M20.6 and the four edge memory bits M21.0–M21.3 with the symbolic names from the I/O and memory tables. Consistent names make the ladder networks match this book one-to-one.',
  },
  {
    n: 4,
    title: 'Create DB1 "OEE_Data"',
    text: 'Add a global data block named OEE_Data, set its block number to 1, and uncheck "Optimized block access" (Properties → Attributes). Enter the variables in the exact order and data types of the DB layout table. Verify the Offset column matches (0.0, 4.0, … 124.0, 126.0, 128.0, 128.1 … 129.6). Enter start values 13.5 for idealCycleTimeSec, 85.0 for oeeTargetPct, TRUE for eStopOk and doorClosed (optional cosmetic mirrors); all other values start at 0 / FALSE.',
  },
  {
    n: 5,
    title: 'Declare OB1 Temp variables',
    text: 'Open OB1 → block interface → Temp. Add t_CycleMs (DINT), t_CycleReal (REAL), t_CountReal (REAL), t_GoodReal (REAL) and t_Ratio (REAL). They are scratch variables used by Networks 17–19 and 34–47 and do not need to be retentive.',
  },
  {
    n: 6,
    title: 'Create the TON instance DB',
    text: 'Place the TON box as shown in Network 21 and name its instance DB "TON_CycleTime". The rising-edge detections in Networks 5, 6 and 8 use standard positive-edge contacts (P contacts) with edge memory bits M21.0–M21.3, so no other instance DBs are needed.',
  },
  {
    n: 7,
    title: 'Enter Networks 1–50 in order',
    text: 'Enter the networks top-to-bottom exactly in the order of this book. Each network uses one rung or a set of parallel branches after a common contact chain; if your editor window is narrow, place each branch in a separate network — the logic is identical. Scan order matters for the edge detectors, the TON_CycleTime capture/reset sequence and the stop-reason priority; keep the numbering.',
  },
  {
    n: 8,
    title: 'Compile and download',
    text: 'Compile OB1 and DB1 (no errors expected), download to the CPU, and put the CPU in RUN. For offline testing, start PLCSIM and use the watch tables / simulator described in this project.',
  },
  {
    n: 9,
    title: 'Connect HMI, SCADA or S7comm',
    text: 'Read DB1.OEE_Data using non-optimized offsets (REAL at 0–76, DINT at 80–120, INT at 124/126, BOOL at 128.0–129.6). Enable PUT/GET on the CPU for S7comm clients (rack 0, slot 1, TCP 102). Only idealCycleTimeSec (DB1.DBD0) and oeeTargetPct (DB1.DBD4) are intended for HMI writes.',
  },
  {
    n: 10,
    title: 'Commission with the functional test',
    text: 'Work through the test table at the end of this document. The bundled logic simulator (npm start in this folder) runs the same scan sequence and automated tests, so you can compare expected values before you test on the CPU.',
  },
];

const TEST_PLAN = [
  { id: 'T1', action: 'Power-up / fresh download, no inputs pressed', expected: 'shiftActive = 0, machineRunning = 0, all counters/times = 0, KPIs = 0, activeStopReason = 0, lamps off.' },
  { id: 'T2', action: 'Press ShiftStartPB (StartPB still open)', expected: 'shiftActive = 1, previous session auto-cleared, ready = 1. unplannedStop = 1, activeStopReason = 6, unplannedStopCount = 1, stopCountReason6 = 1. plannedTime / plannedProdTime / unplannedStopTime / currentStopTime / downtimeReason6Sec climb by 1.0 per second. Availability 0, OEE 0.' },
  { id: 'T3', action: 'Momentarily press StartPB with EStop_OK, DoorClosed, AutoMode = 1', expected: 'machineRunning latches = 1; unplannedStop = 0; activeStopReason = 0; lastStopReason stays 6; currentStopTimeSec resets to 0; runTime and plannedTime climb by 1.0 per second; Q0.0 RunningLamp = 1.' },
  { id: 'T4', action: 'Pulse CycleDone with PartOK = 1 after ~10 s of run time (idealCycleTimeSec = 10.0 for this test)', expected: 'totalCount +1, goodCount +1; cycleTimeSec ≈ 10 s; after the next 1 Hz tick: Performance ≈ 100 %, Quality = 100 %, OEE ≈ Availability.' },
  { id: 'T5', action: 'Pulse CycleDone with PartOK = 0', expected: 'totalCount +1, rejectCount +1, goodCount unchanged; Quality and OEE fall; rejectRatePct = 100 − qualityPct.' },
  { id: 'T6', action: 'Momentarily press StopPB while running', expected: 'machineRunning drops immediately; unplannedStop = 1; activeStopReason = 6; unplannedStopCount +1 and stopCountReason6 +1; unplannedStopTime and currentStopTime climb; machine restarts only after StartPB.' },
  { id: 'T7', action: 'While running, set FaultActive = 1 for 5 s, then clear it, wait 3 s, press StartPB', expected: 'machineRunning drops in the same scan; activeStopReason = 3; downtimeReason3Sec and stopCountReason3 advance. After clearing the fault the latched reason stays 3 and the same reason keeps accumulating until restart. On StartPB: machineRunning = 1, activeStopReason = 0, lastStopReason = 3.' },
  { id: 'T8', action: 'While running, set PlannedBreak = 1 for 10 s, then clear it and press StartPB', expected: 'machineRunning drops; plannedStopActive = 1; unplannedStop = 0; plannedStopCount +1; plannedStopTimeSec +10; plannedProdTimeSec unchanged; plannedTimeSec +10; Q0.2 PlannedStopLamp on; after restart the time returns to runTime.' },
  { id: 'T9', action: 'Create overlapping causes while stopped: EStop lost + door open + FaultActive = 1', expected: 'activeStopReason = 1 (E-stop has highest priority). Restore E-stop → 2; close door → 3. When the last cause clears the reason stays latched at 3 until restart.' },
  { id: 'T10', action: 'Press ResetPB while shiftActive = 1', expected: 'Nothing is cleared; shiftActive stays 1; counters and times keep running (reset is ignored during an active shift).' },
  { id: 'T11', action: 'Press ShiftEndPB, then ResetPB while idle', expected: 'ShiftEnd: shiftActive = 0, machineRunning = 0, all session values freeze; OEE fields keep their end-of-shift values. ResetPB idle: times, counters, stop data, KPIs and cycleTimeSec become 0; idealCycleTimeSec and oeeTargetPct are retained.' },
  { id: 'T12', action: 'Start a new shift with ShiftStartPB without pressing ResetPB first', expected: 'The previous session is auto-cleared on the first scan of the new shift; shiftActive = 1; unplannedStop = 1 with reason 6 until StartPB is pressed.' },
  { id: 'T13', action: 'Set idealCycleTimeSec = 0.0', expected: 'idealCycleValid = 0; performancePct = 0; oeePct = 0; other counters continue normally.' },
  { id: 'T14', action: 'Set idealCycleTimeSec high enough that raw performance > 100 %', expected: 'performancePct clamps at 100.0; idealCycleValid = 1; OEE stays ≤ 100 %.' },
  { id: 'T15', action: 'Set oeeTargetPct = 70.0 with OEE above 70 %', expected: 'oeeTargetMet = 1; with OEE below target or target = 0, oeeTargetMet = 0.' },
];

module.exports = {
  META,
  SECTION_LIST,
  INPUTS,
  OUTPUTS,
  MEMORY,
  INSTANCES,
  TEMP_VARS,
  DB_LAYOUT,
  REASONS,
  REASON_LABELS,
  REASON_SHORT,
  FORMULAS,
  ASSUMPTIONS,
  TIA_STEPS,
  TEST_PLAN,
};
