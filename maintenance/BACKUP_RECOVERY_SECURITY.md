# Backup, Disaster Recovery & Security Guide
## IMM-01 Injection Molding IoT Dashboard and S7-1200 OEE Monitor

| | |
| --- | --- |
| **Version** | 1.0 (2026-12-26) |
| **Owner** | Web Maintainer (WM) executes; IT/Security (IS) oversees and audits; System Owner (SO) accepts residual risk and funds storage/UPS |
| **Related** | `MAINTENANCE_PLAN.md` §10, §14; `BREAKDOWN_RUNBOOK.md` B8, B9, B10; `SECURITY.md`; `GITHUB_SETUP.md` |
| **Task links** | PM-W-03 (weekly verify), PM-M-02 (monthly config restore), PM-Q-01 (quarterly DR), PM-A-02 (annual rebuild), PM-Q-02 (access review), PM-Q-06 (exposure test) |

> **Scope in one line:** protect source, configuration, secrets and the ability to rebuild both apps; keep unauthenticated dashboards off untrusted networks; be able to restore service within 4 hours (SEV1) and rebuild the host within 1 business day with spare hardware. In-memory IMM history/alarms and OEE simulator state are **not** backed up — they are lost on restart by design.

---

## 1. What is protected (and what is not)

| Item | Why it matters | Backup? | Where / how |
| --- | --- | --- | --- |
| Source code, workflows, docs, tests, lockfiles | Rebuild both apps and CI | **Yes** | GitHub primary + local bare mirror + encrypted offsite archive |
| IMM runtime config `data/settings.json` | PLC target, poll rate, source mode | **Yes** | Encrypted vault; daily/on-change copy; monthly restore test |
| IMM `.env` values and service/process environment | Ports, bind address, PLC defaults | **Yes** | Encrypted vault (values only; `.env.example` is in Git) |
| Host build notes, service definitions, firewall/proxy/TLS/SSO config (if used) | Rebuild/cut over host or proxy | **Yes** | Vault/IT config repository; export on change, verify quarterly |
| Accounts, recovery codes, vault access | Recover GitHub/host/vault | **Yes** | Vault with break-glass escrow (IS/SO); at least two GitHub owners |
| Maintenance records / drill evidence | Audit, trend, legal/policy | **Yes** | Monthly exports; 12 months rolling, 3-year archive (or site policy) |
| OEE generated docs/CSVs | Reviewed/printable ladder reference | **Yes** (in Git) | Regenerate from `plc/project.js`, `plc/networks.js`; CI drift guard |
| IMM 15-min history, active alarms, derived KPIs | Operational visibility only | **No** | In process memory; reset on restart/reconnect (expected) |
| OEE simulator state/events | Demo/training only | **No** | In process memory; fresh demo shift preloaded on restart |
| PLC program / TIA project | Machine control logic | **OT owns** | Backed up separately under OT change control; not in this web repo |

---

## 2. Backup matrix and retention

