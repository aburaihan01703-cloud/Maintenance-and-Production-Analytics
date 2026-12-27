#!/usr/bin/env node
/**
 * Generates the schedule and dated calendar from maintenance/data/plan-data.mjs.
 *
 *   node maintenance/scripts/build-calendar.mjs          -> uses planYear (2027)
 *   node maintenance/scripts/build-calendar.mjs 2028     -> next year's calendar
 *
 * Outputs (in maintenance/):
 *   PREVENTIVE_SCHEDULE.csv
 *   CALENDAR_<year>.csv
 *   maintenance-<year>.ics
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { meta, cadences, tasks } from '../data/plan-data.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MAINT_DIR = path.resolve(__dirname, '..');
const year = Number(process.argv[2] || meta.planYear);

if (!Number.isInteger(year) || year < 2024 || year > 2100) {
  console.error('Usage: node maintenance/scripts/build-calendar.mjs [year 2024-2100]');
  process.exit(1);
}

const pad = (n) => String(n).padStart(2, '0');
const csvCell = (value) => {
  const s = value === null || value === undefined ? '' : String(value);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const csv = (rows) => '\uFEFF' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function ymd(date) {
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}
function weekdayName(date) {
  return WEEKDAYS[date.getUTCDay()];
}
function nthWeekdayOfMonth(y, month, weekday, nth) {
  // month is 1-12; find the nth weekday (0=Sun..6=Sat) of that month.
  const first = new Date(Date.UTC(y, month - 1, 1));
  const offset = (weekday - first.getUTCDay() + 7) % 7;
  const day = 1 + offset + (nth - 1) * 7;
  const d = new Date(Date.UTC(y, month - 1, day));
  if (d.getUTCMonth() !== month - 1) throw new Error(`No weekday ${weekday} #${nth} in ${y}-${month}`);
  return d;
}
function allWeekdaysOfYear(y, weekday) {
  const out = [];
  for (let d = new Date(Date.UTC(y, 0, 1)); d.getUTCFullYear() === y; d = new Date(d.getTime() + 86400000)) {
    if (d.getUTCDay() === weekday) out.push(new Date(d.getTime()));
  }
  return out;
}
function compactDate(d) {
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}`;
}
function compactDateTime(d, hhmm) {
  return `${compactDate(d)}T${hhmm.replace(':', '')}00`;
}
function addDays(d, n) {
  return new Date(d.getTime() + n * 86400000);
}
function icsEscape(text) {
  return String(text)
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}
/** RFC 5545 line folding at 75 octets, never splitting a UTF-8 character. */
function foldLine(line) {
  const bytes = Buffer.from(line, 'utf8');
  if (bytes.length <= 75) return line;
  const parts = [];
  let current = '';
  let currentBytes = 0;
  let limit = 75;
  for (const ch of line) {
    const len = Buffer.byteLength(ch, 'utf8');
    if (currentBytes + len > limit) {
      parts.push(current);
      current = ' ' + ch;
      currentBytes = 1 + len;
      limit = 75;
    } else {
      current += ch;
      currentBytes += len;
    }
  }
  if (current) parts.push(current);
  return parts.join('\r\n');
}

// ---------------------------------------------------------------------------
// Validate data
// ---------------------------------------------------------------------------
const cadenceNames = Object.keys(cadences);
const errors = [];
const seenIds = new Set();
for (const task of tasks) {
  if (seenIds.has(task.id)) errors.push(`Duplicate task ID: ${task.id}`);
  seenIds.add(task.id);
  if (!cadences[task.cadence]) errors.push(`Task ${task.id}: unknown cadence ${task.cadence}`);
  if (!(task.minutes > 0)) errors.push(`Task ${task.id}: minutes must be > 0`);
}
if (errors.length) {
  console.error('plan-data.mjs validation failed:\n - ' + errors.join('\n - '));
  process.exit(1);
}

// ---------------------------------------------------------------------------
// 1. PREVENTIVE_SCHEDULE.csv
// ---------------------------------------------------------------------------
const scheduleHeader = [
  'Task_ID', 'Cadence', 'Scope', 'Task', 'Procedure_and_Acceptance', 'Lead_Role',
  'Effort_min', 'Occurrences_per_Year', 'Annual_Effort_h', 'Evidence', 'Change_Control',
];
const scheduleRows = [scheduleHeader];
const totalsByCadence = {};
for (const cadence of cadenceNames) {
  const list = tasks.filter((t) => t.cadence === cadence);
  const count = cadences[cadence].count;
  let mins = 0;
  for (const t of list) {
    const annual = (t.minutes * count) / 60;
    mins += t.minutes;
    scheduleRows.push([
      t.id, t.cadence, t.scope, t.title, t.procedure, t.owner, t.minutes, count,
      annual.toFixed(2), t.evidence, t.changeControl,
    ]);
  }
  totalsByCadence[cadence] = { tasks: list.length, minutesPerCycle: mins, occurrences: count, annualHours: (mins * count) / 60 };
}
const totalAnnualHours = Object.values(totalsByCadence).reduce((a, b) => a + b.annualHours, 0);
fs.writeFileSync(path.join(MAINT_DIR, 'PREVENTIVE_SCHEDULE.csv'), csv(scheduleRows), 'utf8');

