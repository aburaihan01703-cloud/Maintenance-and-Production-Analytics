# GitHub Web Maintenance Plan
## IMM-01 Injection Molding IoT Dashboard & S7-1200 OEE Monitor

| Document control | |
| --- | --- |
| **Document** | GitHub Web Maintenance Plan — breakdown, preventive schedule and supporting procedures |
| **Version** | 1.0 (baseline 2026-12-26) |
| **Plan year** | 2027 (schedule repeats; dates are regenerated each year) |
| **System Owner** | **TBD — fill in name, email, phone** |
| **Primary maintainer** | **TBD — Web Maintainer (WM)**; name a backup maintainer before go-live |
| **Approver** | **TBD — System Owner** (sign-off sheet in Appendix D) |
| **Review cycle** | Monthly KPI review; quarterly service review (PM-Q-07); full annual review (PM-A-01) |
| **Single source of truth** | `maintenance/data/plan-data.mjs` → generates `PREVENTIVE_SCHEDULE.csv`, `CALENDAR_2027.csv`, `maintenance-2027.ics`, `GitHub-Web-Maintenance-Workbook-2027.xlsx` |
| **Related documents** | `BREAKDOWN_RUNBOOK.md`, `BACKUP_RECOVERY_SECURITY.md`, `GITHUB_SETUP.md`, `README.md`, app READMEs, `SECURITY.md`, `CONTRIBUTING.md` |

> **How to read this plan.** Sections 1–5 explain what is maintained and why. Section 6 and `PREVENTIVE_SCHEDULE.csv`/the workbook hold the full 29-task schedule with procedures and acceptance criteria. Sections 7–13 cover roles, SLAs, breakdown response, security, patching, release, monitoring and backups. Sections 14–20 cover risks, KPIs, budget, roadmap and plan maintenance. Appendix A is the command reference; Appendix B lists the 2027 windows; Appendix D is the sign-off sheet.

---

## 1. Executive summary

This plan maintains two Node.js web dashboards and the GitHub repository that holds them:

- **IMM-01 Injection Molding IoT Dashboard** — real-time web HMI that reads S7-1200 DB1 `MachineData` (33 tags, read-only, S7comm TCP 102) or runs a built-in simulator. It has a small amount of runtime configuration (`data/settings.json`, `.env`) and in-memory history/alarms.
- **S7-1200 OEE Monitor** — 50-network ladder reference, scan-faithful simulator, 17 automated tests, generated ladder book and live OEE monitor (zero npm dependencies, in-memory state). **It is a simulator/training HMI, not a production OEE data source**, until a real PLC integration is built, tested and approved.

GitHub is used for source control, pull requests, CI, issue tracking, security alerts and release tags. **The apps themselves run on a plant PC/server or approved cloud host — not on GitHub Pages.** Both apps currently have no login, so network placement and firewall rules are the primary security control.

**The maintenance pack at a glance**

| Item | Baseline |
| --- | --- |
| Preventive tasks | **29** (3 daily, 4 weekly, 7 monthly, 7 quarterly, 3 semiannual, 5 annual) |
| Planned effort | **185 person-hours/year** ≈ 15.4 h/month ≈ 3.6 h/week (excludes corrective incidents, major upgrades and optional external testing; basis: 250 operating days, 52 weeks, 12 months, 4 quarters) |
| Dated 2027 windows | **71** events: 52 weekly, 12 monthly, 4 quarterly, 2 semiannual, 1 multi-day annual → `CALENDAR_2027.csv` / `maintenance-2027.ics` |
| Work packages | **11** (preventive, breakdown, security, patching, monitoring, backup/DR, release, docs, CI, assets, governance) |
| Assets registered | **15** components with criticality, owner, backup and checks |
| Risks registered | **12** with likelihood, impact, rating, controls and owner |
| KPIs | **10** with proposed targets and data sources |
| One-command check | `node maintenance/scripts/preventive-check.mjs` (tests, docs drift, audit, simulator/API/WebSocket smoke, hygiene) |
| CI | GitHub Actions: OEE tests + generated-doc drift guard, IMM install/audit/smoke, maintenance-pack hygiene; Node 24 and 26; weekly schedule |
| Format artifacts | `PREVENTIVE_SCHEDULE.csv`, `CALENDAR_2027.csv`, `maintenance-2027.ics`, `GitHub-Web-Maintenance-Workbook-2027.xlsx` (13 sheets) |

**Decisions the System Owner must confirm before relying on this plan**

1. **Production status:** Is IMM-01 officially used for production visibility? Is the OEE monitor officially demo/training only? This sets incident severity and whether SEV1 is 24/7.
2. **Access model:** Keep both dashboards on localhost/trusted OT LAN with host firewall rules, or put a TLS + SSO reverse proxy in front? Never expose either app directly to the internet.
3. **People and contacts:** Fill every `TBD` in roles, asset owners, escalation list and `SECURITY.md`; name a backup maintainer and at least two GitHub organization owners.
4. **Backup destinations and vault:** Choose the encrypted vault, offline copy and offsite/cloud copy (3-2-1) and test access to keys/recovery codes.
5. **Targets:** Approve or adjust the proposed SLA, patch SLAs and KPIs after the first 30-day baseline.

---

## 2. Scope, assumptions and boundaries

### 2.1 In scope

- Both web apps in this workspace and their source code, tests, generated documentation, package lockfile and configuration templates.
- GitHub organization/repository administration: branch rules, PR/CI workflow, Dependabot, secret scanning/CodeQL (where available), releases, issue forms and labels.
- The plant host/VM: OS and Node.js patching, service auto-start, log rotation, disk/memory/CPU capacity, UPS/spares.
- Network exposure: bind addresses, host firewall, reverse proxy/TLS/SSO if remote access is approved, PLC path TCP 102.
- Backups, restore tests, disaster-recovery drills, secrets/key handling and continuity (manual fallback to the machine HMI/local panel).
- Preventive maintenance, corrective/breakdown response, post-incident reviews, documentation, cross-training, risk and budget review.

### 2.2 Out of scope

- Machine repair or mechanical/electrical maintenance of the injection molding machine.
- PLC program changes, TIA Portal project edits, safety-circuit design or PLC firmware updates — owned by the OT/PLC Engineer under OT change control. This plan covers only verification and coordination.
- Using either dashboard as a safety function or as a certified OEE system. **They are not safety systems.**
- Third-party SaaS products not listed here; any new dependency or cloud service enters through the change process.

### 2.3 Planning assumptions

| Assumption | Baseline used in this plan |
| --- | --- |
| Repository layout | One Git repository at the workspace root containing both app folders, `maintenance/` and `.github/`. If you split into two repositories, copy `.github/` and the relevant maintenance files into each. |
| Runtime location | Plant PC/VM on the OT LAN or approved cloud host; GitHub hosts only source, CI and records. |
| Host OS | Windows is assumed for command examples (PowerShell, `npm.cmd` fallback); scripts are Node-based and work on Windows/Linux. |
| Time zone | All windows use **local plant time**; no UTC conversion is embedded in the ICS. |
| Operating days | 250 operating days/year for daily checks; 52 Mondays, 12 first Tuesdays, 4 second Tuesdays, 2 second Wednesdays and 1 annual week as defined in Section 6. |
| Supported Node.js | Node.js **24 LTS and 26** in CI. Package manifests still say `>=18`; raise the floor to `>=24` in the first monthly patch after confirming no plant PC still needs Node 22 (Node 18/20 are already EOL). |
| GitHub plan | Public or private repo per company policy. Actions minutes, CodeQL and secret-scanning availability depend on plan/visibility — confirm current GitHub terms. |
| Holidays | Holiday calendars differ by site; if a window falls on a plant holiday or shutdown, move it to the next working day within the same cadence and note it in the log. |

### 2.4 Safety, OT and data boundaries

- If dashboard data is unavailable, stale or doubtful, **operators must use the machine HMI/local panel** and report the issue. Never delay a production or safety decision because a browser dashboard is down.
- IMM-01 is read-only toward the PLC by design (no write methods in `src/plcClient.js`). PLC PUT/GET access is itself unauthenticated; restrict TCP 102 to the dashboard host and OT-approved tools.
- The OEE monitor's POST endpoints only change its in-memory simulator. Do not connect it to a real PLC without a separate design, risk assessment, authentication and validation.
- No real production data is persisted by either app beyond `data/settings.json` (connection settings) and simulator memory; backups still protect configuration, source and secrets.

---

## 3. Current-state baseline (2026-12-26)

### 3.1 Application inventory

