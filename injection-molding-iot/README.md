# IMM-01 … IMM-15 · Single-Wire Injection Molding IoT Dashboard — Delta DVP-10SX (X0 only)

**15 machines · 01 PLC per machine · 01 input each · 01 pulse per completed part.**

A real-time web HMI for **15 injection moulding machines (IMM-01 … IMM-15)**, each using a **Delta DVP-10SX**
PLC with **one physical input only**: a part-complete pulse on its **own X input**:
IMM-01 → X0, IMM-02 → X1, IMM-03 → X2, IMM-04 → X3, IMM-05 → X4, IMM-06 → X5, IMM-07 → X6, IMM-08 → X7,
IMM-09 → X10, IMM-10 → X11, IMM-11 → X12, IMM-12 → X13, IMM-13 → X14, IMM-14 → X15, IMM-15 → X16
(Delta X addresses are octal — there is no X8/X9). Everything else — parts count, cycle time, average cycle,
throughput, pulse rate, stall alarm and cycle-high alarm — is calculated from the timing between pulses.
No outputs, no analog channels and no extra wires per machine.

> **Hardware note:** the DVP-10SX has **X0–X3 onboard** (4 inputs). Inputs X4 and above (IMM-05 … IMM-15) need
> input expansion modules on that PLC's expansion bus. The dashboard reads each machine's matching Modbus
> discrete input (`0x0400 + n − 1`).

Each machine runs the **same 20-rung WPLSoft ladder program**; only the per-machine values differ:
COM2 Modbus slave address (`D1121`) = machine number **n**, Machine ID (`D2000`) = **n**, and the 5 `LDP Xk`
contacts use that machine's input Xk. The dashboard polls all machines as slaves 1…15 on one RS-485 bus
(or one Modbus TCP gateway) and shows a fleet overview plus a full detail view per machine.

![Fleet dashboard — 15 machines](docs/dashboard.png)

![Machine detail — IMM-09 stalled](docs/machine-detail.png)

## Features

- **Fleet overview (15 machines):** plant KPI tiles (total parts, machines online, producing, stalled, active
  alarms, plant throughput) and one live card per machine. Each card shows state (Producing / Idle / Stalled /
  Offline), total parts, last cycle, average cycle, time since last pulse (with 20 s bar), throughput and active
  alarms. Click a card (or a selector chip) to open the machine.
- **Machine detail view:** state strip, 6 KPIs, animated schematic mimic, 4 process gauges, cycle/alarm limit
  bars, trends (Cycle / Rate / Parts / Pulse Age over 1 m / 5 m / 15 m), alarm list + history and the 12-signal
  Modbus table for the selected machine.
- **15 machine-specific PLC programs:** [`plc/machines/IMM-01_DVP10SX.dvp` … `IMM-15_DVP10SX.dvp`](plc/machines/)
  (compiled WPLSoft 2.53 projects, 20 rungs / 160 words each) + matching `.il` instruction lists + manifest.
  Variant *n* sets COM2 slave address = Machine ID = *n*.
- **One shared Modbus transport:** one USB-RS485 adapter on COMx (Modbus RTU, 9600 8N1) polls slaves 1…15
  round-robin; or one Modbus TCP gateway / serial device server using unit IDs 1…15. A powered-off machine is
  shown **Offline** while the rest of the fleet keeps updating; the poller reconnects automatically.
- **Built-in 15-machine simulator:** no hardware needed. IMM-06 starts Idle (no pulse yet), IMM-09 and IMM-14
  are stopped/Stalled with the pulse-stall alarm, the other machines run staggered cycles, and slow cycles
  (21.75 s) are spread across different machines so stalls / cycle-high alarms appear in waves.
- **Read-only:** the Modbus client only implements functions 02 (X0) and 03 (D2000–D2009). It has no write path.
- **Single-wire ladder reference:** `/ladder.html` (and [`plc/LADDER.md`](plc/LADDER.md)) documents the ladder,
  register map, Modbus addresses, the 15 variants and the WPLSoft 2.53 setup.

## Quick start

