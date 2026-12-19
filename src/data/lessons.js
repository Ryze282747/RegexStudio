'use strict';
/**
 * Interactive regex course. Each lesson has explanatory blocks, an editable
 * demo (the "Try it" box) and a graded challenge. test/lessons.test.js checks
 * that every `solution` really passes its own cases.
 *
 * Block types: p | code | tip | warn | list | table
 * Case fields: input, match (default true), expectText, groups {name: value}
 */

const TRACKS = [
  { id: 'foundations', name: 'Foundations', blurb: 'Literals, wildcards, classes and shorthands' },
  { id: 'core', name: 'Core skills', blurb: 'Quantifiers, anchors, groups and alternation' },
  { id: 'advanced', name: 'Going deeper', blurb: 'Laziness, lookarounds, flags, Unicode and safety' },
  { id: 'project', name: 'Put it together', blurb: 'Build a real-world pattern' },
];

const LESSONS = [
  {
    id: 'l-literals', track: 'foundations', title: 'Your first pattern', minutes: 3, icon: 'search',
    summary: 'A regular expression is a pattern that describes text. Letters simply match themselves.',
    body: [
      { t: 'p', v: 'A regular expression (regex) describes a set of strings. The simplest regex is plain text: the pattern cat finds the letters c, a, t, in that order, anywhere in the text.' },
      { t: 'code', v: 'cat' },
      { t: 'p', v: 'Regexes search; they do not need to match the whole text. In "a cat sat" the pattern cat matches once, in the middle.' },
      { t: 'tip', v: 'Matching is case-sensitive by default. "Cat" would not match until you turn on the i flag (lesson 12).' },
    ],
    demo: { pattern: 'cat', flags: 'g', text: 'The cat sat on a concatenation of cat facts.', caption: 'Notice that "concatenation" matches too: cat is found inside a longer word.' },
    challenge: {
      prompt: 'Write a pattern that finds the text "cat".',
      hint: 'Just type the three letters.', flags: '',
      cases: [{ input: 'cat', match: true }, { input: 'a cat sat', match: true }, { input: 'dog', match: false }, { input: 'CAT', match: false }],
      solution: 'cat',
    },
  },
  {
    id: 'l-dot', track: 'foundations', title: 'The dot and escaping', minutes: 4, icon: 'dot',
    summary: 'The dot matches any character. A backslash turns special characters into plain ones.',
    body: [
      { t: 'p', v: 'Some characters have special meaning. The first one you meet is the dot: it matches any single character except a line break.' },
      { t: 'code', v: 'c.t   matches   cat, cot, c7t, c-t …' },
      { t: 'p', v: 'To match a real period, put a backslash in front of it. The same trick works for every special character: \\. \\* \\+ \\? \\( \\) \\[ \\] \\{ \\} \\| \\^ \\$ \\\\' },
      { t: 'warn', v: 'A very common bug: writing 3.14 and expecting only the number. It also matches "3x14". Write 3\\.14 instead.' },
      { t: 'list', v: ['. any character', '\\. a literal period', '\\\\ a literal backslash'] },
    ],
    demo: { pattern: '3.14', flags: 'g', text: 'pi is 3.14, not 3x14 or 3-14.', caption: 'The unescaped dot matches x and - as well. Change it to 3\\.14 and watch two matches disappear.' },
    challenge: {
      prompt: 'Match "3.14" but NOT "3x14".', hint: 'Escape the dot.', flags: '',
      cases: [{ input: 'pi is 3.14', match: true }, { input: '3x14', match: false }, { input: '3.14', match: true }, { input: '3-14', match: false }],
      solution: '3\\.14',
    },
  },
  {
    id: 'l-classes', track: 'foundations', title: 'Character classes', minutes: 5, icon: 'brackets',
    summary: 'Square brackets match one character from a set. Ranges and ^ make them powerful.',
    body: [
      { t: 'p', v: 'A character class matches exactly ONE character out of the ones you list.' },
      { t: 'code', v: '[abc]     a, b or c\n[a-z]     any lowercase letter\n[A-Za-z0-9]  letters and digits\n[^0-9]    anything that is NOT a digit' },
      { t: 'p', v: 'Inside brackets most special characters lose their meaning, so [.] is just a period. The exceptions are ^ at the start, - between characters, ] and \\ .' },
      { t: 'tip', v: 'Put a hyphen first or last ([-a-z] or [a-z-]) when you want a literal hyphen.' },
      { t: 'warn', v: '[a|b] does not mean "a or b". It matches a, | or b. Use (a|b) or [ab].' },
    ],
    demo: { pattern: '[bcr]at', flags: 'g', text: 'bat cat rat hat mat that', caption: 'Only the three listed first letters match. Try [^bcr]at for the opposite.' },
    challenge: {
      prompt: 'Match "bat", "cat" or "rat" but not "hat" or a bare "at".', hint: 'One character class before "at".', flags: '',
      cases: [{ input: 'bat', match: true }, { input: 'cat', match: true }, { input: 'rat', match: true }, { input: 'hat', match: false }, { input: 'at', match: false }],
      solution: '[bcr]at',
    },
  },
  {
    id: 'l-shorthand', track: 'foundations', title: 'Shorthand classes', minutes: 4, icon: 'hash',
    summary: '\\d, \\w and \\s are shortcuts for the most common classes.',
    body: [
      { t: 'table', head: ['Shorthand', 'Meaning', 'Equivalent'], rows: [['\\d', 'a digit', '[0-9]'], ['\\w', 'a word character', '[A-Za-z0-9_]'], ['\\s', 'whitespace (space, tab, newline…)', '[ \\t\\r\\n\\f\\v…]'], ['\\D \\W \\S', 'the opposite of each', '[^0-9] …']] },
      { t: 'p', v: 'Combine them freely: \\d\\d:\\d\\d looks like a clock time.' },
      { t: 'tip', v: '\\w is ASCII-only. For letters in every language use \\p{L} with the u flag (lesson 14).' },
    ],
    demo: { pattern: '\\d\\d:\\d\\d', flags: 'g', text: 'Meet at 08:15 or 17:45, not 9:30.', caption: '"9:30" has a single-digit hour, so it does not match yet. Quantifiers fix that next.' },
    challenge: {
      prompt: 'Match a time written with exactly two digits on each side of a colon, like 12:45.', hint: 'Use \\d four times with a colon between.', flags: '',
      cases: [{ input: '12:45', match: true }, { input: 'at 08:15 pm', match: true }, { input: '9:30', match: false }, { input: 'ab:cd', match: false }],
      solution: '\\d\\d:\\d\\d',
    },
  },
  {
    id: 'l-quantifiers', track: 'core', title: 'Quantifiers', minutes: 5, icon: 'repeat',
    summary: 'Say how many times something repeats: ? * + and {n,m}.',
    body: [
      { t: 'table', head: ['Quantifier', 'Meaning'], rows: [['?', 'zero or one (optional)'], ['*', 'zero or more'], ['+', 'one or more'], ['{3}', 'exactly 3'], ['{2,}', '2 or more'], ['{2,4}', 'between 2 and 4']] },
      { t: 'p', v: 'A quantifier applies to the single item just before it: ab+ means "a, then one or more b", not "one or more ab".' },
      { t: 'code', v: 'colou?r   → color, colour\n\\d{3}-\\d{4} → 555-1234' },
    ],
    demo: { pattern: 'colou?r', flags: 'g', text: 'color, colour, colr, colouur', caption: 'The u is optional. Replace u? with u* to accept colouur as well.' },
    challenge: {
      prompt: 'Match "color" and "colour" but not "colr" or "colouur".', hint: 'Make one letter optional.', flags: '',
      cases: [{ input: 'color', match: true }, { input: 'colour', match: true }, { input: 'colr', match: false }, { input: 'colouur', match: false }],
      solution: 'colou?r',
    },
  },
  {
    id: 'l-anchors', track: 'core', title: 'Anchors and boundaries', minutes: 5, icon: 'anchor',
    summary: '^ and $ pin a match to the start or end. \\b marks word edges.',
    body: [
      { t: 'p', v: '^ matches the start of the text and $ matches the end. Together they require the pattern to match the WHOLE string, which is how validation patterns work.' },
      { t: 'code', v: '^\\d{3}$      exactly three digits and nothing else\n\\bcat\\b       the word "cat", not "concat"' },
      { t: 'p', v: '\\b is a word boundary: the invisible spot between a word character and a non-word character.' },
      { t: 'tip', v: 'With the m (multiline) flag, ^ and $ match at every line instead of the whole text.' },
    ],
    demo: { pattern: '^\\d{3}$', flags: '', text: '123', caption: 'Try 1234 or abc123 in the test box. The anchors make the match fail.' },
    challenge: {
      prompt: 'Match strings that consist of exactly three digits.', hint: 'Anchor both ends.', flags: '',
      cases: [{ input: '123', match: true }, { input: '12', match: false }, { input: '1234', match: false }, { input: 'a123', match: false }],
      solution: '^\\d{3}$',
    },
  },
  {
    id: 'l-groups', track: 'core', title: 'Groups and capturing', minutes: 5, icon: 'group',
    summary: 'Parentheses group items so a quantifier can repeat them and remember what they matched.',
    body: [
      { t: 'p', v: 'Parentheses do two jobs: they group several items into one, and they capture the matched text so you can read it later ($1, $2 … in a replacement).' },
      { t: 'code', v: '(ha)+        ha, haha, hahaha\n(?:ha)+      same, but without remembering the text\n(\\d{4})-(\\d{2})   captures year and month' },
      { t: 'tip', v: 'Use (?:…) when you only need grouping. It is faster and keeps your group numbers tidy.' },
    ],
    demo: { pattern: '(\\d{4})-(\\d{2})-(\\d{2})', flags: 'g', text: 'Released 2024-05-17, patched 2024-06-02.', caption: 'Open the Matches tab to see group 1 (year), 2 (month) and 3 (day) for each match.' },
    challenge: {
      prompt: 'Match strings that are "ha" repeated two or more times and nothing else (haha, hahaha…).', hint: 'Group "ha", repeat it, and anchor the whole thing.', flags: '',
      cases: [{ input: 'haha', match: true }, { input: 'hahaha', match: true }, { input: 'ha', match: false }, { input: 'hahah', match: false }],
      solution: '^(ha){2,}$',
    },
  },
  {
    id: 'l-alternation', track: 'core', title: 'Alternation', minutes: 4, icon: 'branch',
    summary: 'The pipe | means "or". Wrap alternatives in a group to limit their reach.',
    body: [
      { t: 'p', v: 'The pipe tries the left side first and then the right. Without a group it splits the WHOLE pattern: ^cat|dog$ means "starts with cat" OR "ends with dog".' },
      { t: 'code', v: '^(cat|dog|bird)s?$   cat, dogs, bird …' },
      { t: 'warn', v: 'Order matters: in (a|ab) the engine takes "a" first. Put longer alternatives first when they share a start.' },
    ],
    demo: { pattern: '^(cat|dog|bird)s?$', flags: 'gm', text: 'cats\ndog\nbirds\nfish\ncatdog', caption: 'Each line is tested on its own because of the m flag.' },
    challenge: {
      prompt: 'Match exactly "cat", "dog" or "bird", each optionally followed by an "s".', hint: 'A group with alternation, then s?, anchored.', flags: '',
      cases: [{ input: 'cats', match: true }, { input: 'dog', match: true }, { input: 'birds', match: true }, { input: 'fish', match: false }, { input: 'catdog', match: false }],
      solution: '^(cat|dog|bird)s?$',
    },
  },
  {
    id: 'l-lazy', track: 'advanced', title: 'Greedy vs lazy', minutes: 5, icon: 'scale',
    summary: 'Quantifiers grab as much as they can. Add ? to make them take as little as possible.',
    body: [
      { t: 'p', v: 'By default quantifiers are greedy: they match as much text as possible, then give back if needed. Adding a ? after the quantifier makes it lazy.' },
      { t: 'code', v: '<.+>    on "<b>bold</b>" matches everything\n<.+?>   matches just "<b>"\n<[^>]+> also "<b>" and usually clearer' },
      { t: 'tip', v: 'A negated class like [^>]+ is often better than a lazy dot: it cannot run past the delimiter and it is faster.' },
    ],
    demo: { pattern: '<.+>', flags: 'g', text: '<b>bold</b> and <i>italic</i>', caption: 'One giant match. Change it to <.+?> and you get four tags.' },
    challenge: {
      prompt: 'Write a pattern whose FIRST match in "<b>bold</b>" is just the opening tag "<b>".', hint: 'Make it lazy, or exclude ">" from the middle.', flags: '',
      cases: [{ input: '<b>bold</b>', expectText: '<b>' }, { input: '<i>x</i><u>y</u>', expectText: '<i>' }, { input: 'no tags here', match: false }],
      solution: '<.+?>',
    },
  },
  {
    id: 'l-backrefs', track: 'advanced', title: 'Backreferences', minutes: 4, icon: 'link',
    summary: '\\1 matches the same text that group 1 matched. Great for repeated characters and words.',
    body: [
      { t: 'p', v: 'A backreference repeats what a capture group already matched. (\\w)\\1 means "a word character followed by the very same character".' },
      { t: 'code', v: '(\\w)\\1        doubled letter: oo in "book"\n\\b(\\w+) \\1\\b  repeated word: "the the"\n(?<q>["\'])…\\k<q>  matching quotes, by name' },
    ],
    demo: { pattern: '\\b(\\w+)\\s+\\1\\b', flags: 'gi', text: 'This is is a test of the the system.', caption: 'Finds accidental repeated words. Use $1 in the Replace tool to remove the repeat.' },
    challenge: {
      prompt: 'Match any text that contains a doubled letter ("book", "aabb") but not "cat" or "abc".', hint: 'Capture one character, then refer back to it.', flags: '',
      cases: [{ input: 'book', match: true }, { input: 'aabb', match: true }, { input: 'cat', match: false }, { input: 'abc', match: false }],
      solution: '(\\w)\\1',
    },
  },
  {
    id: 'l-lookaround', track: 'advanced', title: 'Lookahead and lookbehind', minutes: 6, icon: 'eye',
    summary: 'Assertions check the surroundings without including them in the match.',
    body: [
      { t: 'table', head: ['Syntax', 'Meaning'], rows: [['(?=…)', 'followed by …'], ['(?!…)', 'NOT followed by …'], ['(?<=…)', 'preceded by …'], ['(?<!…)', 'NOT preceded by …']] },
      { t: 'code', v: '\\d+(?= dollars)   digits followed by " dollars" (the text is not part of the match)\n(?<=\\$)\\d+       digits preceded by "$"' },
      { t: 'tip', v: 'Lookarounds are zero-width: they test a position, they do not consume text. That is why they can be stacked, as in password rules.' },
    ],
    demo: { pattern: '\\d+(?= dollars)', flags: 'g', text: 'It costs 5 dollars, not 7 euros, maybe 120 dollars.', caption: 'Only the numbers are highlighted, not the word "dollars".' },
    challenge: {
      prompt: 'Match the number in "5 dollars" but leave " dollars" out of the match. "7 euros" must not match.', hint: 'Digits followed by a positive lookahead.', flags: '',
      cases: [{ input: '5 dollars', expectText: '5' }, { input: 'price 120 dollars', expectText: '120' }, { input: '7 euros', match: false }],
      solution: '\\d+(?= dollars)',
    },
  },
  {
    id: 'l-flags', track: 'advanced', title: 'Flags', minutes: 4, icon: 'flag',
    summary: 'Flags change how a whole pattern behaves: i, g, m, s, u, y, d, v.',
    body: [
      { t: 'table', head: ['Flag', 'Effect'], rows: [['g', 'find all matches, not just the first'], ['i', 'ignore upper/lower case'], ['m', '^ and $ match at each line'], ['s', 'dot also matches newlines'], ['u', 'full Unicode support'], ['y', 'sticky: match only at lastIndex'], ['d', 'record group indices'], ['v', 'extended Unicode sets (not with u)']] },
      { t: 'p', v: 'In the tester, tap a flag chip to toggle it. In a regex literal you write them after the closing slash: /hello/gi.' },
    ],
    demo: { pattern: 'hello', flags: 'g', text: 'Hello HELLO hello', caption: 'Only one match. Turn on the i flag to find all three.' },
    challenge: {
      prompt: 'Match "hello" in any capitalisation. Set the right flag in the flag box.', hint: 'Which flag ignores case?', flags: '',
      cases: [{ input: 'HELLO', match: true }, { input: 'Hello world', match: true }, { input: 'hey', match: false }],
      solution: 'hello', solutionFlags: 'i',
    },
  },
  {
    id: 'l-named', track: 'advanced', title: 'Named groups', minutes: 4, icon: 'tag',
    summary: '(?<name>…) captures text under a readable name.',
    body: [
      { t: 'p', v: 'Named groups make patterns self-documenting and let you use $<name> in replacements.' },
      { t: 'code', v: '(?<year>\\d{4})-(?<month>\\d{2})-(?<day>\\d{2})\nreplace with:  $<day>/$<month>/$<year>' },
    ],
    demo: { pattern: '(?<year>\\d{4})-(?<month>\\d{2})-(?<day>\\d{2})', flags: 'g', text: '2024-05-17', caption: 'Check the Matches tab: each group is listed by name.' },
    challenge: {
      prompt: 'Capture the year of an ISO date (like 2024-05-17) in a group named "year".', hint: '(?<year>…) around four digits.', flags: '',
      cases: [{ input: '2024-05-17', groups: { year: '2024' } }, { input: 'on 1999-12-31', groups: { year: '1999' } }, { input: 'May 17', match: false }],
      solution: '(?<year>\\d{4})-\\d{2}-\\d{2}',
    },
  },
  {
    id: 'l-unicode', track: 'advanced', title: 'Unicode and emoji', minutes: 4, icon: 'globe',
    summary: 'The u flag unlocks \\p{…} properties and treats emoji as single characters.',
    body: [
      { t: 'p', v: 'Without the u flag JavaScript works on 16-bit code units, so an emoji looks like two characters and \\w ignores accents. With u you get Unicode property escapes.' },
      { t: 'code', v: '\\p{L}       any letter in any language\n\\p{Lu}      uppercase letters\n\\p{Script=Greek}\n\\p{Emoji}' },
      { t: 'warn', v: '\\p{L} without the u flag is NOT a property escape: it silently means the letter "p" followed by "{L}".' },
    ],
    demo: { pattern: '\\p{L}+', flags: 'gu', text: 'naïve café 日本語 αβγ 123', caption: 'Remove the u flag and watch the pattern stop working.' },
    challenge: {
      prompt: 'Match strings made only of letters, from any language. Remember the flag!', hint: '^\\p{L}+$ and the u flag.', flags: 'u',
      cases: [{ input: 'naïve', match: true }, { input: '日本語', match: true }, { input: 'abc1', match: false }, { input: '', match: false }],
      solution: '^\\p{L}+$', solutionFlags: 'u',
    },
  },
  {
    id: 'l-backtracking', track: 'advanced', title: 'Avoiding slow patterns', minutes: 5, icon: 'shield',
    summary: 'Nested quantifiers can freeze a program. Learn to spot and fix them.',
    body: [
      { t: 'p', v: 'When a match fails, the engine backtracks and tries other ways to split the text. Patterns like (a+)+$ have exponentially many ways to split a string of a\'s, so a failing input can take minutes.' },
      { t: 'code', v: '(a+)+$        dangerous: nested + inside +\n^a+$          same meaning, safe\n(\\w+\\s?)*$    dangerous: optional separator' },
      { t: 'list', v: ['Never nest unbounded quantifiers over overlapping characters.', 'Prefer specific classes ([^"]*) over .* near delimiters.', 'Anchor patterns when you know where the match must start.', 'Regex Studio runs risky patterns in a background worker with a timeout.'] },
    ],
    demo: { pattern: '^a+$', flags: '', text: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaab', caption: 'This is the safe rewrite. Try typing (a+)+$ and see the safety warning in the Debug tab.' },
    challenge: {
      prompt: 'Match strings made only of one or more "a" characters, with a pattern that has NO nested quantifiers.', hint: 'Anchor a single a+.', flags: '',
      cases: [{ input: 'aaaa', match: true }, { input: 'a', match: true }, { input: 'aaab', match: false }, { input: '', match: false }],
      solution: '^a+$',
    },
  },
  {
    id: 'l-project', track: 'project', title: 'Project: an email-shaped pattern', minutes: 8, icon: 'rocket',
    summary: 'Combine classes, quantifiers, groups and anchors into a practical pattern.',
    body: [
      { t: 'p', v: 'Real email validation is famously complicated. For this exercise you build a reasonable "looks like an email" check: a local part, an @, and a domain with at least one dot.' },
      { t: 'list', v: ['Local part: letters, digits and . _ + - (at least one character)', 'Exactly one @', 'Domain labels of letters, digits or hyphens separated by dots', 'At least one dot in the domain', 'Anchor the whole thing'] },
      { t: 'warn', v: 'A regex can only check the shape. It cannot tell you that the address exists or that the owner can receive mail. The only reliable test is to send a confirmation email.' },
    ],
    demo: { pattern: '^[\\w.+-]+@[\\w-]+(\\.[\\w-]+)+$', flags: '', text: 'ann@example.com', caption: 'A complete solution is already loaded. Edit it and find out what breaks.' },
    challenge: {
      prompt: 'Write the pattern. It must accept ann@example.com and a.b+c@mail.co.uk, and reject @x.com, ann@com and ann@@x.com.', hint: 'Start with ^[\\w.+-]+@ then think about the domain.', flags: '',
      cases: [{ input: 'ann@example.com', match: true }, { input: 'a.b+c@mail.co.uk', match: true }, { input: '@x.com', match: false }, { input: 'ann@com', match: false }, { input: 'ann@@x.com', match: false }, { input: 'ann @x.com', match: false }],
      solution: '^[\\w.+-]+@[\\w-]+(\\.[\\w-]+)+$',
    },
  },
];

const CHEATSHEET = [
  { title: 'Characters', rows: [['.', 'any character except newline'], ['\\d  \\D', 'digit / not digit'], ['\\w  \\W', 'word character / not'], ['\\s  \\S', 'whitespace / not'], ['\\t \\n \\r', 'tab, newline, carriage return'], ['\\uXXXX  \\u{X}', 'Unicode character'], ['\\p{L}  \\P{L}', 'Unicode property (needs u flag)']] },
  { title: 'Classes', rows: [['[abc]', 'a, b or c'], ['[^abc]', 'not a, b or c'], ['[a-z]', 'range'], ['[\\d.]', 'digit or period']] },
  { title: 'Quantifiers', rows: [['*', '0 or more'], ['+', '1 or more'], ['?', '0 or 1'], ['{n}', 'exactly n'], ['{n,}', 'n or more'], ['{n,m}', 'n to m'], ['*?  +?  ??', 'lazy versions']] },
  { title: 'Anchors', rows: [['^', 'start of input / line (m)'], ['$', 'end of input / line (m)'], ['\\b', 'word boundary'], ['\\B', 'not a word boundary']] },
  { title: 'Groups', rows: [['(…)', 'capture group'], ['(?:…)', 'non-capturing group'], ['(?<n>…)', 'named group'], ['\\1  \\k<n>', 'backreference'], ['a|b', 'alternation']] },
  { title: 'Lookarounds', rows: [['(?=…)', 'lookahead'], ['(?!…)', 'negative lookahead'], ['(?<=…)', 'lookbehind'], ['(?<!…)', 'negative lookbehind']] },
  { title: 'Replacement', rows: [['$1  $2', 'captured groups'], ['$<name>', 'named group'], ['$&', 'whole match'], ['$`  $\'', 'text before / after the match'], ['$$', 'a literal dollar sign']] },
  { title: 'Flags', rows: [['g', 'global'], ['i', 'ignore case'], ['m', 'multiline'], ['s', 'dotAll'], ['u', 'unicode'], ['v', 'unicodeSets'], ['y', 'sticky'], ['d', 'indices']] },
];

/** Grade a challenge attempt. Pure and synchronous (inputs are tiny). */
function gradeChallenge(lesson, pattern, flags, helpers) {
  const ch = lesson.challenge;
  const flagStr = String(flags == null ? '' : flags).replace(/[gy]/g, '');
  const results = [];
  if (!pattern) return { ok: false, error: 'Type a pattern first.', results };
  const diag = helpers.analyze(pattern, flagStr);
  if (diag.syntax.length) return { ok: false, error: diag.syntax[0].message, results };
  if (diag.risk.level === 'high') return { ok: false, error: 'That pattern looks prone to catastrophic backtracking, so it was not run. Simplify it (see "Avoiding slow patterns").', results };
  let re;
  try { re = new RegExp(pattern, flagStr); } catch (e) { return { ok: false, error: e.message, results }; }
  let allPass = true;
  ch.cases.forEach((c) => {
    re.lastIndex = 0;
    const m = re.exec(c.input);
    let pass;
    let detail;
    const expectMatch = c.match !== false;
    if (c.expectText !== undefined) {
      pass = !!m && m[0] === c.expectText;
      detail = m ? 'matched "' + m[0] + '"' : 'no match';
    } else if (c.groups) {
      pass = !!m && !!m.groups && Object.keys(c.groups).every((k) => m.groups[k] === c.groups[k]);
      detail = m ? (m.groups ? 'groups ' + JSON.stringify(m.groups) : 'no named groups') : 'no match';
    } else {
      pass = !!m === expectMatch;
      detail = m ? 'matched' : 'no match';
    }
    if (!pass) allPass = false;
    results.push({ input: c.input, expect: c.expectText !== undefined ? 'first match "' + c.expectText + '"' : c.groups ? 'groups ' + JSON.stringify(c.groups) : expectMatch ? 'should match' : 'should NOT match', pass, detail });
  });
  return { ok: true, passed: allPass, results };
}

module.exports = { TRACKS, LESSONS, CHEATSHEET, gradeChallenge };
