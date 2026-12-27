# Monthly Maintenance Report — `<YYYY-MM>`

| | |
| --- | --- |
| **Prepared by** | `<name / role>` |
| **Reviewed with** | `<System Owner / WM / OE / GA>` |
| **Report date** | `<YYYY-MM-DD>` |
| **Data sources** | Maintenance log, workbook, GitHub Actions/Security, uptime monitor, backup logs, incident register |

## 1. Executive summary (5 lines max)

- Overall service status: `<healthy / degraded / incidents>`
- Key events this month: `<releases, incidents, changes, drills>`
- Top 3 risks/blockers and decisions needed: `<...>`
- Next month's focus: `<...>`

## 2. KPI scorecard

| KPI | Target | This month | Trend vs last month | Status (Green/Amber/Red) | Comment / action |
| --- | --- | --- | --- | --- | --- |
| Dashboard availability in production hours | ≥ 99.0% | `<%>` | `<↑/↓/→>` |  |  |
| PM tasks completed on time | ≥ 95% | `<done / due = %>` |  |  |  |
| SEV1/SEV2 restored within SLA | ≥ 95% (quarter view) | `<restored / total>` |  |  |  |
| Config restore test (PM-M-02) | Pass, RTO ≤ 1 h | `<Pass/Fail/Not due>` |  |  |  |
| Critical/high vulnerabilities outside patch SLA | 0 | `<count>` |  |  |  |
| CI success rate (default branch) | ≥ 95% | `<%>` |  |  |  |
| Generated OEE docs match source | 100% | `<Yes/No>` |  |  |  |
| Daily check completion | ≥ 95% | `<days done / operating days = %>` |  |  |  |
| Backup freshness | Mirror ≤ 7 d; config ≤ 24 h after change | `<latest mirror / config age>` |  |  |  |
| Open maintenance/incident issues | — | `<open / overdue>` |  |  |  |

## 3. Preventive maintenance completed

| Task ID | Task | Due date | Completed date | Result | Minutes | Evidence link | Follow-up |
| --- | --- | --- | --- | --- | ---: | --- | --- |
| `PM-D-*` | Daily checks | Operating days |  |  |  |  |  |
| `PM-W-01..04` | Weekly tasks (× weeks) | Mondays |  |  |  |  |  |
| `PM-M-01..07` | Monthly tasks |  |  |  |  |  |  |

- PM completion: `<X of Y due tasks on time = %>`
- Overdue / missed tasks and reason: `<...>`
- Tasks completed late or with follow-up: `<...>`

## 4. Incidents and service

| Incident | Severity | Start | Restored | RTO vs target | Root cause (1 line) | PIR status | Follow-up |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `#__` | SEV_ |  |  |  |  |  |  |

- Incidents this month: `<count by severity>`; MTTR: `<time>`
- Repeat incidents / trends: `<...>`
- Operator fallback used: `<hours / none>`; any data-integrity concerns: `<...>`

## 5. Releases, changes and CI

| Date | Release/tag | App | Change summary | PR/issue | Rollback point | Result |
| --- | --- | --- | --- | --- | --- | --- |
|  |  |  |  |  |  |  |

- CI runs: `<passed / total = %>`; scheduled run result: `<pass/fail>`
- Failed pipelines / flaky tests / actions drift: `<...>`
- Docs drift or generated artifact changes: `<...>`

## 6. Security, access and vulnerabilities

- Dependabot / npm audit summary: `critical __ / high __ / medium __ / low __`
- Alerts outside SLA / exceptions (with expiry): `<...>`
- Access changes / leavers processed: `<...>`
- Exposure/network changes: `<...>`
- Incidents or suspicious activity: `<...>`

## 7. Backup, restore and DR

- Weekly mirror verifications: `<passed / total>`; newest commit in mirror: `<SHA/date>`
- Offsite encrypted archive: `<date / checksum verified?>`
- Config vault updated after changes: `<yes/no/n/a>`
- Restore test (if due): `<Pass/Fail, RTO, issues, action owner>`
- Next drill due: `<PM-Q-01 / PM-A-02 date>`

## 8. Host, performance and capacity

| Metric | Baseline / target | Current | Comment |
| --- | --- | --- | --- |
| Disk free % | ≥ 15% |  |  |
| Memory / CPU trend | Stable |  |  |
| IMM poll latency / bad tags | No sustained bad tags |  |  |
| WebSocket freshness | ≤ 2 × pollMs |  |  |
| Node.js / OS versions | Node 24/26 supported |  |  |
| Log rotation done | Yes |  |  |

## 9. Risks, decisions and actions

| Action / decision | Owner | Due date | Status | Linked issue |
| --- | --- | --- | --- | --- |
|  |  |  |  |  |

- Risk register changes proposed: `<R-__ rating/control change>`
- Decisions needed from System Owner: `<...>`
- Next month's maintenance window confirmed with operations: `<date/time / pending>`

## 10. Sign-off

| Role | Name | Date | Comment |
| --- | --- | --- | --- |
| Prepared by (WM) |  |  |  |
| Reviewed by (SO) |  |  |  |
