/**
 * IMM-26 Light Engineering Plant — concept utility sizing model.
 *
 * This is a FEED / concept-stage educational demo, not a substitute for
 * machine nameplate data, vendor selections, detailed engineering or a
 * licensed engineer's design. All assumptions live in DEFAULT_INPUTS,
 * SIZE_CATALOG and MACHINE_TYPES so they can be reviewed and changed.
 */

export const COOLING_KW_PER_TR = 3.5168525;
export const WATER_CP_KJ_PER_KG_K = 4.186;
export const WATER_DENSITY_KG_PER_M3 = 1000;
export const AIR_GAS_CONSTANT_KW_PER_NM3_MIN = 6.0; // kW per (Nm3/min) at ~7.5 bar
export const STANDARD_MOTOR_KW = [0.75, 1.1, 1.5, 2.2, 3, 4, 5.5, 7.5, 11, 15, 18.5, 22, 30, 37, 45, 55, 75, 90, 110, 132, 160, 200, 250, 315];
export const STANDARD_FLOWS_M3H = [5, 8, 10, 15, 20, 25, 30, 40, 50, 60, 65, 75, 80, 90, 95, 100, 120, 150, 180, 200, 250, 300, 350, 400, 500];
export const STANDARD_TANK_L = [200, 300, 400, 500, 750, 1000, 1500, 2000, 2500, 3000, 4000, 5000, 6000, 8000, 10000, 12000, 15000, 20000];
export const STANDARD_CHILLER_TR = [50, 60, 75, 80, 100, 120, 150, 175, 200, 250, 300, 350, 400, 500, 600, 700, 800];
export const STANDARD_TOWER_TR = [50, 75, 100, 120, 150, 175, 200, 250, 300, 350, 400, 500];
export const STANDARD_TRANSFORMER_KVA = [630, 800, 1000, 1250, 1600, 2000, 2500, 3150];
export const STANDARD_DG_KVA = [250, 320, 400, 500, 630, 800, 1000, 1250, 1600];
export const STANDARD_INCOMER_A = [630, 800, 1000, 1250, 1600, 2000, 2500, 3200, 4000];
export const STANDARD_CAPACITOR_KVAR = [50, 75, 100, 125, 150, 175, 200, 225, 250, 275, 300, 325, 350, 375, 400, 450, 500, 550, 600, 650, 700, 750, 800, 900, 1000];
export const PIPE_DN_MM = [15, 20, 25, 32, 40, 50, 65, 80, 100, 125, 150, 200, 250, 300, 350, 400, 450, 500, 600];

export const TOWER_FAN_KW_BY_TR = {
  50: 2.2, 75: 3.0, 100: 4.0, 120: 5.5, 150: 7.5, 175: 9.0, 200: 11.0,
  250: 15.0, 300: 18.5, 350: 22.0, 400: 25.0, 500: 30.0,
};

export const MACHINE_TYPES = {
  H: { code: 'H', label: 'Hydraulic', hydraulicFactor: 0.38, color: '#f59e0b' },
  SH: { code: 'SH', label: 'Servo-hydraulic', hydraulicFactor: 0.22, color: '#38bdf8' },
  AE: { code: 'AE', label: 'All-electric', hydraulicFactor: 0.08, color: '#34d399' },
};

/**
 * Typical catalogue values used as demo defaults for each clamp size.
 * Replace with real machine nameplate / vendor data before procurement.
 */
export const SIZE_CATALOG = {
  80: { motorKw: 11, shotG: 120, cycleS: 18, airNm3Min: 0.15, heaterKw: 8, mtcKw: 3, dryerKw: 1.5, robotKw: 1.0 },
  120: { motorKw: 15, shotG: 180, cycleS: 22, airNm3Min: 0.20, heaterKw: 10, mtcKw: 4, dryerKw: 2.0, robotKw: 1.5 },
  160: { motorKw: 22, shotG: 260, cycleS: 25, airNm3Min: 0.25, heaterKw: 14, mtcKw: 5, dryerKw: 3.0, robotKw: 2.0 },
  220: { motorKw: 30, shotG: 380, cycleS: 28, airNm3Min: 0.30, heaterKw: 18, mtcKw: 6, dryerKw: 4.0, robotKw: 2.5 },
  280: { motorKw: 37, shotG: 520, cycleS: 32, airNm3Min: 0.35, heaterKw: 22, mtcKw: 7, dryerKw: 4.5, robotKw: 3.0 },
  380: { motorKw: 45, shotG: 800, cycleS: 36, airNm3Min: 0.45, heaterKw: 28, mtcKw: 8, dryerKw: 6.0, robotKw: 4.0 },
  450: { motorKw: 55, shotG: 1100, cycleS: 40, airNm3Min: 0.55, heaterKw: 35, mtcKw: 9, dryerKw: 7.5, robotKw: 5.0 },
  550: { motorKw: 75, shotG: 1600, cycleS: 45, airNm3Min: 0.65, heaterKw: 42, mtcKw: 10, dryerKw: 9.0, robotKw: 6.0 },
};

/** Default 26-machine mix: 6 all-electric, 12 servo-hydraulic, 8 hydraulic. */
export const DEFAULT_MIX = [
  ...Array.from({ length: 2 }, () => ({ sizeT: 80, type: 'AE' })),
  ...Array.from({ length: 2 }, () => ({ sizeT: 80, type: 'SH' })),
  ...Array.from({ length: 3 }, () => ({ sizeT: 120, type: 'SH' })),
  ...Array.from({ length: 2 }, () => ({ sizeT: 120, type: 'AE' })),
  { sizeT: 120, type: 'H' },
  { sizeT: 160, type: 'H' },
  ...Array.from({ length: 3 }, () => ({ sizeT: 160, type: 'SH' })),
  { sizeT: 160, type: 'AE' },
  { sizeT: 220, type: 'H' },
  ...Array.from({ length: 2 }, () => ({ sizeT: 220, type: 'SH' })),
  { sizeT: 220, type: 'AE' },
  ...Array.from({ length: 2 }, () => ({ sizeT: 280, type: 'H' })),
  { sizeT: 280, type: 'SH' },
  { sizeT: 380, type: 'H' },
  { sizeT: 380, type: 'SH' },
  { sizeT: 450, type: 'H' },
  { sizeT: 550, type: 'H' },
];

export const DEFAULT_INPUTS = {
  plant: {
    name: 'IMM-26 Light Engineering Plant',
    location: 'Concept — tropical climate, 35°C DB / 28°C WB',
    hoursPerDay: 16,
    daysPerYear: 300,
    loadFactorPct: 60, // average operating load as % of design load, used for OPEX
    electricityTariffUsdPerKwh: 0.10,
    waterCostUsdPerM3: 0.60,
    fxBdtPerUsd: 120,
  },
  cooling: {
    chwSupplyC: 12,
    chwReturnC: 17,
    processEnergyKwhPerKg: 0.38, // polymer melt + machine heat rejected to mold/barrel cooling
    designMarginPct: 15, // applied to connected cooling load before chiller selection
    chillerCop: 5.0, // water-cooled screw chiller at 37°C entering condenser water
    condenserEnteringC: 37,
    condenserLeavingC: 32,
    ambientDbC: 35,
    ambientWbC: 28,
    towerMarginPct: 10, // applied to full-duty condenser heat rejection
    towerCop: 4.0, // cycles of concentration for cooling-tower water
    towerApproachMinK: 3.0, // advisory check: leaving condenser water - ambient WB
    pumpHeadM: 28,
    pumpEfficiency: 0.72,
    bufferLitresPerKw: 7,
    chwPipeTargetVelocityMs: 1.8,
    condenserPipeTargetVelocityMs: 1.8,
    pipeMaxVelocityMs: 2.4,
    coolingPartLoadFactor: 0.88, // annual energy adjustment for part-load efficiency
  },
  air: {
    pressureBar: 7.5,
    leakagePct: 15,
    futurePct: 10,
    partLoadFactor: 0.90,
    compressor: {
      kw: 30,
      fadM3Min: 5.0,
      workingPressureBar: 7.5,
      heatToRoomFraction: 0.90,
    },
    dryer: { capacityM3Min: 6.5, kw: 1.5, pressureDewPointC: 3 },
    receiver: { volumeM3: 3, qty: 2 },
    pipe: { targetVelocityMs: 10, maxVelocityMs: 15 },
    ventilation: { deltaTK: 10, fanM3H: 9000, fanKw: 1.5 },
  },
  electrical: {
    motorDemandFactor: 0.65,
    heaterDemandFactor: 0.55,
    mtcDemandFactor: 0.35,
    auxDemandFactor: 0.60,
    buildingConnectedKw: 80, // provisional workshop HVAC, lighting, office/IT
    buildingDemandFactor: 0.70,
    essentialBuildingKw: 60, // provisional essential portion carried by standby DG
    pfBefore: 0.88,
    pfTarget: 0.97,
    transformerSparePct: 20,
    lvVoltageV: 415,
    dgPowerFactor: 0.90,
    dgSizingMargin: 1.25, // starting / non-linear load allowance
    dgRatedPf: 0.80,
    chillerTrainStandbyMode: true,
  },
  budget: {
    currency: 'USD',
    contingencyPct: 8,
  },
};

const clone = (value) => (typeof structuredClone === 'function' ? structuredClone(value) : JSON.parse(JSON.stringify(value)));
const num = (value, fallback = 0) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
};
const clamp = (value, lo, hi) => Math.min(Math.max(value, lo), hi);

