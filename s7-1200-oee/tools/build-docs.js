'use strict';

/**
 * Generates docs/OEE_LADDER.md and docs/ladder.html from plc/project.js and
 * plc/networks.js. Run: node tools/build-docs.js
 */

const fs = require('fs');
const path = require('path');
const P = require('../plc/project');
const { NETWORKS } = require('../plc/networks');

const ROOT = path.resolve(__dirname, '..');
const DOCS = path.join(ROOT, 'docs');

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------
function validate() {
  if (NETWORKS.length !== 50) throw new Error(`Expected 50 networks, got ${NETWORKS.length}`);
  const sectionIds = new Set(P.SECTION_LIST.map((s) => s.id));
  NETWORKS.forEach((n, i) => {
    if (n.n !== i + 1) throw new Error(`Network numbering gap at index ${i}: got ${n.n}`);
    if (!sectionIds.has(n.section)) throw new Error(`Unknown section "${n.section}" in network ${n.n}`);
    if (!n.ladder || !n.notes || !n.eq) throw new Error(`Network ${n.n} is missing ladder/notes/eq`);
  });

  // Verify DB layout: every offset must equal the running bit position.
  const sizes = { REAL: 32, DINT: 32, INT: 16, BOOL: 1 };
  let bitPos = 0;
  for (const row of P.DB_LAYOUT) {
    const [b, bit] = row.offset.split('.').map(Number);
    if (!Number.isInteger(b) || !Number.isInteger(bit)) throw new Error(`Bad offset ${row.offset}`);
    const expectedByte = Math.floor(bitPos / 8);
    const expectedBit = bitPos % 8;
    if (row.type !== 'BOOL' && expectedBit !== 0) throw new Error(`Misaligned non-BOOL at ${row.name}`);
    if (b !== expectedByte || bit !== expectedBit) {
      throw new Error(`DB layout mismatch at ${row.name}: expected ${expectedByte}.${expectedBit}, got ${row.offset}`);
    }
    bitPos += sizes[row.type];
  }
  if (bitPos !== 130 * 8) throw new Error(`Expected DB size 130 bytes, got ${bitPos / 8}`);
}

// ---------------------------------------------------------------------------
// Markdown
// ---------------------------------------------------------------------------
function mdEscape(s) {
  return String(s).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
}

function mdTable(headers, rows) {
  const out = [];
  out.push(`| ${headers.join(' | ')} |`);
  out.push(`| ${headers.map(() => '---').join(' | ')} |`);
  for (const row of rows) out.push(`| ${row.map(mdEscape).join(' | ')} |`);
  return out.join('\n');
}

