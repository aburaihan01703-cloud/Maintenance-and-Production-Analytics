# IMM-01 … IMM-15 · Single-Wire Injection Molding IoT Dashboard — Delta DVP-10SX

**15 machines · 01 PLC per machine · 01 wire each · only input X0 · 01 pulse per completed part**

Real-time multi-machine IoT dashboard and 15 WPLSoft 2.53 PLC ladder programs for injection molding machines using **Delta DVP-10SX** PLCs. All machines run the same 20-rung program; only the COM2 slave address and Machine ID (= machine number 1…15) differ.

![IMM-01 … IMM-15 Fleet Dashboard](injection-molding-iot/docs/dashboard.png)

## GitHub Pages portal (static, no server)

**Live site:** <https://aburaihan01703-cloud.github.io/Maintenance-Dashboard/>

The [`docs/`](docs/index.html) folder is a self-contained static portal published with GitHub Pages, themed around the teal **Maintenance & Production Analytics** landing page.

- **Portal home** ([`docs/index.html`](docs/index.html)) — module cards for Overall Dashboard, Daily Maintenance, Daily Checking, Preventive Maintenance and Development, with animated sub-menus and hash-based back/forward navigation
- **Overall Dashboard** ([`docs/overview.html`](docs/overview.html)) — the 27-machine production overview:
  - Top-bar KPI cards: machine status, Overall OEE, Availability, Performance, Quality, Running Time and Downtime
  - Production summary, day-wise OEE trend and day-wise production bar charts (bundled Chart.js, no CDN)
  - Machine-wise table for **27 machines** — **12 Ethernet** (numbered `1 → 12`, Modbus TCP, IP addresses to be set later) + **15 PLC pulse** (`IMM-01 … IMM-15`) — with source/signal column, mold, CT, cavity, shots, pieces, run/stop time, OEE, plus Top-5 OEE ranking (best, worst, stopped)
  - Data entry modals for Mold Load/Unload, Breakdown Time and Rejection Entry over all 27 machines — edits persist in the browser (`localStorage`), with **Reset demo data** in the footer
  - Fullscreen slideshow mode, Dhaka (UTC+6) clock, a **Portal** back button and responsive layout
