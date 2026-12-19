'use strict';
/** Compare two patterns on the same text. */
const { h, clear, createScope, plural, visible, truncate } = require('../dom');
const { icon } = require('../icons');
const C = require('../components');
const E = require('../editors');
const { compareMatches, explainDifferences } = require('../../modules/compare');

function create(ctx, params) {
  const scope = createScope();
  const ws = ctx.workspace.get();
  const S = {
    a: Object.assign({ pattern: ws.pattern, flags: ws.flags }, params && params.a),
    b: { pattern: '', flags: ws.flags },
    text: ws.text,
  };
  let seq = 0;
  let destroyed = false;
  let cmp = null;

  const out = h('div.stack');
  const busy = h('div.busy-bar');

  const piA = E.patternInput({ pattern: S.a.pattern, flags: S.a.flags, label: 'Pattern A', onChange: (v) => { S.a = v; schedule(); } });
  const piB = E.patternInput({ pattern: S.b.pattern, flags: S.b.flags, label: 'Pattern B', placeholder: 'Pattern to compare against', onChange: (v) => { S.b = v; schedule(); } });
  const textEd = C.overlayEditor({
    value: S.text, multiline: true, rows: 4, maxHeight: 240, label: 'Shared test string', placeholder: 'Text both patterns run on…',
    highlight: (v) => (cmp && cmp.text === v ? E.spanNode(v, cmp.spans) : null),
    onInput: (v) => { S.text = v; ctx.workspace.set({ text: v }, true); schedule(); },
  });

  const schedule = scope.debounce(() => { busy.classList.add('on'); run(); }, Math.max(0, ctx.settings.get('debounceMs')));

  async function run() {
    const my = ++seq;
    // Sequential: the runner has a single worker slot.
    const ra = await ctx.evaluator.evaluate({ pattern: S.a.pattern, flags: S.a.flags, text: S.text });
    if (destroyed || my !== seq) return;
    const rb = await ctx.evaluator.evaluate({ pattern: S.b.pattern, flags: S.b.flags, text: S.text });
    if (destroyed || my !== seq) return;
    busy.classList.remove('on');
    piA.setError(!!(S.a.pattern && !ra.analysis.ok));
    piB.setError(!!(S.b.pattern && !rb.analysis.ok));
    clear(out);
    if (!S.a.pattern || !S.b.pattern) { cmp = null; textEd.refresh(); out.appendChild(C.emptyState({ icon: 'compare', title: 'Enter two patterns', text: 'Pattern A starts from your current tester pattern. Type pattern B to see how they differ.' })); return; }
    [['A', ra], ['B', rb]].forEach((x) => { if (!x[1].result.ok) out.appendChild(h('div.status.bad', icon('alert', '', 16), h('div', 'Pattern ' + x[0] + ': ' + x[1].result.error.message))); });
    if (!ra.result.ok || !rb.result.ok) { cmp = null; textEd.refresh(); return; }
    const c = compareMatches(ra.result.matches, rb.result.matches);
    // A and B spans overlaid on the text: same / diff / only
    const spans = c.a.filter((x) => x.m.length).map((x) => ({ start: x.m.index, end: x.m.end, cls: x.status === 'same' ? 'same' : x.status === 'diff' ? 'diff' : 'only' }));
    cmp = { text: S.text, spans };
    textEd.refresh();
    const lines = explainDifferences({ pattern: S.a.pattern, flags: S.a.flags, result: ra.result }, { pattern: S.b.pattern, flags: S.b.flags, result: rb.result }, c);

    out.appendChild(h('div.grid.c2',
      sideCard('A', S.a, ra.result, c.a), sideCard('B', S.b, rb.result, c.b)));
    out.appendChild(h('section.card', h('div.card-h', icon('info', '', 16), h('div.card-t', 'What is different')),
      h('ul', { style: { margin: 0, paddingLeft: '18px' } }, lines.map((l) => h('li.sm', { style: { margin: '4px 0' } }, l)))));
    if (c.groupDiffs.length) {
      out.appendChild(h('section.card', h('div.card-h', h('div.card-t', 'Captured groups that differ')),
        h('div.col', c.groupDiffs.slice(0, 20).map((g) => h('div.check', { style: { gridTemplateColumns: '1fr', gap: '4px' } },
          h('code', '@' + g.index + ' ' + visible(truncate(g.text, 40))),
          h('div.xs.muted', 'A: ' + JSON.stringify(g.a) + '  ·  B: ' + JSON.stringify(g.b)))))));
    }
    out.appendChild(h('div.row.wrap', { style: { gap: '10px' } },
      h('span.xs.muted', 'Text highlight:'), h('span.badge.ok', 'same span'), h('span.badge.warn', 'same start, different end'), h('span.badge.bad', 'only in A')));
  }

  function sideCard(label, p, res, list) {
    const same = list.filter((x) => x.status === 'same').length;
    return h('section.card',
      h('div.card-h', h('span.badge.accent', label), h('span.mono.sm.ellipsis.grow', '/' + truncate(p.pattern, 40) + '/' + p.flags), h('span.badge', plural(res.matches.length, 'match', 'matches'))),
      res.matches.length ? h('div.mlist', { style: { maxHeight: '220px' } }, res.matches.slice(0, 60).map((m, i) => {
        const st = list[i].status;
        return h('div.mrow', { style: { gridTemplateColumns: '34px 1fr auto' } }, h('span.n', '#' + (i + 1)), h('span.t', m.length ? visible(truncate(m.text, 60)) : '(empty)'),
          h('span.badge.' + (st === 'same' ? 'ok' : st === 'diff' ? 'warn' : 'bad'), st === 'same' ? 'same' : st === 'diff' ? 'differs' : 'only ' + label));
      })) : h('p.sm.muted', 'No matches.'),
      h('div.xs.muted', { style: { marginTop: '8px' } }, same + ' identical to the other pattern · ' + res.groupCount + ' capture group' + (res.groupCount === 1 ? '' : 's')));
  }

  const el = h('div.stack',
    h('div.page-h', h('div.grow', h('h2', 'Compare'), h('p', 'Run two patterns on the same text and see exactly where they agree.'))),
    h('div.grid.c2', h('section.card', h('div.card-h', h('span.badge.accent', 'A')), piA.el), h('section.card', h('div.card-h', h('span.badge.accent', 'B')), piB.el)),
    busy,
    h('section.card', h('div.card-h', h('div.card-t', 'Test string')), textEd.el), out);

  run();
  return { el, onShow() { piA.layout(); piB.layout(); textEd.layout(); }, destroy() { destroyed = true; seq++; scope.dispose(); } };
}

module.exports = { create };
