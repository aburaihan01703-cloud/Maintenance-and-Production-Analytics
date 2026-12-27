# Maintenance Analytics Dashboard

Zero-dependency Node.js web front-end for the [GitHub Web Maintenance Pack](../maintenance/README.md). It turns `maintenance/data/plan-data.mjs` (the pack's single source of truth) into four working modules with persisted completion records, a filterable schedule, the dated calendar and live KPI roll-ups.

- **Landing page:** <http://localhost:3200/>
- **Runtime:** Node.js 18+ (CI tests 24 and 26); **no npm dependencies** — nothing to install
- **State:** one local JSON file (`maintenance-dashboard/data/state.json`, gitignored)
- **Bind address:** `127.0.0.1:3200` by default (no authentication — keep on localhost or a trusted OT LAN)

---

## 1. Quick start

```powershell
cd maintenance-dashboard
node server.js
# or: npm.cmd start
```

Open <http://localhost:3200>. On Windows PowerShell use `npm.cmd` if `npm.ps1` is blocked.

| Environment variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3200` | HTTP port |
| `HOST` | `127.0.0.1` | Bind address. Keep `127.0.0.1` or a trusted OT LAN address; never port-forward to the internet. |
| `DASHBOARD_DATA_DIR` | `maintenance-dashboard/data` | Folder for `state.json` (used by tests/smoke checks for throw-away state) |

Run the automated checks:

```powershell
cd maintenance-dashboard
node --test test/plan.test.js test/calendar.test.js test/store.test.js test/server.test.js
# or from the repo root, including syntax + HTTP smoke (temporary state folder):
node maintenance/scripts/preventive-check.mjs --app dash
```

---

## 2. Modules

| Route | Module | What it does |
| --- | --- | --- |
| `/` | Landing page | Module selector (Daily Maintenance, Daily Checking, Preventive Maintenance, Overall Dashboard) with real links. |
| `/maintenance/daily` | **Daily Maintenance** | The three daily tasks (PM-D-01..03, 10 min/day) for a selected date. **Mark done** writes a `Pass` entry to the maintenance log; clicking again undoes it. Shows the quick daily card, recorded minutes and every log entry for the date. |
| `/checking/daily` | **Daily Checking** | Interactive six-point shift-start quick card derived from `quickDailyCard`. Checks are saved per date with a timestamp and operator name; supports **Mark all done**, **Reset day**, shift handover notes and a 14-day history table. |
| `/maintenance/preventive` | **Preventive Maintenance** | All 29 tasks across six cadences with cadence chips, search, expandable procedures and acceptance criteria, per-task log form (any date, result, minutes, evidence, follow-up issue, notes), plus the 71 dated windows for the plan year (by month, with cadence filters, next three windows and CSV/ICS downloads). |
| `/dashboard/overall` | **Overall Dashboard** | Live roll-up (auto-refreshes every 30 s): today's daily maintenance and quick-card progress, calendar windows covered/overdue/upcoming, 14-day check trend, planned effort by cadence vs tasks with a Pass log, recent activity, KPI targets and risk register snapshot. |

Operator name is remembered in the browser (`localStorage`, key `mad.operator`) and attached to log entries and checks.

---

## 3. How data works

```
maintenance/data/plan-data.mjs  (read-only source of truth)
        │
        ├─ src/plan.js        tasks, cadences, quick checks, KPIs, risks, totals
        ├─ src/calendar.js    dated windows for any year; CSV/ICS generation
        │
maintenance-dashboard/data/state.json  (runtime records, gitignored)
        │
        ├─ src/store.js       validation + atomic persistence; one log entry per (date, taskId)
        └─ src/overview.js    KPI aggregation for the Overall Dashboard
```

- **Plan and calendar are never copied by hand.** Edit `maintenance/data/plan-data.mjs`, then regenerate the pack artifacts (`node maintenance/scripts/build-calendar.mjs`). `test/calendar.test.js` asserts the dashboard's generated `CALENDAR_2027.csv` and `maintenance-2027.ics` match the committed files byte-for-byte, and that 2027 has 71 windows (52 weekly, 12 monthly, 4 quarterly, 2 semiannual, 1 annual).
- **Results:** `Pass`, `Follow-up`, `Fail`, `Not applicable`.
  - A task is **done** on a date only when its log entry for that task and date has result `Pass`.
  - Posting again for the same `(date, taskId)` updates the existing entry (same `LOG-####` id). This keeps the log deduplicated and makes the Daily page toggle reversible.
  - **Calendar window covered:** every task ID listed on the window has a `Pass` entry dated inside the window (`startDate..endDate`). Windows whose end date is before today and are not covered count as **overdue**; the rest are **upcoming**. Completion % = covered / (covered + overdue), or "not yet due" when no window has ended.
  - Daily/weekly/etc. completion on the Overall Dashboard uses **tasks with at least one `Pass` entry** (all time) and today's routine; it does not invent expected counts for days with no schedule data.
- **State shape** (`state.json`):
  ```json
  {
    "version": 1,
    "nextLogSeq": 1,
    "log": [{ "id": "LOG-0001", "date": "2027-01-05", "taskId": "PM-M-01", "cadence": "Monthly", "result": "Pass", "performedBy": "ABI", "minutes": 75, "evidence": "", "followUpIssue": "", "notes": "", "createdAt": "...", "updatedAt": "..." }],
    "checks": { "2027-01-05": { "QC-01": { "done": true, "by": "ABI", "at": "..." } } },
    "notes": { "2027-01-05": "Shift handover note" }
  }
  ```
- **Durability:** state is written atomically (temp file + rename) on every change. An unreadable `state.json` is moved aside to `state.json.corrupt-<timestamp>` and the app starts fresh instead of crashing. If `data/settings.json` exists in `injection-molding-iot/`, the dashboard is unaffected — they are separate apps and folders.
- **Backups:** `maintenance-dashboard/data/` is gitignored **and** excluded from tracked-file hygiene; back it up like host configuration (weekly backup + encrypted vault) and include it in restore tests. It is not part of the maintenance pack CSV/workbook.

### Dates, time zone and placeholders

Dates are plant **local** calendar dates (`today` defaults to the server's local date; pages send explicit `YYYY-MM-DD` dates). The calendar year shown is `meta.planYear` from `plan-data.mjs` (2027). Roles/contacts remain the pack's `TBD` placeholders until filled in `plan-data.mjs`; the dashboard shows them as-is.

---

## 4. API

All endpoints return JSON unless noted. Mutating endpoints expect `Content-Type: application/json` and reject bodies over 16 KB.

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | `{ ok, app, version, planYear, tasks, quickChecks, windowsPerYear, uptimeSec }` |
| `GET` | `/api/plan` | Full plan payload (`plan`) used by all pages |
| `GET` | `/api/calendar?year=2027` | `{ year, count, events }`; year 2024–2100, defaults to plan year |
| `GET` | `/api/calendar.csv?year=2027` | Download `CALENDAR_<year>.csv` (UTF-8 BOM, CRLF) |
| `GET` | `/api/calendar.ics?year=2027` | Download `maintenance-<year>.ics` (floating local time, 15-min reminder) |
| `GET` | `/api/day?date=YYYY-MM-DD` | Daily tasks with entries, quick-check day, day log |
| `GET` | `/api/checks?date=YYYY-MM-DD&days=14` | `{ day, history }` for the quick card (days 1–60) |
| `POST` | `/api/checks` | `{ date, itemId: "QC-01".."QC-06", done: boolean, by? }` → `{ day, history }` |
| `POST` | `/api/checks/note` | `{ date, notes }` (max 1000 chars; empty clears) → `{ day, history }` |
| `GET` | `/api/log` | `{ entries }` newest first (by date, then update time) |
| `POST` | `/api/log` | `{ date, taskId, result?, minutes?, performedBy?, evidence?, followUpIssue?, notes? }` → `201` when created, `200` when updated; returns `{ entry, created, day }` |
| `DELETE` | `/api/log/:id` | Remove an entry → `{ ok, deleted, date, day }` |
| `GET` | `/api/overview?date=YYYY-MM-DD` | Aggregated KPIs for the Overall Dashboard |

Unknown `/api/*` routes return `404` JSON `{ "error": "Not found" }`. Validation failures return `400` (or `413` for oversized bodies) with `{ "error": "..." }`.

Example:

```powershell
$body = @{ date = '2027-01-05'; taskId = 'PM-M-01'; result = 'Pass'; performedBy = 'ABI'; minutes = 75 } | ConvertTo-Json
Invoke-RestMethod -Method Post -Uri http://127.0.0.1:3200/api/log -ContentType 'application/json' -Body $body
```

---

## 5. Security and operating limits

- **No authentication or user accounts** — same constraint as IMM-01 and OEE. Default bind is `127.0.0.1`; use a TLS + SSO reverse proxy if broader access is approved. Do not port-forward.
- **No client-side HTML injection:** the browser app builds DOM nodes with `textContent`; all plan/state text is treated as data.
- **Headers:** `Content-Security-Policy` (no inline scripts; only the landing page's inline `<style>` is allowed), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`.
- **Input validation:** strict dates, known task/check IDs, allowed results, bounded text lengths and minutes; one process writes the state file synchronously.
- **Visibility and record-keeping only:** this is not a safety system, CMMS or certified maintenance record. Keep the machine HMI/E-stop independent; use the pack's manual log/workbook where formal sign-off is required.
- **Not a scheduler:** daily checks are routine on operating days and are not calendar events; the calendar shows dated weekly–annual windows only.

---

## 6. Files

```text
maintenance-dashboard/
├─ server.js                 zero-dependency HTTP server, routes, API, static files
├─ package.json              type: module; start / dev / test scripts (no dependencies)
├─ src/
│  ├─ plan.js                read-only view of maintenance/data/plan-data.mjs
│  ├─ calendar.js            window generation + CSV/ICS (parity-tested with pack)
│  ├─ store.js               validation, state.json persistence, day/check/history queries
│  └─ overview.js            KPI aggregation for the Overall Dashboard
├─ public/
│  ├─ index.html             landing page (module selector, real links)
│  ├─ daily-maintenance.html / daily-checking.html
│  ├─ preventive-maintenance.html / overall-dashboard.html
│  ├─ styles.css             shared module styles (teal palette from the landing page)
│  └─ app.js                 shared browser logic (vanilla JS, DOM built safely)
├─ test/
│  ├─ plan.test.js           plan totals vs pack baseline
│  ├─ calendar.test.js       71 windows, key dates, byte-for-byte CSV/ICS parity
│  ├─ store.test.js          validation, upsert, checks, notes, history, corrupt state
│  └─ server.test.js         routes, APIs, security headers, overview scenarios
├─ data/                     runtime only — state.json created on first change (gitignored)
└─ README.md                 this file
```

Related: [`maintenance/README.md`](../maintenance/README.md) (pack index), `maintenance/scripts/preventive-check.mjs --app dash` (syntax, 30 tests, HTTP smoke), `.github/workflows/ci.yml` (`dashboard` job on Node 24 and 26).
