'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const net = require('net');

const { FleetPoller, MachineTracker, buildMachineList, summarize } = require('../src/fleet');
const { Simulator } = require('../src/simulator');
const { validateSettings } = require('../src/settings');
const { MODBUS } = require('../src/tags');

const BASE_SETTINGS = {
  mode: 'sim',
  transport: 'serial',
  serialPort: 'COM3',
  baud: 9600,
  dataBits: 8,
  parity: 'none',
  stopBits: 1,
  slaveId: 1,
  machineCount: 15,
  readTimeoutMs: 300,
  host: '192.168.1.100',
  port: 502,
  pollMs: 50,
};

function makeRaw(machineId, parts, lastCycleCs) {
  const raw = new Simulator({ machineId }).read();
  raw.registers[0] = machineId;
  raw.registers[2] = 2;
  raw.registers[3] = parts & 0xffff;
  raw.registers[4] = (parts >>> 16) & 0xffff;
  raw.registers[5] = lastCycleCs;
  raw.registers[6] = 250;
  raw.registers[7] = 1;
  raw.registers[8] = 0;
  raw.registers[9] = 0;
  return raw;
}

test('machine list defaults to 15 machines with slave ID = machine number and distinct X inputs', () => {
  const list = buildMachineList({ machineCount: 15 });
  assert.equal(list.length, 15);
  assert.deepEqual(list[0], { id: 1, name: 'IMM-01', slaveId: 1, input: 'X0', inputIndex: 0, enabled: true });
  assert.deepEqual(list[3], { id: 4, name: 'IMM-04', slaveId: 4, input: 'X3', inputIndex: 3, enabled: true });
  assert.deepEqual(list[8], { id: 9, name: 'IMM-09', slaveId: 9, input: 'X10', inputIndex: 8, enabled: true });
  assert.deepEqual(list[14], { id: 15, name: 'IMM-15', slaveId: 15, input: 'X16', inputIndex: 14, enabled: true });
  assert.equal(buildMachineList({}).length, 15);
  assert.equal(buildMachineList({ machineCount: 1 })[0].name, 'IMM-01');
});

test('fleet simulator runs 15 machines with mixed states and a plant summary', async () => {
  const poller = new FleetPoller({ ...BASE_SETTINGS, pollMs: 80 });
  const snap = await new Promise((resolve) => {
    poller.once('snapshot', resolve);
    poller.start();
  });
  await poller.stop();

  assert.equal(snap.type, 'fleet');
  assert.equal(snap.mode, 'sim');
  assert.equal(snap.machines.length, 15);
  assert.equal(snap.total, 15);
  assert.equal(snap.online, 15);
  assert.equal(snap.connected, true);
  assert.deepEqual(
    snap.machines.map((m) => m.name),
    Array.from({ length: 15 }, (_, i) => `IMM-${String(i + 1).padStart(2, '0')}`)
  );
  assert.deepEqual(snap.machines.map((m) => m.values.machineId), snap.machines.map((m) => m.id));
  assert.deepEqual(snap.machines.map((m) => m.slaveId), snap.machines.map((m) => m.id));
  assert.deepEqual(
    snap.machines.map((m) => m.input),
    ['X0', 'X1', 'X2', 'X3', 'X4', 'X5', 'X6', 'X7', 'X10', 'X11', 'X12', 'X13', 'X14', 'X15', 'X16']
  );

  const m1 = snap.machines[0];
  assert.equal(m1.connected, true);
  assert.equal(m1.values.machineState, 2);
  assert.equal(m1.values.totalParts, 12845);
  assert.equal(m1.values.lastCycleTime, 13.75);

  // IMM-06 Idle (no pulse yet); IMM-09 and IMM-14 start in the slow 5th cycle -> Stalled.
  const m6 = snap.machines[5];
  assert.equal(m6.name, 'IMM-06');
  assert.equal(m6.values.machineState, 0);
  assert.equal(m6.values.totalParts, 0);
  assert.equal(m6.values.pulseSeen, false);

  for (const id of [9, 14]) {
    const m = snap.machines[id - 1];
    assert.equal(m.name, `IMM-${String(id).padStart(2, '0')}`);
    assert.equal(m.values.machineState, 7);
    assert.equal(m.values.alarmPulseStall, true);
    assert.ok(m.alarms.active.some((a) => a.code === 'PULSE_STALL'));
  }

  assert.equal(snap.summary.total, 15);
  assert.equal(snap.summary.online, 15);
  assert.equal(snap.summary.offline, 0);
  assert.equal(snap.summary.idle, 1);
  assert.equal(snap.summary.stalled, 2);
  assert.equal(snap.summary.producing, 12);
  assert.equal(snap.summary.activeAlarms, 2);
  assert.ok(snap.summary.totalParts > 15 * 12000);
  assert.ok(snap.summary.throughput > 0);
  assert.ok(snap.summary.avgCycleTime > 0);

  // Per-machine history is available through the fleet poller.
  const hist = poller.getHistory ? poller.getHistory(3) : null;
  assert.ok(Array.isArray(hist));
});

