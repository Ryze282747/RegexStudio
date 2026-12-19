'use strict';
/** Settings with validation. Invalid values fall back to defaults instead of being stored. */
const { parseFlags } = require('../core/engine');
const { CATEGORIES } = require('../data/library');
const { createEmitter } = require('./events');

const DEFAULTS = {
  theme: 'auto',             // auto | dark | light
  liveEval: true,
  debounceMs: 200,
  maxInput: 100000,
  maxMatches: 2000,
  timeoutMs: 1500,
  historyLimit: 50,
  defaultFlags: 'g',
  defaultCategory: 'All',
  autoSave: true,
  highlight: 'groups',       // groups | matches | off
  visualizer: 'expanded',    // expanded | collapsed
  animations: 'auto',        // auto (respect OS) | on | off
};

const SCHEMA = {
  theme: { type: 'enum', values: ['auto', 'dark', 'light'] },
  liveEval: { type: 'bool' },
  debounceMs: { type: 'int', min: 0, max: 2000 },
  maxInput: { type: 'int', min: 1000, max: 1000000 },
  maxMatches: { type: 'int', min: 50, max: 20000 },
  timeoutMs: { type: 'int', min: 200, max: 10000 },
  historyLimit: { type: 'int', min: 0, max: 500 },
  defaultFlags: { type: 'flags' },
  defaultCategory: { type: 'category' },
  autoSave: { type: 'bool' },
  highlight: { type: 'enum', values: ['groups', 'matches', 'off'] },
  visualizer: { type: 'enum', values: ['expanded', 'collapsed'] },
  animations: { type: 'enum', values: ['auto', 'on', 'off'] },
};

/** Validate one value. Returns {ok, value, error}. */
function validateValue(key, value) {
  const s = SCHEMA[key];
  if (!s) return { ok: false, error: 'Unknown setting: ' + key };
  switch (s.type) {
    case 'bool':
      if (typeof value === 'boolean') return { ok: true, value };
      return { ok: false, error: key + ' must be true or false' };
    case 'int': {
      const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
      if (typeof n !== 'number' || !isFinite(n) || Math.floor(n) !== n) return { ok: false, error: key + ' must be a whole number' };
      if (n < s.min || n > s.max) return { ok: false, error: key + ' must be between ' + s.min + ' and ' + s.max };
      return { ok: true, value: n };
    }
    case 'enum':
      if (s.values.indexOf(value) >= 0) return { ok: true, value };
      return { ok: false, error: key + ' must be one of: ' + s.values.join(', ') };
    case 'flags': {
      const f = parseFlags(value);
      if (!f.ok) return { ok: false, error: 'Default flags are invalid' };
      return { ok: true, value: f.flags };
    }
    case 'category':
      if (value === 'All' || CATEGORIES.indexOf(value) >= 0) return { ok: true, value };
      return { ok: false, error: 'Unknown category' };
    default: return { ok: false, error: 'Bad schema' };
  }
}

/** Sanitise a whole settings object: invalid or unknown keys are replaced by defaults. */
function sanitize(input) {
  const out = Object.assign({}, DEFAULTS);
  const errors = [];
  if (input && typeof input === 'object' && !Array.isArray(input)) {
    Object.keys(input).forEach((k) => {
      if (!SCHEMA[k]) return;
      const r = validateValue(k, input[k]);
      if (r.ok) out[k] = r.value; else errors.push(r.error);
    });
  }
  return { settings: out, errors };
}

function createSettings(storage) {
  const emitter = createEmitter();
  const loaded = sanitize(storage.get('settings', {}, (v) => v && typeof v === 'object' && !Array.isArray(v)));
  let current = loaded.settings;

  return {
    all: () => Object.assign({}, current),
    get: (k) => current[k],
    /** Set one value. Returns {ok, error}. */
    set(key, value) {
      const r = validateValue(key, value);
      if (!r.ok) return r;
      if (current[key] === r.value) return { ok: true, value: r.value };
      current = Object.assign({}, current, { [key]: r.value });
      storage.set('settings', current);
      emitter.emit('change', { key, value: r.value, settings: current });
      return { ok: true, value: r.value };
    },
    reset() {
      current = Object.assign({}, DEFAULTS);
      storage.set('settings', current);
      emitter.emit('change', { key: '*', settings: current });
    },
    on: (fn) => emitter.on('change', fn),
    loadErrors: loaded.errors,
  };
}

module.exports = { DEFAULTS, SCHEMA, validateValue, sanitize, createSettings };
