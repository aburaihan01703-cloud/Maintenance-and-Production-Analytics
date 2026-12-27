'use strict';

/**
 * Zero-dependency web server for the S7-1200 OEE simulator / live HMI.
 *
 *   GET  /                        Live OEE monitor
 *   GET  /ladder.html             Ladder book (50 networks)
 *   GET  /api/health              Health check
 *   GET  /api/state               Full simulator state + events
 *   POST /api/input               { key, value }   level inputs (EStop_OK, FaultActive, …)
 *   POST /api/pulse               { key }          StartPB, StopPB, ShiftStartPB, ShiftEndPB,
 *                                                  ResetPB, CycleGood, CycleReject
 *   POST /api/sim/auto-cycle      { enabled }
 *   POST /api/sim/fresh-shift     end + clear + restart a fresh demo shift
 *
 * Run: npm start  (or: node sim/server.js)
 */

const fs = require('fs');
const path = require('path');
const http = require('http');
const { URL } = require('url');
const { OeeRuntime, httpError } = require('./runtime');

const ROOT = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT, 'public');
const DOCS_DIR = path.join(ROOT, 'docs');
const TICK_MS = 50;
const MAX_BODY = 16 * 1024;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.ico': 'image/x-icon',
};

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(body);
}

function sendFile(res, filePath) {
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream',
      'Content-Length': data.length,
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(data);
  });
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(httpError(413, 'Request body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!chunks.length) {
        resolve({});
        return;
      }
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          reject(httpError(400, 'JSON body must be an object'));
          return;
        }
        resolve(parsed);
      } catch (_) {
        reject(httpError(400, 'Invalid JSON body'));
      }
    });
    req.on('error', (err) => reject(err));
  });
}

function createApp(runtime = new OeeRuntime()) {
  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      const pathname = url.pathname;
      const method = req.method || 'GET';

      // ----------------------------- static pages -----------------------------
      if (method === 'GET') {
        if (pathname === '/' || pathname === '/index.html') return sendFile(res, path.join(PUBLIC_DIR, 'index.html'));
        if (pathname === '/styles.css') return sendFile(res, path.join(PUBLIC_DIR, 'styles.css'));
        if (pathname === '/app.js') return sendFile(res, path.join(PUBLIC_DIR, 'app.js'));
        if (pathname === '/ladder.html') return sendFile(res, path.join(DOCS_DIR, 'ladder.html'));
        if (pathname === '/docs/OEE_LADDER.md') return sendFile(res, path.join(DOCS_DIR, 'OEE_LADDER.md'));
        if (pathname === '/favicon.ico') {
          res.writeHead(204);
          res.end();
          return;
        }
      }

      // ------------------------------- API ------------------------------------
      if (pathname === '/api/health' && method === 'GET') {
        return sendJson(res, 200, {
          ok: true,
          mode: 'simulator',
          plcModel: 'S7-1200 OEE ladder model (50 networks)',
          tickMs: TICK_MS,
          uptimeSec: Math.round(process.uptime()),
        });
      }
      if (pathname === '/api/state' && method === 'GET') {
        return sendJson(res, 200, runtime.getState());
      }
      if (pathname === '/api/input' && method === 'POST') {
        const body = await readJsonBody(req);
        const state = runtime.setInput(body.key, body.value);
        return sendJson(res, 200, state);
      }
      if (pathname === '/api/pulse' && method === 'POST') {
        const body = await readJsonBody(req);
        const state = runtime.pulse(body.key);
        return sendJson(res, 200, state);
      }
      if (pathname === '/api/sim/auto-cycle' && method === 'POST') {
        const body = await readJsonBody(req);
        const state = runtime.setAutoCycle(body.enabled);
        return sendJson(res, 200, state);
      }
      if (pathname === '/api/sim/fresh-shift' && method === 'POST') {
        const state = runtime.freshShift();
        return sendJson(res, 200, state);
      }

      if (pathname.startsWith('/api/')) {
        return sendJson(res, 404, { error: 'Not found' });
      }
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
    } catch (err) {
      const status = err && Number.isInteger(err.statusCode) ? err.statusCode : 500;
      if (status >= 500) console.error('[server] request error:', err);
      sendJson(res, status, { error: status >= 500 ? 'Internal server error' : err.message });
    }
  });
  return server;
}

function start() {
  const PORT = Number(process.env.PORT) || 3100;
  const HOST = process.env.HOST || '127.0.0.1';
  const runtime = new OeeRuntime();
  const server = createApp(runtime);
  const timer = setInterval(() => {
    try {
      runtime.tick();
    } catch (err) {
      console.error('[sim] tick error:', err);
    }
  }, TICK_MS);
  // Do not keep the process alive solely because of the simulator loop on shutdown.
  timer.unref?.();

  server.on('error', (err) => {
    if (err && err.code === 'EADDRINUSE') {
      console.error(`Port ${PORT} is already in use. Set PORT=3101 and try again.`);
    } else {
      console.error('[server] listen error:', err);
    }
    process.exit(1);
  });

  server.listen(PORT, HOST, () => {
    console.log('');
    console.log('  S7-1200 Machine OEE — Simulator / Live HMI');
    console.log(`  OEE monitor  : http://localhost:${PORT}/`);
    console.log(`  Ladder book  : http://localhost:${PORT}/ladder.html`);
    if (HOST === '0.0.0.0') console.log(`  LAN address  : http://<this-pc-ip>:${PORT}/`);
    console.log(`  Mode         : simulator (50-network ladder model, demo shift preloaded)`);
    console.log(`  Tick         : ${TICK_MS} ms · 1 Hz clock memory simulation · read-only towards a real PLC`);
    console.log('');
  });

  let closing = false;
  function shutdown(signal) {
    if (closing) return;
    closing = true;
    console.log(`\n[server] ${signal} received, shutting down…`);
    clearInterval(timer);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 2000).unref();
  }
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

if (require.main === module) start();

module.exports = { createApp, TICK_MS };
