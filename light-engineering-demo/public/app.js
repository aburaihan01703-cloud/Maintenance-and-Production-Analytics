import {
  calculate,
  createMachine,
  defaultInputs,
  defaultMachines,
  mergeInputs,
  SIZE_CATALOG,
  MACHINE_TYPES,
  machineScheduleCsv,
  equipmentScheduleCsv,
  budgetCsv,
  electricalLoadCsv,
} from '/engine.mjs';

const STORAGE_KEY = 'imm26-utility-demo-state-v1';
const $ = (id) => document.getElementById(id);
const clone = (value) => JSON.parse(JSON.stringify(value));

const nf = (value, digits = 1) => Number(value).toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
const n0 = (value) => nf(value, 0);
const money = (value) => `$${Math.round(Number(value) || 0).toLocaleString('en-US')}`;
const taka = (value) => `৳${Math.round(Number(value) || 0).toLocaleString('en-US')}`;
const lakh = (value) => `৳${(Number(value) / 100000).toFixed(1)} lakh`;
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const pctOf = (part, whole) => (whole > 0 ? `${((part / whole) * 100).toFixed(1)}%` : '0.0%');
const pad2 = (n) => String(n).padStart(2, '0');

const ICONS = {
  machine: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="7" width="18" height="13" rx="2"/><path d="M7 7V4h10v3M7.5 12h3M13.5 12h3M7.5 16h9"/></svg>',
  cooling: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2v20M4.1 6.7l15.8 10.6M19.9 6.7 4.1 17.3M12 6 9.5 3.5M12 6l2.5-2.5M12 18l-2.5 2.5M12 18l2.5 2.5M6.8 9.7 3.4 9.2M7.6 14.8l-3 2.3M17.2 9.7l3.4-.5M16.4 14.8l3 2.3"/></svg>',
  air: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8h11a3 3 0 1 0-3-3M3 12h16a3 3 0 1 1-3 3M3 16h8a2.5 2.5 0 1 1-2.5 2.5"/></svg>',
  power: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="m8 12 2.6 2.6L16.2 9"/></svg>',
  warn: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 2.8 20h18.4L12 3Z"/><path d="M12 9v5M12 17.2v.2"/></svg>',
};

// ---------------------------------------------------------------------------
// State & persistence
// ---------------------------------------------------------------------------
function freshState() {
  return { machines: defaultMachines(), inputs: defaultInputs() };
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return freshState();
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.machines) || parsed.machines.length !== 26) return freshState();
    const machines = parsed.machines.map((m, index) => {
      const base = createMachine(`IMM-${pad2(index + 1)}`, Number(m.sizeT) || 220, m.type || 'SH');
      return { ...base, ...m, id: base.id };
    });
    return { machines, inputs: mergeInputs(parsed.inputs || {}) };
  } catch {
    return freshState();
  }
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* file:// or private mode — the demo still works without persistence */
  }
}

let state = loadState();
let result = calculate(state.machines, state.inputs);
let toastTimer = null;

function showToast(message) {
  const el = $('toast');
  if (!el) return;
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2800);
}

const getPath = (obj, path) => path.split('.').reduce((acc, key) => (acc == null ? undefined : acc[key]), obj);
function setPath(obj, path, value) {
  const keys = path.split('.');
  let cur = obj;
  for (let i = 0; i < keys.length - 1; i += 1) {
    if (cur[keys[i]] == null || typeof cur[keys[i]] !== 'object') cur[keys[i]] = {};
    cur = cur[keys[i]];
  }
  cur[keys[keys.length - 1]] = value;
}

// ---------------------------------------------------------------------------
// Small HTML building helpers
// ---------------------------------------------------------------------------
function tile(tone, label, value, unit, sub, foot = '') {
  return `<article class="tile tone-${tone}">
    <span class="tile-label">${label}</span>
    <div class="tile-value">${value}<span class="unit">${unit}</span></div>
    <p class="tile-sub">${sub}</p>
    ${foot ? `<p class="tile-foot">${foot}</p>` : ''}
  </article>`;
}

function calcSteps(steps, alt = false) {
  return steps.map((step, index) => `<li class="calc-step${alt ? ' step--alt' : ''}">
    <span class="step-no">${index + 1}</span>
    <div class="step-body">
      <div class="step-head"><strong>${step.title}</strong><span class="step-value">${step.value}</span></div>
      <code class="step-formula">${step.formula}</code>
      ${step.detail ? `<p class="step-detail">${step.detail}</p>` : ''}
    </div>
  </li>`).join('');
}

