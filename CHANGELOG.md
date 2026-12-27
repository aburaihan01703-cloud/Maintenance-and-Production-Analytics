# Changelog

All notable changes to this repository are recorded here. Versions follow [Semantic Versioning](https://semver.org/).
The maintenance schedule, review dates and change windows live in [`maintenance/MAINTENANCE_PLAN.md`](maintenance/MAINTENANCE_PLAN.md).

## [1.2.0] — 2026-12-28

IMM-01 retargeted from Siemens S7-1200 to a **single-wire Delta DVP-10SX** setup: **01 machine, 01 wire, only input X0, 01 pulse per completed part**, with a native WPLSoft 2.53 ladder project.

### Changed

- **`injection-molding-iot/` backend:** replaced the nodes7 S7comm driver with a read-only Modbus client (`src/plcClient.js`) supporting Serial Modbus RTU (RS-485/USB adapter via `serialport`) and Modbus TCP (serial device server). It reads **only D2000–D2009** (function 03, 10 words) and **X0** (function 02, 1 input). No write API exists.
- **Signal map (`src/tags.js`):** 12 presentation tags over the 10-word holding block; no X1–X3, Y outputs, analog channels or M coils; two X0-timing alarms (pulse stall 20 s, cycle high 18 s) and three states (0 Idle / 2 Producing / 7 Stalled).
- **Simulator (`src/simulator.js`):** single-wire X0 profile — exactly **one X0 pulse per completed cycle** at 13.75 s; every 5th cycle is stretched to 21.75 s to demonstrate the 20 s pulse-stall and 18 s cycle-high alarms.
- **Poller/server/settings:** rolling cycle/average/throughput KPIs from parts-counter changes, alarm history, transport/baud/parity/stop-bits/slave-ID validation in `src/settings.js`, PLC download routes `/plc/IMM-01_DVP10SX.dvp` and `.il`.
- **Dashboard UI (`public/index.html`, `app.js`, `styles.css`):** single-wire X0 labels, connection dialog (serial/TCP), KPIs (Total Parts, Last/Avg Cycle, Throughput, Pulse Rate, Since Last Pulse), cycle gauges/limit bars, trends, 12-signal table and schematic mimic.
- **Ladder docs (`plc/LADDER.md`, `public/ladder.html`):** rewritten for the X0-only DVP-10SX / WPLSoft 2.53 program with 5 networks, wiring/register maps, Modbus address table, setup checklist and troubleshooting.

### Added

- **Native WPLSoft 2.53 project:** `plc/IMM-01_DVP10SX.dvp` — **20 rungs / 160 instruction words**, PLC type SX, compiled with *Diagram is complete!* and *Compiling is complete!*, device comments embedded.
- **PLC source and encoder:** `plc/build-dvp.js` (rung source + DVP instruction-word encoder), `plc/templates/DVP10SX_blank.dvp`, pure instruction list `plc/IMM-01_DVP10SX.il` (45 lines); `npm run build:plc` creates an uncompiled staging file under `plc/build/` without overwriting the deliverable.
- **Tests:** 15 Node tests in `injection-molding-iot/test/` (X0-only codec, final `.dvp` parity, Modbus CRC/framing/parsing, read-only X0 + D block TCP client against a mock slave, simulator single-pulse/slow-cycle rule, poller KPIs/alarms, settings validation).
- **Config/docs:** `.env.example` for DVP-10SX serial/TCP settings; `injection-molding-iot/README.md`, root README, CHANGELOG updated.

### Verified (2026-12-28, Node.js v26.15.1)

- `npm test` in `injection-molding-iot`: 15/15 pass.
- WPLSoft 2.53 opened the compiled SX project (`160 / 15,872 Steps`) and re-ran both compiler directions successfully; final decrypted words equal the build script output.
- Dashboard served in Simulation mode at `http://localhost:3000`; health, tags, snapshot, history and `.dvp` download routes verified.

## [1.1.0] — 2026-12-26

Maintenance Analytics Dashboard: the maintenance pack's first web front-end.

### Added

- **Maintenance Analytics Dashboard** (`maintenance-dashboard/`, zero npm dependencies, port 3200, binds `127.0.0.1`):
  - Landing page (module selector) at `/`, backed by the originally supplied card design, with real links instead of the `alert()` placeholder.
  - `/maintenance/daily` — Daily Maintenance: PM-D-01..03 for a selected date, mark done / undo, recorded minutes, quick daily card and day log.
  - `/checking/daily` — Daily Checking: interactive six-point shift-start quick card, mark all / reset, shift notes, 14-day history.
  - `/maintenance/preventive` — Preventive Maintenance: all 29 tasks (filter, search, procedures, acceptance criteria), per-task log form, 71 dated windows for 2027 by month, next windows, CSV/ICS downloads.
  - `/dashboard/overall` — Overall Dashboard: today's routine, calendar coverage (covered/overdue/upcoming), 14-day check trend, planned effort by cadence, recent activity, KPI targets and risk register snapshot.
  - JSON API (`/api/health`, `/api/plan`, `/api/calendar`, `/api/calendar.csv`, `/api/calendar.ics`, `/api/day`, `/api/checks`, `/api/checks/note`, `/api/log`, `/api/overview`) with strict input validation, bounded bodies, atomic JSON persistence and CSP/security headers.
  - `src/plan.js` reads `maintenance/data/plan-data.mjs` directly; `src/calendar.js` reproduces `CALENDAR_<year>.csv` and `maintenance-<year>.ics` byte-for-byte (parity-tested).
  - Runtime records in gitignored `maintenance-dashboard/data/state.json` (maintenance log, quick checks, shift notes).
  - 30 automated tests (`node --test`) covering plan totals, calendar parity, store validation/persistence and server/API/overview scenarios.
- **Health check:** `maintenance/scripts/preventive-check.mjs --app dash` (also included in `--app all`) runs dashboard syntax checks, the 30 tests and an isolated HTTP/API round-trip; `DASH_URL` enables read-only live checks.
- **CI:** new `dashboard` job on Node 24 and 26 in `.github/workflows/ci.yml`.
- **Hygiene:** `maintenance-dashboard/data/` added to `.gitignore` and the tracked-file guard; dashboard core files added to the pack's required files.
- **Docs:** `maintenance-dashboard/README.md` (routes, API, data model, security, tests); root README and maintenance README updated.

### Verified (2026-12-26, Node.js v26.15.1)

- `maintenance-dashboard`: 30/30 tests pass; landing page + four module routes, 71-window calendar, API round-trip and overview aggregation pass in the browser and via `preventive-check.mjs --app dash`.

## [1.0.0] — 2026-12-26

Initial maintenance baseline for the two existing web dashboards.

### Added

- **Maintenance pack** (`maintenance/`):
  - `MAINTENANCE_PLAN.md` — scope, asset/system breakdown, WBS, RACI, SLA, patch policy, KPIs, risk register, roadmap and budget/effort.
  - `PREVENTIVE_SCHEDULE.csv` — 29 tasks across daily, weekly, monthly, quarterly, semiannual and annual cadences (185 person-hours/year baseline).
  - `CALENDAR_2027.csv` and `maintenance-2027.ics` — 71 dated windows in local plant time.
  - `GitHub-Web-Maintenance-Workbook-2027.xlsx` — 13-sheet formatted workbook (registers, schedule, calendar, log, quick card).
  - `BREAKDOWN_RUNBOOK.md`, `BACKUP_RECOVERY_SECURITY.md`, `GITHUB_SETUP.md` and reusable templates.
  - `scripts/preventive-check.mjs` — one-command local/CI health, test, docs-drift, audit and hygiene check.
  - `scripts/build-calendar.mjs` and `scripts/build-workbook.mjs` — regenerate calendar and workbook.
- **GitHub automation** (`.github/`):
  - `workflows/ci.yml` — OEE tests + docs-drift guard, IMM install/audit/smoke, and maintenance-pack hygiene on Node 24 and 26.
  - `dependabot.yml` — monthly grouped npm updates for IMM-01; weekly grouped GitHub Actions updates.
  - Issue forms for preventive maintenance, incidents and change requests; PR template; CODEOWNERS placeholder.
- **Repository health files**: root `README.md`, `CONTRIBUTING.md`, `SECURITY.md`, `.gitignore` covering both apps, `maintenance/github-labels.csv`.

### Verified at baseline (2026-12-26, Node.js v26.15.1)

- `s7-1200-oee`: 17/17 automated tests pass; generated ladder docs and CSV exports reproduce byte-for-byte.
- `injection-molding-iot`: production dependency audit reports 0 vulnerabilities; simulator smoke check passes (health, 33-tag map, snapshot, history, pages, WebSocket).
- Not yet done by the pack (needs owner action): initialize/push the Git repository, fill in role/contact placeholders, enable GitHub security features and branch protection, configure host service auto-start and 3-2-1 backups, and decide whether either app needs a TLS + SSO reverse proxy.

### Existing applications (unchanged in this baseline)

- **IMM-01 Injection Molding IoT Dashboard** v1.0.0 — Express/WebSocket HMI reading S7-1200 DB1 (33 tags, read-only) with simulator fallback.
- **S7-1200 Machine OEE** v1.0.0 — 50-network ladder reference, scan-faithful simulator, tests, generated docs and live OEE monitor.
