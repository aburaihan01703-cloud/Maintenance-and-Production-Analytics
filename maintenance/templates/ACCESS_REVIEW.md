# Quarterly Access Review

> Complete every quarter as **PM-Q-02** (and immediately after a leaver, suspected compromise or role change). Record names/roles/decisions — **never** passwords, tokens, recovery codes or key material. File with quarterly evidence.

| Field | Value |
| --- | --- |
| **Review period** | `<YYYY-Q_>` |
| **Review date** | `<YYYY-MM-DD>` |
| **Reviewers** | `<WM / GA / IS>` |
| **Approver** | `<System Owner>` |
| **Previous review actions closed?** | `<yes/no — list open>` |

## 1. GitHub organization and repository access

| Account / team / key | Type (owner/member/collaborator/deploy key/PAT/SSH/app/Actions secret) | Access level | Still required? | MFA / last used / age | Action (keep/remove/rotate) | Due date |
| --- | --- | --- | --- | --- | --- | --- |
|  |  |  |  |  |  |  |

Checks:
- [ ] At least **two organization owners**; recovery codes current in vault/escrow.
- [ ] No outside collaborators without documented approval.
- [ ] Deploy keys, PATs, SSH keys, GitHub Apps and webhooks reviewed; unused/old ones removed.
- [ ] Actions secrets/environments limited to what is required; no secrets printed in logs.
- [ ] Dependabot, secret scanning/push protection, CodeQL, private vulnerability reporting status checked.
- [ ] `main` ruleset/protection intact (PR, required CI checks, no force push/deletion).
- [ ] Audit log reviewed for unexpected role/visibility/repo/security changes since last quarter.

## 2. Host and service accounts

| Host / account / service | Role / privilege | Purpose | Still required? | MFA / last logon / password age (vault record) | Action | Due date |
| --- | --- | --- | --- | --- | --- | --- |
|  |  |  |  |  |  |  |

Checks:
- [ ] Local admins minimal; service account non-admin, dedicated, password in vault/rotated after custodian change.
- [ ] RDP/SSH exposed only to admin network/VPN; no direct internet management.
- [ ] Scheduled tasks/services and log/backup folders reviewed; no unknown entries.
- [ ] BitLocker/disk encryption and EDR/AV active; OS/Node patched.

## 3. Network, proxy and OT

| Rule / system | Scope (source → destination:port) | Purpose | Still required? | Approved by | Action |
| --- | --- | --- | --- | --- | --- |
| TCP 3000 to IMM |  |  |  |  |  |
| TCP 3100 to OEE |  |  |  |  |  |
| TCP 102 to PLC |  |  |  |  |  |
| Reverse proxy users/groups (if used) |  |  |  |  |  |
| VPN / remote admin |  |  |  |  |  |

Checks:
- [ ] Both apps reachable only from localhost/approved networks; internet path closed (verify with PM-Q-06 exposure test).
- [ ] TLS certificate/SSO groups current if a reverse proxy is used.
- [ ] Firewall exports/proxy configs backed up after changes.

## 4. Vault, backups and break-glass

- [ ] Vault users/roles reviewed; leavers removed; MFA enforced.
- [ ] Backup encryption keys/passwords accessible to WM/IS and escrow without single-person dependency.
- [ ] Offline/immutable backup copy exists and is not reachable with host day-to-day credentials.
- [ ] Break-glass access tested/confirmed by a second authorized person this quarter.

## 5. Leavers, movers and new joiners

| Person | Change (joiner/mover/leaver) | Date effective | Access granted/removed | Secret rotations needed | Completed by/date |
| --- | --- | --- | --- | --- | --- |
|  |  |  |  |  |  |

## 6. Findings and sign-off

| Finding | Risk | Action / owner | Due date | Status |
| --- | --- | --- | --- | --- |
|  |  |  |  |  |

| Role | Name | Date | Comment / approval |
| --- | --- | --- | --- |
| Reviewer (WM/GA/IS) |  |  |  |
| Approver (System Owner) |  |  |  |
