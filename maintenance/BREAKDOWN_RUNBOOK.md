# Breakdown & Incident Runbook
## IMM-01 Injection Molding IoT Dashboard and S7-1200 OEE Monitor

| | |
| --- | --- |
| **Version** | 1.0 (2026-12-26) |
| **Use when** | A dashboard is down, degraded, stale, showing wrong/demo data, a backup/CI failure, unauthorized access is suspected, or a release must be rolled back |
| **Related** | `MAINTENANCE_PLAN.md` §8–§12, `BACKUP_RECOVERY_SECURITY.md`, `.github/ISSUE_TEMPLATE/incident.yml`, `templates/POST_INCIDENT_REVIEW.md` |
| **Companion commands** | `node maintenance/scripts/preventive-check.mjs` (healthy baseline) |

> **Golden rules**
> 1. **People and machine first.** If dashboard data is missing, stale or doubtful, tell the shift lead and use the machine HMI/local panel. Never delay a production or safety decision for a dashboard.
> 2. **These apps are read-only toward the PLC.** Never attempt PLC writes, safety tests, PLC reboots or TIA downloads as a web fix. OT owns PLC-side actions.
> 3. **Restore service, then fix root cause.** Roll back / restart / fail over to the documented fallback first; debug afterward.
> 4. **Preserve evidence before rebuilding.** Save logs/screenshots/copy of the bad file (redact secrets) before deleting or reinstalling.
> 5. **No secrets in tickets.** Never paste `.env` values, tokens, passwords, private keys or full real PLC network details into a public issue. Redact before attaching.
> 6. **Security exposure is not a normal bug.** If either app may be reachable from an untrusted network or a secret leaked, follow B8 and notify IT/Security privately.

---

## 1. Escalation contacts (fill in before go-live)

| Role | Primary | Backup / escalation | When to call |
| --- | --- | --- | --- |
| Web Maintainer (WM) | **TBD — name / phone / email** | **TBD** | First contact for all incidents; SEV1/SEV2 immediately |
| OT / PLC Engineer (OE) | **TBD** | **TBD** | Any PLC path, DB1, tag value or PLC network concern (IMM-01) |
| IT / Security (IS) | **TBD** | **TBD** | Host/network/firewall/proxy faults; suspected breach or secret leak |
| System Owner (SO) | **TBD** | **TBD** | SEV1/SEV2, production impact, budget/risk decisions, external communication |
| GitHub Org Admin (GA) | **TBD** | **TBD (second owner)** | Repo lockout, access loss, GitHub security settings, org compromise |
| Shift Lead / Operator (OP) | **TBD — shift board** | **TBD** | Reports faults; confirms fallback to machine HMI; verifies restore |

**Business hours:** local plant hours. **SEV1 after hours:** call WM then SO if the dashboard is formally designated production-critical; otherwise respond next business hour (confirm in System Owner sign-off).

## 2. Severity quick lookup

| Severity | Use when (examples) | Response | Workaround | Restore | Notify |
| --- | --- | --- | --- | --- | --- |
| **SEV1** | Production visibility lost; wrong data being used; security breach; host compromised; config/secrets lost | 15 min during production hours | 1 h | 4 h | SO, IS, OT, shift lead now |
| **SEV2** | Intermittent PLC/data loss; trends/WebSocket broken; one app down with a workaround; high vuln fix available | 1 business hour | 4 business hours | 1 business day | SO, WM, shift lead |
| **SEV3** | Minor bug, one page/doc issue, non-critical alert, backup warning with valid copy, medium vuln | 1 business day | Not required | Next monthly window or 5 business days | WM, SO in log |
| **SEV4** | Cosmetic, typo, docs, feature request | 3 business days | Not required | Backlog | Log only |

Unsure between two levels? **Choose the higher severity** and downgrade after triage with a note. When a production dashboard is unavailable and operators have no visibility, treat as SEV1 until the machine HMI fallback is confirmed.

## 3. First 15 minutes — every incident