function buildMarkdown() {
  const L = [];
  const push = (...lines) => L.push(...lines);

  push(`# ${P.META.title} — Siemens S7-1200 Ladder Program`, '');
  push(`> ${P.META.subtitle}`, '');
  push(mdTable(
    ['Item', 'Specification'],
    [
      ['Controller', P.META.controller],
      ['Software', P.META.software],
      ['Program', P.META.program],
      ['Data block', P.META.dataBlock],
      ['Time base', P.META.timeBase],
      ['Web simulator', '`npm start` → http://localhost:3100 (mirrors all 50 networks scan-for-scan)'],
      ['Automated tests', '`npm test` (Node.js built-in test runner)'],
    ]
  ), '');

  push('## Contents', '');
  push('- [How it works](#how-it-works)');
  push('- [OEE definitions & formulas](#oee-definitions--formulas)');
  push('- [I/O, memory & instance map](#io-memory--instance-map)');
  push('- [DB1 "OEE_Data" layout (non-optimized)](#db1-oee_data-layout-non-optimized)');
  push('- [Stop reasons & priority](#stop-reasons--priority)');
  push('- [Ladder notation](#ladder-notation)');
  for (const s of P.SECTION_LIST) push(`- [Section ${s.no} — ${s.title} (${s.range})](#section-${s.no}--${slug(s.title)})`);
  push('- [TIA Portal setup checklist](#tia-portal-setup-checklist)');
  push('- [Functional test plan](#functional-test-plan)');
  push('- [Design assumptions & limits](#design-assumptions--limits)');
  push('');

  push('## How it works', '');
  push(
    'The program is a complete, self-contained OEE measurement layer for one machine. It owns a small run latch and a shift session, but it does not replace the machine\'s safety circuit or motion controller. Every value the HMI needs is written to one non-optimized data block, **DB1 "OEE_Data"**, which can be read over S7comm (PUT/GET), OPC UA or WinCC.',
    ''
  );
  push(
    'A **shift** is started with `ShiftStartPB` and ended with `ShiftEndPB`. Starting a new shift from idle automatically clears the previous session; `ResetPB` clears the session only while no shift is active. While the shift is active, every second on the 1 Hz time base falls into exactly one bucket:',
    ''
  );
  push('```text');
  push('Shift active');
  push('├── PlannedBreak = 1 ─────────────► plannedStopTimeSec   (planned downtime, excluded from OEE)');
  push('└── PlannedBreak = 0');
  push('    ├── machineRunning = 1 ──────► runTimeSec');
  push('    └── machineRunning = 0 ──────► unplannedStopTimeSec (also split over reasons 1…6)');
  push('');
  push('Planned Production Time = runTimeSec + unplannedStopTimeSec');
  push('Planned Time            = Planned Production Time + plannedStopTimeSec');
  push('```', '');
  push(
    '`machineRunning` is a seal-in latch: `StartPB` sets it, and any stop cause (`StopPB`, `FaultActive`, `MaterialLow`, `QualityHold`, `PlannedBreak`, E-stop loss, guard-door opening, loss of AUTO, or shift end) drops it in the same scan. The operator restarts with `StartPB` after clearing the cause. When the machine is running, each rising edge of `CycleDone` counts one part (`PartOK` = 1 → good, 0 → reject) and the `TON_CycleTime` timer is captured and reset for the next cycle.',
    ''
  );
  push(
    'Every unplanned stop is classified by a latched cause: **E-stop (1) > guard door (2) > machine fault (3) > material shortage (4) > quality hold (5) > stopped/manual/awaiting start (6)**. The seconds and event counts for each reason are accumulated separately, which gives the HMI a ready-made downtime Pareto. The complete scan order is shown in the 50 networks below.',
    ''
  );

  push('## OEE definitions & formulas', '');
  push(mdTable(
    ['KPI', 'Formula / accumulation', 'Notes'],
    P.FORMULAS.map((f) => [f.label, f.formula, f.note])
  ), '');
  push(
    'All percentage fields are stored as **0…100** numbers (not 0…1 ratios). Times are stored in **seconds** as REAL; the HMI formats them as `hh:mm:ss`. The ideal cycle time and OEE target are DB1 setpoints writable by the HMI; every other field is written only by the PLC.',
    ''
  );

  push('## I/O, memory & instance map', '');
  push('### Digital inputs (CPU onboard DI, I0.0–I1.5)', '');
  push(mdTable(
    ['Address', 'Symbol', 'Field device / signal', 'Purpose in the program', 'Group'],
    P.INPUTS.map((i) => [i.address, '`' + i.symbol + '`', i.field, i.role, i.kind])
  ), '');
  push('> Inputs are read as **active-high** process-image bits. `EStop_OK` is the only normally-closed field contact: healthy = 1, pressed/broken = 0. `StopPB` and the three pushbuttons are treated as normally-open momentary devices.', '');

  push('### Digital outputs (optional panel lamps)', '');
  push(mdTable(['Address', 'Symbol', 'Function'], P.OUTPUTS.map((o) => [o.address, '`' + o.symbol + '`', o.role])), '');
  push('> The lamp outputs are optional. Leave Q0.0–Q0.3 unconnected if no lamps are wired; the OEE logic does not depend on them.', '');

  push('### Memory bits (MB20)', '');
  push(mdTable(['Address', 'Symbol', 'Function'], P.MEMORY.map((m) => [m.address, '`' + m.symbol + '`', m.role])), '');
  push('> Keep MB20 exclusively for this program. The clock memory byte is configured separately (suggested MB10), and the system tag `"Clock_1Hz"` is used symbolically in Network 5.', '');

  push('### IEC instance DBs', '');
  push(mdTable(['Instance', 'Type', 'Purpose'], P.INSTANCES.map((x) => [x.name, x.type, x.purpose])), '');

  push('### OB1 Temp variables', '');
  push(mdTable(['Variable', 'Type', 'Purpose'], P.TEMP_VARS.map((x) => ['`' + x.name + '`', x.type, x.purpose])), '');

  push('## DB1 "OEE_Data" layout (non-optimized)', '');
  push(
    'Create DB1 as a global data block, set its block number to 1, and **uncheck Optimized block access**. Enter the variables in this exact order so the Offset column matches. Total size: **130 bytes** (last bit 129.7 is spare).',
    ''
  );
  push(mdTable(
    ['Offset', 'Name', 'Type', 'Access', 'Start value', 'Description'],
    P.DB_LAYOUT.map((d) => [d.offset, '`' + d.name + '`', d.type, d.access, d.start, d.purpose])
  ), '');
  push(
    'S7comm / nodes7 examples: `DB1,REAL0` (idealCycleTimeSec), `DB1,REAL68` (oeePct), `DB1,REAL16` (runTimeSec), `DB1,DINT80` (totalCount), `DB1,INT124` (activeStopReason), `DB1,X128.1` (machineRunning). If your project assigns a different block number to OEE_Data, change `DB1` accordingly.',
    ''
  );

  push('## Stop reasons & priority', '');
  push(mdTable(
    ['Code', 'Key', 'Label', 'Active when (while unplannedStop = 1)', 'Type', 'Seconds field', 'Event count field'],
    P.REASONS.map((r) => [String(r.code), '`' + r.key + '`', r.label, r.input, r.kind, r.timeField === '—' ? '—' : '`' + r.timeField + '`', r.countField === '—' ? '—' : '`' + r.countField + '`'])
  ), '');
  push(
    '**Priority and latching.** While an unplanned stop exists, Networks 23–29 decode the cause. Networks 24–29 execute top-to-bottom, so the **last true override wins**: E-stop (1) beats door (2), door beats fault (3), fault beats material shortage (4), and material shortage beats quality hold (5); reason 6 is the default when no specific cause is present. Once a specific cause (1–5) has been latched, it remains the active reason for the rest of that stop even if the cause clears — the time until restart is still attributed to the root cause. If no specific cause was present, the reason is 6 (StopPB, or an active shift that has not been started yet).',
    ''
  );
  push(
    '`lastStopReason` mirrors the final latched cause during the stop and is retained after restart until the next stop or an idle reset. Every unplanned-stop second increments exactly one `downtimeReasonNSec`, so `downtimeReason1Sec + … + downtimeReason6Sec = unplannedStopTimeSec`; every unplanned-stop event increments exactly one `stopCountReasonN`, so `stopCountReason1 + … + stopCountReason6 = unplannedStopCount`.',
    ''
  );

  push('## Ladder notation', '');
  push('```text');
  push('──┤ X ├──      normally-open contact (TRUE when bit X = 1)');
  push('──┤/ X ├──     normally-closed contact (TRUE when bit X = 0)');
  push('       Signal');
  push('──┤ P ├──      positive-edge contact: TRUE for one scan on a rising edge of Signal;');
  push('       EdgeBit     EdgeBit (M21.x) stores the previous signal state and must be unique');
  push('──( ) X        output coil');
  push('──[ OP ... ]   box instruction enabled by the power flow of its rung');
  push('┬── ├── └──    parallel branches (OR)');
  push('DB.x           shorthand for "OEE_Data".x — enter the full symbolic name in TIA Portal');
  push('```', '');
  push(
    'In TIA Portal a network may contain a single rung or several parallel branches. Networks 9–13, 16, 22, 31–34 and 49–50 contain several independent branches under one network number; if your editor window is narrow, enter each branch as its own consecutive network. **Do not reorder** the networks: scan order is part of the logic for edge detection, cycle-time capture/reset and stop-reason priority.',
    ''
  );

  // Networks by section
  for (const s of P.SECTION_LIST) {
    push(`## Section ${s.no} — ${s.title} (${s.range})`, '');
    push(s.blurb, '');
    for (const n of NETWORKS.filter((x) => x.section === s.id)) {
      push(`<a id="net-${n.n}"></a>`, '');
      push(`### Network ${n.n} — ${n.title}`, '');
      push(`\`${n.sub}\``, '');
      push('```text', n.ladder, '```', '');
      push(n.notes, '');
      push('**Logic:**', '');
      push('```text', n.eq, '```', '');
    }
  }

  push('## TIA Portal setup checklist', '');
  for (const step of P.TIA_STEPS) push(`${step.n}. **${step.title}.** ${step.text}`);
  push('');

  push('## Functional test plan', '');
  push(mdTable(['ID', 'Action', 'Expected result'], P.TEST_PLAN.map((t) => [t.id, t.action, t.expected])), '');

  push('## Design assumptions & limits', '');
  for (const a of P.ASSUMPTIONS) push(`- ${a}`);
  push('');
  push('> **Safety notice:** this is an OEE measurement and training reference, not a certified safety function. Keep the machine\'s emergency-stop, guard-door and restart circuits independent and compliant with the applicable machinery safety standards (e.g. ISO 12100, ISO 13849, IEC 62061). Validate the program on the real machine with a risk assessment before production use.');
  push('');
  push(`*${P.META.title} v${P.META.version} — generated from plc/project.js and plc/networks.js by tools/build-docs.js.*`);
  push('');

  return L.join('\n');
}

