import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COOLING_KW_PER_TR,
  WATER_CP_KJ_PER_KG_K,
  calculate,
  createMachine,
  defaultInputs,
  defaultMachines,
  equipmentScheduleCsv,
  mergeInputs,
  pumpShaftKw,
  selectNPlusOne,
  waterFlowM3h,
  machineScheduleCsv,
  budgetCsv,
  electricalLoadCsv,
} from '../src/model.mjs';

const close = (actual, expected, tolerancePct = 0.2, message = '') => {
  const tol = Math.abs(expected) * (tolerancePct / 100) + 1e-9;
  assert.ok(Math.abs(actual - expected) <= tol, `${message} expected ${expected} ±${tolerancePct}% but got ${actual}`);
};
const approx = (actual, expected, eps = 0.05, message = '') => {
  assert.ok(Math.abs(actual - expected) <= eps, `${message} expected ${expected} ±${eps} but got ${actual}`);
};

const base = calculate();

test('default schedule has 26 IMMs across 80–550 T with 6 AE / 12 SH / 8 H', () => {
  assert.equal(base.machines.length, 26);
  assert.equal(base.totals.count, 26);
  assert.equal(base.totals.clampMinT, 80);
  assert.equal(base.totals.clampMaxT, 550);
  assert.equal(base.totals.clampTotalT, 5320);
  const counts = Object.fromEntries(base.totals.byType.map((t) => [t.code, t.count]));
  assert.deepEqual(counts, { H: 8, SH: 12, AE: 6 });
  assert.equal(new Set(base.machines.map((m) => m.id)).size, 26);
  assert.equal(base.totals.clampTotalT, base.machines.reduce((s, m) => s + m.sizeT, 0));
});

test('machine cooling and air loads follow the stated bottom-up formulas', () => {
  const m = createMachine('T-01', 220, 'H');
  const sample = calculate([m], {});
  const row = sample.machines[0];
  const util = 0.85;
  const ratedKgH = (0.38 * 3600) / 28;
  approx(row.ratedThroughputKgH, ratedKgH, 0.02, 'rated throughput');
  approx(row.throughputKgH, ratedKgH * util, 0.02, 'operating throughput');
  const expectedProcess = ratedKgH * util * 0.38;
  approx(row.processKw, expectedProcess, 0.02, 'process kW');
  approx(row.hydraulicKw, 30 * 0.38 * util, 0.02, 'hydraulic kW');
  approx(row.coolingKw, expectedProcess + 30 * 0.38 * util, 0.02, 'total cooling kW');
  approx(row.airOperatingNm3Min, 0.30 * util, 0.002, 'air Nm3/min');
});

test('connected cooling load, safety margin and chiller selection are internally consistent', () => {
  const c = base.cooling;
  approx(base.totals.coolingConnectedKw, base.totals.processKw + base.totals.hydraulicKw, 0.2, 'connected cooling sum');
  approx(base.totals.coolingConnectedTr, base.totals.coolingConnectedKw / COOLING_KW_PER_TR, 0.1, 'connected TR');
  approx(c.designCoolingKw, base.totals.coolingConnectedKw * 1.15, 0.2, 'design kW with 15% margin');
  assert.deepEqual(
    { total: c.chiller.totalUnits, duty: c.chiller.duty, standby: c.chiller.standby, size: c.chiller.size },
    { total: 3, duty: 2, standby: 1, size: 100 },
    'expected 3 × 100 TR water-cooled screw chillers, 2 duty + 1 standby',
  );
  assert.ok(c.chiller.dutyCapacity >= c.designCoolingTr - 1e-9, 'duty capacity must cover design load');
  approx(c.chiller.installed, 300, 0.001, 'installed TR');
  approx(c.chiller.dutyCapacity, 200, 0.001, 'duty TR');
  approx(c.chiller.sizeKw, 100 * COOLING_KW_PER_TR, 0.05, 'chiller kW');
  approx(c.chiller.fullLoadInputKwEach, c.chiller.sizeKw / 5.0, 0.05, 'chiller input = capacity / COP');
  approx(c.chiller.sparePct, (200 / c.designCoolingTr - 1) * 100, 0.05, 'duty spare %');
});