function equipCard({ tone = 'teal', tag, duty, name, size, spec, facts = [], wide = false }) {
  return `<article class="equip-card tone-${tone}${wide ? ' equip-card--wide' : ''}">
    <div class="equip-top"><span class="tag-chip">${tag}</span><span class="duty-chip">${duty}</span></div>
    <h5 class="equip-name">${name}</h5>
    <p class="equip-size">${size}</p>
    <p class="equip-spec">${spec}</p>
    ${facts.length ? `<dl class="equip-facts">${facts.map(([label, value]) => `<div class="equip-fact"><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl>` : ''}
  </article>`;
}

function node(kicker, value, sub, soft = false) {
  return `<div class="node${soft ? ' node--soft' : ''}"><span class="node-kicker">${kicker}</span><strong>${value}</strong><small>${sub}</small></div>`;
}
const arrow = '<div class="arrow" aria-hidden="true">→</div>';

// ---------------------------------------------------------------------------
// Summary: KPI cards, basis, checks, flow board
// ---------------------------------------------------------------------------
function typeCount(r, code) {
  return r.totals.byType.find((t) => t.code === code)?.count ?? 0;
}

function renderSummary(r) {
  const t = r.totals;
  const c = r.cooling;
  const a = r.air;
  const e = r.electrical;
  $('kpi-grid').innerHTML = `
    <article class="kpi tone-teal">
      <div class="kpi-top"><span class="kpi-icon">${ICONS.machine}</span><span class="kpi-label">Machines in scope</span><span class="kpi-chip">ALL 26</span></div>
      <div class="kpi-value">${t.count}<span class="unit">IMMs</span></div>
      <p class="kpi-sub">${t.clampMinT}–${t.clampMaxT} T clamp · ${n0(t.clampTotalT)} T total clamp force</p>
      <p class="kpi-foot">${typeCount(r, 'AE')} all-electric · ${typeCount(r, 'SH')} servo-hydraulic · ${typeCount(r, 'H')} hydraulic · ${n0(t.clampAvgT)} T average</p>
    </article>
    <article class="kpi tone-blue">
      <div class="kpi-top"><span class="kpi-icon">${ICONS.cooling}</span><span class="kpi-label">Design cooling load</span><span class="kpi-chip">CHILLED WATER</span></div>
      <div class="kpi-value">${nf(c.designCoolingTr, 1)}<span class="unit">TR</span></div>
      <p class="kpi-sub">${nf(c.designCoolingKw, 1)} kW including ${nf(c.designMarginPct, 0)}% design margin</p>
      <p class="kpi-foot">${c.chiller.totalUnits} × ${c.chiller.size} TR water-cooled chillers · ${c.chiller.duty} duty + ${c.chiller.standby} standby</p>
    </article>
    <article class="kpi tone-amber">
      <div class="kpi-top"><span class="kpi-icon">${ICONS.air}</span><span class="kpi-label">Design compressed air</span><span class="kpi-chip">7.5 BAR · 3°C PDP</span></div>
      <div class="kpi-value">${nf(a.designNm3Min, 2)}<span class="unit">Nm³/min</span></div>
      <p class="kpi-sub">${n0(a.designCfm)} CFM FAD · ${nf(a.runningNm3Min, 2)} running + leakage + future</p>
      <p class="kpi-foot">${a.compressor.total} × ${a.compressor.kwEach} kW screw compressors · ${a.compressor.duty} duty + ${a.compressor.standby} standby</p>
    </article>
    <article class="kpi tone-violet">
      <div class="kpi-top"><span class="kpi-icon">${ICONS.power}</span><span class="kpi-label">Transformer rating</span><span class="kpi-chip">PF ${e.pfTarget.toFixed(2)}</span></div>
      <div class="kpi-value">${n0(e.transformerKva)}<span class="unit">kVA</span></div>
      <p class="kpi-sub">${n0(e.demandKw)} kW maximum demand at ${pctOf(e.kvaCorrected, e.transformerKva)} load</p>
      <p class="kpi-foot">11/0.415 kV · ${n0(e.mainIncomerA)} A incomer · APFC ${n0(e.pfCorrectionKvar)} kvar · DG ${n0(e.essential.dgKva)} kVA</p>
    </article>`;

  $('basis-list').innerHTML = [
    ['Scope', `${t.count} IMMs · ${t.clampMinT}–${t.clampMaxT} T`],
    ['Machine mix', `${typeCount(r, 'AE')} AE · ${typeCount(r, 'SH')} SH · ${typeCount(r, 'H')} H`],
    ['Operation', `${r.energy.hoursPerDay} h/day · ${r.energy.daysPerYear} days/yr`],
    ['Design climate', `${nf(c.condenser.ambientDbC, 0)}°C DB / ${nf(c.condenser.ambientWbC, 0)}°C WB`],
    ['Chilled water', `${nf(c.chwSupplyC, 0)} / ${nf(c.chwReturnC, 0)}°C · ΔT ${nf(c.chwDeltaTK, 1)} K`],
    ['Condenser water', `${nf(c.condenser.enteringC, 0)} / ${nf(c.condenser.leavingC, 0)}°C`],
    ['Compressed air', `${nf(a.pressureBar, 1)} bar(g) · ${a.dryer.pdpC}°C PDP`],
    ['Electrical', `11 / 0.415 kV · 50 Hz · PF ${e.pfTarget.toFixed(2)}`],
    ['Tariff & FX', `$${r.energy.tariffUsdPerKwh.toFixed(2)}/kWh · ৳${r.energy.fxBdtPerUsd}/USD`],
  ].map(([key, val]) => `<div class="basis-row"><dt>${key}</dt><dd>${val}</dd></div>`).join('');

  $('scenario-meta').textContent = `Rev 0 · Concept / demo · ${t.count} IMMs · ${n0(t.clampTotalT)} T installed · changes stay in this browser`;

  // Design checks
  const checks = [];
  if (c.condenser.tower.designConditionsMet) {
    checks.push(`Tower approach ${nf(c.condenser.tower.approachK, 1)} K ≥ ${nf(r.inputs.cooling.towerApproachMinK, 1)} K at ${nf(c.condenser.ambientWbC, 1)}°C WB`);
  }
  checks.push(`Chiller duty ${nf(c.chiller.dutyCapacity, 0)} TR ≥ ${nf(r.cooling.designCoolingTr, 1)} TR design (+${nf(c.chiller.sparePct, 1)}%)`);
  checks.push(`Compressor duty ${nf(a.compressor.dutyCapacityM3Min, 2)} ≥ ${nf(a.designNm3Min, 2)} Nm³/min (+${nf(a.compressor.sparePct, 1)}%)`);
  checks.push(`Transformer ${n0(e.transformerKva)} kVA at ${nf(e.transformerLoadPct, 1)}% load (${nf(e.transformerSparePctActual, 1)}% spare)`);
  checks.push(`${n0(c.chiller.totalUnits)} chillers · ${c.condenser.tower.total} tower cells · ${a.compressor.total} compressors · ${c.chw.pump.total} CHW + ${c.condenser.pump.total} condenser pumps`);
  $('checks').innerHTML = checks.map((text) => `<span class="check">${ICONS.check}${text}</span>`).join('');

  $('notes').innerHTML = r.notes.map((note) => {
    const safeText = esc(note.text).replace(/&lt;(\d)/g, '&lt; $1');
    return `<div class="note note--${note.level === 'warn' ? 'warn' : 'info'}"><strong>${esc(note.title)}</strong>${safeText}</div>`;
  }).join('');

  // Flow board
  const ch = c.chiller;
  const cond = c.condenser;
  const tow = cond.tower;
  const pumps = c.chw.pump;
  const cp = cond.pump;
  const ac = a.compressor;
  const dry = a.dryer;
  const vent = a.ventilation;
  const utilConnected = c.plant.installedKw + a.plant.installedKw;
  const chTag = `CH-01…${pad2(ch.totalUnits)}`;
  const chwpTag = `CHWP-01…${pad2(pumps.total)}`;
  const cwpTag = `CWP-01…${pad2(cp.total)}`;
  const ctTag = `CT-01…${pad2(tow.total)}`;
  const acTag = `AC-01…${pad2(ac.total)}`;
  const dryTag = `DRY-01…${pad2(dry.total)}`;
  const recTag = `REC-01…${pad2(a.receiver.qty)}`;

  $('flow-board').innerHTML = `
    <div class="flow-row flow-row--cooling">
      <div class="flow-id"><span class="flow-num">01</span><div><span class="flow-title">Chilled water</span><span class="flow-sub">${nf(c.chwSupplyC, 1)} → ${nf(c.chwReturnC, 1)}°C closed loop · ΔT ${nf(c.chwDeltaTK, 1)} K</span></div></div>
      <div class="flow-track">
        ${node(chTag, `${ch.totalUnits} × ${ch.size} TR`, `Water-cooled screw · COP ${ch.cop} · ${ch.duty}D + ${ch.standby}S`)}
        ${arrow}
        ${node(chwpTag, `${pumps.total} × ${pumps.flowEachM3h} m³/h`, `CHW pumps · ${pumps.motorKw} kW VFD · ${pumps.duty}D + ${pumps.standby}S`)}
        ${arrow}
        ${node('BUF-01', `${nf(c.buffer.m3, 1)} m³`, `Insulated buffer tank · ${n0(c.buffer.litres)} L`)}
        ${arrow}
        ${node('IMM-01…26 + MTC', `${nf(c.designCoolingTr, 1)} TR`, `Design cooling · ${nf(c.designCoolingKw, 1)} kW · ${t.count} machines`)}
      </div>
    </div>
    <div class="flow-row flow-row--reject">
      <div class="flow-id"><span class="flow-num">02</span><div><span class="flow-title">Heat rejection</span><span class="flow-sub">Condenser ${nf(cond.enteringC, 1)} → ${nf(cond.leavingC, 1)}°C · ambient ${nf(cond.ambientDbC, 0)}/${nf(cond.ambientWbC, 0)}°C</span></div></div>
      <div class="flow-track">
        ${node(`${chTag} condenser`, `${nf(cond.heatDesignKw, 1)} kW`, `Design heat rejection · ${nf(cond.heatDesignTr, 1)} TR · full duty ${nf(cond.heatDutyKw, 1)} kW`)}
        ${arrow}
        ${node(cwpTag, `${cp.total} × ${cp.flowEachM3h} m³/h`, `Condenser pumps · ${cp.motorKw} kW · ${cp.duty}D + ${cp.standby}S`)}
        ${arrow}
        ${node(ctTag, `${tow.total} × ${tow.cellTr} TR`, `FRP cooling-tower cells · ${tow.duty}D + ${tow.standby}S · ${tow.fanKwEach} kW fans`)}
        ${arrow}
        ${node('Make-up water', `${nf(c.water.makeupM3h, 2)} m³/h`, `${nf(c.water.makeupDailyM3, 1)} m³/day · COC ${c.water.towerCop} · ${n0(c.water.makeupAnnualM3)} m³/yr`)}
      </div>
    </div>
    <div class="flow-row flow-row--air">
      <div class="flow-id"><span class="flow-num">03</span><div><span class="flow-title">Compressed air</span><span class="flow-sub">${nf(a.pressureBar, 1)} bar(g) · ${dry.pdpC}°C pressure dew point · ISO 8573-1 Class 2.4.1</span></div></div>
      <div class="flow-track">
        ${node(acTag, `${ac.total} × ${ac.kwEach} kW`, `Screw compressors · ${ac.fadEachM3Min} m³/min each · ${ac.duty}D + ${ac.standby}S`)}
        ${arrow}
        ${node(`${dryTag} + FLT`, `${dry.total} × ${dry.capacityM3Min} m³/min`, `Refrigerated dryers · pre-filter 3 µm + coalescing 0.01 µm`)}
        ${arrow}
        ${node(recTag, `${a.receiver.qty} × ${a.receiver.volumeEachM3} m³`, `Air receivers · 10 bar design · ${a.receiver.litresPerM3Min} L/(m³/min)`)}
        ${arrow}
        ${node('Ring main', `DN${a.pipe.ringMainDnMm}`, `Header DN${a.pipe.selectedDnMm} @ ${a.pipe.velocityMs} m/s · ring @ ${a.pipe.ringVelocityMs} m/s`)}
        ${arrow}
        ${node('IMM-01…26', `${nf(a.designNm3Min, 2)} Nm³/min`, `Design FAD · ${n0(a.designCfm)} CFM · ${t.count} machines`)}
      </div>
    </div>
    <div class="flow-row flow-row--power">
      <div class="flow-id"><span class="flow-num">04</span><div><span class="flow-title">Power distribution</span><span class="flow-sub">11 kV / 415 V · 50 Hz · target PF ${e.pfTarget.toFixed(2)}</span></div></div>
      <div class="flow-track">
        ${node('Grid supply', '11 kV, 50 Hz', 'Utility incoming · HT metering & protection')}
        ${arrow}
        ${node('TR-01', `${n0(e.transformerKva)} kVA`, `11/0.415 kV · ${nf(e.transformerLoadPct, 1)}% loaded at design demand`)}
        ${arrow}
        ${node('Main LT + APFC', `${n0(e.mainIncomerA)} A`, `ACB & busbar · APFC ${n0(e.pfCorrectionKvar)} kvar · ${n0(e.demandKw)} kW demand`)}
        ${arrow}
        ${node('MCC-01 · IMMs', `${n0(t.immConnectedKw)} kW`, `${t.count} machines + MTCs, dryers, robots & heaters connected`)}
        ${arrow}
        ${node('MCC-02 · Utilities', `${n0(utilConnected)} kW`, 'Chiller plant, cooling tower, compressed air & building services')}
      </div>
      <div class="flow-bypass">
        <span class="bypass-tag">Standby</span>
        <span><strong>DG-01 ${n0(e.essential.dgKva)} kVA</strong> → essential bus carrying ${nf(e.essential.essentialKw, 1)} kW (~${nf(e.essential.loadPct, 0)}% of DG rating): essential building + one chiller train + one compressor/dryer.</span>
        <code>AMF transfer</code>
      </div>
    </div>`;
}

// ---------------------------------------------------------------------------
// Chiller plant
// ---------------------------------------------------------------------------
function renderCooling(r) {
  const c = r.cooling;
  const t = r.totals;
  const ch = c.chiller;
  const chw = c.chw;
  const pumps = chw.pump;
  const cond = c.condenser;
  const tow = cond.tower;
  const cp = cond.pump;
  const w = c.water;
  const plant = c.plant;
  const typeMap = Object.fromEntries(t.byType.map((x) => [x.code, x]));
  const processTr = t.processKw / 3.5168525;
  const hydraulicTr = t.hydraulicKw / 3.5168525;

  $('cooling-tiles').innerHTML = [
    tile('blue', 'Design cooling load', nf(c.designCoolingTr, 1), 'TR', `${nf(c.designCoolingKw, 1)} kW · ${nf(t.coolingConnectedTr, 1)} TR connected + ${nf(c.designMarginPct, 0)}% margin`, `${t.count} IMMs · ${n0(t.totalThroughputKgH)} kg/h average throughput · ${nf(t.processKw, 1)} kW process + ${nf(t.hydraulicKw, 1)} kW hydraulic`),
    tile('teal', 'Chiller selection', `${ch.totalUnits} × ${ch.size}`, 'TR', `${ch.duty} duty + ${ch.standby} standby · ${ch.dutyCapacity} TR duty (${nf(ch.sparePct, 1)}% spare)`, `Water-cooled screw · COP ${ch.cop} · ${nf(ch.fullLoadInputKwEach, 1)} kW input each · ${n0(ch.installedInputKw)} kW installed`),
    tile('blue', 'Chilled-water flow', nf(chw.designFlowM3h, 1), 'm³/h', `${nf(c.chwSupplyC, 1)} / ${nf(c.chwReturnC, 1)}°C · ΔT ${nf(c.chwDeltaTK, 1)} K · full duty ${nf(chw.fullDutyFlowM3h, 1)} m³/h`, `Header DN${chw.pipe.selectedDnMm} @ ${chw.pipe.selectedVelocityMs} m/s · ${n0(c.buffer.litres)} L buffer tank`),
    tile('teal', 'Heat rejection', nf(cond.heatDesignKw, 1), 'kW', `${nf(cond.heatDesignTr, 1)} TR design · ${nf(cond.heatDutyKw, 1)} kW at full chiller duty`, `Condenser ${nf(cond.enteringC, 1)} / ${nf(cond.leavingC, 1)}°C · tower ${tow.total} × ${tow.cellTr} TR cells (${tow.duty}D + ${tow.standby}S)`),
    tile('blue', 'Cooling-plant power', nf(plant.designKw, 1), 'kW', `Chiller ${nf(ch.designInputKw, 1)} + CHW pumps ${nf(pumps.designKw, 1)} + CWP ${nf(cp.designKw, 1)} + tower ${nf(tow.fanDesignKw, 1)} kW`, `System COP ${plant.systemCop} (delivered cooling kW ÷ total plant electrical kW at design)`),
  ].join('');

  const qStep = [
    {
      title: 'Process (mould) cooling',
      value: `${nf(t.processKw, 1)} kW`,
      formula: `Q_process = &Sigma; [ (shot g &divide; 1000) &times; (3600 &divide; cycle s) &times; utilisation &times; ${nf(r.inputs.cooling.processEnergyKwhPerKg, 2)} kWh/kg ]`,
      detail: `${t.count} IMMs · ${n0(t.totalThroughputKgH)} kg/h average throughput · ${nf(processTr, 1)} TR of the connected cooling load.`,
    },
    {
      title: 'Hydraulic / drive cooling',
      value: `${nf(t.hydraulicKw, 1)} kW`,
      formula: `Q_hyd = &Sigma; (motor kW &times; type factor &times; utilisation) · hydraulic 0.38 · servo-hydraulic 0.22 · all-electric 0.08`,
      detail: `Hydraulic ${nf(typeMap.H?.hydraulicKw, 1)} kW · servo-hydraulic ${nf(typeMap.SH?.hydraulicKw, 1)} kW · all-electric ${nf(typeMap.AE?.hydraulicKw, 1)} kW (${nf(hydraulicTr, 1)} TR).`,
    },
    {
      title: 'Connected cooling load',
      value: `${nf(t.coolingConnectedKw, 1)} kW`,
      formula: `Q_connected = Q_process + Q_hyd = ${nf(t.processKw, 1)} + ${nf(t.hydraulicKw, 1)} = ${nf(t.coolingConnectedKw, 1)} kW = ${nf(t.coolingConnectedTr, 1)} TR`,
      detail: `All ${t.count} machines at their stated utilisation (default 85%); 1 TR = 3.51685 kW. Edit utilisation or machine data in the 26-IMM schedule below.`,
    },
    {
      title: 'Design cooling load',
      value: `${nf(c.designCoolingKw, 1)} kW`,
      formula: `Q_design = Q_connected &times; (1 + margin) = ${nf(t.coolingConnectedKw, 1)} &times; (1 + ${nf(c.designMarginPct, 0)}%) = ${nf(c.designCoolingKw, 1)} kW = ${nf(c.designCoolingTr, 1)} TR`,
      detail: `Design margin = ${nf(c.designMarginKw, 1)} kW. Chillers are selected on TR at ${nf(r.inputs.cooling.chillerCop, 1)} COP and 37/32°C condenser water.`,
    },
    {
      title: 'N+1 chiller selection',
      value: `${ch.totalUnits} × ${ch.size} TR`,
      formula: `Duty capacity = ${ch.duty} &times; ${ch.size} TR = ${ch.dutyCapacity} TR &ge; ${nf(c.designCoolingTr, 1)} TR · ${ch.standby} standby unit(s)`,
      detail: `Duty margin +${nf(ch.sparePct, 1)}% over design load and +${nf(c.marginOverConnectedPct, 1)}% over connected load. Each chiller: ${nf(ch.sizeKw, 1)} kW cooling &divide; COP ${ch.cop} = ${nf(ch.fullLoadInputKwEach, 2)} kW full-load input; ${n0(ch.installedInputKw)} kW for all ${ch.totalUnits} units.`,
    },
    {
      title: 'Chilled-water flow',
      value: `${nf(chw.designFlowM3h, 1)} m³/h`,
      formula: `V&#775; = Q_design &times; 3600 &divide; (4.186 kJ/kg·K &times; &Delta;T &times; 1000 kg/m³) = ${nf(c.designCoolingKw, 1)} &times; 3600 &divide; (4.186 &times; ${nf(c.chwDeltaTK, 2)} &times; 1000)`,
      detail: `${nf(c.chwSupplyC, 1)}/${nf(c.chwReturnC, 1)}°C, &Delta;T ${nf(c.chwDeltaTK, 1)} K. Full-duty chiller flow ${nf(chw.fullDutyFlowM3h, 1)} m³/h; design flow per chiller ${nf(chw.ratedFlowPerChillerM3h, 1)} m³/h. Header DN${chw.pipe.selectedDnMm} at ${chw.pipe.selectedVelocityMs} m/s (target ${chw.pipe.targetVelocityMs} m/s, max ${chw.pipe.maxVelocityMs} m/s).`,
    },
    {
      title: 'CHW pumps & buffer tank',
      value: `${pumps.total} × ${pumps.flowEachM3h} m³/h`,
      formula: `P_shaft = 9.81 &times; Q &times; H &divide; (3600 &times; &eta;) = 9.81 &times; ${pumps.flowEachM3h} &times; ${pumps.headM} &divide; (3600 &times; ${(pumps.efficiencyPct / 100).toFixed(2)}) = ${pumps.shaftKw} kW &rarr; ${pumps.motorKw} kW motor`,
      detail: `${pumps.duty} duty + ${pumps.standby} standby, VFD variable-primary. Buffer tank = ${nf(c.designCoolingKw, 0)} kW &times; ${nf(r.inputs.cooling.bufferLitresPerKw, 0)} L/kW = ${n0(Math.round(c.designCoolingKw * r.inputs.cooling.bufferLitresPerKw))} L &rarr; select ${n0(c.buffer.litres)} L; expansion vessel ~${c.buffer.expansionTankL} L.`,
    },
    {
      title: 'Condenser heat rejection',
      value: `${nf(cond.heatDesignKw, 1)} kW`,
      formula: `Q_cond = Q_design &times; (1 + 1 &divide; COP) = ${nf(c.designCoolingKw, 1)} &times; (1 + 1 &divide; ${ch.cop}) = ${nf(cond.heatDesignKw, 1)} kW`,
      detail: `Design heat rejection ${nf(cond.heatDesignTr, 1)} TR. At full chiller duty: ${nf(cond.heatDutyKw, 1)} kW (${nf(cond.heatDutyTr, 1)} TR); all ${ch.totalUnits} chillers at full load: ${n0(cond.heatInstalledKw)} kW.`,
    },
    {
      title: 'Condenser-water flow',
      value: `${nf(cond.flowDesignM3h, 1)} m³/h`,
      formula: `V&#775;_cond = Q_cond &times; 3600 &divide; (4.186 &times; &Delta;T_cond &times; 1000) = ${nf(cond.heatDesignKw, 1)} &times; 3600 &divide; (4.186 &times; ${nf(cond.deltaTK, 2)} &times; 1000)`,
      detail: `Condenser water ${nf(cond.enteringC, 1)}/${nf(cond.leavingC, 1)}°C (&Delta;T ${nf(cond.deltaTK, 1)} K); full-duty flow ${nf(cond.flowDutyM3h, 1)} m³/h. Header DN${cond.pipe.selectedDnMm} at ${cond.pipe.selectedVelocityMs} m/s.`,
    },
    {
      title: 'Cooling-tower selection',
      value: `${tow.total} × ${tow.cellTr} TR`,
      formula: `Cell duty = Q_cond,full &times; (1 + ${nf(tow.marginPct, 0)}%) &divide; 3.51685 &divide; ${tow.duty} = ${nf(cond.heatDutyKw, 1)} &times; ${nf(1 + tow.marginPct / 100, 2)} &divide; 3.51685 &divide; ${tow.duty} = ${nf(tow.requiredCellTr, 1)} TR &rarr; ${tow.cellTr} TR cells`,
      detail: `${tow.duty} duty + ${tow.standby} standby = ${tow.installedTr} TR installed, ${tow.dutyTr} TR duty (${nf(tow.designLoadPct, 1)}% loaded at design). Rated ${nf(tow.cellRatedFlowM3h, 1)} m³/h per cell, ${tow.fanKwEach} kW fan each. Tower approach = ${nf(cond.leavingC, 1)} − ${nf(cond.ambientWbC, 1)} = ${nf(tow.approachK, 1)} K vs ${nf(r.inputs.cooling.towerApproachMinK, 1)} K minimum.`,
    },
    {
      title: 'Condenser pumps',
      value: `${cp.total} × ${cp.flowEachM3h} m³/h`,
      formula: `P_shaft = 9.81 &times; ${cp.flowEachM3h} &times; ${cp.headM} &divide; (3600 &times; ${(pumps.efficiencyPct / 100).toFixed(2)}) = ${cp.shaftKw} kW &rarr; ${cp.motorKw} kW motor`,
      detail: `${cp.duty} duty + ${cp.standby} standby; one pump matched to each duty tower cell. Duty power ${nf(cp.dutyRatedKw, 1)} kW; installed ${nf(cp.installedKw, 1)} kW; at design flow with VFD affinity ≈ ${nf(cp.designKw, 2)} kW.`,
    },
    {
      title: 'Cooling-tower make-up water',
      value: `${w.makeupM3h} m³/h`,
      formula: `Make-up = evaporation ${w.evaporationM3h} + drift ${w.driftM3h} + blowdown ${w.blowdownM3h} = ${w.makeupM3h} m³/h`,
      detail: `Evaporation ≈ 1.0% of full-duty flow per 5.5 K &Delta;T; drift = 0.02% of flow; blowdown = evaporation &divide; (COC − 1) − drift with COC ${w.towerCop}. Daily ${w.makeupDailyM3} m³/day at ${r.energy.hoursPerDay} h; annual ${n0(w.makeupAnnualM3)} m³ at ${r.energy.loadFactorPct}% average load.`,
    },
  ];
  $('cooling-steps').innerHTML = calcSteps(qStep);

  $('cooling-equipment').innerHTML = [
    equipCard({
      tone: 'teal',
      tag: `CH-01…${pad2(ch.totalUnits)}`,
      duty: `${ch.duty} duty + ${ch.standby} standby`,
      name: 'Water-cooled screw chiller',
      size: `${ch.size} TR (${nf(ch.sizeKw, 0)} kW) each · ${ch.totalUnits} units`,
      spec: `Full-load input ${nf(ch.fullLoadInputKwEach, 1)} kW per chiller at COP ${ch.cop}. Chilled water ${nf(c.chwSupplyC, 1)}/${nf(c.chwReturnC, 1)}°C; condenser water ${nf(cond.enteringC, 1)}/${nf(cond.leavingC, 1)}°C. Includes compressor, evaporator, condenser, starter/VFD, control panel and safeties.`,
      facts: [['Installed capacity', `${ch.installed} TR`], ['Duty capacity', `${ch.dutyCapacity} TR`], ['Input at design', `${nf(ch.designInputKw, 1)} kW`], ['Installed input', `${n0(ch.installedInputKw)} kW`]],
    }),
    equipCard({
      tone: 'teal',
      tag: `CHWP-01…${pad2(pumps.total)}`,
      duty: `${pumps.duty} duty + ${pumps.standby} standby`,
      name: 'Chilled-water pump',
      size: `${pumps.total} × ${pumps.flowEachM3h} m³/h @ ${pumps.headM} m · ${pumps.motorKw} kW`,
      spec: `Vertical in-line or end-suction centrifugal pump with VFD, mechanical seal, pressure gauges, check valve, isolation valves and flexible connectors. ${pumps.efficiencyPct}% assumed pump efficiency, ${pumps.shaftKw} kW shaft power each.`,
      facts: [['Duty flow', `${n0(pumps.flowEachM3h * pumps.duty)} m³/h`], ['Duty power', `${nf(pumps.dutyRatedKw, 1)} kW`], ['Installed power', `${nf(pumps.installedKw, 1)} kW`], ['Flow at design', `${nf(chw.designFlowM3h, 1)} m³/h`]],
    }),
    equipCard({
      tone: 'blue',
      tag: `CWP-01…${pad2(cp.total)}`,
      duty: `${cp.duty} duty + ${cp.standby} standby`,
      name: 'Condenser-water pump',
      size: `${cp.total} × ${cp.flowEachM3h} m³/h @ ${cp.headM} m · ${cp.motorKw} kW`,
      spec: `Centrifugal pump with VFD, mechanical seal, strainer, check valve, isolation valves and pressure gauges. Rated to match each ${tow.cellTr} TR tower cell at ${nf(tow.cellRatedFlowM3h, 1)} m³/h; ${cp.shaftKw} kW shaft power each.`,
      facts: [['Duty flow', `${n0(cp.flowEachM3h * cp.duty)} m³/h`], ['Duty power', `${nf(cp.dutyRatedKw, 1)} kW`], ['Installed power', `${nf(cp.installedKw, 1)} kW`], ['Full-duty flow', `${nf(cond.flowDutyM3h, 1)} m³/h`]],
    }),
    equipCard({
      tone: 'blue',
      tag: `CT-01…${pad2(tow.total)}`,
      duty: `${tow.duty} duty + ${tow.standby} standby`,
      name: 'Induced-draft FRP cooling-tower cell',
      size: `${tow.cellTr} TR heat rejection each · ${tow.total} cells`,
      spec: `FRP body, PVC fill, drift eliminators, hot-water distribution, axial fan, gearbox/drive, basin, make-up and blowdown connections. Design ambient ${nf(cond.ambientDbC, 0)}°C DB / ${nf(cond.ambientWbC, 0)}°C WB; condenser water ${nf(cond.enteringC, 1)}/${nf(cond.leavingC, 1)}°C.`,
      facts: [['Duty capacity', `${tow.dutyTr} TR`], ['Rated flow', `${nf(tow.cellRatedFlowM3h, 1)} m³/h each`], ['Design approach', `${nf(tow.approachK, 1)} K`], ['Fan power', `${tow.fanKwEach} kW each`]],
    }),
    equipCard({
      tone: 'teal',
      tag: 'BUF-01 · HYD-01',
      duty: '1 duty',
      name: 'Buffer tank & hydronic balance of plant',
      size: `${n0(c.buffer.litres)} L insulated buffer · DN${chw.pipe.selectedDnMm} CHW header · DN${cond.pipe.selectedDnMm} condenser header`,
      spec: `Closed-loop chilled-water buffer tank with PUF insulation and vapour barrier; expansion vessel (~${c.buffer.expansionTankL} L), air separator, chemical dosing pot, side-stream filter, strainers, pressure/temperature gauges, flow meter, drain/vent valves and pipe insulation.`,
      facts: [['Buffer volume', `${nf(c.buffer.m3, 1)} m³`], ['Expansion vessel', `~${c.buffer.expansionTankL} L`], ['CHW header', `DN${chw.pipe.selectedDnMm} @ ${chw.pipe.selectedVelocityMs} m/s`], ['Make-up water', `${w.makeupM3h} m³/h`]],
    }),
  ].join('');

  const evapPct = w.makeupM3h > 0 ? (w.evaporationM3h / w.makeupM3h) * 100 : 0;
  const blowPct = w.makeupM3h > 0 ? (w.blowdownM3h / w.makeupM3h) * 100 : 0;
  const driftPct = w.makeupM3h > 0 ? (w.driftM3h / w.makeupM3h) * 100 : 0;
  $('cooling-water').innerHTML = `
    <div class="water-grid">
      <div>
        <div class="water-head"><h4>Cooling-tower water balance</h4><span>COC ${w.towerCop} · ${nf(c.buffer.m3, 1)} m³ loop buffer</span></div>
        <div class="water-bar" role="img" aria-label="Make-up water composition: evaporation ${nf(evapPct, 0)}%, blowdown ${nf(blowPct, 0)}%, drift ${nf(driftPct, 1)}%">
          <div class="water-seg evap" style="width:${evapPct.toFixed(2)}%">${evapPct >= 12 ? `Evap ${nf(evapPct, 0)}%` : ''}</div>
          <div class="water-seg blow" style="width:${blowPct.toFixed(2)}%">${blowPct >= 12 ? `Blowdown ${nf(blowPct, 0)}%` : ''}</div>
          <div class="water-seg drift" style="width:${driftPct.toFixed(2)}%"></div>
        </div>
        <div class="water-legend">
          <span><i style="background:#60a5fa"></i>Evaporation ${w.evaporationM3h} m³/h</span>
          <span><i style="background:#2dd4bf"></i>Blowdown ${w.blowdownM3h} m³/h</span>
          <span><i style="background:#fbbf24"></i>Drift ${w.driftM3h} m³/h</span>
        </div>
        <p class="water-note">Evaporation ≈ 1.0% of full-duty circulating flow per 5.5 K range; drift = 0.02% of flow; blowdown = evaporation ÷ (COC − 1) − drift. Softened make-up and a side-stream filter are recommended to hold cycles and protect condenser tubes.</p>
      </div>
      <div class="water-facts">
        <div class="water-fact"><span>Make-up flow</span><strong>${w.makeupM3h} m³/h</strong></div>
        <div class="water-fact"><span>Daily make-up</span><strong>${w.makeupDailyM3} m³/day</strong></div>
        <div class="water-fact"><span>Annual make-up</span><strong>${n0(w.makeupAnnualM3)} m³/yr</strong></div>
        <div class="water-fact"><span>Cycles of concentration</span><strong>${w.towerCop} COC</strong></div>
        <div class="water-fact"><span>Tower duty loading at design</span><strong>${nf(tow.designLoadPct, 1)}%</strong></div>
        <div class="water-fact"><span>System COP at design</span><strong>${plant.systemCop}</strong></div>
      </div>
    </div>`;
}

