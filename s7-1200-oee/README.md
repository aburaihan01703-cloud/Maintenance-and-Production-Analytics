# S7-1200 Machine OEE — Ladder Program, Simulator & Live HMI

A complete, standalone OEE package for a **Siemens SIMATIC S7-1200** (CPU 1214C / 1215C, FW V4.4+, TIA Portal V16+).
It measures **shift OEE, production data, running time, unplanned/planned stop time and a six-reason downtime Pareto** in
**pure Ladder (LAD)** — 50 OB1 networks, one non-optimized 130-byte data block, no SCL required.

The package includes a **scan-faithful simulator** and a **live web OEE monitor** so you can see and test every behaviour
before entering the networks in TIA Portal.

![OEE Monitor dashboard](docs/dashboard.png)

## What you get

| Deliverable | Where | What it is |
| --- | --- | --- |
| **50-network Ladder book** | [`docs/OEE_LADDER.md`](docs/OEE_LADDER.md) · [`docs/ladder.html`](docs/ladder.html) | Every network with ASCII ladder diagram, explanation, boolean/STL-style logic, exact DB and I/O maps, TIA setup checklist and 15-case functional test plan. The HTML version is searchable, printable and works offline. |
| **I/O, memory & edge-bit list** | [`plc/IO_List.csv`](plc/IO_List.csv) | 14 digital inputs, 4 optional lamp outputs, 7 memory bits, 4 edge-memory bits. |
| **DB1 tag export** | [`plc/OEE_Data_Tags.csv`](plc/OEE_Data_Tags.csv) | Every DB1 field with S7 address, offset, type, access and description. |
| **Simulator core** | [`sim/oee-core.js`](sim/oee-core.js) | A scan-for-scan JavaScript model of all 50 networks (same order, same edge/timer/priority rules). |
| **Demo shift generator** | [`sim/warmup.js`](sim/warmup.js) | Deterministic 42-minute demo shift so the HMI opens with realistic OEE, stop reasons and parts. |
| **Live web monitor** | [`public/index.html`](public/index.html) · `npm start` | OEE gauge, A/P/Q factors, time accounting, production donut, downtime Pareto, event log, input controls and live PLC signals. |
| **Automated tests** | [`sim/oee-core.test.js`](sim/oee-core.test.js) · [`sim/runtime.test.js`](sim/runtime.test.js) | **17 tests**, including a 12,000-scan randomized property test that checks every bookkeeping invariant on every scan. |
| **Docs generator** | [`tools/build-docs.js`](tools/build-docs.js) | Regenerates the Markdown/HTML ladder book and CSV exports from `plc/project.js` + `plc/networks.js`. |

| Ladder book | Network view |
| --- | --- |
| ![Ladder book](docs/ladder.png) | ![Network cards](docs/ladder-network.png) |

## Quick start

Requirements: **Node.js 18+** (developed and tested on Node 26). There are **no npm dependencies** — no `npm install` needed.

```powershell
cd s7-1200-oee
npm start
```

Open **<http://localhost:3100>** for the live OEE monitor and **<http://localhost:3100/ladder.html>** for the ladder book.
The simulator starts with a preloaded 42-minute demo shift and auto-cycle on, so the dashboard is immediately alive.

Other commands:

```powershell
npm test           # run all 17 automated tests
npm run docs       # rebuild docs/OEE_LADDER.md, docs/ladder.html and the CSV exports
npm run build      # rebuild docs + run tests
```

> On Windows PowerShell, if `npm` is blocked by the execution policy (`npm.ps1 cannot be loaded`), use `npm.cmd start` /
> `npm.cmd test` or call Node directly: `node sim/server.js`, `node --test sim/oee-core.test.js sim/runtime.test.js`.

To change the port or bind to your LAN:

```powershell
$env:PORT=3101; $env:HOST="0.0.0.0"; npm start
```

## How the PLC program works

The program is a self-contained OEE measurement layer for one machine. It owns a shift latch and a run latch, but does
not replace the machine's safety circuit or motion controller. Everything the HMI needs is written to **DB1 "OEE_Data"**
(non-optimized, so it can be read by S7comm PUT/GET, OPC UA or WinCC using fixed offsets).

```text
Shift active
├── PlannedBreak = 1 ──────────────► plannedStopTimeSec     (planned downtime — excluded from OEE)
└── PlannedBreak = 0
    ├── machineRunning = 1 ────────► runTimeSec
    └── machineRunning = 0 ────────► unplannedStopTimeSec   (split over reasons 1…6)

Planned Production Time = runTimeSec + unplannedStopTimeSec
Planned Time            = Planned Production Time + plannedStopTimeSec
```

