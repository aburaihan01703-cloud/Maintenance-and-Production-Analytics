'use strict';
/*
 * Maintenance Dashboard — maintenance workspace
 * One static page powers Daily Maintenance, Daily Checking and Preventive
 * Maintenance in two views (Data Entry / Status Dashboard). Records are stored
 * in localStorage per browser; demo records are seeded on first use.
 */
(function () {
  // ---------- constants ----------
  const STORAGE_KEY = 'imm-portal-maintenance-v1';
  const MODULE_KEYS = ['daily', 'dc', 'pm'];
  const DC_SECTIONS = ['Injection Molding', 'Chiller Plant', 'Compressor & Air', 'Power & Generator'];
  const ETH_TARGETS = Array.from({ length: 12 }, (_, i) => 'ETH-' + String(i + 1).padStart(2, '0'));
  const PLC_TARGETS = Array.from({ length: 15 }, (_, i) => 'IMM-' + String(i + 1).padStart(2, '0'));
  const UTILITY_TARGETS = ['Chiller Plant', 'Compressor & Air', 'Power & Generator', 'Utilities (General)'];
  const ALL_TARGETS = [...ETH_TARGETS, ...PLC_TARGETS, ...UTILITY_TARGETS];

  const DAILY_TASKS = ['Preventive check', 'Breakdown / repair', 'Mold change', 'Lubrication', 'Inspection / cleaning', 'Other'];
  const PM_TASKS = ['Lubrication', 'Hydraulic system', 'Tie-bar & toggle', 'Injection unit', 'Mold & cooling', 'Electrical & safety', 'Calibration'];
  const CHECK_ITEMS = {
    'Injection Molding': [
      'Barrel & nozzle temperature',
      'Hydraulic oil level & leak check',
      'Mold cooling water flow',
      'Tie-bar lubrication',
      'Safety guard & E-stop',
      'Machine cleanliness',
    ],
    'Chiller Plant': [
      'Chilled water supply / return temperature',
      'Pump pressure & noise',
      'Cooling tower fan & basin level',
      'Refrigerant pressure',
      'Leak & insulation check',
    ],
    'Compressor & Air': [
      'Receiver pressure',
      'Dryer dew point',
      'Compressor oil level & filter',
      'Auto drain / moisture',
      'Ring main leak audit',
    ],
    'Power & Generator': [
      'Voltage / current balance',
      'PF & APFC panel',
      'Transformer oil & temperature',
      'DG fuel / battery / coolant',
      'Earthing & panel cleanliness',
    ],
  };

  const STATUS_SETS = {
    day: [
      { value: 'ok', label: 'OK', tone: 'good' },
      { value: 'monitor', label: 'Monitor', tone: 'warn' },
      { value: 'issue', label: 'Issue', tone: 'bad' },
    ],
    pm: [
      { value: 'done', label: 'Completed', tone: 'good' },
      { value: 'progress', label: 'In progress', tone: 'info' },
      { value: 'scheduled', label: 'Scheduled', tone: 'warn' },
    ],
  };

  // ---------- small helpers ----------
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = () => 'rec-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);

  function dhakaDate(offsetDays = 0) {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Dhaka', year: 'numeric', month: '2-digit', day: '2-digit',
    }).formatToParts(new Date(Date.now() + offsetDays * 86400000));
    const p = {};
    parts.forEach((x) => { p[x.type] = x.value; });
    return p.year + '-' + p.month + '-' + p.day;
  }

  function formatDate(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
    if (!m) return iso || '—';
    const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
  }

  function defaultShift() {
    const h = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dhaka', hour: '2-digit', hourCycle: 'h23' }).format(new Date()));
    if (h >= 6 && h < 14) return 'A';
    if (h >= 14 && h < 22) return 'B';
    return 'C';
  }

  function statusesFor(key) {
    return key === 'pm' ? STATUS_SETS.pm : STATUS_SETS.day;
  }

  // ---------- query params + metadata ----------
  const params = new URLSearchParams(location.search);
  const moduleKey = MODULE_KEYS.includes(params.get('module')) ? params.get('module') : 'daily';
  const sectionParam = params.get('section') || '';
  const section = moduleKey === 'dc' && DC_SECTIONS.includes(sectionParam) ? sectionParam : '';
  const view = params.get('view') === 'status' ? 'status' : 'entry';
  const filterState = { search: '', status: 'all', target: 'all' };
  let toastTimer = null;

  function getMeta() {
    const statuses = statusesFor(moduleKey);
    if (moduleKey === 'pm') {
      return {
        statuses,
        topTitle: 'Preventive Maintenance',
        pageBase: 'Preventive Maintenance',
        eyebrow: 'Preventive Maintenance',
        title: 'Preventive Maintenance',
        entryDesc: 'Schedule preventive tasks, update progress and close completed jobs for machines and utilities.',
        statusDesc: 'Track PM completion, open tasks and upcoming schedules. Data stays in this browser.',
        formTitle: 'Schedule / Update PM Task',
        formSub: 'Create a scheduled task or update an existing one.',
        badge: 'PM task',
        targetLabel: 'Machine / Asset',
        targetHeader: 'Machine / Asset',
        taskLabel: 'PM Task',
        taskHeader: 'PM Task',
        recentTitle: 'Recent PM Tasks',
        recentSubBase: 'Latest 5 preventive maintenance tasks',
        rateTitle: 'PM Completion Rate',
        rateSub: 'Share of PM tasks marked Completed',
        rateLabel: 'of PM tasks are completed',
        kpiSubs: ['Closed out and verified', 'Work currently underway', 'Planned for the due date'],
        statTotal: 'Tasks',
        statGood: 'Completed',
        statOpen: 'Open',
        totalKpiSub: 'All PM tasks',
        targets: () => ALL_TARGETS.slice(),
        tasks: () => PM_TASKS.slice(),
      };
    }
    if (moduleKey === 'dc') {
      return {
        statuses,
        topTitle: 'Daily Checking',
        pageBase: section || 'Daily Checking',
        eyebrow: 'Daily Checking' + (section ? ' · ' + section : ''),
        title: section || 'Daily Checking',
        entryDesc: 'Record daily checks for ' + (section ? section : 'injection molding, chiller plant, compressor & air, and power & generator') + '.',
        statusDesc: 'Review daily checking KPIs, status mix and saved records' + (section ? ' for ' + section : '') + '.',
        formTitle: section ? 'Daily Check · ' + section : 'Daily Check',
        formSub: 'Select the section, check item and result, then save.',
        badge: 'Daily check',
        targetLabel: 'Section',
        targetHeader: 'Section',
        taskLabel: 'Check Item',
        taskHeader: 'Check Item',
        recentTitle: 'Recent Checks',
        recentSubBase: (section ? section + ' · ' : '') + 'Latest 5 daily checks',
        rateTitle: 'Check Pass Rate',
        rateSub: 'Share of daily checks marked OK',
        rateLabel: 'of checks are OK',
        kpiSubs: ['Within normal condition', 'Keep under observation', 'Requires corrective action'],
        statTotal: 'Checks',
        statGood: 'OK',
        statOpen: 'Open items',
        totalKpiSub: section ? 'Checks for ' + section : 'All daily checks',
        targets: () => (section ? [section] : DC_SECTIONS.slice()),
        tasks: (target) => (CHECK_ITEMS[target] || []).slice(),
      };
    }
    return {
      statuses,
      topTitle: 'Daily Maintenance',
      pageBase: 'Daily Maintenance',
      eyebrow: 'Daily Maintenance',
      title: 'Daily Maintenance',
      entryDesc: 'Record a maintenance activity, the machine or area involved, current status and any follow-up notes.',
      statusDesc: 'Review maintenance KPIs, status mix and every saved entry. Data stays in this browser.',
      formTitle: 'Log Daily Maintenance',
      formSub: 'Add a task, breakdown note or completed job.',
      badge: 'Daily log',
      targetLabel: 'Machine / Area',
      targetHeader: 'Machine / Area',
      taskLabel: 'Task Type',
      taskHeader: 'Task / Check',
      recentTitle: 'Recent Maintenance',
      recentSubBase: 'Latest 5 maintenance entries',
      rateTitle: 'Healthy Rate',
      rateSub: 'Share of maintenance entries marked OK',
      rateLabel: 'of maintenance entries are OK',
      kpiSubs: ['Completed or normal operation', 'Keep under observation', 'Requires follow-up'],
      statTotal: 'Entries',
      statGood: 'OK',
      statOpen: 'Open items',
      totalKpiSub: 'All maintenance entries',
      targets: () => ALL_TARGETS.slice(),
      tasks: () => DAILY_TASKS.slice(),
    };
  }

  function targetOptionLabel(t) {
    if (moduleKey === 'dc') return t;
    if (t.startsWith('ETH-')) return t + ' · Ethernet';
    if (t.startsWith('IMM-')) return t + ' · PLC pulse';
    return t;
  }

  function targetRank(t) {
    const i = ALL_TARGETS.indexOf(t);
    return i < 0 ? 999 : i;
  }

  function statusMeta(status) {
    const list = statusesFor(moduleKey);
    return list.find((s) => s.value === status) || { value: status, label: status || 'Unknown', tone: 'teal' };
  }

  function hrefFor(viewName) {
    let url = 'maintenance.html?module=' + encodeURIComponent(moduleKey) + '&view=' + encodeURIComponent(viewName);
    if (section) url += '&section=' + encodeURIComponent(section);
    return url;
  }

  // ---------- demo seed data ----------
  function buildSeed() {
    const base = Date.now();
    const d0 = dhakaDate(0), d1 = dhakaDate(-1), d2 = dhakaDate(-2);
    const f2 = dhakaDate(2), f3 = dhakaDate(3), f5 = dhakaDate(5);

    const dailyRows = [
      [d0, 'A', 'IMM-03', 'Preventive check', 'ok', 'Hydraulic hoses, mold clamp and ejector pins checked. No leakage found.'],
      [d0, 'A', 'ETH-05', 'Breakdown / repair', 'issue', 'Heater band on zone 3 reading low; replacement planned this shift.'],
      [d0, 'B', 'IMM-11', 'Lubrication', 'ok', 'Tie bars greased and toggle linkage lubricated.'],
      [d0, 'C', 'Utilities (General)', 'Inspection / cleaning', 'monitor', 'Dryer dew point slightly high; monitor again next shift.'],
      [d1, 'C', 'IMM-09', 'Breakdown / repair', 'issue', 'Nozzle blocked; purging and heater check in progress.'],
      [d1, 'B', 'IMM-07', 'Mold change', 'ok', 'Mold swapped to 2-Gang Switch Frame; first-off sample approved.'],
      [d1, 'A', 'ETH-10', 'Preventive check', 'ok', 'Clamp movement smooth; safety guard interlock tested.'],
      [d2, 'B', 'IMM-15', 'Inspection / cleaning', 'ok', 'Machine area cleaned; water lines and filters checked.'],
    ];

    const dcRows = [
      [d0, 'A', 'Injection Molding', 'Safety guard & E-stop', 'ok', 'Guard interlocks and E-stop tested on IMM-01, IMM-02 and IMM-05.'],
      [d0, 'A', 'Injection Molding', 'Mold cooling water flow', 'monitor', 'Flow on IMM-07 slightly low; cleaned strainer and will re-check next round.'],
      [d0, 'B', 'Chiller Plant', 'Leak & insulation check', 'issue', 'Minor water leak near pump 2 flange; clamp and monitor.'],
      [d0, 'B', 'Compressor & Air', 'Receiver pressure', 'ok', 'Pressure holding at 7.4 bar; auto drain working.'],
      [d0, 'A', 'Power & Generator', 'Voltage / current balance', 'ok', 'Phase balance within limits; panel temperature normal.'],
      [d1, 'B', 'Chiller Plant', 'Chilled water supply / return temperature', 'ok', 'Supply 7.2 °C, return 12.4 °C; approach normal.'],
      [d1, 'A', 'Compressor & Air', 'Dryer dew point', 'monitor', 'Dew point trending up; check dryer condenser fan.'],
      [d1, 'C', 'Power & Generator', 'DG fuel / battery / coolant', 'ok', 'Fuel 88%, battery voltage 27.4 V, coolant level normal.'],
      [d2, 'A', 'Injection Molding', 'Barrel & nozzle temperature', 'ok', 'All zones within ±3 °C of set point.'],
    ];

    const pmRows = [
      [d0, '—', 'IMM-01', 'Hydraulic system', 'done', 'Oil level, filter indicator and relief valve checked; oil sample clean.'],
      [d0, '—', 'IMM-04', 'Tie-bar & toggle', 'progress', 'Tie-bar nuts re-torqued; lubrication line on rear toggle pending.'],
      [d0, '—', 'IMM-12', 'Injection unit', 'done', 'Screw and barrel wear checked; nozzle tip replaced.'],
      [f2, '—', 'Chiller Plant', 'Calibration', 'scheduled', 'Annual temperature sensor and flow meter calibration.'],
      [f3, '—', 'ETH-02', 'Electrical & safety', 'scheduled', 'Thermal scan of DB and panel; earth leakage relay test.'],
      [f5, '—', 'IMM-08', 'Lubrication', 'scheduled', '250 h grease points and auto-lubricator refill.'],
      [d1, '—', 'IMM-15', 'Mold & cooling', 'progress', 'Mold water manifold flushed; quick couplings on order.'],
      [d2, '—', 'ETH-09', 'Electrical & safety', 'done', 'Panel filters cleaned; contactor terminals retorqued.'],
    ];

    const make = (prefix, rows) => rows.map((r, i) => ({
      id: 'seed-' + prefix + '-' + (i + 1),
      date: r[0], shift: r[1], target: r[2], task: r[3], status: r[4], remarks: r[5],
      createdAt: new Date(base - i * 60000).toISOString(),
    }));

    return { daily: make('daily', dailyRows), dc: make('dc', dcRows), pm: make('pm', pmRows) };
  }

  // ---------- storage ----------
  function normalizeList(raw, seedList, prefix) {
    const list = Array.isArray(raw) ? raw : seedList;
    return list.filter((r) => r && typeof r === 'object').map((r, i) => ({
      id: String(r.id || prefix + '-rec-' + i + '-' + Date.now()),
      date: /^\d{4}-\d{2}-\d{2}$/.test(String(r.date || '')) ? String(r.date) : dhakaDate(0),
      shift: ['A', 'B', 'C'].includes(r.shift) ? r.shift : '—',
      target: String(r.target || ''),
      task: String(r.task || ''),
      status: String(r.status || ''),
      remarks: String(r.remarks || '').slice(0, 400),
      createdAt: String(r.createdAt || new Date().toISOString()),
    }));
  }

  function loadStore() {
    const seed = buildSeed();
    let raw = null;
    try { raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null'); } catch (err) { raw = null; }
    const valid = raw && typeof raw === 'object';
    const store = {
      daily: normalizeList(valid ? raw.daily : null, seed.daily, 'daily'),
      dc: normalizeList(valid ? raw.dc : null, seed.dc, 'dc'),
      pm: normalizeList(valid ? raw.pm : null, seed.pm, 'pm'),
    };
    if (!valid) persistStore(store);
    return store;
  }

  function persistStore(store) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(store)); return true; }
    catch (err) { return false; }
  }

  let store = loadStore();

  function persist() {
    return persistStore(store);
  }

  function sortRecords(list) {
    return list.slice().sort((a, b) => {
      const byDate = String(b.date || '').localeCompare(String(a.date || ''));
      if (byDate !== 0) return byDate;
      return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
    });
  }

  function scopedRecords() {
    let list = (store[moduleKey] || []).slice();
    if (moduleKey === 'dc' && section) list = list.filter((r) => r.target === section);
    return sortRecords(list);
  }

  // ---------- toast ----------
  function showToast(message, tone) {
    const el = $('toast');
    if (!el) return;
    el.textContent = message;
    el.className = 'toast show' + (tone ? ' ' + tone : '');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.className = 'toast' + (tone ? ' ' + tone : ''); }, 2800);
  }

  // ---------- header / chrome ----------
  function updateClock() {
    const now = new Date();
    const d = now.toLocaleDateString('en-GB', { timeZone: 'Asia/Dhaka', day: '2-digit', month: 'short', year: 'numeric' });
    const t = now.toLocaleTimeString('en-US', { timeZone: 'Asia/Dhaka', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true });
    $('clock').textContent = d + ' · ' + t;
  }

  function updateChrome() {
    const meta = getMeta();
    const viewLabel = view === 'status' ? 'Status Dashboard' : 'Data Entry';
    $('topTitle').textContent = meta.topTitle + (section ? ' · ' + section : '');
    $('topSub').textContent = viewLabel + ' · saved in this browser';
    $('eyebrow').textContent = meta.eyebrow + ' · ' + viewLabel;
    $('pageTitle').textContent = meta.pageBase + ' — ' + viewLabel;
    $('pageDesc').textContent = view === 'status' ? meta.statusDesc : meta.entryDesc;
    document.title = meta.topTitle + (section ? ' · ' + section : '') + ' · ' + viewLabel + ' · Maintenance Dashboard';

    $('thTarget').textContent = meta.targetHeader;
    $('thTask').textContent = meta.taskHeader;
    $('targetLabel').innerHTML = esc(meta.targetLabel) + ' <span class="req">*</span>';
    $('taskLabel').innerHTML = esc(meta.taskLabel) + ' <span class="req">*</span>';
  }

  // ================================================================
  //  ENTRY VIEW
  // ================================================================
  function populateTargets() {
    const meta = getMeta();
    const targets = meta.targets();
    $('entryTarget').innerHTML = targets
      .map((t) => '<option value="' + esc(t) + '">' + esc(targetOptionLabel(t)) + '</option>')
      .join('');
    if (moduleKey === 'dc' && section) $('entryTarget').value = section;
  }

  function populateTasks() {
    const meta = getMeta();
    const target = $('entryTarget').value;
    const tasks = meta.tasks(target);
    $('entryTask').innerHTML = tasks
      .map((t) => '<option value="' + esc(t) + '">' + esc(t) + '</option>')
      .join('');
  }

  function renderStatusOptions() {
    const statuses = statusesFor(moduleKey);
    $('statusOptions').innerHTML = statuses.map((s, i) =>
      '<label class="status-option">' +
        '<input type="radio" name="entryStatus" value="' + esc(s.value) + '"' + (i === 0 ? ' checked' : '') + ' />' +
        '<span class="' + esc(s.tone) + '">' + esc(s.label) + '</span>' +
      '</label>'
    ).join('');
  }

  function resetEntryForm() {
    $('entryDate').value = dhakaDate(0);
    $('entryShift').value = defaultShift();
    populateTargets();
    populateTasks();
    renderStatusOptions();
    $('entryRemarks').value = '';
  }

  function initEntry() {
    const meta = getMeta();
    $('entryBadge').textContent = meta.badge;
    $('formTitle').textContent = meta.formTitle;
    $('formSub').textContent = meta.formSub;
    $('recentTitle').textContent = meta.recentTitle;
    $('recentSub').textContent = meta.recentSubBase;
    $('recentMore').href = hrefFor('status');
    $('shiftField').hidden = moduleKey === 'pm';
    $('entryForm').querySelector('.form-grid').classList.toggle('no-shift', moduleKey === 'pm');

    resetEntryForm();
    renderRecent();
  }

  function renderRecent() {
    const meta = getMeta();
    const statuses = statusesFor(moduleKey);
    const records = scopedRecords();
    const good = records.filter((r) => r.status === statuses[0].value).length;
    const open = records.length - good;

    $('statTotal').textContent = records.length;
    $('statTotalLabel').textContent = meta.statTotal;
    $('statGood').textContent = good;
    $('statGoodLabel').textContent = meta.statGood;
    $('statOpen').textContent = open;
    $('statOpenLabel').textContent = meta.statOpen;

    const list = records.slice(0, 5);
    if (!list.length) {
      $('recentList').innerHTML = '<div class="empty-state"><b>No entries yet</b>Save the first entry using the form to see it here.</div>';
      return;
    }
    $('recentList').innerHTML = list.map((r, i) => {
      const st = statusMeta(r.status);
      const shiftText = r.shift === '—' ? '' : ' · Shift ' + esc(r.shift);
      return '<div class="recent-item" style="animation-delay:' + (i * 35) + 'ms">' +
        '<div class="recent-top">' +
          '<div>' +
            '<div class="recent-task">' + esc(r.task) + '</div>' +
            '<div class="recent-meta">' + esc(r.target) + ' · ' + esc(formatDate(r.date)) + shiftText + '</div>' +
          '</div>' +
          '<span class="badge-status tone-' + esc(st.tone) + '">' + esc(st.label) + '</span>' +
        '</div>' +
        (r.remarks ? '<p class="recent-remark">' + esc(r.remarks) + '</p>' : '') +
      '</div>';
    }).join('');
  }

  function bindEntryEvents() {
    $('entryTarget').addEventListener('change', populateTasks);

    $('entryForm').addEventListener('reset', (ev) => {
      ev.preventDefault();
      resetEntryForm();
      showToast('Form reset.');
    });

    $('entryForm').addEventListener('submit', (ev) => {
      ev.preventDefault();
      const meta = getMeta();
      const date = $('entryDate').value;
      const target = $('entryTarget').value;
      const task = $('entryTask').value;
      const checked = document.querySelector('input[name="entryStatus"]:checked');
      const status = checked ? checked.value : '';

      if (!date || !target || !task || !status) {
        showToast('Please fill in date, ' + meta.targetLabel.toLowerCase() + ', task and status.', 'error');
        return;
      }

      const record = {
        id: uid(),
        date,
        shift: moduleKey === 'pm' ? '—' : $('entryShift').value,
        target,
        task,
        status,
        remarks: $('entryRemarks').value.trim().slice(0, 400),
        createdAt: new Date().toISOString(),
      };
      store[moduleKey].unshift(record);
      const saved = persist();

      // Keep date / shift / target / task for quick consecutive entries.
      $('entryRemarks').value = '';
      const first = document.querySelector('input[name="entryStatus"]');
      if (first) first.checked = true;

      renderRecent();
      const st = statusMeta(status);
      if (saved) showToast('Entry saved · ' + target + ' · ' + st.label);
      else showToast('Entry added for this session only — browser storage is unavailable.', 'warn');
    });
  }

  // ================================================================
  //  STATUS VIEW
  // ================================================================
  function initFilters() {
    const meta = getMeta();
    $('filterSearch').value = '';
    $('filterStatus').innerHTML = '<option value="all">All statuses</option>' +
      meta.statuses.map((s) => '<option value="' + esc(s.value) + '">' + esc(s.label) + '</option>').join('');
    $('filterStatus').value = 'all';
    $('filterTarget').hidden = moduleKey === 'dc' && Boolean(section);
    filterState.search = '';
    filterState.status = 'all';
    filterState.target = 'all';
  }

  function updateTargetFilter(allRecords) {
    const meta = getMeta();
    const targets = Array.from(new Set(allRecords.map((r) => r.target))).sort((a, b) => targetRank(a) - targetRank(b) || a.localeCompare(b));
    if (filterState.target !== 'all' && !targets.includes(filterState.target)) filterState.target = 'all';
    const allLabel = moduleKey === 'dc' ? 'All sections' : 'All machines / areas';
    $('filterTarget').innerHTML = '<option value="all">' + esc(allLabel) + '</option>' +
      targets.map((t) => '<option value="' + esc(t) + '">' + esc(targetOptionLabel(t)) + '</option>').join('');
    $('filterTarget').value = filterState.target;
    $('recordScopeBadge').textContent = moduleKey === 'dc' && section ? section : allLabel;
  }

  function applyFilters(allRecords) {
    const q = filterState.search.trim().toLowerCase();
    return allRecords.filter((r) => {
      if (filterState.status !== 'all' && r.status !== filterState.status) return false;
      if (filterState.target !== 'all' && r.target !== filterState.target) return false;
      if (q) {
        const hay = [r.target, r.task, r.remarks, r.date, formatDate(r.date), statusMeta(r.status).label].join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function renderTable(filtered, allRecords) {
    const total = allRecords.length;
    const count = filtered.length;
    $('tableCount').textContent = count === total
      ? total + (total === 1 ? ' record' : ' records')
      : count + ' of ' + total + ' records';
    $('recordsSub').textContent = count === total
      ? 'Search, filter, export or remove saved entries'
      : 'Showing ' + count + ' of ' + total + ' saved entries';

    const table = document.querySelector('table.records');
    const empty = $('tableEmpty');
    table.hidden = count === 0;
    empty.hidden = count !== 0;

    $('recordsBody').innerHTML = filtered.map((r) => {
      const st = statusMeta(r.status);
      const remarks = r.remarks
        ? esc(r.remarks)
        : '<span style="opacity:.5">—</span>';
      return '<tr>' +
        '<td class="cell-date">' + esc(formatDate(r.date)) + '</td>' +
        '<td class="cell-shift">' + esc(r.shift) + '</td>' +
        '<td class="cell-target">' + esc(r.target) + '</td>' +
        '<td class="cell-task">' + esc(r.task) + '</td>' +
        '<td><span class="badge-status tone-' + esc(st.tone) + '">' + esc(st.label) + '</span></td>' +
        '<td class="cell-remark">' + remarks + '</td>' +
        '<td class="cell-action"><button class="icon-btn" type="button" data-delete="' + esc(r.id) + '" title="Delete entry" aria-label="Delete entry: ' + esc(r.task) + ' for ' + esc(r.target) + '">' +
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5"/></svg>' +
        '</button></td>' +
      '</tr>';
    }).join('');
  }

  function renderStatus() {
    const meta = getMeta();
    const s0 = meta.statuses[0], s1 = meta.statuses[1], s2 = meta.statuses[2];
    const all = scopedRecords();
    const counts = {};
    meta.statuses.forEach((s) => { counts[s.value] = 0; });
    all.forEach((r) => { if (Object.prototype.hasOwnProperty.call(counts, r.status)) counts[r.status] += 1; });

    const total = all.length;
    const n0 = counts[s0.value], n1 = counts[s1.value], n2 = counts[s2.value];

    // KPI cards
    $('kpiTotalLabel').textContent = moduleKey === 'pm' ? 'Total PM Tasks' : moduleKey === 'dc' ? 'Total Checks' : 'Total Entries';
    $('kpiTotal').textContent = total;
    $('kpiTotalSub').textContent = meta.totalKpiSub;

    [['Good', s0, n0], ['Warn', s1, n1], ['Bad', s2, n2]].forEach(([slot, st, n], i) => {
      $('kpiCard' + slot).className = 'kpi k-' + st.tone;
      $('kpi' + slot + 'Label').textContent = st.label;
      $('kpi' + slot).textContent = n;
      $('kpi' + slot + 'Sub').textContent = meta.kpiSubs[i];
    });

    // Completion / pass rate
    const pct = total ? Math.round((n0 / total) * 100) : 0;
    $('rateTitle').textContent = meta.rateTitle;
    $('rateSub').textContent = meta.rateSub;
    $('rateLabel').textContent = meta.rateLabel;
    $('rateValue').textContent = pct + '%';
    $('rateBar').style.width = pct + '%';
    $('rateProgress').setAttribute('aria-valuenow', String(pct));
    if (!total) {
      $('rateNote').textContent = 'Save entries to see the completion trend.';
    } else if (moduleKey === 'pm') {
      $('rateNote').innerHTML = '<b>' + n0 + '</b> of <b>' + total + '</b> PM tasks are completed. <b>' + (total - n0) + '</b> ' + (total - n0 === 1 ? 'task is' : 'tasks are') + ' still open.';
    } else {
      $('rateNote').innerHTML = '<b>' + n0 + '</b> of <b>' + total + '</b> ' + (moduleKey === 'dc' ? 'checks' : 'entries') + ' are OK. <b>' + (total - n0) + '</b> ' + (total - n0 === 1 ? 'item needs' : 'items need') + ' attention.';
    }

    // Status breakdown bars
    $('breakdownBadge').textContent = 'As of ' + formatDate(dhakaDate(0));
    $('statusBars').innerHTML = meta.statuses.map((st) => {
      const c = counts[st.value] || 0;
      const p = total ? (c / total) * 100 : 0;
      return '<div class="bar-row">' +
        '<span class="bar-label">' + esc(st.label) + '</span>' +
        '<span class="bar-track"><i class="bar-fill ' + esc(st.tone) + '" style="width:' + p.toFixed(1) + '%"></i></span>' +
        '<span class="bar-count">' + c + ' <small>· ' + Math.round(p) + '%</small></span>' +
      '</div>';
    }).join('');

    updateTargetFilter(all);
    const filtered = applyFilters(all);
    renderTable(filtered, all);
  }

  function exportCsv() {
    const all = scopedRecords();
    const rows = applyFilters(all);
    if (!rows.length) {
      showToast('No records to export for the current filters.', 'warn');
      return;
    }
    const csvCell = (v) => {
      const s = String(v == null ? '' : v);
      return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    const header = ['Date', 'Shift', moduleKey === 'dc' ? 'Section' : 'Machine / Asset', moduleKey === 'pm' ? 'PM Task' : moduleKey === 'dc' ? 'Check Item' : 'Task', 'Status', 'Remarks'];
    const lines = [header].concat(rows.map((r) => [r.date, r.shift, r.target, r.task, statusMeta(r.status).label, r.remarks]));
    const csv = '\ufeff' + lines.map((row) => row.map(csvCell).join(',')).join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const kind = moduleKey === 'daily' ? 'maintenance' : moduleKey === 'dc' ? 'checking' : 'preventive';
    a.href = url;
    a.download = kind + (section ? '-' + section.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') : '') + '-' + dhakaDate(0) + '.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    showToast('Exported ' + rows.length + ' ' + (rows.length === 1 ? 'record' : 'records') + ' to CSV.');
  }

  function bindStatusEvents() {
    $('filterSearch').addEventListener('input', (ev) => { filterState.search = ev.target.value; renderStatus(); });
    $('filterStatus').addEventListener('change', (ev) => { filterState.status = ev.target.value; renderStatus(); });
    $('filterTarget').addEventListener('change', (ev) => { filterState.target = ev.target.value; renderStatus(); });
    $('exportBtn').addEventListener('click', exportCsv);

    $('recordsBody').addEventListener('click', (ev) => {
      const btn = ev.target.closest('[data-delete]');
      if (!btn) return;
      const id = btn.getAttribute('data-delete');
      const before = store[moduleKey].length;
      store[moduleKey] = store[moduleKey].filter((r) => r.id !== id);
      if (store[moduleKey].length === before) return;
      const saved = persist();
      renderStatus();
      showToast(saved ? 'Entry deleted.' : 'Entry removed for this session only — browser storage is unavailable.', saved ? '' : 'warn');
    });

    $('resetDataBtn').addEventListener('click', () => {
      const ok = window.confirm('Reset demo data for this module? Saved entries for this module will be replaced by the sample records.');
      if (!ok) return;
      const fresh = buildSeed();
      store[moduleKey] = fresh[moduleKey];
      const saved = persist();
      filterState.search = '';
      filterState.status = 'all';
      filterState.target = 'all';
      $('filterSearch').value = '';
      $('filterStatus').value = 'all';
      renderStatus();
      showToast(saved ? 'Demo data restored.' : 'Demo data restored for this session only — browser storage is unavailable.', saved ? '' : 'warn');
    });
  }

  // ---------- boot ----------
  function boot() {
    updateChrome();
    updateClock();
    setInterval(updateClock, 1000);

    const isStatus = view === 'status';
    $('entryView').hidden = isStatus;
    $('statusView').hidden = !isStatus;
    $('tabEntry').href = hrefFor('entry');
    $('tabStatus').href = hrefFor('status');
    $('tabEntry').classList.toggle('active', !isStatus);
    $('tabStatus').classList.toggle('active', isStatus);
    if (isStatus) $('tabStatus').setAttribute('aria-current', 'page');
    else $('tabEntry').setAttribute('aria-current', 'page');

    if (isStatus) {
      initFilters();
      bindStatusEvents();
      renderStatus();
    } else {
      bindEntryEvents();
      initEntry();
    }
  }

  boot();
})();
