#!/usr/bin/env node
'use strict';

/**
 * Maintenance Analytics Dashboard - zero-dependency Node.js web server.
 *
 *   GET  /                        Landing page (module selector)
 *   GET  /maintenance/daily       Daily Maintenance (PM-D-01..03 + day log)
 *   GET  /checking/daily          Daily Checking (shift-start quick card)
 *   GET  /maintenance/preventive  Preventive Maintenance (29 tasks + 71 windows)
 *   GET  /dashboard/overall       Overall Dashboard (KPIs, trends, coverage)
 *
 *   GET  /api/health              Health check
 *   GET  /api/plan                Full maintenance plan (single source of truth)
 *   GET  /api/calendar?year=2027  Dated maintenance windows for a year
 *   GET  /api/calendar.csv        Download CALENDAR_<year>.csv
 *   GET  /api/calendar.ics        Download maintenance-<year>.ics
 *   GET  /api/day?date=YYYY-MM-DD Daily tasks, checks and log for one date
 *   GET  /api/checks?date=&days=  Quick-check day + completion history
 *   POST /api/checks              { date, itemId, done, by }
 *   POST /api/checks/note         { date, notes }
 *   GET  /api/log                 All log entries (newest first)
 *   POST /api/log                 Create/update the entry for { date, taskId }
 *   DELETE /api/log/:id           Remove a log entry
 *   GET  /api/overview?date=      Aggregated KPIs for the Overall Dashboard
 *
 * Run: npm start  (or: node server.js). Binds 127.0.0.1:3200 by default.
 * No authentication: keep on localhost or a trusted OT LAN, never port-forward.
 */

import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { plan } from './src/plan.js';
import { buildCalendarEvents, calendarToCsv, calendarToIcs, assertYear } from './src/calendar.js';
import { Store, HttpError, validateDate, localDateString } from './src/store.js';
import { buildOverview } from './src/overview.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, 'public');
const DEFAULT_DATA_DIR = path.join(__dirname, 'data');
const MAX_BODY = 16 * 1024;

export const VERSION = '1.0.0';

const PAGES = {
  '/': 'index.html',
  '/index.html': 'index.html',
  '/maintenance/daily': 'daily-maintenance.html',
  '/checking/daily': 'daily-checking.html',
  '/maintenance/preventive': 'preventive-maintenance.html',
  '/dashboard/overall': 'overall-dashboard.html',
};

const ASSETS = {
  '/styles.css': { file: 'styles.css', type: 'text/css; charset=utf-8' },
  '/app.js': { file: 'app.js', type: 'text/javascript; charset=utf-8' },
};

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy':
    "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
};

function sendBody(res, status, body, headers) {
  const data = Buffer.isBuffer(body) ? body : Buffer.from(String(body), 'utf8');
  res.writeHead(status, { ...SECURITY_HEADERS, 'Content-Length': data.length, ...headers });
  res.end(data);
}

function sendJson(res, status, obj) {
  sendBody(res, status, JSON.stringify(obj), {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
}

function sendText(res, status, text, contentType = 'text/plain; charset=utf-8', extra = {}) {
  sendBody(res, status, text, { 'Content-Type': contentType, 'Cache-Control': 'no-store', ...extra });
}

async function sendFile(res, filePath, contentType) {
  let data;
  try {
    data = await fs.promises.readFile(filePath);
  } catch (err) {
    if (err && (err.code === 'ENOENT' || err.code === 'ENOTDIR')) {
      sendText(res, 404, 'Not found');
      return;
    }
    throw err;
  }
  sendBody(res, 200, data, { 'Content-Type': contentType, 'Cache-Control': 'no-cache' });
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    let tooLarge = false;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        tooLarge = true;
        chunks.length = 0;
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (tooLarge) {
        reject(new HttpError(413, 'Request body too large'));
        return;
      }
      if (!chunks.length) {
        resolve({});
        return;
      }
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          reject(new HttpError(400, 'JSON body must be an object'));
          return;
        }
        resolve(parsed);
      } catch (_) {
        reject(new HttpError(400, 'Invalid JSON body'));
      }
    });
    req.on('error', (err) => reject(err));
  });
}

function yearFrom(url) {
  const raw = url.searchParams.get('year');
  if (raw === null || raw === '') return plan.meta.planYear;
  const year = Number(raw);
  if (!Number.isInteger(year)) throw new HttpError(400, 'year must be an integer between 2024 and 2100');
  try {
    assertYear(year);
  } catch (err) {
    throw new HttpError(400, err.message);
  }
  return year;
}

function daysFrom(url) {
  const raw = url.searchParams.get('days');
  if (raw === null || raw === '') return 14;
  const n = Number(raw);
  if (!Number.isFinite(n)) return 14;
  return Math.min(Math.max(Math.trunc(n), 1), 60);
}

/**
 * Build the HTTP server. `store` and `now` can be injected by tests.
 */