1. **Confirm and make safe (OP/WM).** Tell the shift lead; if data is doubtful, switch to the machine HMI/local panel. Note the time and what operators see.
2. **Capture the basics (WM).**
   ```powershell
   # From the host (adjust port if changed)
   Invoke-RestMethod http://127.0.0.1:3000/api/health | ConvertTo-Json
   Invoke-RestMethod http://127.0.0.1:3000/api/snapshot | ConvertTo-Json -Depth 4
   Invoke-RestMethod http://127.0.0.1:3100/api/health | ConvertTo-Json
   Get-NetTCPConnection -LocalPort 3000,3100 -State Listen -ErrorAction SilentlyContinue |
     Select-Object LocalAddress,LocalPort,OwningProcess
   Get-Process node -ErrorAction SilentlyContinue | Select-Object Id,StartTime,CPU,WorkingSet64
   ```
   Save screenshots (dashboard header pill, error text, console/network tab) and recent logs. Redact secrets before attaching.
3. **Ask "what changed?"** Last deployment/release, dependency PR, settings edit, PLC/TIA change, firewall/proxy change, OS update, Node upgrade, host reboot, disk full, shift start. Check the latest commits/tags and change issues.
4. **Classify severity and open an incident issue** from `.github/ISSUE_TEMPLATE/incident.yml` (or a ticket if GitHub is unavailable). Assign an owner and notify per Section 2.
5. **Contain.** Stop the failing app if it is looping or exposing data; isolate the host if compromise is suspected (B8); pause non-urgent changes. Do not delete evidence.
6. **Diagnose with the matching scenario below**, restore, verify (Section 4) and close (Section 5).

**Mode reminder:** IMM-01 has a simulator (`SIMULATION` amber pill) and PLC mode (`PLC ONLINE` green / `PLC OFFLINE` red). OEE monitor is always a simulator/training HMI. If a production screen shows amber `SIMULATION` or demo OEE values, treat that as a data-integrity incident (B2), not a cosmetic issue.

---

## 4. Verification after any restore/fix

Run these checks from the host and from a client PC/tablet; record results in the incident ticket.

```powershell
# From repo root: full read-only check against running services
$env:IMM_URL = "http://127.0.0.1:3000"; $env:OEE_URL = "http://127.0.0.1:3100"
node maintenance/scripts/preventive-check.mjs --app all

# Or directly:
Invoke-RestMethod http://127.0.0.1:3000/api/health | ConvertTo-Json       # ok=true, connected=true, mode=plc (production)
Invoke-RestMethod http://127.0.0.1:3000/api/tags | ConvertTo-Json -Depth 2 # 33 tags, 8 alarms, 8 states
Invoke-RestMethod http://127.0.0.1:3000/api/snapshot | ConvertTo-Json -Depth 4  # fresh ts, badTags=[], plausible values
Invoke-RestMethod http://127.0.0.1:3100/api/health | ConvertTo-Json       # ok=true, tickMs=50
Invoke-RestMethod http://127.0.0.1:3100/api/state | ConvertTo-Json -Depth 3
```

- [ ] IMM `/api/health` returns `ok=true`; `mode` is correct for the environment; in production `connected=true`.
- [ ] IMM `/api/snapshot` timestamp is fresh, `badTags` empty, values plausible when compared with the machine HMI by OP/OE.
- [ ] IMM browser view shows the right pill, live trends update (WebSocket) and the ladder page opens.
- [ ] OEE `/api/health` OK, `/api/state` has `db`/`events`, monitor clock/counters advance, ladder book opens.
- [ ] No errors/exceptions flooding logs; memory/CPU normal; service survives a refresh and (where safe) a restart.
- [ ] Exposure check: only approved hosts/networks can reach ports 3000/3100 (and 102 from the IMM host).
- [ ] OP confirms the display is usable and fallback is no longer needed; ticket updated with restore time and evidence.

---

## 5. Scenario playbooks

### B1 — IMM-01 shows `PLC OFFLINE` / PLC connection errors

**Symptoms:** red `PLC OFFLINE` pill; `/api/health` → `connected=false`; `/api/snapshot.error` shows `PLC connection failed (ECONNREFUSED|ETIMEDOUT|...)`, `PLC communication error`, or read timeout. The backend retries every 2.5 s automatically.

**Check in order**

