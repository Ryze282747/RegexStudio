'use strict';
/**
 * Regex explanation engine. Turns the AST from parser.js into readable,
 * position-aware explanation entries, and provides labels for tree views.
 */
const { parse, childrenOf } = require('./parser');

const NUM_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const num = (n) => (n >= 0 && n <= 10 ? NUM_WORDS[n] : String(n));
const times = (n) => (n === 1 ? 'once' : num(n) + ' times');

const CHAR_NAMES = {
  32: 'space', 45: 'hyphen', 95: 'underscore', 64: 'at sign', 44: 'comma', 58: 'colon', 59: 'semicolon',
  47: 'forward slash', 92: 'backslash', 35: 'hash sign', 33: 'exclamation mark', 39: 'apostrophe', 34: 'double quote',
  61: 'equals sign', 60: 'less-than sign', 62: 'greater-than sign', 38: 'ampersand', 37: 'percent sign', 126: 'tilde',
  96: 'backtick', 46: 'period', 43: 'plus sign', 42: 'asterisk', 63: 'question mark', 36: 'dollar sign', 94: 'caret',
  40: 'opening parenthesis', 41: 'closing parenthesis', 91: 'opening bracket', 93: 'closing bracket',
  123: 'opening brace', 125: 'closing brace', 124: 'vertical bar', 9: 'tab', 10: 'newline', 13: 'carriage return',
  11: 'vertical tab', 12: 'form feed', 0: 'null character', 8: 'backspace', 160: 'non-breaking space',
};

const PROPERTY_NAMES = {
  L: 'Letter', Lu: 'Uppercase letter', Ll: 'Lowercase letter', Lt: 'Titlecase letter', Lm: 'Modifier letter', Lo: 'Other letter',
  M: 'Mark', Mn: 'Nonspacing mark', N: 'Number', Nd: 'Decimal digit', Nl: 'Letter number', No: 'Other number',
  P: 'Punctuation', Pd: 'Dash punctuation', Ps: 'Open punctuation', Pe: 'Close punctuation', Po: 'Other punctuation',
  S: 'Symbol', Sm: 'Math symbol', Sc: 'Currency symbol', Sk: 'Modifier symbol', So: 'Other symbol',
  Z: 'Separator', Zs: 'Space separator', C: 'Other', Cc: 'Control character',
  Alphabetic: 'Alphabetic character', Emoji: 'Emoji', Emoji_Presentation: 'Emoji (default emoji presentation)',
  Uppercase: 'Uppercase character', Lowercase: 'Lowercase character', White_Space: 'White space', ASCII: 'ASCII character',
  Any: 'Any character', ASCII_Hex_Digit: 'Hexadecimal digit', Extended_Pictographic: 'Extended pictographic',
};

function charLabel(cp) {
  const s = String.fromCodePoint(cp);
  if (CHAR_NAMES[cp]) return CHAR_NAMES[cp];
  if (cp < 32 || (cp >= 127 && cp < 160)) return 'control character U+' + cp.toString(16).toUpperCase().padStart(4, '0');
  return '"' + s + '"';
}

function showChar(cp) {
  if (cp === 32) return '␠';
  if (cp === 9) return '\\t';
  if (cp === 10) return '\\n';
  if (cp === 13) return '\\r';
  if (cp < 32 || (cp >= 127 && cp < 160)) return 'U+' + cp.toString(16).toUpperCase().padStart(4, '0');
  return String.fromCodePoint(cp);
}

function quantifierText(n) {
  let base;
  if (n.form === '*') base = 'Matches zero or more times';
  else if (n.form === '+') base = 'Matches one or more times';
  else if (n.form === '?') base = 'Makes the preceding item optional (zero or one time)';
  else if (n.min === n.max) base = 'Requires exactly ' + times(n.min);
  else if (n.max === Infinity) base = 'Requires at least ' + times(n.min);
  else base = 'Requires between ' + num(n.min) + ' and ' + times(n.max);
  if (n.form === '*' || n.form === '+' || n.form === '?' || n.min !== n.max) {
    base += n.lazy ? ', as few times as possible (lazy)' : ', as many times as possible (greedy)';
  } else if (n.lazy) {
    base += ' (the lazy ? has no effect on an exact count)';
  }
  return base + '.';
}

const CLASS_ESC = {
  d: 'any digit (0–9)', D: 'any character that is not a digit', w: 'any word character (letter, digit or underscore)',
  W: 'any character that is not a word character', s: 'any whitespace character (space, tab, line break…)',
  S: 'any character that is not whitespace',
};

