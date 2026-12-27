/* Maintenance Analytics Dashboard - shared browser app (no dependencies, no inline HTML injection). */
(function () {
  'use strict';

  // ---------------------------------------------------------------- helpers

  const $ = (selector, root = document) => root.querySelector(selector);

  function h(tag, attrs, ...children) {
    const node = document.createElement(tag);
    if (attrs) {
      for (const [key, value] of Object.entries(attrs)) {
        if (value === undefined || value === null || value === false) continue;
        if (key === 'class') node.className = value;
        else if (key === 'text') node.textContent = value;
        else if (key === 'dataset') Object.assign(node.dataset, value);
        else if (key.startsWith('on') && typeof value === 'function') node.addEventListener(key.slice(2).toLowerCase(), value);
        else if (value === true) node.setAttribute(key, '');
        else node.setAttribute(key, String(value));
      }
    }
    const append = (child) => {
      if (child === null || child === undefined || child === false) return;
      if (Array.isArray(child)) {
        child.forEach(append);
        return;
      }
      node.append(child instanceof Node ? child : document.createTextNode(String(child)));
    };
    children.forEach(append);
    return node;
  }

  async function api(path, { method = 'GET', body } = {}) {
    const options = { method, headers: { Accept: 'application/json' } };
    if (body !== undefined) {
      options.headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify(body);
    }
    let response;
    try {
      response = await fetch(path, options);
    } catch (_) {
      throw new Error('Cannot reach the dashboard server. Is it still running?');
    }
    let data = null;
    try {
      data = await response.json();
    } catch (_) {
      /* non-JSON response */
    }
    if (!response.ok) throw new Error((data && data.error) || `Request failed (HTTP ${response.status})`);
    return data;
  }

  let toastTimer = null;
  function toast(message, isError = false) {
    const el = $('#toast');
    if (!el) return;
    el.textContent = message;
    el.classList.toggle('is-error', Boolean(isError));
    el.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('is-visible'), isError ? 4500 : 2600);
  }

  function showError(message) {
    const box = $('#errorBox');
    if (!box) return;
    box.textContent = message;
    box.hidden = false;
  }

  function hideError() {
    const box = $('#errorBox');
    if (!box) return;
    box.hidden = true;
    box.textContent = '';
  }

  // ------------------------------------------------------------------ dates

  const pad2 = (n) => String(n).padStart(2, '0');
  const WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const WEEKDAYS_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  function todayStr() {
    const d = new Date();
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  }
  function parseYmd(ymd) {
    const [y, m, d] = String(ymd).split('-').map(Number);
    return new Date(y, (m || 1) - 1, d || 1);
  }
  function fmtDay(ymd) {
    const d = parseYmd(ymd);
    return `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]} ${d.getFullYear()}`;
  }
  function fmtDayWeekday(ymd) {
    const d = parseYmd(ymd);
    return `${WEEKDAYS_SHORT[d.getDay()]} ${fmtDay(ymd)}`;
  }
  function fmtWeekdayDay(ymd) {
    const d = parseYmd(ymd);
    return `${WEEKDAYS_SHORT[d.getDay()]} ${d.getDate()}`;
  }
  function fmtMonthYear(ymd) {
    const d = parseYmd(ymd);
    return `${MONTHS_SHORT[d.getMonth()]} ${d.getFullYear()}`;
  }
  function fmtLong(ymd) {
    const d = parseYmd(ymd);
    return `${WEEKDAYS_LONG[d.getDay()]} ${d.getDate()} ${MONTHS_LONG[d.getMonth()]} ${d.getFullYear()}`;
  }
  function fmtStamp(iso) {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}, ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  }
  function fmtMinutes(mins) {
    const m = Math.max(0, Math.round(Number(mins) || 0));
    if (m < 60) return `${m} min`;
    const hh = Math.floor(m / 60);
    const mm = m % 60;
    return mm ? `${hh} h ${mm} min` : `${hh} h`;
  }
  function fmtCompactMinutes(mins) {
    const m = Math.max(0, Math.round(Number(mins) || 0));
    if (m < 60) return `${m} min`;
    return `${(m / 60).toFixed(1)} h`;
  }
  function daysBetween(fromYmd, toYmd) {
    const a = parseYmd(fromYmd);
    const b = parseYmd(toYmd);
    return Math.round(
      (Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 86400000,
    );
  }
  function relativeDay(target, base) {
    const diff = daysBetween(base, target);
    if (diff === 0) return 'today';
    if (diff === 1) return 'tomorrow';
    if (diff > 1) return `in ${diff} days`;
    if (diff === -1) return 'yesterday';
    return `${-diff} days ago`;
  }

  // --------------------------------------------------------------- operator

  const OP_KEY = 'mad.operator';
  function getOperator() {
    try {
      return localStorage.getItem(OP_KEY) || '';
    } catch (_) {
      return '';
    }
  }
  function setOperator(value) {
    try {
      localStorage.setItem(OP_KEY, value);
    } catch (_) {
      /* storage unavailable - keep in-memory only */
    }
  }
  function bindOperator() {
    const input = $('#operatorInput');
    if (!input) return;
    input.value = getOperator();
    input.addEventListener('input', () => setOperator(input.value.trim()));
  }
  function operatorValue() {
    const input = $('#operatorInput');
    return (input ? input.value : getOperator()).trim();
  }

  // --------------------------------------------------------- shared renderers

  let planPromise = null;
  function loadPlan() {
    if (!planPromise) {
      planPromise = api('/api/plan')
        .then((res) => res.plan)
        .catch((err) => {
          planPromise = null;
          throw err;
        });
    }
    return planPromise;
  }

  const RESULT_TONE = { Pass: 'pill-ok', 'Follow-up': 'pill-warn', Fail: 'pill-bad', 'Not applicable': 'pill-muted' };

  function resultPill(result) {
    return h('span', { class: `pill ${RESULT_TONE[result] || 'pill-muted'}` }, result);
  }
  function cadencePill(cadence) {
    return h('span', { class: 'pill pill-teal' }, cadence);
  }
  function setBar(barEl, pct, tone) {
    if (!barEl) return;
    let span = barEl.querySelector('span');
    if (!span) {
      span = document.createElement('span');
      barEl.append(span);
    }
    span.style.width = `${Math.max(0, Math.min(100, Number(pct) || 0))}%`;
    barEl.classList.remove('is-ok', 'is-warn', 'is-bad');
    if (tone) barEl.classList.add(`is-${tone}`);
  }
  function toneFor(pct, target = 95) {
    if (pct >= target) return 'ok';
    if (pct >= target * 0.7) return 'warn';
    return 'bad';
  }
  function splitAcceptance(text) {
    const s = String(text || '');
    const match = /^([\s\S]*?)\s*Acceptance:\s*([\s\S]+)$/.exec(s);
    if (!match) return { procedure: s.trim(), acceptance: '' };
    return { procedure: match[1].trim(), acceptance: match[2].trim() };
  }
  function emptyState(title, text) {
    return h('div', { class: 'empty' }, h('b', null, title), text ? h('span', null, text) : null);
  }
  function fact(label, value) {
    return h('div', null, h('dt', null, label), h('dd', null, value));
  }

  // ============================================================ DAILY page

  function initDaily() {
    bindOperator();
    const datePicker = $('#datePicker');
    const todayBtn = $('#todayBtn');
    let currentDate = todayStr();
    let dayData = null;
    let plan = null;
    let loadSeq = 0;
    let busy = false;
    datePicker.value = currentDate;

    async function load() {
      const seq = ++loadSeq;
      hideError();
      try {
        const [planData, day] = await Promise.all([loadPlan(), api(`/api/day?date=${encodeURIComponent(currentDate)}`)]);
        if (seq !== loadSeq) return;
        plan = planData;
        dayData = day;
        render();
      } catch (err) {
        if (seq !== loadSeq) return;
        showError(`Could not load daily maintenance data: ${err.message}`);
      }
    }

    async function toggleTask(task, btn) {
      if (busy) return;
      busy = true;
      btn.disabled = true;
      try {
        let res;
        if (task.done && task.entry) {
          res = await api(`/api/log/${encodeURIComponent(task.entry.id)}`, { method: 'DELETE' });
          toast(`${task.id} completion removed`);
        } else {
          res = await api('/api/log', {
            method: 'POST',
            body: { date: currentDate, taskId: task.id, result: 'Pass', performedBy: operatorValue(), minutes: task.minutes },
          });
          toast(`${task.id} marked done and logged`);
        }
        dayData = res.day;
        busy = false;
        render();
      } catch (err) {
        busy = false;
        btn.disabled = false;
        toast(err.message, true);
      }
    }

    async function removeEntry(entry) {
      if (busy) return;
      busy = true;
      try {
        const res = await api(`/api/log/${encodeURIComponent(entry.id)}`, { method: 'DELETE' });
        dayData = res.day;
        toast(`Removed ${entry.id}`);
      } catch (err) {
        toast(err.message, true);
      }
      busy = false;
      if (dayData) render();
    }

    function renderTask(task) {
      const { procedure, acceptance } = splitAcceptance(task.procedure);
      const btn = h('button', {
        class: `btn btn-sm done-btn ${task.done ? 'btn-done' : 'btn-secondary'}`,
        type: 'button',
        'aria-pressed': task.done ? 'true' : 'false',
        onclick: () => toggleTask(task, btn),
      }, task.done ? '✓ Done — undo' : 'Mark done');
      const entry = task.entry;
      return h('article', { class: `task-card${task.done ? ' is-done' : ''}` },
        h('div', { class: 'task-head' },
          h('div', { class: 'task-idline' }, task.id, cadencePill(task.cadence), h('span', { class: 'pill pill-muted' }, `Owner ${task.owner}`)),
          btn,
        ),
        h('h3', { class: 'task-title' }, task.title),
        h('div', { class: 'task-meta' },
          h('span', null, h('b', null, `${task.minutes} min`), ' planned'),
          h('span', null, 'Scope: ', h('b', null, task.scope)),
          h('span', null, 'Change control: ', h('b', null, task.changeControl)),
        ),
        h('p', { class: 'task-proc' }, procedure),
        acceptance ? h('p', { class: 'acceptance' }, h('b', null, 'Acceptance: '), acceptance) : null,
        entry ? h('div', { class: 'entry-line' },
          h('span', null, `Logged ${entry.id}`),
          resultPill(entry.result),
          h('span', null, `${fmtMinutes(entry.minutes)}${entry.performedBy ? ` · by ${entry.performedBy}` : ''} · ${fmtStamp(entry.updatedAt || entry.createdAt)}`),
          entry.notes ? h('span', null, `— ${entry.notes}`) : null,
        ) : null,
        h('details', { class: 'more' },
          h('summary', null, 'Evidence & change control'),
          h('p', null, h('b', null, 'Evidence: '), task.evidence),
          h('p', null, h('b', null, 'Change control: '), task.changeControl),
        ),
      );
    }

    function renderQuickCard() {
      const ol = $('#quickCard');
      if (!ol || !plan) return;
      ol.replaceChildren(...plan.quickDailyCard.map((text) => h('li', null, text)));
    }

    function renderDayLog() {
      const box = $('#dayLog');
      const entries = dayData.log || [];
      if (!entries.length) {
        box.replaceChildren(emptyState('No entries for this date', 'Mark a daily task done, or log any task from Preventive Maintenance.'));
        return;
      }
      const taskTitles = new Map(plan.tasks.map((t) => [t.id, t.title]));
      box.replaceChildren(...entries.map((entry) => h('div', { class: 'daylog-item' },
        resultPill(entry.result),
        h('div', { class: 'grow' },
          h('b', null, `${entry.id} · ${entry.taskId} — ${taskTitles.get(entry.taskId) || entry.taskId}`),
          h('small', null,
            `${fmtMinutes(entry.minutes)}${entry.performedBy ? ` · by ${entry.performedBy}` : ''} · ${fmtStamp(entry.updatedAt || entry.createdAt)}`
            + `${entry.notes ? ` · ${entry.notes}` : ''}${entry.followUpIssue ? ` · Follow-up: ${entry.followUpIssue}` : ''}`),
        ),
        h('button', {
          class: 'btn btn-ghost btn-sm',
          type: 'button',
          title: `Remove ${entry.id}`,
          'aria-label': `Remove log entry ${entry.id}`,
          onclick: () => removeEntry(entry),
        }, 'Remove'),
      )));
    }

    function render() {
      const d = dayData.daily;
      $('#statDone').textContent = String(d.done);
      $('#statTotal').textContent = String(d.total);
      setBar($('#statDoneBar'), d.pct, d.pct === 100 ? 'ok' : d.done > 0 ? 'warn' : null);
      $('#statDoneSub').textContent = d.done === d.total ? 'All daily tasks complete' : `${d.pct}% complete · ${d.total - d.done} remaining`;
      $('#statPlanned').textContent = fmtMinutes(d.plannedMinutes);
      $('#statRecorded').textContent = fmtMinutes(d.recordedMinutes);
      const logCount = dayData.log.length;
      $('#statRecordedSub').textContent = logCount ? `${logCount} log entr${logCount === 1 ? 'y' : 'ies'} on this date` : 'No log entries yet';
      const dailyCadence = plan.cadenceSummary.find((c) => c.cadence === 'Daily');
      if (dailyCadence) {
        $('#statCadence').textContent = `${dailyCadence.occurrences} days`;
        $('#statCadenceSub').textContent = `${dailyCadence.annualHoursRounded.toFixed(1)} h/yr planned · ${dailyCadence.minutesPerCycle} min per day`;
      }
      $('#taskDateLabel').textContent = `${fmtLong(currentDate)}${currentDate === todayStr() ? ' (today)' : ''}`;
      const pill = $('#taskStatusPill');
      const allDone = d.total > 0 && d.done === d.total;
      pill.textContent = allDone ? 'All done' : `${d.done} of ${d.total} done`;
      pill.className = `pill ${allDone ? 'pill-ok' : 'pill-teal'}`;
      $('#taskList').replaceChildren(...d.tasks.map((task) => renderTask(task)));
      renderQuickCard();
      renderDayLog();
    }

    datePicker.addEventListener('change', () => {
      if (!datePicker.value) {
        datePicker.value = currentDate;
        return;
      }
      currentDate = datePicker.value;
      load();
    });
    todayBtn.addEventListener('click', () => {
      currentDate = todayStr();
      datePicker.value = currentDate;
      load();
    });

    load();
  }

  // ========================================================= DAILY CHECKING

  function initChecking() {
    bindOperator();
    const datePicker = $('#datePicker');
    const todayBtn = $('#todayBtn');
    const note = $('#shiftNote');
    let currentDate = todayStr();
    let day = null;
    let history = [];
    let loadSeq = 0;
    let busy = false;
    let notesDirty = false;
    datePicker.value = currentDate;

    note.addEventListener('input', () => {
      notesDirty = true;
      $('#noteStatus').textContent = 'Unsaved changes';
    });

    async function load() {
      const seq = ++loadSeq;
      hideError();
      try {
        const res = await api(`/api/checks?date=${encodeURIComponent(currentDate)}&days=14`);
        if (seq !== loadSeq) return;
        day = res.day;
        history = res.history;
        notesDirty = false;
        render();
      } catch (err) {
        if (seq !== loadSeq) return;
        showError(`Could not load daily checking data: ${err.message}`);
      }
    }

    function setBulkDisabled(disabled) {
      $('#markAllBtn').disabled = disabled;
      $('#resetBtn').disabled = disabled;
    }

    async function toggleCheck(item, input) {
      if (busy) {
        renderList();
        return;
      }
      busy = true;
      input.disabled = true;
      try {
        const res = await api('/api/checks', {
          method: 'POST',
          body: { date: currentDate, itemId: item.id, done: input.checked, by: operatorValue() },
        });
        day = res.day;
        history = res.history;
        busy = false;
        render();
      } catch (err) {
        busy = false;
        toast(err.message, true);
        if (day) renderList();
      }
    }

    async function bulkSet(done) {
      if (busy || !day) return;
      const targets = day.items.filter((item) => item.done !== done);
      if (!targets.length) {
        toast(done ? 'All checks are already done' : 'Nothing to reset for this date');
        return;
      }
      busy = true;
      setBulkDisabled(true);
      try {
        for (const item of targets) {
          const res = await api('/api/checks', {
            method: 'POST',
            body: { date: currentDate, itemId: item.id, done, by: operatorValue() },
          });
          day = res.day;
          history = res.history;
        }
        toast(done ? 'All quick checks marked done' : 'Quick card reset for this date');
      } catch (err) {
        toast(err.message, true);
      }
      busy = false;
      setBulkDisabled(false);
      render();
    }

    async function saveNote() {
      const btn = $('#saveNoteBtn');
      btn.disabled = true;
      try {
        const res = await api('/api/checks/note', { method: 'POST', body: { date: currentDate, notes: note.value } });
        day = res.day;
        history = res.history;
        notesDirty = false;
        render();
        $('#noteStatus').textContent = day.notes ? 'Saved' : 'Note cleared';
        toast(day.notes ? 'Shift note saved' : 'Shift note cleared');
      } catch (err) {
        toast(err.message, true);
      }
      btn.disabled = false;
    }

    function renderList() {
      $('#checkList').replaceChildren(...day.items.map((item) => {
        const input = h('input', {
          class: 'check-input',
          type: 'checkbox',
          id: `chk-${item.id}`,
          ...(item.done ? { checked: true } : {}),
        });
        input.addEventListener('change', () => toggleCheck(item, input));
        return h('label', { class: `check-item${item.done ? ' is-done' : ''}`, for: `chk-${item.id}` },
          input,
          h('span', { class: 'check-body' },
            h('span', { class: 'check-title' },
              h('span', { class: 'check-id' }, item.id),
              h('span', null, item.title),
              item.done ? h('span', { class: 'pill pill-ok' }, 'Verified') : null,
            ),
            h('span', { class: 'check-text' }, item.text),
            item.done ? h('span', { class: 'check-stamp' }, `✓ ${fmtStamp(item.at)}${item.by ? ` · ${item.by}` : ''}`) : null,
          ),
        );
      }));
    }

    function renderHistory() {
      const body = $('#historyBody');
      const rows = [...history].reverse().map((d) => {
        const dateBtn = h('button', {
          class: 'link-btn',
          type: 'button',
          title: `Open ${fmtDayWeekday(d.date)}`,
          onclick: () => {
            currentDate = d.date;
            datePicker.value = d.date;
            load();
          },
        }, fmtDayWeekday(d.date));
        const status = d.pct === 100
          ? h('span', { class: 'pill pill-ok' }, 'Complete')
          : d.active
            ? h('span', { class: 'pill pill-warn' }, 'Partial')
            : h('span', { class: 'pill pill-muted' }, 'Not started');
        return h('tr', null,
          h('td', null, h('div', { class: 'table-date' },
            dateBtn,
            d.date === todayStr() ? h('span', { class: 'pill pill-teal' }, 'Today') : null,
            d.date === currentDate ? h('span', { class: 'pill pill-info' }, 'Viewing') : null,
          )),
          h('td', { class: 'num' }, `${d.done} / ${d.total}`),
          h('td', null, h('div', { class: 'row-inline' },
            h('div', { class: 'bar mini-bar' }, h('span', { style: `width:${d.pct}%` })),
            h('span', null, `${d.pct}%`),
          )),
          h('td', null, status),
        );
      });
      body.replaceChildren(...rows);
    }

    function render() {
      const activeDays = history.filter((hDay) => hDay.active);
      const avg = activeDays.length ? Math.round(activeDays.reduce((sum, hDay) => sum + hDay.pct, 0) / activeDays.length) : null;
      const fullDays = activeDays.filter((hDay) => hDay.pct === 100).length;

      $('#statChecked').textContent = String(day.done);
      $('#statCheckTotal').textContent = String(day.total);
      setBar($('#statCheckedBar'), day.pct, day.pct === 100 ? 'ok' : day.done > 0 ? 'warn' : null);
      $('#statCheckedSub').textContent = day.done === day.total ? 'All quick checks verified' : `${day.pct}% of shift-start checks`;
      $('#statAvg14').textContent = avg === null ? '—' : `${avg}%`;
      $('#statAvg14Sub').textContent = activeDays.length ? `Across ${activeDays.length} recorded day${activeDays.length === 1 ? '' : 's'}` : 'No recorded days yet';
      $('#statFull14').textContent = String(fullDays);
      $('#statActive14').textContent = `${activeDays.length} day${activeDays.length === 1 ? '' : 's'}`;

      $('#checkDateLabel').textContent = `${fmtLong(currentDate)}${currentDate === todayStr() ? ' (today)' : ''}`;
      const pill = $('#checkStatusPill');
      pill.textContent = day.pct === 100 ? 'Complete' : day.done ? 'In progress' : 'Not started';
      pill.className = `pill ${day.pct === 100 ? 'pill-ok' : day.done ? 'pill-warn' : 'pill-teal'}`;
      $('#checkProgressText').textContent = `${day.done} of ${day.total} checks complete (${day.pct}%)`;

      renderList();
      renderHistory();
      if (!notesDirty) {
        note.value = day.notes;
        $('#noteStatus').textContent = day.notes ? 'Saved note on file' : 'No note for this date';
      }
    }

    datePicker.addEventListener('change', () => {
      if (!datePicker.value) {
        datePicker.value = currentDate;
        return;
      }
      currentDate = datePicker.value;
      load();
    });
    todayBtn.addEventListener('click', () => {
      currentDate = todayStr();
      datePicker.value = currentDate;
      load();
    });
    $('#markAllBtn').addEventListener('click', () => bulkSet(true));
    $('#resetBtn').addEventListener('click', () => bulkSet(false));
    $('#saveNoteBtn').addEventListener('click', saveNote);

    load();
  }

  // =================================================== PREVENTIVE page

  function initPreventive() {
    let plan = null;
    let events = [];
    let logEntries = [];
    let year = 2027;
    let cadenceFilter = 'All';
    let calFilter = 'All';
    let searchTerm = '';
    const openTasks = new Set();

    const roleNames = new Map();
    function roleLabel(code) {
      return roleNames.get(code) ? `${code} — ${roleNames.get(code)}` : code;
    }

    async function refreshLog() {
      logEntries = (await api('/api/log')).entries;
    }

    async function load() {
      hideError();
      try {
        const planData = await loadPlan();
        plan = planData;
        year = plan.meta.planYear;
        for (const role of plan.roles) roleNames.set(role.code, role.name);
        const [calRes, logRes] = await Promise.all([api(`/api/calendar?year=${year}`), api('/api/log')]);
        events = calRes.events;
        logEntries = logRes.entries;
        $('#csvLink').href = `/api/calendar.csv?year=${year}`;
        $('#icsLink').href = `/api/calendar.ics?year=${year}`;
        renderStats();
        renderChips();
        renderSchedule();
        renderCalendarAll();
      } catch (err) {
        showError(`Could not load the preventive maintenance data: ${err.message}`);
      }
    }

    function renderStats() {
      $('#statTasks').textContent = String(plan.totals.tasks);
      $('#statTasksSub').textContent = `Across ${plan.cadenceSummary.length} cadences · six-step daily card`;
      $('#statWindows').textContent = String(events.length);
      $('#statWindowsSub').textContent = `Dated windows in ${year} · local plant time`;
      $('#statHours').textContent = `${plan.totals.annualHoursRounded.toFixed(1)} h`;
      $('#statAvg').textContent = `${plan.totals.perMonthHours.toFixed(1)} h`;
      $('#statAvgSub').textContent = `${plan.totals.perWeekHours.toFixed(1)} h/week · ${plan.totals.annualHoursRounded.toFixed(1)} h/year`;
    }

    function renderChips() {
      const cadenceCounts = new Map(plan.cadenceSummary.map((c) => [c.cadence, c.tasks]));
      const cadenceItems = [['All', plan.totals.tasks], ...plan.cadenceSummary.map((c) => [c.cadence, cadenceCounts.get(c.cadence) || 0])];
      $('#cadenceChips').replaceChildren(...cadenceItems.map(([name, count]) => h('button', {
        class: `chip${cadenceFilter === name ? ' is-active' : ''}`,
        type: 'button',
        'aria-pressed': cadenceFilter === name ? 'true' : 'false',
        onclick: () => {
          cadenceFilter = name;
          renderChips();
          renderSchedule();
        },
      }, name, h('span', { class: 'count' }, String(count)))));

      const calCounts = new Map();
      for (const ev of events) calCounts.set(ev.cadence, (calCounts.get(ev.cadence) || 0) + 1);
      const calItems = [['All', events.length], ...plan.cadenceSummary.filter((c) => c.calendar).map((c) => [c.cadence, calCounts.get(c.cadence) || 0])];
      $('#calChips').replaceChildren(...calItems.map(([name, count]) => h('button', {
        class: `chip${calFilter === name ? ' is-active' : ''}`,
        type: 'button',
        'aria-pressed': calFilter === name ? 'true' : 'false',
        onclick: () => {
          calFilter = name;
          renderChips();
          renderCalendarList();
        },
      }, name, h('span', { class: 'count' }, String(count)))));
    }

    function buildLogForm(task) {
      const idp = `log-${task.id}`;
      const dateInput = h('input', { class: 'input', type: 'date', id: `${idp}-date`, name: 'date', required: true, value: todayStr() });
      const resultSelect = h('select', { class: 'select', id: `${idp}-result`, name: 'result' },
        ...plan.results.map((r) => h('option', { value: r, ...(r === 'Pass' ? { selected: true } : {}) }, r)),
      );
      const minutesInput = h('input', { class: 'input', type: 'number', id: `${idp}-minutes`, name: 'minutes', min: '0', max: '600', step: '1', value: String(task.minutes) });
      const byInput = h('input', { class: 'input', type: 'text', id: `${idp}-by`, name: 'performedBy', maxlength: '80', autocomplete: 'name', placeholder: 'Your name', value: getOperator() });
      const evidenceInput = h('input', { class: 'input', type: 'text', id: `${idp}-evidence`, name: 'evidence', maxlength: '300', placeholder: 'Log entry, CI run, screenshot…' });
      const followInput = h('input', { class: 'input', type: 'text', id: `${idp}-followup`, name: 'followUpIssue', maxlength: '300', placeholder: 'Issue link or note (optional)' });
      const notesInput = h('input', { class: 'input', type: 'text', id: `${idp}-notes`, name: 'notes', maxlength: '1000', placeholder: 'Notes (optional)' });
      const field = (label, input, extraClass) => h('label', { class: `field${extraClass ? ` ${extraClass}` : ''}`, for: input.id }, label, input);

      const form = h('form', { class: 'logform', novalidate: true },
        h('p', { class: 'logform-title' }, 'Record a completion'),
        h('div', { class: 'logform-grid' },
          field('Date', dateInput),
          field('Result', resultSelect),
          field('Minutes', minutesInput),
          field('Performed by', byInput),
          field('Evidence', evidenceInput),
          field('Follow-up issue', followInput),
          field('Notes', notesInput, 'wide'),
        ),
        h('div', { class: 'logform-actions' },
          h('button', { class: 'btn btn-primary btn-sm', type: 'submit' }, 'Save log entry'),
          h('span', { class: 'logform-hint' }, 'One entry per task and date — saving again updates it. Only a “Pass” marks the task as done.'),
        ),
      );

      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        const submitBtn = form.querySelector('button[type="submit"]');
        if (!dateInput.value) {
          toast('Choose a date for the log entry', true);
          return;
        }
        const payload = {
          date: dateInput.value,
          taskId: task.id,
          result: resultSelect.value,
          minutes: minutesInput.value === '' ? task.minutes : Number(minutesInput.value),
          performedBy: byInput.value,
          evidence: evidenceInput.value,
          followUpIssue: followInput.value,
          notes: notesInput.value,
        };
        submitBtn.disabled = true;
        try {
          const res = await api('/api/log', { method: 'POST', body: payload });
          openTasks.add(task.id);
          toast(res.created ? `Logged ${task.id} as “${res.entry.result}” (${res.entry.id})` : `Updated ${res.entry.id} for ${task.id}`);
          await refreshLog();
          renderSchedule();
        } catch (err) {
          toast(err.message, true);
          submitBtn.disabled = false;
        }
      });
      return form;
    }

    function renderTaskCard(task, cadenceInfo) {
      const lastPass = logEntries.find((e) => e.taskId === task.id && e.result === 'Pass');
      const latest = logEntries.find((e) => e.taskId === task.id);
      const annualHours = (task.minutes * cadenceInfo.occurrences) / 60;
      const { procedure, acceptance } = splitAcceptance(task.procedure);

      const details = h('details', { class: 'sched-card', dataset: { taskId: task.id } });
      details.open = openTasks.has(task.id);
      details.addEventListener('toggle', () => {
        if (details.open) openTasks.add(task.id);
        else openTasks.delete(task.id);
      });

      details.append(
        h('summary', null,
          h('span', { class: 'sched-main' },
            h('span', { class: 'sched-idline' }, task.id, cadencePill(task.cadence), h('span', { class: 'pill pill-muted' }, `Owner ${task.owner}`)),
            h('span', { class: 'sched-title' }, task.title),
          ),
          h('span', { class: 'sched-side' },
            latest && latest.result !== 'Pass' ? resultPill(latest.result) : null,
            h('span', { class: `pill ${lastPass ? 'pill-ok' : 'pill-muted'}` }, lastPass ? `Last pass: ${fmtDay(lastPass.date)}` : 'No pass logged yet'),
            h('span', null, `${task.minutes} min · ${cadenceInfo.occurrences}×/yr`),
            h('span', { class: 'chev', 'aria-hidden': 'true' }, '▸'),
          ),
        ),
        h('div', { class: 'sched-body' },
          h('div', { class: 'proc-block' },
            h('div', { class: 'proc-label' }, 'Procedure'),
            h('p', { class: 'proc-text' }, procedure),
          ),
          acceptance ? h('div', { class: 'proc-block' },
            h('div', { class: 'proc-label' }, 'Acceptance criteria'),
            h('p', { class: 'proc-text' }, acceptance),
          ) : null,
          h('dl', { class: 'facts' },
            fact('Scope', task.scope),
            fact('Owner', roleLabel(task.owner)),
            fact('Effort', `${task.minutes} min/cycle · ${annualHours.toFixed(1)} h/yr`),
            fact('Occurrences', `${cadenceInfo.occurrences}/yr · ${cadenceInfo.countNote}`),
            fact('Evidence', task.evidence),
            fact('Change control', task.changeControl),
          ),
          buildLogForm(task),
        ),
      );
      return details;
    }

    function renderSchedule() {
      const list = $('#scheduleList');
      const term = searchTerm.trim().toLowerCase();
      const matches = plan.tasks.filter((t) => {
        if (cadenceFilter !== 'All' && t.cadence !== cadenceFilter) return false;
        if (!term) return true;
        return [t.id, t.title, t.scope, t.owner, t.procedure, t.evidence, t.cadence].some((v) => String(v).toLowerCase().includes(term));
      });
      $('#scheduleCountPill').textContent = `${matches.length} of ${plan.totals.tasks} tasks`;
      if (!matches.length) {
        list.replaceChildren(emptyState('No tasks match', 'Try a different cadence filter or clear the search box.'));
        return;
      }
      const groups = cadenceFilter === 'All'
        ? plan.cadenceSummary.map((c) => ({ cadence: c, tasks: matches.filter((t) => t.cadence === c.cadence) })).filter((g) => g.tasks.length)
        : [{ cadence: plan.cadenceSummary.find((c) => c.cadence === cadenceFilter), tasks: matches }];

      const nodes = [];
      for (const group of groups) {
        const c = group.cadence;
        nodes.push(h('div', { class: 'group-head' },
          h('h3', null, `${c.cadence} — ${group.tasks.length} task${group.tasks.length === 1 ? '' : 's'} · ${c.minutesPerCycle} min/cycle`),
          h('p', null, `${c.occurrences}× per year · ${c.annualHoursRounded.toFixed(1)} h/yr · ${c.window}`),
        ));
        for (const task of group.tasks) nodes.push(renderTaskCard(task, c));
      }
      list.replaceChildren(...nodes);
    }

    function eventRow(ev, today, compact) {
      if (compact) {
        const d = parseYmd(ev.startDate);
        const inProgress = ev.startDate <= today && ev.endDate >= today;
        return h('div', { class: 'next-item' },
          h('div', { class: 'date-badge', 'aria-hidden': 'true' }, h('b', null, String(d.getDate())), h('span', null, MONTHS_SHORT[d.getMonth()])),
          h('div', { class: 'next-body' },
            h('b', null, ev.title),
            h('small', null, `${fmtDayWeekday(ev.startDate)} · ${ev.startTime}–${ev.endTime} · ${inProgress ? 'in progress' : relativeDay(ev.startDate, today)} · ${ev.effort} min`),
          ),
          cadencePill(ev.cadence),
        );
      }
      const isPast = ev.endDate < today;
      return h('div', { class: `cal-event${isPast ? ' is-past' : ''}`, title: ev.window },
        h('div', { class: 'cal-date' },
          h('b', null, fmtWeekdayDay(ev.startDate)),
          h('small', null, ev.startDate !== ev.endDate ? `to ${fmtDay(ev.endDate)}` : fmtMonthYear(ev.startDate)),
        ),
        h('div', { class: 'cal-time' }, `${ev.startTime}–${ev.endTime}`, ev.days > 1 ? h('small', { class: 'block-note' }, `${ev.days} days`) : null),
        h('div', { class: 'cal-body' },
          h('b', null, ev.title),
          h('small', null, `${ev.idsText} · Lead ${ev.lead} · ${ev.effort} min`),
        ),
        cadencePill(ev.cadence),
      );
    }

    function renderNextWindows() {
      const box = $('#nextWindows');
      const today = todayStr();
      const upcoming = events.filter((e) => e.endDate >= today).slice(0, 3);
      if (!upcoming.length) {
        box.replaceChildren(emptyState(`No upcoming windows in ${year}`, 'The plan year has ended — generate next year’s calendar with build-calendar.mjs.'));
        return;
      }
      box.replaceChildren(...upcoming.map((ev) => eventRow(ev, today, true)));
    }

    function renderCalendarList() {
      const box = $('#calendarList');
      const today = todayStr();
      const filtered = events.filter((e) => calFilter === 'All' || e.cadence === calFilter);
      if (!filtered.length) {
        box.replaceChildren(emptyState('No windows', 'No maintenance windows match this filter.'));
        return;
      }
      const byMonth = new Map();
      for (const ev of filtered) {
        const key = ev.startDate.slice(0, 7);
        if (!byMonth.has(key)) byMonth.set(key, []);
        byMonth.get(key).push(ev);
      }
      const todayMonth = today.slice(0, 7);
      const firstKey = byMonth.keys().next().value;
      const openKey = byMonth.has(todayMonth) ? todayMonth : firstKey;
      const months = [...byMonth.entries()].map(([key, list]) => {
        const [y, m] = key.split('-').map(Number);
        const effort = list.reduce((sum, ev) => sum + (Number(ev.effort) || 0), 0);
        return h('details', { class: 'month', ...(key === openKey ? { open: true } : {}) },
          h('summary', null,
            h('span', null, `${MONTHS_LONG[m - 1]} ${y}`),
            h('span', { class: 'month-count' }, `${list.length} window${list.length === 1 ? '' : 's'}`),
            h('span', { class: 'month-effort' }, `${effort} min planned`),
          ),
          h('div', { class: 'cal-list' }, ...list.map((ev) => eventRow(ev, today, false))),
        );
      });
      box.replaceChildren(...months);
    }

    function renderCalendarAll() {
      $('#calSummary').textContent = `${events.length} dated windows in ${year} · local plant time · daily checks are routine and not calendar events`;
      renderChips();
      renderNextWindows();
      renderCalendarList();
    }

    const searchInput = $('#taskSearch');
    let searchTimer = null;
    searchInput.addEventListener('input', () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        searchTerm = searchInput.value;
        if (plan) renderSchedule();
      }, 120);
    });

    load();
  }

  // ================================================== OVERALL page

  function initOverall() {
    const refreshBtn = $('#refreshBtn');
    let plan = null;
    let data = null;
    let loading = false;

    function legendItem(color, label, value) {
      return h('li', null,
        h('span', { class: 'dot', style: `background:${color}` }),
        h('span', null, label),
        h('b', null, String(value)),
      );
    }

    function tile({ label, value, sub, barPct, tone, cardTone }) {
      return h('article', { class: `stat-card${cardTone ? ` is-${cardTone}` : ''}` },
        h('div', { class: 'stat-label' }, label),
        h('div', { class: 'stat-value' }, value),
        typeof barPct === 'number'
          ? h('div', { class: `bar${tone && barPct > 0 ? ` is-${tone}` : ''}` }, h('span', { style: `width:${Math.max(0, Math.min(100, barPct))}%` }))
          : null,
        h('p', { class: 'stat-sub' }, sub),
      );
    }

    function render() {
      const d = data;
      const dm = d.todayStatus.dailyMaintenance;
      const dc = d.todayStatus.dailyChecking;
      const cal = d.calendar;
      const log = d.log;
      const eff = d.effort;
      const chk = d.checks;

      $('#asOf').textContent = `Updated ${fmtStamp(d.generatedAt)} · data date ${fmtDay(d.today)}`;

      // ---- KPI tiles
      $('#kpiGrid').replaceChildren(
        tile({
          label: 'Daily maintenance · today',
          value: [String(dm.done), h('small', null, ` / ${dm.total}`)],
          sub: dm.done === dm.total ? `All done · ${fmtMinutes(dm.plannedMinutes)} planned` : `${dm.pct}% complete · ${fmtMinutes(dm.plannedMinutes)} planned`,
          barPct: dm.pct,
          tone: dm.done === dm.total ? 'ok' : dm.done ? 'warn' : null,
          cardTone: dm.done === dm.total ? 'ok' : null,
        }),
        tile({
          label: 'Daily checking · today',
          value: [String(dc.done), h('small', null, ` / ${dc.total}`)],
          sub: dc.done === dc.total ? 'Quick card complete' : `${dc.pct}% of shift-start checks`,
          barPct: dc.pct,
          tone: dc.done === dc.total ? 'ok' : dc.done ? 'warn' : null,
          cardTone: dc.done === dc.total ? 'ok' : null,
        }),
        tile({
          label: 'Windows covered',
          value: cal.completionPct === null ? '—' : [String(cal.completionPct), h('small', null, '%')],
          sub: cal.due > 0 ? `${cal.covered} of ${cal.due} due windows · ${cal.overdue} overdue` : `No windows due yet · ${cal.upcoming} upcoming`,
          barPct: cal.completionPct === null ? null : cal.completionPct,
          tone: cal.completionPct === null ? null : toneFor(cal.completionPct),
          cardTone: cal.completionPct !== null && cal.completionPct < 95 ? 'warn' : cal.completionPct !== null ? 'ok' : null,
        }),
        tile({
          label: 'Tasks with a Pass record',
          value: [String(d.tasks.withPass), h('small', null, ` / ${d.tasks.total}`)],
          sub: `${log.pass} pass entr${log.pass === 1 ? 'y' : 'ies'} logged`,
          barPct: Math.round((d.tasks.withPass / d.tasks.total) * 100),
          tone: d.tasks.withPass ? 'ok' : null,
          cardTone: null,
        }),
        tile({
          label: 'Recorded effort',
          value: fmtCompactMinutes(log.minutes),
          sub: `${log.total} log entr${log.total === 1 ? 'y' : 'ies'} total · ${fmtCompactMinutes(log.minutesThisYear)} in ${d.planYear}`,
          barPct: null,
          tone: null,
          cardTone: null,
        }),
        tile({
          label: 'Follow-ups logged',
          value: String(log.followUps),
          sub: `${log.followUp} follow-up · ${log.fail} fail result${log.fail === 1 ? '' : 's'}`,
          barPct: null,
          tone: null,
          cardTone: log.followUps > 0 ? 'warn' : null,
        }),
      );

      // ---- 14-day trend
      $('#trendSub').textContent = chk.activeDays14
        ? `${chk.avgPct14}% average over ${chk.activeDays14} recorded day${chk.activeDays14 === 1 ? '' : 's'} · ${chk.fullDays14} perfect day${chk.fullDays14 === 1 ? '' : 's'}`
        : 'No daily checks recorded in the last 14 days';
      const trendCols = chk.last14.map((day) => {
        const p = parseYmd(day.date);
        const fillClass = `trend-fill${day.pct === 0 ? ' is-zero' : day.pct === 100 ? ' is-full' : ''}`;
        return h('div', {
          class: `trend-col${day.date === d.today ? ' is-today' : ''}`,
          title: `${fmtDayWeekday(day.date)} — ${day.done}/${day.total} checks (${day.pct}%)${day.active ? '' : ' · no activity'}`,
        },
          h('div', { class: 'trend-track' }, h('div', { class: fillClass, style: `height:${Math.max(day.pct, day.active ? 4 : 0)}%` })),
          h('span', { class: 'trend-label' }, String(p.getDate())),
        );
      });
      $('#trendChart').replaceChildren(h('div', {
        class: 'trend',
        role: 'img',
        'aria-label': `Daily check completion for the last 14 days ending ${fmtDay(d.today)}. Average ${chk.avgPct14 === null ? 'not available' : `${chk.avgPct14} percent`}.`,
      }, ...trendCols));

      // ---- calendar coverage
      const total = cal.total || 1;
      const p1 = ((cal.covered / total) * 100).toFixed(2);
      const p2 = (((cal.covered + cal.overdue) / total) * 100).toFixed(2);
      const donut = h('div', {
        class: 'donut',
        style: `background: conic-gradient(var(--ok) 0 ${p1}%, var(--bad) ${p1}% ${p2}%, #DDE7EA ${p2}% 100%)`,
        role: 'img',
        'aria-label': `Calendar coverage: ${cal.covered} covered, ${cal.overdue} overdue, ${cal.upcoming} upcoming of ${cal.total} windows`,
      }, h('div', { class: 'donut-hole' }, h('b', null, String(cal.total)), h('span', null, 'windows')));
      const legend = h('ul', { class: 'legend' },
        legendItem('var(--ok)', 'Covered', cal.covered),
        legendItem('var(--bad)', 'Overdue', cal.overdue),
        legendItem('#B9CBD1', 'Upcoming', cal.upcoming),
      );
      $('#calStatusSub').textContent = cal.completionPct === null
        ? `${cal.year} · no windows are due yet (${cal.total} scheduled)`
        : `${cal.year} · ${cal.completionPct}% of due windows covered (${cal.covered}/${cal.due}) · target ≥ 95%`;
      $('#calendarStatus').replaceChildren(h('div', { class: 'donut-wrap' }, donut, legend));

      if (!cal.next.length) {
        $('#nextList').replaceChildren(emptyState('No upcoming windows', `All ${cal.year} windows are in the past.`));
      } else {
        $('#nextList').replaceChildren(...cal.next.slice(0, 4).map((ev) => {
          const dt = parseYmd(ev.startDate);
          const rel = ev.inProgress ? 'in progress' : relativeDay(ev.startDate, d.today);
          return h('div', { class: 'next-item' },
            h('div', { class: 'date-badge', 'aria-hidden': 'true' }, h('b', null, String(dt.getDate())), h('span', null, MONTHS_SHORT[dt.getMonth()])),
            h('div', { class: 'next-body' },
              h('b', null, ev.title),
              h('small', null, `${fmtDayWeekday(ev.startDate)} · ${ev.startTime}–${ev.endTime} · ${rel} · ${ev.effort} min`),
            ),
            cadencePill(ev.cadence),
          );
        }));
      }

      // ---- effort by cadence
      const maxHours = Math.max(...eff.cadence.map((c) => c.annualHours), 1);
      $('#effortChart').replaceChildren(...eff.cadence.map((c) => h('div', { class: 'effort-item' },
        h('div', { class: 'effort-row' },
          h('span', { class: 'effort-name' }, c.cadence),
          h('div', { class: 'effort-track', role: 'img', 'aria-label': `${c.cadence}: ${c.annualHoursRounded.toFixed(1)} hours per year` },
            h('div', { class: 'effort-fill', style: `width:${((c.annualHours / maxHours) * 100).toFixed(1)}%` }),
          ),
          h('span', { class: 'effort-val' }, `${c.annualHoursRounded.toFixed(1)} h/yr`),
        ),
        h('div', { class: 'effort-note' }, `${c.tasks} task${c.tasks === 1 ? '' : 's'} · ${c.minutesPerCycle} min/cycle · ${c.occurrences}×/yr · ${c.doneTasks}/${c.tasks} with a Pass log`),
      )));
      $('#effortTotal').replaceChildren(
        h('b', null, `${eff.annualHoursRounded.toFixed(1)} h/year`),
        ` planned · ${eff.perMonthHours.toFixed(1)} h/month · ${eff.perWeekHours.toFixed(1)} h/week (excludes corrective work)`,
      );

      // ---- recent activity
      if (!log.recent.length) {
        $('#recentList').replaceChildren(emptyState('No maintenance recorded yet', 'Mark daily tasks done on Daily Maintenance or log a completion from Preventive Maintenance.'));
      } else {
        $('#recentList').replaceChildren(...log.recent.map((e) => h('div', { class: 'activity-item' },
          resultPill(e.result),
          h('div', { class: 'grow' },
            h('b', null, `${e.taskId} — ${e.taskTitle}`),
            h('small', null,
              `${fmtDayWeekday(e.date)} · ${fmtMinutes(e.minutes)}${e.performedBy ? ` · by ${e.performedBy}` : ''}`
              + `${e.notes ? ` · ${e.notes}` : ''}${e.followUpIssue ? ` · Follow-up: ${e.followUpIssue}` : ''}`),
          ),
        )));
      }
      $('#recentSub').textContent = log.total
        ? `Latest ${Math.min(log.total, 6)} of ${log.total} maintenance log entr${log.total === 1 ? 'y' : 'ies'}`
        : 'Latest maintenance log entries';

      // ---- plan-driven tables
      if (plan) {
        $('#kpiTable').replaceChildren(...plan.kpis.map((k) => h('tr', null,
          h('td', null, k.kpi),
          h('td', null, k.target),
          h('td', null, k.frequency),
          h('td', null, k.owner),
        )));
        const ratingClass = { High: 'pill-bad', Medium: 'pill-warn', Low: 'pill-muted' };
        $('#riskSub').textContent = `${d.risks.total} risks tracked · high ${d.risks.high} · medium ${d.risks.medium} · low ${d.risks.low}`;
        $('#riskPills').replaceChildren(
          h('span', { class: 'pill pill-bad' }, `High ${d.risks.high}`),
          h('span', { class: 'pill pill-warn' }, `Medium ${d.risks.medium}`),
          h('span', { class: 'pill pill-muted' }, `Low ${d.risks.low}`),
        );
        $('#riskList').replaceChildren(...plan.risks.map((r) => h('div', { class: 'risk-item', title: `Cause: ${r.cause}\nMitigation: ${r.mitigation}` },
          h('span', { class: `pill ${ratingClass[r.rating] || 'pill-muted'}` }, r.rating),
          h('div', { class: 'grow' },
            h('b', null, r.id), ' ', r.risk,
            h('small', null, `Owner ${r.owner} · Review ${r.review} · Mitigation: ${r.mitigation}`),
          ),
        )));
      }
    }

    async function load(manual) {
      if (loading) return;
      loading = true;
      refreshBtn.disabled = true;
      if (manual) refreshBtn.textContent = 'Refreshing…';
      try {
        const [overview, planData] = await Promise.all([api('/api/overview'), loadPlan()]);
        data = overview;
        plan = planData;
        hideError();
        render();
        if (manual) toast('Dashboard refreshed');
      } catch (err) {
        showError(`Could not refresh the dashboard: ${err.message}`);
      }
      loading = false;
      refreshBtn.disabled = false;
      refreshBtn.textContent = 'Refresh';
    }

    refreshBtn.addEventListener('click', () => load(true));
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') load(false);
    });
    setInterval(() => {
      if (document.visibilityState === 'visible') load(false);
    }, 30000);

    load(false);
  }

  // ------------------------------------------------------------------- boot

  const page = document.body.dataset.page;
  if (page === 'daily') initDaily();
  else if (page === 'checking') initChecking();
  else if (page === 'preventive') initPreventive();
  else if (page === 'overall') initOverall();
})();
