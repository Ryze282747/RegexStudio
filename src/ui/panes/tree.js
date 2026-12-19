'use strict';
const { h, clear } = require('../dom');
const { icon } = require('../icons');
const C = require('../components');
const { nodeLabel, describeNode } = require('../../core/explain');
const { childrenOf, walk } = require('../../core/parser');
const { getExplanation } = require('./explain');
const { TIPS } = require('../../core/diagnostics');

const MAX_NODES = 500;

function kindOf(n) {
  switch (n.type) {
    case 'Group': return /look/.test(n.kind) ? ['look', 'ASSERT'] : n.kind === 'noncapture' ? ['group', 'GROUP?:'] : n.kind === 'named' ? ['group', 'NAMED'] : n.kind === 'modifiers' ? ['group', 'MODS'] : ['group', 'GROUP'];
    case 'Quantified': return ['quant', 'REPEAT'];
    case 'Class': return ['class', n.negate ? 'NOT SET' : 'SET'];
    case 'Range': return ['class', 'RANGE'];
    case 'Alternation': return ['alt', 'OR'];
    case 'Anchor': case 'Boundary': return ['anchor', 'ANCHOR'];
    case 'Backref': case 'NamedBackref': return ['look', 'REF'];
    case 'Sequence': return ['lit', 'SEQ'];
    case 'Dot': return ['lit', 'ANY'];
    case 'ClassEscape': case 'Property': return ['class', 'CLASS'];
    default: return ['lit', 'LIT'];
  }
}

function render(container, S, api) {
  clear(container);
  if (!S.pattern) { container.appendChild(C.emptyState({ icon: 'tree', title: 'No structure to show', text: 'Enter a pattern to see its syntax tree: groups, repeats, classes and alternatives.' })); return; }
  const ex = getExplanation(S.pattern, S.analysis ? S.analysis.flags : S.flags);
  if (!ex.ok) {
    container.appendChild(h('div.diag.error', icon('alert', '', 18), h('div', h('b', 'No tree: syntax error at position ' + ex.error.start), h('div', ex.error.message), TIPS[ex.error.code] ? h('div.tip', TIPS[ex.error.code]) : null)));
    container.appendChild(h('p.sm.muted', { style: { marginTop: '10px' } }, 'A diagram would be misleading for a pattern that does not parse, so none is drawn. Fix the error and the tree appears.'));
    return;
  }
  const flags = S.analysis ? S.analysis.flags : S.flags;
  let count = 0;
  walk(ex.ast, () => { count++; });
  const big = count > MAX_NODES;
  const startOpen = !big && api.ctx.settings.get('visualizer') === 'expanded';
  const nodes = [];
  let selectedNode = null;
  const detail = h('div.hidden');
  let selHead = null;

  function showDetail(n, head) {
    if (selHead) selHead.classList.remove('on');
    selHead = head;
    head.classList.add('on');
    selectedNode = n;
    const d = describeNode(n, flags, S.pattern);
    clear(detail);
    detail.className = 'detail-card';
    detail.appendChild(h('div.row', h('b', d.title), h('span.badge.end', 'chars ' + n.start + '–' + n.end)));
    detail.appendChild(h('p.sm', { style: { margin: '6px 0' } }, d.text));
    (d.notes || []).forEach((x) => detail.appendChild(h('p.xs', { style: { color: x.level === 'hint' ? 'var(--info)' : 'var(--warn)' } }, (x.level === 'hint' ? 'Tip: ' : 'Ambiguous: ') + x.text)));
    detail.appendChild(h('div.codeblock.xs', { style: { margin: '6px 0' } }, S.pattern.slice(n.start, n.end) || '(empty)'));
    detail.appendChild(h('div.row.wrap',
      h('button.btn.sm.primary', { on: { click: () => api.goToSource(n.start, n.end) } }, icon('crosshair', '', 16), 'Go to source'),
      h('button.btn.sm', { on: { click: () => C.copyWithToast(S.pattern.slice(n.start, n.end), 'Node copied') } }, icon('copy', '', 16), 'Copy')));
    api.markPattern({ start: n.start, end: n.end });
  }

  let order = 0;
  function build(n, depth, label) {
    const kids = childrenOf(n);
    const [k, kt] = kindOf(n);
    const open = depth === 0 ? true : startOpen && depth < 40;
    const node = h('div.tnode' + (open || !kids.length ? '' : '.closed'));
    const tog = kids.length ? h('span.tog', icon('chevronDown', '', 16)) : h('span.tog', { style: { opacity: 0.25 } }, icon('dot', '', 10));
    const head = h('button.thead.k-' + k, { type: 'button', style: { '--i': Math.min(order++, 40) } },
      tog, h('span.kind', kt), h('span.raw', label || nodeLabel(n)));
    head.addEventListener('click', (e) => {
      if (kids.length && e.target.closest('.tog')) { node.classList.toggle('closed'); return; }
      showDetail(n, head);
      if (kids.length && !(e.target.closest('.tog'))) { /* selecting does not toggle */ }
    });
    head.addEventListener('dblclick', () => { if (kids.length) node.classList.toggle('closed'); });
    node.appendChild(head);
    nodes.push(node);
    if (kids.length) {
      const box = h('div.tkids');
      const inner = h('div');
      kids.forEach((c, i) => {
        const lbl = n.type === 'Alternation' ? 'Option ' + (i + 1) + (c.items && !c.items.length ? ' (empty)' : '') : null;
        inner.appendChild(build(c, depth + 1, lbl));
      });
      box.appendChild(inner);
      node.appendChild(box);
    }
    return node;
  }

  const tree = h('div.tree');
  const top = ex.ast.type === 'Sequence' ? ex.ast.items : [ex.ast];
  top.forEach((n) => tree.appendChild(build(n, 0)));
  if (!top.length) tree.appendChild(h('p.muted', 'The pattern is empty.'));

  container.appendChild(h('div.row.wrap', { style: { marginBottom: '10px' } },
    h('span.badge.accent', count + ' nodes'),
    h('span.xs.muted', 'Tap a node to read it. Tap the arrow to fold it.'),
    h('div.end.row',
      h('button.btn.sm', { on: { click: () => nodes.forEach((n) => n.classList.remove('closed')) } }, icon('expand', '', 16), 'Expand'),
      h('button.btn.sm', { on: { click: () => nodes.forEach((n, i) => { if (n.querySelector(':scope > .tkids')) n.classList.add('closed'); }) } }, icon('collapse', '', 16), 'Collapse'))));
  if (big) container.appendChild(h('div.status.warn', { style: { marginBottom: '10px' } }, icon('warn', '', 16), h('div', 'This pattern has ' + count + ' nodes, so the tree starts collapsed to stay responsive.')));
  container.appendChild(tree);
  container.appendChild(detail);
}

module.exports = { render };