test('N+1 selector prefers least installed capacity and fewer units on ties', () => {
  const pick = selectNPlusOne(181.1, [50, 60, 75, 80, 100, 120, 150, 175, 200, 250, 300], { minTotal: 3, maxTotal: 4 });
  assert.equal(pick.totalUnits, 3);
  assert.equal(pick.duty, 2);
  assert.equal(pick.size, 100);
  assert.equal(pick.dutyCapacity, 200);
  const tight = selectNPlusOne(250, [50, 60, 75, 80, 100, 120, 150, 175, 200, 250, 300], { minTotal: 3, maxTotal: 4 });
  assert.equal(tight.totalUnits, 4);
  assert.equal(tight.duty, 3);
  assert.equal(tight.size, 100);
  assert.equal(tight.dutyCapacity, 300);
});

test('chilled-water flow, pump power and buffer tank meet energy balance', () => {
  const c = base.cooling;
  const deltaT = c.chwReturnC - c.chwSupplyC;
  assert.equal(deltaT, 5);
  approx(c.chw.designFlowM3h, waterFlowM3h(c.designCoolingKw, deltaT), 0.1, 'design flow from Q/(cp ΔT)');
  const heatBack = (c.chw.designFlowM3h * WATER_CP_KJ_PER_KG_K * deltaT * 1000) / 3600;
  close(heatBack, c.designCoolingKw, 0.2, 'heat balance on chilled water');
  approx(c.chw.pump.duty, c.chiller.duty, 0, 'one duty pump per duty chiller');
  approx(c.chw.pump.total, c.chw.pump.duty + c.chw.pump.standby, 0, 'pump total');
  assert.ok(c.chw.pump.flowEachM3h * c.chw.pump.duty >= c.chw.fullDutyFlowM3h, 'duty pumps must cover full-duty chiller flow');
  approx(c.chw.pump.shaftKw, pumpShaftKw(c.chw.pump.flowEachM3h, c.chw.pump.headM, c.chw.pump.efficiencyPct / 100), 0.5, 'pump shaft power');
  assert.ok(c.chw.pump.motorKw >= c.chw.pump.shaftKw, 'motor must exceed shaft power');
  assert.equal(c.chw.pump.motorKw, 7.5);
  assert.equal(c.chw.pipe.selectedDnMm, 150);
  assert.ok(c.chw.pipe.selectedVelocityMs <= c.chw.pipe.maxVelocityMs);
  assert.equal(c.buffer.litres, 5000);
  assert.ok(c.buffer.litres >= c.designCoolingKw * 7, 'buffer volume meets ~7 L/kW rule');
});

test('condenser heat rejection, cooling tower, pumps and make-up water balance', () => {
  const c = base.cooling;
  const cond = c.condenser;
  approx(cond.heatDesignKw, c.designCoolingKw * (1 + 1 / c.chiller.cop), 0.2, 'condenser heat = Qevap + Wcomp');
  approx(cond.flowDesignM3h, waterFlowM3h(cond.heatDesignKw, cond.deltaTK), 0.1, 'condenser design flow');
  assert.ok(cond.tower.dutyTr * COOLING_KW_PER_TR >= cond.heatDutyKw * 1.1, 'tower duty covers 110% full-duty heat rejection');
  assert.deepEqual({ total: cond.tower.total, duty: cond.tower.duty, standby: cond.tower.standby, cell: cond.tower.cellTr }, { total: 3, duty: 2, standby: 1, cell: 150 });
  assert.ok(cond.pump.flowEachM3h >= cond.tower.cellRatedFlowM3h, 'condenser pump matches tower rated flow');
  assert.ok(cond.pump.flowEachM3h * cond.pump.duty >= cond.flowDutyM3h, 'duty condenser pumps cover full-duty flow');
  assert.equal(cond.pump.motorKw, 11);
  assert.ok(cond.tower.designConditionsMet, 'tower approach 4 K ≥ minimum 3 K at 28°C WB');
  approx(cond.tower.approachK, cond.leavingC - cond.ambientWbC, 0.001, 'approach');
  approx(c.water.evaporationM3h + c.water.driftM3h + c.water.blowdownM3h, c.water.makeupM3h, 0.1, 'water balance');
  approx(c.water.evaporationM3h, cond.flowDutyM3h * 0.01 * (cond.deltaTK / 5.5), 0.1, 'evaporation rule');
  assert.ok(c.water.makeupM3h > 0 && c.water.makeupDailyM3 > c.water.makeupM3h);
  close(c.plant.designKw, c.chiller.designInputKw + c.chw.pump.designKw + cond.pump.designKw + cond.tower.fanDesignKw, 0.2, 'plant design kW sum');
});