| Aspect | IMM-01 (`injection-molding-iot/`) | OEE monitor (`s7-1200-oee/`) |
| --- | --- | --- |
| Purpose | Live HMI for one injection molding machine | Ladder reference, simulator, training/demo OEE monitor |
| Runtime | Node.js, Express 5, `ws`, `dotenv`, `nodes7`; CommonJS | Node.js built-ins only; zero npm dependencies |
| Default bind / port | `127.0.0.1:3000` | `127.0.0.1:3100` |
| Data source | Built-in simulator (default) or real S7-1200 DB1 `MachineData` over S7comm (TCP 102, rack 0, slot 1), read-only, 33 tags | Internal 50-network OEE simulator (preloaded 42-minute demo shift, auto-cycle) |
| Persistence | `data/settings.json` (UI connection settings; overrides `.env`); 15-min rolling history, alarms and KPIs are in memory | None; simulator state/events in memory; generated docs in `docs/` and `plc/` |
| Health endpoint | `GET /api/health` → `ok`, `mode`, `connected`, `pollMs`, `uptimeSec` | `GET /api/health` → `ok`, `mode`, `tickMs`, `uptimeSec` |
| Other APIs | `/api/tags` (33 tags), `/api/snapshot`, `/api/history`, `/api/settings` (GET/POST), WebSocket `/ws` | `/api/state`, `/api/input`, `/api/pulse`, `/api/sim/auto-cycle`, `/api/sim/fresh-shift` |
| Pages | `/`, `/ladder.html` | `/`, `/ladder.html`, `/docs/OEE_LADDER.md` |
| Tests | No automated unit tests in repo; pack provides syntax check + simulator/API/WebSocket smoke | 17 tests (`node --test sim/oee-core.test.js sim/runtime.test.js`), including 12,000-scan randomized invariants; deterministic docs generator |
| Authentication | **None** (including settings POST) | **None** (simulator POST endpoints are open) |
| PLC connection behavior | Retries every 2.5 s; header pill shows `PLC ONLINE`, `PLC OFFLINE` or `SIMULATION`; settings validation limits: port 1–65535, rack 0–7, slot 0–31, poll 200–10000 ms | Not applicable (simulator only) |

### 3.2 Baseline audit results

| Check | Result | Evidence / note |
| --- | --- | --- |
| OEE automated tests | **Pass 17/17** | Node.js v26.15.1, `npm.cmd test` |
| OEE docs regeneration | **Pass — no diff** | `npm.cmd run docs` reproduced `docs/OEE_LADDER.md`, `docs/ladder.html`, `plc/OEE_Data_Tags.csv`, `plc/IO_List.csv` byte-for-byte |
| IMM dependency audit | **Pass — 0 vulnerabilities** | `npm.cmd audit --omit=dev --json`: 0 critical/high/moderate/low |
| IMM simulator smoke | **Pass** | Health, 33-tag map, snapshot, history, pages, 404 JSON, WebSocket init |
| Git / GitHub state | **Not initialized** | No `.git` directory; Git and GitHub CLI are not installed on this PC. `.github/` files are ready; follow `GITHUB_SETUP.md`. |
| Role names and contacts | **Gap** | Placeholders in `plan-data.mjs`, asset register, runbook, `CODEOWNERS` and `SECURITY.md` |
| CI, Dependabot, issue forms | **Added by this pack** | `.github/workflows/ci.yml`, `dependabot.yml`, issue forms, PR template |
| Monitoring and backup automation | **Gap — owner action** | Configure uptime alerts, backup job and vault per Sections 12–14 and `BACKUP_RECOVERY_SECURITY.md` |
| Authentication / network hardening | **Gap — accepted risk if kept on trusted LAN** | No app login; keep localhost/OT VLAN; use TLS + SSO proxy if wider access is required |

---

## 4. System breakdown and asset register

### 4.1 Criticality scale

| Rating | Meaning for maintenance priority |
| --- | --- |
| **High** | Loss or corruption stops production visibility, creates a security exposure, or breaks recovery. Address first; monthly/quarterly checks are mandatory. |
| **Medium** | Degrades support, demo/training or documentation quality; can wait for the next planned window. |
| **Low** | Cosmetic or low operational impact; handle in backlog. |

### 4.2 Asset register

| ID | Asset / component | Criticality | Owner | Backup / recovery | Verification |
| --- | --- | --- | --- | --- | --- |
| AST-01 | GitHub org + repository (source, issues, PRs, Releases, Actions) | High | GA / WM | Local bare mirror + encrypted offsite archive (weekly); GitHub primary | Monthly repo hygiene; quarterly access review; CI on every PR |
| AST-02 | GitHub Actions CI workflow + docs-drift guard | Medium | WM | In repo + mirror | Weekly triage; monthly settings check |
| AST-03 | Dependabot, secret scanning, CodeQL, advisories | High | GA / IS | Configuration documented in `GITHUB_SETUP.md` | Daily alerts; weekly triage; quarterly review |
| AST-04 | IMM-01 web app (Node.js, Express, ws, dotenv, nodes7; port 3000) | High (if used for production visibility) | WM | Source in Git + mirror; `npm ci` rebuild | Daily health; weekly smoke; monthly patch; CI |
| AST-05 | IMM-01 runtime config (`data/settings.json`, `.env`, env defaults) | High | WM | Encrypted vault; backup on change and daily; monthly restore test | Config restore test; hygiene check |
| AST-06 | IMM-01 in-memory state (15-min history, alarms, KPIs) | Medium | WM | Not persisted — lost on restart by design; no backup | Document expectation; smoke checks |
| AST-07 | IMM-01 PLC link: S7-1200 DB1 `MachineData`, 33 tags, TCP 102, rack 0/slot 1, read-only | High | OE / WM | PLC/TIA project backed up by OT separately; tag map in Git | Monthly interface/tag verification; OT change control |
| AST-08 | OEE monitor + 50-network simulator (zero deps; port 3100) | Medium (demo/training) | WM | Source in Git + mirror | Daily health; weekly smoke; 17 tests + docs build monthly and in CI |
| AST-09 | OEE generated artifacts (`docs/OEE_LADDER.md`, `docs/ladder.html`, `plc/*.csv`) | Medium | WM | Regenerated from source; tracked in Git | CI drift guard; monthly `npm run build` |
| AST-10 | Host PC/VM, OS, Node.js runtime, service auto-start | High | IS / WM | Build notes + config backup; optional host image; annual rebuild | Weekly capacity; monthly OS/Node patches; annual DR rebuild |
| AST-11 | Network path, firewall, reverse proxy/TLS/SSO (if approved) | High | IS / OE | Firewall/proxy config exports in vault | Quarterly exposure test; access review |
| AST-12 | Backups and secrets vault (mirror, config, `.env`, keys, recovery codes) | High | WM / IS | 3-2-1 locations; keys escrowed separately | Weekly verify; monthly config restore; quarterly DR drill |
| AST-13 | Monitoring, logs, maintenance records | Medium | WM | Monthly reports archived; log rotation per retention | Daily alerts; monthly KPI review |
| AST-14 | UPS, spare hardware, network spares | Medium | IS / SO | Spare PC/disk image; UPS battery | Annual health check/renewals; used in DR rebuild |
| AST-15 | Accounts, documentation, training | Medium | SO / WM | Recovery codes in vault; at least two GitHub org owners | Quarterly access review; semiannual training refresh |

> The same register is in the **Asset Register** sheet of the workbook and in `plan-data.mjs` (`assets`).

### 4.3 Data and configuration map

| Data | Where it lives | Persisted? | Backup? | Notes |
| --- | --- | --- | --- | --- |
| Source code, workflows, docs, tests | Git repository + GitHub + mirror | Yes | Yes (GitHub + mirror) | Never store secrets here |
| IMM PLC connection settings | Host `injection-molding-iot/data/settings.json` (gitignored) | Yes | Daily/on-change to vault | Overrides `.env`; delete file to fall back to `.env` |
| IMM environment defaults | Host `.env` or process env (gitignored) | Yes | Vault | `PORT`, `HOST`, `PLC_MODE`, `PLC_IP`, `PLC_PORT`, `PLC_RACK`, `PLC_SLOT`, `POLL_MS` |
| IMM history/alarms/KPIs | Node.js process memory | No (15-min window) | No | Lost on restart/reconnect; acceptable for visibility |
| OEE simulator state/events | Node.js process memory | No | No | Demo/training data only |
| OEE generated ladder book/CSVs | Repo `docs/`, `plc/` | Yes | Repo + mirror | Regenerate with `npm --prefix s7-1200-oee run docs` or `cd s7-1200-oee; npm.cmd run docs` |
| Maintenance records | `maintenance/templates/MAINTENANCE_LOG.csv` (or workbook log) + GitHub Issues | Yes | Monthly archive | Keep evidence links, not secrets |

### 4.4 Maintenance breakdown by system area

| System area (assets) | Preventive tasks | Breakdown runbook scenarios | Primary owner |
| --- | --- | --- | --- |
| GitHub repo, CI, security & releases (AST-01–03, AST-12) | PM-D-03, W-01, W-03, M-01, M-05, M-07, Q-02, Q-03, Q-05, S-01 | B5 (CI/alerts), B7 (outage/lockout), B8 (security), B10 (rollback) | GA / WM / IS |
| IMM-01 app, config & PLC link (AST-04–07) | PM-D-01, D-02, W-02, M-01, M-02, M-04, M-07, Q-01, Q-04, Q-05 | B1 (PLC offline), B2/B11 (wrong/stale/demo data), B3 (UI/API/WS), B9 (config), B10 (rollback) | WM / OE |
| OEE monitor & generated docs (AST-08–09) | PM-D-01, D-02, W-02, M-01, M-06, M-07, Q-01, Q-03, Q-04, Q-05 | B4 (tests/docs/page), B3 (UI/API), B10 (rollback) | WM |
| Host, OS, Node.js, network/proxy (AST-10–11, AST-14) | PM-W-04, M-01, Q-02, Q-04, Q-06, A-02, A-03, A-04 | B3 (port/service), B6 (disk/memory/OS), B8 (exposure/compromise) | IS / WM |
| Backups, vault & continuity (AST-12–15) | PM-W-03, M-02, Q-01, Q-02, S-02, A-02, A-05 | B7 (repo loss), B8 (secret leak), B9 (config restore), B10 (rollback) | WM / IS / SO |
| Governance, KPIs & documentation (AST-13, AST-15) | PM-M-03, Q-07, S-03, A-01, A-04, A-05 | Incident closure, PIR, monthly/quarterly reporting | SO / WM |

