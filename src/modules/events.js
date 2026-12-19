'use strict';
/** Tiny event emitter plus an error guard shared by all modules. */

function createEmitter() {
  const map = {};
  return {
    on(name, fn) {
      (map[name] || (map[name] = [])).push(fn);
      return () => this.off(name, fn);
    },
    off(name, fn) {
      if (!map[name]) return;
      map[name] = map[name].filter((f) => f !== fn);
    },
    emit(name, payload) {
      (map[name] || []).slice().forEach((fn) => {
        try { fn(payload); } catch (e) { reportError(e, 'listener:' + name); }
      });
    },
    clear() { Object.keys(map).forEach((k) => delete map[k]); },
  };
}

const errorLog = [];
let errorSink = null;

/** Record an error; never throws. Keeps the last 50 for the Settings diagnostics panel. */
function reportError(err, context) {
  const entry = { time: Date.now(), context: context || '', message: err && err.message ? err.message : String(err) };
  errorLog.push(entry);
  if (errorLog.length > 50) errorLog.shift();
  try { if (errorSink) errorSink(entry); } catch (e) { /* ignore */ }
  try { if (typeof console !== 'undefined') console.warn('[Regex Studio]', context || '', err); } catch (e) { /* ignore */ }
}

/** Wrap a function so exceptions are reported instead of propagating. */
function guard(fn, context, fallback) {
  return function guarded() {
    try { return fn.apply(this, arguments); } catch (e) { reportError(e, context); return fallback; }
  };
}

module.exports = { createEmitter, reportError, guard, getErrorLog: () => errorLog.slice(), clearErrorLog: () => { errorLog.length = 0; }, setErrorSink: (fn) => { errorSink = fn; } };
