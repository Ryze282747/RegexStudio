'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createStorage, memoryBackend, PREFIX } = require('../src/modules/storage');
const { createSettings, validateValue, sanitize, DEFAULTS } = require('../src/modules/settings');
const { createPatternManager, normalize } = require('../src/modules/patterns');
const { createHistory } = require('../src/modules/history');
const IE = require('../src/modules/importexport');
const { compareMatches, explainDifferences } = require('../src/modules/compare');
const { generate } = require('../src/modules/generator');
const { buildMatchSegments, buildTokenSegments } = require('../src/core/highlight');
const { createWorkspace } = require('../src/modules/workspace');
const { createEmitter } = require('../src/modules/events');
const E = require('../src/core/engine');
const { tokenize } = require('../src/core/parser');

const fresh = () => createStorage(memoryBackend());

test('storage: round trip, missing key and corrupted data recovery', () => {
  const be = memoryBackend();
  const s = createStorage(be);
  assert.equal(s.get('nothing', 'fb'), 'fb');
  assert.equal(s.set('k', { a: 1 }), true);
  assert.deepEqual(s.get('k', null), { a: 1 });
  be.setItem(PREFIX + 'bad', '{not json');
  assert.deepEqual(s.get('bad', ['fallback']), ['fallback']);
  assert.ok(s.recovered.includes('bad'));
  assert.equal(be.getItem(PREFIX + 'bad'), null);
  assert.equal(be.getItem(PREFIX + 'bad.corrupt'), '{not json');
  be.setItem(PREFIX + 'shape', '{"x":1}');
  assert.deepEqual(s.get('shape', [], Array.isArray), []);
});

test('storage: write failures return false instead of throwing', () => {
  const be = memoryBackend();
  be.setItem = () => { throw new Error('quota'); };
  const s = createStorage(be);
  assert.equal(s.set('k', 1), false);
  assert.ok(s.lastError);
});

test('settings: validation, persistence, bad stored values', () => {
  assert.equal(validateValue('debounceMs', 99999).ok, false);
  assert.equal(validateValue('debounceMs', '150').value, 150);
  assert.equal(validateValue('defaultFlags', 'gg').ok, false);
  assert.equal(validateValue('defaultFlags', 'ig').value, 'gi');
  assert.equal(validateValue('theme', 'purple').ok, false);
  assert.equal(validateValue('nonsense', 1).ok, false);
  assert.equal(sanitize({ debounceMs: -5, theme: 'dark', junk: 1 }).settings.debounceMs, DEFAULTS.debounceMs);
  const st = fresh();
  const s = createSettings(st);
  let seen = null;
  s.on((e) => { seen = e; });
  assert.equal(s.set('theme', 'light').ok, true);
  assert.equal(seen.key, 'theme');
  assert.equal(createSettings(st).get('theme'), 'light');
  assert.equal(s.set('theme', 'nope').ok, false);
  assert.equal(s.get('theme'), 'light');
  st.set('settings', { theme: 'bogus', maxInput: 5 });
  const s2 = createSettings(st);
  assert.equal(s2.get('theme'), 'auto');
  assert.equal(s2.get('maxInput'), DEFAULTS.maxInput);
  s2.reset();
  assert.equal(s2.get('theme'), 'auto');
});

test('patterns: CRUD, stable ids, normalisation and persistence', () => {
  const st = fresh();
  const pm = createPatternManager(st);
  const r = pm.create({ name: 'Email', pattern: '\\w+@\\w+', flags: 'gi', tags: ['Email', 'email', ' valid ation '], category: 'Data Validation' });
  assert.equal(r.ok, true);
  assert.deepEqual(r.record.tags, ['email', 'valid-ation']);
  const id = r.record.id;
  assert.equal(pm.update(id, { name: 'Renamed' }).record.name, 'Renamed');
  assert.equal(pm.get(id).id, id);
  assert.equal(pm.update(id, { flags: 'zz' }).ok, false);
  assert.equal(pm.create({ pattern: '' }).ok, false);
  const dup = pm.duplicate(id);
  assert.notEqual(dup.record.id, id);
  assert.match(dup.record.name, /copy/);
  assert.equal(pm.toggleFavorite(id), true);
  assert.equal(pm.stats().favorites, 1);
  assert.equal(pm.search('renamed').length, 2);
  assert.equal(pm.search('(copy)').length, 1);
  assert.equal(pm.search('', '__fav').length, 1);
  assert.equal(createPatternManager(st).count(), 2);
  assert.equal(pm.remove(id), true);
  assert.equal(pm.remove('missing'), false);
  assert.equal(pm.toggleLibraryFavorite('lib-uuid'), true);
  assert.equal(createPatternManager(st).isLibraryFavorite('lib-uuid'), true);
});

