#!/usr/bin/env node
/**
 * End-to-end smoke checks for the IMM-26 utility demo.
 * Starts the zero-dependency server on a free local port, exercises the API,
 * pages, report and downloads, then shuts it down.
 *
 * Run: npm run smoke
 */
import { createAppServer } from '../src/server.mjs';
import { createMachine, defaultMachines } from '../src/model.mjs';

const server = createAppServer();
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const { port } = server.address();
const base = `http://127.0.0.1:${port}`;

let passed = 0;
let failed = 0;
const check = (name, condition, detail = '') => {
  if (condition) {
    passed += 1;
    console.log(`PASS  ${name}`);
  } else {
    failed += 1;
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`);
  }
};

const get = (path, options) => fetch(`${base}${path}`, options);

try {
  // Basic API
  let res = await get('/api/health');
  let body = await res.json();
  check('GET /api/health → 200 ok', res.status === 200 && body.status === 'ok' && body.mode === 'concept-demo');

  res = await get('/api/model');
  body = await res.json();
  check('GET /api/model returns baseline 26-IMM result', res.status === 200 && body.machines.length === 26 && body.result.summary.machineCount === 26 && body.result.summary.chillerText === '3 × 100 TR (2 duty + 1 standby)');
  check('GET /api/model baseline summary is complete', body.result.summary.coolingConnectedTr === 157.5 && body.result.summary.designCoolingTr === 181.1 && body.result.summary.airDesignNm3Min === 7.97 && body.result.summary.transformerKva === 1600, JSON.stringify(body.result.summary));

  // POST calculate with edited machine schedule
  const machines = defaultMachines();
  machines[0] = createMachine(machines[0].id, 550, 'H');
  res = await get('/api/calculate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ machines, inputs: { cooling: { designMarginPct: 20 } } }),
  });
  body = await res.json();
  check('POST /api/calculate recalculates edited schedule', res.status === 200 && body.summary.machineCount === 26 && body.totals.coolingConnectedKw > 553.9 && body.cooling.designMarginPct === 20 && body.cooling.chiller.dutyCapacity >= body.cooling.designCoolingTr);

  // Error handling
  res = await get('/api/calculate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{not-json' });
  check('POST /api/calculate rejects invalid JSON', res.status === 400 && (await res.json()).error === 'Invalid JSON body');

  res = await get('/api/calculate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ machines: 'oops' }) });
  check('POST /api/calculate rejects non-array machines', res.status === 400);

  res = await get('/api/health', { method: 'POST' });
  check('POST to a GET-only API route → 405', res.status === 405);

  res = await get('/api/unknown');
  body = await res.json();
  check('Unknown API route → 404 JSON', res.status === 404 && body.error === 'Not found');

  // Pages & assets
  res = await get('/');
  let text = await res.text();
  check('GET / serves dashboard HTML', res.status === 200 && res.headers.get('content-type').startsWith('text/html') && text.includes('IMM-26 Plant Utilities') && text.includes('26 injection moulding machines'));

  res = await get('/styles.css');
  check('GET /styles.css served', res.status === 200 && res.headers.get('content-type').startsWith('text/css'));

  res = await get('/app.js');
  text = await res.text();
  check('GET /app.js served and imports shared engine', res.status === 200 && text.includes("from '/engine.mjs'") && text.includes('machineScheduleCsv'));

  res = await get('/engine.mjs');
  text = await res.text();
  check('GET /engine.mjs is the shared calculation module', res.status === 200 && res.headers.get('content-type').startsWith('text/javascript') && text.includes('export function calculate'));

  res = await get('/report.html');
  text = await res.text();
  check('GET /report.html serves generated report', res.status === 200 && text.includes('IMM-26 Utility Concept Design Report') && text.includes('Executive summary') && text.includes('181.1 TR') && text.includes('complete 26-IMM machine schedule'));

  res = await get('/report.js');
  check('GET /report.js served', res.status === 200 && (await res.text()).includes('print-btn'));

  // Downloads
  const downloadChecks = [
    ['/downloads/IMM-26_machine_schedule.csv', 'text/csv', 27],
    ['/downloads/IMM-26_equipment_schedule.csv', 'text/csv', 18],
    ['/downloads/IMM-26_electrical_load_schedule.csv', 'text/csv', 8],
    ['/downloads/IMM-26_budget_bom.csv', 'text/csv', 24],
  ];
  for (const [path, type, expectedLines] of downloadChecks) {
    res = await get(path);
    text = await res.text();
    const lines = text.replace(/^\ufeff/, '').trim().split(/\r?\n/);
    check(`GET ${path} → ${expectedLines - 1} data rows`, res.status === 200 && res.headers.get('content-type').startsWith(type) && lines.length === expectedLines, `got ${lines.length} lines`);
  }
  res = await get('/downloads/IMM-26_design_scenario.json');
  body = await res.json();
  check('GET baseline design scenario JSON', res.status === 200 && body.result.summary.machineCount === 26 && body.machines.length === 26 && body.status.includes('CONCEPT'));

  // Security headers & traversal protection
  res = await get('/');
  check('Security headers present on HTML', res.headers.get('x-content-type-options') === 'nosniff' && res.headers.get('content-security-policy')?.includes("default-src 'self'") && res.headers.get('x-frame-options') === 'SAMEORIGIN');

  res = await get('/..%2f..%2fpackage.json');
  check('Path traversal attempt is blocked', res.status === 403 || res.status === 404, `status ${res.status}`);
  res = await get('/..%2fsrc%2fserver.mjs');
  check('Encoded traversal to src is blocked', res.status === 403 || res.status === 404, `status ${res.status}`);
  res = await get('/does-not-exist.html');
  check('Unknown static path → 404', res.status === 404);

  // Report internal links point to real files
  for (const file of ['IMM-26_machine_schedule.csv', 'IMM-26_equipment_schedule.csv', 'IMM-26_budget_bom.csv', 'IMM-26_electrical_load_schedule.csv', 'IMM-26_design_scenario.json']) {
    res = await get(`/downloads/${file}`);
    check(`Report download link resolves: ${file}`, res.status === 200);
  }
} catch (err) {
  failed += 1;
  console.error('SMOKE ERROR', err);
} finally {
  await new Promise((resolve) => server.close(resolve));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
