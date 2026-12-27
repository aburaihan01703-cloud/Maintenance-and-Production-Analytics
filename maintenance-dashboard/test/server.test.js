import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../server.js';
import { Store } from '../src/store.js';
import { calendarToCsv, calendarToIcs } from '../src/calendar.js';

async function startTempApp(clockIso = '2027-01-04T08:30:00') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mad-test-'));
  const clock = () => new Date(clockIso);
  const store = new Store(dir, { now: clock });
  const server = createApp({ store, now: clock });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  return {
    base,
    store,
    dir,
    async close() {
      await new Promise((resolve) => server.close(resolve));
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

async function getJson(base, pathname) {
  const res = await fetch(base + pathname);
  const text = await res.text();
  let body = null;
  try {
    body = JSON.parse(text);
  } catch (_) {
    /* not JSON */
  }
  return { res, text, body };
}

async function sendJson(base, method, pathname, body, headers = { 'Content-Type': 'application/json' }) {
  const res = await fetch(base + pathname, {
    method,
    headers,
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });
  const text = await res.text();
  let parsed = null;
  try {
    parsed = JSON.parse(text);
  } catch (_) {
    /* not JSON */
  }
  return { res, text, body: parsed };
}

let app;
let base;

before(async () => {
  app = await startTempApp();
  base = app.base;
});

after(async () => {
  await app.close();
});

test('health endpoint describes the app and plan', async () => {
  const { res, body } = await getJson(base, '/api/health');
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(body.ok, true);
  assert.equal(body.app, 'maintenance-dashboard');
  assert.equal(body.planYear, 2027);
  assert.equal(body.tasks, 29);
  assert.equal(body.quickChecks, 6);
  assert.equal(body.windowsPerYear, 71);
  assert.equal(typeof body.uptimeSec, 'number');
});

test('landing page preserves the module cards and uses real navigation', async () => {
  const res = await fetch(`${base}/`);
  const html = await res.text();
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/html/);
  assert.match(res.headers.get('content-security-policy'), /default-src 'self'/);
  assert.equal(res.headers.get('x-frame-options'), 'DENY');
  assert.ok(html.includes('Maintenance Analytics Dashboard'));
  assert.ok(html.includes('Select a module to begin'));
  for (const route of ['/maintenance/daily', '/checking/daily', '/maintenance/preventive', '/dashboard/overall']) {
    assert.ok(html.includes(`href="${route}"`), `landing page links to ${route}`);
  }
  assert.ok(html.includes('Daily Maintenance'));
  assert.ok(html.includes('Daily Checking'));
  assert.ok(html.includes('Preventive<br>Maintenance'));
  assert.ok(html.includes('Overall Dashboard'));
  assert.equal(/onclick=/i.test(html), false, 'no inline click handlers');
  assert.equal(/alert\(/i.test(html), false, 'no alert placeholder');
  assert.equal(/<script/i.test(html), false, 'no inline scripts (CSP-safe)');
  assert.equal((await fetch(`${base}/index.html`)).status, 200);
});

test('all four module routes, shared assets and error pages respond correctly', async () => {
  const pages = [
    ['/maintenance/daily', 'Daily Maintenance', 'data-page="daily"'],
    ['/checking/daily', 'Daily Checking', 'data-page="checking"'],
    ['/maintenance/preventive', 'Preventive Maintenance', 'data-page="preventive"'],
    ['/dashboard/overall', 'Overall Dashboard', 'data-page="overall"'],
  ];
  for (const [route, marker, pageAttr] of pages) {
    const res = await fetch(`${base}${route}`);
    const html = await res.text();
    assert.equal(res.status, 200, route);
    assert.ok(html.includes('<h1>' + marker + '</h1>') || html.includes(marker), `${route} title`);
    assert.ok(html.includes(pageAttr), `${route} page attribute`);
    assert.ok(html.includes('href="/styles.css"'), `${route} stylesheet`);
    assert.ok(html.includes('src="/app.js"'), `${route} script`);
    assert.ok(html.includes('aria-current="page"'), `${route} active nav`);
    assert.equal(/onclick=/i.test(html), false, `${route} has no inline handlers`);
    assert.equal((await fetch(`${base}${route}/`)).status, 200, `${route} trailing slash`);
  }
  const css = await fetch(`${base}/styles.css`);
  assert.equal(css.status, 200);
  assert.match(css.headers.get('content-type'), /text\/css/);
  const js = await fetch(`${base}/app.js`);
  assert.equal(js.status, 200);
  assert.match(js.headers.get('content-type'), /javascript/);
  assert.equal((await fetch(`${base}/favicon.ico`)).status, 204);
  assert.equal((await fetch(`${base}/no-such-page`)).status, 404);
  assert.equal((await fetch(`${base}/server.js`)).status, 404);
  assert.equal((await fetch(`${base}/..%2fserver.js`)).status, 404);
});

test('plan API exposes the maintenance pack and calendar API returns 71 windows', async () => {
  const { res, body } = await getJson(base, '/api/plan');
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.equal(body.plan.tasks.length, 29);
  assert.equal(body.plan.quickChecks.length, 6);
  assert.equal(body.plan.cadenceSummary.length, 6);
  assert.equal(body.plan.risks.length, 12);
  assert.equal(body.plan.kpis.length, 10);
  assert.equal(body.plan.totals.annualHoursRounded, 185.0);

  const cal = await getJson(base, '/api/calendar?year=2027');
  assert.equal(cal.res.status, 200);
  assert.equal(cal.body.year, 2027);
  assert.equal(cal.body.count, 71);
  assert.equal(cal.body.events.length, 71);
  assert.equal(cal.body.events[0].key, 'w-2027-01-04');
  assert.ok(Array.isArray(cal.body.events[0].ids));

  assert.equal((await getJson(base, '/api/calendar')).body.count, 71, 'defaults to the plan year');
  assert.equal((await getJson(base, '/api/calendar?year=2028')).body.count, 71);
  assert.equal((await getJson(base, '/api/calendar?year=2023')).res.status, 400);
  assert.equal((await getJson(base, '/api/calendar?year=abc')).res.status, 400);
});

test('calendar downloads match the committed CSV and ICS artifacts', async () => {
  const csv = await fetch(`${base}/api/calendar.csv?year=2027`);
  assert.equal(csv.status, 200);
  assert.match(csv.headers.get('content-type'), /text\/csv/);
  assert.match(csv.headers.get('content-disposition'), /CALENDAR_2027\.csv/);
  const csvBytes = Buffer.from(await csv.arrayBuffer()).toString('utf8');
  assert.equal(csvBytes.charCodeAt(0), 0xfeff, 'CSV keeps the UTF-8 BOM for Excel');
  assert.equal(csvBytes, calendarToCsv(2027));

  const ics = await fetch(`${base}/api/calendar.ics?year=2027`);
  assert.equal(ics.status, 200);
  assert.match(ics.headers.get('content-type'), /text\/calendar/);
  assert.match(ics.headers.get('content-disposition'), /maintenance-2027\.ics/);
  const icsBytes = Buffer.from(await ics.arrayBuffer()).toString('utf8');
  assert.equal(icsBytes, calendarToIcs(2027));
});

test('day API and log workflow (mark done, update, undo)', async () => {
  const date = '2027-03-01';
  const initial = await getJson(base, `/api/day?date=${date}`);
  assert.equal(initial.res.status, 200);
  assert.equal(initial.body.daily.done, 0);
  assert.equal(initial.body.daily.total, 3);
  assert.equal(initial.body.checks.total, 6);
  assert.equal(initial.body.log.length, 0);

  const created = await sendJson(base, 'POST', '/api/log', { date, taskId: 'PM-D-01', result: 'Pass', performedBy: 'ABI', minutes: 5 });
  assert.equal(created.res.status, 201);
  assert.equal(created.body.created, true);
  assert.equal(created.body.entry.id, 'LOG-0001');
  assert.equal(created.body.day.daily.done, 1);
  assert.equal(created.body.day.daily.recordedMinutes, 5);
  assert.equal(created.body.day.daily.tasks[0].done, true);

  const updated = await sendJson(base, 'POST', '/api/log', { date, taskId: 'PM-D-01', result: 'Follow-up', notes: 'retry later' });
  assert.equal(updated.res.status, 200);
  assert.equal(updated.body.created, false);
  assert.equal(updated.body.entry.id, 'LOG-0001');
  assert.equal(updated.body.day.daily.done, 0, 'Follow-up is not a Pass');
  assert.equal(updated.body.day.log.length, 1, 'one entry per task and date');

  const passedAgain = await sendJson(base, 'POST', '/api/log', { date, taskId: 'PM-D-01', result: 'Pass' });
  assert.equal(passedAgain.body.day.daily.done, 1);

  const second = await sendJson(base, 'POST', '/api/log', { date, taskId: 'PM-D-02', result: 'Pass' });
  assert.equal(second.res.status, 201);
  assert.equal(second.body.entry.id, 'LOG-0002');
  assert.equal(second.body.day.daily.done, 2);

  const list = await getJson(base, '/api/log');
  assert.equal(list.body.entries.length, 2);
  assert.ok(list.body.entries.every((e) => e.date === date));

  const removed = await sendJson(base, 'DELETE', `/api/log/${created.body.entry.id}`);
  assert.equal(removed.res.status, 200);
  assert.equal(removed.body.ok, true);
  assert.equal(removed.body.deleted, 'LOG-0001');
  assert.equal(removed.body.day.daily.done, 1);
  assert.equal(removed.body.day.log.length, 1);

  const removedAgain = await sendJson(base, 'DELETE', `/api/log/${created.body.entry.id}`);
  assert.equal(removedAgain.res.status, 404);
  assert.match(removedAgain.body.error, /not found/i);

  const unknownTask = await sendJson(base, 'POST', '/api/log', { date, taskId: 'PM-Z-99', result: 'Pass' });
  assert.equal(unknownTask.res.status, 400);
  assert.match(unknownTask.body.error, /taskId/);

  assert.equal((await getJson(base, '/api/day?date=2027-02-30')).res.status, 400);
  assert.equal((await getJson(base, '/api/day?date=nope')).res.status, 400);
});

test('checks workflow (toggle, history, note, mark-all pattern)', async () => {
  const date = '2027-03-02';
  const initial = await getJson(base, `/api/checks?date=${date}&days=14`);
  assert.equal(initial.res.status, 200);
  assert.equal(initial.body.day.done, 0);
  assert.equal(initial.body.day.total, 6);
  assert.equal(initial.body.day.items.length, 6);
  assert.equal(initial.body.history.length, 14);
  assert.equal(initial.body.history.at(-1).date, date);
  assert.equal(initial.body.history.at(-1).active, false);

  const one = await sendJson(base, 'POST', '/api/checks', { date, itemId: 'QC-01', done: true, by: 'Shift A' });
  assert.equal(one.res.status, 200);
  assert.equal(one.body.day.done, 1);
  assert.equal(one.body.day.items[0].done, true);
  assert.equal(one.body.day.items[0].by, 'Shift A');
  assert.equal(one.body.history.at(-1).done, 1);
  assert.equal(one.body.history.at(-1).pct, 17);
  assert.equal(one.body.history.at(-1).active, true);

  const two = await sendJson(base, 'POST', '/api/checks', { date, itemId: 'QC-02', done: true, by: 'Shift A' });
  assert.equal(two.body.day.done, 2);
  assert.equal(two.body.day.pct, 33);

  const cleared = await sendJson(base, 'POST', '/api/checks', { date, itemId: 'QC-01', done: false });
  assert.equal(cleared.body.day.done, 1);
  assert.equal(cleared.body.day.items[0].done, false);

  const note = await sendJson(base, 'POST', '/api/checks/note', { date, notes: 'OEE monitor restarted; watching event log.' });
  assert.equal(note.res.status, 200);
  assert.equal(note.body.day.notes, 'OEE monitor restarted; watching event log.');
  assert.equal(note.body.history.at(-1).active, true);

  const reloaded = await getJson(base, `/api/checks?date=${date}&days=14`);
  assert.equal(reloaded.body.day.done, 1);
  assert.equal(reloaded.body.day.notes, 'OEE monitor restarted; watching event log.');
  assert.equal(reloaded.body.history.length, 14);

  assert.equal((await sendJson(base, 'POST', '/api/checks', { date, itemId: 'QC-99', done: true })).res.status, 400);
  assert.equal((await sendJson(base, 'POST', '/api/checks', { date, itemId: 'QC-01', done: 'yes' })).res.status, 400);
  assert.equal((await sendJson(base, 'POST', '/api/checks', { date: '2027-02-30', itemId: 'QC-01', done: true })).res.status, 400);
  assert.equal((await sendJson(base, 'POST', '/api/checks/note', { date, notes: 'x'.repeat(1001) })).res.status, 400);
});

test('malformed, oversized and unknown API requests return JSON errors', async () => {
  const badJson = await sendJson(base, 'POST', '/api/log', '{oops');
  assert.equal(badJson.res.status, 400);
  assert.match(badJson.body.error, /Invalid JSON/);

  const arrayBody = await sendJson(base, 'POST', '/api/checks', '[]');
  assert.equal(arrayBody.res.status, 400);
  assert.match(arrayBody.body.error, /object/);

  const emptyBody = await fetch(`${base}/api/log`, { method: 'POST', headers: { 'Content-Type': 'application/json' } });
  assert.equal(emptyBody.status, 400);

  const huge = await sendJson(base, 'POST', '/api/checks/note', { date: '2027-03-02', notes: 'x'.repeat(20 * 1024) });
  assert.equal(huge.res.status, 413);
  assert.match(huge.body.error, /too large/i);

  const unknown = await getJson(base, '/api/does-not-exist');
  assert.equal(unknown.res.status, 404);
  assert.equal(typeof unknown.body.error, 'string');
  const wrongMethod = await sendJson(base, 'POST', '/api/plan', {});
  assert.equal(wrongMethod.res.status, 404);
});

test('overview: fresh state, 100% window coverage and quick-check trend', async () => {
  const fresh = await startTempApp('2027-01-04T08:30:00');
  try {
    const initial = (await getJson(fresh.base, '/api/overview')).body;
    assert.equal(initial.today, '2027-01-04');
    assert.equal(initial.planYear, 2027);
    assert.deepEqual(
      { total: initial.calendar.total, covered: initial.calendar.covered, overdue: initial.calendar.overdue, due: initial.calendar.due, upcoming: initial.calendar.upcoming, completionPct: initial.calendar.completionPct },
      { total: 71, covered: 0, overdue: 0, due: 0, upcoming: 71, completionPct: null },
    );
    assert.equal(initial.calendar.next.length, 5);
    assert.equal(initial.calendar.next[0].key, 'w-2027-01-04');
    assert.equal(initial.calendar.next[0].daysUntil, 0);
    assert.equal(initial.calendar.next[0].inProgress, true);
    assert.equal(initial.calendar.next[1].key, 'm-2027-01-05');
    assert.deepEqual(initial.todayStatus.dailyMaintenance, { done: 0, total: 3, pct: 0, plannedMinutes: 10, recordedMinutes: 0 });
    assert.deepEqual(initial.todayStatus.dailyChecking, { done: 0, total: 6, pct: 0 });
    assert.equal(initial.checks.last14.length, 14);
    assert.equal(initial.checks.last14.at(-1).date, '2027-01-04');
    assert.equal(initial.checks.activeDays14, 0);
    assert.equal(initial.checks.avgPct14, null);
    assert.equal(initial.checks.fullDays14, 0);
    assert.equal(initial.log.total, 0);
    assert.equal(initial.log.minutes, 0);
    assert.equal(initial.tasks.withPass, 0);
    assert.equal(initial.tasks.total, 29);
    assert.equal(initial.effort.annualHoursRounded, 185);
    assert.equal(initial.effort.cadence.length, 6);
    assert.deepEqual(initial.risks, { total: 12, high: 8, medium: 3, low: 1 });

    // Complete the 4 weekly tasks on the 2027-01-04 window.
    for (const taskId of ['PM-W-01', 'PM-W-02', 'PM-W-03', 'PM-W-04']) {
      const r = await sendJson(fresh.base, 'POST', '/api/log', { date: '2027-01-04', taskId, result: 'Pass', performedBy: 'Tester' });
      assert.equal(r.res.status, 201);
    }
    // Tick 3 of 6 quick checks today.
    for (const itemId of ['QC-01', 'QC-02', 'QC-03']) {
      const r = await sendJson(fresh.base, 'POST', '/api/checks', { date: '2027-01-04', itemId, done: true, by: 'Tester' });
      assert.equal(r.res.status, 200);
    }

    const after = (await getJson(fresh.base, '/api/overview')).body;
    assert.equal(after.calendar.covered, 1);
    assert.equal(after.calendar.overdue, 0);
    assert.equal(after.calendar.due, 1);
    assert.equal(after.calendar.upcoming, 70);
    assert.equal(after.calendar.completionPct, 100);
    assert.equal(after.calendar.next[0].key, 'm-2027-01-05');
    const weekly = after.calendar.byCadence.find((c) => c.cadence === 'Weekly');
    assert.deepEqual(weekly, { cadence: 'Weekly', total: 52, covered: 1, overdue: 0, upcoming: 51 });
    assert.equal(after.log.total, 4);
    assert.equal(after.log.pass, 4);
    assert.equal(after.log.minutes, 50);
    assert.equal(after.tasks.withPass, 4);
    assert.equal(after.effort.cadence.find((c) => c.cadence === 'Weekly').doneTasks, 4);
    assert.equal(after.todayStatus.dailyChecking.done, 3);
    assert.equal(after.todayStatus.dailyChecking.pct, 50);
    assert.equal(after.checks.avgPct14, 50);
    assert.equal(after.checks.activeDays14, 1);
    assert.equal(after.checks.fullDays14, 0);
    assert.equal(after.checks.last14.at(-1).active, true);
    assert.equal(after.checks.last14.at(-1).pct, 50);
    assert.equal(after.log.recent.length, 4);
    assert.deepEqual(
      after.log.recent.map((e) => e.taskId).sort(),
      ['PM-W-01', 'PM-W-02', 'PM-W-03', 'PM-W-04'],
    );
    assert.equal(after.log.recent.find((e) => e.taskId === 'PM-W-02').taskTitle, 'Weekly functional smoke test');

    assert.equal((await getJson(fresh.base, '/api/overview?date=2027-02-30')).res.status, 400);
    assert.equal((await getJson(fresh.base, '/api/overview?date=2027-01-04')).body.today, '2027-01-04');
  } finally {
    await fresh.close();
  }
});

test('overview: missed windows become overdue after their end date', async () => {
  const fresh = await startTempApp('2027-01-05T09:00:00');
  try {
    const body = (await getJson(fresh.base, '/api/overview')).body;
    assert.equal(body.today, '2027-01-05');
    assert.equal(body.calendar.covered, 0);
    assert.equal(body.calendar.overdue, 1, 'the 2027-01-04 weekly window was not covered');
    assert.equal(body.calendar.due, 1);
    assert.equal(body.calendar.completionPct, 0);
    assert.equal(body.calendar.upcoming, 70);
    assert.equal(body.calendar.next[0].key, 'm-2027-01-05');
    assert.equal(body.calendar.next[0].inProgress, true);
    assert.equal(body.calendar.next[0].daysUntil, 0);
    const weekly = body.calendar.byCadence.find((c) => c.cadence === 'Weekly');
    assert.deepEqual(weekly, { cadence: 'Weekly', total: 52, covered: 0, overdue: 1, upcoming: 51 });

    const follow = await sendJson(fresh.base, 'POST', '/api/log', { date: '2027-01-05', taskId: 'PM-D-01', result: 'Follow-up', followUpIssue: '#7' });
    assert.equal(follow.res.status, 201);
    const after = (await getJson(fresh.base, '/api/overview')).body;
    assert.equal(after.todayStatus.dailyMaintenance.done, 0);
    assert.equal(after.log.total, 1);
    assert.equal(after.log.followUp, 1);
    assert.equal(after.log.followUps, 1);
    assert.equal(after.tasks.withPass, 0);
  } finally {
    await fresh.close();
  }
});

test('overview: before the plan year starts, nothing is overdue', async () => {
  const fresh = await startTempApp('2026-12-26T10:00:00');
  try {
    const body = (await getJson(fresh.base, '/api/overview')).body;
    assert.equal(body.today, '2026-12-26');
    assert.equal(body.calendar.total, 71);
    assert.equal(body.calendar.overdue, 0);
    assert.equal(body.calendar.covered, 0);
    assert.equal(body.calendar.upcoming, 71);
    assert.equal(body.calendar.completionPct, null);
    assert.equal(body.calendar.next[0].key, 'w-2027-01-04');
    assert.equal(body.calendar.next[0].daysUntil, 9);
    assert.equal(body.calendar.next[0].inProgress, false);
  } finally {
    await fresh.close();
  }
});
