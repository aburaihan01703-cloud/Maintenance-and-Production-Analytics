import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Store, HttpError, isValidDate, validateDate, localDateString, addDays } from '../src/store.js';

function tempStore(t, clockIso = '2027-01-05T08:15:00Z') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mad-store-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  let tick = 0;
  const base = new Date(clockIso).getTime();
  const now = () => new Date(base + tick++ * 60000);
  return { dir, store: new Store(dir, { now }), now };
}

const isHttpError = (statusCode, pattern) => (err) => {
  assert.ok(err instanceof HttpError, `expected HttpError, got ${err && err.name}`);
  assert.equal(err.statusCode, statusCode);
  if (pattern) assert.match(err.message, pattern);
  return true;
};

test('date helpers validate real calendar dates and do pure day arithmetic', () => {
  assert.equal(isValidDate('2027-01-05'), true);
  assert.equal(isValidDate('2028-02-29'), true);
  assert.equal(isValidDate('2027-02-29'), false);
  assert.equal(isValidDate('2027-13-01'), false);
  assert.equal(isValidDate('2027-1-5'), false);
  assert.equal(isValidDate(''), false);
  assert.equal(isValidDate(20270105), false);
  assert.throws(() => validateDate('2027-02-30'), isHttpError(400));

  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2027-01-01', -1), '2026-12-31');
  assert.equal(addDays('2028-03-01', -1), '2028-02-29');
  assert.equal(addDays('2027-03-01', -1), '2027-02-28');
  assert.equal(addDays('2027-12-31', 365), '2028-12-30'); // 2028 is a leap year
  assert.equal(addDays('2027-12-31', 366), '2028-12-31');

  assert.equal(localDateString(new Date(2027, 0, 5, 23, 59)), '2027-01-05');
  assert.equal(localDateString(new Date(2027, 11, 31, 0, 1)), '2027-12-31');
});

test('fresh store exposes the daily tasks, quick checks and empty history', (t) => {
  const { store } = tempStore(t);
  const day = store.getDay('2027-01-05');
  assert.equal(day.date, '2027-01-05');
  assert.equal(day.daily.total, 3);
  assert.equal(day.daily.done, 0);
  assert.equal(day.daily.plannedMinutes, 10);
  assert.equal(day.daily.recordedMinutes, 0);
  assert.deepEqual(day.daily.tasks.map((x) => x.id), ['PM-D-01', 'PM-D-02', 'PM-D-03']);
  assert.ok(day.daily.tasks.every((x) => x.done === false && x.entry === null));
  assert.equal(day.checks.total, 6);
  assert.equal(day.checks.done, 0);
  assert.equal(day.checks.pct, 0);
  assert.equal(day.checks.notes, '');
  assert.deepEqual(day.log, []);
  assert.equal(fs.existsSync(store.file), false, 'state file is only written on first change');
});

test('log entries upsert per date and task, sequence and persistence hold', (t) => {
  const { dir, store } = tempStore(t, '2027-01-05T08:15:00Z');

  const first = store.addOrUpdateLog({ date: '2027-01-05', taskId: 'PM-D-01', result: 'Pass', performedBy: 'ABI', notes: 'health ok' });
  assert.equal(first.created, true);
  assert.equal(first.entry.id, 'LOG-0001');
  assert.equal(first.entry.cadence, 'Daily');
  assert.equal(first.entry.minutes, 5);
  assert.equal(first.entry.performedBy, 'ABI');
  assert.equal(first.entry.createdAt, '2027-01-05T08:15:00.000Z');
  assert.equal(first.entry.updatedAt, '2027-01-05T08:15:00.000Z');

  const second = store.addOrUpdateLog({ date: '2027-01-05', taskId: 'PM-D-01', result: 'Follow-up', minutes: 8, notes: 'retry' });
  assert.equal(second.created, false);
  assert.equal(second.entry.id, 'LOG-0001');
  assert.equal(second.entry.result, 'Follow-up');
  assert.equal(second.entry.minutes, 8);
  assert.equal(second.entry.notes, 'retry');
  assert.equal(second.entry.createdAt, first.entry.createdAt);
  assert.notEqual(second.entry.updatedAt, first.entry.updatedAt);
  assert.equal(store.listLog().length, 1);

  let day = store.getDay('2027-01-05');
  assert.equal(day.daily.done, 0, 'Follow-up does not count as done');
  assert.equal(day.daily.recordedMinutes, 8);
  assert.equal(day.log.length, 1);

  const pass = store.addOrUpdateLog({ date: '2027-01-05', taskId: 'PM-D-01', result: 'Pass', performedBy: 'ABI' });
  assert.equal(pass.created, false);
  assert.equal(pass.entry.minutes, 5, 'minutes default back to the task effort');
  day = store.getDay('2027-01-05');
  assert.equal(day.daily.done, 1);
  assert.equal(day.daily.tasks[0].done, true);
  assert.equal(day.daily.tasks[0].entry.id, 'LOG-0001');

  const other = store.addOrUpdateLog({ date: '2027-01-05', taskId: 'PM-W-01', result: 'Follow-up', followUpIssue: '#12', notes: 'triage later' });
  assert.equal(other.entry.id, 'LOG-0002');
  day = store.getDay('2027-01-05');
  assert.equal(day.daily.done, 1, 'non-daily task does not affect daily completion');
  assert.equal(day.log.length, 2);
  assert.equal(day.daily.recordedMinutes, 5 + 15);

  // Persistence: a second Store on the same folder sees the state and continues the sequence.
  const reopened = new Store(dir);
  assert.equal(reopened.listLog().length, 2);
  assert.equal(reopened.getDay('2027-01-05').daily.done, 1);
  const next = reopened.addOrUpdateLog({ date: '2027-01-06', taskId: 'PM-D-02', result: 'Fail' });
  assert.equal(next.entry.id, 'LOG-0003');
  assert.equal(reopened.listLog()[0].date, '2027-01-06', 'listLog is newest first');
});

