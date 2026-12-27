'use strict';

/* OEE Monitor — browser HMI for the S7-1200 OEE simulator.
 * Talks only to the local simulator API (sim/server.js); no external libraries. */

(function () {
  const $ = (id) => document.getElementById(id);
  const clamp = (v, lo = 0, hi = 100) => Math.min(hi, Math.max(lo, Number(v) || 0));
  const fmtNum = (n) => Number(n || 0).toLocaleString('en-US');
  const fmtDur = (sec) => {
    const s = Math.max(0, Math.floor(Number(sec) || 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const ss = s % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
  };
  const esc = (s) =>
    String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const INPUT_META = [
    ['EStop_OK', 'I0.0'], ['DoorClosed', 'I0.1'], ['StartPB', 'I0.2'], ['StopPB', 'I0.3'],
    ['AutoMode', 'I0.4'], ['CycleDone', 'I0.5'], ['PartOK', 'I0.6'], ['FaultActive', 'I0.7'],
    ['MaterialLow', 'I1.0'], ['QualityHold', 'I1.1'], ['PlannedBreak', 'I1.2'],
    ['ShiftStartPB', 'I1.3'], ['ShiftEndPB', 'I1.4'], ['ResetPB', 'I1.5'],
  ];
  const OUTPUT_META = [
    ['RunningLamp', 'Q0.0'], ['UnplannedStopLamp', 'Q0.1'], ['PlannedStopLamp', 'Q0.2'], ['ShiftActiveLamp', 'Q0.3'],
  ];
  const MEM_META = [
    ['Tick1s', 'M20.0'], ['CycleDoneEdge', 'M20.1'], ['CyclePulse', 'M20.2'], ['ResetActive', 'M20.3'],
    ['UnplannedStopEdge', 'M20.4'], ['PlannedStopEdge', 'M20.5'], ['ResetCycleTimer', 'M20.6'],
  ];
  const FALLBACK_REASONS = {
    1: 'Emergency stop', 2: 'Guard door open', 3: 'Machine fault',
    4: 'Material shortage', 5: 'Quality hold', 6: 'Stopped / awaiting start',
  };
  const FALLBACK_SHORT = {
    1: 'E-STOP', 2: 'DOOR OPEN', 3: 'FAULT', 4: 'MATERIAL LOW', 5: 'QUALITY HOLD', 6: 'STOPPED / MANUAL',
  };

  const OEE_CIRC = 2 * Math.PI * 88;

  let state = null;
  let toastTimer = null;
  let lastEventsSig = '';
  let connFails = 0;
  let controlsBusy = false;

  // ----------------------------- helpers -----------------------------
  function toast(msg, isError = false) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.toggle('error', !!isError);
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 3200);
  }

  function setConn(ok) {
    const pill = $('connPill');
    pill.classList.toggle('offline', !ok);
    $('connText').textContent = ok ? 'SIM LIVE' : 'RECONNECTING';
  }

  async function callApi(url, body) {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body || {}),
    });
    let data = null;
    try {
      data = await res.json();
    } catch (_) {
      /* handled below */
    }
    if (!res.ok) throw new Error((data && data.error) || `Request failed (${res.status})`);
    return data;
  }

  function applyState(next) {
    if (!next || !next.db) return;
    state = next;
    connFails = 0;
    setConn(true);
    render(next);
  }

  // ----------------------------- signals panel -----------------------------
  function signalGroup(title, meta, kind) {
    const chips = meta
      .map(
        ([key, addr]) =>
          `<div class="sig ${kind}" data-kind="${kind}" data-key="${key}"><i></i><span class="sig-addr">${addr}</span>` +
          `<span class="sig-name">${key}</span><b>0</b></div>`
      )
      .join('');
    return `<div><div class="sig-group-title">${title}</div><div class="sig-grid">${chips}</div></div>`;
  }

  function initSignals() {
    $('signals').innerHTML =
      signalGroup('Digital inputs · I0.0–I1.5', INPUT_META, 'in') +
      signalGroup('Digital outputs · Q0.0–Q0.3', OUTPUT_META, 'out') +
      signalGroup('Memory bits · MB20', MEM_META, 'mem');
  }

  function updateSignals(s) {
    const src = { in: s.inputs, out: s.outputs, mem: s.mem };
    document.querySelectorAll('#signals .sig').forEach((el) => {
      const kind = el.getAttribute('data-kind');
      const key = el.getAttribute('data-key');
      const val = !!(src[kind] && src[kind][key]);
      el.classList.toggle('on', val);
      el.querySelector('b').textContent = val ? '1' : '0';
    });
  }

  // ----------------------------- renderers -----------------------------
  function renderStateRibbon(s) {
    const d = s.db;
    let key = 'idle';
    let title = 'SHIFT IDLE';
    if (d.shiftActive) {
      if (d.plannedStopActive) { key = 'planned'; title = 'PLANNED STOP'; }
      else if (d.unplannedStop) { key = 'stopped'; title = 'UNPLANNED STOP'; }
      else if (d.machineRunning) { key = 'running'; title = 'RUNNING'; }
      else { key = 'stopped'; title = 'STOPPED'; }
    }
    $('statusRibbon').setAttribute('data-state', key);
    $('stateTitle').textContent = title;

    const badges = [
      ['Shift Active', d.shiftActive, 'cyan'],
      ['Running', d.machineRunning, 'green'],
      ['Unplanned Stop', d.unplannedStop, 'red'],
      ['Planned Stop', d.plannedStopActive, 'violet'],
      ['Ready', d.ready, 'cyan'],
    ];
    $('stateBadges').innerHTML = badges
      .map(([label, on, color]) => `<span class="badge ${on ? 'on ' + color : ''}">${label}</span>`)
      .join('');

    const labels = (s.meta && s.meta.reasons) || FALLBACK_REASONS;
    const shorts = (s.meta && s.meta.reasonShort) || FALLBACK_SHORT;
    const r = d.activeStopReason || d.lastStopReason || 0;
    if (r >= 1 && r <= 6) {
      const active = d.activeStopReason >= 1;
      $('stopInfo').innerHTML =
        `<span class="reason-badge r${r}">${r}</span><b>${esc(shorts[r] || labels[r] || '')}</b>` +
        `<span class="muted" style="color:var(--dim)">· ${active ? 'active now' : 'last stop'}</span>`;
    } else {
      $('stopInfo').innerHTML = '<span style="color:var(--dim)">No stop recorded this shift</span>';
    }

    const target = Number(d.oeeTargetPct) || 0;
    const pill = $('targetPill');
    if (!d.idealCycleValid) {
      pill.className = 'pill warn';
      pill.textContent = 'IDEAL CYCLE INVALID';
    } else if (target <= 0) {
      pill.className = 'pill';
      pill.textContent = 'NO TARGET SET';
    } else if (d.oeeTargetMet) {
      pill.className = 'pill good';
      pill.textContent = 'TARGET MET';
    } else {
      pill.className = 'pill bad';
      pill.textContent = 'BELOW TARGET';
    }
    $('cycleMeta').textContent = `Ideal cycle ${Number(d.idealCycleTimeSec).toFixed(2)} s`;
  }

  function renderOee(s) {
    const d = s.db;
    const oee = clamp(d.oeePct);
    const target = clamp(d.oeeTargetPct);
    const targetRaw = Number(d.oeeTargetPct) || 0;

    let band = 'good';
    if (targetRaw > 0) {
      if (oee >= targetRaw) band = 'good';
      else if (oee >= targetRaw - 12) band = 'warn';
      else band = 'bad';
    } else {
      band = oee >= 85 ? 'good' : oee >= 65 ? 'warn' : 'bad';
    }

    const panel = $('oeePanel');
    panel.setAttribute('data-band', band);
    const arc = $('oeeArc');
    arc.style.strokeDasharray = OEE_CIRC.toFixed(2);
    arc.style.strokeDashoffset = (OEE_CIRC * (1 - oee / 100)).toFixed(2);
    arc.style.stroke = `url(#gauge${band === 'good' ? 'Good' : band === 'warn' ? 'Warn' : 'Bad'})`;

    $('oeeValue').textContent = oee.toFixed(1);
    $('oeeTarget').textContent = targetRaw > 0 ? `${targetRaw.toFixed(1)}%` : 'not set';
    $('oeeTargetFill').style.width = `${oee}%`;
    const mark = $('oeeTargetMark');
    mark.style.display = targetRaw > 0 ? '' : 'none';
    mark.style.left = `${target}%`;

    const gap = $('oeeGap');
    if (targetRaw > 0) {
      const diff = oee - targetRaw;
      gap.textContent = diff >= 0 ? `+${diff.toFixed(1)} pts · target met` : `${Math.abs(diff).toFixed(1)} pts below target`;
      gap.style.color = diff >= 0 ? '#8ff3cb' : band === 'warn' ? '#ffd28d' : '#ffb3bc';
    } else {
      gap.textContent = 'No target set';
      gap.style.color = '';
    }
  }

  function renderFactors(s) {
    const d = s.db;
    const av = clamp(d.availabilityPct);
    const pe = clamp(d.performancePct);
    const qu = clamp(d.qualityPct);

    $('avValue').innerHTML = `${av.toFixed(1)}<small>%</small>`;
    $('avBar').style.width = `${av}%`;
    $('avSub').textContent = `Run ${fmtDur(d.runTimeSec)} / Planned prod ${fmtDur(d.plannedProdTimeSec)}`;

    $('peValue').innerHTML = `${pe.toFixed(1)}<small>%</small>`;
    $('peBar').style.width = `${pe}%`;
    if (!d.idealCycleValid) $('peSub').textContent = 'Ideal cycle time is 0 — set idealCycleTimeSec > 0';
    else if (!d.runTimeSec) $('peSub').textContent = 'No run time yet';
    else $('peSub').textContent = `${fmtNum(d.totalCount)} parts × ${Number(d.idealCycleTimeSec).toFixed(1)} s / Run ${fmtDur(d.runTimeSec)}`;

    $('quValue').innerHTML = `${qu.toFixed(1)}<small>%</small>`;
    $('quBar').style.width = `${qu}%`;
    $('quSub').textContent = d.totalCount > 0
      ? `${fmtNum(d.goodCount)} good / ${fmtNum(d.totalCount)} total`
      : 'No parts counted yet';

    // Loss strip
    $('lossDown').textContent = fmtDur(d.unplannedStopTimeSec);
    const ideal = Math.max(0, Number(d.idealCycleTimeSec) || 0);
    const speedLoss = Math.max(0, Number(d.runTimeSec) - ideal * Number(d.totalCount));
    $('lossSpeed').textContent = fmtDur(speedLoss);
    $('lossQuality').textContent = `${fmtNum(d.rejectCount)} pcs`;
    $('lossQualitySub').textContent = `${Number(d.rejectRatePct).toFixed(2)}% reject rate · ${fmtDur(d.rejectCount * ideal)} ideal time`;
  }

  function renderTime(s) {
    const d = s.db;
    $('tPlanned').textContent = fmtDur(d.plannedTimeSec);
    $('tPpt').textContent = fmtDur(d.plannedProdTimeSec);
    $('tRun').textContent = fmtDur(d.runTimeSec);
    $('tUnplanned').textContent = fmtDur(d.unplannedStopTimeSec);
    $('tPlannedStop').textContent = fmtDur(d.plannedStopTimeSec);
    $('tCurrentStop').textContent = fmtDur(d.currentStopTimeSec);

    const total = Number(d.plannedTimeSec) || 0;
    const share = (v) => (total > 0 ? clamp((Number(v) / total) * 100, 0, 100) : 0);
    $('compRun').style.width = `${share(d.runTimeSec).toFixed(2)}%`;
    $('compUnplanned').style.width = `${share(d.unplannedStopTimeSec).toFixed(2)}%`;
    $('compPlanned').style.width = `${share(d.plannedStopTimeSec).toFixed(2)}%`;

    $('legRun').textContent = fmtDur(d.runTimeSec);
    $('legUnplanned').textContent = fmtDur(d.unplannedStopTimeSec);
    $('legPlanned').textContent = fmtDur(d.plannedStopTimeSec);

    const reasonTime = d.downtimeReason1Sec + d.downtimeReason2Sec + d.downtimeReason3Sec +
      d.downtimeReason4Sec + d.downtimeReason5Sec + d.downtimeReason6Sec;
    const reasonCount = d.stopCountReason1 + d.stopCountReason2 + d.stopCountReason3 +
      d.stopCountReason4 + d.stopCountReason5 + d.stopCountReason6;

    const checks = [
      [Math.abs(total - (d.runTimeSec + d.unplannedStopTimeSec + d.plannedStopTimeSec)) <= 0.01, 'Planned = Run + Unplanned + Planned stop'],
      [Math.abs(reasonTime - d.unplannedStopTimeSec) <= 0.01, 'Σ reason time = Unplanned stop'],
      [d.totalCount === d.goodCount + d.rejectCount, 'Total = Good + Reject'],
      [reasonCount === d.unplannedStopCount, 'Σ reason events = Unplanned stops'],
    ];
    $('integrityChecks').innerHTML = checks
      .map(([ok, label]) => `<span class="check ${ok ? '' : 'bad'}"><b>${ok ? '✓' : '!'}</b>${label}</span>`)
      .join('');
  }

  function renderProduction(s) {
    const d = s.db;
    const total = Number(d.totalCount) || 0;
    const good = Number(d.goodCount) || 0;
    const reject = Number(d.rejectCount) || 0;
    const quality = clamp(d.qualityPct);

    const donut = $('prodDonut');
    donut.classList.toggle('empty', total === 0);
    donut.classList.toggle('reject-only', total > 0 && good === 0);
    const angle = total > 0 ? (quality / 100) * 360 : 0;
    donut.style.setProperty('--good-angle', `${angle.toFixed(2)}deg`);

    $('prodTotal').textContent = fmtNum(total);
    $('pGood').textContent = fmtNum(good);
    $('pReject').textContent = fmtNum(reject);
    $('pRejectRate').textContent = total > 0 ? `${Number(d.rejectRatePct).toFixed(2)} %` : '0.00 %';
    $('pCycle').textContent = `${Number(d.cycleTimeSec).toFixed(2)} s`;
    $('pIdeal').textContent = `${Number(d.idealCycleTimeSec).toFixed(2)} s`;

    const deltaEl = $('pCycleDelta');
    if (total > 0 && d.cycleTimeSec > 0 && d.idealCycleValid) {
      const diff = Number(d.cycleTimeSec) - Number(d.idealCycleTimeSec);
      deltaEl.textContent = `${diff >= 0 ? '+' : ''}${diff.toFixed(2)} s`;
      deltaEl.className = diff <= 0.01 ? 'delta-good' : 'delta-bad';
    } else {
      deltaEl.textContent = '—';
      deltaEl.className = '';
    }

    if (total === 0) {
      $('prodFoot').innerHTML = d.shiftActive
        ? 'No parts counted yet. Pulse <b>Cycle done</b> while the machine is running, or leave the auto part generator on.'
        : 'Shift is idle. Press <b>Start fresh shift</b> or <b>Shift Start</b> to begin a session.';
    } else {
      $('prodFoot').innerHTML =
        `Quality <b>${Number(d.qualityPct).toFixed(1)}%</b> · <b>${fmtNum(good)}</b> good of <b>${fmtNum(total)}</b> parts · ` +
        `reject rate <b>${Number(d.rejectRatePct).toFixed(2)}%</b>`;
    }
  }

  function renderPareto(s) {
    const d = s.db;
    const labels = (s.meta && s.meta.reasons) || FALLBACK_REASONS;
    const shorts = (s.meta && s.meta.reasonShort) || FALLBACK_SHORT;
    const total = Number(d.unplannedStopTimeSec) || 0;

    const rows = [1, 2, 3, 4, 5, 6].map((r) => ({
      r,
      sec: Number(d[`downtimeReason${r}Sec`]) || 0,
      count: Number(d[`stopCountReason${r}`]) || 0,
    }));
    rows.sort((a, b) => b.sec - a.sec || a.r - b.r);

    $('pareto').innerHTML = rows
      .map((row) => {
        const share = total > 0 ? (row.sec / total) * 100 : 0;
        const width = row.sec > 0 ? Math.max(share, 2) : 0;
        return `<div class="pareto-row ${row.sec > 0 ? '' : 'zero'}">
          <div class="pr-label">
            <span class="reason-badge r${row.r}">${row.r}</span>
            <div><b>${esc(shorts[row.r] || labels[row.r] || '')}</b><small>${esc(labels[row.r] || '')}</small></div>
          </div>
          <div class="pr-bar"><i class="r${row.r}" style="width:${width.toFixed(2)}%"></i></div>
          <div class="pr-val"><b>${fmtDur(row.sec)}</b><small>${share.toFixed(1)}% · ${fmtNum(row.count)} stop${row.count === 1 ? '' : 's'}</small></div>
        </div>`;
      })
      .join('');

    $('paretoFoot').innerHTML =
      `Planned downtime <b>${fmtDur(d.plannedStopTimeSec)}</b> across <b>${fmtNum(d.plannedStopCount)}</b> event${d.plannedStopCount === 1 ? '' : 's'} ` +
      `is excluded from OEE. Unplanned stops: <b>${fmtNum(d.unplannedStopCount)}</b> event${d.unplannedStopCount === 1 ? '' : 's'}, ` +
      `<b>${fmtDur(d.unplannedStopTimeSec)}</b> total.`;
  }

  function renderEvents(s) {
    const events = Array.isArray(s.events) ? s.events : [];
    const sig = events.map((e) => `${e.shiftSec}|${e.kind}|${e.text}`).join('\n');
    if (sig === lastEventsSig) return;
    lastEventsSig = sig;
    const box = $('eventLog');
    const prevScroll = box.scrollTop;
    const allowed = new Set(['run', 'good', 'reject', 'stop', 'planned', 'shift', 'sim']);
    if (!events.length) {
      box.innerHTML = '<div style="padding:14px 2px;color:var(--dim);font-size:12px">No events yet.</div>';
      return;
    }
    box.innerHTML = events
      .map((e) => {
        const kind = allowed.has(e.kind) ? e.kind : 'sim';
        return `<div class="ev"><span class="ev-t">${fmtDur(e.shiftSec)}</span><span class="ev-dot ${kind}"></span>` +
          `<span class="ev-x">${esc(e.text)}</span></div>`;
      })
      .join('');
    box.scrollTop = prevScroll > 8 ? prevScroll : 0;
  }

  function renderControls(s) {
    const I = s.inputs;
    document.querySelectorAll('[data-level]').forEach((chk) => {
      const want = !!I[chk.getAttribute('data-level')];
      if (chk.checked !== want) chk.checked = want;
    });
    const auto = $('autoCycleChk');
    if (auto.checked !== !!s.autoCycle) auto.checked = !!s.autoCycle;

    const canCycle = !!s.db.machineRunning;
    [$('btnCycleGood'), $('btnCycleReject')].forEach((btn) => {
      btn.disabled = !canCycle;
      btn.title = canCycle ? 'Pulse CycleDone on the next PLC scan' : 'Machine must be running — CycleDone pulses are ignored while stopped';
    });
  }

  function render(s) {
    const d = s.db;
    $('shiftClock').textContent = fmtDur(s.shiftSec);
    renderStateRibbon(s);
    renderOee(s);
    renderFactors(s);
    renderTime(s);
    renderProduction(s);
    renderPareto(s);
    renderEvents(s);
    renderControls(s);
    updateSignals(s);
  }

  // ----------------------------- action handlers -----------------------------
  async function pulse(key) {
    if (controlsBusy) return;
    controlsBusy = true;
    try {
      applyState(await callApi('/api/pulse', { key }));
    } catch (err) {
      toast(err.message || 'Pulse failed', true);
    } finally {
      controlsBusy = false;
    }
  }

  function bindControls() {
    document.querySelectorAll('[data-pulse]').forEach((btn) => {
      btn.addEventListener('click', () => pulse(btn.getAttribute('data-pulse')));
    });

    document.querySelectorAll('[data-action="fresh"]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (controlsBusy) return;
        controlsBusy = true;
        try {
          applyState(await callApi('/api/sim/fresh-shift', {}));
          toast('Fresh shift sequence started — end, clear, restart (about 1 s).');
        } catch (err) {
          toast(err.message || 'Could not start a fresh shift', true);
        } finally {
          controlsBusy = false;
        }
      });
    });

    document.querySelectorAll('[data-level]').forEach((chk) => {
      chk.addEventListener('change', async () => {
        const key = chk.getAttribute('data-level');
        try {
          applyState(await callApi('/api/input', { key, value: chk.checked }));
        } catch (err) {
          chk.checked = !chk.checked;
          toast(err.message || 'Input change failed', true);
        }
      });
    });

    $('autoCycleChk').addEventListener('change', async (ev) => {
      try {
        applyState(await callApi('/api/sim/auto-cycle', { enabled: ev.target.checked }));
      } catch (err) {
        ev.target.checked = !ev.target.checked;
        toast(err.message || 'Auto-cycle change failed', true);
      }
    });
  }

  // ----------------------------- polling loop -----------------------------
  async function poll() {
    try {
      const res = await fetch('/api/state', { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      applyState(data);
      connFails = 0;
    } catch (_) {
      connFails += 1;
      if (connFails >= 2) {
        setConn(false);
        if (connFails === 3) toast('Simulator server not reachable — retrying…', true);
      }
    } finally {
      setTimeout(poll, 280);
    }
  }

  // ----------------------------- boot -----------------------------
  initSignals();
  bindControls();
  $('oeeArc').style.strokeDasharray = OEE_CIRC.toFixed(2);
  $('oeeArc').style.strokeDashoffset = OEE_CIRC.toFixed(2);
  poll();
})();
