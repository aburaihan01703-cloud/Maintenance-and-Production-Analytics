#!/usr/bin/env node
'use strict';

/**
 * Builds the native WPLSoft 2.53 project for IMM-01 (Delta DVP-10SX).
 *
 * Source of truth: PROGRAM below (rungs, comments and device comments).
 * The blank DVP-SX template was saved from WPLSoft 2.53 (File > New > PLC > SX).
 * WPLSoft stores each program as 16-bit instruction words XOR-ed with a key at
 * 0x5E. This script encodes the instruction list into that program area and
 * patches the device-comment section; open the result in WPLSoft and run
 * Compiler > Instruction => Ladder, then save it to embed the ladder layout.
 *
 * The default .dvp output is an uncompiled staging file under plc/build/ so this
 * script never overwrites the WPLSoft-compiled deliverable plc/IMM-01_DVP10SX.dvp.
 *
 * Usage: node plc/build-dvp.js [--out <staging.dvp>] [--il <file.il>]
 */

const fs = require('fs');
const path = require('path');

const HERE = __dirname;
const DEFAULT_TEMPLATE = path.join(HERE, 'templates', 'DVP10SX_blank.dvp');
const DEFAULT_OUT = path.join(HERE, 'build', 'IMM-01_DVP10SX_uncompiled.dvp');
const DEFAULT_IL = path.join(HERE, 'IMM-01_DVP10SX.il');

// ---------------------------------------------------------------------------
// Rung helpers
// ---------------------------------------------------------------------------
const NO = (addr, note) => ({ kind: 'NO', args: [addr], note });
const NC = (addr, note) => ({ kind: 'NC', args: [addr], note });
const RISE = (addr, note) => ({ kind: 'LDP', args: [addr], note });
const CMP = (kind, left, right) => ({ kind, args: [left, right] });
const OR = (...contacts) => ({ branch: contacts.map((c) => [c]) });
const OUT = (addr, note) => ({ kind: 'OUT', args: [addr], note });
const SET = (addr, note) => ({ kind: 'SET', args: [addr], note });
const RST = (addr, note) => ({ kind: 'RST', args: [addr], note });
const TMR = (timer, preset, note) => ({ kind: 'TMR', args: [timer, preset], note });
const MOV = (src, dst, note) => ({ kind: 'MOV', args: [src, dst], note });
const ADD = (a, b, dst, note) => ({ kind: 'ADD', args: [a, b, dst], note });
const MUL = (a, b, dst, note) => ({ kind: 'MUL', args: [a, b, dst], note });
const DIV = (a, b, dst, note) => ({ kind: 'DIV', args: [a, b, dst], note });