---

## 5. Work breakdown structure (WBS)

| WBS | Work package | Scope / included work | Linked tasks | Lead | Output / evidence |
| --- | --- | --- | --- | --- | --- |
| WP-01 | Governance and repository administration | Plan, asset register, RACI, labels, issue/PR flow, release tags, access governance, management reporting | PM-M-03, M-05, Q-02, Q-07, A-01, A-04 | SO / GA | Approved plan; signed access reviews; quarterly minutes |
| WP-02 | Preventive maintenance execution | Run daily/weekly/monthly/quarterly/semiannual/annual checks; record results; raise follow-ups | All `PM-*` tasks | WM (OP/OE support) | Maintenance log; monthly report; drill reports |
| WP-03 | Breakdown and incident response | Triage, contain, restore, close incidents; post-incident reviews; track MTTR and repeat failures | Event-driven — `BREAKDOWN_RUNBOOK.md` | WM / OE / IS | Incident tickets; PIR records; SLA metrics |
| WP-04 | Security and access management | MFA, least privilege, branch rules, Dependabot/secret scanning/CodeQL, secret rotation, exposure, proxy/TLS/SSO, vulnerability SLAs | PM-D-03, W-01, M-05, Q-02, Q-06, A-03 | IS / GA | Security checklist; vulnerability register; access matrix |
| WP-05 | Patching and lifecycle management | Patch Node.js, npm deps, OS, Actions, browsers; track TIA/PLC firmware and EOL dates | PM-M-01, Q-03, S-01, A-04 | WM / OE | Release tags; audit results; lifecycle register |
| WP-06 | Monitoring, performance and capacity | Health checks, alert routing, log rotation, baselines, trend reviews, disk/CPU/memory headroom | PM-D-01, D-02, W-04, Q-04 | WM | Uptime reports; thresholds; alert records |
| WP-07 | Backup, disaster recovery and continuity | 3-2-1 backups, repo mirror, encrypted config vault, restore tests, DR drills, manual fallback | PM-W-03, M-02, Q-01, A-02, S-02 | WM / IS | Backup logs; restore test records; DR reports |
| WP-08 | Release and change management | PR + CI gate, version tags, changelog, windows, UAT, staged rollout one app at a time, rollback rehearsal, OT MOC | PM-M-01, Q-05, event-driven changes | WM / SO | Merged PRs; release notes; change records; rollback evidence |
| WP-09 | Documentation and knowledge management | READMEs, ladder docs, runbooks, screenshots, onboarding, contacts, cross-training | PM-M-06, S-03, A-05 | WM / OE | Docs commits; training records; archive index |
| WP-10 | CI/CD and test automation | Workflow, test matrix, docs-drift guard, IMM syntax/audit/smoke, hygiene checks, flaky-test triage | PM-W-01, W-02, M-06, Q-03 | WM | Green CI runs; automation backlog |
| WP-11 | Asset lifecycle, budget and improvement | Asset register, renewals, hardware/UPS/warranty, effort vs budget, improvement roadmap, management review | PM-A-01, A-04, Q-07, S-01 | SO | Annual budget; renewals register; improvement roadmap |

### 5.1 Effort summary

| Cadence | Tasks | Minutes per cycle | Occurrences/year | Annual hours | Notes |
| --- | ---: | ---: | ---: | ---: | --- |
| Daily | 3 | 10 | 250 operating days | 41.7 | Routine; not calendar blocks. Can drop by ~25 h/year if automated health/alerts replace manual checks (still review exceptions daily). |
| Weekly | 4 | 50 | 52 Mondays | 43.3 | Triage, smoke, backup verify, host hygiene |
| Monthly | 7 | 220 | 12 first Tuesdays | 44.0 | Patch window, restore test, KPI review, PLC check, GitHub settings, OEE build, storage |
| Quarterly | 7 | 435 | 4 second Tuesdays | 29.0 | DR drill, access review, upgrade/perf/rollback/exposure tests, service review |
| Semiannual | 3 | 420 | 2 second Wednesdays | 14.0 | Lifecycle, tabletop exercise, docs/training |
| Annual | 5 | 780 | 1 (3-day window) | 13.0 | Plan/budget, full DR rebuild, security/OT review, renewals, archive |
| **Total** | **29** | — | — | **185.0** | **≈ 15.4 h/month, ≈ 3.6 h/week**. Excludes corrective work, major upgrades, external testing. |

**Exclusions from the 185 h:** incident response (use SLA table), major upgrade projects identified in PM-Q-03/PM-S-01, external penetration testing, OS reinstalls beyond the annual rebuild exercise, and PLC/TIA engineering time owned by OT.

---

## 6. Preventive maintenance program

### 6.1 Operating rules

1. **Windows are proposals until confirmed.** Confirm the monthly and quarterly windows with plant operations at least 7 days ahead (PM-Q-07 confirms the next quarter). Windows should fall outside peak production or use a staging/spare host.
2. **Never interrupt an active production shift** for routine maintenance without shift-lead and System Owner approval. If a window cannot be used, complete the task within the same cadence or the next 5 business days and log the reason.
3. **One app at a time.** Patch/deploy IMM-01 and OEE separately; verify health and smoke checks after each.
4. **Evidence, not memory.** Each task is complete only when recorded in the maintenance log or workbook with result, minutes, date and evidence link. "Done" without evidence is treated as not done.
5. **Failures become issues.** A failed check opens an incident/maintenance issue with an owner and due date; a failed acceptance criterion blocks task closure.
6. **Stop conditions.** Stop work and escalate if a change risks PLC/OT connectivity, exposes an app to an untrusted network, or appears to affect machine safety. Never perform PLC writes or safety tests through the dashboards.
7. **Holiday/shutdown handling.** If a window falls on a plant holiday, move it to the next working day; for the annual week, reschedule within December. Log the shift.
8. **Overdue escalation.** Tasks >7 days overdue are flagged in the weekly triage; >30 days overdue are escalated to the System Owner at the monthly review.

### 6.2 Calendar rules (2027 baseline)

| Cadence | Rule | Window (local plant time) | Planned effort | 2027 occurrences |
| --- | --- | --- | ---: | ---: |
| Daily | Operating days — routine, not a calendar event | 10 minutes during shift start/rounds | 10 min/day | 250 (baseline) |
| Weekly | Every Monday; roll to next working day if holiday | 08:00–09:00 | 50 min | 52 |
| Monthly | First Tuesday of each month | 10:00–13:00 | 220 min (3 h 40 min) | 12 |
| Quarterly | Second Tuesday of Jan, Apr, Jul, Oct | 09:00–17:00 | 435 min (7 h 15 min) | 4 |
| Semiannual | Second Wednesday of Feb and Aug | 09:00–16:00 | 420 min (7 h) | 2 |
| Annual | Monday–Wednesday of the second full week of December | 09:00–14:00 daily | 780 min (13 h inside a 15 h window) | 1 (3 days) |

> Weekly, monthly and quarterly windows in 2027 do not overlap. The annual window (13–15 Dec 2027) starts after the Monday weekly check (08:00–09:00) and after the December monthly window (7 Dec). Import `maintenance-2027.ics` for 15-minute reminders. Run `node maintenance/scripts/build-calendar.mjs 2028` in December to produce next year's files.

### 6.3 Daily quick card (PM-D-01 → PM-D-03, 10 minutes)

1. **Health & live data (5 min, OP):** IMM-01 `/api/health` → `ok=true`, `connected=true`; mode is `plc` for production (or `sim` only for an approved demo). Header pill is `PLC ONLINE`; timestamps/values/trends are fresh. OEE `/api/health` → `ok=true`; clock, counters and event log are advancing.
2. **Alarms, stale tags, abnormal values (3 min, OP):** IMM-01 active alarms, `badTags`, OFFLINE/SIMULATION pill; OEE event log for unexpected stops/quality holds. Compare doubts with the machine HMI/local panel.
3. **Jobs and alerts (2 min, WM):** Check failed scheduled CI, failed backup, uptime alert or new Dependabot security alert; open/triage an issue for any failure.
4. **OEE reminder:** OEE is demo/training only until a real PLC integration is validated and signed off.
5. **Escalate:** If data is wrong/unavailable, tell the shift lead and use the machine HMI; open an incident issue for SEV1/SEV2.

### 6.4 Task schedule — all 29 preventive tasks