**Session.** `ShiftStartPB` starts a shift. Starting a new shift from idle automatically clears the previous session;
`ResetPB` clears data only while no shift is active; `ShiftEndPB` freezes all values. Time is accumulated on a 1 Hz
clock-memory pulse (1.0 s resolution), so cycle time is measured separately with a millisecond TON.

**Run latch.** `StartPB` seals in `machineRunning`. Any stop cause — `StopPB`, `FaultActive`, `MaterialLow`, `QualityHold`,
`PlannedBreak`, E-stop loss, guard-door opening, loss of AUTO or shift end — drops the latch in the same scan. The operator
must clear the cause and press `StartPB` again; there is no automatic restart.

**Production.** A rising edge of `CycleDone` while running counts one part; `PartOK` is sampled in the same scan
(1 = good, 0 = reject). The same pulse captures and resets `TON_CycleTime` for the next cycle time.

**Downtime reasons.** Unplanned stop seconds and events are attributed to a latched cause:

| Code | Reason | Trigger while stopped | Priority |
| --- | --- | --- | --- |
| 1 | Emergency stop | `EStop_OK = 0` | Highest |
| 2 | Guard door open | `DoorClosed = 0` | ↓ |
| 3 | Machine fault | `FaultActive = 1` | ↓ |
| 4 | Material shortage | `MaterialLow = 1` | ↓ |
| 5 | Quality hold | `QualityHold = 1` | ↓ |
| 6 | Stopped / manual / awaiting start | `StopPB`, or shift active but not started | Lowest / default |

Networks 24–29 execute top-to-bottom, so the **last true override wins**. Once a specific cause 1–5 is latched, it stays
attributed for the rest of that stop even if the cause clears; awaiting-restart time continues under that root cause
until `StartPB` restarts the machine. Reason 6 is used when no specific cause was active.

### OEE formulas

All percentages are stored as **0…100** numbers; all times are stored in **seconds** as REAL.

| KPI | Formula |
| --- | --- |
| Availability % | `runTimeSec / plannedProdTimeSec × 100` |
| Performance % | `MIN(100, idealCycleTimeSec × totalCount × 100 / runTimeSec)` |
| Quality % | `MIN(100, goodCount / totalCount × 100)` |
| OEE % | `availabilityPct × performancePct × qualityPct / 10000` |
| Reject rate % | `100 − qualityPct` |

- `Availability`, `Performance`, `Quality` and `OEE` default to **0.0** every scan, so division-by-zero never produces stale values or NaN.
- `idealCycleTimeSec` and `oeeTargetPct` are the only HMI-writable fields (DB1.DBD0 and DB1.DBD4), start values **13.5 s** and **85.0 %**.
- If raw performance exceeds 100 %, it is clamped to 100 % and `idealCycleValid` can be checked; raise your ideal cycle time if this happens in production.
- Stop event counts by reason sum to `unplannedStopCount`; downtime seconds by reason sum to `unplannedStopTimeSec`.

## DB1 "OEE_Data" at a glance

