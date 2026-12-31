'use strict';
/*
 * IMM-01 -> IMM-15 Injection Molding Machine Overview
 * Static GitHub Pages dashboard: live values are simulated in the browser using
 * the same fleet profile as the Node demo (IMM-06 Idle, IMM-09 & IMM-14 Stalled,
 * remaining machines producing). Data-entry edits are saved in localStorage.
 */

// ---------- formatting helpers ----------
const fmt = (v, d = 1) => (v === null || v === undefined || !isFinite(Number(v))) ? '--' : Number(v).toFixed(d);
const int = (v) => (v === null || v === undefined || !isFinite(Number(v))) ? '--' : Math.round(Number(v)).toLocaleString('en-US');
const hms = (ms) => {
  const s = Math.floor((ms || 0) / 1000);
  return [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60].map(x => String(x).padStart(2, '0')).join(':');
};
const hmsShort = (ms) => {
  const s = Math.floor((ms || 0) / 1000);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  return h ? `${h}h ${m}m` : `${m}m`;
};
const fmtBd = (min) => {
  if (!min || min <= 0) return '0m';
  const h = Math.floor(min / 60), m = min % 60;
  return (h ? h + 'h ' : '') + m + 'm';
};
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const el = (id) => document.getElementById(id);
const setText = (id, v) => { const n = el(id); if (n) n.textContent = v; };
const setHTML = (id, v) => { const n = el(id); if (n) n.innerHTML = v; };
function setBar(id, v) { const n = el(id); if (n) n.style.width = Math.max(0, Math.min(100, v)).toFixed(1) + '%'; }
function num(v, fallback = 0) { const n = Number(v); return Number.isFinite(n) ? n : fallback; }

// ---------- machine master data (12 Ethernet + 15 PLC pulse = 27 machines) ----------
// stopFrac: share of the production day lost to planned/unplanned stops (running machines)
// runShare: share of the day a non-running machine has actually produced

// 12 Ethernet machines (Modbus TCP, 192.168.0.151 -> .162)
const ETH_MACHINES = [
  { id: 'IMM-208T-PC-C1', source: 'eth', ip: '192.168.0.151', mold: 'LED Bulb Housing 9W',      ct: 19.96, cavity: 1, perf: 0.94, stopFrac: 0.07, runShare: 0.55, reject: 14, running: true },
  { id: 'IMM-208T-PC-C2', source: 'eth', ip: '192.168.0.152', mold: 'Round Batten Holder B22',   ct: 36.40, cavity: 2, perf: 0.95, stopFrac: 0.06, runShare: 0.55, reject: 22, running: true },
  { id: 'IMM-208T-PC-C3', source: 'eth', ip: '192.168.0.153', mold: 'Pendent Holder Body',       ct: 30.35, cavity: 4, perf: 0.93, stopFrac: 0.08, runShare: 0.55, reject: 38, running: true },
  { id: 'IMM-208T-PC-C4', source: 'eth', ip: '192.168.0.154', mold: 'Ceiling Rose Base',         ct: 88.84, cavity: 2, perf: 0.90, stopFrac: 0.45, runShare: 0.45, reject: 6,  running: false },
  { id: 'IMM-208T-PC-C5', source: 'eth', ip: '192.168.0.155', mold: '2-Gang Switch Frame',       ct: 48.88, cavity: 2, perf: 0.92, stopFrac: 0.09, runShare: 0.55, reject: 24, running: true },
  { id: 'IMM-258T-PC-C6', source: 'eth', ip: '192.168.0.156', mold: 'Distribution Board Door',   ct: 74.67, cavity: 2, perf: 0.89, stopFrac: 0.50, runShare: 0.40, reject: 8,  running: false },
  { id: 'IMM-258T-PC-C7', source: 'eth', ip: '192.168.0.157', mold: 'Junction Box Lid',          ct: 30.87, cavity: 2, perf: 0.91, stopFrac: 0.48, runShare: 0.48, reject: 10, running: false },
  { id: 'IMM-258T-PC-C8', source: 'eth', ip: '192.168.0.158', mold: 'Modular Switch Rocker',     ct: 46.18, cavity: 2, perf: 0.94, stopFrac: 0.07, runShare: 0.55, reject: 20, running: true },
  { id: 'IMM-258T-PC-C9', source: 'eth', ip: '192.168.0.159', mold: 'Fan Regulator Knob',        ct: 37.21, cavity: 2, perf: 0.93, stopFrac: 0.08, runShare: 0.55, reject: 26, running: true },
  { id: 'IMM-128T-PC-B1', source: 'eth', ip: '192.168.0.160', mold: 'Plug Top Cover',            ct: 31.42, cavity: 2, perf: 0.95, stopFrac: 0.06, runShare: 0.55, reject: 80, running: true },
  { id: 'IMM-358T-PC-A1', source: 'eth', ip: '192.168.0.161', mold: 'MCB Enclosure Cover',       ct: 28.03, cavity: 2, perf: 0.94, stopFrac: 0.07, runShare: 0.55, reject: 18, running: true },
  { id: 'IMM-358T-PC-A2', source: 'eth', ip: '192.168.0.162', mold: 'Cable Gland Nut',           ct: 62.42, cavity: 2, perf: 0.92, stopFrac: 0.09, runShare: 0.55, reject: 16, running: true },
];