Full procedures and acceptance criteria are in **`PREVENTIVE_SCHEDULE.csv`** (columns `Procedure_and_Acceptance`, `Evidence`, `Change_Control`) and the **Preventive Schedule** sheet of the workbook. The table below is the complete task index with owner, effort and annual load.

#### Daily (operating days) — 10 min/day

| ID | Task | Scope | Lead | Min/day | Annual h |
| --- | --- | --- | --- | ---: | ---: |
| PM-D-01 | Check dashboard health and live data | Both apps | OP | 5 | 20.8 |
| PM-D-02 | Review alarms, stale tags and abnormal readings | Both apps | OP | 3 | 12.5 |
| PM-D-03 | Check scheduled-job and backup alerts | GitHub / Host | WM | 2 | 8.3 |

#### Weekly — Mondays 08:00–09:00 — 50 min

| ID | Task | Scope | Lead | Min/cycle | Annual h |
| --- | --- | --- | --- | ---: | ---: |
| PM-W-01 | Triage issues, PRs, CI runs and dependency alerts | GitHub repo | WM | 15 | 13.0 |
| PM-W-02 | Weekly functional smoke test | Both apps | WM | 15 | 13.0 |
| PM-W-03 | Verify repository and configuration backups | Host / Backups | WM | 10 | 8.7 |
| PM-W-04 | Host hygiene and capacity check | Host / network | WM | 10 | 8.7 |

#### Monthly — first Tuesday 10:00–13:00 — 220 min

| ID | Task | Scope | Lead | Min/cycle | Annual h |
| --- | --- | --- | --- | ---: | ---: |
| PM-M-01 | Apply monthly patches and dependency updates (change control required) | Both apps / Host | WM | 75 | 15.0 |
| PM-M-02 | Test configuration restore | Host / Backups | WM | 30 | 6.0 |
| PM-M-03 | Review logs, incidents and KPIs; update records | Governance | WM | 30 | 6.0 |
| PM-M-04 | Verify S7-1200 interface and DB1 tag map | IMM-01 / PLC | OE | 30 | 6.0 |
| PM-M-05 | Review GitHub security settings and repository hygiene | GitHub repo | GA | 20 | 4.0 |
| PM-M-06 | Regenerate OEE docs and run full regression | OEE HMI | WM | 20 | 4.0 |
| PM-M-07 | Check storage, retention and runtime-data separation | Both apps / Host | WM | 15 | 3.0 |

#### Quarterly — second Tuesday of Jan/Apr/Jul/Oct 09:00–17:00 — 435 min

| ID | Task | Scope | Lead | Min/cycle | Annual h |
| --- | --- | --- | --- | ---: | ---: |
| PM-Q-01 | Full restore and disaster-recovery drill | Both apps / Host | WM | 120 | 8.0 |
| PM-Q-02 | Quarterly access review | GitHub / Host / Network | GA | 45 | 3.0 |
| PM-Q-03 | Upgrade and technical-debt review | Both apps | WM | 60 | 4.0 |
| PM-Q-04 | Performance and stability review | Both apps / Host | WM | 60 | 4.0 |
| PM-Q-05 | Rollback rehearsal (staging only) | Both apps | WM | 60 | 4.0 |
| PM-Q-06 | Security exposure test | Host / Network | IS | 45 | 3.0 |
| PM-Q-07 | Quarterly service review | Governance | SO | 45 | 3.0 |

#### Semiannual — second Wednesday of Feb/Aug 09:00–16:00 — 420 min

| ID | Task | Scope | Lead | Min/cycle | Annual h |
| --- | --- | --- | --- | ---: | ---: |
| PM-S-01 | Platform and lifecycle review | Both apps / GitHub | WM | 180 | 6.0 |
| PM-S-02 | Incident and continuity tabletop exercise | Both apps / Continuity | SO | 120 | 4.0 |
| PM-S-03 | Documentation and cross-training refresh | Both apps / People | WM | 120 | 4.0 |

#### Annual — second full week of December (Mon–Wed) 09:00–14:00 — 780 min

| ID | Task | Scope | Lead | Min/cycle | Annual h |
| --- | --- | --- | --- | ---: | ---: |
| PM-A-01 | Annual plan, risk and budget review | Governance | SO | 180 | 3.0 |
| PM-A-02 | Full disaster-recovery and host rebuild exercise | Host / Both apps | WM | 240 | 4.0 |
| PM-A-03 | Annual security and OT safety review | GitHub / Network / OT | IS | 240 | 4.0 |
| PM-A-04 | Renewals and lifecycle dates | Assets / Governance | SO | 60 | 1.0 |
| PM-A-05 | Year-end archive and next-year calendar | GitHub / Governance | WM | 60 | 1.0 |

### 6.5 Evidence and records

- **Per task:** date, task ID, performer, result (`Pass`, `Pass with follow-up`, `Fail`, `Not applicable`), actual minutes, evidence link (CI run URL, screenshot, command output, drill report), follow-up issue/PR.
- **Where:** GitHub issue from the preventive-maintenance form, `maintenance/templates/MAINTENANCE_LOG.csv`, or the workbook **Maintenance Log** sheet. Pick one system of record and link the other.
- **Retention:** logs 30 days locally (or per site policy); monthly reports 12 months rolling; drill/access-review evidence and annual archive retain 3 years (or per company policy). Archive to encrypted backup; do not paste secrets into issues.

---

## 7. Roles, responsibilities and RACI

| Code | Role | Duty | Contact |
| --- | --- | --- | --- |
| **SO** | System Owner / Product Owner | Accountable for scope, budget, risk acceptance, SLA and go/no-go decisions | **TBD** |
| **WM** | Web Maintainer (primary; name a backup) | Runs PM, patches, CI, backups, documentation and incident triage | **TBD** |
| **OP** | Shift Lead / Dashboard Operator | Daily checks and fault reports; reverts to machine HMI when data is doubtful | **TBD per shift** |
| **OE** | OT / PLC Engineer | S7-1200, DB1, TIA Portal, PLC network, OT change control and verification | **TBD** |
| **IS** | IT / Security | Host hardening, firewall, proxy/TLS/SSO, access reviews, security incidents, backup oversight | **TBD** |
| **GA** | GitHub Organization Admin | Org/repo access, branch rules, Dependabot/CodeQL/secret scanning, app installations | **TBD — at least two people** |

**RACI matrix** (`R` responsible, `A` accountable, `C` consulted, `I` informed):

| Activity | SO | WM | OP | OE | IS | GA |
| --- | :---: | :---: | :---: | :---: | :---: | :---: |
| Own and approve maintenance plan, SLA and budget | A | R | I | C | C | C |
| Execute daily and weekly preventive checks | I | R | R | C | I | I |
| PLC interface verification and DB1 changes | A | C | C | R | C | I |
| Incident triage, restore and post-incident review | A | R | C | R | C | I |
| Security settings, access reviews and vulnerability response | C | C | I | C | A | R |
| Backup, restore tests and DR exercises | A | R | I | C | C | I |
| Release, deploy, rollback and change window | A | R | I | C | C | I |
| Monitoring, KPI reporting and capacity planning | A | R | C | C | C | I |
| Documentation, ladder docs and cross-training | A | R | C | C | I | I |

**Small-team note:** one person may hold several roles (e.g., WM + GA), but keep **at least two GitHub organization owners** and a named backup maintainer. For access removals and risk exceptions, record a second person's approval (SO or IS) even if that person is part-time.

---

## 8. Service levels and incident severity

These are **proposed service targets for System Owner approval**, not warranties. "Business hours" means local plant business hours; SEV1 is 24/7 only if the System Owner formally designates the dashboard production-critical.

| Severity | Definition / examples | Response target | Workaround target | Restore target | Post-incident review | Notify |
| --- | --- | --- | --- | --- | --- | --- |
| **SEV1 — Critical** | Production dashboard completely unavailable; wrong/misleading data used for production decisions; security breach/unauthorised access; host compromise; loss of config/secrets | 15 minutes during production hours (24/7 only if designated critical) | 1 hour | **4 hours** | Within 5 business days | SO, IS, OT and shift lead immediately; use machine HMI in the meantime |
| **SEV2 — High** | Intermittent PLC disconnects/partial data loss; WebSocket/trend failure; one dashboard down when the other still covers the need; high-severity vulnerability with a fix available | 1 business hour | 4 business hours | **1 business day** | Within 10 business days | SO, WM and affected shift lead |
| **SEV3 — Medium** | Minor bug or single page/ladder doc issue; non-critical dependency alert; backup warning while another valid backup exists; moderate vulnerability with no known exploit | 1 business day | Not required | Next monthly window or 5 business days | Reviewed in monthly report | WM and SO via maintenance log |
| **SEV4 — Low** | Cosmetic issue, typo, documentation enhancement, feature request | 3 business days | Not required | Backlog / next planned release | Not required | Logged in backlog |

**Notes**

- If a production dashboard outage leaves operators without visibility, SEV1 applies until the machine HMI/local panel is confirmed as the active fallback; service restore may be a workaround (spare host, rollback, documented fallback) rather than a full root-cause fix.
- Security incidents also follow `BACKUP_RECOVERY_SECURITY.md` §6; suspected breaches are reported privately, not in a public issue.
- Aging: SEV1/SEV2 tickets are reviewed daily until restored; if a restore target is at risk, escalate to SO immediately.

