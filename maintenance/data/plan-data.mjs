/**
 * Single source of truth for the maintenance schedule, registers and KPI pack.
 * Used by: build-calendar.mjs, build-workbook.mjs, preventive-check.mjs.
 * Edit here, then run: node maintenance/scripts/build-calendar.mjs
 */

export const meta = {
  title: 'GitHub Web Maintenance Plan — IMM-01 Injection Molding IoT & S7-1200 OEE Monitor',
  shortTitle: 'GitHub Web Maintenance Pack',
  version: '1.0',
  baselineDate: '2026-12-26',
  planYear: 2027,
  defaultAssignee: 'TBD — fill in before first use',
  reviewCycle: 'Quarterly service review; full plan reviewed annually (PM-A-01)',
};

export const cadences = {
  Daily: {
    count: 250,
    countNote: 'operating days per year (baseline)',
    window: 'Operating days — routine check, not a calendar block',
    calendar: false,
  },
  Weekly: {
    count: 52,
    countNote: 'Mondays per year',
    window: 'Every Monday, 08:00–09:00 local (roll to next working day if Monday is a holiday)',
    calendar: true,
    rule: { type: 'weekly', weekday: 1 },
    startTime: '08:00',
    endTime: '09:00',
  },
  Monthly: {
    count: 12,
    countNote: 'first Tuesday of each month',
    window: 'First Tuesday of each month, 10:00–13:00 local',
    calendar: true,
    rule: { type: 'monthly', weekday: 2, nth: 1 },
    startTime: '10:00',
    endTime: '13:00',
  },
  Quarterly: {
    count: 4,
    countNote: 'second Tuesday of Jan, Apr, Jul, Oct',
    window: 'Second Tuesday of January, April, July and October, 09:00–17:00 local',
    calendar: true,
    rule: { type: 'quarterly', weekday: 2, nth: 2, months: [1, 4, 7, 10] },
    startTime: '09:00',
    endTime: '17:00',
  },
  Semiannual: {
    count: 2,
    countNote: 'second Wednesday of Feb and Aug',
    window: 'Second Wednesday of February and August, 09:00–16:00 local',
    calendar: true,
    rule: { type: 'monthly', weekday: 3, nth: 2, months: [2, 8] },
    startTime: '09:00',
    endTime: '16:00',
  },
  Annual: {
    count: 1,
    countNote: 'Monday–Wednesday of the second full week of December',
    window: 'Monday–Wednesday of the second full week of December, 09:00–14:00 local daily (13 h planned inside a 15 h window)',
    calendar: true,
    rule: { type: 'annual', month: 12, startWeekday: 1, earliestDay: 8, days: 3 },
    startTime: '09:00',
    endTime: '14:00',
  },
};

export const roles = [
  { code: 'SO', name: 'System Owner / Product Owner', place: 'TBD — name, email, phone', duty: 'Accountable for scope, budget, risk acceptance, SLA and go/no-go decisions.' },
  { code: 'WM', name: 'Web Maintainer (primary)', place: 'TBD — name, email, phone', duty: 'Runs preventive maintenance, patches, CI, backups, documentation and incident triage.' },
  { code: 'OP', name: 'Shift Lead / Dashboard Operator', place: 'TBD — shift contact', duty: 'Performs daily visual checks and reports faults; reverts to the machine HMI/local panel if data is doubtful.' },
  { code: 'OE', name: 'OT / PLC Engineer', place: 'TBD — name, email, phone', duty: 'Owns S7-1200, DB1, TIA Portal, PLC network, OT change control and PLC-side verification.' },
  { code: 'IS', name: 'IT / Security', place: 'TBD — name, email, phone', duty: 'Owns host hardening, firewall, proxy/TLS/SSO, access reviews, security incidents and backups oversight.' },
  { code: 'GA', name: 'GitHub Organization Admin', place: 'TBD — at least two people', duty: 'Owns GitHub org/repo access, branch rules, Dependabot/CodeQL/secret scanning and app installations.' },
];

export const cadenceTargets = {
  availabilityPct: 99.0,
  availabilityNote: 'Proposed target for production hours, excluding approved maintenance windows. Confirm after a 30-day baseline; single on-prem host — not a safety system.',
  pmCompletionPct: 95,
  sev1RestorePct: 95,
  sev2RestorePct: 95,
  rpoConfig: '24 hours (or last change, whichever is sooner)',
  rpoRepo: '7 days for the off-GitHub mirror; GitHub itself is near-real-time',
  rtoService: '4 hours for SEV1 service restore (rollback, spare host or documented manual fallback)',
  rtoHost: '1 business day full rebuild with spare hardware; 2 business days if hardware must be procured',
};