/** Describe one single-character-ish node (also used for class members). */
function describeAtom(n, flags) {
  const ci = flags.indexOf('i') >= 0;
  switch (n.type) {
    case 'Char': {
      const lbl = charLabel(n.cp);
      const letter = /\p{L}/u.test(String.fromCodePoint(n.cp));
      let t = 'Matches the literal ' + (lbl.startsWith('"') ? 'character ' + lbl : lbl + ' (' + showChar(n.cp) + ')') + '.';
      if (ci && letter) t = 'Matches the letter ' + lbl + ' in either case.';
      return { text: t, notes: n.legacyLiteral ? [{ level: 'ambiguous', text: 'Not a valid quantifier or class delimiter here, so JavaScript treats it as a plain character (legacy rule; the u flag would make this an error).' }] : [] };
    }
    case 'CharEscape': {
      const notes = [];
      let t;
      if (n.literalBackslash) { t = 'Matches a literal backslash (\\c without a letter is legacy syntax).'; notes.push({ level: 'ambiguous', text: '\\c must be followed by a letter; otherwise it is a literal backslash followed by "c".' }); }
      else if (n.legacyOctal) { t = 'Matches the character with octal code ' + n.raw.slice(1) + ' (' + charLabel(n.cp) + ').'; notes.push({ level: 'ambiguous', text: 'Legacy octal escape. It is not allowed with the u or v flag; prefer \\xHH or \\uHHHH.' }); }
      else if (n.name) t = 'Matches a ' + n.name + ' character.';
      else if (n.raw[1] === 'c') t = 'Matches control character Ctrl+' + n.raw[2].toUpperCase() + '.';
      else t = 'Matches the character U+' + n.cp.toString(16).toUpperCase().padStart(4, '0') + ' (' + charLabel(n.cp) + ').';
      return { text: t, notes };
    }
    case 'IdentityEscape': {
      const lbl = charLabel(n.cp);
      const special = '^$\\.*+?()[]{}|/-'.indexOf(String.fromCodePoint(n.cp)) >= 0;
      const notes = special ? [] : [{ level: 'ambiguous', text: 'Escaping an ordinary character is allowed only without the u flag; the backslash is redundant here.' }];
      return { text: 'Matches the literal ' + (lbl.startsWith('"') ? 'character ' + lbl : lbl + ' (' + showChar(n.cp) + ')') + (special ? ' (escaped special character).' : '.'), notes };
    }
    case 'ClassEscape':
      return { text: 'Matches ' + CLASS_ESC[n.kind] + '.', notes: [] };
    case 'Property': {
      const [k, val] = n.body.split('=');
      let label;
      if (val) label = (k === 'Script' || k === 'sc' ? 'script ' : k === 'Script_Extensions' || k === 'scx' ? 'script extension ' : k + ' = ') + val;
      else label = PROPERTY_NAMES[k] ? PROPERTY_NAMES[k] + ' (' + k + ')' : 'property ' + k;
      return { text: 'Matches any character ' + (n.negate ? 'without' : 'with') + ' the Unicode ' + label + '.', notes: [] };
    }
    case 'ClassStrings':
      return { text: 'Matches one of these strings: ' + n.body.split('|').map((s) => '"' + s + '"').join(', ') + '.', notes: [] };
    default: return { text: 'Matches ' + n.raw + '.', notes: [] };
  }
}

/** Short one-line label (visualizer node titles). */
function nodeLabel(n) {
  switch (n.type) {
    case 'Sequence': return 'Sequence';
    case 'Alternation': return 'Alternation (' + n.alternatives.length + ' options)';
    case 'Group': return groupTitle(n);
    case 'Quantified': return 'Repeat ' + quantShort(n);
    case 'Class': return (n.negate ? 'Not in set ' : 'Set ') + n.raw;
    case 'Range': return 'Range ' + n.raw;
    case 'Dot': return 'Any character (.)';
    case 'Anchor': return n.kind === 'start' ? 'Start anchor (^)' : 'End anchor ($)';
    case 'Boundary': return n.negate ? 'Not word boundary (\\B)' : 'Word boundary (\\b)';
    case 'Backref': return 'Backreference ' + n.raw;
    case 'NamedBackref': return 'Backreference ' + n.raw;
    default: return n.raw;
  }
}

function quantShort(n) {
  const base = n.form === '*' ? '0 or more' : n.form === '+' ? '1 or more' : n.form === '?' ? '0 or 1'
    : n.min === n.max ? 'exactly ' + n.min : n.max === Infinity ? n.min + ' or more' : n.min + ' to ' + n.max;
  return base + (n.lazy ? ' (lazy)' : '');
}

function groupTitle(n) {
  switch (n.kind) {
    case 'capture': return 'Capture group ' + n.index;
    case 'named': return 'Named group "' + n.name + '" (#' + n.index + ')';
    case 'noncapture': return 'Non-capturing group';
    case 'lookahead': return 'Positive lookahead';
    case 'neglookahead': return 'Negative lookahead';
    case 'lookbehind': return 'Positive lookbehind';
    case 'neglookbehind': return 'Negative lookbehind';
    case 'modifiers': return 'Modifier group (' + (n.on ? '+' + n.on : '') + (n.off ? '-' + n.off : '') + ')';
    default: return 'Group';
  }
}