// ---------------------------------------------------------------------------
// 2. Dated events for the year
// ---------------------------------------------------------------------------
const events = [];
const taskMinutes = (cadence) => tasks.filter((t) => t.cadence === cadence).reduce((a, t) => a + t.minutes, 0);
const taskIds = (cadence) => tasks.filter((t) => t.cadence === cadence).map((t) => t.id).join(' ');
const leadRoles = (cadence) => [...new Set(tasks.filter((t) => t.cadence === cadence).map((t) => t.owner))].join(', ');

// Weekly: every Monday
{
  const c = cadences.Weekly;
  for (const d of allWeekdaysOfYear(year, c.rule.weekday)) {
    events.push({
      cadence: 'Weekly', key: `w-${ymd(d)}`, startDate: d, endDate: d, startTime: c.startTime, endTime: c.endTime,
      days: 1, title: `Weekly web maintenance (${taskMinutes('Weekly')} min)`,
      window: c.window, ids: taskIds('Weekly'), lead: leadRoles('Weekly'), effort: taskMinutes('Weekly'),
      notes: 'Every Monday; roll to the next working day if Monday is a holiday. Do not interrupt an active production shift without approval.',
    });
  }
}
// Monthly: first Tuesday of each month
{
  const c = cadences.Monthly;
  for (let m = 1; m <= 12; m++) {
    const d = nthWeekdayOfMonth(year, m, c.rule.weekday, c.rule.nth);
    events.push({
      cadence: 'Monthly', key: `m-${ymd(d)}`, startDate: d, endDate: d, startTime: c.startTime, endTime: c.endTime,
      days: 1, title: `Monthly web maintenance (${MONTHS[m - 1]})`,
      window: c.window, ids: taskIds('Monthly'), lead: leadRoles('Monthly'), effort: taskMinutes('Monthly'),
      notes: 'First Tuesday. Patch and deploy one app at a time; record the change and release tag. Confirm the window with plant operations.',
    });
  }
}
// Quarterly: second Tuesday of Jan, Apr, Jul, Oct
{
  const c = cadences.Quarterly;
  for (const m of c.rule.months) {
    const d = nthWeekdayOfMonth(year, m, c.rule.weekday, c.rule.nth);
    events.push({
      cadence: 'Quarterly', key: `q-${ymd(d)}`, startDate: d, endDate: d, startTime: c.startTime, endTime: c.endTime,
      days: 1, title: `Quarterly maintenance & service review (Q${c.rule.months.indexOf(m) + 1})`,
      window: c.window, ids: taskIds('Quarterly'), lead: leadRoles('Quarterly'), effort: taskMinutes('Quarterly'),
      notes: 'DR drill, access review, rollback rehearsal and quarterly service review. Book staging/spare host and reviewers in advance.',
    });
  }
}
// Semiannual: second Wednesday of Feb and Aug
{
  const c = cadences.Semiannual;
  for (const m of c.rule.months) {
    const d = nthWeekdayOfMonth(year, m, c.rule.weekday, c.rule.nth);
    events.push({
      cadence: 'Semiannual', key: `s-${ymd(d)}`, startDate: d, endDate: d, startTime: c.startTime, endTime: c.endTime,
      days: 1, title: `Semiannual lifecycle, tabletop & training (${MONTHS[m - 1]})`,
      window: c.window, ids: taskIds('Semiannual'), lead: leadRoles('Semiannual'), effort: taskMinutes('Semiannual'),
      notes: 'Platform lifecycle review, incident tabletop exercise, documentation and cross-training refresh.',
    });
  }
}
// Annual: Monday-Wednesday of the second full week of December
{
  const c = cadences.Annual;
  const firstOfMonth = new Date(Date.UTC(year, c.rule.month - 1, 1));
  const offset = (c.rule.startWeekday - firstOfMonth.getUTCDay() + 7) % 7;
  let dayOfMonth = 1 + offset;
  if (dayOfMonth < c.rule.earliestDay) dayOfMonth += 7; // Monday on/after Dec 8 = second full week
  const start = new Date(Date.UTC(year, c.rule.month - 1, dayOfMonth));
  const end = addDays(start, c.rule.days - 1);
  events.push({
    cadence: 'Annual', key: `a-${ymd(start)}`, startDate: start, endDate: end, startTime: c.startTime, endTime: c.endTime,
    days: c.rule.days, title: 'Annual maintenance, DR rebuild & security review',
    window: `${c.window} (${ymd(start)} to ${ymd(end)})`, ids: taskIds('Annual'), lead: leadRoles('Annual'), effort: taskMinutes('Annual'),
    notes: 'Multi-day annual window: plan/budget review, full DR rebuild exercise, security/OT review, renewals and next-year calendar. The Monday weekly check (08:00–09:00) runs immediately before day 1.',
  });
}