export const tasks = [
  // ------------------------------------------------------------------ DAILY
  {
    id: 'PM-D-01', cadence: 'Daily', scope: 'Both apps',
    title: 'Check dashboard health and live data',
    procedure: 'Open IMM-01 /api/health and confirm HTTP 200, ok=true, connected=true, and that mode matches intent (plc in production, sim only for demos). Confirm the header pill and fresh snapshot timestamps/live values. Open OEE /api/health (ok=true, tickMs=50) and confirm counters/events advance. Acceptance: both pages load with current data.',
    owner: 'OP', minutes: 5, evidence: 'Maintenance log entry; screenshot only if abnormal', changeControl: 'No',
  },
  {
    id: 'PM-D-02', cadence: 'Daily', scope: 'Both apps',
    title: 'Review alarms, stale tags and abnormal readings',
    procedure: 'On IMM-01 check active alarms, badTags, and the PLC OFFLINE/SIMULATION pill. On OEE check the event log for unexpected stops or quality holds. Compare abnormal readings with the machine HMI or local panel and report discrepancies. Acceptance: no unexplained alarm, offline state or simulator mode in production; deviations logged.',
    owner: 'OP', minutes: 3, evidence: 'Maintenance log entry; incident issue for faults', changeControl: 'No',
  },
  {
    id: 'PM-D-03', cadence: 'Daily', scope: 'GitHub / Host',
    title: 'Check scheduled-job and backup alerts',
    procedure: 'Check email/GitHub notifications for failed scheduled CI, failed backup, uptime alerts or new Dependabot security alerts. Open or update an incident/maintenance issue for any failure and assign an owner. Acceptance: no unacknowledged failure alert.',
    owner: 'WM', minutes: 2, evidence: 'Issue link in maintenance log', changeControl: 'No',
  },

  // ----------------------------------------------------------------- WEEKLY
  {
    id: 'PM-W-01', cadence: 'Weekly', scope: 'GitHub repo',
    title: 'Triage issues, PRs, CI runs and dependency alerts',
    procedure: 'Review failed workflow runs, new Dependabot/security alerts, open PRs and issues. Label, assign and prioritise; close stale items. Confirm no new critical/high alert is untriaged. Acceptance: every new item is triaged and every failure has an owner and issue.',
    owner: 'WM', minutes: 15, evidence: 'Issue/PR links; triage notes', changeControl: 'No',
  },
  {
    id: 'PM-W-02', cadence: 'Weekly', scope: 'Both apps',
    title: 'Weekly functional smoke test',
    procedure: 'Open both dashboards and both ladder pages. Verify IMM-01 live values/trends update over WebSocket and the connection dialog opens. Verify OEE monitor controls and API respond. Run the local smoke command or check the live health endpoints. Acceptance: all pages return HTTP 200 and live data changes.',
    owner: 'WM', minutes: 15, evidence: 'preventive-check output or smoke screenshot', changeControl: 'No',
  },
  {
    id: 'PM-W-03', cadence: 'Weekly', scope: 'Host / Backups',
    title: 'Verify repository and configuration backups',
    procedure: 'Confirm the weekly backup job copied the repo mirror/archive to the secondary location. Check timestamp, size and readability. Confirm current data/settings.json and .env values (if changed) are stored in the approved encrypted vault. Acceptance: backup exists, is recent and can be opened; gaps raised as an incident.',
    owner: 'WM', minutes: 10, evidence: 'Backup log; file listing/checksum', changeControl: 'No',
  },
  {
    id: 'PM-W-04', cadence: 'Weekly', scope: 'Host / network',
    title: 'Host hygiene and capacity check',
    procedure: 'Check disk free space (>=15% or approved threshold), memory/CPU, service uptime, log sizes, and host time sync. Rotate or remove logs older than the retention period. Acceptance: thresholds met, or a capacity ticket is raised with a due date.',
    owner: 'WM', minutes: 10, evidence: 'Capacity snapshot in maintenance log', changeControl: 'No',
  },

  // ---------------------------------------------------------------- MONTHLY
  {
    id: 'PM-M-01', cadence: 'Monthly', scope: 'Both apps / Host',
    title: 'Apply monthly patches and dependency updates',
    procedure: 'In the monthly window, review and merge Dependabot PRs; apply the Node.js LTS patch and OS updates; refresh the lockfile if needed. Run tests, npm audit and smoke checks. Merge through a PR, tag a release, deploy one app at a time, verify health and record the change. Acceptance: CI green, no high/critical vulnerabilities, services healthy, change logged.',
    owner: 'WM', minutes: 75, evidence: 'Release tag, CI run, maintenance log entry', changeControl: 'Yes — change request + maintenance window',
  },
  {
    id: 'PM-M-02', cadence: 'Monthly', scope: 'Host / Backups',
    title: 'Test configuration restore',
    procedure: 'Restore IMM data/settings.json and vaulted .env values into a temporary folder or staging instance and validate startup and /api/settings. Confirm the vault and recovery codes are accessible to an authorised backup person. Remove temporary secrets after the test. Acceptance: restore succeeds and matches the documented runtime config.',
    owner: 'WM', minutes: 30, evidence: 'Restore test record; issue link for any gap', changeControl: 'No — staging only',
  },
  {
    id: 'PM-M-03', cadence: 'Monthly', scope: 'Governance',
    title: 'Review logs, incidents and KPIs; update records',
    procedure: 'Review the month’s incidents, alarms, PLC-offline events, CI failures, SLA/MTTR and PM completion. Complete the monthly report, update the maintenance log and create improvement actions with owners. Acceptance: monthly report completed and actions assigned.',
    owner: 'WM', minutes: 30, evidence: 'Monthly report; action list', changeControl: 'No',
  },
  {
    id: 'PM-M-04', cadence: 'Monthly', scope: 'IMM-01 / PLC',
    title: 'Verify S7-1200 interface and DB1 tag map',
    procedure: 'Confirm PLC ping and TCP 102 reachability, rack 0/slot 1, /api/health connected=true and no unexpected badTags. Check settings.json matches the PLC target. Compare the 33-tag DB1 map in src/tags.js with plc/LADDER.md. Confirm DB1 MachineData is non-optimized and PUT/GET is as designed. PLC-side changes require OT/MOC approval. Acceptance: stable connected state and matching tag map documented.',
    owner: 'OE', minutes: 30, evidence: 'PLC verification sheet in maintenance log', changeControl: 'OT approval required for PLC-side changes',
  },
  {
    id: 'PM-M-05', cadence: 'Monthly', scope: 'GitHub repo',
    title: 'Review GitHub security settings and repository hygiene',
    procedure: 'Verify branch protection/ruleset on main, Actions permissions, Dependabot/secret scanning/CodeQL status, collaborator and deploy-key list, stale branches/releases and age of tokens/secrets. Acceptance: protections intact, no unauthorised access, stale items removed or ticketed.',
    owner: 'GA', minutes: 20, evidence: 'Security settings checklist; access export', changeControl: 'No',
  },
  {
    id: 'PM-M-06', cadence: 'Monthly', scope: 'OEE HMI',
    title: 'Regenerate OEE docs and run full regression',
    procedure: 'Run npm.cmd run build (docs generation + 17 tests). Confirm 50 networks and the DB1/IO CSV exports are unchanged or reviewed, then open /ladder.html. Commit regenerated outputs if they changed. Acceptance: build passes and committed generated docs match the source.',
    owner: 'WM', minutes: 20, evidence: 'CI/build output; release notes', changeControl: 'No — any code change follows the PR process',
  },
  {
    id: 'PM-M-07', cadence: 'Monthly', scope: 'Both apps / Host',
    title: 'Check storage, retention and runtime-data separation',
    procedure: 'Confirm logs and backups are within retention, remove temporary files, and confirm .env, data/settings.json, logs and node_modules are not tracked in Git. Check disk headroom for 90 days. Acceptance: no secrets/runtime data in Git and capacity plan current.',
    owner: 'WM', minutes: 15, evidence: 'Hygiene check output; maintenance log', changeControl: 'No',
  },

  // -------------------------------------------------------------- QUARTERLY
  {
    id: 'PM-Q-01', cadence: 'Quarterly', scope: 'Both apps / Host',
    title: 'Full restore and disaster-recovery drill',
    procedure: 'On a clean folder or spare host, clone the backup mirror. Install IMM dependencies with npm ci, run OEE tests, restore config from the vault, start both apps on staging ports and run smoke checks. Verify the data source (simulator only if no PLC access). Record RTO, RPO and issues found. Acceptance: both apps rebuilt and verified; drill report attached.',
    owner: 'WM', minutes: 120, evidence: 'DR drill report; smoke output', changeControl: 'Staging only',
  },
  {
    id: 'PM-Q-02', cadence: 'Quarterly', scope: 'GitHub / Host / Network',
    title: 'Quarterly access review',
    procedure: 'Review org/repo owners, collaborators, outside collaborators, PATs/SSH/deploy keys, GitHub Apps/Actions secrets, host admins, service accounts, firewall rules to TCP 3000/3100/102 and PLC access. Remove leavers, rotate secrets older than policy, confirm MFA. Acceptance: access list signed off; corrective actions raised with dates.',
    owner: 'GA', minutes: 45, evidence: 'Signed access review template', changeControl: 'Access removals are immediate; additions need owner approval',
  },
  {
    id: 'PM-Q-03', cadence: 'Quarterly', scope: 'Both apps',
    title: 'Upgrade and technical-debt review',
    procedure: 'Run npm outdated and npm audit; review the Node.js release/EOL schedule, browser, TIA Portal and PLC firmware compatibility, major Dependabot updates, test coverage gaps and flaky tests. Decide upgrade work, owners and dates. Acceptance: upgrade backlog prioritised with owners and target dates.',
    owner: 'WM', minutes: 60, evidence: 'Upgrade backlog; risk register update', changeControl: 'No — planning only',
  },
  {
    id: 'PM-Q-04', cadence: 'Quarterly', scope: 'Both apps / Host',
    title: 'Performance and stability review',
    procedure: 'Review 7/30-day uptime, poll latency, WebSocket freshness, browser responsiveness, CPU/memory/disk trends and reconnect behaviour against the baseline. Run load tests on staging only. Acceptance: metrics within targets, or tuning/capacity ticket raised.',
    owner: 'WM', minutes: 60, evidence: 'Performance trend table', changeControl: 'No — production load testing is prohibited',
  },
  {
    id: 'PM-Q-05', cadence: 'Quarterly', scope: 'Both apps',
    title: 'Rollback rehearsal',
    procedure: 'In staging, deploy the previous tagged release, verify health and smoke checks, then redeploy the current tag. Record commands, time taken and any lockfile issues. Acceptance: rollback completes within the 30-minute target and steps are documented.',
    owner: 'WM', minutes: 60, evidence: 'Rollback record in runbook', changeControl: 'Staging only',
  },
  {
    id: 'PM-Q-06', cadence: 'Quarterly', scope: 'Host / Network',
    title: 'Security exposure test',
    procedure: 'From another LAN PC (and from any internet-facing path, if one exists), confirm TCP 3000/3100 and APIs are unreachable unless explicitly approved. Verify TLS/SSO or reverse-proxy authentication, firewall scope, bind addresses and absence of default credentials. Acceptance: exposure matches the approved access matrix; gaps fixed or escalated.',
    owner: 'IS', minutes: 45, evidence: 'Port scan/exposure test result', changeControl: 'Coordinate any firewall change with IT/OT',
  },
  {
    id: 'PM-Q-07', cadence: 'Quarterly', scope: 'Governance',
    title: 'Quarterly service review',
    procedure: 'Review SLA/KPIs, incidents and RCA actions, the risk register, PM completion, backup drill results and budget actuals. Confirm next quarter’s maintenance windows with plant operations and update this plan. Acceptance: minutes, decisions and signed actions recorded.',
    owner: 'SO', minutes: 45, evidence: 'Quarterly review minutes', changeControl: 'No',
  },

  // ------------------------------------------------------------ SEMIANNUAL
  {
    id: 'PM-S-01', cadence: 'Semiannual', scope: 'Both apps / GitHub',
    title: 'Platform and lifecycle review',
    procedure: 'Review Node.js LTS/EOL dates, major dependencies, GitHub Actions runtime versions, TIA Portal/PLC firmware/browser support and host OS support. Scope required upgrades and budget. Acceptance: lifecycle register updated and upgrade plan approved.',
    owner: 'WM', minutes: 180, evidence: 'Lifecycle register; approved upgrade plan', changeControl: 'No — planning; resulting changes follow change control',
  },
  {
    id: 'PM-S-02', cadence: 'Semiannual', scope: 'Both apps / Continuity',
    title: 'Incident and continuity tabletop exercise',
    procedure: 'Walk through scenarios: PLC disconnect, host failure, GitHub outage/account lockout, corrupted settings, accidental internet exposure. Verify contacts, backup retrieval, manual workaround and operator communication. Acceptance: exercise notes recorded and gaps assigned.',
    owner: 'SO', minutes: 120, evidence: 'Tabletop exercise notes; action list', changeControl: 'No',
  },
  {
    id: 'PM-S-03', cadence: 'Semiannual', scope: 'Both apps / People',
    title: 'Documentation and cross-training refresh',
    procedure: 'Walk through READMEs, runbook, backup/restore and onboarding with the backup maintainer. Verify screenshots, links, DB1 layout and commands. Update the asset register and contact list. Acceptance: backup maintainer can run smoke checks and restore without help; docs updated.',
    owner: 'WM', minutes: 120, evidence: 'Training record; updated docs commit', changeControl: 'No',
  },

  // ----------------------------------------------------------------- ANNUAL
  {
    id: 'PM-A-01', cadence: 'Annual', scope: 'Governance',
    title: 'Annual plan, risk and budget review',
    procedure: 'Review scope, asset inventory, SLA, RACI, risk register, effort actuals versus plan, and hosting/licensing/hardware budget. Set next year’s windows and targets. Acceptance: next-year plan and budget approved.',
    owner: 'SO', minutes: 180, evidence: 'Approved annual plan and budget', changeControl: 'No',
  },
  {
    id: 'PM-A-02', cadence: 'Annual', scope: 'Host / Both apps',
    title: 'Full disaster-recovery and host rebuild exercise',
    procedure: 'Rebuild the production host from scratch or a validated spare: OS hardening, Node.js LTS, firewall, clone, restore configs, start services and verify from client PCs. Measure RTO/RPO and check spare/backup media. Acceptance: rebuild verified; RTO/RPO met or remediation plan approved.',
    owner: 'WM', minutes: 240, evidence: 'Rebuild report; RTO/RPO measurements', changeControl: 'Use spare host, or schedule an approved outage',
  },
  {
    id: 'PM-A-03', cadence: 'Annual', scope: 'GitHub / Network / OT',
    title: 'Annual security and OT safety review',
    procedure: 'Coordinate an internal/external network scan (if exposed), GitHub org audit, dependency/licence review, OT risk assessment for dashboards and confirmation of read-only PLC design and safety disclaimer. Review incident trends. Acceptance: report and remediation backlog signed by SO, IS and OT.',
    owner: 'IS', minutes: 240, evidence: 'Annual security/OT review report', changeControl: 'No — remediation work is scheduled separately',
  },
  {
    id: 'PM-A-04', cadence: 'Annual', scope: 'Assets / Governance',
    title: 'Renewals and lifecycle dates',
    procedure: 'Review TLS certificate, domain, GitHub plan, backup storage, UPS battery, host warranty and TIA/PLC support dates. Renew or raise a purchase request at least 30 days ahead. Acceptance: renewals register updated; no lapse due.',
    owner: 'SO', minutes: 60, evidence: 'Renewals register', changeControl: 'No',
  },
  {
    id: 'PM-A-05', cadence: 'Annual', scope: 'GitHub / Governance',
    title: 'Year-end archive and next-year calendar',
    procedure: 'Archive maintenance logs, reports, drill evidence and a tagged release snapshot. Generate next year’s calendar/ICS with the build script (node maintenance/scripts/build-calendar.mjs <year>) and verify the archive can be restored. Acceptance: archive stored per retention and next-year calendar published.',
    owner: 'WM', minutes: 60, evidence: 'Archive index; next-year calendar files', changeControl: 'No',
  },
];

