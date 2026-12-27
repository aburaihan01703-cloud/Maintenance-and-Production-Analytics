# Contributing

This repository holds two Node.js web dashboards and their maintenance pack. Keep changes small, reviewed, tested and reversible.

## Day-to-day flow

1. **Open or pick an issue** — use the issue forms (preventive maintenance, incident, change request) and note the task ID (`PM-...`) or incident/change number.
2. **Branch from `main`** — short-lived branch, e.g. `fix/imm-plc-timeout`, `chore/deps-2027-01`, `docs/runbook-update`.
3. **Make the change** — do not commit `.env`, `data/settings.json`, logs, tokens, real plant secrets or `node_modules`.
4. **Run local checks:**
   ```powershell
   node maintenance/scripts/preventive-check.mjs
   ```
   On Windows PowerShell, use `npm.cmd` if `npm` is blocked by execution policy. For OEE-only docs regeneration: `cd s7-1200-oee; npm.cmd run docs` and commit the generated files.
5. **Open a pull request** — fill in the PR template, link the issue, state risk/rollback and paste test evidence. CI must be green.
6. **Merge** — squash merge after review; delete the branch. Tag releases (`vX.Y.Z`) and update [`CHANGELOG.md`](CHANGELOG.md) for user-visible changes.
7. **Deploy during the approved window** — one app at a time; verify `/api/health` and smoke checks; record the change and release tag in the maintenance log.

## Commit message hints

`feat:`, `fix:`, `chore(deps):`, `ci:`, `docs:`, `test:`, `maintenance:` — reference the task/issue when applicable.

## Special rules

- **Generated OEE docs:** edit `s7-1200-oee/plc/project.js` or `networks.js` (not the generated Markdown/HTML/CSV), then run `npm.cmd run docs`. CI fails if committed generated files drift from source.
- **PLC program / register-map / network changes:** require OT/IT approval and a rollback plan linked in the change issue. The IMM-01 dashboard is intentionally read-only; DVP-10SX ladder changes are made in WPLSoft 2.53, compiled both directions and tested before download. See `injection-molding-iot/plc/LADDER.md`.
- **Security:** follow [`SECURITY.md`](SECURITY.md). Report vulnerabilities privately; never in a public issue.
- **Emergencies:** restore service first using [`maintenance/BREAKDOWN_RUNBOOK.md`](maintenance/BREAKDOWN_RUNBOOK.md); open a follow-up issue for post-incident review and tests.
- **Solo maintainers:** branch protection cannot require an independent approval from the same person. Keep required CI checks on, use PRs for all changes, and name a backup maintainer (`maintenance/GITHUB_SETUP.md`).

## Code style

Match the existing files: CommonJS (`'use strict'`), 2-space indentation, single quotes, semicolons, zero new runtime dependencies for OEE, and no new dependencies for IMM without reviewing maintenance/security impact.
