'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../src/data/library');
const E = require('../src/core/engine');
const D = require('../src/core/diagnostics');

test('library has all required fields and unique ids', () => {
  const ids = new Set();
  for (const p of L.LIBRARY) {
    for (const k of ['id', 'name', 'category', 'description', 'pattern', 'flags', 'example', 'expected', 'explanation', 'limitations']) {
      assert.ok(p[k] !== undefined && p[k] !== '' || k === 'flags', p.id + ' missing ' + k);
    }
    assert.ok(!ids.has(p.id), 'duplicate id ' + p.id);
    ids.add(p.id);
    assert.ok(L.CATEGORIES.includes(p.category), p.id + ' bad category');
  }
  for (const c of L.CATEGORIES) assert.ok(L.LIBRARY.some((p) => p.category === c), 'empty category ' + c);
});

for (const p of L.LIBRARY) {
  test('library example is correct: ' + p.name, () => {
    const r = E.matchSync(p.pattern, p.flags, p.example);
    assert.equal(r.ok, true, JSON.stringify(r.error));
    assert.deepEqual(r.matches.map((m) => m.text), p.expected);
    if (p.replacement !== undefined) assert.equal(E.replaceSync(p.pattern, p.flags, p.example, p.replacement).output, p.output);
    const d = D.analyze(p.pattern, p.flags);
    assert.equal(d.syntax.length, 0, 'syntax diagnostics: ' + JSON.stringify(d.syntax));
    assert.notEqual(d.risk.level, 'high', 'library pattern flagged as catastrophic');
  });
}

test('library search and filtering', () => {
  assert.ok(L.search('email').length >= 2);
  assert.ok(L.search('', 'Programming').every((p) => p.category === 'Programming'));
  assert.equal(L.search('zzzznotfound').length, 0);
  assert.deepEqual(L.search('', '__fav', ['lib-uuid']).map((p) => p.id), ['lib-uuid']);
  assert.ok(L.LIBRARY.filter((p) => p.featured).length >= 8);
});
