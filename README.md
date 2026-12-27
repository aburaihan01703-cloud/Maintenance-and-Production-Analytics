# IMM-01 · Single-Wire Injection Molding IoT Dashboard — Delta DVP-10SX

**01 machine · 01 wire · only input X0 · 01 pulse per completed part**

Real-time IoT dashboard and WPLSoft 2.53 PLC ladder program for an injection molding machine using a **Delta DVP-10SX** PLC.

![IMM-01 Dashboard](injection-molding-iot/docs/dashboard.png)

## What is inside

| Path | Contents |
| --- | --- |
| [`injection-molding-iot/`](injection-molding-iot/README.md) | The IoT dashboard, simulator, Modbus client, tests and documentation |
| [`injection-molding-iot/plc/IMM-01_DVP10SX.dvp`](injection-molding-iot/plc/IMM-01_DVP10SX.dvp) | Compiled WPLSoft 2.53 project for PLC type **SX** — 20 rungs / 160 instruction words |
| [`injection-molding-iot/plc/IMM-01_DVP10SX.il`](injection-molding-iot/plc/IMM-01_DVP10SX.il) | Pure instruction list |
| [`injection-molding-iot/plc/LADDER.md`](injection-molding-iot/plc/LADDER.md) | Ladder networks, register map, wiring and WPLSoft setup guide |
| [`injection-molding-iot/public/ladder.html`](injection-molding-iot/public/ladder.html) | Interactive ladder reference served at `/ladder.html` |

## Features

- **Only X0 is wired** — a part-complete dry contact gives 01 pulse per completed part.
- **PLC computes from X0 timing:** 32-bit parts counter, last cycle time, live time since last pulse, `Idle / Producing / Stalled` state, 20 s pulse-stall alarm and 18 s cycle-high alarm.
- **Read-only Modbus communication:** Serial RTU over RS-485 (COM2) or Modbus TCP through a serial device server. Reads only `D2000–D2009` and `X0`; no PLC writes exist.
- **Dashboard:** live KPIs, gauges, cycle/alarm limit bars, trends, alarms and PLC signal table.
- **Built-in simulator:** works immediately without PLC hardware; one pulse per cycle, with every 5th cycle stretched to demonstrate both alarms.
- **Native WPLSoft 2.53 project:** compiled and re-opened; 160 / 15,872 Steps.

## Quick start

```powershell
cd injection-molding-iot
npm install
npm test
npm run smoke
npm start
```

Open <http://localhost:3000>. The dashboard starts in Simulation mode.

See [`injection-molding-iot/README.md`](injection-molding-iot/README.md) for real PLC connection steps, the register map and troubleshooting.

## PLC ladder

Open `injection-molding-iot/plc/IMM-01_DVP10SX.dvp` in WPLSoft 2.53 (PLC type SX, station 1, 160 / 15,872 Steps).

- **Input:** `X0` only — 01 pulse per completed part.
- **COM2:** `9600 8N1`, Modbus RTU, slave ID 1.
- **Outputs / analog:** none used.
- **Published registers:** `D2000–D2009`.

Full details are in [`injection-molding-iot/plc/LADDER.md`](injection-molding-iot/plc/LADDER.md).

## Verification

- `npm test` — 15 / 15 tests pass.
- `npm run smoke` — 12 end-to-end checks pass (API, pages, PLC downloads, WebSocket).
- WPLSoft 2.53 compiled the project in both directions (*Diagram is complete!* and *Compiling is complete!*).

## Notes

- This is an IoT/monitoring and teaching project, **not a safety function**. Keep the machine's E-stop, guard interlocks and safety circuits independent and hardwired.
- The dashboard has no authentication. Keep it on localhost or a trusted OT LAN and never expose it directly to the internet.
- Modbus RTU/TCP has no authentication or encryption; restrict physical/network access to COM2/RS-485 and the gateway port.
