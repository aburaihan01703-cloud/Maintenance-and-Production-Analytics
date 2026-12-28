#!/usr/bin/env node
/**
 * Zero-dependency static + JSON API server for the IMM-26 utility demo.
 * Run: npm start  (default http://127.0.0.1:4173)
 */
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { calculate, defaultInputs, defaultMachines } from './model.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const ROOT_DIR = path.resolve(__dirname, '..');
export const PUBLIC_DIR = path.join(ROOT_DIR, 'public');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.woff2': 'font/woff2',
};

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'SAMEORIGIN',
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; font-src 'self'; base-uri 'self'; form-action 'self'",
};

function sendJson(res, status, body) {
  const text = JSON.stringify(body);
  res.writeHead(status, {
    ...SECURITY_HEADERS,
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(text),
    'Cache-Control': 'no-store',
  });
  res.end(text);
}

async function readJsonBody(req, limit = 1_000_000) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) {
      const err = new Error('Request body too large');
      err.statusCode = 413;
      throw err;
    }
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString('utf8').trim();
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    const err = new Error('Invalid JSON body');
    err.statusCode = 400;
    throw err;
  }
}

async function serveFile(res, filePath, cacheControl = 'no-cache') {
  let data;
  try {
    data = await fs.readFile(filePath);
  } catch (err) {
    if (err.code === 'ENOENT' || err.code === 'EISDIR') {
      sendJson(res, 404, { error: 'Not found', path: path.basename(filePath) });
      return;
    }
    throw err;
  }
  const ext = path.extname(filePath).toLowerCase();
  const headers = {
    ...SECURITY_HEADERS,
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Content-Length': data.length,
    'Cache-Control': cacheControl,
  };
  if (ext === '.csv') {
    headers['Content-Disposition'] = `attachment; filename="${path.basename(filePath)}"`;
  }
  res.writeHead(200, headers);
  res.end(data);
}

function resolvePublic(pathname) {
  const rel = decodeURIComponent(pathname).replace(/^\/+/, '');
  const resolved = path.resolve(PUBLIC_DIR, rel || 'index.html');
  if (resolved !== PUBLIC_DIR && !resolved.startsWith(PUBLIC_DIR + path.sep)) return null;
  return resolved;
}

export function createAppServer() {
  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', 'http://localhost');
      const pathname = url.pathname;

      if (req.method === 'GET' && pathname === '/api/health') {
        sendJson(res, 200, {
          status: 'ok',
          service: 'imm26-utility-demo',
          mode: 'concept-demo',
          time: new Date().toISOString(),
        });
        return;
      }

      if (req.method === 'GET' && pathname === '/api/model') {
        sendJson(res, 200, {
          inputs: defaultInputs(),
          machines: defaultMachines(),
          result: calculate(),
        });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/calculate') {
        const body = await readJsonBody(req);
        if (body.machines != null && !Array.isArray(body.machines)) {
          sendJson(res, 400, { error: 'machines must be an array' });
          return;
        }
        if (body.machines && body.machines.length > 80) {
          sendJson(res, 400, { error: 'A maximum of 80 machines is supported in this demo' });
          return;
        }
        const result = calculate(body.machines ?? defaultMachines(), body.inputs ?? {});
        sendJson(res, 200, result);
        return;
      }

      if (req.method !== 'GET' && req.method !== 'HEAD') {
        sendJson(res, 405, { error: 'Method not allowed' });
        return;
      }

      // The browser imports the same calculation module that Node uses.
      if (pathname === '/engine.mjs') {
        await serveFile(res, path.join(__dirname, 'model.mjs'));
        return;
      }

      if (pathname === '/') {
        await serveFile(res, path.join(PUBLIC_DIR, 'index.html'));
        return;
      }

      const filePath = resolvePublic(pathname);
      if (!filePath) {
        sendJson(res, 403, { error: 'Forbidden' });
        return;
      }
      await serveFile(res, filePath);
    } catch (err) {
      const status = err.statusCode || 500;
      if (!res.headersSent) sendJson(res, status, { error: status === 500 ? 'Internal server error' : err.message });
      else res.end();
      if (status === 500) console.error(err);
    }
  });
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isMain) {
  const port = Number(process.env.PORT) || 4173;
  const host = process.env.HOST || '127.0.0.1';
  const server = createAppServer();
  server.listen(port, host, () => {
    console.log(`IMM-26 utility demo running at http://${host === '0.0.0.0' ? 'localhost' : host}:${port}`);
    console.log('Concept design demo — not for construction. Press Ctrl+C to stop.');
  });
  server.on('error', (err) => {
    console.error(err.code === 'EADDRINUSE' ? `Port ${port} is already in use. Set PORT=4174 and retry.` : err.message);
    process.exitCode = 1;
  });
}
