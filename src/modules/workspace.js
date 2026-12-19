'use strict';
/**
 * Workspace state shared by the Test, Replace, Debug and Learn-playground
 * views, so switching panels never loses what the user typed. Persisted
 * (debounced) so it also survives closing the plugin.
 */
const { createEmitter } = require('./events');

const MAX_STORED_TEXT = 50000;

const SAMPLE_TEXT = 'Contact ann.lee@example.com or bob@mail.org\nCall 555-123-4567 on 2024-05-17.\nVisit https://example.com/docs?page=2';

function blank(defaultFlags) {
  return {
    id: null,            // saved pattern id (null = unsaved)
    sourceId: null,      // library id this was opened from
    name: '',
    description: '',
    category: 'Custom',
    tags: [],
    pattern: '',
    flags: defaultFlags || 'g',
    text: '',
    replacement: '',
    dirty: false,
  };
}

function createWorkspace(storage, getDefaultFlags) {
  const emitter = createEmitter();
  let state = Object.assign(blank(getDefaultFlags && getDefaultFlags()), storage.get('workspace', {}, (v) => v && typeof v === 'object' && !Array.isArray(v)));
  if (typeof state.pattern !== 'string') state.pattern = '';
  if (typeof state.text !== 'string') state.text = '';
  if (typeof state.flags !== 'string') state.flags = 'g';
  if (typeof state.replacement !== 'string') state.replacement = '';
  if (!Array.isArray(state.tags)) state.tags = [];
  let timer = null;

  function persistNow() {
    clearTimeout(timer);
    timer = null;
    const copy = Object.assign({}, state, { text: state.text.slice(0, MAX_STORED_TEXT) });
    storage.set('workspace', copy);
  }
  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(persistNow, 400);
  }

  return {
    get: () => state,
    set(patch, silent) {
      const changed = Object.keys(patch).some((k) => state[k] !== patch[k]);
      if (!changed) return;
      state = Object.assign({}, state, patch);
      const content = ['pattern', 'flags', 'name', 'description', 'category', 'tags', 'replacement'];
      if (Object.keys(patch).some((k) => content.indexOf(k) >= 0) && !('dirty' in patch)) state.dirty = true;
      schedule();
      if (!silent) emitter.emit('change', { patch, state });
    },
    /** Load a saved or library pattern into the workspace. */
    load(rec, opts) {
      opts = opts || {};
      state = Object.assign(blank(getDefaultFlags && getDefaultFlags()), {
        id: opts.library ? null : rec.id,
        sourceId: opts.library ? rec.id : null,
        name: rec.name || '', description: rec.description || '', category: rec.category || 'Custom',
        tags: (rec.tags || []).slice(), pattern: rec.pattern || '', flags: rec.flags != null ? rec.flags : 'g',
        text: opts.keepText ? state.text : (rec.example != null ? rec.example : (rec.examples && rec.examples[0] ? rec.examples[0].input : state.text)),
        replacement: rec.replacement || '',
        dirty: false,
      });
      persistNow();
      emitter.emit('change', { state, loaded: true });
    },
    reset(keepText) {
      const text = keepText ? state.text : '';
      state = Object.assign(blank(getDefaultFlags && getDefaultFlags()), { text });
      persistNow();
      emitter.emit('change', { state, loaded: true });
    },
    markSaved(id) { state = Object.assign({}, state, { id, dirty: false }); persistNow(); emitter.emit('change', { state, saved: true }); },
    flush: persistNow,
    dispose() { if (timer) persistNow(); emitter.clear(); },
    on: (fn) => emitter.on('change', fn),
  };
}

module.exports = { createWorkspace, SAMPLE_TEXT, MAX_STORED_TEXT };