// 15 PLC pulse machines (IMM-01 -> IMM-15): 1 pulse = 1 completed part.
// Wired to the 20-channel LOT_IMM_ISP ladder (Delta DVP-10SX): channels CH01 -> CH15,
// inputs X0 -> X7, X10 -> X16; total counters D240, D242 ... D268 (32-bit).
const PLC_INPUTS = ['X0', 'X1', 'X2', 'X3', 'X4', 'X5', 'X6', 'X7', 'X10', 'X11', 'X12', 'X13', 'X14', 'X15', 'X16'];
const PLC_BASE = [
  { mold: 'Round Batten Holder B22', ct: 24.5, cavity: 4, perf: 0.93, stopFrac: 0.08, runShare: 0.55, reject: 36, running: true },
  { mold: 'Pendant Holder Body',     ct: 28.0, cavity: 2, perf: 0.95, stopFrac: 0.06, runShare: 0.55, reject: 18, running: true },
  { mold: 'Ceiling Rose Cover',      ct: 22.0, cavity: 4, perf: 0.91, stopFrac: 0.11, runShare: 0.55, reject: 44, running: true },
  { mold: '2-Gang Switch Frame',     ct: 31.5, cavity: 2, perf: 0.96, stopFrac: 0.05, runShare: 0.55, reject: 12, running: true },
  { mold: '3-Pin Socket Housing',    ct: 34.0, cavity: 2, perf: 0.90, stopFrac: 0.12, runShare: 0.55, reject: 28, running: true },
  { mold: 'LED Bulb Diffuser 9W',    ct: 19.8, cavity: 4, perf: 0.94, stopFrac: 0.30, runShare: 0.45, reject: 15, running: false },
  { mold: 'Tube Light End Cap',      ct: 21.0, cavity: 4, perf: 0.92, stopFrac: 0.09, runShare: 0.55, reject: 30, running: true },
  { mold: 'MCB Enclosure Cover',     ct: 26.5, cavity: 2, perf: 0.94, stopFrac: 0.07, runShare: 0.55, reject: 20, running: true },
  { mold: 'Distribution Board Door', ct: 42.0, cavity: 1, perf: 0.90, stopFrac: 0.50, runShare: 0.40, reject: 8,  running: false },
  { mold: 'Cable Gland Nut',         ct: 18.5, cavity: 6, perf: 0.95, stopFrac: 0.06, runShare: 0.55, reject: 40, running: true },
  { mold: 'Fan Regulator Knob',      ct: 20.5, cavity: 6, perf: 0.92, stopFrac: 0.10, runShare: 0.55, reject: 52, running: true },
  { mold: 'Bell Push Button',        ct: 23.0, cavity: 4, perf: 0.94, stopFrac: 0.08, runShare: 0.55, reject: 26, running: true },
  { mold: 'Plug Top Cover',          ct: 27.5, cavity: 2, perf: 0.91, stopFrac: 0.11, runShare: 0.55, reject: 32, running: true },
  { mold: 'Junction Box Lid',        ct: 38.0, cavity: 1, perf: 0.89, stopFrac: 0.55, runShare: 0.38, reject: 10, running: false },
  { mold: 'Modular Switch Rocker',   ct: 21.5, cavity: 4, perf: 0.96, stopFrac: 0.05, runShare: 0.55, reject: 24, running: true },
];
const PLC_MACHINES = PLC_BASE.map((m, i) => ({
  id: 'IMM-' + String(i + 1).padStart(2, '0'),
  source: 'plc',
  mold: m.mold, ct: m.ct, cavity: m.cavity, perf: m.perf, stopFrac: m.stopFrac, runShare: m.runShare, reject: m.reject, running: m.running,
  plc: {
    channel: 'CH' + String(i + 1).padStart(2, '0'),
    input: PLC_INPUTS[i],
    totalReg: 'D' + (240 + 2 * i),
    m0Reg: 'D' + (280 + 2 * i),
    m1Reg: 'D' + (320 + 2 * i),
    arc0Reg: 'D' + (400 + 2 * i),
    arc1Reg: 'D' + (440 + 2 * i),
  },
}));

const MACHINES = [...ETH_MACHINES, ...PLC_MACHINES];