test('deleting log entries updates the day and 404s on repeats', (t) => {
  const { store } = tempStore(t);
  const { entry } = store.addOrUpdateLog({ date: '2027-01-05', taskId: 'PM-D-01', result: 'Pass' });
  const removed = store.deleteLog(entry.id);
  assert.equal(removed.id, entry.id);
  assert.equal(store.getDay('2027-01-05').daily.done, 0);
  assert.equal(store.listLog().length, 0);
  assert.throws(() => store.deleteLog(entry.id), isHttpError(404));
  assert.throws(() => store.deleteLog(''), isHttpError(400));
});

test('log validation rejects bad payloads without touching state', (t) => {
  const { store } = tempStore(t);
  assert.throws(() => store.addOrUpdateLog(null), isHttpError(400));
  assert.throws(() => store.addOrUpdateLog([]), isHttpError(400));
  assert.throws(() => store.addOrUpdateLog({ taskId: 'PM-D-01' }), isHttpError(400, /date/));
  assert.throws(() => store.addOrUpdateLog({ date: '2027-02-30', taskId: 'PM-D-01' }), isHttpError(400, /date/));
  assert.throws(() => store.addOrUpdateLog({ date: '2027-01-05', taskId: 'PM-X-99' }), isHttpError(400, /taskId/));
  assert.throws(() => store.addOrUpdateLog({ date: '2027-01-05' }), isHttpError(400, /taskId/));
  assert.throws(() => store.addOrUpdateLog({ date: '2027-01-05', taskId: 'PM-D-01', result: 'Done' }), isHttpError(400, /result/));
  assert.throws(() => store.addOrUpdateLog({ date: '2027-01-05', taskId: 'PM-D-01', minutes: -1 }), isHttpError(400, /minutes/));
  assert.throws(() => store.addOrUpdateLog({ date: '2027-01-05', taskId: 'PM-D-01', minutes: 601 }), isHttpError(400, /minutes/));
  assert.throws(() => store.addOrUpdateLog({ date: '2027-01-05', taskId: 'PM-D-01', minutes: 2.5 }), isHttpError(400, /minutes/));
  assert.throws(() => store.addOrUpdateLog({ date: '2027-01-05', taskId: 'PM-D-01', minutes: 'abc' }), isHttpError(400, /minutes/));
  assert.throws(() => store.addOrUpdateLog({ date: '2027-01-05', taskId: 'PM-D-01', performedBy: 'x'.repeat(81) }), isHttpError(400, /performedBy/));
  assert.throws(() => store.addOrUpdateLog({ date: '2027-01-05', taskId: 'PM-D-01', notes: 'x'.repeat(1001) }), isHttpError(400, /notes/));
  assert.throws(() => store.addOrUpdateLog({ date: '2027-01-05', taskId: 'PM-D-01', performedBy: 42 }), isHttpError(400, /performedBy/));
  assert.equal(store.listLog().length, 0);
  assert.equal(fs.existsSync(store.file), false);
});