| Backup set | Contents | Method / tool | Frequency | Retention | Encryption / access | Owner | Verification |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **B1 — GitHub repository** | All source, workflows, docs, maintenance pack | GitHub + required PR/CI | Continuous (every merge) | Full history | GitHub access controls + MFA | GA / WM | CI; branch protection |
| **B2 — Local bare mirror** | Complete Git history, tags, branches | `git clone --mirror` / `remote update --prune` to a separate disk/folder | Weekly (e.g., Friday after last merge) | 12 weekly restore points if snapshotted; otherwise current mirror | Restricted folder ACL + disk encryption (BitLocker) | WM | `git fsck --full`; newest commit/tag check (PM-W-03) |
| **B3 — Encrypted offsite archive** | Archive of repo mirror + config/vault export | 7-Zip/approved tool AES-256 → approved cloud/offline drive | Weekly (repo) + monthly (full) | 12 weekly, 12 monthly, 1 annual | AES-256; password/keys in vault + IS escrow; offline/immutable copy | WM / IS | Checksum + test restore (PM-Q-01) |
| **B4 — Runtime config** | `data/settings.json`, `.env` values, service definitions | Encrypted vault + daily/on-change encrypted backup | On every change and at least daily while changed | 30 daily, 12 monthly | Vault access + MFA; no plaintext copies left in temp/downloads | WM | Monthly restore test (PM-M-02) |
| **B5 — Network/proxy/host config** | Firewall rules, reverse proxy/TLS/SSO config, OS build notes, service settings | IT config backup + vault export | On change + quarterly | Per IT policy (≥12 months) | IS-controlled | IS | Quarterly DR + change review |
| **B6 — Accounts/recovery** | GitHub recovery codes, org owner backup, vault break-glass | Vault item / sealed escrow | On change + quarterly review | Current | IS/SO break-glass; audit access | GA / IS | Quarterly access review (PM-Q-02) |
| **B7 — Records** | Monthly reports, logs of drills, access reviews, PIRs | Export from issues/workbook/templates to encrypted archive | Monthly | 12 months rolling; 3 years archive | Encrypted archive | WM | Annual archive verify (PM-A-05) |

**Retention notes:** adjust to company policy if stricter. Do not delete the only valid copy during disk cleanup. Retain at least one monthly full archive before deleting weekly sets. If a backup contains a secret that has leaked, rotate the secret first; do not rely on deleting the backup alone.

---

## 3. 3-2-1 rule mapping

| Rule | How this plan satisfies it | Minimum acceptable fallback |
| --- | --- | --- |
| **3 copies** | GitHub repo (B1) + local bare mirror (B2) + encrypted offsite/offline archive (B3); config in vault (B4) + daily encrypted backup + monthly archive | GitHub + local mirror + one encrypted offline copy |
| **2 different media/locations** | GitHub cloud + plant host local disk + removable/offsite cloud/offline drive | Two locations, one offline |
| **1 offsite/offline or immutable** | Weekly/monthly encrypted archive copied offsite or to write-once/offline media; secrets in vault | At least one offline encrypted copy that ransomware/host loss cannot reach |

**Ransomware/compromise rule:** backups reachable with the host's normal credentials can be encrypted by malware. Keep at least one offline/immutable copy and do not store the backup decryption key on the same host.

---

## 4. Recovery objectives

| Scenario | RPO (max data loss) | RTO (max time to restore) | How |
| --- | --- | --- | --- |
| IMM config corrupted (B9) | ≤ 24 h after change (aim: last change) | ≤ 1 hour | Restore `data/settings.json`/`.env` from vault; restart; verify |
| Bad release — rollback (B10) | 0 (tagged release) | ≤ 30 min staging rehearsal; production within SEV1 4 h window | Checkout previous tag, `npm ci` for IMM, restart, verify |
| Source repo lost from GitHub (B7) | ≤ 7 days for off-GitHub mirror; GitHub history otherwise | ≤ 4 hours | Clone from mirror/archive, push to new repo, re-apply protections |
| App/service failure with healthy host | 0 persisted config (in-memory history lost) | ≤ 4 hours (SEV1); usually minutes | Restart/rollback/fix config; simulator not a production substitute |
| Full host failure (spare available) | Config ≤ 24 h; repo ≤ 7 days; in-memory data N/A | **≤ 1 business day** (8 business hours) | Rebuild on spare host per Section 6.3 |
| Full host failure (hardware must be bought) | Same | ≤ 2 business days, subject to procurement | Restore on temporary VM/PC if approved; order hardware |
| Security compromise | Evidence preserved; restore from known-good pre-compromise backup | Per IS direction; service restore ≤ 4 h if safe | Isolate, revoke/rotate, rebuild from clean media (runbook B8) |

These are **targets**, tested at PM-M-02, PM-Q-01 and PM-A-02. If a drill misses a target, record the gap, assign an action and re-test.

---

## 5. Backup procedures

