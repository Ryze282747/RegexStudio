'use strict';
/** Editor building blocks shared by the tester, replace, compare and learn views. */
const { h } = require('./dom');
const C = require('./components');
const { prescan, tokenize } = require('../core/parser');
const { buildTokenSegments, buildMatchSegments } = require('../core/highlight');

/** Syntax-coloured DOM for a pattern. `sel` = {start,end} highlights a source range. */
function tokenNode(src, flags, sel) {
  const v = flags.indexOf('v') >= 0;
  const u = flags.indexOf('u') >= 0;
  const tokens = tokenize(src, { unicode: u, unicodeSets: v, scan: prescan(src, v) });
  const segs = buildTokenSegments(src, tokens);
  const frag = document.createDocumentFragment();
  let pos = 0;
  segs.forEach((s) => {
    const start = pos;
    const end = pos + s.text.length;
    pos = end;
    const hit = sel && start < sel.end && end > sel.start;
    frag.appendChild(h('span', { class: s.cls + (hit ? ' tk-sel' : '') }, s.text));
  });
  return frag;
}

/** Highlighted DOM for text with matches. Returns null when there is nothing to mark. */
function matchNode(text, matches, current, mode) {
  if (!matches || !matches.length || mode === 'off') return null;
  const segs = buildMatchSegments(text, matches, { groups: mode === 'groups' });
  const frag = document.createDocumentFragment();
  segs.forEach((s) => {
    if (s.caret) { frag.appendChild(h('span.caret' + (s.match === current ? '.cur' : ''))); return; }
    if (s.match < 0) { frag.appendChild(document.createTextNode(s.text)); return; }
    let cls = 'mk' + (s.match % 2 ? ' alt' : '');
    if (s.group) cls += ' g' + (((s.group - 1) % 6) + 1);
    if (s.match === current) cls += ' cur';
    frag.appendChild(h('span', { class: cls, dataset: { m: s.match } }, s.text));
  });
  return frag;
}

/** Highlight arbitrary [start,end,cls] spans in text. */
function spanNode(text, spans) {
  const frag = document.createDocumentFragment();
  let pos = 0;
  spans.slice().sort((a, b) => a.start - b.start).forEach((s) => {
    if (s.start < pos) return;
    if (s.start > pos) frag.appendChild(document.createTextNode(text.slice(pos, s.start)));
    frag.appendChild(h('span', { class: 'mk ' + (s.cls || '') }, text.slice(s.start, s.end)));
    pos = s.end;
  });
  if (pos < text.length) frag.appendChild(document.createTextNode(text.slice(pos)));
  return frag;
}

/**
 * Pattern input row: /editor/flags + flag chips.
 * o: {pattern, flags, onChange({pattern, flags}), label, compact}
 */
function patternInput(o) {
  let pattern = o.pattern || '';
  let flags = o.flags || '';
  let sel = null;
  const flagBox = h('span.flagbox', flags);
  const ed = C.overlayEditor({
    value: pattern, multiline: false, placeholder: o.placeholder || 'Type a regular expression', label: o.label || 'Regular expression',
    highlight: (v) => tokenNode(v, flags, sel),
    onInput: (v) => { pattern = v; sel = null; o.onChange({ pattern, flags }); },
  });
  const fb = C.flagBar({
    flags,
    onChange: (f) => { flags = f; flagBox.textContent = f; ed.refresh(); o.onChange({ pattern, flags }); },
  });
  const el = h('div', h('div.patrow', h('span.delim', '/'), ed.el, h('span.delim', '/'), flagBox), fb.el);
  return {
    el, editor: ed, flagBar: fb,
    get: () => ({ pattern, flags }),
    set(next, silent) {
      pattern = next.pattern != null ? next.pattern : pattern;
      flags = next.flags != null ? next.flags : flags;
      ed.setValue(pattern); fb.set(flags); flagBox.textContent = flags;
      if (!silent) o.onChange({ pattern, flags });
    },
    markRange(range) { sel = range; ed.refresh(); },
    setError(bad) { ed.setError(bad); },
    layout() { ed.layout(); },
    focusRange(start, end) { ed.select(start, end); },
  };
}

module.exports = { tokenNode, matchNode, spanNode, patternInput };
