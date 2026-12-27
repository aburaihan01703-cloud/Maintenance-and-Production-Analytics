# S7-1200 Machine OEE — Siemens S7-1200 Ladder Program

> Shift OEE, production data, runtime and downtime — pure Ladder (LAD) for Siemens SIMATIC S7-1200

| Item | Specification |
| --- | --- |
| Controller | Siemens SIMATIC S7-1200 · CPU 1214C / 1215C (FW V4.4+) |
| Software | TIA Portal V16 or newer (LAD) |
| Program | OB1 "Main" · LAD · 50 networks |
| Data block | DB1 "OEE_Data" · non-optimized · 130 bytes |
| Time base | 1 Hz clock-memory pulse (P contact) + 1 ms TON for cycle time |
| Web simulator | `npm start` → http://localhost:3100 (mirrors all 50 networks scan-for-scan) |
| Automated tests | `npm test` (Node.js built-in test runner) |

## Contents

- [How it works](#how-it-works)
- [OEE definitions & formulas](#oee-definitions--formulas)
- [I/O, memory & instance map](#io-memory--instance-map)
- [DB1 "OEE_Data" layout (non-optimized)](#db1-oee_data-layout-non-optimized)
- [Stop reasons & priority](#stop-reasons--priority)
- [Ladder notation](#ladder-notation)
- [Section 1 — Session, machine state & edge detection (Networks 1–8)](#section-1--session-machine-state-and-edge-detection)
- [Section 2 — Session reset (Networks 9–12)](#section-2--session-reset)
- [Section 3 — Time accounting (Networks 13–15)](#section-3--time-accounting)
- [Section 4 — Production & cycle data (Networks 16–21)](#section-4--production-and-cycle-data)
- [Section 5 — Stop events, reasons & downtime Pareto (Networks 22–32)](#section-5--stop-events-reasons-and-downtime-pareto)
- [Section 6 — OEE calculation (Networks 33–48)](#section-6--oee-calculation)
- [Section 7 — HMI status mirrors & lamps (Networks 49–50)](#section-7--hmi-status-mirrors-and-lamps)
- [TIA Portal setup checklist](#tia-portal-setup-checklist)
- [Functional test plan](#functional-test-plan)
- [Design assumptions & limits](#design-assumptions--limits)

## How it works

The program is a complete, self-contained OEE measurement layer for one machine. It owns a small run latch and a shift session, but it does not replace the machine's safety circuit or motion controller. Every value the HMI needs is written to one non-optimized data block, **DB1 "OEE_Data"**, which can be read over S7comm (PUT/GET), OPC UA or WinCC.

A **shift** is started with `ShiftStartPB` and ended with `ShiftEndPB`. Starting a new shift from idle automatically clears the previous session; `ResetPB` clears the session only while no shift is active. While the shift is active, every second on the 1 Hz time base falls into exactly one bucket:

```text
Shift active
├── PlannedBreak = 1 ─────────────► plannedStopTimeSec   (planned downtime, excluded from OEE)
└── PlannedBreak = 0
    ├── machineRunning = 1 ──────► runTimeSec
    └── machineRunning = 0 ──────► unplannedStopTimeSec (also split over reasons 1…6)

Planned Production Time = runTimeSec + unplannedStopTimeSec
Planned Time            = Planned Production Time + plannedStopTimeSec
```

`machineRunning` is a seal-in latch: `StartPB` sets it, and any stop cause (`StopPB`, `FaultActive`, `MaterialLow`, `QualityHold`, `PlannedBreak`, E-stop loss, guard-door opening, loss of AUTO, or shift end) drops it in the same scan. The operator restarts with `StartPB` after clearing the cause. When the machine is running, each rising edge of `CycleDone` counts one part (`PartOK` = 1 → good, 0 → reject) and the `TON_CycleTime` timer is captured and reset for the next cycle.

Every unplanned stop is classified by a latched cause: **E-stop (1) > guard door (2) > machine fault (3) > material shortage (4) > quality hold (5) > stopped/manual/awaiting start (6)**. The seconds and event counts for each reason are accumulated separately, which gives the HMI a ready-made downtime Pareto. The complete scan order is shown in the 50 networks below.

## OEE definitions & formulas

| KPI | Formula / accumulation | Notes |
| --- | --- | --- |
| Planned Time | plannedTimeSec += 1.0 s  while shiftActive | The whole shift clock, including planned stops. |
| Planned Production Time | plannedProdTimeSec = runTimeSec + unplannedStopTimeSec | Equal to plannedTimeSec − plannedStopTimeSec, because each 1 Hz tick falls into exactly one bucket. |
| Availability | Availability % = runTimeSec / plannedProdTimeSec × 100 | 0 when plannedProdTimeSec = 0. Never exceeds 100 % by construction. |
| Performance | Performance % = MIN(100, idealCycleTimeSec × totalCount × 100 / runTimeSec) | 0 when runTimeSec = 0, totalCount = 0 or idealCycleTimeSec ≤ 0. Clamped at 100 %; if the raw value exceeds 100 %, review the ideal cycle time master data. |
| Quality | Quality % = MIN(100, goodCount / totalCount × 100) | 0 when totalCount = 0. Reject Rate % = 100 − Quality %. |
| OEE | OEE % = Availability % × Performance % × Quality % / 10000 | 0 when plannedProdTimeSec = 0. With percentages as whole numbers: 90 × 95 × 99 / 10000 = 84.645 %. |

All percentage fields are stored as **0…100** numbers (not 0…1 ratios). Times are stored in **seconds** as REAL; the HMI formats them as `hh:mm:ss`. The ideal cycle time and OEE target are DB1 setpoints writable by the HMI; every other field is written only by the PLC.

## I/O, memory & instance map

### Digital inputs (CPU onboard DI, I0.0–I1.5)

| Address | Symbol | Field device / signal | Purpose in the program | Group |
| --- | --- | --- | --- | --- |
| I0.0 | `EStop_OK` | NC contact (1 = circuit healthy) | Drops machineRunning and ShiftActive-running when 0. Stop reason 1. | Safety |
| I0.1 | `DoorClosed` | NO contact (1 = guard closed) | Drops machineRunning when 0. Stop reason 2. | Safety |
| I0.2 | `StartPB` | NO momentary pushbutton | Sets the machineRunning latch if all run conditions are healthy. | Control |
| I0.3 | `StopPB` | NO momentary pushbutton | Breaks the machineRunning latch while pressed. No stop reason input is latched for it -> reason 6 unless a higher-priority cause is active. | Control |
| I0.4 | `AutoMode` | Selector (1 = AUTO) | Must be 1 to run; mirrored to DB1.autoMode. | Control |
| I0.5 | `CycleDone` | NO, one pulse per completed cycle | Rising edge = one part produced. Filtered by machineRunning (N7). | Production |
| I0.6 | `PartOK` | Level (1 = good, 0 = reject) | Sampled in the same scan as the CycleDone rising edge. | Production |
| I0.7 | `FaultActive` | NO (1 = machine / drive fault) | Drops machineRunning. Stop reason 3. | Stop cause |
| I1.0 | `MaterialLow` | NO (1 = material shortage) | Drops machineRunning. Stop reason 4. | Stop cause |
| I1.1 | `QualityHold` | NO (1 = quality hold / blocked) | Drops machineRunning. Stop reason 5. | Stop cause |
| I1.2 | `PlannedBreak` | Selector (1 = planned stop) | Planned downtime (break, no demand, planned maintenance). Drops machineRunning; time goes to plannedStopTimeSec, not unplanned. | Planned stop |
| I1.3 | `ShiftStartPB` | NO momentary pushbutton (or HMI bit) | Sets shiftActive. Starting from idle automatically clears the previous shift data. | Session |
| I1.4 | `ShiftEndPB` | NO momentary pushbutton (or HMI bit) | Resets shiftActive and machineRunning; all session values freeze. Has priority over ShiftStartPB. | Session |
| I1.5 | `ResetPB` | NO momentary pushbutton (or HMI bit) | Clears session data only while shiftActive = 0; ignored during an active shift. | Session |

> Inputs are read as **active-high** process-image bits. `EStop_OK` is the only normally-closed field contact: healthy = 1, pressed/broken = 0. `StopPB` and the three pushbuttons are treated as normally-open momentary devices.

### Digital outputs (optional panel lamps)

| Address | Symbol | Function |
| --- | --- | --- |
| Q0.0 | `RunningLamp` | machineRunning = 1 |
| Q0.1 | `UnplannedStopLamp` | unplannedStop = 1 |
| Q0.2 | `PlannedStopLamp` | plannedStopActive = 1 |
| Q0.3 | `ShiftActiveLamp` | shiftActive = 1 |

> The lamp outputs are optional. Leave Q0.0–Q0.3 unconnected if no lamps are wired; the OEE logic does not depend on them.

### Memory bits (MB20)

| Address | Symbol | Function |
| --- | --- | --- |
| M20.0 | `Tick1s` | One-scan pulse on every rising edge of "Clock_1Hz" (once per second). |
| M20.1 | `CycleDoneEdge` | One-scan pulse on the rising edge of CycleDone (I0.5). |
| M20.2 | `CyclePulse` | CycleDoneEdge AND machineRunning = valid part pulse. |
| M20.3 | `ResetActive` | Session clear is active (idle reset, or the first scan of a new shift from idle). |
| M20.4 | `UnplannedStopEdge` | One-scan pulse when unplannedStop rises. |
| M20.5 | `PlannedStopEdge` | One-scan pulse when plannedStopActive rises. |
| M20.6 | `ResetCycleTimer` | TRUE for the CyclePulse scan; resets TON_CycleTime after the cycle time has been captured. |
| M20.7 | `(spare)` | Not used. Keep MB20 free of other logic. |
| M21.0 | `Edge_1Hz` | Edge memory bit of the positive-edge contact (P) on "Clock_1Hz" in N5. Use only here. |
| M21.1 | `Edge_CycleDone` | Edge memory bit of the P contact on I0.5 CycleDone in N6. Use only here. |
| M21.2 | `Edge_UnplannedStop` | Edge memory bit of the P contact on DB.unplannedStop in N8. Use only here. |
| M21.3 | `Edge_PlannedStop` | Edge memory bit of the P contact on DB.plannedStopActive in N8. Use only here. |

> Keep MB20 exclusively for this program. The clock memory byte is configured separately (suggested MB10), and the system tag `"Clock_1Hz"` is used symbolically in Network 5.

### IEC instance DBs

| Instance | Type | Purpose |
| --- | --- | --- |
| "TON_CycleTime" | TON | The only IEC instance DB. Measures elapsed time between valid CyclePulse edges. PT = T#1h; ET is read by N17–N19 and reset via M20.6. |

### OB1 Temp variables

| Variable | Type | Purpose |
| --- | --- | --- |
| `#t_CycleMs` | DINT | TON_CycleTime.ET converted from TIME to milliseconds (N17). |
| `#t_CycleReal` | REAL | Cycle time in milliseconds as REAL (N18), divided by 1000 in N19. |
| `#t_CountReal` | REAL | totalCount converted to REAL for the Performance formula (N34). |
| `#t_GoodReal` | REAL | goodCount converted to REAL for the Quality formula (N34). |
| `#t_Ratio` | REAL | Shared scratch REAL for the multi-step KPI networks (N35–N47). Networks execute top-to-bottom, so sequential reuse is safe. |

## DB1 "OEE_Data" layout (non-optimized)

Create DB1 as a global data block, set its block number to 1, and **uncheck Optimized block access**. Enter the variables in this exact order so the Offset column matches. Total size: **130 bytes** (last bit 129.7 is spare).

| Offset | Name | Type | Access | Start value | Description |
| --- | --- | --- | --- | --- | --- |
| 0.0 | `idealCycleTimeSec` | REAL | HMI R/W | 13.5 | Ideal cycle time for Performance (seconds). Set to 0 to flag invalid master data. |
| 4.0 | `oeeTargetPct` | REAL | HMI R/W | 85.0 | OEE target in percent (0 disables targetMet). |
| 8.0 | `plannedTimeSec` | REAL | R | 0.0 | Total time while shiftActive = 1 (seconds). |
| 12.0 | `plannedProdTimeSec` | REAL | R | 0.0 | Planned Production Time = runTimeSec + unplannedStopTimeSec. |
| 16.0 | `runTimeSec` | REAL | R | 0.0 | Time while machineRunning = 1 (seconds). |
| 20.0 | `plannedStopTimeSec` | REAL | R | 0.0 | Time while plannedStopActive = 1 (seconds). |
| 24.0 | `unplannedStopTimeSec` | REAL | R | 0.0 | Time while unplannedStop = 1 (seconds). |
| 28.0 | `currentStopTimeSec` | REAL | R | 0.0 | Duration of the stop currently in progress (planned or unplanned). Resets to 0 when running or when the shift is inactive. |
| 32.0 | `downtimeReason1Sec` | REAL | R | 0.0 | Unplanned stop seconds attributed to reason 1 — Emergency stop. |
| 36.0 | `downtimeReason2Sec` | REAL | R | 0.0 | Unplanned stop seconds attributed to reason 2 — Guard door open. |
| 40.0 | `downtimeReason3Sec` | REAL | R | 0.0 | Unplanned stop seconds attributed to reason 3 — Machine fault. |
| 44.0 | `downtimeReason4Sec` | REAL | R | 0.0 | Unplanned stop seconds attributed to reason 4 — Material shortage. |
| 48.0 | `downtimeReason5Sec` | REAL | R | 0.0 | Unplanned stop seconds attributed to reason 5 — Quality hold. |
| 52.0 | `downtimeReason6Sec` | REAL | R | 0.0 | Unplanned stop seconds attributed to reason 6 — Stopped / manual / awaiting start. |
| 56.0 | `availabilityPct` | REAL | R | 0.0 | Availability = runTimeSec / plannedProdTimeSec × 100. |
| 60.0 | `performancePct` | REAL | R | 0.0 | Performance = min(100, idealCycleTimeSec × totalCount × 100 / runTimeSec). |
| 64.0 | `qualityPct` | REAL | R | 0.0 | Quality = min(100, goodCount / totalCount × 100). |
| 68.0 | `oeePct` | REAL | R | 0.0 | OEE = availabilityPct × performancePct × qualityPct / 10000. |
| 72.0 | `rejectRatePct` | REAL | R | 0.0 | Reject rate = 100 − qualityPct (0 when no parts). |
| 76.0 | `cycleTimeSec` | REAL | R | 0.0 | Last valid cycle time between two CycleDone pulses (seconds), measured by "TON_CycleTime". |
| 80.0 | `totalCount` | DINT | R | 0 | Total parts counted on valid CyclePulse edges. |
| 84.0 | `goodCount` | DINT | R | 0 | Good parts: CyclePulse AND PartOK = 1. |
| 88.0 | `rejectCount` | DINT | R | 0 | Reject parts: CyclePulse AND PartOK = 0. |
| 92.0 | `unplannedStopCount` | DINT | R | 0 | Number of unplanned stop events in the session. |
| 96.0 | `plannedStopCount` | DINT | R | 0 | Number of planned stop events in the session. |
| 100.0 | `stopCountReason1` | DINT | R | 0 | Unplanned stop events attributed to reason 1 — Emergency stop. |
| 104.0 | `stopCountReason2` | DINT | R | 0 | Unplanned stop events attributed to reason 2 — Guard door open. |
| 108.0 | `stopCountReason3` | DINT | R | 0 | Unplanned stop events attributed to reason 3 — Machine fault. |
| 112.0 | `stopCountReason4` | DINT | R | 0 | Unplanned stop events attributed to reason 4 — Material shortage. |
| 116.0 | `stopCountReason5` | DINT | R | 0 | Unplanned stop events attributed to reason 5 — Quality hold. |
| 120.0 | `stopCountReason6` | DINT | R | 0 | Unplanned stop events attributed to reason 6 — Stopped / manual / awaiting start. |
| 124.0 | `activeStopReason` | INT | R | 0 | 0 = no unplanned stop. Otherwise the latched cause (1–6) of the current unplanned stop. |
| 126.0 | `lastStopReason` | INT | R | 0 | Cause of the current / most recent unplanned stop; retained after restart until the next stop or reset. |
| 128.0 | `shiftActive` | BOOL | R | FALSE | Shift latch. |
| 128.1 | `machineRunning` | BOOL | R | FALSE | Machine run latch. |
| 128.2 | `plannedStopActive` | BOOL | R | FALSE | shiftActive AND PlannedBreak. |
| 128.3 | `unplannedStop` | BOOL | R | FALSE | shiftActive AND NOT PlannedBreak AND NOT machineRunning. |
| 128.4 | `oeeTargetMet` | BOOL | R | FALSE | oeeTargetPct > 0 AND oeePct >= oeeTargetPct. |
| 128.5 | `idealCycleValid` | BOOL | R | FALSE | idealCycleTimeSec > 0. |
| 128.6 | `ready` | BOOL | R | FALSE | EStop_OK AND DoorClosed AND AutoMode. |
| 128.7 | `faultActive` | BOOL | R | FALSE | Mirror of I0.7 FaultActive. |
| 129.0 | `materialLow` | BOOL | R | FALSE | Mirror of I1.0 MaterialLow. |
| 129.1 | `qualityHold` | BOOL | R | FALSE | Mirror of I1.1 QualityHold. |
| 129.2 | `plannedBreak` | BOOL | R | FALSE | Mirror of I1.2 PlannedBreak. |
| 129.3 | `resetActive` | BOOL | R | FALSE | Mirror of M20.3 ResetActive. |
| 129.4 | `eStopOk` | BOOL | R | TRUE | Mirror of I0.0 EStop_OK. |
| 129.5 | `doorClosed` | BOOL | R | TRUE | Mirror of I0.1 DoorClosed. |
| 129.6 | `autoMode` | BOOL | R | FALSE | Mirror of I0.4 AutoMode. |
| 129.7 | `(spare)` | BOOL | — | FALSE | Unused bit. DB ends at byte 129; total size 130 bytes. |

S7comm / nodes7 examples: `DB1,REAL0` (idealCycleTimeSec), `DB1,REAL68` (oeePct), `DB1,REAL16` (runTimeSec), `DB1,DINT80` (totalCount), `DB1,INT124` (activeStopReason), `DB1,X128.1` (machineRunning). If your project assigns a different block number to OEE_Data, change `DB1` accordingly.

## Stop reasons & priority

| Code | Key | Label | Active when (while unplannedStop = 1) | Type | Seconds field | Event count field |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | `ESTOP` | Emergency stop | I0.0 EStop_OK = 0 | Unplanned | `downtimeReason1Sec` | `stopCountReason1` |
| 2 | `DOOR_OPEN` | Guard door open | I0.1 DoorClosed = 0 | Unplanned | `downtimeReason2Sec` | `stopCountReason2` |
| 3 | `MACHINE_FAULT` | Machine fault | I0.7 FaultActive = 1 | Unplanned | `downtimeReason3Sec` | `stopCountReason3` |
| 4 | `MATERIAL_LOW` | Material shortage | I1.0 MaterialLow = 1 | Unplanned | `downtimeReason4Sec` | `stopCountReason4` |
| 5 | `QUALITY_HOLD` | Quality hold | I1.1 QualityHold = 1 | Unplanned | `downtimeReason5Sec` | `stopCountReason5` |
| 0 | `NONE` | No unplanned stop | — | — | — | — |
| 6 | `STOPPED` | Stopped / manual / awaiting start | StopPB pressed, or shift active with no specific cause | Unplanned | `downtimeReason6Sec` | `stopCountReason6` |

**Priority and latching.** While an unplanned stop exists, Networks 23–29 decode the cause. Networks 24–29 execute top-to-bottom, so the **last true override wins**: E-stop (1) beats door (2), door beats fault (3), fault beats material shortage (4), and material shortage beats quality hold (5); reason 6 is the default when no specific cause is present. Once a specific cause (1–5) has been latched, it remains the active reason for the rest of that stop even if the cause clears — the time until restart is still attributed to the root cause. If no specific cause was present, the reason is 6 (StopPB, or an active shift that has not been started yet).

`lastStopReason` mirrors the final latched cause during the stop and is retained after restart until the next stop or an idle reset. Every unplanned-stop second increments exactly one `downtimeReasonNSec`, so `downtimeReason1Sec + … + downtimeReason6Sec = unplannedStopTimeSec`; every unplanned-stop event increments exactly one `stopCountReasonN`, so `stopCountReason1 + … + stopCountReason6 = unplannedStopCount`.

## Ladder notation

```text
──┤ X ├──      normally-open contact (TRUE when bit X = 1)
──┤/ X ├──     normally-closed contact (TRUE when bit X = 0)
       Signal
──┤ P ├──      positive-edge contact: TRUE for one scan on a rising edge of Signal;
       EdgeBit     EdgeBit (M21.x) stores the previous signal state and must be unique
──( ) X        output coil
──[ OP ... ]   box instruction enabled by the power flow of its rung
┬── ├── └──    parallel branches (OR)
DB.x           shorthand for "OEE_Data".x — enter the full symbolic name in TIA Portal
```

In TIA Portal a network may contain a single rung or several parallel branches. Networks 9–13, 16, 22, 31–34 and 49–50 contain several independent branches under one network number; if your editor window is narrow, enter each branch as its own consecutive network. **Do not reorder** the networks: scan order is part of the logic for edge detection, cycle-time capture/reset and stop-reason priority.

## Section 1 — Session, machine state & edge detection (Networks 1–8)

Shift latch, automatic session reset, run latch, stop states and the edge detectors that drive everything else.

<a id="net-1"></a>

### Network 1 — Reset active

`M20.3 ResetActive · idle reset / auto-clear for a new shift`

```text
        ┌──┤ ResetPB ├────────────────────┐
────────┤                                  ├──┤/ shiftActive ├──( ) M20.3 "ResetActive"
        └──┤ ShiftStartPB ├──┤/ ShiftEndPB ├┘
```

Reset is only possible while no shift is active. Pressing ResetPB during a shift therefore does nothing. Starting a new shift from idle makes ResetActive TRUE for the first scan of that shift, which auto-clears the previous session in Networks 9–12. On the next scan shiftActive is TRUE and ResetActive drops again. ShiftEndPB blocks the auto-clear if both start and end are pressed together.

**Logic:**

```text
ResetActive := NOT shiftActive AND (ResetPB OR (ShiftStartPB AND NOT ShiftEndPB))
```

<a id="net-2"></a>

### Network 2 — Shift active latch

`DB.shiftActive · set-dominant with Stop/Reset handling`

```text
        ┌──┤ ShiftStartPB ├──┐
────────┤                     ├──┤/ ShiftEndPB ├──┬──┤/ ResetPB ├──┬──( ) DB.shiftActive
        └──┤ shiftActive ├────┘                  └──┤ shiftActive ├─┘
```

ShiftStartPB sets the latch. ShiftEndPB always wins and ends/freezes the shift. ResetPB blocks starting from idle, but is ignored once the shift is active (the lower parallel contact keeps the rung closed). If ShiftStartPB is held while the shift is inactive and ResetPB is pressed, the shift does not start.

**Logic:**

```text
shiftActive := (ShiftStartPB OR shiftActive) AND NOT ShiftEndPB AND (NOT ResetPB OR shiftActive)
```

<a id="net-3"></a>

### Network 3 — Machine running latch

`DB.machineRunning · all run permissives in series`

```text
        ┌──┤ StartPB ├──┐
────────┤                ├──┤ shiftActive ├──┤ EStop_OK ├──┤ DoorClosed ├──┤ AutoMode ├──┤/ FaultActive ├──
        └──┤ machineRunning├─┘
        ──┤/ MaterialLow ├──┤/ QualityHold ├──┤/ PlannedBreak ├──┤/ StopPB ├──( ) DB.machineRunning
```

The run latch seals in through StartPB and only closes when a shift is active, the E-stop circuit is healthy, the guard door is closed, the machine is in AUTO, no fault / material shortage / quality hold / planned break is present, and StopPB is released. Any drop clears the latch in the same scan. Because every stop cause breaks the seal-in, the operator must press StartPB again after clearing the cause — there is no automatic restart. StopPB is treated as a normally-open momentary pushbutton; invert it in the tag or wiring if your field device is NC.

**Logic:**

```text
machineRunning := (StartPB OR machineRunning) AND shiftActive AND EStop_OK AND DoorClosed AND AutoMode AND NOT FaultActive AND NOT MaterialLow AND NOT QualityHold AND NOT PlannedBreak AND NOT StopPB
```

<a id="net-4"></a>

### Network 4 — Operating-state flags

`plannedStopActive · unplannedStop · ready`

```text
Rung 1  ──┤ shiftActive ├──┤ PlannedBreak ├─────────────────────────────( ) DB.plannedStopActive
Rung 2  ──┤ shiftActive ├──┤/ PlannedBreak ├──┤/ machineRunning ├───────( ) DB.unplannedStop
Rung 3  ──┤ EStop_OK ├──┤ DoorClosed ├──┤ AutoMode ├────────────────────( ) DB.ready
```

plannedStopActive = shift running under a planned stop (PlannedBreak = 1). unplannedStop = shift active, not a planned break, and the machine is not running. These two flags are mutually exclusive and partition the shift time together with machineRunning. ready is a convenience flag for the HMI (safety circuit healthy, door closed, AUTO selected), independent of the shift state.

**Logic:**

```text
plannedStopActive := shiftActive AND PlannedBreak
unplannedStop     := shiftActive AND NOT PlannedBreak AND NOT machineRunning
ready             := EStop_OK AND DoorClosed AND AutoMode
```

<a id="net-5"></a>

### Network 5 — 1 Hz time-base pulse

`P contact "Clock_1Hz" / M21.0 → M20.0 Tick1s`

```text
       "Clock_1Hz" (system tag)                     M20.0 "Tick1s"
──┤ P ├───────────────────────────────────────────────( ) M20.0 "Tick1s"
       M21.0 "Edge_1Hz" (edge memory bit)
```

Enable the clock memory byte in the CPU properties; TIA provides the system tag "Clock_1Hz" (its address depends on the clock memory byte you configure). The positive-edge contact (P) compares the current state of the scanned operand (top label) with its edge memory bit (bottom label) and passes power for exactly one scan on every rising edge — i.e. exactly one Tick1s pulse per second. M21.0 is used only here. All time registers add 1.0 s on this pulse, so PLC scan time cannot accumulate into the shift totals.

**Logic:**

```text
Tick1s := rising edge of "Clock_1Hz", detected by a P contact with edge memory bit M21.0;
```

<a id="net-6"></a>

### Network 6 — CycleDone edge detection

`P contact CycleDone (I0.5) / M21.1 → M20.1 CycleDoneEdge`

```text
       CycleDone (I0.5)                              M20.1 "CycleDoneEdge"
──┤ P ├───────────────────────────────────────────────( ) M20.1 "CycleDoneEdge"
       M21.1 "Edge_CycleDone" (edge memory bit)
```

One pulse per completed cycle / produced part. Holding CycleDone high does not create additional counts; a new rising edge is required. M21.1 is used only for this edge. If your machine gives a level ("cycle running") instead of a pulse, generate a one-shot on the machine side or feed a cycle-end sensor here.

**Logic:**

```text
CycleDoneEdge := rising edge of CycleDone (I0.5), detected by a P contact with edge memory bit M21.1;
```

<a id="net-7"></a>

### Network 7 — Valid cycle pulse

`M20.2 CyclePulse · counts only while running`

```text
──┤ M20.1 "CycleDoneEdge" ├──┤ DB.machineRunning ├──────( ) M20.2 "CyclePulse"
```

A CycleDone edge is accepted as a produced part only when the machine is running in the same scan. Pulses while stopped, during a planned break, or during setup are ignored. PartOK is sampled in the same scan as this pulse (Network 16).

**Logic:**

```text
CyclePulse := CycleDoneEdge AND machineRunning
```

<a id="net-8"></a>

### Network 8 — Stop-event edge detection

`P contacts unplannedStop / plannedStopActive → M20.4 / M20.5`

```text
       DB.unplannedStop                              M20.4 "UnplannedStopEdge"
──┤ P ├───────────────────────────────────────────────( ) M20.4 "UnplannedStopEdge"
       M21.2 "Edge_UnplannedStop" (edge memory bit)

       DB.plannedStopActive                          M20.5 "PlannedStopEdge"
──┤ P ├───────────────────────────────────────────────( ) M20.5 "PlannedStopEdge"
       M21.3 "Edge_PlannedStop" (edge memory bit)
```

Rising edges of the two stop flags create one-scan event pulses used to count stop events (Networks 22 and 32). M21.2 and M21.3 are dedicated to these two contacts. Going directly from running into a planned break counts as one planned stop and does not create an unplanned-stop event. Changing from an unplanned stop into a planned break ends the unplanned stop without a new unplanned event.

**Logic:**

```text
UnplannedStopEdge := rising edge of DB.unplannedStop (P contact, edge memory M21.2);
PlannedStopEdge   := rising edge of DB.plannedStopActive (P contact, edge memory M21.3);
```

## Section 2 — Session reset (Networks 9–12)

Clears the previous shift on Start Shift (idle) or on ResetPB while idle. Ignored while a shift is active. Setpoints are never cleared.

<a id="net-9"></a>

### Network 9 — Reset time registers

`M20.3 ResetActive · twelve parallel MOVE branches`

```text
──┤ M20.3 "ResetActive" ├──┬──[ MOVE  0.0 → DB.plannedTimeSec ]──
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
                           └──[ MOVE  0.0 → DB.downtimeReason6Sec ]──
```

Enter these as parallel MOVE branches of one network, or as consecutive networks with the same ResetActive contact. The setpoints idealCycleTimeSec and oeeTargetPct at offsets 0.0 and 4.0 are intentionally not reset. plannedProdTimeSec is also recomputed by Network 15 on every scan.

**Logic:**

```text
IF ResetActive THEN plannedTimeSec := 0.0; plannedProdTimeSec := 0.0; runTimeSec := 0.0; plannedStopTimeSec := 0.0; unplannedStopTimeSec := 0.0; currentStopTimeSec := 0.0; downtimeReason1Sec..6Sec := 0.0; END_IF;
```

<a id="net-10"></a>

### Network 10 — Reset production and stop counters

`M20.3 ResetActive · eleven parallel MOVE branches`

```text
──┤ M20.3 "ResetActive" ├──┬──[ MOVE  0 → DB.totalCount ]──
                           ├──[ MOVE  0 → DB.goodCount ]──
                           ├──[ MOVE  0 → DB.rejectCount ]──
                           ├──[ MOVE  0 → DB.unplannedStopCount ]──
                           ├──[ MOVE  0 → DB.plannedStopCount ]──
                           ├──[ MOVE  0 → DB.stopCountReason1 ]──
                           ├──[ MOVE  0 → DB.stopCountReason2 ]──
                           ├──[ MOVE  0 → DB.stopCountReason3 ]──
                           ├──[ MOVE  0 → DB.stopCountReason4 ]──
                           ├──[ MOVE  0 → DB.stopCountReason5 ]──
                           └──[ MOVE  0 → DB.stopCountReason6 ]──
```

Clears total, good, reject, stop-event counters and the six per-reason event counters.

**Logic:**

```text
IF ResetActive THEN totalCount := 0; goodCount := 0; rejectCount := 0; unplannedStopCount := 0; plannedStopCount := 0; stopCountReason1..6 := 0; END_IF;
```

<a id="net-11"></a>

### Network 11 — Reset stop-reason registers

`M20.3 ResetActive · activeStopReason and lastStopReason`

```text
──┤ M20.3 "ResetActive" ├──┬──[ MOVE  0 → DB.activeStopReason ]──
                           └──[ MOVE  0 → DB.lastStopReason ]──
```

Clears the live cause and the remembered last cause.

**Logic:**

```text
IF ResetActive THEN activeStopReason := 0; lastStopReason := 0; END_IF;
```

<a id="net-12"></a>

### Network 12 — Reset KPI and cycle-time fields

`M20.3 ResetActive · six parallel MOVE branches`

```text
──┤ M20.3 "ResetActive" ├──┬──[ MOVE  0.0 → DB.availabilityPct ]──
                           ├──[ MOVE  0.0 → DB.performancePct ]──
                           ├──[ MOVE  0.0 → DB.qualityPct ]──
                           ├──[ MOVE  0.0 → DB.oeePct ]──
                           ├──[ MOVE  0.0 → DB.rejectRatePct ]──
                           └──[ MOVE  0.0 → DB.cycleTimeSec ]──
```

Zeroes the displayed KPIs and the last measured cycle time immediately. Networks 33–48 recalculate the KPIs from zero registers on the same scan, so the fields stay at 0.0 while no shift is active.

**Logic:**

```text
IF ResetActive THEN availabilityPct := 0.0; performancePct := 0.0; qualityPct := 0.0; oeePct := 0.0; rejectRatePct := 0.0; cycleTimeSec := 0.0; END_IF;
```

## Section 3 — Time accounting (Networks 13–15)

Adds exactly 1.0 s per 1 Hz pulse to planned, run, planned-stop and unplanned-stop registers. Planned production time is derived as Run + Unplanned Stop.

<a id="net-13"></a>

### Network 13 — Per-second time accumulation

`M20.0 Tick1s · planned / planned-stop / run / unplanned-stop / current-stop`

```text
Rung 1  ──┤ M20.0 "Tick1s" ├──┤ DB.shiftActive ├────────────────────────────[ ADD  DB.plannedTimeSec + 1.0 → DB.plannedTimeSec ]
Rung 2  ──┤ M20.0 "Tick1s" ├──┤ DB.plannedStopActive ├──────────────────────[ ADD  DB.plannedStopTimeSec + 1.0 → DB.plannedStopTimeSec ]
Rung 3  ──┤ M20.0 "Tick1s" ├──┤ DB.machineRunning ├────────────────────────[ ADD  DB.runTimeSec + 1.0 → DB.runTimeSec ]
Rung 4  ──┤ M20.0 "Tick1s" ├──┤ DB.unplannedStop ├─────────────────────────[ ADD  DB.unplannedStopTimeSec + 1.0 → DB.unplannedStopTimeSec ]
Rung 5  ──┤ M20.0 "Tick1s" ├──┤ DB.shiftActive ├──┤/ DB.machineRunning ├──[ ADD  DB.currentStopTimeSec + 1.0 → DB.currentStopTimeSec ]
```

Every 1 Hz pulse adds exactly 1.0 s. Because the three states (machineRunning, plannedStopActive, unplannedStop) are mutually exclusive and cover every scan of an active shift, the registers satisfy: plannedTimeSec = runTimeSec + unplannedStopTimeSec + plannedStopTimeSec (to within the 1 s tick). currentStopTimeSec counts any stop while the shift is active, planned or unplanned, and is reset in Network 14.

**Logic:**

```text
IF Tick1s THEN
    IF shiftActive       THEN plannedTimeSec       := plannedTimeSec + 1.0; END_IF;
    IF plannedStopActive THEN plannedStopTimeSec   := plannedStopTimeSec + 1.0; END_IF;
    IF machineRunning    THEN runTimeSec           := runTimeSec + 1.0; END_IF;
    IF unplannedStop     THEN unplannedStopTimeSec := unplannedStopTimeSec + 1.0; END_IF;
    IF shiftActive AND NOT machineRunning THEN currentStopTimeSec := currentStopTimeSec + 1.0; END_IF;
END_IF;
```

<a id="net-14"></a>

### Network 14 — Reset current stop clock

`DB.currentStopTimeSec · cleared when running or when no shift is active`

```text
        ┌──┤ DB.machineRunning ├──┐
────────┤                          ├──[ MOVE  0.0 → DB.currentStopTimeSec ]
        └──┤/ DB.shiftActive ├─────┘
```

As soon as the machine runs again, or the shift ends, the current stop timer returns to 0.0. It then stays at 0.0 until Network 13 adds the first second of the next stop.

**Logic:**

```text
IF machineRunning OR NOT shiftActive THEN currentStopTimeSec := 0.0; END_IF;
```

<a id="net-15"></a>

### Network 15 — Derive planned production time

`EN tied to power rail · ADD`

```text
────────[ ADD  DB.runTimeSec + DB.unplannedStopTimeSec → DB.plannedProdTimeSec ]
```

Planned Production Time is the OEE denominator: it excludes planned downtime by definition. Computing it as Run Time + Unplanned Stop Time guarantees that Availability can never exceed 100 % from bookkeeping mismatches. Network 9 also zeroes this field on reset.

**Logic:**

```text
plannedProdTimeSec := runTimeSec + unplannedStopTimeSec;
```

## Section 4 — Production & cycle data (Networks 16–21)

Counts valid parts, good / reject split, measures cycle time with a TON, and resets the timer for the next cycle.

<a id="net-16"></a>

### Network 16 — Part counters

`M20.2 CyclePulse · total / good / reject`

```text
Rung 1  ──┤ M20.2 "CyclePulse" ├───────────────────────────[ ADD  DB.totalCount + 1 → DB.totalCount ]
Rung 2  ──┤ M20.2 "CyclePulse" ├──┤ PartOK ├───────────────[ ADD  DB.goodCount + 1 → DB.goodCount ]
Rung 3  ──┤ M20.2 "CyclePulse" ├──┤/ PartOK ├──────────────[ ADD  DB.rejectCount + 1 → DB.rejectCount ]
```

Every valid CycleDone pulse increments totalCount exactly once. PartOK is sampled in the same scan: 1 increments goodCount, 0 increments rejectCount. totalCount = goodCount + rejectCount is an invariant. DINT counters hold over 2 billion parts per shift, so overflow is not a practical concern.

**Logic:**

```text
IF CyclePulse THEN
    totalCount := totalCount + 1;
    IF PartOK THEN goodCount := goodCount + 1; ELSE rejectCount := rejectCount + 1; END_IF;
END_IF;
```

<a id="net-17"></a>

### Network 17 — Cycle time — TIME to DINT

`M20.2 CyclePulse · CONV TIME→DINT ("TON_CycleTime".ET → #t_CycleMs)`

```text
──┤ M20.2 "CyclePulse" ├────────────────────[ CONV TIME→DINT  "TON_CycleTime".ET → #t_CycleMs ]
```

Captured before Network 21 calls the timer, so ET still holds the time between the previous two CycleDone pulses. On the CyclePulse scan Network 20 sets ResetCycleTimer, which makes Network 21 reset the TON for the next cycle.

**Logic:**

```text
IF CyclePulse THEN #t_CycleMs := TIME_TO_DINT("TON_CycleTime".ET); END_IF;
```

<a id="net-18"></a>

### Network 18 — Cycle time — DINT to REAL

`M20.2 CyclePulse · CONV DINT→REAL (#t_CycleMs → #t_CycleReal)`

```text
──┤ M20.2 "CyclePulse" ├────────────────────[ CONV DINT→REAL  #t_CycleMs → #t_CycleReal ]
```

Converts the captured milliseconds to REAL so it can be scaled to seconds.

**Logic:**

```text
IF CyclePulse THEN #t_CycleReal := DINT_TO_REAL(#t_CycleMs); END_IF;
```

<a id="net-19"></a>

### Network 19 — Cycle time — milliseconds to seconds

`M20.2 CyclePulse · DIV 1000.0 → DB.cycleTimeSec`

```text
──┤ M20.2 "CyclePulse" ├────────────────────[ DIV  #t_CycleReal / 1000.0 → DB.cycleTimeSec ]
```

Produces the last cycle time in seconds (e.g. 13750 ms → 13.750 s).

**Logic:**

```text
IF CyclePulse THEN cycleTimeSec := #t_CycleReal / 1000.0; END_IF;
```

<a id="net-20"></a>

### Network 20 — Reset cycle timer request

`M20.2 CyclePulse → M20.6 ResetCycleTimer`

```text
──┤ M20.2 "CyclePulse" ├────────────────────( ) M20.6 "ResetCycleTimer"
```

This is a normal coil, not a latch: ResetCycleTimer is TRUE only for the single scan in which CyclePulse is TRUE. It feeds the NC contact in Network 21, which resets the TON after the value has been captured. On the following scan the coil is FALSE again and the timer restarts automatically while the machine keeps running.

**Logic:**

```text
ResetCycleTimer := CyclePulse;
```

<a id="net-21"></a>

### Network 21 — Cycle time timer

`TON "TON_CycleTime" · PT = T#1h · ET read by N17–N19`

```text
     DB.machineRunning      M20.6 "ResetCycleTimer"                 "TON_CycleTime" (TON)
──┤ DB.machineRunning ├──┤/ M20.6 "ResetCycleTimer" ├───────────┤ IN            Q ├── (Q not used)
                                                                │                  │
                                                      T#1h ─────┤ PT            ET ├──→ TIME, read by N17–N19
                                                                └──────────────────┘
```

The timer runs while machineRunning is TRUE and ResetCycleTimer is FALSE. On a CyclePulse scan, Networks 17–19 read ET from the previous scan, Network 20 makes ResetCycleTimer TRUE, and this network sees IN = FALSE and clears ET to 0. The next scan restarts the timer from 0; the resulting one-scan (~1 ms) gap per cycle is negligible. If the machine stops mid-cycle, IN drops and ET resets, so a cycle time is only reported after a full running cycle. PT = T#1h limits ET to 3600 s if the pulse is missing; ET is read directly from the instance DB "TON_CycleTime".ET. Q is unused.

**Logic:**

```text
"TON_CycleTime"(IN := machineRunning AND NOT ResetCycleTimer, PT := T#1h);
```

## Section 5 — Stop events, reasons & downtime Pareto (Networks 22–32)

Counts stop events, latches the stop cause with a fixed priority, and accumulates seconds and event counts for each of the six reasons.

<a id="net-22"></a>

### Network 22 — Stop event counters

`M20.4 UnplannedStopEdge · M20.5 PlannedStopEdge`

```text
Rung 1  ──┤ M20.4 "UnplannedStopEdge" ├──────────────────────[ ADD  DB.unplannedStopCount + 1 → DB.unplannedStopCount ]
Rung 2  ──┤ M20.5 "PlannedStopEdge" ├────────────────────────[ ADD  DB.plannedStopCount + 1 → DB.plannedStopCount ]
```

Counts how many unplanned and planned stops occurred in the shift. Each stop event is counted once on its rising edge, regardless of how long it lasts.

**Logic:**

```text
IF UnplannedStopEdge THEN unplannedStopCount := unplannedStopCount + 1; END_IF;
IF PlannedStopEdge   THEN plannedStopCount   := plannedStopCount + 1; END_IF;
```

<a id="net-23"></a>

### Network 23 — Clear active stop reason while not in an unplanned stop

`NOT DB.unplannedStop → MOVE 0 → DB.activeStopReason`

```text
──┤/ DB.unplannedStop ├────────────────────────[ MOVE  0 → DB.activeStopReason ]
```

While the machine is running, during a planned break, or outside a shift there is no unplanned stop reason. activeStopReason is held at 0; lastStopReason is not changed here.

**Logic:**

```text
IF NOT unplannedStop THEN activeStopReason := 0; END_IF;
```

<a id="net-24"></a>

### Network 24 — Default stop reason — stopped / manual / awaiting start

`DB.unplannedStop · (activeStopReason = 0 OR 6) → MOVE 6`

```text
──┤ DB.unplannedStop ├──┬──┤ DB.activeStopReason = 0 ├──┬──[ MOVE  6 → DB.activeStopReason ]
                         └──┤ DB.activeStopReason = 6 ├──┘
```

When an unplanned stop starts without a specific cause (StopPB, or the shift is active but StartPB has not been pressed yet), the reason is set to 6. Once a specific cause (1–5) has been latched, this network no longer overwrites it when the cause clears — the cause stays attributed until the machine restarts. A specific cause appearing later still overrides reason 6 in Networks 25–29.

**Logic:**

```text
IF unplannedStop AND (activeStopReason = 0 OR activeStopReason = 6) THEN activeStopReason := 6; END_IF;
```

<a id="net-25"></a>

### Network 25 — Stop reason 4 — material shortage (override)

`DB.unplannedStop AND MaterialLow → MOVE 4`

```text
──┤ DB.unplannedStop ├──┤ MaterialLow ├────────────────[ MOVE  4 → DB.activeStopReason ]
```

Executed before the higher-priority overrides so that E-stop, door and fault win when several causes are active at once.

**Logic:**

```text
IF unplannedStop AND MaterialLow THEN activeStopReason := 4; END_IF;
```

<a id="net-26"></a>

### Network 26 — Stop reason 5 — quality hold (override)

`DB.unplannedStop AND QualityHold → MOVE 5`

```text
──┤ DB.unplannedStop ├──┤ QualityHold ├────────────────[ MOVE  5 → DB.activeStopReason ]
```

Overrides material shortage; can be overridden by fault, door and E-stop.

**Logic:**

```text
IF unplannedStop AND QualityHold THEN activeStopReason := 5; END_IF;
```

<a id="net-27"></a>

### Network 27 — Stop reason 3 — machine fault (override)

`DB.unplannedStop AND FaultActive → MOVE 3`

```text
──┤ DB.unplannedStop ├──┤ FaultActive ├────────────────[ MOVE  3 → DB.activeStopReason ]
```

Overrides material shortage and quality hold; can be overridden by door open and E-stop.

**Logic:**

```text
IF unplannedStop AND FaultActive THEN activeStopReason := 3; END_IF;
```

<a id="net-28"></a>

### Network 28 — Stop reason 2 — guard door open (override)

`DB.unplannedStop AND NOT DoorClosed → MOVE 2`

```text
──┤ DB.unplannedStop ├──┤/ DoorClosed ├────────────────[ MOVE  2 → DB.activeStopReason ]
```

Overrides fault, quality hold and material shortage; only E-stop has higher priority.

**Logic:**

```text
IF unplannedStop AND NOT DoorClosed THEN activeStopReason := 2; END_IF;
```

<a id="net-29"></a>

### Network 29 — Stop reason 1 — emergency stop (highest priority)

`DB.unplannedStop AND NOT EStop_OK → MOVE 1`

```text
──┤ DB.unplannedStop ├──┤/ EStop_OK ├──────────────────[ MOVE  1 → DB.activeStopReason ]
```

Highest-priority cause: executed last, so it always wins when the E-stop circuit is open. EStop_OK is a normally-closed field contact: healthy = 1, E-stop pressed or wire broken = 0. If the E-stop is pressed while the machine is running, machineRunning drops, unplannedStop rises, and the cause is latched as 1 in the same scan.

**Logic:**

```text
IF unplannedStop AND NOT EStop_OK THEN activeStopReason := 1; END_IF;
```

<a id="net-30"></a>

### Network 30 — Remember last stop reason

`DB.unplannedStop · activeStopReason ≠ 0 → MOVE to lastStopReason`

```text
──┤ DB.unplannedStop ├──┤ DB.activeStopReason <> 0 ├────[ MOVE  DB.activeStopReason → DB.lastStopReason ]
```

Copies the final latched cause while the unplanned stop exists. After restart activeStopReason becomes 0 but lastStopReason keeps the cause of the most recent stop, so the HMI can show "Last stop: Machine fault" even while the machine is running again. It is overwritten at the next stop or zeroed by an idle reset.

**Logic:**

```text
IF unplannedStop AND activeStopReason <> 0 THEN lastStopReason := activeStopReason; END_IF;
```

<a id="net-31"></a>

### Network 31 — Downtime seconds by reason

`M20.0 Tick1s AND DB.unplannedStop · six parallel branches`

```text
──┤ M20.0 "Tick1s" ├──┤ DB.unplannedStop ├──┬──┤ DB.activeStopReason = 1 ├──[ ADD  DB.downtimeReason1Sec + 1.0 → DB.downtimeReason1Sec ]
                                             ├──┤ DB.activeStopReason = 2 ├──[ ADD  DB.downtimeReason2Sec + 1.0 → DB.downtimeReason2Sec ]
                                             ├──┤ DB.activeStopReason = 3 ├──[ ADD  DB.downtimeReason3Sec + 1.0 → DB.downtimeReason3Sec ]
                                             ├──┤ DB.activeStopReason = 4 ├──[ ADD  DB.downtimeReason4Sec + 1.0 → DB.downtimeReason4Sec ]
                                             ├──┤ DB.activeStopReason = 5 ├──[ ADD  DB.downtimeReason5Sec + 1.0 → DB.downtimeReason5Sec ]
                                             └──┤ DB.activeStopReason = 6 ├──[ ADD  DB.downtimeReason6Sec + 1.0 → DB.downtimeReason6Sec ]
```

Because Networks 23–29 have already decoded the latched cause in this scan, activeStopReason is always 1–6 while unplannedStop is TRUE. Therefore the six registers sum exactly to unplannedStopTimeSec at every tick — a useful HMI integrity check. The Pareto chart is built directly from these six fields.

**Logic:**

```text
IF Tick1s AND unplannedStop THEN
    CASE activeStopReason OF
        1: downtimeReason1Sec := downtimeReason1Sec + 1.0;
        2: downtimeReason2Sec := downtimeReason2Sec + 1.0;
        3: downtimeReason3Sec := downtimeReason3Sec + 1.0;
        4: downtimeReason4Sec := downtimeReason4Sec + 1.0;
        5: downtimeReason5Sec := downtimeReason5Sec + 1.0;
        6: downtimeReason6Sec := downtimeReason6Sec + 1.0;
    END_CASE;
END_IF;
```

<a id="net-32"></a>

### Network 32 — Stop event count by reason

`M20.4 UnplannedStopEdge · six parallel branches`

```text
──┤ M20.4 "UnplannedStopEdge" ├──┬──┤ DB.activeStopReason = 1 ├──[ ADD  DB.stopCountReason1 + 1 → DB.stopCountReason1 ]
                                  ├──┤ DB.activeStopReason = 2 ├──[ ADD  DB.stopCountReason2 + 1 → DB.stopCountReason2 ]
                                  ├──┤ DB.activeStopReason = 3 ├──[ ADD  DB.stopCountReason3 + 1 → DB.stopCountReason3 ]
                                  ├──┤ DB.activeStopReason = 4 ├──[ ADD  DB.stopCountReason4 + 1 → DB.stopCountReason4 ]
                                  ├──┤ DB.activeStopReason = 5 ├──[ ADD  DB.stopCountReason5 + 1 → DB.stopCountReason5 ]
                                  └──┤ DB.activeStopReason = 6 ├──[ ADD  DB.stopCountReason6 + 1 → DB.stopCountReason6 ]
```

Counts one event for the reason that was decoded on the first scan of the stop (the priority winner at that moment, or 6 if no specific cause was present). If a different cause takes over later during the same stop, the time is split between the reasons but the event is still counted once. Sum(stopCountReason1..6) = unplannedStopCount.

**Logic:**

```text
IF UnplannedStopEdge THEN
    CASE activeStopReason OF
        1: stopCountReason1 := stopCountReason1 + 1;
        2: stopCountReason2 := stopCountReason2 + 1;
        3: stopCountReason3 := stopCountReason3 + 1;
        4: stopCountReason4 := stopCountReason4 + 1;
        5: stopCountReason5 := stopCountReason5 + 1;
        6: stopCountReason6 := stopCountReason6 + 1;
    END_CASE;
END_IF;
```

## Section 6 — OEE calculation (Networks 33–48)

Availability, Performance, Quality, Reject Rate and OEE, computed every scan in LAD with limit handling for division by zero and >100 % performance.

<a id="net-33"></a>

### Network 33 — KPI defaults — zero every scan

`Unconditional parallel MOVE branches · prevents stale values when denominators are 0`

```text
──┬──[ MOVE  0.0 → DB.availabilityPct ]──
  ├──[ MOVE  0.0 → DB.performancePct ]──
  ├──[ MOVE  0.0 → DB.qualityPct ]──
  ├──[ MOVE  0.0 → DB.oeePct ]──
  └──[ MOVE  0.0 → DB.rejectRatePct ]──
```

The five KPI fields are set to 0.0 every scan before the conditional calculations run. Whenever a denominator is 0 (no shift time, no run time, no parts) the matching conditional networks are skipped and the field correctly remains 0.0. When a shift is ended and frozen, the active numbers are recalculated to the same values, so the end-of-shift OEE remains visible.

**Logic:**

```text
availabilityPct := 0.0; performancePct := 0.0; qualityPct := 0.0; oeePct := 0.0; rejectRatePct := 0.0;
```

<a id="net-34"></a>

### Network 34 — Counter conversions DINT → REAL

`Unconditional parallel CONV branches`

```text
──┬──[ CONV DINT→REAL  DB.totalCount → #t_CountReal ]──
  └──[ CONV DINT→REAL  DB.goodCount  → #t_GoodReal ]──
```

Makes the DINT counters available as REAL values for the Performance and Quality math boxes.

**Logic:**

```text
#t_CountReal := DINT_TO_REAL(totalCount); #t_GoodReal := DINT_TO_REAL(goodCount);
```

<a id="net-35"></a>

### Network 35 — Availability — division

`plannedProdTimeSec > 0.0 · DIV → #t_Ratio`

```text
──┤ DB.plannedProdTimeSec > 0.0 ├────────────[ DIV  DB.runTimeSec / DB.plannedProdTimeSec → #t_Ratio ]
```

Computes the availability ratio only when Planned Production Time is non-zero.

**Logic:**

```text
IF plannedProdTimeSec > 0.0 THEN #t_Ratio := runTimeSec / plannedProdTimeSec; END_IF;
```

<a id="net-36"></a>

### Network 36 — Availability — percent

`plannedProdTimeSec > 0.0 · MUL × 100 → DB.availabilityPct`

```text
──┤ DB.plannedProdTimeSec > 0.0 ├────────────[ MUL  #t_Ratio * 100.0 → DB.availabilityPct ]
```

Multiplies the ratio from Network 35 by 100. The result is in 0…100 % because runTimeSec ≤ plannedProdTimeSec by construction. If the condition is false, availabilityPct remains at the 0.0 default from Network 33.

**Logic:**

```text
IF plannedProdTimeSec > 0.0 THEN availabilityPct := #t_Ratio * 100.0; END_IF;
```

<a id="net-37"></a>

### Network 37 — Performance — ideal time × total count

`runTime > 0, totalCount > 0, idealCycleTime > 0 · MUL → #t_Ratio`

```text
──┤ DB.runTimeSec > 0.0 ├──┤ DB.totalCount > 0 ├──┤ DB.idealCycleTimeSec > 0.0 ├──[ MUL  DB.idealCycleTimeSec * #t_CountReal → #t_Ratio ]
```

All three conditions must be true: running time exists, at least one part was counted and the ideal cycle time setpoint is valid (> 0). idealCycleValid (Network 48) mirrors that last check for the HMI.

**Logic:**

```text
IF runTimeSec > 0.0 AND totalCount > 0 AND idealCycleTimeSec > 0.0 THEN #t_Ratio := idealCycleTimeSec * #t_CountReal; END_IF;
```

<a id="net-38"></a>

### Network 38 — Performance — × 100

`Same three conditions · MUL → #t_Ratio`

```text
──┤ DB.runTimeSec > 0.0 ├──┤ DB.totalCount > 0 ├──┤ DB.idealCycleTimeSec > 0.0 ├──[ MUL  #t_Ratio * 100.0 → #t_Ratio ]
```

Scales the ideal time of all parts to a percentage numerator.

**Logic:**

```text
IF runTimeSec > 0.0 AND totalCount > 0 AND idealCycleTimeSec > 0.0 THEN #t_Ratio := #t_Ratio * 100.0; END_IF;
```

<a id="net-39"></a>

### Network 39 — Performance — divide by run time

`Same three conditions · DIV → #t_Ratio`

```text
──┤ DB.runTimeSec > 0.0 ├──┤ DB.totalCount > 0 ├──┤ DB.idealCycleTimeSec > 0.0 ├──[ DIV  #t_Ratio / DB.runTimeSec → #t_Ratio ]
```

Produces the raw performance percentage: ideal time for the parts produced ÷ actual run time × 100.

**Logic:**

```text
IF runTimeSec > 0.0 AND totalCount > 0 AND idealCycleTimeSec > 0.0 THEN #t_Ratio := #t_Ratio / runTimeSec; END_IF;
```

<a id="net-40"></a>

### Network 40 — Performance — clamp at 100 %

`Same three conditions · MIN → DB.performancePct`

```text
──┤ DB.runTimeSec > 0.0 ├──┤ DB.totalCount > 0 ├──┤ DB.idealCycleTimeSec > 0.0 ├──[ MIN  #t_Ratio, 100.0 → DB.performancePct ]
```

MIN limits the result to 100.0 %. A raw value above 100 % means the machine produced faster than the ideal cycle time; that is usually a sign that idealCycleTimeSec is set too slow. With the conditions true, the raw value is always ≥ 0, so no lower clamp is required. When the conditions are false, performancePct remains at 0.0 from Network 33.

**Logic:**

```text
IF runTimeSec > 0.0 AND totalCount > 0 AND idealCycleTimeSec > 0.0 THEN performancePct := MIN(#t_Ratio, 100.0); END_IF;
```

<a id="net-41"></a>

### Network 41 — Quality — good / total

`totalCount > 0 · DIV → #t_Ratio`

```text
──┤ DB.totalCount > 0 ├──────────────────────[ DIV  #t_GoodReal / #t_CountReal → #t_Ratio ]
```

Runs only after at least one part has been counted, so the divisor is never zero.

**Logic:**

```text
IF totalCount > 0 THEN #t_Ratio := #t_GoodReal / #t_CountReal; END_IF;
```

<a id="net-42"></a>

### Network 42 — Quality — × 100

`totalCount > 0 · MUL → #t_Ratio`

```text
──┤ DB.totalCount > 0 ├──────────────────────[ MUL  #t_Ratio * 100.0 → #t_Ratio ]
```

Converts the good-part ratio to percent.

**Logic:**

```text
IF totalCount > 0 THEN #t_Ratio := #t_Ratio * 100.0; END_IF;
```

<a id="net-43"></a>

### Network 43 — Quality — write and clamp

`totalCount > 0 · MIN → DB.qualityPct`

```text
──┤ DB.totalCount > 0 ├──────────────────────[ MIN  #t_Ratio, 100.0 → DB.qualityPct ]
```

Writes the quality percentage and limits it to 100.0 % as a guard against externally modified counters. totalCount = goodCount + rejectCount keeps quality between 0 and 100 % in normal operation. With no parts counted, qualityPct stays at 0.0.

**Logic:**

```text
IF totalCount > 0 THEN qualityPct := MIN(#t_Ratio, 100.0); END_IF;
```

<a id="net-44"></a>

### Network 44 — Reject rate

`totalCount > 0 · SUB 100.0 − qualityPct → DB.rejectRatePct`

```text
──┤ DB.totalCount > 0 ├──────────────────────[ SUB  100.0 − DB.qualityPct → DB.rejectRatePct ]
```

Reject rate is the complement of quality. It is written only when parts exist; otherwise it stays 0.0 instead of showing a misleading 100 %.

**Logic:**

```text
IF totalCount > 0 THEN rejectRatePct := 100.0 - qualityPct; END_IF;
```

<a id="net-45"></a>

### Network 45 — OEE — Availability × Performance

`plannedProdTimeSec > 0.0 · MUL → #t_Ratio`

```text
──┤ DB.plannedProdTimeSec > 0.0 ├────────────[ MUL  DB.availabilityPct * DB.performancePct → #t_Ratio ]
```

First multiplication of the OEE chain. If there is no planned production time, all factors are 0 and OEE stays 0.0.

**Logic:**

```text
IF plannedProdTimeSec > 0.0 THEN #t_Ratio := availabilityPct * performancePct; END_IF;
```

<a id="net-46"></a>

### Network 46 — OEE — × Quality

`plannedProdTimeSec > 0.0 · MUL → #t_Ratio`

```text
──┤ DB.plannedProdTimeSec > 0.0 ├────────────[ MUL  #t_Ratio * DB.qualityPct → #t_Ratio ]
```

Completes the product of the three OEE factors (each expressed as 0…100).

**Logic:**

```text
IF plannedProdTimeSec > 0.0 THEN #t_Ratio := #t_Ratio * qualityPct; END_IF;
```

<a id="net-47"></a>

### Network 47 — OEE — scale to percent

`plannedProdTimeSec > 0.0 · DIV / 10000.0 → DB.oeePct`

```text
──┤ DB.plannedProdTimeSec > 0.0 ├────────────[ DIV  #t_Ratio / 10000.0 → DB.oeePct ]
```

Dividing the product of three percentages by 100 × 100 = 10000 gives OEE as a percentage: 90 × 95 × 99 / 10000 = 84.645 %. Since each factor is limited to 100, OEE is always in 0…100 %.

**Logic:**

```text
IF plannedProdTimeSec > 0.0 THEN oeePct := #t_Ratio / 10000.0; END_IF;
```

<a id="net-48"></a>

### Network 48 — OEE status flags

`DB.oeeTargetMet · DB.idealCycleValid`

```text
Rung 1  ──┤ DB.oeeTargetPct > 0.0 ├──┤ DB.oeePct >= DB.oeeTargetPct ├────( ) DB.oeeTargetMet
Rung 2  ──┤ DB.idealCycleTimeSec > 0.0 ├──────────────────────────────────( ) DB.idealCycleValid
```

oeeTargetMet compares the live OEE with the HMI target; a target of 0 disables the flag. idealCycleValid reports whether the Performance master data is usable. Both flags are convenience bits for HMI colouring; they are not used by the OEE math.

**Logic:**

```text
oeeTargetMet    := (oeeTargetPct > 0.0) AND (oeePct >= oeeTargetPct);
idealCycleValid := idealCycleTimeSec > 0.0;
```

## Section 7 — HMI status mirrors & lamps (Networks 49–50)

Mirrors the raw inputs into DB1 for the HMI and drives four optional panel lamps from the four operating states.

<a id="net-49"></a>

### Network 49 — Input status mirrors

`Raw inputs and ResetActive copied into DB1 for HMI diagnostics`

```text
Rung 1  ──┤ FaultActive ├──────────────────( ) DB.faultActive
Rung 2  ──┤ MaterialLow ├──────────────────( ) DB.materialLow
Rung 3  ──┤ QualityHold ├──────────────────( ) DB.qualityHold
Rung 4  ──┤ PlannedBreak ├─────────────────( ) DB.plannedBreak
Rung 5  ──┤ M20.3 "ResetActive" ├───────────( ) DB.resetActive
Rung 6  ──┤ EStop_OK ├─────────────────────( ) DB.eStopOk
Rung 7  ──┤ DoorClosed ├───────────────────( ) DB.doorClosed
Rung 8  ──┤ AutoMode ├─────────────────────( ) DB.autoMode
```

These eight bits mirror the field signals (and the internal reset flag) into the non-optimized DB so an S7comm / OPC UA / WinCC client can display the complete cause chain without reading the input process image separately. They are read-only diagnostics for the HMI; the logic always uses the real inputs.

**Logic:**

```text
faultActive := FaultActive; materialLow := MaterialLow; qualityHold := QualityHold; plannedBreak := PlannedBreak; resetActive := ResetActive; eStopOk := EStop_OK; doorClosed := DoorClosed; autoMode := AutoMode;
```

<a id="net-50"></a>

### Network 50 — Panel lamps (optional)

`Q0.0 RunningLamp · Q0.1 UnplannedStopLamp · Q0.2 PlannedStopLamp · Q0.3 ShiftActiveLamp`

```text
Rung 1  ──┤ DB.machineRunning ├─────( ) Q0.0 "RunningLamp"
Rung 2  ──┤ DB.unplannedStop ├──────( ) Q0.1 "UnplannedStopLamp"
Rung 3  ──┤ DB.plannedStopActive ├──( ) Q0.2 "PlannedStopLamp"
Rung 4  ──┤ DB.shiftActive ├────────( ) Q0.3 "ShiftActiveLamp"
```

Four optional 24 VDC panel lamps give operators immediate visual feedback. They are not required for OEE calculation; leave the coils out or leave Q0.0–Q0.3 unconnected if no lamps are wired. Active-low lamp wiring can be accommodated by external relays; keep the PLC logic active-high.

**Logic:**

```text
RunningLamp := machineRunning; UnplannedStopLamp := unplannedStop; PlannedStopLamp := plannedStopActive; ShiftActiveLamp := shiftActive;
```

## TIA Portal setup checklist

1. **Create the project and CPU.** Create a new TIA Portal project, add your S7-1200 CPU (CPU 1214C or 1215C, FW V4.4 or newer), set its PROFINET IP address, and open OB1 "Main".
2. **Enable the clock memory byte.** CPU properties → System and clock memory → enable clock memory and set the clock memory byte to MB10 (any free byte; MB20 is used by this program). TIA creates the system tag "Clock_1Hz"; use that symbolic tag in Network 5. Also enable "Permit access with PUT/GET communication from remote partner" if an HMI, dashboard or S7comm client will read DB1.
3. **Create PLC tags.** Add the 14 digital inputs I0.0–I1.5, the four optional lamp outputs Q0.0–Q0.3, the memory bits M20.0–M20.6 and the four edge memory bits M21.0–M21.3 with the symbolic names from the I/O and memory tables. Consistent names make the ladder networks match this book one-to-one.
4. **Create DB1 "OEE_Data".** Add a global data block named OEE_Data, set its block number to 1, and uncheck "Optimized block access" (Properties → Attributes). Enter the variables in the exact order and data types of the DB layout table. Verify the Offset column matches (0.0, 4.0, … 124.0, 126.0, 128.0, 128.1 … 129.6). Enter start values 13.5 for idealCycleTimeSec, 85.0 for oeeTargetPct, TRUE for eStopOk and doorClosed (optional cosmetic mirrors); all other values start at 0 / FALSE.
5. **Declare OB1 Temp variables.** Open OB1 → block interface → Temp. Add t_CycleMs (DINT), t_CycleReal (REAL), t_CountReal (REAL), t_GoodReal (REAL) and t_Ratio (REAL). They are scratch variables used by Networks 17–19 and 34–47 and do not need to be retentive.
6. **Create the TON instance DB.** Place the TON box as shown in Network 21 and name its instance DB "TON_CycleTime". The rising-edge detections in Networks 5, 6 and 8 use standard positive-edge contacts (P contacts) with edge memory bits M21.0–M21.3, so no other instance DBs are needed.
7. **Enter Networks 1–50 in order.** Enter the networks top-to-bottom exactly in the order of this book. Each network uses one rung or a set of parallel branches after a common contact chain; if your editor window is narrow, place each branch in a separate network — the logic is identical. Scan order matters for the edge detectors, the TON_CycleTime capture/reset sequence and the stop-reason priority; keep the numbering.
8. **Compile and download.** Compile OB1 and DB1 (no errors expected), download to the CPU, and put the CPU in RUN. For offline testing, start PLCSIM and use the watch tables / simulator described in this project.
9. **Connect HMI, SCADA or S7comm.** Read DB1.OEE_Data using non-optimized offsets (REAL at 0–76, DINT at 80–120, INT at 124/126, BOOL at 128.0–129.6). Enable PUT/GET on the CPU for S7comm clients (rack 0, slot 1, TCP 102). Only idealCycleTimeSec (DB1.DBD0) and oeeTargetPct (DB1.DBD4) are intended for HMI writes.
10. **Commission with the functional test.** Work through the test table at the end of this document. The bundled logic simulator (npm start in this folder) runs the same scan sequence and automated tests, so you can compare expected values before you test on the CPU.

## Functional test plan

| ID | Action | Expected result |
| --- | --- | --- |
| T1 | Power-up / fresh download, no inputs pressed | shiftActive = 0, machineRunning = 0, all counters/times = 0, KPIs = 0, activeStopReason = 0, lamps off. |
| T2 | Press ShiftStartPB (StartPB still open) | shiftActive = 1, previous session auto-cleared, ready = 1. unplannedStop = 1, activeStopReason = 6, unplannedStopCount = 1, stopCountReason6 = 1. plannedTime / plannedProdTime / unplannedStopTime / currentStopTime / downtimeReason6Sec climb by 1.0 per second. Availability 0, OEE 0. |
| T3 | Momentarily press StartPB with EStop_OK, DoorClosed, AutoMode = 1 | machineRunning latches = 1; unplannedStop = 0; activeStopReason = 0; lastStopReason stays 6; currentStopTimeSec resets to 0; runTime and plannedTime climb by 1.0 per second; Q0.0 RunningLamp = 1. |
| T4 | Pulse CycleDone with PartOK = 1 after ~10 s of run time (idealCycleTimeSec = 10.0 for this test) | totalCount +1, goodCount +1; cycleTimeSec ≈ 10 s; after the next 1 Hz tick: Performance ≈ 100 %, Quality = 100 %, OEE ≈ Availability. |
| T5 | Pulse CycleDone with PartOK = 0 | totalCount +1, rejectCount +1, goodCount unchanged; Quality and OEE fall; rejectRatePct = 100 − qualityPct. |
| T6 | Momentarily press StopPB while running | machineRunning drops immediately; unplannedStop = 1; activeStopReason = 6; unplannedStopCount +1 and stopCountReason6 +1; unplannedStopTime and currentStopTime climb; machine restarts only after StartPB. |
| T7 | While running, set FaultActive = 1 for 5 s, then clear it, wait 3 s, press StartPB | machineRunning drops in the same scan; activeStopReason = 3; downtimeReason3Sec and stopCountReason3 advance. After clearing the fault the latched reason stays 3 and the same reason keeps accumulating until restart. On StartPB: machineRunning = 1, activeStopReason = 0, lastStopReason = 3. |
| T8 | While running, set PlannedBreak = 1 for 10 s, then clear it and press StartPB | machineRunning drops; plannedStopActive = 1; unplannedStop = 0; plannedStopCount +1; plannedStopTimeSec +10; plannedProdTimeSec unchanged; plannedTimeSec +10; Q0.2 PlannedStopLamp on; after restart the time returns to runTime. |
| T9 | Create overlapping causes while stopped: EStop lost + door open + FaultActive = 1 | activeStopReason = 1 (E-stop has highest priority). Restore E-stop → 2; close door → 3. When the last cause clears the reason stays latched at 3 until restart. |
| T10 | Press ResetPB while shiftActive = 1 | Nothing is cleared; shiftActive stays 1; counters and times keep running (reset is ignored during an active shift). |
| T11 | Press ShiftEndPB, then ResetPB while idle | ShiftEnd: shiftActive = 0, machineRunning = 0, all session values freeze; OEE fields keep their end-of-shift values. ResetPB idle: times, counters, stop data, KPIs and cycleTimeSec become 0; idealCycleTimeSec and oeeTargetPct are retained. |
| T12 | Start a new shift with ShiftStartPB without pressing ResetPB first | The previous session is auto-cleared on the first scan of the new shift; shiftActive = 1; unplannedStop = 1 with reason 6 until StartPB is pressed. |
| T13 | Set idealCycleTimeSec = 0.0 | idealCycleValid = 0; performancePct = 0; oeePct = 0; other counters continue normally. |
| T14 | Set idealCycleTimeSec high enough that raw performance > 100 % | performancePct clamps at 100.0; idealCycleValid = 1; OEE stays ≤ 100 %. |
| T15 | Set oeeTargetPct = 70.0 with OEE above 70 % | oeeTargetMet = 1; with OEE below target or target = 0, oeeTargetMet = 0. |

## Design assumptions & limits

- A shift is a manual session: press ShiftStartPB at the beginning and ShiftEndPB at the end. There is no real-time clock or calendar shift schedule in the PLC, so daylight-saving time and time zones cannot affect OEE.
- Starting a new shift from idle automatically clears the previous shift data on the first scan of the new shift. ResetPB clears data only while the shift is inactive; it is ignored during an active shift so production data cannot be wiped accidentally.
- All stop causes are active-high and drop the run latch. The operator must clear the cause and press StartPB again; there is no automatic restart after a fault, material shortage, quality hold or planned break.
- PlannedBreak is planned downtime and is excluded from Planned Production Time. Everything else while a shift is active and the machine is not running is unplanned downtime.
- The ideal cycle time and OEE target are DB1 setpoints written by the HMI. Start values are 13.5 s and 85.0 %.
- Time is accumulated on the 1 Hz clock-memory pulse (1.0 s resolution). For shift totals this is far below the noise of a real OEE number; cycle time is measured separately with a millisecond TON.
- The program is a measurement / OEE reference, not a safety function. The E-stop and guard-door signals are used for classification and run-latch interlocking only. Keep the machine's certified safety circuit independent.

> **Safety notice:** this is an OEE measurement and training reference, not a certified safety function. Keep the machine's emergency-stop, guard-door and restart circuits independent and compliant with the applicable machinery safety standards (e.g. ISO 12100, ISO 13849, IEC 62061). Validate the program on the real machine with a risk assessment before production use.

*S7-1200 Machine OEE v1.0.0 — generated from plc/project.js and plc/networks.js by tools/build-docs.js.*