---

## 9. Breakdown (corrective) maintenance process

Full diagnostic steps and commands are in **`BREAKDOWN_RUNBOOK.md`**. The universal flow:

| Step | Action | Owner | Output / time |
| --- | --- | --- | --- |
| 1. Detect | Daily check, operator report, uptime alert, CI failure or backup alert | OP / WM | Alert or report; note time and exact symptoms |
| 2. Make safe | Tell shift lead; if data is doubtful, switch to machine HMI/local panel; stop any risky deployment | OP / WM | Confirmed manual fallback; no safety impact |
| 3. Log & classify | Open incident issue (or log SEV3/4), assign severity, notify per SLA | WM on call | Incident ticket with severity and owner |
| 4. Contain | Isolate the fault: stop the failing app, block exposure if security-related, pause integrations, preserve logs | WM / IS / OE | Blast radius limited; evidence preserved |
| 5. Diagnose | Use runbook checks: health endpoints, logs, port, PLC ping/TCP 102, settings, CI logs, backups | WM / OE / IS | Root cause hypothesis; update ticket |
| 6. Restore | Roll back to last good tag, restart service, restore config from vault, switch source, or start spare host | WM (OE for PLC path) | Service restored; record restore time and method |
| 7. Verify | Health endpoints, smoke checks, live data freshness, operator confirmation; check no data exposure | WM / OP | Verification evidence in ticket |
| 8. Close | Record timeline, RTO, root cause, temporary vs permanent fix; open follow-ups | WM | Closed ticket; log entry |
| 9. Review | Post-incident review for SEV1/SEV2; update risk register/runbook/tests | SO + WM | PIR within 5/10 business days; actions tracked |

**Emergency change rule:** to restore service, a WM may roll back to the last known-good release tag or restart the service without prior approval, then notify SO within 1 hour. Any fix that changes code/config still goes through a PR (can be expedited review) and CI after service is restored. Never bypass OT change control for PLC/network changes.

**Quick fault index → runbook scenario**

| Symptom | Scenario in `BREAKDOWN_RUNBOOK.md` |
| --- | --- |
| IMM shows `PLC OFFLINE` / error text | B1 |
| IMM connected but values null/`Bad`/wrong, or showing simulator/demo values | B2 |
| Dashboard, API or WebSocket not updating; port in use; service down | B3 |
| OEE page/API down, tests or docs build failing | B4 |
| CI failing, Dependabot noise, access or secret alert | B5 |
| Host disk full, memory growth, OS/Node service failure | B6 |
| GitHub outage, lockout or repository loss | B7 |
| Suspected unauthorized access, secret leak or internet exposure | B8 |
| Corrupted `data/settings.json` / bad config | B9 |
| Bad release; need rollback | B10 |
| Operator unsure whether data is live/demo or suspects data is misleading | B2 / B11 |

---

## 10. Security and access management

Detailed controls, backup/key handling and incident steps are in **`BACKUP_RECOVERY_SECURITY.md`** and **`SECURITY.md`**. Summary of required controls:

### 10.1 Application and OT controls

- **No authentication by design today.** IMM-01 `/api/settings` accepts POST and OEE simulator POST endpoints are open. Bind both to `127.0.0.1` by default; only use `HOST=0.0.0.0` on an approved OT VLAN with host firewall rules limiting TCP 3000/3100 to named hosts.
- **Remote/LAN users outside the trusted VLAN** require a reverse proxy with TLS, SSO/MFA, access logging and updated WebSocket `Upgrade`/`Connection` headers. Never port-forward either app to the internet. GitHub Pages cannot host them.
- **PLC path:** restrict TCP 102 to the IMM host and approved OT tools; PUT/GET is unauthenticated. IMM has no PLC write methods — keep it that way. OEE is not connected to a real PLC; label it simulator/demo.
- **Headers/proxy:** the OEE server sends `X-Content-Type-Options: nosniff`, `Cache-Control: no-cache/no-store` for JSON; add HSTS/CSP and SSO at the reverse proxy when one is used. Validate after any proxy change.
- **No secrets in Git or issues.** `.env`, `data/settings.json`, logs, backups and keys are gitignored and checked by CI hygiene/secret-pattern scan.

### 10.2 GitHub controls

- Require MFA for all members; at least two organization owners; least privilege (write only for maintainers, triage for reviewers, read for observers).
- Protect `main`: PR required, required status checks from CI, no force push/deletion, linear history; dismiss stale approvals on new commits. For a solo maintainer, avoid a rule that blocks self-merge — keep CI and PRs mandatory instead.
- Enable Dependabot alerts and security updates; enable secret scanning + push protection and CodeQL default setup where the plan/visibility supports it. Review security settings monthly (PM-M-05).
- Limit `GITHUB_TOKEN` to read-only by default (CI does this); no long-lived PATs/SSH keys on the host if a deploy key or GitHub App can be used. Review/rotate keys quarterly (PM-Q-02).
- Replace `@YOUR_GITHUB_USERNAME` in `.github/CODEOWNERS` before enabling code-owner review.
- Pin third-party actions by trusted major version (current `actions/checkout@v7`, `actions/setup-node@v7`) and let Dependabot update them; for higher-assurance environments, pin to commit SHA.

### 10.3 Recommended access matrix

| Asset | WM | GA | IS | OE | OP | SO |
| --- | --- | --- | --- | --- | --- | --- |
| GitHub repo code/PRs | Write | Admin | Read (security) | Triage/read | Read | Admin/owner |
| GitHub org owners | Backup owner | Primary owner | — | — | — | Owner (2nd) |
| Host admin / service account | Yes (via vault) | — | Yes | Limited (PLC path) | No | Break-glass only |
| PLC network / TIA Portal | Read-only diagnostics if approved | — | Firewall rules | Yes | No | No |
| Reverse proxy / firewall | No | — | Admin | Consulted | No | No |
| Secrets vault | Yes (maintainer folder) | Recovery codes | Yes (audit/escrow) | PLC secrets only if needed | No | Break-glass |
| Uptime monitor / alerts | Admin | — | Admin | Notified | Notified | Notified |

---

## 11. Patching, upgrades and lifecycle management

### 11.1 Patch and vulnerability SLAs

| Class | Assess within | Remediate within | Notes |
| --- | --- | --- | --- |
| Critical vulnerability / actively exploited | 24 hours | **72 hours** (sooner if internet-exposed) | Mitigate/isolate first if patching cannot meet the target; IS/SO may approve a risk exception up to 90 days with compensating controls and expiry date. |
| High vulnerability | 2 business days | **7 calendar days** | Security updates from Dependabot are triaged immediately, not held for the monthly window. |
| Medium vulnerability | 5 business days | **30 calendar days** | Usually bundled into the monthly window (PM-M-01). |
| Low vulnerability | Next monthly triage | Next quarterly window or backlog | Group with other minor upgrades to reduce change risk. |
| Node.js LTS / OS / GitHub Actions | Monthly | Monthly patch; move Node major line **at least 6 months before EOL** | Semiannual lifecycle review (PM-S-01) confirms support dates; Actions versions updated via Dependabot. |

**Exception process:** document the vulnerability, why it cannot be fixed in SLA, compensating controls, owner and expiry (≤90 days) in the issue; approve by IS and SO; review at each monthly meeting. No exception for an actively exploited internet-facing critical issue without isolating the service.

### 11.2 Monthly patch cycle (PM-M-01)

1. **Prepare (before window):** confirm window with shift lead; create change/PM issue; review Dependabot PRs and advisories; note current release tags and known-good rollback points; confirm backup/vault access.
2. **Build & test:** branch/PR updates; run `npm ci`, `npm audit --omit=dev --audit-level=high`, OEE tests, docs build, and `node maintenance/scripts/preventive-check.mjs` on staging/local; require green CI.
3. **Approve & tag:** review PR (PR template complete), merge to `main`, tag `vX.Y.Z` (SemVer), update `CHANGELOG.md`.
4. **Deploy one app at a time:** OEE first (zero deps, simulator only) or IMM first (if production risk is lower in the window); pull/tag, `npm ci` for IMM, restart service, verify `/api/health`, pages, WebSocket/live values, logs.
5. **Verify with operator:** confirm dashboard values plausible vs machine HMI; watch for 15–30 minutes during production; check no errors.
6. **Record:** maintenance log with versions before/after, PR/release links, minutes, result; close change issue.

### 11.3 Upgrade policy