Requirements: **Node.js 18+** (tested on Node 26). `serialport` is only used for serial RTU mode.

```powershell
cd injection-molding-iot
npm install
npm test
npm run smoke
npm start
```

Open <http://localhost:3000>. It starts in **Simulation** mode with **15 machines** (amber `SIMULATION` pill):

- fleet view lists **IMM-01 … IMM-15**; `IMM-06` starts Idle, `IMM-09` and `IMM-14` start Stalled with the
  20 s pulse-stall alarm, the rest start Producing with staggered cycle positions;
- each simulator generates one X0 pulse per completed cycle (13.75 s normal; slow cycles are 21.75 s and are
  offset per machine so alarm waves are spread out);
- click any card or selector chip to open that machine's detail view (trends are loaded on demand from
  `/api/history?machine=n`).

| URL | Description |
| --- | --- |
| `http://localhost:3000/` | Fleet dashboard + machine detail |
| `http://localhost:3000/ladder.html` | DVP-10SX ladder / WPLSoft reference + 15 program downloads |
| `http://localhost:3000/api/health` | Health/status JSON (`machines`, `online`, …) |
| `http://localhost:3000/api/snapshot` | Latest **fleet** snapshot (15 machines + summary) |
| `http://localhost:3000/api/snapshot?machine=7` | Latest snapshot of one machine (IMM-07) |
| `http://localhost:3000/api/machines` | Compact per-machine list |
| `http://localhost:3000/api/history?machine=7` | Rolling 15-min trend history for one machine |
| `http://localhost:3000/api/tags` | Signal map + alarm/state definitions + machine list |
| `http://localhost:3000/api/settings` | GET / POST runtime settings |
| `http://localhost:3000/api/plc-programs` | Manifest of the 15 machine PLC programs |
| `http://localhost:3000/plc/machines/IMM-07_DVP10SX.dvp` | Download machine 07 compiled WPLSoft project |
| `http://localhost:3000/plc/machines/IMM-07_DVP10SX.il` | View machine 07 instruction list |

## 15 machine PLC programs (same ladder, different machine)

All 15 projects are compiled WPLSoft 2.53 SX projects saved with the same 20-rung / 160-word ladder layout.
`IMM-01` is the WPLSoft-saved base; `IMM-02 … IMM-15` are derived copies whose 160 instruction words were
verified against the rung encoder and differ only in the station address, Machine ID, the pulse input Xk
(the 5 `LDP Xk` contacts) and the equal-length device comments:

| Machine | Input | | Machine | Input | | Machine | Input |
| --- | --- | --- | --- | --- | --- | --- | --- |
| IMM-01 | X0 | | IMM-06 | X5 | | IMM-11 | X12 |
| IMM-02 | X1 | | IMM-07 | X6 | | IMM-12 | X13 |
| IMM-03 | X2 | | IMM-08 | X7 | | IMM-13 | X14 |
| IMM-04 | X3 | | IMM-09 | X10 | | IMM-14 | X15 |
| IMM-05 | X4 | | IMM-10 | X11 | | IMM-15 | X16 |



