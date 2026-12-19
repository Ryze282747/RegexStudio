# Supported regex syntax

Regex Studio understands the **JavaScript** (ECMAScript) regex grammar and checks every pattern against the device's own `RegExp` as well.

Parsed and explained: literals, escapes (`\n \t \xHH \uHHHH \u{…} \cX \0`), classes and negated classes, ranges, `\d \D \w \W \s \S .`, anchors `^ $`, `\b \B`, greedy and lazy quantifiers (`* + ? {n} {n,} {n,m}`), capture, non-capturing and named groups (`(?<name>…)`, duplicate names in separate alternatives where supported), backreferences (`\1`, `\k<name>`), lookahead/lookbehind (positive and negative), alternation, Unicode property escapes (`\p{…}`, `\P{…}` with `u`/`v`), v-flag class set syntax, and Annex B legacy forms when neither `u` nor `v` is set.

Flags: `d g i m s u v y`. Flags the running JavaScript engine lacks are reported as unsupported (Settings → About shows the list).

Regex modifiers such as `(?i:…)` are accepted by the parser as valid syntax, but whether they *run* depends on the device's engine; if it rejects them the engine error is shown separately.

Not supported (by design): PCRE/Python/.NET-only syntax such as possessive quantifiers, atomic groups, recursion, inline comments `(?#…)`, conditionals. These are reported as errors rather than guessed at. Note that `\A` and `\Z` are *not* anchors in JavaScript: without the `u`/`v` flag they are plain identity escapes that match the letters `A` and `Z`, and the explainer says so.
