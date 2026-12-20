'use strict';
/**
 * Application shell: builds the long-lived core services once (createCore) and
 * the DOM shell per opening of the plugin (createApp). Views are created lazily
 * the first time they are visited and receive the shared `ctx`.
 */
const { h, clear, createScope } = require('./dom');
const { icon } = require('./icons');
const C = require('./components');
const { applyTheme, watchHost } = require('./theme');
const { createEvaluator } = require('./evaluator');
const { createSettings } = require('../modules/settings');
const { createPatternManager } = require('../modules/patterns');
const { createHistory } = require('../modules/history');
const { createWorkspace } = require('../modules/workspace');
const { createProgress } = require('../modules/progress');
const { createRunner } = require('../core/runner');
const { LESSONS } = require('../data/lessons');
const { reportError } = require('../modules/events');
const CSS = require('./style.css');

const VIEWS = {
  dashboard: () => require('./views/dashboard'),
  test: () => require('./views/workspace'),
  library: () => require('./views/library'),
  learn: () => require('./views/learn'),
  patterns: () => require('./views/patterns'),
  compare: () => require('./views/compare'),
  replace: () => require('./views/replace'),
  generator: () => require('./views/generator'),
  history: () => require('./views/history'),
  settings: () => require('./views/settings'),
};

const NAV_MAIN = [
  { id: 'dashboard', label: 'Home', icon: 'home' },
  { id: 'test', label: 'Test', icon: 'flask' },
  { id: 'library', label: 'Library', icon: 'layers' },
  { id: 'learn', label: 'Learn', icon: 'book' },
];
const NAV_MORE = [
  { id: 'patterns', label: 'My patterns', icon: 'star', sub: 'Saved patterns, import and export' },
  { id: 'compare', label: 'Compare', icon: 'compare', sub: 'Two patterns on the same text' },
  { id: 'replace', label: 'Replace', icon: 'replace', sub: 'Preview search and replace' },
  { id: 'generator', label: 'Builder', icon: 'wand', sub: 'Generate a pattern from options' },
  { id: 'history', label: 'History', icon: 'history', sub: 'Recently tested patterns' },
  { id: 'settings', label: 'Settings', icon: 'settings', sub: 'Theme, evaluation, data' },
];
const TITLES = { dashboard: 'Regex Studio', test: 'Tester', library: 'Library & templates', learn: 'Learn regex', patterns: 'My patterns', compare: 'Compare', replace: 'Replace', generator: 'Pattern builder', history: 'History', settings: 'Settings' };

/** Long-lived services shared across openings of the UI. */
function createCore(storage) {
  const settings = createSettings(storage);
  const runner = createRunner({ timeoutMs: settings.get('timeoutMs'), maxInput: settings.get('maxInput'), maxMatches: settings.get('maxMatches') });
  const core = {
    storage, settings, runner,
    patterns: createPatternManager(storage),
    history: createHistory(storage, () => settings.get('historyLimit')),
    workspace: createWorkspace(storage, () => settings.get('defaultFlags')),
    progress: createProgress(storage, LESSONS.map((l) => l.id)),
    evaluator: null,
    ui: { resultTab: 'matches', selected: 0, libraryCat: null, libraryQuery: '', libraryOpen: null },
    dispose() { core.workspace.dispose(); runner.dispose(); },
  };
  core.evaluator = createEvaluator(runner, settings);
  return core;
}

