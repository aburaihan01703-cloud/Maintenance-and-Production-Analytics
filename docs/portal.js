'use strict';
/*
 * IMM Portal — hash routing for the landing page and sub-menus.
 * Routes: #daily, #checking, #preventive, #development, #dc-imm,
 *         #dc-chiller, #dc-air, #dc-power
 */
(function () {
  const landing = document.getElementById('landing');
  const panels = Array.from(document.querySelectorAll('.sub-panel'));
  const panelIds = new Set(panels.map((p) => p.id));
  const baseTitle = 'IMM Portal — Maintenance & Production Analytics';

  function currentRoute() {
    const raw = (location.hash || '').replace(/^#/, '');
    if (!raw) return '';
    try { return decodeURIComponent(raw); } catch (err) { return raw; }
  }

  function render() {
    const route = currentRoute();
    const target = route && panelIds.has(route) ? document.getElementById(route) : null;

    panels.forEach((p) => p.classList.remove('show'));
    landing.hidden = true;

    if (target) {
      // Force a style flush so the panel's entrance animation replays each visit.
      void target.offsetWidth;
      target.classList.add('show');
      const heading = target.querySelector('.sub-title');
      const label = heading ? heading.textContent.replace(/\s+/g, ' ').trim() : 'Module';
      document.title = label + ' · IMM Portal';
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
    if (ev.key === 'Escape' && currentRoute()) go('');
  });

  window.addEventListener('hashchange', render);
  window.addEventListener('popstate', render);
  render();
})();