| Machine | COM2 slave address (`D1121`) | Machine ID (`D2000`) | Compiled `.dvp` | Instruction list `.il` |
| --- | --- | --- | --- | --- |
| IMM-01 | 1 | 1 | [IMM-01_DVP10SX.dvp](plc/machines/IMM-01_DVP10SX.dvp) | [IMM-01_DVP10SX.il](plc/machines/IMM-01_DVP10SX.il) |
| IMM-02 | 2 | 2 | [IMM-02_DVP10SX.dvp](plc/machines/IMM-02_DVP10SX.dvp) | [IMM-02_DVP10SX.il](plc/machines/IMM-02_DVP10SX.il) |
| IMM-03 | 3 | 3 | [IMM-03_DVP10SX.dvp](plc/machines/IMM-03_DVP10SX.dvp) | [IMM-03_DVP10SX.il](plc/machines/IMM-03_DVP10SX.il) |
| IMM-04 | 4 | 4 | [IMM-04_DVP10SX.dvp](plc/machines/IMM-04_DVP10SX.dvp) | [IMM-04_DVP10SX.il](plc/machines/IMM-04_DVP10SX.il) |
| IMM-05 | 5 | 5 | [IMM-05_DVP10SX.dvp](plc/machines/IMM-05_DVP10SX.dvp) | [IMM-05_DVP10SX.il](plc/machines/IMM-05_DVP10SX.il) |
| IMM-06 | 6 | 6 | [IMM-06_DVP10SX.dvp](plc/machines/IMM-06_DVP10SX.dvp) | [IMM-06_DVP10SX.il](plc/machines/IMM-06_DVP10SX.il) |
| IMM-07 | 7 | 7 | [IMM-07_DVP10SX.dvp](plc/machines/IMM-07_DVP10SX.dvp) | [IMM-07_DVP10SX.il](plc/machines/IMM-07_DVP10SX.il) |
| IMM-08 | 8 | 8 | [IMM-08_DVP10SX.dvp](plc/machines/IMM-08_DVP10SX.dvp) | [IMM-08_DVP10SX.il](plc/machines/IMM-08_DVP10SX.il) |
| IMM-09 | 9 | 9 | [IMM-09_DVP10SX.dvp](plc/machines/IMM-09_DVP10SX.dvp) | [IMM-09_DVP10SX.il](plc/machines/IMM-09_DVP10SX.il) |
| IMM-10 | 10 | 10 | [IMM-10_DVP10SX.dvp](plc/machines/IMM-10_DVP10SX.dvp) | [IMM-10_DVP10SX.il](plc/machines/IMM-10_DVP10SX.il) |
| IMM-11 | 11 | 11 | [IMM-11_DVP10SX.dvp](plc/machines/IMM-11_DVP10SX.dvp) | [IMM-11_DVP10SX.il](plc/machines/IMM-11_DVP10SX.il) |
| IMM-12 | 12 | 12 | [IMM-12_DVP10SX.dvp](plc/machines/IMM-12_DVP10SX.dvp) | [IMM-12_DVP10SX.il](plc/machines/IMM-12_DVP10SX.il) |
| IMM-13 | 13 | 13 | [IMM-13_DVP10SX.dvp](plc/machines/IMM-13_DVP10SX.dvp) | [IMM-13_DVP10SX.il](plc/machines/IMM-13_DVP10SX.il) |
| IMM-14 | 14 | 14 | [IMM-14_DVP10SX.dvp](plc/machines/IMM-14_DVP10SX.dvp) | [IMM-14_DVP10SX.il](plc/machines/IMM-14_DVP10SX.il) |
| IMM-15 | 15 | 15 | [IMM-15_DVP10SX.dvp](plc/machines/IMM-15_DVP10SX.dvp) | [IMM-15_DVP10SX.il](plc/machines/IMM-15_DVP10SX.il) |

Manifest: [`plc/machines/manifest.json`](plc/machines/manifest.json). Original single-machine base files remain
at [`plc/IMM-01_DVP10SX.dvp`](plc/IMM-01_DVP10SX.dvp) / `.il`.

Rebuild:

```powershell
npm run build:plc            # IMM-01 staging uncompiled .dvp + root IMM-01 .il
npm run build:plc:machines   # all 15 compiled variants + .il + manifest.json in plc/machines/
```

`build:plc:machines` derives IMM-02…15 from the compiled IMM-01 project, checks the decoded 160-word program
against the rung encoder and keeps every compiled layout/header byte identical (only the station/Machine-ID
operands, the 5 input-address words of `LDP Xk` and equal-length device comments change). Manifest entries
include `input`, `inputIndex` and `onboardInput` (true for X0–X3).

## Connecting 15 real Delta DVP-10SX PLCs

### 1. PLC side (WPLSoft 2.53)

1. For machine **nn** open `plc/machines/IMM-nn_DVP10SX.dvp` in WPLSoft 2.53. Status bar: PLC type **SX**,
   station **nn**, **160 / 15,872 Steps**.
