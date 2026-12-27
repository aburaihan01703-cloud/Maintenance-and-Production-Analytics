'use strict';

/**
 * Integration tests for the live simulator runtime and HTTP API.
 * Run with: npm test
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { OeeRuntime } = require('./runtime');
const { createApp } = require('./server');

function invariants(db) {
  assert.equal(db.totalCount, db.goodCount + db.rejectCount);
  assert.ok(Math.abs(db.plannedTimeSec - (db.plannedProdTimeSec + db.plannedStopTimeSec)) < 1e-6);
  assert.ok(Math.abs(db.plannedProdTimeSec - (db.runTimeSec + db.unplannedStopTimeSec)) < 1e-6);
  const reasonSec = db.downtimeReason1Sec + db.downtimeReason2Sec + db.downtimeReason3Sec +
    db.downtimeReason4Sec + db.downtimeReason5Sec + db.downtimeReason6Sec;
  const reasonCount = db.stopCountReason1 + db.stopCountReason2 + db.stopCountReason3 +
    db.stopCountReason4 + db.stopCountReason5 + db.stopCountReason6;
  assert.ok(Math.abs(reasonSec - db.unplannedStopTimeSec) < 1e-6);
  assert.equal(reasonCount, db.unplannedStopCount);
  for (const k of ['availabilityPct', 'performancePct', 'qualityPct', 'oeePct']) {
    assert.ok(Number.isFinite(db[k]) && db[k] >= 0 && db[k] <= 100, `${k} in range`);
  }
}

test('R1: runtime starts with a realistic preloaded 42-minute demo shift', () => {
  const rt = new OeeRuntime();
  const s = rt.getState();
  invariants(s.db);
  assert.equal(s.db.shiftActive, true);
  assert.equal(s.db.machineRunning, true);
  assert.equal(s.db.plannedTimeSec, 2520);
  assert.equal(s.db.plannedStopTimeSec, 200);
  assert.equal(s.db.unplannedStopTimeSec, 297);
  assert.equal(s.db.plannedProdTimeSec, 2320);
  assert.equal(s.db.runTimeSec, 2023);
  assert.equal(s.db.unplannedStopCount, 9);
  assert.equal(s.db.plannedStopCount, 2);
  assert.ok(s.db.totalCount > 100);
  assert.ok(s.db.oeePct > 60 && s.db.oeePct < 80);
  assert.equal(s.autoCycle, true);
  assert.ok(s.events.length > 20);
  // every one of the six reasons was exercised in the demo shift
  for (let r = 1; r <= 6; r++) assert.ok(s.db[`downtimeReason${r}Sec`] > 0, `reason ${r} has time`);
});

test('R2: ticks advance time; levels, pulses and auto-cycle behave', () => {
  const rt = new OeeRuntime();
  rt.setAutoCycle(false);
  let now = Date.now();
  for (let i = 0; i < 20; i++) { now += 50; rt.tick(now); } // 1 s, no auto cycle
  let s = rt.getState();
  const runBefore = s.db.runTimeSec;
  assert.ok(runBefore >= 2023); // at least one or two 1 Hz ticks were added
  invariants(s.db);

  // Pulse StopPB → unplanned stop reason 6, latch drops
  rt.pulse('StopPB');
  for (let i = 0; i < 6; i++) { now += 50; rt.tick(now); }
  s = rt.getState();
  assert.equal(s.db.machineRunning, false);
  assert.equal(s.db.activeStopReason, 6);
  assert.equal(s.events[0].kind, 'stop');
  assert.match(s.events[0].text, /Stopped \/ awaiting start/);

  // Pulse StartPB → restarts, lastStopReason remains 6
  rt.pulse('StartPB');
  for (let i = 0; i < 6; i++) { now += 50; rt.tick(now); }
  s = rt.getState();
  assert.equal(s.db.machineRunning, true);
  assert.equal(s.db.activeStopReason, 0);
  assert.equal(s.db.lastStopReason, 6);
  invariants(s.db);

  // Level input validation
  assert.throws(() => rt.setInput('StartPB', true), /Unknown level input/);
  assert.throws(() => rt.setInput('FaultActive', 'yes'), /must be true or false/);
  assert.throws(() => rt.pulse('Nope'), /Unknown pulse/);

  // Manual good/reject cycle pulses (auto-cycle is off, so counts change by exactly one each)
  const goodBefore = s.db.goodCount;
  const rejectBefore = s.db.rejectCount;
  rt.pulse('CycleGood');
  for (let i = 0; i < 4; i++) { now += 50; rt.tick(now); }
  rt.pulse('CycleReject');
  for (let i = 0; i < 4; i++) { now += 50; rt.tick(now); }
  s = rt.getState();
  invariants(s.db);
  assert.equal(s.db.goodCount, goodBefore + 1);
  assert.equal(s.db.rejectCount, rejectBefore + 1);
});

test('R3: freshShift end → clear → new shift → running with zeroed session data', () => {
  const rt = new OeeRuntime();
  let now = Date.now();
  rt.tick(now);
  const oldTotal = rt.getState().db.totalCount;
  assert.ok(oldTotal > 0);
  rt.freshShift();
  // Run the queued sequence (~1.1 s of simulated time).
  for (let i = 0; i < 26; i++) { now += 50; rt.tick(now); }
  const s = rt.getState();
  invariants(s.db);
  assert.equal(s.db.shiftActive, true);
  assert.equal(s.db.machineRunning, true);
  assert.equal(s.autoCycle, true);
  assert.equal(s.db.totalCount, 0);
  assert.equal(s.db.goodCount, 0);
  assert.equal(s.db.rejectCount, 0);
  assert.equal(s.db.activeStopReason, 0);
  assert.equal(s.db.unplannedStopCount, 1, 'one brief stop while waiting for StartPB');
  assert.equal(s.db.stopCountReason6, 1);
  assert.ok(s.db.plannedTimeSec <= 3);
  assert.equal(s.db.idealCycleTimeSec, 13.5, 'setpoint untouched');
  const texts = s.events.map((e) => e.text).join(' | ');
  assert.match(texts, /Shift ended/);
  assert.match(texts, /Session cleared/);
  assert.match(texts, /Shift started/);
  assert.match(texts, /Machine running/);
});

test('R4: HTTP API serves pages, state and control endpoints', async () => {
  const rt = new OeeRuntime();
  const server = createApp(rt);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const base = `http://127.0.0.1:${port}`;
  try {
    const home = await fetch(`${base}/`);
    assert.equal(home.status, 200);
    assert.match(await home.text(), /OEE Monitor/);

    const ladder = await fetch(`${base}/ladder.html`);
    assert.equal(ladder.status, 200);
    assert.match(await ladder.text(), /Machine OEE in pure/);

    const state = await (await fetch(`${base}/api/state`)).json();
    assert.equal(state.db.shiftActive, true);
    assert.ok(state.meta && state.meta.reasons);

    const post = async (path, body) => {
      const res = await fetch(base + path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      return { status: res.status, json: await res.json() };
    };

    const bad = await post('/api/input', { key: 'Nope', value: true });
    assert.equal(bad.status, 400);
    assert.match(bad.json.error, /Unknown level input/);

    const auto = await post('/api/sim/auto-cycle', { enabled: false });
    assert.equal(auto.status, 200);
    assert.equal(auto.json.autoCycle, false);

    const badJson = await fetch(`${base}/api/input`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{oops' });
    assert.equal(badJson.status, 400);

    const missing = await fetch(`${base}/api/nope`);
    assert.equal(missing.status, 404);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
