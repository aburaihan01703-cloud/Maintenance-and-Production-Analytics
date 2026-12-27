# Security Policy

## Supported versions

This is an internal/plant-maintenance repository. Security fixes are applied to the `main` branch and released as tags; there is no long-term support for older tags. See the patch SLAs in [`maintenance/MAINTENANCE_PLAN.md`](maintenance/MAINTENANCE_PLAN.md).

## Reporting a vulnerability

- **Do not open a public issue with exploit details, secrets, `.env` contents, real PLC IPs or customer data.**
- Use GitHub **Security → Report a vulnerability** (private vulnerability reporting) if it is enabled for the repository.
- Otherwise contact the security contact: **`<SECURITY_CONTACT_EMAIL>` — replace before publishing** (and CC the System Owner listed in `maintenance/data/plan-data.mjs`).
- Include: affected app/version or commit, steps to reproduce, impact, and any suggested mitigation. Redact credentials and plant identifiers.

Targets: acknowledge within **2 business days**; critical/high issues are assessed within 24–48 hours and remediated per the patch SLA (critical ≤ 72 hours, high ≤ 7 calendar days).

## Security model and known constraints

- **Both apps have no authentication.** IMM-01's `/api/settings` (POST) and the OEE simulator's POST endpoints are unauthenticated. Keep both services on `127.0.0.1` or a trusted OT VLAN behind host firewall rules. If remote/LAN access by untrusted users is required, put a reverse proxy with TLS and SSO/MFA in front and restrict ports 3000 and 3100 to approved hosts.
- **Never expose either dashboard directly to the internet.** GitHub Pages is not suitable: both apps require a Node.js server; no runtime secrets belong in GitHub Pages or client-side code.
- **OT boundary.** IMM-01 reads a Delta DVP-10SX over Modbus RTU on COM2 RS-485 (via a local serial port/USB adapter) or Modbus TCP through a serial device server. Its client reads only X0 (function 02) and D2000–D2009 (function 03), is read-only and has no write method. Modbus has no authentication or encryption: restrict physical/RS-485 and gateway-port access to the dashboard host, keep the gateway off the internet, and follow OT change control for PLC program changes (see `injection-molding-iot/plc/LADDER.md`). The S7-1200 OEE monitor is a simulator/training HMI until a real PLC integration is validated.
- **Not a safety system.** Dashboards do not replace the machine HMI, E-stop, guard interlocks or safety PLC functions.
- **Repository hygiene.** `.env`, `data/settings.json`, logs, `node_modules` and backups are gitignored. CI includes secret-pattern and tracked-file checks; enable GitHub secret scanning/push protection and Dependabot where available.

See [`maintenance/BACKUP_RECOVERY_SECURITY.md`](maintenance/BACKUP_RECOVERY_SECURITY.md) for access controls, backup/key handling and incident response.