2. Wire **one signal only** per machine: its cycle-complete / part-complete dry contact to that machine's input
   **Xk** (table above, e.g. machine 01 → X0, machine 02 → X1, …, machine 09 → X10 … machine 15 → X16; plus
   24 VDC power). X0–X3 are onboard on the DVP-10SX; X4+ require expansion input modules. No outputs are used.
3. Download variant **nn** to machine **nn**'s PLC via COM1 (RS-232 programming port) and set RUN/STOP to RUN.
4. First-scan rungs configure COM2 (RS-485): `9600 8N1`, Modbus RTU, slave ID **n** (`D1120 = K129`, `M1120`,
   `M1143`, `D1121 = Kn`; `D2000 = Kn`).
5. Connect every PLC's **COM2 A/B** to the common RS-485 bus (daisy-chain, 120 Ω termination at both ends) and
   attach the USB-RS485 adapter to the dashboard PC — or use a serial device server in Modbus TCP mode.

![Ladder logic reference](docs/ladder.png)

WPLSoft 2.53 after compiling (PLC type SX, 160 / 15,872 Steps):

![WPLSoft 2.53 ladder view](docs/wplsoft-ladder.png)

All networks, the register map, Modbus addresses and the full WPLSoft setup steps are in
[`plc/LADDER.md`](plc/LADDER.md).

### 2. Dashboard side

**⚙ Connection** → Data source **Delta DVP-10SX PLC** → choose transport.

**Serial · Modbus RTU (one shared RS-485 / USB adapter):**

| Setting | Value |
| --- | --- |
| Serial port | e.g. `COM4` (Windows) or `/dev/ttyUSB0` (Linux) |
| Baud rate | `9600` |
| Data bits | `8` |
| Parity | `None` |
| Stop bits | `1` |
| Machines on the bus | `15` (polls slave IDs 1…15; machine *n* = `IMM-nn`) |
| Poll interval | `500` ms minimum pause between rounds (200–10000) |

**TCP · Modbus TCP gateway:** use a serial device server in Modbus TCP mode; enter gateway IP/hostname,
TCP port (default `502`), **Machines on the bus = 15**. The gateway translates Modbus TCP unit IDs 1…15 to RTU
on the shared RS-485 bus.

Or copy `.env.example` to `.env`:

```dotenv
PLC_MODE=plc
PLC_TRANSPORT=serial
PLC_SERIAL_PORT=COM4
PLC_BAUD=9600
PLC_DATA_BITS=8
PLC_PARITY=none
PLC_STOP_BITS=1
MACHINE_COUNT=15
PLC_READ_TIMEOUT_MS=500
POLL_MS=500
```

Settings saved from the UI go to `data/settings.json` and take precedence over `.env`.

Fleet status pill: green **PLC ONLINE** when all 15 answer, amber **x/15 ONLINE** when some slaves are offline,
red **PLC OFFLINE** with the error when none answer. Offline machines show *Offline* on their card/detail view,
their signals show *Stale*, and the backend retries automatically. A dead slave adds `PLC_READ_TIMEOUT_MS`
(default 500 ms) to a round; the other machines keep updating.

**Bus timing:** each machine needs two Modbus requests (10 holding registers + 1 discrete input). On a shared
9600 bps bus each online machine takes roughly 60–100 ms, so one full 15-machine round takes about 1–2 s;
`POLL_MS` is the minimum pause between rounds (the physical bus is the real limit at 9600 bps).

## Built-in 15-machine simulator

`PLC_MODE=sim` (default) simulates the fleet with one independent X0-only simulator per machine:

- one X0 pulse per completed cycle (13.75 s normal; every slow cycle is 21.75 s, spread across machines via a
  per-machine slow-cycle offset so stall / cycle-high alarms appear in waves rather than all at once);
- 32-bit total parts and cycle timing in the same D-register layout the ladder publishes;
- mixed initial states for demonstration:
  - **IMM-06** starts Idle (no pulse yet, total parts 0) and begins producing on its first pulse;
  - **IMM-09** and **IMM-14** are stopped (no further X0 pulses): they stay **Stalled** with the 20 s pulse-stall
    alarm active, so the fleet view always shows how stalled/offline-style states and alarm counts look;
  - the rest start Producing with staggered cycle positions and different starting part counts.