// ---------------------------------------------------------------------------
// Asset / system breakdown
// ---------------------------------------------------------------------------
export const assets = [
  { id: 'AST-01', asset: 'GitHub organization and repository (source, issues, PRs, Releases, Actions)', criticality: 'High', owner: 'GA / WM', location: 'GitHub', backup: 'Local bare mirror + encrypted offsite archive (weekly); GitHub as primary', checks: 'Monthly repo hygiene; quarterly access review; CI on every PR' },
  { id: 'AST-02', asset: 'GitHub Actions CI workflow and generated-doc drift guard', criticality: 'Medium', owner: 'WM', location: '.github/workflows/ci.yml', backup: 'In repository and mirror', checks: 'Weekly triage (PM-W-01); monthly settings (PM-M-05)' },
  { id: 'AST-03', asset: 'Dependabot, secret scanning, CodeQL and security advisories', criticality: 'High', owner: 'GA / IS', location: 'GitHub Security tab', backup: 'Configuration documented in GITHUB_SETUP.md', checks: 'Daily alerts; weekly triage; quarterly access/security review' },
  { id: 'AST-04', asset: 'IMM-01 web app (Node.js, Express 5, ws, dotenv, nodes7; port 3000)', criticality: 'High (if used for production visibility)', owner: 'WM', location: 'injection-molding-iot/ on plant host', backup: 'Source in Git + mirror; rebuild with npm ci', checks: 'Daily health; weekly smoke; monthly patch; tests in CI' },
  { id: 'AST-05', asset: 'IMM-01 runtime configuration (data/settings.json, .env, env defaults)', criticality: 'High', owner: 'WM', location: 'Host PC: injection-molding-iot/data/settings.json; .env (gitignored)', backup: 'Encrypted vault; backup on change and daily; monthly restore test', checks: 'Config restore (PM-M-02); hygiene (PM-M-07)' },
  { id: 'AST-06', asset: 'IMM-01 in-memory state (15-min rolling history, active alarms, derived KPIs)', criticality: 'Medium', owner: 'WM', location: 'Node.js process memory', backup: 'Not persisted — expected loss on restart; no backup', checks: 'Smoke and trend check (PM-W-02); document data-loss expectation' },
  { id: 'AST-07', asset: 'IMM-01 PLC link: S7-1200 DB1 MachineData, 33 tags, S7comm TCP 102, rack 0 / slot 1 (read-only)', criticality: 'High', owner: 'OE / WM', location: 'Plant OT network; TIA Portal project under OT control', backup: 'PLC/TIA project backed up by OT separately; tag map in Git', checks: 'Monthly interface/tag verification (PM-M-04); OT change control' },
  { id: 'AST-08', asset: 'OEE monitor + 50-network simulator HMI (zero npm dependencies; port 3100)', criticality: 'Medium (demo/training until a real PLC integration is validated)', owner: 'WM', location: 's7-1200-oee/ on host', backup: 'Source in Git + mirror; zero dependencies', checks: 'Daily health; weekly smoke; 17 tests + docs build monthly and in CI' },
  { id: 'AST-09', asset: 'OEE generated artifacts (docs/OEE_LADDER.md, docs/ladder.html, plc/*.csv)', criticality: 'Medium', owner: 'WM', location: 's7-1200-oee/docs and plc', backup: 'Regenerated from source; tracked in Git', checks: 'CI drift check; monthly npm run build (PM-M-06)' },
  { id: 'AST-10', asset: 'Host PC / VM, operating system, Node.js runtime, service auto-start', criticality: 'High', owner: 'IS / WM', location: 'Plant server room or plant PC', backup: 'Build notes + config backup; rebuild via PM-Q-01 / PM-A-02; optional host image', checks: 'Weekly capacity; monthly OS/Node patches; annual rebuild' },
  { id: 'AST-11', asset: 'Network path, firewall rules, reverse proxy/TLS/SSO (if remote access is approved)', criticality: 'High', owner: 'IS / OE', location: 'Plant LAN / OT VLAN / reverse proxy', backup: 'Firewall and proxy config exported to vault', checks: 'Quarterly exposure test (PM-Q-06); access review (PM-Q-02)' },
  { id: 'AST-12', asset: 'Backups and secrets vault (mirror, config backups, .env, encryption keys, recovery codes)', criticality: 'High', owner: 'WM / IS', location: '3-2-1: host-adjacent + offline + offsite/cloud encrypted', backup: 'This is the backup asset; keys escrowed separately', checks: 'Weekly verify; monthly config restore; quarterly DR drill' },
  { id: 'AST-13', asset: 'Monitoring, logs and maintenance records (health endpoints, alerts, log files, register)', criticality: 'Medium', owner: 'WM', location: 'Host logs/ and GitHub Issues / maintenance/templates', backup: 'Monthly report archived; logs rotated per retention', checks: 'Daily alerts; monthly KPI review' },
  { id: 'AST-14', asset: 'UPS, spare hardware and network spares', criticality: 'Medium', owner: 'IS / SO', location: 'Server room / IT store', backup: 'Spare PC/disk image; UPS battery', checks: 'Annual renewal/health check (PM-A-04); DR rebuild uses spare' },
  { id: 'AST-15', asset: 'Accounts, documentation and training (GitHub admins, MFA, runbooks, cross-training)', criticality: 'Medium', owner: 'SO / WM', location: 'Vault, repository, onboarding records', backup: 'Recovery codes in vault; at least two org owners', checks: 'Quarterly access review; semiannual training refresh' },
];