// ---------------------------------------------------------------------------
// Compressed air
// ---------------------------------------------------------------------------
function renderAir(r) {
  const a = r.air;
  const ac = a.compressor;
  const dry = a.dryer;
  const rec = a.receiver;
  const pipe = a.pipe;
  const vent = a.ventilation;

  $('air-tiles').innerHTML = [
    tile('amber', 'Design air demand', nf(a.designNm3Min, 2), 'Nm³/min', `${n0(a.designCfm)} CFM FAD · ${nf(a.runningNm3Min, 2)} running + ${nf(a.leakageNm3Min, 2)} leakage + ${nf(a.futureNm3Min, 2)} future`, `${r.totals.count} IMMs · ${nf(a.runningNm3Min, 2)} Nm³/min after machine utilisation · leakage ${nf(a.leakagePct, 0)}% · future ${nf(a.futurePct, 0)}%`),
    tile('amber', 'Compressor selection', `${ac.total} × ${ac.kwEach}`, 'kW', `${ac.duty} duty + ${ac.standby} standby · ${nf(ac.dutyCapacityM3Min, 1)} Nm³/min duty vs ${nf(a.designNm3Min, 2)} design (+${nf(ac.sparePct, 1)}%)`, `Oil-flooded rotary screw · ${ac.fadEachM3Min} m³/min FAD each @ ${ac.workingPressureBar} bar · ${nf(ac.designKw, 1)} kW at design · ${nf(ac.fullDutyKw, 0)} kW full duty`),
    tile('amber', 'Air treatment', `${dry.total} × ${dry.capacityM3Min}`, 'm³/min', `${dry.duty} duty + ${dry.standby} standby refrigerated dryers · ${dry.pdpC}°C pressure dew point`, `${dry.installedKw} kW installed · ${dry.kwEach} kW each operating · pre-filter 3 µm + coalescing 0.01 µm → ISO 8573-1:2010 Class 2.4.1`),
    tile('amber', 'Storage & ring main', `${rec.qty} × ${rec.volumeEachM3}`, 'm³', `Receivers at 10 bar design · ${rec.litresPerM3Min} L per m³/min FAD`, `Header DN${pipe.selectedDnMm} at ${pipe.velocityMs} m/s → ring main DN${pipe.ringMainDnMm} at ${pipe.ringVelocityMs} m/s · drops DN25 · branches DN15–20`),
    tile('amber', 'Compressor-room ventilation', n0(vent.airflowM3h), 'm³/h', `${vent.fanTotal} × ${n0(vent.fanM3H)} m³/h fans (${vent.fanDuty} duty + ${vent.fanStandby} standby) · ${vent.fanKw} kW each`, `Heat to room ${nf(vent.heatToRoomKw, 1)} kW at full duty × ${nf(r.inputs.air.compressor.heatToRoomFraction, 2)} · allowable rise ${vent.deltaTK ?? r.inputs.air.ventilation.deltaTK} K`),
  ].join('');

  const stepList = [
    {
      title: 'Running air demand',
      value: `${nf(a.runningNm3Min, 2)} Nm³/min`,
      formula: `Q_run = &Sigma; (machine air demand &times; utilisation) = ${nf(r.inputs.air.pressureBar, 1)} bar system`,
      detail: `${r.totals.count} IMMs · average 0.24 Nm³/min per machine while running; each row is editable in the schedule below.`,
    },
    {
      title: 'Leakage & future expansion',
      value: `${nf(a.designNm3Min, 2)} Nm³/min`,
      formula: `Q_design = Q_run &times; (1 + leakage) &times; (1 + future) = ${nf(a.runningNm3Min, 2)} &times; ${nf(1 + a.leakagePct / 100, 2)} &times; ${nf(1 + a.futurePct / 100, 2)} = ${nf(a.designNm3Min, 2)} Nm³/min = ${n0(a.designCfm)} CFM`,
      detail: `Leakage allowance ${nf(a.leakageNm3Min, 2)} Nm³/min + future expansion ${nf(a.futureNm3Min, 2)} Nm³/min. One Nm³/min ≈ 35.31 CFM.`,
    },
    {
      title: 'Compressor selection (N+1)',
      value: `${ac.total} × ${ac.kwEach} kW`,
      formula: `Duty compressors = &lceil; Q_design &divide; FAD_each &rceil; = &lceil; ${nf(a.designNm3Min, 2)} &divide; ${ac.fadEachM3Min} &rceil; = ${ac.duty} &rarr; ${ac.duty} duty + ${ac.standby} standby = ${ac.total} units`,
      detail: `Duty capacity ${nf(ac.dutyCapacityM3Min, 2)} Nm³/min (spare +${nf(ac.sparePct, 1)}%). Specific power = ${ac.kwEach} &divide; ${ac.fadEachM3Min} = ${ac.specificPower} kW/(m³/min). Power at design = ${nf(a.designNm3Min, 2)} &times; ${ac.specificPower} = ${nf(ac.designKw, 1)} kW; full-duty input ${nf(ac.fullDutyKw, 1)} kW; installed ${nf(ac.installedKw, 1)} kW.`,
    },
    {
      title: 'Dryers & filtration',
      value: `${dry.total} × ${dry.capacityM3Min} m³/min`,
      formula: `Dryer duty = &lceil; duty compressor FAD &divide; dryer capacity &rceil; = &lceil; ${nf(ac.dutyCapacityM3Min, 2)} &divide; ${dry.capacityM3Min} &rceil; = ${dry.duty} &rarr; ${dry.duty} duty + ${dry.standby} standby`,
      detail: `Refrigerated air-cooled dryers, pressure dew point ${dry.pdpC}°C, ${dry.kwEach} kW each (${dry.operatingKw} kW operating, ${dry.installedKw} kW installed). Pre-filter 3 µm + coalescing filter 0.01 µm (0.01 mg/m³ oil) on bypass gives ISO 8573-1:2010 Class 2.4.1.`,
    },
    {
      title: 'Receiver storage',
      value: `${rec.qty} × ${rec.volumeEachM3} m³`,
      formula: `V_total = ${rec.qty} &times; ${rec.volumeEachM3} = ${rec.totalM3} m³ = ${n0(rec.totalM3 * 1000)} L &rarr; ${rec.litresPerM3Min} L per m³/min FAD`,
      detail: `Rule of thumb ~400–600 L per m³/min FAD for this plant size. Vertical receivers, 10 bar design, automatic drains, safety valves and pressure gauges.`,
    },
    {
      title: 'Distribution piping',
      value: `DN${pipe.selectedDnMm} header · DN${pipe.ringMainDnMm} ring`,
      formula: `Q_actual = (Q_design &divide; (P_abs)) &divide; 60 = (${nf(a.designNm3Min, 2)} &divide; ${nf(r.inputs.air.pressureBar + 1.013, 2)}) &divide; 60 = ${pipe.flowActualM3s} m³/s · D = &radic;(4Q &divide; (&pi; &times; ${pipe.targetVelocityMs})) = ${pipe.theoreticalIdMm} mm`,
      detail: `Theoretical ID ${pipe.theoreticalIdMm} mm at ${pipe.targetVelocityMs} m/s → DN${pipe.selectedDnMm} header (${pipe.velocityMs} m/s), one size up for the DN${pipe.ringMainDnMm} ring main (${pipe.ringVelocityMs} m/s). Drops DN25; final machine branches DN15–20. Target pressure drop ≤ 0.3 bar from receiver to the farthest machine.`,
    },
    {
      title: 'Compressor-room ventilation',
      value: `${n0(vent.airflowM3h)} m³/h`,
      formula: `V&#775; = (Q_heat &times; 3600) &divide; (&rho; &times; c_p &times; &Delta;T) = (${nf(vent.heatToRoomKw, 1)} &times; 3600) &divide; (1.2 &times; 1.005 &times; ${r.inputs.air.ventilation.deltaTK}) = ${n0(vent.airflowM3h)} m³/h`,
      detail: `Heat to room = full-duty compressor power ${nf(ac.fullDutyKw, 1)} kW &times; ${nf(r.inputs.air.compressor.heatToRoomFraction, 2)} = ${nf(vent.heatToRoomKw, 1)} kW. Fans = &lceil; ${n0(vent.airflowM3h)} &divide; ${n0(vent.fanM3H)} &rceil; = ${vent.fanDuty} duty + ${vent.fanStandby} standby (${vent.fanTotal} × ${vent.fanKw} kW); inlet louvres low on the opposite wall.`,
    },
  ];
  $('air-steps').innerHTML = calcSteps(stepList, true);

  // Waterfall bar: running + leakage + future + duty spare + standby = installed FAD
  const installed = Math.max(ac.installedFadM3Min, 1e-6);
  const spare = Math.max(ac.dutyCapacityM3Min - a.designNm3Min, 0);
  const standby = Math.max(ac.installedFadM3Min - ac.dutyCapacityM3Min, 0);
  const seg = (cls, val, label, title) => {
    const width = Math.max((val / installed) * 100, val > 0 ? 1.2 : 0);
    return `<div class="air-wf-seg ${cls}" style="width:${width.toFixed(2)}%" title="${title}">${width >= 9.5 ? label : ''}</div>`;
  };
  $('air-balance').innerHTML = `
    <div class="air-wf-title"><strong>Demand vs installed capacity</strong><span>Nm³/min</span></div>
    <div class="air-wf-bar" role="img" aria-label="Compressed air demand and capacity build-up">
      ${seg('run', a.runningNm3Min, nf(a.runningNm3Min, 1), `Running demand ${nf(a.runningNm3Min, 2)} Nm³/min`)}
      ${seg('leak', a.leakageNm3Min, '', `Leakage ${nf(a.leakageNm3Min, 2)} Nm³/min`)}
      ${seg('future', a.futureNm3Min, '', `Future ${nf(a.futureNm3Min, 2)} Nm³/min`)}
      ${seg('spare', spare, '', `Duty spare ${nf(spare, 2)} Nm³/min`)}
      ${seg('standby', standby, `Standby ${nf(standby, 1)}`, `Standby compressor ${nf(standby, 2)} Nm³/min`)}
    </div>
    <div class="air-wf-scale"><span>0</span><span>design ${nf(a.designNm3Min, 2)}</span><span>duty ${nf(ac.dutyCapacityM3Min, 1)}</span><span>installed ${nf(ac.installedFadM3Min, 1)}</span></div>
    <div class="air-wf-legend">
      <div class="air-wf-row"><i style="background:#fbbf24"></i>Running demand <strong>${nf(a.runningNm3Min, 2)}</strong></div>
      <div class="air-wf-row"><i style="background:#fb923c"></i>Leakage (${nf(a.leakagePct, 0)}%) <strong>+ ${nf(a.leakageNm3Min, 2)}</strong></div>
      <div class="air-wf-row"><i style="background:#f472b6"></i>Future expansion (${nf(a.futurePct, 0)}%) <strong>+ ${nf(a.futureNm3Min, 2)}</strong></div>
      <div class="air-wf-row"><i style="background:#fde68a"></i>Design FAD <strong>${nf(a.designNm3Min, 2)}</strong></div>
      <div class="air-wf-row"><i style="background:rgba(251,191,36,.35)"></i>Duty spare (${ac.duty} duty) <strong>${nf(spare, 2)}</strong></div>
      <div class="air-wf-row"><i style="background:rgba(148,163,184,.35)"></i>Standby compressor <strong>${nf(standby, 2)}</strong></div>
    </div>`;

  $('air-equipment').innerHTML = [
    equipCard({
      tone: 'amber',
      tag: `AC-01…${pad2(ac.total)}`,
      duty: `${ac.duty} duty + ${ac.standby} standby`,
      name: 'Oil-flooded rotary screw compressor',
      size: `${ac.total} × ${ac.kwEach} kW · ${ac.fadEachM3Min} m³/min FAD each`,
      spec: `VFD screw compressor at ${ac.workingPressureBar} bar working pressure with integrated aftercooler, moisture separator, oil filter/separator, safety valve and controller. Specific power ${ac.specificPower} kW/(m³/min).`,
      facts: [['Duty FAD', `${nf(ac.dutyCapacityM3Min, 2)} Nm³/min`], ['Installed FAD', `${nf(ac.installedFadM3Min, 2)} Nm³/min`], ['Power at design', `${nf(ac.designKw, 1)} kW`], ['Full-duty power', `${nf(ac.fullDutyKw, 1)} kW`]],
    }),
    equipCard({
      tone: 'amber',
      tag: `DRY-01…${pad2(dry.total)}`,
      duty: `${dry.duty} duty + ${dry.standby} standby`,
      name: 'Refrigerated dryer & filter set',
      size: `${dry.total} × ${dry.capacityM3Min} m³/min · ${dry.pdpC}°C PDP`,
      spec: `Air-cooled refrigerated dryer with pre-filter (3 µm), coalescing/oil-removal filter (0.01 µm, 0.01 mg/m³), differential-pressure indicators and bypass piping. General plant air to ISO 8573-1:2010 Class 2.4.1.`,
      facts: [['Dew point', `${dry.pdpC}°C`], ['Dryer power', `${dry.operatingKw} kW operating`], ['Air quality', 'Class 2.4.1'], ['Filtration', '3 µm + 0.01 µm']],
    }),
    equipCard({
      tone: 'amber',
      tag: `REC-01…${pad2(rec.qty)} · COND`,
      duty: '2 duty receivers',
      name: 'Air receivers & condensate treatment',
      size: `${rec.qty} × ${rec.volumeEachM3} m³ · 10 bar design`,
      spec: `Vertical carbon-steel receivers with automatic drains, safety relief valves and pressure gauges; oil-water separators for compressor/dryer/filter condensate; separate drain routing to oil-free water.`,
      facts: [['Total storage', `${rec.totalM3} m³`], ['Storage ratio', `${rec.litresPerM3Min} L/(m³/min)`], ['Design pressure', '10 bar'], ['Drains', 'Zero-loss auto drains']],
    }),
    equipCard({
      tone: 'amber',
      tag: `FAN-01…${pad2(vent.fanTotal)}`,
      duty: `${vent.fanDuty} duty + ${vent.fanStandby} standby`,
      name: 'Compressor-room exhaust fan',
      size: `${vent.fanTotal} × ${n0(vent.fanM3H)} m³/h · ${vent.fanKw} kW each`,
      spec: `Axial wall/wall-mounted exhaust fans interlocked with compressors, low-level inlet louvres on the opposite wall, high-level temperature sensor and alarm; keep room below 40°C.`,
      facts: [['Heat to room', `${nf(vent.heatToRoomKw, 1)} kW`], ['Calculated airflow', `${n0(vent.airflowM3h)} m³/h`], ['Allowable rise', `${r.inputs.air.ventilation.deltaTK} K`], ['Installed fan power', `${nf(vent.installedKw, 1)} kW`]],
    }),
  ].join('');
}

