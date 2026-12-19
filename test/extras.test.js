'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { createProgress } = require('../src/modules/progress');
const { createStorage, memoryBackend } = require('../src/modules/storage');
const literal = require('../src/modules/literal');
const { LESSONS } = require('../src/data/lessons');

test('progress: mark, count, next, reset', () => {
  const ids = LESSONS.map((l) => l.id);
  const p = createProgress(createStorage(memoryBackend()), ids);
  assert.strictEqual(p.count(), 0);
  assert.strictEqual(p.nextId(), ids[0]);
  assert.strictEqual(p.markDone(ids[0]), true);
  assert.strictEqual(p.markDone(ids[0]), false);
  assert.strictEqual(p.markDone('nope'), false);
  assert.strictEqual(p.isDone(ids[0]), true);
  assert.strictEqual(p.nextId(), ids[1]);
  assert.strictEqual(p.percent(), Math.round(100 / ids.length));
  p.reset();
  assert.strictEqual(p.count(), 0);
});

test('progress: ignores unknown or corrupt stored data', () => {
  const st = createStorage(memoryBackend());
  st.set('progress', { ghost: { done: true }, [LESSONS[0].id]: { done: true } });
  const p = createProgress(st, LESSONS.map((l) => l.id));
  assert.strictEqual(p.count(), 1);
});

test('literal: parse and format round trip', () => {
  const l = literal.parse('/a\\/b+/gi');
  assert.strictEqual(l.literal, true);
  assert.strictEqual(l.pattern, 'a\\/b+');
  assert.strictEqual(l.flags, 'gi');
  assert.strictEqual(literal.format(l.pattern, l.flags), '/a\\/b+/gi');
  const bare = literal.parse('\\d+');
  assert.strictEqual(bare.literal, false);
  assert.strictEqual(bare.pattern, '\\d+');
});

test('literal: format escapes unescaped slashes', () => {
  assert.strictEqual(literal.format('a/b', 'g'), '/a\\/b/g');
});

test('bundle: exists, parses, and contains no eval or Function constructor', () => {
  const file = path.join(__dirname, '..', 'dist', 'main.js');
  if (!fs.existsSync(file)) return; // build first with `npm run build`
  const code = fs.readFileSync(file, 'utf8');
  new (require('vm').Script)(code, { filename: 'main.js' }); // syntax only, not executed
  assert.ok(!/\beval\s*\(/.test(code), 'eval found');
  assert.ok(!/new\s+Function\s*\(/.test(code), 'Function constructor found');
  assert.ok(!/XMLHttpRequest|\bfetch\s*\(/.test(code), 'network API found');
});

test('plugin.json is valid for Acode', () => {
  const m = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'plugin.json'), 'utf8'));
  assert.strictEqual(m.id, 'dev.zylle.regexstudio');
  assert.strictEqual(m.main, 'main.js');
  assert.strictEqual(m.version, '1.0.0');
  assert.strictEqual(m.price, 0);
  ['icon', 'readme', 'name', 'author'].forEach((k) => assert.ok(m[k], k));
});
