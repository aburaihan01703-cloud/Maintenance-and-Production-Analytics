'use strict';

/**
 * All 50 OB1 networks of the S7-1200 Machine OEE ladder program.
 *
 * Diagram convention:
 *   ──┤ X ├──   normally-open contact (X = 1)
 *   ──┤/ X ├──  normally-closed contact (X = 0)
 *   ──( ) X     output coil
 *   ──[ OP ... ] box instruction enabled by the power flow of its rung
 *   DB.x        shorthand for "OEE_Data".x   (use the full symbolic name in TIA)
 *
 * In TIA Portal each network may contain one rung or several parallel branches.
 * The logic is identical whether a set of parallel branches is entered as one
 * network or split across several consecutive networks in the same order.
 */

const NETWORKS = [
  // =========================================================================
  // SECTION 1 — SESSION, MACHINE STATE & EDGE DETECTION (N1–N8)
  // =========================================================================
  {
    n: 1,
    section: 'session',
    title: 'Reset active',
    sub: 'M20.3 ResetActive · idle reset / auto-clear for a new shift',
    ladder: `        ┌──┤ ResetPB ├────────────────────┐
────────┤                                  ├──┤/ shiftActive ├──( ) M20.3 "ResetActive"
        └──┤ ShiftStartPB ├──┤/ ShiftEndPB ├┘`,
    notes:
      'Reset is only possible while no shift is active. Pressing ResetPB during a shift therefore does nothing. Starting a new shift from idle makes ResetActive TRUE for the first scan of that shift, which auto-clears the previous session in Networks 9–12. On the next scan shiftActive is TRUE and ResetActive drops again. ShiftEndPB blocks the auto-clear if both start and end are pressed together.',
    eq: 'ResetActive := NOT shiftActive AND (ResetPB OR (ShiftStartPB AND NOT ShiftEndPB))',
  },
  {
    n: 2,
    section: 'session',
    title: 'Shift active latch',
    sub: 'DB.shiftActive · set-dominant with Stop/Reset handling',
    ladder: `        ┌──┤ ShiftStartPB ├──┐
────────┤                     ├──┤/ ShiftEndPB ├──┬──┤/ ResetPB ├──┬──( ) DB.shiftActive
        └──┤ shiftActive ├────┘                  └──┤ shiftActive ├─┘`,
    notes:
      'ShiftStartPB sets the latch. ShiftEndPB always wins and ends/freezes the shift. ResetPB blocks starting from idle, but is ignored once the shift is active (the lower parallel contact keeps the rung closed). If ShiftStartPB is held while the shift is inactive and ResetPB is pressed, the shift does not start.',
    eq: 'shiftActive := (ShiftStartPB OR shiftActive) AND NOT ShiftEndPB AND (NOT ResetPB OR shiftActive)',
  },
  {
    n: 3,
    section: 'session',
    title: 'Machine running latch',
    sub: 'DB.machineRunning · all run permissives in series',
    ladder: `        ┌──┤ StartPB ├──┐
────────┤                ├──┤ shiftActive ├──┤ EStop_OK ├──┤ DoorClosed ├──┤ AutoMode ├──┤/ FaultActive ├──
        └──┤ machineRunning├─┘
        ──┤/ MaterialLow ├──┤/ QualityHold ├──┤/ PlannedBreak ├──┤/ StopPB ├──( ) DB.machineRunning`,
    notes:
      'The run latch seals in through StartPB and only closes when a shift is active, the E-stop circuit is healthy, the guard door is closed, the machine is in AUTO, no fault / material shortage / quality hold / planned break is present, and StopPB is released. Any drop clears the latch in the same scan. Because every stop cause breaks the seal-in, the operator must press StartPB again after clearing the cause — there is no automatic restart. StopPB is treated as a normally-open momentary pushbutton; invert it in the tag or wiring if your field device is NC.',
    eq: 'machineRunning := (StartPB OR machineRunning) AND shiftActive AND EStop_OK AND DoorClosed AND AutoMode AND NOT FaultActive AND NOT MaterialLow AND NOT QualityHold AND NOT PlannedBreak AND NOT StopPB',
  },
  {
    n: 4,
    section: 'session',
    title: 'Operating-state flags',
    sub: 'plannedStopActive · unplannedStop · ready',
    ladder: `Rung 1  ──┤ shiftActive ├──┤ PlannedBreak ├─────────────────────────────( ) DB.plannedStopActive
Rung 2  ──┤ shiftActive ├──┤/ PlannedBreak ├──┤/ machineRunning ├───────( ) DB.unplannedStop
Rung 3  ──┤ EStop_OK ├──┤ DoorClosed ├──┤ AutoMode ├────────────────────( ) DB.ready`,
    notes:
      'plannedStopActive = shift running under a planned stop (PlannedBreak = 1). unplannedStop = shift active, not a planned break, and the machine is not running. These two flags are mutually exclusive and partition the shift time together with machineRunning. ready is a convenience flag for the HMI (safety circuit healthy, door closed, AUTO selected), independent of the shift state.',
    eq: `plannedStopActive := shiftActive AND PlannedBreak
unplannedStop     := shiftActive AND NOT PlannedBreak AND NOT machineRunning
ready             := EStop_OK AND DoorClosed AND AutoMode`,
  },
  {
    n: 5,
    section: 'session',
    title: '1 Hz time-base pulse',
    sub: 'P contact "Clock_1Hz" / M21.0 → M20.0 Tick1s',
    ladder: `       "Clock_1Hz" (system tag)                     M20.0 "Tick1s"
──┤ P ├───────────────────────────────────────────────( ) M20.0 "Tick1s"
       M21.0 "Edge_1Hz" (edge memory bit)`,
    notes:
      'Enable the clock memory byte in the CPU properties; TIA provides the system tag "Clock_1Hz" (its address depends on the clock memory byte you configure). The positive-edge contact (P) compares the current state of the scanned operand (top label) with its edge memory bit (bottom label) and passes power for exactly one scan on every rising edge — i.e. exactly one Tick1s pulse per second. M21.0 is used only here. All time registers add 1.0 s on this pulse, so PLC scan time cannot accumulate into the shift totals.',
    eq: 'Tick1s := rising edge of "Clock_1Hz", detected by a P contact with edge memory bit M21.0;',
  },
  {
    n: 6,
    section: 'session',
    title: 'CycleDone edge detection',
    sub: 'P contact CycleDone (I0.5) / M21.1 → M20.1 CycleDoneEdge',
    ladder: `       CycleDone (I0.5)                              M20.1 "CycleDoneEdge"
──┤ P ├───────────────────────────────────────────────( ) M20.1 "CycleDoneEdge"
       M21.1 "Edge_CycleDone" (edge memory bit)`,
    notes:
      'One pulse per completed cycle / produced part. Holding CycleDone high does not create additional counts; a new rising edge is required. M21.1 is used only for this edge. If your machine gives a level ("cycle running") instead of a pulse, generate a one-shot on the machine side or feed a cycle-end sensor here.',
    eq: 'CycleDoneEdge := rising edge of CycleDone (I0.5), detected by a P contact with edge memory bit M21.1;',
  },
  {
    n: 7,
    section: 'session',
    title: 'Valid cycle pulse',
    sub: 'M20.2 CyclePulse · counts only while running',
    ladder: `──┤ M20.1 "CycleDoneEdge" ├──┤ DB.machineRunning ├──────( ) M20.2 "CyclePulse"`,
    notes:
      'A CycleDone edge is accepted as a produced part only when the machine is running in the same scan. Pulses while stopped, during a planned break, or during setup are ignored. PartOK is sampled in the same scan as this pulse (Network 16).',
    eq: 'CyclePulse := CycleDoneEdge AND machineRunning',
  },
  {
    n: 8,
    section: 'session',
    title: 'Stop-event edge detection',
    sub: 'P contacts unplannedStop / plannedStopActive → M20.4 / M20.5',
    ladder: `       DB.unplannedStop                              M20.4 "UnplannedStopEdge"
──┤ P ├───────────────────────────────────────────────( ) M20.4 "UnplannedStopEdge"
       M21.2 "Edge_UnplannedStop" (edge memory bit)

       DB.plannedStopActive                          M20.5 "PlannedStopEdge"
──┤ P ├───────────────────────────────────────────────( ) M20.5 "PlannedStopEdge"
       M21.3 "Edge_PlannedStop" (edge memory bit)`,
    notes:
      'Rising edges of the two stop flags create one-scan event pulses used to count stop events (Networks 22 and 32). M21.2 and M21.3 are dedicated to these two contacts. Going directly from running into a planned break counts as one planned stop and does not create an unplanned-stop event. Changing from an unplanned stop into a planned break ends the unplanned stop without a new unplanned event.',
    eq: `UnplannedStopEdge := rising edge of DB.unplannedStop (P contact, edge memory M21.2);
PlannedStopEdge   := rising edge of DB.plannedStopActive (P contact, edge memory M21.3);`,
  },

  // =========================================================================
  // SECTION 2 — SESSION RESET (N9–N12)
  // =========================================================================
  {
    n: 9,
    section: 'reset',
    title: 'Reset time registers',
    sub: 'M20.3 ResetActive · twelve parallel MOVE branches',
    ladder: `──┤ M20.3 "ResetActive" ├──┬──[ MOVE  0.0 → DB.plannedTimeSec ]──
                           ├──[ MOVE  0.0 → DB.plannedProdTimeSec ]──
                           ├──[ MOVE  0.0 → DB.runTimeSec ]──
                           ├──[ MOVE  0.0 → DB.plannedStopTimeSec ]──
                           ├──[ MOVE  0.0 → DB.unplannedStopTimeSec ]──
                           ├──[ MOVE  0.0 → DB.currentStopTimeSec ]──
                           ├──[ MOVE  0.0 → DB.downtimeReason1Sec ]──
                           ├──[ MOVE  0.0 → DB.downtimeReason2Sec ]──
                           ├──[ MOVE  0.0 → DB.downtimeReason3Sec ]──
                           ├──[ MOVE  0.0 → DB.downtimeReason4Sec ]──
                           ├──[ MOVE  0.0 → DB.downtimeReason5Sec ]──
                           └──[ MOVE  0.0 → DB.downtimeReason6Sec ]──`,
    notes:
      'Enter these as parallel MOVE branches of one network, or as consecutive networks with the same ResetActive contact. The setpoints idealCycleTimeSec and oeeTargetPct at offsets 0.0 and 4.0 are intentionally not reset. plannedProdTimeSec is also recomputed by Network 15 on every scan.',
    eq: 'IF ResetActive THEN plannedTimeSec := 0.0; plannedProdTimeSec := 0.0; runTimeSec := 0.0; plannedStopTimeSec := 0.0; unplannedStopTimeSec := 0.0; currentStopTimeSec := 0.0; downtimeReason1Sec..6Sec := 0.0; END_IF;',
  },
  {
    n: 10,
    section: 'reset',
    title: 'Reset production and stop counters',
    sub: 'M20.3 ResetActive · eleven parallel MOVE branches',
    ladder: `──┤ M20.3 "ResetActive" ├──┬──[ MOVE  0 → DB.totalCount ]──
                           ├──[ MOVE  0 → DB.goodCount ]──
                           ├──[ MOVE  0 → DB.rejectCount ]──
                           ├──[ MOVE  0 → DB.unplannedStopCount ]──
                           ├──[ MOVE  0 → DB.plannedStopCount ]──
                           ├──[ MOVE  0 → DB.stopCountReason1 ]──
                           ├──[ MOVE  0 → DB.stopCountReason2 ]──
                           ├──[ MOVE  0 → DB.stopCountReason3 ]──
                           ├──[ MOVE  0 → DB.stopCountReason4 ]──
                           ├──[ MOVE  0 → DB.stopCountReason5 ]──
                           └──[ MOVE  0 → DB.stopCountReason6 ]──`,
    notes: 'Clears total, good, reject, stop-event counters and the six per-reason event counters.',
    eq: 'IF ResetActive THEN totalCount := 0; goodCount := 0; rejectCount := 0; unplannedStopCount := 0; plannedStopCount := 0; stopCountReason1..6 := 0; END_IF;',
  },
  {
    n: 11,
    section: 'reset',
    title: 'Reset stop-reason registers',
    sub: 'M20.3 ResetActive · activeStopReason and lastStopReason',
    ladder: `──┤ M20.3 "ResetActive" ├──┬──[ MOVE  0 → DB.activeStopReason ]──
                           └──[ MOVE  0 → DB.lastStopReason ]──`,
    notes: 'Clears the live cause and the remembered last cause.',
    eq: 'IF ResetActive THEN activeStopReason := 0; lastStopReason := 0; END_IF;',
  },
  {
    n: 12,
    section: 'reset',
    title: 'Reset KPI and cycle-time fields',
    sub: 'M20.3 ResetActive · six parallel MOVE branches',
    ladder: `──┤ M20.3 "ResetActive" ├──┬──[ MOVE  0.0 → DB.availabilityPct ]──
                           ├──[ MOVE  0.0 → DB.performancePct ]──
                           ├──[ MOVE  0.0 → DB.qualityPct ]──
                           ├──[ MOVE  0.0 → DB.oeePct ]──
                           ├──[ MOVE  0.0 → DB.rejectRatePct ]──
                           └──[ MOVE  0.0 → DB.cycleTimeSec ]──`,
    notes:
      'Zeroes the displayed KPIs and the last measured cycle time immediately. Networks 33–48 recalculate the KPIs from zero registers on the same scan, so the fields stay at 0.0 while no shift is active.',
    eq: 'IF ResetActive THEN availabilityPct := 0.0; performancePct := 0.0; qualityPct := 0.0; oeePct := 0.0; rejectRatePct := 0.0; cycleTimeSec := 0.0; END_IF;',
  },

  // =========================================================================
  // SECTION 3 — TIME ACCOUNTING (N13–N15)
  // =========================================================================
  {
    n: 13,
    section: 'time',
    title: 'Per-second time accumulation',
    sub: 'M20.0 Tick1s · planned / planned-stop / run / unplanned-stop / current-stop',
    ladder: `Rung 1  ──┤ M20.0 "Tick1s" ├──┤ DB.shiftActive ├────────────────────────────[ ADD  DB.plannedTimeSec + 1.0 → DB.plannedTimeSec ]
Rung 2  ──┤ M20.0 "Tick1s" ├──┤ DB.plannedStopActive ├──────────────────────[ ADD  DB.plannedStopTimeSec + 1.0 → DB.plannedStopTimeSec ]
Rung 3  ──┤ M20.0 "Tick1s" ├──┤ DB.machineRunning ├────────────────────────[ ADD  DB.runTimeSec + 1.0 → DB.runTimeSec ]
Rung 4  ──┤ M20.0 "Tick1s" ├──┤ DB.unplannedStop ├─────────────────────────[ ADD  DB.unplannedStopTimeSec + 1.0 → DB.unplannedStopTimeSec ]
Rung 5  ──┤ M20.0 "Tick1s" ├──┤ DB.shiftActive ├──┤/ DB.machineRunning ├──[ ADD  DB.currentStopTimeSec + 1.0 → DB.currentStopTimeSec ]`,
    notes:
      'Every 1 Hz pulse adds exactly 1.0 s. Because the three states (machineRunning, plannedStopActive, unplannedStop) are mutually exclusive and cover every scan of an active shift, the registers satisfy: plannedTimeSec = runTimeSec + unplannedStopTimeSec + plannedStopTimeSec (to within the 1 s tick). currentStopTimeSec counts any stop while the shift is active, planned or unplanned, and is reset in Network 14.',
    eq: `IF Tick1s THEN
    IF shiftActive       THEN plannedTimeSec       := plannedTimeSec + 1.0; END_IF;
    IF plannedStopActive THEN plannedStopTimeSec   := plannedStopTimeSec + 1.0; END_IF;
    IF machineRunning    THEN runTimeSec           := runTimeSec + 1.0; END_IF;
    IF unplannedStop     THEN unplannedStopTimeSec := unplannedStopTimeSec + 1.0; END_IF;
    IF shiftActive AND NOT machineRunning THEN currentStopTimeSec := currentStopTimeSec + 1.0; END_IF;
END_IF;`,
  },
  {
    n: 14,
    section: 'time',
    title: 'Reset current stop clock',
    sub: 'DB.currentStopTimeSec · cleared when running or when no shift is active',
    ladder: `        ┌──┤ DB.machineRunning ├──┐
────────┤                          ├──[ MOVE  0.0 → DB.currentStopTimeSec ]
        └──┤/ DB.shiftActive ├─────┘`,
    notes:
      'As soon as the machine runs again, or the shift ends, the current stop timer returns to 0.0. It then stays at 0.0 until Network 13 adds the first second of the next stop.',
    eq: 'IF machineRunning OR NOT shiftActive THEN currentStopTimeSec := 0.0; END_IF;',
  },
  {
    n: 15,
    section: 'time',
    title: 'Derive planned production time',
    sub: 'EN tied to power rail · ADD',
    ladder: `────────[ ADD  DB.runTimeSec + DB.unplannedStopTimeSec → DB.plannedProdTimeSec ]`,
    notes:
      'Planned Production Time is the OEE denominator: it excludes planned downtime by definition. Computing it as Run Time + Unplanned Stop Time guarantees that Availability can never exceed 100 % from bookkeeping mismatches. Network 9 also zeroes this field on reset.',
    eq: 'plannedProdTimeSec := runTimeSec + unplannedStopTimeSec;',
  },

  // =========================================================================
  // SECTION 4 — PRODUCTION & CYCLE DATA (N16–N21)
  // =========================================================================
  {
    n: 16,
    section: 'production',
    title: 'Part counters',
    sub: 'M20.2 CyclePulse · total / good / reject',
    ladder: `Rung 1  ──┤ M20.2 "CyclePulse" ├───────────────────────────[ ADD  DB.totalCount + 1 → DB.totalCount ]
Rung 2  ──┤ M20.2 "CyclePulse" ├──┤ PartOK ├───────────────[ ADD  DB.goodCount + 1 → DB.goodCount ]
Rung 3  ──┤ M20.2 "CyclePulse" ├──┤/ PartOK ├──────────────[ ADD  DB.rejectCount + 1 → DB.rejectCount ]`,
    notes:
      'Every valid CycleDone pulse increments totalCount exactly once. PartOK is sampled in the same scan: 1 increments goodCount, 0 increments rejectCount. totalCount = goodCount + rejectCount is an invariant. DINT counters hold over 2 billion parts per shift, so overflow is not a practical concern.',
    eq: `IF CyclePulse THEN
    totalCount := totalCount + 1;
    IF PartOK THEN goodCount := goodCount + 1; ELSE rejectCount := rejectCount + 1; END_IF;
END_IF;`,
  },
  {
    n: 17,
    section: 'production',
    title: 'Cycle time — TIME to DINT',
    sub: 'M20.2 CyclePulse · CONV TIME→DINT ("TON_CycleTime".ET → #t_CycleMs)',
    ladder: `──┤ M20.2 "CyclePulse" ├────────────────────[ CONV TIME→DINT  "TON_CycleTime".ET → #t_CycleMs ]`,
    notes:
      'Captured before Network 21 calls the timer, so ET still holds the time between the previous two CycleDone pulses. On the CyclePulse scan Network 20 sets ResetCycleTimer, which makes Network 21 reset the TON for the next cycle.',
    eq: 'IF CyclePulse THEN #t_CycleMs := TIME_TO_DINT("TON_CycleTime".ET); END_IF;',
  },
  {
    n: 18,
    section: 'production',
    title: 'Cycle time — DINT to REAL',
    sub: 'M20.2 CyclePulse · CONV DINT→REAL (#t_CycleMs → #t_CycleReal)',
    ladder: `──┤ M20.2 "CyclePulse" ├────────────────────[ CONV DINT→REAL  #t_CycleMs → #t_CycleReal ]`,
    notes: 'Converts the captured milliseconds to REAL so it can be scaled to seconds.',
    eq: 'IF CyclePulse THEN #t_CycleReal := DINT_TO_REAL(#t_CycleMs); END_IF;',
  },
  {
    n: 19,
    section: 'production',
    title: 'Cycle time — milliseconds to seconds',
    sub: 'M20.2 CyclePulse · DIV 1000.0 → DB.cycleTimeSec',
    ladder: `──┤ M20.2 "CyclePulse" ├────────────────────[ DIV  #t_CycleReal / 1000.0 → DB.cycleTimeSec ]`,
    notes: 'Produces the last cycle time in seconds (e.g. 13750 ms → 13.750 s).',
    eq: 'IF CyclePulse THEN cycleTimeSec := #t_CycleReal / 1000.0; END_IF;',
  },
  {
    n: 20,
    section: 'production',
    title: 'Reset cycle timer request',
    sub: 'M20.2 CyclePulse → M20.6 ResetCycleTimer',
    ladder: `──┤ M20.2 "CyclePulse" ├────────────────────( ) M20.6 "ResetCycleTimer"`,
    notes:
      'This is a normal coil, not a latch: ResetCycleTimer is TRUE only for the single scan in which CyclePulse is TRUE. It feeds the NC contact in Network 21, which resets the TON after the value has been captured. On the following scan the coil is FALSE again and the timer restarts automatically while the machine keeps running.',
    eq: 'ResetCycleTimer := CyclePulse;',
  },
  {
    n: 21,
    section: 'production',
    title: 'Cycle time timer',
    sub: 'TON "TON_CycleTime" · PT = T#1h · ET read by N17–N19',
    ladder: `     DB.machineRunning      M20.6 "ResetCycleTimer"                 "TON_CycleTime" (TON)
──┤ DB.machineRunning ├──┤/ M20.6 "ResetCycleTimer" ├───────────┤ IN            Q ├── (Q not used)
                                                                │                  │
                                                      T#1h ─────┤ PT            ET ├──→ TIME, read by N17–N19
                                                                └──────────────────┘`,
    notes:
      'The timer runs while machineRunning is TRUE and ResetCycleTimer is FALSE. On a CyclePulse scan, Networks 17–19 read ET from the previous scan, Network 20 makes ResetCycleTimer TRUE, and this network sees IN = FALSE and clears ET to 0. The next scan restarts the timer from 0; the resulting one-scan (~1 ms) gap per cycle is negligible. If the machine stops mid-cycle, IN drops and ET resets, so a cycle time is only reported after a full running cycle. PT = T#1h limits ET to 3600 s if the pulse is missing; ET is read directly from the instance DB "TON_CycleTime".ET. Q is unused.',
    eq: '"TON_CycleTime"(IN := machineRunning AND NOT ResetCycleTimer, PT := T#1h);',
  },

  // =========================================================================
  // SECTION 5 — STOP EVENTS, REASONS & DOWNTIME PARETO (N22–N32)
  // =========================================================================
  {
    n: 22,
    section: 'downtime',
    title: 'Stop event counters',
    sub: 'M20.4 UnplannedStopEdge · M20.5 PlannedStopEdge',
    ladder: `Rung 1  ──┤ M20.4 "UnplannedStopEdge" ├──────────────────────[ ADD  DB.unplannedStopCount + 1 → DB.unplannedStopCount ]
Rung 2  ──┤ M20.5 "PlannedStopEdge" ├────────────────────────[ ADD  DB.plannedStopCount + 1 → DB.plannedStopCount ]`,
    notes:
      'Counts how many unplanned and planned stops occurred in the shift. Each stop event is counted once on its rising edge, regardless of how long it lasts.',
    eq: `IF UnplannedStopEdge THEN unplannedStopCount := unplannedStopCount + 1; END_IF;
IF PlannedStopEdge   THEN plannedStopCount   := plannedStopCount + 1; END_IF;`,
  },
  {
    n: 23,
    section: 'downtime',
    title: 'Clear active stop reason while not in an unplanned stop',
    sub: 'NOT DB.unplannedStop → MOVE 0 → DB.activeStopReason',
    ladder: `──┤/ DB.unplannedStop ├────────────────────────[ MOVE  0 → DB.activeStopReason ]`,
    notes:
      'While the machine is running, during a planned break, or outside a shift there is no unplanned stop reason. activeStopReason is held at 0; lastStopReason is not changed here.',
    eq: 'IF NOT unplannedStop THEN activeStopReason := 0; END_IF;',
  },
  {
    n: 24,
    section: 'downtime',
    title: 'Default stop reason — stopped / manual / awaiting start',
    sub: 'DB.unplannedStop · (activeStopReason = 0 OR 6) → MOVE 6',
    ladder: `──┤ DB.unplannedStop ├──┬──┤ DB.activeStopReason = 0 ├──┬──[ MOVE  6 → DB.activeStopReason ]
                         └──┤ DB.activeStopReason = 6 ├──┘`,
    notes:
      'When an unplanned stop starts without a specific cause (StopPB, or the shift is active but StartPB has not been pressed yet), the reason is set to 6. Once a specific cause (1–5) has been latched, this network no longer overwrites it when the cause clears — the cause stays attributed until the machine restarts. A specific cause appearing later still overrides reason 6 in Networks 25–29.',
    eq: 'IF unplannedStop AND (activeStopReason = 0 OR activeStopReason = 6) THEN activeStopReason := 6; END_IF;',
  },
  {
    n: 25,
    section: 'downtime',
    title: 'Stop reason 4 — material shortage (override)',
    sub: 'DB.unplannedStop AND MaterialLow → MOVE 4',
    ladder: `──┤ DB.unplannedStop ├──┤ MaterialLow ├────────────────[ MOVE  4 → DB.activeStopReason ]`,
    notes: 'Executed before the higher-priority overrides so that E-stop, door and fault win when several causes are active at once.',
    eq: 'IF unplannedStop AND MaterialLow THEN activeStopReason := 4; END_IF;',
  },
  {
    n: 26,
    section: 'downtime',
    title: 'Stop reason 5 — quality hold (override)',
    sub: 'DB.unplannedStop AND QualityHold → MOVE 5',
    ladder: `──┤ DB.unplannedStop ├──┤ QualityHold ├────────────────[ MOVE  5 → DB.activeStopReason ]`,
    notes: 'Overrides material shortage; can be overridden by fault, door and E-stop.',
    eq: 'IF unplannedStop AND QualityHold THEN activeStopReason := 5; END_IF;',
  },
  {
    n: 27,
    section: 'downtime',
    title: 'Stop reason 3 — machine fault (override)',
    sub: 'DB.unplannedStop AND FaultActive → MOVE 3',
    ladder: `──┤ DB.unplannedStop ├──┤ FaultActive ├────────────────[ MOVE  3 → DB.activeStopReason ]`,
    notes: 'Overrides material shortage and quality hold; can be overridden by door open and E-stop.',
    eq: 'IF unplannedStop AND FaultActive THEN activeStopReason := 3; END_IF;',
  },
  {
    n: 28,
    section: 'downtime',
    title: 'Stop reason 2 — guard door open (override)',
    sub: 'DB.unplannedStop AND NOT DoorClosed → MOVE 2',
    ladder: `──┤ DB.unplannedStop ├──┤/ DoorClosed ├────────────────[ MOVE  2 → DB.activeStopReason ]`,
    notes: 'Overrides fault, quality hold and material shortage; only E-stop has higher priority.',
    eq: 'IF unplannedStop AND NOT DoorClosed THEN activeStopReason := 2; END_IF;',
  },
  {
    n: 29,
    section: 'downtime',
    title: 'Stop reason 1 — emergency stop (highest priority)',
    sub: 'DB.unplannedStop AND NOT EStop_OK → MOVE 1',
    ladder: `──┤ DB.unplannedStop ├──┤/ EStop_OK ├──────────────────[ MOVE  1 → DB.activeStopReason ]`,
    notes:
      'Highest-priority cause: executed last, so it always wins when the E-stop circuit is open. EStop_OK is a normally-closed field contact: healthy = 1, E-stop pressed or wire broken = 0. If the E-stop is pressed while the machine is running, machineRunning drops, unplannedStop rises, and the cause is latched as 1 in the same scan.',
    eq: 'IF unplannedStop AND NOT EStop_OK THEN activeStopReason := 1; END_IF;',
  },
  {
    n: 30,
    section: 'downtime',
    title: 'Remember last stop reason',
    sub: 'DB.unplannedStop · activeStopReason ≠ 0 → MOVE to lastStopReason',
    ladder: `──┤ DB.unplannedStop ├──┤ DB.activeStopReason <> 0 ├────[ MOVE  DB.activeStopReason → DB.lastStopReason ]`,
    notes:
      'Copies the final latched cause while the unplanned stop exists. After restart activeStopReason becomes 0 but lastStopReason keeps the cause of the most recent stop, so the HMI can show "Last stop: Machine fault" even while the machine is running again. It is overwritten at the next stop or zeroed by an idle reset.',
    eq: 'IF unplannedStop AND activeStopReason <> 0 THEN lastStopReason := activeStopReason; END_IF;',
  },
  {
    n: 31,
    section: 'downtime',
    title: 'Downtime seconds by reason',
    sub: 'M20.0 Tick1s AND DB.unplannedStop · six parallel branches',
    ladder: `──┤ M20.0 "Tick1s" ├──┤ DB.unplannedStop ├──┬──┤ DB.activeStopReason = 1 ├──[ ADD  DB.downtimeReason1Sec + 1.0 → DB.downtimeReason1Sec ]
                                             ├──┤ DB.activeStopReason = 2 ├──[ ADD  DB.downtimeReason2Sec + 1.0 → DB.downtimeReason2Sec ]
                                             ├──┤ DB.activeStopReason = 3 ├──[ ADD  DB.downtimeReason3Sec + 1.0 → DB.downtimeReason3Sec ]
                                             ├──┤ DB.activeStopReason = 4 ├──[ ADD  DB.downtimeReason4Sec + 1.0 → DB.downtimeReason4Sec ]
                                             ├──┤ DB.activeStopReason = 5 ├──[ ADD  DB.downtimeReason5Sec + 1.0 → DB.downtimeReason5Sec ]
                                             └──┤ DB.activeStopReason = 6 ├──[ ADD  DB.downtimeReason6Sec + 1.0 → DB.downtimeReason6Sec ]`,
    notes:
      'Because Networks 23–29 have already decoded the latched cause in this scan, activeStopReason is always 1–6 while unplannedStop is TRUE. Therefore the six registers sum exactly to unplannedStopTimeSec at every tick — a useful HMI integrity check. The Pareto chart is built directly from these six fields.',
    eq: `IF Tick1s AND unplannedStop THEN
    CASE activeStopReason OF
        1: downtimeReason1Sec := downtimeReason1Sec + 1.0;
        2: downtimeReason2Sec := downtimeReason2Sec + 1.0;
        3: downtimeReason3Sec := downtimeReason3Sec + 1.0;
        4: downtimeReason4Sec := downtimeReason4Sec + 1.0;
        5: downtimeReason5Sec := downtimeReason5Sec + 1.0;
        6: downtimeReason6Sec := downtimeReason6Sec + 1.0;
    END_CASE;
END_IF;`,
  },
  {
    n: 32,
    section: 'downtime',
    title: 'Stop event count by reason',
    sub: 'M20.4 UnplannedStopEdge · six parallel branches',
    ladder: `──┤ M20.4 "UnplannedStopEdge" ├──┬──┤ DB.activeStopReason = 1 ├──[ ADD  DB.stopCountReason1 + 1 → DB.stopCountReason1 ]
                                  ├──┤ DB.activeStopReason = 2 ├──[ ADD  DB.stopCountReason2 + 1 → DB.stopCountReason2 ]
                                  ├──┤ DB.activeStopReason = 3 ├──[ ADD  DB.stopCountReason3 + 1 → DB.stopCountReason3 ]
                                  ├──┤ DB.activeStopReason = 4 ├──[ ADD  DB.stopCountReason4 + 1 → DB.stopCountReason4 ]
                                  ├──┤ DB.activeStopReason = 5 ├──[ ADD  DB.stopCountReason5 + 1 → DB.stopCountReason5 ]
                                  └──┤ DB.activeStopReason = 6 ├──[ ADD  DB.stopCountReason6 + 1 → DB.stopCountReason6 ]`,
    notes:
      'Counts one event for the reason that was decoded on the first scan of the stop (the priority winner at that moment, or 6 if no specific cause was present). If a different cause takes over later during the same stop, the time is split between the reasons but the event is still counted once. Sum(stopCountReason1..6) = unplannedStopCount.',
    eq: `IF UnplannedStopEdge THEN
    CASE activeStopReason OF
        1: stopCountReason1 := stopCountReason1 + 1;
        2: stopCountReason2 := stopCountReason2 + 1;
        3: stopCountReason3 := stopCountReason3 + 1;
        4: stopCountReason4 := stopCountReason4 + 1;
        5: stopCountReason5 := stopCountReason5 + 1;
        6: stopCountReason6 := stopCountReason6 + 1;
    END_CASE;
END_IF;`,
  },

  // =========================================================================
  // SECTION 6 — OEE CALCULATION (N33–N48)
  // =========================================================================
  {
    n: 33,
    section: 'kpi',
    title: 'KPI defaults — zero every scan',
    sub: 'Unconditional parallel MOVE branches · prevents stale values when denominators are 0',
    ladder: `──┬──[ MOVE  0.0 → DB.availabilityPct ]──
  ├──[ MOVE  0.0 → DB.performancePct ]──
  ├──[ MOVE  0.0 → DB.qualityPct ]──
  ├──[ MOVE  0.0 → DB.oeePct ]──
  └──[ MOVE  0.0 → DB.rejectRatePct ]──`,
    notes:
      'The five KPI fields are set to 0.0 every scan before the conditional calculations run. Whenever a denominator is 0 (no shift time, no run time, no parts) the matching conditional networks are skipped and the field correctly remains 0.0. When a shift is ended and frozen, the active numbers are recalculated to the same values, so the end-of-shift OEE remains visible.',
    eq: 'availabilityPct := 0.0; performancePct := 0.0; qualityPct := 0.0; oeePct := 0.0; rejectRatePct := 0.0;',
  },
  {
    n: 34,
    section: 'kpi',
    title: 'Counter conversions DINT → REAL',
    sub: 'Unconditional parallel CONV branches',
    ladder: `──┬──[ CONV DINT→REAL  DB.totalCount → #t_CountReal ]──
  └──[ CONV DINT→REAL  DB.goodCount  → #t_GoodReal ]──`,
    notes: 'Makes the DINT counters available as REAL values for the Performance and Quality math boxes.',
    eq: '#t_CountReal := DINT_TO_REAL(totalCount); #t_GoodReal := DINT_TO_REAL(goodCount);',
  },
  {
    n: 35,
    section: 'kpi',
    title: 'Availability — division',
    sub: 'plannedProdTimeSec > 0.0 · DIV → #t_Ratio',
    ladder: `──┤ DB.plannedProdTimeSec > 0.0 ├────────────[ DIV  DB.runTimeSec / DB.plannedProdTimeSec → #t_Ratio ]`,
    notes: 'Computes the availability ratio only when Planned Production Time is non-zero.',
    eq: 'IF plannedProdTimeSec > 0.0 THEN #t_Ratio := runTimeSec / plannedProdTimeSec; END_IF;',
  },
  {
    n: 36,
    section: 'kpi',
    title: 'Availability — percent',
    sub: 'plannedProdTimeSec > 0.0 · MUL × 100 → DB.availabilityPct',
    ladder: `──┤ DB.plannedProdTimeSec > 0.0 ├────────────[ MUL  #t_Ratio * 100.0 → DB.availabilityPct ]`,
    notes:
      'Multiplies the ratio from Network 35 by 100. The result is in 0…100 % because runTimeSec ≤ plannedProdTimeSec by construction. If the condition is false, availabilityPct remains at the 0.0 default from Network 33.',
    eq: 'IF plannedProdTimeSec > 0.0 THEN availabilityPct := #t_Ratio * 100.0; END_IF;',
  },
  {
    n: 37,
    section: 'kpi',
    title: 'Performance — ideal time × total count',
    sub: 'runTime > 0, totalCount > 0, idealCycleTime > 0 · MUL → #t_Ratio',
    ladder: `──┤ DB.runTimeSec > 0.0 ├──┤ DB.totalCount > 0 ├──┤ DB.idealCycleTimeSec > 0.0 ├──[ MUL  DB.idealCycleTimeSec * #t_CountReal → #t_Ratio ]`,
    notes:
      'All three conditions must be true: running time exists, at least one part was counted and the ideal cycle time setpoint is valid (> 0). idealCycleValid (Network 48) mirrors that last check for the HMI.',
    eq: 'IF runTimeSec > 0.0 AND totalCount > 0 AND idealCycleTimeSec > 0.0 THEN #t_Ratio := idealCycleTimeSec * #t_CountReal; END_IF;',
  },
  {
    n: 38,
    section: 'kpi',
    title: 'Performance — × 100',
    sub: 'Same three conditions · MUL → #t_Ratio',
    ladder: `──┤ DB.runTimeSec > 0.0 ├──┤ DB.totalCount > 0 ├──┤ DB.idealCycleTimeSec > 0.0 ├──[ MUL  #t_Ratio * 100.0 → #t_Ratio ]`,
    notes: 'Scales the ideal time of all parts to a percentage numerator.',
    eq: 'IF runTimeSec > 0.0 AND totalCount > 0 AND idealCycleTimeSec > 0.0 THEN #t_Ratio := #t_Ratio * 100.0; END_IF;',
  },
  {
    n: 39,
    section: 'kpi',
    title: 'Performance — divide by run time',
    sub: 'Same three conditions · DIV → #t_Ratio',
    ladder: `──┤ DB.runTimeSec > 0.0 ├──┤ DB.totalCount > 0 ├──┤ DB.idealCycleTimeSec > 0.0 ├──[ DIV  #t_Ratio / DB.runTimeSec → #t_Ratio ]`,
    notes: 'Produces the raw performance percentage: ideal time for the parts produced ÷ actual run time × 100.',
    eq: 'IF runTimeSec > 0.0 AND totalCount > 0 AND idealCycleTimeSec > 0.0 THEN #t_Ratio := #t_Ratio / runTimeSec; END_IF;',
  },
  {
    n: 40,
    section: 'kpi',
    title: 'Performance — clamp at 100 %',
    sub: 'Same three conditions · MIN → DB.performancePct',
    ladder: `──┤ DB.runTimeSec > 0.0 ├──┤ DB.totalCount > 0 ├──┤ DB.idealCycleTimeSec > 0.0 ├──[ MIN  #t_Ratio, 100.0 → DB.performancePct ]`,
    notes:
      'MIN limits the result to 100.0 %. A raw value above 100 % means the machine produced faster than the ideal cycle time; that is usually a sign that idealCycleTimeSec is set too slow. With the conditions true, the raw value is always ≥ 0, so no lower clamp is required. When the conditions are false, performancePct remains at 0.0 from Network 33.',
    eq: 'IF runTimeSec > 0.0 AND totalCount > 0 AND idealCycleTimeSec > 0.0 THEN performancePct := MIN(#t_Ratio, 100.0); END_IF;',
  },
  {
    n: 41,
    section: 'kpi',
    title: 'Quality — good / total',
    sub: 'totalCount > 0 · DIV → #t_Ratio',
    ladder: `──┤ DB.totalCount > 0 ├──────────────────────[ DIV  #t_GoodReal / #t_CountReal → #t_Ratio ]`,
    notes: 'Runs only after at least one part has been counted, so the divisor is never zero.',
    eq: 'IF totalCount > 0 THEN #t_Ratio := #t_GoodReal / #t_CountReal; END_IF;',
  },
  {
    n: 42,
    section: 'kpi',
    title: 'Quality — × 100',
    sub: 'totalCount > 0 · MUL → #t_Ratio',
    ladder: `──┤ DB.totalCount > 0 ├──────────────────────[ MUL  #t_Ratio * 100.0 → #t_Ratio ]`,
    notes: 'Converts the good-part ratio to percent.',
    eq: 'IF totalCount > 0 THEN #t_Ratio := #t_Ratio * 100.0; END_IF;',
  },
  {
    n: 43,
    section: 'kpi',
    title: 'Quality — write and clamp',
    sub: 'totalCount > 0 · MIN → DB.qualityPct',
    ladder: `──┤ DB.totalCount > 0 ├──────────────────────[ MIN  #t_Ratio, 100.0 → DB.qualityPct ]`,
    notes:
      'Writes the quality percentage and limits it to 100.0 % as a guard against externally modified counters. totalCount = goodCount + rejectCount keeps quality between 0 and 100 % in normal operation. With no parts counted, qualityPct stays at 0.0.',
    eq: 'IF totalCount > 0 THEN qualityPct := MIN(#t_Ratio, 100.0); END_IF;',
  },
  {
    n: 44,
    section: 'kpi',
    title: 'Reject rate',
    sub: 'totalCount > 0 · SUB 100.0 − qualityPct → DB.rejectRatePct',
    ladder: `──┤ DB.totalCount > 0 ├──────────────────────[ SUB  100.0 − DB.qualityPct → DB.rejectRatePct ]`,
    notes: 'Reject rate is the complement of quality. It is written only when parts exist; otherwise it stays 0.0 instead of showing a misleading 100 %.',
    eq: 'IF totalCount > 0 THEN rejectRatePct := 100.0 - qualityPct; END_IF;',
  },
  {
    n: 45,
    section: 'kpi',
    title: 'OEE — Availability × Performance',
    sub: 'plannedProdTimeSec > 0.0 · MUL → #t_Ratio',
    ladder: `──┤ DB.plannedProdTimeSec > 0.0 ├────────────[ MUL  DB.availabilityPct * DB.performancePct → #t_Ratio ]`,
    notes: 'First multiplication of the OEE chain. If there is no planned production time, all factors are 0 and OEE stays 0.0.',
    eq: 'IF plannedProdTimeSec > 0.0 THEN #t_Ratio := availabilityPct * performancePct; END_IF;',
  },
  {
    n: 46,
    section: 'kpi',
    title: 'OEE — × Quality',
    sub: 'plannedProdTimeSec > 0.0 · MUL → #t_Ratio',
    ladder: `──┤ DB.plannedProdTimeSec > 0.0 ├────────────[ MUL  #t_Ratio * DB.qualityPct → #t_Ratio ]`,
    notes: 'Completes the product of the three OEE factors (each expressed as 0…100).',
    eq: 'IF plannedProdTimeSec > 0.0 THEN #t_Ratio := #t_Ratio * qualityPct; END_IF;',
  },
  {
    n: 47,
    section: 'kpi',
    title: 'OEE — scale to percent',
    sub: 'plannedProdTimeSec > 0.0 · DIV / 10000.0 → DB.oeePct',
    ladder: `──┤ DB.plannedProdTimeSec > 0.0 ├────────────[ DIV  #t_Ratio / 10000.0 → DB.oeePct ]`,
    notes:
      'Dividing the product of three percentages by 100 × 100 = 10000 gives OEE as a percentage: 90 × 95 × 99 / 10000 = 84.645 %. Since each factor is limited to 100, OEE is always in 0…100 %.',
    eq: 'IF plannedProdTimeSec > 0.0 THEN oeePct := #t_Ratio / 10000.0; END_IF;',
  },
  {
    n: 48,
    section: 'kpi',
    title: 'OEE status flags',
    sub: 'DB.oeeTargetMet · DB.idealCycleValid',
    ladder: `Rung 1  ──┤ DB.oeeTargetPct > 0.0 ├──┤ DB.oeePct >= DB.oeeTargetPct ├────( ) DB.oeeTargetMet
Rung 2  ──┤ DB.idealCycleTimeSec > 0.0 ├──────────────────────────────────( ) DB.idealCycleValid`,
    notes:
      'oeeTargetMet compares the live OEE with the HMI target; a target of 0 disables the flag. idealCycleValid reports whether the Performance master data is usable. Both flags are convenience bits for HMI colouring; they are not used by the OEE math.',
    eq: `oeeTargetMet    := (oeeTargetPct > 0.0) AND (oeePct >= oeeTargetPct);
idealCycleValid := idealCycleTimeSec > 0.0;`,
  },

  // =========================================================================
  // SECTION 7 — HMI STATUS MIRRORS & LAMPS (N49–N50)
  // =========================================================================
  {
    n: 49,
    section: 'outputs',
    title: 'Input status mirrors',
    sub: 'Raw inputs and ResetActive copied into DB1 for HMI diagnostics',
    ladder: `Rung 1  ──┤ FaultActive ├──────────────────( ) DB.faultActive
Rung 2  ──┤ MaterialLow ├──────────────────( ) DB.materialLow
Rung 3  ──┤ QualityHold ├──────────────────( ) DB.qualityHold
Rung 4  ──┤ PlannedBreak ├─────────────────( ) DB.plannedBreak
Rung 5  ──┤ M20.3 "ResetActive" ├───────────( ) DB.resetActive
Rung 6  ──┤ EStop_OK ├─────────────────────( ) DB.eStopOk
Rung 7  ──┤ DoorClosed ├───────────────────( ) DB.doorClosed
Rung 8  ──┤ AutoMode ├─────────────────────( ) DB.autoMode`,
    notes:
      'These eight bits mirror the field signals (and the internal reset flag) into the non-optimized DB so an S7comm / OPC UA / WinCC client can display the complete cause chain without reading the input process image separately. They are read-only diagnostics for the HMI; the logic always uses the real inputs.',
    eq: 'faultActive := FaultActive; materialLow := MaterialLow; qualityHold := QualityHold; plannedBreak := PlannedBreak; resetActive := ResetActive; eStopOk := EStop_OK; doorClosed := DoorClosed; autoMode := AutoMode;',
  },
  {
    n: 50,
    section: 'outputs',
    title: 'Panel lamps (optional)',
    sub: 'Q0.0 RunningLamp · Q0.1 UnplannedStopLamp · Q0.2 PlannedStopLamp · Q0.3 ShiftActiveLamp',
    ladder: `Rung 1  ──┤ DB.machineRunning ├─────( ) Q0.0 "RunningLamp"
Rung 2  ──┤ DB.unplannedStop ├──────( ) Q0.1 "UnplannedStopLamp"
Rung 3  ──┤ DB.plannedStopActive ├──( ) Q0.2 "PlannedStopLamp"
Rung 4  ──┤ DB.shiftActive ├────────( ) Q0.3 "ShiftActiveLamp"`,
    notes:
      'Four optional 24 VDC panel lamps give operators immediate visual feedback. They are not required for OEE calculation; leave the coils out or leave Q0.0–Q0.3 unconnected if no lamps are wired. Active-low lamp wiring can be accommodated by external relays; keep the PLC logic active-high.',
    eq: 'RunningLamp := machineRunning; UnplannedStopLamp := unplannedStop; PlannedStopLamp := plannedStopActive; ShiftActiveLamp := shiftActive;',
  },
];

module.exports = { NETWORKS };