> Run backup jobs under the Web Maintainer account with least privilege. Store backup passwords/keys in the vault, never in scripts, scheduled-task arguments, Git or tickets. Use `placeholder` paths below and record the real paths in the vault asset note.

### 5.1 Local bare mirror of the repository (weekly, B2)

First time:

```powershell
# Choose a folder outside the working repo, ideally on a different physical disk
$mirror = "D:\MaintenanceBackups\repo.git"
git clone --mirror https://github.com/<owner>/<repo>.git $mirror
# Restrict NTFS permissions to WM/IS service accounts and enable BitLocker on D:
```

Weekly update + verification (include in PM-W-03 or your scheduler):

```powershell
$mirror = "D:\MaintenanceBackups\repo.git"
git --git-dir=$mirror remote update --prune
git --git-dir=$mirror fsck --full
git --git-dir=$mirror log -1 --format="%H %ci %s" main
git --git-dir=$mirror tag --sort=-creatordate | Select-Object -First 5
```

Expected: `remote update` succeeds, `fsck` reports no errors, newest commit matches `main` on GitHub (or the last merged commit), and recent tags are present. Log date/result/checksum in the maintenance log. If the remote URL is unreachable because of a GitHub outage, retry later and record the exception (B7).

### 5.2 Encrypted offsite archive (weekly/monthly, B3)

Use an approved encryption tool. Example with 7-Zip (AES-256, encrypted headers — password is prompted, not stored in command history):

```powershell
$stamp = Get-Date -Format "yyyyMMdd"
$src   = "D:\MaintenanceBackups\repo.git"
$out   = "E:\OffsiteStaging\repo-$stamp.7z"
7z a -t7z -mhe=on -mx=5 $out $src
Get-FileHash $out -Algorithm SHA256 | Out-File "$out.sha256.txt"
# Upload/copy $out + checksum to the approved offsite/cloud location or offline drive.
# After confirming the copy, keep only the configured number of weekly/monthly sets.
```

- Verify the offsite copy's checksum after upload.
- At least one copy must be offline/immutable (write-once drive, air-gapped NAS, or immutable cloud bucket) and not reachable with the plant host's day-to-day credentials.
- Monthly archive also includes B4 config export and B7 records (encrypted in the same archive or a separate encrypted container).

### 5.3 Runtime configuration (on change + daily once changed, B4)

Store the **values** in the approved vault using one item per file (e.g., `IMM-01 settings.json`, `IMM-01 .env`) plus an encrypted file backup for bulk restore. At minimum capture:

- `injection-molding-iot/data/settings.json` (full JSON — connection settings, not app secrets by default, still treat as sensitive)
- `injection-molding-iot/.env` values or the process/service environment overrides, if used
- Service definitions (NSSM parameters / Task Scheduler XML / systemd unit), reverse proxy config, firewall rule export
- Host build notes: OS version, Node.js version (`node --version`), install paths, service account name

```powershell
# Manual capture example — write directly into the vault or an encrypted container, then remove local temp copies
$stamp = Get-Date -Format "yyyyMMdd-HHmm"
$stage = Join-Path $env:TEMP "imm-config-$stamp"
New-Item -ItemType Directory -Force $stage | Out-Null
Copy-Item ".\injection-molding-iot\data\settings.json" $stage -ErrorAction SilentlyContinue
Copy-Item ".\injection-molding-iot\.env" $stage -ErrorAction SilentlyContinue
# -> Add these to the vault / encrypt with approved tool and upload.
# -> Delete $stage after confirmed upload:
# Remove-Item $stage -Recurse -Force
```

> Delete staging files after upload. Never leave plaintext config backups in shared folders, OneDrive sync folders with broad access, downloads folders or email. Do not commit them; `.gitignore` blocks them, and CI hygiene checks tracked files.

### 5.4 Backups when something changes