// ---------------------------------------------------------------------------
// Work breakdown structure
// ---------------------------------------------------------------------------
export const wbs = [
  { id: 'WP-01', package: 'Governance and repository administration', scope: 'Maintain plan, asset register, RACI, labels, issue/PR flow, release tags, access governance and management reporting.', tasks: 'PM-M-03, PM-M-05, PM-Q-02, PM-Q-07, PM-A-01, PM-A-04', lead: 'SO / GA', output: 'Approved plan; signed access reviews; quarterly minutes' },
  { id: 'WP-02', package: 'Preventive maintenance execution', scope: 'Execute daily, weekly, monthly, quarterly, semiannual and annual checks; record results and raise follow-up issues.', tasks: 'All PM-D / W / M / Q / S / A tasks', lead: 'WM (OP/OE support)', output: 'Maintenance log entries; monthly report; drill reports' },
  { id: 'WP-03', package: 'Breakdown and incident response', scope: 'Triage, contain, restore and close incidents; perform post-incident reviews and track MTTR and repeat failures.', tasks: 'Event-driven — BREAKDOWN_RUNBOOK.md', lead: 'WM / OE / IS', output: 'Incident tickets; PIR records; SLA metrics' },
  { id: 'WP-04', package: 'Security and access management', scope: 'MFA, least privilege, branch rules, Dependabot/secret scanning/CodeQL, secret rotation, network exposure, reverse proxy/TLS/SSO, vulnerability SLAs.', tasks: 'PM-D-03, PM-W-01, PM-M-05, PM-Q-02, PM-Q-06, PM-A-03', lead: 'IS / GA', output: 'Security settings checklist; vulnerability register; access matrix' },
  { id: 'WP-05', package: 'Patching and lifecycle management', scope: 'Patch Node.js, npm dependencies, OS, Actions runners/actions, browsers; track TIA/PLC firmware compatibility and EOL dates.', tasks: 'PM-M-01, PM-Q-03, PM-S-01, PM-A-04', lead: 'WM / OE', output: 'Release tags; audit results; lifecycle register' },
  { id: 'WP-06', package: 'Monitoring, performance and capacity', scope: 'Operate health checks, alert routing, log rotation, baselines and trend reviews; manage disk/CPU/memory headroom.', tasks: 'PM-D-01, PM-D-02, PM-W-04, PM-Q-04', lead: 'WM', output: 'Uptime reports; capacity thresholds; alert records' },
  { id: 'WP-07', package: 'Backup, disaster recovery and continuity', scope: 'Maintain 3-2-1 backups, repo mirror, encrypted config vault, restore tests, DR drills and documented manual fallback.', tasks: 'PM-W-03, PM-M-02, PM-Q-01, PM-A-02, PM-S-02', lead: 'WM / IS', output: 'Backup logs; restore test records; DR drill reports' },
  { id: 'WP-08', package: 'Release and change management', scope: 'PR + CI gate, version tags, changelog, maintenance windows, UAT, staged rollout one app at a time, rollback rehearsal, OT MOC for PLC-side changes.', tasks: 'PM-M-01, PM-Q-05, event-driven changes', lead: 'WM / SO', output: 'Merged PRs; release notes; change records; rollback evidence' },
  { id: 'WP-09', package: 'Documentation and knowledge management', scope: 'Keep READMEs, ladder docs, runbook, backup/restore guide, screenshots, onboarding and contact list current; cross-train a backup maintainer.', tasks: 'PM-M-06, PM-S-03, PM-A-05', lead: 'WM / OE', output: 'Updated docs commits; training records; archive index' },
  { id: 'WP-10', package: 'CI/CD and test automation', scope: 'Maintain GitHub Actions workflow, test matrices, OEE docs-drift guard, IMM syntax/audit/smoke checks, hygiene checks and flaky-test triage.', tasks: 'PM-W-01, PM-W-02, PM-M-06, PM-Q-03', lead: 'WM', output: 'Green CI runs; coverage/automation backlog' },
  { id: 'WP-11', package: 'Asset lifecycle, budget and improvement', scope: 'Maintain asset register, renewals, hardware/UPS/warranty, effort vs budget, improvement backlog and management review.', tasks: 'PM-A-01, PM-A-04, PM-Q-07, PM-S-01', lead: 'SO', output: 'Annual budget; renewals register; improvement roadmap' },
];