- **Node.js:** supported lines are Node 24 (Maintenance LTS) and Node 26 (Active LTS at baseline). Patch monthly. Adopt the next LTS within 6 months of release; retire a line at least 6 months before EOL. Update CI matrix, `package.json` engines (`>=24`), READMEs and host runtime together.
- **Dependencies (IMM):** minor/patch updates grouped monthly; majors evaluated individually in PM-Q-03 with tests and rollback. Express/ws/nodes7 major changes need extra smoke/UAT because they affect HTTP/WebSocket/S7comm.
- **OEE:** zero npm dependencies — keep it that way unless justified. Ladder logic changes require regenerated docs + all 17 tests; PLC commissioning remains an OT responsibility.
- **GitHub Actions:** Dependabot weekly; triage monthly; test workflow changes on a branch before merging to `main`.
- **Host OS:** critical/security updates within general patch SLA; monthly cumulative updates in window; reboot outside production and verify service auto-start.
- **PLC/TIA/browser compatibility:** review semiannually with OE (TIA Portal/PLC firmware, browser versions used on plant tablets/PCs). Treat PLC firmware/TIA updates as OT projects with their own risk assessment.

---

## 12. Release and change management

- **Branching:** trunk-based; short-lived branches; all changes through PRs with CI gates; squash merge.
- **Versioning:** SemVer tags `vMAJOR.MINOR.PATCH`; update `CHANGELOG.md`; GitHub Release notes with PR/issue links and test evidence. Baseline tag: `v1.0.0` after pushing the repository.
- **Change classes:** standard (docs/CI-only, low risk), normal (code/deps/config; requires PR + test + window), emergency (restore service first; expedited PR within 24h), OT/network change (requires OE/IS approval and MOC record). See `.github/ISSUE_TEMPLATE/change-request.yml`.
- **Maintenance window discipline:** monthly window for normal changes; no production deploy in the last 2 business days before the annual shutdown unless emergency; never deploy both apps simultaneously in production.
- **Deployment checklist (both apps):**
  - [ ] Change/PM issue approved; rollback tag and config backup identified.
  - [ ] CI green; local/staging smoke passed; docs regenerated if OEE source changed.
  - [ ] Operator/shift lead informed; monitor fallback (machine HMI) confirmed.
  - [ ] Deploy one app; check service running, `/api/health` OK, pages/API/WebSocket/snapshot live, logs clean.
  - [ ] Verify with operator; record versions, time, result; close change issue.
- **Rollback triggers:** health not OK after 10 minutes; wrong/stale values; repeated crashes; security exposure; PLC connectivity lost without known cause. Roll back first, diagnose afterward.
- **Rollback mechanics:** checkout previous tag, `npm ci` (IMM), restart service. Config rollback: restore `data/settings.json` from vault, or remove it to fall back to `.env`/defaults; never restore a config known to contain a secret that leaked. Rehearse quarterly in staging (PM-Q-05).
- **After-change:** watch next shift; update docs/runbook if behavior changed; add regression test for any bug fixed.

---

## 13. Monitoring, performance and capacity

### 13.1 Health and alerting

| What | Check | Proposed alert threshold | Where configured |
| --- | --- | --- | --- |
| IMM availability | `GET http://<imm-host>:3000/api/health` | HTTP != 200 or `ok != true` for 2 consecutive checks (1 min apart) | Uptime monitor (plant/IT monitoring tool; 1-min or 5-min interval) |
| IMM data connection | `/api/health.connected` + snapshot freshness | `connected=false` or `error` present for >5 min in production; `mode=sim` during production (misconfiguration) | Monitor + daily check |
| IMM bad tags | `/api/snapshot.badTags` | Any unexpected bad tag (tolerate 1 transient sample; alert if persists 2 polls) | Daily check / script |
| OEE availability | `GET http://<oee-host>:3100/api/health` | HTTP != 200 or `ok != true` for 2 checks | Uptime monitor |
| OEE liveness | `/api/state.db.oeePct` and clock/event updates | State endpoint failing or clock frozen | Daily check |
| Host capacity | Disk, memory, CPU, service uptime | Disk <15% free; sustained CPU >85% for 15 min; available RAM <10% or swap thrash | Host monitor + weekly PM-W-04 |
| Backups | Job exit code, timestamp, size | No successful repo mirror in 8 days; no config backup within 24h of change | Scheduler notification + weekly PM-W-03 |
| GitHub/CI | Workflow failures, security alerts | Any failed scheduled CI; any new critical/high alert | GitHub notifications + daily PM-D-03 |
| No-auth exposure | Approved access matrix vs actual | Any unexpected 200 from untrusted network, or port open to internet | Quarterly PM-Q-06 + change checks |

> **Status-page caution:** `/api/health` is a liveness indicator, not proof that values are correct. Daily operator checks of mode, alarm state and data freshness remain required (PM-D-01/02).

### 13.2 Proposed performance targets and baseline

Measure for 30 days before locking targets: page load < 2 s on plant LAN; `/api/health` and `/api/snapshot` p95 < 500 ms; WebSocket snapshot age ≤ 2 × `POLL_MS` (≤ 1 s at default 500 ms; 400 ms at 200 ms); IMM Node.js RSS stable after warm-up (no monotonic growth >10% over 7 days); no unhandled promise rejections in logs; OEE tick stays ~50 ms intervals (server `tickMs=50`); OEE monitor poll ~280 ms in browser. Review quarterly at PM-Q-04; production load tests are prohibited — use staging.

### 13.3 Log rotation and retention

| Data | Location | Retention | Rotation / handling |
| --- | --- | --- | --- |
| IMM/OEE service logs | Host `logs/` or service manager output | 30 days local (or site policy) | Daily rotation or size-based (e.g., 10 MB); compress; never commit |
| Maintenance log / monthly reports | GitHub Issues + `maintenance/templates` or workbook archive | 12 months rolling; archive 3 years | Monthly export to encrypted backup |
| Drill/access/security evidence | Vault / backup archive | 3 years or per policy | Annual archive (PM-A-05) |
| Backups | 3-2-1 locations | 30 daily config, 12 weekly mirrors, 12 monthly archives | See `BACKUP_RECOVERY_SECURITY.md` |

---

## 14. Backup, disaster recovery and continuity

The full backup matrix, commands and restore steps are in **`BACKUP_RECOVERY_SECURITY.md`**. Key points:

| Area | Policy |
| --- | --- |
| Strategy | **3-2-1**: at least 3 copies (GitHub + local mirror + offsite/cloud encrypted), 2 different media/locations, 1 offline/immutable. |
| Source code & docs | GitHub primary; weekly local bare mirror + encrypted offsite archive (RPO ≤ 7 days off-GitHub). |
| Runtime config | `data/settings.json`, `.env` values, firewall/proxy/service definitions backed up on change and at least daily once changed; stored encrypted in vault (RPO ≤ 24 h). |
| Secrets | `.env`, tokens, keys, recovery codes only in approved encrypted vault (not in Git, tickets or unencrypted backups); escrow recovery codes to IS/SO break-glass. |
| What is NOT backed up | IMM 15-min in-memory history/alarms and OEE simulator state — lost on restart by design; document this in operator training. |
| RPO | Config ≤ 24 h after change; off-GitHub repo mirror ≤ 7 days; in-memory data not applicable. |
| RTO | SEV1 service restore ≤ 4 h (rollback, spare host or documented fallback); full host rebuild ≤ 1 business day with spare hardware (≤ 2 business days if procurement needed). |
| Verification | Weekly backup check (PM-W-03); monthly config restore test (PM-M-02); quarterly full restore/DR drill (PM-Q-01); annual host rebuild (PM-A-02). |
| Continuity | If dashboards are down, operators use the machine HMI/local panel immediately; paper/whiteboard shift records continue; WM/OE/IS escalate per SLA. GitHub outage does not stop running apps; local clones/runbooks are available. |

---

## 15. CI/CD and test automation

### 15.1 Pipeline (`.github/workflows/ci.yml`)

| Job | Trigger | Steps | Gate |
| --- | --- | --- | --- |
| **OEE tests & docs (Node 24, 26)** | PR, push to `main`, weekly schedule, manual | `node --test sim/oee-core.test.js sim/runtime.test.js`; `node tools/build-docs.js`; `git diff --exit-code -- docs plc` | 17 tests pass and generated docs match committed files |
| **IMM-01 tests & smoke (Node 24, 26)** | same | `npm ci`; `npm audit --omit=dev --audit-level=high`; `node --check` server/modules/browser app; `node maintenance/scripts/preventive-check.mjs --app imm --skip-audit` | Lockfile installs; 0 high/critical vulns; syntax clean; simulator health/APIs/pages/WebSocket init pass |
| **Hygiene** | same | `node maintenance/scripts/preventive-check.mjs --app pack` | No tracked `.env`/`data/settings.json`/logs/`node_modules`/backups; no token/key patterns in text files; required pack files present |

Scheduled runs: **Mondays 05:15 UTC**. A scheduled failure is a maintenance alert (PM-W-01) even if no code changed. Concurrency cancels superseded runs per ref; `permissions: contents: read`; `timeout-minutes` set on every job.

### 15.2 Test coverage and gaps

- **OEE:** strong — 17 tests including randomized 12,000-scan invariant checks and runtime/HTTP API tests. Keep `npm.cmd test` and docs build in every change.
- **IMM-01:** no unit tests yet. Current protection is syntax check + smoke (health, 33-tag map, snapshot, history, pages, 404 JSON, WebSocket init) + dependency audit. **Backlog:** add Node `node:test` coverage for `validateSettings`, `Poller` snapshot/alarm decoding and simulator outputs; add a WebSocket snapshot test; keep read-only PLC client assertion (no write methods exposed).
- **Workflow hygiene:** test workflow changes on a branch; review Actions runtime deprecations; keep `actions/checkout`/`setup-node` current via Dependabot.
- **Manual/UAT tests** remain necessary for visual layout, operator interpretation and PLC connectivity; record them in the PR/issue.