Non-optimized global data block, block number 1, **130 bytes**. The full 49-row table (48 fields + one spare bit) is in
[`docs/OEE_LADDER.md`](docs/OEE_LADDER.md#db1-oee_data-layout-non-optimized) and machine-readable in
[`plc/OEE_Data_Tags.csv`](plc/OEE_Data_Tags.csv).

| Offset | Field(s) | Type | Purpose |
| --- | --- | --- | --- |
| 0.0 / 4.0 | `idealCycleTimeSec`, `oeeTargetPct` | REAL | HMI-writable setpoints (13.5 s, 85.0 %) |
| 8.0 – 28.0 | `plannedTimeSec`, `plannedProdTimeSec`, `runTimeSec`, `plannedStopTimeSec`, `unplannedStopTimeSec`, `currentStopTimeSec` | REAL | Time registers in seconds |
| 32.0 – 52.0 | `downtimeReason1Sec` … `downtimeReason6Sec` | REAL | Downtime Pareto seconds by reason |
| 56.0 – 76.0 | `availabilityPct`, `performancePct`, `qualityPct`, `oeePct`, `rejectRatePct`, `cycleTimeSec` | REAL | KPIs and last cycle time |
| 80.0 – 96.0 | `totalCount`, `goodCount`, `rejectCount`, `unplannedStopCount`, `plannedStopCount` | DINT | Production and stop-event counters |
| 100.0 – 120.0 | `stopCountReason1` … `stopCountReason6` | DINT | Stop events by reason |
| 124.0 – 126.0 | `activeStopReason`, `lastStopReason` | INT | Current/last latched cause |
| 128.0 – 129.6 | `shiftActive`, `machineRunning`, `plannedStopActive`, `unplannedStop`, `oeeTargetMet`, `idealCycleValid`, `ready`, `faultActive`, `materialLow`, `qualityHold`, `plannedBreak`, `resetActive`, `eStopOk`, `doorClosed`, `autoMode` | BOOL | Status flags |

S7comm examples: `DB1,REAL68` = OEE %, `DB1,REAL16` = run seconds, `DB1,DINT80` = total count, `DB1,INT124` = active reason, `DB1,X128.1` = machineRunning.

## TIA Portal setup

Full step-by-step instructions are in the ladder book's **TIA Portal setup checklist**. In short:

1. Create a project with CPU 1214C/1215C (FW V4.4+); open OB1 "Main".
2. CPU properties → System and clock memory → enable the clock memory byte (suggested **MB10**) and use the system tag `"Clock_1Hz"`. Enable **PUT/GET** if an HMI/SCADA will read DB1.
3. Create the 14 inputs `I0.0–I1.5`, 4 optional lamps `Q0.0–Q0.3`, memory bits `M20.0–M20.6` and edge memory bits `M21.0–M21.3`.
4. Create **DB1 "OEE_Data"**, uncheck **Optimized block access**, enter the 48 variables in order, verify offsets, set start values `13.5` and `85.0`.
5. Add OB1 Temp variables: `t_CycleMs` (DINT), `t_CycleReal`, `t_CountReal`, `t_GoodReal`, `t_Ratio` (REAL).
6. Create the TON instance DB `"TON_CycleTime"` in Network 21. Rising-edge detection in Networks 5, 6 and 8 uses standard **P contacts** with edge memory bits M21.0–M21.3 — no other instance DBs.
7. Enter **Networks 1–50 in order** (order matters for edge detection, cycle-time capture/reset and reason priority).
8. Compile, download, and commission with the 15-case functional test plan in the ladder book.

> **No binary TIA Portal project file is included.** TIA Portal `.zap` projects are proprietary and TIA Portal is required
> to create/download one. This package gives you everything needed to build the PLC program in TIA: exact network-by-network
> LAD diagrams, tag names/addresses, DB layout, instance/timer setup and a test plan. The simulator is a faithful executable
> model of the same logic, not a replacement for compiling and testing in TIA Portal / PLCSIM.

## Using the live simulator

The simulator is intentionally a demo/HMI layer — the PLC program itself never contains auto-cycle or scripted events.

- **Preloaded demo shift:** opens after 42 simulated minutes with 126 parts, 2 planned breaks, 9 unplanned stops across all six reasons, OEE ≈ 71 % (Availability ≈ 87 %, Performance ≈ 84 %, Quality ≈ 97 %).
- **Level switches:** E-Stop OK, Guard door closed, Auto mode, Machine fault, Material low, Quality hold, Planned break, Auto part generator.
- **Momentary buttons:** Shift Start, Shift End, Start, Stop, Reset (idle), Cycle done · PartOK = 1 / 0.
- **Start fresh shift:** ends the current shift, clears all session data, starts a new shift and the machine, and keeps auto-cycle on.
- **Reset (idle):** ignored during an active shift; clears data only after Shift End.
- **Events:** new events appear at the top of the log with session-relative timestamps.

The browser monitor polls `/api/state` every ~280 ms; the simulator scans the 50-network model every 50 ms with a simulated 1 Hz clock bit.

### API reference

| Method & path | Body | Description |
| --- | --- | --- |
| `GET /api/health` | — | Health + tick rate |
| `GET /api/state` | — | Complete state: DB values, inputs, outputs, memory, events, labels |
| `POST /api/input` | `{ "key": "FaultActive", "value": true }` | Set a level input (`EStop_OK`, `DoorClosed`, `AutoMode`, `FaultActive`, `MaterialLow`, `QualityHold`, `PlannedBreak`) |
| `POST /api/pulse` | `{ "key": "StartPB" }` | Pulse `StartPB`, `StopPB`, `ShiftStartPB`, `ShiftEndPB`, `ResetPB`, `CycleGood` or `CycleReject` |
| `POST /api/sim/auto-cycle` | `{ "enabled": false }` | Enable / disable the automatic part generator |
| `POST /api/sim/fresh-shift` | `{}` | End → clear → start a fresh shift and machine |

## Automated tests

```text
$ npm test
✔ T1  shift start auto-clears and waits in unplanned stop reason 6 until StartPB
✔ T2  production counters, cycle time, OEE math (A=100 %, P=50 %, Q=80 % → OEE=40 %)
✔ T3  performance clamps at 100 %, ideal cycle 0 invalidates performance and OEE
✔ T4  planned break is excluded from Planned Production Time and counted once
✔ T5  fault stop latches reason 3 through cause clear until restart
✔ T6  stop reason priority and latched overrides (E-stop > door > fault > material > quality)
✔ T7  reset is ignored mid-shift; end shift freezes; idle reset clears; new shift auto-clears
✔ T8  ShiftEnd wins over ShiftStart; ResetPB blocks starting from idle
✔ T9  run latch permissives — door, AUTO, E-stop, material, quality, planned break, StopPB
✔ T10 part counting filters non-running pulses, uses rising edge only, samples PartOK on the edge
✔ T11 cycle time TON capture/reset sequence measures ~10 s then ~5 s
✔ T12 no-parts / no-time states keep denominators safe
✔ T13 randomized 12,000-scan property test — invariants always hold
✔ R1  runtime starts with a realistic preloaded 42-minute demo shift
✔ R2  ticks advance time; levels, pulses and auto-cycle behave
✔ R3  freshShift end → clear → new shift → running with zeroed session data
✔ R4  HTTP API serves pages, state and control endpoints
17 tests · 17 pass · 0 fail
```

The randomized property test (`T13`) checks on every scan that `total = good + reject`, `plannedProd = run + unplanned`,
`planned = plannedProd + plannedStop`, `Σ reason seconds = unplannedStopTime`, `Σ reason events = unplannedStopCount`,
KPIs stay in 0…100, and planned/run/unplanned/planned-stop states remain mutually exclusive — while randomly flipping inputs.

## Project structure

```text
s7-1200-oee/
├─ README.md
├─ package.json                 # zero dependencies; start / test / docs scripts
├─ plc/
│  ├─ project.js                # master data: I/O, memory, DB layout, reasons, formulas, TIA steps, tests
│  ├─ networks.js               # all 50 OB1 ladder networks (single source of truth for the docs)
│  ├─ OEE_Data_Tags.csv         # S7 addresses + DB1 fields for HMI / S7comm integrators
│  └─ IO_List.csv               # I/O, memory and edge-memory bit list
├─ tools/
│  └─ build-docs.js             # generates OEE_LADDER.md, ladder.html and CSV exports
├─ docs/
│  ├─ OEE_LADDER.md             # full ladder reference (Markdown, print-friendly)
│  ├─ ladder.html               # searchable HTML ladder book (served at /ladder.html)
│  ├─ dashboard.png             # OEE monitor screenshot
│  ├─ ladder.png                # ladder book screenshot
│  └─ ladder-network.png        # network cards screenshot
├─ sim/
│  ├─ oee-core.js               # scan-faithful model of all 50 networks
│  ├─ warmup.js                 # deterministic 42-minute demo shift
│  ├─ runtime.js                # live runtime: pulses, 1 Hz clock, auto-cycle, event log
│  ├─ server.js                 # zero-dependency HTTP server + JSON API
│  ├─ oee-core.test.js          # logic tests T1–T13
│  └─ runtime.test.js           # runtime + HTTP API tests R1–R4
└─ public/
   ├─ index.html                # OEE monitor page
   ├─ styles.css                # industrial dark theme, responsive + reduced-motion support
   └─ app.js                    # polling, rendering, controls, event log
```

## Design assumptions & limits

- A shift is a manual session (`ShiftStartPB` / `ShiftEndPB`). There is no real-time-clock shift calendar in the PLC; daylight-saving changes and time zones cannot affect OEE.
- Starting a new shift from idle auto-clears the previous session. `ResetPB` is ignored during an active shift so production data cannot be wiped accidentally.
- All stop causes are active-high and drop the run latch. Restarting always requires `StartPB`. `EStop_OK` is the only normally-closed field contact; `StopPB` is treated as a normally-open momentary pushbutton.
- `PlannedBreak` is planned downtime and is excluded from Planned Production Time. Everything else while a shift is active and the machine is not running is unplanned downtime.
- The 1 Hz clock-memory pulse gives 1.0 s resolution for time totals; cycle time uses a millisecond TON (`T#1h` limit).
- `Performance` is clamped at 100 %. If raw performance exceeds 100 %, review `idealCycleTimeSec`.
- The simulator is a JS model of the ladder logic. It has not been compiled by TIA Portal in this environment; always compile/download and validate in TIA Portal or PLCSIM on your actual CPU and firmware.

## Safety notice

This is an OEE measurement and training reference, **not a certified safety function**. Keep the machine's emergency-stop,
guard-door and restart circuits independent and compliant with the applicable machinery safety standards (e.g. ISO 12100,
ISO 13849, IEC 62061). Complete a risk assessment and validate the program on the real machine before production use.

## License

MIT