test('machine tracker rolls up cycles per machine and keeps stale values when offline', () => {
  const tracker = new MachineTracker({ id: 4, name: 'IMM-04', slaveId: 4, pollMs: 500 });

  let snap = tracker.process(makeRaw(4, 100, 1375), { ts: 1000, connected: true });
  assert.equal(snap.connected, true);
  assert.equal(snap.values.machineId, 4);
  assert.equal(snap.kpis.cyclesTracked, 0);
  assert.equal(snap.kpis.avgCycleTime, 13.75);

  snap = tracker.process(makeRaw(4, 101, 1420), { ts: 2000, connected: true });
  assert.equal(snap.kpis.cyclesTracked, 1);
  assert.ok(Math.abs(snap.kpis.avgCycleTime - 14.2) < 1e-9);
  assert.equal(tracker.getHistory().length, 2);

  snap = tracker.process(null, { ts: 3000, connected: false, error: 'PLC read timed out' });
  assert.equal(snap.connected, false);
  assert.equal(snap.error, 'PLC read timed out');
  assert.equal(snap.values.machineId, 4); // last known values remain visible (stale)
  assert.equal(tracker.getHistory().length, 2); // no history while offline

  // Recovery keeps the rolling window and clears the error.
  snap = tracker.process(makeRaw(4, 102, 1380), { ts: 4000, connected: true });
  assert.equal(snap.connected, true);
  assert.equal(snap.error, null);
  assert.equal(snap.kpis.cyclesTracked, 2);
  assert.equal(tracker.getHistory().length, 3);
});

test('summarize counts offline machines and skips them for state rollups', () => {
  const list = [
    { connected: true, values: { machineState: 2, totalParts: 10 }, kpis: { avgCycleTime: 13, throughput: 100 }, alarms: { active: [] } },
    { connected: true, values: { machineState: 7, totalParts: 20 }, kpis: { avgCycleTime: 15, throughput: 0 }, alarms: { active: [{ code: 'PULSE_STALL' }] } },
    { connected: false, values: { machineState: 2, totalParts: 30 }, kpis: { avgCycleTime: 14, throughput: 90 }, alarms: { active: [] } },
  ];
  const s = summarize(list);
  assert.equal(s.total, 3);
  assert.equal(s.online, 2);
  assert.equal(s.offline, 1);
  assert.equal(s.producing, 1);
  assert.equal(s.stalled, 1);
  assert.equal(s.totalParts, 60);
  assert.equal(s.activeAlarms, 1);
  assert.equal(s.throughput, 100);
  assert.equal(s.avgCycleTime, 14);
});

