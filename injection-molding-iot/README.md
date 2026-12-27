# IMM-01 · Single-Wire Injection Molding IoT Dashboard — Delta DVP-10SX (X0 only)

**01 machine · 01 wire · only input X0 · 01 pulse per completed part.**

A real-time web HMI for **Machine 01** using a **Delta DVP-10SX** PLC with **one physical signal only**:
a part-complete pulse on **X0**. Everything else — parts count, cycle time, average cycle, throughput,
pulse rate, stall alarm and cycle-high alarm — is calculated from the timing between X0 pulses. No X1–X3,
no Y outputs, no analog channels and no extra wires are required.

The project includes a built-in DVP-10SX simulator, a read-only Modbus RTU/TCP client and a compiled
**WPLSoft 2.53 ladder program** (`plc/IMM-01_DVP10SX.dvp`, 20 rungs, 160 instruction words) for DVP10SX11R/T.

![Dashboard](docs/dashboard.png)

## Features

- **One-wire counting:** X0 rising edge = 01 part. A 32-bit parts counter (`D2003:D2004`) is maintained in the PLC.
- **Cycle timing from X0 only:** 10 ms timer `T200` measures the time between pulses. Last cycle (`D2005`) and live
  time since the last pulse (`D2006`) are published in 0.01 s units.
- **Automatic state and alarms:**
  - `D2002`: `0 Idle` (no pulse yet), `2 Producing` (pulse within 20 s), `7 Stalled` (no pulse ≥ 20 s).
  - `D2008`: pulse-stall alarm when no X0 pulse arrives for 20 s after the first pulse.
  - `D2009`: cycle-time-high alarm when the last cycle exceeds 18.00 s.
- **Dashboard KPIs:** Total Parts, Last Cycle Time, Average Cycle Time (last 20 pulses), Throughput, Pulse Rate,
  Time Since Last Pulse.
- **Gauges, limit bars and trends:** cycle, average cycle, throughput, pulse age over 1 / 5 / 15 minutes.
- **Schematic mimic:** mold/screw animation is cosmetic and driven only by `Producing / Idle / Stalled` state and
  pulse timing. There is no position or pressure feedback with a single X0 wire.
- **PLC signals table:** 12 tags — `D2000–D2009` plus `X0`.
- **Two read-only transports:** Modbus RTU over serial RS-485/USB adapter, or Modbus TCP through a serial device
  server. Built-in simulator is the default.
- **Read-only:** the Modbus client only implements functions 02 (X0) and 03 (D2000–D2009). It has no write path.
- **WPLSoft 2.53 ladder project:** 20 rungs / 160 words, compiled and re-opened in WPLSoft 2.53; documented at
  `/ladder.html` and in [`plc/LADDER.md`](plc/LADDER.md).

## Quick start

Requirements: **Node.js 18+** (tested on Node 26). `serialport` is only used for serial RTU mode.

```powershell
cd injection-molding-iot
npm install
npm test
npm run smoke
npm start
```

Open <http://localhost:3000>. It starts in **Simulation** mode (amber `SIMULATION` pill):

- one X0 pulse is generated at the end of every ~13.75 s simulated cycle;
- every 5th simulated cycle is stretched to ~21.7 s so you can see the 20 s pulse-stall alarm (`Stalled` state)
  and then the 18 s cycle-high alarm;
- the first slow cycle arrives roughly 70 s after start.

| URL | Description |
| --- | --- |
| `http://localhost:3000/` | Dashboard |
| `http://localhost:3000/ladder.html` | DVP-10SX ladder / WPLSoft reference (printable) |
| `http://localhost:3000/api/health` | Health/status JSON |
| `http://localhost:3000/api/snapshot` | Latest snapshot JSON |
| `http://localhost:3000/api/history` | Rolling 15-min trend history |
| `http://localhost:3000/api/tags` | Signal map + alarm/state definitions |
| `http://localhost:3000/api/settings` | GET / POST runtime settings |
| `http://localhost:3000/plc/IMM-01_DVP10SX.dvp` | Download the compiled WPLSoft 2.53 project |
| `http://localhost:3000/plc/IMM-01_DVP10SX.il` | View the pure instruction list |

