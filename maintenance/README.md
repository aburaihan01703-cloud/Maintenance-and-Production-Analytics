# Maintenance Pack — Start Here

This folder is the complete maintenance system for the two dashboards in this repository. It answers: **what do we maintain, how often, who does it, how long it takes, what breaks it, how do we restore it, and how do we prove it was done.**

**Baseline:** v1.0, 2026-12-26 · **Plan year:** 2027 · **Scope:** both apps, GitHub repo/CI/security, plant host, backups, network, docs and governance.

---

## 1. Use this pack in five steps

| Step | Open | What you get |
| --- | --- | --- |
| 1. Understand the plan | [`MAINTENANCE_PLAN.md`](MAINTENANCE_PLAN.md) | Exec summary, scope, current-state baseline, 15-asset register, 11-package WBS, 29-task schedule, RACI, SLA, patch policy, KPIs, 12 risks, budget basis, 30/60/90-day roadmap |
| 2. Put dates on the calendar | [`maintenance-2027.ics`](maintenance-2027.ics) (import to Outlook/Google Calendar) or [`CALENDAR_2027.csv`](CALENDAR_2027.csv) | 71 dated windows in local plant time (weekly, monthly, quarterly, semiannual, annual) |
| 3. Work the tasks | [`GitHub-Web-Maintenance-Workbook-2027.xlsx`](GitHub-Web-Maintenance-Workbook-2027.xlsx) or [`PREVENTIVE_SCHEDULE.csv`](PREVENTIVE_SCHEDULE.csv) | 13-sheet workbook (dashboard, registers, schedule, calendar, maintenance log, RACI, SLA, risk, KPI, quick card) / 29 tasks with procedures, acceptance criteria, owner, effort, evidence |
| 4. Respond when something breaks | [`BREAKDOWN_RUNBOOK.md`](BREAKDOWN_RUNBOOK.md) | First 15 minutes, severity lookup, 11 scenario playbooks (PLC offline, wrong data, WebSocket/port, OEE failures, CI, host, GitHub, security, config, rollback, data integrity), PIR process |
| 5. Protect and recover | [`BACKUP_RECOVERY_SECURITY.md`](BACKUP_RECOVERY_SECURITY.md) + [`GITHUB_SETUP.md`](GITHUB_SETUP.md) | 3-2-1 backup matrix, RPO/RTO, restore/rebuild procedures, security checklists, GitHub setup from this non-Git folder to a protected repo with CI |

**One-command health check** (tests, OEE docs drift, IMM audit/simulator smoke, repo hygiene):

```powershell
node maintenance/scripts/preventive-check.mjs
```

On this PC, use `npm.cmd` instead of `npm` if PowerShell blocks `npm.ps1`. The check exits `0` on pass, `1` on failure; `--help` lists options (`--app imm|oee|pack`, `--skip-audit`, `--verbose`, `IMM_URL`/`OEE_URL` for live checks).

---

## 2. File map

