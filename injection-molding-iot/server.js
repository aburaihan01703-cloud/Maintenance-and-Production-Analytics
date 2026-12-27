'use strict';

require('dotenv').config({ quiet: true });

const fs = require('fs');
const path = require('path');
const http = require('http');
const express = require('express');
const { WebSocketServer } = require('ws');

const { MACHINE, TAGS, ALARMS, STATES, HISTORY_FIELDS } = require('./src/tags');
const { Poller } = require('./src/poller');
const { validateSettings } = require('./src/settings');

const ROOT = __dirname;
const DATA_DIR = path.join(ROOT, 'data');
const SETTINGS_FILE = process.env.SETTINGS_FILE
  ? path.resolve(process.env.SETTINGS_FILE)
  : path.join(DATA_DIR, 'settings.json');
const PLC_DIR = path.join(ROOT, 'plc');

function intEnv(name, fallback) {
  const n = Number(process.env[name]);
  return Number.isInteger(n) ? n : fallback;
}

const DEFAULTS = {
  mode: String(process.env.PLC_MODE || 'sim').trim().toLowerCase() === 'plc' ? 'plc' : 'sim',
  transport: String(process.env.PLC_TRANSPORT || 'serial').trim().toLowerCase() === 'tcp' ? 'tcp' : 'serial',
  serialPort: process.env.PLC_SERIAL_PORT || 'COM3',
  baud: intEnv('PLC_BAUD', 9600),
  dataBits: intEnv('PLC_DATA_BITS', 8),
  parity: String(process.env.PLC_PARITY || 'none').trim().toLowerCase(),
  stopBits: intEnv('PLC_STOP_BITS', 1),
  slaveId: intEnv('PLC_SLAVE_ID', 1),
  host: process.env.PLC_HOST || '192.168.1.100',
  port: intEnv('PLC_PORT', 502),
  pollMs: intEnv('POLL_MS', 500),
};

function loadSettings() {
  if (fs.existsSync(SETTINGS_FILE)) {
    try {
      const saved = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8'));
      const check = validateSettings(saved);
      if (check.data) return { ...DEFAULTS, ...check.data };
    } catch (err) {
      console.warn('[settings] could not read data/settings.json:', err.message);
    }
  }
  const check = validateSettings(DEFAULTS);
  return check.data ? { ...DEFAULTS, ...check.data } : { ...DEFAULTS };
}

function saveSettings(settings) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(SETTINGS_FILE, JSON.stringify(settings, null, 2) + '\n', 'utf8');
}

function sourceText(s) {
  if (s.mode === 'sim') return 'Simulator (Delta DVP-10SX profile, Machine 01, X0 only, 01 pulse/part)';
  if (s.transport === 'tcp') return `Delta DVP-10SX via Modbus TCP gateway ${s.host}:${s.port} (slave ${s.slaveId})`;
  return `Delta DVP-10SX @ ${s.serialPort} ${s.baud} ${s.dataBits}${s.parity[0].toUpperCase()}${s.stopBits} (RTU, slave ${s.slaveId})`;
}

// ---------------------------------------------------------------------------
// App / poller
// ---------------------------------------------------------------------------

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '32kb' }));
app.use(express.static(path.join(ROOT, 'public')));

const poller = new Poller(loadSettings());

app.get('/api/health', (req, res) => {
  res.json({
    ok: true,
    mode: poller.settings.mode,
    transport: poller.settings.transport,
    connected: poller.connected,
    pollMs: poller.settings.pollMs,
    uptimeSec: Math.round(process.uptime()),
  });
});

app.get('/api/settings', (req, res) => {
  res.json({ settings: poller.settings });
});

app.post('/api/settings', (req, res) => {
  const result = validateSettings(req.body);
  if (result.error) {
    res.status(400).json({ error: result.error });
    return;
  }

  const next = { ...poller.settings, ...result.data };
  const changed = JSON.stringify(next) !== JSON.stringify(poller.settings);

  try {
    saveSettings(next);
  } catch (err) {
    console.warn('[settings] could not save data/settings.json:', err.message);
  }

  if (changed) {
    poller.updateSettings(next);
    console.log('[settings] applied:', JSON.stringify(next));
  }
  res.json({ settings: poller.settings, applied: changed });
});