// ---------------------------------------------------------------------------
// IMM-01 program — Machine 01 / 01 wire / X0 only / 01 pulse per part
// ---------------------------------------------------------------------------
const PROGRAM = [
  // --- COM2 (RS-485) slave setup on first scan ------------------------------
  {
    comment: 'COM2 setup: 9600 8N1, Modbus RTU, station 1',
    elements: [NO('M1002'), MOV('K129', 'D1120', 'COM2 = 9600 8N1')],
  },
  { comment: 'Retain COM2 format', elements: [NO('M1002'), SET('M1120', 'Retain COM2 format')] },
  { comment: 'Select Modbus RTU mode', elements: [NO('M1002'), SET('M1143', 'COM2 = RTU mode')] },
  { comment: 'Slave address = 1', elements: [NO('M1002'), MOV('K1', 'D1121', 'PLC station = 1')] },

  // --- Identity -------------------------------------------------------------
  { comment: 'Machine ID = 01', elements: [NO('M1000'), MOV('K1', 'D2000', 'Machine ID = 01')] },
  { comment: 'Program version 1.02', elements: [NO('M1000'), MOV('K102', 'D2001', 'Program version 1.02')] },

  // --- Free-running 10 ms timer T200 (saturates at 327.67 s) ----------------
  {
    comment: 'Free-running cycle timer T200, 10 ms base, saturates at 327.67 s',
    elements: [NO('M1000'), TMR('T200', 'K32767', 'Cycle timer 10 ms')],
  },
  {
    comment: 'Publish live time since last X0 pulse in 0.01 s units',
    elements: [NO('M1000'), MOV('T200', 'D2006', 'Live cycle timer x100')],
  },

  // --- Only physical input: X0 = 01 pulse per completed part ----------------
  {
    comment: 'X0 rising edge: capture cycle time in 0.01 s units',
    elements: [RISE('X0'), MOV('T200', 'D2005', 'Last cycle time x100')],
  },
  {
    comment: 'X0 rising edge: increment 32-bit total parts (low word)',
    elements: [RISE('X0'), ADD('D2003', 'K1', 'D2003', 'Total parts low + 1')],
  },
  {
    comment: 'X0 rising edge: carry into total parts high word on 16-bit wrap',
    elements: [RISE('X0'), CMP('EQ', 'D2003', 'K0'), ADD('D2004', 'K1', 'D2004', 'Total parts high + 1')],
  },
  {
    comment: 'X0 rising edge: latch pulse-seen flag',
    elements: [RISE('X0'), MOV('K1', 'D2007', 'Pulse seen = 1')],
  },
  {
    comment: 'X0 rising edge: restart timer for the next cycle',
    elements: [RISE('X0'), RST('T200', 'Restart cycle timer')],
  },

  // --- Alarms derived only from X0 timing -----------------------------------
  {
    comment: 'Default pulse-stall alarm D2008 = 0',
    elements: [NO('M1000'), MOV('K0', 'D2008', 'Stall alarm = 0')],
  },
  {
    comment: 'Alarm 0: pulse stall when no X0 pulse for 20 s after first pulse',
    elements: [CMP('EQ', 'D2007', 'K1'), CMP('GE', 'D2006', 'K2000'), MOV('K1', 'D2008', 'Stall alarm = 1')],
  },
  {
    comment: 'Default cycle-time-high alarm D2009 = 0',
    elements: [NO('M1000'), MOV('K0', 'D2009', 'Cycle high alarm = 0')],
  },
  {
    comment: 'Alarm 1: last cycle time above 18.00 s',
    elements: [CMP('GT', 'D2005', 'K1800'), MOV('K1', 'D2009', 'Cycle high alarm = 1')],
  },

  // --- State D2002: 0 Idle, 2 Producing, 7 Stalled --------------------------
  {
    comment: 'Default state 0 = Idle (no X0 pulse seen yet)',
    elements: [NO('M1000'), MOV('K0', 'D2002', 'State 0 Idle')],
  },
  {
    comment: 'State 2 = Producing (pulse seen and last pulse < 20 s ago)',
    elements: [CMP('EQ', 'D2007', 'K1'), CMP('LT', 'D2006', 'K2000'), MOV('K2', 'D2002', 'State 2 Producing')],
  },
  {
    comment: 'State 7 = Stalled (no X0 pulse for 20 s or more)',
    elements: [CMP('EQ', 'D2007', 'K1'), CMP('GE', 'D2006', 'K2000'), MOV('K7', 'D2002', 'State 7 Stalled')],
  },
];

const DEVICE_COMMENTS = {
  X0: 'ONLY physical input: 01 pulse per part',
  D1120: 'COM2 protocol (9600 8N1)',
  D1121: 'PLC station address',
  T200: '10 ms cycle timer (327.67 s max)',
  D2000: 'Machine ID = 01',
  D2001: 'Program version = 1.02',
  D2002: 'State: 0 Idle, 2 Producing, 7 Stalled',
  D2003: 'Total X0 pulses low word',
  D2004: 'Total X0 pulses high word',
  D2005: 'Last cycle time x0.01 s',
  D2006: 'Time since last pulse x0.01 s',
  D2007: 'Pulse seen flag (0/1)',
  D2008: 'Alarm 0: pulse stall 20 s',
  D2009: 'Alarm 1: cycle time >18 s',
};

// ---------------------------------------------------------------------------
// DVP instruction-word codec (WPLSoft 2.52/2.53 basic + applied subset)
// ---------------------------------------------------------------------------
const EMPTY = 0xFFFF;
const DEVICE_RE = /^([XYMSTC])(\d+)$/;
const WORD_OPS = {};
for (const [prefix, base] of [['LD', 0x1D0], ['AND', 0x1E0], ['OR', 0x1F0]]) {
  for (const [suffix, off] of [['=', 0], ['>', 2], ['<', 4], ['<>', 8], ['<=', 10], ['>=', 12]]) {
    WORD_OPS[prefix + suffix] = base + off;
  }
}
Object.assign(WORD_OPS, { MOV: 0x28, ADD: 0x38, SUB: 0x3A, MUL: 0x3C, DIV: 0x3E });
const BASIC = { LD: 0x20, LDI: 0x30, AND: 0x40, ANI: 0x50, OR: 0x60, ORI: 0x70, OUT: 0xC0, SET: 0xD0 };
const EDGE_OPS = { LDP: 0x101, LDF: 0x102, ANDP: 0x103, ANDF: 0x104, ORP: 0x105, ORF: 0x106 };
const CONTACT_FORMS = { NO: ['LD', 'AND', 'OR'], NC: ['LDI', 'ANI', 'ORI'], LDP: ['LDP', 'ANDP', 'ORP'], LDF: ['LDF', 'ANDF', 'ORF'] };
const COMPARE_SYMBOL = { EQ: '=', GT: '>', LT: '<', NE: '<>', LE: '<=', GE: '>=' };
const NOARG = { ANB: 0xFFF8, ORB: 0xFFF9, MPS: 0xFFFA, MRD: 0xFFFB, MPP: 0xFFFC, END: 0x000F };
const OP_RST = 0x0007;
const OP_TMR = 0x0003;
const OP_CNT = 0x0005;