function createApp(core, integration, hooks) {
  hooks = hooks || {};
  const scope = createScope();
  const mode = hooks.mode || (hooks.overlayClose ? 'overlay' : 'page');
  const standalone = mode === 'overlay';

  const titleEl = h('h1', 'Regex Studio');
  const subEl = h('div.sub', 'Offline regex workspace');
  const logo = h('div.logo');
  logo.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v9M7.6 6.5l8.8 4M16.4 6.5l-8.8 4"/><path d="M5 20h3"/><path d="M12 20h7"/></svg>';
  const themeBtn = h('button.btn.ghost.icon.sm', { 'aria-label': 'Change theme', on: { click: cycleTheme } });
  const closeBtn = standalone ? h('button.btn.ghost.icon.sm', { 'aria-label': 'Close Regex Studio', on: { click: () => hooks.overlayClose() } }, icon('x')) : null;
  const top = h('header.top', logo, h('div.grow', titleEl, subEl), themeBtn, closeBtn);

  const main = h('main.main', { id: 'rs-main' });
  const navInd = h('span.nav-ind');
  const navButtons = {};
  const nav = h('nav.nav', { 'aria-label': 'Sections' }, navInd);
  NAV_MAIN.forEach((n) => nav.appendChild(mkNav(n)));
  nav.appendChild(h('div.nav-sep.rail-only'));
  NAV_MORE.forEach((n) => nav.appendChild(mkNav(n, 'rail-only')));
  const moreBtn = h('button.nav-item.mobile-only', { type: 'button', on: { click: openMore }, 'aria-label': 'More sections' }, icon('more', '', 22), h('span', 'More'));
  nav.appendChild(moreBtn);
  navButtons.__more = moreBtn;

  // The stylesheet lives inside the root so it also applies inside an editor tab's Shadow DOM.
  const styleEl = document.createElement('style');
  styleEl.textContent = CSS;
  const root = h('div.rs-root', { role: 'application', 'aria-label': 'Regex Studio' }, styleEl, h('div.shell', top, h('div.body', main, nav)));
  root.dataset.mode = mode;
  root.dataset.w = 'narrow';
  C.setHost(root);
  C.installRipple(root, scope);

  /* Layout follows the size of the pane we are in, not the window. */
  function widthClass(w) { return w < 520 ? 'narrow' : w < 860 ? 'mid' : w < 980 ? 'wide' : 'xl'; }
  function measure() {
    const w = root.clientWidth || (root.parentNode && root.parentNode.clientWidth) || window.innerWidth;
    if (w) root.dataset.w = widthClass(w);
  }
  function fit() {
    measure();
    if (mode !== 'tab' && mode !== 'panel') return;
    // Only force a pixel height when the host gave us no usable box.
    root.style.height = '';
    if (root.clientHeight < 160) {
      const top = root.getBoundingClientRect().top || 0;
      root.style.height = Math.max(240, window.innerHeight - Math.max(0, top)) + 'px';
    }
  }
  scope.listen(window, 'resize', fit);
  if (typeof ResizeObserver !== 'undefined') {
    let raf = 0;
    const ro = new ResizeObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(measure); });
    ro.observe(root);
    scope.add(() => { cancelAnimationFrame(raf); ro.disconnect(); });
  }
  scope.timeout(fit, 0);
  scope.timeout(fit, 300);

  function mkNav(n, extra) {
    const b = h('button.nav-item' + (extra ? '.' + extra : ''), { type: 'button', 'aria-label': n.label, on: { click: () => navigate(n.id) } }, icon(n.icon, '', 22), h('span', n.label));
    navButtons[n.id] = b;
    return b;
  }

  function paintTheme() {
    const pref = core.settings.get('theme');
    themeBtn.innerHTML = '';
    themeBtn.appendChild(icon(pref === 'dark' ? 'moon' : pref === 'light' ? 'sun' : 'auto'));
    themeBtn.title = 'Theme: ' + pref;
    applyTheme(root, core.settings.all());
  }
  function cycleTheme() {
    const order = ['auto', 'light', 'dark'];
    const next = order[(order.indexOf(core.settings.get('theme')) + 1) % order.length];
    core.settings.set('theme', next);
    C.toast('Theme: ' + next, 'info', 1200);
  }
  paintTheme();
  watchHost(() => applyTheme(root, core.settings.all()), scope);
  const offSettings = core.settings.on((e) => {
    paintTheme();
    if (e.key === 'historyLimit' || e.key === '*') core.history.applyLimit();
  });
  scope.add(offSettings);

  /* ------------------------------------------------------------ routing */
  let current = null; // {id, view}
  let navToken = 0;
  const loaded = {};

  function paintNav(id) {
    Object.keys(navButtons).forEach((k) => navButtons[k].classList.remove('on'));
    const mainIndex = NAV_MAIN.findIndex((n) => n.id === id);
    if (navButtons[id]) navButtons[id].classList.add('on');
    if (mainIndex < 0 && navButtons.__more) navButtons.__more.classList.add('on');
    const idx = mainIndex >= 0 ? mainIndex : 4;
    navInd.style.transform = 'translateX(' + idx * 100 + '%)';
  }

  function openMore() {
    C.sheet({
      title: 'More tools',
      items: NAV_MORE.map((n) => ({ icon: n.icon, label: n.label, sub: n.sub, onClick: () => navigate(n.id) })),
    });
  }

  function navigate(id, params) {
    if (!VIEWS[id]) id = 'dashboard';
    const token = ++navToken;
    C.closeAllDialogs();
    const old = current;
    paintNav(id);
    titleEl.textContent = TITLES[id] || 'Regex Studio';
    subEl.textContent = id === 'dashboard' ? 'Offline regex workspace' : 'Regex Studio';

    const mount = () => {
      if (token !== navToken) return;
      if (old && old.view && old.view.destroy) { try { old.view.destroy(); } catch (e) { reportError(e, 'destroy:' + old.id); } }
      clear(main);
      let view;
      try {
        if (!loaded[id]) loaded[id] = VIEWS[id]();
        view = loaded[id].create(ctx, params || {});
      } catch (e) {
        reportError(e, 'view:' + id);
        view = { el: h('div.view', C.emptyState({ icon: 'alert', title: 'This section could not be opened', text: String(e && e.message ? e.message : e), action: { label: 'Back to home', onClick: () => navigate('dashboard') } })) };
      }
      current = { id, view };
      view.el.classList.add('view');
      main.appendChild(view.el);
      main.scrollTop = 0;
      if (view.onShow) { try { view.onShow(); } catch (e) { reportError(e, 'onShow:' + id); } }
    };
    const leaving = old && old.view && old.view.el && old.view.el.parentNode === main;
    if (leaving && root.dataset.motion !== 'off') { old.view.el.classList.add('leaving'); setTimeout(mount, 120); } else mount();
    if (hooks.onNavigate) hooks.onNavigate(id);
  }

  /* ------------------------------------------------------------ context */
  const ctx = Object.assign({}, core, {
    root, integration, navigate, mode, fit,
    toast: C.toast,
    scope,
    currentView: () => (current ? current.id : null),
    setSubtitle: (t) => { subEl.textContent = t; },
    /** Load a saved or library pattern into the workspace and open the tester. */
    openInTester(rec, opts) {
      opts = opts || {};
      core.workspace.load(rec, { library: !!opts.library, keepText: !!opts.keepText });
      core.history.touchRecent({ id: rec.id, name: rec.name, kind: opts.library ? 'library' : 'pattern', pattern: rec.pattern, flags: rec.flags });
      if (opts.tab) core.ui.resultTab = opts.tab;
      core.ui.selected = 0;
      navigate('test');
    },
  });

  navigate(hooks.initialView || 'dashboard', hooks.initialParams);

  return {
    el: root, ctx, navigate, fit, mode,
    destroy() {
      if (current && current.view && current.view.destroy) { try { current.view.destroy(); } catch (e) { reportError(e, 'destroy'); } }
      scope.dispose();
      C.closeAllDialogs();
      core.workspace.flush();
      if (root.parentNode) root.parentNode.removeChild(root);
    },
  };
}

module.exports = { createCore, createApp, NAV_MAIN, NAV_MORE };