export const round = (value, decimals = 2) => {
  const p = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * p) / p;
};
export const roundUpTo = (value, step) => Math.ceil((value - 1e-9) / step) * step;
export const nextStandard = (value, list) => list.find((item) => item >= value - 1e-9) ?? list[list.length - 1];
export const formatNumber = (value, decimals = 1) => new Intl.NumberFormat('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(value);

/** Create a complete machine row from the size catalogue. */
export function createMachine(id, sizeT, type = 'SH', overrides = {}) {
  const spec = SIZE_CATALOG[sizeT] ?? SIZE_CATALOG[220];
  return {
    id,
    sizeT: Number(sizeT),
    type: MACHINE_TYPES[type] ? type : 'SH',
    utilPct: 85,
    ...spec,
    ...overrides,
  };
}

export function defaultMachines() {
  return DEFAULT_MIX.map((m, i) => createMachine(`IMM-${String(i + 1).padStart(2, '0')}`, m.sizeT, m.type));
}

export function defaultInputs() {
  return clone(DEFAULT_INPUTS);
}

export function mergeInputs(partial = {}) {
  const p = partial || {};
  const airP = p.air || {};
  return {
    plant: { ...DEFAULT_INPUTS.plant, ...(p.plant || {}) },
    cooling: { ...DEFAULT_INPUTS.cooling, ...(p.cooling || {}) },
    air: {
      ...DEFAULT_INPUTS.air,
      ...airP,
      compressor: { ...DEFAULT_INPUTS.air.compressor, ...(airP.compressor || {}) },
      dryer: { ...DEFAULT_INPUTS.air.dryer, ...(airP.dryer || {}) },
      receiver: { ...DEFAULT_INPUTS.air.receiver, ...(airP.receiver || {}) },
      pipe: { ...DEFAULT_INPUTS.air.pipe, ...(airP.pipe || {}) },
      ventilation: { ...DEFAULT_INPUTS.air.ventilation, ...(airP.ventilation || {}) },
    },
    electrical: { ...DEFAULT_INPUTS.electrical, ...(p.electrical || {}) },
    budget: { ...DEFAULT_INPUTS.budget, ...(p.budget || {}) },
  };
}

export function normalizeMachines(machines) {
  const list = Array.isArray(machines) && machines.length ? machines : defaultMachines();
  return list.map((m, i) => {
    const sizeT = num(m.sizeT, 220);
    const spec = SIZE_CATALOG[sizeT] ?? SIZE_CATALOG[220];
    return {
      ...createMachine(m.id || `IMM-${String(i + 1).padStart(2, '0')}`, sizeT, m.type || 'SH'),
      ...spec,
      ...m,
      sizeT,
      type: MACHINE_TYPES[m.type] ? m.type : 'SH',
      utilPct: clamp(num(m.utilPct, 85), 0, 100),
      motorKw: Math.max(0, num(m.motorKw, spec.motorKw)),
      shotG: Math.max(0, num(m.shotG, spec.shotG)),
      cycleS: Math.max(1, num(m.cycleS, spec.cycleS)),
      airNm3Min: Math.max(0, num(m.airNm3Min, spec.airNm3Min)),
      heaterKw: Math.max(0, num(m.heaterKw, spec.heaterKw)),
      mtcKw: Math.max(0, num(m.mtcKw, spec.mtcKw)),
      dryerKw: Math.max(0, num(m.dryerKw, spec.dryerKw)),
      robotKw: Math.max(0, num(m.robotKw, spec.robotKw)),
    };
  });
}

/** Water flow in m3/h for a heat load in kW and a temperature difference in K. */
export function waterFlowM3h(heatKw, deltaTK) {
  if (!(deltaTK > 0)) return 0;
  return (heatKw * 3600) / (WATER_CP_KJ_PER_KG_K * deltaTK * WATER_DENSITY_KG_PER_M3);
}

/** Pump shaft power in kW for water: rho*g*Q*H/eta. */
export function pumpShaftKw(flowM3h, headM, efficiency = 0.72) {
  const eff = clamp(num(efficiency, 0.72), 0.1, 1);
  return (WATER_DENSITY_KG_PER_M3 * 9.81 * (flowM3h / 3600) * headM) / (1000 * eff);
}

/** Pick the smallest pipe DN whose internal diameter (≈ DN) meets the max velocity. */
export function selectPipeDn(flowM3h, targetVelocityMs = 1.8, maxVelocityMs = 2.4, fluid = 'water') {
  const q = flowM3h / 3600; // m3/s
  const theoreticalDm = Math.sqrt((4 * q) / (Math.PI * Math.max(targetVelocityMs, 0.1)));
  let dn = PIPE_DN_MM[PIPE_DN_MM.length - 1];
  for (const candidate of PIPE_DN_MM) {
    const area = (Math.PI * (candidate / 1000) ** 2) / 4;
    const velocity = q / area;
    if (velocity <= maxVelocityMs + 1e-9) {
      dn = candidate;
      break;
    }
  }
  const selectedArea = (Math.PI * (dn / 1000) ** 2) / 4;
  return {
    fluid,
    flowM3h: round(flowM3h, 3),
    targetVelocityMs,
    maxVelocityMs,
    theoreticalIdMm: round(theoreticalDm * 1000, 1),
    selectedDnMm: dn,
    selectedVelocityMs: q > 0 ? round(q / selectedArea, 2) : 0,
  };
}

/** N+1 selection helper: choose total units (duty + 1 standby) with least installed capacity. */
export function selectNPlusOne(required, standardSizes, { minTotal = 3, maxTotal = 7 } = {}) {
  const req = Math.max(required, 0);
  if (req <= 0) {
    const size = standardSizes[0];
    return { totalUnits: minTotal, duty: minTotal - 1, standby: 1, size, installed: size * minTotal, dutyCapacity: size * (minTotal - 1), sparePct: 0 };
  }
  let best = null;
  for (let total = minTotal; total <= maxTotal; total += 1) {
    const duty = total - 1;
    const perUnit = req / duty;
    const size = standardSizes.find((s) => s >= perUnit - 1e-9);
    if (!size) continue;
    const installed = size * total;
    const dutyCapacity = size * duty;
    const sparePct = (dutyCapacity / req - 1) * 100;
    const candidate = { totalUnits: total, duty, standby: 1, size, installed, dutyCapacity, sparePct };
    if (!best || installed < best.installed - 1e-9 || (Math.abs(installed - best.installed) < 1e-9 && total < best.totalUnits)) {
      best = candidate;
    }
  }
  if (!best) {
    const size = standardSizes[standardSizes.length - 1];
    const duty = maxTotal - 1;
    best = { totalUnits: maxTotal, duty, standby: 1, size, installed: size * maxTotal, dutyCapacity: size * duty, sparePct: (size * duty / req - 1) * 100 };
  }
  return best;
}

function makeRange(tagFrom, tagTo, pad = 2) {
  return tagFrom === tagTo ? tagFrom : `${tagFrom}…${tagTo}`;
}

/**
 * Calculate the complete concept design.
 * @param {Array} machinesInput 26 (or any number of) machine rows
 * @param {Object} inputsInput partial input overrides
 */
export function calculate(machinesInput = defaultMachines(), inputsInput = {}) {
  const inputs = mergeInputs(inputsInput);
  const machines = normalizeMachines(machinesInput);
  const c = inputs.cooling;
  const a = inputs.air;
  const e = inputs.electrical;
  const p = inputs.plant;
  const notes = [];

  // ------------------------------------------------------------------
  // 1. IMM cooling and air demand build-up
  // ------------------------------------------------------------------
  const rows = machines.map((m) => {
    const type = MACHINE_TYPES[m.type];
    const util = m.utilPct / 100;
    const ratedThroughputKgH = (m.shotG / 1000) * (3600 / m.cycleS);
    const throughputKgH = ratedThroughputKgH * util;
    const processKw = throughputKgH * Math.max(0, num(c.processEnergyKwhPerKg, 0.38));
    const hydraulicKw = m.motorKw * type.hydraulicFactor * util;
    const coolingKw = processKw + hydraulicKw;
    const airOperatingNm3Min = m.airNm3Min * util;
    const auxKw = m.dryerKw + m.robotKw;
    const connectedKw = m.motorKw + m.heaterKw + m.mtcKw + auxKw;
    return {
      ...m,
      typeLabel: type.label,
      hydraulicFactor: type.hydraulicFactor,
      util: util * 100,
      ratedThroughputKgH: round(ratedThroughputKgH, 2),
      throughputKgH: round(throughputKgH, 2),
      processKw: round(processKw, 2),
      hydraulicKw: round(hydraulicKw, 2),
      coolingKw: round(coolingKw, 2),
      coolingTr: round(coolingKw / COOLING_KW_PER_TR, 2),
      airOperatingNm3Min: round(airOperatingNm3Min, 3),
      auxKw: round(auxKw, 2),
      connectedKw: round(connectedKw, 2),
    };
  });

  const machineCount = rows.length;
  const sum = (arr, pick) => arr.reduce((acc, item) => acc + pick(item), 0);
  const clampTotalT = sum(rows, (r) => r.sizeT);
  const processKw = sum(rows, (r) => r.processKw);
  const hydraulicKw = sum(rows, (r) => r.hydraulicKw);
  const coolingConnectedKw = processKw + hydraulicKw;
  const coolingConnectedTr = coolingConnectedKw / COOLING_KW_PER_TR;
  const motorConnectedKw = sum(rows, (r) => r.motorKw);
  const heaterConnectedKw = sum(rows, (r) => r.heaterKw);
  const mtcConnectedKw = sum(rows, (r) => r.mtcKw);
  const dryerConnectedKw = sum(rows, (r) => r.dryerKw);
  const robotConnectedKw = sum(rows, (r) => r.robotKw);
  const auxConnectedKw = dryerConnectedKw + robotConnectedKw;
  const immConnectedKw = motorConnectedKw + heaterConnectedKw + mtcConnectedKw + auxConnectedKw;
  const airRunningNm3Min = sum(rows, (r) => r.airOperatingNm3Min);
  const totalThroughputKgH = sum(rows, (r) => r.throughputKgH);

  const bySizeMap = new Map();
  for (const r of rows) {
    const g = bySizeMap.get(r.sizeT) || { sizeT: r.sizeT, count: 0, motorKw: 0, coolingKw: 0, processKw: 0, hydraulicKw: 0, airNm3Min: 0, connectedKw: 0, types: { H: 0, SH: 0, AE: 0 } };
    g.count += 1;
    g.motorKw += r.motorKw;
    g.coolingKw += r.coolingKw;
    g.processKw += r.processKw;
    g.hydraulicKw += r.hydraulicKw;
    g.airNm3Min += r.airOperatingNm3Min;
    g.connectedKw += r.connectedKw;
    g.types[r.type] += 1;
    bySizeMap.set(r.sizeT, g);
  }
  const bySize = [...bySizeMap.values()]
    .sort((x, y) => x.sizeT - y.sizeT)
    .map((g) => ({
      ...g,
      motorKw: round(g.motorKw, 1),
      coolingKw: round(g.coolingKw, 1),
      coolingTr: round(g.coolingKw / COOLING_KW_PER_TR, 1),
      processKw: round(g.processKw, 1),
      hydraulicKw: round(g.hydraulicKw, 1),
      airNm3Min: round(g.airNm3Min, 2),
      connectedKw: round(g.connectedKw, 1),
    }));

  const byType = Object.values(MACHINE_TYPES).map((t) => {
    const list = rows.filter((r) => r.type === t.code);
    const cool = sum(list, (r) => r.coolingKw);
    return {
      code: t.code,
      label: t.label,
      color: t.color,
      count: list.length,
      motorKw: round(sum(list, (r) => r.motorKw), 1),
      coolingKw: round(cool, 1),
      coolingTr: round(cool / COOLING_KW_PER_TR, 1),
      hydraulicKw: round(sum(list, (r) => r.hydraulicKw), 1),
    };
  });

  // ------------------------------------------------------------------
  // 2. Chilled-water plant
  // ------------------------------------------------------------------
  const chwSupplyC = num(c.chwSupplyC, 12);
  const chwReturnC = num(c.chwReturnC, 17);
  const chwDeltaTK = Math.max(1, chwReturnC - chwSupplyC);
  const designMarginPct = clamp(num(c.designMarginPct, 15), 0, 100);
  const designCoolingKw = coolingConnectedKw * (1 + designMarginPct / 100);
  const designCoolingTr = designCoolingKw / COOLING_KW_PER_TR;

  const chillerCop = clamp(num(c.chillerCop, 5.0), 1.5, 12);
  // For a 26-machine plant, limit the chiller plant to at most 4 units (3 duty + 1 standby).
  const chillerSelection = selectNPlusOne(designCoolingTr, STANDARD_CHILLER_TR, { minTotal: 3, maxTotal: 4 });
  const chillerSizeTr = chillerSelection.size;
  const chillerSizeKw = chillerSizeTr * COOLING_KW_PER_TR;
  const chillerFullLoadInputKwEach = chillerSizeKw / chillerCop;
  const chillerInstalledInputKw = chillerFullLoadInputKwEach * chillerSelection.totalUnits;
  const chillerDutyInputKw = chillerFullLoadInputKwEach * chillerSelection.duty;
  const chillerDesignInputKw = designCoolingKw / chillerCop;
  const chillerDutyCapacityKw = chillerSelection.dutyCapacity * COOLING_KW_PER_TR;
  const chillerInstalledCapacityKw = chillerSelection.installed * COOLING_KW_PER_TR;

  const chwDesignFlowM3h = waterFlowM3h(designCoolingKw, chwDeltaTK);
  const chwFullDutyFlowM3h = waterFlowM3h(chillerDutyCapacityKw, chwDeltaTK);
  const chwRatedFlowPerChillerM3h = waterFlowM3h(chillerSizeKw, chwDeltaTK);

  const pumpHeadM = clamp(num(c.pumpHeadM, 28), 5, 120);
  const pumpEff = clamp(num(c.pumpEfficiency, 0.72), 0.3, 0.92);
  const chwPumpDuty = chillerSelection.duty;
  const chwPumpStandby = 1;
  const chwPumpTotal = chwPumpDuty + chwPumpStandby;
  const chwPumpRequiredFlowEach = (chwFullDutyFlowM3h * 1.05) / chwPumpDuty;
  const chwPumpFlowEachM3h = nextStandard(chwPumpRequiredFlowEach, STANDARD_FLOWS_M3H);
  const chwPumpShaftKw = pumpShaftKw(chwPumpFlowEachM3h, pumpHeadM, pumpEff);
  const chwPumpMotorKw = nextStandard(chwPumpShaftKw, STANDARD_MOTOR_KW);
  const chwPumpInstalledKw = chwPumpMotorKw * chwPumpTotal;
  const chwPumpDutyRatedKw = chwPumpMotorKw * chwPumpDuty;
  const chwPumpDesignFlowShare = clamp(chwDesignFlowM3h / Math.max(chwPumpDuty * chwPumpFlowEachM3h, 1e-9), 0, 1);
  const chwPumpDesignKw = chwPumpDutyRatedKw * chwPumpDesignFlowShare ** 3;

  const bufferLitres = nextStandard(Math.max(0, designCoolingKw * clamp(num(c.bufferLitresPerKw, 7), 0, 30)), STANDARD_TANK_L);
  const bufferM3 = bufferLitres / 1000;
  const systemVolumeM3 = bufferM3 + Math.max(2, designCoolingKw / 250); // buffer + rough piping/equipment volume
  const expansionTankL = nextStandard(Math.max(100, systemVolumeM3 * 1000 * 0.05), STANDARD_TANK_L);

  const chwPipe = selectPipeDn(chwDesignFlowM3h, num(c.chwPipeTargetVelocityMs, 1.8), num(c.pipeMaxVelocityMs, 2.4), 'chilled water');

  // ------------------------------------------------------------------
  // 3. Condenser side, cooling tower and make-up water
  // ------------------------------------------------------------------
  const condEnteringC = num(c.condenserEnteringC, 37);
  const condLeavingC = num(c.condenserLeavingC, 32);
  const condDeltaTK = Math.max(1, condEnteringC - condLeavingC);
  const condenserHeatDesignKw = designCoolingKw * (1 + 1 / chillerCop);
  const condenserHeatDutyKw = chillerDutyCapacityKw * (1 + 1 / chillerCop);
  const condenserHeatInstalledKw = chillerInstalledCapacityKw * (1 + 1 / chillerCop);
  const condenserFlowDesignM3h = waterFlowM3h(condenserHeatDesignKw, condDeltaTK);
  const condenserFlowDutyM3h = waterFlowM3h(condenserHeatDutyKw, condDeltaTK);

  const towerDuty = 2;
  const towerStandby = 1;
  const towerTotal = towerDuty + towerStandby;
  const towerMarginPct = clamp(num(c.towerMarginPct, 10), 0, 100);
  const towerRequiredCellTr = (condenserHeatDutyKw * (1 + towerMarginPct / 100)) / COOLING_KW_PER_TR / towerDuty;
  const towerCellTr = nextStandard(towerRequiredCellTr, STANDARD_TOWER_TR);
  const towerInstalledTr = towerCellTr * towerTotal;
  const towerDutyTr = towerCellTr * towerDuty;
  const towerCellRatedFlowM3h = waterFlowM3h(towerCellTr * COOLING_KW_PER_TR, condDeltaTK);
  const towerFanKwEach = TOWER_FAN_KW_BY_TR[towerCellTr] ?? 5.5;
  const towerFanInstalledKw = towerFanKwEach * towerTotal;
  const towerFanDutyKw = towerFanKwEach * towerDuty;
  const towerDesignLoadFraction = clamp(condenserHeatDesignKw / (towerDutyTr * COOLING_KW_PER_TR), 0, 1.2);
  const towerFanDesignKw = towerFanDutyKw * Math.min(1, towerDesignLoadFraction) ** 3;

  const condPumpDuty = towerDuty;
  const condPumpStandby = towerStandby;
  const condPumpTotal = condPumpDuty + condPumpStandby;
  const condPumpRequiredFlowEach = Math.max(towerCellRatedFlowM3h, condenserFlowDutyM3h / condPumpDuty);
  const condPumpFlowEachM3h = nextStandard(condPumpRequiredFlowEach, STANDARD_FLOWS_M3H);
  const condPumpShaftKw = pumpShaftKw(condPumpFlowEachM3h, pumpHeadM, pumpEff);
  const condPumpMotorKw = nextStandard(condPumpShaftKw, STANDARD_MOTOR_KW);
  const condPumpInstalledKw = condPumpMotorKw * condPumpTotal;
  const condPumpDutyRatedKw = condPumpMotorKw * condPumpDuty;
  const condPumpDesignFlowShare = clamp(condenserFlowDesignM3h / Math.max(condPumpDuty * condPumpFlowEachM3h, 1e-9), 0, 1);
  const condPumpDesignKw = condPumpDutyRatedKw * condPumpDesignFlowShare ** 3;
  const condenserPipe = selectPipeDn(condenserFlowDesignM3h, num(c.condenserPipeTargetVelocityMs, 1.8), num(c.pipeMaxVelocityMs, 2.4), 'condenser water');

  const towerCop = Math.max(2, num(c.towerCop, 4));
  const evaporationM3h = condenserFlowDutyM3h * 0.01 * (condDeltaTK / 5.5);
  const driftM3h = condenserFlowDutyM3h * 0.0002;
  const blowdownM3h = Math.max(0, evaporationM3h / (towerCop - 1) - driftM3h);
  const makeupM3h = evaporationM3h + driftM3h + blowdownM3h;
  const towerApproachK = condLeavingC - num(c.ambientWbC, 28);
  const towerDesignConditionsMet = towerApproachK >= num(c.towerApproachMinK, 3);

  const coolingPlantInstalledKw = chillerInstalledInputKw + chwPumpInstalledKw + condPumpInstalledKw + towerFanInstalledKw;
  const coolingPlantDutyRatedKw = chillerDutyInputKw + chwPumpDutyRatedKw + condPumpDutyRatedKw + towerFanDutyKw;
  const coolingPlantDesignKw = chillerDesignInputKw + chwPumpDesignKw + condPumpDesignKw + towerFanDesignKw;
  const coolingSystemCop = coolingPlantDesignKw > 0 ? designCoolingKw / coolingPlantDesignKw : 0;

  if (chillerSelection.sparePct < 3) {
    notes.push({
      level: 'info',
      title: 'Chillers closely matched to margined load',
      text: `Duty capacity is ${round(chillerSelection.sparePct, 1)}% above the ${round(designCoolingTr, 1)} TR design load (already includes ${designMarginPct}% margin) and ${round((chillerSelection.dutyCapacity / coolingConnectedTr - 1) * 100, 1)}% above the ${round(coolingConnectedTr, 1)} TR connected load. If growth beyond the safety margin is expected, consider the next standard size (${chillerSelection.totalUnits} × ${nextStandard(chillerSizeTr + 1, STANDARD_CHILLER_TR)} TR).`,
    });
  }
  if (!towerDesignConditionsMet) {
    notes.push({
      level: 'warn',
      title: 'Cooling-tower approach is tight',
      text: `Leaving condenser water is ${round(condLeavingC, 1)}°C against a ${round(num(c.ambientWbC, 28), 1)}°C design wet-bulb (${round(towerApproachK, 1)} K approach). Check tower vendor performance at site design wet-bulb; minimum recommended approach is ${round(num(c.towerApproachMinK, 3), 1)} K.`,
    });
  }
  if (chwReturnC <= chwSupplyC) {
    notes.push({ level: 'warn', title: 'Chilled-water ΔT clamped', text: 'CHW return must be warmer than supply. The model uses a minimum ΔT of 1 K.' });
  }
  if (condEnteringC <= condLeavingC) {
    notes.push({ level: 'warn', title: 'Condenser-water ΔT clamped', text: 'Condenser entering water must be warmer than leaving water. The model uses a minimum ΔT of 1 K.' });
  }

  // ------------------------------------------------------------------
  // 4. Compressed-air system
  // ------------------------------------------------------------------
  const airRunning = airRunningNm3Min;
  const leakagePct = clamp(num(a.leakagePct, 15), 0, 100);
  const futurePct = clamp(num(a.futurePct, 10), 0, 100);
  const airLeakage = airRunning * (leakagePct / 100);
  const airFuture = (airRunning + airLeakage) * (futurePct / 100);
  const airDesignNm3Min = airRunning + airLeakage + airFuture;
  const airDesignCfm = airDesignNm3Min * 35.3147;

  const compressorKwEach = clamp(num(a.compressor?.kw, 30), 1, 1000);
  const compressorFadEach = clamp(num(a.compressor?.fadM3Min, 5), 0.1, 500);
  const airPressureBar = clamp(num(a.pressureBar, 7.5), 3, 16);
  const compressorDuty = Math.max(1, Math.ceil(airDesignNm3Min / compressorFadEach - 1e-9));
  const compressorStandby = 1;
  const compressorTotal = compressorDuty + compressorStandby;
  const compressorDutyCapacity = compressorDuty * compressorFadEach;
  const compressorInstalledFad = compressorTotal * compressorFadEach;
  const compressorSparePct = (compressorDutyCapacity / Math.max(airDesignNm3Min, 1e-9) - 1) * 100;
  const compressorInstalledKw = compressorTotal * compressorKwEach;
  const compressorFullDutyKw = compressorDuty * compressorKwEach;
  const compressorSpecificPower = compressorKwEach / compressorFadEach;
  const compressorDesignKw = airDesignNm3Min * compressorSpecificPower;

  const dryerCapacity = clamp(num(a.dryer?.capacityM3Min, 6.5), 0.1, 500);
  const dryerKw = Math.max(0, num(a.dryer?.kw, 1.5));
  const dryerDuty = Math.max(1, Math.ceil(compressorDutyCapacity / dryerCapacity - 1e-9));
  const dryerStandby = 1;
  const dryerTotal = dryerDuty + dryerStandby;
  const dryerInstalledKw = dryerTotal * dryerKw;
  const dryerOperatingKw = dryerDuty * dryerKw;
  const dryerPdpC = num(a.dryer?.pressureDewPointC, 3);

  const receiverQty = Math.max(1, Math.round(num(a.receiver?.qty, 2)));
  const receiverVolumeEach = Math.max(0.1, num(a.receiver?.volumeM3, 3));
  const receiverTotalM3 = receiverQty * receiverVolumeEach;
  const receiverLitresPerM3Min = receiverTotalM3 * 1000 / Math.max(compressorDutyCapacity, 1e-9);

  const airAtPressureM3s = (airDesignNm3Min / (airPressureBar + 1.013)) / 60;
  const airPipeTargetV = clamp(num(a.pipe?.targetVelocityMs, 10), 1, 40);
  const airPipeMaxV = clamp(num(a.pipe?.maxVelocityMs, 15), airPipeTargetV, 60);
  const airPipeTheoreticalMm = Math.sqrt((4 * airAtPressureM3s) / (Math.PI * airPipeTargetV)) * 1000;
  // Size the header at the target velocity (10 m/s) and go one DN up for a low-pressure-drop ring main.
  let airPipeDn = PIPE_DN_MM[PIPE_DN_MM.length - 1];
  for (const dn of PIPE_DN_MM) {
    const v = airAtPressureM3s / ((Math.PI * (dn / 1000) ** 2) / 4);
    if (v <= airPipeTargetV + 1e-9) { airPipeDn = dn; break; }
  }
  const airPipeRingDn = nextStandard(airPipeDn + 1, PIPE_DN_MM);
  const airPipeActualV = airAtPressureM3s / ((Math.PI * (airPipeDn / 1000) ** 2) / 4);
  const airRingActualV = airAtPressureM3s / ((Math.PI * (airPipeRingDn / 1000) ** 2) / 4);

  const heatToRoomKw = compressorFullDutyKw * clamp(num(a.compressor?.heatToRoomFraction, 0.9), 0, 1);
  const ventDeltaT = Math.max(1, num(a.ventilation?.deltaTK, 10));
  const ventAirflowM3h = (heatToRoomKw * 3600) / (1.2 * 1.005 * ventDeltaT);
  const fanM3H = clamp(num(a.ventilation?.fanM3H, 9000), 100, 100000);
  const fanKw = Math.max(0, num(a.ventilation?.fanKw, 1.5));
  const ventFanDuty = Math.max(1, Math.ceil(ventAirflowM3h / fanM3H - 1e-9));
  const ventFanStandby = 1;
  const ventFanTotal = ventFanDuty + ventFanStandby;
  const ventFanInstalledKw = ventFanTotal * fanKw;
  const ventFanOperatingKw = ventFanDuty * fanKw;

  const airPlantInstalledKw = compressorInstalledKw + dryerInstalledKw + ventFanInstalledKw;
  const airPlantOperatingKw = compressorDesignKw + dryerOperatingKw + ventFanOperatingKw;

  if (compressorSparePct < 10) {
    notes.push({ level: 'info', title: 'Compressed-air spare capacity is low', text: `Duty compressor capacity is ${round(compressorSparePct, 1)}% above design FAD. Consider the next compressor size or adding a fourth trim compressor.` });
  }

  // ------------------------------------------------------------------
  // 5. Electrical demand, transformer, PF correction, standby DG
  // ------------------------------------------------------------------
  const buildingConnectedKw = Math.max(0, num(e.buildingConnectedKw, 80));
  const loadSchedule = [
    { key: 'motors', category: 'IMM drive motors', connectedKw: motorConnectedKw, df: clamp(num(e.motorDemandFactor, 0.65), 0, 1) },
    { key: 'heaters', category: 'Barrel heaters', connectedKw: heaterConnectedKw, df: clamp(num(e.heaterDemandFactor, 0.55), 0, 1) },
    { key: 'mtc', category: 'Mold temperature controllers (heaters)', connectedKw: mtcConnectedKw, df: clamp(num(e.mtcDemandFactor, 0.35), 0, 1) },
    { key: 'aux', category: 'Machine auxiliaries (dryers, robots, loaders, granulators)', connectedKw: auxConnectedKw, df: clamp(num(e.auxDemandFactor, 0.60), 0, 1) },
    { key: 'cooling', category: 'Chiller plant (chillers, pumps, tower fans)', connectedKw: coolingPlantInstalledKw, demandKwOverride: coolingPlantDutyRatedKw, df: null },
    { key: 'air', category: 'Compressed-air plant (compressors, dryers, ventilation)', connectedKw: airPlantInstalledKw, demandKwOverride: airPlantOperatingKw, df: null },
    { key: 'building', category: 'Workshop HVAC, lighting, office & IT (provisional)', connectedKw: buildingConnectedKw, df: clamp(num(e.buildingDemandFactor, 0.70), 0, 1) },
  ].map((row) => {
    const demandKw = row.demandKwOverride != null ? row.demandKwOverride : row.connectedKw * row.df;
    return {
      key: row.key,
      category: row.category,
      connectedKw: round(row.connectedKw, 1),
      df: row.connectedKw > 0 ? round(demandKw / row.connectedKw, 3) : 0,
      demandKw: round(demandKw, 1),
    };
  });

  const electricalConnectedKw = sum(loadSchedule, (r) => r.connectedKw);
  const demandKw = sum(loadSchedule, (r) => r.demandKw);
  const overallDiversity = electricalConnectedKw > 0 ? demandKw / electricalConnectedKw : 0;

  const pfBefore = clamp(num(e.pfBefore, 0.88), 0.5, 0.999);
  const pfTarget = clamp(num(e.pfTarget, 0.97), pfBefore, 1);
  const kvaBefore = demandKw / pfBefore;
  const kvaCorrected = demandKw / pfTarget;
  const tanPhi = (pf) => Math.tan(Math.acos(pf));
  const pfCorrectionKvarRequired = demandKw * (tanPhi(pfBefore) - tanPhi(pfTarget));
  const pfCorrectionKvar = pfCorrectionKvarRequired > 1 ? nextStandard(Math.ceil(pfCorrectionKvarRequired / 25) * 25, STANDARD_CAPACITOR_KVAR) : 0;
  const transformerSparePct = clamp(num(e.transformerSparePct, 20), 0, 60);
  const transformerRequiredKva = kvaCorrected * (1 + transformerSparePct / 100);
  const transformerKva = nextStandard(transformerRequiredKva, STANDARD_TRANSFORMER_KVA);
  const transformerLoadPct = (kvaCorrected / transformerKva) * 100;
  const transformerSpareActualPct = 100 - transformerLoadPct;
  const lvVoltageV = Math.max(100, num(e.lvVoltageV, 415));
  const lineCurrent = (kva) => (kva * 1000) / (Math.sqrt(3) * lvVoltageV);
  const mainIncomerA = nextStandard(lineCurrent(transformerKva), STANDARD_INCOMER_A);
  const demandCurrentA = lineCurrent(kvaCorrected);

  const oneChillerTrainKw = chillerFullLoadInputKwEach + chwPumpMotorKw + condPumpMotorKw + towerFanKwEach;
  const oneCompressorTrainKw = compressorKwEach + dryerKw;
  const essentialBuildingKw = clamp(num(e.essentialBuildingKw, 60), 0, buildingConnectedKw);
  const essentialKw = essentialBuildingKw + oneChillerTrainKw + oneCompressorTrainKw;
  const dgRatedPf = clamp(num(e.dgRatedPf, 0.8), 0.6, 1);
  const dgSizingMargin = clamp(num(e.dgSizingMargin, 1.25), 1, 2);
  const dgRequiredKva = (essentialKw / clamp(num(e.dgPowerFactor, 0.9), 0.6, 1)) * dgSizingMargin;
  const dgKva = nextStandard(dgRequiredKva, STANDARD_DG_KVA);
  const dgKw = dgKva * dgRatedPf;
  const dgLoadPct = (essentialKw / dgKw) * 100;

  // ------------------------------------------------------------------
  // 6. Energy, water and operating cost estimate
  // ------------------------------------------------------------------
  const hoursPerDay = clamp(num(p.hoursPerDay, 16), 1, 24);
  const daysPerYear = clamp(num(p.daysPerYear, 300), 1, 366);
  const annualHours = hoursPerDay * daysPerYear;
  const loadFactor = clamp(num(p.loadFactorPct, 60), 1, 100) / 100;
  const tariff = Math.max(0, num(p.electricityTariffUsdPerKwh, 0.10));
  const waterCost = Math.max(0, num(p.waterCostUsdPerM3, 0.60));
  const coolingPartLoadFactor = clamp(num(c.coolingPartLoadFactor, 0.88), 0.3, 1.2);
  const airPartLoadFactor = clamp(num(a.partLoadFactor, 0.90), 0.3, 1.2);
  const fxBdt = Math.max(1, num(p.fxBdtPerUsd, 120));

  const chillerPlantAnnualKwh = coolingPlantDesignKw * annualHours * loadFactor * coolingPartLoadFactor;
  const airPlantAnnualKwh = airPlantOperatingKw * annualHours * loadFactor * airPartLoadFactor;
  const utilityAnnualKwh = chillerPlantAnnualKwh + airPlantAnnualKwh;
  const makeupAnnualM3 = makeupM3h * annualHours * loadFactor;
  const makeupDailyM3 = makeupM3h * hoursPerDay;
  const chillerEnergyCost = chillerPlantAnnualKwh * tariff;
  const airEnergyCost = airPlantAnnualKwh * tariff;
  const waterAnnualCost = makeupAnnualM3 * waterCost;
  const co2Tonnes = (utilityAnnualKwh * 0.62) / 1000; // indicative grid factor, kg CO2e/kWh

  // ------------------------------------------------------------------
  // 7. Equipment schedule and budget BOM
  // ------------------------------------------------------------------
  const coolingEquipment = [
    {
      tag: makeRange('CH-01', `CH-${String(chillerSelection.totalUnits).padStart(2, '0')}`),
      item: 'Water-cooled screw chiller',
      spec: `${chillerSizeTr} TR (${round(chillerSizeKw, 0)} kW) each; CHW ${round(chwSupplyC, 1)}/${round(chwReturnC, 1)}°C; condenser water ${round(condEnteringC, 1)}/${round(condLeavingC, 1)}°C; COP ${round(chillerCop, 2)}; ${round(chillerFullLoadInputKwEach, 1)} kW input at full load`,
      qty: chillerSelection.totalUnits,
      dutyStandby: `${chillerSelection.duty} duty + ${chillerSelection.standby} standby`,
      unit: 'each',
      ratedKw: round(chillerFullLoadInputKwEach, 1),
    },
    {
      tag: makeRange('CHWP-01', `CHWP-${String(chwPumpTotal).padStart(2, '0')}`),
      item: 'Chilled-water pump (VFD, primary variable flow)',
      spec: `${chwPumpFlowEachM3h} m³/h at ${pumpHeadM} m head; ${chwPumpMotorKw} kW motor; ${chwPumpShaftKw.toFixed(1)} kW shaft; efficiency ${Math.round(pumpEff * 100)}%`,
      qty: chwPumpTotal,
      dutyStandby: `${chwPumpDuty} duty + ${chwPumpStandby} standby`,
      unit: 'each',
      ratedKw: chwPumpMotorKw,
    },
    {
      tag: makeRange('CWP-01', `CWP-${String(condPumpTotal).padStart(2, '0')}`),
      item: 'Condenser-water pump (VFD)',
      spec: `${condPumpFlowEachM3h} m³/h at ${pumpHeadM} m head; ${condPumpMotorKw} kW motor; ${condPumpShaftKw.toFixed(1)} kW shaft`,
      qty: condPumpTotal,
      dutyStandby: `${condPumpDuty} duty + ${condPumpStandby} standby`,
      unit: 'each',
      ratedKw: condPumpMotorKw,
    },
    {
      tag: makeRange('CT-01', `CT-${String(towerTotal).padStart(2, '0')}`),
      item: 'Induced-draft FRP cooling-tower cell',
      spec: `${towerCellTr} TR heat rejection each; ${towerCellRatedFlowM3h.toFixed(1)} m³/h rated; ${round(condEnteringC, 1)}/${round(condLeavingC, 1)}°C; design ${round(num(c.ambientDbC, 35), 1)}°C DB / ${round(num(c.ambientWbC, 28), 1)}°C WB; ${towerFanKwEach} kW fan`,
      qty: towerTotal,
      dutyStandby: `${towerDuty} duty + ${towerStandby} standby`,
      unit: 'each',
      ratedKw: towerFanKwEach,
    },
    {
      tag: 'BUF-01',
      item: 'Insulated chilled-water buffer tank',
      spec: `${bufferLitres.toLocaleString('en-US')} L (${bufferM3.toFixed(1)} m³), closed/vented according to vendor, PUF insulated with vapour barrier, drain and air vent`,
      qty: 1,
      dutyStandby: '1 duty',
      unit: 'lot',
      ratedKw: 0,
    },
    {
      tag: 'HYD-01',
      item: 'Hydronic accessories & water treatment',
      spec: `Expansion tank ~${expansionTankL} L, air separator, chemical dosing pot, side-stream filter, strainers, pressure/temperature gauges, flow meter, valves and insulation`,
      qty: 1,
      dutyStandby: '1 duty',
      unit: 'lot',
      ratedKw: 0,
    },
  ];

  const airEquipment = [
    {
      tag: makeRange('AC-01', `AC-${String(compressorTotal).padStart(2, '0')}`),
      item: 'Oil-flooded rotary screw air compressor (VFD)',
      spec: `${compressorKwEach} kW; ${compressorFadEach.toFixed(1)} m³/min FAD at ${num(a.compressor?.workingPressureBar, 7.5)} bar; integrated aftercooler & moisture separator; ${compressorSpecificPower.toFixed(2)} kW/(m³/min) specific power`,
      qty: compressorTotal,
      dutyStandby: `${compressorDuty} duty + ${compressorStandby} standby`,
      unit: 'each',
      ratedKw: compressorKwEach,
    },
    {
      tag: makeRange('DRY-01', `DRY-${String(dryerTotal).padStart(2, '0')}`),
      item: 'Refrigerated compressed-air dryer (air-cooled)',
      spec: `${dryerCapacity.toFixed(1)} m³/min capacity each; pressure dew point ${dryerPdpC}°C; ${dryerKw} kW`,
      qty: dryerTotal,
      dutyStandby: `${dryerDuty} duty + ${dryerStandby} standby`,
      unit: 'each',
      ratedKw: dryerKw,
    },
    {
      tag: makeRange('FLT-01', `FLT-${String(compressorTotal).padStart(2, '0')}`),
      item: 'Compressed-air filter set with bypass',
      spec: `Pre-filter (3 µm) + coalescing/oil-removal filter (0.01 µm, 0.01 mg/m³) + differential-pressure indicators; general plant air to ISO 8573-1:2010 Class 2.4.1`,
      qty: compressorTotal,
      dutyStandby: `${compressorDuty} duty + ${compressorStandby} standby`,
      unit: 'set',
      ratedKw: 0,
    },
    {
      tag: makeRange('REC-01', `REC-${String(receiverQty).padStart(2, '0')}`),
      item: 'Vertical compressed-air receiver',
      spec: `${receiverVolumeEach} m³ each, 10 bar design, ASME/CE or equivalent, automatic drain; total ${receiverTotalM3} m³ (${Math.round(receiverLitresPerM3Min)} L per m³/min FAD)`,
      qty: receiverQty,
      dutyStandby: '2 duty',
      unit: 'each',
      ratedKw: 0,
    },
    {
      tag: 'COND-01',
      item: 'Condensate oil-water separators & zero-loss drains',
      spec: 'One oil-water separator per compressor plus automatic drains at dryers, filters and receivers; oil-free condensate to drain',
      qty: 1,
      dutyStandby: '1 duty',
      unit: 'lot',
      ratedKw: 0,
    },
    {
      tag: makeRange('FAN-01', `FAN-${String(ventFanTotal).padStart(2, '0')}`),
      item: 'Compressor-room exhaust fan (axial)',
      spec: `${fanM3H.toLocaleString('en-US')} m³/h each; ${fanKw} kW; interlocked with compressors; low-level inlet louvres on opposite wall`,
      qty: ventFanTotal,
      dutyStandby: `${ventFanDuty} duty + ${ventFanStandby} standby`,
      unit: 'each',
      ratedKw: fanKw,
    },
  ];

  const electricalEquipment = [
    {
      tag: 'TR-01',
      item: 'Distribution transformer (ONAN, Dyn11)',
      spec: `${transformerKva} kVA, 11/0.415 kV, 50 Hz, 3-phase, 4-wire; impedance ~6%; off-load tap changer ±5%; load ~${round(transformerLoadPct, 1)}% at design demand (PF ${pfTarget})`,
      qty: 1,
      dutyStandby: '1 duty',
      unit: 'each',
      ratedKw: 0,
    },
    {
      tag: 'ACB-01',
      item: 'Main LT incomer / busbar',
      spec: `${mainIncomerA} A ACB, ${mainIncomerA} A busbar, 415 V, 50 Hz, 3-phase 4-wire, Icu ≥ 50 kA; digital power meter with Modbus RTU/TCP`,
      qty: 1,
      dutyStandby: '1 duty',
      unit: 'lot',
      ratedKw: 0,
    },
    {
      tag: 'MCC-01/02',
      item: 'Motor control centres & distribution boards',
      spec: 'MCC-01 IMM auxiliary loads; MCC-02 chiller/air plant; VFDs for pumps, tower fans, compressors; DOL/star-delta/VFD starters; Type-2 coordination study required',
      qty: 1,
      dutyStandby: '1 duty',
      unit: 'lot',
      ratedKw: 0,
    },
    {
      tag: 'APFC-01',
      item: 'Automatic power-factor correction panel (detuned)',
      spec: `${pfCorrectionKvar} kvar in 50 kvar steps (or finer), 7% detuned reactors, microprocessor PF controller, target PF ≥ ${pfTarget.toFixed(2)}, forced ventilation`,
      qty: 1,
      dutyStandby: '1 duty',
      unit: 'lot',
      ratedKw: 0,
    },
    {
      tag: 'DG-01',
      item: 'Standby diesel generator (essential loads)',
      spec: `${dgKva} kVA / ${round(dgKw, 0)} kW at ${dgRatedPf} PF, 415 V, 50 Hz, silent canopy, AMF panel, day tank; carries essential building load + one chiller train + one compressor/dryer (${round(essentialKw, 1)} kW, ~${round(dgLoadPct, 0)}% of DG rating)`,
      qty: 1,
      dutyStandby: '1 standby',
      unit: 'lot',
      ratedKw: 0,
    },
  ];

  const equipmentSchedule = [...coolingEquipment, ...airEquipment, ...electricalEquipment];

  // Budget BOM — concept ranges in USD, rounded to nearest 500 per line.
  const coolingScale = clamp(designCoolingKw / 691, 0.15, 6);
  const airScale = clamp(airDesignNm3Min / 7.96, 0.15, 8);
  const transScale = clamp(transformerKva / 1600, 0.25, 3);
  const budgetLine = (category, item, qty, unit, unitLow, unitHigh, remark = '') => {
    const r500 = (v) => Math.round(v / 500) * 500;
    const low = r500(qty * unitLow);
    const high = r500(qty * unitHigh);
    return { category, item, qty, unit, unitLow: r500(unitLow), unitHigh: r500(unitHigh), low, high, remark };
  };
  const budgetBom = [
    budgetLine('Chilled-water plant', `Water-cooled screw chiller (${chillerSizeTr} TR)`, chillerSelection.totalUnits, 'each', 28000 * (chillerSizeTr / 100), 42000 * (chillerSizeTr / 100), `${chillerSelection.duty} duty + 1 standby; supply, delivery to site within 50 km`),
    budgetLine('Chilled-water plant', `Chilled-water pump (${chwPumpMotorKw} kW, ${chwPumpFlowEachM3h} m³/h)`, chwPumpTotal, 'each', 1000, 1800, 'VFD panel included in electrical/controls allowance'),
    budgetLine('Chilled-water plant', `Condenser-water pump (${condPumpMotorKw} kW, ${condPumpFlowEachM3h} m³/h)`, condPumpTotal, 'each', 1400, 2300, 'VFD panel included in electrical/controls allowance'),
    budgetLine('Chilled-water plant', `FRP cooling-tower cell (${towerCellTr} TR)`, towerTotal, 'each', 6500 * (towerCellTr / 150), 10000 * (towerCellTr / 150), 'FRP body, fill, drift eliminator, fan, basin; excludes civil basin/steel'),
    budgetLine('Chilled-water plant', `Insulated buffer tank (${bufferLitres.toLocaleString('en-US')} L)`, 1, 'lot', 3500 * (bufferM3 / 5), 6000 * (bufferM3 / 5), 'PUF insulated, vapour barrier'),
    budgetLine('Chilled-water plant', 'Hydronic accessories, water treatment & side-stream filter', 1, 'lot', 6000, 10000, 'Expansion tank, air separator, dosing pot, filter, valves, gauges'),
    budgetLine('Chilled-water plant', 'Chilled & condenser water piping, valves, insulation, supports and installation', 1, 'lot', 40000 * coolingScale, 65000 * coolingScale, 'Allowance; final quantity from routed isometrics'),
    budgetLine('Chilled-water plant', 'Chiller plant electrical, controls, BMS integration & commissioning', 1, 'lot', 15000, 25000, 'Local panels, sensors, PLC/BMS points, sequence testing'),
    budgetLine('Chilled-water plant', 'Cooling-tower make-up water, softener, treatment & basin works', 1, 'lot', 8000, 14000, 'Make-up line, softener, chemical dosing, basin/plinth allowance'),
    budgetLine('Compressed air', `Rotary screw compressor (${compressorKwEach} kW, ${compressorFadEach} m³/min, VFD)`, compressorTotal, 'each', 6000 * (compressorKwEach / 30), 10000 * (compressorKwEach / 30), `${compressorDuty} duty + 1 standby; oil-flooded, 7.5 bar`),
    budgetLine('Compressed air', `Refrigerated air dryer (${dryerCapacity} m³/min)`, dryerTotal, 'each', 1800 * (dryerCapacity / 6.5), 3000 * (dryerCapacity / 6.5), `${dryerDuty} duty + 1 standby; 3°C PDP`),
    budgetLine('Compressed air', 'Filter sets with bypass (pre + coalescing)', compressorTotal, 'set', 800, 1300, 'General plant air quality'),
    budgetLine('Compressed air', `Air receiver (${receiverVolumeEach} m³)`, receiverQty, 'each', 2000 * (receiverVolumeEach / 3), 3200 * (receiverVolumeEach / 3), 'Vertical, 10 bar design'),
    budgetLine('Compressed air', 'Condensate oil-water separators, drains & oil management', 1, 'lot', 2000, 3500, 'One separator per compressor'),
    budgetLine('Compressed air', 'Compressed-air ring main, drops, valves and installation', 1, 'lot', 12000 * airScale, 22000 * airScale, 'Galvanised steel / aluminium; DN65 ring main allowance'),
    budgetLine('Compressed air', 'Compressor-room ventilation', 1, 'lot', 2500, 4500, 'Exhaust fans, louvres, starters/interlocks'),
    budgetLine('Electrical', `Distribution transformer (${transformerKva} kVA, 11/0.415 kV)`, 1, 'each', 18 * transformerKva, 28 * transformerKva, 'ONAN, Dyn11; excludes HT connection/deposit'),
    budgetLine('Electrical', 'HT switchgear, metering, protection and HT cabling', 1, 'lot', 22000, 38000, '11 kV incoming, VCB, CT/PT, relay, surge protection'),
    budgetLine('Electrical', 'Main LT panel, busbar, MCCs, distribution boards and cabling', 1, 'lot', 45000 * transScale, 75000 * transScale, 'Main ACB, MCC-01/02, VFDs, final sub-circuits allowance'),
    budgetLine('Electrical', `APFC panel (${pfCorrectionKvar} kvar, detuned)`, 1, 'lot', 25 * pfCorrectionKvar, 40 * pfCorrectionKvar, 'Target PF ≥ 0.97'),
    budgetLine('Electrical', `Standby diesel generator (${dgKva} kVA) with AMF`, 1, 'lot', 110 * dgKva, 160 * dgKva, 'Essential loads only; excludes full-production backup'),
    budgetLine('Civil & controls', 'Utility building, chiller/compressor/electrical rooms, plinths, trenches & tower yard', 1, 'lot', 75000, 130000, 'Only utility areas; main factory building excluded'),
    budgetLine('Civil & controls', 'BMS, energy meters, commissioning, training & documentation', 1, 'lot', 18000, 30000, 'Metering, training, as-built documentation, recommended operating consumables list'),
  ];
  const budgetSubtotalLow = sum(budgetBom, (b) => b.low);
  const budgetSubtotalHigh = sum(budgetBom, (b) => b.high);
  const contingencyPct = clamp(num(inputs.budget?.contingencyPct, 8), 0, 30);
  const budgetContingencyLow = budgetSubtotalLow * contingencyPct / 100;
  const budgetContingencyHigh = budgetSubtotalHigh * contingencyPct / 100;
  const budgetTotalLow = roundUpTo(budgetSubtotalLow + budgetContingencyLow, 5000);
  const budgetTotalHigh = roundUpTo(budgetSubtotalHigh + budgetContingencyHigh, 5000);
  const budgetMid = (budgetTotalLow + budgetTotalHigh) / 2;

  // ------------------------------------------------------------------
  // 8. Warnings / notes
  // ------------------------------------------------------------------
  if (chillerSelection.totalUnits > 5) notes.push({ level: 'warn', title: 'Many chiller units', text: `${chillerSelection.totalUnits} chiller units selected. Review plant-room space, piping headers and sequencing; consider a central plant review.` });
  if (compressorTotal > 5) notes.push({ level: 'warn', title: 'Many compressor units', text: `${compressorTotal} compressors selected. Review compressor-room space and header sizing.` });

  const result = {
    meta: {
      title: 'IMM-26 Light Engineering Plant — Utility Concept Design',
      revision: 'Rev 0 · Concept / Demo',
      date: new Date().toISOString().slice(0, 10),
      status: 'CONCEPT — not for construction',
    },
    inputs,
    machines: rows,
    totals: {
      count: machineCount,
      clampTotalT,
      clampAvgT: machineCount ? clampTotalT / machineCount : 0,
      clampMinT: machineCount ? Math.min(...rows.map((r) => r.sizeT)) : 0,
      clampMaxT: machineCount ? Math.max(...rows.map((r) => r.sizeT)) : 0,
      motorConnectedKw: round(motorConnectedKw, 1),
      heaterConnectedKw: round(heaterConnectedKw, 1),
      mtcConnectedKw: round(mtcConnectedKw, 1),
      dryerConnectedKw: round(dryerConnectedKw, 1),
      robotConnectedKw: round(robotConnectedKw, 1),
      auxConnectedKw: round(auxConnectedKw, 1),
      immConnectedKw: round(immConnectedKw, 1),
      processKw: round(processKw, 1),
      hydraulicKw: round(hydraulicKw, 1),
      coolingConnectedKw: round(coolingConnectedKw, 1),
      coolingConnectedTr: round(coolingConnectedTr, 1),
      airRunningNm3Min: round(airRunning, 2),
      totalThroughputKgH: round(totalThroughputKgH, 1),
      bySize,
      byType,
    },
    cooling: {
      chwSupplyC,
      chwReturnC,
      chwDeltaTK,
      designMarginPct,
      designCoolingKw: round(designCoolingKw, 1),
      designCoolingTr: round(designCoolingTr, 1),
      designMarginKw: round(designCoolingKw - coolingConnectedKw, 1),
      marginOverConnectedPct: coolingConnectedTr > 0 ? round((chillerSelection.dutyCapacity / coolingConnectedTr - 1) * 100, 1) : 0,
      chiller: {
        ...chillerSelection,
        sizeKw: round(chillerSizeKw, 1),
        installedCapacityKw: round(chillerInstalledCapacityKw, 1),
        dutyCapacityKw: round(chillerDutyCapacityKw, 1),
        fullLoadInputKwEach: round(chillerFullLoadInputKwEach, 2),
        installedInputKw: round(chillerInstalledInputKw, 1),
        dutyInputKw: round(chillerDutyInputKw, 1),
        designInputKw: round(chillerDesignInputKw, 1),
        sparePct: round(chillerSelection.sparePct, 1),
        cop: round(chillerCop, 2),
      },
      chw: {
        designFlowM3h: round(chwDesignFlowM3h, 1),
        fullDutyFlowM3h: round(chwFullDutyFlowM3h, 1),
        ratedFlowPerChillerM3h: round(chwRatedFlowPerChillerM3h, 1),
        pump: {
          duty: chwPumpDuty,
          standby: chwPumpStandby,
          total: chwPumpTotal,
          requiredFlowEachM3h: round(chwPumpRequiredFlowEach, 1),
          flowEachM3h: chwPumpFlowEachM3h,
          headM: pumpHeadM,
          efficiencyPct: Math.round(pumpEff * 100),
          shaftKw: round(chwPumpShaftKw, 2),
          motorKw: chwPumpMotorKw,
          installedKw: round(chwPumpInstalledKw, 1),
          dutyRatedKw: round(chwPumpDutyRatedKw, 1),
          designKw: round(chwPumpDesignKw, 2),
        },
        pipe: chwPipe,
      },
      buffer: { litres: bufferLitres, m3: bufferM3, expansionTankL: expansionTankL, systemVolumeM3: round(systemVolumeM3, 1) },
      condenser: {
        enteringC: condEnteringC,
        leavingC: condLeavingC,
        deltaTK: condDeltaTK,
        ambientDbC: num(c.ambientDbC, 35),
        ambientWbC: num(c.ambientWbC, 28),
        heatDesignKw: round(condenserHeatDesignKw, 1),
        heatDutyKw: round(condenserHeatDutyKw, 1),
        heatInstalledKw: round(condenserHeatInstalledKw, 1),
        heatDesignTr: round(condenserHeatDesignKw / COOLING_KW_PER_TR, 1),
        heatDutyTr: round(condenserHeatDutyKw / COOLING_KW_PER_TR, 1),
        flowDesignM3h: round(condenserFlowDesignM3h, 1),
        flowDutyM3h: round(condenserFlowDutyM3h, 1),
        pipe: condenserPipe,
        tower: {
          duty: towerDuty,
          standby: towerStandby,
          total: towerTotal,
          marginPct: towerMarginPct,
          requiredCellTr: round(towerRequiredCellTr, 1),
          cellTr: towerCellTr,
          dutyTr: towerDutyTr,
          installedTr: towerInstalledTr,
          cellRatedFlowM3h: round(towerCellRatedFlowM3h, 1),
          fanKwEach: towerFanKwEach,
          fanInstalledKw: round(towerFanInstalledKw, 1),
          fanDutyKw: round(towerFanDutyKw, 1),
          fanDesignKw: round(towerFanDesignKw, 2),
          designLoadPct: round(towerDesignLoadFraction * 100, 1),
          approachK: round(towerApproachK, 1),
          designConditionsMet: towerDesignConditionsMet,
        },
        pump: {
          duty: condPumpDuty,
          standby: condPumpStandby,
          total: condPumpTotal,
          requiredFlowEachM3h: round(condPumpRequiredFlowEach, 1),
          flowEachM3h: condPumpFlowEachM3h,
          headM: pumpHeadM,
          shaftKw: round(condPumpShaftKw, 2),
          motorKw: condPumpMotorKw,
          installedKw: round(condPumpInstalledKw, 1),
          dutyRatedKw: round(condPumpDutyRatedKw, 1),
          designKw: round(condPumpDesignKw, 2),
        },
      },
      water: {
        towerCop,
        evaporationM3h: round(evaporationM3h, 2),
        driftM3h: round(driftM3h, 3),
        blowdownM3h: round(blowdownM3h, 2),
        makeupM3h: round(makeupM3h, 2),
        makeupDailyM3: round(makeupDailyM3, 1),
        makeupAnnualM3: round(makeupAnnualM3, 0),
      },
      plant: {
        installedKw: round(coolingPlantInstalledKw, 1),
        dutyRatedKw: round(coolingPlantDutyRatedKw, 1),
        designKw: round(coolingPlantDesignKw, 1),
        systemCop: round(coolingSystemCop, 2),
      },
    },
    air: {
      pressureBar: airPressureBar,
      runningNm3Min: round(airRunning, 2),
      leakagePct,
      futurePct,
      leakageNm3Min: round(airLeakage, 2),
      futureNm3Min: round(airFuture, 2),
      designNm3Min: round(airDesignNm3Min, 2),
      designCfm: round(airDesignCfm, 1),
      compressor: {
        duty: compressorDuty,
        standby: compressorStandby,
        total: compressorTotal,
        kwEach: compressorKwEach,
        fadEachM3Min: compressorFadEach,
        dutyCapacityM3Min: round(compressorDutyCapacity, 2),
        installedFadM3Min: round(compressorInstalledFad, 2),
        installedKw: round(compressorInstalledKw, 1),
        fullDutyKw: round(compressorFullDutyKw, 1),
        designKw: round(compressorDesignKw, 1),
        specificPower: round(compressorSpecificPower, 2),
        sparePct: round(compressorSparePct, 1),
        workingPressureBar: num(a.compressor?.workingPressureBar, 7.5),
      },
      dryer: {
        duty: dryerDuty,
        standby: dryerStandby,
        total: dryerTotal,
        capacityM3Min: dryerCapacity,
        kwEach: dryerKw,
        installedKw: round(dryerInstalledKw, 1),
        operatingKw: round(dryerOperatingKw, 1),
        pdpC: dryerPdpC,
      },
      receiver: {
        qty: receiverQty,
        volumeEachM3: receiverVolumeEach,
        totalM3: round(receiverTotalM3, 1),
        litresPerM3Min: Math.round(receiverLitresPerM3Min),
      },
      pipe: {
        flowActualM3s: round(airAtPressureM3s, 4),
        theoreticalIdMm: round(airPipeTheoreticalMm, 1),
        selectedDnMm: airPipeDn,
        ringMainDnMm: airPipeRingDn,
        velocityMs: round(airPipeActualV, 2),
        ringVelocityMs: round(airRingActualV, 2),
        targetVelocityMs: airPipeTargetV,
        maxVelocityMs: airPipeMaxV,
        drops: 'DN25 drops; DN15–20 machine branches',
      },
      ventilation: {
        heatToRoomKw: round(heatToRoomKw, 1),
        airflowM3h: Math.round(ventAirflowM3h),
        fanDuty: ventFanDuty,
        fanStandby: ventFanStandby,
        fanTotal: ventFanTotal,
        fanM3H,
        fanKw,
        installedKw: round(ventFanInstalledKw, 1),
        operatingKw: round(ventFanOperatingKw, 1),
      },
      plant: {
        installedKw: round(airPlantInstalledKw, 1),
        operatingKw: round(airPlantOperatingKw, 1),
      },
    },
    electrical: {
      loadSchedule,
      connectedKw: round(electricalConnectedKw, 1),
      demandKw: round(demandKw, 1),
      overallDiversity: round(overallDiversity, 3),
      pfBefore,
      pfTarget,
      kvaBefore: round(kvaBefore, 1),
      kvaCorrected: round(kvaCorrected, 1),
      pfCorrectionKvarRequired: round(pfCorrectionKvarRequired, 1),
      pfCorrectionKvar,
      transformerSparePctRequired: transformerSparePct,
      transformerRequiredKva: round(transformerRequiredKva, 1),
      transformerKva,
      transformerLoadPct: round(transformerLoadPct, 1),
      transformerSparePctActual: round(transformerSpareActualPct, 1),
      lvVoltageV,
      mainIncomerA,
      demandCurrentA: round(demandCurrentA, 0),
      essential: {
        buildingKw: essentialBuildingKw,
        oneChillerTrainKw: round(oneChillerTrainKw, 1),
        oneCompressorTrainKw: round(oneCompressorTrainKw, 1),
        essentialKw: round(essentialKw, 1),
        requiredKva: round(dgRequiredKva, 1),
        dgKva,
        dgKw: round(dgKw, 1),
        loadPct: round(dgLoadPct, 1),
        note: 'Essential loads only: essential building + one chiller train + one compressor/dryer. Full-production backup is not included.',
      },
    },
    energy: {
      hoursPerDay,
      daysPerYear,
      annualHours,
      loadFactorPct: round(loadFactor * 100, 0),
      tariffUsdPerKwh: tariff,
      waterCostUsdPerM3: waterCost,
      fxBdtPerUsd: fxBdt,
      chillerPlantDesignKw: round(coolingPlantDesignKw, 1),
      chillerPlantAnnualKwh: Math.round(chillerPlantAnnualKwh),
      airPlantOperatingKw: round(airPlantOperatingKw, 1),
      airPlantAnnualKwh: Math.round(airPlantAnnualKwh),
      utilityAnnualKwh: Math.round(utilityAnnualKwh),
      makeupAnnualM3: Math.round(makeupAnnualM3),
      chillerEnergyCost: Math.round(chillerEnergyCost),
      airEnergyCost: Math.round(airEnergyCost),
      waterAnnualCost: Math.round(waterAnnualCost),
      totalAnnualOpex: Math.round(chillerEnergyCost + airEnergyCost + waterAnnualCost),
      co2Tonnes: Math.round(co2Tonnes),
    },
    equipmentSchedule,
    budget: {
      bom: budgetBom,
      subtotalLow: Math.round(budgetSubtotalLow),
      subtotalHigh: Math.round(budgetSubtotalHigh),
      contingencyPct,
      contingencyLow: Math.round(budgetContingencyLow),
      contingencyHigh: Math.round(budgetContingencyHigh),
      totalLow: budgetTotalLow,
      totalHigh: budgetTotalHigh,
      totalMid: Math.round(budgetMid),
      totalLowBdt: Math.round(budgetTotalLow * fxBdt),
      totalHighBdt: Math.round(budgetTotalHigh * fxBdt),
      totalMidBdt: Math.round(budgetMid * fxBdt),
    },
    notes,
    summary: {
      machineCount,
      clampRange: `${Math.min(...rows.map((r) => r.sizeT))}–${Math.max(...rows.map((r) => r.sizeT))} T`,
      coolingConnectedTr: round(coolingConnectedTr, 1),
      designCoolingTr: round(designCoolingTr, 1),
      designCoolingKw: round(designCoolingKw, 1),
      chillerText: `${chillerSelection.totalUnits} × ${chillerSizeTr} TR (${chillerSelection.duty} duty + 1 standby)`,
      airDesignNm3Min: round(airDesignNm3Min, 2),
      airDesignCfm: round(airDesignCfm, 0),
      compressorText: `${compressorTotal} × ${compressorKwEach} kW (${compressorDuty} duty + 1 standby)`,
      transformerKva,
      transformerText: `${transformerKva} kVA, 11/0.415 kV`,
      dgText: `${dgKva} kVA standby (essential)`,
      demandKw: round(demandKw, 1),
      connectedKw: round(electricalConnectedKw, 1),
      towerText: `${towerTotal} × ${towerCellTr} TR cells (${towerDuty} duty + 1 standby)`,
      chwPumpText: `${chwPumpTotal} × ${chwPumpMotorKw} kW, ${chwPumpFlowEachM3h} m³/h`,
      condPumpText: `${condPumpTotal} × ${condPumpMotorKw} kW, ${condPumpFlowEachM3h} m³/h`,
      budgetMidUsd: Math.round(budgetMid),
    },
  };

  return result;
}

/** CSV helper for simple arrays of objects. */
export function toCsv(rows, columns) {
  const esc = (value) => {
    const s = value == null ? '' : String(value);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const header = columns.map((col) => esc(col.label)).join(',');
  const body = rows.map((row) => columns.map((col) => esc(typeof col.value === 'function' ? col.value(row) : row[col.key])).join(',')).join('\r\n');
  return `${header}\r\n${body}\r\n`;
}

export function machineScheduleCsv(result) {
  return toCsv(result.machines, [
    { label: 'Machine ID', key: 'id' },
    { label: 'Clamp (T)', key: 'sizeT' },
    { label: 'Type', value: (r) => r.typeLabel },
    { label: 'Motor (kW)', key: 'motorKw' },
    { label: 'Shot (g)', key: 'shotG' },
    { label: 'Cycle (s)', key: 'cycleS' },
    { label: 'Utilisation (%)', value: (r) => round(r.utilPct, 0) },
    { label: 'Throughput (kg/h)', value: (r) => r.throughputKgH },
    { label: 'Process cooling (kW)', value: (r) => r.processKw },
    { label: 'Hydraulic cooling (kW)', value: (r) => r.hydraulicKw },
    { label: 'Total cooling (kW)', value: (r) => r.coolingKw },
    { label: 'Cooling (TR)', value: (r) => r.coolingTr },
    { label: 'Air while running (Nm3/min)', key: 'airNm3Min' },
    { label: 'Air operating (Nm3/min)', value: (r) => r.airOperatingNm3Min },
    { label: 'Heater (kW)', key: 'heaterKw' },
    { label: 'MTC heater (kW)', key: 'mtcKw' },
    { label: 'Dryer (kW)', key: 'dryerKw' },
    { label: 'Robot/loader (kW)', key: 'robotKw' },
    { label: 'Connected electrical (kW)', value: (r) => r.connectedKw },
  ]);
}

export function equipmentScheduleCsv(result) {
  return toCsv(result.equipmentSchedule, [
    { label: 'Tag', key: 'tag' },
    { label: 'Item', key: 'item' },
    { label: 'Specification', key: 'spec' },
    { label: 'Qty', key: 'qty' },
    { label: 'Duty/Standby', key: 'dutyStandby' },
    { label: 'Unit', key: 'unit' },
    { label: 'Rated kW each', key: 'ratedKw' },
  ]);
}

export function budgetCsv(result) {
  return toCsv(result.budget.bom, [
    { label: 'Category', key: 'category' },
    { label: 'Item', key: 'item' },
    { label: 'Qty', key: 'qty' },
    { label: 'Unit', key: 'unit' },
    { label: 'Unit low (USD)', key: 'unitLow' },
    { label: 'Unit high (USD)', key: 'unitHigh' },
    { label: 'Low (USD)', key: 'low' },
    { label: 'High (USD)', key: 'high' },
    { label: 'Remark', key: 'remark' },
  ]);
}

export function electricalLoadCsv(result) {
  return toCsv(result.electrical.loadSchedule, [
    { label: 'Category', key: 'category' },
    { label: 'Connected (kW)', key: 'connectedKw' },
    { label: 'Demand factor', key: 'df' },
    { label: 'Demand (kW)', key: 'demandKw' },
  ]);
}