| Change | Action |
| --- | --- |
| `data/settings.json` / `.env` edited | Update vault item + encrypted backup the same day; note in change ticket |
| Release/deploy | Tag release; mirror update on next schedule or immediately for major upgrades |
| Firewall/proxy/TLS change | Export config; store in IT config backup/vault; note in change ticket |
| New collaborator/owner/key | Access review note; recovery codes updated if owner changes |
| Host rebuild/replacement | New host build note in vault; verify backups/service definitions before go-live |

---

## 6. Restore procedures

### 6.1 Restore IMM configuration — monthly test and real recovery (B9)

**Test (PM-M-02, staging, never overwrite production config to test):**

1. Create a temp data folder or copy the project to a staging folder; restore `settings.json` and `.env` values from the vault into it.
2. Start IMM in simulator mode on a spare port (e.g., `PORT=3900`, `HOST=127.0.0.1`, `PLC_MODE=sim`) using the restored settings (or validate JSON with `Invoke-RestMethod`/`Get-Content` if settings point to a real PLC — do not probe the PLC from staging unless approved).
3. Check `/api/health` and `/api/settings` show the expected config; compare key fields (mode, host, port, rack, slot, pollMs) with the vault record.
4. Delete the temporary copies/secrets. Record date, operator, result, duration and any gap.

```powershell
# JSON validity check (no secrets printed)
Get-Content .\injection-molding-iot\data\settings.json -Raw | ConvertFrom-Json |
  Select-Object mode,host,port,rack,slot,pollMs
```

**Real recovery on host:**

1. Stop the IMM service. Tell OP to use machine HMI if production display is affected.
2. Preserve the broken file in the vault/quarantine (do not commit it).
3. Restore `data/settings.json` from vault; recreate `.env` with the service account's ACL if missing; confirm the target PLC with OE.
4. Start the service; verify Section 6.4; confirm with OP/OE; close ticket/log entry.

**No backup available:** delete/rename `data/settings.json` so IMM falls back to `.env`/defaults, or apply valid values through the Connection dialog; verify the PLC target before production use; document root cause (why backup was missing) and fix the backup process.

### 6.2 Restore repository and run both apps from backup (quarterly PM-Q-01)

```powershell
# 1. Restore from local mirror (or extract the offsite encrypted archive first)
$restoreRoot = "D:\RestoreDrill\$(Get-Date -Format 'yyyyMMdd')"
git clone --no-hardlinks "D:\MaintenanceBackups\repo.git" "$restoreRoot\app"
cd "$restoreRoot\app"
git remote -v
git log -1 --format="%H %ci %s"
git tag --sort=-creatordate | Select-Object -First 5

# 2. Install IMM from the lockfile (requires network access to npm registry or approved cache)
cd injection-molding-iot
npm.cmd ci
npm.cmd audit --omit=dev --audit-level=high

# 3. Run OEE tests + docs check
cd ..\s7-1200-oee
node --test sim/oee-core.test.js sim/runtime.test.js
node tools/build-docs.js
# In a Git checkout, verify no drift:
git -C .. diff --exit-code -- s7-1200-oee/docs s7-1200-oee/plc

# 4. Staging start on spare ports (read-only checks; do not touch production or real PLC unless approved)
cd ..\injection-molding-iot
$env:PORT="3900"; $env:HOST="127.0.0.1"; $env:PLC_MODE="sim"; $env:POLL_MS="500"
Start-Process node -ArgumentList "server.js" -WorkingDirectory (Get-Location) -WindowStyle Hidden
cd ..\s7-1200-oee
$env:PORT="3901"; $env:HOST="127.0.0.1"
Start-Process node -ArgumentList "sim\server.js" -WorkingDirectory (Get-Location) -WindowStyle Hidden

# 5. Read-only verification from repo root
cd ..
$env:IMM_URL="http://127.0.0.1:3900"; $env:OEE_URL="http://127.0.0.1:3901"
node maintenance/scripts/preventive-check.mjs --app all
```

Record: backup source/date, commit/tag restored, test results, start time, verification time, total **RTO**, data gap **RPO**, issues found. Stop the staging Node processes after the drill and never leave staging instances running with production credentials. If the production host is lost, repeat on the spare host, restore config from vault, point `IMM_URL`/`OEE_URL` to production ports, and confirm from client PCs.