// ---------------------------------------------------------------------------
// RACI: R = Responsible, A = Accountable, C = Consulted, I = Informed
// ---------------------------------------------------------------------------
export const raci = [
  { activity: 'Own and approve maintenance plan, SLA and budget', SO: 'A', WM: 'R', OP: 'I', OE: 'C', IS: 'C', GA: 'C' },
  { activity: 'Execute daily and weekly preventive checks', SO: 'I', WM: 'R', OP: 'R', OE: 'C', IS: 'I', GA: 'I' },
  { activity: 'PLC interface verification and DB1 changes', SO: 'A', WM: 'C', OP: 'C', OE: 'R', IS: 'C', GA: 'I' },
  { activity: 'Incident triage, restore and post-incident review', SO: 'A', WM: 'R', OP: 'C', OE: 'R', IS: 'C', GA: 'I' },
  { activity: 'Security settings, access reviews and vulnerability response', SO: 'C', WM: 'C', OP: 'I', OE: 'C', IS: 'A', GA: 'R' },
  { activity: 'Backup, restore tests and DR exercises', SO: 'A', WM: 'R', OP: 'I', OE: 'C', IS: 'C', GA: 'I' },
  { activity: 'Release, deploy, rollback and change window', SO: 'A', WM: 'R', OP: 'I', OE: 'C', IS: 'C', GA: 'I' },
  { activity: 'Monitoring, KPI reporting and capacity planning', SO: 'A', WM: 'R', OP: 'C', OE: 'C', IS: 'C', GA: 'I' },
  { activity: 'Documentation, ladder docs and cross-training', SO: 'A', WM: 'R', OP: 'C', OE: 'C', IS: 'I', GA: 'I' },
];

