'use strict';

const net = require('net');
const { MODBUS } = require('./tags');

/**
 * Read-only Delta DVP-10SX Modbus client.
 *
 * Transports:
 *   - serial : Modbus RTU over RS-485 (COM2) / USB-RS485 adapter
 *   - tcp    : Modbus TCP through a serial device server / gateway
 *
 * Only read functions needed for the single-wire X0 setup are implemented:
 * 02 discrete inputs (X0) and 03 holding registers (D2000–D2009). No write
 * method exists on purpose.
 */

function modbusCrc16(buf) {
  let crc = 0xffff;
  for (const byte of buf) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) {
      crc = crc & 1 ? (crc >> 1) ^ 0xa001 : crc >> 1;
    }
  }
  return crc & 0xffff;
}

function buildRtuRequest(slaveId, pdu) {
  const body = Buffer.from([slaveId & 0xff, ...pdu]);
  const crc = modbusCrc16(body);
  return Buffer.concat([body, Buffer.from([crc & 0xff, crc >> 8])]);
}

function buildTcpRequest(txnId, unitId, pdu) {
  const frame = Buffer.alloc(7 + pdu.length);
  frame.writeUInt16BE(txnId & 0xffff, 0);
  frame.writeUInt16BE(0, 2);
  frame.writeUInt16BE(1 + pdu.length, 4);
  frame[6] = unitId & 0xff;
  Buffer.from(pdu).copy(frame, 7);
  return frame;
}

function readHoldingPdu(start, quantity) {
  return Buffer.from([0x03, (start >> 8) & 0xff, start & 0xff, (quantity >> 8) & 0xff, quantity & 0xff]);
}

function readBitsPdu(fn, start, quantity) {
  return Buffer.from([fn & 0xff, (start >> 8) & 0xff, start & 0xff, (quantity >> 8) & 0xff, quantity & 0xff]);
}

const EXCEPTIONS = {
  1: 'Illegal function',
  2: 'Illegal data address',
  3: 'Illegal data value',
  4: 'Slave device failure',
  5: 'Acknowledge',
  6: 'Slave device busy',
  8: 'Memory parity error',
  10: 'Gateway path unavailable',
  11: 'Gateway target failed to respond',
};

/** Parse a Modbus response PDU (without RTU CRC / TCP MBAP) for a read request. */
function parsePduResponse(requestPdu, responsePdu) {
  if (!responsePdu || responsePdu.length < 2) throw new Error('Short Modbus response');
  const reqFn = requestPdu[0];
  const respFn = responsePdu[0];
  if (respFn === (reqFn | 0x80)) {
    const code = responsePdu[1];
    throw new Error(`Modbus exception ${code}${EXCEPTIONS[code] ? ' (' + EXCEPTIONS[code] + ')' : ''}`);
  }
  if (respFn !== reqFn) {
    throw new Error(`Unexpected Modbus function 0x${respFn.toString(16)} (expected 0x${reqFn.toString(16)})`);
  }
  const quantity = requestPdu.readUInt16BE(3);
  const byteCount = responsePdu[1];
  const data = responsePdu.subarray(2);

  if (reqFn === 0x03) {
    if (byteCount !== quantity * 2 || data.length < byteCount) {
      throw new Error(`Unexpected Modbus register byte count ${byteCount} (expected ${quantity * 2})`);
    }
    const out = [];
    for (let i = 0; i < quantity; i++) out.push(data.readUInt16BE(i * 2));
    return out;
  }
  if (reqFn === 0x01 || reqFn === 0x02) {
    const expected = Math.ceil(quantity / 8);
    if (byteCount !== expected || data.length < byteCount) {
      throw new Error(`Unexpected Modbus bit byte count ${byteCount} (expected ${expected})`);
    }
    const out = [];
    for (let i = 0; i < quantity; i++) out.push(((data[i >> 3] >> (i & 7)) & 1) === 1);
    return out;
  }
  throw new Error(`Unsupported Modbus read function 0x${reqFn.toString(16)}`);
}