export function createApp({ store = new Store(process.env.DASHBOARD_DATA_DIR ? path.resolve(process.env.DASHBOARD_DATA_DIR) : DEFAULT_DATA_DIR), now = () => new Date() } = {}) {
  const dateFrom = (url) => {
    const raw = url.searchParams.get('date');
    return raw === null || raw === '' ? localDateString(now()) : validateDate(raw);
  };

  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      let pathname;
      try {
        pathname = decodeURIComponent(url.pathname);
      } catch (_) {
        throw new HttpError(400, 'Malformed URL');
      }
      if (pathname.length > 1) pathname = pathname.replace(/\/+$/, '');
      const method = req.method || 'GET';

      // ----------------------------- pages & assets -----------------------------
      if (method === 'GET' || method === 'HEAD') {
        if (Object.prototype.hasOwnProperty.call(PAGES, pathname)) {
          return await sendFile(res, path.join(PUBLIC_DIR, PAGES[pathname]), 'text/html; charset=utf-8');
        }
        if (Object.prototype.hasOwnProperty.call(ASSETS, pathname)) {
          const asset = ASSETS[pathname];
          return await sendFile(res, path.join(PUBLIC_DIR, asset.file), asset.type);
        }
        if (pathname === '/favicon.ico') {
          res.writeHead(204);
          res.end();
          return;
        }
      }

      // --------------------------------- API ------------------------------------
      if (pathname === '/api/health' && method === 'GET') {
        return sendJson(res, 200, {
          ok: true,
          app: 'maintenance-dashboard',
          version: VERSION,
          planYear: plan.meta.planYear,
          tasks: plan.totals.tasks,
          quickChecks: plan.quickChecks.length,
          windowsPerYear: plan.totals.calendarWindows,
          uptimeSec: Math.round(process.uptime()),
        });
      }
      if (pathname === '/api/plan' && method === 'GET') {
        return sendJson(res, 200, { plan });
      }
      if (pathname === '/api/calendar' && method === 'GET') {
        const year = yearFrom(url);
        const events = buildCalendarEvents(year);
        return sendJson(res, 200, { year, count: events.length, events });
      }
      if (pathname === '/api/calendar.csv' && method === 'GET') {
        const year = yearFrom(url);
        return sendText(res, 200, calendarToCsv(year), 'text/csv; charset=utf-8', {
          'Content-Disposition': `attachment; filename="CALENDAR_${year}.csv"`,
        });
      }
      if (pathname === '/api/calendar.ics' && method === 'GET') {
        const year = yearFrom(url);
        return sendText(res, 200, calendarToIcs(year), 'text/calendar; charset=utf-8', {
          'Content-Disposition': `attachment; filename="maintenance-${year}.ics"`,
        });
      }
      if (pathname === '/api/day' && method === 'GET') {
        return sendJson(res, 200, store.getDay(dateFrom(url)));
      }
      if (pathname === '/api/checks' && method === 'GET') {
        const date = dateFrom(url);
        return sendJson(res, 200, { day: store.getCheckDay(date), history: store.getHistory(date, daysFrom(url)) });
      }
      if (pathname === '/api/checks' && method === 'POST') {
        const body = await readJsonBody(req);
        const day = store.setCheck(body);
        return sendJson(res, 200, { day, history: store.getHistory(day.date, 14) });
      }
      if (pathname === '/api/checks/note' && method === 'POST') {
        const body = await readJsonBody(req);
        const day = store.setNote(body);
        return sendJson(res, 200, { day, history: store.getHistory(day.date, 14) });
      }
      if (pathname === '/api/log' && method === 'GET') {
        return sendJson(res, 200, { entries: store.listLog() });
      }
      if (pathname === '/api/log' && method === 'POST') {
        const body = await readJsonBody(req);
        const { entry, created } = store.addOrUpdateLog(body);
        return sendJson(res, created ? 201 : 200, { entry, created, day: store.getDay(entry.date) });
      }
      if (pathname.startsWith('/api/log/') && method === 'DELETE') {
        const id = pathname.slice('/api/log/'.length);
        const removed = store.deleteLog(id);
        return sendJson(res, 200, { ok: true, deleted: removed.id, date: removed.date, day: store.getDay(removed.date) });
      }
      if (pathname === '/api/overview' && method === 'GET') {
        return sendJson(res, 200, buildOverview({ store, date: dateFrom(url), now }));
      }

      if (pathname.startsWith('/api/')) {
        return sendJson(res, 404, { error: 'Not found' });
      }
      sendText(res, 404, 'Not found');
    } catch (err) {
      const status = err && Number.isInteger(err.statusCode) ? err.statusCode : 500;
      if (status >= 500) console.error('[server] request error:', err);
      if (res.headersSent) {
        res.end();
        return;
      }
      sendJson(res, status, { error: status >= 500 ? 'Internal server error' : err.message });
    }
  });
}

function start() {
  const PORT = Number(process.env.PORT) || 3200;
  const HOST = process.env.HOST || '127.0.0.1';
  const dataDir = process.env.DASHBOARD_DATA_DIR ? path.resolve(process.env.DASHBOARD_DATA_DIR) : DEFAULT_DATA_DIR;
  const store = new Store(dataDir);
  const server = createApp({ store });

  server.on('error', (err) => {
    if (err && err.code === 'EADDRINUSE') {
      console.error(`Port ${PORT} is already in use. Set PORT=3201 and try again.`);
    } else {
      console.error('[server] listen error:', err);
    }
    process.exit(1);
  });

  server.listen(PORT, HOST, () => {
    console.log('');
    console.log('  Maintenance Analytics Dashboard');
    console.log(`  Local URL   : http://localhost:${PORT}/`);
    if (HOST === '0.0.0.0') {
      console.log(`  LAN URL     : http://<this-pc-ip>:${PORT}/`);
      console.log('  Warning     : no authentication - keep on a trusted OT LAN, never port-forward');
    }
    console.log(`  Modules     : /maintenance/daily | /checking/daily | /maintenance/preventive | /dashboard/overall`);
    console.log(`  Plan source : maintenance/data/plan-data.mjs (${plan.totals.tasks} tasks, ${plan.totals.calendarWindows} windows in ${plan.meta.planYear}, ${plan.totals.annualHoursRounded} h/year)`);
    console.log(`  State file  : ${store.file}`);
    console.log('');
  });

  let closing = false;
  function shutdown(signal) {
    if (closing) return;
    closing = true;
    console.log(`\n[server] ${signal} received, shutting down...`);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 2000).unref();
  }
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

const isMain = Boolean(process.argv[1]) && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) start();
