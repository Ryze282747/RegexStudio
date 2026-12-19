'use strict';
/** Replace playground: JavaScript String.prototype.replace semantics, with a per-match preview. */
const { h, clear, createScope, plural, visible, truncate } = require('../dom');
const { icon } = require('../icons');
const C = require('../components');
const E = require('../editors');
const { expandTemplate } = require('../../core/engine');

function create(ctx) {
  const scope = createScope();
  const ws = ctx.workspace;
  const w0 = ws.get();
  const S = { pattern: w0.pattern, flags: w0.flags, text: w0.text, replacement: w0.replacement || '' };
  let seq = 0;
  let last = null;
  let destroyed = false;

  const busy = h('div.busy-bar');
  const status = h('div', { style: { marginTop: '8px' } });
  const chips = h('div.row.wrap', { style: { gap: '6px', marginTop: '8px' } });

  const pi = E.patternInput({ pattern: S.pattern, flags: S.flags, onChange: ({ pattern, flags }) => { S.pattern = pattern; S.flags = flags; ws.set({ pattern, flags }); schedule(); paintChips(); } });
  const repIn = h('input.input.mono', { type: 'text', placeholder: 'Replacement, e.g. $2/$1', spellcheck: 'false', autocapitalize: 'off', autocorrect: 'off', 'aria-label': 'Replacement', value: S.replacement });
  repIn.addEventListener('input', () => { S.replacement = repIn.value; ws.set({ replacement: repIn.value }); schedule(); });

  const srcEd = C.overlayEditor({
    value: S.text, multiline: true, rows: 4, maxHeight: 260, label: 'Original text', placeholder: 'Text to transform…',
    highlight: (v) => (last && last.text === v && last.match && last.match.ok ? E.matchNode(v, last.match.matches, -1, 'matches') : null),
    onInput: (v) => { S.text = v; ws.set({ text: v }, true); schedule(); },
  });
  const outEd = C.overlayEditor({ value: '', multiline: true, rows: 4, maxHeight: 260, label: 'Result', plain: true, readOnly: true });
  const info = h('span.badge');
  const preview = h('div');

  function insertToken(tok) {
    const a = repIn.selectionStart == null ? repIn.value.length : repIn.selectionStart;
    const b = repIn.selectionEnd == null ? a : repIn.selectionEnd;
    repIn.value = repIn.value.slice(0, a) + tok + repIn.value.slice(b);
    const pos = a + tok.length;
    try { repIn.focus(); repIn.setSelectionRange(pos, pos); } catch (e) { /* ignore */ }
    S.replacement = repIn.value; ws.set({ replacement: repIn.value }); schedule();
  }
  function paintChips() {
    clear(chips);
    const a = ctx.evaluator.analyze(S.pattern, S.flags);
    const toks = [['$&', 'whole match'], ['$`', 'before'], ["$'", 'after'], ['$$', 'literal $']];
    const n = a.ok ? a.groupCount : 0;
    for (let i = 1; i <= Math.min(n, 9); i++) toks.unshift(['$' + i, 'group ' + i]);
    const names = a.ok && a.parsed && a.parsed.groupNames ? a.parsed.groupNames.filter(Boolean) : [];
    names.slice(0, 6).forEach((nm) => toks.unshift(['$<' + nm + '>', 'named group']));
    toks.forEach((t) => chips.appendChild(h('button.chip', { type: 'button', title: t[1], 'aria-label': 'Insert ' + t[0] + ' (' + t[1] + ')', on: { click: () => insertToken(t[0]) } }, h('span.mono', t[0]))));
  }

  const schedule = scope.debounce(() => { busy.classList.add('on'); run(); }, Math.max(0, ctx.settings.get('debounceMs')));

  async function run() {
    const my = ++seq;
    if (!S.pattern) {
      last = { text: S.text }; busy.classList.remove('on'); outEd.setValue(''); srcEd.refresh(); info.textContent = ''; info.className = 'badge'; clear(status); clear(preview);
      status.appendChild(h('div.xs.muted', 'Enter a pattern and a replacement. The result updates as you type.'));
      return;
    }
    const base = { pattern: S.pattern, flags: S.flags, text: S.text, replacement: S.replacement };
    // Sequential on purpose: the runner has one worker slot and concurrent calls would cancel each other.
    const rep = await ctx.evaluator.replace(base);
    if (destroyed || my !== seq) return;
    const match = await ctx.evaluator.evaluate({ pattern: S.pattern, flags: S.flags, text: S.text });
    if (destroyed || my !== seq) return;
    busy.classList.remove('on');
    last = { text: S.text, match: match.result };
    clear(status); clear(preview);
    srcEd.refresh();
    pi.setError(!match.analysis.ok);
    if (!rep.result.ok) {
      outEd.setValue('');
      info.textContent = ''; info.className = 'badge';
      status.appendChild(h('div.status.bad', icon('alert', '', 16), h('div', rep.result.error ? rep.result.error.message : 'Could not run the replacement',
        rep.result.blocked ? h('div', { style: { marginTop: '8px' } }, h('button.btn.sm', { on: { click: forceRun } }, icon('play', '', 16), 'Run anyway (may freeze)')) : null)));
      return;
    }
    const r = rep.result;
    outEd.setValue(r.output);
    info.className = 'badge ' + (r.changed ? 'ok' : '');
    info.textContent = plural(r.count, 'replacement') + (r.changed ? '' : ' · text unchanged');
    if (S.flags.indexOf('g') < 0 && match.result.ok && match.result.matches.length) status.appendChild(h('div.status', icon('info', '', 16), h('div', 'Without the g flag only the first match is replaced.')));
    if (match.result.ok && (match.result.truncated || match.result.inputTruncated)) status.appendChild(h('div.status.warn', icon('alert', '', 16), h('div', 'The preview below is limited by your input or match limits. The result text above is complete only for the processed part.')));
    paintPreview(match.result);
  }
  async function forceRun() {
    busy.classList.add('on');
    const my = ++seq;
    const base = { pattern: S.pattern, flags: S.flags, text: S.text, replacement: S.replacement, allowUnsafe: true };
    const rep = await ctx.evaluator.replace(base);
    if (destroyed || my !== seq) return;
    busy.classList.remove('on');
    if (rep.result.ok) { outEd.setValue(rep.result.output); info.textContent = plural(rep.result.count, 'replacement'); info.className = 'badge ok'; clear(status); }
    else { clear(status); status.appendChild(h('div.status.bad', icon('alert', '', 16), h('div', rep.result.error.message))); }
  }

  function paintPreview(res) {
    if (!res.ok || !res.matches.length) return;
    const global = S.flags.indexOf('g') >= 0;
    const list = (global ? res.matches : res.matches.slice(0, 1)).slice(0, 40);
    preview.appendChild(h('div.card-h', { style: { marginTop: '14px' } }, h('div.card-t', 'Per-match preview'), h('span.end.xs.muted', 'first ' + list.length + (res.matches.length > list.length && global ? ' of ' + res.matches.length : ''))));
    preview.appendChild(h('div.col', { style: { gap: '6px' } }, list.map((m, i) => {
      let rep;
      try { rep = expandTemplate(S.replacement, m, S.text, res.groupCount, res.hasNamedGroups); } catch (e) { rep = '(error)'; }
      return h('div.check', { style: { '--i': Math.min(i, 8), gridTemplateColumns: '1fr auto 1fr' } },
        h('code', m.length ? visible(truncate(m.text, 60)) : '(empty)'), icon('arrowRight', '', 16), h('code', rep === '' ? h('span.muted', '(nothing)') : visible(truncate(rep, 60))));
    })));
  }

  const inputsCard = h('section.card',
    h('div.card-h', h('div.card-t', 'Find'), h('span.end.xs.muted', 'JavaScript flavour')),
    pi.el, busy,
    h('div.card-h', { style: { margin: '14px 0 6px' } }, h('div.card-t', 'Replace with')),
    repIn, chips, status);

  const textCard = h('section.card',
    h('div.card-h', h('div.card-t', 'Original'), h('span.end'), h('button.btn.ghost.sm', { on: { click: () => { srcEd.setValue(''); S.text = ''; ws.set({ text: '' }, true); schedule(); } } }, icon('x', '', 14), 'Clear')), srcEd.el);

  const resultCard = h('section.card',
    h('div.card-h', h('div.card-t', 'Result'), info, h('span.end'),
      h('button.btn.sm', { on: { click: () => C.copyWithToast(outEd.getValue(), 'Result copied') } }, icon('copy', '', 14), 'Copy'),
      h('button.btn.ghost.sm', { on: { click: () => { outEd.setValue(''); info.textContent = ''; info.className = 'badge'; clear(preview); clear(status); } } }, icon('undo', '', 14), 'Reset output')),
    outEd.el, preview,
    ctx.integration.hasEditor() ? h('div.row', { style: { marginTop: '12px' } }, h('button.btn.sm', { on: { click: toEditor } }, icon('edit', '', 14), 'Insert result into editor'), h('span.xs.muted', 'At the cursor, only when you tap.')) : null);

  async function toEditor() {
    const t = outEd.getValue();
    if (!t) return C.toast('There is no result to insert yet', 'info');
    if (await C.confirmDialog({ title: 'Insert into the open file?', message: 'The result will be inserted at the cursor in your current editor tab. Nothing else in the file changes.', confirmLabel: 'Insert' })) {
      C.toast(ctx.integration.insertText(t) ? 'Inserted into the editor' : 'Could not insert into the editor', 'info');
    }
  }

  const el = h('div.stack',
    h('div.page-h', h('div.grow', h('h2', 'Replace'), h('p', 'Preview a search-and-replace before you do it anywhere real. Uses JavaScript replacement rules: $1, $<name>, $&.'))),
    h('div.ws', h('div.col.gap-lg', inputsCard, textCard), resultCard));

  paintChips(); run();
  return { el, onShow() { pi.layout(); srcEd.layout(); outEd.layout(); }, destroy() { destroyed = true; seq++; scope.dispose(); } };
}

module.exports = { create };
