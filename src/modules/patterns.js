'use strict';
/**
 * Custom pattern manager. Patterns have stable ids, are normalised on every
 * write, and are persisted through the storage module. Library favourites are
 * tracked separately so built-in entries stay read-only.
 */
const { parseFlags } = require('../core/engine');
const { CATEGORIES } = require('../data/library');
const { createEmitter } = require('./events');

function newId(prefix) {
  return (prefix || 'pattern') + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

function cleanTags(tags) {
  const list = Array.isArray(tags) ? tags : typeof tags === 'string' ? tags.split(',') : [];
  const seen = {};
  return list.map((t) => String(t).trim().toLowerCase().replace(/\s+/g, '-')).filter((t) => {
    if (!t || t.length > 32 || seen[t]) return false;
    seen[t] = true;
    return true;
  }).slice(0, 12);
}

function cleanExamples(list) {
  if (!Array.isArray(list)) return [];
  return list.map((e) => {
    if (typeof e === 'string') return { input: e.slice(0, 2000) };
    if (e && typeof e.input === 'string') {
      const out = { input: e.input.slice(0, 2000) };
      if (typeof e.shouldMatch === 'boolean') out.shouldMatch = e.shouldMatch;
      return out;
    }
    return null;
  }).filter(Boolean).slice(0, 50);
}

/**
 * Normalise arbitrary input into a valid pattern record.
 * Returns {ok, record, errors}. `pattern` must be a string (it may be empty only if allowEmpty).
 */
function normalize(input, opts) {
  opts = opts || {};
  const errors = [];
  if (!input || typeof input !== 'object') return { ok: false, errors: ['Pattern entry is not an object'] };
  if (typeof input.pattern !== 'string') errors.push('Missing "pattern" text');
  else if (!input.pattern.length && !opts.allowEmpty) errors.push('Pattern is empty');
  const f = parseFlags(input.flags == null ? '' : input.flags);
  if (input.flags != null && typeof input.flags !== 'string') errors.push('"flags" must be text');
  if (typeof input.flags === 'string' && !f.ok) errors.push('Invalid flags "' + input.flags + '"');
  if (errors.length) return { ok: false, errors };
  const now = Date.now();
  const cat = typeof input.category === 'string' && input.category.trim() ? input.category.trim().slice(0, 40) : 'Custom';
  const record = {
    id: typeof input.id === 'string' && input.id ? input.id : newId(),
    name: (typeof input.name === 'string' && input.name.trim() ? input.name.trim() : 'Untitled pattern').slice(0, 80),
    pattern: input.pattern,
    flags: f.flags,
    description: typeof input.description === 'string' ? input.description.slice(0, 500) : '',
    category: cat,
    tags: cleanTags(input.tags),
    favorite: !!input.favorite,
    examples: cleanExamples(input.examples),
    createdAt: Number.isFinite(input.createdAt) ? input.createdAt : now,
    updatedAt: Number.isFinite(input.updatedAt) ? input.updatedAt : now,
  };
  if (typeof input.replacement === 'string') record.replacement = input.replacement.slice(0, 500);
  return { ok: true, record, errors: [] };
}

function isPatternList(v) { return Array.isArray(v); }

function createPatternManager(storage) {
  const emitter = createEmitter();
  let items = [];
  let libFavs = [];

  function load() {
    const raw = storage.get('patterns', [], isPatternList);
    items = [];
    const seen = {};
    raw.forEach((r) => {
      const n = normalize(r, { allowEmpty: true });
      if (n.ok && !seen[n.record.id]) { seen[n.record.id] = true; items.push(n.record); }
    });
    libFavs = storage.get('libfavs', [], Array.isArray).filter((x) => typeof x === 'string');
  }
  function persist() { storage.set('patterns', items); emitter.emit('change', { patterns: items }); }
  function persistFavs() { storage.set('libfavs', libFavs); emitter.emit('change', { favorites: libFavs }); }
  load();

  const api = {
    list: () => items.slice(),
    get: (id) => items.find((p) => p.id === id) || null,
    count: () => items.length,

    create(data) {
      const n = normalize(Object.assign({}, data, { id: undefined, createdAt: undefined, updatedAt: undefined }), { allowEmpty: false });
      if (!n.ok) return n;
      items.unshift(n.record);
      persist();
      return n;
    },

    update(id, patch) {
      const cur = api.get(id);
      if (!cur) return { ok: false, errors: ['Pattern not found'] };
      const merged = Object.assign({}, cur, patch, { id: cur.id, createdAt: cur.createdAt, updatedAt: Date.now() });
      const n = normalize(merged, { allowEmpty: false });
      if (!n.ok) return n;
      items = items.map((p) => (p.id === id ? n.record : p));
      persist();
      return n;
    },

    /** Create-or-update by id (used by auto-save and the editor's Save button). */
    save(data) {
      if (data.id && api.get(data.id)) return api.update(data.id, data);
      return api.create(data);
    },

    remove(id) {
      const before = items.length;
      items = items.filter((p) => p.id !== id);
      if (items.length !== before) persist();
      return items.length !== before;
    },

    rename(id, name) { return api.update(id, { name }); },

    duplicate(id) {
      const cur = api.get(id);
      if (!cur) return { ok: false, errors: ['Pattern not found'] };
      return api.create(Object.assign({}, cur, { name: cur.name + ' (copy)', favorite: false }));
    },

    toggleFavorite(id) {
      const cur = api.get(id);
      if (!cur) return false;
      api.update(id, { favorite: !cur.favorite });
      return !cur.favorite;
    },

    /** Library favourites. */
    libraryFavorites: () => libFavs.slice(),
    isLibraryFavorite: (id) => libFavs.indexOf(id) >= 0,
    toggleLibraryFavorite(id) {
      const i = libFavs.indexOf(id);
      if (i >= 0) libFavs.splice(i, 1); else libFavs.push(id);
      persistFavs();
      return i < 0;
    },

    /** Replace everything (import "replace" mode). */
    replaceAll(list) {
      items = [];
      const seen = {};
      list.forEach((r) => {
        const n = normalize(r, { allowEmpty: true });
        if (n.ok && !seen[n.record.id]) { seen[n.record.id] = true; items.push(n.record); }
      });
      persist();
    },

    search(query, category) {
      const q = String(query || '').trim().toLowerCase();
      return items.filter((p) => {
        if (category === '__fav') { if (!p.favorite) return false; }
        else if (category && category !== 'All' && p.category !== category) return false;
        if (!q) return true;
        return (p.name + ' ' + p.description + ' ' + p.tags.join(' ') + ' ' + p.pattern).toLowerCase().indexOf(q) >= 0;
      });
    },

    stats() {
      const cats = {};
      items.forEach((p) => { cats[p.category] = (cats[p.category] || 0) + 1; });
      return { total: items.length, favorites: items.filter((p) => p.favorite).length + libFavs.length, categories: cats, tags: new Set([].concat(...items.map((p) => p.tags))).size };
    },

    categories: () => CATEGORIES.concat(['Custom']).concat(Object.keys(items.reduce((a, p) => { a[p.category] = 1; return a; }, {})).filter((c) => CATEGORIES.indexOf(c) < 0 && c !== 'Custom')),
    reload: load,
    on: (fn) => emitter.on('change', fn),
  };
  return api;
}

module.exports = { createPatternManager, normalize, newId, cleanTags };