### 6.3 Full host rebuild checklist (PM-A-02, spare host or approved outage)

1. **Prepare:** current OS patches, Node.js 24 or 26 installer (verified checksum), Git (if deploying via clone) or backup media, vault access, service account credentials, firewall/proxy config.
2. **Harden OS:** dedicated non-admin service account, EDR/antivirus, OS updates, time sync, BitLocker, restrict RDP/management to admin network, default-deny inbound firewall.
3. **Install runtime:** Node.js; Git if needed; confirm `node --version` and `npm.cmd --version`.
4. **Restore code:** clone from GitHub or mirror, checkout the approved release tag; `npm ci` in `injection-molding-iot`; OEE needs no install.
5. **Restore config:** `data/settings.json`, `.env` from vault with ACL restricted to service account/admins; service wrapper (NSSM/Task Scheduler/systemd) configured for auto-start and log rotation.
6. **Start services:** IMM and OEE bound to the approved address; verify `Get-NetTCPConnection` and health endpoints locally.
7. **Network:** firewall rules scoped to approved hosts/subnets; reverse proxy if applicable; confirm no direct internet exposure; restore monitoring/uptime checks.
8. **Validate:** run Section 6.4 from host and client PC; OP/OE compare IMM values with machine HMI; OEE label demo-only; test reboot auto-start.
9. **Record:** rebuild report, versions, RTO actual vs target, deviations, approvals; decommission/wipe old host per Section 9.7.

### 6.4 Post-restore verification (use after every restore/drill)

```powershell
$env:IMM_URL="http://127.0.0.1:3000"; $env:OEE_URL="http://127.0.0.1:3100"
node maintenance/scripts/preventive-check.mjs --app all
```

- [ ] IMM `/api/health`: `ok=true`, `connected=true`, correct `mode`, expected `pollMs`.
- [ ] IMM `/api/tags`: 33 tags, 8 alarms, 8 states; `/api/snapshot` fresh timestamp, `badTags=[]`, plausible values.
- [ ] IMM UI loads, live values/trends update over WebSocket, connection dialog works.
- [ ] OEE `/api/health` (`tickMs=50`), `/api/state` (`db`, `events`), UI + ladder book load; tests passed during restore.
- [ ] Host ports/listeners match the access matrix; untrusted client cannot reach 3000/3100; TCP 102 only from IMM host (if PLC mode).
- [ ] Service restarts automatically after reboot (drill only); logs show no errors.
- [ ] OP confirms usability; record RTO/RPO and evidence.

---

## 7. Backup verification and drill schedule

| When | Activity | Task | Pass criteria | Evidence |
| --- | --- | --- | --- | --- |
| Weekly | Mirror updated, `fsck`, newest commit/tag; offsite archive present; config vault current | PM-W-03 | Mirror ≤7 days old; archive checksum verified; no errors | Log entry / screenshot |
| Monthly | Restore IMM config from vault on staging; Vault/key access confirmed by backup person | PM-M-02 | Restore succeeds; fields match; temp copies deleted | Restore record |
| Quarterly | Full repo/config restore to clean folder/spare; run tests/smoke; access review | PM-Q-01 + PM-Q-02 | Apps start and pass checks; RTO/RPO recorded | DR report |
| Annually | Rebuild host from scratch/spare; archive restore; renewals; security/OT review | PM-A-02, PM-A-05, PM-A-03 | Rebuild verified; RTO/RPO met or remediation plan; archive readable | Rebuild report |
| After any incident | Verify the backups used/affected; add gap to risk register | Closure/PIR | Actions owned and dated | PIR |

**Drill report fields:** date, cadence/task ID, performers, backup source + timestamp, restored release tag, start/end time (RTO), newest data timestamp vs incident time (RPO), test results, gaps, actions/owners/due dates, signature.

---

## 8. Security model and controls

