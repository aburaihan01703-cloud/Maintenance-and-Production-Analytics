# Post-Incident Review (PIR)

> Required for **SEV1 within 5 business days** and **SEV2 within 10 business days**. Blameless: focus on system conditions, detection and controls, not individuals. Do not include secrets, tokens, passwords or exploit details in a public issue; use private/approved storage.

| Field | Value |
| --- | --- |
| **Incident / issue** | `#___` |
| **Severity** | `SEV_` |
| **Status / date** | `<Draft / Reviewed / Approved>` — `<YYYY-MM-DD>` |
| **Facilitator** | `<name>` |
| **Attendees** | `<names / roles>` |
| **Affected apps/assets** | `<IMM-01 / OEE / Host / GitHub / Network / Backups>` |
| **Incident commander / owner** | `<name>` |

## 1. Executive summary (3–5 lines)

- What happened, for how long, who was affected, how it was fixed, what changes now.

## 2. Impact

| Item | Detail |
| --- | --- |
| Start (local time) |  |
| Detected (local time) / by whom or what |  |
| Restored (workaround) |  |
| Closed (permanent fix / ticket closed) |  |
| Total downtime / degraded time |  |
| Production impact / operator fallback used | `<machine HMI/local panel for __ minutes; no safety impact / describe>` |
| Data impact | `<e.g., 15-min IMM in-memory history lost; persisted data unaffected>` |
| Security/privacy/compliance impact | `<none / describe; notified parties>` |
| SLA against target | `<met / missed by __; target __>` |

## 3. Timeline (local plant time)

| Time | Event / action | Who |
| --- | --- | --- |
|  |  |  |

## 4. Root cause and contributing factors

- **Trigger (what changed or failed):**
- **Root cause (why the system allowed it):**
- **Contributing factors (detection, design, process, people, tooling, environment):**
- **5 Whys (optional):**

## 5. Detection, response and recovery

| Question | Assessment |
| --- | --- |
| How was it detected? Would monitoring catch it earlier? |  |
| Was the severity correct? Escalation and notification timely? |  |
| Did the runbook apply? What was missing or wrong? |  |
| Were backup/rollback/fallback usable and fast enough? |  |
| Was evidence/secrets handled correctly? |  |

**What went well:**
- 

**What was difficult / what surprised us:**
- 

## 6. Action items

| # | Action (fix root cause / detect earlier / reduce impact / update docs or tests) | Type (Prevent/Detect/Mitigate/Document) | Owner | Due date | Linked issue/PR | Status |
| --- | --- | --- | --- | --- | --- | --- |
| 1 |  |  |  |  |  | Open |

- Risk register updated? `<R-__ changed/added/removed — link>`
- Runbook/plan/workbook updated? `<commit/PR>`
- Test or monitoring added? `<link>`
- Training/communication needed? `<...>`

## 7. Approvals

| Role | Name | Date | Decision / comment |
| --- | --- | --- | --- |
| System Owner |  |  |  |
| Web Maintainer |  |  |  |
| IT / Security (if security-related) |  |  |  |
| OT / PLC Engineer (if PLC/OT-related) |  |  |  |
