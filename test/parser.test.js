'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { parse, tokenize } = require('../src/core/parser');
const { explain } = require('../src/core/explain');
const D = require('../src/core/diagnostics');


function nativeOk(p, f) { try { new RegExp(p, f); return true; } catch (e) { return false; } }

test('parser verdict agrees with the native engine on a corpus', () => {
  const corpus = [
    '', 'a', 'a|b', '|', 'a|', '(a)', '(?:a)', '(?<n>a)', '(?<n>a)\\k<n>', '(?=a)', '(?!a)', '(?<=a)b', '(?<!a)b',
    '(', ')', '(()', '[', ']', '[a-z]', '[z-a]', '[a-', '[^]', '[]', '\\d+', '\\', 'a\\', '*', '+a', 'a**', 'a+?', 'a??',
    'a{2}', 'a{2,}', 'a{2,3}', 'a{3,2}', 'a{', 'a{,3}', '{', '}', 'a{1}{2}', '\\1', '(a)\\1', '(a)\\2', '\\k<x>', '(?<x>a)\\k<y>',
    '\\p{L}', '\\p{Foo}', '\\u{41}', '\\u0041', '\\x41', '\\xZ', '\\cA', '\\c', '\\0', '\\00', '\\8', '^*', '$+', '\\b+', '(?=a)+',
    '(?<=a)+', '[\\d-z]', '[a-\\d]', '[\\w-.]', '\\-', '[\\-]', '\\a', '\\_', '(?<1a>x)', '(?<a>x)(?<a>y)', '.*?', '(a|b)*?c',
    '\\/', '/', '[/]', '[[]', '[]]', 'a{1,2}?', 'x{0}', '(?:)', '()', '\\B', '[\\b]', '\\q',
  ];
  for (const flags of ['', 'u', 'v', 'i', 'g']) {
    for (const p of corpus) {
      const mine = parse(p, flags).ok;
      const theirs = nativeOk(p, flags);
      assert.equal(mine, theirs, `pattern ${JSON.stringify(p)} flags ${JSON.stringify(flags)}: parser=${mine} native=${theirs}`);
    }
  }
});

test('regex modifiers: parsed as valid syntax; engine support is reported separately', () => {
  const modsSupported = nativeOk('(?i:a)', '');
  assert.equal(parse('(?i:a)b', '').ok, true);
  assert.equal(parse('(?-i:a)', '').ok, true);
  assert.equal(parse('(?i-i:a)', '').ok, false);
  assert.equal(parse('(?x:a)', '').ok, false);
  const d = D.analyze('(?i:a)', '');
  if (!modsSupported) {
    assert.equal(d.ok, false);
    assert.equal(d.syntax[0].source, 'engine');
  } else assert.equal(d.ok, true);
});

test('error positions point at the problem', () => {
  assert.equal(parse('ab(cd', '').error.start, 2);
  assert.equal(parse('ab[cd', '').error.start, 2);
  assert.equal(parse('ab)cd', '').error.start, 2);
  assert.equal(parse('ab**', '').error.start, 3);
  assert.equal(parse('x[z-a]', '').error.code, 'range-order');
});

test('AST: nested groups, quantifiers, classes', () => {
  const p = parse('^(a(b|c)+)[x-z\\d]{2,4}?$', '');
  assert.ok(p.ok);
  assert.equal(p.groupCount, 2);
  const seq = p.ast;
  assert.equal(seq.type, 'Sequence');
  assert.deepEqual(seq.items.map((i) => i.type), ['Anchor', 'Group', 'Quantified', 'Anchor']);
  const q = seq.items[2];
  assert.equal(q.min, 2); assert.equal(q.max, 4); assert.equal(q.lazy, true);
  assert.equal(q.body.items.length, 2);
  assert.equal(q.body.items[0].type, 'Range');
  assert.equal(seq.items[1].body.items[1].body.kind, 'capture');
});

test('tokenizer is tolerant and never throws', () => {
  const t = tokenize('(a[b\\', { scan: { groupCount: 1, names: [null, null], hasNamed: false } });
  assert.ok(t.some((x) => x.type === 'error'));
  assert.ok(t.length > 2);
});

