#!/usr/bin/env node
/**
 * Generates the printable engineering report + baseline CSV/JSON downloads
 * from the single source of truth in src/model.mjs.
 *
 * Run: npm run build
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  COOLING_KW_PER_TR,
  calculate,
  defaultInputs,
  defaultMachines,
  equipmentScheduleCsv,
  machineScheduleCsv,
  budgetCsv,
  electricalLoadCsv,
} from '../src/model.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT, 'public');
const DOWNLOAD_DIR = path.join(PUBLIC_DIR, 'downloads');

const r = calculate();
const { totals: t, cooling: c, air: a, electrical: e, energy: en, budget: b, inputs } = r;
const ch = c.chiller;
const chw = c.chw;
const pumps = chw.pump;
const cond = c.condenser;
const tow = cond.tower;
const cp = cond.pump;
const w = c.water;
const ac = a.compressor;
const dry = a.dryer;
const rec = a.receiver;
const pipe = a.pipe;
const vent = a.ventilation;
const ess = e.essential;
const plant = c.plant;
const typeMap = Object.fromEntries(t.byType.map((x) => [x.code, x]));

const nf = (v, d = 1) => Number(v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const n0 = (v) => nf(v, 0);
const money = (v) => `$${Math.round(Number(v) || 0).toLocaleString('en-US')}`;
const taka = (v) => `৳${Math.round(Number(v) || 0).toLocaleString('en-US')}`;
const lakh = (v) => `৳${(Number(v) / 100000).toFixed(1)} lakh`;
const pct = (part, whole) => `${((part / Math.max(whole, 1e-9)) * 100).toFixed(1)}%`;
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

const pad2 = (n) => String(n).padStart(2, '0');
const dateStr = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' });
const annualLoadFactor = en.loadFactorPct / 100;
const energyCost = en.chillerEnergyCost + en.airEnergyCost;
const utilConnected = c.plant.installedKw + a.plant.installedKw;
const processPct = pct(t.processKw, t.coolingConnectedKw);
const hydraulicPct = pct(t.hydraulicKw, t.coolingConnectedKw);

// Indicative air-cooled alternative (for the selection rationale only).
const airCooledCop = 3.0;
const airCooledChillerKw = c.designCoolingKw / airCooledCop;
const airCooledPlantKw = airCooledChillerKw + chw.pump.designKw;
const airCooledAnnualKwh = airCooledPlantKw * en.annualHours * annualLoadFactor * inputs.cooling.coolingPartLoadFactor;
const savingsKwh = airCooledAnnualKwh - en.chillerPlantAnnualKwh;
const savingsEnergyUsd = savingsKwh * en.tariffUsdPerKwh;
const netSavingsUsd = savingsEnergyUsd - en.waterAnnualCost;

// ---------------------------------------------------------------------------
// Baseline downloads
// ---------------------------------------------------------------------------
fs.mkdirSync(DOWNLOAD_DIR, { recursive: true });
fs.writeFileSync(path.join(DOWNLOAD_DIR, 'IMM-26_machine_schedule.csv'), `\ufeff${machineScheduleCsv(r)}`, 'utf8');
fs.writeFileSync(path.join(DOWNLOAD_DIR, 'IMM-26_equipment_schedule.csv'), `\ufeff${equipmentScheduleCsv(r)}`, 'utf8');
fs.writeFileSync(path.join(DOWNLOAD_DIR, 'IMM-26_budget_bom.csv'), `\ufeff${budgetCsv(r)}`, 'utf8');
fs.writeFileSync(path.join(DOWNLOAD_DIR, 'IMM-26_electrical_load_schedule.csv'), `\ufeff${electricalLoadCsv(r)}`, 'utf8');
fs.writeFileSync(
  path.join(DOWNLOAD_DIR, 'IMM-26_design_scenario.json'),
  JSON.stringify({ generatedAt: new Date().toISOString(), status: r.meta.status, inputs: defaultInputs(), machines: defaultMachines(), result: r }, null, 2),
  'utf8',
);

// ---------------------------------------------------------------------------
// HTML fragments
// ---------------------------------------------------------------------------
const groupRows = t.bySize.map((g) => {
  const types = ['AE', 'SH', 'H'].filter((code) => g.types[code] > 0).map((code) => `${g.types[code]} ${code}`).join(' · ');
  return `<tr>
    <td><strong>${g.sizeT} T</strong></td>
    <td class="num">${g.count}</td>
    <td>${types}</td>
    <td class="num">${nf(g.motorKw, 1)}</td>
    <td class="num">${nf(g.processKw, 1)}</td>
    <td class="num">${nf(g.hydraulicKw, 1)}</td>
    <td class="num"><strong>${nf(g.coolingKw, 1)}</strong></td>
    <td class="num">${nf(g.coolingTr, 1)}</td>
    <td class="num">${nf(g.airNm3Min, 2)}</td>
    <td class="num">${nf(g.connectedKw, 1)}</td>
    <td class="share-cell"><div class="bar"><span style="width:${((g.coolingKw / Math.max(t.coolingConnectedKw, 1e-9)) * 100).toFixed(1)}%"></span></div></td>
  </tr>`;
}).join('');

const typeRows = t.byType.map((x) => `<tr>
  <td><span class="dot" style="background:${x.color}"></span><strong>${x.label} (${x.code})</strong></td>
  <td class="num">${x.count}</td>
  <td class="num">${nf(x.motorKw, 1)}</td>
  <td class="num">${nf(x.coolingKw, 1)}</td>
  <td class="num">${nf(x.coolingTr, 1)}</td>
  <td class="num">${nf(x.hydraulicKw, 1)}</td>
  <td class="num">${pct(x.coolingKw, t.coolingConnectedKw)}</td>
</tr>`).join('');

const fullScheduleRows = r.machines.map((m, i) => `<tr>
  <td class="num">${pad2(i + 1)}</td>
  <td><strong>${m.id}</strong></td>
  <td class="num">${m.sizeT}</td>
  <td>${m.type}</td>
  <td class="num">${nf(m.utilPct, 0)}</td>
  <td class="num">${nf(m.motorKw, 1)}</td>
  <td class="num">${nf(m.shotG, 0)}</td>
  <td class="num">${nf(m.cycleS, 1)}</td>
  <td class="num">${nf(m.throughputKgH, 1)}</td>
  <td class="num">${nf(m.processKw, 1)}</td>
  <td class="num">${nf(m.hydraulicKw, 1)}</td>
  <td class="num"><strong>${nf(m.coolingKw, 1)}</strong></td>
  <td class="num">${nf(m.coolingTr, 2)}</td>
  <td class="num">${nf(m.airNm3Min, 2)}</td>
  <td class="num">${nf(m.airOperatingNm3Min, 2)}</td>
  <td class="num">${nf(m.connectedKw, 1)}</td>
</tr>`).join('');

const loadRows = e.loadSchedule.map((row) => `<tr>
  <td>${esc(row.category)}</td>
  <td class="num">${nf(row.connectedKw, 1)}</td>
  <td class="num">${row.df.toFixed(3)}</td>
  <td class="num"><strong>${nf(row.demandKw, 1)}</strong></td>
  <td class="share-cell"><div class="bar"><span style="width:${((row.demandKw / Math.max(e.demandKw, 1e-9)) * 100).toFixed(1)}%"></span></div></td>
</tr>`).join('');

const equipmentRows = r.equipmentSchedule.map((item) => `<tr>
  <td class="tag-cell">${esc(item.tag)}</td>
  <td><strong>${esc(item.item)}</strong></td>
  <td class="spec-cell">${esc(item.spec)}</td>
  <td class="num">${item.qty}</td>
  <td>${esc(item.dutyStandby)}</td>
  <td class="num">${item.ratedKw ? nf(item.ratedKw, 1) : '—'}</td>
</tr>`).join('');

const budgetRows = b.bom.map((line) => `<tr>
  <td class="muted">${esc(line.category)}</td>
  <td><strong>${esc(line.item)}</strong>${line.remark ? `<div class="sub">${esc(line.remark)}</div>` : ''}</td>
  <td class="num">${line.qty}</td>
  <td>${esc(line.unit)}</td>
  <td class="num">${money(line.low)}</td>
  <td class="num">${money(line.high)}</td>
</tr>`).join('');

const machineDots = r.machines.map((m) => `<i class="mdot mdot--${m.type}" title="${m.id}: ${m.sizeT} T ${m.type}"></i>`).join('');

const miniKpis = [
  ['Design cooling', `${nf(c.designCoolingTr, 1)} TR`, `${nf(c.designCoolingKw, 1)} kW incl. ${nf(c.designMarginPct, 0)}% margin`],
  ['Chiller plant', `${ch.totalUnits} × ${ch.size} TR`, `${ch.duty} duty + ${ch.standby} standby · water-cooled screw`],
  ['Compressed air', `${nf(a.designNm3Min, 2)} Nm³/min`, `${ac.total} × ${ac.kwEach} kW · ${n0(a.designCfm)} CFM design FAD`],
  ['Electrical', `${n0(e.transformerKva)} kVA`, `${n0(e.demandKw)} kW demand · PF ${e.pfTarget.toFixed(2)} · DG ${n0(ess.dgKva)} kVA`],
];

// ---------------------------------------------------------------------------
// Report HTML
// ---------------------------------------------------------------------------
const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>IMM-26 Utility Concept Design Report — 26 Injection Moulding Machines</title>
<meta name="description" content="Concept utility design report for a 26-machine injection moulding plant: chiller plant, cooling tower, compressed air, electrical system, equipment schedule and budget.">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='14' fill='%232dd4bf'/%3E%3Ctext x='32' y='42' font-family='Consolas,monospace' font-size='30' font-weight='700' text-anchor='middle' fill='%2304211d'%3E26%3C/text%3E%3C/svg%3E">
<style>
  :root {
    --ink: #122033;
    --muted: #5b6c82;
    --soft: #8a99ad;
    --line: #d9e1eb;
    --line-strong: #b9c6d6;
    --paper: #ffffff;
    --bg: #e9eef5;
    --navy: #0b1b30;
    --navy-2: #102a47;
    --teal: #0f766e;
    --teal-bg: #e7f6f4;
    --blue: #1d4ed8;
    --blue-bg: #eaf1ff;
    --amber: #b45309;
    --amber-bg: #fff5e1;
    --violet: #6d28d9;
    --violet-bg: #f3edff;
    --red: #b91c1c;
    --radius: 12px;
    --sans: "Segoe UI Variable", "Segoe UI", system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif;
    --mono: "Cascadia Mono", "SFMono-Regular", Consolas, "Liberation Mono", monospace;
  }
  * { box-sizing: border-box; }
  html { scroll-behavior: smooth; }
  body { margin: 0; background: var(--bg); color: var(--ink); font-family: var(--sans); font-size: 14px; line-height: 1.58; -webkit-font-smoothing: antialiased; }
  a { color: var(--blue); text-decoration: none; }
  a:hover { text-decoration: underline; }
  .toolbar { position: sticky; top: 0; z-index: 20; background: rgba(8, 20, 36, 0.96); color: #e6eef8; border-bottom: 1px solid rgba(148, 163, 184, 0.25); backdrop-filter: blur(10px); print-color-adjust: exact; -webkit-print-color-adjust: exact; }
  .toolbar-inner { max-width: 1120px; margin: 0 auto; min-height: 56px; display: flex; flex-wrap: wrap; align-items: center; gap: 10px 16px; padding: 8px 20px; }
  .toolbar a { color: #cfe3f8; font-weight: 600; font-size: 0.84rem; }
  .toolbar a:hover { color: #fff; }
  .toolbar-actions { margin-left: auto; display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; font-size: 0.78rem; color: #9fb3ca; }
  .toolbar button { cursor: pointer; border: 0; border-radius: 8px; padding: 9px 14px; font: inherit; font-weight: 700; font-size: 0.82rem; color: #04211d; background: linear-gradient(135deg, #5eead4, #2dd4bf); box-shadow: 0 6px 16px rgba(45, 212, 191, 0.25); }
  .toolbar button:hover { filter: brightness(1.05); }
  .paper { max-width: 1040px; margin: 26px auto 64px; background: var(--paper); border-radius: 4px; box-shadow: 0 28px 70px rgba(15, 32, 55, 0.18); overflow: hidden; }
  .cover { padding: 46px 54px 38px; color: #f1f6fc; background: radial-gradient(600px 280px at 88% 0%, rgba(45, 212, 191, 0.25), transparent 65%), radial-gradient(520px 260px at 4% 100%, rgba(96, 165, 250, 0.22), transparent 65%), linear-gradient(135deg, #08182b 0%, #0f2944 100%); print-color-adjust: exact; -webkit-print-color-adjust: exact; }
  .cover-top { display: flex; align-items: center; justify-content: space-between; gap: 18px; margin-bottom: 38px; }
  .brandline { display: flex; align-items: center; gap: 12px; font-weight: 700; letter-spacing: 0.01em; font-size: 0.88rem; }
  .brandmark { display: grid; place-items: center; width: 36px; height: 36px; border-radius: 10px; background: linear-gradient(135deg, #5eead4, #38bdf8); color: #04211d; font-family: var(--mono); font-weight: 800; font-size: 0.86rem; }
  .cover-badge { display: inline-block; padding: 5px 10px; border-radius: 999px; border: 1px solid rgba(251, 191, 36, 0.42); background: rgba(251, 191, 36, 0.1); color: #fde68a; font-size: 0.64rem; font-weight: 800; letter-spacing: 0.1em; text-transform: uppercase; white-space: nowrap; }
  .cover .eyebrow { margin: 0 0 12px; color: #7dd3fc; font-size: 0.72rem; font-weight: 700; letter-spacing: 0.16em; text-transform: uppercase; }
  .cover h1 { margin: 0 0 14px; max-width: 820px; font-size: clamp(2rem, 4.3vw, 3.15rem); line-height: 1.08; letter-spacing: -0.04em; font-weight: 800; }
  .cover h1 span { background: linear-gradient(95deg, #5eead4, #7dd3fc 55%, #c4b5fd); -webkit-background-clip: text; background-clip: text; color: transparent; }
  .cover-lead { max-width: 760px; margin: 0 0 26px; color: #c3d4e8; font-size: 0.98rem; line-height: 1.68; }
  .cover-kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 26px; }
  .cover-kpi { padding: 12px 13px; border-radius: 11px; border: 1px solid rgba(148, 163, 184, 0.22); background: rgba(5, 15, 30, 0.42); }
  .cover-kpi span { display: block; color: #93a9c2; font-size: 0.63rem; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; margin-bottom: 4px; }
  .cover-kpi strong { display: block; font-family: var(--mono); font-size: 1.14rem; line-height: 1.2; letter-spacing: -0.02em; color: #f8fbff; }
  .cover-kpi small { display: block; margin-top: 4px; color: #9db2ca; font-size: 0.69rem; line-height: 1.4; }
  .cover-meta { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px 22px; padding-top: 20px; border-top: 1px solid rgba(148, 163, 184, 0.2); font-size: 0.76rem; }
  .cover-meta div { display: flex; flex-direction: column; gap: 1px; }
  .cover-meta span { color: #879db7; font-size: 0.64rem; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; }
  .cover-meta strong { color: #e9f2fb; font-weight: 600; }
  .section { padding: 32px 54px 0; }
  .section h2 { display: flex; align-items: baseline; gap: 10px; margin: 0 0 14px; padding-bottom: 8px; border-bottom: 2px solid var(--navy); font-size: 1.42rem; line-height: 1.22; letter-spacing: -0.025em; }
  .section h2 .num { color: var(--teal); font-family: var(--mono); font-size: 0.95rem; letter-spacing: 0; }
  .section h3 { margin: 22px 0 8px; font-size: 1.02rem; letter-spacing: -0.01em; color: var(--navy); }
  .section h4 { margin: 16px 0 6px; font-size: 0.9rem; }
  p { margin: 0 0 10px; }
  ul, ol { margin: 6px 0 12px; padding-left: 20px; }
  li { margin-bottom: 4px; }
  .lead { font-size: 0.98rem; color: #2d4058; line-height: 1.68; }
  .muted { color: var(--muted); }
  .small { font-size: 0.78rem; }
  .nowrap { white-space: nowrap; }
  .mono { font-family: var(--mono); font-variant-numeric: tabular-nums; }
  .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin: 10px 0 14px; }
  .grid-3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin: 10px 0 14px; }
  .card { padding: 14px 16px; border: 1px solid var(--line); border-radius: var(--radius); background: #fbfcfe; break-inside: avoid; }
  .card h4 { margin: 0 0 6px; font-size: 0.86rem; }
  .card p:last-child, .card ul:last-child { margin-bottom: 0; }
  .callout { margin: 10px 0 14px; padding: 11px 14px; border-radius: 10px; border-left: 4px solid var(--teal); background: var(--teal-bg); color: #14433f; font-size: 0.82rem; line-height: 1.58; break-inside: avoid; }
  .callout strong { color: #0d3b37; }
  .callout--amber { border-left-color: var(--amber); background: var(--amber-bg); color: #5b3a0b; }
  .callout--blue { border-left-color: var(--blue); background: var(--blue-bg); color: #1d356b; }
  .callout--red { border-left-color: var(--red); background: #fff1f1; color: #6f1d1d; }
  .table-wrap { overflow-x: auto; margin: 8px 0 14px; }
  table { width: 100%; border-collapse: collapse; font-size: 0.79rem; line-height: 1.48; }
  thead th { background: #eef3f9; color: #40536b; text-align: left; font-size: 0.64rem; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; padding: 8px 9px; border-bottom: 1.5px solid var(--line-strong); white-space: nowrap; }
  tbody td { padding: 7px 9px; border-bottom: 1px solid var(--line); vertical-align: top; }
  tbody tr:nth-child(even) td { background: #fafbfd; }
  tfoot td { padding: 8px 9px; border-top: 1.5px solid var(--line-strong); font-weight: 700; background: #f3f7fb; font-size: 0.8rem; }
  td.num, th.num { text-align: right; font-family: var(--mono); font-variant-numeric: tabular-nums; white-space: nowrap; }
  th.num { font-family: var(--sans); }
  td.num { font-size: 0.76rem; }
  td.tag-cell { font-family: var(--mono); font-size: 0.72rem; font-weight: 700; color: var(--teal); white-space: nowrap; }
  td.spec-cell { color: #36485e; font-size: 0.76rem; min-width: 260px; }
  .sub { color: var(--soft); font-size: 0.7rem; line-height: 1.4; margin-top: 1px; }
  .share-cell { width: 120px; }
  .bar { height: 6px; border-radius: 99px; background: #e3eaf3; overflow: hidden; margin-top: 6px; min-width: 70px; }
  .bar span { display: block; height: 100%; border-radius: 99px; background: linear-gradient(90deg, #0f766e, #1d4ed8); print-color-adjust: exact; -webkit-print-color-adjust: exact; }
  .bar--amber span { background: linear-gradient(90deg, #b45309, #d97706); }
  .dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-right: 6px; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
  .pill { display: inline-block; padding: 2px 8px; border-radius: 999px; font-size: 0.66rem; font-weight: 700; letter-spacing: 0.03em; background: #eef3f9; color: #3c5068; white-space: nowrap; }
  .pill--teal { background: var(--teal-bg); color: var(--teal); }
  .pill--amber { background: var(--amber-bg); color: var(--amber); }
  .pill--red { background: #fee2e2; color: var(--red); }
  .pill--violet { background: var(--violet-bg); color: var(--violet); }
  .kpi-mini { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin: 14px 0 16px; }
  .kpi-mini div { padding: 12px 13px; border-radius: 11px; border: 1px solid var(--line); background: #fbfcfe; break-inside: avoid; }
  .kpi-mini span { display: block; color: var(--muted); font-size: 0.63rem; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; margin-bottom: 4px; }
  .kpi-mini strong { display: block; font-family: var(--mono); font-size: 1.08rem; line-height: 1.25; letter-spacing: -0.02em; color: var(--navy); }
  .kpi-mini small { display: block; margin-top: 4px; color: var(--muted); font-size: 0.69rem; line-height: 1.42; }
  .calc-table td:nth-child(1) { width: 26%; }
  .calc-table td:nth-child(3) { width: 23%; text-align: right; font-family: var(--mono); font-weight: 700; white-space: nowrap; font-size: 0.76rem; }
  .calc-table td:nth-child(2) code { font-family: var(--mono); font-size: 0.72rem; color: #23446b; background: #f2f6fb; padding: 2px 5px; border-radius: 4px; }
  .kv { display: grid; grid-template-columns: 1fr 1fr; gap: 0 22px; margin: 8px 0 12px; }
  .kv div { display: flex; justify-content: space-between; gap: 14px; padding: 5px 0; border-bottom: 1px dashed var(--line); font-size: 0.8rem; }
  .kv span { color: var(--muted); }
  .kv strong { font-family: var(--mono); text-align: right; font-size: 0.78rem; color: var(--navy); }
  .downloads { display: flex; flex-wrap: wrap; gap: 8px; margin: 10px 0 14px; }
  .downloads a { display: inline-block; padding: 7px 11px; border: 1px solid var(--line-strong); border-radius: 8px; background: #f8fafc; font-size: 0.77rem; font-weight: 600; color: #24425f; }
  .downloads a:hover { border-color: var(--teal); background: var(--teal-bg); text-decoration: none; }
  .section-foot { margin-top: 20px; padding-top: 14px; border-top: 1px solid var(--line); font-size: 0.73rem; color: var(--soft); }
  .cover-foot { margin-top: 18px; font-size: 0.72rem; color: #91a8c2; line-height: 1.55; }

  /* Concept layout diagram */
  .layout { display: grid; grid-template-columns: repeat(12, 1fr); gap: 8px; margin: 12px 0 10px; padding: 14px; border-radius: 14px; background: #f4f7fb; border: 1px solid var(--line); break-inside: avoid; }
  .lay { padding: 10px 11px; border-radius: 9px; border: 1px solid var(--line-strong); background: #fff; font-size: 0.72rem; line-height: 1.45; color: #3a4d64; }
  .lay strong { display: block; margin-bottom: 3px; font-size: 0.78rem; color: var(--navy); }
  .lay small { display: block; color: var(--muted); font-size: 0.68rem; }
  .lay-util { grid-column: span 8; background: #eefaf8; border-color: #a7dcd5; }
  .lay-tower { grid-column: span 4; background: #edf4ff; border-color: #b7cdf5; }
  .lay-prod { grid-column: span 9; background: #fff9ec; border-color: #ecd29d; }
  .lay-store { grid-column: span 3; }
  .lay-office { grid-column: span 4; }
  .lay-dock { grid-column: span 4; }
  .lay-green { grid-column: span 4; background: #f2f9f0; border-color: #bfdcb6; }
  .machine-dots { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 7px; }
  .mdot { display: inline-block; width: 11px; height: 11px; border-radius: 3px; }
  .mdot--AE { background: #0f9b7a; }
  .mdot--SH { background: #2563eb; }
  .mdot--H { background: #d97706; }
  .dot-legend { display: flex; flex-wrap: wrap; gap: 4px 12px; margin-top: 6px; color: var(--muted); font-size: 0.68rem; }
  .dot-legend i { display: inline-block; width: 8px; height: 8px; border-radius: 2px; margin-right: 4px; }

  @media (max-width: 860px) {
    .paper { margin: 0; border-radius: 0; }
    .cover, .section { padding-left: 22px; padding-right: 22px; }
    .cover-kpis, .kpi-mini { grid-template-columns: 1fr 1fr; }
    .grid-2, .grid-3, .cover-meta { grid-template-columns: 1fr; }
    .lay-util, .lay-tower, .lay-prod, .lay-store, .lay-office, .lay-dock, .lay-green { grid-column: span 12; }
  }
  @media print {
    @page { size: A4; margin: 13mm 12mm 14mm; }
    body { background: #fff; font-size: 10.2pt; line-height: 1.48; }
    .toolbar { display: none !important; }
    .paper { max-width: none; margin: 0; box-shadow: none; border-radius: 0; overflow: visible; }
    .cover { margin: -13mm -12mm 0; padding: 20mm 16mm 14mm; border-radius: 0; }
    .section { padding: 22px 0 0; }
    .section h2 { font-size: 15pt; break-after: avoid; }
    .section h3 { font-size: 11.5pt; break-after: avoid; }
    h4, .card, .callout, .kpi-mini div, tr, .layout { break-inside: avoid; }
    thead { display: table-header-group; }
    tr { break-inside: avoid; }
    a { color: var(--ink); }
    .downloads { display: none; }
    .table-wrap { overflow: visible; }
    table { font-size: 8.4pt; }
    td.num { font-size: 8.2pt; }
    td.spec-cell { font-size: 8.1pt; }
    .cover h1 { font-size: 27pt; }
    .cover-lead { font-size: 10.5pt; }
  }
</style>
</head>
<body>

<div class="toolbar">
  <div class="toolbar-inner">
    <a href="/">← Back to dashboard</a>
    <div class="toolbar-actions">
      <span>Baseline downloads:</span>
      <a href="downloads/IMM-26_machine_schedule.csv" download>Machine schedule CSV</a>
      <a href="downloads/IMM-26_equipment_schedule.csv" download>Equipment CSV</a>
      <a href="downloads/IMM-26_budget_bom.csv" download>Budget CSV</a>
      <a href="downloads/IMM-26_electrical_load_schedule.csv" download>Load schedule CSV</a>
      <button id="print-btn" type="button">Print / Save as PDF</button>
    </div>
  </div>
</div>

<article class="paper">
  <header class="cover">
    <div class="cover-top">
      <div class="brandline"><span class="brandmark">26</span><span>IMM-26 · Light Engineering Plant</span></div>
      <span class="cover-badge">Concept design · Rev 0 · Demo</span>
    </div>
    <p class="eyebrow">Utility concept design &amp; equipment sizing report</p>
    <h1>26 injection moulding machines,<br><span>sized from the machine up.</span></h1>
    <p class="cover-lead">
      A transparent concept design for the central utilities of a 26-machine injection moulding plant: chilled-water plant with N+1 chillers and cooling-tower cells, compressed-air generation and treatment, electrical demand with a ${n0(e.transformerKva)} kVA transformer, energy and operating cost, equipment schedule and a ±30% budget.
      Every figure in this report comes from the editable 26-machine schedule in the live dashboard.
    </p>
    <div class="cover-kpis">
      ${miniKpis.map(([label, value, sub]) => `<div class="cover-kpi"><span>${label}</span><strong>${value}</strong><small>${sub}</small></div>`).join('')}
    </div>
    <div class="cover-meta">
      <div><span>Document</span><strong>IMM-26-UTL-RPT-001</strong></div>
      <div><span>Revision / status</span><strong>Rev 0 · Concept / demo — not for construction</strong></div>
      <div><span>Date</span><strong>${dateStr}</strong></div>
      <div><span>Scope</span><strong>${t.count} IMMs · ${t.clampMinT}–${t.clampMaxT} T · ${n0(t.clampTotalT)} T total clamp</strong></div>
      <div><span>Operating pattern</span><strong>${en.hoursPerDay} h/day · ${en.daysPerYear} days/yr · ${nf(en.loadFactorPct, 0)}% average load</strong></div>
      <div><span>Currency / FX</span><strong>USD · ৳${en.fxBdtPerUsd} per USD (editable assumption)</strong></div>
    </div>
    <p class="cover-foot">This report is a feasibility / teaching demo built from typical catalogue values. It is not a substitute for machine nameplate data, vendor performance selections, site surveys, detailed engineering or a licensed engineer's stamped design.</p>
  </header>

  <!-- ================================================================ -->
  <section class="section">
    <h2><span class="num">00</span> Executive summary</h2>
    <p class="lead">
      All ${t.count} injection moulding machines are included individually. Together they represent ${n0(t.clampTotalT)} T of clamping force across ${t.clampMinT}–${t.clampMaxT} T machines (${typeMap.AE.count} all-electric, ${typeMap.SH.count} servo-hydraulic and ${typeMap.H.count} hydraulic). At the stated average throughput and utilisation, they require <strong>${nf(t.coolingConnectedKw, 1)} kW (${nf(t.coolingConnectedTr, 1)} TR)</strong> of connected cooling and <strong>${nf(a.runningNm3Min, 2)} Nm³/min</strong> of compressed air. After the design safety margin, the central plants are sized for <strong>${nf(c.designCoolingTr, 1)} TR</strong> of chilled water and <strong>${nf(a.designNm3Min, 2)} Nm³/min (${n0(a.designCfm)} CFM)</strong> of compressed air.
    </p>
    <p class="lead">
      The recommended central utility configuration is <strong>${ch.totalUnits} × ${ch.size} TR water-cooled screw chillers (${ch.duty} duty + ${ch.standby} standby)</strong> with <strong>${tow.total} × ${tow.cellTr} TR cooling-tower cells (${tow.duty} duty + ${tow.standby} standby)</strong>, <strong>${ac.total} × ${ac.kwEach} kW oil-flooded screw compressors (${ac.duty} duty + ${ac.standby} standby)</strong> with full air treatment and storage, and a <strong>${n0(e.transformerKva)} kVA, 11/0.415 kV transformer</strong> with a ${n0(e.pfCorrectionKvar)} kvar automatic power-factor-correction bank. A ${n0(ess.dgKva)} kVA standby generator covers essential loads only.
    </p>

    <div class="kpi-mini">
      <div><span>Design cooling</span><strong>${nf(c.designCoolingTr, 1)} TR</strong><small>${nf(c.designCoolingKw, 1)} kW · margin ${nf(c.designMarginPct, 0)}%</small></div>
      <div><span>Chilled-water plant</span><strong>${ch.totalUnits} × ${ch.size} TR</strong><small>${nf(ch.installedInputKw, 0)} kW installed · COP ${ch.cop}</small></div>
      <div><span>Compressed air</span><strong>${nf(a.designNm3Min, 2)} Nm³/min</strong><small>${ac.total} × ${ac.kwEach} kW · ${nf(ac.dutyCapacityM3Min, 1)} Nm³/min duty</small></div>
      <div><span>Electrical</span><strong>${n0(e.demandKw)} kW demand</strong><small>${n0(e.transformerKva)} kVA transformer · PF ${e.pfTarget.toFixed(2)}</small></div>
    </div>

    <h3>Recommended utility configuration</h3>
    <div class="table-wrap">
      <table>
        <thead><tr><th>System</th><th>Selected concept configuration</th><th>Duty / standby</th><th>Basis / key result</th></tr></thead>
        <tbody>
          <tr><td><strong>Chilled-water plant</strong></td><td>${ch.totalUnits} × ${ch.size} TR water-cooled screw chillers; ${pumps.total} × ${pumps.motorKw} kW VFD chilled-water pumps; ${n0(c.buffer.litres)} L insulated buffer tank</td><td>${ch.duty}D + ${ch.standby}S chillers<br>${pumps.duty}D + ${pumps.standby}S pumps</td><td>${nf(c.designCoolingTr, 1)} TR design load at ${nf(c.chwSupplyC, 1)}/${nf(c.chwReturnC, 1)}°C; ${nf(chw.designFlowM3h, 1)} m³/h; duty capacity ${ch.dutyCapacity} TR (+${nf(ch.sparePct, 1)}%)</td></tr>
          <tr><td><strong>Heat rejection</strong></td><td>${tow.total} × ${tow.cellTr} TR induced-draft FRP cooling-tower cells; ${cp.total} × ${cp.motorKw} kW condenser-water pumps; ${n0(w.makeupDailyM3)} m³/day make-up</td><td>${tow.duty}D + ${tow.standby}S cells<br>${cp.duty}D + ${cp.standby}S pumps</td><td>${nf(cond.heatDesignKw, 1)} kW design heat rejection (${nf(cond.heatDutyKw, 1)} kW full duty); condenser water ${nf(cond.enteringC, 1)}/${nf(cond.leavingC, 1)}°C; ${tow.dutyTr} TR tower duty</td></tr>
          <tr><td><strong>Compressed air</strong></td><td>${ac.total} × ${ac.kwEach} kW VFD oil-flooded rotary screw compressors, ${ac.fadEachM3Min} m³/min FAD each at ${ac.workingPressureBar} bar; ${dry.total} × ${dry.capacityM3Min} m³/min refrigerated dryers with pre/coalescing filters; ${rec.qty} × ${rec.volumeEachM3} m³ receivers</td><td>${ac.duty}D + ${ac.standby}S compressors<br>${dry.duty}D + ${dry.standby}S dryers</td><td>${nf(a.designNm3Min, 2)} Nm³/min (${n0(a.designCfm)} CFM) design FAD incl. ${nf(a.leakagePct, 0)}% leakage and ${nf(a.futurePct, 0)}% future; ${nf(ac.dutyCapacityM3Min, 1)} Nm³/min duty; ISO 8573-1 Class 2.4.1</td></tr>
          <tr><td><strong>Electrical supply</strong></td><td>${n0(e.transformerKva)} kVA, 11/0.415 kV transformer; ${n0(e.mainIncomerA)} A main ACB/busbar; MCC-01 (IMMs) and MCC-02 (utilities); ${n0(e.pfCorrectionKvar)} kvar detuned APFC</td><td>Single transformer<br>${n0(e.transformerSparePctActual, 1)}% spare at design demand</td><td>${n0(e.connectedKw)} kW connected; ${n0(e.demandKw)} kW maximum demand; ${n0(e.kvaCorrected)} kVA at PF ${e.pfTarget.toFixed(2)}; ${n0(e.transformerRequiredKva)} kVA required with ${nf(e.transformerSparePctRequired, 0)}% spare</td></tr>
          <tr><td><strong>Standby power</strong></td><td>${n0(ess.dgKva)} kVA / ${n0(ess.dgKw)} kW diesel generator with AMF panel for essential loads only</td><td>1 standby</td><td>Essential load ${nf(ess.essentialKw, 1)} kW: essential building + one chiller train + one compressor/dryer; ~${nf(ess.loadPct, 0)}% loaded</td></tr>
          <tr><td><strong>Utility budget</strong></td><td>Central utility package — equipment, installation, controls, utility-area civil works and contingency</td><td>±30% concept estimate</td><td><strong>${money(b.totalLow)} – ${money(b.totalHigh)} USD</strong> (midpoint ${money(b.totalMid)}; ≈ ${lakh(b.totalMidBdt)})</td></tr>
        </tbody>
      </table>
    </div>

    <div class="grid-2">
      <div class="card">
        <h4>What this design achieves</h4>
        <ul>
          <li><strong>Resilience:</strong> full unit standby on chillers, chilled-water pumps, condenser pumps, cooling-tower cells, compressors, dryers and vent fans.</li>
          <li><strong>Transparent load build-up:</strong> every machine’s shot weight, cycle, utilisation, motor, type and air demand drives the totals; nothing is sized by a single rule-of-thumb multiplier.</li>
          <li><strong>Hot-climate readiness:</strong> cooling tower sized for ${nf(cond.ambientDbC, 0)}°C DB / ${nf(cond.ambientWbC, 0)}°C WB with ${nf(tow.approachK, 1)} K approach at ${nf(cond.enteringC, 0)}/${nf(cond.leavingC, 0)}°C condenser water.</li>
          <li><strong>Power quality:</strong> PF corrected from ${e.pfBefore.toFixed(2)} to ${e.pfTarget.toFixed(2)}; transformer loaded to ${nf(e.transformerLoadPct, 1)}% at design demand.</li>
          <li><strong>Cost visibility:</strong> annual utility electricity ${nf(en.utilityAnnualKwh / 1000, 1)} MWh, energy cost ${money(energyCost)}/yr and make-up water ${n0(en.makeupAnnualM3)} m³/yr.</li>
        </ul>
      </div>
      <div class="card">
        <h4>Scope boundary</h4>
        <ul>
          <li><strong>Included:</strong> central chilled-water and condenser-water plants, cooling tower, compressed-air generation/treatment/storage/ring main, main electrical infrastructure, standby generator (essential), utility-area civil works, controls/BMS integration and budget.</li>
          <li><strong>Excluded:</strong> the 26 IMMs themselves, mould temperature controllers, hopper dryers/loaders, robots, granulators, main factory building, land, HT connection/deposits, VAT/customs duty, financing, operational labour and consumables.</li>
          <li><strong>Class:</strong> concept / FEED-level demo (±30% budget; equipment selections indicative and subject to vendor data). Not for construction.</li>
        </ul>
      </div>
    </div>
  </section>

  <!-- ================================================================ -->
  <section class="section">
    <h2><span class="num">01</span> Design basis &amp; assumptions</h2>
    <p>The model is deliberately parametric. The values below are the baseline assumptions; all key parameters can be edited on the live dashboard, and the 26-row machine schedule can be changed machine-by-machine.</p>

    <h3>1.1 Plant, climate &amp; operating basis</h3>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Parameter</th><th>Baseline value</th><th>Basis / note</th></tr></thead>
        <tbody>
          <tr><td>Machines in scope</td><td><strong>${t.count} IMMs · ${t.clampMinT}–${t.clampMaxT} T</strong></td><td>Each machine listed individually in Appendix A; ${typeMap.AE.count} AE / ${typeMap.SH.count} SH / ${typeMap.H.count} H; total ${n0(t.clampTotalT)} T; average ${nf(t.clampAvgT, 1)} T.</td></tr>
          <tr><td>Design location / climate</td><td><strong>${nf(cond.ambientDbC, 0)}°C DB / ${nf(cond.ambientWbC, 0)}°C WB</strong></td><td>Tropical, humid design condition — replace with site ASHRAE/climate data for detailed design.</td></tr>
          <tr><td>Operating pattern</td><td><strong>${en.hoursPerDay} h/day · ${en.daysPerYear} days/yr</strong></td><td>Two shifts; used for annual energy and water estimates. Outage planning is outside the scope of this report.</td></tr>
          <tr><td>Average plant load for OPEX</td><td><strong>${nf(en.loadFactorPct, 0)}% of design</strong></td><td>Energy estimate = design plant kW × annual hours × load factor × part-load factor (0.88 cooling, 0.90 air).</td></tr>
          <tr><td>Machine utilisation</td><td><strong>85% default</strong> (editable per row)</td><td>Applied to process throughput, hydraulic cooling and air demand. Design margin is applied separately on top.</td></tr>
          <tr><td>Electricity tariff / water cost</td><td><strong>$${en.tariffUsdPerKwh.toFixed(2)}/kWh · $${en.waterCostUsdPerM3.toFixed(2)}/m³</strong></td><td>All-in industrial tariff and water+treatment cost assumptions. FX: ৳${en.fxBdtPerUsd}/USD.</td></tr>
          <tr><td>Design margin</td><td><strong>${nf(c.designMarginPct, 0)}% on connected cooling</strong></td><td>Covers load estimate uncertainty, fouling and minor future growth. Chiller duty capacity is ${ch.dutyCapacity} TR vs ${nf(c.designCoolingTr, 1)} TR design (+${nf(ch.sparePct, 1)}%).</td></tr>
        </tbody>
      </table>
    </div>

    <h3>1.2 Machine mix by drive type</h3>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Machine type</th><th class="num">Count</th><th class="num">Motor kW</th><th class="num">Process cooling kW</th><th class="num">Cooling TR</th><th class="num">Hydraulic / drive cooling kW</th><th class="num">Share of connected cooling</th></tr></thead>
        <tbody>
          ${typeRows}
        </tbody>
        <tfoot><tr><td>Total</td><td class="num">${t.count}</td><td class="num">${nf(t.motorConnectedKw, 1)}</td><td class="num">${nf(t.processKw, 1)}</td><td class="num">${nf(t.coolingConnectedTr, 1)}</td><td class="num">${nf(t.hydraulicKw, 1)}</td><td class="num">100.0%</td></tr></tfoot>
      </table>
    </div>
    <p class="small muted">Type factors for hydraulic/drive heat rejection (before utilisation): hydraulic 0.38, servo-hydraulic 0.22, all-electric 0.08 of motor kW. Process cooling = shot weight ÷ cycle × utilisation × ${nf(inputs.cooling.processEnergyKwhPerKg, 2)} kWh/kg. These are demo rules; verify with OEM heat-rejection data for real machines.</p>

    <h3>1.3 Utility design parameters</h3>
    <div class="grid-2">
      <div class="table-wrap">
        <table>
          <thead><tr><th>Cooling / air parameter</th><th>Value</th></tr></thead>
          <tbody>
            <tr><td>Chilled-water supply / return</td><td class="mono">${nf(c.chwSupplyC, 1)} / ${nf(c.chwReturnC, 1)}°C (ΔT ${nf(c.chwDeltaTK, 1)} K)</td></tr>
            <tr><td>Chiller COP at design condenser temperature</td><td class="mono">${ch.cop}</td></tr>
            <tr><td>Condenser water entering / leaving</td><td class="mono">${nf(cond.enteringC, 1)} / ${nf(cond.leavingC, 1)}°C</td></tr>
            <tr><td>Cooling-tower margin</td><td class="mono">${nf(tow.marginPct, 0)}% on full-duty heat rejection</td></tr>
            <tr><td>Cooling-tower cycles of concentration</td><td class="mono">${w.towerCop}</td></tr>
            <tr><td>Pump head / efficiency</td><td class="mono">${pumps.headM} m / ${pumps.efficiencyPct}%</td></tr>
            <tr><td>Buffer tank rule</td><td class="mono">${nf(inputs.cooling.bufferLitresPerKw, 0)} L per kW design cooling</td></tr>
            <tr><td>Pipe velocity target / maximum</td><td class="mono">${nf(inputs.cooling.chwPipeTargetVelocityMs, 1)} / ${nf(inputs.cooling.pipeMaxVelocityMs, 1)} m/s</td></tr>
            <tr><td>Compressed-air pressure / dew point</td><td class="mono">${nf(a.pressureBar, 1)} bar(g) / ${dry.pdpC}°C PDP</td></tr>
            <tr><td>Leakage / future expansion</td><td class="mono">${nf(a.leakagePct, 0)}% / ${nf(a.futurePct, 0)}%</td></tr>
            <tr><td>Compressor assumed specific power</td><td class="mono">${ac.specificPower} kW/(m³/min)</td></tr>
            <tr><td>Compressed-air pipe target velocity</td><td class="mono">${pipe.targetVelocityMs} m/s</td></tr>
          </tbody>
        </table>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Electrical parameter</th><th>Value</th></tr></thead>
          <tbody>
            <tr><td>Supply</td><td class="mono">11 kV / 415 V, 3-phase, 50 Hz</td></tr>
            <tr><td>IMM motor demand factor</td><td class="mono">${nf(inputs.electrical.motorDemandFactor, 2)}</td></tr>
            <tr><td>Barrel heater demand factor</td><td class="mono">${nf(inputs.electrical.heaterDemandFactor, 2)}</td></tr>
            <tr><td>MTC heater demand factor</td><td class="mono">${nf(inputs.electrical.mtcDemandFactor, 2)}</td></tr>
            <tr><td>Machine auxiliary demand factor</td><td class="mono">${nf(inputs.electrical.auxDemandFactor, 2)}</td></tr>
            <tr><td>Building services (provisional)</td><td class="mono">${nf(inputs.electrical.buildingConnectedKw, 0)} kW connected · DF ${nf(inputs.electrical.buildingDemandFactor, 2)}</td></tr>
            <tr><td>Power factor before / target</td><td class="mono">${e.pfBefore.toFixed(2)} / ${e.pfTarget.toFixed(2)}</td></tr>
            <tr><td>Transformer spare allowance</td><td class="mono">${nf(e.transformerSparePctRequired, 0)}%</td></tr>
            <tr><td>Essential building load for DG</td><td class="mono">${nf(ess.buildingKw, 0)} kW</td></tr>
            <tr><td>DG sizing margin / rated PF</td><td class="mono">${nf(inputs.electrical.dgSizingMargin, 2)} / ${nf(inputs.electrical.dgRatedPf, 2)}</td></tr>
          </tbody>
        </table>
      </div>
    </div>
    <div class="callout callout--amber"><strong>Important:</strong> these are demo assumptions, not site data. Replace the machine catalogue values (motor kW, shot weight, cycle, air demand, MTC/heater/dryer/robot kW) with nameplate and process data before using this report for procurement or construction.</div>
  </section>

  <!-- ================================================================ -->
  <section class="section">
    <h2><span class="num">02</span> 26-IMM load build-up</h2>
    <p>Each machine is calculated individually; the table below groups the 26 machines by clamp size for readability. The complete 26-row schedule is in Appendix A and in the downloadable CSV.</p>
    <div class="table-wrap">
      <table>
        <thead>
          <tr><th>Clamp</th><th class="num">Machines</th><th>Type mix</th><th class="num">Motor kW</th><th class="num">Process kW</th><th class="num">Hydraulic kW</th><th class="num">Cooling kW</th><th class="num">Cooling TR</th><th class="num">Air running Nm³/min</th><th class="num">Connected kW</th><th>Share of cooling</th></tr>
        </thead>
        <tbody>${groupRows}</tbody>
        <tfoot>
          <tr><td>Total</td><td class="num">${t.count}</td><td>${typeMap.AE.count} AE · ${typeMap.SH.count} SH · ${typeMap.H.count} H</td><td class="num">${nf(t.motorConnectedKw, 1)}</td><td class="num">${nf(t.processKw, 1)}</td><td class="num">${nf(t.hydraulicKw, 1)}</td><td class="num">${nf(t.coolingConnectedKw, 1)}</td><td class="num">${nf(t.coolingConnectedTr, 1)}</td><td class="num">${nf(t.airRunningNm3Min, 2)}</td><td class="num">${nf(t.immConnectedKw, 1)}</td><td class="num">100.0%</td></tr>
        </tfoot>
      </table>
    </div>

    <div class="grid-3">
      <div class="card"><h4>Cooling load split</h4><p><strong>${nf(t.processKw, 1)} kW (${processPct})</strong> is process/mould heat from melting and solidifying polymer; <strong>${nf(t.hydraulicKw, 1)} kW (${hydraulicPct})</strong> is hydraulic/drive heat. Average polymer throughput is <strong>${n0(t.totalThroughputKgH)} kg/h</strong> across all running machines.</p></div>
      <div class="card"><h4>Air demand split</h4><p>Running demand is <strong>${nf(a.runningNm3Min, 2)} Nm³/min</strong>. Adding ${nf(a.leakagePct, 0)}% distribution leakage (${nf(a.leakageNm3Min, 2)}) and ${nf(a.futurePct, 0)}% future expansion (${nf(a.futureNm3Min, 2)}) gives the design FAD of <strong>${nf(a.designNm3Min, 2)} Nm³/min</strong>.</p></div>
      <div class="card"><h4>Machine connected load</h4><p>IMM motors ${n0(t.motorConnectedKw)} kW, barrel heaters ${n0(t.heaterConnectedKw)} kW, MTC heaters ${n0(t.mtcConnectedKw)} kW and dryers/robots ${n0(t.auxConnectedKw)} kW → <strong>${n0(t.immConnectedKw)} kW connected</strong> at the machines.</p></div>
    </div>
    <div class="callout"><strong>Why both utilisation and design margin?</strong> The 85% utilisation reflects realistic running time per machine (down time for mould changes, startup, stops). The 15% design margin is added afterwards for load uncertainty and fouling. Together, the ${ch.dutyCapacity} TR chiller duty capacity also covers 100%-simultaneous operation of the demo schedule (~${nf(t.coolingConnectedTr / 0.85, 1)} TR before any margin), so the plant is not short if every machine runs flat out.</div>
  </section>

  <!-- ================================================================ -->
  <section class="section">
    <h2><span class="num">03</span> Chilled-water plant &amp; heat rejection</h2>
    <p>The chilled-water system is a closed loop at ${nf(c.chwSupplyC, 1)}/${nf(c.chwReturnC, 1)}°C (ΔT ${nf(c.chwDeltaTK, 1)} K) serving mould temperature controllers and machine cooling circuits. Chillers are water-cooled screw machines with VFD-driven variable-primary chilled-water pumps; condenser heat is rejected in an induced-draft FRP cooling tower.</p>

    <h3>3.1 Chilled-water sizing calculation trail</h3>
    <div class="table-wrap">
      <table class="calc-table">
        <thead><tr><th>Step</th><th>Formula / relationship</th><th>Result</th></tr></thead>
        <tbody>
          <tr><td>Process (mould) cooling</td><td><code>Q_process = Σ (shot kg × 3600 ÷ cycle s × utilisation × ${nf(inputs.cooling.processEnergyKwhPerKg, 2)} kWh/kg)</code></td><td>${nf(t.processKw, 1)} kW <span class="muted">(${nf(t.processKw / COOLING_KW_PER_TR, 1)} TR)</span></td></tr>
          <tr><td>Hydraulic / drive cooling</td><td><code>Q_hyd = Σ (motor kW × type factor × utilisation)</code>; factors H 0.38, SH 0.22, AE 0.08</td><td>${nf(t.hydraulicKw, 1)} kW <span class="muted">(${nf(t.hydraulicKw / COOLING_KW_PER_TR, 1)} TR)</span></td></tr>
          <tr><td>Connected cooling load</td><td><code>Q_connected = Q_process + Q_hyd</code></td><td>${nf(t.coolingConnectedKw, 1)} kW <span class="muted">(${nf(t.coolingConnectedTr, 1)} TR)</span></td></tr>
          <tr><td>Design cooling load</td><td><code>Q_design = Q_connected × (1 + ${nf(c.designMarginPct, 0)}%)</code></td><td>${nf(c.designCoolingKw, 1)} kW <span class="muted">(${nf(c.designCoolingTr, 1)} TR)</span></td></tr>
          <tr><td>Chiller selection (N+1)</td><td><code>2 duty + 1 standby × ${ch.size} TR</code>; duty ${ch.dutyCapacity} TR ≥ ${nf(c.designCoolingTr, 1)} TR design</td><td>${ch.totalUnits} × ${ch.size} TR <span class="muted">(+${nf(ch.sparePct, 1)}%)</span></td></tr>
          <tr><td>Chiller full-load input</td><td><code>P_chiller = capacity ÷ COP = ${nf(ch.sizeKw, 1)} kW ÷ ${ch.cop}</code></td><td>${nf(ch.fullLoadInputKwEach, 2)} kW <span class="muted">each</span></td></tr>
          <tr><td>Chilled-water design flow</td><td><code>V̇ = Q_design × 3600 ÷ (4.186 × ΔT × 1000) = ${nf(c.designCoolingKw, 1)} × 3600 ÷ (4.186 × ${nf(c.chwDeltaTK, 1)} × 1000)</code></td><td>${nf(chw.designFlowM3h, 1)} m³/h</td></tr>
          <tr><td>Chilled-water full-duty flow</td><td><code>V̇ = ${nf(ch.dutyCapacityKw, 1)} kW × 3600 ÷ (4.186 × ${nf(c.chwDeltaTK, 1)} × 1000)</code>; per chiller ${nf(chw.ratedFlowPerChillerM3h, 1)} m³/h</td><td>${nf(chw.fullDutyFlowM3h, 1)} m³/h</td></tr>
          <tr><td>Chilled-water pump</td><td><code>P_shaft = 9.81 × ${pumps.flowEachM3h} × ${pumps.headM} ÷ (3600 × ${(pumps.efficiencyPct / 100).toFixed(2)}) = ${pumps.shaftKw} kW</code> → next standard motor ${pumps.motorKw} kW</td><td>${pumps.total} × ${pumps.flowEachM3h} m³/h <span class="muted">${pumps.motorKw} kW</span></td></tr>
          <tr><td>Buffer tank</td><td><code>V_buffer = ${nf(c.designCoolingKw, 1)} kW × ${nf(inputs.cooling.bufferLitresPerKw, 0)} L/kW = ${n0(Math.round(c.designCoolingKw * inputs.cooling.bufferLitresPerKw))} L</code> → next standard tank</td><td>${n0(c.buffer.litres)} L <span class="muted">(${nf(c.buffer.m3, 1)} m³)</span></td></tr>
          <tr><td>Chilled-water header</td><td><code>D = √(4Q ÷ (π × v))</code> at ${nf(inputs.cooling.chwPipeTargetVelocityMs, 1)} m/s target = ${nf(chw.pipe.theoreticalIdMm, 1)} mm; select next DN with v ≤ ${nf(chw.pipe.maxVelocityMs, 1)} m/s</td><td>DN${chw.pipe.selectedDnMm} <span class="muted">@ ${chw.pipe.selectedVelocityMs} m/s</span></td></tr>
        </tbody>
      </table>
    </div>

    <h3>3.2 Condenser side, cooling tower &amp; make-up water</h3>
    <div class="table-wrap">
      <table class="calc-table">
        <thead><tr><th>Step</th><th>Formula / relationship</th><th>Result</th></tr></thead>
        <tbody>
          <tr><td>Condenser heat rejection at design</td><td><code>Q_cond = Q_design × (1 + 1 ÷ COP) = ${nf(c.designCoolingKw, 1)} × (1 + 1 ÷ ${ch.cop})</code></td><td>${nf(cond.heatDesignKw, 1)} kW <span class="muted">(${nf(cond.heatDesignTr, 1)} TR)</span></td></tr>
          <tr><td>Full-duty heat rejection</td><td><code>Q_cond,full = ${nf(ch.dutyCapacityKw, 1)} kW × (1 + 1 ÷ ${ch.cop})</code>; all ${ch.totalUnits} chillers at full load ${n0(cond.heatInstalledKw)} kW</td><td>${nf(cond.heatDutyKw, 1)} kW <span class="muted">(${nf(cond.heatDutyTr, 1)} TR)</span></td></tr>
          <tr><td>Condenser-water design flow</td><td><code>V̇_cond = Q_cond × 3600 ÷ (4.186 × ${nf(cond.deltaTK, 1)} × 1000)</code></td><td>${nf(cond.flowDesignM3h, 1)} m³/h</td></tr>
          <tr><td>Condenser-water full-duty flow</td><td><code>V̇_cond,full = ${nf(cond.heatDutyKw, 1)} × 3600 ÷ (4.186 × ${nf(cond.deltaTK, 1)} × 1000)</code></td><td>${nf(cond.flowDutyM3h, 1)} m³/h</td></tr>
          <tr><td>Cooling-tower cell selection</td><td><code>Q_cond,full × (1 + ${nf(tow.marginPct, 0)}%) ÷ 3.51685 ÷ ${tow.duty} = ${nf(tow.requiredCellTr, 1)} TR</code> → next standard cell</td><td>${tow.total} × ${tow.cellTr} TR <span class="muted">${tow.duty}D + ${tow.standby}S</span></td></tr>
          <tr><td>Cooling-tower rated flow &amp; fans</td><td>Rated cell flow from ${tow.cellTr} TR × 3.51685 kW/TR and ΔT ${nf(cond.deltaTK, 1)} K; fan kW from standard table</td><td>${nf(tow.cellRatedFlowM3h, 1)} m³/h per cell <span class="muted">${tow.fanKwEach} kW fan</span></td></tr>
          <tr><td>Cooling-tower approach check</td><td><code>approach = T_cond,leaving − T_wb = ${nf(cond.leavingC, 1)} − ${nf(cond.ambientWbC, 1)}</code>; minimum recommended ${nf(inputs.cooling.towerApproachMinK, 1)} K</td><td>${nf(tow.approachK, 1)} K <span class="muted">${tow.designConditionsMet ? 'within limit' : 'BELOW LIMIT'}</span></td></tr>
          <tr><td>Condenser-water pump</td><td><code>P_shaft = 9.81 × ${cp.flowEachM3h} × ${cp.headM} ÷ (3600 × ${(pumps.efficiencyPct / 100).toFixed(2)}) = ${cp.shaftKw} kW</code> → ${cp.motorKw} kW motor; one pump per duty tower cell</td><td>${cp.total} × ${cp.flowEachM3h} m³/h <span class="muted">${cp.motorKw} kW</span></td></tr>
          <tr><td>Condenser-water header</td><td><code>D = √(4Q ÷ (π × v))</code> at ${nf(inputs.cooling.condenserPipeTargetVelocityMs, 1)} m/s target = ${nf(cond.pipe.theoreticalIdMm, 1)} mm; select next DN with v ≤ ${nf(cond.pipe.maxVelocityMs, 1)} m/s</td><td>DN${cond.pipe.selectedDnMm} <span class="muted">@ ${cond.pipe.selectedVelocityMs} m/s</span></td></tr>
          <tr><td>Evaporation</td><td><code>E = V̇_cond,full × 0.01 × (ΔT_cond ÷ 5.5 K)</code></td><td>${w.evaporationM3h} m³/h</td></tr>
          <tr><td>Drift</td><td><code>D = 0.0002 × V̇_cond,full</code> (0.02% of circulating flow)</td><td>${w.driftM3h} m³/h</td></tr>
          <tr><td>Blowdown</td><td><code>B = E ÷ (COC − 1) − D</code> with COC ${w.towerCop}</td><td>${w.blowdownM3h} m³/h</td></tr>
          <tr><td>Make-up water</td><td><code>M = E + D + B</code>; daily ${nf(w.makeupDailyM3, 1)} m³/day; annual ${n0(w.makeupAnnualM3)} m³/yr at ${nf(en.loadFactorPct, 0)}% load factor</td><td>${w.makeupM3h} m³/h</td></tr>
        </tbody>
      </table>
    </div>

    <h3>3.3 Why water-cooled chillers?</h3>
    <p>A water-cooled plant adds condenser pumps, cooling-tower cells and water treatment, but it reduces compressor power substantially at design and part load. The comparison below is indicative and only for selection rationale; an air-cooled option should be quoted by vendors before a final decision.</p>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Indicative comparison at design</th><th class="num">Water-cooled (selected)</th><th class="num">Air-cooled alternative*</th><th>Comment</th></tr></thead>
        <tbody>
          <tr><td>Chiller COP assumption</td><td class="num">${ch.cop}</td><td class="num">${airCooledCop.toFixed(1)}</td><td>Air-cooled at ${nf(cond.ambientDbC, 0)}°C ambient; water-cooled at ${nf(cond.enteringC, 0)}°C entering condenser water.</td></tr>
          <tr><td>Chiller input at design cooling load</td><td class="num">${nf(ch.designInputKw, 1)} kW</td><td class="num">${nf(airCooledChillerKw, 1)} kW</td><td>${nf(c.designCoolingKw, 1)} kW ÷ COP.</td></tr>
          <tr><td>Heat-rejection auxiliaries at design</td><td class="num">${nf(cp.designKw + tow.fanDesignKw, 1)} kW</td><td class="num">0 kW</td><td>Condenser pumps + tower fans (water-cooled); condenser fans are inside the air-cooled COP.</td></tr>
          <tr><td>Chilled-water pumps at design</td><td class="num">${nf(pumps.designKw, 1)} kW</td><td class="num">${nf(pumps.designKw, 1)} kW</td><td>Same chilled-water distribution in both cases.</td></tr>
          <tr><td>Total central cooling-plant power</td><td class="num"><strong>${nf(plant.designKw, 1)} kW</strong></td><td class="num"><strong>${nf(airCooledPlantKw, 1)} kW</strong></td><td>Water-cooled saves ≈ ${nf(airCooledPlantKw - plant.designKw, 1)} kW at design (${pct(airCooledPlantKw - plant.designKw, airCooledPlantKw)}).</td></tr>
          <tr><td>Indicative annual electricity</td><td class="num">${nf(en.chillerPlantAnnualKwh / 1000, 1)} MWh/yr</td><td class="num">${nf(airCooledAnnualKwh / 1000, 1)} MWh/yr</td><td>Both at ${nf(en.loadFactorPct, 0)}% average load and part-load factor ${nf(inputs.cooling.coolingPartLoadFactor, 2)}.</td></tr>
          <tr><td>Indicative energy + water balance</td><td class="num">${money(en.chillerEnergyCost + en.waterAnnualCost)}/yr</td><td class="num">${money(airCooledAnnualKwh * en.tariffUsdPerKwh)}/yr</td><td>Water-cooled net benefit ≈ ${money(netSavingsUsd)}/yr in this simple comparison before any water-treatment chemical cost differences.</td></tr>
        </tbody>
      </table>
    </div>
    <p class="small muted">*Air-cooled alternative assumes COP ${airCooledCop.toFixed(1)} at ${nf(cond.ambientDbC, 0)}°C ambient, the same chilled-water pumps and the same annual load/part-load factors. It excludes any cost difference for roof/yard space, sound attenuation or condenser fans beyond the COP assumption. Concept only.</p>

    <h3>3.4 Selected chilled-water &amp; heat-rejection equipment</h3>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Tag</th><th>Equipment</th><th>Specification</th><th class="num">Qty</th><th>Duty / standby</th></tr></thead>
        <tbody>
          ${r.equipmentSchedule.filter((x) => x.tag.startsWith('CH-') || x.tag.startsWith('CHWP') || x.tag.startsWith('CWP') || x.tag.startsWith('CT-') || x.tag.startsWith('BUF') || x.tag.startsWith('HYD')).map((x) => `<tr><td class="tag-cell">${esc(x.tag)}</td><td><strong>${esc(x.item)}</strong></td><td class="spec-cell">${esc(x.spec)}</td><td class="num">${x.qty}</td><td>${esc(x.dutyStandby)}</td></tr>`).join('')}
        </tbody>
      </table>
    </div>

    <h3>3.5 Distribution, water treatment &amp; control philosophy</h3>
    <div class="grid-2">
      <div class="card">
        <h4>Hydronic distribution</h4>
        <ul>
          <li>Chilled-water header DN${chw.pipe.selectedDnMm} (${chw.pipe.selectedVelocityMs} m/s at design flow); condenser-water header DN${cond.pipe.selectedDnMm} (${cond.pipe.selectedVelocityMs} m/s). Branch mains DN80–100 to production lines; machine/MTC drops DN25–50 with isolation valves, strainers, thermometers and pressure gauges.</li>
          <li>Closed-cell elastomeric or PUF insulation with continuous vapour barrier on all chilled-water pipes, valves and fittings; UV-resistant cladding outdoors.</li>
          <li>Buffer tank ${n0(c.buffer.litres)} L, expansion vessel ~${c.buffer.expansionTankL} L, air separator, dirt strainers, chemical dosing pot and side-stream filter.</li>
          <li>Variable-primary pumping: duty pumps modulated by differential pressure at the hydraulically remotest machine; standby pump auto-starts on failure; lead/lag rotation at least weekly.</li>
          <li>Water treatment: closed-loop inhibitor and pH control; cooling-water scale/corrosion inhibitor, biocide programme, conductivity-based blowdown at COC ${w.towerCop}, softened make-up and monthly water testing.</li>
        </ul>
      </div>
      <div class="card">
        <h4>Chiller-plant control sequence (outline)</h4>
        <ol>
          <li>Enable plant on BMS command or schedule; confirm chilled-water flow and buffer-tank level before starting a chiller.</li>
          <li>Stage chillers/pumps on leaving-water temperature and load: lead chiller + lead pump first, lag chiller when load exceeds ~80–90% for a set time; equalise running hours.</li>
          <li>Start condenser-water pump and tower fan before chiller; modulate tower fans on condenser leaving-water temperature (reset with wet-bulb where available).</li>
          <li>Stop in reverse sequence with minimum-run and minimum-stop timers; protect against low flow, low load and rapid cycling.</li>
          <li>Alarm and trend all key points: CHW supply/return, condenser entering/leaving, flows, pressures, power, run status, faults, buffer level and make-up meter; keep a local HMI independent of the central BMS.</li>
        </ol>
      </div>
    </div>
  </section>

  <!-- ================================================================ -->
  <section class="section">
    <h2><span class="num">04</span> Compressed-air system</h2>
    <p>The compressed-air system uses ${ac.total} oil-flooded rotary screw compressors with VFD control, ${ac.duty} duty and ${ac.standby} standby, feeding refrigerated dryers, pre/coalescing filters, receivers and a DN${pipe.ringMainDnMm} ring main. The plant is designed for ${nf(a.pressureBar, 1)} bar(g) plant air and general-purpose air quality to ISO 8573-1:2010 Class 2.4.1 (particles class 2, water class 4 / +3°C pressure dew point, oil class 1).</p>

    <h3>4.1 Sizing calculation trail</h3>
    <div class="table-wrap">
      <table class="calc-table">
        <thead><tr><th>Step</th><th>Formula / relationship</th><th>Result</th></tr></thead>
        <tbody>
          <tr><td>Running air demand</td><td><code>Q_run = Σ (machine air demand × utilisation)</code></td><td>${nf(a.runningNm3Min, 2)} Nm³/min</td></tr>
          <tr><td>Leakage allowance</td><td><code>Q_leak = Q_run × ${nf(a.leakagePct, 0)}%</code></td><td>${nf(a.leakageNm3Min, 2)} Nm³/min</td></tr>
          <tr><td>Future expansion</td><td><code>Q_future = (Q_run + Q_leak) × ${nf(a.futurePct, 0)}%</code></td><td>${nf(a.futureNm3Min, 2)} Nm³/min</td></tr>
          <tr><td>Design FAD</td><td><code>Q_design = Q_run + Q_leak + Q_future</code>; × 35.3147 = CFM</td><td>${nf(a.designNm3Min, 2)} Nm³/min <span class="muted">(${n0(a.designCfm)} CFM)</span></td></tr>
          <tr><td>Compressor duty (N+1)</td><td><code>n_duty = ⌈Q_design ÷ FAD_each⌉ = ⌈${nf(a.designNm3Min, 2)} ÷ ${ac.fadEachM3Min}⌉ = ${ac.duty}</code>; +${ac.standby} standby</td><td>${ac.total} × ${ac.kwEach} kW</td></tr>
          <tr><td>Compressor capacity &amp; spare</td><td><code>Q_duty = ${ac.duty} × ${ac.fadEachM3Min} = ${nf(ac.dutyCapacityM3Min, 2)} Nm³/min</code>; spare = (${nf(ac.dutyCapacityM3Min, 2)} ÷ ${nf(a.designNm3Min, 2)} − 1)</td><td>+${nf(ac.sparePct, 1)}% spare</td></tr>
          <tr><td>Compressor power</td><td><code>P_design = Q_design × specific power = ${nf(a.designNm3Min, 2)} × (${ac.kwEach} ÷ ${ac.fadEachM3Min}) = ${nf(ac.designKw, 1)} kW</code>; full duty ${nf(ac.fullDutyKw, 1)} kW</td><td>${nf(ac.designKw, 1)} kW <span class="muted">at design</span></td></tr>
          <tr><td>Dryer selection</td><td><code>n_dryer = ⌈${nf(ac.dutyCapacityM3Min, 2)} ÷ ${dry.capacityM3Min}⌉ = ${dry.duty}</code>; +${dry.standby} standby; ${dry.kwEach} kW each</td><td>${dry.total} × ${dry.capacityM3Min} m³/min</td></tr>
          <tr><td>Air filtration</td><td>Pre-filter 3 µm + coalescing/oil-removal filter 0.01 µm (0.01 mg/m³) per compressor, with bypass and differential-pressure indicators</td><td>ISO 8573-1 Class 2.4.1</td></tr>
          <tr><td>Receiver storage</td><td><code>V = ${rec.qty} × ${rec.volumeEachM3} m³ = ${rec.totalM3} m³ = ${n0(rec.totalM3 * 1000)} L</code>; ${n0(rec.totalM3 * 1000)} ÷ ${nf(ac.dutyCapacityM3Min, 1)} = ${rec.litresPerM3Min} L/(m³/min FAD)</td><td>${rec.qty} × ${rec.volumeEachM3} m³ <span class="muted">10 bar</span></td></tr>
          <tr><td>Piping — actual flow</td><td><code>Q_actual = (${nf(a.designNm3Min, 2)} ÷ (${nf(a.pressureBar, 1)} + 1.013)) ÷ 60</code></td><td>${pipe.flowActualM3s} m³/s</td></tr>
          <tr><td>Piping — diameter</td><td><code>D = √(4Q ÷ (π × ${pipe.targetVelocityMs} m/s)) = ${pipe.theoreticalIdMm} mm</code> → select DN at velocity ≤ ${pipe.targetVelocityMs} m/s; one size up for ring main</td><td>DN${pipe.selectedDnMm} header · DN${pipe.ringMainDnMm} ring</td></tr>
          <tr><td>Distribution velocities</td><td>DN${pipe.selectedDnMm} header ${pipe.velocityMs} m/s; DN${pipe.ringMainDnMm} ring main ${pipe.ringVelocityMs} m/s; drops DN25, machine branches DN15–20</td><td>≤ ${pipe.targetVelocityMs} m/s target</td></tr>
          <tr><td>Heat to compressor room</td><td><code>Q_heat = full-duty compressor power × ${nf(inputs.air.compressor.heatToRoomFraction, 2)} = ${nf(ac.fullDutyKw, 1)} × ${nf(inputs.air.compressor.heatToRoomFraction, 2)}</code></td><td>${nf(vent.heatToRoomKw, 1)} kW</td></tr>
          <tr><td>Room ventilation air</td><td><code>V̇ = (Q_heat × 3600) ÷ (1.2 × 1.005 × ${inputs.air.ventilation.deltaTK}) = (${nf(vent.heatToRoomKw, 1)} × 3600) ÷ 12.06</code></td><td>${n0(vent.airflowM3h)} m³/h</td></tr>
          <tr><td>Exhaust fans</td><td><code>n_fans = ⌈${n0(vent.airflowM3h)} ÷ ${n0(vent.fanM3H)}⌉ = ${vent.fanDuty}</code> duty + ${vent.fanStandby} standby; ${vent.fanKw} kW each</td><td>${vent.fanTotal} × ${n0(vent.fanM3H)} m³/h</td></tr>
        </tbody>
      </table>
    </div>

    <h3>4.2 Selected compressed-air equipment</h3>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Tag</th><th>Equipment</th><th>Specification</th><th class="num">Qty</th><th>Duty / standby</th></tr></thead>
        <tbody>
          ${r.equipmentSchedule.filter((x) => x.tag.startsWith('AC-') || x.tag.startsWith('DRY') || x.tag.startsWith('FLT') || x.tag.startsWith('REC') || x.tag.startsWith('COND') || x.tag.startsWith('FAN')).map((x) => `<tr><td class="tag-cell">${esc(x.tag)}</td><td><strong>${esc(x.item)}</strong></td><td class="spec-cell">${esc(x.spec)}</td><td class="num">${x.qty}</td><td>${esc(x.dutyStandby)}</td></tr>`).join('')}
        </tbody>
      </table>
    </div>

    <h3>4.3 Distribution, storage &amp; controls</h3>
    <div class="grid-2">
      <div class="card">
        <h4>Ring main &amp; point of use</h4>
        <ul>
          <li>Galvanised steel or aluminium DN${pipe.ringMainDnMm} ring main around the production hall; DN25 drops with isolation valves and drain legs; DN15–20 final branches with filter-regulator-lubricator units where required.</li>
          <li>Slope mains 1:100 away from compressors with automatic drains at low points; avoid dead legs and minimise elbows; support and flexible connections at compressors.</li>
          <li>Receivers ${rec.qty} × ${rec.volumeEachM3} m³ (10 bar design) with safety relief valves, pressure gauges, automatic drains and oil-water separators for condensate.</li>
          <li>Target pressure drop ≤ 0.3 bar from receiver to the farthest machine; pressure at the farthest machine ≥ 6.5 bar(g) with compressor discharge at ${nf(a.pressureBar, 1)} bar(g).</li>
        </ul>
      </div>
      <div class="card">
        <h4>Control &amp; monitoring</h4>
        <ol>
          <li>Master pressure control at the receiver/ring main: trim compressor on VFD to hold header pressure; fixed-speed duty compressor base-loads and lag/standby units start as demand rises; rotate duty weekly.</li>
          <li>Dryers run whenever their associated compressor runs, with a bypass for service; dew-point sensor and high-dew-point alarm on the header.</li>
          <li>Compressor-room exhaust fans interlocked with compressors, high-room-temperature alarm, low-level inlet louvres and CO/CH₄ monitoring if oil-mist or fuel risk assessment requires.</li>
          <li>Meter compressor kWh, flow (Nm³/min), pressure and dew point; quarterly ultrasonic leak surveys should keep leakage at or below the ${nf(a.leakagePct, 0)}% design allowance.</li>
        </ol>
      </div>
    </div>
  </section>

  <!-- ================================================================ -->
  <section class="section">
    <h2><span class="num">05</span> Electrical demand, transformer &amp; standby power</h2>
    <p>Electrical demand is built from the 26-IMM connected load plus central utilities and provisional building services. Motor and heater loads are diversified; the chiller plant is taken at full-duty rated input and the compressed-air plant at design operating power. Power factor is corrected from ${e.pfBefore.toFixed(2)} to ${e.pfTarget.toFixed(2)} with a detuned automatic bank before transformer sizing.</p>

    <h3>5.1 Load schedule</h3>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Load category</th><th class="num">Connected kW</th><th class="num">Demand factor</th><th class="num">Demand kW</th><th>Share of maximum demand</th></tr></thead>
        <tbody>${loadRows}</tbody>
        <tfoot><tr><td>Total plant load</td><td class="num">${nf(e.connectedKw, 1)}</td><td class="num">${e.overallDiversity.toFixed(3)}</td><td class="num">${nf(e.demandKw, 1)}</td><td class="num">100.0%</td></tr></tfoot>
      </table>
    </div>
    <p class="small muted">Chiller-plant connected = ${nf(c.plant.installedKw, 1)} kW (${n0(ch.installedInputKw)} kW chillers + ${nf(pumps.installedKw, 1)} kW CHW pumps + ${nf(cp.installedKw, 1)} kW condenser pumps + ${nf(tow.fanInstalledKw, 1)} kW tower fans); demand = ${nf(c.plant.dutyRatedKw, 1)} kW (two duty chillers at full load + duty pumps + duty tower fans). Compressed-air connected = ${nf(a.plant.installedKw, 1)} kW; demand = ${nf(a.plant.operatingKw, 1)} kW at design FAD. Building connected = ${nf(inputs.electrical.buildingConnectedKw, 0)} kW × DF ${nf(inputs.electrical.buildingDemandFactor, 2)}.</p>

    <h3>5.2 Transformer, power-factor correction &amp; incoming supply</h3>
    <div class="table-wrap">
      <table class="calc-table">
        <thead><tr><th>Step</th><th>Formula / relationship</th><th>Result</th></tr></thead>
        <tbody>
          <tr><td>Maximum demand</td><td>Σ (connected kW × demand factor) with calculated utility demands per Section 5.1</td><td>${nf(e.demandKw, 1)} kW</td></tr>
          <tr><td>Apparent power before PFC</td><td><code>S_before = P_demand ÷ PF_before = ${nf(e.demandKw, 1)} ÷ ${e.pfBefore.toFixed(2)}</code></td><td>${nf(e.kvaBefore, 1)} kVA</td></tr>
          <tr><td>Required capacitor bank</td><td><code>Q_c = P_demand × (tan φ₁ − tan φ₂)</code> with PF ${e.pfBefore.toFixed(2)} → ${e.pfTarget.toFixed(2)} = ${nf(e.pfCorrectionKvarRequired, 1)} kvar; round up to standard 25 kvar steps</td><td>${n0(e.pfCorrectionKvar)} kvar</td></tr>
          <tr><td>Apparent power after PFC</td><td><code>S_after = P_demand ÷ PF_target = ${nf(e.demandKw, 1)} ÷ ${e.pfTarget.toFixed(2)}</code></td><td>${nf(e.kvaCorrected, 1)} kVA</td></tr>
          <tr><td>Required transformer rating</td><td><code>S_req = S_after × (1 + ${nf(e.transformerSparePctRequired, 0)}% spare)</code>; next standard rating selected</td><td>${nf(e.transformerRequiredKva, 1)} kVA → ${n0(e.transformerKva)} kVA</td></tr>
          <tr><td>Transformer loading</td><td><code>${nf(e.kvaCorrected, 1)} ÷ ${n0(e.transformerKva)}</code> at design demand</td><td>${nf(e.transformerLoadPct, 1)}% <span class="muted">(${nf(e.transformerSparePctActual, 1)}% spare)</span></td></tr>
          <tr><td>Main incomer / busbar</td><td><code>I = S_transformer × 1000 ÷ (√3 × 415 V) = ${n0(e.transformerKva)} × 1000 ÷ 718.9</code>; next standard ACB rating</td><td>${n0(e.mainIncomerA)} A ACB / busbar</td></tr>
          <tr><td>Design demand current</td><td><code>I_demand = ${nf(e.kvaCorrected, 1)} × 1000 ÷ (√3 × 415 V)</code></td><td>${n0(e.demandCurrentA)} A</td></tr>
        </tbody>
      </table>
    </div>

    <h3>5.3 Standby generator (essential loads)</h3>
    <div class="table-wrap">
      <table class="calc-table">
        <thead><tr><th>Item</th><th>Formula / scope</th><th>Result</th></tr></thead>
        <tbody>
          <tr><td>Essential building services</td><td>Emergency lighting, controls/BMS, fire pump, security/IT, offices — provisional portion</td><td>${nf(ess.buildingKw, 1)} kW</td></tr>
          <tr><td>One chiller train</td><td>1 chiller (${nf(ch.fullLoadInputKwEach, 1)} kW) + 1 CHW pump (${pumps.motorKw} kW) + 1 condenser pump (${cp.motorKw} kW) + 1 tower fan (${tow.fanKwEach} kW)</td><td>${nf(ess.oneChillerTrainKw, 1)} kW</td></tr>
          <tr><td>One compressor + dryer</td><td>${ac.kwEach} kW compressor + ${dry.kwEach} kW dryer</td><td>${nf(ess.oneCompressorTrainKw, 1)} kW</td></tr>
          <tr><td>Total essential load</td><td>Sum of the above</td><td>${nf(ess.essentialKw, 1)} kW</td></tr>
          <tr><td>Required DG rating</td><td><code>S_dg = (essential kW ÷ ${nf(inputs.electrical.dgPowerFactor, 2)}) × ${nf(inputs.electrical.dgSizingMargin, 2)} margin</code>; next standard rating</td><td>${nf(ess.requiredKva, 1)} kVA → ${n0(ess.dgKva)} kVA</td></tr>
          <tr><td>Selected standby DG</td><td>${n0(ess.dgKva)} kVA at ${nf(inputs.electrical.dgRatedPf, 2)} PF = ${n0(ess.dgKw)} kW; loading at essential load</td><td>${nf(ess.loadPct, 1)}%</td></tr>
        </tbody>
      </table>
    </div>
    <div class="callout callout--amber"><strong>Standby scope:</strong> the DG is sized for essential building loads plus one chiller train and one compressor/dryer. It does not back up all 26 IMMs or full production. If full-production standby is required, the generator would need to approach the main transformer rating (${n0(e.transformerKva)} kVA) with a much larger fuel tank, exhaust and footprint; that is outside this concept.</div>

    <h3>5.4 Electrical design notes</h3>
    <ul>
      <li><strong>Supply &amp; metering:</strong> 11 kV incoming with VCB, CT/PT, protection relay and tariff meter; 1,600 kVA ONAN Dyn11 transformer with off-load tap changer; main LT ACB and ${n0(e.mainIncomerA)} A busbar. Confirm fault level, impulse level and protection settings from the utility fault-MVA letter.</li>
      <li><strong>Motor starting:</strong> VFDs on chillers, pumps, tower fans, compressors and dryers limit starting current; verify the largest direct-on-line motor starting with other loads running and set under-voltage/restart philosophy accordingly.</li>
      <li><strong>Harmonics &amp; power factor:</strong> VFDs and rectifiers inject harmonics. Use detuned reactors on the APFC steps, check THDi at the main incomer and add active/passive filters if the utility or transformer loading requires it. Do not over-correct leading PF at light load; use a PF controller with target and step limits.</li>
      <li><strong>MCCs &amp; cabling:</strong> MCC-01 for IMM auxiliary feeders and MCC-02 for central utilities; separate power and control cabling; Type-2 coordination for motor starters; cable sizing, derating and short-circuit withstand to be confirmed in detailed design.</li>
      <li><strong>Earthing &amp; lightning:</strong> TN-S/TN-C-S earthing with earth grid, equipotential bonding of tanks/pipes/panels, surge protection at HT/LT and dedicated clean earth for controls/BMS. Measure earth resistance and lightning continuity at commissioning.</li>
      <li><strong>Generator interface:</strong> AMF panel with mechanical and electrical interlocks to prevent paralleling with the grid, essential-bus selector, load shedding of non-essential feeders, fuel day tank/bund and exhaust routed away from air intakes and openings.</li>
    </ul>
  </section>

  <!-- ================================================================ -->
  <section class="section">
    <h2><span class="num">06</span> Energy, water &amp; operating cost</h2>
    <p>The operating estimate covers central utility electricity and cooling-tower make-up water only. Machine-side process energy, labour, consumables and overheads are excluded. Annual energy = design plant power × annual hours × average load factor × part-load factor.</p>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Operating estimate</th><th>Assumption / formula</th><th class="num">Annual value</th><th class="num">Annual cost (USD)</th></tr></thead>
        <tbody>
          <tr><td>Chiller plant electricity</td><td>${nf(plant.designKw, 1)} kW at design × ${n0(en.annualHours)} h × ${nf(en.loadFactorPct, 0)}% load × ${nf(inputs.cooling.coolingPartLoadFactor, 2)} part-load factor</td><td class="num">${n0(en.chillerPlantAnnualKwh)} kWh</td><td class="num">${money(en.chillerEnergyCost)}</td></tr>
          <tr><td>Compressed-air plant electricity</td><td>${nf(a.plant.operatingKw, 1)} kW at design × ${n0(en.annualHours)} h × ${nf(en.loadFactorPct, 0)}% load × ${nf(inputs.air.partLoadFactor, 2)} part-load factor</td><td class="num">${n0(en.airPlantAnnualKwh)} kWh</td><td class="num">${money(en.airEnergyCost)}</td></tr>
          <tr><td>Cooling-tower make-up water</td><td>${w.makeupM3h} m³/h × ${n0(en.annualHours)} h × ${nf(en.loadFactorPct, 0)}% load × $${en.waterCostUsdPerM3.toFixed(2)}/m³</td><td class="num">${n0(en.makeupAnnualM3)} m³</td><td class="num">${money(en.waterAnnualCost)}</td></tr>
        </tbody>
        <tfoot>
          <tr><td>Total utility energy &amp; OPEX</td><td>${nf(en.utilityAnnualKwh / 1000, 1)} MWh/yr electricity + ${n0(en.makeupAnnualM3)} m³/yr water</td><td class="num">${n0(en.utilityAnnualKwh)} kWh</td><td class="num">${money(en.totalAnnualOpex)}</td></tr>
        </tfoot>
      </table>
    </div>
    <div class="grid-3">
      <div class="card"><h4>Cost structure</h4><p>Electricity is <strong>${pct(energyCost, en.totalAnnualOpex)}</strong> of the annual utility OPEX; make-up water is <strong>${pct(en.waterAnnualCost, en.totalAnnualOpex)}</strong>. Chiller-plant electricity is ${pct(en.chillerEnergyCost, energyCost)} of energy cost and compressed air ${pct(en.airEnergyCost, energyCost)}.</p></div>
      <div class="card"><h4>Currency view</h4><p>At ৳${en.fxBdtPerUsd}/USD, annual utility OPEX is about <strong>${lakh(en.totalAnnualOpex * en.fxBdtPerUsd)}</strong>; the budget midpoint of ${money(b.totalMid)} is about <strong>${lakh(b.totalMidBdt)}</strong> (${taka(b.totalMidBdt)}).</p></div>
      <div class="card"><h4>Carbon indicator</h4><p>Central-plant electricity of ${nf(en.utilityAnnualKwh / 1000, 1)} MWh/yr corresponds to about <strong>${n0(en.co2Tonnes)} t CO₂e/yr</strong> using an indicative grid factor of 0.62 kg CO₂e/kWh. Use the local grid factor for reporting.</p></div>
    </div>
    <h3>6.1 Main sensitivities</h3>
    <ul>
      <li><strong>Average load factor:</strong> a 10-percentage-point change (e.g. ${nf(en.loadFactorPct, 0)}% → ${nf(en.loadFactorPct + 10, 0)}%) changes annual energy and energy cost by about 17%. Use real production and shift data when available.</li>
      <li><strong>Part-load efficiency:</strong> VFD chillers, pumps, tower fans and compressors perform best at part load when sequenced correctly; poor sequencing can erase much of the water-cooled advantage shown in Section 3.3.</li>
      <li><strong>Compressed-air leakage:</strong> leakage is ${nf(a.leakagePct, 0)}% of running demand in the base case. Every 5 percentage points of leakage is roughly ${nf(a.runningNm3Min * 0.05, 2)} Nm³/min and about ${money(a.runningNm3Min * 0.05 * ac.specificPower * en.annualHours * annualLoadFactor * inputs.air.partLoadFactor * en.tariffUsdPerKwh)}/yr in energy at the design specific power.</li>
      <li><strong>Condenser fouling:</strong> a 1–2 K rise in condenser approach materially increases chiller power; tube cleaning and water treatment are the cheapest efficiency measures in the plant.</li>
      <li><strong>Tariff:</strong> energy cost scales linearly with the all-in tariff; time-of-use tariffs or demand charges would require a more detailed dispatch model.</li>
    </ul>
  </section>

  <!-- ================================================================ -->
  <section class="section">
    <h2><span class="num">07</span> Major equipment schedule</h2>
    <p>Concept equipment schedule for vendor enquiries. Final model selections, dimensions, weights, sound levels, electrical data and performance must be confirmed by vendors against the design basis.</p>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Tag</th><th>Equipment</th><th>Concept specification</th><th class="num">Qty</th><th>Duty / standby</th><th class="num">kW each</th></tr></thead>
        <tbody>${equipmentRows}</tbody>
      </table>
    </div>
    <div class="callout callout--blue"><strong>Interface notes:</strong> all duty/standby equipment must be piped/ducted so any unit can be isolated while the plant continues running. Chillers, pumps and compressors need flexible connections, isolation valves, pressure gauges, thermometers/flow switches and drains. Final starter/VFD, cable and breaker sizes are by the electrical engineer.</div>
  </section>

  <!-- ================================================================ -->
  <section class="section">
    <h2><span class="num">08</span> Budget estimate</h2>
    <div class="kpi-mini">
      <div><span>Low estimate</span><strong>${money(b.totalLow)}</strong><small>≈ ${lakh(b.totalLowBdt)}</small></div>
      <div><span>Midpoint</span><strong>${money(b.totalMid)}</strong><small>≈ ${lakh(b.totalMidBdt)} · includes ${nf(b.contingencyPct, 0)}% contingency</small></div>
      <div><span>High estimate</span><strong>${money(b.totalHigh)}</strong><small>≈ ${lakh(b.totalHighBdt)}</small></div>
      <div><span>FX assumption</span><strong>৳${b.bom.length ? en.fxBdtPerUsd : 120}/USD</strong><small>Editable in the live model; BDT figures are indicative</small></div>
    </div>
    <p>The budget covers the central utility package only. The single largest items are the chillers, cooling-tower cells, electrical infrastructure, piping/installation and utility-area civil works. Ranges are order-of-magnitude 2026 estimates for a South-Asian light-engineering project and must be replaced with vendor quotations.</p>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Category</th><th>Line item</th><th class="num">Qty</th><th>Unit</th><th class="num">Low (USD)</th><th class="num">High (USD)</th></tr></thead>
        <tbody>${budgetRows}</tbody>
        <tfoot>
          <tr><td colspan="4">Subtotal before contingency</td><td class="num">${money(b.subtotalLow)}</td><td class="num">${money(b.subtotalHigh)}</td></tr>
          <tr><td colspan="4">Contingency (${nf(b.contingencyPct, 0)}%)</td><td class="num">${money(b.contingencyLow)}</td><td class="num">${money(b.contingencyHigh)}</td></tr>
          <tr><td colspan="4">Total utility budget — USD (rounded up to nearest $5,000)</td><td class="num">${money(b.totalLow)}</td><td class="num">${money(b.totalHigh)}</td></tr>
          <tr><td colspan="4">Equivalent total — BDT at ৳${en.fxBdtPerUsd}/USD</td><td class="num">${taka(b.totalLowBdt)}</td><td class="num">${taka(b.totalHighBdt)}</td></tr>
        </tfoot>
      </table>
    </div>
    <div class="callout callout--amber"><strong>Exclusions:</strong> VAT, customs duty and taxes; land; main factory building and architectural finishes; the 26 IMMs; mould temperature controllers; hopper dryers, loaders, robots and granulators; HT utility connection charges/deposits; financing cost; owner's contingency; operational labour and consumables. Utility-area civil works included here cover only chiller/compressor/electrical rooms, plinths, trenches, cooling-tower basin/yard and DG yard allowance.</div>
  </section>

  <!-- ================================================================ -->
  <section class="section">
    <h2><span class="num">09</span> Concept layout &amp; utility routing</h2>
    <p>The layout below is a non-scaled block plan to show adjacencies and utility flows, not a construction drawing. Final room sizes, clearances and structural openings must be developed by the architect and structural engineer with vendor drawings.</p>

    <div class="layout" aria-label="Concept block layout">
      <div class="lay lay-util"><strong>Utility block — 30 × 8 m (240 m²)</strong>Chiller room 12 × 8 m (3 chillers, pumps, buffer tank, dosing/filter) · Compressor room 10 × 8 m (3 compressors, dryers, filters, 2 receivers) · Electrical room 8 × 8 m (LT panel, MCC-01/02, APFC, AMF panel).<small>Rear wall: low-level compressor-room inlet louvres; exhaust fans high on opposite wall. Floor drains and plinths throughout.</small></div>
      <div class="lay lay-tower"><strong>Cooling-tower yard &amp; DG</strong>14 × 10 m tower yard: 3 cells + basin + make-up/treatment; downwind of air intakes. DG 320 kVA and transformer in separate fenced yards with fire separation and bunding.<small>Heavy equipment access route for deliveries and future replacement.</small></div>
      <div class="lay lay-prod"><strong>Production hall — 60 × 30 m (1,800 m²)</strong>26 IMMs in three lines with central aisles, mould-change area and WIP. CHW/condenser branches run in high-level pipe racks; compressed-air ring main at 4–5 m; cable trays segregated.
        <div class="machine-dots">${machineDots}</div>
        <div class="dot-legend"><span><i class="mdot mdot--AE"></i>All-electric (${typeMap.AE.count})</span><span><i class="mdot mdot--SH"></i>Servo-hydraulic (${typeMap.SH.count})</span><span><i class="mdot mdot--H"></i>Hydraulic (${typeMap.H.count})</span></div>
      </div>
      <div class="lay lay-store"><strong>Raw material, mould store &amp; finished goods</strong>15 × 8 m annex allowance; loading dock; dry-material storage; mould rack near overhead crane area.<small>Keep resin away from compressors, DG exhaust and tower drift.</small></div>
      <div class="lay lay-office"><strong>Office, QC lab &amp; admin</strong>12 × 8 m (two levels possible); BMS/IT room; first-aid and training room.<small>Locate air intakes upwind and away from tower plume and DG exhaust.</small></div>
      <div class="lay lay-dock"><strong>Loading &amp; dispatch</strong>Truck bay, weighing scale allowance, finished-goods staging; separate from utility delivery route where possible.</div>
      <div class="lay lay-green"><strong>Parking, green &amp; future expansion</strong>Plot allowance ~72 × 45 m (3,240 m²); fire access around building; reserved future bay for additional IMMs/utility capacity.</div>
    </div>

    <h3>9.1 Indicative room &amp; area schedule</h3>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Zone</th><th>Indicative size</th><th>Key planning / services requirement</th></tr></thead>
        <tbody>
          <tr><td>Production hall</td><td>60 × 30 m (1,800 m²)</td><td>26 IMMs in 3 lines; 4 m minimum clear height (7.5 m+ over mould-change/crane area); isolated machine foundations for larger presses; floor drains/Oil-resistant floor; 5 t overhead crane allowance in mould area.</td></tr>
          <tr><td>Chiller room</td><td>12 × 8 m (96 m²)</td><td>3 chillers with tube-pull clearance (at least evaporator length + 1.2 m at one end), RCC plinths and spring isolators, floor drains, 1 m clear around panels, ventilation/heat rejection, CO₂ or refrigerant detection where required.</td></tr>
          <tr><td>Compressor room</td><td>10 × 8 m (80 m²)</td><td>3 compressors + dryers + filters + 2 receivers; external low-level inlet louvres opposite high-level exhaust fans; room ≤ 40°C; oil-water separator and bunded area; noise attenuation if near offices.</td></tr>
          <tr><td>Electrical room</td><td>8 × 8 m (64 m²)</td><td>Main LT panel, MCC-01/02, APFC, AMF panel; air-conditioned/ventilated < 35°C; raised plinth, cable trenches, fire-rated construction, CO₂ extinguishers, insulated matting, no water piping above panels.</td></tr>
          <tr><td>Transformer &amp; DG yard</td><td>~10 × 8 m fenced</td><td>1,600 kVA transformer with oil containment pit, fire wall/separation and utility clearances; 320 kVA DG with day tank/bund, exhaust routed away from windows/air intakes, noise canopy, 1 m access all round.</td></tr>
          <tr><td>Cooling-tower yard</td><td>14 × 10 m (140 m²)</td><td>3 FRP cells on RCC basin/steel; clear air inlet and fan discharge; ≥ 15–20 m from building air intakes/windows and downwind of prevailing wind; make-up water, dosing/chemical store, side-stream filter and blowdown to drain; safe access ladders/platforms.</td></tr>
          <tr><td>Water &amp; drainage</td><td>Allowance within utility yard</td><td>Softened make-up water, make-up meter, chemical dosing, oil-water separator for compressor condensate, floor drains/trenches, spill bunds, roof/stormwater drainage.</td></tr>
        </tbody>
      </table>
    </div>

    <h3>9.2 Utility routing principles</h3>
    <div class="grid-2">
      <div class="card">
        <h4>Piping</h4>
        <ul>
          <li><strong>Chilled water:</strong> DN${chw.pipe.selectedDnMm} carbon-steel header exits chiller room on pipe rack along the hall; DN80–100 branch mains per production line; DN25–50 drops to each MTC/machine, with isolation valves, strainers, thermometers, pressure gauges and drain points. Full insulation + vapour barrier.</li>
          <li><strong>Condenser water:</strong> DN${cond.pipe.selectedDnMm} header from chiller room to tower yard, short and direct; FRP or epoxy-coated steel; isolation valves at each cell and pump; flow meter, temperature wells and sampling point.</li>
          <li><strong>Compressed air:</strong> DN${pipe.ringMainDnMm} ring main around the hall, DN25 drops, DN15–20 branches; looped to halve velocity and pressure drop; drain legs and slope to low points; flexible connections at compressors.</li>
          <li>Maintain pipe supports, expansion loops, access for valves and a 300 mm minimum clearance from electrical panels/trays. Avoid routing water above electrical equipment.</li>
        </ul>
      </div>
      <div class="card">
        <h4>Electrical, drainage &amp; access</h4>
        <ul>
          <li><strong>Power:</strong> 11 kV HT route to transformer yard; 415 V main cabling in trenches/trays from electrical room to MCC-01 (IMMs) and MCC-02 (utilities); separate power and signal routing; clear cable segregation.</li>
          <li><strong>Earthing:</strong> earth grid around utility block and production hall, bonded to transformer, DG, panels, tanks, pipes and structural steel; test pits accessible.</li>
          <li><strong>Drainage:</strong> floor drains/trenches from chiller and compressor rooms to oil-water separator; tower blowdown to drain after treatment; chemical/fuel bunds with valves.</li>
          <li><strong>Access:</strong> equipment delivery route and door widths sized for the largest chiller/transformer; removable panels/roof hatches for future replacement; fire access around the building; clear service access and tube-pull zones.</li>
        </ul>
      </div>
    </div>
  </section>

  <!-- ================================================================ -->
  <section class="section">
    <h2><span class="num">10</span> Commissioning, handover &amp; next steps</h2>
    <h3>10.1 Commissioning &amp; testing outline</h3>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Stage</th><th>Key checks / tests</th><th>Acceptance / record</th></tr></thead>
        <tbody>
          <tr><td>Pre-commissioning</td><td>Verify foundations, alignment, pipe supports, insulation, valves, strainers, electrical terminations, earthing, rotation checks, instrument calibration and BMS point-to-point checks.</td><td>Signed check sheets; as-installed markups; instrument calibration certificates.</td></tr>
          <tr><td>Cleaning &amp; pressure testing</td><td>Hydro-test chilled/condenser water pipework; flush and chemically clean loops; air-blow and leak-test compressed-air ring main; confirm no debris in strainers.</td><td>Hydro-test and flushing records; air leak test within allowable drop; clean strainer evidence.</td></tr>
          <tr><td>Chilled-water plant</td><td>Pump performance and VFD operation; chiller start-up by OEM; safety cut-out tests; flow switch, low-temperature and high-pressure trips; standby auto-changeover; cooling-tower fan and vibration checks; water treatment initial dose and COC check.</td><td>Chiller start-up report; pump flow/head; automatic changeover test; water chemistry results; cooling-tower thermal check at available load.</td></tr>
          <tr><td>Compressed-air plant</td><td>Compressor run-in and load/unload test; dryer dew point; filter ΔP; auto-drain tests; receiver safety valves; room ventilation and interlock; ring-main leak and pressure-drop test; air quality test to ISO 8573-1.</td><td>Dew point ≤ ${dry.pdpC}°C; pressure at farthest machine ≥ 6.5 bar(g); air quality certificate Class 2.4.1 or better; fan airflow/interlock record.</td></tr>
          <tr><td>Electrical &amp; DG</td><td>Transformer oil BDV, ratio/polarity, relay secondary injection, megger and earth resistance; thermography under load; APFC step test and PF reading; DG load test and AMF transfer/retransfer test with essential loads.</td><td>Test certificates; relay settings; PF ≥ ${e.pfTarget.toFixed(2)} at load; DG accepts essential load within designed time and load (~${nf(ess.loadPct, 0)}% test target).</td></tr>
          <tr><td>Integrated performance run</td><td>Run central plants at stable load for an agreed period; log temperatures, flows, pressures, power, dew point, approach temperatures and alarms; demonstrate failure/standby changeover and DG transfer.</td><td>Performance run report vs design values (cooling, flows, approach, kW/TR, specific power, dew point); snag list closed.</td></tr>
          <tr><td>Training &amp; handover</td><td>Operator/technician training on normal start/stop, emergency procedures, isolation points, water treatment and data logging; handover of drawings, manuals and certificates.</td><td>Training attendance; as-built drawings, single-line diagram, P&amp;IDs, operation and service manuals, warranties, recommended operating consumables and test records in the handover file.</td></tr>
        </tbody>
      </table>
    </div>

    <h3>10.2 Next steps before detailed design</h3>
    <ol>
      <li><strong>Collect machine data:</strong> replace every demo machine row with OEM/nameplate data: type, connected and running motor kW, shot weight, cycle time, actual cooling-water flow/ΔT and heat rejection, compressed-air demand, MTC/dryer/robot kW and required water quality/temperature.</li>
      <li><strong>Site &amp; climate survey:</strong> confirm design dry/wet-bulb, altitude, ambient air quality, plot dimensions, soil conditions, flood level, utility fault level, water availability and discharge consent.</li>
      <li><strong>Vendor selections &amp; quotes:</strong> obtain performance data and quotations for chillers, cooling towers, pumps, compressors, dryers, transformer, APFC, DG and BMS; update the model with vendor COP, capacities, pressure drops and electrical data.</li>
      <li><strong>Detailed engineering:</strong> hydraulic and pipe-stress calculations, pump curve verification, cooling-tower plume/drift study, ventilation CFD if needed, structural loads, electrical load flow/short-circuit/coordination/arc-flash study, earthing design and fire strategy.</li>
      <li><strong>Update budget &amp; schedule:</strong> replace ±30% ranges with quotes, add local taxes/duties/freight, confirm lead times and construction phasing, and issue a revised report for approval.</li>
    </ol>

    <h3>10.3 Risks &amp; limitations</h3>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Risk / limitation</th><th>Impact</th><th>Mitigation / next action</th></tr></thead>
        <tbody>
          <tr><td>Demo machine data not actual nameplate values</td><td>Cooling/air/electrical loads could differ materially</td><td>Replace all 26 rows with OEM data; re-run the model before vendor enquiry.</td></tr>
          <tr><td>Cooling-tower design wet-bulb / climate uncertainty</td><td>Tower undersized or chiller efficiency lower in peak summer</td><td>Use site weather data and tower vendor performance at design WB; specify margin and check approach; consider tower fill/fan selection.</td></tr>
          <tr><td>Load diversity / simultaneous operation</td><td>Chillers or compressors short at peak</td><td>Use actual production plan; current N+1 duty covers design margin and 100% demo operation; add plant if future machines are planned.</td></tr>
          <tr><td>Water quality / cooling-tower fouling</td><td>Higher condenser approach, energy penalty, tube corrosion</td><td>Water-treatment programme, side-stream filtration, COC control and regular tube cleaning; specify materials compatible with make-up water.</td></tr>
          <tr><td>Transformer / HT lead time and fault level</td><td>Programme delay, protection coordination issues</td><td>Confirm utility fault MVA and lead time early; freeze transformer and switchgear specifications; consider 2 × 1,000 kVA if capital allows for phased redundancy.</td></tr>
          <tr><td>Harmonics from VFDs and APFC resonance</td><td>Equipment overheating, nuisance trips, capacitor failure</td><td>Detuned reactors, harmonic study, THDi limit at PCC, correct capacitor step sizing and forced ventilation.</td></tr>
          <tr><td>Physical space / tube pull / ventilation</td><td>Equipment cannot be installed or serviced</td><td>Obtain vendor dimensions early; reserve tube-pull, panel and fan-clearance zones; coordinate with architect/structural engineer.</td></tr>
          <tr><td>Budget class (±30%) / currency</td><td>Funding gap or scope change</td><td>Replace ranges with vendor quotes; fix FX assumptions; carry adequate contingency; phase non-critical items.</td></tr>
          <tr><td>Standby DG scope mismatch</td><td>Expectation gap during grid outage</td><td>Communicate clearly that DG covers essential loads only; if full-production backup is required, re-size DG, fuel storage and exhaust.</td></tr>
        </tbody>
      </table>
    </div>
  </section>

  <!-- ================================================================ -->
  <section class="section">
    <h2><span class="num">A</span> Appendix A — complete 26-IMM machine schedule</h2>
    <p class="small muted">This is the exact schedule that drives every number in the report. Edit it in the live dashboard (clamp, type, utilisation, motor, shot, cycle and air demand per machine) or replace the catalogue values in <span class="mono">src/model.mjs</span>.</p>
    <div class="table-wrap">
      <table>
        <thead>
          <tr><th class="num">#</th><th>Machine</th><th class="num">Clamp T</th><th>Type</th><th class="num">Util %</th><th class="num">Motor kW</th><th class="num">Shot g</th><th class="num">Cycle s</th><th class="num">kg/h</th><th class="num">Process kW</th><th class="num">Hydraulic kW</th><th class="num">Cooling kW</th><th class="num">TR</th><th class="num">Air running Nm³/min</th><th class="num">Air operating Nm³/min</th><th class="num">Connected kW</th></tr>
        </thead>
        <tbody>${fullScheduleRows}</tbody>
        <tfoot>
          <tr><td colspan="4">Total · ${t.count} IMMs</td><td class="num">—</td><td class="num">${nf(t.motorConnectedKw, 1)}</td><td class="num">—</td><td class="num">—</td><td class="num">${nf(t.totalThroughputKgH, 1)}</td><td class="num">${nf(t.processKw, 1)}</td><td class="num">${nf(t.hydraulicKw, 1)}</td><td class="num">${nf(t.coolingConnectedKw, 1)}</td><td class="num">${nf(t.coolingConnectedTr, 1)}</td><td class="num">${nf(r.machines.reduce((s, m) => s + m.airNm3Min, 0), 2)}</td><td class="num">${nf(t.airRunningNm3Min, 2)}</td><td class="num">${nf(t.immConnectedKw, 1)}</td></tr>
        </tfoot>
      </table>
    </div>
    <p class="small muted">Type codes: AE = all-electric, SH = servo-hydraulic, H = conventional hydraulic. Air running column is demand while the machine is running; air operating column multiplies by utilisation and feeds the central air demand. The total of the air running column is therefore higher than the operating demand used for compressor sizing.</p>
  </section>

  <!-- ================================================================ -->
  <section class="section">
    <h2><span class="num">B</span> Appendix B — downloads, model &amp; formula sheet</h2>
    <h3>B.1 Baseline downloads</h3>
    <div class="downloads">
      <a href="downloads/IMM-26_machine_schedule.csv" download>Machine schedule (CSV)</a>
      <a href="downloads/IMM-26_equipment_schedule.csv" download>Equipment schedule (CSV)</a>
      <a href="downloads/IMM-26_budget_bom.csv" download>Budget BOM (CSV)</a>
      <a href="downloads/IMM-26_electrical_load_schedule.csv" download>Electrical load schedule (CSV)</a>
      <a href="downloads/IMM-26_design_scenario.json" download>Design scenario + results (JSON)</a>
    </div>
    <p class="small muted">The dashboard downloads always reflect the current edited scenario; the files above are regenerated from the baseline when <span class="mono">npm run build</span> is executed.</p>

    <h3>B.2 Formula summary</h3>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Quantity</th><th>Formula</th><th>Notes / unit</th></tr></thead>
        <tbody>
          <tr><td>Rated polymer throughput</td><td><code>ṁ_rated (kg/h) = shot (g) ÷ 1000 × 3600 ÷ cycle (s)</code></td><td>Average running rate; operating throughput = rated × utilisation.</td></tr>
          <tr><td>Process cooling</td><td><code>Q_process (kW) = operating throughput (kg/h) × ${nf(inputs.cooling.processEnergyKwhPerKg, 2)} kWh/kg</code></td><td>Polymer/process heat rejected to mould cooling water.</td></tr>
          <tr><td>Hydraulic / drive cooling</td><td><code>Q_hyd (kW) = motor kW × type factor × utilisation</code></td><td>Factors H 0.38, SH 0.22, AE 0.08 (demo defaults).</td></tr>
          <tr><td>Cooling load conversion</td><td><code>1 TR = 3.5168525 kW</code></td><td>Design load includes ${nf(c.designMarginPct, 0)}% margin.</td></tr>
          <tr><td>Water flow</td><td><code>V̇ (m³/h) = Q (kW) × 3600 ÷ (4.186 kJ/kg·K × ΔT (K) × 1000 kg/m³)</code></td><td>≈ 0.860 × Q ÷ ΔT m³/h.</td></tr>
          <tr><td>Pump shaft power</td><td><code>P (kW) = 9.81 × Q (m³/h) × H (m) ÷ (3600 × η)</code></td><td>Select next standard motor ≥ shaft power.</td></tr>
          <tr><td>Condenser heat rejection</td><td><code>Q_cond (kW) = Q_evap × (1 + 1 ÷ COP)</code></td><td>Water-cooled chiller; heat rejected to cooling tower.</td></tr>
          <tr><td>Cooling-tower evaporation / make-up</td><td><code>E = V̇ × 0.01 × ΔT ÷ 5.5; D = 0.0002 V̇; B = E ÷ (COC − 1) − D; M = E + D + B</code></td><td>m³/h; COC = cycles of concentration.</td></tr>
          <tr><td>Compressed-air design FAD</td><td><code>Q_design = Q_run × (1 + leakage) × (1 + future)</code></td><td>Nm³/min; × 35.3147 = CFM.</td></tr>
          <tr><td>Compressed-air pipe diameter</td><td><code>Q_actual = (Q_design ÷ (P_bar + 1.013)) ÷ 60; D = √(4Q_actual ÷ (π × v))</code></td><td>m³/s and m; v target ${pipe.targetVelocityMs} m/s.</td></tr>
          <tr><td>Room ventilation</td><td><code>V̇ (m³/h) = (Q_heat × 3600) ÷ (ρ × c_p × ΔT)</code></td><td>ρ = 1.2 kg/m³, c_p = 1.005 kJ/kg·K, ΔT = ${inputs.air.ventilation.deltaTK} K.</td></tr>
          <tr><td>Power-factor correction</td><td><code>Q_c (kvar) = P (kW) × (tan φ₁ − tan φ₂)</code></td><td>φ = arccos(PF); round up to standard bank.</td></tr>
          <tr><td>Transformer sizing</td><td><code>S_req (kVA) = P_demand ÷ PF_target × (1 + spare)</code></td><td>Select next standard kVA; main incomer I = S × 1000 ÷ (√3 × V).</td></tr>
          <tr><td>Annual energy &amp; cost</td><td><code>E (kWh/yr) = design kW × annual h × load factor × part-load factor; cost = E × tariff</code></td><td>Central-plant electricity only.</td></tr>
        </tbody>
      </table>
    </div>

    <h3>B.3 Reproducing / editing the model</h3>
    <div class="grid-2">
      <div class="card">
        <h4>Project commands</h4>
        <ul class="small">
          <li><span class="mono">npm test</span> — runs the automated model checks (26 machines, energy/water balances, selections, CSV exports).</li>
          <li><span class="mono">npm run build</span> — regenerates this report and the baseline CSV/JSON downloads from <span class="mono">src/model.mjs</span>.</li>
          <li><span class="mono">npm start</span> — starts the zero-dependency local server (default port 4173).</li>
        </ul>
      </div>
      <div class="card">
        <h4>Where to edit</h4>
        <ul class="small">
          <li><span class="mono">src/model.mjs</span> — machine catalogue, default 26-machine mix, utility assumptions, selection rules, budget line items.</li>
          <li><span class="mono">public/app.js</span> / <span class="mono">public/styles.css</span> — dashboard behaviour and styling.</li>
          <li><span class="mono">public/index.html</span> — dashboard structure; <span class="mono">scripts/build-report.mjs</span> — report template.</li>
          <li>Changing values in the dashboard saves the scenario in your browser only; it does not edit source files.</li>
        </ul>
      </div>
    </div>

    <div class="callout"><strong>How to use this report:</strong> treat it as a transparent calculation notebook and vendor-enquiry pack. Replace the machine schedule with actual data, edit the assumptions, rebuild, then attach vendor quotations and detailed engineering before any purchase or construction decision.</div>
  </section>

  <section class="section">
    <div class="section-foot">
      <strong>IMM-26 Light Engineering Plant — Utility Concept Design Report</strong> · Rev 0 · generated ${dateStr} from the baseline model. Concept / demo — not for construction. All selections, calculations and budget ranges must be verified by qualified mechanical, electrical and structural engineers using actual machine data, site survey, vendor performance data and applicable local codes.
    </div>
  </section>
</article>

<script src="report.js"></script>
</body>
</html>
`;

fs.writeFileSync(path.join(PUBLIC_DIR, 'report.html'), html, 'utf8');
console.log(`Report generated: public/report.html (${(Buffer.byteLength(html) / 1024).toFixed(1)} kB)`);
console.log(`Baseline downloads written to public/downloads/ (5 files)`);