test('compressed-air demand, compressors, dryers, receiver, piping and ventilation are consistent', () => {
  const air = base.air;
  approx(air.runningNm3Min, base.totals.airRunningNm3Min, 0.01, 'running air sum');
  approx(air.designNm3Min, air.runningNm3Min * 1.15 * 1.10, 0.2, 'design = running × leakage × future');
  assert.ok(air.designNm3Min <= air.compressor.dutyCapacityM3Min, 'duty compressor capacity covers design FAD');
  assert.deepEqual(
    { total: air.compressor.total, duty: air.compressor.duty, standby: air.compressor.standby, kw: air.compressor.kwEach, fad: air.compressor.fadEachM3Min },
    { total: 3, duty: 2, standby: 1, kw: 30, fad: 5 },
  );
  approx(air.compressor.dutyCapacityM3Min, air.compressor.duty * air.compressor.fadEachM3Min, 0.001, 'duty FAD');
  approx(air.compressor.designKw, air.designNm3Min * (30 / 5), 0.2, 'compressor power at design');
  approx(air.compressor.specificPower, 6.0, 0.001, 'specific power');
  assert.ok(air.dryer.capacityM3Min * air.dryer.duty >= air.compressor.dutyCapacityM3Min, 'dryer duty covers full compressor FAD');
  assert.equal(air.dryer.total, 3);
  assert.equal(air.dryer.operatingKw, 3);
  approx(air.receiver.totalM3, air.receiver.qty * air.receiver.volumeEachM3, 0.001, 'receiver volume');
  assert.ok(air.pipe.ringMainDnMm > air.pipe.selectedDnMm, 'ring main is larger than header');
  assert.equal(air.pipe.selectedDnMm, 50);
  assert.equal(air.pipe.ringMainDnMm, 65);
  assert.ok(air.pipe.velocityMs <= air.pipe.targetVelocityMs + 0.01, 'header velocity within target');
  approx(air.ventilation.airflowM3h, (air.compressor.fullDutyKw * 0.9 * 3600) / (1.2 * 1.005 * 10), 0.5, 'ventilation heat balance');
  assert.ok(air.ventilation.fanDuty * air.ventilation.fanM3H >= air.ventilation.airflowM3h, 'duty fans cover ventilation flow');
  assert.equal(air.ventilation.fanTotal, air.ventilation.fanDuty + 1);
  approx(air.plant.operatingKw, air.compressor.designKw + air.dryer.operatingKw + air.ventilation.operatingKw, 0.2, 'air plant operating kW');
});

