'use strict';
const { h, clear } = require('../dom');
const { icon } = require('../icons');
const C = require('../components');
const { explain } = require('../../core/explain');
const { tokenNode } = require('../editors');
const { TIPS } = require('../../core/diagnostics');

let cache = null;
function getExplanation(pattern, flags) {
  if (cache && cache.pattern === pattern && cache.flags === flags) return cache.value;
  const value = explain(pattern, flags);
  cache = { pattern, flags, value };
  return value;
}

function errorBlock(pattern, error) {
  const pos = Math.min(error.start, pattern.length);
  const len = Math.max(1, Math.min(error.end - error.start, pattern.length - pos) || 1);
  const marker = ' '.repeat(pos) + '^' + '~'.repeat(Math.max(0, len - 1));
  const tip = TIPS[error.code];
  return h('div.diag.error', icon('alert', '', 18), h('div',
    h('b', 'Syntax error at position ' + error.start),
    h('div', error.message),
    h('div.errcaret', pattern + '\n', h('b', marker)),
    tip ? h('div.tip', tip) : null));
}

function render(container, S, api) {
  clear(container);
  if (!S.pattern) { container.appendChild(C.emptyState({ icon: 'book', title: 'Nothing to explain yet', text: 'Type a pattern and every part is explained in plain language, token by token.' })); return; }
  const ex = getExplanation(S.pattern, S.analysis && S.analysis.flags != null ? S.analysis.flags : S.flags);
  if (!ex.ok) {
    container.appendChild(errorBlock(S.pattern, ex.error));
    container.appendChild(h('p.sm.muted', { style: { marginTop: '10px' } }, 'The explanation is available once the syntax is valid. The parser stops at the first problem it finds.'));
    return;
  }
  const flags = S.analysis ? S.analysis.flags : S.flags;
  const patview = h('div.patview');
  const sel = { idx: S.explainSel == null ? -1 : S.explainSel };
  function paintPattern() {
    clear(patview);
    const e = sel.idx >= 0 ? ex.entries[sel.idx] : null;
    patview.appendChild(tokenNode(S.pattern, flags, e ? { start: e.start, end: e.end } : null));
  }
  paintPattern();
  container.appendChild(h('div.row.wrap', { style: { marginBottom: '8px' } }, h('span.badge.accent', ex.entries.length + ' parts'), h('span.xs.muted', ex.summary)));
  container.appendChild(patview);

  const list = h('div.ex-list');
  const buttons = [];
  ex.entries.forEach((e, i) => {
    const b = h('button.ex' + (sel.idx === i ? '.on' : ''), { type: 'button', style: { '--dep': e.depth, '--i': Math.min(i, 30) }, on: { click: () => {
      sel.idx = sel.idx === i ? -1 : i;
      S.explainSel = sel.idx < 0 ? null : sel.idx;
      buttons.forEach((x, k) => x.classList.toggle('on', k === sel.idx));
      paintPattern();
      api.markPattern(sel.idx < 0 ? null : { start: e.start, end: e.end });
    } } },
    h('code', e.token || '∅'),
    h('span.d', e.text, e.notes.map((n) => h('span.note' + (n.level === 'hint' ? '.hint' : ''), (n.level === 'ambiguous' ? 'Ambiguous: ' : n.level === 'hint' ? 'Tip: ' : '') + n.text))));
    buttons.push(b);
    list.appendChild(b);
  });
  container.appendChild(list);
  container.appendChild(h('div.status', { style: { marginTop: '12px' } }, icon('info', '', 16), h('div.xs',
    'Explanations describe JavaScript (ECMAScript) regular expression syntax. Other flavors (PCRE, Python, .NET, Java) differ: for example possessive quantifiers, atomic groups, \\A and \\Z, recursion and inline flags are not JavaScript syntax and will be reported as errors.')));
}

module.exports = { render, getExplanation };