1. **Is PLC mode intended?** `Invoke-RestMethod http://127.0.0.1:3000/api/settings` (redact before sharing). Production should be `mode=plc`.
2. **Can the host reach the PLC?**
   ```powershell
   Test-Connection -ComputerName <PLC_IP> -Count 4
   Test-NetConnection -ComputerName <PLC_IP> -Port 102
   ```
   - Ping fails → network/power/PLC issue: **contact OE/OT**. Do not reboot the PLC or change switch/VLAN settings yourself.
   - Ping works, TCP 102 fails → PLC not listening, PUT/GET/protection change, firewall, or wrong IP. Contact OE for CPU-side; IS for host firewall outbound TCP 102.
3. **Verify connection settings** on the IMM Connection dialog or `data/settings.json`: IP, port 102, rack 0, slot 1. Note UI settings override `.env`; a stale `data/settings.json` with an old PLC IP is a common cause.
4. **What changed?** PLC replaced/re-IP'd, TIA download, CPU protection/PUT-GET disabled, DB1 optimized, firewall/VPN change, host moved network. Ask OE; check change log.
5. **Host firewall/service check:** confirm IMM service is running as the expected account (outbound TCP 102 allowed for that account/profile); check logs for the last successful connection timestamp.
6. **Optional controlled fallback:** only with shift-lead/SO approval and clear labeling may you switch to `sim` for demo/training. Never leave a production display on simulator; switch back as soon as PLC connectivity is restored.

**Fix and verify**

- Correct settings (UI **Save & Apply** or edit `data/settings.json` then restart service), or have OE enable PUT/GET and non-optimized DB1; IS opens only the scoped TCP 102 rule if that was the cause.
- Wait for green `PLC ONLINE` (retry 2.5 s), verify `/api/snapshot` fresh values and `badTags=[]`, and have OE/OP compare with the machine HMI.
- Expected side effect: history and derived KPI cycles reset on reconnect/mode change. Tell OP so an empty trend is not mistaken for a new fault.
- Escalate if not restored in 30 minutes: SEV1 path, OE + SO, keep operators on machine HMI.

### B2 — IMM-01 is connected but values are null, `Bad`, stale, or simulator data is showing

**Check**

1. **Pill and mode first:** amber `SIMULATION` means the dashboard is showing simulated values, not the machine. Open `/api/snapshot` and check `mode`, `connected`, `ts`, `badTags`, `error`.
2. **Simulator showing in production:** open **⚙ Connection** → select **Siemens S7-1200 PLC** → verify IP/port/rack/slot → **Save & Apply** (or correct `.env`/`data/settings.json` and restart). Only change PLC target with OE knowledge. Log as data-integrity incident; notify OP to use machine HMI until fixed.
3. **`connected=true` but `badTags` non-empty / null values:**
   - Confirm DB1 `MachineData` exists with **Optimized block access unchecked** (non-optimized).
   - Confirm field order, types and offsets match `injection-molding-iot/plc/LADDER.md` and `src/tags.js`; any DB1 reorder breaks reads.
   - Confirm CPU permits PUT/GET and protection level allows it; a firmware/TIA change can revoke it.
   - Confirm PLC response reaches the host; test with TIA/another approved S7 client (OE).
4. **Stale/frozen values while connected:** check `/api/snapshot.ts` and compare timestamps over 5 s; if `ts` advances but values do not, check PLC program/counter logic with OE. If `ts` is frozen, treat as B3 (app/WebSocket).
5. **Plausibility:** compare cycle time, shot count, temperatures/pressures with machine HMI. The simulator intentionally generates occasional warnings and ~2% reject rate — if those appear in PLC mode, suspect mode/config, not real machine alarms, until verified.

**Fix and verify:** apply the root-cause fix above; verify mode/connection/badTags/freshness; OP/OE sign off values against machine HMI. Record the duration operators relied on fallback. Open a follow-up issue if DB1/TIA docs need updating.

### B3 — Dashboard, API or WebSocket not updating; port in use; service down

**A. Is it the app, the browser or the network path?**