test('electrical load schedule, transformer, PF correction and standby DG are sized from demand', () => {
  const e = base.electrical;
  approx(e.connectedKw, e.loadSchedule.reduce((s, r) => s + r.connectedKw, 0), 0.2, 'connected sum');
  approx(e.demandKw, e.loadSchedule.reduce((s, r) => s + r.demandKw, 0), 0.2, 'demand sum');
  assert.ok(e.demandKw < e.connectedKw, 'diversity reduces demand below connected load');
  approx(e.kvaCorrected, e.demandKw / e.pfTarget, 0.1, 'corrected kVA');
  assert.ok(e.transformerKva >= e.transformerRequiredKva, 'transformer covers required kVA');
  assert.ok(e.transformerKva >= e.transformerRequiredKva - 1);
  assert.ok(e.transformerLoadPct <= 100 - e.transformerSparePctRequired + 0.5, 'transformer respects spare allowance');
  assert.equal(e.transformerKva, 1600);
  assert.equal(e.mainIncomerA, 2500);
  const tan = (pf) => Math.tan(Math.acos(pf));
  const requiredKvar = e.demandKw * (tan(e.pfBefore) - tan(e.pfTarget));
  assert.ok(e.pfCorrectionKvar >= requiredKvar, 'APFC covers calculated kvar');
  assert.equal(e.pfCorrectionKvar, 350);
  assert.ok(e.essential.dgKva >= e.essential.requiredKva, 'DG covers essential load with margin');
  assert.equal(e.essential.dgKva, 320);
  approx(e.essential.essentialKw, e.essential.buildingKw + e.essential.oneChillerTrainKw + e.essential.oneCompressorTrainKw, 0.1, 'essential load build-up');
  approx(e.mainIncomerA, 2500, 0.001);
  const lineCurrent = (e.transformerKva * 1000) / (Math.sqrt(3) * 415);
  assert.ok(e.mainIncomerA >= lineCurrent, 'incomer ≥ transformer full-load current');
});

test('energy, water and OPEX calculations follow annual operating hours and load factor', () => {
  const en = base.energy;
  assert.equal(en.annualHours, 16 * 300);
  close(en.chillerPlantAnnualKwh, en.chillerPlantDesignKw * en.annualHours * 0.6 * 0.88, 0.2, 'chiller plant kWh');
  close(en.airPlantAnnualKwh, en.airPlantOperatingKw * en.annualHours * 0.6 * 0.90, 0.2, 'air plant kWh');
  close(en.utilityAnnualKwh, en.chillerPlantAnnualKwh + en.airPlantAnnualKwh, 0.05, 'total kWh');
  close(en.chillerEnergyCost, en.chillerPlantAnnualKwh * en.tariffUsdPerKwh, 0.2, 'chiller energy cost');
  close(en.airEnergyCost, en.airPlantAnnualKwh * en.tariffUsdPerKwh, 0.2, 'air energy cost');
  close(en.waterAnnualCost, en.makeupAnnualM3 * en.waterCostUsdPerM3, 0.2, 'water cost');
  close(en.totalAnnualOpex, en.chillerEnergyCost + en.airEnergyCost + en.waterAnnualCost, 0.1, 'OPEX total');
  assert.deepEqual(Object.keys(en).sort(), ['airEnergyCost', 'airPlantAnnualKwh', 'airPlantOperatingKw', 'annualHours', 'chillerEnergyCost', 'chillerPlantAnnualKwh', 'chillerPlantDesignKw', 'co2Tonnes', 'daysPerYear', 'fxBdtPerUsd', 'hoursPerDay', 'loadFactorPct', 'makeupAnnualM3', 'tariffUsdPerKwh', 'totalAnnualOpex', 'utilityAnnualKwh', 'waterAnnualCost', 'waterCostUsdPerM3'], 'OPEX covers energy and water only');
  close(en.co2Tonnes, (en.utilityAnnualKwh * 0.62) / 1000, 0.1, 'CO2 estimate');
});