- clicking a machine shows its detail view; charts use that machine's history.

## Signal map — per machine D2000–D2009 + X0 only

Every machine publishes the same block; the dashboard reads slave ID *n* for **IMM-nn**. Authoritative map:
[`src/tags.js`](src/tags.js). Full details: [`plc/LADDER.md`](plc/LADDER.md).

| Register / input | Signal | Meaning |
| --- | --- | --- |
| Xk (per machine) | `partPulse` | **Only physical input** — 01 pulse per completed part; machine n uses X(n−1) in octal (X0…X7, X10…X16) |
| D2000 | `machineId` | Machine number n (1…15) |
| D2001 | `programVersion` | 102 = v1.02 |
| D2002 | `machineState` | 0 Idle · 2 Producing · 7 Stalled |
| D2003–D2004 | `totalParts` | 32-bit X0 pulse count (low word, high word) |
| D2005 | `lastCycleTime` | Last cycle time × 0.01 s (`1375` = 13.75 s) |
| D2006 | `liveCycleTime` | Time since last X0 pulse × 0.01 s, saturates at 327.67 s |
| D2007 | `pulseSeen` | 0 before first pulse, 1 after first pulse |
| D2008 | `alarmPulseStall` | 1 when pulse seen and no pulse ≥ 20 s |
| D2009 | `alarmCycleHigh` | 1 when last cycle > 18.00 s |

- Modbus read 1: function 03, PDU start `0x17D0`, quantity **10** (D2000–D2009).
- Modbus read 2: function 02, PDU start `0x0400 + (n − 1)`, quantity **1** — machine n's own input Xk
  (IMM-01 reads `0x0400` = X0, IMM-02 reads `0x0401` = X1, …, IMM-09 reads `0x0408` = X10; DVP input addresses are octal).
- `avgCycleTime` and `throughput` are calculated by the dashboard per machine from changes in `totalParts`
  and `lastCycleTime` (rolling window of the last 20 pulses); they are not PLC registers.
- `alarmWord` is assembled in the server: bit 0 = pulse stall, bit 1 = cycle high.
- Plant summary: total parts = sum of all last-known machine totals; producing/idle/stalled/online counts and
  plant throughput (sum of online machines) are recalculated every round.

## Project structure

```text
injection-molding-iot/
├─ server.js                  Express API + WebSocket server + PLC download routes
├─ src/
│  ├─ tags.js                 X0-only signal map, decode helpers, 2 alarms, 3 states
│  ├─ plcClient.js            Read-only Modbus RTU (serial) / Modbus TCP client; multiple slave IDs per transport
│  ├─ simulator.js            Single-wire X0 simulator (options: machineId, start position, slow-cycle offset, stop)
│  ├─ fleet.js                FleetPoller + MachineTracker: shared-bus polling of slaves 1…N, per-machine history/alarms
│  ├─ poller.js               Legacy single-machine poller (kept for tests/backward compatibility)
│  └─ settings.js             Connection-settings validation (incl. machineCount, readTimeoutMs)
├─ public/
│  ├─ index.html              Fleet overview + machine detail + connection dialog
│  ├─ app.js                  WebSocket, fleet cards, nav chips, SVG mimic, gauges, limit bars, canvas trends
│  ├─ styles.css              Dark industrial theme (fleet + detail)
│  └─ ladder.html             DVP-10SX X0-only ladder / WPLSoft reference + 15 program downloads
├─ plc/
│  ├─ IMM-01_DVP10SX.dvp      WPLSoft-saved compiled base project (20 rungs, 160 words)
│  ├─ IMM-01_DVP10SX.il       Pure instruction list (45 lines)
│  ├─ machines/               15 compiled variants IMM-01…IMM-15_DVP10SX.dvp/.il + manifest.json
│  ├─ LADDER.md               Networks, register map, 15-variant table, WPLSoft setup, troubleshooting
│  ├─ build-dvp.js            Rung source + DVP encoder + compiled-variant builder (--all)
│  ├─ templates/DVP10SX_blank.dvp  Blank SX project saved from WPLSoft 2.53
│  └─ build/                  Generated uncompiled staging project (gitignored)
├─ test/                      23 Node tests (codec, machines, modbus, fleet, poller, simulator, settings)
├─ scripts/smoke.js           End-to-end 15-machine simulator smoke test (19 checks)
├─ docs/                      Dashboard (fleet), machine detail, ladder and WPLSoft screenshots
├─ data/                      Runtime settings (data/settings.json, generated, gitignored)
├─ .env.example               Environment defaults
└─ package.json
```

