# GitHub Setup Guide
## From this folder to a protected, CI-checked repository

| | |
| --- | --- |
| **Version** | 1.0 (2026-12-26) |
| **Starting point** | Workspace is **not yet a Git repository**; Git and GitHub CLI are **not installed** on this PC |
| **Already prepared** | `.gitignore`, `.github/workflows/ci.yml`, `.github/dependabot.yml`, issue forms, PR template, `CODEOWNERS` placeholder, `SECURITY.md`, `CONTRIBUTING.md`, `CHANGELOG.md`, maintenance pack |
| **You must do** | Install Git/GitHub CLI, fill placeholders, initialize and push, create labels, enable security features, protect `main`, set up host service, monitoring and backups |

> **Repository visibility:** this repo contains PLC ladder details, internal architecture, sample IPs and maintenance procedures. Use a **private** repository unless your organization has explicitly sanitized and approved it for public release. Some security features (secret scanning, CodeQL, rulesets) depend on GitHub plan and visibility — if a feature below is unavailable, enable the closest equivalent your plan supports and record the exception in the risk register.

> **OneDrive warning:** this workspace sits under `OneDrive\Documents`. Git in a OneDrive-synced folder can hit file locks and sync-conflict copies (`.git` corruption risk). Prefer moving/cloning the repo to a non-synced local path such as `C:\Repos\imm-oee-maintenance` before day-to-day work, or pause OneDrive sync while running Git and keep an independent backup. If multiple people/machines use OneDrive, don't treat OneDrive as your backup.

---

## 1. Fill placeholders before the first push

| File | What to replace | Notes |
| --- | --- | --- |
| `.github/CODEOWNERS` | `@YOUR_GITHUB_USERNAME` | Use your GitHub handle or team; required for code-owner review. Keep this file syntactically valid. |
| `SECURITY.md` | `<SECURITY_CONTACT_EMAIL>` | Security contact or process; enable private vulnerability reporting in step 7. |
| `maintenance/data/plan-data.mjs` | Role names, emails/phones in `roles`, `meta.defaultAssignee` | Then regenerate artifacts (step 11) if you want them reflected in docs/workbook. |
| `maintenance/BREAKDOWN_RUNBOOK.md` | Escalation contacts table (`TBD`) | Print/cache a local copy for GitHub outages. |
| `README.md`, app READMEs | Any internal hostnames/IPs you don't want in the repo | Public repos only. |
| `maintenance/BACKUP_RECOVERY_SECURITY.md` | Real backup paths/service names in your private vault notes | **Do not commit real secrets or backup passwords.** |

Quick hygiene check before committing:

```powershell
cd "C:\Users\ABU RAIHAN\OneDrive\Documents\Default Project"
node maintenance/scripts/preventive-check.mjs
# Expected: PASS with 1 SKIP (tracked-file hygiene, because Git is not initialized yet)
```

---

## 2. Install Git (and optionally GitHub CLI)

```powershell
# Run in an elevated or normal PowerShell; winget comes with Windows 10/11
winget install --id Git.Git -e --source winget
# Optional — lets you create the repo, labels and checks from the terminal:
winget install --id GitHub.cli -e --source winget
```

Close and reopen the terminal, then verify:

```powershell
git --version
gh --version        # optional
```

If `winget` is unavailable, install Git for Windows from <https://git-scm.com/download/win> (or your company software center) and use Git Bash/PowerShell. On this PC, `npm` scripts are blocked by PowerShell execution policy — use **`npm.cmd`** (for example `npm.cmd install`) or run `Set-ExecutionPolicy -Scope Process Bypass` for the current window only.

Optional: configure Git identity once per PC:

```powershell
git config --global user.name "Your Name"
git config --global user.email "you@company.example"
git config --global init.defaultBranch main
```

---

## 3. Initialize the repository and make the baseline commit

```powershell
# Recommended: work from a non-OneDrive path (copy the folder without node_modules if needed)
cd "C:\Users\ABU RAIHAN\OneDrive\Documents\Default Project"

git init -b main
git add .
git status --short
```

**Before committing, inspect `git status --short`.** It must **not** list `.env`, `injection-molding-iot/data/settings.json`, `node_modules/`, logs or backups. If something forbidden is staged:

```powershell
git rm --cached <path>            # unstage; then add/fix .gitignore so it stays ignored
```

Commit and tag the baseline:

```powershell
git commit -m "chore: import IMM-01, OEE monitor and maintenance pack v1.0.0"
git tag -a v1.0.0 -m "Maintenance baseline 2026-12-26"
git log --oneline -1
git status
```

Run the local check again now that `.git` exists — tracked-file hygiene should now run and pass:

```powershell
node maintenance/scripts/preventive-check.mjs
# Expected: PASS with 0 skipped (audit needs network; add --skip-audit if offline)
```

---

## 4. Create the GitHub repository and push

### Option A — GitHub website (no CLI needed)

1. GitHub → **New repository** → owner/name (e.g., `imm-oee-maintenance`) → **Private** → **do not** add README, `.gitignore` or license (they would conflict with this repo) → **Create repository**.
2. Copy the HTTPS or SSH remote URL and push:

```powershell
git remote add origin https://github.com/<owner>/<repo>.git
git push -u origin main
git push origin v1.0.0
```

If your organization requires SSO/SSH keys, complete that first (Git Credential Manager opens a browser sign-in on first HTTPS push).

### Option B — GitHub CLI

```powershell
gh auth login                       # choose GitHub.com, HTTPS, browser login; complete 2FA
gh repo create <owner>/<repo> --private --source=. --remote=origin --push
git push origin v1.0.0
# Verify
gh repo view --web
```

**After the push:** open **Actions**. If workflows are disabled, click **Enable Actions** / ask the org owner. The first CI run starts on the push to `main` (and can be re-run manually). It must pass all jobs before you rely on protection:

- `OEE tests & docs (24)` and `(26)`
- `IMM-01 tests & smoke (24)` and `(26)`
- `Maintenance pack & repo hygiene`

If CI fails on the first push, check the job log; common causes are a stale OEE generated doc (`cd s7-1200-oee; npm.cmd run docs`, commit) or missing lockfile sync for IMM (`npm.cmd install`, commit lockfile). Fix through a branch/PR once `main` is protected.

---

## 5. Create the labels

**CLI (recommended):**

```powershell
Import-Csv maintenance\github-labels.csv | ForEach-Object {
  gh label create $_.name --color $_.color --description $_.description --force
}
```