function machineTitle(def) {
  if (def.source === 'eth') return 'Ethernet Modbus TCP · ' + def.ip;
  return 'PLC ' + def.plc.channel + ' · input ' + def.plc.input + ' · Total ' + def.plc.totalReg + ' · M0 ' + def.plc.m0Reg + ' · M1 ' + def.plc.m1Reg + ' · ARC0 ' + def.plc.arc0Reg + ' · ARC1 ' + def.plc.arc1Reg + ' · 1 pulse = 1 part';
}

// ---------- editable configuration (localStorage overlay on defaults) ----------
const CFG_KEY = 'imm-dashboard-config-v1';

function defaultConfig() {
  const c = { moldNames: {}, actualCt: {}, runningCt: {}, rejectionByMachine: {}, breakdownRecords: {} };
  MACHINES.forEach(m => {
    c.moldNames[m.id] = m.mold;
    c.actualCt[m.id] = m.cavity;
    c.runningCt[m.id] = m.cavity;
    c.rejectionByMachine[m.id] = m.reject;
    c.breakdownRecords[m.id] = {};
  });
  c.breakdownRecords['IMM-05'] = { 'Load/Unload': 25 };
  c.breakdownRecords['IMM-13'] = { 'Maintenance': 40 };
  c.breakdownRecords['IMM-358T-PC-A1'] = { 'Maintenance': 75 };
  c.breakdownRecords['IMM-208T-PC-C5'] = { 'Load/Unload': 20 };
  return c;
}

function normalizeConfig(raw) {
  const base = defaultConfig();
  if (!raw || typeof raw !== 'object') return base;
  MACHINES.forEach(m => {
    const id = m.id;
    if (Array.isArray(raw.moldNames) || (raw.moldNames && typeof raw.moldNames === 'object' && typeof raw.moldNames[id] === 'string')) {
      base.moldNames[id] = String(raw.moldNames[id] || '').slice(0, 80);
    }
    if (raw.actualCt && Number.isFinite(Number(raw.actualCt[id])) && Number(raw.actualCt[id]) >= 0) base.actualCt[id] = Math.round(Number(raw.actualCt[id]));
    if (raw.runningCt && Number.isFinite(Number(raw.runningCt[id])) && Number(raw.runningCt[id]) >= 0) base.runningCt[id] = Math.round(Number(raw.runningCt[id]));
    if (raw.rejectionByMachine && Number.isFinite(Number(raw.rejectionByMachine[id])) && Number(raw.rejectionByMachine[id]) >= 0) {
      base.rejectionByMachine[id] = Math.round(Number(raw.rejectionByMachine[id]));
    }
    const rec = raw.breakdownRecords && raw.breakdownRecords[id];
    if (rec && typeof rec === 'object') {
      const clean = {};
      ['Load/Unload', 'Maintenance'].forEach(k => {
        const v = Number(rec[k]);
        if (Number.isFinite(v) && v > 0) clean[k] = Math.round(v);
      });
      base.breakdownRecords[id] = clean;
    }
  });
  return base;
}

function loadConfig() {
  try {
    const raw = localStorage.getItem(CFG_KEY);
    if (raw) return normalizeConfig(JSON.parse(raw));
  } catch (e) { /* ignore unavailable storage / bad JSON */ }
  return defaultConfig();
}

let cfg = loadConfig();

function saveConfig() {
  try { localStorage.setItem(CFG_KEY, JSON.stringify(cfg)); } catch (e) { /* ignore */ }
}

function resetConfig() {
  try { localStorage.removeItem(CFG_KEY); } catch (e) { /* ignore */ }
  cfg = defaultConfig();
}

function machineCavity(def) {
  const run = num(cfg.runningCt[def.id], 0);
  const act = num(cfg.actualCt[def.id], 0);
  const v = run > 0 ? run : (act > 0 ? act : def.cavity);
  return Math.max(1, Math.round(v));
}

// ---------- production-day clock + simulator ----------
const SHIFT_START_HOUR = 8; // production day resets at 08:00 local time

function productionElapsedMs(now) {
  const d = new Date(now);
  const start = new Date(d.getFullYear(), d.getMonth(), d.getDate(), SHIFT_START_HOUR, 0, 0, 0);
  if (now < start.getTime()) start.setDate(start.getDate() - 1);
  return Math.max(60000, now - start.getTime());
}