// ---------------------------------------------------------------------------
// Electrical
// ---------------------------------------------------------------------------
function renderElectrical(r) {
  const e = r.electrical;
  const c = r.cooling;
  const a = r.air;
  const utilConnected = c.plant.installedKw + a.plant.installedKw;
  const ess = e.essential;

  $('elec-tiles').innerHTML = [
    tile('violet', 'Connected load', n0(e.connectedKw), 'kW', `IMMs + auxiliaries ${n0(r.totals.immConnectedKw)} kW · central utilities ${n0(utilConnected)} kW · building ${n0(r.inputs.electrical.buildingConnectedKw)} kW`, `Machine connected load = motors ${n0(r.totals.motorConnectedKw)} + heaters ${n0(r.totals.heaterConnectedKw)} + MTCs ${n0(r.totals.mtcConnectedKw)} + dryers/robots ${n0(r.totals.auxConnectedKw)} kW`),
    tile('violet', 'Maximum demand', n0(e.demandKw), 'kW', `Overall diversity ${nf(e.overallDiversity * 100, 1)}% · ${n0(e.kvaBefore)} kVA before PFC → ${n0(e.kvaCorrected)} kVA at PF ${e.pfTarget.toFixed(2)}`, 'Demand = diversified machine load + full-duty chiller plant + air plant at design + diversified building services.'),
    tile('violet', 'Transformer selection', n0(e.transformerKva), 'kVA', `11/0.415 kV · ${nf(e.transformerLoadPct, 1)}% loaded at PF ${e.pfTarget.toFixed(2)} · ${nf(e.transformerSparePctActual, 1)}% spare`, `Required ${n0(e.transformerRequiredKva)} kVA including ${nf(e.transformerSparePctRequired, 0)}% spare → next standard ${n0(e.transformerKva)} kVA. Main incomer ${n0(e.mainIncomerA)} A; design current ${n0(e.demandCurrentA)} A.`),
    tile('violet', 'Power factor & standby DG', `${n0(e.pfCorrectionKvar)} kvar · ${n0(ess.dgKva)} kVA`, '', `APFC ${e.pfBefore.toFixed(2)} → ${e.pfTarget.toFixed(2)} (${nf(e.pfCorrectionKvarRequired, 1)} kvar required → ${n0(e.pfCorrectionKvar)} kvar bank)`, `DG ${n0(ess.dgKva)} kVA / ${n0(ess.dgKw)} kW carries ${nf(ess.essentialKw, 1)} kW essential load (~${nf(ess.loadPct, 0)}% of rating): essential building + one chiller train + one compressor/dryer.`),
  ].join('');

  $('load-table-body').innerHTML = e.loadSchedule.map((row) => {
    const cls = row.key === 'heaters' ? ' hbar--amber' : row.key === 'cooling' ? ' hbar--violet' : row.key === 'air' ? ' hbar--amber' : '';
    return `<tr>
      <td><span class="strong">${esc(row.category)}</span></td>
      <td class="num">${nf(row.connectedKw, 1)}</td>
      <td class="num">${row.df.toFixed(3)}</td>
      <td class="num strong">${nf(row.demandKw, 1)}</td>
      <td class="bar-cell"><div class="hbar${cls}" title="${pctOf(row.demandKw, e.demandKw)} of maximum demand"><span style="width:${((row.demandKw / Math.max(e.demandKw, 1e-9)) * 100).toFixed(1)}%"></span></div></td>
    </tr>`;
  }).join('');
  $('load-totals').innerHTML = `<tr>
    <td>Total · ${r.totals.count} IMMs + central utilities + building</td>
    <td class="num">${nf(e.connectedKw, 1)}</td>
    <td class="num">${e.overallDiversity.toFixed(3)}</td>
    <td class="num">${nf(e.demandKw, 1)}</td>
    <td class="bar-cell"><div class="hbar"><span style="width:100%"></span></div></td>
  </tr>`;

  $('power-summary').innerHTML = `
    <div class="panel-head"><div><span class="eyebrow">Single-line summary</span><h4>Transformer, PFC &amp; standby</h4></div></div>
    <div class="power-block">
      <h4 style="margin-top:0">Transformer &amp; power factor</h4>
      <dl class="kv-list">
        <div class="kv-row"><dt class="kv-key">Maximum demand</dt><dd class="kv-val">${n0(e.demandKw)} kW</dd></div>
        <div class="kv-row"><dt class="kv-key">kVA at PF ${e.pfBefore.toFixed(2)} (before PFC)</dt><dd class="kv-val">${n0(e.kvaBefore)} kVA</dd></div>
        <div class="kv-row"><dt class="kv-key">APFC required / selected</dt><dd class="kv-val">${nf(e.pfCorrectionKvarRequired, 1)} / ${n0(e.pfCorrectionKvar)} kvar</dd></div>
        <div class="kv-row"><dt class="kv-key">kVA at PF ${e.pfTarget.toFixed(2)} (after PFC)</dt><dd class="kv-val">${n0(e.kvaCorrected)} kVA</dd></div>
        <div class="kv-row"><dt class="kv-key">Required rating incl. ${nf(e.transformerSparePctRequired, 0)}% spare</dt><dd class="kv-val">${n0(e.transformerRequiredKva)} kVA</dd></div>
        <div class="kv-row kv-major"><dt class="kv-key">Selected transformer</dt><dd class="kv-val">${n0(e.transformerKva)} kVA</dd></div>
        <div class="kv-row"><dt class="kv-key">Transformer load at design demand</dt><dd class="kv-val">${nf(e.transformerLoadPct, 1)}% (${nf(e.transformerSparePctActual, 1)}% spare)</dd></div>
        <div class="kv-row"><dt class="kv-key">Main incomer / busbar</dt><dd class="kv-val">${n0(e.mainIncomerA)} A ACB</dd></div>
      </dl>
    </div>
    <div class="power-block">
      <h4 style="margin-top:0">Standby generator — essential loads only</h4>
      <dl class="kv-list">
        <div class="kv-row"><dt class="kv-key">Essential building services</dt><dd class="kv-val">${nf(ess.buildingKw, 1)} kW</dd></div>
        <div class="kv-row"><dt class="kv-key">One chiller train (chiller + CHWP + CWP + tower fan)</dt><dd class="kv-val">${nf(ess.oneChillerTrainKw, 1)} kW</dd></div>
        <div class="kv-row"><dt class="kv-key">One compressor + dryer</dt><dd class="kv-val">${nf(ess.oneCompressorTrainKw, 1)} kW</dd></div>
        <div class="kv-row"><dt class="kv-key">Total essential load</dt><dd class="kv-val">${nf(ess.essentialKw, 1)} kW</dd></div>
        <div class="kv-row"><dt class="kv-key">Required DG kVA (${nf(r.inputs.electrical.dgSizingMargin, 2)} margin)</dt><dd class="kv-val">${nf(ess.requiredKva, 1)} kVA</dd></div>
        <div class="kv-row kv-major"><dt class="kv-key">Selected standby DG</dt><dd class="kv-val">${n0(ess.dgKva)} kVA / ${n0(ess.dgKw)} kW</dd></div>
        <div class="kv-row"><dt class="kv-key">Loading at essential load</dt><dd class="kv-val">${nf(ess.loadPct, 1)}%</dd></div>
      </dl>
      <div class="callout">Essential supply only. This DG does not back up all 26 IMMs or full production; a full-production standby generator would be sized close to the main transformer rating and is outside this demo.</div>
    </div>
    <div class="callout callout--teal">MCC-01 feeds IMM auxiliary loads (heaters, MTCs, dryers, robots, loaders). MCC-02 feeds the chiller plant, cooling tower, compressed-air plant and building services. Final feeder sizes, fault levels, protection coordination and cable schedules require a detailed electrical study.</div>`;
}

