'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const { PROGRAM, buildIL, patchProject, DEVICE_COMMENTS } = require('../plc/build-dvp');

const PLC_DIR = path.join(__dirname, '..', 'plc');
const TEMPLATE = path.join(PLC_DIR, 'templates', 'DVP10SX_blank.dvp');
const FINAL = path.join(PLC_DIR, 'IMM-01_DVP10SX.dvp');

function decodeWords(buf) {
  const key = buf[0x5e];
  const keyWord = key | (key << 8);
  const words = [];
  for (let p = 0x100; p < buf.length - 1; p += 2) {
    const w = buf.readUInt16LE(p) ^ keyWord;
    if (w === 0xffff) break;
    words.push(w);
  }
  return words;
}

test('IL encoder produces the expected 20-rung / 160-word X0-only program', () => {
  const lines = buildIL();
  const words = lines.flatMap(([, w]) => w);
  const text = lines.map(([t]) => t);

  assert.equal(PROGRAM.length, 20);
  assert.equal(words.length, 160);
  assert.equal(text[0], 'LD M1002');
  assert.equal(text[1], 'MOV K129 D1120');
  assert.ok(text.includes('TMR T200 K32767'));
  assert.ok(text.includes('MOV T200 D2005'));
  assert.ok(text.includes('MOV K102 D2001'));
  assert.ok(text.includes('MOV K1 D2007'));
  assert.ok(text.includes('AND>= D2006 K2000'));
  assert.ok(text.includes('LD> D2005 K1800'));
  assert.ok(text.includes('MOV K7 D2002'));
  assert.equal(text[text.length - 1], 'END');
  assert.ok(!text.some((t) => t.startsWith('#')));

  // Single-wire rule: only physical input X0, no outputs Y, no X1-X3, no analog, no M coils.
  const xContacts = text.filter((t) => /^(LD|LDI|LDP|LDF|AND|ANI|OR|ORI)\s+X\d+$/.test(t));
  assert.deepEqual(xContacts, ['LDP X0', 'LDP X0', 'LDP X0', 'LDP X0', 'LDP X0']);
  assert.ok(!text.some((t) => /\b[XY]\d+\b/.test(t) && !t.includes('X0')));
  assert.ok(!text.some((t) => /D10(56|57|110|111|116|117)/.test(t)));
  assert.ok(!text.some((t) => /^(LD|LDI|AND|ANI|OR|ORI)\s+M(1[0-7]|[1-9])\b/.test(t)));
});

test('patchProject writes XOR-encrypted program words and device comments into the SX template', () => {
  const template = fs.readFileSync(TEMPLATE);
  const words = buildIL().flatMap(([, w]) => w);
  const out = patchProject(template, words, DEVICE_COMMENTS);

  assert.ok(out.length > template.length); // device comments are appended in the text section
  assert.deepEqual(out.subarray(0, 0x100), template.subarray(0, 0x100)); // header and project title untouched
  assert.deepEqual(decodeWords(out), words);
  const key = out[0x5e];
  const next = out.readUInt16LE(0x100 + words.length * 2) ^ (key | (key << 8));
  assert.equal(next, 0xffff);
  assert.ok(out.toString('latin1').includes('X0$&ONLY physical input: 01 pulse per part'));
  assert.ok(out.toString('latin1').includes('<PrjectEnd>'));
});

test('WPLSoft-saved deliverable plc/IMM-01_DVP10SX.dvp matches the rung source exactly', () => {
  const final = fs.readFileSync(FINAL);
  const expected = buildIL().flatMap(([, w]) => w);
  const actual = decodeWords(final);
  assert.equal(actual.length, 160);
  assert.deepEqual(actual, expected);
  const text = final.toString('latin1');
  assert.ok(text.includes('Function=Device Comment'));
  assert.ok(text.includes('X0$&ONLY physical input: 01 pulse per part'));
  assert.ok(text.includes('<PrjectEnd>'));
});