function computeMachine(def, elapsedMs) {
  const rec = cfg.breakdownRecords[def.id] || {};
  const bdMin = Math.max(0, num(rec['Load/Unload'], 0)) + Math.max(0, num(rec['Maintenance'], 0));
  const bdMs = bdMin * 60000;
  const running = !!def.running;

  let runMs, stopMs;
  if (running) {
    stopMs = Math.min(elapsedMs, Math.max(0, elapsedMs * def.stopFrac + bdMs));
    runMs = Math.max(0, elapsedMs - stopMs);
  } else {
    runMs = elapsedMs * def.runShare;
    stopMs = Math.max(0, elapsedMs - runMs) + bdMs;
  }

  const total = runMs + stopMs;
  const availability = total > 0 ? runMs / total : 0;
  const ctSec = def.ct;
  const cavity = machineCavity(def);
  const shots = Math.floor(runMs / 1000 / ctSec);
  const pieces = shots * cavity;
  // Keep rejection realistic: never more than 8% of pieces produced so far.
  const rejectQty = Math.min(Math.max(0, Math.round(num(cfg.rejectionByMachine[def.id], 0))), Math.floor(pieces * 0.08));
  const good = Math.max(0, pieces - rejectQty);
  const quality = pieces > 0 ? good / pieces : 1;
  const performance = def.perf;
  const oee = availability * performance * quality;

  return {
    id: def.id, ok: true, connected: true,
    computed: {
      running, runMs, stopMs, oee, availability, performance, quality,
      ctSec, cavity, shots, pieces, rejectionQty: rejectQty, good,
      breakdownTime: bdMin, moldState: 'LOADED',
    },
  };
}

function hashStr(s) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return h >>> 0;
}
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function dayKey(d) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function buildDailyOee(now, active, goodToday) {
  const out = [];
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  for (let i = 6; i >= 1; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const key = dayKey(d);
    const rnd = mulberry32(hashStr(key));
    out.push({ date: key, oee: 0.74 + rnd() * 0.12, good: Math.round(48000 + rnd() * 20000) });
  }
  const oeeAvg = active.length ? active.reduce((s, m) => s + m.computed.oee, 0) / active.length : 0;
  out.push({ date: dayKey(today), oee: oeeAvg, good: goodToday });
  return out;
}

function buildPayload(now = Date.now()) {
  const elapsedMs = productionElapsedMs(now);
  const machines = MACHINES.map(def => computeMachine(def, elapsedMs));
  const active = machines.filter(m => m.ok && m.computed.running);
  const goodToday = active.reduce((s, m) => s + m.computed.good, 0);
  return {
    savedAt: new Date(now).toISOString(),
    machines,
    totalMachines: MACHINES.length,
    connectedCount: machines.length,
    runningCount: active.length,
    moldNames: cfg.moldNames,
    breakdownRecords: cfg.breakdownRecords,
    actualCt: cfg.actualCt,
    runningCt: cfg.runningCt,
    rejectionByMachine: cfg.rejectionByMachine,
    dailyOee: buildDailyOee(now, active, goodToday),
  };
}

// ---------- charts ----------
const VIVID = ['#b050c7', '#31cb31', '#4164c2', '#f7b733', '#ff7a8a', '#4cc3f7', '#2aad2a', '#9f48b4', '#ff9f43', '#1fa8c9', '#a78bfa', '#e84118'];
const colorArray = n => Array.from({ length: n }, (_, i) => VIVID[i % VIVID.length]);
const chartBaseOptions = (yMax) => {
  const y = { ticks: { color: '#94a6c2', font: { size: 9 }, maxTicksLimit: 4 }, grid: { color: 'rgba(255,255,255,.06)' } };
  if (yMax != null) { y.min = 0; y.max = yMax; }
  else y.beginAtZero = true;
  return {
    responsive: true,
    maintainAspectRatio: false,
    animation: { duration: 350 },
    plugins: { legend: { display: true, labels: { color: '#94a6c2', font: { size: 9 }, boxWidth: 8 } } },
    scales: {
      x: { ticks: { color: '#94a6c2', font: { size: 9 } }, grid: { color: 'rgba(255,255,255,.05)' } },
      y,
    },
  };
};

let oeeTrendChart = null;
function renderOeeTrend(dailyOee) {
  const list = dailyOee || [];
  const labels = list.map(x => (x.date || '').slice(5));
  const oee = list.map(x => x.oee != null ? Math.round(x.oee * 100) : null);
  const ctx = el('oeeTrendChart');
  if (!ctx || typeof Chart === 'undefined') return;
  if (oeeTrendChart) {
    oeeTrendChart.data.labels = labels;
    oeeTrendChart.data.datasets[0].data = oee;
    oeeTrendChart.data.datasets[0].backgroundColor = colorArray(labels.length);
    oeeTrendChart.update('none');
    return;
  }
  const options = chartBaseOptions(100);
  options.plugins.tooltip = { callbacks: { label: c => ' Overall OEE: ' + c.parsed.y + '%' } };
  oeeTrendChart = new Chart(ctx, {
    type: 'bar',
    data: {
      labels,
      datasets: [{ label: 'Overall OEE %', data: oee, backgroundColor: colorArray(labels.length), barPercentage: .55, borderRadius: 4 }],
    },
    options,
  });
}

