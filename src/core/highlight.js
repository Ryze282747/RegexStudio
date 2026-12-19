'use strict';
/**
 * Highlight segmentation (pure, no DOM).
 *
 * buildMatchSegments(text, matches, opts) -> segments covering the full text:
 *   {text, match: index|-1, group: 0 | n (1-based, deepest capture covering this span)}
 *   {caret: true, match: index}   zero-length match marker
 *
 * buildTokenSegments(src, tokens) -> [{text, cls}] used for pattern syntax colouring.
 */

function buildMatchSegments(text, matches, opts) {
  opts = opts || {};
  const useGroups = opts.groups !== false;
  const marks = {};
  const bounds = [0, text.length];
  const real = [];
  matches.forEach((m, i) => {
    if (m.length === 0) { (marks[m.index] || (marks[m.index] = [])).push(i); return; }
    real.push({ m, i });
    bounds.push(m.index, m.end);
    if (useGroups) m.groups.forEach((g) => { if (g.text != null && g.start >= 0 && g.end > g.start) bounds.push(g.start, g.end); });
  });
  Object.keys(marks).forEach((k) => bounds.push(Number(k)));
  const pts = Array.from(new Set(bounds.filter((b) => b >= 0 && b <= text.length))).sort((a, b) => a - b);

  const out = [];
  let ptr = 0;
  for (let k = 0; k < pts.length; k++) {
    const at = pts[k];
    if (marks[at]) marks[at].forEach((i) => out.push({ caret: true, match: i }));
    if (k === pts.length - 1) break;
    const next = pts[k + 1];
    if (next <= at) continue;
    while (ptr < real.length && real[ptr].m.end <= at) ptr++;
    let matchIdx = -1;
    let group = 0;
    if (ptr < real.length && real[ptr].m.index <= at && real[ptr].m.end >= next) {
      matchIdx = real[ptr].i;
      if (useGroups) {
        let best = null;
        real[ptr].m.groups.forEach((g) => {
          if (g.text == null || g.start < 0 || g.start > at || g.end < next) return;
          if (!best || g.end - g.start <= best.end - best.start) best = g;
        });
        if (best) group = best.n;
      }
    }
    out.push({ text: text.slice(at, next), match: matchIdx, group });
  }
  return out;
}

/** Map parser tokens to CSS class names for syntax colouring. */
function tokenClass(t) {
  switch (t.type) {
    case 'char': return 'tk-lit';
    case 'charEscape': case 'identityEscape': return 'tk-esc';
    case 'classEscape': case 'property': return 'tk-cls';
    case 'classOpen': case 'classClose': case 'classOp': case 'classStrings': return 'tk-set';
    case 'groupOpen': case 'groupClose': return 'tk-grp tk-d' + ((t.depth || 0) % 4);
    case 'quantifier': return 'tk-qty';
    case 'anchor': case 'boundary': return 'tk-anc';
    case 'alt': return 'tk-alt';
    case 'dot': return 'tk-dot';
    case 'backref': case 'namedBackref': return 'tk-ref';
    case 'error': return 'tk-err';
    default: return 'tk-lit';
  }
}

function buildTokenSegments(src, tokens) {
  const out = [];
  let pos = 0;
  tokens.forEach((t) => {
    if (t.start > pos) out.push({ text: src.slice(pos, t.start), cls: 'tk-lit' });
    if (t.end > t.start) out.push({ text: src.slice(t.start, t.end), cls: tokenClass(t) });
    pos = Math.max(pos, t.end);
  });
  if (pos < src.length) out.push({ text: src.slice(pos), cls: 'tk-lit' });
  return out;
}

module.exports = { buildMatchSegments, buildTokenSegments, tokenClass };