## Connecting a real Delta DVP-10SX

### 1. PLC side (WPLSoft 2.53)

1. Open [`plc/IMM-01_DVP10SX.dvp`](plc/IMM-01_DVP10SX.dvp) in WPLSoft 2.53. Status bar: PLC type **SX**,
   station 1, **160 / 15,872 Steps**. The project was compiled with *Diagram is complete!* and
   *Compiling is complete!* and reopens with the ladder visible (see [`docs/wplsoft-ladder.png`](docs/wplsoft-ladder.png)).
2. Wire **one signal only**: the machine's cycle-complete / part-complete dry contact to **X0** (plus 24 VDC power and
   RS-485 A/B for Modbus). No other I/O is used by the program.
3. Download to the DVP-10SX via COM1 (RS-232 programming port) and set RUN/STOP to RUN.
4. First-scan rungs configure COM2 (RS-485): `9600 8N1`, Modbus RTU, slave ID 1
   (`D1120 = K129`, `M1120`, `M1143`, `D1121 = K1`).

![Ladder logic reference](docs/ladder.png)

WPLSoft 2.53 after compiling (PLC type SX, station 1, 160 / 15,872 Steps):

![WPLSoft 2.53 ladder view](docs/wplsoft-ladder.png)

All networks, the register map, Modbus addresses and the full WPLSoft setup steps are in
[`plc/LADDER.md`](plc/LADDER.md).

### 2. Dashboard side

**⚙ Connection** → Data source **Delta DVP-10SX PLC** → choose transport.

**Serial · Modbus RTU (RS-485 / USB adapter):**

| Setting | Value |
| --- | --- |
| Serial port | e.g. `COM3` (Windows) or `/dev/ttyUSB0` (Linux) |
| Baud rate | `9600` |
| Data bits | `8` |
| Parity | `None` |
| Stop bits | `1` |
| Slave ID | `1` |
| Poll interval | `500` ms (200–10000) |

**TCP · Modbus TCP gateway:** use a serial device server in Modbus TCP mode; enter gateway IP/hostname,
TCP port (default `502`), slave ID and poll interval. The gateway must translate Modbus TCP to RTU on COM2 with
the PLC frame above.

Or copy `.env.example` to `.env`:

```dotenv
PLC_MODE=plc
PLC_TRANSPORT=serial
PLC_SERIAL_PORT=COM3
PLC_BAUD=9600
PLC_DATA_BITS=8
PLC_PARITY=none
PLC_STOP_BITS=1
PLC_SLAVE_ID=1
POLL_MS=500
```

Settings saved from the UI go to `data/settings.json` and take precedence over `.env`.

The header pill turns green **PLC ONLINE** after the connect-probe read succeeds. If unreachable or misconfigured,
it shows red **PLC OFFLINE** with the error, signals show *Stale*, and the backend retries every 2.5 s.

## Built-in simulator

`PLC_MODE=sim` (default) simulates the single-wire DVP-10SX profile:

- one X0 pulse per completed cycle (13.75 s normal; every 5th cycle 21.75 s);
- 32-bit total parts and cycle timing in the same D-register layout the ladder publishes;
- state changes from `Producing` to `Stalled` when the stretched cycle passes 20 s without a pulse, then back to
  `Producing` at the pulse, with the cycle-high alarm active for that slow cycle;
- starts with retained total parts `12,845`, last cycle `13.75 s`, pulse-seen flag set and the live timer counting
  up from zero.

## Signal map — D2000–D2009 + X0 only

Authoritative map: [`src/tags.js`](src/tags.js). Full details: [`plc/LADDER.md`](plc/LADDER.md).

