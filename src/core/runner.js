'use strict';
/**
 * Safe execution of user regular expressions.
 *
 * - Small, low-risk inputs run synchronously (instant live feedback).
 * - Risky patterns or large inputs run in a Web Worker with a hard timeout;
 *   if the worker does not answer in time it is terminated, so a catastrophic
 *   backtracking pattern can never freeze the Acode UI.
 * - If Workers are unavailable (blocked by the host), patterns flagged as
 *   high risk are NOT executed unless the user explicitly overrides.
 */
const engine = require('./engine');

const WORKER_THRESHOLD = 30000; // characters

function buildWorkerSource() {
  return '"use strict";' +
    'var collectMatches=' + engine.collectMatches.toString() + ';' +
    'var replaceText=' + engine.replaceText.toString() + ';' +
    'self.onmessage=function(e){var d=e.data;try{' +
    'var r=d.mode==="replace"?replaceText(d):collectMatches(d);' +
    'self.postMessage({id:d.id,ok:true,result:r});' +
    '}catch(err){self.postMessage({id:d.id,ok:false,error:{name:err&&err.name,message:err&&err.message}});}};';
}

function browserWorkerFactory(source) {
  if (typeof Worker === 'undefined' || typeof Blob === 'undefined' || typeof URL === 'undefined' || !URL.createObjectURL) return null;
  const url = URL.createObjectURL(new Blob([source], { type: 'application/javascript' }));
  const w = new Worker(url);
  const origTerminate = w.terminate.bind(w);
  w.terminate = () => { origTerminate(); try { URL.revokeObjectURL(url); } catch (e) { /* ignore */ } };
  return w;
}

function createRunner(options) {
  const cfg = Object.assign({ timeoutMs: 1500, maxInput: 100000, maxMatches: 2000, workerFactory: browserWorkerFactory }, options || {});
  let worker = null;
  let workerBroken = false;
  let nextId = 1;
  let pending = null; // {id, resolve, timer, req}
  let last = null; // {key fields, result}
  let disposed = false;

  function workerAvailable() {
    if (workerBroken) return false;
    if (worker) return true;
    try {
      const w = cfg.workerFactory(buildWorkerSource());
      if (!w) { workerBroken = true; return false; }
      w.onmessage = (ev) => onMessage(ev.data !== undefined && ev.data.id !== undefined ? ev.data : ev);
      w.onerror = () => onWorkerError();
      worker = w;
      return true;
    } catch (e) {
      workerBroken = true;
      return false;
    }
  }

  function killWorker() {
    if (worker) { try { worker.terminate(); } catch (e) { /* ignore */ } }
    worker = null;
  }

  function onMessage(data) {
    if (!pending || data.id !== pending.id) return;
    const p = pending;
    pending = null;
    clearTimeout(p.timer);
    if (data.ok) p.resolve(Object.assign({ viaWorker: true }, data.result));
    else p.resolve({ ok: false, error: { message: engine.cleanErrorMessage(data.error), source: 'engine' } });
  }

  function onWorkerError() {
    workerBroken = true;
    killWorker();
    if (pending) {
      const p = pending;
      pending = null;
      clearTimeout(p.timer);
      // Fall back to the main-thread policy (high-risk patterns stay blocked).
      p.resolve(execute(p.mode, Object.assign({}, p.req, { _noWorker: true })));
    }
  }

  function limits(req) {
    const maxInput = req.maxInput || cfg.maxInput;
    let text = String(req.text == null ? '' : req.text);
    let inputTruncated = false;
    if (text.length > maxInput) { text = text.slice(0, maxInput); inputTruncated = true; }
    return { text, inputTruncated, maxInput };
  }

  function sameRequest(a, b) {
    return a && a.mode === b.mode && a.pattern === b.pattern && a.flags === b.flags && a.text === b.text &&
      a.replacement === b.replacement && a.maxMatches === b.maxMatches && a.allowUnsafe === b.allowUnsafe;
  }

  function execute(mode, req) {
    const v = engine.validate(req.pattern, req.flags);
    if (!v.ok) return Promise.resolve({ ok: false, error: v.error, flagInfo: v.flagInfo });
    const lim = limits(req);
    const maxMatches = req.maxMatches || cfg.maxMatches;
    const timeoutMs = req.timeoutMs || cfg.timeoutMs;
    const payload = { mode, pattern: req.pattern, flags: v.flags, text: lim.text, replacement: req.replacement, maxMatches, maxMillis: timeoutMs };
    const key = { mode, pattern: req.pattern, flags: v.flags, text: lim.text, replacement: req.replacement, maxMatches, allowUnsafe: !!req.allowUnsafe };
    if (sameRequest(last && last.key, key)) return Promise.resolve(last.result);

    const wantWorker = (!!req.risky && req.risky !== 'none') || lim.text.length > WORKER_THRESHOLD;
    const finish = (res) => {
      res.inputTruncated = lim.inputTruncated;
      res.maxInput = lim.maxInput;
      if (!res.timedOut && !res.superseded && !res.blocked) last = { key, result: res };
      return res;
    };

    if (wantWorker && !req._noWorker && workerAvailable()) {
      if (pending) {
        // A stale evaluation is still running: it can only be cancelled by terminating the worker.
        const stale = pending;
        pending = null;
        clearTimeout(stale.timer);
        killWorker();
        stale.resolve({ ok: false, superseded: true });
        workerAvailable();
      }
      return new Promise((resolve) => {
        const id = nextId++;
        const timer = setTimeout(() => {
          if (!pending || pending.id !== id) return;
          pending = null;
          killWorker();
          resolve(finish({ ok: false, timedOut: true, error: { message: 'Stopped after ' + timeoutMs + ' ms. This pattern is probably too slow on this input (possible catastrophic backtracking).', source: 'timeout' } }));
        }, timeoutMs);
        pending = { id, timer, mode, req, resolve: (r) => resolve(finish(r)) };
        try {
          worker.postMessage(Object.assign({ id }, payload));
        } catch (e) {
          clearTimeout(timer);
          pending = null;
          workerBroken = true;
          killWorker();
          resolve(execute(mode, Object.assign({}, req, { _noWorker: true })));
        }
      });
    }

    if (req.risky === 'high' && !req.allowUnsafe) {
      return Promise.resolve({
        ok: false, blocked: true,
        error: { message: 'Not executed: this pattern looks prone to catastrophic backtracking and background workers are unavailable here. Simplify it, or choose "Run anyway" at your own risk.', source: 'safety' },
      });
    }
    try {
      const res = mode === 'replace' ? engine.replaceText(payload) : engine.collectMatches(payload);
      return Promise.resolve(finish(res));
    } catch (e) {
      return Promise.resolve(finish({ ok: false, error: { message: engine.cleanErrorMessage(e), source: 'engine' } }));
    }
  }

  return {
    run(req) { return disposed ? Promise.resolve({ ok: false, superseded: true }) : execute('match', req); },
    replace(req) { return disposed ? Promise.resolve({ ok: false, superseded: true }) : execute('replace', req); },
    get workerAvailable() { return !workerBroken && (!!worker || workerAvailable()); },
    configure(next) { Object.assign(cfg, next || {}); },
    clearCache() { last = null; },
    dispose() {
      disposed = true;
      if (pending) { clearTimeout(pending.timer); pending.resolve({ ok: false, superseded: true }); pending = null; }
      killWorker();
    },
  };
}

module.exports = { createRunner, buildWorkerSource, WORKER_THRESHOLD };
