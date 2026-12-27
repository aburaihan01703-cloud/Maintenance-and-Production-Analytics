/**
 * Runtime state for the Maintenance Analytics Dashboard.
 *
 * Everything is stored in one JSON file (default: maintenance-dashboard/data/state.json,
 * override with DASHBOARD_DATA_DIR). The folder is gitignored: it holds real plant
 * maintenance records and must be backed up with the host configuration vault.
 *
 *   state = {
 *     version: 1,
 *     nextLogSeq: 1,
 *     log: [ { id, date, taskId, cadence, result, performedBy, minutes,
 *              evidence, followUpIssue, notes, createdAt, updatedAt } ],
 *     checks: { 'YYYY-MM-DD': { 'QC-01': { done: true, by, at } } },
 *     notes:  { 'YYYY-MM-DD': 'shift handover note' }
 *   }
 *
 * One log entry per (date, taskId): posting again updates the existing entry.
 */
import fs from 'node:fs';
import path from 'node:path';
import { plan, taskById, quickCheckById, CHECK_RESULTS } from './plan.js';

export class HttpError extends Error {
  constructor(statusCode, message) {
    super(message);
    this.name = 'HttpError';
    this.statusCode = statusCode;
  }
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const pad2 = (n) => String(n).padStart(2, '0');

/** Strict YYYY-MM-DD check including real calendar dates (no 2027-02-30). */
export function isValidDate(value) {
  if (typeof value !== 'string' || !DATE_RE.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function validateDate(value) {
  if (!isValidDate(value)) throw new HttpError(400, 'date must be a valid YYYY-MM-DD date');
  return value;
}

/** Local calendar date as YYYY-MM-DD (plant local time, not UTC). */
export function localDateString(date = new Date()) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

/** Pure calendar-day arithmetic on YYYY-MM-DD strings. */
export function addDays(ymd, delta) {
  const [y, m, d] = validateDate(ymd).split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + delta));
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

function cleanText(value, { field, max }) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') throw new HttpError(400, `${field} must be text`);
  const text = value
    .replace(/\r\n/g, '\n')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .trim();
  if (text.length > max) throw new HttpError(400, `${field} must be ${max} characters or fewer`);
  return text;
}

function toBool(value, field) {
  if (typeof value === 'boolean') return value;
  if (value === 'true') return true;
  if (value === 'false') return false;
  throw new HttpError(400, `${field} must be true or false`);
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function freshState() {
  return { version: 1, nextLogSeq: 1, log: [], checks: {}, notes: {} };
}

export class Store {
  constructor(dataDir, { now = () => new Date() } = {}) {
    if (!dataDir) throw new Error('Store requires a data directory');
    this.dataDir = dataDir;
    this.file = path.join(dataDir, 'state.json');
    this.now = now;
    this.state = this.#load();
  }

  #load() {
    let raw;
    try {
      raw = fs.readFileSync(this.file, 'utf8');
    } catch (_) {
      return freshState();
    }
    try {
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('state is not an object');
      const state = freshState();
      state.log = Array.isArray(parsed.log) ? parsed.log.filter((e) => e && typeof e === 'object' && typeof e.id === 'string') : [];
      state.checks = parsed.checks && typeof parsed.checks === 'object' && !Array.isArray(parsed.checks) ? parsed.checks : {};
      state.notes = parsed.notes && typeof parsed.notes === 'object' && !Array.isArray(parsed.notes) ? parsed.notes : {};
      const maxSeq = state.log.reduce((max, e) => {
        const m = /^LOG-(\d+)$/.exec(e.id);
        return m ? Math.max(max, Number(m[1])) : max;
      }, 0);
      state.nextLogSeq = Math.max(Number.isInteger(parsed.nextLogSeq) ? parsed.nextLogSeq : 1, maxSeq + 1);
      return state;
    } catch (err) {
      // Keep the unreadable file for inspection instead of silently overwriting it.
      const backup = `${this.file}.corrupt-${Date.now()}`;
      try {
        fs.renameSync(this.file, backup);
        console.warn(`[store] state.json was unreadable (${err.message}); moved to ${path.basename(backup)} and starting fresh`);
      } catch (_) {
        console.warn(`[store] state.json was unreadable (${err.message}); starting fresh`);
      }
      return freshState();
    }
  }

  #persist() {
    fs.mkdirSync(this.dataDir, { recursive: true });
    const tmp = `${this.file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.state, null, 2) + '\n', 'utf8');
    fs.renameSync(tmp, this.file);
  }

  // ------------------------------------------------------------------ log

  listLog() {
    return this.state.log
      .map((e) => ({ ...e }))
      .sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || '')));
  }

  /** Create or update the single log entry for (date, taskId). */
  addOrUpdateLog(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      throw new HttpError(400, 'Log payload must be an object');
    }
    const date = validateDate(input.date);
    const taskId = typeof input.taskId === 'string' ? input.taskId.trim() : '';
    const task = taskById.get(taskId);
    if (!task) throw new HttpError(400, `Unknown taskId: ${taskId || '(missing)'}`);

    const result = input.result === undefined || input.result === null || input.result === '' ? 'Pass' : String(input.result).trim();
    if (!CHECK_RESULTS.includes(result)) {
      throw new HttpError(400, `result must be one of: ${CHECK_RESULTS.join(', ')}`);
    }

    let minutes = task.minutes;
    if (input.minutes !== undefined && input.minutes !== null && input.minutes !== '') {
      minutes = Number(input.minutes);
      if (!Number.isInteger(minutes) || minutes < 0 || minutes > 600) {
        throw new HttpError(400, 'minutes must be an integer between 0 and 600');
      }
    }

    const performedBy = cleanText(input.performedBy, { field: 'performedBy', max: 80 });
    const evidence = cleanText(input.evidence, { field: 'evidence', max: 300 });
    const followUpIssue = cleanText(input.followUpIssue, { field: 'followUpIssue', max: 300 });
    const notes = cleanText(input.notes, { field: 'notes', max: 1000 });
    const nowIso = this.now().toISOString();

    const existing = this.state.log.find((e) => e.date === date && e.taskId === taskId);
    let entry;
    let created;
    if (existing) {
      Object.assign(existing, { cadence: task.cadence, result, performedBy, minutes, evidence, followUpIssue, notes, updatedAt: nowIso });
      entry = existing;
      created = false;
    } else {
      const seq = this.state.nextLogSeq++;
      entry = {
        id: `LOG-${String(seq).padStart(4, '0')}`,
        date,
        taskId,
        cadence: task.cadence,
        result,
        performedBy,
        minutes,
        evidence,
        followUpIssue,
        notes,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      this.state.log.push(entry);
      created = true;
    }
    this.#persist();
    return { entry: { ...entry }, created };
  }

  deleteLog(id) {
    const key = typeof id === 'string' ? id.trim() : '';
    if (!key) throw new HttpError(400, 'Log id is required');
    const idx = this.state.log.findIndex((e) => e.id === key);
    if (idx === -1) throw new HttpError(404, `Log entry not found: ${key}`);
    const [removed] = this.state.log.splice(idx, 1);
    this.#persist();
    return { ...removed };
  }

  // --------------------------------------------------------------- checks

  getCheckDay(dateStr) {
    const date = validateDate(dateStr);
    const stored = this.state.checks[date] && typeof this.state.checks[date] === 'object' ? this.state.checks[date] : {};
    const items = plan.quickChecks.map((c) => {
      const s = stored[c.id];
      const done = Boolean(s && s.done);
      return { ...c, done, by: done && typeof s.by === 'string' ? s.by : '', at: done && typeof s.at === 'string' ? s.at : '' };
    });
    const done = items.filter((i) => i.done).length;
    const total = items.length;
    return {
      date,
      items,
      done,
      total,
      pct: total ? Math.round((done / total) * 100) : 0,
      notes: typeof this.state.notes[date] === 'string' ? this.state.notes[date] : '',
    };
  }

  setCheck(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      throw new HttpError(400, 'Check payload must be an object');
    }
    const date = validateDate(input.date);
    const itemId = typeof input.itemId === 'string' ? input.itemId.trim() : '';
    if (!quickCheckById.has(itemId)) throw new HttpError(400, `Unknown check itemId: ${itemId || '(missing)'}`);
    const done = toBool(input.done, 'done');
    const by = cleanText(input.by, { field: 'by', max: 80 });

    const day = this.state.checks[date] && typeof this.state.checks[date] === 'object' ? this.state.checks[date] : {};
    if (done) {
      day[itemId] = { done: true, by, at: this.now().toISOString() };
      this.state.checks[date] = day;
    } else {
      delete day[itemId];
      if (Object.keys(day).length === 0) delete this.state.checks[date];
    }
    this.#persist();
    return this.getCheckDay(date);
  }

  setNote(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      throw new HttpError(400, 'Note payload must be an object');
    }
    const date = validateDate(input.date);
    const notes = cleanText(input.notes, { field: 'notes', max: 1000 });
    if (notes) this.state.notes[date] = notes;
    else delete this.state.notes[date];
    this.#persist();
    return this.getCheckDay(date);
  }

  /** Ascending list of check completion for the `days` days ending on endDate. */
  getHistory(endDate, days = 14) {
    const end = validateDate(endDate);
    const n = Math.min(Math.max(Number.isFinite(Number(days)) ? Math.trunc(Number(days)) : 14, 1), 90);
    const out = [];
    for (let i = n - 1; i >= 0; i--) {
      const date = addDays(end, -i);
      const d = this.getCheckDay(date);
      out.push({ date, done: d.done, total: d.total, pct: d.pct, active: d.done > 0 || Boolean(d.notes) });
    }
    return out;
  }

  // ------------------------------------------------------------------ day

  /** Everything the Daily Maintenance and Daily Checking pages need for one date. */
  getDay(dateStr) {
    const date = validateDate(dateStr);
    const log = this.listLog().filter((e) => e.date === date);
    const byTask = new Map(log.map((e) => [e.taskId, e]));
    const dailyTasks = plan.dailyTasks.map((t) => {
      const entry = byTask.get(t.id) || null;
      return { ...t, done: Boolean(entry && entry.result === 'Pass'), entry };
    });
    const done = dailyTasks.filter((t) => t.done).length;
    const total = dailyTasks.length;
    return {
      date,
      daily: {
        tasks: dailyTasks,
        done,
        total,
        pct: total ? Math.round((done / total) * 100) : 0,
        plannedMinutes: dailyTasks.reduce((sum, t) => sum + t.minutes, 0),
        recordedMinutes: log.reduce((sum, e) => sum + (Number(e.minutes) || 0), 0),
      },
      checks: this.getCheckDay(date),
      log,
    };
  }

  /** Deep copy for tests/diagnostics. */
  snapshot() {
    return clone(this.state);
  }
}