(If your `gh` version doesn't support `--force`, drop it and ignore "already exists" errors.) **Web UI alternative:** Issues → Labels → New label, using the name/color/description from `maintenance/github-labels.csv` (strip `#` from color). Issue forms reference `maintenance`, `incident` and `change`; the others support triage and filtering.

Verify: create a test issue → confirm the three issue-form templates appear (Preventive maintenance task, Incident / breakdown report, Change request / upgrade) and labels can be applied. Delete the test issue.

---

## 6. Repository and Actions settings

1. **Settings → General → Features:** keep Issues on; Wikis/Projects optional. Disable unused features (e.g., Discussions) to reduce surface.
2. **Settings → Actions → General:**
   - Actions permissions: **Allow all actions and reusable workflows** is simplest, or **Allow select actions** with GitHub-owned + verified creators (needed: `actions/checkout`, `actions/setup-node`) and Dependabot.
   - Workflow permissions: **Read repository contents and packages permissions** (CI already sets `contents: read`).
   - Turn **off** "Allow GitHub Actions to create and approve pull requests" (not needed).
3. **Settings → Tags / Releases:** no extra setup needed; Dependabot and GitHub security advisories work with default settings. Optionally protect `v*` release tags if your plan allows.
4. **Collaborators:** add the backup maintainer with **Write** (not Admin) after they complete MFA; keep at least two **organization owners** (or two repo admins if personal repo) with recovery codes in the vault.
5. **Org settings (if using an organization):** require MFA, base permissions read-only, restrict outside collaborators, review installed GitHub Apps.

---

## 7. Enable security features

Open **Settings → Security → Code security and analysis** (newer UI: **Security → Code security**) and enable what your plan/visibility supports:

| Feature | Action | Notes |
| --- | --- | --- |
| Dependabot alerts | **Enable** | Watch for vulnerable dependencies. |
| Dependabot security updates | **Enable** | Opens PRs for security advisories immediately (separate from the monthly version schedule in `.github/dependabot.yml`). |
| Dependabot version updates | Already configured | `.github/dependabot.yml` — monthly grouped npm for IMM-01, weekly grouped GitHub Actions. |
| Secret scanning | **Enable** | Alerts on committed secrets; review weekly (PM-W-01). |
| Push protection | **Enable** | Blocks pushes containing recognized secrets. |
| CodeQL code scanning | **Enable default setup** (JavaScript/TypeScript, default query suite, weekly/on PR) | For private repos this may require GitHub Code Security; if unavailable, note the exception and rely on CI + dependency review. |
| Private vulnerability reporting | **Enable** | Preferred private channel referenced in `SECURITY.md`; also fill the fallback email. |
| Dependency review / rules | Optional | If available, add a "dependency review" check for PRs. |

**Org-level:** Security → Policies/Code security configurations — ensure the org doesn't override repo settings in a way that disables Dependabot/secret scanning.

---

## 8. Protect `main`

Use **Settings → Rules → Rulesets → New ruleset → New branch ruleset** (preferred) or **Settings → Branches → Add branch protection rule** (classic). Target `main`.

| Rule | Recommended setting | Notes |
| --- | --- | --- |
| Restrict deletions | **On** | Prevents branch deletion. |
| Block force pushes | **On** | Preserve history and auditability. |
| Require a pull request before merging | **On** | All changes via PR, even for maintainers. |
| Required approvals | **1** if you have ≥2 maintainers; **0** for a solo maintainer | GitHub does not let you approve your own PR. If solo, 0 approvals still forces PR + CI and allows self-merge after checks. |
| Dismiss stale pull request approvals | **On** (when approvals >0) | Re-review after new commits. |
| Require review from Code Owners | On only if CODEOWNERS replaced and a second reviewer/team exists | Otherwise blocks merge. |
| Require status checks to pass | **On** — add all five CI checks after the first run: `OEE tests & docs (24)`, `OEE tests & docs (26)`, `IMM-01 tests & smoke (24)`, `IMM-01 tests & smoke (26)`, `Maintenance pack & repo hygiene` | Checks must appear in the picker (run CI once first). Keep "require branches up to date" on if PR volume is low. |
| Require conversation resolution | **On** | Optional but useful for review notes. |
| Require linear history | Optional | Use squash merges. |
| Require signed commits | Optional | Only if your team uses signing keys. |
| Bypass list | Empty (or admin role for break-glass only) | Any bypass must be justified in the incident/change issue; review in quarterly access review. |

**Verify protection:** open a quick branch → make a trivial commit/PR → confirm CI is required and direct push to `main` is rejected. Merge the PR with squash; delete the branch. Solo maintainers: don't enable "Do not allow bypassing" + 1 approval in a way that locks you out.

If rulesets are unavailable on your plan for a private repo, use classic branch protection with the same settings; if branch protection itself is unavailable, upgrade the plan or document the compensating controls (PR-only discipline, CI required, mirror backups).

---

## 9. Host service setup (auto-start, logs, bind)

Do this on the **plant host**, not your dev PC. Run PowerShell as administrator. Choose **one** service method consistently; NSSM is shown as an example — use your company's approved service wrapper if different.

### 9.1 Option A — NSSM service wrapper (Windows)

```powershell
# Install NSSM from an approved source (e.g., nssm.cc) and run PowerShell as Administrator.
# 1. IMM-01 (port 3000; set PLC_MODE=plc in .env only when authorized, otherwise sim for demos)
nssm install IMM-01 "C:\Program Files\nodejs\node.exe" "server.js"
nssm set IMM-01 AppDirectory "C:\Repos\imm-oee-maintenance\injection-molding-iot"
nssm set IMM-01 AppStdout "C:\Repos\imm-oee-maintenance\logs\imm-stdout.log"
nssm set IMM-01 AppStderr "C:\Repos\imm-oee-maintenance\logs\imm-stderr.log"
nssm set IMM-01 AppRotateFiles 1
nssm set IMM-01 AppRotateOnline 1
nssm set IMM-01 AppRotateBytes 10485760
nssm set IMM-01 Start SERVICE_AUTO_START
# Optional dedicated low-privilege account (grant "Log on as a service" and folder rights first):
# nssm set IMM-01 ObjectName ".\svc_imm" "<password-from-vault>"
nssm start IMM-01

# 2. OEE monitor (port 3100; simulator only)
nssm install OEE-Monitor "C:\Program Files\nodejs\node.exe" "sim\server.js"
nssm set OEE-Monitor AppDirectory "C:\Repos\imm-oee-maintenance\s7-1200-oee"
nssm set OEE-Monitor AppStdout "C:\Repos\imm-oee-maintenance\logs\oee-stdout.log"
nssm set OEE-Monitor AppStderr "C:\Repos\imm-oee-maintenance\logs\oee-stderr.log"
nssm set OEE-Monitor AppRotateFiles 1
nssm set OEE-Monitor AppRotateOnline 1
nssm set OEE-Monitor AppRotateBytes 10485760
nssm set OEE-Monitor Start SERVICE_AUTO_START
nssm start OEE-Monitor
```

- Create the `logs` folder first and restrict its ACL to the service account/admins. **Never commit logs** (gitignored).
- IMM reads `injection-molding-iot\.env` (via `dotenv`) and `data\settings.json`; UI settings override `.env`. OEE uses only environment variables (`PORT`, `HOST`) — set them with `nssm set OEE-Monitor AppEnvironmentExtra PORT=3100 HOST=127.0.0.1` (and `nssm restart OEE-Monitor`) if you need non-defaults.
- Keep `HOST=127.0.0.1` unless LAN access is approved; if you set `HOST=0.0.0.0`, add scoped firewall rules and record the change.
- After starting: `Invoke-RestMethod http://127.0.0.1:3000/api/health`, `Invoke-RestMethod http://127.0.0.1:3100/api/health`; then test a planned reboot during a window and confirm both services return automatically.

### 9.2 Option B — Windows Task Scheduler

Create two tasks (Task Scheduler → Create Task): run whether user is logged on or not, using the dedicated service account, trigger **At startup**, action **Start a program**: `C:\Program Files\nodejs\node.exe` with argument `server.js` and **Start in** `C:\Repos\imm-oee-maintenance\injection-molding-iot` (and `sim\server.js` / `s7-1200-oee` for OEE). Configure restart on failure, redirect logs via a wrapper/cmd if needed, and test a reboot. Task Scheduler logs don't rotate natively — use a wrapper or scheduled cleanup per the 30-day retention.

### 9.3 Option C — Linux systemd (if the host is Linux)

```ini
# /etc/systemd/system/imm-01.service  (OEE: same pattern with WorkingDirectory=.../s7-1200-oee, ExecStart=... sim/server.js)
[Unit]
Description=IMM-01 Injection Molding IoT Dashboard
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=svc_imm
WorkingDirectory=/opt/imm-oee-maintenance/injection-molding-iot
EnvironmentFile=-/opt/imm-oee-maintenance/injection-molding-iot/.env
ExecStart=/usr/bin/node server.js
Restart=on-failure
RestartSec=3
# hardening (adjust to your environment)
NoNewPrivileges=true
PrivateTmp=true

[Install]
WantedBy=multi-user.target
```

`sudo systemctl daemon-reload && sudo systemctl enable --now imm-01 oee-monitor`; logs via `journalctl` with retention configured. Bind defaults remain `127.0.0.1`.

---

## 10. Monitoring and backup automation (after first push)

1. **Uptime monitors** (use existing IT monitoring if available; otherwise a small approved LAN/cloud checker — do not expose the apps to the internet just to monitor them):
   - `http(s)://<imm-host>:3000/api/health` — alert if non-200/`ok!=true` for 2 checks, or if `connected=false` for >5 min in production.
   - `http(s)://<oee-host>:3100/api/health` — alert if non-200/`ok!=true` for 2 checks.
   - Alert to a monitored mailbox/chat for WM and IS; test the alert path; adjust thresholds after 30 days.
2. **Backups:** implement B2–B4 from `BACKUP_RECOVERY_SECURITY.md`:
   - Weekly scheduled task/script: `git --git-dir=<mirror> remote update --prune` + `git fsck --full`; log result; alert on failure.
   - Encrypted offsite archive after the mirror update; verify checksum.
   - Vault entries for `data/settings.json`, `.env` values, service definitions; update on change; monthly restore test on calendar (PM-M-02).
   - Protected/offline copy inaccessible to the host's normal account.
3. **Label scheduled failures:** when scheduled CI fails, open a maintenance issue from the PM form (labels `maintenance` plus failing job link). Use the weekly triage task PM-W-01.

---

## 11. Keeping generated artifacts in sync after filling roles/contacts

If you edit `maintenance/data/plan-data.mjs` (roles, contacts, tasks):

```powershell
node maintenance/scripts/build-calendar.mjs
# Workbook rebuild requires ExcelJS once (not committed as a project dependency):
npm.cmd install --no-save exceljs
node maintenance/scripts/build-workbook.mjs
node maintenance/scripts/preventive-check.mjs
git add maintenance/
git commit -m "docs(maintenance): update roles and regenerate schedule/workbook"
```

Commit generated CSV/ICS/XLSX updates through a PR. `MAINTENANCE_PLAN.md` narrative tables are maintained by hand — update them in the same PR when the source data changes.

---

## 12. Optional: splitting into two repositories

The prepared CI and maintenance pack assume **one repository** containing both app folders. If policy requires one repo per app:

- Copy `.github/` and `maintenance/` into each repo and edit `.github/workflows/ci.yml` to keep only that app's job(s) (and update required check names in branch protection). Keep the maintenance pack in at least one repo or a third maintenance repo.
- Shared runbook links in `maintenance/*` use repo-root-relative paths; adjust links if the pack sits elsewhere.
- Keep the same protections, Dependabot, secret scanning and backup rules for every repo.

---

## 13. Post-push verification checklist

- [ ] Repo contains both apps, `maintenance/`, `.github/`; **no** `.env`, `data/settings.json`, `node_modules/`, logs or backups tracked (`git ls-files` check or `preventive-check --app pack` in CI).
- [ ] Baseline commit and tag `v1.0.0` pushed; `main` is the default branch.
- [ ] CI green on `main` for all five matrix/job checks; scheduled run enabled (Mondays 05:15 UTC).
- [ ] Labels and three issue forms work; PR template appears; CODEOWNERS handle replaced.
- [ ] Dependabot alerts/security updates, secret scanning/push protection, CodeQL (where supported) and private vulnerability reporting enabled; `SECURITY.md` contact filled.
- [ ] `main` protected: PR + CI required, force push/deletion blocked, bypass documented.
- [ ] At least two org owners/admins; backup maintainer added; recovery codes in vault; MFA enforced.
- [ ] Host services installed with auto-start/log rotation; reboot test passed; health endpoints reachable from approved clients only.
- [ ] Uptime monitors and alert routing tested; backup job/mirror/vault/offsite copy created and verified; first monthly restore test scheduled.
- [ ] 2027 calendar imported (`maintenance-2027.ics`); daily quick card printed for shift; roles/contacts filled in runbook.
- [ ] Hosting/security decision recorded: localhost/OT LAN only **or** TLS + SSO reverse proxy; no internet exposure.

---

## 14. Troubleshooting the setup

| Symptom | Fix |
| --- | --- |
| `git: command not found` / `gh: command not found` | Install (step 2), close/reopen terminal; check `PATH`; on this PC Git was not installed at baseline. |
| `npm.ps1 cannot be loaded` | Use `npm.cmd ...` or `Set-ExecutionPolicy -Scope Process Bypass` for the current window. |
| `git push` rejected (non-fast-forward / fetch first) | The GitHub repo was created with a README/license. Do **not** force-push; create an empty repo instead, or `git pull --rebase origin main` and merge, then push. |
| `refusing to allow an integration to ...` / Actions permission error | Check repo Settings → Actions → General workflow permissions; CI only needs `contents: read`. Org policies may restrict Actions. |
| CI fails on `git diff --exit-code -- docs plc` | Run `cd s7-1200-oee; npm.cmd run docs`, review and commit the regenerated files in a PR. |
| Required checks not listed in branch protection | Run CI on a PR/push first; check names must appear. Use exact matrix names shown in the Actions job list. |
| Solo maintainer cannot merge PR (waiting for approval) | Required approvals is 1 — set it to 0 for solo, or add a second reviewer. Do not disable CI requirements. |
| Dependabot PRs not opening | Confirm `.github/dependabot.yml` is on the default branch; Security settings enabled; Actions/org policy allows Dependabot. Security updates trigger from advisories, version updates follow the schedule. |
| `npm audit` fails in CI due registry/network policy | Confirm runner network/registry proxy; do not silently drop the audit gate. If unavoidable, document a time-boxed risk exception approved by IS/SO. |
| OneDrive sync conflicts / `.git` lock errors | Move/clone repo to a non-OneDrive local path (e.g., `C:\Repos\...`); pause OneDrive during Git operations; keep independent backups. |
| Port 3000/3100 in use when starting service | See runbook B3: identify owner; stop stale app process or set a documented alternate `PORT`; update firewall/monitoring. |

---

*After setup, work from the schedule: `maintenance/PREVENTIVE_SCHEDULE.csv`, the workbook, and the 2027 calendar. Review the plan at PM-Q-07 and PM-A-01.*