test('patterns: corrupted stored entries are dropped', () => {
  const st = fresh();
  st.set('patterns', [{ id: 'a', pattern: 'x', flags: 'g', name: 'ok' }, { id: 'b', pattern: 5 }, null, 'str', { id: 'a', pattern: 'dup' }]);
  const pm = createPatternManager(st);
  assert.equal(pm.count(), 1);
  const st2 = fresh();
  st2.set('patterns', { not: 'array' });
  assert.equal(createPatternManager(st2).count(), 0);
});

test('patterns: stores examples and test cases', () => {
  const pm = createPatternManager(fresh());
  const r = pm.create({ pattern: 'a', examples: ['aaa', { input: 'b', shouldMatch: false }, 5] });
  assert.deepEqual(r.record.examples, [{ input: 'aaa' }, { input: 'b', shouldMatch: false }]);
});

test('history: add, dedupe, limit, truncation, remove, clear', () => {
  const st = fresh();
  let limit = 3;
  const h = createHistory(st, () => limit);
  h.add({ pattern: 'a', flags: 'g', text: 'x', matchCount: 1 });
  h.add({ pattern: 'a', flags: 'g', text: 'y', matchCount: 2 });
  assert.equal(h.count(), 1);
  assert.equal(h.list()[0].text, 'y');
  h.add({ pattern: 'b', flags: '', text: 'z'.repeat(5000), matchCount: 0 });
  assert.equal(h.list()[0].text.length, 2000);
  assert.equal(h.list()[0].textTruncated, true);
  h.add({ pattern: 'c' }); h.add({ pattern: 'd' });
  assert.equal(h.count(), 3);
  assert.equal(h.list()[0].pattern, 'd');
  assert.equal(h.remove(h.list()[0].id), true);
  limit = 1; h.applyLimit();
  assert.equal(h.count(), 1);
  h.clear();
  assert.equal(h.count(), 0);
  limit = 0;
  assert.equal(h.add({ pattern: 'q' }), null);
  assert.equal(h.add({ pattern: '' }), null);
  assert.equal(createHistory(st, () => 5).count(), 0);
});

test('history: recent list', () => {
  const h = createHistory(fresh(), () => 5);
  for (let i = 0; i < 12; i++) h.touchRecent({ id: 'p' + i, name: 'n' + i });
  assert.equal(h.recent().length, 8);
  h.touchRecent({ id: 'p5', name: 'again' });
  assert.equal(h.recent()[0].id, 'p5');
  assert.equal(h.recent().filter((r) => r.id === 'p5').length, 1);
  h.clearRecent();
  assert.equal(h.recent().length, 0);
});

test('export: JSON round-trips through import; text format too', () => {
  const pats = [
    normalize({ id: 'p1', name: 'One', pattern: '\\d+', flags: 'g', tags: ['n'], examples: ['1 22'] }).record,
    normalize({ id: 'p2', name: 'Two', pattern: '(?<a>x)/y', flags: 'gi', replacement: '$<a>' }).record,
  ];
  const json = IE.exportJSON(pats);
  const parsed = IE.parseImport(json);
  assert.equal(parsed.format, 'json');
  assert.equal(parsed.errors.length, 0);
  assert.deepEqual(parsed.patterns.map((p) => [p.id, p.pattern, p.flags, p.name]), pats.map((p) => [p.id, p.pattern, p.flags, p.name]));
  assert.equal(parsed.patterns[1].replacement, '$<a>');
  const text = IE.exportText(pats);
  const tp = IE.parseImport(text);
  assert.equal(tp.format, 'text');
  assert.deepEqual(tp.patterns.map((p) => [p.name, p.pattern, p.flags]), [['One', '\\d+', 'g'], ['Two', '(?<a>x)/y', 'gi']]);
  assert.match(IE.suggestFileName('json', 'My Set!'), /^my-set-\d{4}-\d{2}-\d{2}\.json$/);
  assert.match(IE.suggestFileName('text'), /\.txt$/);
});

