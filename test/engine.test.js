'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../src/core/engine');

test('validate: valid, invalid and empty patterns', () => {
  assert.equal(E.validate('a+', 'g').ok, true);
  assert.equal(E.validate('', '').ok, true);
  const bad = E.validate('(', '');
  assert.equal(bad.ok, false);
  assert.match(bad.error.message, /Unterminated group/);
  assert.ok(!/^Invalid regular expression/.test(bad.error.message));
});

test('parseFlags: detects invalid, duplicate, conflicting flags', () => {
  const f = E.parseFlags('ggx');
  assert.deepEqual(f.duplicates, ['g']);
  assert.deepEqual(f.invalid, ['x']);
  assert.equal(f.ok, false);
  assert.equal(E.parseFlags('uv').ok, false);
  assert.equal(E.parseFlags('gimsuyd').flags, 'dgimsuy');
  assert.equal(E.validate('a', 'q').ok, false);
});

test('matchSync: global, positions, lengths, line/column', () => {
  const r = E.matchSync('\\d+', 'g', 'a1\nbb22\n333');
  assert.equal(r.matches.length, 3);
  assert.deepEqual(r.matches.map((m) => m.text), ['1', '22', '333']);
  assert.deepEqual(r.matches.map((m) => m.index), [1, 5, 8]);
  assert.deepEqual(r.matches.map((m) => [m.line, m.column]), [[1, 2], [2, 3], [3, 1]]);
  assert.deepEqual(r.matches.map((m) => m.length), [1, 2, 3]);
});

test('non-global flag returns only the first match', () => {
  const r = E.matchSync('a', '', 'aaa');
  assert.equal(r.matches.length, 1);
});

test('empty test string and empty pattern do not loop forever', () => {
  assert.equal(E.matchSync('a', 'g', '').matches.length, 0);
  const r = E.matchSync('', 'g', 'abc');
  assert.equal(r.matches.length, 4); // positions 0..3
  assert.ok(r.matches.every((m) => m.length === 0));
});

test('zero-length matches advance (a*)', () => {
  const r = E.matchSync('a*', 'g', 'baac');
  assert.deepEqual(r.matches.map((m) => [m.index, m.text]), [[0, ''], [1, 'aa'], [3, ''], [4, '']]);
  const native = [...'baac'.matchAll(/a*/g)].map((m) => [m.index, m[0]]);
  assert.deepEqual(r.matches.map((m) => [m.index, m.text]), native);
});

test('zero-length matches advance by code point with the u flag', () => {
  const r = E.matchSync('', 'gu', '😀');
  assert.equal(r.matches.length, 2);
  assert.deepEqual(r.matches.map((m) => m.index), [0, 2]);
  const r2 = E.matchSync('', 'g', '😀');
  assert.equal(r2.matches.length, 3);
});

test('unicode matching and property escapes', () => {
  const r = E.matchSync('\\p{L}+', 'gu', 'héllo wörld 123');
  assert.deepEqual(r.matches.map((m) => m.text), ['héllo', 'wörld']);
  const e = E.matchSync('.', 'gu', '😀a');
  assert.equal(e.matches.length, 2);
});

test('named groups and indices', () => {
  const r = E.matchSync('(?<year>\\d{4})-(?<month>\\d{2})', 'g', 'on 2024-05 and 1999-12');
  assert.equal(r.groupCount, 2);
  assert.equal(r.hasNamedGroups, true);
  const m = r.matches[0];
  assert.equal(m.groups[0].name, 'year');
  assert.equal(m.groups[0].text, '2024');
  assert.equal(m.groups[0].start, 3);
  assert.equal(m.groups[0].end, 7);
  assert.equal(m.namedGroups.month, '05');
  assert.equal(r.matches[1].namedGroups.year, '1999');
});

test('nested and unmatched optional groups', () => {
  const r = E.matchSync('((a)|(b))c', 'g', 'ac bc');
  assert.equal(r.groupCount, 3);
  assert.equal(r.matches[0].groups[2].text, null);
  assert.equal(r.matches[1].groups[1].text, null);
  assert.equal(r.matches[1].groups[2].text, 'b');
});