let prodTrendChart = null;
function renderProdTrend(dailyOee) {
  const list = dailyOee || [];
  const labels = list.map(x => (x.date || '').slice(5));
  const good = list.map(x => x.good != null ? x.good : null);
  const ctx = el('prodTrendChart');
  if (!ctx || typeof Chart === 'undefined') return;
  if (prodTrendChart) {
    prodTrendChart.data.labels = labels;
    prodTrendChart.data.datasets[0].data = good;
    prodTrendChart.data.datasets[0].backgroundColor = colorArray(labels.length);
    prodTrendChart.update('none');
    return;
  }
  const options = chartBaseOptions(null);
  options.plugins.tooltip = { callbacks: { label: c => ' Good Pieces: ' + int(c.parsed.y) } };
  options.scales.y.ticks.callback = v => Intl.NumberFormat('en', { notation: 'compact' }).format(v);
  prodTrendChart = new Chart(ctx, {
    type: 'bar',
    data: {
      labels,
      datasets: [{ label: 'Good Pieces', data: good, backgroundColor: colorArray(labels.length), barPercentage: .55, borderRadius: 4 }],
    },
    options,
  });
}

// ---------- ranking + table ----------
function renderOeeRanking(d) {
  const moldNames = d.moldNames || {};
  const byId = {};
  (d.machines || []).forEach(m => { byId[m.id] = m; });
  const withOee = [];
  const stopped = [];
  MACHINES.forEach(def => {
    const id = def.id;
    const info = byId[id];
    if (!info || !info.ok) return;
    const c = info.computed || {};
    const oee = c.oee == null ? null : Math.round(c.oee * 100);
    const row = { machine: id, oee, mold: moldNames[id] || '' };
    if (oee != null) withOee.push(row);
    if (!c.running) stopped.push(row);
  });
  const best = [...withOee].sort((a, b) => b.oee - a.oee).slice(0, 5);
  const worst = [...withOee].sort((a, b) => a.oee - b.oee).slice(0, 5);
  const item = (r, i, cls, valText) => `<div class="rank-item ${cls}"><span class="rank-idx">${i + 1}</span><span class="rank-name">${esc(r.machine)}${r.mold ? ' &middot; ' + esc(r.mold) : ''}</span><span class="rank-val">${valText != null ? valText : r.oee + '%'}</span></div>`;
  el('bestOeeList').innerHTML = best.length ? best.map((r, i) => item(r, i, '', null)).join('') : '<div class="rank-item"><span class="rank-name">NO RUNNING MACHINES</span></div>';
  el('worstOeeList').innerHTML = worst.length ? worst.map((r, i) => item(r, i, 'worst', null)).join('') : '<div class="rank-item"><span class="rank-name">NO RUNNING MACHINES</span></div>';
  el('stoppedList').innerHTML = stopped.length ? stopped.map((r, i) => item(r, i, 'worst', 'STOP')).join('') : '<div class="rank-item"><span class="rank-name">NO STOPPED MACHINES</span></div>';
}

function sourceCell(def) {
  if (def.source === 'eth') {
    return `<td class="src-cell"><span class="src-badge eth">ETH</span><span class="src-sub">${esc(def.ip || '')}</span></td>`;
  }
  return `<td class="src-cell"><span class="src-badge plc">PLC</span><span class="src-sub">${esc(def.plc.channel)} &middot; ${esc(def.plc.input)}</span></td>`;
}

function renderMachineWiseTable(d) {
  const bd = d.breakdownRecords || {};
  const moldNames = d.moldNames || {};
  const byId = {};
  (d.machines || []).forEach(m => { byId[m.id] = m; });

  const rows = MACHINES.map(def => {
    const m = def.id;
    const mold = moldNames[m] || '';
    const info = byId[m];
    const running = !!(info && info.ok && info.computed && info.computed.running);
    const nameColor = running ? 'var(--green)' : 'var(--red)';
    const moldCell = mold ? `<td>${esc(mold)}</td>` : `<td style="color:var(--muted)">--</td>`;
    const rowBg = running ? 'background:rgba(61,220,151,.08)' : 'background:rgba(255,122,138,.06)';
    const srcCell = sourceCell(def);
    const nameCell = `<td class="mw-name" style="color:${nameColor}" title="${esc(machineTitle(def))}">${esc(m)}</td>`;

    if (info && info.ok) {
      const c = info.computed || {};
      const ct = c.ctSec == null ? '--' : fmt(c.ctSec);
      const cavity = c.cavity == null ? '--' : int(c.cavity);
      const shots = c.shots == null ? '--' : int(c.shots);
      const pieces = c.pieces == null ? '--' : int(c.pieces);
      const run = c.runMs == null ? '--' : hms(c.runMs);
      const stop = c.stopMs == null ? '--' : hms(c.stopMs);
      const oee = c.oee == null ? '--' : Math.round(c.oee * 100) + '%';
      return `<tr style="${rowBg}">${nameCell}${srcCell}${moldCell}<td>${ct}</td><td>${cavity}</td><td>${shots}</td><td>${pieces}</td><td>${run}</td><td>${stop}</td><td>${oee}</td></tr>`;
    }
    const rec = bd[m] || {};
    const total = (rec['Load/Unload'] || 0) + (rec['Maintenance'] || 0);
    return `<tr>${nameCell}${srcCell}${moldCell}<td>--</td><td>--</td><td>--</td><td>--</td><td>--</td><td>${fmtBd(total)}</td><td>--</td></tr>`;
  }).join('');
  el('machineWiseBody').innerHTML = rows;
}

