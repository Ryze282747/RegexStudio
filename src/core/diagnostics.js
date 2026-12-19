'use strict';
/**
 * Diagnostics: separates REAL syntax errors (reported by the parser and the
 * native engine) from HEURISTIC suggestions (best-effort hints that may be
 * wrong). Every item carries `kind: 'syntax' | 'heuristic'` so the UI can
 * label them honestly.
 */
const { parse, walk } = require('./parser');
const { validate, parseFlags, describeFlagIssues } = require('./engine');

const TIPS = {
  'nothing-to-repeat': 'A quantifier (* + ? {n}) needs something to repeat. Put a character, group or class before it, or escape it (\\* \\+ \\?) to match the symbol itself.',
  'double-quantifier': 'Two quantifiers in a row are not allowed. To make a quantifier lazy, add a single ? after it (e.g. .*?). To repeat a group repeatedly, wrap it: (?:a+)*',
  'unterminated-group': 'Add the matching ) or escape the opening parenthesis as \\( to match a literal one.',
  'unmatched-paren': 'There is a ) without a matching (. Remove it, or escape it as \\) to match a literal parenthesis.',
  'unterminated-class': 'Add the closing ] or escape the opening bracket as \\[ to match a literal one.',
  'range-order': 'The start of a range must come before its end, for example [a-z] instead of [z-a].',
  'invalid-escape': 'This escape is not valid in the current mode. Remove the backslash, or switch the u/v flag off if you rely on legacy escapes.',
  'invalid-reference': 'A backreference must point to an existing group. Check the group number or name.',
  'invalid-property': 'Unicode property escapes need the u or v flag and a valid name such as \\p{L} or \\p{Script=Greek}.',
  'incomplete-quantifier': 'A { that does not form a quantifier must be escaped as \\{ when the u or v flag is on.',
  'lone-bracket': 'With the u or v flag a stray ] or } must be escaped as \\] or \\}.',
  'quantifier-order': 'In {min,max} the first number must not be greater than the second.',
  'invalid-group': 'Group syntax after (? must be one of :  =  !  <=  <!  <name>. To match a literal "(?", escape it as \\(\\?.',
  'invalid-class-range': 'Shorthands like \\d or \\w cannot be the start or end of a range. Put the hyphen first or last, or escape it as \\-.',
  'invalid-group-name': 'Group names must start with a letter, _ or $ and contain only letters, digits, _ or $.',
  'trailing-backslash': 'The pattern ends with a lone backslash. Escape it as \\\\ or complete the escape sequence.',
};

function nullable(n) {
  switch (n.type) {
    case 'Sequence': return n.items.every(nullable);
    case 'Alternation': return n.alternatives.some(nullable);
    case 'Group': return n.kind === 'lookahead' || n.kind === 'neglookahead' || n.kind === 'lookbehind' || n.kind === 'neglookbehind' ? true : nullable(n.body);
    case 'Quantified': return n.min === 0 || nullable(n.body);
    case 'Anchor': case 'Boundary': return true;
    case 'Backref': case 'NamedBackref': return true;
    case 'ClassStrings': return false;
    default: return false;
  }
}

function hasRepeat(n) {
  let found = null;
  walk(n, (x) => { if (!found && x.type === 'Quantified' && (x.max === Infinity || x.max > 1)) found = x; });
  return found;
}

function atomOverlap(a, b) {
  if (!a || !b) return false;
  if (a.type === 'Quantified') a = a.body;
  if (b.type === 'Quantified') b = b.body;
  if (a.raw === b.raw) return true;
  if (a.type === 'Dot' || b.type === 'Dot') return true;
  const cls = (x) => (x.type === 'ClassEscape' ? x.kind.toLowerCase() : null);
  const ca = cls(a);
  const cb = cls(b);
  if (ca && cb) return ca === cb || (ca === 'w' && cb === 'd') || (ca === 'd' && cb === 'w');
  return false;
}