test('quick checks toggle, persist, prune and reject unknown items', (t) => {
  const { dir, store } = tempStore(t);

  let day = store.setCheck({ date: '2027-01-05', itemId: 'QC-01', done: true, by: 'Shift A' });
  assert.equal(day.done, 1);
  assert.equal(day.pct, 17);
  assert.equal(day.items[0].done, true);
  assert.equal(day.items[0].by, 'Shift A');
  assert.equal(day.items[0].at, '2027-01-05T08:15:00.000Z');
  assert.equal(day.items[1].done, false);

  day = store.setCheck({ date: '2027-01-05', itemId: 'QC-02', done: true, by: 'Shift A' });
  assert.equal(day.done, 2);
  assert.equal(day.pct, 33);

  day = store.setCheck({ date: '2027-01-05', itemId: 'QC-01', done: false });
  assert.equal(day.done, 1);
  assert.equal(day.items[0].by, '');

  day = store.setCheck({ date: '2027-01-05', itemId: 'QC-02', done: false });
  assert.equal(day.done, 0);
  assert.equal(store.snapshot().checks['2027-01-05'], undefined, 'empty day is pruned');

  assert.throws(() => store.setCheck({ date: '2027-01-05', itemId: 'QC-99', done: true }), isHttpError(400, /itemId/));
  assert.throws(() => store.setCheck({ date: '2027-01-05', itemId: 'QC-01', done: 'yes' }), isHttpError(400, /done/));
  assert.throws(() => store.setCheck({ date: 'bad', itemId: 'QC-01', done: true }), isHttpError(400, /date/));
  assert.throws(() => store.setCheck({ date: '2027-01-05', itemId: 'QC-01', done: true, by: 'x'.repeat(81) }), isHttpError(400, /by/));

  store.setCheck({ date: '2027-01-05', itemId: 'QC-03', done: true });
  const reopened = new Store(dir);
  assert.equal(reopened.getCheckDay('2027-01-05').done, 1);
});

test('shift notes are saved, cleared and validated', (t) => {
  const { store } = tempStore(t);
  let day = store.setNote({ date: '2027-01-05', notes: '  PLC link dropped once; shift lead informed.  ' });
  assert.equal(day.notes, 'PLC link dropped once; shift lead informed.');
  assert.equal(store.getHistory('2027-01-05', 3).at(-1).active, true, 'a note marks the day as active');

  day = store.setNote({ date: '2027-01-05', notes: '   ' });
  assert.equal(day.notes, '');
  assert.equal(store.getHistory('2027-01-05', 3).at(-1).active, false);

  assert.throws(() => store.setNote({ date: '2027-01-05', notes: 'x'.repeat(1001) }), isHttpError(400, /notes/));
  assert.throws(() => store.setNote({ date: 'nope', notes: 'x' }), isHttpError(400, /date/));
  assert.throws(() => store.setNote({ date: '2027-01-05', notes: ['a'] }), isHttpError(400, /notes/));
});

test('history returns ascending days ending on the requested date', (t) => {
  const { store } = tempStore(t);
  store.setCheck({ date: '2026-12-31', itemId: 'QC-01', done: true });
  store.setCheck({ date: '2027-01-02', itemId: 'QC-01', done: true });
  store.setCheck({ date: '2027-01-02', itemId: 'QC-02', done: true });
  const history = store.getHistory('2027-01-03', 14);
  assert.equal(history.length, 14);
  assert.equal(history[0].date, '2026-12-21');
  assert.equal(history.at(-1).date, '2027-01-03');
  assert.deepEqual(history.map((d) => d.date), [...history.map((d) => d.date)].sort());

  const dec31 = history.find((d) => d.date === '2026-12-31');
  assert.deepEqual(dec31, { date: '2026-12-31', done: 1, total: 6, pct: 17, active: true });
  const jan2 = history.find((d) => d.date === '2027-01-02');
  assert.equal(jan2.done, 2);
  assert.equal(jan2.pct, 33);
  assert.equal(jan2.active, true);
  assert.equal(history.at(-1).active, false);
  assert.equal(store.getHistory('2027-01-03', 1).length, 1);
  assert.equal(store.getHistory('2027-01-03', 500).length, 90, 'days are clamped to 90');
  assert.throws(() => store.getHistory('2027-13-01', 14), isHttpError(400));
});

test('unreadable state files are preserved and the store starts fresh', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mad-corrupt-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, 'state.json'), '{not valid json', 'utf8');
  const store = new Store(dir);
  assert.deepEqual(store.snapshot().log, []);
  const preserved = fs.readdirSync(dir).filter((f) => f.startsWith('state.json.corrupt-'));
  assert.equal(preserved.length, 1);
  store.addOrUpdateLog({ date: '2027-01-05', taskId: 'PM-D-01', result: 'Pass' });
  assert.ok(fs.existsSync(path.join(dir, 'state.json')));
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8')).log.length, 1);
});