// ---------- main render ----------
function render(d) {
  d = d || {};
  const list = d.machines || [];
  const connected = list.filter(m => m.ok);
  const active = list.filter(m => m.ok && m.computed && m.computed.running);
  const anyLive = connected.length > 0;

  el('liveDot').classList.toggle('off', !anyLive);
  setText('liveText', anyLive ? 'LIVE' : 'OFFLINE');

  // Averages over connected + running machines
  const avg = (fn) => {
    let s = 0, n = 0;
    active.forEach(m => { const v = fn(m.computed || {}); if (v != null && isFinite(v)) { s += v; n++; } });
    return n ? s / n : null;
  };
  const oeep = avg(c => c.oee == null ? null : c.oee * 100);
  const availp = avg(c => c.availability == null ? null : c.availability * 100);
  const perfp = avg(c => c.performance == null ? null : c.performance * 100);
  const qualp = avg(c => c.quality == null ? null : c.quality * 100);

  // Sums over connected + running machines
  let runMs = 0, stopMs = 0, shots = null, pieces = null, reject = 0;
  let haveShots = false, havePieces = false;
  active.forEach(m => {
    const c = m.computed || {};
    runMs += c.runMs || 0;
    stopMs += c.stopMs || 0;
    if (c.shots != null && isFinite(c.shots)) { haveShots = true; shots = (shots || 0) + c.shots; }
    if (c.pieces != null && isFinite(c.pieces)) { havePieces = true; pieces = (pieces || 0) + c.pieces; }
    const r = c.rejectionQty; if (r != null && isFinite(r)) reject += r;
  });
  if (!haveShots) shots = null;
  if (!havePieces) pieces = null;

  // Machine status
  const total = d.totalMachines != null ? d.totalMachines : list.length;
  setText('machineTotal', total);
  setText('machineRunning', active.length);
  setText('machineStopped', total - active.length);

  // KPI cards
  setHTML('oeeVal', oeep == null ? '--%' : oeep.toFixed(1) + '%');
  setBar('oeeBar', oeep == null ? 0 : oeep);
  setHTML('availVal', availp == null ? '--%' : availp.toFixed(1) + '%');
  setBar('availBar', availp == null ? 0 : availp);
  setHTML('perfVal', perfp == null ? '--%' : perfp.toFixed(1) + '%');
  setBar('perfBar', perfp == null ? 0 : perfp);
  setHTML('qualityVal', qualp == null ? '--%' : qualp.toFixed(1) + '%');
  setBar('qualityBar', qualp == null ? 0 : qualp);
  setText('runTimeVal', hmsShort(runMs));
  setText('downTimeVal', hmsShort(stopMs));

  // Production summary
  const good = pieces != null ? Math.max(0, pieces - reject) : null;
  setText('prodShots', shots == null ? '--' : int(shots));
  setText('prodPieces', pieces == null ? '--' : int(pieces));
  setText('prodGood', good == null ? '--' : int(good));
  setText('prodReject', int(reject));

  // Breakdown total across all machines
  let bdTotal = 0;
  Object.keys(d.breakdownRecords || {}).forEach(id => {
    const rec = d.breakdownRecords[id] || {};
    bdTotal += (Number(rec['Load/Unload']) || 0) + (Number(rec['Maintenance']) || 0);
  });
  setText('breakdownVal', fmtBd(bdTotal));

  // Charts + ranking + table
  renderOeeTrend(d.dailyOee);
  renderProdTrend(d.dailyOee);
  renderOeeRanking(d);
  renderMachineWiseTable(d);
}

// ---------- data entry (saved in this browser) ----------
let entryMode = 'mold';
let bdType = '';

const toastTimer = { id: null };
function toast(msg) {
  const t = el('toast');
  if (!t) return;
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer.id);
  toastTimer.id = setTimeout(() => t.classList.remove('show'), 2600);
}