---

## 16. Documentation, training and knowledge management

- **Keep these current after any change:** root `README.md`, app READMEs, this plan, `PREVENTIVE_SCHEDULE.csv`, `BREAKDOWN_RUNBOOK.md`, `BACKUP_RECOVERY_SECURITY.md`, `GITHUB_SETUP.md`, `CHANGELOG.md`, dashboards' screenshots in `docs/`.
- **Ladder docs:** never hand-edit generated `s7-1200-oee/docs/OEE_LADDER.md`, `docs/ladder.html` or `plc/*.csv`; change source and run `npm.cmd run docs`; CI enforces zero drift.
- **Cross-training (semiannual PM-S-03):** backup maintainer must demonstrate (1) running `preventive-check.mjs`, (2) starting both apps locally, (3) restoring `data/settings.json` from vault, (4) reading the runbook and locating rollback tags, (5) opening an incident and PM issue.
- **Onboarding checklist:** roles/contacts, asset register, access granting (least privilege, MFA), runbook walkthrough, vault access with approval, read-only tour of PLC link and simulator-only OEE status.
- **Departure/role change:** revoke GitHub/host/PLC/vault access within 1 business day, rotate shared secrets, transfer ownership, record in access review.

---

## 17. Risk register

Review monthly (PM-M-03), quarterly (PM-Q-07) and annually (PM-A-01). Ratings are qualitative (likelihood × impact).

| ID | Risk | Cause / impact | L | I | Rating | Mitigation / control | Owner | Review |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| R-01 | Unauthenticated dashboards exposed beyond trusted network | No login on either app; open settings/simulator POSTs; `HOST=0.0.0.0`, port forwarding or bad proxy exposes them | Medium | High | High | Default bind `127.0.0.1`; firewall restrict 3000/3100; TLS + SSO proxy if remote; never port-forward; quarterly exposure test (PM-Q-06) | IS / WM | Quarterly |
| R-02 | Simulated/demo data mistaken for live production data | IMM defaults to simulator; OEE is a simulator/training HMI only | Medium | High | High | Daily mode/pill/freshness checks; label OEE demo only until validated; SO sign-off/UAT before production use; operators use machine HMI when in doubt | WM / OE / SO | Monthly |
| R-03 | PLC link unavailable or wrong values after OT change | Wrong IP/rack/slot, PUT/GET disabled, DB1 optimized, firmware/TIA/firewall change | Medium | High | High | Monthly interface/tag-map check (PM-M-04); OT/MOC approval; documented DB1 map and TIA checklist; simulator only for demos | OE | Monthly |
| R-04 | GitHub repo/account unavailable or lost | Outage, owner lockout, accidental deletion, force-push, one admin | Low | High | Medium | ≥2 org owners with MFA; branch rules block force-push/deletion; weekly off-GitHub mirror/archive; quarterly restore drill; recovery codes in vault | GA / WM | Quarterly |
| R-05 | Runtime config or secrets lost/leaked | `.env`, settings, tokens or keys committed, corrupted or only on one PC | Medium | High | High | Gitignore + secret scanning + push protection; vault; backup on change; monthly restore test; rotate if exposed; CI hygiene scan | WM / IS | Monthly |
| R-06 | Unpatched dependencies or unsupported runtime | Vulnerable Node/deps, EOL runtime, neglected Dependabot PRs, stale Actions | Medium | High | High | Dependabot + audit + CI; monthly patch window; semiannual lifecycle review; patch SLAs on KPI report | WM | Monthly |
| R-07 | Single-maintainer dependency and knowledge loss | Only one person knows deployment, PLC link, keys or runbooks | High | Medium | High | Named backup maintainer; current runbooks/asset register; semiannual cross-training; shared vault access; ≥2 GitHub owners | SO | Semiannual |
| R-08 | Host failure, disk full, corruption or power loss | Aging PC, no UPS, log growth, OS corruption, hardware fault | Medium | High | High | UPS; disk ≥15% free; weekly capacity check; log rotation; rebuild docs + spare hardware; annual rebuild drill | IS / WM | Quarterly |
| R-09 | CI breakage from Actions/runtime changes or risky PRs | Deprecated action runtime, upstream breaking change, auto-merge without review | Medium | Medium | Medium | Dependabot for Actions; branch protection with required CI; no auto-merge for majors; monthly CI review; rollback tags | WM | Monthly |
| R-10 | Dashboards treated as a safety or certified OEE system | Scope confusion: both are visibility/training tools, not safety functions or certified OEE | Medium | High | High | Safety/design notices in READMEs; OEE validation/UAT before production claims; OT risk assessment; never use web app for E-stop/guard/interlocks | SO / OE | Semiannual |
| R-11 | Backups exist but cannot be restored | Untested backups, lost encryption keys, missing restore steps | Low | High | Medium | Monthly config restore test; quarterly full DR; key escrow; signed restore report | WM | Quarterly |
| R-12 | Port conflicts or undocumented host changes | Another service uses 3000/3100 or manual edits bypass change control | Medium | Low | Low | Baseline port/config register; health checks; change log; monthly host hygiene; set HOST/PORT explicitly and document | WM | Monthly |

**Top risks needing immediate attention:** R-01 (network exposure), R-02 (sim vs live confusion), R-05 (secrets/config), R-07 (single maintainer). Each has a first-30-days action in Section 20.

---

## 18. KPIs, reporting and management review

| KPI | Target | Data source | Frequency | Owner |
| --- | --- | --- | --- | --- |
| Dashboard availability in production hours | ≥ 99.0% (after 30-day baseline) | Uptime monitor + health checks | Monthly | WM |
| Preventive maintenance completed on time | ≥ 95% of scheduled tasks | Maintenance log vs schedule | Monthly | WM |
| SEV1/SEV2 incidents restored within SLA | ≥ 95% each quarter | Incident register/issue timestamps | Quarterly | WM |
| Configuration restore test | 100% pass monthly; RTO ≤ 1 hour | PM-M-02 record | Monthly | WM |
| Full DR drill | 100% pass quarterly; RTO/RPO met or remediation plan | PM-Q-01 / PM-A-02 reports | Quarterly | WM / IS |
| Critical/high vulnerabilities outside patch SLA | 0 | GitHub alerts + audit + patch register | Monthly | WM / IS |
| CI success rate (default branch) | ≥ 95% | GitHub Actions runs | Monthly | WM |
| Generated OEE docs match source | 100% (zero drift in CI) | OEE job / `git diff` guard | Every PR + monthly | WM |
| Daily check completion | ≥ 95% of operating days | Maintenance log | Monthly | OP / WM |
| Backup freshness | Mirror ≤ 7 days; config backup ≤ 24 h after change | Backup log | Weekly | WM |

**Reporting rhythm**

- **Daily:** quick card; exceptions to incident/maintenance issues.
- **Weekly (PM-W-01):** triage; update overdue tasks and alert aging.
- **Monthly (PM-M-03):** complete `templates/MONTHLY_REPORT.md` — PM completion, incidents/MTTR, SLA breaches, vulnerabilities/aging, backup/restore result, capacity, overdue actions, next-month focus.
- **Quarterly (PM-Q-07):** service review with SO, WM, IS, OE, GA as needed — KPI trend, incidents/PIR actions, risk register, audit/access findings, drill results, budget actuals, next quarter windows.
- **Annual (PM-A-01):** full plan/risk/budget review and approval of next year.

---

## 19. Budget, effort and resources

### 19.1 Labour

| Cadence | Annual hours | Notes |
| --- | ---: | --- |
| Daily | 41.7 | OP 33.3 h + WM 8.3 h; can reduce by automation |
| Weekly | 43.3 | WM |
| Monthly | 44.0 | WM ~34 h, OE/GA ~10 h |
| Quarterly | 29.0 | WM ~20 h, GA/IS/SO ~9 h |
| Semiannual | 14.0 | WM/SO |
| Annual | 13.0 | SO/WM/IS |
| **Total** | **185.0 h/year** | **≈ 15.4 h/month** baseline |

**Cost formula:** `Annual labour cost = 185 h × loaded hourly rate` (use local finance rate; add overtime/contractor premium if applicable). Corrective maintenance is excluded; budget a contingency of **10–20%** (≈ 19–37 h) for incidents, emergency patches and small improvements. Major upgrades or new PLC integration are separate project estimates from PM-S-01/PM-Q-03.

### 19.2 Systems and optional costs (fill with local quotes)

