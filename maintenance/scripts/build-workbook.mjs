#!/usr/bin/env node
/**
 * Builds the formatted Excel workbook from maintenance/data/plan-data.mjs and the
 * generated calendar CSV.
 *
 * Requires ExcelJS (not shipped in the repo):
 *   npm install --no-save exceljs
 *   node maintenance/scripts/build-workbook.mjs
 * or point EXCELJS_PATH at an existing install:
 *   $env:EXCELJS_PATH="C:\path\to\node_modules\exceljs"; node maintenance/scripts/build-workbook.mjs
 *
 * Output: maintenance/GitHub-Web-Maintenance-Workbook-2027.xlsx
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import {
  meta, cadences, tasks, assets, wbs, roles, raci, sla, patchSla, risks, kpis, labels, quickDailyCard, cadenceTargets,
} from '../data/plan-data.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MAINT_DIR = path.resolve(__dirname, '..');
const require = createRequire(import.meta.url);
let ExcelJS;
try {
  ExcelJS = require(process.env.EXCELJS_PATH || 'exceljs');
} catch (err) {
  console.error('ExcelJS is required to build the workbook.');
  console.error('Run: npm install --no-save exceljs   (or set EXCELJS_PATH to an existing exceljs folder)');
  process.exit(1);
}

const C = {
  dark: 'FF1F2937', darker: 'FF111827', accent: 'FF0F766E', accentLight: 'FFCCFBF1',
  blue: 'FF1D4ED8', blueLight: 'FFDBEAFE', gray: 'FFF3F4F6', border: 'FFD1D5DB',
  white: 'FFFFFFFF', text: 'FF111827', muted: 'FF6B7280',
  green: 'FF166534', greenFill: 'FFDCFCE7', amber: 'FF92400E', amberFill: 'FFFEF3C7',
  red: 'FF991B1B', redFill: 'FFFEE2E2', purple: 'FF5B21B6', purpleFill: 'FFEDE9FE',
};
const solid = (argb) => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
const border = { top: { style: 'thin', color: { argb: C.border } }, left: { style: 'thin', color: { argb: C.border } }, bottom: { style: 'thin', color: { argb: C.border } }, right: { style: 'thin', color: { argb: C.border } } };

const year = meta.planYear;
const outFile = path.join(MAINT_DIR, `GitHub-Web-Maintenance-Workbook-${year}.xlsx`);
const calCsvPath = path.join(MAINT_DIR, `CALENDAR_${year}.csv`);

const cadenceNames = Object.keys(cadences);
const sum = (arr, fn) => arr.reduce((a, x) => a + fn(x), 0);
const cadenceSummary = cadenceNames.map((c) => {
  const list = tasks.filter((t) => t.cadence === c);
  const minutes = sum(list, (t) => t.minutes);
  return { cadence: c, tasks: list.length, minutes, occurrences: cadences[c].count, annualHours: (minutes * cadences[c].count) / 60, window: cadences[c].window };
});
const totalMinutesPerYear = sum(tasks, (t) => t.minutes * cadences[t.cadence].count);
const totalAnnualHours = totalMinutesPerYear / 60;

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------
function styleCell(cell, { bold = false, size = 10, color = C.text, fill, align = 'left', valign = 'middle', wrap = true, italic = false, numFmt } = {}) {
  cell.font = { name: 'Calibri', size, bold, italic, color: { argb: color } };
  if (fill) cell.fill = solid(fill);
  cell.alignment = { horizontal: align, vertical: valign, wrapText: wrap };
  if (numFmt) cell.numFmt = numFmt;
}
function styleRow(row, opts = {}) {
  row.eachCell({ includeEmpty: true }, (cell) => {
    cell.border = border;
    styleCell(cell, opts);
  });
}
function titleBlock(ws, title, subtitle, lastCol) {
  ws.mergeCells(1, 1, 1, lastCol);
  ws.mergeCells(2, 1, 2, lastCol);
  const t = ws.getCell(1, 1);
  t.value = title;
  styleCell(t, { bold: true, size: 16, color: C.white, fill: C.dark, align: 'left', wrap: false });
  ws.getRow(1).height = 30;
  const s = ws.getCell(2, 1);
  s.value = subtitle;
  styleCell(s, { size: 10, italic: true, color: C.muted, fill: C.gray, wrap: true });
  ws.getRow(2).height = 22;
}
function kvBlock(ws, startRow, pairs, labelWidth = 24, valueSpan = 3) {
  let r = startRow;
  for (const [k, v] of pairs) {
    const label = ws.getCell(r, 1);
    label.value = k;
    ws.mergeCells(r, 1, r, 2);
    styleCell(label, { bold: true, fill: C.gray, color: C.dark });
    label.border = border;
    ws.getCell(r, 2).border = border;
    const val = ws.getCell(r, 3);
    val.value = v;
    ws.mergeCells(r, 3, r, 3 + valueSpan);
    styleCell(val, { fill: C.white });
    ws.getRow(r).height = Math.max(20, 15 * (Math.ceil(String(v).length / (labelWidth * 2.2)) || 1) + 4);
    r++;
  }
  return r;
}
function addTable(ws, startRow, headers, rows, widths, opts = {}) {
  const { headerFill = C.dark, headerColor = C.white, zebra = true, heightFn, aligns = {}, numFmts = {}, freeze = false, autofilter = true } = opts;
  ws.columns = widths.map((w) => ({ width: w }));
  const headerRow = ws.getRow(startRow);
  headers.forEach((h, i) => {
    const cell = headerRow.getCell(i + 1);
    cell.value = h;
    cell.border = border;
    styleCell(cell, { bold: true, color: headerColor, fill: headerFill, align: 'left', valign: 'middle' });
  });
  headerRow.height = 28;
  rows.forEach((data, idx) => {
    const r = startRow + 1 + idx;
    const row = ws.getRow(r);
    data.forEach((val, c) => {
      const cell = row.getCell(c + 1);
      cell.value = val;
      cell.border = border;
      styleCell(cell, { fill: idx % 2 === 1 && zebra ? C.gray : C.white, align: aligns[c] || 'left', numFmt: numFmts[c] });
    });
    let h = 20;
    if (heightFn) h = Math.max(h, heightFn(data, widths));
    else {
      // generic wrapped-row estimate
      let lines = 1;
      data.forEach((val, c) => {
        const perLine = Math.max(8, widths[c] * 1.08);
        const text = String(val ?? '');
        lines = Math.max(lines, text.split(/\r?\n/).reduce((a, l) => a + Math.max(1, Math.ceil(l.length / perLine)), 0));
      });
      h = Math.min(180, 14.5 * lines + 5);
    }
    row.height = h;
  });
  const lastRow = startRow + rows.length;
  if (freeze) ws.views = [{ state: 'frozen', ySplit: startRow, xSplit: opts.xSplit || 0 }];
  if (autofilter && rows.length) {
    ws.autoFilter = { from: { row: startRow, column: 1 }, to: { row: lastRow, column: headers.length } };
  }
  return { headerRow: startRow, firstData: startRow + 1, lastRow };
}
function addRatingCF(ws, ref, mapping, startPriority = 1) {
  let p = startPriority;
  const rules = Object.entries(mapping).map(([text, [fill, color]]) => ({
    type: 'containsText', operator: 'containsText', text, priority: p++,
    style: { fill: solid(fill), font: { color: { argb: color }, bold: true } },
  }));
  ws.addConditionalFormatting({ ref, rules });
}

const wb = new ExcelJS.Workbook();
wb.creator = 'GitHub Web Maintenance Pack';
wb.title = meta.title;
wb.subject = 'Maintenance breakdown, preventive schedule, calendar, registers and log';
wb.description = `Generated ${meta.baselineDate} from maintenance/data/plan-data.mjs`;
wb.created = new Date(Date.UTC(2026, 11, 26));

// ===========================================================================
// 1. COVER
// ===========================================================================
{
  const ws = wb.addWorksheet('Cover', { properties: { tabColor: { argb: C.accent } } });
  ws.columns = [{ width: 3 }, { width: 24 }, { width: 30 }, { width: 30 }, { width: 30 }, { width: 3 }];
  ws.mergeCells('B2:E4');
  const t = ws.getCell('B2');
  t.value = 'GitHub Web Maintenance Pack';
  styleCell(t, { bold: true, size: 28, color: C.white, fill: C.dark, align: 'left', wrap: true });
  ws.mergeCells('B5:E5');
  const st = ws.getCell('B5');
  st.value = 'Maintenance breakdown, preventive schedule, calendar, registers and runbooks for IMM-01 Injection Molding IoT and the S7-1200 OEE Monitor';
  styleCell(st, { size: 12, color: C.white, fill: C.accent, align: 'left', wrap: true });
  ws.getRow(2).height = 28; ws.getRow(3).height = 28; ws.getRow(4).height = 20; ws.getRow(5).height = 38;

  let r = 7;
  r = kvBlock(ws, r, [
    ['Plan version', `${meta.version} — baseline ${meta.baselineDate}`],
    ['Plan year', `${year} (calendar and ICS generated; schedule repeats annually with dates regenerated)`],
    ['System Owner', meta.defaultAssignee],
    ['Primary maintainer', 'TBD — Web Maintainer (WM role); name a backup maintainer before go-live'],
    ['Scope', 'Both web apps in this workspace, GitHub repo/CI/security, plant host, backups, network exposure, docs and governance.'],
    ['Out of scope', 'Safety functions, PLC program edits (owned by OT under change control), machine repair, and production OEE certification.'],
    ['Review cycle', meta.reviewCycle],
  ], 40, 2);

  r += 1;
  const h = ws.getCell(r, 2);
  h.value = 'What is inside';
  styleCell(h, { bold: true, size: 12, color: C.white, fill: C.dark });
  ws.mergeCells(r, 2, r, 5);
  r++;
  const sheets = [
    ['Dashboard', 'One-page summary: effort, cadence targets, top immediate actions.'],
    ['Asset Register', '15 components/assets with criticality, owner, backup and checks.'],
    ['WBS', '11 work packages covering preventive, breakdown, security, backup, release and governance.'],
    ['Preventive Schedule', '29 tasks with procedure, acceptance criteria, owner, effort and evidence.'],
    [`Calendar ${year}`, '71 dated windows (weekly, monthly, quarterly, semiannual, annual) — import the ICS into Outlook/Google Calendar.'],
    ['Maintenance Log', 'Ready-to-use log with Result dropdowns; record every completed task here.'],
    ['RACI', 'Who is Responsible, Accountable, Consulted and Informed for each activity.'],
    ['SLA & Patch', 'Incident severity targets, response/restore times and vulnerability patch SLAs.'],
    ['Risk Register', '12 risks with likelihood, impact, controls, owner and review cadence.'],
    ['KPI Targets', '10 measurable maintenance and service KPIs.'],
    ['Roles & Labels', 'Role definitions/placeholders and recommended GitHub labels.'],
    ['Daily Quick Card', 'Printable shift card for the 10-minute daily check.'],
  ];
  sheets.forEach(([name, desc], i) => {
    const a = ws.getCell(r, 2);
    a.value = `${i + 1}. ${name}`;
    styleCell(a, { bold: true, fill: C.gray });
    a.border = border;
    const b = ws.getCell(r, 3);
    b.value = desc;
    ws.mergeCells(r, 3, r, 5);
    styleCell(b, { fill: i % 2 ? C.gray : C.white });
    b.border = border;
    ws.getRow(r).height = 19;
    r++;
  });

  r += 1;
  const how = ws.getCell(r, 2);
  how.value = 'How to use this workbook';
  styleCell(how, { bold: true, size: 12, color: C.white, fill: C.dark });
  ws.mergeCells(r, 2, r, 5);
  r++;
  const steps = [
    '1. Fill in names, emails and phone numbers for every role. Re-save this workbook and update maintenance/data/plan-data.mjs if you regenerate it.',
    '2. Import maintenance/maintenance-2027.ics into the team calendar. Adjust windows to your shift pattern at least 7 days before each quarter.',
    '3. Run the daily check (Daily Quick Card); log exceptions in Maintenance Log and open a GitHub issue for any failure.',
    '4. Work the weekly, monthly, quarterly, semiannual and annual tasks from the Preventive Schedule; record result, minutes and evidence.',
    '5. Review the Dashboard and KPI Targets monthly and quarterly; re-plan at PM-Q-07 and PM-A-01.',
  ];
  steps.forEach((s) => {
    const c = ws.getCell(r, 2);
    c.value = s;
    ws.mergeCells(r, 2, r, 5);
    styleCell(c, { fill: C.white });
    c.border = border;
    ws.getRow(r).height = 28;
    r++;
  });
  r += 1;
  const note = ws.getCell(r, 2);
  note.value = 'Reality check: GitHub hosts source, CI and issue tracking. These Node.js servers must run on the plant host (or approved cloud). GitHub Pages cannot host them. Both apps currently have no login — keep them on localhost/trusted OT LAN unless a TLS + SSO reverse proxy and firewall rules are put in front.';
  ws.mergeCells(r, 2, r, 5);
  styleCell(note, { italic: true, color: C.red, fill: C.redFill });
  note.border = border;
  ws.getRow(r).height = 48;
  ws.pageSetup = { orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
}

// ===========================================================================
// 2. DASHBOARD
// ===========================================================================
{
  const ws = wb.addWorksheet('Dashboard', { properties: { tabColor: { argb: C.blue } } });
  ws.columns = [{ width: 22 }, { width: 18 }, { width: 18 }, { width: 18 }, { width: 18 }, { width: 30 }];
  titleBlock(ws, 'Maintenance Dashboard', `${meta.title} · v${meta.version} · baseline ${meta.baselineDate}`, 6);
  ws.mergeCells('A4:F6');
  const card = ws.getCell('A4');
  card.value = `${tasks.length} preventive tasks   •   ${totalAnnualHours.toFixed(1)} person-hours/year   •   ${(totalAnnualHours / 12).toFixed(1)} h/month   •   ${(totalAnnualHours / 52).toFixed(1)} h/week\nPlanned effort excludes corrective incidents, major upgrades and optional external penetration testing.\nBaseline assumptions: 250 operating days, 52 weeks, 12 months, 4 quarters. Daily tasks are routine, not calendar blocks.`;
  styleCell(card, { bold: true, size: 12, color: C.dark, fill: C.accentLight, align: 'left', wrap: true });
  card.border = border;
  ws.getRow(4).height = 24; ws.getRow(5).height = 24; ws.getRow(6).height = 24;

  let r = 8;
  const h1 = ws.getCell(r, 1);
  h1.value = 'Effort by cadence';
  styleCell(h1, { bold: true, size: 12, color: C.white, fill: C.dark });
  ws.mergeCells(r, 1, r, 6);
  r++;
  const table = addTable(ws, r, ['Cadence', 'Tasks', 'Minutes per cycle', 'Occurrences / year', 'Annual hours', 'Window (local plant time)'],
    cadenceSummary.map((c) => [c.cadence, c.tasks, c.minutes, c.occurrences, Number(c.annualHours.toFixed(1)), c.window]),
    [22, 18, 18, 18, 18, 30], { aligns: { 1: 'center', 2: 'center', 3: 'center', 4: 'center' }, numFmts: { 4: '0.0' }, autofilter: false });
  const totalRow = ws.getRow(table.lastRow + 1);
  totalRow.values = ['TOTAL', tasks.length, '', '', Number(totalAnnualHours.toFixed(1)), 'Annual effort excludes corrective incidents, major upgrades and optional external testing.']; 
  totalRow.eachCell({ includeEmpty: true }, (cell, col) => {
    cell.border = border;
    styleCell(cell, { bold: true, fill: C.blueLight, align: col >= 2 && col <= 5 ? 'center' : 'left', numFmt: col === 5 ? '0.0' : undefined });
  });
  totalRow.height = 32;
  r = table.lastRow + 3;

  const h2 = ws.getCell(r, 1);
  h2.value = 'Proposed service targets (System Owner approves)';
  styleCell(h2, { bold: true, size: 12, color: C.white, fill: C.dark });
  ws.mergeCells(r, 1, r, 6);
  r++;
  r = kvBlock(ws, r, [
    ['Availability', `${cadenceTargets.availabilityPct}% during production hours — ${cadenceTargets.availabilityNote}`],
    ['PM completion', `>= ${cadenceTargets.pmCompletionPct}% of scheduled tasks completed on time`],
    ['SEV1 restore', `${cadenceTargets.rtoService}; RCA within 5 business days`],
    ['RPO / RTO', `Config RPO ${cadenceTargets.rpoConfig}. Repo mirror RPO ${cadenceTargets.rpoRepo}. ${cadenceTargets.rtoHost}`],
    ['Patch SLA', 'Critical <= 72 h; High <= 7 days; Medium <= 30 days; Low next quarterly window'],
  ], 20, 3);
  r += 1;

  const h3 = ws.getCell(r, 1);
  h3.value = 'First 30 days — do these first';
  styleCell(h3, { bold: true, size: 12, color: C.white, fill: C.dark });
  ws.mergeCells(r, 1, r, 6);
  r++;
  const actions = [
    ['1', 'Initialize Git, push to GitHub with the prepared CI, create labels, and protect main.', 'WM / GA', 'Days 1–3'],
    ['2', 'Fill in role names/contacts in data/plan-data.mjs and the asset register; name a backup maintainer.', 'SO', 'Week 1'],
    ['3', 'Enable Dependabot alerts/security updates, secret scanning/push protection and CodeQL default setup (where available).', 'GA / IS', 'Week 1'],
    ['4', 'Set up encrypted vault + 3-2-1 backup + uptime monitor for both /api/health endpoints.', 'WM / IS', 'Weeks 1–2'],
    ['5', 'Confirm bind/firewall posture (127.0.0.1 default; never internet-exposed); label OEE as demo/training only.', 'IS / SO', 'Weeks 1–2'],
    ['6', 'Import the 2027 ICS, run the first weekly check and local preventive-check script, and schedule the first monthly window.', 'WM / OP', 'Week 2'],
  ];
  actions.forEach((a, i) => {
    a.forEach((val, c) => {
      const cell = ws.getCell(r, c + 1);
      cell.value = val;
      if (c === 1) ws.mergeCells(r, 2, r, 4);
      cell.border = border;
      styleCell(cell, { fill: i % 2 ? C.gray : C.white, align: c === 0 ? 'center' : 'left', bold: c === 0 });
    });
    ws.getCell(r, 5).border = border; ws.getCell(r, 6).border = border;
    styleCell(ws.getCell(r, 5), { fill: i % 2 ? C.gray : C.white, align: 'left' });
    styleCell(ws.getCell(r, 6), { fill: i % 2 ? C.gray : C.white, align: 'left' });
    ws.getRow(r).height = 32;
    r++;
  });
  ws.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
}

// ===========================================================================
// 3. ASSET REGISTER
// ===========================================================================
{
  const ws = wb.addWorksheet('Asset Register', { properties: { tabColor: { argb: C.purple } } });
  const widths = [9, 34, 15, 12, 28, 32, 34];
  titleBlock(ws, 'Asset / System Breakdown Register', 'Use this to know what exists, how critical it is, who owns it, how it is backed up and what verifies it.', 7);
  const t = addTable(ws, 4, ['ID', 'Asset / component', 'Criticality', 'Owner', 'Location', 'Backup / recovery', 'Checks & cadence'],
    assets.map((a) => [a.id, a.asset, a.criticality, a.owner, a.location, a.backup, a.checks]), widths, { freeze: true });
  addRatingCF(ws, `C${t.firstData}:C${t.lastRow}`, {
    High: [C.amberFill, C.amber], 'High (if used for production visibility)': [C.amberFill, C.amber], Medium: [C.blueLight, C.blue], Low: [C.greenFill, C.green],
  });
  ws.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: '4:4' };
}

// ===========================================================================
// 4. WBS
// ===========================================================================
{
  const ws = wb.addWorksheet('WBS', { properties: { tabColor: { argb: C.accent } } });
  const widths = [9, 30, 52, 28, 14, 36];
  titleBlock(ws, 'Maintenance Work Breakdown Structure (WBS)', 'Eleven work packages cover the full maintenance scope: preventive, breakdown, security, patching, monitoring, backup, release, docs, CI, assets and governance.', 6);
  addTable(ws, 4, ['WBS ID', 'Work package', 'Scope / included work', 'Linked schedule tasks', 'Lead role', 'Output / evidence'],
    wbs.map((w) => [w.id, w.package, w.scope, w.tasks, w.lead, w.output]), widths, { freeze: true });
  ws.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: '4:4' };
}

// ===========================================================================
// 5. PREVENTIVE SCHEDULE
// ===========================================================================
{
  const ws = wb.addWorksheet('Preventive Schedule', { properties: { tabColor: { argb: 'FF0E7490' } } });
  const widths = [11, 12, 18, 30, 66, 8, 8, 9, 10, 26, 22];
  titleBlock(ws, 'Preventive Maintenance Schedule', 'Task catalogue — 29 tasks. Full procedures and acceptance criteria are in column E. Record execution in the Maintenance Log.', 11);
  const t = addTable(ws, 4, ['Task ID', 'Cadence', 'Scope', 'Task', 'Procedure and acceptance criteria', 'Lead', 'Min / cycle', 'Occ / year', 'Annual h', 'Evidence', 'Change control'],
    tasks.map((x) => [x.id, x.cadence, x.scope, x.title, x.procedure, x.owner, x.minutes, cadences[x.cadence].count, Number(((x.minutes * cadences[x.cadence].count) / 60).toFixed(2)), x.evidence, x.changeControl]),
    widths, {
      freeze: true,
      aligns: { 0: 'center', 1: 'center', 5: 'center', 6: 'center', 7: 'center', 8: 'center' },
      numFmts: { 8: '0.00' },
      heightFn: (data, w) => Math.min(150, Math.max(30, 14.5 * Math.ceil(String(data[4]).length / (w[4] * 1.05)) + 8)),
    });
  const cadenceFills = { Daily: C.greenFill, Weekly: C.blueLight, Monthly: C.purpleFill, Quarterly: C.amberFill, Semiannual: C.accentLight, Annual: C.redFill };
  for (let r = t.firstData; r <= t.lastRow; r++) {
    const cell = ws.getCell(r, 2);
    const cad = cell.value;
    if (cadenceFills[cad]) styleCell(cell, { bold: true, fill: cadenceFills[cad], align: 'center', color: C.dark });
  }
  ws.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: '4:4' };
}

// ===========================================================================
// 6. CALENDAR
// ===========================================================================
{
  // Parse the generated calendar CSV (simple RFC-4180 parser, handles BOM).
  const raw = fs.readFileSync(calCsvPath, 'utf8').replace(/^\uFEFF/, '');
  const records = [];
  let row = [], cell = '', inQuotes = false;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (inQuotes) {
      if (ch === '"' && raw[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') inQuotes = false;
      else cell += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\r' && raw[i + 1] === '\n') { row.push(cell); records.push(row); row = []; cell = ''; i++; }
    else if (ch === '\n') { row.push(cell); records.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell.length || row.length) { row.push(cell); records.push(row); }
  const header = records[0];
  const rows = records.slice(1).filter((r) => r.length === header.length);

  const ws = wb.addWorksheet(`Calendar ${year}`, { properties: { tabColor: { argb: C.blue } } });
  const widths = [11, 11, 16, 8, 8, 6, 12, 32, 30, 12, 10, 34, 42];
  titleBlock(ws, `Dated Maintenance Calendar ${year}`, 'Local plant time. Weekly, monthly, quarterly, semiannual and annual windows. Import the companion ICS into Outlook/Google Calendar. Daily checks are routine and not listed.', 13);
  const t = addTable(ws, 4, ['Start date', 'End date', 'Day', 'Start', 'End', 'Days', 'Cadence', 'Event', 'Task IDs', 'Lead role(s)', 'Planned min', 'Window', 'Notes'],
    rows.map((r) => [r[0], r[1], r[2], r[3], r[4], Number(r[5]), r[6], r[7], r[8], r[9], Number(r[10]), r[11], r[12]]),
    widths, {
      freeze: true, aligns: { 3: 'center', 4: 'center', 5: 'center', 6: 'center', 10: 'center' },
      heightFn: (data, w) => Math.max(24, 14.5 * Math.max(Math.ceil(String(data[11]).length / (w[11] * 1.05)), Math.ceil(String(data[12]).length / (w[12] * 1.05))) + 6),
    });
  // Quiet zebra fills per cadence for the Cadence cell
  const cadenceFills = { Weekly: C.blueLight, Monthly: C.purpleFill, Quarterly: C.amberFill, Semiannual: C.accentLight, Annual: C.redFill };
  for (let r = t.firstData; r <= t.lastRow; r++) {
    const c = ws.getCell(r, 7);
    if (cadenceFills[c.value]) styleCell(c, { bold: true, fill: cadenceFills[c.value], align: 'center' });
  }
  ws.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: '4:4' };
}

// ===========================================================================
// 7. MAINTENANCE LOG
// ===========================================================================
{
  const ws = wb.addWorksheet('Maintenance Log', { properties: { tabColor: { argb: C.green } } });
  const widths = [9, 12, 12, 12, 16, 22, 9, 34, 18, 42];
  titleBlock(ws, 'Maintenance Log', 'Log every preventive task and corrective action. One row per task per occurrence. Link evidence (CI run, screenshot, issue) instead of pasting secrets.', 10);
  const LOG_ROWS = 200;
  const blank = Array.from({ length: LOG_ROWS }, (_, i) => [i + 1, '', '', '', '', '', '', '', '', '']);
  const t = addTable(ws, 4, ['Log ID', 'Date', 'Task ID', 'Cadence', 'Performed by', 'Result', 'Minutes', 'Evidence / link', 'Follow-up issue', 'Notes / next action'],
    blank, widths, { freeze: true, autofilter: true, aligns: { 0: 'center', 1: 'center', 2: 'center', 3: 'center', 6: 'center' }, heightFn: () => 20 });
  ws.dataValidations.add(`D${t.firstData}:D${t.lastRow}`, { type: 'list', allowBlank: true, formulae: ['"Daily,Weekly,Monthly,Quarterly,Semiannual,Annual,Corrective"'] });
  ws.dataValidations.add(`F${t.firstData}:F${t.lastRow}`, { type: 'list', allowBlank: true, formulae: ['"Pass,Pass with follow-up,Fail,Not applicable"'] });
  addRatingCF(ws, `F${t.firstData}:F${t.lastRow}`, {
    Pass: [C.greenFill, C.green], 'Pass with follow-up': [C.amberFill, C.amber], Fail: [C.redFill, C.red], 'Not applicable': [C.gray, C.muted],
  });
  ws.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: '4:4' };
}

// ===========================================================================
// 8. RACI
// ===========================================================================
{
  const ws = wb.addWorksheet('RACI', { properties: { tabColor: { argb: 'FF7C3AED' } } });
  const widths = [46, 9, 9, 9, 9, 9, 9];
  titleBlock(ws, 'RACI Matrix', 'R = Responsible (does the work) · A = Accountable (one per activity) · C = Consulted · I = Informed. One person may hold several roles in a small team; keep at least two GitHub org owners.', 7);
  const t = addTable(ws, 4, ['Activity', 'SO', 'WM', 'OP', 'OE', 'IS', 'GA'],
    raci.map((r) => [r.activity, r.SO, r.WM, r.OP, r.OE, r.IS, r.GA]), widths, { freeze: true, aligns: { 1: 'center', 2: 'center', 3: 'center', 4: 'center', 5: 'center', 6: 'center' } });
  addRatingCF(ws, `B${t.firstData}:G${t.lastRow}`, { A: [C.redFill, C.red], R: [C.blueLight, C.blue], C: [C.amberFill, C.amber], I: [C.gray, C.muted] });
  let r = t.lastRow + 2;
  const h = ws.getCell(r, 1);
  h.value = 'Role definitions and contacts (fill in)';
  styleCell(h, { bold: true, size: 12, color: C.white, fill: C.dark });
  ws.mergeCells(r, 1, r, 7);
  r++;
  const t2 = addTable(ws, r, ['Code', 'Role', 'Name / contact (TBD)', 'Duty', '', '', ''],
    roles.map((x) => [x.code, x.name, x.place, x.duty, '', '', '']), widths, { freeze: false, autofilter: false, heightFn: () => 34 });
  for (let rr = t2.firstData; rr <= t2.lastRow; rr++) ws.mergeCells(rr, 4, rr, 7);
  ws.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
}

// ===========================================================================
// 9. SLA & PATCH
// ===========================================================================
{
  const ws = wb.addWorksheet('SLA & Patch', { properties: { tabColor: { argb: C.red } } });
  // Shared 7-column layout: the patch table merges D:G for its wide Notes column.
  const widths = [24, 44, 26, 18, 26, 30, 40];
  titleBlock(ws, 'Service Levels, Incident Severity and Patch SLAs', 'Proposed targets for System Owner approval. Targets apply during local business hours unless SEV1 is formally designated 24/7 production-critical.', 7);
  ws.mergeCells('A4:G4');
  const h1 = ws.getCell('A4');
  h1.value = 'Incident severity and response / restore targets';
  styleCell(h1, { bold: true, size: 11, color: C.white, fill: C.dark });
  ws.getRow(4).height = 22;
  const t = addTable(ws, 5, ['Severity', 'Definition / examples', 'Response target', 'Workaround', 'Restore target', 'Post-incident review', 'Notify'],
    sla.map((s) => [s.severity, s.definition, s.response, s.workaround, s.restore, s.review, s.notify]), widths,
    { freeze: false, autofilter: false, heightFn: (d, w) => Math.max(38, 14.5 * Math.ceil(String(d[1]).length / (w[1] * 1.05)) + 8) });
  addRatingCF(ws, `A${t.firstData}:A${t.lastRow}`, { 'SEV1': [C.redFill, C.red], 'SEV2': [C.amberFill, C.amber], 'SEV3': [C.blueLight, C.blue], 'SEV4': [C.greenFill, C.green] });
  let r = t.lastRow + 3;
  ws.mergeCells(r, 1, r, 7);
  const h2 = ws.getCell(r, 1);
  h2.value = 'Patch and vulnerability remediation SLAs';
  styleCell(h2, { bold: true, size: 11, color: C.white, fill: C.dark });
  ws.getRow(r).height = 22;
  r++;
  const t2 = addTable(ws, r, ['Class', 'Assess within', 'Remediate within', 'Notes', '', '', ''],
    patchSla.map((p) => [p.class, p.assess, p.remediate, p.note, '', '', '']), widths,
    { autofilter: false, freeze: false, heightFn: (d, w) => Math.max(30, 14.5 * Math.ceil(String(d[3]).length / ((w[3] + w[4] + w[5] + w[6]) * 1.05)) + 8) });
  for (let rr = r; rr <= t2.lastRow; rr++) ws.mergeCells(rr, 4, rr, 7);
  ws.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
}

// ===========================================================================
// 10. RISK REGISTER
// ===========================================================================
{
  const ws = wb.addWorksheet('Risk Register', { properties: { tabColor: { argb: C.amber } } });
  const widths = [8, 32, 42, 12, 10, 10, 58, 14, 12];
  titleBlock(ws, 'Risk Register', 'Review monthly at PM-M-03, quarterly at PM-Q-07, and annually at PM-A-01. Ratings are qualitative (likelihood × impact).', 9);
  const t = addTable(ws, 4, ['ID', 'Risk', 'Cause / impact', 'Likelihood', 'Impact', 'Rating', 'Mitigation / control', 'Owner', 'Review'],
    risks.map((x) => [x.id, x.risk, x.cause, x.likelihood, x.impact, x.rating, x.mitigation, x.owner, x.review]), widths, { freeze: true, aligns: { 3: 'center', 4: 'center', 5: 'center', 8: 'center' } });
  addRatingCF(ws, `F${t.firstData}:F${t.lastRow}`, { High: [C.redFill, C.red], Medium: [C.amberFill, C.amber], Low: [C.greenFill, C.green] });
  addRatingCF(ws, `D${t.firstData}:E${t.lastRow}`, { High: [C.redFill, C.red], Medium: [C.amberFill, C.amber], Low: [C.greenFill, C.green] }, 5);
  ws.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: '4:4' };
}

// ===========================================================================
// 11. KPI TARGETS
// ===========================================================================
{
  const ws = wb.addWorksheet('KPI Targets', { properties: { tabColor: { argb: 'FF0891B2' } } });
  const widths = [38, 38, 38, 18, 14];
  titleBlock(ws, 'KPI Targets', 'Measure monthly; report quarterly. Replace the proposed targets with approved baselines after the first 30–90 days.', 5);
  addTable(ws, 4, ['KPI', 'Target', 'Data source', 'Frequency', 'Owner'],
    kpis.map((k) => [k.kpi, k.target, k.source, k.frequency, k.owner]), widths, { freeze: true, aligns: { 3: 'center', 4: 'center' } });
  ws.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
}

// ===========================================================================
// 12. ROLES & LABELS
// ===========================================================================
{
  const ws = wb.addWorksheet('Roles & Labels', { properties: { tabColor: { argb: 'FF6B7280' } } });
  const widths = [10, 34, 34, 54, 14];
  titleBlock(ws, 'Roles, Contacts and GitHub Labels', 'Fill in every TBD before the first monthly window. Create the labels in GitHub (see maintenance/github-labels.csv).', 5);
  const t = addTable(ws, 4, ['Code', 'Role', 'Name / contact (fill in)', 'Duty', ''], roles.map((x) => [x.code, x.name, x.place, x.duty, '']), widths, { freeze: false, autofilter: false });
  let r = t.lastRow + 3;
  ws.mergeCells(r, 1, r, 5);
  const h = ws.getCell(r, 1);
  h.value = 'Recommended GitHub labels';
  styleCell(h, { bold: true, size: 11, color: C.white, fill: C.dark });
  r++;
  // Labels table: column A = colour swatch/hex, B = label name, C:E = description (merged).
  const t2 = addTable(ws, r, ['Color', 'Label', 'Description', '', ''], labels.map((l) => [`#${l.color}`, l.name, l.description, '', '']), widths, { autofilter: false, freeze: false });
  for (let rr = r; rr <= t2.lastRow; rr++) {
    ws.mergeCells(rr, 3, rr, 5);
    ws.getRow(rr).height = 22;
  }
  for (let rr = r + 1; rr <= t2.lastRow; rr++) {
    ws.getCell(rr, 1).fill = solid(`FF${labels[rr - r - 1].color}`);
    ws.getCell(rr, 1).font = { name: 'Calibri', size: 10, bold: true, color: { argb: C.white } };
  }
  ws.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
}

// ===========================================================================
// 13. DAILY QUICK CARD
// ===========================================================================
{
  const ws = wb.addWorksheet('Daily Quick Card', { properties: { tabColor: { argb: C.green } } });
  ws.columns = [{ width: 6 }, { width: 96 }, { width: 18 }];
  ws.mergeCells('A1:C1');
  const t = ws.getCell('A1');
  t.value = 'Daily Dashboard Check — 10 minutes';
  styleCell(t, { bold: true, size: 18, color: C.white, fill: C.dark });
  ws.getRow(1).height = 34;
  ws.mergeCells('A2:C2');
  const s = ws.getCell('A2');
  s.value = 'Shift Lead / Operator (10 min total: 5 + 3 + 2). If anything fails or data looks wrong, stop relying on the dashboard and use the machine HMI/local panel.';
  styleCell(s, { italic: true, fill: C.gray, color: C.dark });
  ws.getRow(2).height = 24;

  let r = 4;
  quickDailyCard.forEach((line, i) => {
    ws.getCell(r, 1).value = i + 1;
    styleCell(ws.getCell(r, 1), { bold: true, align: 'center', fill: i === 3 ? C.amberFill : C.accentLight });
    ws.mergeCells(r, 2, r, 2);
    ws.getCell(r, 2).value = line;
    styleCell(ws.getCell(r, 2), { fill: i === 3 ? C.amberFill : C.white, bold: i === 3 });
    ws.getCell(r, 3).value = '☐ OK   ☐ Issue';
    styleCell(ws.getCell(r, 3), { align: 'center', fill: i === 3 ? C.amberFill : C.white });
    [1, 2, 3].forEach((c) => { ws.getCell(r, c).border = border; });
    ws.getRow(r).height = 34;
    r++;
  });
  r += 1;
  const r1 = ws.getCell(r, 1);
  r1.value = 'Shift sign-off';
  ws.mergeCells(r, 1, r, 3);
  styleCell(r1, { bold: true, size: 12, color: C.white, fill: C.dark });
  r++;
  const signHeaders = ['Date', 'Shift / operator', 'Result (OK / issues raised)'];
  signHeaders.forEach((h, i) => {
    ws.getCell(r, i + 1).value = h;
    styleCell(ws.getCell(r, i + 1), { bold: true, fill: C.blueLight });
    ws.getCell(r, i + 1).border = border;
  });
  ws.getRow(r).height = 22;
  for (let k = 0; k < 20; k++) {
    r++;
    [1, 2, 3].forEach((c) => {
      ws.getCell(r, c).border = border;
      styleCell(ws.getCell(r, c), { fill: C.white });
    });
    ws.getRow(r).height = 22;
  }
  r += 2;
  ws.mergeCells(r, 1, r, 3);
  const foot = ws.getCell(r, 1);
  foot.value = 'Escalation: open a GitHub incident issue (or call the Web Maintainer for SEV1/SEV2). Record the task IDs PM-D-01, PM-D-02 and PM-D-03 in the Maintenance Log.';
  styleCell(foot, { italic: true, color: C.muted, fill: C.gray });
  foot.border = border;
  ws.getRow(r).height = 32;
  ws.pageSetup = { orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 1, margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 } };
}

await wb.xlsx.writeFile(outFile);
console.log(`Wrote ${path.relative(process.cwd(), outFile)} (${wb.worksheets.length} sheets, ${tasks.length} tasks, ${totalAnnualHours.toFixed(1)} h/year)`);
