import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildCalendarEvents, calendarToCsv, calendarToIcs } from '../src/calendar.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MAINT_DIR = path.resolve(__dirname, '..', '..', 'maintenance');

test('2027 calendar has 71 windows in the expected cadence mix', () => {
  const events = buildCalendarEvents(2027);
  assert.equal(events.length, 71);
  const counts = {};
  for (const ev of events) counts[ev.cadence] = (counts[ev.cadence] || 0) + 1;
  assert.deepEqual(counts, { Weekly: 52, Monthly: 12, Quarterly: 4, Semiannual: 2, Annual: 1 });
});

test('2027 key dates and ordering match the maintenance pack', () => {
  const events = buildCalendarEvents(2027);
  assert.equal(events[0].startDate, '2027-01-04');
  assert.equal(events[0].cadence, 'Weekly');
  assert.equal(events[0].idsText, 'PM-W-01 PM-W-02 PM-W-03 PM-W-04');
  assert.equal(events[0].effort, 50);

  const monthly = events.filter((e) => e.cadence === 'Monthly').map((e) => e.startDate);
  assert.deepEqual(monthly, [
    '2027-01-05', '2027-02-02', '2027-03-02', '2027-04-06', '2027-05-04', '2027-06-01',
    '2027-07-06', '2027-08-03', '2027-09-07', '2027-10-05', '2027-11-02', '2027-12-07',
  ]);

  const quarterly = events.filter((e) => e.cadence === 'Quarterly').map((e) => e.startDate);
  assert.deepEqual(quarterly, ['2027-01-12', '2027-04-13', '2027-07-13', '2027-10-12']);

  const semiannual = events.filter((e) => e.cadence === 'Semiannual').map((e) => e.startDate);
  assert.deepEqual(semiannual, ['2027-02-10', '2027-08-11']);

  const annual = events.filter((e) => e.cadence === 'Annual');
  assert.equal(annual.length, 1);
  assert.equal(annual[0].startDate, '2027-12-13');
  assert.equal(annual[0].endDate, '2027-12-15');
  assert.equal(annual[0].days, 3);
  assert.equal(annual[0].day, 'Monday\u2013Wednesday');
  assert.equal(annual[0].effort, 780);

  const weekly = events.filter((e) => e.cadence === 'Weekly').map((e) => e.startDate);
  assert.equal(weekly.at(-1), '2027-12-27');
  for (const ev of events) {
    assert.ok(ev.startDate <= ev.endDate, `${ev.key} date range`);
    assert.ok(ev.title && ev.window && ev.notes && ev.lead, `${ev.key} fields`);
    assert.ok(Array.isArray(ev.ids) && ev.ids.length > 0, `${ev.key} ids`);
  }
  const sorted = [...events].sort((a, b) => a.startDate.localeCompare(b.startDate));
  assert.deepEqual(events.map((e) => e.startDate), sorted.map((e) => e.startDate), 'events sorted chronologically');
});

test('generated CSV reproduces maintenance/CALENDAR_2027.csv byte for byte', () => {
  const expected = fs.readFileSync(path.join(MAINT_DIR, 'CALENDAR_2027.csv'), 'utf8');
  assert.equal(calendarToCsv(2027), expected);
});

test('generated ICS reproduces maintenance/maintenance-2027.ics byte for byte', () => {
  const expected = fs.readFileSync(path.join(MAINT_DIR, 'maintenance-2027.ics'), 'utf8');
  assert.equal(calendarToIcs(2027), expected);
});

test('other years follow the same calendar rules', () => {
  const events = buildCalendarEvents(2028);
  assert.equal(events.length, 71);
  const counts = {};
  for (const ev of events) counts[ev.cadence] = (counts[ev.cadence] || 0) + 1;
  assert.deepEqual(counts, { Weekly: 52, Monthly: 12, Quarterly: 4, Semiannual: 2, Annual: 1 });
  const annual = events.find((e) => e.cadence === 'Annual');
  assert.equal(annual.startDate, '2028-12-11');
  assert.equal(annual.endDate, '2028-12-13');
  const csv = calendarToCsv(2028);
  assert.ok(csv.startsWith('\uFEFFStartDate,EndDate,Day,StartTime,EndTime,Days,Cadence,Event,Task_IDs,Lead_Role,Planned_Effort_min,Window,Notes\r\n'));
  assert.ok(calendarToIcs(2028).includes('X-WR-CALNAME:Web Maintenance 2028 (IMM-01 & OEE)'));
});

test('invalid years are rejected', () => {
  for (const bad of [2023, 2101, 2027.5, '2027', NaN]) {
    assert.throws(() => buildCalendarEvents(bad), RangeError, `year ${bad}`);
  }
});
