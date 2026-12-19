'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { Worker } = require('node:worker_threads');
const { createRunner } = require('../src/core/runner');

// Adapter that lets the browser-style runner use Node worker threads.
function nodeWorkerFactory(source) {
  const w = new Worker(source, { eval: true });
  const wrap = {
    onmessage: null, onerror: null,
    postMessage: (d) => w.postMessage({ data: d }),
    terminate: () => w.terminate(),
  };
  w.on('message', (d) => wrap.onmessage && wrap.onmessage({ data: d }));
  w.on('error', () => wrap.onerror && wrap.onerror());
  return wrap;
}
// Worker source expects `self`/`e.data`; shim them for Node.
function shimFactory(source) {
  const shim = 'const {parentPort}=require("node:worker_threads");const self={postMessage:(m)=>parentPort.postMessage(m)};' +
    'parentPort.on("message",(m)=>{self.onmessage(m);});' + source;
  return nodeWorkerFactory(shim);
}

test('sync run for small safe input', async () => {
  const r = createRunner({ workerFactory: () => null });
  const res = await r.run({ pattern: '\\d+', flags: 'g', text: 'a1b22', risky: 'none' });
  assert.equal(res.ok, true);
  assert.equal(res.matches.length, 2);
  r.dispose();
});

test('invalid input returns an error object', async () => {
  const r = createRunner({ workerFactory: () => null });
  const res = await r.run({ pattern: '(', flags: 'g', text: 'x' });
  assert.equal(res.ok, false);
  r.dispose();
});

test('input is truncated to the configured limit', async () => {
  const r = createRunner({ workerFactory: () => null, maxInput: 10 });
  const res = await r.run({ pattern: 'a', flags: 'g', text: 'a'.repeat(100) });
  assert.equal(res.inputTruncated, true);
  assert.equal(res.matches.length, 10);
  r.dispose();
});

test('high risk patterns are blocked when no worker exists', async () => {
  const r = createRunner({ workerFactory: () => null });
  const res = await r.run({ pattern: '(a+)+$', flags: '', text: 'aaaa', risky: 'high' });
  assert.equal(res.blocked, true);
  const forced = await r.run({ pattern: '(a+)+$', flags: '', text: 'aaaa', risky: 'high', allowUnsafe: true });
  assert.equal(forced.ok, true);
  r.dispose();
});

test('worker path returns results', async () => {
  const r = createRunner({ workerFactory: shimFactory, timeoutMs: 3000 });
  const res = await r.run({ pattern: '(?<x>\\d)', flags: 'g', text: 'a1b2', risky: 'high' });
  assert.equal(res.ok, true);
  assert.equal(res.viaWorker, true);
  assert.equal(res.matches.length, 2);
  assert.equal(res.matches[0].namedGroups.x, '1');
  const rep = await r.replace({ pattern: '\\d', flags: 'g', text: 'a1b2', replacement: '#', risky: 'high' });
  assert.equal(rep.output, 'a#b#');
  r.dispose();
});

test('catastrophic backtracking is stopped by the timeout and the runner recovers', async () => {
  const r = createRunner({ workerFactory: shimFactory, timeoutMs: 300 });
  const t0 = Date.now();
  const res = await r.run({ pattern: '(a+)+$', flags: '', text: 'a'.repeat(45) + 'b', risky: 'high' });
  assert.equal(res.timedOut, true);
  assert.ok(Date.now() - t0 < 3000);
  const ok = await r.run({ pattern: 'a', flags: 'g', text: 'aaa', risky: 'high' });
  assert.equal(ok.ok, true);
  assert.equal(ok.matches.length, 3);
  r.dispose();
});

test('identical requests are served from cache', async () => {
  const r = createRunner({ workerFactory: () => null });
  const a = await r.run({ pattern: 'a', flags: 'g', text: 'aa' });
  const b = await r.run({ pattern: 'a', flags: 'g', text: 'aa' });
  assert.equal(a, b);
  r.dispose();
});
