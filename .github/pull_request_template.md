## Summary

<!-- What changed and why? Link the maintenance task, incident or change issue. -->

- Linked issue / task ID: `PM-___` / `#___`
- Apps affected: `[ ] IMM-01  [ ] OEE Monitor  [ ] Maintenance pack / CI  [ ] Docs only`
- Change type: `[ ] Patch/dependency  [ ] Bug fix  [ ] Feature  [ ] Docs  [ ] CI/infra  [ ] Emergency fix`

## Risk and rollback

- Risk level: `[ ] Low  [ ] Medium  [ ] High`
- Does this touch PLC tags, DB1 offsets, polling, settings or network bind? `[ ] No  [ ] Yes — OT/IT approval linked:`
- Rollback plan (tag/commit or steps):
- Maintenance window / change issue (if deploying):

## Test evidence

<!-- Paste commands and results. Do not paste secrets, .env values or real PLC IPs if the repo is public. -->

- [ ] OEE: `npm.cmd test` (17 tests) — result:
- [ ] OEE docs: `npm.cmd run docs` — generated output committed, or "no generated changes"
- [ ] IMM: `npm ci` (or `npm install` locally) and `npm.cmd audit --omit=dev` — 0 high/critical
- [ ] Full local check: `node maintenance/scripts/preventive-check.mjs` — pass (or explain skips, e.g. settings.json)
- [ ] Manual smoke/UAT performed on staging or simulator — notes:

## Safety, security and hygiene checklist

- [ ] No `.env`, `data/settings.json`, tokens, keys, real customer data or secrets in this PR.
- [ ] No direct push to `main`; CI must pass and at least one review is required where the team allows it.
- [ ] PLC-side, DB1, firewall or bind-address changes have written OT/IT approval and a rollback plan.
- [ ] Apps are not exposed beyond localhost/approved network without TLS + authentication in front.
- [ ] `CHANGELOG.md` / release notes updated for user-visible changes.
- [ ] If this is an emergency fix, a follow-up issue is opened for the post-incident review and tests.

## Screenshots / notes (optional)

<!-- Before/after for UI changes; keep images small. -->