test('equipment schedule and budget BOM match selected equipment quantities', () => {
  const tags = base.equipmentSchedule.map((x) => x.tag);
  assert.ok(tags.includes('CH-01…CH-03'));
  assert.ok(tags.includes('CHWP-01…CHWP-03'));
  assert.ok(tags.includes('CWP-01…CWP-03'));
  assert.ok(tags.includes('CT-01…CT-03'));
  assert.ok(tags.includes('AC-01…AC-03'));
  assert.ok(tags.includes('DRY-01…DRY-03'));
  assert.ok(tags.includes('TR-01'));
  assert.ok(tags.includes('APFC-01'));
  assert.ok(tags.includes('DG-01'));
  const chillerRow = base.equipmentSchedule.find((x) => x.tag.startsWith('CH-01'));
  assert.equal(chillerRow.qty, 3);
  assert.match(chillerRow.spec, /100 TR/);
  assert.match(chillerRow.dutyStandby, /2 duty \+ 1 standby/);

  const b = base.budget;
  const subtotalLow = b.bom.reduce((s, x) => s + x.low, 0);
  const subtotalHigh = b.bom.reduce((s, x) => s + x.high, 0);
  assert.equal(b.subtotalLow, subtotalLow);
  assert.equal(b.subtotalHigh, subtotalHigh);
  close(b.contingencyLow, subtotalLow * 0.08, 0.01, 'contingency low');
  assert.ok(b.totalLow >= subtotalLow * 1.08 - 1 && b.totalLow % 5000 === 0);
  assert.ok(b.totalHigh >= subtotalHigh * 1.08 - 1 && b.totalHigh % 5000 === 0);
  assert.ok(b.totalLow < b.totalHigh);
  approx(b.totalLowBdt, b.totalLow * 120, 0.01, 'BDT conversion');
  assert.deepEqual(Object.keys(b).sort(), ['bom', 'contingencyHigh', 'contingencyLow', 'contingencyPct', 'subtotalHigh', 'subtotalLow', 'totalHigh', 'totalHighBdt', 'totalLow', 'totalLowBdt', 'totalMid', 'totalMidBdt'], 'budget result contains only the utility CAPEX estimate');
});

test('CSV exports have headers and the expected row counts', () => {
  const scheduleCsv = machineScheduleCsv(base);
  const scheduleLines = scheduleCsv.trim().split(/\r?\n/);
  assert.equal(scheduleLines.length, 1 + 26);
  assert.match(scheduleLines[0], /Machine ID,Clamp \(T\),Type/);

  const equipCsv = equipmentScheduleCsv(base);
  const equipLines = equipCsv.trim().split(/\r?\n/);
  assert.equal(equipLines.length, 1 + base.equipmentSchedule.length);
  assert.match(equipLines[0], /Tag,Item,Specification/);

  const budgetLines = budgetCsv(base).trim().split(/\r?\n/);
  assert.equal(budgetLines.length, 1 + base.budget.bom.length);
  assert.match(budgetLines[0], /Category,Item,Qty/);

  const loadLines = electricalLoadCsv(base).trim().split(/\r?\n/);
  assert.equal(loadLines.length, 1 + base.electrical.loadSchedule.length);
  assert.match(loadLines[0], /Category,Connected \(kW\)/);
});

test('editing the machine schedule and inputs recalculates all systems coherently', () => {
  const allElectric = defaultMachines().map((m) => ({ ...m, type: 'AE' }));
  const electric = calculate(allElectric, {});
  assert.ok(electric.totals.coolingConnectedKw < base.totals.coolingConnectedKw, 'all-electric machines need less hydraulic cooling');
  approx(electric.totals.processKw, base.totals.processKw, 0.5, 'process load unchanged at same throughput');
  assert.ok(electric.cooling.chiller.dutyCapacity >= electric.cooling.designCoolingTr);
  assert.ok(electric.cooling.plant.designKw < base.cooling.plant.designKw);

  // Replacing one small machine with a larger one must increase cooling, air and connected load.
  const upgraded = defaultMachines();
  upgraded[0] = createMachine(upgraded[0].id, 550, 'H');
  const up = calculate(upgraded, {});
  assert.ok(up.totals.coolingConnectedKw > base.totals.coolingConnectedKw);
  assert.ok(up.totals.airRunningNm3Min > base.totals.airRunningNm3Min);
  assert.ok(up.totals.immConnectedKw > base.totals.immConnectedKw);
  assert.ok(up.cooling.chiller.dutyCapacity >= up.cooling.designCoolingTr);

  const moreMargin = calculate(defaultMachines(), { cooling: { designMarginPct: 35 } });
  assert.ok(moreMargin.cooling.designCoolingKw > base.cooling.designCoolingKw);
  assert.ok(moreMargin.cooling.chiller.installed >= base.cooling.chiller.installed);
  assert.ok(moreMargin.cooling.chiller.dutyCapacity > base.cooling.chiller.dutyCapacity);
  assert.ok(moreMargin.cooling.chiller.dutyCapacity >= moreMargin.cooling.designCoolingTr);

  const highAir = calculate(defaultMachines(), { air: { leakagePct: 30, futurePct: 25 } });
  assert.ok(highAir.air.designNm3Min > base.air.designNm3Min);
  assert.ok(highAir.air.compressor.dutyCapacityM3Min >= highAir.air.designNm3Min);

  const bigBuilding = calculate(defaultMachines(), { electrical: { buildingConnectedKw: 400, essentialBuildingKw: 200 } });
  assert.ok(bigBuilding.electrical.demandKw > base.electrical.demandKw);
  assert.ok(bigBuilding.electrical.transformerKva >= base.electrical.transformerKva);
  assert.ok(bigBuilding.electrical.essential.dgKva >= base.electrical.essential.dgKva);
});