// Sort chronologically, weekly first within a date
const order = { Weekly: 0, Monthly: 1, Quarterly: 2, Semiannual: 3, Annual: 4 };
events.sort((a, b) => a.startDate - b.startDate || order[a.cadence] - order[b.cadence]);

// ---------------------------------------------------------------------------
// 3. CALENDAR_<year>.csv
// ---------------------------------------------------------------------------
const calHeader = ['StartDate', 'EndDate', 'Day', 'StartTime', 'EndTime', 'Days', 'Cadence', 'Event', 'Task_IDs', 'Lead_Role', 'Planned_Effort_min', 'Window', 'Notes'];
const calRows = [calHeader];
for (const e of events) {
  const dayLabel = e.startDate.getTime() === e.endDate.getTime() ? weekdayName(e.startDate) : `${weekdayName(e.startDate)}–${weekdayName(e.endDate)}`;
  calRows.push([
    ymd(e.startDate), ymd(e.endDate), dayLabel, e.startTime, e.endTime, e.days, e.cadence, e.title,
    e.ids, e.lead, e.effort, e.window, e.notes,
  ]);
}
fs.writeFileSync(path.join(MAINT_DIR, `CALENDAR_${year}.csv`), csv(calRows), 'utf8');

// ---------------------------------------------------------------------------
// 4. maintenance-<year>.ics
// ---------------------------------------------------------------------------
const stamp = '20261226T000000Z';
const ics = [
  'BEGIN:VCALENDAR',
  'VERSION:2.0',
  'PRODID:-//GitHub Web Maintenance Pack//IMM-01 and OEE//EN',
  'CALSCALE:GREGORIAN',
  'METHOD:PUBLISH',
  `X-WR-CALNAME:Web Maintenance ${year} (IMM-01 & OEE)`,
  'X-WR-CALDESC:Preventive maintenance windows in LOCAL PLANT TIME. Daily checks are routine and not shown as events. Generated from maintenance/data/plan-data.mjs.',
];
for (const e of events) {
  const desc = [
    `Cadence: ${e.cadence}`,
    `Tasks: ${e.ids}`,
    `Lead roles: ${e.lead}`,
    `Planned effort: ${e.effort} min`,
    `Window: ${e.window}`,
    `Do not interrupt active production without approval. Times are local plant time.`,
    e.notes,
  ].join('\n');
  const lines = [
    'BEGIN:VEVENT',
    `UID:pm-${year}-${e.key}@github-web-maintenance.local`,
    `DTSTAMP:${stamp}`,
    `DTSTART:${compactDateTime(e.startDate, e.startTime)}`,
    `DTEND:${compactDateTime(e.endDate, e.endTime)}`,
    `SUMMARY:${icsEscape(`[PM] ${e.title}`)}`,
    `DESCRIPTION:${icsEscape(desc)}`,
    'LOCATION:Plant host / staging / remote — local plant time',
    `CATEGORIES:MAINTENANCE,${e.cadence.toUpperCase()}`,
    'STATUS:CONFIRMED',
    'TRANSP:OPAQUE',
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    'TRIGGER:-PT15M',
    `DESCRIPTION:${icsEscape(`Web maintenance window starts in 15 minutes: ${e.title}`)}`,
    'END:VALARM',
    'END:VEVENT',
  ];
  ics.push(...lines);
}
ics.push('END:VCALENDAR');
// Fold every content line (headers and events) at 75 octets per RFC 5545.
fs.writeFileSync(path.join(MAINT_DIR, `maintenance-${year}.ics`), ics.map(foldLine).join('\r\n') + '\r\n', 'utf8');

// ---------------------------------------------------------------------------
// Summary
// ---------------------------------------------------------------------------
console.log(`\nMaintenance schedule generated for ${year}`);
console.log('Cadence      Tasks  Min/cycle  Occ/yr  Annual h');
for (const c of cadenceNames) {
  const t = totalsByCadence[c];
  console.log(`${c.padEnd(12)} ${String(t.tasks).padStart(5)} ${String(t.minutesPerCycle).padStart(10)} ${String(t.occurrences).padStart(7)} ${t.annualHours.toFixed(1).padStart(9)}`);
}
console.log(`${'TOTAL'.padEnd(12)} ${String(tasks.length).padStart(5)} ${''.padStart(10)} ${''.padStart(7)} ${totalAnnualHours.toFixed(1).padStart(9)}`);
console.log(`\nWrote PREVENTIVE_SCHEDULE.csv (${tasks.length} tasks)`);
console.log(`Wrote CALENDAR_${year}.csv (${events.length} calendar events)`);
console.log(`Wrote maintenance-${year}.ics (${events.length} VEVENTs, floating local time)`);
console.log(`Average effort: ${(totalAnnualHours / 12).toFixed(1)} h/month, ${(totalAnnualHours / 52).toFixed(1)} h/week (excluding corrective work).\n`);