// ---------------------------------------------------------------------------
// Energy & OPEX
// ---------------------------------------------------------------------------
function renderEnergy(r) {
  const en = r.energy;
  const c = r.cooling;
  const a = r.air;
  const energyCost = en.chillerEnergyCost + en.airEnergyCost;
  const chillerMwh = en.chillerPlantAnnualKwh / 1000;
  const airMwh = en.airPlantAnnualKwh / 1000;
  const totalMwh = Math.max(en.utilityAnnualKwh / 1000, 1e-9);
  const costTotal = Math.max(en.totalAnnualOpex, 1e-9);

  $('energy-tiles').innerHTML = [
    tile('teal', 'Utility electricity', nf(totalMwh, 1), 'MWh/yr', `Chiller plant ${nf(chillerMwh, 1)} MWh + compressed air ${nf(airMwh, 1)} MWh`, `${n0(en.annualHours)} h/yr (${en.hoursPerDay} h × ${en.daysPerYear} days) × ${nf(en.loadFactorPct, 0)}% average load × part-load factors 0.88 / 0.90`),
    tile('blue', 'Annual energy cost', money(energyCost), '/yr', `Chiller ${money(en.chillerEnergyCost)} + compressed air ${money(en.airEnergyCost)} at $${en.tariffUsdPerKwh.toFixed(2)}/kWh`, `≈ ${lakh(energyCost * en.fxBdtPerUsd)} per year at ৳${en.fxBdtPerUsd}/USD`),
    tile('teal', 'Cooling-tower make-up water', n0(en.makeupAnnualM3), 'm³/yr', `${c.water.makeupDailyM3} m³/day · $${en.waterCostUsdPerM3.toFixed(2)}/m³ → ${money(en.waterAnnualCost)}/yr`, `COC ${c.water.towerCop} · evaporation + drift + blowdown · tracks average load factor`),
    tile('violet', 'Total annual utility OPEX', money(en.totalAnnualOpex), '/yr', `Energy + water only · excludes labour, consumables and machine-side process energy`, `≈ ${lakh(en.totalAnnualOpex * en.fxBdtPerUsd)} per year · grid CO₂e ≈ ${n0(en.co2Tonnes)} t/yr at 0.62 kg/kWh`),
  ].join('');

  const costRows = [
    ['Chiller plant energy', en.chillerEnergyCost, chillerMwh, 'energy-fill'],
    ['Compressed-air plant energy', en.airEnergyCost, airMwh, 'energy-fill energy-fill--amber'],
    ['Make-up water', en.waterAnnualCost, null, 'energy-fill energy-fill--blue'],
  ];
  $('energy-breakdown').innerHTML = `
    <div class="energy-grid">
      <div class="energy-col">
        <h4>Electricity consumption</h4>
        <p>Central plants only · ${nf(totalMwh, 1)} MWh per year at ${nf(en.loadFactorPct, 0)}% average load.</p>
        <div class="energy-rows">
          <div>
            <div class="energy-row-head"><span>Chiller plant (chillers + CHW pumps + CWP + tower fans)</span><strong>${nf(chillerMwh, 1)} MWh · ${pctOf(chillerMwh, totalMwh)}</strong></div>
            <div class="energy-track"><div class="energy-fill" style="width:${((chillerMwh / totalMwh) * 100).toFixed(1)}%"></div></div>
          </div>
          <div>
            <div class="energy-row-head"><span>Compressed-air plant (compressors + dryers + ventilation)</span><strong>${nf(airMwh, 1)} MWh · ${pctOf(airMwh, totalMwh)}</strong></div>
            <div class="energy-track"><div class="energy-fill energy-fill--amber" style="width:${((airMwh / totalMwh) * 100).toFixed(1)}%"></div></div>
          </div>
        </div>
        <div class="energy-foot">
          <span>Chiller plant at design: <strong>${nf(en.chillerPlantDesignKw, 1)} kW</strong> (system COP ${c.plant.systemCop})</span>
          <span>Air plant at design: <strong>${nf(en.airPlantOperatingKw, 1)} kW</strong></span>
          <span>Annual kWh = design kW × annual hours × load factor × part-load factor</span>
        </div>
      </div>
      <div class="energy-col">
        <h4>Annual cost breakdown</h4>
        <p>Energy and water only · ${money(en.totalAnnualOpex)} per year.</p>
        <div class="energy-rows">
          ${costRows.map(([label, val, , cls]) => `<div>
            <div class="energy-row-head"><span>${label}</span><strong>${money(val)} · ${pctOf(val, costTotal)}</strong></div>
            <div class="energy-track"><div class="${cls}" style="width:${((val / costTotal) * 100).toFixed(1)}%"></div></div>
          </div>`).join('')}
          <div>
            <div class="energy-row-head"><span>Total annual utility OPEX</span><strong>${money(en.totalAnnualOpex)} · 100.0%</strong></div>
            <div class="energy-track"><div class="energy-fill energy-fill--violet" style="width:100%"></div></div>
          </div>
        </div>
        <div class="energy-foot">
          <span>Tariff: <strong>$${en.tariffUsdPerKwh.toFixed(2)}/kWh</strong></span>
          <span>Water: <strong>$${en.waterCostUsdPerM3.toFixed(2)}/m³</strong></span>
          <span>Indicative accuracy: <strong>±30%</strong> (concept stage)</span>
        </div>
      </div>
    </div>`;
}

