'use strict';
/**
 * Compact panel shown inside Acode's sidebar. It is only a launcher: the full
 * workspace opens in an editor tab. It owns no state beyond what it displays.
 */
const { h, clear, createScope, timeAgo } = require('./dom');
const { icon } = require('./icons');
const { applyTheme, watchHost } = require('./theme');
const CSS = require('./style.css');

function createLauncher(core, actions) {
  const scope = createScope();
  const styleEl = document.createElement('style');
  styleEl.textContent = CSS;
  const body = h('div');
  const root = h('div.rs-root.launcher', { 'data-mode': 'launcher', 'aria-label': 'Regex Studio' }, styleEl, body);

  function act(ic, label, sub, fn) {
    return h('button.l-act', { type: 'button', on: { click: fn } }, icon(ic, '', 20), h('span.grow', label, h('small', sub)));
  }

  function refresh() {
    clear(body);
    applyTheme(root, core.settings.all());
    const hasSel = actions.hasSelection && actions.hasSelection();
    body.appendChild(h('div.l-head', h('div.grow', h('h1', 'Regex Studio'), h('div.sub', 'Offline regex workspace'))));
    body.appendChild(h('button.btn.primary.block', { type: 'button', style: { marginTop: '10px' }, on: { click: () => actions.open() } }, icon('flask', '', 18), 'Open workspace'));
    body.appendChild(h('div.l-sec', { style: { marginTop: '12px' } }, 'Quick actions'));
    const list = h('div.col', { style: { gap: '6px', marginTop: '6px' } });
    list.appendChild(act('flask', 'Test selection', hasSel ? 'Use the selected editor text' : 'Select text in a file first', () => actions.testSelection()));
    list.appendChild(act('layers', 'Template library', 'Email, URL, dates and more', () => actions.open({ view: 'library' })));
    list.appendChild(act('book', 'Learn regex', 'Short lessons with challenges', () => actions.open({ view: 'learn' })));
    body.appendChild(list);
    const recent = core.history.recent().slice(0, 3);
    if (recent.length) {
      body.appendChild(h('div.l-sec', { style: { marginTop: '12px' } }, 'Recent'));
      const rl = h('div.col', { style: { gap: '6px', marginTop: '6px' } });
      recent.forEach((r) => rl.appendChild(act('history', r.name, (r.pattern ? '/' + r.pattern.slice(0, 24) + '/' : '') + ' · ' + timeAgo(r.time), () => actions.openRecent(r))));
      body.appendChild(rl);
    }
  }

  refresh();
  watchHost(() => applyTheme(root, core.settings.all()), scope);
  scope.add(core.history.onRecent(() => refresh()));

  return {
    el: root,
    refresh,
    dispose() { scope.dispose(); if (root.parentNode) root.parentNode.removeChild(root); },
  };
}

module.exports = { createLauncher };