### 8.1 Trust boundaries and data flow

```text
[GitHub: repo, CI, issues, secrets/alerts]  <--TLS-->  [Maintainer browser / GitHub Actions]
          | source only (no runtime secrets)                    |
          v                                                     v (deploy via PR + window)
[Plant host: IMM-01 :3000 / OEE :3100]  <--HTTPS/TLS + SSO if remote--  [Reverse proxy]  <--  [Approved client PCs/tablets]
          | S7comm TCP 102, PUT/GET, read-only (IMM only)          ^
          v                                                        |
[Siemens S7-1200 PLC — DB1 MachineData, OT network]       [Untrusted LAN / Internet: BLOCKED by default]
          ^
[Vault + encrypted backups: local / offline / offsite]
```

- **Untrusted:** internet and any LAN segment not explicitly approved. **Trusted:** localhost, approved OT VLAN/subnet, plant host admin network, GitHub over TLS, vault.
- Both apps currently have **no login**. Anyone who can reach ports 3000/3100 can view data; anyone who can POST to IMM `/api/settings` can change the PLC target/poll settings (service disruption or wrong data risk); anyone who can POST to OEE simulator endpoints can alter simulator state (demo only). This is acceptable **only** on localhost/trusted OT LAN with firewall restrictions, or behind an authenticated TLS reverse proxy.

### 8.2 Application security baseline and known gaps

| Control area | Current state (baseline) | Required action / condition |
| --- | --- | --- |
| Authentication / authorization | None on either app | Keep localhost/OT VLAN; if broader access is needed, add reverse proxy with TLS + SSO/MFA and group-based authorization; never internet-exposed |
| Transport encryption | Plain HTTP on localhost/LAN | TLS terminates at reverse proxy if remote/LAN-untrusted access is required; use internal PKI/company cert; renewals PM-A-04 |
| PLC writes | IMM has no write methods (read-only); `nodes7` wrapper exposes only read/drop | Preserve; any PLC write feature requires new risk assessment, OT approval, design review |
| Settings/API mutation | IMM `/api/settings` POST unauthenticated; OEE POSTs mutate simulator only | Firewall/proxy restriction; do not expose; validate JSON/limits already implemented (port, rack, slot, poll) |
| Secrets in repo | `.gitignore` covers `.env`, settings, logs, keys, backups; CI hygiene/secret scan | Enable GitHub secret scanning + push protection; never bypass with `git add -f`; rotate on any exposure |
| Dependency risk | IMM: express/ws/dotenv/nodes7 pinned by lockfile; audit 0; OEE zero deps | Dependabot, audit gate, monthly patches, lockfile-only installs (`npm ci`) |
| Headers / cookie / CSRF | OEE static server sends `nosniff` and no-cache/no-store JSON; no CSRF tokens because no auth/session; IMM relies on Express defaults with `x-powered-by` disabled | Add HSTS/CSP/security headers and CSRF protection if auth/cookies are added at the proxy; verify after proxy changes |
| Logging / audit | App console logs (settings applied, PLC connect/loss), GitHub audit and Actions logs | Ship/rotate logs to restricted location; proxy access logs if used; never log secrets |
| Error handling / information leak | Generic 500 text; API errors concise; no stack traces returned in production | Keep debug/verbose stack traces out of public responses; restrict log access |
| Availability / DoS | Single process, no rate limiting; poll loop is server-side | Firewall restrict clients; reverse proxy rate limiting if exposed to wider LAN; 4h SEV1 restore target |
| Safety | Not a safety system; OEE simulator/training only | Preserve notices; OT risk assessment annual; operators use machine HMI when in doubt |

### 8.3 GitHub security checklist (enable in GITHUB_SETUP.md)

