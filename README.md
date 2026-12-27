# IMM-01 IoT Dashboard (Delta DVP-10SX) + S7-1200 OEE Monitor — with Maintenance Pack

This repository contains two injection molding dashboards — **IMM-01 on a Delta DVP-10SX** (with a native WPLSoft 2.53 ladder project) and a Siemens S7-1200 OEE monitor/training project — together with a complete **GitHub web maintenance pack** (work breakdown, preventive schedule, dated calendar, runbooks, Excel workbook, CI and GitHub templates) and a **Maintenance Analytics Dashboard** that turns that pack into working pages.

| Project | What it is | Default URL | Runtime / dependencies | Data persistence |
| --- | --- | --- | --- | --- |
| [`injection-molding-iot/`](injection-molding-iot/README.md) | **IMM-01 · 01 machine · 01 wire · X0 only · 01 pulse per part:** web HMI for a Delta DVP-10SX. Reads only D2000–D2009 and X0 over Modbus RTU (serial) or Modbus TCP (gateway), read-only, or runs a built-in DVP-10SX simulator; WebSocket live updates, SVG mimic, gauges, trends, pulse-stall/cycle-high alarms and a compiled WPLSoft 2.53 `.dvp` ladder project (20 rungs / 160 words) | <http://localhost:3000> | Node.js 18+ (tested on 26); express, ws, dotenv, serialport | `injection-molding-iot/data/settings.json` (runtime settings); 15-min history is in memory; PLC pulse counter/cycle data are latched in D registers |
| [`s7-1200-oee/`](s7-1200-oee/README.md) | 50-network ladder reference, scan-faithful OEE simulator, live OEE monitor, generated ladder book and CSV exports | <http://localhost:3100> | Node.js 18+ (tested on 26); **zero npm dependencies** | In-memory simulator state; generated docs live in `docs/` and `plc/` |
| [`maintenance/`](maintenance/README.md) | Maintenance plan, 29-task preventive schedule, 2027 calendar/ICS, Excel workbook, breakdown runbook, backup/security guide, templates and check scripts | — | Node.js 24/26 for check scripts; no install needed for calendar | Source of truth: `maintenance/data/plan-data.mjs` |
| [`maintenance-dashboard/`](maintenance-dashboard/README.md) | Maintenance Analytics Dashboard: landing page + four modules (Daily Maintenance, Daily Checking, Preventive Maintenance, Overall Dashboard) backed by the maintenance pack; 30 automated tests | <http://localhost:3200> | Node.js 18+; **zero npm dependencies** | `maintenance-dashboard/data/state.json` (gitignored): maintenance log, quick checks, shift notes |
| [`.github/`](.github/) | CI (Node 24 & 26), Dependabot, issue forms, PR template, CODEOWNERS placeholder | GitHub | GitHub Actions | — |

> **Hosting reality check:** GitHub hosts source, CI, issues and releases. It does **not** run these apps (GitHub Pages cannot host a Node.js server with WebSocket/S7comm). The apps run on a plant PC/server or approved cloud host. All three apps currently have **no authentication** — keep them on `127.0.0.1` or a trusted OT LAN, never port-forwarded to the internet.

## Maintenance quick start

1. **Read the plan:** [`maintenance/MAINTENANCE_PLAN.md`](maintenance/MAINTENANCE_PLAN.md) — scope, system breakdown, WBS, RACI, SLA, patch policy, risks, KPIs and 30/60/90-day roadmap.
2. **Use the schedule:** [`maintenance/PREVENTIVE_SCHEDULE.csv`](maintenance/PREVENTIVE_SCHEDULE.csv) for the task list, or open [`maintenance/GitHub-Web-Maintenance-Workbook-2027.xlsx`](maintenance/GitHub-Web-Maintenance-Workbook-2027.xlsx) for the formatted 13-sheet workbook (schedule, calendar, log, quick card, registers).
3. **Put dates on the calendar:** import [`maintenance/maintenance-2027.ics`](maintenance/maintenance-2027.ics), or review [`maintenance/CALENDAR_2027.csv`](maintenance/CALENDAR_2027.csv).
4. **When something breaks:** follow [`maintenance/BREAKDOWN_RUNBOOK.md`](maintenance/BREAKDOWN_RUNBOOK.md).
5. **Use it from the browser:** start [`maintenance-dashboard/`](maintenance-dashboard/README.md) (port 3200) to work the daily tasks and quick card, browse the schedule/calendar, log completions and watch the overall KPIs.
6. **Run the one-command check** (tests, OEE docs drift, IMM audit + simulator smoke, dashboard tests/smoke, repo hygiene):
   ```powershell
   node maintenance/scripts/preventive-check.mjs
   ```
   Use `--app dash` for the Maintenance Analytics Dashboard only, or `--skip-audit` when offline.
7. **Before pushing to GitHub:** follow [`maintenance/GITHUB_SETUP.md`](maintenance/GITHUB_SETUP.md) — a local Git repository exists on branch `main` but has no commits yet; configure the remote and GitHub CLI/auth before pushing.

## Baseline status — 2026-12-28