function applyConfigChange(body) {
  if (body.machine) {
    const id = body.machine;
    if (typeof body.moldName === 'string') cfg.moldNames[id] = body.moldName.trim().slice(0, 80);
    if (Number.isFinite(body.actualCt) && body.actualCt >= 0) cfg.actualCt[id] = Math.round(body.actualCt);
    if (Number.isFinite(body.runningCt) && body.runningCt >= 0) cfg.runningCt[id] = Math.round(body.runningCt);
    if (Number.isFinite(body.rejection) && body.rejection >= 0) cfg.rejectionByMachine[id] = Math.round(body.rejection);
  }
  if (body.bdMachine && body.bdType) {
    const rec = cfg.breakdownRecords[body.bdMachine] || (cfg.breakdownRecords[body.bdMachine] = {});
    const add = Math.max(0, Math.round(Number(body.bdMinutes) || 0));
    if (add > 0) rec[body.bdType] = (Number(rec[body.bdType]) || 0) + add;
  }
  saveConfig();
  render(buildPayload());
}

function renderMachineList() {
  const grid = el('machineList');
  if (!grid) return;
  grid.innerHTML = MACHINES.map(m => {
    const running = !!m.running;
    const mold = (cfg.moldNames || {})[m.id] || '';
    const isEth = m.source === 'eth';
    const sub = (isEth ? m.ip : m.plc.channel + ' · ' + m.plc.input) + (mold ? ' · ' + mold : '');
    return `<div class="machine-item" data-machine="${esc(m.id)}" role="button" tabindex="0" title="${esc(machineTitle(m))}">
      <span class="mi-top"><span class="src-badge ${isEth ? 'eth' : 'plc'}">${isEth ? 'ETH' : 'PLC'}</span><span class="mi-name">${esc(m.id)}</span></span>
      <span class="mi-state${running ? '' : ' stop'}"><i></i>${running ? 'RUNNING' : 'STOPPED'}</span>
      <span class="mi-mold">${esc(sub)}</span>
    </div>`;
  }).join('');
  grid.querySelectorAll('.machine-item').forEach(item => {
    const go = () => {
      const machine = item.dataset.machine;
      if (entryMode === 'bd') openBdTimeEntry(machine);
      else if (entryMode === 'rejection') openRejectionEntry(machine);
      else openMoldEntry(machine);
    };
    item.addEventListener('click', go);
    item.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); }
    });
  });
}

function showModalView(viewId) {
  ['machineListView', 'moldEntryView', 'rejectionEntryView', 'bdTimeView'].forEach(id => {
    const n = el(id);
    if (n) n.style.display = id === viewId ? 'block' : 'none';
  });
}

function openMachineModal(mode, type) {
  entryMode = mode || 'mold';
  bdType = type || '';
  el('machineModal').style.display = 'flex';
  renderMachineList();
  showModalView('machineListView');
}

function openMoldEntry(machine) {
  showModalView('moldEntryView');
  el('selectedMachineName').textContent = machine;
  const mn = cfg.moldNames || {};
  const ac = cfg.actualCt || {};
  const rc = cfg.runningCt || {};
  el('moldNameInput').value = mn[machine] || '';
  el('moldActualCtInput').value = ac[machine] != null ? ac[machine] : '';
  el('moldRunningCtInput').value = rc[machine] != null ? rc[machine] : '';
  setTimeout(() => el('moldNameInput').focus(), 0);
}

function openRejectionEntry(machine) {
  showModalView('rejectionEntryView');
  el('rejectionSelectedMachineName').textContent = machine;
  const rb = cfg.rejectionByMachine || {};
  el('rejectionQtyInput').value = rb[machine] != null ? rb[machine] : '';
  setTimeout(() => el('rejectionQtyInput').focus(), 0);
}

function openBdTimeEntry(machine) {
  showModalView('bdTimeView');
  el('bdSelectedMachineName').textContent = machine;
  el('bdTypeLabel').textContent = bdType;
  el('bdHourInput').value = '';
  el('bdMinInput').value = '';
  setTimeout(() => el('bdHourInput').focus(), 0);
}

function closeMachineModal() { el('machineModal').style.display = 'none'; }

function readOptionalInt(inputEl) {
  const raw = String(inputEl.value == null ? '' : inputEl.value).trim();
  if (raw === '') return null;
  const v = Number(raw);
  if (!Number.isFinite(v) || v < 0) return NaN;
  return Math.round(v);
}

// Event wiring
el('modalClose').addEventListener('click', closeMachineModal);
el('machineModal').addEventListener('click', (e) => { if (e.target === el('machineModal')) closeMachineModal(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && el('machineModal').style.display !== 'none') closeMachineModal(); });