- [ ] MFA required for all members; at least **two organization owners**; recovery codes stored in vault.
- [ ] Replace `@YOUR_GITHUB_USERNAME` in `.github/CODEOWNERS`; enable code-owner review only if a second reviewer/team exists.
- [ ] Protect `main`: PR required, required CI checks (`OEE tests & docs`, `IMM-01 tests & smoke`, `Maintenance pack & repo hygiene`), branches up to date, no force push, no deletion. Solo maintainer: do not enable a rule that blocks self-merge; keep PR + CI mandatory.
- [ ] Dependabot alerts **on**; Dependabot security updates **on** (where available); grouped version PRs via `.github/dependabot.yml`.
- [ ] Secret scanning **on**; push protection **on** (where plan supports); private vulnerability reporting **on** if available.
- [ ] CodeQL default setup **on** for JavaScript/TypeScript (where plan supports); review alerts weekly.
- [ ] Actions: allow select actions/verified creators or GitHub only; default `GITHUB_TOKEN` read-only; no repository secrets unless a workflow truly needs them; environment protection if deployments are added later.
- [ ] Repository outside collaborators: none, or approved and reviewed quarterly; deploy keys/PATs minimal and rotated.
- [ ] Release tags and CHANGELOG maintained; no force-push to `main`; protected tags optional.
- [ ] Security policy (`SECURITY.md`) contact filled before publishing; audit log reviewed quarterly (PM-Q-02).

### 8.4 Host and network hardening checklist

- [ ] Dedicated non-admin service account runs Node services; admin accounts only for maintenance, MFA where supported.
- [ ] OS patched monthly (critical ≤7 days); Node.js on supported LTS line; unused services/ports disabled.
- [ ] Host firewall default-deny inbound; allow 3000/3100 only from approved subnets/hosts; allow outbound TCP 102 only to the PLC IP (IMM host); no direct internet inbound.
- [ ] No RDP/SSH/management ports exposed to internet; remote admin via VPN/bastion only.
- [ ] BitLocker/disk encryption on host and backup disks; EDR/AV running and monitored; USB access per IT policy.
- [ ] Time sync configured; logs rotated/restricted; UPS installed and tested annually; spare hardware defined.
- [ ] Hosts/services bound to `127.0.0.1` unless LAN access is approved; `HOST=0.0.0.0` documented in change record with firewall rule.
- [ ] Reverse proxy (if used): TLS 1.2+, valid certificate with renewal reminder, SSO/MFA, access logs, WebSocket `Upgrade`/`Connection` headers, security headers, only proxy ports exposed (not 3000/3100 directly), tested from untrusted LAN.
- [ ] OT: PLC on segregated VLAN; TCP 102 restricted to IMM host and approved OT tools; TIA/PLC project backups under OT control; OEE simulator clearly labeled and not connected to production PLC.
- [ ] Monitoring: uptime checks for both `/api/health`; alerts to WM/IS; backup job failures alerted; disk/memory thresholds; no secrets in alert messages.
- [ ] Backup encryption keys/passwords stored in vault/escrow, not on the host, not in scripts; offline/immutable copy exists.

### 8.5 Secrets management

1. Inventory secrets (GitHub tokens/keys, vault, backup encryption password, service account passwords, proxy/TLS private keys, PLC/network credentials if any). Record owner, location, last rotation, next review — **not the secret value** — in the vault.
2. Store in the approved vault only. `.env.example` contains only non-secret defaults.
3. Limit access to WM/IS and named backup; break-glass in sealed escrow held by SO/IS.
4. Rotate on role change, suspicion of exposure, vendor requirement, or at least annually for high-value credentials; review quarterly (PM-Q-02).
5. If a secret leaks: **rotate first**, then remove from Git history (GitHub support/`git filter-repo`), audit usage, document in PIR. Deleting the commit/force-push is not sufficient because copies/caches may exist.
6. Never put secrets in GitHub issue forms, screenshots, logs, scheduled task command lines, or unencrypted backup staging folders.

---

## 9. Access review, logging, incident response and disposal

### 9.1 Quarterly access review procedure (PM-Q-02)