test('import validation: malformed, empty, wrong shape, bad entries, duplicate ids', () => {
  assert.match(IE.parseImport('').errors[0], /empty/);
  assert.match(IE.parseImport('{"patterns": [').errors[0], /Malformed JSON/);
  assert.match(IE.parseImport('{"foo":1}').errors[0], /patterns/);
  assert.ok(IE.parseImport('[]').errors.length);
  const mixed = IE.parseImport(JSON.stringify({ format: 'regex-studio', version: 1, patterns: [
    { id: 'a', pattern: 'ok', flags: 'g' }, { id: 'b' }, { id: 'c', pattern: 'x', flags: 'qq' }, { id: 'a', pattern: 'dup' }, { id: 'd', pattern: '(' },
  ] }));
  assert.equal(mixed.patterns.length, 3);
  assert.equal(mixed.skipped, 2);
  assert.ok(mixed.warnings.some((w) => /repeats the id/.test(w)));
  assert.ok(mixed.patterns.find((p) => p.pattern === '(').invalid);
  assert.equal(IE.parseImport('{"pattern":"x","flags":"i"}').patterns.length, 1);
  assert.ok(IE.parseImport('{"format":"other","patterns":[{"pattern":"a"}]}').warnings.length);
  assert.ok(IE.parseImport('x'.repeat(5000001)).errors.length);
  assert.ok(IE.parseImport('\uFEFF[{"pattern":"a"}]').patterns.length === 1);
});

test('import plans: merge strategies, replace mode and duplicate id detection', () => {
  const ex = [normalize({ id: 'a', pattern: 'old', name: 'Old' }).record];
  const inc = [normalize({ id: 'a', pattern: 'new', name: 'New' }).record, normalize({ id: 'b', pattern: 'b' }).record];
  const skip = IE.planImport(ex, inc, 'merge', 'skip');
  assert.deepEqual(skip.duplicateIds, ['a']);
  assert.equal(skip.result.find((p) => p.id === 'a').pattern, 'old');
  assert.equal(skip.skipped.length, 1);
  assert.equal(skip.added.length, 1);
  const over = IE.planImport(ex, inc, 'merge', 'overwrite');
  assert.equal(over.result.find((p) => p.id === 'a').pattern, 'new');
  const both = IE.planImport(ex, inc, 'merge', 'keep-both');
  assert.equal(both.result.length, 3);
  assert.equal(new Set(both.result.map((p) => p.id)).size, 3);
  const rep = IE.planImport(ex, inc, 'replace');
  assert.deepEqual(rep.result.map((p) => p.id), ['a', 'b']);
  assert.equal(rep.result[0].pattern, 'new');
});

test('compare: same, diff, only; groups; explanations', () => {
  const text = '<a>x</a> <b>y</b>';
  const ra = E.matchSync('<.+>', 'g', text);
  const rb = E.matchSync('<.+?>', 'g', text);
  const cmp = compareMatches(ra.matches, rb.matches);
  assert.equal(cmp.a.filter((x) => x.status === 'diff').length, 1);
  assert.equal(cmp.b.filter((x) => x.status === 'only').length, 3);
  const lines = explainDifferences({ pattern: '<.+>', flags: 'g', result: ra }, { pattern: '<.+?>', flags: 'g', result: rb }, cmp);
  assert.ok(lines.some((l) => /B found 4/.test(l)), lines.join('|'));
  assert.ok(lines.some((l) => /greedier/.test(l)));
  const a1 = E.matchSync('(a)(b)', 'g', 'ab');
  const b1 = E.matchSync('(a)b', 'g', 'ab');
  const c1 = compareMatches(a1.matches, b1.matches);
  assert.equal(c1.groupDiffs.length, 1);
  const flagLines = explainDifferences({ pattern: 'a', flags: 'g', result: E.matchSync('a', 'g', 'aA') }, { pattern: 'a', flags: 'gi', result: E.matchSync('a', 'gi', 'aA') }, compareMatches(E.matchSync('a', 'g', 'aA').matches, E.matchSync('a', 'gi', 'aA').matches));
  assert.ok(flagLines.some((l) => /ignores letter case/.test(l)));
  assert.match(explainDifferences({ result: { ok: false } }, { result: { ok: true } }, {})[0], /invalid/);
});

test('generator: builds, validates and verifies samples', () => {
  const g = generate({ letters: 'both', digits: true, minLength: 8, maxLength: 16, requireDigits: 1, requireUpper: 1, requireLower: 1, optionalSymbols: '!@#', requireSymbols: 1, anchors: true });
  assert.equal(g.ok, true);
  assert.equal(E.validate(g.pattern, g.flags).ok, true);
  assert.ok(g.samples.valid.length >= 1);
  assert.ok(g.samples.invalid.length >= 2);
  g.samples.valid.forEach((s) => assert.ok(new RegExp(g.pattern, g.flags).test(s), s));
  g.samples.invalid.forEach((s) => assert.ok(!new RegExp(g.pattern, g.flags).test(s), JSON.stringify(s)));
  assert.equal(generate({ letters: 'none', digits: false }).ok, false);
  assert.equal(generate({ minLength: 5, maxLength: 2 }).ok, false);
  assert.equal(generate({ ranges: 'z-a' }).ok, false);
});

