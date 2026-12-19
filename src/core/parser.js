'use strict';
/**
 * Regex tokenizer and parser for JavaScript regular expression syntax.
 *
 *  tokenize(source, opts)  -> flat, tolerant token list (never throws; bad input becomes `error` tokens)
 *  parse(source, flags)    -> { ok, ast, groupCount, groupNames, tokens } or { ok:false, error }
 *
 * The parser understands: alternation, sequences, quantifiers (greedy/lazy),
 * capturing / named / non-capturing groups, lookahead / lookbehind (and negated),
 * regex modifiers `(?i:...)`, character classes (including v-flag nested sets),
 * all escape forms, Unicode property escapes, and back references.
 * It follows the Annex B legacy rules when neither `u` nor `v` is set.
 */

class RegexSyntaxError extends Error {
  constructor(message, start, end, code) {
    super(message);
    this.name = 'RegexSyntaxError';
    this.start = start;
    this.end = end == null ? start + 1 : end;
    this.code = code || 'syntax';
  }
}

const SYNTAX_CHARS = '^$\\.*+?()[]{}|/';
const V_RESERVED = '&-!#%,:;<=>@`~';
const NAME_RE = (() => {
  try { return new RegExp('^[\\p{ID_Start}$_][\\p{ID_Continue}$\\u200c\\u200d]*$', 'u'); } catch (e) { return /^[A-Za-z_$][\w$]*$/; }
})();

/** Count capture groups and gather names without building a tree. */
function prescan(src, vmode) {
  const names = [null];
  let inClass = false;
  let depth = 0;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (c === '\\') { i++; continue; }
    if (inClass) {
      if (c === '[' && vmode) depth++;
      else if (c === ']') { depth--; if (depth <= 0) inClass = false; }
      continue;
    }
    if (c === '[') { inClass = true; depth = 1; continue; }
    if (c === '(') {
      if (src[i + 1] === '?') {
        if (src[i + 2] === '<' && src[i + 3] !== '=' && src[i + 3] !== '!') {
          const end = src.indexOf('>', i + 3);
          names.push(end > 0 ? src.slice(i + 3, end) : null);
        }
      } else names.push(null);
    }
  }
  return { groupCount: names.length - 1, names, hasNamed: names.some(Boolean) };
}

function isHex(s) { return /^[0-9a-fA-F]+$/.test(s); }