// ---------------------------------------------------------------------------
// Equipment schedule & budget
// ---------------------------------------------------------------------------
function renderEquipment(r) {
  $('equipment-table-body').innerHTML = r.equipmentSchedule.map((item) => `<tr>
    <td class="tag-cell">${esc(item.tag)}</td>
    <td class="item-cell">${esc(item.item)}</td>
    <td class="spec-cell">${esc(item.spec)}</td>
    <td class="num">${item.qty}</td>
    <td>${esc(item.dutyStandby)}</td>
    <td class="num">${item.ratedKw ? nf(item.ratedKw, 1) : '—'}</td>
  </tr>`).join('');

  const b = r.budget;
  $('budget-summary').innerHTML = `
    <div class="sum-card"><span class="sum-label">Low estimate</span><span class="sum-value">${money(b.totalLow)}</span><span class="sum-sub">≈ ${taka(b.totalLowBdt)} · ${lakh(b.totalLowBdt)}</span></div>
    <div class="sum-card sum-card--accent"><span class="sum-label">Budget midpoint</span><span class="sum-value">${money(b.totalMid)}</span><span class="sum-sub">≈ ${taka(b.totalMidBdt)} · ${lakh(b.totalMidBdt)} · includes ${nf(b.contingencyPct, 0)}% contingency</span></div>
    <div class="sum-card"><span class="sum-label">High estimate</span><span class="sum-value">${money(b.totalHigh)}</span><span class="sum-sub">≈ ${taka(b.totalHighBdt)} · ${lakh(b.totalHighBdt)}</span></div>`;

  $('budget-table-body').innerHTML = b.bom.map((line) => `<tr>
    <td class="cat-cell"><span>${esc(line.category)}</span></td>
    <td class="item-cell">${esc(line.item)}${line.remark ? `<div style="font-weight:400;color:var(--dim);font-size:.72rem;margin-top:2px">${esc(line.remark)}</div>` : ''}</td>
    <td class="num">${line.qty}</td>
    <td>${esc(line.unit)}</td>
    <td class="num">${money(line.unitLow)} – ${money(line.unitHigh)}</td>
    <td class="num">${money(line.low)}</td>
    <td class="num">${money(line.high)}</td>
  </tr>`).join('');
  $('budget-totals').innerHTML = `
    <tr><td colspan="5">Subtotal before contingency</td><td class="num">${money(b.subtotalLow)}</td><td class="num">${money(b.subtotalHigh)}</td></tr>
    <tr><td colspan="5">Contingency (${nf(b.contingencyPct, 0)}%)</td><td class="num">${money(b.contingencyLow)}</td><td class="num">${money(b.contingencyHigh)}</td></tr>
    <tr class="grand"><td colspan="5">Total utility budget (USD, rounded up to nearest $5,000)</td><td class="num">${money(b.totalLow)}</td><td class="num">${money(b.totalHigh)}</td></tr>
    <tr><td colspan="5">Equivalent in BDT at ৳${r.energy.fxBdtPerUsd}/USD</td><td class="num">${taka(b.totalLowBdt)}</td><td class="num">${taka(b.totalHighBdt)}</td></tr>`;
}