test('generator: escapes special characters in prefix, suffix and extra chars', () => {
  const g = generate({ letters: 'none', digits: true, extraChars: '.-]^\\', prefix: 'a.b(', suffix: ')+', minLength: 1, maxLength: 3 });
  assert.equal(g.ok, true);
  const re = new RegExp(g.pattern, g.flags);
  assert.ok(re.test('a.b(1-)+'));
  assert.ok(!re.test('aXb(1-)+'));
  assert.ok(re.test('a.b(]^\\)+'));
});

test('generator: repetition with separator (phone-like groups)', () => {
  const g = generate({ letters: 'none', digits: true, minLength: 3, maxLength: 3, repeatMin: 3, repeatMax: 3, separator: '-' });
  assert.equal(g.ok, true);
  const re = new RegExp(g.pattern, g.flags);
  assert.ok(re.test('123-456-789'));
  assert.ok(!re.test('123-456'));
  assert.ok(!re.test('123-456-789-012'));
  assert.ok(g.samples.valid.every((s) => re.test(s)));
});

test('generator: ranges and non-anchored output', () => {
  const g = generate({ letters: 'none', digits: false, ranges: 'a-f, 0-5', minLength: 2, maxLength: 4, anchors: false });
  assert.equal(g.ok, true);
  assert.match(g.flags, /g/);
  assert.deepEqual(E.matchSync(g.pattern, g.flags, 'zzab12zz').matches.map((m) => m.text), ['ab12']);
  assert.ok(g.warnings.length);
});

test('highlight: segments cover the whole text and track groups', () => {
  const text = 'ab 12-34 cd';
  const r = E.matchSync('(\\d+)-(\\d+)', 'g', text);
  const segs = buildMatchSegments(text, r.matches, { groups: true });
  assert.equal(segs.filter((s) => !s.caret).map((s) => s.text).join(''), text);
  assert.deepEqual(segs.filter((s) => s.group > 0).map((s) => [s.text, s.group]), [['12', 1], ['34', 2]]);
  assert.equal(segs.find((s) => s.text === '-').match, 0);
  const plain = buildMatchSegments(text, r.matches, { groups: false });
  assert.ok(plain.every((s) => !s.group));
});

test('highlight: zero-length matches become carets and text stays intact', () => {
  const text = 'abc';
  const r = E.matchSync('(?=b)|c', 'g', text);
  const segs = buildMatchSegments(text, r.matches, {});
  assert.equal(segs.filter((s) => s.caret).length, 1);
  assert.equal(segs.filter((s) => !s.caret).map((s) => s.text).join(''), text);
  assert.equal(buildMatchSegments('', [], {}).length, 0);
});

test('highlight: nested groups prefer the innermost capture', () => {
  const text = 'xaby';
  const r = E.matchSync('x((a)b)y', 'g', text);
  const segs = buildMatchSegments(text, r.matches, {});
  assert.equal(segs.find((s) => s.text === 'a').group, 2);
  assert.equal(segs.find((s) => s.text === 'b').group, 1);
});

test('token segments reproduce the source exactly', () => {
  const src = '^(?<n>a|[b-c])+\\d{2,}$';
  const segs = buildTokenSegments(src, tokenize(src, {}));
  assert.equal(segs.map((s) => s.text).join(''), src);
  assert.ok(segs.some((s) => /tk-grp/.test(s.cls)));
  const broken = '(a[b\\';
  assert.equal(buildTokenSegments(broken, tokenize(broken, {})).map((s) => s.text).join(''), broken);
});

test('workspace: persists, loads patterns and marks saved', async () => {
  const st = fresh();
  const ws = createWorkspace(st, () => 'g');
  let changes = 0;
  ws.on(() => { changes++; });
  ws.set({ pattern: 'a+', text: 'aaa' });
  assert.equal(ws.get().dirty, true);
  ws.flush();
  assert.equal(createWorkspace(st).get().pattern, 'a+');
  ws.load({ id: 'lib-x', name: 'Lib', pattern: '\\d', flags: 'gi', example: '1 2' }, { library: true });
  assert.equal(ws.get().id, null);
  assert.equal(ws.get().sourceId, 'lib-x');
  assert.equal(ws.get().text, '1 2');
  ws.markSaved('p1');
  assert.equal(ws.get().id, 'p1');
  assert.equal(ws.get().dirty, false);
  assert.ok(changes >= 3);
  ws.reset(true);
  assert.equal(ws.get().pattern, '');
  assert.equal(ws.get().text, '1 2');
  ws.dispose();
});

test('emitter isolates listener errors', () => {
  const e = createEmitter();
  let ok = 0;
  e.on('x', () => { throw new Error('boom'); });
  e.on('x', () => { ok++; });
  e.emit('x');
  assert.equal(ok, 1);
});
