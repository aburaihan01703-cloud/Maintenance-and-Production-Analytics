'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const net = require('net');

const {
  PlcClient,
  modbusCrc16,
  buildRtuRequest,
  buildTcpRequest,
  readHoldingPdu,
  readBitsPdu,
  parsePduResponse,
} = require('../src/plcClient');
const { decodeRaw, MODBUS } = require('../src/tags');
const { Simulator } = require('../src/simulator');

test('Modbus CRC16 and RTU request framing', () => {
  const body = Buffer.from([0x01, 0x03, 0x00, 0x00, 0x00, 0x01]);
  assert.equal(modbusCrc16(body), 0x0a84);
  assert.equal(buildRtuRequest(1, readHoldingPdu(0, 1)).toString('hex'), '010300000001840a');
  assert.equal(buildRtuRequest(1, readHoldingPdu(MODBUS.dataBlock.start, 10)).toString('hex'), '010317d0000ac180');
  assert.equal(buildRtuRequest(1, readBitsPdu(0x02, MODBUS.discreteInputs.start, 1)).toString('hex'), '010204000001b8fa');
});

test('Modbus TCP MBAP request framing', () => {
  const frame = buildTcpRequest(0x1234, 1, readHoldingPdu(0x17d0, 10));
  assert.equal(frame.subarray(0, 7).toString('hex'), '12340000000601');
  assert.equal(frame.subarray(7).toString('hex'), '0317d0000a');
});

test('read response PDU parsing for registers, bits and exceptions', () => {
  assert.deepEqual(
    parsePduResponse(readHoldingPdu(0x17d0, 2), Buffer.from([0x03, 0x04, 0x00, 0x01, 0xff, 0xfe])),
    [1, 65534]
  );
  assert.deepEqual(
    parsePduResponse(readBitsPdu(0x02, 0x0400, 1), Buffer.from([0x02, 0x01, 0x01])),
    [true]
  );
  assert.throws(
    () => parsePduResponse(readHoldingPdu(0x17d0, 2), Buffer.from([0x83, 0x02])),
    /Modbus exception 2 \(Illegal data address\)/
  );
  assert.throws(
    () => parsePduResponse(readHoldingPdu(0x17d0, 2), Buffer.from([0x03, 0x02, 0x00, 0x01])),
    /Unexpected Modbus register byte count/
  );
});

test('PlcClient reads only D2000-D2009 and X0 over Modbus TCP', async () => {
  const sim = new Simulator();
  const slave = sim.read();
  const seenFunctions = [];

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
        const fn = pdu[0];
        const start = pdu.readUInt16BE(1);
        const qty = pdu.readUInt16BE(3);
        seenFunctions.push([fn, start, qty]);
        let respPdu;
        if (fn === 0x03) {
          assert.equal(start, MODBUS.dataBlock.start);
          assert.ok(qty === 1 || qty === 10);
          const values = qty === 1 ? [1] : slave.registers;
          const data = Buffer.alloc(values.length * 2);
          values.forEach((v, i) => data.writeUInt16BE(v, i * 2));
          respPdu = Buffer.concat([Buffer.from([0x03, data.length]), data]);
        } else if (fn === 0x02) {
          assert.equal(start, MODBUS.discreteInputs.start);
          assert.equal(qty, 1);
          respPdu = Buffer.from([0x02, 0x01, slave.inputs[0] ? 1 : 0]);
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
  const client = new PlcClient({ transport: 'tcp', host: '127.0.0.1', port, slaveId: 1, readTimeoutMs: 1000 });
  try {
    await client.connect();
    assert.equal(client.connected, true);
    const raw = await client.read();
    assert.deepEqual(Object.keys(raw).sort(), ['inputs', 'registers']);
    assert.equal(raw.registers.length, 10);
    assert.equal(raw.inputs.length, 1);
    const values = decodeRaw(raw);
    assert.equal(values.machineId, 1);
    assert.equal(values.programVersion, 102);
    assert.equal(values.machineState, 2);
    assert.equal(values.totalParts, 12845);
    assert.equal(values.lastCycleTime, 13.75);
    assert.equal(values.pulseSeen, true);
    assert.equal(values.alarmWord, 0);
    assert.equal(values.partPulse, false);
    assert.deepEqual(seenFunctions, [
      [0x03, MODBUS.dataBlock.start, 1],
      [0x03, MODBUS.dataBlock.start, 10],
      [0x02, MODBUS.discreteInputs.start, 1],
    ]);
  } finally {
    await client.drop();
    await new Promise((resolve) => server.close(resolve));
  }
});

test('PlcClient has no write API', () => {
  const proto = Object.getOwnPropertyNames(PlcClient.prototype);
  for (const name of ['write', 'writeRegister', 'writeCoil', 'writeRegisters', 'writeSingleCoil', 'writeSingleRegister']) {
    assert.ok(!proto.includes(name), `unexpected write method ${name}`);
  }
});