function parseAddress(addr) {
  const m = DEVICE_RE.exec(addr);
  if (!m) throw new Error(`${addr} is not a DVP bit address`);
  const kind = m[1];
  const digits = m[2];
  if (kind === 'X' || kind === 'Y') {
    if (/[89]/.test(digits)) throw new Error(`${addr}: X/Y are octal`);
    return [kind, parseInt(digits, 8)];
  }
  return [kind, parseInt(digits, 10)];
}

function deviceAddress(kind, number) {
  if (kind === 'M') return number < 1536 ? 0x800 + number : 0xA00 + number;
  return { S: 0, X: 0x400, Y: 0x500, T: 0x600, C: 0xE00 }[kind] + number;
}

function wordOperand(token) {
  if (/^D\d+$/.test(token)) {
    const n = Number(token.slice(1));
    if (n > 4999) throw new Error(`${token}: outside DVP-10SX D0..D4999`);
    return [0x8600 | ((2 * n) & 0xFF), 0x8600 | (n >> 7)];
  }
  if (/^K-?\d+$/.test(token)) {
    const v = Number(token.slice(1));
    if (v < -32768 || v > 32767) throw new Error(`${token}: 16-bit constant out of range`);
    return [0x8000 | (v & 0xFF), 0x8000 | ((v >> 8) & 0xFF)];
  }
  if (/^T\d+$/.test(token)) {
    // Observed in WPLSoft 2.53: MOV T200 D2005 -> 0028 8690 8201 86AA 860F.
    const n = Number(token.slice(1));
    if (n > 255) throw new Error(`${token}: timer outside T0..T255`);
    return [0x8600 | ((2 * n) & 0xFF), 0x8200 | (n >> 7)];
  }
  if (/^C\d+$/.test(token)) {
    const n = Number(token.slice(1));
    if (n > 255) throw new Error(`${token}: counter outside C0..C255`);
    return [0x8600 | ((2 * n) & 0xFF), 0x8400 | (n >> 7)];
  }
  throw new Error(`unsupported word operand ${token}`);
}

function addressPair(address) {
  return [0x8400 | (address & 0xFF), 0x8000 | (address >> 8)];
}

function contactIL(contact, form) {
  if (contact.kind in COMPARE_SYMBOL) {
    const sym = COMPARE_SYMBOL[contact.kind];
    return [[['LD', 'AND', 'OR'][form] + sym, contact.args]];
  }
  const forms = CONTACT_FORMS[contact.kind];
  if (!forms) throw new Error(`unknown contact kind ${contact.kind}`);
  return [[forms[form], [contact.args[0]]]];
}

function seriesIL(elements) {
  const out = [];
  for (let pos = 0; pos < elements.length; pos++) {
    const e = elements[pos];
    if (e.branch) {
      out.push(...branchIL(e.branch));
      if (pos > 0) out.push(['ANB', []]);
    } else {
      out.push(...contactIL(e, pos === 0 ? 0 : 1));
    }
  }
  return out;
}

function branchIL(legs) {
  const out = seriesIL(legs[0]);
  for (const leg of legs.slice(1)) {
    if (leg.length === 1 && !leg[0].branch) out.push(...contactIL(leg[0], 2));
    else out.push(...seriesIL(leg), ['ORB', []]);
  }
  return out;
}

function encodeRung(rung) {
  const elements = rung.elements;
  const output = elements[elements.length - 1];
  return [...seriesIL(elements.slice(0, -1)), [output.kind, output.args]];
}