test('fleet poller reads several slaves over one Modbus TCP gateway and reports a dead slave offline', async () => {
  const seen = [];
  const seenInputStarts = [];

  const server = net.createServer((sock) => {
    let buf = Buffer.alloc(0);
    sock.on('data', (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      while (buf.length >= 7) {
        const len = buf.readUInt16BE(4);
        const total = 6 + len;
        if (buf.length < total) return;
        const frame = buf.subarray(0, total);
        buf = buf.subarray(total);
        const txn = frame.readUInt16BE(0);
        const unit = frame[6];
        const pdu = frame.subarray(7);
        seen.push(unit);
        if (unit === 2) continue; // slave 2 is powered off -> no response (timeout)

        const fn = pdu[0];
        const start = pdu.readUInt16BE(1);
        const qty = pdu.readUInt16BE(3);
        let respPdu;
        if (fn === 0x03) {
          assert.equal(start, MODBUS.dataBlock.start);
          assert.equal(qty, MODBUS.dataBlock.quantity);
          const regs = new Simulator({ machineId: unit, totalParts: unit * 100 }).read().registers;
          const data = Buffer.alloc(regs.length * 2);
          regs.forEach((v, i) => data.writeUInt16BE(v, i * 2));
          respPdu = Buffer.concat([Buffer.from([0x03, data.length]), data]);
        } else if (fn === 0x02) {
          seenInputStarts.push([unit, start]);
          assert.equal(qty, 1);
          respPdu = Buffer.from([0x02, 0x01, 0x01]);
        } else {
          respPdu = Buffer.from([fn | 0x80, 0x02]);
        }
        const mbap = Buffer.alloc(7);
        mbap.writeUInt16BE(txn, 0);
        mbap.writeUInt16BE(0, 2);
        mbap.writeUInt16BE(1 + respPdu.length, 4);
        mbap[6] = unit;
        sock.write(Buffer.concat([mbap, respPdu]));
      }
    });
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const settings = {
    ...BASE_SETTINGS,
    mode: 'plc',
    transport: 'tcp',
    host: '127.0.0.1',
    port,
    machineCount: 3,
    pollMs: 60,
    readTimeoutMs: 200,
  };
  const poller = new FleetPoller(settings);

  try {
    const snap = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('fleet snapshot timeout')), 4000);
      poller.on('snapshot', (s) => {
        if (s.summary && s.summary.online === 2 && s.summary.offline === 1) {
          clearTimeout(timer);
          resolve(s);
        }
      });
      poller.start();
    });

    assert.equal(snap.mode, 'plc');
    assert.equal(snap.machines.length, 3);
    assert.equal(snap.online, 2);
    assert.equal(snap.error, null);

    const [m1, m2, m3] = snap.machines;
    assert.equal(m1.connected, true);
    assert.equal(m1.values.machineId, 1);
    assert.equal(m1.values.totalParts, 100);
    assert.equal(m2.connected, false);
    assert.match(m2.error, /timed out/);
    assert.equal(m2.slaveId, 2);
    assert.equal(m3.connected, true);
    assert.equal(m3.values.machineId, 3);
    assert.equal(m3.values.totalParts, 300);

    // First round polls slaves 1, 2 (times out), then 3 on the same TCP gateway.
    const uniqueUnits = seen.filter((u, i) => seen.indexOf(u) === i);
    assert.deepEqual(uniqueUnits.slice(0, 3), [1, 2, 3]);
    // Machine n reads its own discrete input X(n-1): slave 1 -> 0x0400 (X0), slave 3 -> 0x0402 (X2).
    assert.deepEqual(seenInputStarts.slice(0, 2), [
      [1, MODBUS.discreteInputs.start],
      [3, MODBUS.discreteInputs.start + 2],
    ]);
    assert.ok(Array.isArray(poller.getHistory(1)));
    assert.ok(poller.getHistory(1).length >= 1);
    assert.equal(poller.getHistory(99), null);
  } finally {
    await poller.stop();
    await new Promise((resolve) => server.close(resolve));
  }
});

test('settings validation accepts machineCount and readTimeoutMs', () => {
  assert.deepEqual(validateSettings({ machineCount: 15, readTimeoutMs: 500 }), {
    data: { machineCount: 15, readTimeoutMs: 500 },
  });
  assert.deepEqual(validateSettings({ machineCount: 1 }), { data: { machineCount: 1 } });
  assert.match(validateSettings({ machineCount: 0 }).error, /Machine count must be an integer between 1 and 32/);
  assert.match(validateSettings({ machineCount: 33 }).error, /Machine count must be an integer between 1 and 32/);
  assert.match(validateSettings({ machineCount: 2.5 }).error, /Machine count must be an integer between 1 and 32/);
  assert.match(validateSettings({ readTimeoutMs: 99 }).error, /Read timeout must be an integer between 100 and 5000 ms/);
  assert.match(validateSettings({ readTimeoutMs: 5001 }).error, /Read timeout must be an integer between 100 and 5000 ms/);
});