function groupText(n) {
  switch (n.kind) {
    case 'capture': return 'Starts capture group ' + n.index + ': the text matched inside is remembered and available as $' + n.index + ' or \\' + n.index + '.';
    case 'named': return 'Starts the named capture group "' + n.name + '" (group ' + n.index + '). Available as $<' + n.name + '> or \\k<' + n.name + '>.';
    case 'noncapture': return 'Starts a non-capturing group: groups the contents without remembering the match.';
    case 'lookahead': return 'Positive lookahead: asserts that the following text matches the contents, without consuming it.';
    case 'neglookahead': return 'Negative lookahead: asserts that the following text does NOT match the contents.';
    case 'lookbehind': return 'Positive lookbehind: asserts that the preceding text matches the contents, without consuming it.';
    case 'neglookbehind': return 'Negative lookbehind: asserts that the preceding text does NOT match the contents.';
    case 'modifiers': return 'Applies flag changes (' + (n.on ? 'enable ' + n.on.split('').join(', ') : '') + (n.on && n.off ? '; ' : '') + (n.off ? 'disable ' + n.off.split('').join(', ') : '') + ') only inside this group (regex modifiers, newer JavaScript engines only).';
    default: return 'Group.';
  }
}

function classMemberText(m, flags) {
  if (m.type === 'Range') return m.from.raw + '–' + m.to.raw + ' — characters from ' + charLabelShort(m.from) + ' to ' + charLabelShort(m.to) + '.';
  if (m.type === 'Class') return 'Nested set ' + m.raw + (m.negate ? ' (negated)' : '') + '.';
  if (m.type === 'ClassOp') return m.op === '--' ? 'Set difference: remove what follows from what precedes.' : 'Set intersection: keep only characters present on both sides.';
  return describeAtom(m, flags).text;
}

function charLabelShort(n) {
  return n.cp != null ? '"' + showChar(n.cp) + '"' : n.raw;
}

/**
 * Build the flat explanation list.
 * Entry: {depth, start, end, token, text, kind, notes:[{level,text}], node}
 */
function buildEntries(ast, flags) {
  const out = [];
  const push = (n, depth, text, kind, notes, token, range) => {
    out.push({
      depth, node: n, kind,
      start: range ? range[0] : n.start, end: range ? range[1] : n.end,
      token: token != null ? token : n.raw, text, notes: notes || [],
    });
  };

  function visit(n, depth) {
    switch (n.type) {
      case 'Sequence': n.items.forEach((c) => visit(c, depth)); break;
      case 'Alternation':
        push(n, depth, 'Alternation: matches the first option that fits, trying them left to right (' + n.alternatives.length + ' options).', 'alternation', [], '|', [n.start, n.end]);
        n.alternatives.forEach((alt, i) => {
          push(alt, depth + 1, 'Option ' + (i + 1) + (alt.items.length ? ':' : ': empty — matches the empty string.'), 'alt-option', alt.items.length ? [] : [{ level: 'ambiguous', text: 'An empty alternative makes the whole pattern able to match nothing at all.' }], alt.items.length ? alt.raw : '(empty)', [alt.start, alt.end]);
          visit(alt, depth + 2);
        });
        break;
      case 'Group': {
        const notes = [];
        if (n.kind === 'modifiers') notes.push({ level: 'ambiguous', text: 'Regex modifiers are only supported by recent JavaScript engines.' });
        push(n, depth, groupText(n), 'group', notes, source(n).slice(0, n.openEnd - n.start), [n.start, n.openEnd]);
        visit(n.body, depth + 1);
        push(n, depth, 'Ends the group.', 'group-end', [], ')', [n.end - 1, n.end]);
        break;
      }
      case 'Quantified':
        visit(n.body, depth);
        push(n, depth, quantifierText(n), 'quantifier', quantNotes(n), n.quantRaw, [n.quantStart, n.quantEnd]);
        break;
      case 'Class': {
        const label = n.negate ? 'Negated character class: matches any ONE character that is NOT in this set.' : 'Character class: matches any ONE character from this set.';
        push(n, depth, n.nested ? (n.negate ? 'Nested negated set.' : 'Nested set.') : label, 'class', classNotes(n, flags), n.raw, [n.start, n.end]);
        n.items.forEach((m) => {
          if (m.type === 'Class') visit(m, depth + 1);
          else push(m, depth + 1, classMemberText(m, flags), m.type === 'Range' ? 'range' : 'class-member', m.type === 'Range' || m.type === 'ClassOp' ? [] : describeAtom(m, flags).notes);
        });
        break;
      }
      case 'Dot':
        push(n, depth, flags.indexOf('s') >= 0 ? 'Matches any single character, including line breaks (dotAll flag is on).' : 'Matches any single character except line breaks.', 'dot');
        break;
      case 'Anchor':
        push(n, depth, n.kind === 'start'
          ? (flags.indexOf('m') >= 0 ? 'Matches at the beginning of the input or of any line (multiline flag is on).' : 'Matches the beginning of the input.')
          : (flags.indexOf('m') >= 0 ? 'Matches at the end of the input or of any line (multiline flag is on).' : 'Matches the end of the input.'), 'anchor');
        break;
      case 'Boundary':
        push(n, depth, n.negate ? 'Matches a position that is NOT a word boundary.' : 'Matches a word boundary: a position between a word character and a non-word character (or the edge of the input).', 'boundary');
        break;
      case 'Backref':
        push(n, depth, 'Backreference: matches the same text that capture group ' + n.index + ' matched earlier.', 'backref');
        break;
      case 'NamedBackref':
        push(n, depth, 'Named backreference: matches the same text that the group "' + n.name + '" matched earlier.', 'backref');
        break;
      default: {
        const d = describeAtom(n, flags);
        push(n, depth, d.text, n.type === 'ClassEscape' || n.type === 'Property' ? 'class-escape' : 'literal', d.notes);
      }
    }
  }

  let src = '';
  function source(n) { return src.slice(n.start, n.end); }
  return function run(source0) { src = source0; visit(ast, 0); return out; };
}

