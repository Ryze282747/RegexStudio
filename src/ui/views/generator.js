'use strict';
/** Pattern builder: options in, verified JavaScript regex out. */
const { h, clear, createScope, plural } = require('../dom');
const { icon } = require('../icons');
const C = require('../components');
const E = require('../editors');
const G = require('../../modules/generator');
const { explain } = require('../../core/explain');
const literal = require('../../modules/literal');

const PRESETS = [
  { name: 'Username', o: { letters: 'both', digits: true, underscore: true, minLength: 3, maxLength: 16, extraChars: '.-' } },
  { name: 'PIN (6 digits)', o: { letters: 'none', digits: true, minLength: 6, maxLength: 6 } },
  { name: 'Strong password', o: { letters: 'both', digits: true, minLength: 8, maxLength: 64, requireDigits: 1, requireUpper: 1, requireLower: 1, requireSymbols: 1, optionalSymbols: '!@#$%^&*' } },
  { name: 'Phone-like 3-3-4', o: { letters: 'none', digits: true, minLength: 3, maxLength: 4, repeatMin: 3, repeatMax: 3, separator: '-' } },
  { name: 'Hex id', o: { letters: 'none', digits: false, ranges: '0-9, a-f', minLength: 8, maxLength: 8, prefix: '0x' } },
];

