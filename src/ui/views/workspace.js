'use strict';
/**
 * Tester: pattern editor, test string with live highlighting and a tabbed
 * result area (Matches / Explain / Tree / Debug). State lives in the shared
 * workspace module so it survives switching views.
 */
const { h, clear, plural, createScope, readClipboard } = require('../dom');
const { icon } = require('../icons');
const C = require('../components');
const E = require('../editors');
const { SAMPLE_TEXT } = require('../../modules/workspace');
const literal = require('../../modules/literal');
const { exportJSON } = require('../../modules/importexport');

const PANES = {
  matches: () => require('../panes/matches'),
  explain: () => require('../panes/explain'),
  tree: () => require('../panes/tree'),
  debug: () => require('../panes/debug'),
};

function create(ctx) {
  const scope = createScope();
  const { settings, workspace, evaluator, integration } = ctx;
  const w0 = workspace.get();
  const S = {
    pattern: w0.pattern, flags: w0.flags, text: w0.text,
    analysis: null, result: null, resultKey: null,
    selected: ctx.ui.selected || 0, shown: 0, explainSel: null,
  };
  let seq = 0;
  let destroyed = false;
  let stale = false;

  /* ------------------------------------------------------------ pattern */
  const statusEl = h('div');
  const busy = h('div.busy-bar');
  const pi = E.patternInput({
    pattern: S.pattern, flags: S.flags,
    onChange: ({ pattern, flags }) => {
      S.pattern = pattern; S.flags = flags; S.selected = 0; S.shown = 0; S.explainSel = null;
      ctx.ui.selected = 0;
      workspace.set({ pattern, flags });
      S.analysis = evaluator.analyze(pattern, flags);
      pi.setError(!!(pattern && !S.analysis.ok));
      paintStatus();
      paintDetailsBadge();
      if (settings.get('liveEval')) { setBusy(true); scheduleRun(); } else { stale = true; paintStatus(); paintResults(); }
      scheduleAutoSave();
    },
  });

  const nameIn = h('input.input', { type: 'text', placeholder: 'Untitled pattern', maxlength: '80', 'aria-label': 'Pattern name' });
  const descIn = h('textarea.input', { rows: 2, placeholder: 'What does this pattern do?', maxlength: '500', 'aria-label': 'Description', style: { minHeight: '60px', fontFamily: 'var(--font-ui)' } });
  const catSel = h('select.select', { 'aria-label': 'Category' }, ctx.patterns.categories().map((c) => h('option', { value: c }, c)));
  const tagsIn = h('input.input', { type: 'text', placeholder: 'email, validation', 'aria-label': 'Tags (comma separated)' });
  nameIn.value = w0.name; descIn.value = w0.description; catSel.value = w0.category; tagsIn.value = (w0.tags || []).join(', ');
  const metaBadge = h('span.badge.accent.hidden');
  const meta = h('details.fold',
    h('summary', icon('edit', '', 16), h('span', 'Name, description and tags'), metaBadge, icon('chevronDown', 'fold-chev', 16)),
    h('div.meta-grid', { style: { marginTop: '10px' } },
      h('label.field', 'Name', nameIn), h('label.field', 'Category', catSel),
      h('label.field', { style: { gridColumn: '1 / -1' } }, 'Description', descIn),
      h('label.field', { style: { gridColumn: '1 / -1' } }, 'Tags', tagsIn, h('span.hint', 'Separate tags with commas.'))));
  function paintDetailsBadge() {
    const w = workspace.get();
    metaBadge.classList.toggle('hidden', !w.id);
    metaBadge.textContent = w.id ? (w.dirty ? 'unsaved changes' : 'saved') : '';
    metaBadge.className = 'badge ' + (w.dirty ? 'warn' : 'ok') + (w.id ? '' : ' hidden');
  }
  function readMeta() {
    const tags = tagsIn.value.split(',').map((t) => t.trim()).filter(Boolean);
    workspace.set({ name: nameIn.value, description: descIn.value, category: catSel.value, tags });
    paintDetailsBadge();
    scheduleAutoSave();
  }
  [nameIn, descIn, tagsIn].forEach((el) => el.addEventListener('input', readMeta));
  catSel.addEventListener('change', readMeta);

  const saveBtn = h('button.btn.primary.sm', { on: { click: () => save() } }, icon('save', '', 16), 'Save');
  const pasteBtn = h('button.btn.sm', { on: { click: pastePattern } }, icon('paste', '', 16), 'Paste');
  const copyBtn = h('button.btn.sm', { on: { click: () => { if (!S.pattern) return C.toast('Nothing to copy yet', 'info'); C.copyWithToast(literal.format(S.pattern, S.flags), 'Pattern copied'); } } }, icon('copy', '', 16), 'Copy');
  const clearBtn = h('button.btn.sm.ghost', { on: { click: clearPattern } }, icon('x', '', 16), 'Clear');
  const moreBtn = h('button.btn.icon.sm', { 'aria-label': 'More pattern actions', on: { click: moreMenu } }, icon('more'));

  const patternCard = h('section.card', { 'aria-label': 'Pattern' },
    h('div.card-h', h('div.card-t', 'Pattern'), h('span.end.xs.muted', 'JavaScript flavour')),
    pi.el, busy, statusEl,
    h('div.row.wrap', { style: { marginTop: '10px' } }, saveBtn, copyBtn, pasteBtn, clearBtn, h('span.end'), moreBtn),
    h('div', { style: { marginTop: '10px' } }, meta));

  /* ---------------------------------------------------------- test text */
  const counts = h('span.xs.muted');
  const textEd = C.overlayEditor({
    value: S.text, multiline: true, rows: 5, maxHeight: 320, placeholder: 'Paste or type the text to test against…', label: 'Test string',
    highlight: (v) => {
      if (S.resultKey !== key() || !S.result || !S.result.ok) return null;
      return E.matchNode(v, S.result.matches, S.selected, settings.get('highlight'));
    },
    onInput: (v) => {
      S.text = v; S.selected = 0; S.shown = 0;
      workspace.set({ text: v }, true);
      paintCounts();
      if (settings.get('liveEval')) { setBusy(true); scheduleRun(); } else { stale = true; paintStatus(); paintResults(); }
    },
  });
  const textCard = h('section.card', { 'aria-label': 'Test string' },
    h('div.card-h', h('div.card-t', 'Test string'), h('span.end'), counts),
    textEd.el,
    h('div.row.wrap', { style: { marginTop: '10px' } },
      h('button.btn.sm', { on: { click: () => setText(SAMPLE_TEXT) } }, icon('sparkle', '', 16), 'Sample'),
      h('button.btn.sm', { on: { click: pasteText } }, icon('paste', '', 16), 'Paste'),
      integration.hasEditor() ? h('button.btn.sm', { on: { click: fromEditor } }, icon('file', '', 16), 'From editor') : null,
      h('button.btn.sm.ghost', { on: { click: () => setText('') } }, icon('x', '', 16), 'Clear')));

  /* ------------------------------------------------------------ results */
  const pane = h('div', { style: { minHeight: '120px' } });
  const tabsC = C.tabs({
    active: ctx.ui.resultTab || 'matches',
    items: [
      { id: 'matches', label: 'Matches', icon: 'list', badge: 0 },
      { id: 'explain', label: 'Explain', icon: 'text' },
      { id: 'tree', label: 'Tree', icon: 'tree' },
      { id: 'debug', label: 'Debug', icon: 'bug', badge: 0 },
    ],
    onChange: (id) => { ctx.ui.resultTab = id; paintResults(); },
  });
  const resultCard = h('section.card.sticky', { 'aria-label': 'Results' }, tabsC.el, h('div', { style: { marginTop: '12px' } }, pane));
  const runBtn = h('button.btn.primary.sm', { on: { click: () => { stale = false; setBusy(true); run(); } } }, icon('play', '', 16), 'Run');

  const el = h('div.ws', h('div.col.gap-lg', patternCard, textCard), resultCard);

  /* ---------------------------------------------------------- internals */
  function key() { return S.pattern + '\u0000' + S.flags + '\u0000' + S.text; }
  function setBusy(on) { busy.classList.toggle('on', !!on); }

  const api = {
    ctx,
    selectMatch(i, scroll) {
      S.selected = i; ctx.ui.selected = i;
      textEd.refresh();
      if (scroll) textEd.revealCurrent();
      if (ctx.ui.resultTab === 'matches') paintResults();
    },
    goToSource(start, end) { pi.focusRange(start, end); },
    markPattern(range) { pi.markRange(range); },
    evaluateNow(opts) { setBusy(true); return run(opts); },
    setFlags(f) { pi.set({ flags: f }); },
  };

  function paintCounts() {
    const n = S.result && S.result.ok && S.resultKey === key() ? S.result.matches.length : null;
    const lines = S.text ? S.text.split('\n').length : 0;
    counts.textContent = S.text.length.toLocaleString() + ' chars · ' + plural(lines, 'line') + (n === null ? '' : ' · ' + plural(n, 'match', 'matches'));
  }

  function paintStatus() {
    clear(statusEl);
    statusEl.style.marginTop = '10px';
    const a = S.analysis;
    if (!S.pattern) {
      statusEl.appendChild(h('div.xs.muted', 'Type a pattern above, or open one from the Library. Tap a flag to switch it on.'));
      return;
    }
    if (!a) return;
    if (!a.ok) {
      const e = a.syntax[0];
      statusEl.appendChild(h('div.status.bad', icon('alert', '', 16), h('div', e.message, e.source === 'parser' ? h('span.muted', ' (position ' + e.start + ')') : null,
        h('div', h('button.btn.sm.ghost', { style: { marginTop: '4px', minHeight: '30px', padding: '0 8px' }, on: { click: () => { ctx.ui.resultTab = 'debug'; tabsC.setActive('debug'); paintResults(); } } }, 'Show details')))));
      return;
    }
    const parts = [];
    parts.push(a.groupCount ? plural(a.groupCount, 'capture group') : 'no capture groups');
    if (a.canMatchEmpty) parts.push('can match empty text');
    statusEl.appendChild(h('div.status.ok', icon('check', '', 16), h('div', 'Valid pattern · ' + parts.join(' · '))));
    if (a.risk.level !== 'none') {
      statusEl.appendChild(h('div.status.warn', { style: { marginTop: '6px' } }, icon('shield', '', 16), h('div', a.risk.level === 'high' ? 'This pattern may be very slow on some inputs. ' : 'This pattern may be slow on long, non-matching input. ', h('span.muted', 'Heuristic only, see the Debug tab.'))));
    }
    if (stale) {
      statusEl.appendChild(h('div.row', { style: { marginTop: '8px' } }, h('span.xs.muted', 'Live evaluation is off.'), runBtn));
    }
  }

  function paintResults() {
    const id = ctx.ui.resultTab || 'matches';
    let mod;
    try { mod = PANES[id](); } catch (e) { clear(pane); pane.appendChild(h('div.status.bad', 'Could not load this panel: ' + e.message)); return; }
    const matchCount = S.result && S.result.ok && S.result.matches ? S.result.matches.length : 0;
    tabsC.setBadge('matches', matchCount);
    const dbg = S.analysis ? S.analysis.syntax.length + S.analysis.heuristics.length : 0;
    tabsC.setBadge('debug', dbg ? dbg : null);
    const before = pane.scrollTop;
    try { mod.render(pane, S, api); } catch (e) { clear(pane); pane.appendChild(h('div.status.bad', icon('alert', '', 16), h('div', 'This panel failed to draw: ' + e.message))); }
    pane.scrollTop = before;
  }

  async function run(opts) {
    const my = ++seq;
    const reqKey = key();
    const out = await evaluator.evaluate({ pattern: S.pattern, flags: S.flags, text: S.text, allowUnsafe: !!(opts && opts.allowUnsafe) });
    if (destroyed || my !== seq) return;
    S.analysis = out.analysis; S.result = out.result; S.resultKey = reqKey;
    stale = false;
    setBusy(false);
    pi.setError(!!(S.pattern && !out.analysis.ok));
    if (S.result.ok && S.selected >= S.result.matches.length) S.selected = 0;
    paintStatus(); textEd.refresh(); paintCounts(); paintResults();
    if (S.result.ok && !S.result.empty) rememberSoon();
  }
  const scheduleRun = scope.debounce(() => run(), Math.max(0, settings.get('debounceMs')));

  const rememberSoon = scope.debounce(() => {
    if (!S.result || !S.result.ok || !S.pattern || !S.text) return;
    ctx.history.add({ pattern: S.pattern, flags: S.flags, text: S.text, matchCount: S.result.matches.length });
  }, 1800);

  const scheduleAutoSave = scope.debounce(() => {
    const w = workspace.get();
    if (!settings.get('autoSave') || !w.id || !w.pattern || !w.dirty) return;
    const r = ctx.patterns.update(w.id, { name: w.name || undefined, pattern: w.pattern, flags: w.flags, description: w.description, category: w.category, tags: w.tags });
    if (r.ok) { workspace.markSaved(w.id); paintDetailsBadge(); }
  }, 900);

  /* ------------------------------------------------------------ actions */
  function setText(v) { textEd.setValue(v); S.text = v; S.selected = 0; workspace.set({ text: v }, true); paintCounts(); if (settings.get('liveEval')) { setBusy(true); run(); } else { stale = true; paintStatus(); paintResults(); } }

  async function pasteText() {
    const t = await readClipboard();
    if (t === null || t === undefined) return C.toast('Could not read the clipboard. Paste into the box directly.', 'bad', 3400);
    if (!t) return C.toast('The clipboard is empty', 'info');
    setText(t);
  }
  async function pastePattern() {
    const t = await readClipboard();
    if (t === null || t === undefined) return C.toast('Could not read the clipboard. Paste into the pattern box directly.', 'bad', 3400);
    if (!t.trim()) return C.toast('The clipboard is empty', 'info');
    const lit = literal.parse(t);
    pi.set({ pattern: lit.pattern, flags: lit.literal ? lit.flags : S.flags });
    C.toast(lit.literal ? 'Pasted /pattern/flags literal' : 'Pasted pattern');
  }
  function fromEditor() {
    const sel = integration.getSelection();
    if (sel) return setText(sel);
    const f = integration.getEditorText();
    if (!f) return C.toast('There is no open file to read', 'info');
    if (f.text.length > settings.get('maxInput')) C.toast('The file is longer than your input limit; only the first part is used.', 'info', 3400);
    setText(f.text);
    C.toast('Loaded "' + f.name + '" (read only)');
  }
  function clearPattern() {
    pi.set({ pattern: '' });
    pi.editor.focus();
  }

  async function save() {
    if (!S.pattern) return C.toast('Write a pattern before saving', 'info');
    const w = workspace.get();
    let name = w.name;
    if (!name) {
      name = await C.promptDialog({ title: 'Save pattern', label: 'Name', placeholder: 'e.g. Order number', value: '', confirmLabel: 'Save' });
      if (name === null) return;
      name = name.trim() || 'Untitled pattern';
      nameIn.value = name;
      workspace.set({ name }, true);
    }
    const res = ctx.patterns.save({
      id: w.id || undefined, name, pattern: S.pattern, flags: S.flags, description: w.description, category: w.category || 'Custom', tags: w.tags,
      examples: S.text ? [{ input: S.text.slice(0, 500) }] : [],
    });
    if (!res.ok) return C.toast(res.errors.join(' '), 'bad', 3600);
    workspace.markSaved(res.record.id);
    ctx.history.touchRecent({ id: res.record.id, name: res.record.name, kind: 'pattern', pattern: res.record.pattern, flags: res.record.flags });
    paintDetailsBadge();
    C.toast('Saved "' + res.record.name + '"');
  }

  function moreMenu() {
    const items = [
      { icon: 'brackets', label: 'Copy as /pattern/flags', sub: literal.format(S.pattern || '', S.flags), onClick: () => S.pattern && C.copyWithToast(literal.format(S.pattern, S.flags), 'Literal copied') },
      { icon: 'file', label: 'Copy pattern only', sub: 'Without slashes or flags', onClick: () => S.pattern && C.copyWithToast(S.pattern, 'Pattern copied') },
      { icon: 'text', label: 'Copy as new RegExp(…)', sub: 'Escaped for a JavaScript string', onClick: () => S.pattern && C.copyWithToast('new RegExp(' + JSON.stringify(S.pattern) + ', ' + JSON.stringify(S.flags) + ')', 'Constructor copied') },
      { icon: 'replace', label: 'Open in Replace', sub: 'Preview a search and replace', onClick: () => ctx.navigate('replace') },
      { icon: 'compare', label: 'Compare with another pattern', onClick: () => ctx.navigate('compare', { a: { pattern: S.pattern, flags: S.flags } }) },
      S.pattern ? { icon: 'download', label: 'Export this pattern', sub: 'Copy as JSON', onClick: () => C.copyWithToast(exportJSON([{ id: workspace.get().id || 'draft', name: nameIn.value || 'Untitled pattern', pattern: S.pattern, flags: S.flags, description: descIn.value, category: catSel.value, tags: workspace.get().tags, favorite: false, examples: [] }]), 'JSON copied') } : null,
      integration.hasEditor() ? { icon: 'edit', label: 'Insert pattern into editor', sub: 'Adds /pattern/flags at the cursor', onClick: () => { if (!S.pattern) return; C.toast(integration.insertText(literal.format(S.pattern, S.flags)) ? 'Inserted into the editor' : 'Could not insert into the editor', integration.hasEditor() ? 'ok' : 'bad'); } } : null,
      integration.hasEditor() ? { icon: 'crosshair', label: 'Use editor selection as pattern', sub: 'Reads a /pattern/flags literal or plain text', onClick: () => { const s = integration.getSelection(); if (!s) return C.toast('Select a regex in the editor first', 'info'); const l = literal.parse(s); pi.set({ pattern: l.pattern, flags: l.literal ? l.flags : S.flags }); } } : null,
      { icon: 'plus', label: 'Start a new pattern', sub: 'Keeps the test string', onClick: () => startNew() },
    ];
    C.sheet({ title: 'Pattern actions', items });
  }
  async function startNew() {
    const w = workspace.get();
    if (w.dirty && w.pattern && !(await C.confirmDialog({ title: 'Discard changes?', message: 'This pattern has unsaved changes.', confirmLabel: 'Discard', danger: true }))) return;
    workspace.reset(true);
    const n = workspace.get();
    nameIn.value = ''; descIn.value = ''; catSel.value = 'Custom'; tagsIn.value = '';
    pi.set({ pattern: '', flags: n.flags });
    paintDetailsBadge();
  }

  /* --------------------------------------------------------------- boot */
  S.analysis = evaluator.analyze(S.pattern, S.flags);
  pi.setError(!!(S.pattern && !S.analysis.ok));
  paintStatus(); paintCounts(); paintDetailsBadge(); paintResults();
  if (S.pattern || S.text) { setBusy(true); run(); }

  return {
    el,
    onShow() { pi.layout(); textEd.layout(); tabsC.layout(); if (!S.pattern) pi.editor.focus(); },
    destroy() { destroyed = true; seq++; workspace.flush(); scope.dispose(); },
  };
}

module.exports = { create };