function quantNotes(n) {
  const notes = [];
  if (n.max === Infinity && !n.lazy && (n.body.type === 'Dot' || (n.body.type === 'Class' && n.body.negate))) {
    if (n.body.type === 'Dot') notes.push({ level: 'hint', text: 'Greedy .* / .+ can swallow far more than you expect. Use a lazy quantifier or a negated class when matching up to a delimiter.' });
  }
  if (n.max < n.min) notes.push({ level: 'error', text: 'Minimum is greater than maximum.' });
  return notes;
}

function classNotes(n, flags) {
  const notes = [];
  n.items.forEach((m) => {
    if (m.type === 'Char' && m.cp === 124) notes.push({ level: 'hint', text: 'Inside [ ] the pipe | is just a character, not alternation. Remove it unless you want to match a literal |.' });
  });
  n.items.forEach((m) => {
    if (m.type === 'Range' && m.from.cp === 65 && m.to.cp === 122) notes.push({ level: 'hint', text: '[A-z] also includes the characters [ \\ ] ^ _ ` between Z and a. Use [A-Za-z] for letters only.' });
  });
  if (n.items.length === 0) notes.push({ level: 'ambiguous', text: n.negate ? '[^] matches any character including line breaks.' : '[] is an empty set and never matches anything.' });
  return notes;
}

/** Full explanation for a pattern. Never throws. */
function explain(pattern, flags) {
  flags = flags || '';
  const parsed = parse(pattern, flags);
  if (!parsed.ok) return { ok: false, error: parsed.error, original: pattern, parsed };
  const entries = pattern.length ? buildEntries(parsed.ast, flags)(pattern) : [];
  const summary = summarize(parsed, flags);
  return { ok: true, original: pattern, entries, summary, ast: parsed.ast, parsed };
}

function summarize(parsed, flags) {
  const bits = [];
  bits.push(parsed.groupCount + ' capture group' + (parsed.groupCount === 1 ? '' : 's'));
  const names = parsed.groupNames.filter(Boolean);
  if (names.length) bits.push('named: ' + names.join(', '));
  const fl = flags ? flags.split('').join(', ') : 'none';
  bits.push('flags: ' + fl);
  return bits.join(' · ');
}

/** Describe a single node on its own (visualizer detail panel). */
function describeNode(n, flags, source) {
  flags = flags || '';
  const title = nodeLabel(n);
  if (n.type === 'Sequence') {
    return { title, text: n.items.length ? 'Matches these ' + n.items.length + ' item' + (n.items.length === 1 ? '' : 's') + ' one after another.' : 'An empty sequence: matches the empty string.', notes: [] };
  }
  const entries = buildEntries(n, flags)(source);
  let e = entries.find((x) => x.node === n && x.kind === 'quantifier') || entries.find((x) => x.node === n && x.kind !== 'group-end') || entries[0];
  if (!e) return { title, text: n.raw, notes: [] };
  let text = e.text;
  if (n.type === 'Quantified') text += ' It repeats: ' + nodeLabel(n.body) + '.';
  return { title, text, notes: e.notes };
}

module.exports = { explain, nodeLabel, describeAtom, quantifierText, describeNode, childrenOf, groupTitle, quantShort, charLabel };