function create(ctx) {
  const scope = createScope();
  let opts = Object.assign({}, G.DEFAULT_OPTIONS);
  let gen = null;
  const out = h('div.stack');
  const form = h('div.col');
  const fields = {};

  function field(label, key, kind, extra) {
    extra = extra || {};
    let input;
    if (kind === 'select') {
      input = h('select.select', extra.options.map((o) => h('option', { value: o[0] }, o[1])));
      input.value = opts[key];
      input.addEventListener('change', () => { opts[key] = input.value; update(); });
    } else if (kind === 'bool') {
      return h('div.setting', { style: { padding: '8px 0' } }, h('div.lbl', h('b', label), extra.hint ? h('span', extra.hint) : null), C.switchEl(opts[key], (v) => { opts[key] = v; update(); }, label));
    } else {
      input = h('input.input' + (extra.mono ? '.mono' : ''), { type: kind === 'number' ? 'number' : 'text', placeholder: extra.ph || '', inputmode: kind === 'number' ? 'numeric' : null, min: kind === 'number' ? '0' : null, spellcheck: 'false', autocapitalize: 'off' });
      input.value = opts[key];
      input.addEventListener('input', () => { opts[key] = input.value; update(); });
    }
    fields[key] = input;
    return h('label.field', label, input, extra.hint ? h('span.hint', extra.hint) : null);
  }

  function buildForm() {
    clear(form);
    Object.keys(fields).forEach((k) => delete fields[k]);
    form.appendChild(h('div.grid.c2',
      field('Letters', 'letters', 'select', { options: [['both', 'Upper and lower case'], ['lower', 'Lowercase only'], ['upper', 'Uppercase only'], ['none', 'No letters']] }),
      field('Extra allowed characters', 'extraChars', 'text', { mono: true, ph: '.-@', hint: 'Escaped for you.' })));
    form.appendChild(h('div.grid.c2', field('Allow digits', 'digits', 'bool'), field('Allow underscore', 'underscore', 'bool'), field('Allow spaces', 'space', 'bool')));
    form.appendChild(h('div.grid.c3',
      field('Min length', 'minLength', 'number'), field('Max length', 'maxLength', 'number', { ph: 'no limit' }),
      field('Character ranges', 'ranges', 'text', { mono: true, ph: 'a-f, 0-5' })));
    form.appendChild(h('div.grid.c4',
      field('Required digits', 'requireDigits', 'number'), field('Required letters', 'requireLetters', 'number'),
      field('Required uppercase', 'requireUpper', 'number'), field('Required lowercase', 'requireLower', 'number')));
    form.appendChild(h('div.grid.c2', field('Required symbols', 'requireSymbols', 'number'), field('Allowed symbols', 'optionalSymbols', 'text', { mono: true, ph: '!@#$', hint: 'Letters, digits and spaces are ignored here.' })));
    form.appendChild(h('div.grid.c2', field('Prefix', 'prefix', 'text', { mono: true }), field('Suffix', 'suffix', 'text', { mono: true })));
    form.appendChild(h('div.grid.c3', field('Repeat body (min)', 'repeatMin', 'number'), field('Repeat body (max)', 'repeatMax', 'number', { ph: 'no limit' }), field('Separator', 'separator', 'text', { mono: true, ph: '-' })));
    form.appendChild(h('div.grid.c2', field('Anchor to whole text', 'anchors', 'bool', { hint: 'Adds ^ and $' }), field('Ignore case', 'ignoreCase', 'bool')));
  }

  function update() { scheduleRun(); }
  const scheduleRun = scope.debounce(render, 150);

  function render() {
    gen = G.generate(opts);
    clear(out);
    if (!gen.ok) {
      out.appendChild(h('div.status.bad', icon('alert', '', 16), h('div', gen.errors.join(' '))));
      return;
    }
    let cur = { pattern: gen.pattern, flags: gen.flags };
    const pi = E.patternInput({ pattern: gen.pattern, flags: gen.flags, label: 'Generated pattern', onChange: (v) => { cur = v; paintExplain(); } });
    const exBox = h('div');
    function paintExplain() {
      clear(exBox);
      const ex = explain(cur.pattern, cur.flags);
      if (!ex.ok) { exBox.appendChild(h('div.status.bad', icon('alert', '', 16), h('div', ex.error.message))); return; }
      exBox.appendChild(h('div.ex-list', ex.entries.slice(0, 40).map((e, i) => h('div.ex', { style: { '--dep': e.depth, '--i': Math.min(i, 12), cursor: 'default' } }, h('code', e.token), h('span.d', e.text)))));
      if (ex.entries.length > 40) exBox.appendChild(h('p.xs.muted', '… and ' + (ex.entries.length - 40) + ' more tokens. Open it in the tester for the full explanation.'));
    }
    paintExplain();
    out.appendChild(h('section.card', h('div.card-h', icon('wand', '', 16), h('div.card-t', 'Generated pattern'), h('span.end.badge.ok', 'verified')),
      pi.el,
      gen.warnings.map((w) => h('div.status.warn', { style: { marginTop: '8px' } }, icon('info', '', 16), h('div', w))),
      h('p.xs.muted', { style: { marginTop: '8px' } }, 'You can edit the pattern above. It is generated for JavaScript; other regex engines may treat some details differently.'),
      h('div.row.wrap', { style: { marginTop: '10px' } },
        h('button.btn.primary', { on: { click: () => { ctx.workspace.reset(false); ctx.workspace.set({ pattern: cur.pattern, flags: cur.flags, name: 'Generated pattern', text: gen.samples.valid.concat(gen.samples.invalid.filter(Boolean)).join('\n') }); ctx.navigate('test'); } } }, icon('flask', '', 18), 'Test it'),
        h('button.btn', { on: { click: () => C.copyWithToast(literal.format(cur.pattern, cur.flags), 'Pattern copied') } }, icon('copy', '', 16), 'Copy'),
        h('button.btn', { on: { click: () => { const r = ctx.patterns.create({ name: 'Generated pattern', pattern: cur.pattern, flags: cur.flags, category: 'Custom', tags: ['generated'], examples: gen.samples.valid.map((s) => ({ input: s, shouldMatch: true })).concat(gen.samples.invalid.filter(Boolean).map((s) => ({ input: s, shouldMatch: false }))) }); C.toast(r.ok ? 'Saved to My patterns' : r.errors.join(' '), r.ok ? 'ok' : 'bad'); } } }, icon('save', '', 16), 'Save'))));
    out.appendChild(h('div.grid.c2',
      h('section.card', h('div.card-h', h('div.card-t', 'Sample strings'), h('span.end.xs.muted', 'checked against the pattern')),
        h('div.col', { style: { gap: '6px' } }, gen.samples.valid.map((s) => sample(s, true)).concat(gen.samples.invalid.map((s) => sample(s, false))))),
      h('section.card', h('div.card-h', h('div.card-t', 'In plain words')), exBox)));
  }
  function sample(s, ok) {
    return h('div.check.' + (ok ? 'pass' : 'fail'), { style: { gridTemplateColumns: 'auto 1fr' } }, h('span.mark', ok ? icon('check', '', 14) : icon('x', '', 14)),
      h('code', s === '' ? '(empty)' : JSON.stringify(s)));
  }

  const presetRow = h('div.chips', PRESETS.map((p) => h('button.chip', { type: 'button', on: { click: () => { opts = Object.assign({}, G.DEFAULT_OPTIONS, p.o); buildForm(); render(); C.toast('Loaded preset: ' + p.name, 'info', 1400); } } }, p.name)));

  buildForm(); render();
  const el = h('div.stack',
    h('div.page-h', h('div.grow', h('h2', 'Pattern builder'), h('p', 'Describe what text should look like. Regex Studio writes the pattern, explains it and checks it against generated samples.'))),
    h('div.xs.muted', 'Start from a preset'), presetRow,
    h('div.ws', h('section.card', h('div.card-h', h('div.card-t', 'Options')), form), out));
  return { el, onShow() {}, destroy() { scope.dispose(); } };
}

module.exports = { create };