function analyzeRisk(ast) {
  const reasons = [];
  let level = 'none';
  const raise = (l) => { const order = ['none', 'low', 'high']; if (order.indexOf(l) > order.indexOf(level)) level = l; };

  walk(ast, (n) => {
    if (n.type === 'Quantified' && (n.max === Infinity || n.max > 20)) {
      const inner = hasRepeat(n.body);
      if (inner) {
        const body = n.body;
        const items = body.type === 'Group' && body.body.type === 'Sequence' ? body.body.items : body.type === 'Group' ? [body.body] : [body];
        const splittable = items.length > 0 && items.every((it) => it.type === 'Quantified' || nullable(it) || it.type === 'Group');
        if (splittable && inner.max === Infinity) {
          raise('high');
          reasons.push({ code: 'nested-quantifier', start: n.start, end: n.end, message: 'Nested unbounded quantifiers like (a+)+ can cause catastrophic backtracking: the number of ways to split the text grows exponentially when the match fails.' });
        } else if (inner.max === Infinity) {
          raise('low');
          reasons.push({ code: 'nested-quantifier-delimited', start: n.start, end: n.end, message: 'A repeated group contains its own repetition. It is usually safe when a fixed separator sits between the repeats, but test it with long non-matching input.' });
        }
      }
      // Alternation with overlapping options inside an unbounded repeat.
      if (n.max === Infinity) {
        walk(n.body, (m) => {
          if (m.type === 'Alternation') {
            const firsts = m.alternatives.map((alt) => (alt.items[0] ? (alt.items[0].type === 'Quantified' ? alt.items[0].body.raw : alt.items[0].raw) : ''));
            const raws = m.alternatives.map((a) => a.raw);
            const dup = firsts.some((f, i) => f && firsts.indexOf(f) !== i);
            const prefix = raws.some((r, i) => raws.some((o, j) => i !== j && r && o.startsWith(r) && /^[\w\s]*$/.test(r)));
            if (dup || prefix) {
              raise('high');
              reasons.push({ code: 'overlapping-alternation', start: m.start, end: m.end, message: 'Alternatives inside a repeated group start with the same text (e.g. (a|ab)*). When the overall match fails the engine retries every combination, which can be exponentially slow.' });
            }
          }
        });
      }
      if (n.max !== Infinity && n.max > 1000) {
        raise('low');
        reasons.push({ code: 'huge-quantifier', start: n.start, end: n.end, message: 'A very large repetition count can make matching slow.' });
      }
    }
    if (n.type === 'Sequence') {
      for (let i = 0; i + 1 < n.items.length; i++) {
        const a = n.items[i];
        const b = n.items[i + 1];
        if (a.type === 'Quantified' && b.type === 'Quantified' && a.max === Infinity && b.max === Infinity && atomOverlap(a, b)) {
          raise('low');
          reasons.push({ code: 'adjacent-quantifiers', start: a.start, end: b.end, message: 'Two adjacent unbounded quantifiers that can match the same characters (like .*.* or \\d+\\d+) make failures polynomially slower on long input.' });
        }
      }
    }
  });
  return { level, reasons };
}

