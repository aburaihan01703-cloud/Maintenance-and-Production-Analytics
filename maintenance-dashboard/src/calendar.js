/**
 * Dated maintenance windows generated from maintenance/data/plan-data.mjs.
 *
 * This is the same schedule logic as maintenance/scripts/build-calendar.mjs,
 * exposed as pure functions so the web app can render any plan year live.
 * tests/calendar.test.js guards parity with the committed CALENDAR_<year>.csv
 * and maintenance-<year>.ics artifacts (71 windows for 2027).
 */
import { meta, cadences, tasks } from '../../maintenance/data/plan-data.mjs';

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const CADENCE_ORDER = { Weekly: 0, Monthly: 1, Quarterly: 2, Semiannual: 3, Annual: 4 };
const ICS_STAMP = '20261226T000000Z';

const pad = (n) => String(n).padStart(2, '0');
const csvCell = (value) => {
  const s = value === null || value === undefined ? '' : String(value);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const csv = (rows) => '\uFEFF' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';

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
function addDays(d, n) {
  return new Date(d.getTime() + n * 86400000);
}
function compactDate(d) {
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}`;
}
function compactDateTime(d, hhmm) {
  return `${compactDate(d)}T${hhmm.replace(':', '')}00`;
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

export function assertYear(year) {
  if (!Number.isInteger(year) || year < 2024 || year > 2100) {
    throw new RangeError('year must be an integer between 2024 and 2100');
  }
  return year;
}

const taskMinutes = (cadence) => tasks.filter((t) => t.cadence === cadence).reduce((a, t) => a + t.minutes, 0);
const taskIds = (cadence) => tasks.filter((t) => t.cadence === cadence).map((t) => t.id);
const leadRoles = (cadence) => [...new Set(tasks.filter((t) => t.cadence === cadence).map((t) => t.owner))].join(', ');

/**
 * Build the dated windows for a plan year.
 * Returns plain objects sorted chronologically (weekly first within a date).
 */
export function buildCalendarEvents(year = meta.planYear) {
  assertYear(year);
  const events = [];

  // Weekly: every Monday
  {
    const c = cadences.Weekly;
    for (const d of allWeekdaysOfYear(year, c.rule.weekday)) {
      const ids = taskIds('Weekly');
      events.push({
        key: `w-${ymd(d)}`, cadence: 'Weekly', startDate: ymd(d), endDate: ymd(d),
        day: weekdayName(d), startTime: c.startTime, endTime: c.endTime, days: 1,
        title: `Weekly web maintenance (${taskMinutes('Weekly')} min)`,
        window: c.window, ids, idsText: ids.join(' '), lead: leadRoles('Weekly'), effort: taskMinutes('Weekly'),
        notes: 'Every Monday; roll to the next working day if Monday is a holiday. Do not interrupt an active production shift without approval.',
        _start: d, _end: d,
      });
    }
  }
  // Monthly: first Tuesday of each month
  {
    const c = cadences.Monthly;
    for (let m = 1; m <= 12; m++) {
      const d = nthWeekdayOfMonth(year, m, c.rule.weekday, c.rule.nth);
      const ids = taskIds('Monthly');
      events.push({
        key: `m-${ymd(d)}`, cadence: 'Monthly', startDate: ymd(d), endDate: ymd(d),
        day: weekdayName(d), startTime: c.startTime, endTime: c.endTime, days: 1,
        title: `Monthly web maintenance (${MONTHS[m - 1]})`,
        window: c.window, ids, idsText: ids.join(' '), lead: leadRoles('Monthly'), effort: taskMinutes('Monthly'),
        notes: 'First Tuesday. Patch and deploy one app at a time; record the change and release tag. Confirm the window with plant operations.',
        _start: d, _end: d,
      });
    }
  }
  // Quarterly: second Tuesday of Jan, Apr, Jul, Oct
  {
    const c = cadences.Quarterly;
    for (const m of c.rule.months) {
      const d = nthWeekdayOfMonth(year, m, c.rule.weekday, c.rule.nth);
      const ids = taskIds('Quarterly');
      events.push({
        key: `q-${ymd(d)}`, cadence: 'Quarterly', startDate: ymd(d), endDate: ymd(d),
        day: weekdayName(d), startTime: c.startTime, endTime: c.endTime, days: 1,
        title: `Quarterly maintenance & service review (Q${c.rule.months.indexOf(m) + 1})`,
        window: c.window, ids, idsText: ids.join(' '), lead: leadRoles('Quarterly'), effort: taskMinutes('Quarterly'),
        notes: 'DR drill, access review, rollback rehearsal and quarterly service review. Book staging/spare host and reviewers in advance.',
        _start: d, _end: d,
      });
    }
  }
  // Semiannual: second Wednesday of Feb and Aug
  {
    const c = cadences.Semiannual;
    for (const m of c.rule.months) {
      const d = nthWeekdayOfMonth(year, m, c.rule.weekday, c.rule.nth);
      const ids = taskIds('Semiannual');
      events.push({
        key: `s-${ymd(d)}`, cadence: 'Semiannual', startDate: ymd(d), endDate: ymd(d),
        day: weekdayName(d), startTime: c.startTime, endTime: c.endTime, days: 1,
        title: `Semiannual lifecycle, tabletop & training (${MONTHS[m - 1]})`,
        window: c.window, ids, idsText: ids.join(' '), lead: leadRoles('Semiannual'), effort: taskMinutes('Semiannual'),
        notes: 'Platform lifecycle review, incident tabletop exercise, documentation and cross-training refresh.',
        _start: d, _end: d,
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
    const ids = taskIds('Annual');
    events.push({
      key: `a-${ymd(start)}`, cadence: 'Annual', startDate: ymd(start), endDate: ymd(end),
      day: `${weekdayName(start)}\u2013${weekdayName(end)}`, startTime: c.startTime, endTime: c.endTime, days: c.rule.days,
      title: 'Annual maintenance, DR rebuild & security review',
      window: `${c.window} (${ymd(start)} to ${ymd(end)})`, ids, idsText: ids.join(' '), lead: leadRoles('Annual'), effort: taskMinutes('Annual'),
      notes: 'Multi-day annual window: plan/budget review, full DR rebuild exercise, security/OT review, renewals and next-year calendar. The Monday weekly check (08:00\u201309:00) runs immediately before day 1.',
      _start: start, _end: end,
    });
  }

  events.sort((a, b) => a._start - b._start || CADENCE_ORDER[a.cadence] - CADENCE_ORDER[b.cadence]);
  return events.map(({ _start, _end, ...event }) => Object.freeze(event));
}

/** CSV identical to maintenance/CALENDAR_<year>.csv (UTF-8 BOM, CRLF). */
export function calendarToCsv(year = meta.planYear) {
  const events = buildCalendarEvents(year);
  const header = ['StartDate', 'EndDate', 'Day', 'StartTime', 'EndTime', 'Days', 'Cadence', 'Event', 'Task_IDs', 'Lead_Role', 'Planned_Effort_min', 'Window', 'Notes'];
  const rows = [header];
  for (const e of events) {
    rows.push([
      e.startDate, e.endDate, e.day, e.startTime, e.endTime, e.days, e.cadence, e.title,
      e.idsText, e.lead, e.effort, e.window, e.notes,
    ]);
  }
  return csv(rows);
}

/** ICS identical to maintenance/maintenance-<year>.ics (floating local time, 15-min reminder). */
export function calendarToIcs(year = meta.planYear) {
  const events = buildCalendarEvents(year);
  const lines = [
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
      `Tasks: ${e.idsText}`,
      `Lead roles: ${e.lead}`,
      `Planned effort: ${e.effort} min`,
      `Window: ${e.window}`,
      'Do not interrupt active production without approval. Times are local plant time.',
      e.notes,
    ].join('\n');
    const startDate = new Date(`${e.startDate}T00:00:00Z`);
    const endDate = new Date(`${e.endDate}T00:00:00Z`);
    lines.push(
      'BEGIN:VEVENT',
      `UID:pm-${year}-${e.key}@github-web-maintenance.local`,
      `DTSTAMP:${ICS_STAMP}`,
      `DTSTART:${compactDateTime(startDate, e.startTime)}`,
      `DTEND:${compactDateTime(endDate, e.endTime)}`,
      `SUMMARY:${icsEscape(`[PM] ${e.title}`)}`,
      `DESCRIPTION:${icsEscape(desc)}`,
      'LOCATION:Plant host / staging / remote \u2014 local plant time',
      `CATEGORIES:MAINTENANCE,${e.cadence.toUpperCase()}`,
      'STATUS:CONFIRMED',
      'TRANSP:OPAQUE',
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      'TRIGGER:-PT15M',
      `DESCRIPTION:${icsEscape(`Web maintenance window starts in 15 minutes: ${e.title}`)}`,
      'END:VALARM',
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return lines.map(foldLine).join('\r\n') + '\r\n';
}