- **Maintenance workspace** ([`docs/maintenance.html`](docs/maintenance.html)) — Daily Maintenance, Daily Checking (Injection Molding, Chiller Plant, Compressor & Air, Power & Generator) and Preventive Maintenance, each with a data-entry form, recent entries, a status dashboard (KPIs, completion rate, status breakdown), search/status/machine filters, CSV export, delete/reset and seeded demo records saved in the browser (`localStorage`)
- **Development** — password-protected view (access gate in `docs/portal.js`) linking to the [source repository](https://github.com/aburaihan01703-cloud/Maintenance-Dashboard), documentation, PLC ladder/registers, 15 PLC programs and the plant utility concept demo. Access is remembered until you leave the view; the password itself is not stored in the page.

### PLC pulse signal — 15 machines on the `LOT_IMM_ISP` ladder

The 15 PLC machines use **1 pulse = 1 completed part** on the 20-channel `LOT_IMM_ISP` ladder (Delta DVP-10SX, same logic as [`plc/lot/`](injection-molding-iot/plc/lot/README.md)):

| PLC machine | Channel | Input | Total (32-bit) | Shift M0 | Shift M1 | Archive M0 | Archive M1 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| IMM-01 | CH01 | X0 | D240 | D280 | D320 | D400 | D440 |
| IMM-02 | CH02 | X1 | D242 | D282 | D322 | D402 | D442 |
| … | … | … | +2 per channel | +2 | +2 | +2 | +2 |
| IMM-15 | CH15 | X16 | D268 | D308 | D348 | D428 | D468 |

`CH16–CH20` (`X17, X20–X23`) are spare channels on the ladder for future machines. For live data a later RS-485 → gateway/JSON feed can replace the browser simulator; GitHub Pages alone cannot read PLC registers.

The overview runs entirely in the browser using a 27-machine demo profile (21 running: 9 Ethernet + 12 PLC; 6 stopped: Ethernet 4/6/7 and PLC IMM-06/IMM-09/IMM-14), and the maintenance workspace uses browser `localStorage` demo records, so no PLC or Node server is needed for the hosted portal. For real PLC data run the Node dashboard in [`injection-molding-iot/`](injection-molding-iot/README.md). Pages is served from `main` → `/docs`; edit `docs/` and push to update the site.

## 26-IMM plant utility demo

A separate, editable concept-design demo for a complete light-engineering plant with **all 26 injection moulding machines** lives in [`light-engineering-demo/`](light-engineering-demo/README.md):

- 26 machines listed and editable individually (80–550 T; all-electric, servo-hydraulic and hydraulic)
- chiller plant, cooling tower, pumps and make-up water sizing
- compressed-air compressors, dryers, receivers, ring main and room ventilation
- electrical load schedule, 1,600 kVA transformer, APFC and standby generator
- equipment schedule, ±30% budget in USD/BDT, CSV/JSON downloads and a printable report
- zero dependencies: `cd light-engineering-demo`, then `node scripts/build-report.mjs` and `node src/server.mjs` → <http://127.0.0.1:4173>

![IMM-26 plant utility demo](light-engineering-demo/docs/dashboard.png)

## IMM fleet dashboard — what is inside

| Path | Contents |
| --- | --- |
| [`docs/`](docs/index.html) | Static GitHub Pages portal — teal landing page, 27-machine [overview dashboard](docs/overview.html), maintenance workspace and Development module |
| [`injection-molding-iot/`](injection-molding-iot/README.md) | The 15-machine IoT dashboard, simulator, Modbus fleet client, tests and documentation |
| [`injection-molding-iot/plc/machines/`](injection-molding-iot/plc/machines/) | 15 compiled WPLSoft 2.53 projects `IMM-01…IMM-15_DVP10SX.dvp` + `.il` + `manifest.json` (20 rungs / 160 words each; variant n has station = Machine ID = n) |
| [`injection-molding-iot/plc/IMM-01_DVP10SX.dvp`](injection-molding-iot/plc/IMM-01_DVP10SX.dvp) | Original WPLSoft-saved base project for PLC type **SX** (machine 01) |
| [`injection-molding-iot/plc/LADDER.md`](injection-molding-iot/plc/LADDER.md) | Ladder networks, register map, 15-variant table, wiring and WPLSoft setup guide |
| [`injection-molding-iot/public/ladder.html`](injection-molding-iot/public/ladder.html) | Interactive ladder reference + 15 program downloads at `/ladder.html` |

## Features

- **Only X0 is wired per machine** — a part-complete dry contact gives 01 pulse per completed part.
- **PLC computes from X0 timing:** 32-bit parts counter, last cycle time, live time since last pulse, `Idle / Producing / Stalled` state, 20 s pulse-stall alarm and 18 s cycle-high alarm.
- **Fleet dashboard (IMM-01 … IMM-15):** plant summary, 15 live machine cards, and a full detail view per machine with KPIs, gauges, limit bars, trends, alarms and signal table.
- **One shared Modbus bus:** Serial RTU over RS-485 (COM2) polls slave IDs 1…15 round-robin, or one Modbus TCP gateway; a dead machine is shown Offline while the fleet keeps updating. Reads only `D2000–D2009` and `X0`; no PLC writes exist.
- **Built-in 15-machine simulator:** works immediately without PLC hardware; IMM-06 starts Idle, IMM-09 and IMM-14 are Stalled, the rest run staggered cycles with slow cycles spread across machines.
- **15 native WPLSoft 2.53 projects:** compiled layout from WPLSoft; 160 / 15,872 Steps each; variants differ only in `MOV Kn D1121`, `MOV Kn D2000` and the Machine ID comment.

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

For machine **nn** (01…15) open `injection-molding-iot/plc/machines/IMM-nn_DVP10SX.dvp` in WPLSoft 2.53 (PLC type SX, station **nn**, 160 / 15,872 Steps).

- **Input:** `X0` only — 01 pulse per completed part.
- **COM2:** `9600 8N1`, Modbus RTU, slave ID = machine number **n** (`D1121 = Kn`).
- **Identity:** `D2000 = Kn` (Machine ID = machine number).
- **Outputs / analog:** none used.
- **Published registers:** `D2000–D2009` per machine.

Full details are in [`injection-molding-iot/plc/LADDER.md`](injection-molding-iot/plc/LADDER.md).

## Verification

- `npm test` — 23 / 23 tests pass (incl. all 15 PLC variants and the fleet poller).
- `npm run smoke` — 19 end-to-end checks pass (API, fleet snapshot, pages, 15-program downloads, manifest, WebSocket).
- WPLSoft 2.53 compiled the base project in both directions (*Diagram is complete!* and *Compiling is complete!*).

## Notes

- This is an IoT/monitoring and teaching project, **not a safety function**. Keep the machine's E-stop, guard interlocks and safety circuits independent and hardwired.
- The dashboard has no authentication. Keep it on localhost or a trusted OT LAN and never expose it directly to the internet.
- Modbus RTU/TCP has no authentication or encryption; restrict physical/network access to COM2/RS-485 and the gateway port.