class PlcClient {
  constructor(opts = {}) {
    this.opts = {
      transport: opts.transport === 'tcp' ? 'tcp' : 'serial',
      serialPort: String(opts.serialPort || 'COM3'),
      baud: opts.baud || 9600,
      dataBits: opts.dataBits || 8,
      parity: opts.parity || 'none',
      stopBits: opts.stopBits || 1,
      slaveId: opts.slaveId || 1,
      host: opts.host || '127.0.0.1',
      port: opts.port || 502,
      connectTimeoutMs: opts.connectTimeoutMs || 3000,
      readTimeoutMs: opts.readTimeoutMs || 1200,
    };
    this.link = null;
    this.connected = false;
    this._rx = Buffer.alloc(0);
    this._pending = null;
    this._txn = 0;

    this._onData = (chunk) => this._handleData(chunk);
    this._onError = (err) => this._failPending(err instanceof Error ? err : new Error(String(err)));
    this._onClose = () => {
      const link = this.link;
      this.link = null;
      this.connected = false;
      if (link) this._detach(link);
      this._failPending(new Error('PLC connection closed'));
    };
  }

  _detach(link) {
    try {
      link.removeListener('data', this._onData);
      link.removeListener('error', this._onError);
      link.removeListener('close', this._onClose);
    } catch (_) {
      /* ignore */
    }
  }

  _failPending(err) {
    const pending = this._pending;
    if (!pending) return;
    this._pending = null;
    pending.reject(err);
  }

  /** Open the transport only (no slave probe). Used by the multi-machine fleet poller. */
  async open() {
    if (this.link) return;
    if (this.opts.transport === 'tcp') await this._openTcp();
    else await this._openSerial();
    this.connected = true;
  }

  async connect() {
    if (this.connected) return;
    await this.open();

    try {
      // Probe one holding register so PLC ONLINE means "real Modbus reply received".
      await this._request(readHoldingPdu(MODBUS.dataBlock.start, 1), this.opts.slaveId);
      this.connected = true;
    } catch (err) {
      await this.drop();
      throw new Error(`PLC did not answer Modbus read: ${err.message}`);
    }
  }

  _openTcp() {
    const { host, port, connectTimeoutMs } = this.opts;
    return new Promise((resolve, reject) => {
      const sock = net.createConnection({ host, port });
      let settled = false;
      const finish = (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (err) reject(err);
        else resolve();
      };
      const timer = setTimeout(() => {
        sock.destroy();
        finish(new Error(`Connection to ${host}:${port} timed out`));
      }, connectTimeoutMs);

      sock.once('connect', () => {
        if (settled) return;
        this.link = sock;
        sock.on('data', this._onData);
        sock.on('error', this._onError);
        sock.on('close', this._onClose);
        finish();
      });
      sock.once('error', (err) => {
        finish(new Error(`TCP connection failed (${err.code || err.message})`));
      });
    });
  }

  _openSerial() {
    const { serialPort, baud, dataBits, parity, stopBits, connectTimeoutMs } = this.opts;
    return new Promise((resolve, reject) => {
      let SerialPort;
      try {
        ({ SerialPort } = require('serialport'));
      } catch (err) {
        reject(new Error(`serialport module is not available (${err.message})`));
        return;
      }

      const port = new SerialPort({
        path: serialPort,
        baudRate: baud,
        dataBits,
        parity,
        stopBits,
        autoOpen: false,
      });
      let settled = false;
      const finish = (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (err) reject(err);
        else resolve();
      };
      const timer = setTimeout(() => {
        try {
          port.destroy();
        } catch (_) {
          /* ignore */
        }
        finish(new Error(`Could not open ${serialPort}: timed out`));
      }, connectTimeoutMs);

      port.open((err) => {
        if (err) {
          finish(new Error(`Could not open ${serialPort} (${err.message})`));
          return;
        }
        if (settled) {
          try {
            port.close(() => {});
          } catch (_) {
            /* ignore */
          }
          return;
        }
        this.link = port;
        port.on('data', this._onData);
        port.on('error', this._onError);
        port.on('close', this._onClose);
        finish();
      });
    });
  }