| Register / input | Signal | Meaning |
| --- | --- | --- |
| X0 | `partPulse` | **Only physical input** — 01 pulse per completed part |
| D2000 | `machineId` | 1 = Machine 01 |
| D2001 | `programVersion` | 102 = v1.02 |
| D2002 | `machineState` | 0 Idle · 2 Producing · 7 Stalled |
| D2003–D2004 | `totalParts` | 32-bit X0 pulse count (low word, high word) |
| D2005 | `lastCycleTime` | Last cycle time × 0.01 s (`1375` = 13.75 s) |
| D2006 | `liveCycleTime` | Time since last X0 pulse × 0.01 s, saturates at 327.67 s |
| D2007 | `pulseSeen` | 0 before first pulse, 1 after first pulse |
| D2008 | `alarmPulseStall` | 1 when pulse seen and no pulse ≥ 20 s |
| D2009 | `alarmCycleHigh` | 1 when last cycle > 18.00 s |

- Modbus read 1: function 03, PDU start `0x17D0`, quantity **10** (D2000–D2009).
- Modbus read 2: function 02, PDU start `0x0400`, quantity **1** (X0).
- `avgCycleTime` and `throughput` are calculated by the dashboard from changes in `totalParts` and `lastCycleTime`
  (rolling window of the last 20 pulses); they are not PLC registers.
- `alarmWord` is assembled in the server: bit 0 = pulse stall, bit 1 = cycle high.

## Project structure

```text
injection-molding-iot/
├─ server.js                  Express API + WebSocket server + PLC download routes
├─ src/
│  ├─ tags.js                 X0-only signal map, decode helpers, 2 alarms, 3 states
│  ├─ plcClient.js            Read-only Modbus RTU (serial) / Modbus TCP client (X0 + D2000–D2009)
│  ├─ simulator.js            Single-wire X0 simulator (one pulse per part, every 5th cycle slow)
│  ├─ poller.js               Poll loop, reconnect, rolling KPIs, alarm history, 15-min history
│  └─ settings.js             Connection-settings validation
├─ public/
│  ├─ index.html              Dashboard + connection settings dialog
│  ├─ app.js                  WebSocket, SVG mimic, gauges, limit bars, canvas trends
│  ├─ styles.css              Dark industrial theme
│  └─ ladder.html             DVP-10SX X0-only ladder / WPLSoft 2.53 reference page
├─ plc/
│  ├─ IMM-01_DVP10SX.dvp      Native compiled WPLSoft 2.53 project (20 rungs, 160 words)
│  ├─ IMM-01_DVP10SX.il       Pure instruction list (45 lines)
│  ├─ LADDER.md               Networks, register map, WPLSoft setup steps, troubleshooting
│  ├─ build-dvp.js            Rung source + DVP instruction-word encoder (npm run build:plc)
│  ├─ templates/DVP10SX_blank.dvp  Blank SX project saved from WPLSoft 2.53
│  └─ build/                  Generated uncompiled staging project (gitignored)
├─ test/                      15 Node tests
├─ scripts/smoke.js           End-to-end simulator smoke test (npm run smoke)
├─ docs/                      Dashboard, ladder page and WPLSoft screenshots
├─ data/                      Runtime settings (data/settings.json, generated, gitignored)
├─ .env.example               Environment defaults
└─ package.json
```

## How it works

1. `Poller` reads the selected source every `POLL_MS` (default 500 ms). In PLC mode, `PlcClient` performs two
   read-only Modbus requests: D2000–D2009 (function 03) and X0 (function 02).
2. `decodeRaw()` converts the registers into values: 32-bit pulse count, cycle seconds, state, flags and alarm bits.
3. When `totalParts` increases, the poller records the new `lastCycleTime` in a 20-cycle rolling window and computes
   average cycle time, throughput (3600 / average cycle), pulse rate (60 / average cycle), active/history alarms and
   15 minutes of trend history.
4. Snapshots go to every browser over WebSocket (`/ws`). New clients receive the latest snapshot and history.
5. The frontend renders everything from the snapshot; it never writes to the PLC.

