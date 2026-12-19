'use strict';
/** My patterns: manage saved patterns, run their test cases, import and export collections. */
const { h, clear, createScope, plural, timeAgo, truncate, readClipboard } = require('../dom');
const { icon } = require('../icons');
const C = require('../components');
const { matchSync, validate } = require('../../core/engine');
const IE = require('../../modules/importexport');

function create(ctx, params) {
  const scope = createScope();
  let query = '';
  let cat = 'All';
  const listEl = h('div.col.stagger');
  const chipsEl = h('div.chips');
  const searchIn = h('input.input', { type: 'search', placeholder: 'Search name, tag or pattern', 'aria-label': 'Search saved patterns' });
  const countEl = h('span.xs.muted');

  function paintChips() {
    clear(chipsEl);
    const st = ctx.patterns.stats();
    const names = ['All', '__fav'].concat(Object.keys(st.categories));
    names.forEach((n) => chipsEl.appendChild(h('button.chip' + (cat === n ? '.on' : ''), { type: 'button', on: { click: () => { cat = n; paintChips(); paintList(); } } },
      n === '__fav' ? icon('star', '', 14) : null, n === '__fav' ? 'Favorites' : n)));
  }

  function paintList() {
    clear(listEl);
    const items = ctx.patterns.search(query, cat);
    countEl.textContent = plural(items.length, 'pattern') + (items.length !== ctx.patterns.count() ? ' of ' + ctx.patterns.count() : '');
    if (!ctx.patterns.count()) {
      listEl.appendChild(h('div.card', C.emptyState({ icon: 'star', title: 'Your collection is empty', text: 'Save patterns from the tester, copy a template from the library, or import a collection from a file.',
        action: { label: 'New pattern', icon: 'plus', onClick: () => editDialog(null) }, action2: { label: 'Import a file', onClick: () => importDialog() } })));
      return;
    }
    if (!items.length) { listEl.appendChild(C.emptyState({ icon: 'search', title: 'Nothing matches', text: 'Try different words or another category.' })); return; }
    items.forEach((p, i) => listEl.appendChild(row(p, i)));
  }

  function row(p, i) {
    const star = h('button.btn.ghost.icon.sm.star' + (p.favorite ? '.on' : ''), { 'aria-label': p.favorite ? 'Remove favorite' : 'Mark favorite', on: { click: (e) => { e.stopPropagation(); ctx.patterns.toggleFavorite(p.id); paintList(); } } }, icon('star', '', 18));
    const info = h('div.grow', h('div.t', p.name), h('div.s.mono', truncate(p.pattern, 90)),
      h('div.row.wrap', { style: { gap: '6px', marginTop: '4px' } }, h('span.badge', p.category), p.flags ? h('span.badge', '/' + p.flags) : null,
        p.examples.length ? h('span.badge.info', plural(p.examples.length, 'case')) : null, p.tags.slice(0, 3).map((t) => h('span.badge', '#' + t)), h('span.m.end', timeAgo(p.updatedAt))));
    return h('div.li', { style: { '--i': Math.min(i, 10), alignItems: 'flex-start', cursor: 'pointer' }, role: 'button', tabindex: '0', on: { click: () => ctx.openInTester(p), keydown: (e) => { if (e.key === 'Enter') ctx.openInTester(p); } } },
      h('span.tile-ic', icon('flask', '', 18)), info, h('div.col', { style: { gap: '2px' } }, star,
        h('button.btn.ghost.icon.sm', { 'aria-label': 'Actions for ' + p.name, on: { click: (e) => { e.stopPropagation(); menu(p); } } }, icon('more'))));
  }

  function menu(p) {
    C.sheet({
      title: p.name,
      items: [
        { icon: 'flask', label: 'Open in tester', onClick: () => ctx.openInTester(p) },
        { icon: 'edit', label: 'Edit details and test cases', onClick: () => editDialog(p) },
        { icon: 'check', label: 'Run test cases', sub: p.examples.length ? plural(p.examples.length, 'case') : 'No cases saved yet', onClick: () => runCases(p) },
        { icon: 'copy', label: 'Duplicate', onClick: () => { const r = ctx.patterns.duplicate(p.id); if (r.ok) { C.toast('Duplicated'); paintChips(); paintList(); } else C.toast(r.errors.join(' '), 'bad'); } },
        { icon: 'download', label: 'Export this pattern', onClick: () => exportDialog([p], p.name) },
        { icon: 'trash', label: 'Delete', danger: true, onClick: async () => { if (await C.confirmDialog({ title: 'Delete pattern?', message: '"' + p.name + '" will be removed from this device. This cannot be undone.', confirmLabel: 'Delete', danger: true })) { ctx.patterns.remove(p.id); if (ctx.workspace.get().id === p.id) ctx.workspace.set({ id: null }, true); C.toast('Deleted'); paintChips(); paintList(); } } },
      ],
    });
  }

  /* --------------------------------------------------- create / edit dialog */
  function casesToText(ex) { return (ex || []).map((e) => (e.shouldMatch === false ? '!' : /^[!\\]/.test(e.input) ? '\\' : '') + e.input.replace(/\r?\n/g, ' ')).join('\n'); }
  function textToCases(t) {
    return t.split(/\r?\n/).filter((l) => l.length).map((l) => (l[0] === '!' ? { input: l.slice(1), shouldMatch: false } : { input: l[0] === '\\' && /^\\[!\\]/.test(l) ? l.slice(1) : l, shouldMatch: true })).filter((c) => c.input.length);
  }

  function editDialog(p) {
    const isNew = !p;
    const rec = p || { name: '', pattern: '', flags: ctx.settings.get('defaultFlags'), description: '', category: 'Custom', tags: [], examples: [] };
    const name = h('input.input', { type: 'text', maxlength: '80', placeholder: 'Pattern name' }); name.value = rec.name;
    const pat = h('input.input.mono', { type: 'text', placeholder: 'Pattern (without slashes)', spellcheck: 'false', autocapitalize: 'off', autocorrect: 'off' }); pat.value = rec.pattern;
    const flg = h('input.input.mono', { type: 'text', placeholder: 'gi', spellcheck: 'false', autocapitalize: 'off', maxlength: '8' }); flg.value = rec.flags;
    const desc = h('textarea.input', { rows: 2, maxlength: '500', placeholder: 'What does it do?', style: { fontFamily: 'var(--font-ui)', minHeight: '60px' } }); desc.value = rec.description;
    const catSel = h('select.select', ctx.patterns.categories().map((c) => h('option', { value: c }, c))); catSel.value = rec.category;
    const tags = h('input.input', { type: 'text', placeholder: 'email, validation' }); tags.value = rec.tags.join(', ');
    const cases = h('textarea.input', { rows: 4, placeholder: 'ann@example.com\n!not an email', spellcheck: 'false' }); cases.value = casesToText(rec.examples);
    const err = h('div.status.bad.hidden');
    const live = h('div.xs.muted');
    function check() {
      const v = validate(pat.value, flg.value);
      live.textContent = !pat.value ? '' : v.ok ? 'Valid pattern.' : v.error.message;
      live.style.color = v.ok ? 'var(--ok)' : 'var(--bad)';
    }
    pat.addEventListener('input', check); flg.addEventListener('input', check); check();
    C.modal({
      title: isNew ? 'New pattern' : 'Edit pattern', wide: true,
      body: h('div.col', err,
        h('div.meta-grid', h('label.field', 'Name', name), h('label.field', 'Category', catSel)),
        h('div.meta-grid', { style: { gridTemplateColumns: '3fr 1fr' } }, h('label.field', 'Pattern', pat), h('label.field', 'Flags', flg)),
        live,
        h('label.field', 'Description', desc), h('label.field', 'Tags', tags),
        h('label.field', 'Test cases', cases, h('span.hint', 'One per line. Start a line with ! if it should NOT match (write \\! for a literal leading !). Cases are single-line.'))),
      actions: [{ label: 'Cancel' }, {
        label: 'Save', primary: true, icon: 'save',
        onClick: () => {
          const data = { name: name.value, pattern: pat.value, flags: flg.value, description: desc.value, category: catSel.value, tags: tags.value.split(',').map((t) => t.trim()).filter(Boolean), examples: textToCases(cases.value) };
          const v = validate(data.pattern, data.flags);
          if (data.pattern && !v.ok) { err.classList.remove('hidden'); err.textContent = v.error.message; return false; }
          const res = isNew ? ctx.patterns.create(data) : ctx.patterns.update(p.id, data);
          if (!res.ok) { err.classList.remove('hidden'); err.textContent = res.errors.join(' '); return false; }
          C.toast(isNew ? 'Pattern created' : 'Changes saved');
          paintChips(); paintList();
          return undefined;
        },
      }],
    });
    setTimeout(() => { try { (isNew ? name : pat).focus(); } catch (e) { /* ignore */ } }, 80);
  }

  /* --------------------------------------------------------- run test cases */
  function runCases(p) {
    if (!p.examples.length) return C.toast('This pattern has no test cases yet. Add some under Edit.', 'info', 3000);
    const flags = p.flags.replace(/[gy]/g, '');
    let passed = 0;
    const rows = p.examples.map((e, i) => {
      const r = matchSync(p.pattern, flags, e.input, { maxMatches: 1 });
      const matched = r.ok && r.matches.length > 0;
      const expect = e.shouldMatch !== false;
      const pass = r.ok && matched === expect;
      if (pass) passed++;
      return h('div.check.' + (pass ? 'pass' : 'fail'), { style: { '--i': i } }, h('span.mark', pass ? icon('check', '', 14) : icon('x', '', 14)),
        h('div', h('code', JSON.stringify(e.input)), h('div.xs.muted', r.ok ? (expect ? 'should match' : 'should NOT match') + ' · ' + (matched ? 'matched "' + truncate(r.matches[0].text, 30) + '"' : 'no match') : r.error.message)),
        h('span.badge' + (pass ? '.ok' : '.bad'), pass ? 'pass' : 'fail'));
    });
    C.modal({ title: p.name + ': ' + passed + '/' + p.examples.length + ' passed', body: h('div.col', rows), actions: [{ label: 'Close' }, { label: 'Open in tester', primary: true, onClick: () => ctx.openInTester(p) }] });
  }

  /* ------------------------------------------------------------------ export */
  function exportDialog(list, label) {
    let fmt = 'json';
    const out = h('textarea.input', { readOnly: true, rows: 10, 'aria-label': 'Export preview', style: { fontSize: '12.5px' } });
    const fname = h('input.input.mono', { type: 'text', 'aria-label': 'File name' });
    const caps = ctx.integration.capabilities();
    const ok = (n) => (caps.find((c) => c.name === n) || {}).ok;
    function text() { return fmt === 'json' ? IE.exportJSON(list, label) : IE.exportText(list); }
    function paint() { out.value = text(); fname.value = IE.suggestFileName(fmt, label); }
    const fmtTabs = C.tabs({ active: 'json', items: [{ id: 'json', label: 'JSON' }, { id: 'text', label: 'Plain text' }], onChange: (id) => { fmt = id; paint(); } });
    paint();
    const btns = h('div.row.wrap',
      h('button.btn.primary', { on: { click: () => C.copyWithToast(out.value, 'Export copied') } }, icon('copy', '', 16), 'Copy'),
      ok('File browser') ? h('button.btn', { on: { click: async () => { const r = await ctx.integration.saveToFolder(fname.value.trim() || 'regex-studio.json', out.value); if (r.ok) C.toast('Saved to ' + r.where, 'ok', 3600); else if (!r.cancelled) C.toast(r.error, 'bad', 4200); } } }, icon('folder', '', 16), 'Save to folder') : null,
      ok('Open in editor tab') ? h('button.btn', { on: { click: () => C.toast(ctx.integration.openInEditor(fname.value.trim() || 'regex-studio.json', out.value) ? 'Opened as a new, unsaved tab' : 'Could not open a tab', 'info') } }, icon('file', '', 16), 'Open in editor') : null,
      !ctx.integration.inAcode ? h('button.btn', { on: { click: () => C.toast(ctx.integration.downloadFile(fname.value.trim() || 'regex-studio.json', out.value, fmt === 'json' ? 'application/json' : 'text/plain') ? 'Download started' : 'Download is not available here', 'info') } }, icon('download', '', 16), 'Download') : null);
    C.modal({ title: 'Export ' + plural(list.length, 'pattern'), wide: true, body: h('div.col', fmtTabs.el, h('label.field', 'File name', fname), out, btns, h('p.xs.muted', 'Nothing is written to your project unless you choose Save to folder or save the opened tab yourself.')), actions: [{ label: 'Done' }] });
    setTimeout(() => fmtTabs.layout(), 60);
  }

  /* ------------------------------------------------------------------ import */
  function importDialog(prefill) {
    let parsed = null;
    let mode = 'merge';
    let dup = 'skip';
    const src = h('textarea.input', { rows: 6, placeholder: 'Paste a collection here (JSON, or /pattern/flags lines), or pick a file.', spellcheck: 'false', 'aria-label': 'Import text' });
    if (prefill) src.value = prefill;
    const preview = h('div.col');
    const opts = h('div.col.hidden');

    const modeTabs = C.tabs({ active: 'merge', items: [{ id: 'merge', label: 'Merge into mine' }, { id: 'replace', label: 'Replace all' }], onChange: (id) => { mode = id; dupRow.classList.toggle('hidden', mode !== 'merge'); paintPreview(); } });
    const dupSel = h('select.select', { 'aria-label': 'When an id already exists' }, h('option', { value: 'skip' }, 'Skip it (keep mine)'), h('option', { value: 'overwrite' }, 'Overwrite mine'), h('option', { value: 'keep-both' }, 'Keep both'));
    dupSel.addEventListener('change', () => { dup = dupSel.value; paintPreview(); });
    const dupRow = h('label.field', 'If a pattern with the same id already exists', dupSel);
    opts.appendChild(modeTabs.el); opts.appendChild(dupRow);

    let applyBtn;
    function parse() {
      const t = src.value;
      clear(preview);
      parsed = null;
      if (!t.trim()) { opts.classList.add('hidden'); setApply(false); return; }
      const r = IE.parseImport(t);
      if (r.errors.length) {
        opts.classList.add('hidden'); setApply(false);
        r.errors.forEach((e) => preview.appendChild(h('div.status.bad', icon('alert', '', 16), h('div', e))));
        return;
      }
      parsed = r;
      opts.classList.remove('hidden');
      paintPreview();
      setTimeout(() => modeTabs.layout(), 30);
    }
    function paintPreview() {
      if (!parsed) return;
      clear(preview);
      const plan = IE.planImport(ctx.patterns.list(), parsed.patterns, mode, dup);
      const bad = parsed.patterns.filter((p) => p.invalid);
      preview.appendChild(h('div.status.ok', icon('check', '', 16), h('div', 'Read ' + plural(parsed.patterns.length, 'pattern') + ' from ' + parsed.format.toUpperCase() + (parsed.skipped ? ' (' + parsed.skipped + ' skipped)' : '') + '.')));
      const lines = [];
      if (mode === 'replace') lines.push('This will REPLACE your ' + plural(ctx.patterns.count(), 'saved pattern') + ' with ' + plural(plan.result.length, 'imported pattern') + '.');
      else lines.push(plan.added.length + ' will be added' + (plan.overwritten.length ? ', ' + plan.overwritten.length + ' overwritten' : '') + (plan.skipped.length ? ', ' + plan.skipped.length + ' skipped as duplicates' : '') + '.');
      if (plan.duplicateIds.length) lines.push(plural(plan.duplicateIds.length, 'id') + ' already exist' + (plan.duplicateIds.length === 1 ? 's' : '') + ' on this device.');
      lines.forEach((l) => preview.appendChild(h('div.status' + (mode === 'replace' ? '.warn' : ''), icon('info', '', 16), h('div', l))));
      if (bad.length) preview.appendChild(h('div.status.warn', icon('alert', '', 16), h('div', plural(bad.length, 'pattern') + ' contain syntax this engine rejects. They will be imported as-is so you can fix them.')));
      parsed.warnings.slice(0, 5).forEach((w) => preview.appendChild(h('div.xs.muted', '• ' + w)));
      preview.appendChild(h('div.mlist', { style: { maxHeight: '180px' } }, parsed.patterns.slice(0, 40).map((p) => h('div.mrow', { style: { gridTemplateColumns: '1fr auto' } }, h('span.t', p.name + '  ' + truncate(p.pattern, 40)), p.invalid ? h('span.badge.bad', 'invalid') : h('span.badge', '/' + p.flags)))));
      setApply(true);
    }
    function setApply(on) { if (applyBtn) applyBtn.disabled = !on; }

    async function pickFile() {
      const f = await ctx.integration.pickFile();
      if (!f) return;
      if (f.error) return C.toast(f.error, 'bad', 4000);
      src.value = f.text; parse(); C.toast('Read ' + f.name);
    }
    async function fromClipboard() {
      const t = await readClipboard();
      if (!t) return C.toast('Could not read the clipboard. Paste into the box.', 'info', 3000);
      src.value = t; parse();
    }
    function fromEditor() {
      const f = ctx.integration.getEditorText();
      if (!f) return C.toast('No open file to read', 'info');
      src.value = f.text; parse(); C.toast('Read "' + f.name + '" (not modified)');
    }
    src.addEventListener('input', scope.debounce(parse, 200));
    const caps = ctx.integration.capabilities();
    const hasFB = (caps.find((c) => c.name === 'File browser') || {}).ok;

    async function applyImport() {
      if (!parsed) return;
      const plan = IE.planImport(ctx.patterns.list(), parsed.patterns, mode, dup);
      if (mode === 'replace') {
        if (!(await C.confirmDialog({ title: 'Replace everything?', message: 'Your ' + plural(ctx.patterns.count(), 'saved pattern') + ' will be replaced. Export first if you want a backup.', confirmLabel: 'Replace', danger: true }))) return;
      }
      ctx.patterns.replaceAll(plan.result);
      C.toast('Imported ' + plural(plan.added.length + plan.overwritten.length, 'pattern'));
      paintChips(); paintList();
      dlg.close();
    }
    const dlg = C.modal({
      title: 'Import patterns', wide: true,
      body: h('div.col',
        h('div.row.wrap', hasFB ? h('button.btn.sm', { on: { click: pickFile } }, icon('folder', '', 16), 'Choose file') : null,
          h('button.btn.sm', { on: { click: fromClipboard } }, icon('paste', '', 16), 'Paste clipboard'),
          ctx.integration.hasEditor() ? h('button.btn.sm', { on: { click: fromEditor } }, icon('file', '', 16), 'Current editor file') : null),
        src, opts, preview),
      actions: [{ label: 'Cancel' }, {
        label: 'Import', primary: true, icon: 'upload',
        onClick: () => { applyImport(); return false; },
      }],
    });
    applyBtn = dlg.el.querySelector('.modal-f .btn.primary');
    setApply(false);
    if (prefill) parse();
  }

  async function exportAll() {
    const list = ctx.patterns.list();
    if (!list.length) return C.toast('There is nothing to export yet', 'info');
    exportDialog(list, 'regex-studio-patterns');
  }

  searchIn.addEventListener('input', scope.debounce(() => { query = searchIn.value; paintList(); }, 120));
  paintChips(); paintList();
  const offChange = ctx.patterns.on(() => { /* changes come from this view; repaint handled locally */ });
  scope.add(offChange);

  const el = h('div.stack',
    h('div.page-h', h('div.grow', h('h2', 'My patterns'), h('p', 'Saved on this device only. Export a file to back them up or share them.')),
      h('div.row.wrap', h('button.btn.primary.sm', { on: { click: () => editDialog(null) } }, icon('plus', '', 16), 'New'),
        h('button.btn.sm', { on: { click: () => importDialog() } }, icon('upload', '', 16), 'Import'),
        h('button.btn.sm', { on: { click: exportAll } }, icon('download', '', 16), 'Export'))),
    h('div.stack', searchIn, chipsEl, h('div.row', countEl)), listEl);

  if (params && params.import) scope.timeout(() => importDialog(), 380);

  return { el, destroy() { scope.dispose(); } };
}

module.exports = { create };
