'use strict';
/**
 * History of tested patterns plus a short "recently opened" list used by the
 * dashboard. Test strings are truncated so history never bloats storage.
 */
const { createEmitter } = require('./events');

const MAX_TEXT = 2000;

function createHistory(storage, getLimit) {
  const emitter = createEmitter();
  let entries = storage.get('history', [], Array.isArray).filter((e) => e && typeof e.pattern === 'string' && typeof e.id === 'string');
  let recent = storage.get('recent', [], Array.isArray).filter((e) => e && typeof e.id === 'string' && typeof e.name === 'string');

  const limit = () => Math.max(0, Number(getLimit ? getLimit() : 50) || 0);
  function trim() { const l = limit(); if (entries.length > l) entries = entries.slice(0, l); }
  function persist() { storage.set('history', entries); emitter.emit('change', entries); }

  return {
    list: () => entries.slice(),
    count: () => entries.length,

    /** Record a test. Re-testing the same pattern+flags just refreshes the newest entry. */
    add(rec) {
      if (limit() === 0 || !rec || typeof rec.pattern !== 'string' || !rec.pattern) return null;
      const text = String(rec.text || '');
      const entry = {
        id: 'h-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        pattern: rec.pattern,
        flags: rec.flags || '',
        text: text.slice(0, MAX_TEXT),
        textTruncated: text.length > MAX_TEXT,
        matchCount: Number(rec.matchCount) || 0,
        time: Date.now(),
      };
      const top = entries[0];
      if (top && top.pattern === entry.pattern && top.flags === entry.flags) entries[0] = Object.assign({}, entry, { id: top.id });
      else entries.unshift(entry);
      trim();
      persist();
      return entries[0];
    },

    remove(id) {
      const n = entries.length;
      entries = entries.filter((e) => e.id !== id);
      if (entries.length !== n) persist();
      return entries.length !== n;
    },

    clear() { entries = []; persist(); },
    applyLimit() { trim(); persist(); },

    /** Recently opened patterns / templates for the dashboard. */
    recent: () => recent.slice(),
    touchRecent(item) {
      if (!item || !item.id) return;
      recent = [{ id: item.id, name: item.name || 'Untitled', kind: item.kind || 'pattern', pattern: item.pattern || '', flags: item.flags || '', time: Date.now() }]
        .concat(recent.filter((r) => r.id !== item.id)).slice(0, 8);
      storage.set('recent', recent);
      emitter.emit('recent', recent);
    },
    clearRecent() { recent = []; storage.set('recent', recent); emitter.emit('recent', recent); },
    on: (fn) => emitter.on('change', fn),
    onRecent: (fn) => emitter.on('recent', fn),
  };
}

module.exports = { createHistory, MAX_TEXT };