  _request(pdu, slaveId = this.opts.slaveId) {
    if (!this.link) return Promise.reject(new Error('Not connected to PLC'));
    if (this._pending) return Promise.reject(new Error('A Modbus request is already in progress'));

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (this._pending !== pending) return;
        this._pending = null;
        this._rx = Buffer.alloc(0);
        reject(new Error('PLC read timed out'));
      }, this.opts.readTimeoutMs);

      const pending = {
        pdu,
        slaveId: slaveId & 0xff,
        txnId: (this._txn = (this._txn + 1) & 0xffff),
        resolve: (value) => {
          clearTimeout(timer);
          resolve(value);
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        },
      };
      this._pending = pending;
      this._rx = Buffer.alloc(0);

      try {
        if (this.opts.transport === 'tcp') {
          this.link.write(buildTcpRequest(pending.txnId, pending.slaveId, pdu));
        } else {
          this.link.write(buildRtuRequest(pending.slaveId, pdu));
        }
      } catch (err) {
        this._pending = null;
        clearTimeout(timer);
        reject(err);
      }
    });
  }

  _handleData(chunk) {
    const pending = this._pending;
    if (!pending) return;
    this._rx = Buffer.concat([this._rx, chunk]);

    try {
      if (this.opts.transport === 'tcp') {
        if (this._rx.length < 6) return;
        if (this._rx[2] !== 0 || this._rx[3] !== 0) throw new Error('Invalid Modbus TCP protocol id');
        const length = this._rx.readUInt16BE(4);
        if (length < 2 || length > 260) throw new Error('Invalid Modbus TCP length');
        const total = 6 + length;
        if (this._rx.length < total) return;
        const frame = this._rx.subarray(0, total);
        this._rx = this._rx.subarray(total);
        const txnId = frame.readUInt16BE(0);
        const unitId = frame[6];
        if (txnId !== pending.txnId) throw new Error('Mismatched Modbus TCP transaction id');
        if (unitId !== pending.slaveId) throw new Error(`Unexpected Modbus slave id ${unitId}`);
        const responsePdu = frame.subarray(7, total);
        const value = parsePduResponse(pending.pdu, responsePdu);
        this._pending = null;
        pending.resolve(value);
        return;
      }

      // Modbus RTU
      if (this._rx.length < 5) return;
      if (this._rx[0] !== pending.slaveId) throw new Error(`Unexpected Modbus slave id ${this._rx[0]}`);
      const fn = this._rx[1];
      if (fn === (pending.pdu[0] | 0x80)) {
        const frame = this._rx.subarray(0, 5);
        this._validateRtuCrc(frame);
        this._rx = this._rx.subarray(5);
        const value = parsePduResponse(pending.pdu, frame.subarray(1, 3));
        this._pending = null;
        pending.resolve(value);
        return;
      }
      if (fn !== pending.pdu[0]) throw new Error(`Unexpected Modbus function 0x${fn.toString(16)}`);
      const byteCount = this._rx[2];
      const total = 3 + byteCount + 2;
      if (this._rx.length < total) return;
      const frame = this._rx.subarray(0, total);
      this._validateRtuCrc(frame);
      this._rx = this._rx.subarray(total);
      const value = parsePduResponse(pending.pdu, frame.subarray(1, 3 + byteCount));
      this._pending = null;
      pending.resolve(value);
    } catch (err) {
      this._rx = Buffer.alloc(0);
      this._failPending(err);
    }
  }

  _validateRtuCrc(frame) {
    const expected = modbusCrc16(frame.subarray(0, frame.length - 2));
    const actual = frame.readUInt16LE(frame.length - 2);
    if (expected !== actual) throw new Error('Modbus RTU CRC error');
  }

  /**
   * Read the complete single-wire IMM-01 snapshot from one slave:
   * D2000..D2009 and X0 only.
   * Resolves { registers, inputs }.
   */
  async read(slaveId = this.opts.slaveId, inputStart = MODBUS.discreteInputs.start) {
    if (!this.link || !this.connected) throw new Error('Not connected to PLC');
    const registers = await this._request(
      readHoldingPdu(MODBUS.dataBlock.start, MODBUS.dataBlock.quantity),
      slaveId
    );
    const inputs = await this._request(
      readBitsPdu(0x02, inputStart, MODBUS.discreteInputs.quantity),
      slaveId
    );
    return { registers, inputs };
  }

  drop() {
    this.connected = false;
    this._failPending(new Error('Connection closed'));
    this._rx = Buffer.alloc(0);
    const link = this.link;
    this.link = null;
    if (!link) return Promise.resolve();
    this._detach(link);

    if (this.opts.transport === 'tcp') {
      try {
        link.destroy();
      } catch (_) {
        /* ignore */
      }
      return Promise.resolve();
    }

    return new Promise((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(finish, 800);
      try {
        if (link.isOpen) link.close(finish);
        else finish();
      } catch (_) {
        finish();
      }
    });
  }
}

module.exports = {
  PlcClient,
  modbusCrc16,
  buildRtuRequest,
  buildTcpRequest,
  readHoldingPdu,
  readBitsPdu,
  parsePduResponse,
};
