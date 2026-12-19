'use strict';
/**
 * Visual pattern generator. Turns a simple options object into a JavaScript
 * regex, then validates it and builds verified sample strings. Output is
 * JavaScript-specific; other regex engines may interpret details differently.
 */
const { escapeRegex, escapeClassChar, validate, matchSync } = require('../core/engine');

const DEFAULT_OPTIONS = {
  letters: 'both',      // none | lower | upper | both
  digits: true,
  underscore: false,
  space: false,
  extraChars: '',       // literal characters to allow
  ranges: '',           // e.g. "a-f, 0-5"
  optionalSymbols: '',  // symbols that are allowed (not required)
  minLength: 1,
  maxLength: '',        // '' = unbounded
  requireDigits: 0,
  requireLetters: 0,
  requireUpper: 0,
  requireLower: 0,
  requireSymbols: 0,
  prefix: '',
  suffix: '',
  repeatMin: 1,         // repeat the whole body (e.g. groups of digits)
  repeatMax: 1,
  separator: '',
  anchors: true,
  ignoreCase: false,
  multiline: false,
};

function toInt(v, def) {
  if (v === '' || v === null || v === undefined) return def;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : def;
}

function parseRanges(text) {
  const out = [];
  const errors = [];
  String(text || '').split(/[\s,]+/).filter(Boolean).forEach((r) => {
    const m = /^(.)-(.)$/u.exec(r);
    if (!m) { errors.push('Range "' + r + '" must look like a-z or 0-9'); return; }
    if (m[1].codePointAt(0) > m[2].codePointAt(0)) { errors.push('Range "' + r + '" is out of order'); return; }
    out.push(escapeClassChar(m[1]) + '-' + escapeClassChar(m[2]));
  });
  return { ranges: out, errors };
}

function quant(min, max) {
  if (max === Infinity) return min === 0 ? '*' : min === 1 ? '+' : '{' + min + ',}';
  if (min === max) return min === 1 ? '' : '{' + min + '}';
  if (min === 0 && max === 1) return '?';
  return '{' + min + ',' + max + '}';
}