| File | Type | Purpose |
| --- | --- | --- |
| `MAINTENANCE_PLAN.md` | Manual text | The plan — breakdown, preventive program, governance, SLAs, security, patching, backups, risks, KPIs, budget, roadmap |
| `BREAKDOWN_RUNBOOK.md` | Manual text | Incident response, first 15 minutes, scenario playbooks B1–B11, verification, rollback, PIR |
| `BACKUP_RECOVERY_SECURITY.md` | Manual text | Backup matrix/3-2-1, RPO/RTO, backup and restore commands, security controls, access review, incident/disposal |
| `GITHUB_SETUP.md` | Manual text | Step-by-step repo creation, push, labels, security features, branch protection, host services, monitoring, backup automation |
| `PREVENTIVE_SCHEDULE.csv` | **Generated** | 29 tasks: ID, cadence, scope, task, procedure + acceptance, lead, minutes, occurrences, annual hours, evidence, change control |
| `CALENDAR_2027.csv` | **Generated** | 71 dated maintenance windows for 2027 |
| `maintenance-2027.ics` | **Generated** | Same 71 windows as an importable calendar with 15-minute reminders; local/floating time |
| `GitHub-Web-Maintenance-Workbook-2027.xlsx` | **Generated** | Formatted 13-sheet workbook: Cover, Dashboard, Asset Register, WBS, Preventive Schedule, Calendar 2027, Maintenance Log (200 blank rows with dropdowns), RACI, SLA & Patch, Risk Register, KPI Targets, Roles & Labels, Daily Quick Card |
| `github-labels.csv` | Manual | Labels to create in GitHub (matches `plan-data.mjs` and issue forms) |
| `data/plan-data.mjs` | **Source of truth** | Tasks, cadences/windows, assets, WBS, roles, RACI, SLA, patch SLA, risks, KPIs, labels, quick card |
| `scripts/build-calendar.mjs` | Tool | Validates data; regenerates schedule CSV, calendar CSV and ICS for a given year |
| `scripts/build-workbook.mjs` | Tool | Rebuilds the XLSX from `plan-data.mjs` + calendar CSV; requires ExcelJS (not a project dependency) |
| `scripts/preventive-check.mjs` | Tool | Local/CI checks using Node built-ins only |
| `templates/MAINTENANCE_LOG.csv` | Template | Blank log (Log_ID, Date, Task_ID, Cadence, Performed_By, Result, Minutes, Evidence_Link, Follow_up_Issue, Notes) |
| `templates/MONTHLY_REPORT.md` | Template | Monthly KPI/PM/incident/security/backup report |
| `templates/POST_INCIDENT_REVIEW.md` | Template | Blameless PIR for SEV1 (≤5 business days) / SEV2 (≤10) |
| `templates/CHANGE_REQUEST.md` | Template | Planned change record with test, rollback, OT/security checklist |
| `templates/ACCESS_REVIEW.md` | Template | Quarterly access review sign-off (PM-Q-02) |

**Related repo files:** root `README.md`, `CHANGELOG.md`, `CONTRIBUTING.md`, `SECURITY.md`, `.gitignore`; `.github/workflows/ci.yml`, `.github/dependabot.yml`, `.github/ISSUE_TEMPLATE/*.yml`, `.github/pull_request_template.md`, `.github/CODEOWNERS`.

**Web front-end:** [`maintenance-dashboard/`](../maintenance-dashboard/README.md) (port 3200, zero npm dependencies) renders this pack — Daily Maintenance, Daily Checking, Preventive Maintenance (schedule + calendar + logging) and an Overall Dashboard. It reads `data/plan-data.mjs` directly and stores runtime records in gitignored `maintenance-dashboard/data/state.json`; it never edits the pack's source or generated artifacts.

---

## 3. What is manual vs generated

```
maintenance/data/plan-data.mjs
        │
        ├─ node maintenance/scripts/build-calendar.mjs [year]
        │     ├─ PREVENTIVE_SCHEDULE.csv
        │     ├─ CALENDAR_<year>.csv
        │     └─ maintenance-<year>.ics
        │
        └─ node maintenance/scripts/build-workbook.mjs   (needs ExcelJS)
              └─ GitHub-Web-Maintenance-Workbook-<year>.xlsx
```

- **Edit once:** change tasks/cadences/contacts in `plan-data.mjs`, then regenerate. Narrative sections in the Markdown docs are manual — update them in the same PR when scope/procedures/roles change.
- **Rebuild workbook:** `npm.cmd install --no-save exceljs` once in the repo root (or set `EXCELJS_PATH` to an existing `exceljs` folder), then `node maintenance/scripts/build-workbook.mjs`. Do not add ExcelJS as a runtime dependency of either app.
- **Next year's calendar:** `node maintenance/scripts/build-calendar.mjs 2028`; review the 2028 dates with plant operations, then import the new ICS.
- **If roles/contacts are filled in `plan-data.mjs`**, rebuild calendar/workbook and update the plan's role table if needed; the plan's 2027 calendar appendix stays 2027 unless the year changes.

---

## 4. Baseline numbers (must match generated artifacts)

