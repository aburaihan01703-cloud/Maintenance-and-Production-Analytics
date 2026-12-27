(() => {
  'use strict';

  // -------------------------------------------------------------------------
  // Configuration — IMM-01 / Delta DVP-10SX / ONE wire: X0 / 01 pulse per part
  // -------------------------------------------------------------------------

  const HIST_FIELDS = [
    'lastCycleTime',
    'avgCycleTime',
    'throughput',
    'totalParts',
    'liveCycleTime',
    'machineState',
  ];

  const STATE_STEPS = [
    { state: 0, label: 'Idle' },
    { state: 2, label: 'Producing' },
    { state: 7, label: 'Stalled' },
  ];

  const FLAGS = [
    { key: 'partPulse', label: 'X0 Pulse In' },
    { key: 'pulseSeen', label: 'Pulse Seen' },
    { key: 'alarmPulseStall', label: 'Stall Alarm', warn: true },
    { key: 'alarmCycleHigh', label: 'Cycle High Alarm', warn: true },
  ];

  const KPIS = [
    {
      id: 'parts',
      label: 'Total Parts',
      unit: 'pcs',
      cls: 'accent-green',
      value: (s) => fmt(s.values.totalParts, 0),
      sub: (s) => '01 X0 pulse per part · latched in PLC',
    },
    {
      id: 'cycle',
      label: 'Last Cycle Time',
      unit: 's',
      cls: '',
      value: (s) => fmt(s.values.lastCycleTime, 2),
      sub: (s) =>
        `avg ${fmt(s.kpis.avgCycleTime, 2)} s · ${s.kpis.cyclesTracked} cycle${s.kpis.cyclesTracked === 1 ? '' : 's'} tracked`,
    },
    {
      id: 'avg',
      label: 'Avg Cycle Time',
      unit: 's',
      cls: 'accent-violet',
      value: (s) => fmt(s.kpis.avgCycleTime, 2),
      sub: (s) => (s.kpis.cyclesTracked ? `rolling average of last ${s.kpis.cyclesTracked}` : 'waiting for next X0 pulse'),
    },
    {
      id: 'throughput',
      label: 'Throughput',
      unit: 'pcs/h',
      cls: 'accent-green',
      value: (s) => fmt(s.kpis.throughput, 0),
      sub: (s) => `3600 / ${fmt(s.kpis.avgCycleTime, 2)} s average cycle`,
    },
    {
      id: 'rate',
      label: 'Pulse Rate',
      unit: 'pulses/min',
      cls: '',
      value: (s) => fmt(s.kpis.avgCycleTime > 0 ? 60 / s.kpis.avgCycleTime : 0, 1),
      sub: (s) => `60 / ${fmt(s.kpis.avgCycleTime, 2)} s average cycle`,
    },
    {
      id: 'age',
      label: 'Since Last Pulse',
      unit: 's',
      cls: 'accent-orange',
      value: (s) => fmt(s.values.liveCycleTime, 2),
      sub: (s) => 'stall 20.00 s · high cycle 18.00 s',
    },
  ];

  const GAUGES = [
    {
      key: 'lastCycleTime',
      label: 'Last Cycle Time',
      unit: 's',
      max: 25,
      decimals: 2,
      color: '#b388ff',
      warn: 15,
      crit: 18,
    },
    {
      key: 'avgCycleTime',
      label: 'Avg Cycle Time',
      unit: 's',
      max: 25,
      decimals: 2,
      color: '#2fd4ff',
      warn: 15,
      crit: 18,
    },
    {
      key: 'throughput',
      label: 'Throughput',
      unit: 'pcs/h',
      max: 360,
      decimals: 0,
      color: '#2ee6a6',
    },
    {
      key: 'liveCycleTime',
      label: 'Since Last Pulse',
      unit: 's',
      max: 25,
      decimals: 2,
      color: '#ff8a3d',
      warn: 18,
      crit: 20,
    },
  ];

  const LIMITS = [
    {
      key: 'lastCycleTime',
      label: 'Last Cycle Time · D2005',
      unit: 's',
      min: 0,
      max: 25,
      limit: 18,
      decimals: 2,
    },
    {
      key: 'liveCycleTime',
      label: 'Time Since Last Pulse · D2006',
      unit: 's',
      min: 0,
      max: 25,
      limit: 20,
      decimals: 2,
    },
  ];

  const TREND_METRICS = {
    cycle: {
      label: 'Cycle',
      unit: 's',
      decimals: 2,
      series: [
        { key: 'lastCycleTime', label: 'Last Cycle', color: '#b388ff' },
        { key: 'avgCycleTime', label: 'Average (20)', color: '#2fd4ff' },
      ],
    },
    rate: {
      label: 'Rate',
      unit: 'pcs/h',
      decimals: 0,
      series: [{ key: 'throughput', label: 'Throughput', color: '#2ee6a6' }],
    },
    parts: {
      label: 'Parts',
      unit: 'pcs',
      decimals: 0,
      series: [{ key: 'totalParts', label: 'Total Parts', color: '#4da3ff' }],
    },
    age: {
      label: 'Pulse Age',
      unit: 's',
      decimals: 2,
      series: [{ key: 'liveCycleTime', label: 'Since Last Pulse', color: '#ff8a3d' }],
    },
  };

  const TREND_RANGES = [
    { sec: 60, label: '1m' },
    { sec: 300, label: '5m' },
    { sec: 900, label: '15m' },
  ];

  const ARC_D = 'M 44.85 155.15 A 78 78 0 1 1 155.15 155.15';
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const DEFAULTS = {
    mode: 'sim',
    transport: 'serial',
    serialPort: 'COM3',
    baud: 9600,
    dataBits: 8,
    parity: 'none',
    stopBits: 1,
    slaveId: 1,
    host: '192.168.1.100',
    port: 502,
    pollMs: 500,
  };

  // -------------------------------------------------------------------------
  // State + element cache
  // -------------------------------------------------------------------------

  const state = {
    snapshot: null,
    meta: null,
    history: [],
    lastHistoryT: 0,
    trendMetric: 'cycle',
    trendRange: 60,
    search: '',
    ws: null,
    wsOpen: false,
    latestSpeed: 0,
    spinOffset: 0,
    spinAngle: 0,
    lastAnimT: 0,
    reconnectDelay: 1200,
  };

  const els = {};

  function cacheEls() {
    const ids = [
      'connPill',
      'connText',
      'sourceInfo',
      'clock',
      'settingsBtn',
      'stateChip',
      'phaseSteps',
      'flags',
      'kpis',
      'mimic',
      'movingMold',
      'screwAssembly',
      'screwSpin',
      'driveRotor',
      'nozzleGlow',
      'mimCycleTime',
      'mimLastCycle',
      'mimAvgCycle',
      'mimTotalParts',
      'gauges',
      'trendMetric',
      'trendRange',
      'trendCanvas',
      'trendLegend',
      'temps',
      'activeAlarmCount',
      'alarmActive',
      'alarmHistory',
      'signalSearch',
      'signalsBody',
      'footerInfo',
      'settingsDialog',
      'settingsForm',
      'settingsClose',
      'settingsCancel',
      'settingsSave',
      'settingsError',
      'setMode',
      'setTransport',
      'setSlaveId',
      'setPollMs',
      'setSerialPort',
      'setBaud',
      'setDataBits',
      'setParity',
      'setStopBits',
      'setHost',
      'setPort',
      'serialFields',
      'tcpFields',
      'toast',
    ];
    for (const id of ids) els[id] = document.getElementById(id);
    els.trendWrap = els.trendCanvas.parentElement;
  }

  // -------------------------------------------------------------------------
  // Helpers
  // -------------------------------------------------------------------------

  function fmt(v, decimals = 0) {
    if (v === null || v === undefined || typeof v !== 'number' || !Number.isFinite(v)) return '—';
    return v.toLocaleString('en-US', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
  }

  function clamp(v, lo, hi) {
    return Math.min(hi, Math.max(lo, v));
  }

  function clockTime(ts) {
    return new Date(ts).toLocaleTimeString('en-GB', { hour12: false });
  }

  function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, (c) => {
      switch (c) {
        case '&':
          return '&amp;';
        case '<':
          return '&lt;';
        case '>':
          return '&gt;';
        case '"':
          return '&quot;';
        default:
          return '&#39;';
      }
    });
  }

  function svgEl(tag, attrs) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs || {})) el.setAttribute(k, v);
    return el;
  }

  function parityLabel(p) {
    return p === 'even' ? 'E' : p === 'odd' ? 'O' : 'N';
  }

  // -------------------------------------------------------------------------
  // Static UI builders
  // -------------------------------------------------------------------------

  function buildPhaseSteps() {
    els.phaseSteps.innerHTML = STATE_STEPS.map(
      (p) =>
        `<li class="phase-step" data-state="${p.state}"><span class="step-index">${p.state}</span><span class="step-label">${p.label}</span></li>`
    ).join('');
    els.phaseStepEls = Array.from(els.phaseSteps.querySelectorAll('.phase-step'));
  }

  function buildFlags() {
    els.flags.innerHTML = FLAGS.map(
      (f) =>
        `<span class="flag off${f.warn ? ' warn' : ''}" data-key="${f.key}"><span class="flag-dot"></span>${f.label}</span>`
    ).join('');
    els.flagEls = Array.from(els.flags.querySelectorAll('.flag'));
  }

  function buildKpis() {
    els.kpis.innerHTML = KPIS.map(
      (k) => `
      <div class="kpi ${k.cls}" data-id="${k.id}">
        <div class="kpi-label">${k.label}</div>
        <div class="kpi-value"><span class="kpi-num">—</span><span class="kpi-unit">${k.unit}</span></div>
        <div class="kpi-sub">—</div>
      </div>`
    ).join('');
    els.kpiEls = {};
    for (const k of KPIS) {
      const root = els.kpis.querySelector(`.kpi[data-id="${k.id}"]`);
      els.kpiEls[k.id] = {
        num: root.querySelector('.kpi-num'),
        sub: root.querySelector('.kpi-sub'),
      };
    }
  }

  function buildGauges() {
    els.gauges.innerHTML = GAUGES.map(
      (g) => `
      <div class="gauge" data-key="${g.key}">
        <svg viewBox="0 0 200 200" aria-hidden="true">
          <path class="gauge-track" d="${ARC_D}" pathLength="100"></path>
          <path class="gauge-fill" d="${ARC_D}" pathLength="100" style="stroke:${g.color}" stroke-dasharray="0 100"></path>
          <text class="gauge-num" x="100" y="112" text-anchor="middle">—</text>
          <text class="gauge-unit" x="100" y="134" text-anchor="middle">${g.unit}</text>
        </svg>
        <div class="gauge-label">${g.label}</div>
      </div>`
    ).join('');
    els.gaugeEls = {};
    for (const g of GAUGES) {
      const root = els.gauges.querySelector(`.gauge[data-key="${g.key}"]`);
      els.gaugeEls[g.key] = {
        fill: root.querySelector('.gauge-fill'),
        num: root.querySelector('.gauge-num'),
      };
    }
  }

  function buildTemps() {
    els.temps.innerHTML = LIMITS.map(
      (t) => `
      <div class="temp-row" data-key="${t.key}">
        <div class="temp-head">
          <span class="temp-name">${t.label}</span>
          <span class="temp-val"><span class="tv">—</span><small>${t.unit}</small><span class="temp-delta">—</span></span>
        </div>
        <div class="temp-bar">
          <div class="temp-fill" style="width:0%"></div>
          <div class="temp-sp" style="left:0%"></div>
        </div>
      </div>`
    ).join('');
    els.tempEls = {};
    for (const t of LIMITS) {
      const root = els.temps.querySelector(`.temp-row[data-key="${t.key}"]`);
      els.tempEls[t.key] = {
        row: root,
        value: root.querySelector('.tv'),
        delta: root.querySelector('.temp-delta'),
        fill: root.querySelector('.temp-fill'),
        sp: root.querySelector('.temp-sp'),
      };
    }
  }

  function buildTrendControls() {
    els.trendMetric.innerHTML = Object.entries(TREND_METRICS)
      .map(
        ([key, m]) =>
          `<button type="button" data-metric="${key}" class="${key === state.trendMetric ? 'active' : ''}">${m.label}</button>`
      )
      .join('');
    els.trendRange.innerHTML = TREND_RANGES.map(
      (r) =>
        `<button type="button" data-range="${r.sec}" class="${r.sec === state.trendRange ? 'active' : ''}">${r.label}</button>`
    ).join('');
  }

  function initMimic() {
    for (let x = 300; x <= 760; x += 16) {
      els.screwSpin.appendChild(svgEl('line', { x1: x, y1: 166, x2: x + 20, y2: 196 }));
    }
    els.movingMold.style.transform = 'translateX(-44px)';
    els.screwAssembly.style.transform = 'translateX(60px)';
  }

  function buildSignalsTable() {
    if (!state.meta) return;
    els.signalsBody.innerHTML = state.meta.tags
      .map(
        (t) => `
        <tr data-key="${t.key}">
          <td><span class="sig-label">${escapeHtml(t.label)}</span><span class="sig-key">${escapeHtml(t.key)}</span></td>
          <td><span class="sig-address">${escapeHtml(t.address)}</span></td>
          <td class="num"><span class="sig-value dim">—</span></td>
          <td><span class="sig-unit">${escapeHtml(t.unit || '')}</span></td>
          <td><span class="quality stale">—</span></td>
        </tr>`
      )
      .join('');

    els.signalRows = new Map();
    for (const tr of els.signalsBody.querySelectorAll('tr')) {
      els.signalRows.set(tr.dataset.key, {
        tr,
        value: tr.querySelector('.sig-value'),
        quality: tr.querySelector('.quality'),
        text: tr.textContent.toLowerCase(),
      });
    }
    applySignalFilter();
  }

  function applySignalFilter() {
    if (!els.signalRows) return;
    const q = state.search.trim().toLowerCase();
    for (const row of els.signalRows.values()) {
      row.tr.classList.toggle('hidden', !!q && !row.text.includes(q));
    }
  }

  function bindEvents() {
    els.trendMetric.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-metric]');
      if (!btn) return;
      state.trendMetric = btn.dataset.metric;
      for (const b of els.trendMetric.querySelectorAll('button')) {
        b.classList.toggle('active', b === btn);
      }
      drawTrend();
    });

    els.trendRange.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-range]');
      if (!btn) return;
      state.trendRange = Number(btn.dataset.range);
      for (const b of els.trendRange.querySelectorAll('button')) {
        b.classList.toggle('active', b === btn);
      }
      drawTrend();
    });

    els.signalSearch.addEventListener('input', () => {
      state.search = els.signalSearch.value || '';
      applySignalFilter();
    });

    els.settingsBtn.addEventListener('click', openSettings);
    els.settingsClose.addEventListener('click', () => els.settingsDialog.close());
    els.settingsCancel.addEventListener('click', () => els.settingsDialog.close());
    els.settingsDialog.addEventListener('click', (e) => {
      if (e.target === els.settingsDialog) els.settingsDialog.close();
    });
    els.settingsForm.addEventListener('submit', saveSettings);
    els.setTransport.addEventListener('change', toggleTransportFields);
  }

  function toggleTransportFields() {
    const tcp = els.setTransport.value === 'tcp';
    els.serialFields.classList.toggle('hidden', tcp);
    els.tcpFields.classList.toggle('hidden', !tcp);
  }

  // -------------------------------------------------------------------------
  // WebSocket
  // -------------------------------------------------------------------------

  function connectWS() {
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    let ws;
    try {
      ws = new WebSocket(`${proto}://${location.host}/ws`);
    } catch (_) {
      setTimeout(connectWS, state.reconnectDelay);
      return;
    }
    state.ws = ws;

    ws.onopen = () => {
      state.wsOpen = true;
      state.reconnectDelay = 1200;
      renderIfReady();
    };

    ws.onmessage = (ev) => {
      let msg;
      try {
        msg = JSON.parse(ev.data);
      } catch (_) {
        return;
      }

      if (msg.type === 'init') {
        state.meta = msg.meta || null;
        state.history = Array.isArray(msg.history) ? msg.history.slice() : [];
        state.lastHistoryT = state.history.length ? state.history[state.history.length - 1].t : 0;
        if (state.meta) buildSignalsTable();
        if (msg.snapshot) applySnapshot(msg.snapshot);
      } else if (msg.type === 'snapshot') {
        applySnapshot(msg);
      }
    };

    ws.onclose = () => {
      state.wsOpen = false;
      renderIfReady();
      setTimeout(connectWS, state.reconnectDelay);
      state.reconnectDelay = Math.min(5000, state.reconnectDelay + 600);
    };

    ws.onerror = () => {
      try {
        ws.close();
      } catch (_) {
        /* ignore */
      }
    };
  }

  function applySnapshot(snap) {
    if (!snap) return;
    state.snapshot = snap;

    if (snap.connected && snap.values && snap.ts > state.lastHistoryT) {
      const sample = { t: snap.ts };
      for (const f of HIST_FIELDS) {
        const v = snap.values[f];
        sample[f] = typeof v === 'number' && Number.isFinite(v) ? v : null;
      }
      state.history.push(sample);
      state.lastHistoryT = snap.ts;
      trimHistory();
    }
    renderIfReady();
  }

  function trimHistory() {
    if (!state.history.length) return;
    const latest = state.history[state.history.length - 1].t;
    const cutoff = latest - 16 * 60 * 1000;
    while (state.history.length && state.history[0].t < cutoff) state.history.shift();
    if (state.history.length > 5000) state.history.splice(0, state.history.length - 5000);
  }

  // -------------------------------------------------------------------------
  // Rendering
  // -------------------------------------------------------------------------

  function renderIfReady() {
    if (state.snapshot) {
      renderAll(state.snapshot);
    } else {
      renderFooterPlaceholder();
    }
  }

  function renderAll(s) {
    const v = s.values || {};
    renderHeader(s);
    renderStateStrip(s, v);
    renderKpis(s);
    renderMimic(v);
    renderGauges(v);
    renderTemps(v);
    renderAlarms(s);
    renderSignals(s);
    renderFooter(s);
    drawTrend();
  }

  function plcTarget(s) {
    const p = s.plc || {};
    if (p.transport === 'tcp') {
      return `${p.host}:${p.port} · Modbus TCP · slave ${p.slaveId}`;
    }
    return `${p.serialPort} · ${p.baud} ${p.dataBits}${parityLabel(p.parity)}${p.stopBits} · Modbus RTU · slave ${p.slaveId}`;
  }

  function renderHeader(s) {
    const pill = els.connPill;
    const text = els.connText;
    const src = els.sourceInfo;

    if (s.mode === 'sim') {
      pill.className = 'conn-pill ' + (s.connected ? 'sim' : 'down');
      text.textContent = s.connected ? 'SIMULATION' : 'SIM STOPPED';
      src.textContent = 'Simulator · DVP-10SX profile · X0 only · 01 pulse/part';
      pill.title = 'Built-in simulation of the single-wire X0 DVP-10SX profile';
    } else if (s.connected) {
      pill.className = 'conn-pill live';
      text.textContent = 'PLC ONLINE';
      src.textContent = `Delta DVP-10SX · X0 only · ${plcTarget(s)}`;
      src.title = src.textContent;
      pill.title = 'Connected to Delta DVP-10SX (read-only)';
    } else {
      pill.className = 'conn-pill down';
      text.textContent = s.error ? 'PLC OFFLINE' : 'PLC CONNECTING…';
      src.textContent = `Delta DVP-10SX · X0 only · ${plcTarget(s)} · ${s.error || 'connecting…'}`;
      src.title = s.error || 'Connecting';
      pill.title = s.error || 'Connecting to PLC';
    }
  }

  function renderStateStrip(s, v) {
    const st = v.machineState;
    const name = state.meta && state.meta.states && state.meta.states[st] ? state.meta.states[st] : null;
    const chip = els.stateChip;

    if (!s.connected && !s.error) {
      chip.textContent = 'Connecting…';
      chip.className = 'state-chip state-0';
    } else if (name) {
      chip.textContent = name;
      chip.className = `state-chip state-${st}`;
    } else if (typeof st === 'number') {
      chip.textContent = `State ${st}`;
      chip.className = 'state-chip state-0';
    } else {
      chip.textContent = '—';
      chip.className = 'state-chip state-0';
    }

    for (const el of els.phaseStepEls) {
      el.classList.toggle('active', Number(el.dataset.state) === st && s.connected);
    }

    for (const el of els.flagEls) {
      const on = v[el.dataset.key] === true;
      el.classList.toggle('on', on);
      el.classList.toggle('off', !on);
    }
  }

  function renderKpis(s) {
    for (const k of KPIS) {
      const ref = els.kpiEls[k.id];
      if (!ref) continue;
      ref.num.textContent = s.values && Object.keys(s.values).length ? k.value(s) : '—';
      ref.sub.textContent = s.values && Object.keys(s.values).length ? k.sub(s) : '—';
    }
  }

  function renderMimic(v) {
    const producing = v.machineState === 2;

    els.mimCycleTime.textContent = fmt(v.liveCycleTime, 2);
    els.mimLastCycle.textContent = fmt(v.lastCycleTime, 2);
    els.mimAvgCycle.textContent = fmt(v.avgCycleTime, 2);
    els.mimTotalParts.textContent = fmt(v.totalParts, 0);

    // Schematic animation only — the single X0 wire carries no position feedback.
    els.movingMold.style.transform = producing ? 'translateX(0px)' : 'translateX(-44px)';
    els.nozzleGlow.setAttribute('opacity', producing ? '0.38' : '0');
    els.mimic.classList.toggle('injecting', producing);
    state.latestSpeed = producing ? 85 : 0;
  }

  function mimicAnimation(now) {
    const dt = state.lastAnimT ? Math.min(0.05, (now - state.lastAnimT) / 1000) : 0;
    state.lastAnimT = now;
    const spd = state.latestSpeed;

    if (spd > 0.5) {
      state.spinOffset = (((state.spinOffset - spd * dt * 0.16) % 16) + 16) % 16;
      state.spinAngle = (state.spinAngle + spd * dt * 2.4) % 360;
      els.screwSpin.setAttribute('transform', `translate(${state.spinOffset.toFixed(2)} 0)`);
      els.driveRotor.setAttribute('transform', `rotate(${state.spinAngle.toFixed(1)} 639 180)`);
    }
    requestAnimationFrame(mimicAnimation);
  }

  function renderGauges(v) {
    for (const g of GAUGES) {
      const ref = els.gaugeEls[g.key];
      if (!ref) continue;
      const raw = v[g.key];
      const val = typeof raw === 'number' && Number.isFinite(raw) ? raw : null;

      ref.num.textContent = val === null ? '—' : fmt(val, g.decimals);
      const pct = val === null ? 0 : clamp(val / g.max, 0, 1) * 100;
      ref.fill.style.strokeDasharray = `${pct.toFixed(2)} 100`;

      let color = g.color;
      if (val !== null && g.crit && val >= g.crit) color = '#ff4d5e';
      else if (val !== null && g.warn && val >= g.warn) color = '#ffb020';

      ref.fill.style.stroke = color;
      ref.fill.style.filter = `drop-shadow(0 0 5px ${color}88)`;
    }
  }

  function renderTemps(v) {
    for (const t of LIMITS) {
      const ref = els.tempEls[t.key];
      if (!ref) continue;
      const val = typeof v[t.key] === 'number' && Number.isFinite(v[t.key]) ? v[t.key] : null;

      ref.value.textContent = val === null ? '—' : fmt(val, t.decimals);
      ref.sp.style.left = `${(clamp((t.limit - t.min) / (t.max - t.min), 0, 1) * 100).toFixed(1)}%`;
      ref.sp.title = `Alarm limit ${fmt(t.limit, t.decimals)} ${t.unit}`;

      if (val === null) {
        ref.delta.textContent = '';
        ref.delta.className = 'temp-delta';
        ref.fill.style.width = '0%';
        ref.row.className = 'temp-row';
        continue;
      }

      const widthPct = clamp((val - t.min) / (t.max - t.min), 0, 1) * 100;
      ref.fill.style.width = `${widthPct.toFixed(1)}%`;

      const over = val - t.limit;
      const level = over > 0 ? 'crit' : over > -t.limit * 0.06 ? 'warn' : 'ok';
      ref.delta.textContent = over > 0 ? `+${fmt(over, t.decimals)} over` : 'OK';
      ref.delta.className = `temp-delta ${level}`;
      ref.row.className = `temp-row ${level === 'ok' ? '' : level}`.trim();
    }
  }

  function renderAlarms(s) {
    const active = (s.alarms && s.alarms.active) || [];
    const history = (s.alarms && s.alarms.history) || [];
    const hasCrit = active.some((a) => a.severity === 'critical');

    const badge = els.activeAlarmCount;
    badge.textContent = active.length ? `${active.length} active` : 'No alarms';
    badge.className = 'badge ' + (hasCrit ? 'crit' : active.length ? 'warn' : 'ok');

    if (!active.length) {
      els.alarmActive.innerHTML =
        '<div class="alarm-empty"><span>●</span><span>No active alarms — X0 pulses are arriving normally</span></div>';
    } else {
      els.alarmActive.innerHTML = active
        .map(
          (a) => `
          <div class="alarm-item ${a.severity === 'critical' ? 'critical' : 'warning'}">
            <span class="alarm-icon">${a.severity === 'critical' ? '▲' : '●'}</span>
            <div class="alarm-body">
              <div class="alarm-label">${escapeHtml(a.label)}</div>
              <div class="alarm-meta">${escapeHtml(a.code)} · D${2008 + a.bit} · since ${clockTime(a.since)}</div>
            </div>
          </div>`
        )
        .join('');
    }

    if (!history.length) {
      els.alarmHistory.innerHTML = '<div class="history-empty">No alarm events recorded yet.</div>';
    } else {
      els.alarmHistory.innerHTML = history
        .slice(0, 14)
        .map(
          (h) => `
          <div class="history-item">
            <span class="history-left">
              <span class="history-dot ${h.severity === 'critical' ? 'critical' : 'warning'}"></span>
              <span class="history-label">${escapeHtml(h.label)}</span>
            </span>
            <span class="history-time">${clockTime(h.since)} → ${clockTime(h.clearedAt)}</span>
          </div>`
        )
        .join('');
    }
  }

  function renderSignals(s) {
    if (!els.signalRows || !state.meta) return;
    const v = s.values || {};
    const bad = new Set(s.badTags || []);

    for (const tag of state.meta.tags) {
      const row = els.signalRows.get(tag.key);
      if (!row) continue;
      const val = v[tag.key];

      if (tag.type === 'BOOL') {
        if (val === true || val === false) {
          row.value.innerHTML = `<span class="bool-pill ${val ? 'on' : 'off'}">${val ? 'ON' : 'OFF'}</span>`;
          row.value.classList.remove('dim');
        } else {
          row.value.textContent = '—';
          row.value.classList.add('dim');
        }
      } else if (typeof val === 'number' && Number.isFinite(val)) {
        row.value.textContent = fmt(val, tag.decimals || 0);
        row.value.classList.remove('dim');
      } else {
        row.value.textContent = '—';
        row.value.classList.add('dim');
      }

      if (!s.connected) {
        row.quality.className = 'quality stale';
        row.quality.textContent = 'Stale';
      } else if (bad.has(tag.key)) {
        row.quality.className = 'quality bad';
        row.quality.textContent = 'Bad';
      } else {
        row.quality.className = 'quality good';
        row.quality.textContent = 'Good';
      }
    }
  }

  function renderFooter(s) {
    const t = s.ts ? clockTime(s.ts) : '—';
    const tagCount = state.meta && state.meta.tags ? state.meta.tags.length : '—';
    const block = (state.meta && state.meta.blockName) || 'D2000–D2009 · Modbus RTU';
    els.footerInfo.textContent =
      `Poll ${s.pollMs} ms · ${tagCount} signals · ${block} + X0 only · ` +
      `Read-only (no PLC writes) · Last update ${t} · WebSocket ${state.wsOpen ? 'connected' : 'reconnecting…'}`;
  }

  function renderFooterPlaceholder() {
    els.footerInfo.textContent = `Waiting for data · WebSocket ${state.wsOpen ? 'connected' : 'reconnecting…'}`;
  }

  // -------------------------------------------------------------------------
  // Trend chart (canvas)
  // -------------------------------------------------------------------------

  function drawTrend() {
    const canvas = els.trendCanvas;
    if (!canvas) return;
    const wrap = els.trendWrap;
    const W = wrap.clientWidth || 600;
    const H = wrap.clientHeight || 250;
    const dpr = window.devicePixelRatio || 1;

    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
    }

    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    const metric = TREND_METRICS[state.trendMetric];
    const latestT = state.history.length ? state.history[state.history.length - 1].t : Date.now();
    const t0 = latestT - state.trendRange * 1000;
    const samples = state.history.filter((smp) => smp.t >= t0);

    const m = { left: 54, right: 12, top: 12, bottom: 24 };
    const x0 = m.left;
    const x1 = W - m.right;
    const y0 = m.top;
    const y1 = H - m.bottom;
    const plotW = x1 - x0;
    const plotH = y1 - y0;

    let min = Infinity;
    let max = -Infinity;
    for (const smp of samples) {
      for (const se of metric.series) {
        const val = smp[se.key];
        if (typeof val === 'number' && Number.isFinite(val)) {
          if (val < min) min = val;
          if (val > max) max = val;
        }
      }
    }

    ctx.font = '11px Consolas, "Cascadia Mono", monospace';

    if (!Number.isFinite(min)) {
      ctx.fillStyle = '#6f86a6';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(state.meta ? 'Waiting for trend data…' : 'Connecting to server…', W / 2, H / 2);
      els.trendLegend.innerHTML = '';
      return;
    }

    const rawMin = min;
    if (max - min < 1e-9) {
      const bump = Math.max(1, Math.abs(max) * 0.02);
      max += bump;
      min -= bump;
    }
    const pad = (max - min) * 0.12;
    max += pad;
    min -= pad;
    if (rawMin >= 0 && min < 0) min = 0;

    const yTicks = 4;
    ctx.lineWidth = 1;

    for (let i = 0; i <= yTicks; i++) {
      const val = min + ((max - min) * i) / yTicks;
      const y = y1 - (plotH * i) / yTicks;
      ctx.strokeStyle = 'rgba(38, 59, 90, 0.55)';
      ctx.beginPath();
      ctx.moveTo(x0, Math.round(y) + 0.5);
      ctx.lineTo(x1, Math.round(y) + 0.5);
      ctx.stroke();

      ctx.fillStyle = '#6f86a6';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(formatAxis(val, metric.decimals), x0 - 8, y);
    }

    const xTicks = 4;
    for (let i = 0; i <= xTicks; i++) {
      const t = t0 + (state.trendRange * 1000 * i) / xTicks;
      const x = x0 + (plotW * i) / xTicks;
      ctx.strokeStyle = 'rgba(38, 59, 90, 0.32)';
      ctx.beginPath();
      ctx.moveTo(Math.round(x) + 0.5, y0);
      ctx.lineTo(Math.round(x) + 0.5, y1);
      ctx.stroke();

      ctx.fillStyle = '#6f86a6';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(clockTime(t), clamp(x, x0 + 24, x1 - 24), y1 + 8);
    }

    for (const se of metric.series) {
      ctx.strokeStyle = se.color;
      ctx.lineWidth = 2;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.beginPath();

      let started = false;
      let lastPoint = null;
      for (const smp of samples) {
        const val = smp[se.key];
        if (typeof val !== 'number' || !Number.isFinite(val)) {
          started = false;
          continue;
        }
        const x = x0 + ((smp.t - t0) / (state.trendRange * 1000)) * plotW;
        const y = y1 - ((val - min) / (max - min)) * plotH;
        if (!started) {
          ctx.moveTo(x, y);
          started = true;
        } else {
          ctx.lineTo(x, y);
        }
        lastPoint = { x, y };
      }
      ctx.stroke();

      if (lastPoint) {
        ctx.fillStyle = se.color;
        ctx.beginPath();
        ctx.arc(lastPoint.x, lastPoint.y, 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(7, 13, 23, 0.9)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }

    const latest = (state.snapshot && state.snapshot.values) || {};
    els.trendLegend.innerHTML = metric.series
      .map(
        (se) =>
          `<span class="legend-item"><span class="dot" style="background:${se.color}"></span>${se.label} <b>${fmt(
            latest[se.key],
            metric.decimals
          )} ${metric.unit}</b></span>`
      )
      .join('');
  }

  function formatAxis(val, decimals) {
    if (Math.abs(val) >= 1000) {
      return val.toLocaleString('en-US', { maximumFractionDigits: 0 });
    }
    return val.toFixed(decimals);
  }

  // -------------------------------------------------------------------------
  // Settings dialog
  // -------------------------------------------------------------------------

  function fillSettingsForm(settings) {
    if (!settings) return;
    els.setMode.value = settings.mode === 'plc' ? 'plc' : 'sim';
    els.setTransport.value = settings.transport === 'tcp' ? 'tcp' : 'serial';
    els.setSerialPort.value = settings.serialPort || 'COM3';
    els.setBaud.value = String(settings.baud ?? 9600);
    els.setDataBits.value = String(settings.dataBits ?? 8);
    els.setParity.value = settings.parity || 'none';
    els.setStopBits.value = String(settings.stopBits ?? 1);
    els.setSlaveId.value = settings.slaveId ?? 1;
    els.setHost.value = settings.host || '192.168.1.100';
    els.setPort.value = settings.port ?? 502;
    els.setPollMs.value = settings.pollMs ?? 500;
    toggleTransportFields();
  }

  async function openSettings() {
    els.settingsError.textContent = '';
    let settings = null;
    const snap = state.snapshot;
    if (snap && snap.plc) {
      settings = {
        mode: snap.mode,
        ...snap.plc,
        pollMs: snap.pollMs,
      };
    }
    if (!settings) {
      try {
        const res = await fetch('/api/settings');
        const data = await res.json();
        settings = data.settings || null;
      } catch (_) {
        settings = DEFAULTS;
      }
    }
    fillSettingsForm(settings || DEFAULTS);
    els.settingsDialog.showModal();
  }

  async function saveSettings(e) {
    e.preventDefault();
    els.settingsError.textContent = '';

    const mode = els.setMode.value;
    const transport = els.setTransport.value;
    const serialPort = els.setSerialPort.value.trim();
    const baud = Number(els.setBaud.value);
    const dataBits = Number(els.setDataBits.value);
    const parity = els.setParity.value;
    const stopBits = Number(els.setStopBits.value);
    const slaveId = Number(els.setSlaveId.value);
    const host = els.setHost.value.trim();
    const port = Number(els.setPort.value);
    const pollMs = Number(els.setPollMs.value);

    if (!serialPort || /\s/.test(serialPort)) {
      els.settingsError.textContent = 'Enter a valid serial port (for example COM3).';
      return;
    }
    if (!Number.isInteger(baud)) {
      els.settingsError.textContent = 'Select a valid baud rate.';
      return;
    }
    if (![7, 8].includes(dataBits) || ![1, 2].includes(stopBits) || !['none', 'even', 'odd'].includes(parity)) {
      els.settingsError.textContent = 'Serial frame settings are invalid.';
      return;
    }
    if (!Number.isInteger(slaveId) || slaveId < 1 || slaveId > 247) {
      els.settingsError.textContent = 'Slave ID must be an integer between 1 and 247.';
      return;
    }
    if (!host || /\s/.test(host)) {
      els.settingsError.textContent = 'Enter a valid gateway IP address or hostname.';
      return;
    }
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      els.settingsError.textContent = 'TCP port must be an integer between 1 and 65535.';
      return;
    }
    if (!Number.isInteger(pollMs) || pollMs < 200 || pollMs > 10000) {
      els.settingsError.textContent = 'Poll interval must be an integer between 200 and 10000 ms.';
      return;
    }

    els.settingsSave.disabled = true;
    try {
      const res = await fetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode,
          transport,
          serialPort,
          baud,
          dataBits,
          parity,
          stopBits,
          slaveId,
          host,
          port,
          pollMs,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        els.settingsError.textContent = data.error || `Request failed (${res.status})`;
        return;
      }
      els.settingsDialog.close();
      showToast(
        data.applied
          ? 'Connection settings saved — reconnecting to the new data source.'
          : 'Settings unchanged.'
      );
    } catch (err) {
      els.settingsError.textContent = 'Could not reach the dashboard server.';
    } finally {
      els.settingsSave.disabled = false;
    }
  }

  let toastTimer = null;
  function showToast(message, isError) {
    const el = els.toast;
    el.textContent = message;
    el.className = 'toast show' + (isError ? ' error' : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.className = 'toast';
    }, 3200);
  }

  // -------------------------------------------------------------------------
  // Clock + boot
  // -------------------------------------------------------------------------

  function startClock() {
    const tick = () => {
      els.clock.textContent = clockTime(Date.now());
    };
    tick();
    setInterval(tick, 1000);
  }

  function init() {
    cacheEls();
    buildPhaseSteps();
    buildFlags();
    buildKpis();
    buildGauges();
    buildTemps();
    buildTrendControls();
    initMimic();
    bindEvents();
    startClock();

    if (typeof ResizeObserver !== 'undefined') {
      new ResizeObserver(() => drawTrend()).observe(els.trendWrap);
    } else {
      window.addEventListener('resize', drawTrend);
    }

    connectWS();
    requestAnimationFrame(mimicAnimation);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