function generate(options) {
  const o = Object.assign({}, DEFAULT_OPTIONS, options || {});
  const warnings = [];
  const errors = [];

  const parts = [];
  if (o.letters === 'both' || o.letters === 'lower') parts.push('a-z');
  if (o.letters === 'both' || o.letters === 'upper') parts.push('A-Z');
  if (o.digits) parts.push('0-9');
  if (o.underscore) parts.push('_');
  if (o.space) parts.push(' ');
  const rng = parseRanges(o.ranges);
  rng.errors.forEach((e) => errors.push(e));
  rng.ranges.forEach((r) => parts.push(r));
  const literal = Array.from(String(o.extraChars || '') + String(o.optionalSymbols || ''));
  const seen = {};
  const literals = literal.filter((c) => { if (seen[c] || /\s/.test(c) && c !== ' ') return false; seen[c] = true; return true; });
  literals.forEach((c) => parts.push(escapeClassChar(c)));
  if (!parts.length) errors.push('Allow at least one kind of character.');

  const min = toInt(o.minLength, 0);
  const max = o.maxLength === '' || o.maxLength == null ? Infinity : toInt(o.maxLength, Infinity);
  if (max < min) errors.push('Maximum length is smaller than minimum length.');
  const rMin = Math.max(1, toInt(o.repeatMin, 1));
  const rMax = o.repeatMax === '' || o.repeatMax == null ? Infinity : Math.max(rMin, toInt(o.repeatMax, rMin));
  if (errors.length) return { ok: false, errors, warnings };

  const cls = '[' + parts.join('') + ']';
  const body = cls + quant(min, max);
  const repeating = !(rMin === 1 && rMax === 1);

  // Requirements become lookaheads at the start of the pattern.
  const looks = [];
  const need = (n, c) => { if (n > 0) looks.push('(?=(?:[^' + c + '\\n]*[' + c + ']){' + n + '})'); };
  let usedLooks = false;
  if (!repeating) {
    need(toInt(o.requireDigits, 0), '0-9');
    need(toInt(o.requireLetters, 0), 'A-Za-z');
    need(toInt(o.requireUpper, 0), 'A-Z');
    need(toInt(o.requireLower, 0), 'a-z');
    const sym = toInt(o.requireSymbols, 0);
    if (sym > 0) {
      const symbols = Array.from(String(o.optionalSymbols || '')).filter((c) => !/\w|\s/.test(c));
      const set = symbols.length ? symbols.map(escapeClassChar).join('') : null;
      if (set) looks.push('(?=(?:[^' + set + '\\n]*[' + set + ']){' + sym + '})');
      else { looks.push('(?=(?:[^\\w\\s]*\\W){' + sym + '})'); warnings.push('No symbol set given, so "symbol" means any character that is not a letter, digit, underscore or space.'); }
    }
    usedLooks = looks.length > 0;
  } else if (['requireDigits', 'requireLetters', 'requireUpper', 'requireLower', 'requireSymbols'].some((k) => toInt(o[k], 0) > 0)) {
    warnings.push('"Required" counts are ignored when the body repeats; they only apply to a single body.');
  }
  if (usedLooks && (/[0-9]/.test(o.suffix + o.prefix))) warnings.push('Required-digit checks look at the whole text, so digits in your prefix or suffix are counted too.');

  let core;
  if (repeating) {
    const sep = o.separator ? escapeRegex(o.separator) : '';
    const tailMin = rMin - 1;
    const tailMax = rMax === Infinity ? Infinity : rMax - 1;
    core = rMax === 1 ? body : (sep ? '(?:' + body + ')' + (tailMax === 0 ? '' : '(?:' + sep + body + ')' + quant(tailMin, tailMax)) : '(?:' + body + ')' + quant(rMin, rMax));
    if (rMin === 1 && sep) core = body + '(?:' + sep + body + ')' + quant(0, tailMax);
    else if (rMin > 1 && sep) core = body + '(?:' + sep + body + ')' + quant(tailMin, tailMax);
  } else core = body;

  const prefix = o.prefix ? escapeRegex(o.prefix) : '';
  const suffix = o.suffix ? escapeRegex(o.suffix) : '';
  const pattern = (o.anchors ? '^' : '') + looks.join('') + prefix + core + suffix + (o.anchors ? '$' : '');
  const flags = (o.ignoreCase ? 'i' : '') + (o.multiline ? 'm' : '') + (o.anchors ? '' : 'g');
  const flagStr = flags.split('').sort().join('');
  if (!o.anchors) warnings.push('Without anchors the pattern finds matching text anywhere inside longer text.');
  const v = validate(pattern, flagStr);
  if (!v.ok) return { ok: false, errors: ['Generated pattern is invalid: ' + v.error.message], warnings, pattern, flags: flagStr };

  return { ok: true, pattern, flags: v.flags, warnings, errors: [], samples: buildSamples(o, pattern, v.flags, { min, max, cls, parts, literals, rMin, rMax, repeating }), options: o };
}

/** Small deterministic PRNG so samples are stable between renders. */
function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