app.get('/api/tags', (req, res) => {
  res.json({
    plc: MACHINE.plc,
    machine: MACHINE,
    block: MACHINE.block,
    tags: TAGS,
    alarms: ALARMS,
    states: STATES,
  });
});

app.get('/api/snapshot', (req, res) => {
  res.json(poller.getSnapshot() || { connected: false, values: {} });
});

app.get('/api/history', (req, res) => {
  res.json({ fields: HISTORY_FIELDS, history: poller.getHistory() });
});

app.get('/plc/IMM-01_DVP10SX.dvp', (req, res) => {
  res.download(path.join(PLC_DIR, 'IMM-01_DVP10SX.dvp'), 'IMM-01_DVP10SX.dvp');
});

app.get('/plc/IMM-01_DVP10SX.il', (req, res) => {
  res.type('text/plain; charset=utf-8').sendFile(path.join(PLC_DIR, 'IMM-01_DVP10SX.il'));
});

app.use('/api', (req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err && (err.type === 'entity.parse.failed' || err instanceof SyntaxError)) {
    res.status(400).json({ error: 'Invalid JSON body' });
    return;
  }
  console.error('[server] unexpected error:', err);
  res.status(500).json({ error: 'Internal server error' });
});

// ---------------------------------------------------------------------------
// HTTP + WebSocket
// ---------------------------------------------------------------------------

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

function initPayload() {
  return {
    type: 'init',
    snapshot: poller.getSnapshot(),
    history: poller.getHistory(),
    meta: {
      machineName: MACHINE.name,
      plcType: MACHINE.plc,
      blockName: `${MACHINE.block} · Modbus RTU`,
      pulsePolicy: MACHINE.pulsePolicy,
      wiring: MACHINE.wiring,
      tags: TAGS,
      alarms: ALARMS,
      states: STATES,
      historyFields: HISTORY_FIELDS,
    },
  };
}

wss.on('connection', (ws) => {
  ws.isAlive = true;
  ws.on('pong', () => {
    ws.isAlive = true;
  });
  ws.on('error', () => {});
  ws.on('message', (raw) => {
    try {
      const msg = JSON.parse(raw.toString());
      if (msg && msg.type === 'ping') ws.send(JSON.stringify({ type: 'pong', ts: Date.now() }));
    } catch (_) {
      /* ignore malformed client messages */
    }
  });

  try {
    ws.send(JSON.stringify(initPayload()));
  } catch (_) {
    /* ignore */
  }
});

const heartbeat = setInterval(() => {
  for (const ws of wss.clients) {
    if (ws.isAlive === false) {
      ws.terminate();
      continue;
    }
    ws.isAlive = false;
    try {
      ws.ping();
    } catch (_) {
      /* ignore */
    }
  }
}, 30000);

poller.on('snapshot', (snapshot) => {
  if (wss.clients.size === 0) return;
  let msg;
  try {
    msg = JSON.stringify(snapshot);
  } catch (_) {
    return;
  }
  for (const ws of wss.clients) {
    if (ws.readyState === 1) {
      try {
        ws.send(msg);
      } catch (_) {
        /* ignore */
      }
    }
  }
});

const PORT = intEnv('PORT', 3000);
const HOST = process.env.HOST || '127.0.0.1';

poller.start();

server.listen(PORT, HOST, () => {
  const s = poller.settings;
  console.log('');
  console.log('  IMM-01 Injection Molding IoT Dashboard — Delta DVP-10SX (X0 only)');
  console.log(`  Local URL : http://localhost:${PORT}`);
  if (HOST === '0.0.0.0') console.log(`  LAN URL   : http://<this-pc-ip>:${PORT}`);
  console.log(`  Source    : ${sourceText(s)}`);
  console.log(`  Poll rate : ${s.pollMs} ms  |  ${TAGS.length} signals  |  read-only`);
  console.log('');
});

let shuttingDown = false;
async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`\n[server] ${signal} received, shutting down...`);
  clearInterval(heartbeat);
  for (const ws of wss.clients) {
    try {
      ws.close();
    } catch (_) {
      /* ignore */
    }
  }
  wss.close();
  try {
    await poller.stop();
  } catch (_) {
    /* ignore */
  }
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 3000).unref();
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
