'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { Simulator } = require('../src/simulator');
const { decodeRaw, RAW_FIELDS, MODBUS } = require('../src/tags');

test('single-wire simulator raw snapshot matches D2000-D2009 + X0 only', () => {
  const sim = new Simulator();
  const raw = sim.read();
  assert.equal(RAW_FIELDS.length, 10);
  assert.equal(MODBUS.dataBlock.quantity, 10);
  assert.equal(MODBUS.discreteInputs.quantity, 1);
  assert.deepEqual(Object.keys(raw).sort(), ['inputs', 'registers']);
  assert.equal(raw.registers.length, 10);
  assert.equal(raw.inputs.length, 1);

  const v = decodeRaw(raw);
  assert.equal(v.machineId, 1);
  assert.equal(v.programVersion, 102);
  assert.equal(v.machineState, 2);
  assert.equal(v.totalParts, 12845);
  assert.equal(v.lastCycleTime, 13.75);
  assert.equal(v.liveCycleTime, 0);
  assert.equal(v.pulseSeen, true);
  assert.equal(v.alarmPulseStall, false);
  assert.equal(v.alarmCycleHigh, false);
  assert.equal(v.alarmWord, 0);
  assert.equal(v.partPulse, false);
  assert.equal(v.machineRunning, true);
});

test('simulator generates exactly 01 X0 pulse per completed cycle', () => {
  const sim = new Simulator();
  const now = Date.now();
  const partsOf = () => sim.snapshot.registers[3] + sim.snapshot.registers[4] * 65536;
  const parts0 = partsOf();
  const totalDuration = sim.durations.reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(totalDuration - 13.75) < 1e-9);

  // Advance through exactly one full cycle (plus a tiny slice of the next one).
  sim._advancePhases(now, totalDuration + 0.01);
  sim._compute(now);
  const raw = sim.read();
  const v = decodeRaw(raw);

  assert.equal(v.totalParts, parts0 + 1);
  assert.equal(raw.registers[5], 1375); // lastCycleCs
  assert.equal(raw.registers[6], 1); // 0.01 s since last pulse in the new cycle
  assert.equal(raw.inputs[0], true); // X0 pulse present
  assert.equal(v.machineState, 2);
  assert.equal(v.alarmWord, 0);

  // Half a cycle later no additional part is counted.
  sim._advancePhases(now + 500, totalDuration / 2);
  sim._compute(now + 500);
  assert.equal(partsOf(), parts0 + 1);
});

test('slow 5th cycle triggers pulse-stall at 20 s and cycle-high after the pulse', () => {
  const sim = new Simulator();
  const now = Date.now();
  sim.completedCycles = 4;
  sim.durations = sim._durationsForCycle(5);
  const slowDuration = sim.durations.reduce((a, b) => a + b, 0);
  assert.ok(slowDuration > 20 && slowDuration < 25);

  // 20.1 s after start: no X0 pulse yet -> stalled + stall alarm.
  sim._advancePhases(now, 20.1);
  sim._compute(now);
  let raw = sim.read();
  let v = decodeRaw(raw);
  assert.equal(raw.registers[6], 2010);
  assert.equal(raw.registers[8], 1);
  assert.equal(raw.registers[9], 0);
  assert.equal(v.machineState, 7);
  assert.equal(v.alarmWord, 1);
  assert.equal(v.alarmPulseStall, true);
  assert.equal(v.alarmCycleHigh, false);

  // Complete the slow cycle: pulse arrives, last cycle > 18 s -> cycle-high alarm.
  const remaining = slowDuration - 20.1 + 0.01;
  sim._advancePhases(now, remaining);
  sim._compute(now);
  raw = sim.read();
  v = decodeRaw(raw);
  assert.equal(v.totalParts, 12846);
  assert.equal(raw.registers[5], Math.round(slowDuration * 100));
  assert.equal(raw.registers[8], 0);
  assert.equal(raw.registers[9], 1);
  assert.equal(v.machineState, 2);
  assert.equal(v.alarmWord, 2);
  assert.equal(v.alarmCycleHigh, true);
});