## Configuration reference

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `3000` | Web server port |
| `HOST` | `127.0.0.1` | Bind address. Set `0.0.0.0` for LAN/tablets |
| `PLC_MODE` | `sim` | `sim` or `plc` |
| `PLC_TRANSPORT` | `serial` | `serial` (Modbus RTU) or `tcp` (Modbus TCP gateway) |
| `PLC_SERIAL_PORT` | `COM3` | Serial port for RTU mode |
| `PLC_BAUD` | `9600` | 1200–115200 |
| `PLC_DATA_BITS` | `8` | `7` or `8` |
| `PLC_PARITY` | `none` | `none`, `even` or `odd` |
| `PLC_STOP_BITS` | `1` | `1` or `2` |
| `PLC_SLAVE_ID` | `1` | DVP-10SX station ID (1–247) |
| `PLC_HOST` | `192.168.1.100` | Gateway host (TCP mode) |
| `PLC_PORT` | `502` | Gateway TCP port (TCP mode) |
| `POLL_MS` | `500` | Poll interval, 200–10000 ms |

## Testing

```powershell
npm test
npm run smoke
```

`npm test` runs 15 unit/integration tests:

- 20-rung / 160-word X0-only IL encoder and the final WPLSoft-saved `.dvp` decoding to the same words and comments;
- Modbus CRC, RTU/TCP frames, PDU parsing and a read-only TCP client against a mock slave (probe + D2000–D2009 + X0);
- simulator one-pulse-per-cycle rule and the slow 5th cycle (stall at 20 s, cycle-high after the pulse);
- poller rolling cycle/average/throughput, alarm decoding and history;
- connection-settings validation.

`npm run smoke` starts the server on a free port with an isolated settings file and checks 12 end-to-end items: health, tags, snapshot, history, the dashboard/ladder pages, `.dvp` and `.il` downloads, 404 JSON and the WebSocket init payload.

## Troubleshooting

| Symptom | Checks |
| --- | --- |
| `Could not open COM3` | Close WPLSoft or other tools holding the port; check the USB-RS485 COM number; install the adapter driver. |
| `PLC read timed out` / CRC error | Check RS-485 A/B polarity and termination; confirm the dashboard frame matches PLC `D1120` (default 9600 8N1 RTU) and slave ID 1. |
| `Modbus exception 2 (Illegal data address)` | Confirm `IMM-01_DVP10SX.dvp` (X0-only version) is downloaded; D2000 should read 1 and D2001 should read 102. |
| Total Parts does not increment | X0 needs a clean rising edge > ~30 ms. Check the X0 LED, S/S sink/source wiring, and that the machine gives one pulse per part. |
| State shows `Stalled` | No X0 pulse for 20 s. Check the part-complete contact or whether the machine is genuinely stopped; the alarm clears automatically on the next pulse. |
| Cycle-high alarm stays on | The last cycle exceeded 18.00 s; it clears after the next normal cycle. |
| First cycle time looks long | With a single wire, T200 starts at PLC RUN. The first interval includes the time from RUN until the first pulse (capped at 327.67 s). |
| Port 3000 already in use | Set `PORT=3001` in `.env` and restart. |

## Security notes

- No authentication: keep the dashboard on localhost or a trusted OT LAN; never expose it to the internet.
  If binding `0.0.0.0`, add firewall rules and/or an authenticated reverse proxy.
- Modbus RTU/TCP has no authentication or encryption. Restrict access to COM2/RS-485 and the gateway port.
- The app has **no PLC write capability**: `PlcClient` only sends read requests (02, 03).

## Disclaimer

The ladder program is an IoT/monitoring and teaching reference for counting one X0 pulse per part. It is **not a
safety function** and does not monitor door, E-stop, pressure or temperature. Before using it on real machinery,
complete a risk assessment and keep the machine's E-stop, guard interlocks and safety circuits independent and
hardwired according to your local standards (e.g. ISO 12100, ISO 13849, IEC 62061).