// ---------------------------------------------------------------------------
// Service levels (proposed targets — System Owner approves)
// ---------------------------------------------------------------------------
export const sla = [
  {
    severity: 'SEV1 — Critical',
    definition: 'Production dashboard completely unavailable; wrong or misleading data being used for production decisions; security breach or unauthorised access; host compromise; loss of config/secrets.',
    response: '15 minutes during production hours (24/7 only if formally designated production-critical)',
    workaround: '1 hour',
    restore: '4 hours',
    review: 'Post-incident review within 5 business days',
    notify: 'SO, IS, OT and shift lead immediately; use local machine HMI in the meantime',
  },
  {
    severity: 'SEV2 — High',
    definition: 'Intermittent PLC disconnects or partial data loss; WebSocket/trend failure; one dashboard down when the other still covers the need; high-severity vulnerability with a fix available.',
    response: '1 business hour',
    workaround: '4 business hours',
    restore: '1 business day',
    review: 'Post-incident review within 10 business days',
    notify: 'SO, WM and affected shift lead',
  },
  {
    severity: 'SEV3 — Medium',
    definition: 'Minor bug or single page/ladder document issue; non-critical dependency alert; backup warning while another valid backup exists; moderate vulnerability with no known exploit.',
    response: '1 business day',
    workaround: 'Not required',
    restore: 'Next monthly window or 5 business days',
    review: 'Reviewed in monthly report',
    notify: 'WM and SO in the maintenance log',
  },
  {
    severity: 'SEV4 — Low',
    definition: 'Cosmetic issue, typo, documentation enhancement or feature request.',
    response: '3 business days',
    workaround: 'Not required',
    restore: 'Backlog / next planned release',
    review: 'Not required',
    notify: 'Logged in backlog',
  },
];