test('extreme and invalid inputs are clamped without throwing or producing NaN', () => {
  const weird = calculate(defaultMachines(), {
    cooling: { chwSupplyC: 20, chwReturnC: 15, chillerCop: 0, pumpEfficiency: 0, towerCop: 1, designMarginPct: -50 },
    air: { leakagePct: 500, futurePct: -20, pressureBar: 0 },
    electrical: { pfBefore: 1.5, pfTarget: 0.2, transformerSparePct: 999 },
    plant: { hoursPerDay: 100, daysPerYear: 0, loadFactorPct: -5 },
  });
  const walk = (obj, path = 'root') => {
    if (typeof obj === 'number') assert.ok(Number.isFinite(obj), `non-finite number at ${path}`);
    else if (Array.isArray(obj)) obj.forEach((v, i) => walk(v, `${path}[${i}]`));
    else if (obj && typeof obj === 'object') Object.entries(obj).forEach(([k, v]) => walk(v, `${path}.${k}`));
  };
  walk(weird);
  assert.ok(weird.cooling.designCoolingKw > 0);
  assert.ok(weird.cooling.chiller.dutyCapacity >= weird.cooling.designCoolingTr);
  assert.ok(weird.cooling.chw.pipe.selectedDnMm > 0);
  assert.ok(weird.air.compressor.dutyCapacityM3Min >= weird.air.designNm3Min);
  assert.ok(weird.air.pipe.selectedDnMm > 0);
  assert.ok(weird.electrical.transformerKva > 0);
  assert.ok(weird.notes.some((n) => /clamped/i.test(n.title)), 'clamping should be explained in notes');
  assert.equal(weird.electrical.pfCorrectionKvar, 0, 'no capacitor bank needed when pfBefore == pfTarget after clamp');
});

test('mergeInputs does not mutate defaults and handles partial overrides', () => {
  const before = JSON.stringify(defaultInputs());
  const merged = mergeInputs({ cooling: { chwSupplyC: 10 }, air: { compressor: { kw: 37 } } });
  assert.equal(merged.cooling.chwSupplyC, 10);
  assert.equal(merged.cooling.chwReturnC, 17);
  assert.equal(merged.air.compressor.kw, 37);
  assert.equal(merged.air.compressor.fadM3Min, 5.0);
  assert.equal(JSON.stringify(defaultInputs()), before);
  merged.cooling.chwSupplyC = 99;
  assert.equal(defaultInputs().cooling.chwSupplyC, 12);
});

test('standard sizes and format checks stay stable', () => {
  const c = base.cooling;
  assert.ok([50, 60, 75, 80, 100, 120, 150, 175, 200, 250, 300, 350, 400, 500, 600, 700, 800].includes(c.chiller.size));
  assert.ok(Number.isInteger(base.air.compressor.total));
  assert.ok(base.air.compressor.total === base.air.compressor.duty + 1);
  assert.ok(base.cooling.chiller.totalUnits === base.cooling.chiller.duty + 1);
  assert.ok(base.cooling.condenser.tower.total === base.cooling.condenser.tower.duty + 1);
  assert.equal(base.meta.status, 'CONCEPT — not for construction');
});
