'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { validateSettings } = require('../src/settings');

const VALID = {
  mode: 'plc',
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
};

test('accepts valid full and partial settings', () => {
  assert.deepEqual(validateSettings(VALID), { data: VALID });
  assert.deepEqual(validateSettings({ mode: 'sim', pollMs: 200 }), { data: { mode: 'sim', pollMs: 200 } });
  assert.deepEqual(validateSettings({ transport: 'tcp', host: 'gateway.local', port: 4001 }), {
    data: { transport: 'tcp', host: 'gateway.local', port: 4001 },
  });
  assert.deepEqual(validateSettings({ parity: 'EVEN', serialPort: ' /dev/ttyUSB0 ' }), {
    data: { parity: 'even', serialPort: '/dev/ttyUSB0' },
  });
});

test('rejects invalid settings with clear errors', () => {
  const cases = [
    [null, /Invalid settings payload/],
    [{}, /No valid settings provided/],
    [{ mode: 'auto' }, /Mode must be/],
    [{ transport: 'udp' }, /Transport must be/],
    [{ serialPort: 'COM 3' }, /Serial port is invalid/],
    [{ serialPort: '' }, /Serial port is invalid/],
    [{ baud: 12345 }, /Baud rate must be one of/],
    [{ baud: 9600.5 }, /Baud rate must be one of/],
    [{ dataBits: 9 }, /Data bits must be 7 or 8/],
    [{ parity: 'mark' }, /Parity must be/],
    [{ stopBits: 3 }, /Stop bits must be 1 or 2/],
    [{ slaveId: 0 }, /Slave ID must be an integer between 1 and 247/],
    [{ slaveId: 248 }, /Slave ID must be an integer between 1 and 247/],
    [{ host: 'bad host' }, /Gateway IP address \/ hostname is invalid/],
    [{ port: 70000 }, /TCP port must be an integer between 1 and 65535/],
    [{ pollMs: 199 }, /Poll interval must be an integer between 200 and 10000 ms/],
    [{ pollMs: 10001 }, /Poll interval must be an integer between 200 and 10000 ms/],
  ];
  for (const [input, pattern] of cases) {
    const result = validateSettings(input);
    assert.ok(result.error, `expected error for ${JSON.stringify(input)}`);
    assert.match(result.error, pattern);
  }
});