## How it works

1. `FleetPoller` opens **one** transport (serial RTU or TCP) per settings and polls each machine *n* (slave ID *n*)
   in order: function 03 `D2000–D2009` then function 02 `X0`, with a short inter-frame gap on serial. In
   simulation mode it runs one `Simulator` per machine instead.
2. A `MachineTracker` per machine converts the raw block with `decodeRaw()` (32-bit pulse count, cycle seconds,
   state, flags, alarm bits), keeps the last 20 cycles for `avgCycleTime` / `throughput`, maintains active alarms
   and alarm history, and buffers up to 15 minutes of history. When a slave fails, its tracker marks it offline,
   keeps the last values as stale and records the error.
3. Each round emits a `fleet` snapshot: `machines[]` (per-machine `values`, `kpis`, `alarms`, `connected`,
   `error`, `lastSeenTs`) plus `summary` (online/offline/producing/idle/stalled, totalParts, throughput,
   avgCycleTime, activeAlarms) and top-level transport error/online counters.
4. WebSocket `/ws` pushes the fleet snapshot to every browser; new clients receive `init` with `meta`,
   the fleet snapshot and machine 1 history; histories for other machines are fetched on demand from
   `/api/history?machine=n`.
5. The frontend renders the fleet view or the selected machine detail from the same snapshots; it never writes
   to the PLC.

## Configuration reference

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `3000` | Web server port |
| `HOST` | `127.0.0.1` | Bind address. Set `0.0.0.0` for LAN/tablets |
| `PLC_MODE` | `sim` | `sim` or `plc` |
| `PLC_TRANSPORT` | `serial` | `serial` (Modbus RTU) or `tcp` (Modbus TCP gateway) |
| `PLC_SERIAL_PORT` | `COM3` | Serial port for RTU mode (e.g. `COM4` for the USB-RS485 adapter) |
| `PLC_BAUD` | `9600` | 1200–115200 |
| `PLC_DATA_BITS` | `8` | `7` or `8` |
| `PLC_PARITY` | `none` | `none`, `even` or `odd` |
| `PLC_STOP_BITS` | `1` | `1` or `2` |
| `MACHINE_COUNT` | `15` | Number of machines / slave IDs polled (1–32) |
| `PLC_READ_TIMEOUT_MS` | `500` | Per-request timeout while polling a slave (100–5000 ms) |
| `PLC_SLAVE_ID` | `1` | Legacy single-slave setting (fleet uses slave IDs 1…`MACHINE_COUNT`) |
| `PLC_HOST` | `192.168.1.100` | Gateway host (TCP mode) |
| `PLC_PORT` | `502` | Gateway TCP port (TCP mode) |
| `POLL_MS` | `500` | Minimum pause between poll rounds, 200–10000 ms |

## Testing

```powershell
npm test
npm run smoke
```

`npm test` runs 23 unit/integration tests:

- 20-rung / 160-word X0-only IL encoder and the final WPLSoft-saved `.dvp` decoding to the same words and comments;
- **15 machine variants** (`test/machines.test.js`): every `.dvp` decodes to `buildIL(n)` (only station/Machine-ID
  operands differ from IMM-01, compiled size/layout/header bytes identical), every comment says `Machine ID = nn`,
  every `.il` matches, manifest consistency, invalid machine numbers rejected;