| Item | Baseline need | Budget note |
| --- | --- | --- |
| Host PC/VM + UPS + spare disk/PC | Required for on-prem runtime and DR | Existing plant hardware if available; include UPS battery replacement and spare disk/PC provision |
| Backup storage | Local + offline + offsite/cloud encrypted | Low cost for small repo/config; confirm company backup policy |
| Secrets vault | Required | Use approved company password/secrets manager if available |
| GitHub plan / Actions minutes | Public repo baseline usually free; private repo consumes plan minutes | Confirm current GitHub pricing/plan with IT; CI runtime is small (minutes per run) |
| Monitoring | Health checks + alert routing | Use existing IT monitoring where possible; otherwise small SaaS/self-hosted uptime checker on LAN |
| TLS certificate/domain (only if reverse proxy is approved) | Not required for localhost-only | Use internal PKI/company domain; renewals tracked in PM-A-04 |
| External penetration test (optional) | Annual if externally reachable or required by policy | Scope only the dashboards/proxy; not a substitute for OT risk assessment |
| Training/cross-training | 4 h/year included in PM-S-03 + PM-A-01 | Internal time only |

---

## 20. Implementation roadmap and first 30 days

| Window | Actions | Owner | Done when |
| --- | --- | --- | --- |
| **Days 0–7 — Foundation** | Install Git (and GitHub CLI if desired); initialize repo on `main`; verify `.gitignore` excludes secrets; push; replace `CODEOWNERS`; create labels (`maintenance/github-labels.csv`); protect `main`; enable Dependabot alerts/security updates, secret scanning/push protection, CodeQL default setup where available; fill roles/contacts in `plan-data.mjs`/assets; enable private vulnerability reporting; replace security contact in `SECURITY.md` | WM / GA / SO / IS | Repo pushed; CI runs green; protections and security features enabled; roles filled |
| **Days 8–30 — Operationalize** | Set up vault + 3-2-1 backup (repo mirror + config); configure uptime monitor for both `/api/health` endpoints with alert routing; install services for auto-start with dedicated account and log rotation; import `maintenance-2027.ics`; run `preventive-check.mjs`; start daily and weekly tasks; record 30-day availability/performance baseline; confirm bind/firewall posture and label OEE demo-only; decide remote access (none vs TLS+SSO proxy) | WM / IS / OE / SO | Backup verified; alerts tested; baseline recorded; access decision documented |
| **Days 31–60 — First monthly cycle** | Run PM-M-01…M-07; test config restore; align `engines` to `>=24` (or document exception); close gaps from baseline; add IMM unit tests (settings validation, poller/alarm mapping, simulator); review first monthly report and adjust SLA/KPIs | WM / OE / GA | First monthly report completed; restore test passed; actions tracked |
| **Days 61–90 — First quarterly cycle** | Run PM-Q-01 (DR drill), Q-02 (access review), Q-06 (exposure test); rehearse rollback (Q-05); tabletop pre-read; hold quarterly service review (Q-07); approve next quarter windows and risk treatment | WM / GA / IS / SO | DR drill and access review signed; risk register/plan updated |

**Go-live gate before using IMM-01 for production decisions:** documented owner approval; mode verified as `plc`; PLC DB1/tag map verified by OE; bind/firewall confirmed; daily check owner assigned; rollback tag and config backup exist. **Go-live gate before using OEE for production OEE:** separate PLC integration project, verified data source, validated calculations per site OEE definition, auth/proxy as needed, and signed UAT — not covered by this baseline.

---

## 21. Maintaining this plan and its artifacts

1. **Edit the source data once:** `maintenance/data/plan-data.mjs` (tasks, cadences, assets, WBS, RACI, SLAs, risks, KPIs, labels). Calendar window rules are in `cadences`.
2. **Regenerate artifacts:**
   ```powershell
   node maintenance/scripts/build-calendar.mjs        # PREVENTIVE_SCHEDULE.csv, CALENDAR_2027.csv, maintenance-2027.ics
   node maintenance/scripts/build-workbook.mjs        # requires ExcelJS (see script header)
   ```
   For next year: `node maintenance/scripts/build-calendar.mjs 2028`.
3. **Update narrative sections** (plan, runbook, backup/security, README) in the same PR when scope, roles, tools or procedures change; bump the plan version/date in the document control table and `CHANGELOG.md`.
4. **Review cycle:** monthly KPI review; quarterly PM-Q-07 approves changes/windows; annual PM-A-01 full re-approval.
5. **Sign-off:** record approvals in Appendix D (or the PDF/printout) and keep with the maintenance records.

---

## Appendix A — Command reference

```powershell
# From the repository root (Windows PowerShell; use npm.cmd if npm is blocked)
node maintenance/scripts/preventive-check.mjs                 # all checks
node maintenance/scripts/preventive-check.mjs --app imm       # IMM only (syntax, audit, smoke)
node maintenance/scripts/preventive-check.mjs --app oee       # OEE only (tests, docs, smoke)
node maintenance/scripts/preventive-check.mjs --app pack      # tracked-file/secret/pack hygiene
node maintenance/scripts/preventive-check.mjs --skip-audit    # offline / registry unavailable
node maintenance/scripts/preventive-check.mjs --verbose

# Live read-only checks against running services
$env:IMM_URL = "http://127.0.0.1:3000"; $env:OEE_URL = "http://127.0.0.1:3100"
node maintenance/scripts/preventive-check.mjs --app all

# Regenerate schedule/calendar and workbook
node maintenance/scripts/build-calendar.mjs
node maintenance/scripts/build-calendar.mjs 2028
npm.cmd install --no-save exceljs
node maintenance/scripts/build-workbook.mjs

# OEE project
cd s7-1200-oee
npm.cmd test
npm.cmd run docs
npm.cmd run build
npm.cmd start                 # http://localhost:3100

# IMM project
cd ..\injection-molding-iot
npm.cmd install              # or npm.cmd ci for a locked install
npm.cmd audit --omit=dev --audit-level=high
npm.cmd start                # http://localhost:3000
```

**Environment quick reference (IMM):** `PORT=3000`, `HOST=127.0.0.1`, `PLC_MODE=sim|plc`, `PLC_IP=192.168.0.1`, `PLC_PORT=102`, `PLC_RACK=0`, `PLC_SLOT=1`, `POLL_MS=500`. UI settings in `data/settings.json` override `.env`; delete `data/settings.json` to fall back to `.env`/defaults. For OEE: `PORT=3100`, `HOST=127.0.0.1`.

## Appendix B — 2027 maintenance windows

| Month | Weekly (Mondays 08:00–09:00) | Monthly (first Tue 10:00–13:00) | Other |
| --- | --- | --- | --- |
| January | 4, 11, 18, 25 | **5** | **12** Quarterly (Q1) |
| February | 1, 8, 15, 22 | **2** | **10** Semiannual |
| March | 1, 8, 15, 22, 29 | **2** | — |
| April | 5, 12, 19, 26 | **6** | **13** Quarterly (Q2) |
| May | 3, 10, 17, 24, 31 | **4** | — |
| June | 7, 14, 21, 28 | **1** | — |
| July | 5, 12, 19, 26 | **6** | **13** Quarterly (Q3) |
| August | 2, 9, 16, 23, 30 | **3** | **11** Semiannual |
| September | 6, 13, 20, 27 | **7** | — |
| October | 4, 11, 18, 25 | **5** | **12** Quarterly (Q4) |
| November | 1, 8, 15, 22, 29 | **2** | — |
| December | 6, 13, 20, 27 | **7** | **13–15** Annual (Mon–Wed) |

Weekly occurrences roll to the next working day if the Monday is a plant holiday; the full dated list (71 events) is in `CALENDAR_2027.csv` and imports directly from `maintenance-2027.ics`.

## Appendix C — Definitions and abbreviations

| Term | Meaning |
| --- | --- |
| **PM** | Preventive maintenance (planned tasks in this document) |
| **Breakdown / corrective maintenance** | Unplanned work to restore a failed or degraded service (Section 9 + runbook) |
| **WBS** | Work breakdown structure — hierarchical decomposition of all maintenance work (Section 5) |
| **RACI** | Responsible, Accountable, Consulted, Informed (Section 7) |
| **SEV1–SEV4** | Incident severity levels with response/restore targets (Section 8) |
| **RPO / RTO** | Recovery point objective (max acceptable data loss) / recovery time objective (max acceptable time to restore) |
| **3-2-1** | Backup rule: 3 copies, 2 media/locations, 1 offsite/offline |
| **PIR** | Post-incident review |
| **MOC** | Management of change (OT change-control process) |
| **DB1** | S7-1200 data block read by IMM-01 (`MachineData`) / OEE reference (`OEE_Data`) |
| **SO / WM / OP / OE / IS / GA** | System Owner / Web Maintainer / Operator-Shift Lead / OT-PLC Engineer / IT-Security / GitHub Org Admin |
| **LTS / EOL** | Long-term support / end of life |

## Appendix D — Approval and sign-off

| Role | Name | Signature / approval (email or ticket link) | Date |
| --- | --- | --- | --- |
| System Owner (plan, SLA, budget, risk acceptance) |  |  |  |
| Web Maintainer (accepts schedule and procedures) |  |  |  |
| OT / PLC Engineer (PLC interface scope and OT boundaries) |  |  |  |
| IT / Security (host, network, access, backup controls) |  |  |  |
| GitHub Organization Admin (repo rules, security features) |  |  |  |

*By signing, the System Owner confirms the scope, service targets, roles and budget basis in this plan. Targets remain proposed until the first 30-day baseline is reviewed.*
