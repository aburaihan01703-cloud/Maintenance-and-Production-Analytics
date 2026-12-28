'use strict';

const BAUD_RATES = [1200, 2400, 4800, 9600, 19200, 38400, 57600, 115200];
const PARITIES = ['none', 'even', 'odd'];
const MAX_MACHINES = 32;

/** Validate a (partial) dashboard connection-settings object. Returns { data } or { error }. */
function validateSettings(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { error: 'Invalid settings payload' };
  }
  const out = {};

  if (input.mode !== undefined) {
    if (input.mode !== 'sim' && input.mode !== 'plc') {
      return { error: 'Mode must be "sim" or "plc"' };
    }
    out.mode = input.mode;
  }
  if (input.transport !== undefined) {
    if (input.transport !== 'serial' && input.transport !== 'tcp') {
      return { error: 'Transport must be "serial" (Modbus RTU) or "tcp" (Modbus TCP gateway)' };
    }
    out.transport = input.transport;
  }
  if (input.serialPort !== undefined) {
    const serialPort = String(input.serialPort).trim();
    if (!serialPort || serialPort.length > 128 || /\s/.test(serialPort)) {
      return { error: 'Serial port is invalid (example: COM3 or /dev/ttyUSB0)' };
    }
    out.serialPort = serialPort;
  }
  if (input.baud !== undefined) {
    const baud = Number(input.baud);
    if (!Number.isInteger(baud) || !BAUD_RATES.includes(baud)) {
      return { error: `Baud rate must be one of ${BAUD_RATES.join(', ')}` };
    }
    out.baud = baud;
  }
  if (input.dataBits !== undefined) {
    const dataBits = Number(input.dataBits);
    if (dataBits !== 7 && dataBits !== 8) {
      return { error: 'Data bits must be 7 or 8' };
    }
    out.dataBits = dataBits;
  }
  if (input.parity !== undefined) {
    const parity = String(input.parity).toLowerCase();
    if (!PARITIES.includes(parity)) {
      return { error: 'Parity must be "none", "even" or "odd"' };
    }
    out.parity = parity;
  }
  if (input.stopBits !== undefined) {
    const stopBits = Number(input.stopBits);
    if (stopBits !== 1 && stopBits !== 2) {
      return { error: 'Stop bits must be 1 or 2' };
    }
    out.stopBits = stopBits;
  }
  if (input.slaveId !== undefined) {
    const slaveId = Number(input.slaveId);
    if (!Number.isInteger(slaveId) || slaveId < 1 || slaveId > 247) {
      return { error: 'Slave ID must be an integer between 1 and 247' };
    }
    out.slaveId = slaveId;
  }
  if (input.machineCount !== undefined) {
    const machineCount = Number(input.machineCount);
    if (!Number.isInteger(machineCount) || machineCount < 1 || machineCount > MAX_MACHINES) {
      return { error: `Machine count must be an integer between 1 and ${MAX_MACHINES}` };
    }
    out.machineCount = machineCount;
  }
  if (input.readTimeoutMs !== undefined) {
    const readTimeoutMs = Number(input.readTimeoutMs);
    if (!Number.isInteger(readTimeoutMs) || readTimeoutMs < 100 || readTimeoutMs > 5000) {
      return { error: 'Read timeout must be an integer between 100 and 5000 ms' };
    }
    out.readTimeoutMs = readTimeoutMs;
  }
  if (input.host !== undefined) {
    const host = String(input.host).trim();
    if (!host || host.length > 253 || /\s/.test(host)) {
      return { error: 'Gateway IP address / hostname is invalid' };
    }
    out.host = host;
  }
  if (input.port !== undefined) {
    const port = Number(input.port);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      return { error: 'TCP port must be an integer between 1 and 65535' };
    }
    out.port = port;
  }
  if (input.pollMs !== undefined) {
    const pollMs = Number(input.pollMs);
    if (!Number.isInteger(pollMs) || pollMs < 200 || pollMs > 10000) {
      return { error: 'Poll interval must be an integer between 200 and 10000 ms' };
    }
    out.pollMs = pollMs;
  }
  if (Object.keys(out).length === 0) {
    return { error: 'No valid settings provided' };
  }
  return { data: out };
}

module.exports = { BAUD_RATES, PARITIES, MAX_MACHINES, validateSettings };