export const patchSla = [
  { class: 'Critical vulnerability / actively exploited', assess: 'Within 24 hours', remediate: 'Within 72 hours (sooner if internet-exposed)', note: 'Mitigate or isolate first if patching cannot meet the target; IS/SO may approve a risk exception up to 90 days with compensating controls.' },
  { class: 'High vulnerability', assess: 'Within 2 business days', remediate: 'Within 7 calendar days', note: 'Security updates from Dependabot are triaged immediately, not held for the monthly window.' },
  { class: 'Medium vulnerability', assess: 'Within 5 business days', remediate: 'Within 30 calendar days', note: 'Usually bundled into the monthly patching window (PM-M-01).' },
  { class: 'Low vulnerability', assess: 'Next monthly triage', remediate: 'Next quarterly window or backlog', note: 'Group with other minor upgrades to reduce change risk.' },
  { class: 'Node.js LTS / OS / GitHub Actions', assess: 'Monthly', remediate: 'Monthly patch; move Node major line at least 6 months before EOL', note: 'Semiannual lifecycle review (PM-S-01) confirms support dates; actions versions updated via Dependabot.' },
];

// ---------------------------------------------------------------------------
// Risk register
// ---------------------------------------------------------------------------
export const risks = [
  { id: 'R-01', risk: 'Unauthenticated dashboards exposed beyond the trusted network', cause: 'Both apps have no login; IMM /api/settings POST and OEE simulator POST endpoints are open. HOST=0.0.0.0, port forwarding or a misconfigured proxy could expose them.', likelihood: 'Medium', impact: 'High', rating: 'High', mitigation: 'Keep default bind 127.0.0.1; restrict 3000/3100 to approved hosts with host firewall; if remote access is required use a reverse proxy with TLS + SSO and MFA; never port-forward to the internet; quarterly exposure test (PM-Q-06).', owner: 'IS / WM', review: 'Quarterly' },
  { id: 'R-02', risk: 'Simulated or demo data mistaken for live production data', cause: 'IMM-01 defaults to simulator mode; OEE monitor is a simulator/training HMI only.', likelihood: 'Medium', impact: 'High', rating: 'High', mitigation: 'Daily check of mode/pill and data freshness; label OEE as demo/training until a real PLC integration is built and validated; require SO sign-off and UAT before production use; operators revert to machine HMI when in doubt.', owner: 'WM / OE / SO', review: 'Monthly' },
  { id: 'R-03', risk: 'PLC link unavailable or wrong values after OT change', cause: 'Wrong IP/rack/slot, PUT/GET disabled, DB1 optimized, firmware/TIA update or firewall change.', likelihood: 'Medium', impact: 'High', rating: 'High', mitigation: 'Monthly interface and tag-map verification (PM-M-04); OT/MOC approval for PLC-side changes; documented DB1 map and TIA checklist; simulator fallback for demos only.', owner: 'OE', review: 'Monthly' },
  { id: 'R-04', risk: 'GitHub repository or account unavailable or lost', cause: 'Outage, owner lockout, accidental deletion, force-push or loss of the only admin.', likelihood: 'Low', impact: 'High', rating: 'Medium', mitigation: 'At least two org owners with MFA; branch rules prevent force-push/deletion; weekly off-GitHub mirror and encrypted archive; quarterly restore drill; recovery codes in vault.', owner: 'GA / WM', review: 'Quarterly' },
  { id: 'R-05', risk: 'Runtime configuration or secrets lost or leaked', cause: '.env, data/settings.json, tokens or keys committed, corrupted or stored only on one PC.', likelihood: 'Medium', impact: 'High', rating: 'High', mitigation: 'Gitignore + secret scanning/push protection; encrypted vault; backup on change; monthly config restore test; rotate immediately if exposed; hygiene checks in CI.', owner: 'WM / IS', review: 'Monthly' },
  { id: 'R-06', risk: 'Unpatched dependencies or unsupported runtime', cause: 'Node.js/dependency vulnerabilities, EOL runtime, neglected Dependabot PRs, stale Actions versions.', likelihood: 'Medium', impact: 'High', rating: 'High', mitigation: 'Dependabot + npm audit + CI; monthly patch window (PM-M-01); semiannual lifecycle review (PM-S-01); patch SLAs tracked on the KPI report.', owner: 'WM', review: 'Monthly' },
  { id: 'R-07', risk: 'Single-maintainer dependency and knowledge loss', cause: 'Only one person knows deployment, PLC link, backup keys or runbooks.', likelihood: 'High', impact: 'Medium', rating: 'High', mitigation: 'Named backup maintainer; runbooks and asset register current; semiannual cross-training (PM-S-03); shared vault access; at least two GitHub owners.', owner: 'SO', review: 'Semiannual' },
  { id: 'R-08', risk: 'Host failure, disk full, corruption or power loss', cause: 'Aging PC, no UPS, log growth, OS corruption or hardware fault.', likelihood: 'Medium', impact: 'High', rating: 'High', mitigation: 'UPS; disk threshold >=15% free; weekly capacity check; log rotation; documented rebuild + spare hardware; annual DR rebuild (PM-A-02).', owner: 'IS / WM', review: 'Quarterly' },
  { id: 'R-09', risk: 'CI breakage from Actions/runtime changes or risky dependency PRs', cause: 'Deprecated action runtime, upstream breaking change or auto-merged PR without review.', likelihood: 'Medium', impact: 'Medium', rating: 'Medium', mitigation: 'Dependabot for Actions; branch protection with required CI; no auto-merge for major updates; monthly CI review; rollback tags.', owner: 'WM', review: 'Monthly' },
  { id: 'R-10', risk: 'Dashboards treated as a safety or certified OEE system', cause: 'Scope confusion: both apps are visibility/training tools, not safety functions or certified OEE.', likelihood: 'Medium', impact: 'High', rating: 'High', mitigation: 'Safety and design-assumption notices in both READMEs; OEE validation/UAT before production claims; OT risk assessment (PM-A-03); never use the web app for E-stop/guard/interlock functions.', owner: 'SO / OE', review: 'Semiannual' },
  { id: 'R-11', risk: 'Backups exist but cannot be restored', cause: 'Untested backups, lost encryption keys or missing restore steps.', likelihood: 'Low', impact: 'High', rating: 'Medium', mitigation: 'Monthly config restore test (PM-M-02); quarterly full DR drill (PM-Q-01); key escrow; restore report signed off.', owner: 'WM', review: 'Quarterly' },
  { id: 'R-12', risk: 'Port conflicts or undocumented host changes', cause: 'Another service uses 3000/3100, or manual edits bypass change control.', likelihood: 'Medium', impact: 'Low', rating: 'Low', mitigation: 'Baseline port/config register; health checks; change log; monthly host hygiene; set HOST/PORT explicitly and document overrides.', owner: 'WM', review: 'Monthly' },
];