function wireCardOpen(cardId, mode) {
  const card = el(cardId);
  if (!card) return;
  card.addEventListener('click', () => openMachineModal(mode));
  card.addEventListener('keydown', (e) => {
    if (e.target === card && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openMachineModal(mode); }
  });
}
wireCardOpen('moldLoadUnloadCard', 'mold');
wireCardOpen('rejectionEntryCard', 'rejection');

el('bdLoadUnloadBtn').addEventListener('click', (e) => { e.stopPropagation(); openMachineModal('bd', 'Load/Unload'); });
el('bdMaintenanceBtn').addEventListener('click', (e) => { e.stopPropagation(); openMachineModal('bd', 'Maintenance'); });

el('moldNameSaveBtn').addEventListener('click', () => {
  const machine = el('selectedMachineName').textContent;
  if (!machine || machine === '--') return;
  const actual = readOptionalInt(el('moldActualCtInput'));
  const running = readOptionalInt(el('moldRunningCtInput'));
  if ((actual != null && Number.isNaN(actual)) || (running != null && Number.isNaN(running))) {
    toast('Cavity must be a non-negative whole number');
    return;
  }
  const body = { machine, moldName: el('moldNameInput').value };
  if (actual != null) body.actualCt = actual;
  if (running != null) body.runningCt = running;
  applyConfigChange(body);
  closeMachineModal();
  toast('Mold details saved in this browser');
});

el('rejectionSaveBtn').addEventListener('click', () => {
  const machine = el('rejectionSelectedMachineName').textContent;
  if (!machine || machine === '--') return;
  const raw = String(el('rejectionQtyInput').value).trim();
  const v = Number(raw);
  if (raw === '' || !Number.isFinite(v) || v < 0) {
    toast('Enter a valid rejection quantity');
    return;
  }
  applyConfigChange({ machine, rejection: Math.round(v) });
  closeMachineModal();
  toast('Rejection quantity saved in this browser');
});

el('bdTimeSaveBtn').addEventListener('click', () => {
  const machine = el('bdSelectedMachineName').textContent;
  if (!machine || machine === '--') return;
  const h = Number(el('bdHourInput').value) || 0;
  const m = Number(el('bdMinInput').value) || 0;
  if (h < 0 || m < 0) { toast('Enter a positive breakdown time'); return; }
  const minutes = Math.round(h * 60 + m);
  if (minutes <= 0) { toast('Enter breakdown hours or minutes'); return; }
  applyConfigChange({ bdMachine: machine, bdType, bdMinutes: minutes });
  closeMachineModal();
  toast(bdType + ' ' + fmtBd(minutes) + ' added for ' + machine);
});

el('resetBtn').addEventListener('click', () => {
  if (!window.confirm('Reset all mold, cavity, rejection and breakdown entries to demo defaults?')) return;
  resetConfig();
  render(buildPayload());
  toast('Demo data reset');
});

// ---------- clock (Bangladesh Standard Time, UTC+6) ----------
function tickClock() {
  const n = new Date();
  const d = n.toLocaleDateString('en-GB', { timeZone: 'Asia/Dhaka', day: '2-digit', month: 'short', year: 'numeric' });
  const t = n.toLocaleTimeString('en-US', { timeZone: 'Asia/Dhaka', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true });
  setText('clock', d + ' ' + t);
}

// ---------- Fullscreen slideshow (presentation mode) ----------
let slideshowActive = false;

function isFullscreen() {
  return !!(document.fullscreenElement || document.webkitFullscreenElement);
}
function updateSlideshowBtn() {
  const b = el('slideshowBtn');
  if (b) b.classList.toggle('active', slideshowActive);
}
function enterFullscreen() {
  const root = document.documentElement;
  if (root.requestFullscreen) root.requestFullscreen().catch(() => {});
  else if (root.webkitRequestFullscreen) root.webkitRequestFullscreen();
}
function exitFullscreen() {
  if (document.exitFullscreen) document.exitFullscreen().catch(() => {});
  else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
}
function startSlideshow() {
  slideshowActive = true;
  updateSlideshowBtn();
  document.body.classList.add('slideshow');
  enterFullscreen();
  window.scrollTo(0, 0);
}
function stopSlideshow() {
  slideshowActive = false;
  updateSlideshowBtn();
  document.body.classList.remove('slideshow');
  if (isFullscreen()) exitFullscreen();
}
el('slideshowBtn').addEventListener('click', () => {
  slideshowActive ? stopSlideshow() : startSlideshow();
});
document.addEventListener('fullscreenchange', () => {
  if (!isFullscreen() && slideshowActive) stopSlideshow();
});
document.addEventListener('webkitfullscreenchange', () => {
  if (!isFullscreen() && slideshowActive) stopSlideshow();
});

// ---------- start ----------
render(buildPayload());
tickClock();
setInterval(tickClock, 1000);
setInterval(() => render(buildPayload()), 1000);