function heuristics(parsed, flags, pattern) {
  const out = [];
  const add = (severity, code, message, start, end) => out.push({ severity, kind: 'heuristic', code, message, start, end });
  const ast = parsed.ast;
  const multiline = flags.indexOf('m') >= 0;
  const uni = flags.indexOf('u') >= 0 || flags.indexOf('v') >= 0;

  // \p{..} without the u flag is NOT a property escape.
  if (!uni) {
    parsed.tokens.forEach((t, i) => {
      if (t.type === 'identityEscape' && (t.cp === 112 || t.cp === 80) && pattern[t.end] === '{') {
        add('warning', 'property-without-u', '\\' + String.fromCharCode(t.cp) + '{…} only works with the u or v flag. Without it, JavaScript treats it as the literal letter "' + String.fromCharCode(t.cp) + '" followed by "{…}".', t.start, t.end);
      }
    });
  }

  walk(ast, (n, parent) => {
    if (n.type === 'Sequence') {
      n.items.forEach((it, i) => {
        // ^ or $ in the middle of a pattern.
        if (it.type === 'Anchor' && !multiline) {
          const before = n.items.slice(0, i);
          const after = n.items.slice(i + 1);
          if (it.kind === 'start' && before.some((b) => !nullable(b))) {
            add('warning', 'anchor-middle', '^ appears after text that must be matched first, so it can only match at the very start of the input. Without the m flag this part can never succeed.', it.start, it.end);
          }
          if (it.kind === 'end' && after.some((b) => !nullable(b))) {
            add('warning', 'anchor-middle', '$ appears before more text that must match, so it can only match at the very end of the input. Without the m flag this part can never succeed.', it.start, it.end);
          }
        }
        // Greedy .* or .+ followed by more pattern.
        if (it.type === 'Quantified' && it.max === Infinity && !it.lazy && it.body.type === 'Dot' && i < n.items.length - 1) {
          add('info', 'greedy-dot', 'Greedy ' + it.raw + ' matches as much as possible and then backtracks. If you want "up to the next delimiter", try the lazy form ' + it.raw.replace(/([*+])$/, '$1?') + ' or a negated class like [^"]*.', it.start, it.end);
        }
        // Unescaped dot that probably meant a literal period.
        if (it.type === 'Dot') {
          const prev = n.items[i - 1];
          const next = n.items[i + 1];
          const nextWord = n.items.slice(i + 1, i + 3).filter((x) => x.type === 'Char' && /[A-Za-z]/.test(String.fromCodePoint(x.cp))).length === 2;
          const prevWordish = prev && ((prev.type === 'Char' && /\w/.test(String.fromCodePoint(prev.cp))) || (prev.type === 'Quantified' && (prev.body.type === 'Class' || prev.body.type === 'ClassEscape')));
          const digitsAround = prev && next && prev.type === 'Quantified' && prev.body.type === 'ClassEscape' && prev.body.kind === 'd' && ((next.type === 'Quantified' && next.body.type === 'ClassEscape' && next.body.kind === 'd') || (next.type === 'ClassEscape' && next.kind === 'd'));
          if (digitsAround || (prevWordish && nextWord)) {
            add('info', 'unescaped-dot', 'An unescaped . matches ANY character. If you meant a literal period, write \\.', it.start, it.end);
          }
        }
        if (it.type === 'Group' && it.body.type === 'Sequence' && it.body.items.length === 0 && (it.kind === 'capture' || it.kind === 'named' || it.kind === 'noncapture')) {
          add('warning', 'empty-group', 'This group is empty, so it always matches the empty string.', it.start, it.end);
        }
      });
    }
    if (n.type === 'Alternation') {
      n.alternatives.forEach((alt) => {
        if (alt.items.length === 0) add('warning', 'empty-alternative', 'An empty alternative (as in a||b, |a or a|) matches the empty string, so the whole alternation can match nothing.', Math.max(alt.start - 1, n.start), Math.min(alt.end + 1, n.end));
      });
    }
    if (n.type === 'Class') {
      const pipes = n.items.filter((m) => m.type === 'Char' && m.cp === 124);
      if (pipes.length && n.items.length > 2 && !n.nested) {
        add('info', 'class-pipe', 'Inside [ ] the pipe | is a literal character, not an "or". [a|b] matches a, | or b. Use (a|b) or [ab] instead.', pipes[0].start, pipes[0].end);
      }
      n.items.forEach((m) => {
        if (m.type === 'Range' && m.from.cp === 65 && m.to.cp === 122) add('info', 'range-A-z', '[A-z] also matches [ \\ ] ^ _ ` which sit between Z and a in ASCII. Use [A-Za-z] for letters only.', m.start, m.end);
      });
      n.items.forEach((m, i) => {
        if (m.type === 'Char' && m.dash && i > 0 && i < n.items.length - 1 && (n.items[i - 1].type === 'ClassEscape' || n.items[i - 1].type === 'Property')) {
          add('info', 'ambiguous-dash', 'This hyphen follows a shorthand like \\w, so it is read as a literal hyphen (and is an error with the u flag). Put it at the start or end of the class, or escape it as \\-, to make that clear.', m.start, m.end);
        }
      });
    }
    if (n.type === 'Quantified' && n.body.type === 'Quantified') { /* cannot happen: parser rejects */ }
  });

  if (nullable(ast) && pattern.length) {
    add('info', 'matches-empty', 'This pattern can match the empty string, so with the g flag you may see zero-length matches at many positions.', 0, pattern.length);
  }
  return out;
}