// ---------------------------------------------------------------------------
// KPIs
// ---------------------------------------------------------------------------
export const kpis = [
  { kpi: 'Dashboard availability in production hours', target: '>= 99.0% (after 30-day baseline)', source: 'Uptime monitor + health checks', frequency: 'Monthly', owner: 'WM' },
  { kpi: 'Preventive maintenance completed on time', target: '>= 95% of scheduled tasks', source: 'Maintenance log vs schedule', frequency: 'Monthly', owner: 'WM' },
  { kpi: 'SEV1/SEV2 incidents restored within SLA', target: '>= 95% each quarter', source: 'Incident register / issue timestamps', frequency: 'Quarterly', owner: 'WM' },
  { kpi: 'Configuration restore test', target: '100% pass monthly; RTO <= 1 hour', source: 'PM-M-02 record', frequency: 'Monthly', owner: 'WM' },
  { kpi: 'Full DR drill', target: '100% pass quarterly; RTO/RPO met or remediation plan', source: 'PM-Q-01 / PM-A-02 report', frequency: 'Quarterly', owner: 'WM / IS' },
  { kpi: 'Critical/high vulnerabilities outside patch SLA', target: '0', source: 'GitHub security alerts + audit + patch register', frequency: 'Monthly', owner: 'WM / IS' },
  { kpi: 'CI success rate (default branch)', target: '>= 95%', source: 'GitHub Actions runs', frequency: 'Monthly', owner: 'WM' },
  { kpi: 'Generated OEE docs match source', target: '100% (zero drift in CI)', source: 'OEE job / git diff guard', frequency: 'Every PR + monthly', owner: 'WM' },
  { kpi: 'Daily check completion', target: '>= 95% of operating days', source: 'Maintenance log', frequency: 'Monthly', owner: 'OP / WM' },
  { kpi: 'Backup freshness', target: 'Mirror <= 7 days; config backup <= 24 hours after change', source: 'Backup log', frequency: 'Weekly', owner: 'WM' },
];

// ---------------------------------------------------------------------------
// Recommended GitHub labels (name,color without #,description)
// ---------------------------------------------------------------------------
export const labels = [
  { name: 'maintenance', color: '1D76DB', description: 'Preventive maintenance task or PM record' },
  { name: 'incident', color: 'D93F0B', description: 'Service degradation or outage (breakdown maintenance)' },
  { name: 'change', color: '5319E7', description: 'Planned change or upgrade request' },
  { name: 'security', color: 'B60205', description: 'Security or access issue' },
  { name: 'dependencies', color: '0366D6', description: 'Dependency or GitHub Actions update' },
  { name: 'github-actions', color: '2088FF', description: 'CI/CD workflow or runner issue' },
  { name: 'documentation', color: '0075CA', description: 'Docs, runbooks and generated ladder references' },
  { name: 'backup-dr', color: 'FBCA04', description: 'Backup, restore or disaster recovery' },
  { name: 'sev1', color: 'B60205', description: 'Critical incident — restore target 4 hours' },
  { name: 'sev2', color: 'D93F0B', description: 'High incident — restore target 1 business day' },
  { name: 'sev3', color: 'FBCA04', description: 'Medium — next monthly window' },
  { name: 'sev4', color: '0E8A16', description: 'Low / backlog' },
];

export const quickDailyCard = [
  'IMM-01 /api/health -> ok=true, connected=true; mode = plc for production, sim only for demos.',
  'IMM-01 header pill = PLC ONLINE; timestamps/values/trends are fresh; no unexplained alarms or badTags.',
  'OEE /api/health -> ok=true; monitor clock, counters and event log are alive.',
  'OEE is demo/training only until a real PLC integration is validated and signed off.',
  'Check alerts: failed CI, failed backup, uptime alert or new high/critical security alert.',
  'Any doubt about data -> tell the shift lead and use the machine HMI/local panel; open an incident issue.',
];