| Cadence | Tasks | Minutes/cycle | Occ/yr | Annual hours | 2027 window (local time) |
| --- | ---: | ---: | ---: | ---: | --- |
| Daily | 3 | 10 | 250 | 41.7 | Routine on operating days (not a calendar block) |
| Weekly | 4 | 50 | 52 | 43.3 | Mondays 08:00–09:00 |
| Monthly | 7 | 220 | 12 | 44.0 | First Tuesday 10:00–13:00 |
| Quarterly | 7 | 435 | 4 | 29.0 | Second Tuesday of Jan/Apr/Jul/Oct 09:00–17:00 |
| Semiannual | 3 | 420 | 2 | 14.0 | Second Wednesday of Feb/Aug 09:00–16:00 |
| Annual | 5 | 780 | 1 | 13.0 | Mon–Wed of second full week of Dec 09:00–14:00 |
| **Total** | **29** | — | — | **185.0** | **71 calendar events** (52 + 12 + 4 + 2 + 1) |

Average: 15.4 h/month, 3.6 h/week. Excludes corrective incidents, major upgrades and optional external testing. 2027 key dates: monthly Jan 5, Feb 2, Mar 2, Apr 6, May 4, Jun 1, Jul 6, Aug 3, Sep 7, Oct 5, Nov 2, Dec 7; quarterly Jan 12, Apr 13, Jul 13, Oct 12; semiannual Feb 10, Aug 11; annual Dec 13–15.

---

## 5. Placeholders to fill before go-live

- [ ] Role names/emails/phones in `plan-data.mjs` (`roles`, `meta.defaultAssignee`), then regenerate and update `MAINTENANCE_PLAN.md` §7 if needed.
- [ ] Escalation contacts in `BREAKDOWN_RUNBOOK.md` §1.
- [ ] `@YOUR_GITHUB_USERNAME` in `.github/CODEOWNERS`.
- [ ] `<SECURITY_CONTACT_EMAIL>` in `SECURITY.md`.
- [ ] Asset owners/backup destinations/vault paths in your private records (keep secrets out of Git).
- [ ] Host service names/paths in `BACKUP_RECOVERY_SECURITY.md` and `GITHUB_SETUP.md` when known.
- [ ] System Owner approval and baseline date in `MAINTENANCE_PLAN.md` Appendix D.

---

## 6. Assumptions and cautions

- **One repo** at workspace root holding both apps. **Runtime is on a plant host**, not GitHub Pages. Git is not initialized and Git/GitHub CLI are not installed on this PC at baseline → follow `GITHUB_SETUP.md`.
- **No app authentication.** Keep both dashboards on `127.0.0.1`/trusted OT LAN behind host firewall; use a TLS + SSO reverse proxy if broader access is required; never expose to the internet.
- **OEE monitor is simulator/training only** until a real PLC integration is validated and signed off. IMM-01 is read-only toward the S7-1200.
- **Not safety systems.** Operators use the machine HMI/local panel whenever dashboard data is missing or doubtful.
- **Windows PowerShell:** `npm.ps1` may be blocked; use `npm.cmd`. Node-based scripts run fine with `node`.
- **Node support policy:** CI tests Node 24 and 26; manifests still say `>=18`. Align the engine floor to `>=24` in the first monthly patch (PM-M-01) after confirming no host needs Node 22.

---

## 7. Baseline verification (2026-12-26, Node v26.15.1)

- `node maintenance/scripts/preventive-check.mjs --app all`: OEE 17/17 tests pass, generated docs match source, docs/HTTP smoke pass; IMM syntax, audit (0 vulnerabilities), health, 33-tag map, snapshot, history, pages and WebSocket init pass; Maintenance Analytics Dashboard syntax, 30/30 tests, pages/API smoke and state round-trip pass; secret-pattern scan pass. Tracked-file hygiene is skipped until Git is initialized.
- No Git repository exists yet; Git and GitHub CLI are not installed, and Excel/LibreOffice/Python are not installed on this PC (the workbook is still generated via a temporary ExcelJS install).
- Git/CI/security settings, host auto-start, monitoring, 3-2-1 backup and role placeholders remain **owner actions** listed in `GITHUB_SETUP.md` and Section 20 of the plan.