```powershell
# On the host
Invoke-WebRequest http://127.0.0.1:3000/api/health -UseBasicParsing | Select-Object StatusCode
Invoke-WebRequest http://127.0.0.1:3100/api/health -UseBasicParsing | Select-Object StatusCode
Get-NetTCPConnection -LocalPort 3000,3100 -State Listen -ErrorAction SilentlyContinue |
  Select-Object LocalAddress,LocalPort,OwningProcess
Get-Process node -ErrorAction SilentlyContinue | Select-Object Id,StartTime,CPU,WorkingSet64
```

- **Works on host but not from client PC/tablet:** check host bind (`HOST=0.0.0.0` required for LAN — only with approval), Windows firewall inbound rule for TCP 3000/3100 scoped to approved subnet, client network/VLAN, reverse proxy (502/504), URL/port changed.
- **REST updates but browser UI is frozen:** likely WebSocket or browser issue. Check browser console/network for `/ws` errors; hard refresh (Ctrl+F5); test another browser/PC; if only through reverse proxy, confirm `Upgrade`/`Connection` headers and WebSocket support are configured; if direct on host, restart the app service and retest with `preventive-check.mjs` (WebSocket init handshake).
- **Port already in use (`EADDRINUSE`):** identify the owner and decide.
  ```powershell
  Get-NetTCPConnection -LocalPort 3000 -State Listen | Select-Object LocalAddress,LocalPort,OwningProcess
  Get-Process -Id <PID> | Select-Object Id,ProcessName,Path,StartTime
  ```
  If it is an old/stuck Node process from this app, stop it and restart the service. If it is another application, do not kill it without owner approval: set a new port in `.env` (e.g., `PORT=3001` or `3101`), restart, update firewall/proxy/bookmark/uptime checks, and record the change.
- **App crashes or exits:** check service logs for stack traces; confirm Node.js version (supported: Node 24/26; manifests still allow >=18), `node_modules` present for IMM (`npm.cmd ci`), correct working directory and env. Start manually to capture errors, then fix and restart service.
- **Service not auto-starting after reboot:** verify service manager (NSSM/Windows Task Scheduler/systemd), service account, working directory, Node path and `.env` file access; start it, verify health, then fix the auto-start configuration and test a planned reboot in a window.

**B. Browser-only symptoms:** clear cache/hard refresh; check browser console for JS errors; verify the browser version is supported; try incognito/another client; confirm time/timezone only affects display labels, not data.

**Verify:** health OK from host and client, live snapshot/WebSocket updates, both pages/ladder load, uptime alert clears, OP confirms.

### B4 — OEE monitor page/API down, tests failing or generated docs drifted

Remember: OEE is simulator/training only. It is not a production outage unless the System Owner has separately approved a production use.

1. **Tests fail:**
   ```powershell
   cd s7-1200-oee
   node --test sim/oee-core.test.js sim/runtime.test.js
   ```
   Capture the first failure; check Node version (24/26), recent commits, and whether failures are deterministic. Do not change test expectations to hide a logic bug; revert the suspect commit/tag if needed (B10).
2. **Docs drift (CI `git diff --exit-code -- docs plc` fails):**
   ```powershell
   cd s7-1200-oee
   npm.cmd run docs
   ```
   If source (`plc/project.js`, `plc/networks.js`, `tools/build-docs.js`) changed intentionally, commit regenerated `docs/OEE_LADDER.md`, `docs/ladder.html`, `plc/OEE_Data_Tags.csv`, `plc/IO_List.csv` through a PR. If unexpected, find the source change or restore both source and generated files from the last good tag.
3. **Page/API 502/connection refused/EADDRINUSE:** check process and port 3100 (`Get-NetTCPConnection -LocalPort 3100`); stop stale Node process or choose another port (`$env:PORT=3101; npm.cmd start` / service env); verify `/api/health` (`tickMs=50`) and `/api/state`; inspect server logs for tick errors.
4. **Simulator state weird/stuck in demo:** use **Start fresh shift** in the UI or `POST /api/sim/fresh-shift`; this is simulator-only behavior and not a PLC issue.
5. **Verify:** `npm.cmd run build` passes; `/`, `/ladder.html`, `/docs/OEE_LADDER.md`, `/api/state` work; counters/clock advance.

### B5 — CI failure, Dependabot PR or GitHub security alert

1. **Read the failing job/step** (Actions run log). Reproduce locally from the repo root:
   ```powershell
   node maintenance/scripts/preventive-check.mjs
   ```