1. Export/review GitHub: org owners/members, repo collaborators/outside collaborators, pending invitations, deploy keys, PATs/SSH keys (via org settings/audit log), GitHub Apps, Actions secrets/environments.
2. Review host: local admins, service accounts, RDP/SSH access, scheduled tasks/services, shared folders with config/backups, vault users/roles.
3. Review network: firewall rules to TCP 3000/3100/102, reverse proxy users/groups, VPN access, OT PLC access list.
4. Confirm each person/account still needs access at the current level; remove leavers/duplicates immediately; rotate shared secrets when someone leaves; record date and approver.
5. Sign the access review template (`templates/ACCESS_REVIEW.md`) and file it with quarterly evidence.

### 9.2 Logging and monitoring for security

- **GitHub audit log / org security log:** review quarterly (or immediately after a suspected incident) for new members, role changes, repo visibility changes, deploy keys, app installations, force-push/deletion attempts, secret-scanning alerts.
- **Actions logs:** review failed runs and unexpected workflow changes; workflows only read contents by default.
- **Host logs:** retain 30 days locally (or site policy) in a restricted folder; forward to central SIEM if available; monitor service failures, repeated PLC connect failures, settings changes (`[settings] applied`), unusual process/account activity.
- **Proxy logs (if used):** record source IP, user, path, status for 30–90 days per policy; alert on authentication failures and scans.
- **Uptime/backup alerts:** route to monitored mailbox/chat; test alert delivery quarterly.

### 9.3 Security incident response (summary — full steps in BREAKDOWN_RUNBOOK.md B8)

| Phase | Actions | Owner |
| --- | --- | --- |
| Detect | Alert/operator report/audit finding; note time; do not destroy evidence | Anyone → WM/IS |
| Contain | Notify IS/SO privately; isolate host/block exposure if compromise or internet exposure; tell OP to use machine HMI | IS / WM |
| Preserve | Copy logs/screenshots/settings/process info; chain of custody; no reimage/wipe | WM / IS |
| Eradicate & rotate | Revoke sessions/tokens/keys/Actions secrets/collaborators; patch root cause; rebuild from clean media if needed | IS / GA / WM |
| Recover | Restore known-good release/config; verify access matrix and health; monitor closely | WM / IS |
| Review & notify | Follow company/legal/regulatory notification; PIR within 5/10 business days; update risks/controls/tests | SO / IS |

### 9.4 Secure decommissioning and disposal

- Before retiring a host, run a final backup (if data is still needed/authorized), then remove GitHub deploy keys/tokens, host accounts, DNS/proxy records and firewall rules; revoke service accounts and vault entries.
- Wipe disks/backup media using company media-sanitization procedure (crypto-erase BitLocker keys or physical destruction); include UPS/battery disposal per local rules.
- Update asset register, access review, risk register and asset lifecycle dates; record decommission date and approver.

---

## 10. Security & backup quick self-audit (run quarterly with PM-Q-02/Q-06)

- [ ] Both apps reachable only from approved networks; external port scan shows 3000/3100 closed; ports bound as documented.
- [ ] No `.env`, `data/settings.json`, tokens, keys, logs or real secrets in Git history/current tree (`preventive-check.mjs --app pack` + GitHub secret scanning).
- [ ] GitHub: MFA, ≥2 owners, `main` protected, CI required, Dependabot/secret scanning/push protection/CodeQL on, collaborators reviewed, inactive keys/PATs revoked.
- [ ] Host: patched, Node supported, firewall rules reviewed, service account least privilege, EDR/AV active, BitLocker on, time sync OK, logs restricted.
- [ ] Backups: weekly mirror verified, encrypted offsite/offline copy present, config vault current, monthly restore test passed, quarterly DR RTO/RPO recorded.
- [ ] Vault/break-glass access tested by an authorized second person; recovery codes current; backup passwords changed after any custodian change.
- [ ] Incident contacts current; escalation numbers reachable; runbook printed/cached locally for GitHub outage.
- [ ] Open findings have owners/due dates; signed access review filed; risk register updated.

---

*End of Backup, Disaster Recovery & Security Guide.*