// ---------------------------------------------------------------------------
// 26 IMM schedule
// ---------------------------------------------------------------------------
const CLAMP_SIZES = Object.keys(SIZE_CATALOG).map(Number).sort((a, b) => a - b);

function typeOptions(selected) {
  return ['AE', 'SH', 'H'].map((code) => `<option value="${code}"${selected === code ? ' selected' : ''} title="${MACHINE_TYPES[code].label}">${code}</option>`).join('');
}

function scheduleTotalsHtml(r) {
  const t = r.totals;
  const airInputTotal = r.machines.reduce((sum, m) => sum + Number(m.airNm3Min || 0), 0);
  return `<tr class="total-row">
    <td colspan="4">Total · ${t.count} IMMs</td>
    <td class="num">—</td>
    <td class="num" id="total-motor">${nf(t.motorConnectedKw, 1)}</td>
    <td class="num">—</td>
    <td class="num">—</td>
    <td class="num" id="total-air-input">${nf(airInputTotal, 2)}</td>
    <td class="num" id="total-cool">${nf(t.coolingConnectedKw, 1)}</td>
    <td class="num" id="total-tr">${nf(t.coolingConnectedTr, 1)}</td>
    <td class="num" id="total-air">${nf(t.airRunningNm3Min, 2)}</td>
    <td class="num" id="total-conn">${nf(t.immConnectedKw, 1)}</td>
  </tr>`;
}

function renderSchedule(r) {
  const t = r.totals;
  const maxCount = Math.max(...t.bySize.map((g) => g.count), 1);
  const order = ['AE', 'SH', 'H'];
  $('mix-strip').innerHTML = t.bySize.map((g) => {
    const bar = order.filter((code) => g.types[code] > 0).map((code) => `<i style="width:${((g.types[code] / g.count) * 100).toFixed(1)}%;background:${MACHINE_TYPES[code].color}" title="${MACHINE_TYPES[code].label}: ${g.types[code]}"></i>`).join('');
    const types = order.filter((code) => g.types[code] > 0).map((code) => `<span>${code} ${g.types[code]}</span>`).join('');
    return `<div class="mix-item" title="${g.sizeT} T: ${g.count} machine(s), ${nf(g.coolingKw, 1)} kW cooling, ${nf(g.coolingTr, 1)} TR">
      <div class="mix-top"><strong>${g.sizeT} T</strong><span>${g.count} ×</span></div>
      <div class="mix-bar" style="width:${Math.max(28, (g.count / maxCount) * 100).toFixed(0)}%">${bar}</div>
      <div class="mix-types">${types}</div>
    </div>`;
  }).join('');

  $('schedule-body').innerHTML = r.machines.map((m, index) => {
    const options = CLAMP_SIZES.map((size) => `<option value="${size}"${size === m.sizeT ? ' selected' : ''}>${size} T</option>`).join('');
    return `<tr data-id="${m.id}">
      <td class="idx-cell">${pad2(index + 1)}</td>
      <td class="id-cell">${m.id}</td>
      <td><select data-field="sizeT" data-id="${m.id}" aria-label="${m.id} clamp tonnage">${options}</select></td>
      <td><select data-field="type" data-id="${m.id}" aria-label="${m.id} machine type (AE all-electric, SH servo-hydraulic, H hydraulic)" title="${MACHINE_TYPES[m.type].label}">${typeOptions(m.type)}</select></td>
      <td class="num"><input type="number" data-field="utilPct" data-id="${m.id}" aria-label="${m.id} utilisation percent" value="${m.utilPct}" min="0" max="100" step="1" inputmode="decimal"></td>
      <td class="num"><input type="number" data-field="motorKw" data-id="${m.id}" aria-label="${m.id} motor kW" value="${m.motorKw}" min="0" max="500" step="1" inputmode="decimal"></td>
      <td class="num"><input type="number" data-field="shotG" data-id="${m.id}" aria-label="${m.id} shot weight grams" value="${m.shotG}" min="1" max="20000" step="5" inputmode="decimal"></td>
      <td class="num"><input type="number" data-field="cycleS" data-id="${m.id}" aria-label="${m.id} cycle seconds" value="${m.cycleS}" min="1" max="600" step="0.5" inputmode="decimal"></td>
      <td class="num"><input type="number" data-field="airNm3Min" data-id="${m.id}" aria-label="${m.id} air demand Nm3 per minute" value="${m.airNm3Min}" min="0" max="20" step="0.05" inputmode="decimal"></td>
      <td class="num calc" id="cool-${m.id}">${nf(m.coolingKw, 1)}</td>
      <td class="num calc" id="tr-${m.id}">${nf(m.coolingTr, 2)}</td>
      <td class="num calc" id="air-${m.id}">${nf(m.airOperatingNm3Min, 2)}</td>
      <td class="num calc" id="conn-${m.id}">${nf(m.connectedKw, 1)}</td>
    </tr>`;
  }).join('');

  $('schedule-totals').innerHTML = scheduleTotalsHtml(r);
}