- Modbus CRC, RTU/TCP frames, PDU parsing and a read-only TCP client against a mock slave;
- **fleet poller** (`test/fleet.test.js`): 15-machine simulator mix and summary, per-machine tracker rolling
  averages + offline stale values, summary rollups, shared Modbus TCP gateway polling slaves 1–3 with one dead
  slave reported offline, multi-slave request routing;
- simulator one-pulse-per-cycle and 5th-cycle stall/cycle-high behaviour;
- legacy single-machine poller, connection-settings validation (incl. `machineCount`, `readTimeoutMs`).

`npm run smoke` starts the server on a free port with an isolated settings file and runs 19 end-to-end checks:
health, tags, fleet snapshot (15 machines), single-machine snapshot, machines list, history (+404), pages,
`.dvp`/`.il` downloads for IMM-01 and a machine variant, manifest, PLC path guard, 404 JSON and WebSocket init.

## Troubleshooting

| Symptom | Checks |
| --- | --- |
| `Could not open COM4` | Close WPLSoft or other tools holding that COM port; check the USB-RS485 COM number; install the adapter driver. WPLSoft uses the PLC **COM1** programming port through its own adapter; the dashboard needs the **COM2 RS-485** bus adapter. |
| All machines **PLC OFFLINE** with timeout | Check COM port/adapter, RS-485 A/B polarity, 120 Ω termination, baud 9600 8N1, and that the PLCs are powered. |
| Some machines **Offline**, others Online | That slave is not answering: check power, its `D1121`/`D2000` variant (machine *n* must run `IMM-nn_DVP10SX.dvp`), COM2 A/B wiring and station address. Card title/error shows the message. |
| A machine answers but values look like another machine | Wrong variant downloaded to that PLC. Check `D2000` in WPLSoft; download `IMM-nn_DVP10SX.dvp` where `nn` = machine number. |
| `PLC read timed out` / CRC error | Check RS-485 A/B polarity and termination; confirm every PLC uses `D1120 = K129`, `M1143` RTU, unique `D1121 = 1…15`; use 120 Ω termination on long runs. |
| Fleet refresh is slower than 500 ms | Expected on a shared 9600 bps bus with 15 machines (two requests each ≈ 1–2 s per full round). Reduce `MACHINE_COUNT` to your installed machines or use a Modbus TCP gateway with faster serial settings. |
| `Modbus exception 2 (Illegal data address)` | Confirm the downloaded project is an X0-only variant; `D2000` should read the machine number `n` and `D2001` should read 102. |
| Total Parts does not increment on a machine | X0 needs a clean rising edge > ~30 ms. Check that machine's X0 LED, S/S sink/source wiring, and that the machine gives one pulse per part. |
| State shows `Stalled` | No X0 pulse for 20 s on that machine. The alarm clears automatically on the next pulse; check whether the machine is actually cycling. |
| Cycle-high alarm stays on | The last cycle exceeded 18.00 s; it clears after the next normal cycle. |
| First cycle time looks long | With a single wire, T200 starts at PLC RUN. The first interval includes the time from RUN until the first pulse (capped at 327.67 s). |
| Port 3000 already in use | Set `PORT=3001` in `.env` and restart. |

## Security notes

- No authentication: keep the dashboard on localhost or a trusted OT LAN; never expose it to the internet.
  If binding `0.0.0.0`, add firewall rules and/or an authenticated reverse proxy.
- Modbus RTU/TCP has no authentication or encryption. Restrict access to COM2/RS-485 and the gateway port.
- The app has **no PLC write capability**: `PlcClient` only sends read requests (02, 03).

## Disclaimer

The ladder program is an IoT/monitoring and teaching reference for counting one X0 pulse per part on each
machine. It is **not a safety function** and does not monitor door, E-stop, pressure or temperature. Before using
it on real machinery, complete a risk assessment and keep each machine's E-stop, guard interlocks and safety
circuits independent and hardwired according to your local standards (e.g. ISO 12100, ISO 13849, IEC 62061).