2. **Common CI failures**
   - `npm ci` lockfile mismatch → run `npm.cmd install` locally, commit updated `package-lock.json` through a PR.
   - Audit fails → check advisory, update dependency if safe; if no fix exists, follow risk-exception process (IS/SO, ≤90 days) and do not silently lower the gate.
   - OEE docs drift → see B4.
   - Smoke fails only in CI → read job log; check port/config/working directory; reproduce with `node maintenance/scripts/preventive-check.mjs --app imm --verbose`.
   - Actions runtime/action deprecated → update the action via Dependabot PR or manually, test on branch.
3. **Dependabot PR:** review release notes/changelog and CI evidence; major updates need local smoke/UAT and rollback tag. Security updates (especially high/critical) follow patch SLA, not the monthly wait.
4. **Secret scanning / unexpected token alert:** treat as a security incident (B8): identify scope, revoke/rotate immediately, remove from history with GitHub support/`git filter-repo` if required, audit access, document.
5. **Scheduled CI failed with no code changes:** likely runtime/dependency/upstream drift. Open a maintenance issue, capture the failed run, fix or pin with a PR, record in PM log.

### B6 — Host disk full, memory growth or OS/service failure

```powershell
Get-PSDrive C | Select-Object Used,Free
Get-CimInstance Win32_OperatingSystem | Select-Object FreePhysicalMemory,TotalVisibleMemorySize,LastBootUpTime
Get-Process node -ErrorAction SilentlyContinue | Sort-Object WorkingSet64 -Descending |
  Select-Object Id,StartTime,CPU,@{n='RSS_MB';e={[math]::Round($_.WorkingSet64/1MB,1)}}
```

- **Disk <15% free:** check log sizes, temp files, old backups, `node_modules` copies, Windows Update cache/old logs. Delete only logs older than retention and temp files you can identify; never delete the only backup copy or vault data. If <5% free or still shrinking, stop non-essential services with approval, expand disk/attach volume, and open a capacity ticket.
- **Memory growth / CPU loop:** capture process ID, start time, memory/CPU trend and logs for evidence; if it risks outage, restart the app service during approval (restart clears in-memory history; tell OP). Investigate leak/loop afterward; open a bug with evidence.
- **OS/service failure or host crash:** power/UPS check; restart host; verify services auto-start and health; check disk/event logs. If host hardware is suspect, move to spare host using B10/`BACKUP_RECOVERY_SECURITY.md` restore steps and open a hardware ticket.
- **Time drift:** ensure host time sync; wrong clock breaks log correlation and TLS. Fix via OS time service (IS).

### B7 — GitHub outage, account lockout or repository loss

- **GitHub outage:** running plant apps are unaffected. Do not force-push or rewrite history while GitHub is degraded. Work from a local clone/mirror; log PM/incident records locally and backfill. Confirm status on GitHub's status page before retrying.
- **Account lockout:** use the second organization owner or enterprise recovery process; use vaulted recovery codes; never create a replacement repo under an unverified/personal account.
- **Repository accidentally deleted/overwritten:** stop changes, restore from the latest verified mirror/archive (or GitHub restore if available within the plan), re-apply branch protection/security settings, compare commit SHAs/tags with release records, then resume. If a secret was in the lost/pushed content, rotate it.
- **Record:** capture timestamps and what was unavailable; post-incident review if RPO/RTO or production work was affected.

### B8 — Suspected unauthorized access, secret leak or internet exposure

**Treat as SEV1 security incident.**