/** Tokenizer ------------------------------------------------------------- */
function tokenize(src, opts) {
  opts = opts || {};
  const u = !!opts.unicode;
  const v = !!opts.unicodeSets;
  const uni = u || v;
  const scan = opts.scan || prescan(src, v);
  const tokens = [];
  const n = src.length;
  let i = 0;
  let classDepth = 0;
  let groupDepth = 0;

  const push = (type, start, end, extra) => {
    const t = { type, start, end, raw: src.slice(start, end) };
    if (extra) Object.assign(t, extra);
    tokens.push(t);
    return t;
  };
  const err = (start, end, message, code) => push('error', start, end, { message, code: code || 'syntax' });

  const readCp = (at) => {
    if (uni) {
      const cp = src.codePointAt(at);
      return { cp, w: cp > 0xffff ? 2 : 1 };
    }
    return { cp: src.charCodeAt(at), w: 1 };
  };

  /** Lex an escape sequence beginning at `i` (src[i] === '\\'). Returns nothing; advances i. */
  function lexEscape(inClass) {
    const start = i;
    if (i + 1 >= n) { err(start, n, '\\ at end of pattern', 'trailing-backslash'); i = n; return; }
    const c = src[i + 1];
    const done = (type, len, extra) => { push(type, start, start + len, extra); i = start + len; };

    if ('dDwWsS'.indexOf(c) >= 0) return done('classEscape', 2, { kind: c });
    if (c === 'b') return inClass ? done('charEscape', 2, { cp: 8, name: 'backspace' }) : done('boundary', 2, { negate: false });
    if (c === 'B') {
      if (inClass) {
        if (uni) { err(start, start + 2, 'Invalid class escape \\B', 'invalid-escape'); i = start + 2; return; }
        return done('identityEscape', 2, { cp: 66 });
      }
      return done('boundary', 2, { negate: true });
    }
    if (c === 'p' || c === 'P') {
      if (uni) {
        if (src[i + 2] === '{') {
          const close = src.indexOf('}', i + 3);
          if (close < 0) { err(start, n, 'Invalid property name (missing })', 'invalid-property'); i = n; return; }
          const body = src.slice(i + 3, close);
          let valid = true;
          try { new RegExp('\\' + c + '{' + body + '}', v ? 'v' : 'u'); } catch (e) { valid = false; }
          if (!valid) { err(start, close + 1, 'Invalid Unicode property name: ' + body, 'invalid-property'); i = close + 1; return; }
          return done('property', close + 1 - start, { negate: c === 'P', body });
        }
        err(start, start + 2, 'Invalid property name: \\' + c + ' must be followed by {Name}', 'invalid-property');
        i = start + 2; return;
      }
      return done('identityEscape', 2, { cp: c.charCodeAt(0) });
    }
    if (c === 'k') {
      if (!inClass && (uni || scan.hasNamed)) {
        const m = /^<([^>]*)>/.exec(src.slice(i + 2));
        if (!m || !NAME_RE.test(m[1])) { err(start, m ? start + 2 + m[0].length : start + 2, 'Invalid named reference', 'invalid-reference'); i = m ? start + 2 + m[0].length : start + 2; return; }
        if (scan.names.indexOf(m[1]) < 0) { err(start, start + 2 + m[0].length, 'Invalid named capture referenced: ' + m[1], 'invalid-reference'); i = start + 2 + m[0].length; return; }
        return done('namedBackref', 2 + m[0].length, { name: m[1] });
      }
      if (uni) { err(start, start + 2, 'Invalid escape', 'invalid-escape'); i = start + 2; return; }
      return done('identityEscape', 2, { cp: 107 });
    }
    if (c >= '0' && c <= '9') {
      if (c === '0' && !(src[i + 2] >= '0' && src[i + 2] <= '9')) return done('charEscape', 2, { cp: 0, name: 'null' });
      const mm = /^\d+/.exec(src.slice(i + 1));
      const num = parseInt(mm[0], 10);
      if (!inClass && c !== '0' && num <= scan.groupCount) return done('backref', 1 + mm[0].length, { index: num });
      if (uni) {
        if (c === '0') err(start, start + 2, 'Invalid decimal escape', 'invalid-escape');
        else if (inClass) err(start, start + 1 + mm[0].length, 'Invalid class escape', 'invalid-escape');
        else err(start, start + 1 + mm[0].length, 'Invalid escape: reference to a group that does not exist', 'invalid-reference');
        i = start + 1 + (c === '0' ? 1 : mm[0].length); return;
      }
      // Annex B legacy octal escape or identity escape for 8 and 9.
      if (c >= '8') return done('identityEscape', 2, { cp: c.charCodeAt(0) });
      let len = 1;
      let val = parseInt(c, 8);
      while (len < 3 && src[i + 1 + len] >= '0' && src[i + 1 + len] <= '7' && val * 8 + parseInt(src[i + 1 + len], 8) <= 255) {
        val = val * 8 + parseInt(src[i + 1 + len], 8);
        len++;
      }
      return done('charEscape', 1 + len, { cp: val, legacyOctal: true });
    }
    const ctrl = { n: 10, r: 13, t: 9, v: 11, f: 12 };
    if (Object.prototype.hasOwnProperty.call(ctrl, c)) return done('charEscape', 2, { cp: ctrl[c], name: { n: 'newline', r: 'carriage return', t: 'tab', v: 'vertical tab', f: 'form feed' }[c] });
    if (c === 'x') {
      const h = src.slice(i + 2, i + 4);
      if (h.length === 2 && isHex(h)) return done('charEscape', 4, { cp: parseInt(h, 16), hex: true });
      if (uni) { err(start, start + 2 + h.length, 'Invalid escape: \\x needs two hex digits', 'invalid-escape'); i = start + 2 + h.length; return; }
      return done('identityEscape', 2, { cp: 120 });
    }
    if (c === 'u') {
      if (uni && src[i + 2] === '{') {
        const close = src.indexOf('}', i + 3);
        const body = close > 0 ? src.slice(i + 3, close) : '';
        if (close < 0 || !body || !isHex(body) || parseInt(body, 16) > 0x10ffff) {
          err(start, close < 0 ? n : close + 1, 'Invalid Unicode escape', 'invalid-escape');
          i = close < 0 ? n : close + 1; return;
        }
        return done('charEscape', close + 1 - start, { cp: parseInt(body, 16), unicodeEscape: true });
      }
      const h = src.slice(i + 2, i + 6);
      if (h.length === 4 && isHex(h)) {
        let cp = parseInt(h, 16);
        let len = 6;
        if (uni && cp >= 0xd800 && cp <= 0xdbff && src[i + 6] === '\\' && src[i + 7] === 'u') {
          const h2 = src.slice(i + 8, i + 12);
          if (h2.length === 4 && isHex(h2)) {
            const lo = parseInt(h2, 16);
            if (lo >= 0xdc00 && lo <= 0xdfff) { cp = (cp - 0xd800) * 0x400 + (lo - 0xdc00) + 0x10000; len = 12; }
          }
        }
        return done('charEscape', len, { cp, unicodeEscape: true });
      }
      if (uni) { err(start, start + 2 + h.length, 'Invalid Unicode escape', 'invalid-escape'); i = start + 2 + h.length; return; }
      return done('identityEscape', 2, { cp: 117 });
    }
    if (c === 'c') {
      const l = src[i + 2];
      if (l && /[A-Za-z]/.test(l)) return done('charEscape', 3, { cp: l.charCodeAt(0) % 32, control: l });
      if (uni) { err(start, start + 2, 'Invalid unicode escape', 'invalid-escape'); i = start + 2; return; }
      // Annex B: the backslash is a literal; the `c` is lexed on its own next.
      push('charEscape', start, start + 1, { cp: 92, literalBackslash: true });
      i = start + 1; return;
    }
    if (inClass && v && c === 'q' && src[i + 2] === '{') {
      const close = src.indexOf('}', i + 3);
      if (close < 0) { err(start, n, 'Invalid escape: unterminated \\q{…}', 'invalid-escape'); i = n; return; }
      return done('classStrings', close + 1 - start, { body: src.slice(i + 3, close) });
    }
    const w = readCp(i + 1);
    const ch = String.fromCodePoint(w.cp);
    if (uni) {
      const ok = SYNTAX_CHARS.indexOf(ch) >= 0 || (inClass && (ch === '-' || (v && V_RESERVED.indexOf(ch) >= 0)));
      if (!ok) { err(start, start + 1 + w.w, 'Invalid escape: \\' + ch, 'invalid-escape'); i = start + 1 + w.w; return; }
    }
    return done('identityEscape', 1 + w.w, { cp: w.cp });
  }

  while (i < n) {
    const c = src[i];

    // ---- Inside a character class -------------------------------------
    if (classDepth > 0) {
      if (c === ']') { push('classClose', i, i + 1); classDepth--; i++; continue; }
      if (c === '[' && v) {
        const neg = src[i + 1] === '^';
        push('classOpen', i, i + (neg ? 2 : 1), { negated: neg, nested: true });
        classDepth++; i += neg ? 2 : 1; continue;
      }
      if (c === '\\') { lexEscape(true); continue; }
      if (v && (src.startsWith('--', i) || src.startsWith('&&', i))) { push('classOp', i, i + 2, { op: src.slice(i, i + 2) }); i += 2; continue; }
      if (v && '(){}/|'.indexOf(c) >= 0) { err(i, i + 1, 'Invalid character in character class: escape ' + c + ' as \\' + c + ' when using the v flag', 'invalid-class-char'); i++; continue; }
      if (v && '!#$%*+,.:;<=>?@^`~'.indexOf(c) >= 0 && src[i + 1] === c) { err(i, i + 2, 'Invalid set operation in character class (reserved double punctuator)', 'invalid-class-char'); i += 2; continue; }
      const w = readCp(i);
      push('char', i, i + w.w, { cp: w.cp, dash: c === '-' });
      i += w.w; continue;
    }

    // ---- Outside a class ------------------------------------------------
    if (c === '\\') { lexEscape(false); continue; }
    if (c === '[') {
      const neg = src[i + 1] === '^';
      push('classOpen', i, i + (neg ? 2 : 1), { negated: neg });
      classDepth = 1; i += neg ? 2 : 1; continue;
    }
    if (c === '(') {
      const rest = src.slice(i);
      let m;
      if (rest.startsWith('(?:')) { push('groupOpen', i, i + 3, { kind: 'noncapture', depth: groupDepth++ }); i += 3; continue; }
      if (rest.startsWith('(?=')) { push('groupOpen', i, i + 3, { kind: 'lookahead', depth: groupDepth++ }); i += 3; continue; }
      if (rest.startsWith('(?!')) { push('groupOpen', i, i + 3, { kind: 'neglookahead', depth: groupDepth++ }); i += 3; continue; }
      if (rest.startsWith('(?<=')) { push('groupOpen', i, i + 4, { kind: 'lookbehind', depth: groupDepth++ }); i += 4; continue; }
      if (rest.startsWith('(?<!')) { push('groupOpen', i, i + 4, { kind: 'neglookbehind', depth: groupDepth++ }); i += 4; continue; }
      if ((m = /^\(\?<([^>]*)>/.exec(rest))) {
        if (!NAME_RE.test(m[1])) { err(i, i + m[0].length, 'Invalid capture group name', 'invalid-group-name'); }
        push('groupOpen', i, i + m[0].length, { kind: 'named', name: m[1], depth: groupDepth++ });
        i += m[0].length; continue;
      }
      if ((m = /^\(\?([a-zA-Z]*)(?:-([a-zA-Z]*))?:/.exec(rest))) {
        const on = m[1] || '';
        const off = m[2] || '';
        const bad = (on + off).split('').filter((f) => 'ims'.indexOf(f) < 0);
        const dup = (on + off).split('').some((f, k, arr) => arr.indexOf(f) !== k);
        if (bad.length || dup || (!on && !off && rest[2] !== ':')) {
          err(i, i + m[0].length, 'Invalid regular expression modifiers', 'invalid-modifiers');
        }
        push('groupOpen', i, i + m[0].length, { kind: 'modifiers', on, off, depth: groupDepth++ });
        i += m[0].length; continue;
      }
      if (rest[1] === '?') { err(i, i + 2, 'Invalid group', 'invalid-group'); i += 2; groupDepth++; continue; }
      push('groupOpen', i, i + 1, { kind: 'capture', depth: groupDepth++ });
      i++; continue;
    }
    if (c === ')') { groupDepth = Math.max(0, groupDepth - 1); push('groupClose', i, i + 1, { depth: groupDepth }); i++; continue; }
    if (c === '|') { push('alt', i, i + 1); i++; continue; }
    if (c === '^') { push('anchor', i, i + 1, { kind: 'start' }); i++; continue; }
    if (c === '$') { push('anchor', i, i + 1, { kind: 'end' }); i++; continue; }
    if (c === '.') { push('dot', i, i + 1); i++; continue; }
    if (c === '*' || c === '+' || c === '?') {
      const lazy = src[i + 1] === '?';
      const len = lazy ? 2 : 1;
      push('quantifier', i, i + len, { min: c === '+' ? 1 : 0, max: c === '?' ? 1 : Infinity, lazy, form: c });
      i += len; continue;
    }
    if (c === '{') {
      const m = /^\{(\d+)(?:(,)(\d*))?\}/.exec(src.slice(i));
      if (m) {
        const min = parseInt(m[1], 10);
        const max = m[2] ? (m[3] === '' ? Infinity : parseInt(m[3], 10)) : min;
        const lazy = src[i + m[0].length] === '?';
        const len = m[0].length + (lazy ? 1 : 0);
        push('quantifier', i, i + len, { min, max, lazy, form: 'range' });
        if (min > max) { err(i, i + len, 'numbers out of order in {} quantifier', 'quantifier-order'); }
        i += len; continue;
      }
      if (uni) { err(i, i + 1, 'Incomplete quantifier', 'incomplete-quantifier'); i++; continue; }
      push('char', i, i + 1, { cp: 123, legacyLiteral: true });
      i++; continue;
    }
    if (c === '}' || c === ']') {
      if (uni) { err(i, i + 1, 'Lone quantifier brackets', 'lone-bracket'); i++; continue; }
      push('char', i, i + 1, { cp: c.charCodeAt(0), legacyLiteral: true });
      i++; continue;
    }
    const w = readCp(i);
    push('char', i, i + w.w, { cp: w.cp });
    i += w.w;
  }
  return tokens;
}

/** Parser ---------------------------------------------------------------- */
function parse(source, flagString) {
  const flags = String(flagString || '');
  const opts = { unicode: flags.indexOf('u') >= 0, unicodeSets: flags.indexOf('v') >= 0 };
  const uni = opts.unicode || opts.unicodeSets;
  const vmode = opts.unicodeSets;
  const scan = prescan(source, vmode);
  opts.scan = scan;
  const tokens = tokenize(source, opts);

  let pos = 0;
  let captureCounter = 0;
  // Duplicate named groups are only legal in different alternatives of one alternation (newer engines).
  const altPath = []; // stack of {id, alt}
  let altId = 0;
  const seenNames = {};
  const dupNamesSupported = (() => { try { new RegExp('(?<a>x)|(?<a>y)'); return true; } catch (e) { return false; } })();
  const compatible = (a, b) => a.some((x) => b.some((y) => x.id === y.id && x.alt !== y.alt));
  const peek = (k) => tokens[pos + (k || 0)];
  const take = () => tokens[pos++];

  const node = (type, start, end, extra) => Object.assign({ type, start, end, raw: source.slice(start, end) }, extra);

  function classAtomFrom(t) {
    switch (t.type) {
      case 'char': return node('Char', t.start, t.end, { cp: t.cp, dash: !!t.dash });
      case 'charEscape': return node('CharEscape', t.start, t.end, { cp: t.cp, name: t.name, legacyOctal: t.legacyOctal });
      case 'identityEscape': return node('IdentityEscape', t.start, t.end, { cp: t.cp });
      case 'classEscape': return node('ClassEscape', t.start, t.end, { kind: t.kind });
      case 'property': return node('Property', t.start, t.end, { negate: t.negate, body: t.body });
      case 'classStrings': return node('ClassStrings', t.start, t.end, { body: t.body });
      default: return null;
    }
  }

  function parseClass() {
    const open = take();
    const cls = node('Class', open.start, open.end, { negate: open.negated, items: [], nested: !!open.nested });
    const items = cls.items;
    for (;;) {
      const t = peek();
      if (!t) throw new RegexSyntaxError('Unterminated character class', open.start, source.length, 'unterminated-class');
      if (t.type === 'error') throw new RegexSyntaxError(t.message, t.start, t.end, t.code);
      if (t.type === 'classClose') {
        take(); cls.end = t.end; cls.raw = source.slice(cls.start, cls.end);
        if (vmode) {
          const lone = items.find((m) => m.type === 'Char' && m.dash);
          if (lone) throw new RegexSyntaxError('Invalid character in character class: escape - as \\- when using the v flag', lone.start, lone.end, 'invalid-class-char');
        }
        return cls;
      }
      if (t.type === 'classOpen') { items.push(parseClass()); continue; }
      if (t.type === 'classOp') { take(); items.push(node('ClassOp', t.start, t.end, { op: t.op })); continue; }
      const first = classAtomFrom(t);
      if (!first) throw new RegexSyntaxError('Unexpected token in character class', t.start, t.end, 'unexpected-token');
      take();
      const dash = peek();
      const after = peek(1);
      const rangeable = first.type === 'Char' || first.type === 'CharEscape' || first.type === 'IdentityEscape';
      if (dash && dash.type === 'char' && dash.dash && after && after.type !== 'classClose' && after.type !== 'error') {
        const second = classAtomFrom(after);
        if (second) {
          const secondRangeable = second.type === 'Char' || second.type === 'CharEscape' || second.type === 'IdentityEscape';
          if (rangeable && secondRangeable) {
            take(); take();
            if (first.cp > second.cp) throw new RegexSyntaxError('Range out of order in character class', first.start, second.end, 'range-order');
            items.push(node('Range', first.start, second.end, { from: first, to: second }));
            continue;
          }
          if (uni) throw new RegexSyntaxError('Invalid character class: a shorthand like \\d or \\w cannot be a range endpoint', first.start, second.end, 'invalid-class-range');
          // Annex B: treat as literals.
        }
      }
      items.push(first);
    }
  }

  function parseAtom() {
    const t = peek();
    switch (t.type) {
      case 'error': throw new RegexSyntaxError(t.message, t.start, t.end, t.code);
      case 'char': take(); return node('Char', t.start, t.end, { cp: t.cp, legacyLiteral: !!t.legacyLiteral });
      case 'charEscape': take(); return node('CharEscape', t.start, t.end, { cp: t.cp, name: t.name, legacyOctal: t.legacyOctal, literalBackslash: t.literalBackslash });
      case 'identityEscape': take(); return node('IdentityEscape', t.start, t.end, { cp: t.cp });
      case 'classEscape': take(); return node('ClassEscape', t.start, t.end, { kind: t.kind });
      case 'property': take(); return node('Property', t.start, t.end, { negate: t.negate, body: t.body });
      case 'dot': take(); return node('Dot', t.start, t.end);
      case 'anchor': take(); return node('Anchor', t.start, t.end, { kind: t.kind });
      case 'boundary': take(); return node('Boundary', t.start, t.end, { negate: t.negate });
      case 'backref': take(); return node('Backref', t.start, t.end, { index: t.index });
      case 'namedBackref': take(); return node('NamedBackref', t.start, t.end, { name: t.name });
      case 'classOpen': return parseClass();
      case 'groupOpen': return parseGroup();
      case 'groupClose': throw new RegexSyntaxError("Unmatched ')'", t.start, t.end, 'unmatched-paren');
      case 'quantifier': throw new RegexSyntaxError('Nothing to repeat: a quantifier needs something before it', t.start, t.end, 'nothing-to-repeat');
      case 'classClose': throw new RegexSyntaxError('Unexpected ]', t.start, t.end, 'unexpected-token');
      default: throw new RegexSyntaxError('Unexpected token', t.start, t.end, 'unexpected-token');
    }
  }

  function parseGroup() {
    const open = take();
    let index = null;
    if (open.kind === 'capture' || open.kind === 'named') index = ++captureCounter;
    if (open.kind === 'named') {
      const here = altPath.map((x) => ({ id: x.id, alt: x.alt }));
      const prior = seenNames[open.name] || (seenNames[open.name] = []);
      const clash = prior.some((p) => !(dupNamesSupported && compatible(p, here)));
      if (clash) throw new RegexSyntaxError('Duplicate capture group name: ' + open.name, open.start, open.end, 'duplicate-group-name');
      prior.push(here);
    }
    const body = parseDisjunction();
    const close = peek();
    if (!close || close.type !== 'groupClose') throw new RegexSyntaxError('Unterminated group: missing closing )', open.start, source.length, 'unterminated-group');
    take();
    return node('Group', open.start, close.end, {
      kind: open.kind, name: open.name, index, body,
      on: open.on, off: open.off, openEnd: open.end,
    });
  }

  function parseSequence() {
    const items = [];
    const startPos = peek() ? peek().start : source.length;
    for (;;) {
      const t = peek();
      if (!t || t.type === 'alt' || t.type === 'groupClose') break;
      const atom = parseAtom();
      const q = peek();
      if (q && q.type === 'quantifier') {
        take();
        const bad = atom.type === 'Anchor' || atom.type === 'Boundary' ||
          (atom.type === 'Group' && (atom.kind === 'lookbehind' || atom.kind === 'neglookbehind')) ||
          (atom.type === 'Group' && (atom.kind === 'lookahead' || atom.kind === 'neglookahead') && uni);
        if (bad) throw new RegexSyntaxError('Nothing to repeat: ' + describeUnquantifiable(atom) + ' cannot be repeated', q.start, q.end, 'nothing-to-repeat');
        items.push(node('Quantified', atom.start, q.end, {
          min: q.min, max: q.max, lazy: q.lazy, form: q.form, body: atom,
          quantStart: q.start, quantEnd: q.end, quantRaw: q.raw,
        }));
        const q2 = peek();
        if (q2 && q2.type === 'quantifier') throw new RegexSyntaxError('Nothing to repeat: two quantifiers in a row', q2.start, q2.end, 'double-quantifier');
      } else items.push(atom);
    }
    const end = items.length ? items[items.length - 1].end : startPos;
    return node('Sequence', items.length ? items[0].start : startPos, end, { items });
  }

  function describeUnquantifiable(a) {
    if (a.type === 'Anchor') return 'an anchor';
    if (a.type === 'Boundary') return 'a word boundary';
    return 'a lookaround assertion';
  }

  function parseDisjunction() {
    const frame = { id: ++altId, alt: 0 };
    altPath.push(frame);
    const alts = [parseSequence()];
    while (peek() && peek().type === 'alt') {
      take();
      frame.alt++;
      alts.push(parseSequence());
    }
    altPath.pop();
    if (alts.length === 1) return alts[0];
    return node('Alternation', alts[0].start, alts[alts.length - 1].end, { alternatives: alts });
  }

  try {
    const first = tokens.find((t) => t.type === 'error');
    const ast = parseDisjunction();
    if (pos < tokens.length) {
      const t = tokens[pos];
      if (t.type === 'groupClose') throw new RegexSyntaxError("Unmatched ')'", t.start, t.end, 'unmatched-paren');
      throw new RegexSyntaxError('Unexpected token', t.start, t.end, 'unexpected-token');
    }
    if (first) throw new RegexSyntaxError(first.message, first.start, first.end, first.code);
    return { ok: true, ast, tokens, groupCount: captureCounter, groupNames: scan.names, hasNamedGroups: scan.hasNamed, flags };
  } catch (e) {
    if (e instanceof RegexSyntaxError) {
      return { ok: false, error: { message: e.message, start: e.start, end: e.end, code: e.code }, tokens, groupCount: scan.groupCount, groupNames: scan.names };
    }
    throw e;
  }
}

/** Does this node (or any descendant) satisfy the predicate? */
function walk(nodeRef, fn, parent) {
  if (!nodeRef) return;
  fn(nodeRef, parent);
  switch (nodeRef.type) {
    case 'Sequence': nodeRef.items.forEach((c) => walk(c, fn, nodeRef)); break;
    case 'Alternation': nodeRef.alternatives.forEach((c) => walk(c, fn, nodeRef)); break;
    case 'Group': walk(nodeRef.body, fn, nodeRef); break;
    case 'Quantified': walk(nodeRef.body, fn, nodeRef); break;
    case 'Class': nodeRef.items.forEach((c) => walk(c, fn, nodeRef)); break;
    case 'Range': walk(nodeRef.from, fn, nodeRef); walk(nodeRef.to, fn, nodeRef); break;
    default: break;
  }
}

/** Child nodes for tree views. */
function childrenOf(n) {
  switch (n.type) {
    case 'Sequence': return n.items;
    case 'Alternation': return n.alternatives;
    case 'Group': return n.body.type === 'Sequence' ? n.body.items : [n.body];
    case 'Quantified': return [n.body];
    case 'Class': return n.items;
    case 'Range': return [n.from, n.to];
    default: return [];
  }
}

module.exports = { RegexSyntaxError, prescan, tokenize, parse, walk, childrenOf };
