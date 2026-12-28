'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const {
  TOTAL_MACHINES,
  buildIL,
  machineInput,
  decodeProgramWords,
  patchCompiledProject,
} = require('../plc/build-dvp');

const PLC_DIR = path.join(__dirname, '..', 'plc');
const BASE = path.join(PLC_DIR, 'IMM-01_DVP10SX.dvp');
const DIR = path.join(PLC_DIR, 'machines');

test('15 compiled WPLSoft variants differ only by station, Machine ID and one physical input each', () => {
  assert.equal(TOTAL_MACHINES, 15);
  assert.equal(machineInput(1), 'X0');
  assert.equal(machineInput(4), 'X3');
  assert.equal(machineInput(5), 'X4');
  assert.equal(machineInput(8), 'X7');
  assert.equal(machineInput(9), 'X10');
  assert.equal(machineInput(15), 'X16');

  const base = fs.readFileSync(BASE);
  const manifest = JSON.parse(fs.readFileSync(path.join(DIR, 'manifest.json'), 'utf8'));

  assert.equal(manifest.base, 'IMM-01_DVP10SX.dvp');
  assert.equal(manifest.machines.length, 15);
  assert.equal(manifest.rungs, 20);
  assert.equal(manifest.words, 160);

  // Word offsets of the five "LDP Xk" rungs (first word of each instruction).
  const ldpWordIndices = [];
  let wordOffset = 0;
  for (const [text, words] of buildIL(1)) {
    // LDP encodes as [opcode, addressLowWord, addressHighWord] -> the low address word changes.
    if (text.startsWith('LDP X')) ldpWordIndices.push(wordOffset + 1);
    wordOffset += words.length;
  }
  assert.equal(ldpWordIndices.length, 5);
  const baseWords = buildIL(1).flatMap(([, w]) => w);

  for (let n = 1; n <= 15; n++) {
    const tag = String(n).padStart(2, '0');
    const input = machineInput(n);
    const entry = manifest.machines[n - 1];
    assert.equal(entry.machine, n);
    assert.equal(entry.name, `IMM-${tag}`);
    assert.equal(entry.machineId, n);
    assert.equal(entry.slaveId, n);
    assert.equal(entry.input, input);
    assert.equal(entry.inputIndex, n - 1);
    assert.equal(entry.onboardInput, n <= 4);
    assert.equal(entry.programVersion, 102);
    assert.equal(entry.dvp, `IMM-${tag}_DVP10SX.dvp`);
    assert.equal(entry.il, `IMM-${tag}_DVP10SX.il`);

    // Instruction list: identical 20 rungs except MOV Kn D1121/D2000 and the 5 LDP Xk contacts.
    const il = fs.readFileSync(path.join(DIR, entry.il), 'utf8');
    const expectedIl = buildIL(n).map(([text]) => text).join('\n') + '\n';
    assert.equal(il, expectedIl);
    assert.equal((il.match(new RegExp(`^LDP ${input}$`, 'gm')) || []).length, 5);
    if (input !== 'X0') assert.ok(!/^LDP X0$/m.test(il));
    assert.ok(il.includes(`MOV K${n} D1121`));
    assert.ok(il.includes(`MOV K${n} D2000`));
    assert.ok(il.includes('MOV K1 D2007'));
    assert.ok(il.includes('MOV K102 D2001'));

    // Compiled .dvp: same size/layout as IMM-01, program words equal the IL encoder.
    const dvp = fs.readFileSync(path.join(DIR, entry.dvp));
    assert.equal(dvp.length, base.length);
    const expectedWords = buildIL(n).flatMap(([, w]) => w);
    assert.equal(expectedWords.length, 160);
    assert.deepEqual(decodeProgramWords(dvp), expectedWords);

    // Differing words: station/Machine-ID operands + the 5 input-address words (unless X0).
    const expectedDiff = expectedWords.map((w, i) => (w !== baseWords[i] ? i : -1)).filter((i) => i >= 0);
    const wantDiff = n === 1 ? [] : [...new Set([12, 18, ...ldpWordIndices])].sort((a, b) => a - b);
    assert.deepEqual([...new Set(expectedDiff)].sort((a, b) => a - b), wantDiff);
    const text = dvp.toString('latin1');
    assert.ok(text.includes(`D2000$&Machine ID = ${tag}`));
    assert.ok(text.includes('D1121$&PLC station address'));
    assert.ok(
      text.includes(`${input}$&ONLY physical input: ${input.length === 2 ? '01' : '1'} pulse per part`)
    );
    assert.ok(text.includes('<PrjectEnd>'));

    const diffs = [];
    for (let i = 0; i < base.length; i++) if (base[i] !== dvp[i]) diffs.push(i);
    assert.ok(diffs.every((i) => i < 0x240 || i > 100000), 'compiled layout/header bytes must stay identical');
    if (n === 1) assert.ok(dvp.equals(base));
    assert.ok(dvp.equals(patchCompiledProject(base, n)));
  }
});

test('machine number validation rejects anything outside 1..15', () => {
  assert.throws(() => buildIL(0), /machine number must be an integer 1\.\.15/);
  assert.throws(() => buildIL(16), /machine number must be an integer 1\.\.15/);
  assert.throws(() => buildIL(2.5), /machine number must be an integer 1\.\.15/);
});