1. **Do not paste exploit details, tokens, passwords or personal data into a public issue or chat.** Notify IS/SO by phone/private channel now; open a **private** security report/issue only if approved.
2. **Contain:** if the host may be compromised, isolate it from the network (IS decides: disable NIC/firewall block/pull VLAN) without wiping evidence; if the only issue is accidental internet exposure of an otherwise trusted instance, block the forwarding/proxy rule immediately and confirm from an external network that it is closed. Tell OP to use machine HMI if dashboards become unavailable.
3. **Preserve evidence:** copy relevant logs, settings, running processes, browser/proxy logs, screenshots; note who accessed what and when. Do not power off unless IS directs (memory evidence); do not reimage until approved.
4. **Revoke and rotate:** GitHub sessions, PATs, SSH/deploy keys, GitHub Apps, Actions secrets, collaborator access; host passwords/keys; `.env`/settings secrets; any credentials possibly exposed. Rotate before restoring service.
5. **Audit:** review GitHub audit log, commits, releases, workflow changes, new collaborators/webhooks; host logins, firewall changes, scheduled tasks/services; PLC IP/target settings changes. Check whether web-accessible no-auth endpoints allow settings changes (IMM `/api/settings` can retarget PLC polling; OEE POST only mutates simulator state).
6. **Recover from known-good:** restore from a clean release tag and clean config backup; scan host; verify health and access matrix (B3/B10). Keep exposure closed until IS confirms controls.
7. **Report and review:** follow company incident process and any regulatory/notification duties; complete a post-incident review (Section 6) and update risk register/controls.

### B9 — Corrupted or wrong configuration (`data/settings.json`, `.env`, wrong source)

**Symptoms:** startup warning `[settings] could not read data/settings.json`, unexpected simulator mode in production, wrong PLC IP, port conflict, API 400 on settings.

1. **Stop the IMM service** if it is showing wrong data; tell OP to use machine HMI.
2. **Preserve the broken file** (copy to a dated `.bak` outside the repo if it does not contain secrets, or into the encrypted vault; never commit it).
3. **Restore from vault** the last known-good `data/settings.json` and `.env` values; if no backup exists, delete `data/settings.json` so IMM falls back to valid `.env`/defaults, or apply valid settings via the Connection dialog. Validation limits: port 1–65535, rack 0–7, slot 0–31, poll 200–10000 ms; invalid JSON/file causes a logged warning and fallback to env/defaults.
4. **Start service and verify** `/api/settings`, `/api/health`, mode/connection and live values (Section 4). Confirm with OE that the PLC target is the intended one before OP relies on the display.
5. **Prevent repeat:** check file permissions/antivirus/editing process; ensure `.gitignore` still excludes it; confirm monthly config restore test (PM-M-02) catches gaps.

### B10 — Release rollback (bad deployment or upgrade)

**Goal:** restore the last known-good release quickly; fix forward afterward.

```powershell
# From the repo (or a release working copy on the host)
git fetch --tags --prune
git tag --sort=-creatordate | Select-Object -First 10     # identify last known-good tag, e.g. v1.0.0
git status                                               # working tree must be clean; do not stash secrets into Git
git checkout --detach v1.0.0                             # roll back code

# IMM-01 only: reinstall exactly the lockfile dependencies for that tag
cd injection-molding-iot
npm.cmd ci --omit=dev
cd ..

# Restore config only if the change touched it (from vault), never a config known to be compromised.
# Restart the app service(s) using the approved service manager, e.g.:
#   Restart-Service <IMM-service-name>; Restart-Service <OEE-service-name>

# Verify (Section 4), then update ticket and notify OP/SO.
```

- **OEE:** no npm dependencies — checkout is enough, then restart. Run `npm.cmd test` in `s7-1200-oee` if there is time; smoke checks are mandatory.
- **Service file location:** if the service runs from a separate deployment folder (not this clone), roll back in that folder or use a second worktree and repoint the service only during the approved window. Confirm the actual path first with `Get-CimInstance Win32_Service` / NSSM/Task Scheduler.
- **After service restore:** keep the ticket open; create a forward-fix branch/PR from `main` with the failing change identified and a regression test where possible. Return service working copy to `main` after the fixed release is deployed.
- **Expected time:** staging rehearsal ≤30 min (PM-Q-05); production rollback target inside the SEV1 4-hour restore window. If rollback fails or takes >30 min, switch to the spare host/restore procedure and escalate to SO/IS.

### B11 — Operator reports "the dashboard is lying" (data integrity)