test('lookahead and lookbehind', () => {
  assert.deepEqual(E.matchSync('\\w+(?=!)', 'g', 'hi! there yo!').matches.map((m) => m.text), ['hi', 'yo']);
  assert.deepEqual(E.matchSync('(?<=\\$)\\d+', 'g', '$10 and 20').matches.map((m) => m.text), ['10']);
  assert.deepEqual(E.matchSync('(?<!\\$)\\b\\d+', 'g', '$10 and 20').matches.map((m) => m.text), ['20']);
  assert.deepEqual(E.matchSync('foo(?!bar)', 'g', 'foobar foobaz').matches.map((m) => m.index), [7]);
});

test('character classes and escaped characters', () => {
  assert.deepEqual(E.matchSync('[^a-c\\s]+', 'g', 'abc xyz 12').matches.map((m) => m.text), ['xyz', '12']);
  assert.deepEqual(E.matchSync('\\.\\*\\[', 'g', 'a.*[b').matches.map((m) => m.text), ['.*[']);
});

test('sticky flag only matches contiguously', () => {
  const r = E.matchSync('a', 'gy', 'aab a');
  assert.equal(r.matches.length, 2);
});

test('invalid pattern returns error, not exception', () => {
  const r = E.matchSync('[', 'g', 'x');
  assert.equal(r.ok, false);
  assert.ok(r.error.message);
});

test('maxMatches truncates', () => {
  const r = E.matchSync('a', 'g', 'a'.repeat(50), { maxMatches: 10 });
  assert.equal(r.matches.length, 10);
  assert.equal(r.truncated, true);
});

test('replaceSync follows JS semantics', () => {
  assert.equal(E.replaceSync('(\\w+) (\\w+)', 'g', 'hello world', '$2 $1').output, 'world hello');
  assert.equal(E.replaceSync('(?<a>\\d)', 'g', '1 2', '<$<a>>').output, '<1> <2>');
  assert.equal(E.replaceSync('a', '', 'aaa', 'b').output, 'baa');
  assert.equal(E.replaceSync('a', 'g', 'aaa', 'b').count, 3);
  assert.equal(E.replaceSync('x', 'g', 'abc', '[$&]').changed, false);
  assert.equal(E.replaceSync('b', 'g', 'abc', "$`|$'|$$").output, 'aa|c|$c');
});

test('expandTemplate agrees with native replace', () => {
  const cases = [
    ['(\\w+)@(\\w+)', 'g', 'ann@x bob@y', '$2:$1'],
    ['(\\d)(\\d)', 'g', '12 34', '$02$01'],
    ['(?<n>\\w)', 'g', 'ab', '$<n>$<n>'],
    ['b', 'g', 'abc', '$$-$&-$`-$\'-$1-$0-$'],
    ['(a)|(b)', 'g', 'ab', '[$1|$2]'],
    ['x', 'g', 'x', '$<name>'],
  ];
  for (const [p, f, text, tpl] of cases) {
    const m = E.matchSync(p, f, text);
    let out = '';
    let last = 0;
    for (const mm of m.matches) {
      out += text.slice(last, mm.index) + E.expandTemplate(tpl, mm, text, m.groupCount, m.hasNamedGroups);
      last = mm.end;
    }
    out += text.slice(last);
    assert.equal(out, text.replace(new RegExp(p, f), tpl), p + ' / ' + tpl);
  }
});

test('escape helpers', () => {
  assert.equal(E.escapeRegex('a.b*c'), 'a\\.b\\*c');
  assert.ok(new RegExp('^' + E.escapeRegex('(x)+[y]{1}') + '$').test('(x)+[y]{1}'));
  assert.equal(E.escapeClassChar('-'), '\\-');
});

test('lineColumn handles CRLF', () => {
  const t = 'a\r\nb\rc';
  const ls = E.buildLineStarts(t);
  assert.deepEqual(ls, [0, 3, 5]);
  assert.deepEqual(E.lineColumn(ls, 3), { line: 2, column: 1 });
});