function updateScheduleDerived(r) {
  for (const m of r.machines) {
    const cool = $(`cool-${m.id}`);
    const tr = $(`tr-${m.id}`);
    const air = $(`air-${m.id}`);
    const conn = $(`conn-${m.id}`);
    if (cool) cool.textContent = nf(m.coolingKw, 1);
    if (tr) tr.textContent = nf(m.coolingTr, 2);
    if (air) air.textContent = nf(m.airOperatingNm3Min, 2);
    if (conn) conn.textContent = nf(m.connectedKw, 1);
  }
  const totals = $('schedule-totals');
  if (totals) totals.innerHTML = scheduleTotalsHtml(r);
}

// ---------------------------------------------------------------------------
// Render orchestration
// ---------------------------------------------------------------------------
function renderAll(options = {}) {
  const { skipSchedule = false } = options;
  renderSummary(result);
  renderCooling(result);
  renderAir(result);
  renderElectrical(result);
  renderEnergy(result);
  renderEquipment(result);
  if (skipSchedule) updateScheduleDerived(result);
  else renderSchedule(result);
}

function commit(options = {}) {
  result = calculate(state.machines, state.inputs);
  renderAll(options);
  saveState();
}

// ---------------------------------------------------------------------------
// Controls
// ---------------------------------------------------------------------------
const controlInputs = () => [...document.querySelectorAll('[data-path]')];

function syncControls() {
  for (const el of controlInputs()) {
    const value = getPath(state.inputs, el.dataset.path);
    if (value != null && Number.isFinite(Number(value))) el.value = value;
  }
}

function handleControlInput(event) {
  const el = event.target.closest('[data-path]');
  if (!el) return;
  const value = el.valueAsNumber;
  if (!Number.isFinite(value)) return; // wait for a valid number
  setPath(state.inputs, el.dataset.path, value);
  commit({ skipSchedule: true });
}

function handleControlBlur(event) {
  const el = event.target.closest('[data-path]');
  if (!el) return;
  const value = el.valueAsNumber;
  if (!Number.isFinite(value)) {
    const restored = getPath(state.inputs, el.dataset.path);
    el.value = restored;
  }
}

// Schedule editing
const FIELD_BOUNDS = {
  utilPct: [0, 100],
  motorKw: [0, 500],
  shotG: [1, 20000],
  cycleS: [1, 600],
  airNm3Min: [0, 20],
};

function scheduleRowInput(event) {
  const el = event.target.closest('input[data-field]');
  if (!el) return;
  const machine = state.machines.find((m) => m.id === el.dataset.id);
  if (!machine) return;
  const field = el.dataset.field;
  const raw = el.valueAsNumber;
  if (!Number.isFinite(raw)) return;
  const [lo, hi] = FIELD_BOUNDS[field] || [0, 1e9];
  const value = Math.min(Math.max(raw, lo), hi);
  if (value !== raw) el.value = value;
  machine[field] = value;
  commit({ skipSchedule: true });
}

function scheduleRowSelect(event) {
  const el = event.target.closest('select[data-field]');
  if (!el) return;
  const index = state.machines.findIndex((m) => m.id === el.dataset.id);
  if (index < 0) return;
  const current = state.machines[index];
  const field = el.dataset.field;
  if (field === 'sizeT') {
    const sizeT = Number(el.value);
    state.machines[index] = createMachine(current.id, sizeT, current.type, { utilPct: current.utilPct });
  } else if (field === 'type') {
    state.machines[index] = { ...current, type: el.value };
  }
  commit(); // rebuild the schedule so auto-filled specs are visible
}

function resetAll() {
  state = freshState();
  try { localStorage.removeItem(STORAGE_KEY); } catch { /* ignore */ }
  syncControls();
  commit();
  showToast('Design basis restored to the 26-IMM baseline');
}

// ---------------------------------------------------------------------------
// Tabs
// ---------------------------------------------------------------------------
function initTabs() {
  const buttons = [...document.querySelectorAll('.tab-btn[data-tab-target]')];
  for (const btn of buttons) {
    btn.addEventListener('click', () => {
      const targetId = btn.dataset.tabTarget;
      for (const b of buttons) {
        const active = b === btn;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-selected', active ? 'true' : 'false');
        const panel = $(b.dataset.tabTarget);
        if (panel) panel.hidden = !active;
      }
      const target = $(targetId);
      if (target) target.hidden = false;
    });
  }
}

// ---------------------------------------------------------------------------
// Downloads (CSV, JSON, and a dependency-free stored ZIP for the CSV pack)
// ---------------------------------------------------------------------------
function downloadBlob(filename, blob) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function downloadText(filename, text, mime = 'text/csv;charset=utf-8') {
  downloadBlob(filename, new Blob(['\ufeff', text], { type: mime }));
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** Minimal ZIP writer using the STORE method (no compression) — enough for a small CSV bundle. */
function makeZip(files) {
  const encoder = new TextEncoder();
  const now = new Date();
  const dosTime = ((now.getHours() & 0x1f) << 11) | ((now.getMinutes() & 0x3f) << 5) | Math.floor(now.getSeconds() / 2);
  const dosDate = (((now.getFullYear() - 1980) & 0x7f) << 9) | (((now.getMonth() + 1) & 0x0f) << 5) | (now.getDate() & 0x1f);
  const entries = files.map((f) => {
    const name = encoder.encode(f.name);
    const data = encoder.encode(f.text);
    return { name, data, crc: crc32(data), offset: 0 };
  });
  let offset = 0;
  const localChunks = [];
  for (const entry of entries) {
    entry.offset = offset;
    const header = new Uint8Array(30 + entry.name.length);
    const view = new DataView(header.buffer);
    view.setUint32(0, 0x04034b50, true);
    view.setUint16(4, 20, true);
    view.setUint16(6, 0x0800, true); // UTF-8 names
    view.setUint16(8, 0, true); // STORE
    view.setUint16(10, dosTime, true);
    view.setUint16(12, dosDate, true);
    view.setUint32(14, entry.crc, true);
    view.setUint32(18, entry.data.length, true);
    view.setUint32(22, entry.data.length, true);
    view.setUint16(26, entry.name.length, true);
    view.setUint16(28, 0, true);
    header.set(entry.name, 30);
    localChunks.push(header, entry.data);
    offset += header.length + entry.data.length;
  }
  const centralChunks = [];
  let centralSize = 0;
  for (const entry of entries) {
    const central = new Uint8Array(46 + entry.name.length);
    const view = new DataView(central.buffer);
    view.setUint32(0, 0x02014b50, true);
    view.setUint16(4, 20, true);
    view.setUint16(6, 20, true);
    view.setUint16(8, 0x0800, true);
    view.setUint16(10, 0, true);
    view.setUint16(12, dosTime, true);
    view.setUint16(14, dosDate, true);
    view.setUint32(16, entry.crc, true);
    view.setUint32(20, entry.data.length, true);
    view.setUint32(24, entry.data.length, true);
    view.setUint16(28, entry.name.length, true);
    view.setUint16(30, 0, true);
    view.setUint16(32, 0, true);
    view.setUint16(34, 0, true);
    view.setUint16(36, 0, true);
    view.setUint32(38, 0, true);
    view.setUint32(42, entry.offset, true);
    central.set(entry.name, 46);
    centralChunks.push(central);
    centralSize += central.length;
  }
  const end = new Uint8Array(22);
  const view = new DataView(end.buffer);
  view.setUint32(0, 0x06054b50, true);
  view.setUint16(4, 0, true);
  view.setUint16(6, 0, true);
  view.setUint16(8, entries.length, true);
  view.setUint16(10, entries.length, true);
  view.setUint32(12, centralSize, true);
  view.setUint32(16, offset, true);
  view.setUint16(20, 0, true);
  return new Blob([...localChunks, ...centralChunks, end], { type: 'application/zip' });
}

function scenarioPayload() {
  return {
    generatedAt: new Date().toISOString(),
    model: 'IMM-26 Light Engineering Plant — Utility Concept Design',
    status: 'CONCEPT / DEMO — not for construction',
    inputs: state.inputs,
    machines: state.machines,
    result,
  };
}

function handleDownload(event) {
  const btn = event.target.closest('[data-download]');
  if (!btn) return;
  const type = btn.dataset.download;
  const stamp = new Date().toISOString().slice(0, 10);
  if (type === 'schedule') {
    downloadText(`IMM-26_machine_schedule_${stamp}.csv`, machineScheduleCsv(result));
    showToast('Downloaded: 26-IMM machine schedule (CSV)');
  } else if (type === 'equipment') {
    downloadText(`IMM-26_equipment_schedule_${stamp}.csv`, equipmentScheduleCsv(result));
    showToast('Downloaded: equipment schedule (CSV)');
  } else if (type === 'budget') {
    downloadText(`IMM-26_budget_bom_${stamp}.csv`, budgetCsv(result));
    showToast('Downloaded: budget BOM (CSV)');
  } else if (type === 'loads') {
    downloadText(`IMM-26_electrical_load_schedule_${stamp}.csv`, electricalLoadCsv(result));
    showToast('Downloaded: electrical load schedule (CSV)');
  } else if (type === 'json') {
    downloadText(`IMM-26_design_scenario_${stamp}.json`, JSON.stringify(scenarioPayload(), null, 2), 'application/json;charset=utf-8');
    showToast('Downloaded: current design scenario (JSON)');
  } else if (type === 'pack') {
    const pack = makeZip([
      { name: `IMM-26_machine_schedule_${stamp}.csv`, text: `\ufeff${machineScheduleCsv(result)}` },
      { name: `IMM-26_equipment_schedule_${stamp}.csv`, text: `\ufeff${equipmentScheduleCsv(result)}` },
      { name: `IMM-26_budget_bom_${stamp}.csv`, text: `\ufeff${budgetCsv(result)}` },
      { name: `IMM-26_electrical_load_schedule_${stamp}.csv`, text: `\ufeff${electricalLoadCsv(result)}` },
      { name: `IMM-26_design_scenario_${stamp}.json`, text: JSON.stringify(scenarioPayload(), null, 2) },
    ]);
    downloadBlob(`IMM-26_utility_tables_${stamp}.zip`, pack);
    showToast('Downloaded: CSV pack + scenario JSON (ZIP)');
  }
}

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------
function init() {
  syncControls();
  renderAll();
  initTabs();

  document.addEventListener('input', handleControlInput);
  document.addEventListener('focusout', handleControlBlur);
  document.addEventListener('click', handleDownload);
  $('reset-btn').addEventListener('click', resetAll);

  const body = $('schedule-body');
  body.addEventListener('input', scheduleRowInput);
  body.addEventListener('change', scheduleRowSelect);

  const footerDate = $('footer-date');
  if (footerDate) {
    footerDate.textContent = `Baseline generated ${new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}`;
  }
}

init();
