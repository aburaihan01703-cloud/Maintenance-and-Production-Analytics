#!/usr/bin/env node
'use strict';

/**
 * End-to-end simulator smoke test for the IMM-01…IMM-15 fleet (no extra dependencies).
 * Starts server.js on a free localhost port with an isolated settings file,
 * checks the API, pages, PLC downloads and WebSocket init, then stops it.
 */

const { spawn } = require('child_process');
const net = require('net');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..');

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const port = srv.address().port;
      srv.close(() => resolve(port));
    });
  });
}

async function waitHealth(base, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  let lastError = 'no response';
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${base}/api/health`);
      if (res.ok) return;
      lastError = `HTTP ${res.status}`;
    } catch (err) {
      lastError = err.message;
    }
    await sleep(150);
  }
  throw new Error(`server did not become healthy (${lastError})`);
}

async function main() {
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const settingsFile = path.join(os.tmpdir(), `imm01-smoke-${process.pid}-${Date.now()}.json`);
  const child = spawn(process.execPath, ['server.js'], {
    cwd: ROOT,
    env: {
      ...process.env,
      PORT: String(port),
      HOST: '127.0.0.1',
      PLC_MODE: 'sim',
      SETTINGS_FILE: settingsFile,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let serverOutput = '';
  child.stdout.on('data', (d) => {
    serverOutput += d.toString();
  });
  child.stderr.on('data', (d) => {
    serverOutput += d.toString();
  });

  const checks = [];
  const check = (name, condition, detail = '') => {
    if (!condition) throw new Error(`${name}${detail ? `: ${detail}` : ''}`);
    checks.push(name);
  };

  let exitCode = 0;
  try {
    await waitHealth(base, 15000);

    const health = await (await fetch(`${base}/api/health`)).json();
    check(
      'health',
      health.ok === true && health.mode === 'sim' && health.connected === true && health.machines === 15 && health.online === 15
    );

    const tagsRes = await fetch(`${base}/api/tags`);
    const tags = await tagsRes.json();
    check(
      'tags',
      tagsRes.status === 200 &&
        tags.plc === 'Delta DVP-10SX' &&
        Array.isArray(tags.tags) &&
        tags.tags.length === 12 &&
        Array.isArray(tags.alarms) &&
        tags.alarms.length === 2 &&
        tags.states &&
        Object.keys(tags.states).length === 3 &&
        tags.machineCount === 15 &&
        Array.isArray(tags.machines) &&
        tags.machines.length === 15
    );

    const fleet = await (await fetch(`${base}/api/snapshot`)).json();
    const m1 = fleet.machines && fleet.machines[0];
    check(
      'fleet snapshot',
      fleet.type === 'fleet' &&
        fleet.connected === true &&
        Array.isArray(fleet.machines) &&
        fleet.machines.length === 15 &&
        fleet.summary &&
        fleet.summary.online === 15 &&
        fleet.summary.total === 15 &&
        m1.name === 'IMM-01' &&
        m1.connected === true &&
        typeof m1.values.totalParts === 'number' &&
        typeof m1.values.lastCycleTime === 'number' &&
        typeof m1.values.liveCycleTime === 'number'
    );

    const single = await (await fetch(`${base}/api/snapshot?machine=7`)).json();
    check('single machine snapshot', single.id === 7 && single.name === 'IMM-07' && single.connected === true);

    const machinesRes = await (await fetch(`${base}/api/machines`)).json();
    check('machines list', Array.isArray(machinesRes.machines) && machinesRes.machines.length === 15);

    await sleep(700);
    const history = await (await fetch(`${base}/api/history?machine=2`)).json();
    check(
      'history',
      history.machine === 2 && Array.isArray(history.fields) && history.fields.length === 6 && history.history.length > 0
    );

    const badHistory = await fetch(`${base}/api/history?machine=99`);
    check('history 404', badHistory.status === 404);

    for (const page of ['/', '/ladder.html', '/app.js', '/styles.css']) {
      const res = await fetch(`${base}${page}`);
      check(`page ${page}`, res.status === 200);
    }

    const dvpRes = await fetch(`${base}/plc/IMM-01_DVP10SX.dvp`);
    const dvpLen = (await dvpRes.arrayBuffer()).byteLength;
    check('download .dvp', dvpRes.status === 200 && dvpLen > 200000);

    const ilRes = await fetch(`${base}/plc/IMM-01_DVP10SX.il`);
    const ilText = await ilRes.text();
    check('download .il', ilRes.status === 200 && ilText.includes('LD M1002') && ilText.includes('LDP X0'));

    const variantRes = await fetch(`${base}/plc/machines/IMM-07_DVP10SX.dvp`);
    const variantLen = (await variantRes.arrayBuffer()).byteLength;
    check('download machine 07 .dvp', variantRes.status === 200 && variantLen === dvpLen);

    const variantIl = await (await fetch(`${base}/plc/machines/IMM-07_DVP10SX.il`)).text();
    check('download machine 07 .il', variantIl.includes('MOV K7 D1121') && variantIl.includes('MOV K7 D2000'));

    const manifest = await (await fetch(`${base}/api/plc-programs`)).json();
    check('plc programs manifest', Array.isArray(manifest.machines) && manifest.machines.length === 15);

    const traveral = await fetch(`${base}/plc/machines/..%2F..%2Fserver.js`);
    check('plc path guard', traveral.status === 404);

    const notFound = await fetch(`${base}/api/does-not-exist`);
    const notFoundJson = await notFound.json().catch(() => ({}));
    check('404 JSON', notFound.status === 404 && typeof notFoundJson.error === 'string');

    if (typeof WebSocket !== 'undefined') {
      await new Promise((resolve, reject) => {
        const ws = new WebSocket(`${base.replace(/^http/, 'ws')}/ws`);
        let settled = false;
        const finish = (err) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          try {
            ws.close();
          } catch (_) {
            /* ignore */
          }
          if (err) reject(err);
          else resolve();
        };
        const timer = setTimeout(() => finish(new Error('WebSocket init timeout')), 5000);
        ws.addEventListener('message', (ev) => {
          try {
            const msg = JSON.parse(String(ev.data));
            if (msg.type !== 'init') return;
            const ok =
              msg.meta &&
              msg.meta.machineCount === 15 &&
              Array.isArray(msg.meta.machines) &&
              msg.meta.machines.length === 15 &&
              Array.isArray(msg.meta.tags) &&
              msg.meta.tags.length === 12 &&
              msg.snapshot &&
              msg.snapshot.type === 'fleet' &&
              Array.isArray(msg.snapshot.machines) &&
              msg.snapshot.machines.length === 15 &&
              Array.isArray(msg.history);
            finish(ok ? null : new Error('unexpected WebSocket init payload'));
          } catch (err) {
            finish(err);
          }
        });
        ws.addEventListener('error', () => finish(new Error('WebSocket connection error')));
      });
      check('WebSocket init', true);
    }

    console.log(`Smoke test passed (${checks.length} checks): ${checks.join(', ')}`);
  } catch (err) {
    exitCode = 1;
    console.error('Smoke test failed:', err.message);
    const tail = serverOutput.trim().split(/\r?\n/).slice(-10).join('\n');
    if (tail) console.error(tail);
  } finally {
    try {
      child.kill();
    } catch (_) {
      /* ignore */
    }
    try {
      fs.rmSync(settingsFile, { force: true });
    } catch (_) {
      /* ignore */
    }
    setTimeout(() => process.exit(exitCode), 300);
  }
}

main().catch((err) => {
  console.error('Smoke test error:', err.message);
  process.exit(1);
});
