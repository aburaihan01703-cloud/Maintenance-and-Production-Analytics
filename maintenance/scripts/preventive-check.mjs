#!/usr/bin/env node
/**
 * One-command preventive maintenance check (weekly PM-W-02 / CI support).
 *
 *   node maintenance/scripts/preventive-check.mjs                 # all checks (IMM + OEE + dashboard + pack)
 *   node maintenance/scripts/preventive-check.mjs --app imm       # IMM-01 only
 *   node maintenance/scripts/preventive-check.mjs --app oee       # OEE only
 *   node maintenance/scripts/preventive-check.mjs --app dash      # Maintenance Analytics Dashboard only
 *   node maintenance/scripts/preventive-check.mjs --app pack      # repo/pack hygiene only
 *   node maintenance/scripts/preventive-check.mjs --skip-audit    # offline / no npm registry
 *   node maintenance/scripts/preventive-check.mjs --verbose
 *
 * Optional live mode (read-only checks against running services):
 *   $env:IMM_URL="http://127.0.0.1:3000"; $env:OEE_URL="http://127.0.0.1:3100"; $env:DASH_URL="http://127.0.0.1:3200"
 *
 * Notes:
 * - Local IMM smoke test starts a simulator on a free port; it is skipped if
 *   injection-molding-iot/data/settings.json exists (to avoid touching a real
 *   PLC configuration). Use IMM_URL for a running instance instead.
 * - Dashboard smoke test starts a temporary instance on a free port with a
 *   throw-away DASHBOARD_DATA_DIR, so maintenance-dashboard/data/ is never touched.
 * - OEE docs drift check regenerates docs into the working tree; if they were
 *   stale the check fails until you commit the refreshed files.
 * - Uses only Node.js built-ins. Exit code 0 = all checks pass/skip, 1 = failure.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..', '..');
const IMM_DIR = path.join(ROOT, 'injection-molding-iot');
const OEE_DIR = path.join(ROOT, 's7-1200-oee');
const DASH_DIR = path.join(ROOT, 'maintenance-dashboard');

const argv = process.argv.slice(2);
if (argv.includes('--help') || argv.includes('-h')) {
  console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('*/')[0].replace(/^#!.*\n\/\*\*?/, '').replace(/^ \* ?/gm, ''));
  process.exit(0);
}
const appArgIndex = argv.indexOf('--app');
const APP = appArgIndex >= 0 ? String(argv[appArgIndex + 1] || '').toLowerCase() : 'all';
if (!['all', 'imm', 'oee', 'dash', 'pack'].includes(APP)) {
  console.error('Invalid --app value. Use all, imm, oee, dash or pack.');
  process.exit(2);
}
const SKIP_AUDIT = argv.includes('--skip-audit');
const VERBOSE = argv.includes('--verbose');
const IS_WIN = process.platform === 'win32';
const NPM = IS_WIN ? 'npm.cmd' : 'npm';
const IMM_URL = (process.env.IMM_URL || '').replace(/\/+$/, '');
const OEE_URL = (process.env.OEE_URL || '').replace(/\/+$/, '');
const DASH_URL = (process.env.DASH_URL || '').replace(/\/+$/, '');

const results = [];
function record(status, area, name, detail = '') {
  results.push({ status, area, name, detail });
  const tag = status.padEnd(4);
  console.log(`[${tag}] ${area}: ${name}${detail ? ` — ${detail}` : ''}`);
}
const pass = (area, name, detail) => record('PASS', area, name, detail);
const fail = (area, name, detail) => record('FAIL', area, name, detail);
const skip = (area, name, detail) => record('SKIP', area, name, detail);
const info = (msg) => console.log(`[INFO] ${msg}`);
const short = (text, n = 900) => {
  const s = String(text || '').trim();
  return s.length > n ? s.slice(-n) : s;
};

