'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { LESSONS, TRACKS, CHEATSHEET, gradeChallenge } = require('../src/data/lessons');
const D = require('../src/core/diagnostics');
const E = require('../src/core/engine');

const helpers = { analyze: D.analyze };

test('lessons are well-formed with unique ids and valid tracks', () => {
  const ids = new Set();
  for (const l of LESSONS) {
    assert.ok(!ids.has(l.id)); ids.add(l.id);
    assert.ok(TRACKS.some((t) => t.id === l.track), l.id);
    assert.ok(l.title && l.summary && l.body.length && l.demo && l.challenge);
    assert.ok(l.challenge.cases.length >= 3);
    assert.ok(E.validate(l.demo.pattern, l.demo.flags).ok, l.id + ' demo must be valid');
  }
  assert.ok(LESSONS.length >= 14);
  assert.ok(CHEATSHEET.length >= 6);
});

for (const l of LESSONS) {
  test('lesson solution passes its challenge: ' + l.id, () => {
    const flags = l.challenge.solutionFlags || l.challenge.flags || '';
    const r = gradeChallenge(l, l.challenge.solution, flags, helpers);
    assert.equal(r.ok, true, r.error);
    assert.equal(r.passed, true, JSON.stringify(r.results.filter((x) => !x.pass)));
  });
}

test('wrong answers fail, empty and invalid answers report errors', () => {
  const l = LESSONS.find((x) => x.id === 'l-literals');
  assert.equal(gradeChallenge(l, 'dog', '', helpers).passed, false);
  assert.equal(gradeChallenge(l, '', '', helpers).ok, false);
  assert.equal(gradeChallenge(l, '(', '', helpers).ok, false);
  const bt = LESSONS.find((x) => x.id === 'l-backtracking');
  const r = gradeChallenge(bt, '(a+)+$', '', helpers);
  assert.equal(r.ok, false);
  assert.match(r.error, /backtracking/);
});

test('the flag lessons require the right flag', () => {
  const f = LESSONS.find((x) => x.id === 'l-flags');
  assert.equal(gradeChallenge(f, 'hello', '', helpers).passed, false);
  assert.equal(gradeChallenge(f, 'hello', 'i', helpers).passed, true);
  const u = LESSONS.find((x) => x.id === 'l-unicode');
  assert.equal(gradeChallenge(u, '^\\p{L}+$', '', helpers).passed, false);
});