function buildSamples(o, pattern, flags, ctx) {
  const rand = rng(1234);
  const pool = [];
  if (o.letters === 'both' || o.letters === 'lower') pool.push(...'abcdefghijklmnopqrstuvwxyz');
  if (o.letters === 'both' || o.letters === 'upper') pool.push(...'ABCDEFGHIJKLMNOPQRSTUVWXYZ');
  if (o.digits) pool.push(...'0123456789');
  if (o.underscore) pool.push('_');
  if (o.space) pool.push(' ');
  ctx.literals.forEach((c) => pool.push(c));
  parseRanges(o.ranges).ranges.forEach((r) => {
    const m = /^(?:\\?(.))-(?:\\?(.))$/u.exec(r);
    if (m) for (let c = m[1].codePointAt(0); c <= m[2].codePointAt(0) && c < m[1].codePointAt(0) + 64; c++) pool.push(String.fromCodePoint(c));
  });
  const pick = (arr) => arr[Math.floor(rand() * arr.length)];
  const digits = pool.filter((c) => /[0-9]/.test(c));
  const upper = pool.filter((c) => /[A-Z]/.test(c));
  const lower = pool.filter((c) => /[a-z]/.test(c));
  const symbols = Array.from(String(o.optionalSymbols || '')).filter((c) => !/\w|\s/.test(c));

  function makeBody(len) {
    const chars = [];
    const add = (arr, n) => { for (let i = 0; i < n && arr.length; i++) chars.push(pick(arr)); };
    if (!ctx.repeating) {
      add(digits, toInt(o.requireDigits, 0));
      add(upper, Math.max(toInt(o.requireUpper, 0), toInt(o.requireLetters, 0) > 0 && !lower.length ? toInt(o.requireLetters, 0) : 0));
      add(lower, Math.max(toInt(o.requireLower, 0), toInt(o.requireLetters, 0) > 0 && lower.length ? toInt(o.requireLetters, 0) : 0));
      add(symbols.length ? symbols : ['!'], toInt(o.requireSymbols, 0));
    }
    while (chars.length < len) chars.push(pick(pool));
    for (let i = chars.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); const t = chars[i]; chars[i] = chars[j]; chars[j] = t; }
    return chars.join('');
  }
  const wrap = (core) => (o.prefix || '') + core + (o.suffix || '');
  const lenOk = Math.max(ctx.min, 1);
  const cap = ctx.max === Infinity ? lenOk + 6 : ctx.max;
  const needTotal = toInt(o.requireDigits, 0) + toInt(o.requireUpper, 0) + toInt(o.requireLower, 0) + toInt(o.requireSymbols, 0) + (toInt(o.requireLetters, 0));
  const base = Math.min(Math.max(lenOk, needTotal), cap);
  const build = (len) => {
    if (!ctx.repeating) return wrap(makeBody(len));
    const reps = Math.max(ctx.rMin, 1);
    const segs = [];
    for (let i = 0; i < reps; i++) segs.push(makeBody(len));
    return wrap(segs.join(o.separator || ''));
  };

  const validCandidates = [build(base), build(Math.min(base + 1, cap)), build(cap)];
  const bad = '§';
  const invalidCandidates = [];
  if (!ctx.repeating) {
    if (ctx.min > 1) invalidCandidates.push(wrap(makeBody(ctx.min - 1)));
    if (ctx.max !== Infinity) invalidCandidates.push(wrap(makeBody(ctx.max + 1)));
    const w = makeBody(base);
    invalidCandidates.push(wrap(w.slice(0, -1) + bad));
    if (toInt(o.requireDigits, 0) > 0) invalidCandidates.push(wrap(Array.from(makeBody(base)).map((c) => (/[0-9]/.test(c) ? pick(lower.concat(upper)) || 'x' : c)).join('')));
    if (toInt(o.requireUpper, 0) > 0 && lower.length) invalidCandidates.push(wrap(makeBody(base).toLowerCase()));
  } else {
    invalidCandidates.push(wrap(makeBody(base) + bad));
  }
  invalidCandidates.push('');
  invalidCandidates.push('   ');

  const testFlags = flags.replace(/[gy]/g, '');
  const tester = (s) => { try { return new RegExp(pattern, testFlags).test(s); } catch (e) { return false; } };
  const uniq = (a) => a.filter((x, i) => a.indexOf(x) === i);
  const valid = uniq(validCandidates).filter((s) => tester(s) && (o.anchors ? true : true));
  const invalid = o.anchors ? uniq(invalidCandidates).filter((s) => !tester(s)) : [];
  return { valid, invalid };
}

module.exports = { generate, DEFAULT_OPTIONS, parseRanges };
