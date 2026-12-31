'use strict';
/*
 * Maintenance Dashboard — hash routing for the landing page and sub-menus.
 * Routes: #daily, #checking, #preventive, #development, #dc-imm,
 *         #dc-chiller, #dc-air, #dc-power
 *
 * The Development route is password protected. Change the password by
 * updating DEV_HASH (SHA-256 hex) and the fallback DEV_KEY values below.
 */
(function () {
  const landing = document.getElementById('landing');
  const panels = Array.from(document.querySelectorAll('.sub-panel'));
  const panelIds = new Set(panels.map((p) => p.id));
  const baseTitle = 'Maintenance Dashboard';

  // ---------- Development access ----------
  // Default password: dev2026  (SHA-256 below; fallback is XOR-masked for old browsers)
  const DEV_HASH = '7691a81c8ebd9e37886813fae57afd0bea83e1d218fb89b1ea8cc90326772322';
  const DEV_KEY = [62, 63, 44, 104, 106, 104, 108];
  const DEV_KEY_MASK = 0x5A;
  let devUnlocked = false;
  let gateOpen = false;

  const gate = document.getElementById('devGate');
  const gateBox = document.getElementById('devGateBox');
  const gateInput = document.getElementById('devGatePassword');
  const gateError = document.getElementById('devGateError');
  const gateToggle = document.getElementById('devGateToggle');
  const gateSubmit = document.getElementById('devGateSubmit');

  function checkPasswordFallback(value) {
    if (typeof value !== 'string' || value.length !== DEV_KEY.length) return false;
    let diff = 0;
    for (let i = 0; i < DEV_KEY.length; i += 1) {
      diff |= ((value.charCodeAt(i) ^ DEV_KEY_MASK) ^ DEV_KEY[i]);
    }
    return diff === 0;
  }

  async function checkPassword(value) {
    if (window.crypto && window.crypto.subtle && window.TextEncoder) {
      try {
        const data = new TextEncoder().encode(value);
        const buf = await window.crypto.subtle.digest('SHA-256', data);
        const hex = Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
        return hex === DEV_HASH;
      } catch (err) {
        // Fall through to the local check below.
      }
    }
    return checkPasswordFallback(value);
  }

  function currentRoute() {
    const raw = (location.hash || '').replace(/^#/, '');
    if (!raw) return '';
    try { return decodeURIComponent(raw); } catch (err) { return raw; }
  }

  // ---------- Password gate modal ----------
  function showGateError(message) {
    gateError.textContent = message;
    gateError.hidden = false;
  }

  function openGate() {
    if (gateOpen) return;
    gateOpen = true;
    gate.hidden = false;
    gateBox.classList.remove('shake');
    gateInput.value = '';
    gateInput.type = 'password';
    gateToggle.classList.remove('revealed');
    gateToggle.setAttribute('aria-label', 'Show password');
    gateToggle.title = 'Show password';
    gateError.hidden = true;
    gateError.textContent = '';
    gateSubmit.disabled = false;
    document.body.classList.add('gate-open');
    requestAnimationFrame(() => gateInput.focus());
  }

  function hideGate() {
    if (!gateOpen && gate.hidden) return;
    gate.hidden = true;
    gateOpen = false;
    document.body.classList.remove('gate-open');
  }

  function cancelGate() {
    if (!gateOpen) return;
    hideGate();
    if (currentRoute() === 'development' && history.replaceState) {
      history.replaceState(null, '', location.pathname + location.search);
      render();
    } else {
      render();
    }
  }

  async function submitGate(ev) {
    ev.preventDefault();
    const value = gateInput.value;
    if (!value) {
      showGateError('Enter the password to continue.');
      gateInput.focus();
      return;
    }
    gateSubmit.disabled = true;
    const ok = await checkPassword(value);
    gateSubmit.disabled = false;
    if (ok) {
      devUnlocked = true;
      hideGate();
      render();
      return;
    }
    showGateError('Incorrect password. Please try again.');
    gateInput.value = '';
    gateInput.focus();
    gateBox.classList.remove('shake');
    void gateBox.offsetWidth;
    gateBox.classList.add('shake');
  }

  gate.addEventListener('click', (ev) => {
    if (ev.target === gate) cancelGate();
  });
  document.getElementById('devGateClose').addEventListener('click', cancelGate);
  document.getElementById('devGateCancel').addEventListener('click', cancelGate);
  document.getElementById('devGateForm').addEventListener('submit', submitGate);
  gateInput.addEventListener('input', () => { gateError.hidden = true; });
  gateToggle.addEventListener('click', () => {
    const reveal = gateInput.type === 'password';
    gateInput.type = reveal ? 'text' : 'password';
    gateToggle.classList.toggle('revealed', reveal);
    const label = reveal ? 'Hide password' : 'Show password';
    gateToggle.setAttribute('aria-label', label);
    gateToggle.title = label;
    gateInput.focus();
  });

  // ---------- Routing ----------
  function render() {
    const route = currentRoute();

    // Leaving Development locks it again, so the password is required on every visit.
    if (route !== 'development') devUnlocked = false;

    if (route === 'development' && !devUnlocked) {
      panels.forEach((p) => p.classList.remove('show'));
      landing.hidden = true;
      void landing.offsetWidth;
      landing.hidden = false;
      landing.removeAttribute('aria-hidden');
      document.title = 'Development Access · Maintenance Dashboard';
      window.scrollTo(0, 0);
      openGate();
      return;
    }

    hideGate();
    const target = route && panelIds.has(route) ? document.getElementById(route) : null;

    panels.forEach((p) => p.classList.remove('show'));
    landing.hidden = true;

    if (target) {
      // Force a style flush so the panel's entrance animation replays each visit.
      void target.offsetWidth;
      target.classList.add('show');
      const heading = target.querySelector('.sub-title');
      const label = heading ? heading.textContent.replace(/\s+/g, ' ').trim() : 'Module';
      document.title = label + ' · Maintenance Dashboard';
    } else {
      document.title = baseTitle;
    }

    if (!target) {
      void landing.offsetWidth;
      landing.hidden = false;
      landing.removeAttribute('aria-hidden');
    } else {
      landing.setAttribute('aria-hidden', 'true');
    }

    window.scrollTo(0, 0);
    if (route && !target && history.replaceState) {
      history.replaceState(null, '', location.pathname + location.search);
    }
  }

  function go(route) {
    const target = route || '';
    const now = currentRoute();
    if (now === target) {
      render();
      return;
    }
    if (!target) {
      if (location.hash) location.hash = '';
      else render();
      return;
    }
    location.hash = target;
  }

  document.querySelectorAll('[data-route]').forEach((el) => {
    el.addEventListener('click', () => go(el.getAttribute('data-route')));
  });

  document.querySelectorAll('[data-back]').forEach((el) => {
    el.addEventListener('click', () => {
      const back = el.getAttribute('data-back');
      go(back === 'landing' ? '' : back);
    });
  });

  document.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Escape') return;
    if (gateOpen) {
      ev.preventDefault();
      cancelGate();
    } else if (currentRoute()) {
      go('');
    }
  });

  window.addEventListener('hashchange', render);
  window.addEventListener('popstate', render);
  render();
})();
