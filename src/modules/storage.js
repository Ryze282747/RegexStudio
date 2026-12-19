'use strict';
/**
 * Local persistence with recovery.
 * - Uses localStorage when available, otherwise an in-memory fallback.
 * - Corrupted JSON never throws: the bad value is quarantined under
 *   "<key>.corrupt" and the caller's fallback is returned.
 * - A custom `validate` can reject structurally wrong data the same way.
 */
const PREFIX = 'regexstudio:v1:';

function memoryBackend() {
  const m = {};
  return {
    kind: 'memory',
    getItem: (k) => (Object.prototype.hasOwnProperty.call(m, k) ? m[k] : null),
    setItem: (k, v) => { m[k] = String(v); },
    removeItem: (k) => { delete m[k]; },
    keys: () => Object.keys(m),
  };
}

function localBackend() {
  try {
    const ls = typeof localStorage !== 'undefined' ? localStorage : null;
    if (!ls) return null;
    const probe = PREFIX + '__probe';
    ls.setItem(probe, '1');
    ls.removeItem(probe);
    return {
      kind: 'localStorage',
      getItem: (k) => ls.getItem(k),
      setItem: (k, v) => ls.setItem(k, v),
      removeItem: (k) => ls.removeItem(k),
      keys: () => { const out = []; for (let i = 0; i < ls.length; i++) out.push(ls.key(i)); return out; },
    };
  } catch (e) {
    return null;
  }
}

function createStorage(backend) {
  const be = backend || localBackend() || memoryBackend();
  let lastError = null;
  const recovered = [];

  return {
    kind: be.kind,
    get lastError() { return lastError; },
    get recovered() { return recovered.slice(); },

    get(key, fallback, validate) {
      let raw;
      try { raw = be.getItem(PREFIX + key); } catch (e) { lastError = e; return fallback; }
      if (raw === null || raw === undefined) return fallback;
      try {
        const value = JSON.parse(raw);
        if (validate && !validate(value)) throw new Error('Unexpected data shape for "' + key + '"');
        return value;
      } catch (e) {
        lastError = e;
        recovered.push(key);
        try { be.setItem(PREFIX + key + '.corrupt', raw); be.removeItem(PREFIX + key); } catch (e2) { /* ignore */ }
        return fallback;
      }
    },

    set(key, value) {
      try {
        be.setItem(PREFIX + key, JSON.stringify(value));
        return true;
      } catch (e) {
        lastError = e;
        return false;
      }
    },

    remove(key) {
      try { be.removeItem(PREFIX + key); return true; } catch (e) { lastError = e; return false; }
    },

    /** Remove every Regex Studio key (used by "reset all data"). */
    clearAll() {
      try {
        be.keys().filter((k) => k && k.indexOf(PREFIX) === 0).forEach((k) => be.removeItem(k));
        return true;
      } catch (e) { lastError = e; return false; }
    },
  };
}

module.exports = { createStorage, memoryBackend, PREFIX };