function encodeInstruction([mnemonic, args]) {
  if (mnemonic in NOARG) return [NOARG[mnemonic]];
  if (mnemonic in WORD_OPS) {
    const words = [WORD_OPS[mnemonic]];
    for (const op of args) words.push(...wordOperand(op));
    return words;
  }
  if (mnemonic in EDGE_OPS) {
    const [kind, num] = parseAddress(args[0]);
    return [EDGE_OPS[mnemonic], ...addressPair(deviceAddress(kind, num))];
  }
  if (mnemonic in BASIC) {
    const [kind, num] = parseAddress(args[0]);
    const addr = deviceAddress(kind, num);
    if (addr < 0x1000) return [((BASIC[mnemonic] | (addr >> 8)) << 8) | (addr & 0xFF)];
    throw new Error(`${mnemonic} ${args[0]}: extended basic encoding not needed for this program`);
  }
  if (mnemonic === 'RST') {
    const [kind, num] = parseAddress(args[0]);
    if (kind === 'T') return [OP_RST, 0x8600 | num, 0x8206];
    if (kind === 'C') return [OP_RST, 0x8600 | num, 0x840E];
    return [OP_RST, ...addressPair(deviceAddress(kind, num))];
  }
  if (mnemonic === 'TMR' || mnemonic === 'CNT') {
    const [kind, num] = parseAddress(args[0]);
    const m = /^K(\d+)$/.exec(args[1]);
    if (!m) throw new Error(`${mnemonic}: preset must be K0..K32767`);
    const value = Number(m[1]);
    return [
      mnemonic === 'TMR' ? OP_TMR : OP_CNT,
      (mnemonic === 'TMR' ? 0x8100 : 0x8300) | num,
      0x8000 | (value & 0xFF),
      0x8000 | ((value >> 8) & 0xFF),
    ];
  }
  throw new Error(`cannot encode instruction ${mnemonic} ${args.join(' ')}`);
}

function buildIL() {
  const lines = [];
  for (const rung of PROGRAM) {
    for (const [mnemonic, args] of encodeRung(rung)) {
      lines.push([`${mnemonic}${args.length ? ' ' + args.join(' ') : ''}`, encodeInstruction([mnemonic, args])]);
    }
  }
  lines.push(['END', [NOARG.END]]);
  return lines;
}

function patchProject(template, words, deviceComments) {
  const key = template[0x5E];
  const capacity = 15872; // DVP-SX program capacity reported by WPLSoft 2.53 (steps)
  if (words.length >= capacity) throw new Error(`program is ${words.length} steps; capacity is ${capacity}`);
  // Unused words stay 0xFFFF XOR key, which is the template's erased state.
  const out = Buffer.from(template);
  const keyWord = key | (key << 8); // each byte is XOR-ed with the key
  for (let i = 0; i < words.length; i++) {
    out.writeUInt16LE(words[i] ^ keyWord, 0x100 + i * 2);
  }
  if (out.readUInt16LE(0x100 + words.length * 2) !== (EMPTY ^ (key | (key << 8)))) {
    throw new Error('template program area was not erased');
  }

  const marker = Buffer.from('Function=Device Comment\n<TypeEnd>\n<DataBegin>\n', 'latin1');
  const start = out.indexOf(marker);
  if (start < 0) throw new Error('Device Comment section not found in template');
  const bodyStart = start + marker.length;
  const bodyEnd = out.indexOf(Buffer.from('<DataEnd>', 'latin1'), bodyStart);
  if (bodyEnd < 0) throw new Error('Device Comment DataEnd not found');
  const existing = out.subarray(bodyStart, bodyEnd).toString('latin1').split('\n').filter(Boolean);
  const ours = Object.entries(deviceComments).map(([addr, text]) => `${addr}$&${text}`);
  const kept = existing.filter((line) => !(line.split('$&')[0] in deviceComments));
  const body = Buffer.from([...ours, ...kept].join('\n') + '\n', 'latin1');
  return Buffer.concat([out.subarray(0, bodyStart), body, out.subarray(bodyEnd)]);
}

function main() {
  const args = process.argv.slice(2);
  const opt = (name, fallback) => {
    const i = args.indexOf(name);
    return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
  };
  const templatePath = opt('--template', DEFAULT_TEMPLATE);
  const outPath = opt('--out', DEFAULT_OUT);
  const ilPath = opt('--il', DEFAULT_IL);

  const template = fs.readFileSync(templatePath);
  if (template[0x4A + 0] !== 0x01 || template[0x4A + 2] !== 0xd8 || template[0x4A + 3] !== 0x00) {
    throw new Error('template is not the WPLSoft 2.53 DVP-SX blank project');
  }
  const lines = buildIL();
  const words = lines.flatMap(([, w]) => w);
  const out = patchProject(template, words, DEVICE_COMMENTS);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, out);
  fs.writeFileSync(ilPath, lines.map(([text]) => text).join('\n') + '\n', 'utf8');
  console.log(`Encoded ${PROGRAM.length} rungs, ${words.length} instruction words (${words.length * 2} bytes)`);
  console.log(`Wrote ${outPath}`);
  console.log(`Wrote ${ilPath}`);
  if (path.resolve(outPath) === path.join(HERE, 'IMM-01_DVP10SX.dvp')) {
    console.warn('Note: outPath is the compiled deliverable. Open it in WPLSoft 2.53, run Compiler > Instruction => Ladder, then Save.');
  }
}

if (require.main === module) {
  try {
    main();
  } catch (err) {
    console.error('build-dvp:', err.message);
    process.exit(1);
  }
}

module.exports = { PROGRAM, DEVICE_COMMENTS, encodeRung, encodeInstruction, buildIL, patchProject };
