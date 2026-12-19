'use strict';
/** Settings, data management and About (including the live Acode capability report). */
const { h, clear, createScope, plural } = require('../dom');
const { icon } = require('../icons');
const C = require('../components');
const { CATEGORIES } = require('../../data/library');
const { FLAGS, isFlagSupported } = require('../../core/engine');
const { getErrorLog, clearErrorLog } = require('../../modules/events');
const plugin = require('../../../plugin.json');

function create(ctx) {
  const scope = createScope();
  const s = ctx.settings;

  function row(label, hint, control, errEl) {
    return h('div.setting', h('div.lbl', h('b', label), h('span', hint), errEl || null), h('div.ctl', control));
  }
  function select(key, options) {
    const el = h('select.select', { 'aria-label': key }, options.map((o) => h('option', { value: o[0] }, o[1])));
    el.value = s.get(key);
    el.addEventListener('change', () => { s.set(key, el.value); });
    return el;
  }
  function number(key, unit) {
    const err = h('div.err.hidden');
    const el = h('input.input', { type: 'number', inputmode: 'numeric', 'aria-label': key });
    el.value = s.get(key);
    el.addEventListener('change', () => {
      const r = s.set(key, el.value);
      if (!r.ok) { err.textContent = r.error; err.classList.remove('hidden'); el.value = s.get(key); } else err.classList.add('hidden');
    });
    return { el, err };
  }
  function numRow(key, label, hint) { const n = number(key); return row(label, hint, n.el, n.err); }
  function toggle(key, label, hint) { return row(label, hint, C.switchEl(s.get(key), (v) => s.set(key, v), label)); }

  const flagsIn = h('input.input.mono', { type: 'text', maxlength: '8', 'aria-label': 'Default flags', spellcheck: 'false', autocapitalize: 'off' });
  flagsIn.value = s.get('defaultFlags');
  const flagsErr = h('div.err.hidden');
  flagsIn.addEventListener('change', () => { const r = s.set('defaultFlags', flagsIn.value); if (!r.ok) { flagsErr.textContent = r.error; flagsErr.classList.remove('hidden'); flagsIn.value = s.get('defaultFlags'); } else { flagsErr.classList.add('hidden'); flagsIn.value = r.value; } });

  const appearance = h('section.card', h('div.card-h', h('div.card-t', 'Appearance')),
    row('Theme', 'Auto follows Acode', select('theme', [['auto', 'Follow Acode'], ['dark', 'Dark'], ['light', 'Light']])),
    row('Animations', 'Auto respects the system “reduce motion” setting', select('animations', [['auto', 'Auto'], ['on', 'Always on'], ['off', 'Off']])),
    row('Match highlighting', 'In the test string', select('highlight', [['groups', 'Matches and groups'], ['matches', 'Matches only'], ['off', 'Off']])),
    row('Visualizer', 'Starting state of the Tree tab', select('visualizer', [['expanded', 'Expanded'], ['collapsed', 'Collapsed']])));

  const behaviour = h('section.card', h('div.card-h', h('div.card-t', 'Testing')),
    toggle('liveEval', 'Live evaluation', 'Match as you type. Off shows a Run button instead.'),
    numRow('debounceMs', 'Debounce (ms)', 'Wait after typing before evaluating'),
    numRow('maxInput', 'Max test input (characters)', 'Longer text is cut for matching only, never edited'),
    numRow('maxMatches', 'Max matches', 'Stops collecting after this many'),
    numRow('timeoutMs', 'Time limit (ms)', 'Risky patterns run in a worker and are stopped after this'),
    row('Default flags', 'Used for new patterns', flagsIn, flagsErr),
    row('Default library category', 'Shown first in Library', select('defaultCategory', [['All', 'All']].concat(CATEGORIES.map((c) => [c, c])))),
    toggle('autoSave', 'Auto-save edits', 'Updates a saved pattern as you edit it in the tester'));

  const data = h('section.card', h('div.card-h', h('div.card-t', 'Data')),
    numRow('historyLimit', 'History size', '0 turns history off'),
    h('div.row.wrap', { style: { paddingTop: '12px' } },
      h('button.btn.sm', { on: { click: () => ctx.navigate('patterns') } }, icon('download', '', 16), 'Export or import'),
      h('button.btn.sm', { on: { click: () => { ctx.history.clear(); ctx.history.clearRecent(); C.toast('History cleared'); } } }, icon('history', '', 16), 'Clear history'),
      h('button.btn.sm', { on: { click: async () => { if (await C.confirmDialog({ title: 'Reset lesson progress?', message: 'Lessons will be marked as not done.', confirmLabel: 'Reset', danger: true })) { ctx.progress.reset(); C.toast('Progress reset'); } } } }, icon('refresh', '', 16), 'Reset lessons'),
      h('button.btn.sm', { on: { click: () => { s.reset(); C.toast('Settings restored'); ctx.navigate('settings'); } } }, icon('undo', '', 16), 'Restore defaults'),
      h('button.btn.sm.danger', { on: { click: wipe } }, icon('trash', '', 16), 'Delete all data')),
    h('p.xs.muted', { style: { marginTop: '10px' } }, 'Storage: ' + ctx.storage.kind + (ctx.storage.kind === 'memory' ? ' (nothing is kept after closing; local storage is unavailable here)' : '') + '. Data never leaves this device.'));

  async function wipe() {
    if (!(await C.confirmDialog({ title: 'Delete all Regex Studio data?', message: 'Saved patterns, history, settings and lesson progress will be erased from this device. Export first if you want a backup.', confirmLabel: 'Delete everything', danger: true }))) return;
    ['patterns', 'libfavs', 'history', 'recent', 'progress', 'workspace', 'settings'].forEach((k) => ctx.storage.remove(k));
    ctx.patterns.reload(); ctx.history.clear(); ctx.history.clearRecent(); ctx.progress.reset(); s.reset(); ctx.workspace.reset(false);
    C.toast('All data deleted');
    ctx.navigate('dashboard');
  }

  /* ----------------------------------------------------------------- about */
  const caps = ctx.integration.capabilities();
  const capList = h('div', caps.map((c) => h('div.setting', { style: { padding: '8px 0' } }, h('span.badge.' + (c.ok ? 'ok' : 'warn'), c.ok ? 'available' : 'missing'), h('div.lbl', h('b', c.name), h('span', c.note)))));
  const flagList = h('div.row.wrap', { style: { gap: '6px' } }, FLAGS.map((f) => h('span.badge.' + (isFlagSupported(f.key) ? 'ok' : 'warn'), { title: f.name }, f.key + (isFlagSupported(f.key) ? '' : ' unsupported'))));
  const log = getErrorLog();
  const about = h('section.card', h('div.card-h', h('div.card-t', 'About')),
    h('div.row', { style: { alignItems: 'flex-start' } }, h('div.logo', { 'aria-hidden': 'true' }, 'R'), h('div.grow', h('b', plugin.name + ' ' + plugin.version), h('div.sm.muted', plugin.description))),
    h('div.divider'),
    h('div.sm', 'By ', plugin.author && plugin.author.name ? plugin.author.name : 'Zylle Mojica', ' · ', plugin.license, ' licence · ', plugin.id),
    h('p.sm.muted', { style: { marginTop: '8px' } }, 'Offline by design: no network calls, no analytics, no accounts. Patterns are evaluated with this device’s own JavaScript regex engine, so results show JavaScript behaviour only, not PCRE, Python, .NET or other flavours.'),
    h('div.divider'),
    h('div.card-t', 'Regex flags in this engine'), h('div', { style: { marginTop: '8px' } }, flagList),
    h('div.divider'),
    h('details.fold', h('summary', icon('shield', '', 16), h('span', 'Acode integration report'), icon('chevronDown', 'fold-chev', 16)),
      h('p.xs.muted', { style: { margin: '8px 0' } }, 'Each feature is detected at runtime. Anything marked missing falls back to a simpler behaviour instead of failing.'), capList),
    h('details.fold', { style: { marginTop: '8px' } }, h('summary', icon('bug', '', 16), h('span', 'Diagnostics log'), h('span.badge' + (log.length ? '.warn' : ''), String(log.length)), icon('chevronDown', 'fold-chev', 16)),
      log.length ? h('div.col', { style: { marginTop: '8px' } }, log.slice().reverse().slice(0, 12).map((e) => h('div.codeblock.xs', (e.context ? e.context + ': ' : '') + (e.message || String(e))))) : h('p.xs.muted', { style: { margin: '8px 0' } }, 'No internal errors recorded this session.'),
      log.length ? h('button.btn.sm', { style: { marginTop: '8px' }, on: { click: () => { clearErrorLog(); C.toast('Log cleared'); ctx.navigate('settings'); } } }, 'Clear log') : null));

  const el = h('div.stack', h('div.page-h', h('div.grow', h('h2', 'Settings'), h('p', 'Saved automatically. Invalid values are rejected instead of stored.'))),
    h('div.grid.c2', h('div.stack', appearance, data), h('div.stack', behaviour, about)));
  return { el, destroy() { scope.dispose(); } };
}

module.exports = { create };