function runSync(cmd, args, cwd, opts = {}) {
  const isNpm = cmd === 'npm' || cmd === 'npm.cmd';
  // On Windows npm is a .cmd shim. Build one fixed command string (our args are
  // constants) instead of passing an args array with shell:true, which triggers
  // Node's DEP0190 deprecation warning.
  const safeArg = (a) => (/^[A-Za-z0-9_./:@=-]+$/.test(String(a)) ? String(a) : JSON.stringify(String(a)));
  const spawnCmd = isNpm && IS_WIN ? `${NPM} ${args.map(safeArg).join(' ')}` : (isNpm ? NPM : cmd);
  const spawnArgs = isNpm && IS_WIN ? [] : args;
  const res = spawnSync(spawnCmd, spawnArgs, {
    cwd,
    encoding: 'utf8',
    timeout: opts.timeout || 180000,
    shell: isNpm && IS_WIN,
    env: { ...process.env, ...(opts.env || {}) },
    windowsHide: true,
  });
  if (res.error) return { ok: false, status: -1, stdout: res.stdout || '', stderr: String(res.error.message || res.error) };
  return { ok: res.status === 0, status: res.status ?? 1, stdout: res.stdout || '', stderr: res.stderr || '' };
}
function reportOutput(res) {
  if (VERBOSE) {
    if (res.stdout) console.log(res.stdout.trim());
    if (res.stderr) console.error(res.stderr.trim());
  } else {
    const out = short([res.stdout, res.stderr].filter(Boolean).join('\n'));
    if (out) console.error(out.split('\n').map((l) => `       ${l}`).join('\n'));
  }
}
function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}
async function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function fetchWithTimeout(url, options = {}, timeoutMs = 5000) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: ctl.signal });
  } finally {
    clearTimeout(timer);
  }
}
async function waitForHealth(baseUrl, timeoutMs = 12000) {
  const start = Date.now();
  let lastErr = 'no response';
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetchWithTimeout(`${baseUrl}/api/health`, {}, 1500);
      if (res.ok) return true;
      lastErr = `HTTP ${res.status}`;
    } catch (err) {
      lastErr = err && err.message ? err.message : String(err);
    }
    await sleep(200);
  }
  throw new Error(`health endpoint not ready after ${timeoutMs} ms (${lastErr})`);
}
function startServer(cwd, port, extraEnv = {}) {
  const child = spawn(process.execPath, ['--', ...(cwd === OEE_DIR ? ['sim/server.js'] : ['server.js'])], {
    cwd,
    env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', ...extraEnv },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
  let output = '';
  child.stdout.on('data', (d) => { output += d.toString(); if (output.length > 20000) output = output.slice(-20000); });
  child.stderr.on('data', (d) => { output += d.toString(); if (output.length > 20000) output = output.slice(-20000); });
  child.getOutput = () => output;
  return child;
}
async function stopServer(child) {
  if (!child || child.exitCode !== null) return;
  try { child.kill(); } catch (_) { /* ignore */ }
  for (let i = 0; i < 25; i++) {
    if (child.exitCode !== null) return;
    await sleep(100);
  }
  try { child.kill('SIGKILL'); } catch (_) { /* ignore */ }
}
async function jsonOf(url) {
  const res = await fetchWithTimeout(url);
  const text = await res.text();
  let body = null;
  try { body = JSON.parse(text); } catch (_) { /* not JSON */ }
  return { res, text, body };
}
async function checkPage(baseUrl, pathname, needle) {
  const res = await fetchWithTimeout(`${baseUrl}${pathname}`);
  const text = await res.text();
  if (res.status !== 200) return `HTTP ${res.status}`;
  if (needle && !text.includes(needle)) return `HTTP 200 but missing "${needle}"`;
  return null;
}

// ===========================================================================
// OEE checks
// ===========================================================================
async function checkOee() {
  const area = 'OEE';
  if (!fs.existsSync(OEE_DIR)) { fail(area, 'Project folder', 's7-1200-oee/ not found'); return; }

  // 1. Automated tests
  const t = runSync(process.execPath, ['--test', 'sim/oee-core.test.js', 'sim/runtime.test.js'], OEE_DIR);
  const passMatch = t.stdout.match(/pass\s+(\d+)/);
  const failMatch = t.stdout.match(/fail\s+(\d+)/);
  if (t.ok) pass(area, 'Automated tests', `${passMatch ? passMatch[1] : '?'} pass, ${failMatch ? failMatch[1] : '0'} fail`);
  else { fail(area, 'Automated tests', `exit ${t.status}`); reportOutput(t); }

  // 2. Generated docs drift
  const generated = ['docs/OEE_LADDER.md', 'docs/ladder.html', 'plc/IO_List.csv', 'plc/OEE_Data_Tags.csv'];
  try {
    const before = Object.fromEntries(generated.map((f) => [f, sha256(path.join(OEE_DIR, f))]));
    const d = runSync(process.execPath, ['tools/build-docs.js'], OEE_DIR);
    if (!d.ok) { fail(area, 'Generated docs rebuild', `build-docs exit ${d.status}`); reportOutput(d); }
    else {
      const changed = generated.filter((f) => sha256(path.join(OEE_DIR, f)) !== before[f]);
      if (changed.length === 0) pass(area, 'Generated docs match source', 'OEE_LADDER.md, ladder.html, IO_List.csv, OEE_Data_Tags.csv');
      else fail(area, 'Generated docs match source', `stale files were rebuilt: ${changed.join(', ')} — commit the refreshed files`);
    }
  } catch (err) {
    fail(area, 'Generated docs rebuild', err.message);
  }

  // 3. HTTP smoke test
  let child = null;
  const base = OEE_URL || `http://127.0.0.1:${await getFreePort()}`;
  try {
    if (!OEE_URL) {
      child = startServer(OEE_DIR, Number(new URL(base).port));
      await waitForHealth(base);
    }
    const health = await jsonOf(`${base}/api/health`);
    if (health.res.status === 200 && health.body && health.body.ok === true && health.body.tickMs === 50) {
      pass(area, 'Health endpoint', `ok=true, tickMs=${health.body.tickMs}, uptime=${health.body.uptimeSec}s`);
    } else {
      fail(area, 'Health endpoint', `HTTP ${health.res.status}; expected ok=true and tickMs=50`);
    }
    const state = await jsonOf(`${base}/api/state`);
    const s = state.body;
    if (state.res.status === 200 && s && s.db && typeof s.db.oeePct === 'number' && Array.isArray(s.events) && s.inputs && s.meta) {
      pass(area, 'State API', `oeePct=${Number(s.db.oeePct).toFixed(2)}, events=${s.events.length}, autoCycle=${s.autoCycle}`);
    } else {
      fail(area, 'State API', `HTTP ${state.res.status}; missing db.oeePct / events / inputs / meta`);
    }
    const problems = [];
    const p1 = await checkPage(base, '/', 'OEE Monitor'); if (p1) problems.push(`/ -> ${p1}`);
    const p2 = await checkPage(base, '/ladder.html', 'OEE'); if (p2) problems.push(`/ladder.html -> ${p2}`);
    const p3 = await checkPage(base, '/docs/OEE_LADDER.md', 'OEE'); if (p3) problems.push(`/docs/OEE_LADDER.md -> ${p3}`);
    const p4 = await checkPage(base, '/styles.css', null); if (p4) problems.push(`/styles.css -> ${p4}`);
    if (problems.length === 0) pass(area, 'Pages and assets', '/, /ladder.html, /docs/OEE_LADDER.md, /styles.css return 200');
    else fail(area, 'Pages and assets', problems.join('; '));
  } catch (err) {
    fail(area, 'HTTP smoke test', err.message);
    if (child) console.error(short(child.getOutput()).split('\n').map((l) => `       server: ${l}`).join('\n'));
  } finally {
    await stopServer(child);
  }
}

// ===========================================================================
// IMM checks
// ===========================================================================
async function checkImm() {
  const area = 'IMM-01';
  if (!fs.existsSync(IMM_DIR)) { fail(area, 'Project folder', 'injection-molding-iot/ not found'); return; }

  // 1. Syntax
  const files = ['server.js', 'src/tags.js', 'src/plcClient.js', 'src/simulator.js', 'src/poller.js', 'src/settings.js', 'public/app.js', 'plc/build-dvp.js'];
  const syntaxProblems = [];
  for (const f of files) {
    const r = runSync(process.execPath, ['--check', f], IMM_DIR);
    if (!r.ok) syntaxProblems.push(`${f}: ${short(r.stderr || r.stdout, 200).split('\n')[0]}`);
  }
  if (syntaxProblems.length === 0) pass(area, 'JavaScript syntax', `${files.length} files parse cleanly`);
  else fail(area, 'JavaScript syntax', syntaxProblems.join('; '));

  // 1b. Automated tests (20-rung X0-only codec, final .dvp parity, Modbus framing/TCP client, simulator, poller, settings)
  const immTest = runSync(process.execPath, ['--test', 'test/codec.test.js', 'test/modbus.test.js', 'test/simulator.test.js', 'test/poller.test.js', 'test/settings.test.js'], IMM_DIR, { timeout: 120000 });
  const immPass = immTest.stdout.match(/pass\s+(\d+)/);
  const immFail = immTest.stdout.match(/fail\s+(\d+)/);
  if (immTest.ok) pass(area, 'Automated tests', `${immPass ? immPass[1] : '?'} pass, ${immFail ? immFail[1] : '0'} fail`);
  else { fail(area, 'Automated tests', `exit ${immTest.status}`); reportOutput(immTest); }

  // 2. Dependency audit (gate: high/critical)
  if (SKIP_AUDIT) skip(area, 'Dependency audit', '--skip-audit requested');
  else {
    const a = runSync(NPM, ['audit', '--omit=dev', '--json'], IMM_DIR, { timeout: 120000 });
    let parsed = null;
    try { parsed = JSON.parse(a.stdout.slice(Math.max(0, a.stdout.indexOf('{')))); } catch (_) { /* ignore */ }
    const v = parsed && parsed.metadata && parsed.metadata.vulnerabilities;
    if (v) {
      const highCritical = (v.high || 0) + (v.critical || 0);
      const detail = `critical=${v.critical || 0}, high=${v.high || 0}, moderate=${v.moderate || 0}, low=${v.low || 0}, info=${v.info || 0}`;
      if (highCritical === 0) pass(area, 'Dependency audit (gate: high/critical)', detail);
      else fail(area, 'Dependency audit (gate: high/critical)', detail);
    } else {
      fail(area, 'Dependency audit', `could not read npm audit JSON (exit ${a.status}); use --skip-audit if offline`);
      reportOutput(a);
    }
  }

  // 3. HTTP + WebSocket smoke test
  let child = null;
  const live = Boolean(IMM_URL);
  const settingsFile = path.join(IMM_DIR, 'data', 'settings.json');
  if (!live && fs.existsSync(settingsFile)) {
    skip(area, 'HTTP/WebSocket smoke test', 'data/settings.json exists — not starting a second server (use IMM_URL to check the running instance)');
    return;
  }
  const port = live ? Number(new URL(IMM_URL).port || 80) : await getFreePort();
  const base = live ? IMM_URL : `http://127.0.0.1:${port}`;
  const wsBase = base.replace(/^http/i, 'ws');
  try {
    if (!live) {
      child = startServer(IMM_DIR, port, { PLC_MODE: 'sim', PLC_TRANSPORT: 'serial', PLC_SERIAL_PORT: 'COM3', PLC_BAUD: '9600', PLC_DATA_BITS: '8', PLC_PARITY: 'none', PLC_STOP_BITS: '1', PLC_SLAVE_ID: '1', POLL_MS: '200' });
      await waitForHealth(base);
    }

    const health = await jsonOf(`${base}/api/health`);
    const h = health.body;
    const healthOk = health.res.status === 200 && h && h.ok === true && h.connected === true;
    if (healthOk) pass(area, 'Health endpoint', `ok=true, connected=true, mode=${h.mode}, transport=${h.transport}, pollMs=${h.pollMs}, uptime=${h.uptimeSec}s`);
    else fail(area, 'Health endpoint', `HTTP ${health.res.status}; expected ok=true and connected=true (got mode=${h && h.mode}, error=${h && h.error ? 'yes' : 'no'})`);
    if (live) info(`IMM live mode: ${base} (mode=${h && h.mode})`);

    const tags = await jsonOf(`${base}/api/tags`);
    const tb = tags.body;
    const stateCount = tb && tb.states ? Object.keys(tb.states).length : -1;
    if (tags.res.status === 200 && tb && tb.plc === 'Delta DVP-10SX' && Array.isArray(tb.tags) && tb.tags.length === 12 && Array.isArray(tb.alarms) && tb.alarms.length === 2 && stateCount === 3) {
      pass(area, 'Tag map API', 'Delta DVP-10SX · X0 only · 12 tags, 2 alarms, 3 states');
    } else {
      fail(area, 'Tag map API', `HTTP ${tags.res.status}; expected Delta DVP-10SX / 12 tags / 2 alarms / 3 states (got ${tb && tb.plc} / ${tb && tb.tags && tb.tags.length} / ${tb && tb.alarms && tb.alarms.length} / ${stateCount})`);
    }

    const snap = await jsonOf(`${base}/api/snapshot`);
    const sb = snap.body;
    if (snap.res.status === 200 && sb && sb.values && sb.kpis && typeof sb.connected === 'boolean') {
      const bad = Array.isArray(sb.badTags) ? sb.badTags.length : 0;
      const partsOk = typeof sb.values.totalParts === 'number' && typeof sb.values.alarmWord === 'number' && typeof sb.values.liveCycleTime === 'number';
      if (sb.connected && bad === 0 && partsOk) pass(area, 'Snapshot API', `connected=true, values=${Object.keys(sb.values).length}, badTags=0, totalParts=${sb.values.totalParts}, lastCycleTime=${sb.values.lastCycleTime}, alarmWord=${sb.values.alarmWord}`);
      else if (sb.connected && bad > 0) fail(area, 'Snapshot API', `connected=true but ${bad} bad tag(s): ${(sb.badTags || []).join(', ')}`);
      else if (sb.connected) fail(area, 'Snapshot API', 'snapshot missing totalParts/alarmWord');
      else fail(area, 'Snapshot API', `snapshot not connected (${sb.error || 'no error text'})`);
    } else {
      fail(area, 'Snapshot API', `HTTP ${snap.res.status}; missing values/kpis/connected`);
    }

    await sleep(450);
    const hist = await jsonOf(`${base}/api/history`);
    const hb = hist.body;
    if (hist.res.status === 200 && hb && Array.isArray(hb.fields) && hb.fields.length > 0 && Array.isArray(hb.history) && hb.history.length > 0) {
      pass(area, 'History API', `${hb.history.length} sample(s), ${hb.fields.length} fields`);
    } else {
      fail(area, 'History API', `HTTP ${hist.res.status}; expected non-empty history`);
    }

    const pageProblems = [];
    const p1 = await checkPage(base, '/', 'IMM-01'); if (p1) pageProblems.push(`/ -> ${p1}`);
    const p2 = await checkPage(base, '/ladder.html', 'Delta DVP-10SX'); if (p2) pageProblems.push(`/ladder.html -> ${p2}`);
    const p3 = await checkPage(base, '/app.js', null); if (p3) pageProblems.push(`/app.js -> ${p3}`);
    const p4 = await checkPage(base, '/styles.css', null); if (p4) pageProblems.push(`/styles.css -> ${p4}`);
    const p5 = await checkPage(base, '/plc/IMM-01_DVP10SX.il', 'LD M1002'); if (p5) pageProblems.push(`/plc/IMM-01_DVP10SX.il -> ${p5}`);
    try {
      const dvp = await fetch(`${base}/plc/IMM-01_DVP10SX.dvp`);
      if (dvp.status !== 200) pageProblems.push(`/plc/IMM-01_DVP10SX.dvp -> HTTP ${dvp.status}`);
    } catch (err) { pageProblems.push(`/plc/IMM-01_DVP10SX.dvp -> ${err.message}`); }
    const unknown = await jsonOf(`${base}/api/does-not-exist`);
    if (unknown.res.status !== 404 || !unknown.body || typeof unknown.body.error !== 'string') pageProblems.push(`unknown /api route -> HTTP ${unknown.res.status} (expected 404 JSON)`);
    if (pageProblems.length === 0) pass(area, 'Pages, assets, PLC downloads and 404 JSON', '/, /ladder.html, /app.js, /styles.css, /plc/*.dvp, /plc/*.il, unknown API route');
    else fail(area, 'Pages, assets, PLC downloads and 404 JSON', pageProblems.join('; '));

    // WebSocket init handshake
    if (typeof WebSocket === 'undefined') {
      skip(area, 'WebSocket init handshake', 'global WebSocket not available in this Node.js runtime');
    } else {
      const wsResult = await new Promise((resolve) => {
        let settled = false;
        let ws;
        const finish = (ok, detail) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          try { ws && ws.close(); } catch (_) { /* ignore */ }
          resolve({ ok, detail });
        };
        const timer = setTimeout(() => finish(false, 'no init message within 6 s'), 6000);
        try {
          ws = new WebSocket(`${wsBase}/ws`);
          ws.addEventListener('message', (ev) => {
            let msg;
            try { msg = JSON.parse(String(ev.data)); } catch (_) { return; }
            if (msg && msg.type === 'init') {
              const ok = Boolean(msg.meta && msg.snapshot && Array.isArray(msg.history) && msg.meta.machineName);
              finish(ok, ok ? `init received (machineName=${msg.meta.machineName}, tags=${(msg.meta.tags || []).length})` : 'init message missing meta/snapshot/history');
            }
          });
          ws.addEventListener('error', () => finish(false, 'WebSocket connection error'));
        } catch (err) {
          finish(false, err.message);
        }
      });
      if (wsResult.ok) pass(area, 'WebSocket init handshake', wsResult.detail);
      else fail(area, 'WebSocket init handshake', wsResult.detail);
    }
  } catch (err) {
    fail(area, 'HTTP/WebSocket smoke test', err.message);
    if (child) console.error(short(child.getOutput()).split('\n').map((l) => `       server: ${l}`).join('\n'));
  } finally {
    await stopServer(child);
  }
}

// ===========================================================================
// Maintenance Analytics Dashboard checks
// ===========================================================================
async function checkDash() {
  const area = 'Dashboard';
  if (!fs.existsSync(DASH_DIR)) { fail(area, 'Project folder', 'maintenance-dashboard/ not found'); return; }

  // 1. Syntax (server, modules and browser app)
  const files = ['server.js', 'src/plan.js', 'src/calendar.js', 'src/store.js', 'src/overview.js', 'public/app.js'];
  const syntaxProblems = [];
  for (const f of files) {
    const r = runSync(process.execPath, ['--check', f], DASH_DIR);
    if (!r.ok) syntaxProblems.push(`${f}: ${short(r.stderr || r.stdout, 200).split('\n')[0]}`);
  }
  if (syntaxProblems.length === 0) pass(area, 'JavaScript syntax', `${files.length} files parse cleanly`);
  else fail(area, 'JavaScript syntax', syntaxProblems.join('; '));

  // 2. Automated tests (Node built-in test runner, zero npm dependencies)
  const t = runSync(process.execPath, ['--test', 'test/plan.test.js', 'test/calendar.test.js', 'test/store.test.js', 'test/server.test.js'], DASH_DIR);
  const passMatch = t.stdout.match(/pass\s+(\d+)/);
  const failMatch = t.stdout.match(/fail\s+(\d+)/);
  if (t.ok) pass(area, 'Automated tests', `${passMatch ? passMatch[1] : '?'} pass, ${failMatch ? failMatch[1] : '0'} fail`);
  else { fail(area, 'Automated tests', `exit ${t.status}`); reportOutput(t); }

  // 3. HTTP smoke test (isolated temporary state unless a live DASH_URL is given)
  let child = null;
  let tmpDir = null;
  const live = Boolean(DASH_URL);
  const base = live ? DASH_URL : `http://127.0.0.1:${await getFreePort()}`;
  try {
    if (!live) {
      tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mad-smoke-'));
      child = startServer(DASH_DIR, Number(new URL(base).port), { DASHBOARD_DATA_DIR: tmpDir });
      await waitForHealth(base);
    }

    const health = await jsonOf(`${base}/api/health`);
    const h = health.body;
    if (health.res.status === 200 && h && h.ok === true && h.app === 'maintenance-dashboard' && h.tasks === 29 && h.windowsPerYear === 71) {
      pass(area, 'Health endpoint', `ok=true, planYear=${h.planYear}, tasks=${h.tasks}, windows=${h.windowsPerYear}, uptime=${h.uptimeSec}s`);
    } else {
      fail(area, 'Health endpoint', `HTTP ${health.res.status}; expected ok=true, app=maintenance-dashboard, tasks=29, windowsPerYear=71`);
    }
    if (live) info(`Dashboard live mode: ${base} (read-only smoke; state write test skipped)`);

    const planRes = await jsonOf(`${base}/api/plan`);
    const p = planRes.body && planRes.body.plan;
    if (planRes.res.status === 200 && p && p.tasks.length === 29 && p.quickChecks.length === 6 && p.cadenceSummary.length === 6 && p.risks.length === 12) {
      pass(area, 'Plan API', '29 tasks, 6 quick checks, 6 cadences, 12 risks');
    } else {
      fail(area, 'Plan API', `HTTP ${planRes.res.status}; missing tasks/quickChecks/cadenceSummary/risks`);
    }

    const calRes = await jsonOf(`${base}/api/calendar?year=2027`);
    if (calRes.res.status === 200 && calRes.body && calRes.body.count === 71) pass(area, 'Calendar API', '71 windows in 2027');
    else fail(area, 'Calendar API', `HTTP ${calRes.res.status}; expected 71 windows for 2027 (got ${calRes.body && calRes.body.count})`);

    const pageProblems = [];
    const pages = [
      ['/', 'Maintenance Analytics Dashboard'],
      ['/maintenance/daily', 'Daily Maintenance'],
      ['/checking/daily', 'Daily Checking'],
      ['/maintenance/preventive', 'Preventive Maintenance'],
      ['/dashboard/overall', 'Overall Dashboard'],
      ['/styles.css', null],
      ['/app.js', null],
    ];
    for (const [pathname, needle] of pages) {
      const problem = await checkPage(base, pathname, needle);
      if (problem) pageProblems.push(`${pathname} -> ${problem}`);
    }
    const unknown = await jsonOf(`${base}/api/does-not-exist`);
    if (unknown.res.status !== 404 || !unknown.body || typeof unknown.body.error !== 'string') pageProblems.push(`unknown /api route -> HTTP ${unknown.res.status} (expected 404 JSON)`);
    if (pageProblems.length === 0) pass(area, 'Pages, assets and 404 JSON', '/ + 4 module routes, /styles.css, /app.js, unknown API route');
    else fail(area, 'Pages, assets and 404 JSON', pageProblems.join('; '));

    if (live) {
      skip(area, 'State round-trip', 'live DASH_URL — read-only smoke only');
    } else {
      const day = '2027-01-05';
      const jsonHeaders = { 'Content-Type': 'application/json' };
      const chk = await fetchWithTimeout(`${base}/api/checks`, { method: 'POST', headers: jsonHeaders, body: JSON.stringify({ date: day, itemId: 'QC-01', done: true, by: 'smoke' }) });
      const chkBody = await chk.json().catch(() => null);
      const logRes = await fetchWithTimeout(`${base}/api/log`, { method: 'POST', headers: jsonHeaders, body: JSON.stringify({ date: day, taskId: 'PM-D-01', result: 'Pass', performedBy: 'smoke', minutes: 5 }) });
      const logBody = await logRes.json().catch(() => null);
      const dayRes = await jsonOf(`${base}/api/day?date=${day}`);
      const overview = await jsonOf(`${base}/api/overview?date=${day}`);
      const badRes = await fetchWithTimeout(`${base}/api/checks`, { method: 'POST', headers: jsonHeaders, body: JSON.stringify({ date: day, itemId: 'QC-99', done: true }) });
      const entryId = logBody && logBody.entry && logBody.entry.id;
      const delRes = entryId ? await fetchWithTimeout(`${base}/api/log/${encodeURIComponent(entryId)}`, { method: 'DELETE' }) : null;
      const delBody = delRes ? await delRes.json().catch(() => null) : null;
      const ok =
        chk.status === 200 && chkBody && chkBody.day && chkBody.day.done === 1 &&
        (logRes.status === 201 || logRes.status === 200) && logBody && logBody.day && logBody.day.daily && logBody.day.daily.done === 1 &&
        dayRes.res.status === 200 && dayRes.body && dayRes.body.daily.done === 1 && dayRes.body.checks.done === 1 &&
        overview.res.status === 200 && overview.body && overview.body.today === day && overview.body.calendar && overview.body.calendar.total === 71 &&
        badRes.status === 400 && delRes && delRes.status === 200 && delBody && delBody.ok === true && delBody.day && delBody.day.daily.done === 0;
      if (ok) pass(area, 'State round-trip', 'check toggle, log Pass, day + overview read, invalid payload 400, undo');
      else fail(area, 'State round-trip', `unexpected responses (checks=${chk.status}, log=${logRes.status}, day=${dayRes.res.status}, overview=${overview.res.status}, invalid=${badRes.status}, delete=${delRes && delRes.status})`);
    }
  } catch (err) {
    fail(area, 'HTTP smoke test', err.message);
    if (child) console.error(short(child.getOutput()).split('\n').map((l) => `       server: ${l}`).join('\n'));
  } finally {
    await stopServer(child);
    if (tmpDir) {
      try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) { /* ignore */ }
    }
  }
}

