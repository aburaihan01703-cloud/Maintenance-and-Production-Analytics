# Change Request

> Use for planned changes when GitHub issues are unavailable, or attach the completed form to a change issue. Never paste secrets, `.env` values, passwords or private keys here.

| Field | Value |
| --- | --- |
| **Change ID / issue** | `CHG-____ / #___` |
| **Requested by / date** |  |
| **Change type** | `[ ] Monthly patch/deps  [ ] Major upgrade  [ ] Bug fix  [ ] Config  [ ] PLC/DB1/polling  [ ] Network/firewall/proxy  [ ] Feature  [ ] Docs/CI only` |
| **Apps/assets affected** | `[ ] IMM-01  [ ] OEE  [ ] Host/OS/Node  [ ] GitHub/CI  [ ] Network/proxy  [ ] Backups/access` |
| **Risk level** | `[ ] Low  [ ] Medium  [ ] High` |
| **Proposed window (local)** | `<YYYY-MM-DD HH:MM–HH:MM>` |
| **Change owner** |  |
| **Approvers** | System Owner: `<name>` · OT (if PLC/network): `<name>` · IT/Security (if host/network/access): `<name>` |

## 1. Description and reason

- What will change:
- Why now / expected benefit:
- Linked task/issue/risk:

## 2. Impact analysis

| Area | Impact / consideration |
| --- | --- |
| Production visibility / operator fallback |  |
| PLC / OT network (IMM) |  |
| Security / access / secrets |  |
| Backups / rollback point |  |
| Documentation / training |  |

## 3. Implementation plan

1. 
2. 
3. 

## 4. Test and verification plan

- [ ] OEE tests: `cd s7-1200-oee; npm.cmd test` (17 tests)
- [ ] OEE docs regenerated if source changed: `npm.cmd run docs` and committed
- [ ] IMM: `npm.cmd ci` and `npm.cmd audit --omit=dev --audit-level=high` (0 high/critical)
- [ ] `node maintenance/scripts/preventive-check.mjs` — pass on staging/local
- [ ] Staging/UAT evidence (include operator/OT sign-off where relevant):
- [ ] Post-deploy health + smoke + live data check (list commands/results):

## 5. Rollback plan

| Item | Detail |
| --- | --- |
| Last known-good tag/release | `v_.__. _` |
| Rollback steps / commands |  |
| Config restore needed? | `[ ] No  [ ] Yes — vault item: ____ (do not paste values)` |
| Rollback decision owner / trigger |  |
| Rollback rehearsal date (staging) | `<PM-Q-05>` |

## 6. Security and OT checklist

- [ ] No secrets or runtime data will be committed (`.env`, `data/settings.json`, logs, keys).
- [ ] No change exposes the apps to an untrusted network; if network access changes, firewall/proxy rules and exposure test are included.
- [ ] PLC/DB1/polling changes have OT/MOC approval and no PLC writes are introduced through the dashboard.
- [ ] Backup of affected config/data exists and has been restore-tested recently.
- [ ] Change will be made through a PR with CI passing (emergency fixes: follow-up PR within 24 h).

## 7. Post-implementation record

| Item | Result |
| --- | --- |
| Actual start / end (local) |  |
| Release tag / commit deployed |  |
| Verification evidence / operator confirmation |  |
| Issues encountered |  |
| Rollback used? | `[ ] No  [ ] Yes — restored at __; follow-up PIR #___` |
| Maintenance log entry | `<row/link>` |

| Role | Name | Signature / approval link | Date |
| --- | --- | --- | --- |
| Change owner |  |  |  |
| System Owner |  |  |  |
| OT / PLC Engineer (if applicable) |  |  |  |
| IT / Security (if applicable) |  |  |  |
