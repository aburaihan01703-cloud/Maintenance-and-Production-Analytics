'use strict';

/**
 * Delta DVP-10SX (Machine 01 / 01 wire / X0 only / 01 pulse per part) signal map.
 *
 * Only ONE physical PLC input is used: X0 = part-complete pulse.
 * Everything else is computed by the ladder from X0 timing and published in
 * one contiguous holding-register block D2000–D2009:
 *
 *   D2000..D2009  Modbus function 03, PDU start 0x17D0, 10 words
 *   X0            Modbus function 02, PDU start 0x0400, 1 input
 *
 * No outputs (Y) and no internal relays (M) are wired or read. The dashboard
 * is read-only: the client only implements functions 02 and 03.
 */

const MACHINE = {
  id: 1,
  name: 'IMM-01',
  plc: 'Delta DVP-10SX',
  wiring: '01 machine · 01 wire · X0 only',
  pulsePolicy: '01 pulse per completed part',
  block: 'D2000–D2009',
  program: 'IMM-01_DVP10SX.dvp (WPLSoft 2.53 · 20 rungs)',
};

const MODBUS = {
  dataBlock: { start: 0x17d0, quantity: 10, label: 'D2000–D2009' },
  discreteInputs: { start: 0x0400, quantity: 1, label: 'X0' },
};

/** D2000..D2009 in wire order. */
const RAW_FIELDS = [
  'machineId',
  'programVersion',
  'machineState',
  'totalPartsLo',
  'totalPartsHi',
  'lastCycleCs',
  'liveCycleCs',
  'pulseSeen',
  'pulseStallAlarm',
  'cycleHighAlarm',
];

const INPUT_FIELDS = ['partPulse'];

/** D2008 = alarm bit 0, D2009 = alarm bit 1. */
const ALARMS = [
  { bit: 0, code: 'PULSE_STALL', label: 'No X0 part pulse for 20 s (stalled)', severity: 'warning' },
  { bit: 1, code: 'CYCLE_TIME_HIGH', label: 'Cycle time above 18.00 s', severity: 'warning' },
];

/** D2002 machineState values written by the PLC state encoder. */
const STATES = {
  0: 'Idle',
  2: 'Producing',
  7: 'Stalled',
};

/**
 * Presentation tags for the signals table and /api/tags.
 * `key` matches the decoded value map produced by decodeRaw().
 */
const TAGS = [
  { key: 'totalParts', label: 'Total Parts (32-bit X0 pulse count)', address: 'D2003–D2004', type: 'UINT32', unit: 'pcs', decimals: 0, group: 'Counter' },
  { key: 'lastCycleTime', label: 'Last Cycle Time', address: 'D2005 (×0.01 s)', type: 'UINT16', unit: 's', decimals: 2, group: 'Process' },
  { key: 'liveCycleTime', label: 'Time Since Last Pulse', address: 'D2006 (×0.01 s)', type: 'UINT16', unit: 's', decimals: 2, group: 'Process' },
  { key: 'avgCycleTime', label: 'Avg Cycle Time (dashboard, last 20)', address: 'calculated from X0 pulses', type: 'REAL', unit: 's', decimals: 2, group: 'Process' },
  { key: 'throughput', label: 'Throughput (dashboard)', address: '3600 / avg cycle', type: 'REAL', unit: 'pcs/h', decimals: 0, group: 'Process' },
  { key: 'machineState', label: 'Machine State (0 Idle · 2 Producing · 7 Stalled)', address: 'D2002', type: 'UINT16', unit: '', decimals: 0, group: 'Status' },
  { key: 'partPulse', label: 'Part Pulse Input (per-machine X input)', address: 'X0…X16', type: 'BOOL', unit: '', group: 'Digital Input' },
  { key: 'pulseSeen', label: 'Pulse Seen (first X0 pulse latched)', address: 'D2007', type: 'BOOL', unit: '', group: 'Status' },
  { key: 'alarmPulseStall', label: 'Alarm 0 · Pulse Stall (20 s)', address: 'D2008', type: 'BOOL', unit: '', group: 'Alarm' },
  { key: 'alarmCycleHigh', label: 'Alarm 1 · Cycle Time High (18 s)', address: 'D2009', type: 'BOOL', unit: '', group: 'Alarm' },
  { key: 'machineId', label: 'Machine ID', address: 'D2000', type: 'UINT16', unit: '', decimals: 0, group: 'Device' },
  { key: 'programVersion', label: 'Program Version (102 = v1.02)', address: 'D2001', type: 'UINT16', unit: '', decimals: 0, group: 'Device' },
];

const TAG_BY_KEY = Object.fromEntries(TAGS.map((t) => [t.key, t]));

/** Derived/trend fields stored in the rolling 15-minute history buffer. */
const HISTORY_FIELDS = [
  'lastCycleTime',
  'avgCycleTime',
  'throughput',
  'totalParts',
  'liveCycleTime',
  'machineState',
];

/**
 * Decode the raw Modbus snapshot into dashboard values.
 * raw = { registers: number[10], inputs: boolean[1] }
 */
function decodeRaw(raw) {
  const r = Array.isArray(raw && raw.registers) ? raw.registers : [];
  const reg = (i) => (Number.isFinite(r[i]) ? r[i] & 0xffff : null);
  const u32 = (lo, hi) => (reg(lo) === null || reg(hi) === null ? null : reg(lo) + reg(hi) * 65536);
  const inputs = Array.isArray(raw && raw.inputs) ? raw.inputs : [];
  const bit = (arr, i) => arr[i] === true || arr[i] === 1;

  const stall = reg(8) === 1;
  const cycleHigh = reg(9) === 1;

  const values = {
    machineId: reg(0),
    programVersion: reg(1),
    machineState: reg(2),
    totalParts: u32(3, 4),
    lastCycleTime: reg(5) === null ? null : reg(5) / 100,
    liveCycleTime: reg(6) === null ? null : reg(6) / 100,
    pulseSeen: reg(7) === 1,
    alarmPulseStall: stall,
    alarmCycleHigh: cycleHigh,
    partPulse: bit(inputs, 0),
  };

  // Convenience flags used by the dashboard.
  values.alarmWord = (stall ? 1 : 0) | (cycleHigh ? 2 : 0);
  values.machineRunning = values.machineState === 2;
  values.producing = values.machineState === 2;

  return values;
}

module.exports = {
  MACHINE,
  MODBUS,
  RAW_FIELDS,
  INPUT_FIELDS,
  TAGS,
  TAG_BY_KEY,
  ALARMS,
  STATES,
  HISTORY_FIELDS,
  decodeRaw,
};