// ===========================================================================
// Pack hygiene (repo-level, run with --app all)
// ===========================================================================
function walkFiles(dir, out = []) {
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (_) { return out; }
  for (const ent of entries) {
    if (['.git', 'node_modules', 'backups', 'logs', '.playwright-mcp', 'coverage'].includes(ent.name)) continue;
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) walkFiles(full, out);
    else if (ent.isFile()) out.push(full);
  }
  return out;
}
function checkHygiene() {
  const area = 'Hygiene';
  const forbiddenTracked = /(^|\/)node_modules\/|(^|\/)\.env$|(^|\/)data\/settings\.json$|(^|\/)maintenance-dashboard\/data\/|\.log$|(^|\/)backups\//;
  let tracked = null;
  if (fs.existsSync(path.join(ROOT, '.git'))) {
    const g = runSync('git', ['-C', ROOT, 'ls-files'], ROOT, { timeout: 30000 });
    if (g.ok) tracked = g.stdout.split(/\r?\n/).filter(Boolean);
  }
  if (tracked) {
    const bad = tracked.filter((f) => forbiddenTracked.test(f.replace(/\\/g, '/')));
    if (bad.length === 0) pass(area, 'No runtime/secrets tracked in Git', `${tracked.length} tracked files checked`);
    else fail(area, 'No runtime/secrets tracked in Git', `remove from index: ${bad.join(', ')}`);
  } else {
    skip(area, 'Tracked-file hygiene', 'Git repository or git CLI not available here');
  }

  const allowedExt = new Set(['.js', '.mjs', '.cjs', '.json', '.md', '.html', '.css', '.yml', '.yaml', '.txt', '.csv', '.ics']);
  const skipNames = new Set(['package-lock.json']);
  const secretPatterns = [
    ['GitHub token', /gh[pousr]_[A-Za-z0-9]{20,}/],
    ['GitHub fine-grained PAT', /github_pat_[A-Za-z0-9_]{20,}/],
    ['AWS access key', /AKIA[0-9A-Z]{16}/],
    ['Private key block', /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/],
  ];
  const hits = [];
  for (const file of walkFiles(ROOT)) {
    const base = path.basename(file);
    if (skipNames.has(base) || (!allowedExt.has(path.extname(base).toLowerCase()) && base !== '.env.example')) continue;
    let st;
    try { st = fs.statSync(file); } catch (_) { continue; }
    if (st.size > 2 * 1024 * 1024) continue;
    let text;
    try { text = fs.readFileSync(file, 'utf8'); } catch (_) { continue; }
    for (const [label, re] of secretPatterns) {
      if (re.test(text)) hits.push(`${path.relative(ROOT, file)} (${label})`);
    }
  }
  if (hits.length === 0) pass(area, 'Secret-pattern scan', 'no token/key patterns found in text files');
  else fail(area, 'Secret-pattern scan', `possible secrets (rotate and remove before commit): ${hits.join('; ')}`);

  const required = [
    '.github/workflows/ci.yml', '.github/dependabot.yml', '.github/pull_request_template.md',
    'maintenance/MAINTENANCE_PLAN.md', 'maintenance/PREVENTIVE_SCHEDULE.csv', 'maintenance/BREAKDOWN_RUNBOOK.md',
    'maintenance-dashboard/server.js', 'maintenance-dashboard/src/plan.js', 'maintenance-dashboard/public/index.html',
  ];
  const missing = required.filter((f) => !fs.existsSync(path.join(ROOT, f)));
  if (missing.length === 0) pass(area, 'Maintenance pack files', `${required.length} core files present`);
  else fail(area, 'Maintenance pack files', `missing: ${missing.join(', ')}`);
}

// ===========================================================================
// main
// ===========================================================================
console.log(`\nPreventive maintenance check — ${new Date().toISOString()}`);
info(`Node ${process.version} on ${process.platform}; scope=${APP}${SKIP_AUDIT ? '; audit skipped' : ''}`);
if (APP === 'all' || APP === 'oee') await checkOee();
if (APP === 'all' || APP === 'imm') await checkImm();
if (APP === 'all' || APP === 'dash') await checkDash();
if (APP === 'all' || APP === 'pack') checkHygiene();

const counts = results.reduce((acc, r) => { acc[r.status] = (acc[r.status] || 0) + 1; return acc; }, {});
console.log(`\nSummary: ${counts.PASS || 0} passed, ${counts.FAIL || 0} failed, ${counts.SKIP || 0} skipped`);
if ((counts.FAIL || 0) > 0) {
  console.error('Result: FAIL — address the failed checks above before closing the maintenance task.');
  process.exit(1);
}
console.log('Result: PASS\n');
process.exit(0);