1. Treat as **SEV1/SEV2** if production decisions are being made from it. Tell shift lead to use the machine HMI immediately.
2. Capture screenshots and `/api/snapshot`; check pill/mode (B2), last `ts` freshness, `badTags`, recent config/PLC/TIA changes, and whether another viewer sees the same values.
3. Compare with machine HMI and, if available, PLC online values in TIA (OE). Do not adjust the process based on the dashboard until verified.
4. Fix root cause (mode, DB1, stale WebSocket/proxy, wrong host, etc.); verify Section 4 with OP/OE sign-off; record duration and impact in the incident ticket; add a detection check/test if this was not caught by PM.

---

## 6. Closing an incident and post-incident review

**Close only when:** service verified (Section 4), operator confirms, follow-up issues are created with owners, and the timeline/restore time is recorded. Update the maintenance log and monthly report inputs.

**Post-incident review (PIR)** — required for SEV1 within 5 business days, SEV2 within 10; use `templates/POST_INCIDENT_REVIEW.md`:

- **When/where/who:** date, duration, detection method, responders, affected app/users.
- **Impact:** downtime, wrong-data duration, operator fallback used, security/data impact, SLA against targets.
- **Timeline (local time):** detection → response → containment → root cause found → restore → close.
- **Root cause:** technical and contributing factors (avoid blame; focus on system conditions). Use "5 whys" if helpful.
- **What went well / what was hard:** detection speed, runbook clarity, backup access, communication.
- **Actions:** fix, test added, runbook/plan updated, monitoring added, training, owner and due date. Link follow-up issues.
- **Update risk register** if a new risk or changed rating emerged; re-approve at quarterly review.

**Status-update template (comment on incident issue):**

```text
[SEV?] [Investigating|Identified|Mitigating|Monitoring|Resolved] — <local time>
Impact: <who/what is affected; fallback in use (machine HMI)>
Current status: <what we know; what is being tried>
Workaround: <none / machine HMI / other>
Next update: <local time>    Owner: <name>
```

**Incident issue template quick fields:** severity, app, detected time, impact/symptoms, current status, actions/workaround, confirmations (machine HMI fallback, no secrets). Use `.github/ISSUE_TEMPLATE/incident.yml`.

---

## 7. Diagnostic quick-command sheet

```powershell
# Read-only health of both running apps (default ports)
Invoke-RestMethod http://127.0.0.1:3000/api/health | ConvertTo-Json
Invoke-RestMethod http://127.0.0.1:3100/api/health | ConvertTo-Json

# IMM: settings, tags, snapshot, history (redact before sharing)
Invoke-RestMethod http://127.0.0.1:3000/api/settings | ConvertTo-Json
(Invoke-RestMethod http://127.0.0.1:3000/api/tags).tags.Count
$s = Invoke-RestMethod http://127.0.0.1:3000/api/snapshot
$s.ts; $s.mode; $s.connected; $s.error; $s.badTags
$s.kpis | ConvertTo-Json

# OEE: state summary (no giant JSON dump)
$st = Invoke-RestMethod http://127.0.0.1:3100/api/state
$st.mode; $st.autoCycle; $st.db.oeePct; $st.db.totalCount; $st.events.Count

# Host/process/ports
Get-NetTCPConnection -LocalPort 3000,3100,102 -ErrorAction SilentlyContinue |
  Select-Object LocalAddress,LocalPort,RemoteAddress,State,OwningProcess
Get-Process node -ErrorAction SilentlyContinue | Select-Object Id,StartTime,CPU,WorkingSet64
Get-PSDrive C | Select-Object Used,Free
Get-Service | Where-Object { $_.Name -match 'IMM|OEE|node|nssm' } | Select-Object Name,Status,StartType

# PLC path from the IMM host
Test-Connection -ComputerName <PLC_IP> -Count 4
Test-NetConnection -ComputerName <PLC_IP> -Port 102

# Repo/pack health
node maintenance/scripts/preventive-check.mjs --app all
```

**Useful log messages (IMM):** `[plc] connected to <ip>:102 (rack 0, slot 1)`; `[plc] connect failed: ...`; `[plc] connection lost: ...`; `[settings] applied: ...`; `[settings] could not read data/settings.json: ...`.

**Do not:** run `npm install` on a production host without the lockfile/change window; delete `data/settings.json` while debugging (copy first); expose ports to "test quickly"; restart the PLC; enable simulator mode on a production display without approval and clear labeling; reimage a suspected compromised host before IS preserves evidence.