function enrichSyntax(error) {
  return Object.assign({ severity: 'error', kind: 'syntax', tip: TIPS[error.code] || '' }, error);
}

/** Full analysis; never throws. */
function analyze(pattern, flags) {
  pattern = String(pattern == null ? '' : pattern);
  const flagInfo = parseFlags(flags);
  const result = { pattern, flags: flagInfo.flags, flagIssues: describeFlagIssues(flagInfo), syntax: [], heuristics: [], risk: { level: 'none', reasons: [] }, parsed: null, canMatchEmpty: false, ok: true };

  const flagsForParse = flagInfo.flags;
  const parsed = parse(pattern, flagsForParse);
  result.parsed = parsed;
  const native = validate(pattern, flagInfo.flags);

  if (!parsed.ok) {
    result.ok = false;
    result.syntax.push(enrichSyntax({ message: parsed.error.message, start: parsed.error.start, end: parsed.error.end, code: parsed.error.code, source: 'parser' }));
    if (native.ok) {
      result.syntax[0].severity = 'warning';
      result.syntax[0].message += ' (the JavaScript engine in this app accepts it, so the explainer may be stricter than the engine)';
    }
  } else if (!native.ok && native.error.source === 'engine') {
    result.ok = false;
    result.syntax.push(enrichSyntax({
      message: native.error.message + ' (reported by the JavaScript engine; the exact position is not available)',
      start: 0, end: pattern.length, code: 'engine', source: 'engine',
    }));
  }
  if (flagInfo.ok === false) {
    result.ok = false;
    result.flagIssues.forEach((m) => result.syntax.push(enrichSyntax({ message: m, start: 0, end: 0, code: 'flags', source: 'flags' })));
  }

  if (parsed.ok) {
    result.heuristics = heuristics(parsed, flagInfo.flags, pattern);
    result.canMatchEmpty = nullable(parsed.ast);
    result.risk = analyzeRisk(parsed.ast);
    result.risk.reasons.forEach((r) => result.heuristics.push({ severity: 'warning', kind: 'heuristic', code: r.code, message: r.message, start: r.start, end: r.end }));
  }
  result.groupCount = parsed.groupCount;
  result.hasNamedGroups = !!parsed.hasNamedGroups;
  return result;
}

/**
 * Build prefix probes for failure analysis. For each top-level alternative
 * returns probes whose source is the pattern truncated after item k.
 * The UI runs them and reports the longest prefix that still matches.
 */
function buildProbes(parsed, pattern) {
  if (!parsed || !parsed.ok) return [];
  const ast = parsed.ast;
  const seqs = ast.type === 'Alternation' ? ast.alternatives : [ast];
  const probes = [];
  seqs.forEach((seq, si) => {
    const items = seq.items;
    for (let k = 1; k <= items.length; k++) {
      const upto = items.slice(0, k);
      probes.push({
        alt: si, count: k, total: items.length,
        source: pattern.slice(items[0].start, upto[k - 1].end),
        last: items[k - 1], lastRaw: items[k - 1].raw,
      });
    }
  });
  return probes;
}

module.exports = { analyze, analyzeRisk, buildProbes, nullable, TIPS };