| Check | Result |
| --- | --- |
| IMM-01 DVP-10SX tests (`injection-molding-iot`, `npm test`) | **15 / 15 pass** on Node.js v26.15.1 — X0-only codec, final `.dvp` parity, Modbus RTU/TCP, read-only client over a mock TCP slave, simulator one-pulse-per-part + slow-cycle alarms, poller alarms/KPIs, settings validation |
| WPLSoft 2.53 check (`plc/IMM-01_DVP10SX.dvp`) | Opens as PLC type **SX**; compiler reported *Diagram is complete!* and *Compiling is complete!*; **20 rungs / 160 instruction words**; decrypted program words equal `build-dvp.js` source |
| IMM dependency audit | 0 vulnerabilities reported (express, ws, dotenv, serialport) |
| IMM simulator smoke test | health, 12-signal X0-only map, snapshot, history, pages, `.dvp`/`.il` downloads and WebSocket init pass |
| OEE tests (`s7-1200-oee`) | Previously 17 / 17 pass on Node.js v26.15.1 (unchanged by the DVP-10SX work) |
| Maintenance dashboard (`maintenance-dashboard`) | Previously 30 / 30 automated tests pass on Node.js v26.15.1 (unchanged) |
| Git repository / CI | Repository initialized with no commits yet — `.github/` workflow and templates ready; commit/push when ready |
| Known gaps | No app authentication (all apps); OEE monitor is simulator/training only; DVP-10SX ladder is IoT/monitoring and teaching logic, **not a safety function**; role/contact placeholders still to fill |

## Repository layout

```text
.
├─ README.md                     ← you are here
├─ CHANGELOG.md · CONTRIBUTING.md · SECURITY.md · .gitignore
├─ .github/
│  ├─ workflows/ci.yml           OEE tests + docs guard, IMM audit/smoke, pack hygiene
│  ├─ dependabot.yml             npm (monthly, grouped) + GitHub Actions (weekly, grouped)
│  ├─ ISSUE_TEMPLATE/            preventive-maintenance, incident, change-request forms
│  ├─ pull_request_template.md · CODEOWNERS (placeholder to replace)
├─ maintenance/
│  ├─ README.md                  index + how to maintain the maintenance pack
│  ├─ MAINTENANCE_PLAN.md        full plan and procedures
│  ├─ PREVENTIVE_SCHEDULE.csv    29 tasks, procedures, acceptance criteria, effort
│  ├─ CALENDAR_2027.csv · maintenance-2027.ics   71 dated windows
│  ├─ GitHub-Web-Maintenance-Workbook-2027.xlsx  13-sheet formatted workbook
│  ├─ BREAKDOWN_RUNBOOK.md       incident triage + scenario runbooks + rollback
│  ├─ BACKUP_RECOVERY_SECURITY.md  backup matrix, 3-2-1, RPO/RTO, access/security
│  ├─ GITHUB_SETUP.md            from this folder to a protected GitHub repo
│  ├─ templates/                 maintenance log, monthly report, PIR, change, access review
│  ├─ data/plan-data.mjs         single source of truth for schedule/registers
│  └─ scripts/                   preventive-check, build-calendar, build-workbook
├─ maintenance-dashboard/        Maintenance Analytics Dashboard (zero npm dependencies)
│  ├─ server.js                  routes, API, static files (port 3200, 127.0.0.1)
│  ├─ src/                       plan.js, calendar.js, store.js, overview.js
│  ├─ public/                    landing page + 4 module pages, styles.css, app.js
│  ├─ test/                      plan, calendar parity, store, server tests (30)
│  └─ data/                      runtime state.json (gitignored; created on first change)
├─ injection-molding-iot/        IMM-01 · Delta DVP-10SX · 01 wire · X0 only dashboard + WPLSoft 2.53 ladder
│  ├─ server.js                  Express API + WebSocket + PLC downloads (port 3000, 127.0.0.1)
│  ├─ src/                       tags.js, plcClient.js (read-only X0 + D2000–D2009), simulator.js, poller.js, settings.js
│  ├─ public/                    dashboard (index.html, app.js, styles.css) + ladder.html
│  ├─ plc/                       IMM-01_DVP10SX.dvp (compiled 20 rungs/160 words), .il, LADDER.md, build-dvp.js, template
│  ├─ test/                      15 Node tests
│  └─ docs/                      dashboard.png, ladder.png, wplsoft-ladder.png
└─ s7-1200-oee/                  OEE ladder/simulator/HMI (separate Siemens S7-1200 training project)
```

## Run the apps

```powershell
# IMM-01 DVP-10SX dashboard (port 3000; simulator by default)
cd injection-molding-iot
npm.cmd install
npm.cmd test
npm.cmd start

# S7-1200 OEE monitor + ladder book (port 3100; no install needed)
cd ..\s7-1200-oee
npm.cmd start

# Maintenance Analytics Dashboard (port 3200; no install needed)
cd ..\maintenance-dashboard
npm.cmd start
```

See the app READMEs for PLC connection steps ([IMM-01 DVP-10SX](injection-molding-iot/README.md#connecting-a-real-delta-dvp-10sx) and [WPLSoft ladder](injection-molding-iot/plc/LADDER.md)), the separate S7-1200 OEE project, the OEE API and the [maintenance dashboard routes/API](maintenance-dashboard/README.md). On Windows PowerShell, use `npm.cmd` if `npm` is blocked by execution policy. The IMM-01 ladder project also downloads from the running dashboard at `/plc/IMM-01_DVP10SX.dvp`.

## Safety and scope

- The apps are visibility, training and record-keeping tools, **not safety functions or a certified CMMS**. Keep the machine's E-stop, guard and restart circuits independent; if dashboard data is doubtful, use the machine HMI/local panel.
- OEE monitor is a simulator/demo until a real PLC integration is built, validated and approved by the System Owner and OT.
- IMM-01 is read-only toward the DVP-10SX; PLC-side changes belong to OT under change control. Its ladder program uses **only X0 (01 pulse per part)** and derives count/cycle/stall/cycle-high alarms from pulse timing. It is an IoT/monitoring and teaching reference — keep E-stop/guard/interlock circuits independent and hardwired, and do not use it as a safety function.
- The Maintenance Analytics Dashboard keeps its records in a local gitignored `state.json`; back it up with host configuration and never expose any of the three unauthenticated apps beyond `127.0.0.1`/the trusted OT LAN.