function slug(s) {
  return String(s).toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

// ---------------------------------------------------------------------------
// HTML
// ---------------------------------------------------------------------------
function esc(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function tableHtml(headers, rows, cls = '') {
  const th = headers.map((h) => `<th>${esc(h)}</th>`).join('');
  const tr = rows
    .map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`)
    .join('\n');
  return `<div class="table-wrap"><table class="data-table ${cls}"><thead><tr>${th}</tr></thead><tbody>\n${tr}\n</tbody></table></div>`;
}

const LINKS = {
  EStop_OK: 'I0.0 EStop_OK', DoorClosed: 'I0.1 DoorClosed', FaultActive: 'I0.7 FaultActive',
  MaterialLow: 'I1.0 MaterialLow', QualityHold: 'I1.1 QualityHold', PlannedBreak: 'I1.2 PlannedBreak',
  PartOK: 'I0.6 PartOK', CycleDone: 'I0.5 CycleDone',
};

function linkify(s) {
  let out = esc(s);
  // Inline code first
  out = out.replace(/`([^`]+)`/g, (_, code) => `<code>${code}</code>`);
  return out;
}

function buildHtml() {
  const secById = Object.fromEntries(P.SECTION_LIST.map((s) => [s.id, s]));
  const navNets = P.SECTION_LIST.map((s) => {
    const items = NETWORKS.filter((n) => n.section === s.id)
      .map((n) => `<a class="nav-net" href="#net-${n.n}" data-net="${n.n}"><span>${String(n.n).padStart(2, '0')}</span>${esc(n.title)}</a>`)
      .join('\n');
    return `<div class="nav-group"><a class="nav-sec" href="#sec-${s.id}">${s.no}. ${esc(s.title)}</a>${items}</div>`;
  }).join('\n');

  const formulas = P.FORMULAS.map(
    (f) => `<div class="formula-card">
      <div class="formula-k">${esc(f.label)}</div>
      <code class="formula-eq">${esc(f.formula)}</code>
      <p>${esc(f.note)}</p>
    </div>`
  ).join('\n');

  const sectionsHtml = P.SECTION_LIST.map((s) => {
    const nets = NETWORKS.filter((n) => n.section === s.id)
      .map((n) => {
        const search = esc(`${n.n} ${n.title} ${n.sub} ${n.notes} ${n.eq} ${n.ladder}`.toLowerCase());
        return `<article class="net" id="net-${n.n}" data-net="${n.n}" data-search="${search}">
  <div class="net-head">
    <span class="net-no">NETWORK ${n.n}</span>
    <h3 class="net-title">${esc(n.title)}</h3>
    <span class="net-sub">${linkify(n.sub)}</span>
  </div>
  <pre class="ladder">${esc(n.ladder)}</pre>
  <div class="net-foot">
    <p>${linkify(n.notes)}</p>
    <pre class="eq">${esc(n.eq)}</pre>
  </div>
</article>`;
      })
      .join('\n');
    return `<section class="sec-block" id="sec-${s.id}" data-sec="${s.id}">
  <div class="sec-head">
    <div class="kicker">SECTION ${s.no} · ${esc(s.range.toUpperCase())}</div>
    <h2>${esc(s.title)}</h2>
    <p>${esc(s.blurb)}</p>
  </div>
  ${nets}
</section>`;
  }).join('\n');

  const ioInputs = tableHtml(
    ['Address', 'Symbol', 'Field device / signal', 'Purpose in the program', 'Group'],
    P.INPUTS.map((i) => [`<span class="addr">${i.address}</span>`, `<code>${esc(i.symbol)}</code>`, esc(i.field), esc(i.role), `<span class="pill kind-${slug(i.kind)}">${esc(i.kind)}</span>`])
  );
  const ioOutputs = tableHtml(
    ['Address', 'Symbol', 'Function'],
    P.OUTPUTS.map((o) => [`<span class="addr">${o.address}</span>`, `<code>${esc(o.symbol)}</code>`, esc(o.role)])
  );
  const memTable = tableHtml(
    ['Address', 'Symbol', 'Function'],
    P.MEMORY.map((m) => [`<span class="addr">${m.address}</span>`, `<code>${esc(m.symbol)}</code>`, esc(m.role)])
  );
  const instTable = tableHtml(
    ['Instance DB', 'Type', 'Purpose'],
    P.INSTANCES.map((x) => [`<code>${esc(x.name)}</code>`, `<span class="pill kind-inst">${esc(x.type)}</span>`, esc(x.purpose)])
  );
  const tempTable = tableHtml(
    ['Variable', 'Type', 'Purpose'],
    P.TEMP_VARS.map((x) => [`<code>${esc(x.name)}</code>`, `<span class="pill kind-inst">${esc(x.type)}</span>`, esc(x.purpose)])
  );
  const dbTable = tableHtml(
    ['Offset', 'Name', 'Type', 'Access', 'Start', 'Description'],
    P.DB_LAYOUT.map((d) => [
      `<span class="addr">${d.offset}</span>`,
      `<code>${esc(d.name)}</code>`,
      `<span class="type t-${d.type.toLowerCase()}">${d.type}</span>`,
      `<span class="access a-${slug(d.access)}">${esc(d.access)}</span>`,
      `<span class="start">${esc(d.start)}</span>`,
      esc(d.purpose),
    ]),
    'db-table'
  );
  const reasonsTable = tableHtml(
    ['Code', 'Key', 'Label', 'Active when (while unplannedStop = 1)', 'Type', 'Seconds field', 'Event count field'],
    P.REASONS.map((r) => [
      `<span class="reason-code rc-${r.code}">${r.code}</span>`,
      `<code>${esc(r.key)}</code>`,
      `<b>${esc(r.label)}</b>`,
      esc(r.input),
      esc(r.kind),
      r.timeField === '—' ? '—' : `<code>${esc(r.timeField)}</code>`,
      r.countField === '—' ? '—' : `<code>${esc(r.countField)}</code>`,
    ]),
    'reasons-table'
  );
  const stepsHtml = P.TIA_STEPS.map((s) => `<li><b>${esc(s.title)}.</b> ${esc(s.text)}</li>`).join('\n');
  const testsHtml = tableHtml(
    ['ID', 'Action', 'Expected result'],
    P.TEST_PLAN.map((t) => [`<span class="test-id">${t.id}</span>`, esc(t.action), esc(t.expected)]),
    'test-table'
  );
  const assumptionsHtml = P.ASSUMPTIONS.map((a) => `<li>${esc(a)}</li>`).join('\n');

  const metaTiles = [
    ['Controller', P.META.controller],
    ['Program', P.META.program],
    ['Data block', P.META.dataBlock],
    ['Time base', P.META.timeBase],
  ].map(([k, v]) => `<div class="meta-tile"><div class="k">${esc(k)}</div><div class="v">${esc(v)}</div></div>`).join('\n');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${esc(P.META.title)} · S7-1200 Ladder Book</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='7' fill='%230e1726'/%3E%3Cpath d='M6 22V10h5l5 8 5-8h5v12h-4v-6l-5 8h-2l-5-8v6z' fill='%232fd4ff'/%3E%3C/svg%3E" />
<style>
${LADDER_CSS}
</style>
</head>
<body>
<header class="topbar">
  <div class="brand">
    <div class="brand-mark" aria-hidden="true">
      <svg viewBox="0 0 40 40" width="38" height="38">
        <rect x="1" y="1" width="38" height="38" rx="9" fill="#0f1c30" stroke="#24395a"/>
        <rect x="7" y="12" width="13" height="16" rx="2" fill="#2fd4ff"/>
        <path d="M20 14h5v12h-5zM25 16h4v8h-4zM29 12h4v16h-4z" fill="#ffb84d"/>
        <circle cx="13.5" cy="20" r="3" fill="#07111e"/>
      </svg>
    </div>
    <div>
      <div class="brand-title">${esc(P.META.title)} <span>· PLC Ladder Book</span></div>
      <div class="brand-sub">Siemens S7-1200 · OB1 “Main” · LAD · 50 networks · DB1 “OEE_Data”</div>
    </div>
  </div>
  <div class="topbar-right">
    <a class="btn ghost" href="/">Live simulator</a>
    <button class="btn ghost" type="button" id="printBtn">Print / PDF</button>
  </div>
</header>

<div class="shell">
  <aside class="sidebar" aria-label="Contents">
    <div class="side-search">
      <input id="netSearch" type="search" placeholder="Filter networks…" autocomplete="off" />
      <div class="side-count" id="netCount">50 networks</div>
    </div>
    <nav class="side-nav">
      <div class="nav-group">
        <a class="nav-sec" href="#overview">Overview</a>
        <a class="nav-sec" href="#formulas">OEE formulas</a>
        <a class="nav-sec" href="#io">I/O &amp; memory</a>
        <a class="nav-sec" href="#db">DB1 layout</a>
        <a class="nav-sec" href="#reasons">Stop reasons</a>
      </div>
      ${navNets}
      <div class="nav-group">
        <a class="nav-sec" href="#tia">TIA Portal setup</a>
        <a class="nav-sec" href="#tests">Functional tests</a>
        <a class="nav-sec" href="#assumptions">Assumptions</a>
      </div>
    </nav>
  </aside>

  <main class="main">
    <section class="hero" id="overview">
      <div class="eyebrow">LADDER REFERENCE · REV ${esc(P.META.version)}</div>
      <h1>Machine OEE in pure <span>Ladder (LAD)</span></h1>
      <p class="lead">${esc(P.META.subtitle)}. Shift session, run/stop time accounting, six-reason downtime Pareto, production counters, cycle-time measurement and the full OEE calculation — all in standard S7-1200 LAD instructions and one non-optimized DB for the HMI.</p>
      <div class="meta-grid">${metaTiles}</div>
      <div class="hero-chips">
        <span class="chip c-green">50 LAD networks</span>
        <span class="chip c-cyan">130-byte non-optimized DB</span>
        <span class="chip c-amber">6 stop reasons</span>
        <span class="chip c-violet">TIA V16+ / FW V4.4+</span>
        <span class="chip c-muted">No SCL required</span>
      </div>
    </section>

    <section class="panel" id="how">
      <div class="panel-head"><h2>How the program works</h2><span class="hint">scan order matters</span></div>
      <p>The program is a self-contained OEE measurement layer for one machine. It owns a shift latch and a run latch, but it does not replace the machine’s safety circuit or motion controller. Everything the HMI needs is written to <b>DB1 “OEE_Data”</b>, readable over S7comm (PUT/GET), OPC UA or WinCC.</p>
      <div class="flow">
        <div class="flow-card"><div class="fc-k">1 · SHIFT</div><div class="fc-t">Session latch</div><p><code>ShiftStartPB</code> starts a shift and auto-clears the previous data. <code>ShiftEndPB</code> freezes all values. <code>ResetPB</code> only works while idle.</p></div>
        <div class="flow-card"><div class="fc-k">2 · STATE</div><div class="fc-t">Running vs. stopped</div><p><code>StartPB</code> seals in <code>machineRunning</code>. Any stop cause breaks the latch in the same scan. Planned breaks go to planned downtime; everything else is unplanned.</p></div>
        <div class="flow-card"><div class="fc-k">3 · TIME</div><div class="fc-t">1 Hz accounting</div><p>Every 1 Hz pulse adds 1.0 s to planned, run, planned-stop or unplanned-stop registers. Planned Production Time = Run + Unplanned Stop.</p></div>
        <div class="flow-card"><div class="fc-k">4 · EVENTS</div><div class="fc-t">Parts &amp; downtime</div><p>A valid <code>CycleDone</code> edge counts a part and measures cycle time. Stops latch a reason 1–6 and accumulate seconds and event counts per reason.</p></div>
      </div>
      <pre class="tree">Shift active
├── PlannedBreak = 1 ──────────────► plannedStopTimeSec     (planned downtime — excluded from OEE)
└── PlannedBreak = 0
    ├── machineRunning = 1 ────────► runTimeSec
    └── machineRunning = 0 ────────► unplannedStopTimeSec   (split over reasons 1…6)

Planned Production Time = runTimeSec + unplannedStopTimeSec
Planned Time            = Planned Production Time + plannedStopTimeSec</pre>
    </section>

    <section class="panel" id="formulas">
      <div class="panel-head"><h2>OEE definitions &amp; formulas</h2><span class="hint">percentages stored as 0…100</span></div>
      <div class="formula-grid">${formulas}</div>
      <p class="note-line">All times are stored in <b>seconds</b> as REAL; the HMI formats them as <code>hh:mm:ss</code>. The ideal cycle time and OEE target are the only HMI-writable fields (DB1.DBD0 and DB1.DBD4).</p>
    </section>

    <section id="io">
      <div class="sec-head">
        <div class="kicker">HARDWARE INTERFACE</div>
        <h2>I/O, memory &amp; instance map</h2>
        <p>Fourteen onboard digital inputs, four optional lamp outputs, seven memory bits plus four edge-memory bits, one IEC instance DB and five OB1 Temp variables.</p>
      </div>
      <div class="panel table-panel">
        <div class="panel-head"><h2>Digital inputs</h2><span class="hint">I0.0–I1.5 · active-high process image</span></div>
        ${ioInputs}
        <p class="table-note"><b>Only EStop_OK is normally closed at the field device</b> (healthy = 1, pressed or wire break = 0). StopPB, StartPB, ShiftStartPB, ShiftEndPB, ResetPB and CycleDone are treated as normally-open momentary devices. If your field device is NC, invert it in the tag/wiring.</p>
      </div>
      <div class="two-col">
        <div class="panel table-panel"><div class="panel-head"><h2>Digital outputs (optional lamps)</h2><span class="hint">Q0.0–Q0.3</span></div>${ioOutputs}</div>
        <div class="panel table-panel"><div class="panel-head"><h2>Memory bits</h2><span class="hint">MB20 · keep free of other logic</span></div>${memTable}</div>
      </div>
      <div class="two-col">
        <div class="panel table-panel"><div class="panel-head"><h2>IEC instance DBs</h2><span class="hint">TIA creates on box confirmation</span></div>${instTable}</div>
        <div class="panel table-panel"><div class="panel-head"><h2>OB1 Temp variables</h2><span class="hint">scratch REALs / DINT</span></div>${tempTable}</div>
      </div>
    </section>

    <section id="db">
      <div class="sec-head">
        <div class="kicker">HMI / S7COMM INTERFACE</div>
        <h2>DB1 “OEE_Data” layout</h2>
        <p>Non-optimized global data block, 130 bytes. Create it with block number 1 and enter the variables in this exact order so the Offset column matches.</p>
      </div>
      <div class="panel table-panel">
        ${dbTable}
        <p class="table-note">S7comm / nodes7 examples: <code>DB1,REAL0</code> idealCycleTimeSec · <code>DB1,REAL16</code> runTimeSec · <code>DB1,REAL68</code> oeePct · <code>DB1,DINT80</code> totalCount · <code>DB1,INT124</code> activeStopReason · <code>DB1,X128.1</code> machineRunning. If TIA assigns a different block number, change <code>DB1</code> accordingly.</p>
      </div>
    </section>

    <section id="reasons">
      <div class="sec-head">
        <div class="kicker">DOWNTIME PARETO</div>
        <h2>Stop reasons &amp; priority</h2>
        <p>Networks 24–29 run top-to-bottom; the last true override wins. Once a specific cause 1–5 is latched, it stays attributed for the rest of that stop until the machine restarts.</p>
      </div>
      <div class="panel table-panel">
        ${reasonsTable}
      </div>
      <div class="callout-grid">
        <div class="callout"><div class="co-k">PRIORITY (HIGH → LOW)</div><div class="co-v">1 E-stop › 2 Door › 3 Fault › 4 Material › 5 Quality hold › 6 Stopped / manual</div></div>
        <div class="callout"><div class="co-k">INTEGRITY CHECKS</div><div class="co-v"><code>Σ downtimeReason1..6Sec = unplannedStopTimeSec</code><br/><code>Σ stopCountReason1..6 = unplannedStopCount</code></div></div>
      </div>
      <div class="callout"><div class="co-k">LATCHING RULE</div><div class="co-v">Reason 6 is the default when a stop starts with no specific cause (StopPB, or shift active but not yet started). If a specific cause 1–5 appears, it overrides reason 6 and stays latched when the cause clears; awaiting-restart time continues under that root cause until <code>StartPB</code> restarts the machine. <code>lastStopReason</code> retains the final cause after restart.</div></div>
    </section>

    <section id="notation">
      <div class="sec-head">
        <div class="kicker">READING THE DIAGRAMS</div>
        <h2>Ladder notation</h2>
        <p>In TIA Portal a network may contain one rung or several parallel branches. Networks 9–13, 16, 22, 31–34 and 49–50 contain several independent branches under one network number; if your editor window is narrow, enter each branch as its own consecutive network.</p>
      </div>
      <div class="panel legend-grid">
        <span><code>──┤ X ├──</code> normally-open contact (X = 1)</span>
        <span><code>──┤/ X ├──</code> normally-closed contact (X = 0)</span>
        <span><code>──┤ P ├──</code> positive-edge contact (signal above, edge memory bit below)</span>
        <span><code>──( ) X</code> output coil</span>
        <span><code>──[ OP ... ]</code> box enabled by rung power flow</span>
        <span><code>┬── ├── └──</code> parallel branches (OR)</span>
        <span><code>DB.x</code> shorthand for <code>"OEE_Data".x</code></span>
      </div>
      <div class="warning"><b>Do not reorder the networks.</b> Scan order is part of the logic for edge detection, the cycle-time capture/reset sequence (N17–N21), stop-reason priority (N23–N30) and per-reason counting (N31–N32).</div>
    </section>

    <div id="networks">
      ${sectionsHtml}
    </div>
    <div class="empty-filter" id="emptyFilter" hidden>No networks match that filter.</div>

    <section id="tia">
      <div class="sec-head">
        <div class="kicker">COMMISSIONING</div>
        <h2>TIA Portal setup checklist</h2>
        <p>From an empty project to a working OEE data block. Total entry effort: roughly one to two hours for all 50 networks.</p>
      </div>
      <div class="panel"><ol class="steps">${stepsHtml}</ol></div>
    </section>

    <section id="tests">
      <div class="sec-head">
        <div class="kicker">FUNCTIONAL TEST PLAN</div>
        <h2>Verify every behaviour</h2>
        <p>Run these checks in PLCSIM or on the machine. The bundled simulator (<code>npm start</code>) and automated tests (<code>npm test</code>) implement the same scenarios, so you can compare expected values before touching the CPU.</p>
      </div>
      <div class="panel table-panel">${testsHtml}</div>
    </section>

    <section id="assumptions">
      <div class="sec-head">
        <div class="kicker">SCOPE &amp; LIMITS</div>
        <h2>Design assumptions &amp; limits</h2>
      </div>
      <div class="panel"><ul class="notes">${assumptionsHtml}</ul></div>
      <div class="disclaimer"><b>Safety notice.</b> This is an OEE measurement and training reference, not a certified safety function. Keep the machine’s emergency-stop, guard-door and restart circuits independent and compliant with the applicable machinery safety standards (e.g. ISO 12100, ISO 13849, IEC 62061). Validate the program on the real machine with a risk assessment before production use.</div>
    </section>

    <footer class="foot">
      ${esc(P.META.title)} v${esc(P.META.version)} · generated from <code>plc/project.js</code> and <code>plc/networks.js</code> by <code>tools/build-docs.js</code> · <a href="/">Open the live OEE simulator</a>
    </footer>
  </main>
</div>

<script>
${LADDER_JS}
</script>
</body>
</html>
`;
}

// ---------------------------------------------------------------------------
// Embedded CSS + JS for ladder.html
// ---------------------------------------------------------------------------
const LADDER_CSS = `:root{
  --bg:#070f1b; --bg2:#0a1524; --panel:#0d1929; --panel2:#101f33; --line:#1c2e47; --line2:#28405f;
  --text:#dce8f6; --muted:#8da2bd; --dim:#627894; --cyan:#2fd4ff; --green:#35e0a1; --amber:#ffb84d;
  --red:#ff6170; --violet:#a98bff; --orange:#ff8a3d; --code:#081321;
}
*{box-sizing:border-box}
html{scroll-behavior:smooth}
body{margin:0;background:
  radial-gradient(1100px 520px at 82% -10%,rgba(47,212,255,.10),transparent 60%),
  radial-gradient(900px 480px at 0% 0%,rgba(169,139,255,.07),transparent 55%),
  linear-gradient(180deg,#07101d 0%,#060d17 100%);
  color:var(--text);font:15px/1.6 "Segoe UI",Inter,system-ui,-apple-system,Roboto,Arial,sans-serif;
  -webkit-font-smoothing:antialiased}
a{color:var(--cyan);text-decoration:none}
a:hover{text-decoration:underline}
code{font-family:Consolas,"Cascadia Mono","SFMono-Regular",Menlo,monospace;font-size:.9em;background:rgba(47,212,255,.08);border:1px solid rgba(47,212,255,.13);border-radius:5px;padding:1px 5px;color:#bfe9ff;white-space:nowrap}
pre code{white-space:inherit}
.topbar{position:sticky;top:0;z-index:50;display:flex;align-items:center;justify-content:space-between;gap:18px;padding:12px 26px;background:rgba(6,13,24,.9);backdrop-filter:blur(14px);border-bottom:1px solid var(--line)}
.brand{display:flex;align-items:center;gap:13px;min-width:0}
.brand-title{font-weight:800;font-size:17px;letter-spacing:.2px;white-space:nowrap}
.brand-title span{color:var(--muted);font-weight:500}
.brand-sub{font-size:12.5px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.topbar-right{display:flex;gap:8px;flex-shrink:0}
.btn{display:inline-flex;align-items:center;gap:6px;border:1px solid var(--line2);background:var(--panel2);color:var(--text);padding:8px 13px;border-radius:9px;font-weight:600;font-size:13px;cursor:pointer;transition:.15s}
.btn:hover{border-color:var(--cyan);color:var(--cyan);text-decoration:none;transform:translateY(-1px)}
.btn.ghost{background:rgba(16,31,51,.65)}
.shell{display:grid;grid-template-columns:288px minmax(0,1fr);gap:0;max-width:1700px;margin:0 auto}
.sidebar{position:sticky;top:63px;height:calc(100vh - 63px);overflow-y:auto;padding:18px 14px 40px 20px;border-right:1px solid var(--line);scrollbar-width:thin;scrollbar-color:#223956 transparent}
.side-search{position:sticky;top:-18px;z-index:3;background:linear-gradient(180deg,#07101d 72%,rgba(7,16,29,0));padding:10px 0 8px}
.side-search input{width:100%;background:#0a1728;border:1px solid var(--line2);color:var(--text);border-radius:9px;padding:9px 11px;font:inherit;font-size:13px;outline:none}
.side-search input:focus{border-color:var(--cyan);box-shadow:0 0 0 3px rgba(47,212,255,.1)}
.side-count{font-size:11px;color:var(--dim);margin-top:6px;letter-spacing:.4px;text-transform:uppercase}
.side-nav{display:flex;flex-direction:column;gap:10px}
.nav-group{display:flex;flex-direction:column;gap:1px}
.nav-sec{display:block;font-size:12.5px;font-weight:700;color:#b9cbe2;padding:6px 8px;border-radius:7px;letter-spacing:.15px}
.nav-sec:hover{background:rgba(47,212,255,.08);color:var(--cyan);text-decoration:none}
.nav-sec.active{background:rgba(47,212,255,.12);color:var(--cyan)}
.nav-net{display:flex;gap:8px;align-items:baseline;padding:4px 8px 4px 16px;color:var(--muted);font-size:12.4px;border-left:1px solid rgba(47,212,255,.12);border-radius:0 6px 6px 0;line-height:1.35}
.nav-net span{font-family:Consolas,monospace;font-size:11px;color:var(--dim);flex-shrink:0;width:17px}
.nav-net:hover{color:var(--text);background:rgba(47,212,255,.06);text-decoration:none}
.nav-net.active{color:var(--cyan);background:rgba(47,212,255,.09);border-left-color:var(--cyan)}
.nav-net.hidden,.nav-group.hidden{display:none}
.main{min-width:0;padding:28px 34px 60px}
.hero{padding:14px 0 12px}
.eyebrow{font-size:11.5px;font-weight:800;letter-spacing:2.2px;color:var(--cyan);margin-bottom:10px}
.hero h1{font-size:40px;line-height:1.12;margin:0 0 12px;letter-spacing:-.8px;font-weight:850}
.hero h1 span{background:linear-gradient(90deg,var(--cyan),#78e8ff 55%,var(--violet));-webkit-background-clip:text;background-clip:text;color:transparent}
.lead{font-size:16px;color:#a9bdd6;max-width:1050px;margin:0 0 20px}
.meta-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin:18px 0 14px}
.meta-tile{background:linear-gradient(180deg,rgba(16,31,51,.92),rgba(12,25,42,.92));border:1px solid var(--line);border-radius:12px;padding:13px 15px;position:relative;overflow:hidden}
.meta-tile:before{content:"";position:absolute;left:0;top:0;bottom:0;width:2px;background:linear-gradient(180deg,var(--cyan),transparent)}
.meta-tile .k{font-size:10.5px;letter-spacing:1.5px;text-transform:uppercase;color:var(--dim);font-weight:700}
.meta-tile .v{font-size:13.5px;font-weight:650;margin-top:4px;line-height:1.4}
.hero-chips{display:flex;flex-wrap:wrap;gap:8px}
.chip{font-size:12px;font-weight:700;padding:5px 10px;border-radius:99px;border:1px solid transparent}
.c-green{color:#71f2c0;background:rgba(53,224,161,.08);border-color:rgba(53,224,161,.25)}
.c-cyan{color:#8fe7ff;background:rgba(47,212,255,.08);border-color:rgba(47,212,255,.25)}
.c-amber{color:#ffd089;background:rgba(255,184,77,.08);border-color:rgba(255,184,77,.25)}
.c-violet{color:#c7b3ff;background:rgba(169,139,255,.08);border-color:rgba(169,139,255,.25)}
.c-muted{color:#a9bdd6;background:rgba(141,162,189,.07);border-color:rgba(141,162,189,.22)}
.panel{background:linear-gradient(180deg,rgba(15,29,48,.9),rgba(11,23,39,.9));border:1px solid var(--line);border-radius:14px;padding:20px 22px;margin-bottom:16px;box-shadow:0 12px 34px rgba(0,0,0,.18)}
.panel-head{display:flex;align-items:baseline;justify-content:space-between;gap:12px;margin-bottom:10px}
.panel-head h2{margin:0;font-size:17px;letter-spacing:.1px}
.hint{font-size:11.5px;color:var(--dim);letter-spacing:.4px;text-transform:uppercase;font-weight:700;text-align:right}
.panel p{margin:0 0 10px;color:#b9cbe2}
.flow{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin:14px 0}
.flow-card{background:#0a1728;border:1px solid var(--line);border-radius:11px;padding:14px}
.fc-k{font-size:10.5px;letter-spacing:1.3px;color:var(--cyan);font-weight:800;margin-bottom:5px}
.fc-t{font-size:14.5px;font-weight:750;margin-bottom:6px}
.flow-card p{font-size:12.8px;color:var(--muted);margin:0}
pre.tree{margin:14px 0 2px;background:#081321;border:1px solid var(--line);border-radius:11px;padding:14px 16px;color:#bfe9ff;font:12.8px/1.65 Consolas,"Cascadia Mono",monospace;overflow-x:auto}
.formula-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:11px}
.formula-card{background:#0a1728;border:1px solid var(--line);border-radius:11px;padding:13px 14px}
.formula-k{font-size:11px;font-weight:800;letter-spacing:1.2px;text-transform:uppercase;color:var(--amber);margin-bottom:7px}
.formula-eq{display:block;white-space:normal;background:#07121f;border-color:rgba(255,184,77,.16);color:#ffe0ad;padding:7px 9px;line-height:1.5;font-size:12px;margin-bottom:8px}
.formula-card p{font-size:12.3px;color:var(--muted);margin:0}
.note-line{font-size:12.8px;color:var(--muted)!important;margin:12px 0 0!important}
.sec-head{margin:34px 0 14px;scroll-margin-top:78px}
.kicker{font-size:10.5px;font-weight:800;letter-spacing:1.9px;color:var(--cyan);margin-bottom:5px}
.sec-head h2{font-size:25px;letter-spacing:-.3px;margin:0 0 6px}
.sec-head p{color:var(--muted);margin:0;max-width:1050px;font-size:13.6px}
.table-panel{padding-bottom:14px}
.table-wrap{overflow-x:auto;border:1px solid var(--line);border-radius:10px;background:#081321}
.data-table{width:100%;border-collapse:collapse;font-size:12.8px}
.data-table th{position:sticky;top:0;text-align:left;padding:10px 12px;background:#0d1d31;color:#9db3ce;font-size:10.8px;letter-spacing:.8px;text-transform:uppercase;font-weight:800;border-bottom:1px solid var(--line2);white-space:nowrap}
.data-table td{padding:8px 12px;border-bottom:1px solid rgba(28,46,71,.72);vertical-align:top;color:#c7d7ea}
.data-table tr:last-child td{border-bottom:none}
.data-table tr:hover td{background:rgba(47,212,255,.035)}
.data-table td code{white-space:nowrap}
.addr{font-family:Consolas,"Cascadia Mono",monospace;font-weight:700;color:#8fe7ff;font-size:12px;white-space:nowrap}
.pill{display:inline-block;font-size:10.5px;font-weight:750;padding:2px 7px;border-radius:99px;white-space:nowrap;border:1px solid rgba(141,162,189,.25);color:#b7c8de;background:rgba(141,162,189,.07)}
.kind-safety{color:#ff9ca7;border-color:rgba(255,97,112,.3);background:rgba(255,97,112,.08)}
.kind-production{color:#7df0c4;border-color:rgba(53,224,161,.3);background:rgba(53,224,161,.08)}
.kind-stop-cause{color:#ffd089;border-color:rgba(255,184,77,.3);background:rgba(255,184,77,.08)}
.kind-planned-stop{color:#c7b3ff;border-color:rgba(169,139,255,.3);background:rgba(169,139,255,.08)}
.kind-session{color:#8fe7ff;border-color:rgba(47,212,255,.3);background:rgba(47,212,255,.08)}
.kind-inst{font-family:Consolas,monospace;color:#8fe7ff;border-color:rgba(47,212,255,.25);background:rgba(47,212,255,.07);border-radius:5px}
.type{font-family:Consolas,monospace;font-size:11.5px;font-weight:700;padding:1px 6px;border-radius:4px;display:inline-block}
.t-real{color:#8fe7ff;background:rgba(47,212,255,.09)}
.t-dint{color:#7df0c4;background:rgba(53,224,161,.09)}
.t-int{color:#ffd089;background:rgba(255,184,77,.09)}
.t-bool{color:#c7b3ff;background:rgba(169,139,255,.09)}
.access{font-size:11px;font-weight:700;white-space:nowrap}
.a-hmi-rw{color:#ffd089}
.a-r{color:#7df0c4}
.start{font-family:Consolas,monospace;color:#a9bdd6;font-size:12px}
.db-table td{padding:6px 11px;font-size:12.3px}
.reason-code{display:inline-flex;width:23px;height:23px;border-radius:6px;align-items:center;justify-content:center;font-family:Consolas,monospace;font-weight:800;font-size:12px;background:#10243a;color:#8fe7ff;border:1px solid var(--line2)}
.reason-code.rc-0{color:#8da2bd}.reason-code.rc-1{color:#ff9ca7;border-color:rgba(255,97,112,.4)}.reason-code.rc-2{color:#ffc27a;border-color:rgba(255,138,61,.4)}.reason-code.rc-3{color:#ffd089;border-color:rgba(255,184,77,.4)}.reason-code.rc-4{color:#a9e6ff;border-color:rgba(47,212,255,.4)}.reason-code.rc-5{color:#c7b3ff;border-color:rgba(169,139,255,.4)}.reason-code.rc-6{color:#9fb7d4}
.twocol,.two-col{display:grid;grid-template-columns:1fr 1fr;gap:16px;align-items:start}
.two-col .panel{margin-bottom:16px}
.table-note{font-size:12.4px;color:var(--muted)!important;margin:11px 2px 0!important}
.callout-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:14px}
.callout{background:#0a1728;border:1px solid var(--line);border-radius:11px;padding:12px 14px;margin-top:12px}
.callout-grid .callout{margin-top:0}
.co-k{font-size:10.5px;letter-spacing:1.4px;font-weight:800;color:var(--cyan);margin-bottom:5px}
.co-v{font-size:13px;color:#c7d7ea}
.legend-grid{display:grid;grid-template-columns:1fr 1fr;gap:9px 18px;font-size:13px;color:#b9cbe2}
.warning{margin-top:14px;background:rgba(255,184,77,.07);border:1px solid rgba(255,184,77,.28);border-left:4px solid var(--amber);border-radius:11px;padding:12px 15px;color:#ffe1b3;font-size:13px}
.disclaimer{margin-top:16px;background:rgba(255,97,112,.06);border:1px solid rgba(255,97,112,.25);border-left:4px solid var(--red);border-radius:11px;padding:13px 16px;color:#ffc9cf;font-size:12.8px}
.net{background:linear-gradient(180deg,rgba(16,31,51,.94),rgba(11,23,39,.94));border:1px solid var(--line);border-radius:14px;margin:12px 0 16px;overflow:hidden;scroll-margin-top:78px;box-shadow:0 10px 28px rgba(0,0,0,.16)}
.net.hidden{display:none}
.net-head{display:flex;align-items:center;flex-wrap:wrap;gap:9px 12px;padding:11px 16px;border-bottom:1px solid var(--line);background:linear-gradient(90deg,rgba(47,212,255,.07),rgba(47,212,255,0) 55%)}
.net-no{font-family:Consolas,monospace;font-weight:800;font-size:11.5px;color:#061321;background:linear-gradient(135deg,#2fd4ff,#71e6ff);padding:4px 8px;border-radius:6px;letter-spacing:.4px;white-space:nowrap}
.net-title{margin:0;font-size:15.5px;letter-spacing:.1px;font-weight:750;color:#e8f2fd}
.net-sub{font-size:11.6px;color:var(--muted);margin-left:auto;font-family:Consolas,"Cascadia Mono",monospace;text-align:right}
.net-sub code{font-size:11.6px}
pre.ladder{margin:0;padding:16px 18px;background:#07111e;color:#d5efff;font:13px/1.5 Consolas,"Cascadia Mono","SFMono-Regular",Menlo,monospace;overflow-x:auto;tab-size:4;border-bottom:1px solid rgba(28,46,71,.65)}
.net-foot{padding:12px 16px 14px}
.net-foot p{margin:0 0 10px;color:#a9bdd6;font-size:13.2px}
pre.eq{margin:0;padding:9px 12px;background:#081321;border:1px solid rgba(53,224,161,.16);border-left:3px solid rgba(53,224,161,.65);border-radius:8px;color:#a6f5d5;font:12px/1.55 Consolas,"Cascadia Mono",monospace;overflow-x:auto;white-space:pre-wrap}
.sec-block{scroll-margin-top:70px}
.empty-filter{text-align:center;color:var(--muted);padding:28px;border:1px dashed var(--line2);border-radius:12px;margin:12px 0 20px}
ol.steps{margin:0;padding-left:22px;display:flex;flex-direction:column;gap:10px}
ol.steps li{color:#b9cbe2;padding-left:4px}
ol.steps li b{color:#e4f0fd}
ul.notes{margin:0;padding-left:20px;display:flex;flex-direction:column;gap:9px;color:#b9cbe2;font-size:13.3px}
.test-id{font-family:Consolas,monospace;font-weight:800;color:var(--amber);font-size:12px}
.foot{margin-top:30px;padding-top:16px;border-top:1px solid var(--line);color:var(--dim);font-size:12px;text-align:center}
@media (max-width:1180px){
  .shell{grid-template-columns:1fr}
  .sidebar{display:none}
  .main{padding:22px 22px 50px}
  .meta-grid{grid-template-columns:1fr 1fr}
  .flow{grid-template-columns:1fr 1fr}
  .formula-grid{grid-template-columns:1fr 1fr}
}
@media (max-width:760px){
  .topbar{padding:10px 14px}
  .brand-sub{display:none}
  .brand-title{font-size:14.5px;white-space:normal}
  .main{padding:16px 12px 40px}
  .hero h1{font-size:29px}
  .meta-grid,.flow,.formula-grid,.two-col,.callout-grid,.legend-grid{grid-template-columns:1fr}
  .net-sub{margin-left:0;text-align:left;width:100%}
  .sec-head h2{font-size:21px}
  pre.ladder{font-size:12px;padding:13px}
}
@media print{
  body{background:#fff;color:#111}
  .topbar,.sidebar,.btn,.side-search{display:none!important}
  .shell{display:block}
  .main{padding:0}
  .panel,.net,.callout,.flow-card,.formula-card,.meta-tile,.warning,.disclaimer,.callout{background:#fff!important;color:#111!important;border-color:#bbb!important;box-shadow:none!important;break-inside:avoid}
  .net{break-inside:avoid}
  pre.ladder,pre.eq,pre.tree,.table-wrap{background:#f6f8fb!important;color:#111!important;border-color:#bbb!important}
  .net-foot p,.panel p,.sec-head p,.data-table td,.co-v,ul.notes li,ol.steps li{color:#222!important}
  .net-title,.sec-head h2,.hero h1,.panel-head h2{color:#111!important}
  .hero h1 span{color:#0a6b8a!important;-webkit-text-fill-color:#0a6b8a}
  .net-no{background:#0a6b8a!important;color:#fff!important}
  .chip,.pill,.type,.access{color:#111!important;border-color:#aaa!important;background:#f2f4f7!important}
  code{color:#0b4f6c!important;background:#eef4f8!important;border-color:#c9d8e4!important}
  .data-table th{background:#e9eef4!important;color:#222!important}
  a{color:#0b4f6c!important}
}`;

const LADDER_JS = `(function(){
  var input = document.getElementById('netSearch');
  var count = document.getElementById('netCount');
  var empty = document.getElementById('emptyFilter');
  var cards = Array.prototype.slice.call(document.querySelectorAll('.net'));
  var secBlocks = Array.prototype.slice.call(document.querySelectorAll('.sec-block'));
  var navNets = Array.prototype.slice.call(document.querySelectorAll('.nav-net'));
  var navGroups = Array.prototype.slice.call(document.querySelectorAll('.nav-group'));

  // Filter networks
  if (input) {
    input.addEventListener('input', function () {
      var q = input.value.trim().toLowerCase();
      var shown = 0;
      cards.forEach(function (c) {
        var hit = !q || (c.getAttribute('data-search') || '').indexOf(q) !== -1;
        c.classList.toggle('hidden', !hit);
        if (hit) shown++;
      });
      secBlocks.forEach(function (b) {
        var any = b.querySelector('.net:not(.hidden)');
        b.style.display = any ? '' : 'none';
      });
      count.textContent = shown + (shown === 1 ? ' network' : ' networks');
      empty.hidden = shown !== 0;
      navNets.forEach(function (a) {
        var id = a.getAttribute('data-net');
        var card = document.getElementById('net-' + id);
        a.classList.toggle('hidden', !!(q && card && card.classList.contains('hidden')));
      });
      navGroups.forEach(function (g) {
        var visible = g.querySelector('.nav-net:not(.hidden), .nav-sec');
        g.classList.toggle('hidden', !visible);
      });
    });
  }

  // Print
  var printBtn = document.getElementById('printBtn');
  if (printBtn) printBtn.addEventListener('click', function(){ window.print(); });

  // Scrollspy for sidebar links
  var links = Array.prototype.slice.call(document.querySelectorAll('.side-nav a'));
  var targets = links.map(function(a){ return document.querySelector(a.getAttribute('href')); }).filter(Boolean);
  function setActive(id) {
    links.forEach(function(a){ a.classList.toggle('active', a.getAttribute('href') === '#' + id); });
  }
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function(entries){
      var vis = entries.filter(function(e){ return e.isIntersecting; }).sort(function(a,b){ return a.boundingClientRect.top - b.boundingClientRect.top; });
      if (vis.length) setActive(vis[0].target.id);
    }, { rootMargin: '-72px 0px -70% 0px', threshold: 0 });
    targets.forEach(function(t){ io.observe(t); });
  }
})();`;

// ---------------------------------------------------------------------------
// Write outputs
// ---------------------------------------------------------------------------
function main() {
  validate();
  fs.mkdirSync(DOCS, { recursive: true });
  const mdPath = path.join(DOCS, 'OEE_LADDER.md');
  const htmlPath = path.join(DOCS, 'ladder.html');
  const md = buildMarkdown();
  const html = buildHtml();
  fs.writeFileSync(mdPath, md, 'utf8');
  fs.writeFileSync(htmlPath, html, 'utf8');
  console.log(`Wrote ${path.relative(ROOT, mdPath)} (${md.split('\n').length} lines, ${Buffer.byteLength(md)} bytes)`);
  console.log(`Wrote ${path.relative(ROOT, htmlPath)} (${html.split('\n').length} lines, ${Buffer.byteLength(html)} bytes)`);

  // Reference CSV files for HMI / S7comm integrators (documentation only, not TIA import files).
  // CSV files are kept ASCII-only so Excel / HMI import tools on any locale read them cleanly.
  const csvCell = (v) => {
    const ascii = String(v)
      .replace(/[\u2013\u2014]/g, '-')
      .replace(/\u2192/g, '->')
      .replace(/\u00d7/g, 'x')
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/[\u201c\u201d]/g, '"')
      .replace(/[^\x20-\x7e]/g, '');
    return `"${ascii.replace(/"/g, '""')}"`;
  };
  const plcDir = path.join(ROOT, 'plc');
  const dbCsv = ['S7Address,Offset,Name,Type,Access,StartValue,Description'];
  for (const d of P.DB_LAYOUT) {
    const [b, bit] = d.offset.split('.');
    let addr = `DB1.DBX${d.offset}`;
    if (d.type === 'REAL' || d.type === 'DINT') addr = `DB1.DBD${b}`;
    else if (d.type === 'INT') addr = `DB1.DBW${b}`;
    dbCsv.push([addr, d.offset, d.name, d.type, d.access, d.start, d.purpose].map(csvCell).join(','));
  }
  fs.writeFileSync(path.join(plcDir, 'OEE_Data_Tags.csv'), dbCsv.join('\n') + '\n', 'utf8');
  const ioCsv = ['Address,Symbol,Direction,Type,Field device,Description'];
  for (const i of P.INPUTS) ioCsv.push([i.address, i.symbol, 'Input', 'BOOL', i.field, i.role].map(csvCell).join(','));
  for (const o of P.OUTPUTS) ioCsv.push([o.address, o.symbol, 'Output', 'BOOL', 'Optional lamp', o.role].map(csvCell).join(','));
  for (const m of P.MEMORY) ioCsv.push([m.address, m.symbol, 'Memory', 'BOOL', '—', m.role].map(csvCell).join(','));
  fs.writeFileSync(path.join(plcDir, 'IO_List.csv'), ioCsv.join('\n') + '\n', 'utf8');
  console.log(`Wrote plc/OEE_Data_Tags.csv (${dbCsv.length - 1} rows) and plc/IO_List.csv (${ioCsv.length - 1} rows)`);
}

if (require.main === module) main();

module.exports = { buildMarkdown, buildHtml, validate };
