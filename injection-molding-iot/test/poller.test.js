'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { Poller } = require('../src/poller');
const { Simulator } = require('../src/simulator');

function makeRaw(parts, lastCycleCs, { stall = false, cycleHigh = false } = {}) {
  const base = new Simulator().read();
  base.registers[2] = stall ? 7 : 2;
  base.registers[3] = parts & 0xffff;
  base.registers[4] = (parts >>> 16) & 0xffff;
  base.registers[5] = lastCycleCs;
  base.registers[6] = stall ? 2010 : 250;
  base.registers[7] = 1;
  base.registers[8] = stall ? 1 : 0;
  base.registers[9] = cycleHigh ? 1 : 0;
  return base;
}

function makePoller() {
  const p = new Poller({
    mode: 'sim',
    transport: 'serial',
    serialPort: 'COM3',
    baud: 9600,
    dataBits: 8,
    parity: 'none',
    stopBits: 1,
    slaveId: 1,
    host: '192.168.1.100',
    port: 502,
    pollMs: 500,
  });
  p.connected = true;
  return p;
}

test('poller tracks parts, rolling cycle average and throughput from X0 pulses', () => {
  const p = makePoller();
  let snap = null;
  p.on('snapshot', (s) => {
    snap = s;
  });

  p._process(makeRaw(100, 1375), []);
  assert.equal(snap.values.totalParts, 100);
  assert.equal(snap.kpis.cyclesTracked, 0);
  assert.equal(snap.kpis.avgCycleTime, 13.75);
  assert.equal(snap.kpis.throughput, 3600 / 13.75);
  assert.equal(snap.values.avgCycleTime, 13.75);
  assert.equal(snap.values.throughput, 3600 / 13.75);

  p._process(makeRaw(101, 1380), []);
  assert.equal(snap.kpis.cyclesTracked, 1);
  assert.ok(Math.abs(snap.kpis.avgCycleTime - 13.8) < 1e-9);
  assert.ok(Math.abs(snap.kpis.throughput - 3600 / 13.8) < 1e-9);

  p._process(makeRaw(102, 1420), []);
  assert.equal(snap.kpis.cyclesTracked, 2);
  assert.ok(Math.abs(snap.kpis.avgCycleTime - 14.0) < 1e-9);
  const history = p.getHistory();
  assert.equal(history.length, 3);
  assert.equal(history[2].avgCycleTime, 14.0);

  // No new X0 pulse -> no new cycle sample.
  p._process(makeRaw(102, 1420), []);
  assert.equal(snap.kpis.cyclesTracked, 2);

  // Counter reset clears the rolling window.
  p._process(makeRaw(1, 1390), []);
  assert.equal(snap.kpis.cyclesTracked, 0);
  assert.equal(snap.kpis.avgCycleTime, 13.9);
});

test('poller decodes the two X0-timing alarms, active state and cleared history', () => {
  const p = makePoller();
  let snap = null;
  p.on('snapshot', (s) => {
    snap = s;
  });

  p._process(makeRaw(10, 1375, { cycleHigh: true }), []);
  assert.equal(snap.values.alarmWord, 1 << 1);
  assert.equal(snap.values.alarmCycleHigh, true);
  assert.equal(snap.values.alarmPulseStall, false);
  assert.equal(snap.alarms.active.length, 1);
  assert.equal(snap.alarms.active[0].code, 'CYCLE_TIME_HIGH');

  p._process(makeRaw(10, 2175, { stall: true, cycleHigh: true }), []);
  assert.equal(snap.values.alarmWord, 3);
  assert.equal(snap.values.machineState, 7);
  assert.equal(snap.alarms.active.length, 2);
  assert.deepEqual(snap.alarms.active.map((a) => a.code).sort(), ['CYCLE_TIME_HIGH', 'PULSE_STALL']);

  p._process(makeRaw(10, 2175), []);
  assert.equal(snap.values.alarmWord, 0);
  assert.equal(snap.alarms.active.length, 0);
  assert.equal(snap.alarms.history.length, 2);
  assert.deepEqual(snap.alarms.history.map((h) => h.code).sort(), ['CYCLE_TIME_HIGH', 'PULSE_STALL']);
  assert.ok(typeof snap.alarms.history[0].clearedAt === 'number');
});