test('explainer reproduces the documented example', () => {
  const r = explain('^\\d{3}-\\d{4}$', '');
  assert.ok(r.ok);
  assert.deepEqual(r.entries.map((e) => e.token), ['^', '\\d', '{3}', '-', '\\d', '{4}', '$']);
  assert.match(r.entries[0].text, /beginning of the input/);
  assert.match(r.entries[1].text, /digit/);
  assert.match(r.entries[2].text, /exactly three times/);
  assert.match(r.entries[3].text, /hyphen/);
  assert.match(r.entries[6].text, /end of the input/);
  assert.equal(r.original, '^\\d{3}-\\d{4}$');
});

test('explainer covers groups, lookarounds, backrefs, properties, lazy quantifiers', () => {
  const text = explain('(?<w>\\p{L}+)(?=\\s)(?<!x)\\k<w>(?:a|b)*?(c)\\1', 'u').entries.map((e) => e.text).join('\n');
  for (const re of [/named capture group "w"/, /Unicode Letter/, /Positive lookahead/, /Negative lookbehind/, /Named backreference/, /non-capturing/i, /lazy/, /capture group 2/, /capture group 1 matched/]) {
    assert.match(text, re);
  }
});

test('explainer reports parse errors with positions', () => {
  const r = explain('(abc', '');
  assert.equal(r.ok, false);
  assert.equal(r.error.start, 0);
});

test('explainer flags legacy / ambiguous syntax', () => {
  const r = explain('a{b\\12', '');
  assert.ok(r.entries.some((e) => e.notes.some((n) => n.level === 'ambiguous')));
});

test('explainer entries cover alternation options and class members', () => {
  const r = explain('[a-c_]|x', '');
  assert.ok(r.entries.some((e) => e.kind === 'alternation'));
  assert.ok(r.entries.some((e) => e.kind === 'range'));
});

test('diagnostics: syntax errors are distinct from heuristics', () => {
  const bad = D.analyze('(a', '');
  assert.equal(bad.syntax[0].kind, 'syntax');
  assert.equal(bad.syntax[0].severity, 'error');
  assert.ok(bad.syntax[0].tip);
  const good = D.analyze('^a.*b$', '');
  assert.equal(good.syntax.length, 0);
  assert.ok(good.heuristics.every((h) => h.kind === 'heuristic'));
});

test('diagnostics: catastrophic backtracking patterns are flagged high risk', () => {
  for (const p of ['(a+)+$', '(a*)*b', '(\\w+\\s?)*$', '(a|aa)+$', '(.*)*x', '(x+x+)+y']) {
    assert.equal(D.analyze(p, '').risk.level, 'high', p);
  }
  for (const p of ['^\\d{3}-\\d{4}$', '(\\d+\\.)+\\d+', '[a-z]+@[a-z]+\\.com', 'a+b+']) {
    assert.notEqual(D.analyze(p, '').risk.level, 'high', p);
  }
});

test('diagnostics: common mistakes', () => {
  const codes = (p, f) => D.analyze(p, f || '').heuristics.map((h) => h.code);
  assert.ok(codes('[a|b]c').includes('class-pipe'));
  assert.ok(codes('[A-z]+').includes('range-A-z'));
  assert.ok(codes('a||b').includes('empty-alternative'));
  assert.ok(codes('abc^def').includes('anchor-middle'));
  assert.ok(!codes('abc^def', 'm').includes('anchor-middle'));
  assert.ok(codes('\\d+.\\d+').includes('unescaped-dot'));
  assert.ok(codes('example.com').includes('unescaped-dot'));
  assert.ok(codes('<.*>x').includes('greedy-dot'));
  assert.ok(codes('\\p{L}+').includes('property-without-u'));
  assert.ok(!codes('\\p{L}+', 'u').includes('property-without-u'));
  assert.ok(codes('a*').includes('matches-empty'));
  assert.ok(codes('()').includes('empty-group'));
});

test('diagnostics: bad flags are reported as syntax problems', () => {
  const r = D.analyze('a', 'gx');
  assert.equal(r.ok, false);
  assert.ok(r.syntax.some((s) => /Unknown flag/.test(s.message)));
});

test('probes cover each top-level item', () => {
  const p = parse('abc\\d+x', '');
  const probes = D.buildProbes(p, 'abc\\d+x');
  assert.deepEqual(probes.map((x) => x.source), ['a', 'ab', 'abc', 'abc\\d+', 'abc\\d+x']);
});
