'use strict';
/** History of tested patterns. */
const { h, clear, createScope, plural, timeAgo, truncate } = require('../dom');
const { icon } = require('../icons');
const C = require('../components');

function create(ctx) {
  const scope = createScope();
  const listEl = h('div.col.stagger');
  const head = h('span.xs.muted');

  function paint() {
    clear(listEl);
    const items = ctx.history.list();
    head.textContent = ctx.settings.get('historyLimit') === 0 ? 'History is switched off in Settings.' : plural(items.length, 'entry', 'entries') + ' · keeps the latest ' + ctx.settings.get('historyLimit');
    if (!items.length) {
      listEl.appendChild(h('div.card', C.emptyState({ icon: 'history', title: 'No history yet', text: ctx.settings.get('historyLimit') === 0 ? 'Turn history on by setting a limit above 0 in Settings.' : 'Patterns you test are remembered here, together with a short copy of the text. It never leaves this device.', action: { label: 'Open tester', icon: 'flask', onClick: () => ctx.navigate('test') } })));
      return;
    }
    items.forEach((e, i) => {
      listEl.appendChild(h('div.li', { style: { '--i': Math.min(i, 10), alignItems: 'flex-start' } },
        h('button.grow', { type: 'button', style: { background: 'none', border: 0, textAlign: 'left', padding: 0, minWidth: 0 }, on: { click: () => reopen(e) } },
          h('div.t.mono', truncate(e.pattern, 70)),
          h('div.s', truncate(e.text.replace(/\s+/g, ' ') || '(no text)', 70) + (e.textTruncated ? ' …' : '')),
          h('div.row.wrap', { style: { gap: '6px', marginTop: '4px' } }, h('span.badge' + (e.matchCount ? '.accent' : ''), plural(e.matchCount, 'match', 'matches')), e.flags ? h('span.badge', '/' + e.flags) : null, h('span.m', timeAgo(e.time)))),
        h('button.btn.ghost.icon.sm', { 'aria-label': 'Delete this entry', on: { click: () => { ctx.history.remove(e.id); paint(); } } }, icon('trash', '', 18))));
    });
  }

  function reopen(e) {
    ctx.workspace.load({ id: null, name: '', pattern: e.pattern, flags: e.flags, example: e.text }, {});
    ctx.ui.selected = 0;
    ctx.navigate('test');
  }

  async function clearAll() {
    if (!ctx.history.count()) return C.toast('History is already empty', 'info');
    if (await C.confirmDialog({ title: 'Clear history?', message: 'All ' + plural(ctx.history.count(), 'entry', 'entries') + ' will be removed from this device.', confirmLabel: 'Clear', danger: true })) { ctx.history.clear(); paint(); C.toast('History cleared'); }
  }

  paint();
  const el = h('div.stack',
    h('div.page-h', h('div.grow', h('h2', 'History'), h('p', 'Tap an entry to reopen it in the tester.')), h('button.btn.sm.danger', { on: { click: clearAll } }, icon('trash', '', 16), 'Clear all')),
    head, listEl);
  return { el, destroy() { scope.dispose(); } };
}

module.exports = { create };
