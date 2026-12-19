'use strict';
/**
 * Built-in pattern library / templates.
 * Every entry is verified by test/library.test.js: running `pattern` with `flags`
 * against `example` must produce exactly `expected` (and, when present,
 * applying `replacement` must produce `output`).
 */
const R = String.raw;

const CATEGORIES = ['Basic Patterns', 'Web Development', 'Data Validation', 'Programming', 'Text Processing'];

const LIBRARY = [
  // ---------------------------------------------------------------- Basic
  {
    id: 'lib-digits', name: 'Digits', category: 'Basic Patterns', tags: ['numbers', 'digits'],
    description: 'Finds every run of digits.',
    pattern: R`\d+`, flags: 'g',
    example: 'Order 66, room 101 and 7.', expected: ['66', '101', '7'],
    explanation: '\\d matches one digit; + repeats it one or more times, so consecutive digits form one match.',
    limitations: 'Does not match negative numbers, decimals or digits written in other scripts unless you add the u flag and use \\p{Nd}.',
  },
  {
    id: 'lib-letters', name: 'Letters (ASCII)', category: 'Basic Patterns', tags: ['letters', 'words'],
    description: 'Runs of the letters A–Z and a–z.',
    pattern: R`[A-Za-z]+`, flags: 'g',
    example: 'abc123 def_ghi', expected: ['abc', 'def', 'ghi'],
    explanation: 'The class lists the two ASCII letter ranges; + makes it greedy over consecutive letters.',
    limitations: 'Accented and non-Latin letters are not matched. See "Letters (any language)".',
  },
  {
    id: 'lib-letters-unicode', name: 'Letters (any language)', category: 'Basic Patterns', tags: ['letters', 'unicode'],
    description: 'Runs of letters from any alphabet.',
    pattern: R`\p{L}+`, flags: 'gu',
    example: 'naïve café 日本語 42', expected: ['naïve', 'café', '日本語'],
    explanation: '\\p{L} is the Unicode "Letter" property and requires the u flag.',
    limitations: 'Combining marks (category M) are not included, so decomposed accents may split words.',
  },
  {
    id: 'lib-alnum', name: 'Alphanumeric text', category: 'Basic Patterns', tags: ['alphanumeric'],
    description: 'Runs of ASCII letters and digits.',
    pattern: R`[A-Za-z0-9]+`, flags: 'g',
    example: 'id_42 x-9', expected: ['id', '42', 'x', '9'],
    explanation: 'Underscores and hyphens are not in the class, so they split the matches.',
    limitations: 'ASCII only.',
  },
  {
    id: 'lib-whitespace', name: 'Whitespace runs', category: 'Basic Patterns', tags: ['whitespace'],
    description: 'Finds runs of spaces, tabs and line breaks.',
    pattern: R`\s+`, flags: 'g',
    example: 'a  b\tc', expected: ['  ', '\t'],
    explanation: '\\s matches any whitespace character; + groups consecutive ones.',
    limitations: 'Line breaks are included. Use [ \\t]+ to restrict to horizontal whitespace.',
  },
  {
    id: 'lib-word', name: 'Specific whole word', category: 'Basic Patterns', tags: ['word', 'boundary'],
    description: 'Finds the word "cat" but not "concatenate".',
    pattern: R`\bcat\b`, flags: 'gi',
    example: 'Cat concat cat.', expected: ['Cat', 'cat'],
    explanation: '\\b is a word boundary, so the match must not be glued to other word characters. The i flag ignores case.',
    limitations: 'Word boundaries are ASCII-based: \\b treats accented letters as non-word characters.',
  },
  {
    id: 'lib-repeated-chars', name: 'Repeated characters', category: 'Basic Patterns', tags: ['repeat', 'backreference'],
    description: 'A character immediately repeated one or more times.',
    pattern: R`(\w)\1+`, flags: 'g',
    example: 'aabbb cdd e', expected: ['aa', 'bbb', 'dd'],
    explanation: '(\\w) captures a word character; \\1 requires the same character again; + allows more repeats.',
    limitations: 'Case-sensitive unless the i flag is added.',
  },

  // ------------------------------------------------------------------ Web
  {
    id: 'lib-url', name: 'HTTP(S) URL', category: 'Web Development', tags: ['url', 'link', 'web'], featured: true,
    description: 'Finds http:// and https:// links in text.',
    pattern: R`https?:\/\/[^\s/$.?#].[^\s]*`, flags: 'gi',
    example: 'Visit https://example.com/path?x=1 or http://localhost:3000/app now', expected: ['https://example.com/path?x=1', 'http://localhost:3000/app'],
    explanation: 'Scheme, "://", a first non-space character that is not a separator, then everything up to the next whitespace.',
    limitations: 'Finds URL-shaped text only; it does not validate hosts or the full URL grammar. Trailing punctuation such as a final "." or ")" is included in the match.',
  },
  {
    id: 'lib-domain', name: 'Domain name', category: 'Web Development', tags: ['domain', 'hostname'],
    description: 'Hostnames such as mail.example.com.',
    pattern: R`\b(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}\b`, flags: 'gi',
    example: 'mail.example.com and foo.io', expected: ['mail.example.com', 'foo.io'],
    explanation: 'One or more labels (letters/digits/hyphens, max 63, not starting or ending with a hyphen) ending in an alphabetic TLD.',
    limitations: 'Does not check that the TLD exists and does not handle internationalised (non-ASCII) domains.',
  },
  {
    id: 'lib-html-tag', name: 'HTML-like tags', category: 'Web Development', tags: ['html', 'tag'], featured: true,
    description: 'Opening, closing and self-closing tags.',
    pattern: R`<\/?[A-Za-z][A-Za-z0-9-]*(?:\s+[^<>]*?)?\/?>`, flags: 'g',
    example: '<div class="a"><p>Hi</p><br/></div>', expected: ['<div class="a">', '<p>', '</p>', '<br/>', '</div>'],
    explanation: 'An angle bracket, optional slash, a tag name, optional attributes (anything except < and >), optional slash and the closing bracket.',
    limitations: 'Regular expressions cannot parse HTML. Attributes containing ">" in quotes, comments, scripts and nesting are not handled. Use a real parser for anything beyond quick searches.',
  },
  {
    id: 'lib-hex-color', name: 'Hex color', category: 'Web Development', tags: ['color', 'css', 'hex'], featured: true,
    description: 'CSS hexadecimal colors with 3, 4, 6 or 8 digits.',
    pattern: R`#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})\b`, flags: 'gi',
    example: 'color: #fff; bg: #1A2b3C; x: #12345; a: #ff00ff80', expected: ['#fff', '#1A2b3C', '#ff00ff80'],
    explanation: 'Alternatives are ordered longest first, then a word boundary rejects partial matches such as the 5-digit #12345.',
    limitations: 'Matches the notation only; it does not know whether the color is used in a valid CSS context.',
  },
  {
    id: 'lib-css-rgb', name: 'CSS rgb() / rgba()', category: 'Web Development', tags: ['color', 'css', 'rgb'],
    description: 'Comma-separated rgb() and rgba() functions.',
    pattern: R`rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*(?:,\s*(?:0|1|0?\.\d+)\s*)?\)`, flags: 'gi',
    example: 'rgb(255, 0, 10) rgba(0,0,0,.5)', expected: ['rgb(255, 0, 10)', 'rgba(0,0,0,.5)'],
    explanation: 'Three 1–3 digit channels and an optional alpha between 0 and 1.',
    limitations: 'Does not enforce the 0–255 range and does not support the modern space-separated syntax or percentages.',
  },
  {
    id: 'lib-query-string', name: 'Query string parameters', category: 'Web Development', tags: ['url', 'query'],
    description: 'Extracts key=value pairs; groups 1 and 2 are the key and the value.',
    pattern: R`[?&]([^=&#]+)=([^&#]*)`, flags: 'g',
    example: '/p?a=1&b=two&c=', expected: ['?a=1', '&b=two', '&c='],
    explanation: 'Starts at ? or &, captures the key up to "=", then captures the value up to the next & or #.',
    limitations: 'Values are not URL-decoded, and parameters without "=" (like ?flag) are skipped.',
  },
  {
    id: 'lib-slug', name: 'URL slug', category: 'Web Development', tags: ['slug', 'url'], featured: true,
    description: 'Lowercase words joined by single hyphens.',
    pattern: R`^[a-z0-9]+(?:-[a-z0-9]+)*$`, flags: '',
    example: 'my-first-post', expected: ['my-first-post'],
    explanation: 'One or more alphanumeric chunks separated by exactly one hyphen; anchors force the whole string to match.',
    limitations: 'ASCII lowercase only.',
  },

  // ------------------------------------------------------------ Validation
  {
    id: 'lib-email', name: 'Email address (basic)', category: 'Data Validation', tags: ['email', 'validation'], featured: true,
    description: 'Finds text that looks like an email address.',
    pattern: R`[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}`, flags: 'gi',
    example: 'Contact ann.lee@example.com or bob+tag@mail.co.uk.', expected: ['ann.lee@example.com', 'bob+tag@mail.co.uk'],
    explanation: 'A local part, "@", a domain, a dot and a top-level domain of at least two letters.',
    limitations: 'This is a format check, not email verification. It does not implement RFC 5322, rejects some valid addresses (quoted local parts, internationalised domains) and accepts some invalid ones (e.g. "a..b@x.com"). The only reliable test is sending a confirmation email.',
  },
  {
    id: 'lib-email-line', name: 'Email per line (simple)', category: 'Data Validation', tags: ['email', 'validation', 'lines'],
    description: 'Lines that contain one "@" with text on both sides and a dot in the domain.',
    pattern: R`^[^\s@]+@[^\s@]+\.[^\s@]+$`, flags: 'gm',
    example: 'a@b.co\nbad@\nx@y.org', expected: ['a@b.co', 'x@y.org'],
    explanation: 'Anchored to each line with the m flag; no whitespace or extra "@" allowed.',
    limitations: 'A deliberately loose sanity check. It accepts strings such as "a@b..c" and says nothing about deliverability.',
  },
  {
    id: 'lib-phone-us', name: 'US phone number', category: 'Data Validation', tags: ['phone', 'us'], featured: true,
    description: 'US-style numbers with optional country code, parentheses and separators.',
    pattern: R`(?:\+?1[\s.-]?)?\(?\b\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b`, flags: 'g',
    example: 'Call (555) 123-4567 or 555.987.6543 or +1 555-222-3333', expected: ['(555) 123-4567', '555.987.6543', '+1 555-222-3333'],
    explanation: 'Optional +1 prefix, three digits (optionally in parentheses), three digits, four digits, with optional space, dot or hyphen separators.',
    limitations: 'Checks the shape only: it does not know which area codes or exchanges exist and it ignores extensions.',
  },
  {
    id: 'lib-phone-e164', name: 'International phone (E.164)', category: 'Data Validation', tags: ['phone', 'international'],
    description: 'Plus sign followed by 7–15 digits.',
    pattern: R`\+[1-9]\d{6,14}\b`, flags: 'g',
    example: 'Reach +14155552671 or +442071838750, not 12345', expected: ['+14155552671', '+442071838750'],
    explanation: 'E.164 numbers start with "+", a non-zero country digit and at most 15 digits in total.',
    limitations: 'Does not validate country codes or per-country number lengths.',
  },
  {
    id: 'lib-date-iso', name: 'Date (YYYY-MM-DD)', category: 'Data Validation', tags: ['date', 'iso'], featured: true,
    description: 'ISO 8601 calendar dates with plausible month and day.',
    pattern: R`\b\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])\b`, flags: 'g',
    example: '2024-02-29, 2023-13-01, 1999-12-31', expected: ['2024-02-29', '1999-12-31'],
    explanation: 'Four-digit year, month 01–12, day 01–31.',
    limitations: 'Does not know how many days each month has, so 2023-02-31 passes. Parse with a date library for real validation.',
  },
  {
    id: 'lib-date-us', name: 'Date (M/D/YYYY)', category: 'Data Validation', tags: ['date', 'us'],
    description: 'US-style dates with optional leading zeros.',
    pattern: R`\b(?:0?[1-9]|1[0-2])\/(?:0?[1-9]|[12]\d|3[01])\/\d{4}\b`, flags: 'g',
    example: '12/25/2024 and 13/01/2024 and 1/5/2020', expected: ['12/25/2024', '1/5/2020'],
    explanation: 'Month 1–12, day 1–31, four-digit year separated by slashes.',
    limitations: 'Ambiguous with D/M/YYYY dates, and it does not validate day-per-month or leap years.',
  },
  {
    id: 'lib-time-24h', name: 'Time (24-hour)', category: 'Data Validation', tags: ['time'],
    description: 'HH:MM or HH:MM:SS from 00:00 to 23:59:59.',
    pattern: R`\b(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?\b`, flags: 'g',
    example: '09:30, 23:59:59, 24:00, 7:15', expected: ['09:30', '23:59:59'],
    explanation: 'Hours 00–23, minutes 00–59 and optional seconds 00–59.',
    limitations: 'Requires two-digit hours (so 7:15 is rejected) and ignores leap seconds and time zones.',
  },
  {
    id: 'lib-time-12h', name: 'Time (12-hour AM/PM)', category: 'Data Validation', tags: ['time'],
    description: 'Times such as 9:30 AM or 12:00pm.',
    pattern: R`\b(?:0?[1-9]|1[0-2]):[0-5]\d\s?[AP]M\b`, flags: 'gi',
    example: '9:30 AM, 12:00pm, 13:00 PM', expected: ['9:30 AM', '12:00pm'],
    explanation: 'Hour 1–12, minutes 00–59, optional space and AM or PM (case-insensitive).',
    limitations: 'No seconds and no time zones.',
  },
  {
    id: 'lib-zip-us', name: 'US ZIP code', category: 'Data Validation', tags: ['postal', 'zip', 'us'],
    description: 'Five digits with an optional +4 extension.',
    pattern: R`\b\d{5}(?:-\d{4})?\b`, flags: 'g',
    example: 'ZIP 90210 and 10001-1234, not 1234', expected: ['90210', '10001-1234'],
    explanation: 'Five digits, optionally followed by a hyphen and four more digits.',
    limitations: 'Any five digits match, including ZIP codes that do not exist.',
  },
  {
    id: 'lib-postcode-uk', name: 'UK postcode', category: 'Data Validation', tags: ['postal', 'uk'],
    description: 'UK postcodes such as SW1A 1AA.',
    pattern: R`\b[A-Z]{1,2}\d[A-Z\d]?\s?\d[A-Z]{2}\b`, flags: 'gi',
    example: 'SW1A 1AA and M1 1AE, EC1A1BB', expected: ['SW1A 1AA', 'M1 1AE', 'EC1A1BB'],
    explanation: 'Outward code (area letters, district), optional space, inward code (digit and two letters).',
    limitations: 'A shape check; it does not exclude letters that are unused in real postcodes.',
  },
  {
    id: 'lib-username', name: 'Username', category: 'Data Validation', tags: ['username', 'validation'], featured: true,
    description: 'Starts with a letter, then 2–15 letters, digits or underscores.',
    pattern: R`^[a-zA-Z][a-zA-Z0-9_]{2,15}$`, flags: 'gm',
    example: 'alice_01\n9lives\nab\nbob', expected: ['alice_01', 'bob'],
    explanation: 'The first character must be a letter, followed by 2 to 15 allowed characters; ^ and $ with the m flag test each line.',
    limitations: 'Say nothing about reserved names or offensive words. Adjust the length to your own rules.',
  },
  {
    id: 'lib-password', name: 'Password rules (lookaheads)', category: 'Data Validation', tags: ['password', 'lookahead'], featured: true,
    description: 'At least 8 characters with a lowercase letter, an uppercase letter, a digit and a symbol.',
    pattern: R`^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^\w\s]).{8,}$`, flags: 'gm',
    example: 'Passw0rd!\npassword\nSh0rt!', expected: ['Passw0rd!'],
    explanation: 'Each lookahead checks that a category of character appears somewhere, without consuming input. .{8,} then enforces the length.',
    limitations: 'Composition rules are a weak security measure; length and breach checks matter more. Never rely on a regular expression alone for authentication.',
  },
  {
    id: 'lib-ipv4', name: 'IPv4 address', category: 'Data Validation', tags: ['ip', 'network'], featured: true,
    description: 'Dotted-quad addresses with each octet limited to 0–255.',
    pattern: R`\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\b`, flags: 'g',
    example: 'ip 192.168.1.1 and 256.1.1.1 and 10.0.0.255', expected: ['192.168.1.1', '10.0.0.255'],
    explanation: 'Each octet is 250–255, 200–249 or 0–199, repeated with dots.',
    limitations: 'IPv4 only, and it accepts leading zeros as written (e.g. 010.1.1.1).',
  },
  {
    id: 'lib-uuid', name: 'UUID (v1–v5)', category: 'Data Validation', tags: ['uuid', 'id'], featured: true,
    description: 'Canonical hyphenated UUIDs.',
    pattern: R`\b[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\b`, flags: 'gi',
    example: 'id 123e4567-e89b-12d3-a456-426614174000 and not-a-uuid', expected: ['123e4567-e89b-12d3-a456-426614174000'],
    explanation: '8-4-4-4-12 hex digits with a version digit 1–5 and a variant digit 8, 9, a or b.',
    limitations: 'Rejects the nil UUID and versions 6–8.',
  },

  // ----------------------------------------------------------- Programming
  {
    id: 'lib-js-import', name: 'JavaScript import statements', category: 'Programming', tags: ['javascript', 'import'],
    description: 'ES module imports; group 1 holds the module path.',
    pattern: R`^import\s+(?:[\w*{}\s,]+\s+from\s+)?['"]([^'"]+)['"];?`, flags: 'gm',
    example: 'import fs from \'fs\';\nimport { a, b } from "./x.js"\nimport \'side-effect\';', expected: ['import fs from \'fs\';', 'import { a, b } from "./x.js"', 'import \'side-effect\';'],
    explanation: 'Matches the import keyword, an optional binding list followed by "from", then a quoted module path.',
    limitations: 'Single-line imports only. Multi-line import lists, comments and dynamic import() are not handled.',
  },
  {
    id: 'lib-line-comment', name: 'Line comments (//)', category: 'Programming', tags: ['comment'],
    description: 'Everything from // to the end of the line.',
    pattern: R`\/\/.*$`, flags: 'gm',
    example: 'let a = 1; // one\n// two\nlet b;', expected: ['// one', '// two'],
    explanation: '"//" followed by any characters up to the end of the line (the m flag makes $ match at line ends).',
    limitations: 'Also matches "//" inside strings, regular expressions and URLs such as "http://…".',
  },
  {
    id: 'lib-block-comment', name: 'Block comments (/* */)', category: 'Programming', tags: ['comment'],
    description: 'C-style block comments, including multi-line ones.',
    pattern: R`\/\*[\s\S]*?\*\/`, flags: 'g',
    example: 'a /* x */ b /* y\nz */', expected: ['/* x */', '/* y\nz */'],
    explanation: '[\\s\\S] matches any character including newlines and the lazy *? stops at the first "*/".',
    limitations: 'Does not understand strings that contain "/*", and nested comments are not supported by the language anyway.',
  },
  {
    id: 'lib-identifier', name: 'Identifiers', category: 'Programming', tags: ['identifier', 'variable'],
    description: 'Names made of letters, digits, _ and $ that do not start with a digit.',
    pattern: R`(?<![\w$])[A-Za-z_$][\w$]*`, flags: 'g',
    example: 'let $x1 = _y + z9;', expected: ['let', '$x1', '_y', 'z9'],
    explanation: 'A negative lookbehind prevents starting in the middle of a name; then a valid first character and any number of name characters.',
    limitations: 'ASCII identifiers only, and keywords such as "let" are matched as well. It has no notion of strings or comments.',
  },
  {
    id: 'lib-string-literal', name: 'String literals', category: 'Programming', tags: ['string', 'quotes'],
    description: 'Single- or double-quoted strings with backslash escapes.',
    pattern: R`"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'`, flags: 'g',
    example: 'say "hi \\"you\\"" and \'x\'', expected: ['"hi \\"you\\""', '\'x\''],
    explanation: 'Quote, any number of non-quote/non-backslash characters or escape pairs, closing quote. Two alternatives handle the two quote styles.',
    limitations: 'Template literals, multi-line strings and language-specific escapes are not covered.',
  },
  {
    id: 'lib-number-literal', name: 'Numeric literals', category: 'Programming', tags: ['number', 'literal'],
    description: 'Hex, binary, decimal and exponent notation.',
    pattern: R`\b(?:0[xX][0-9a-fA-F]+|0[bB][01]+|\d+\.?\d*(?:[eE][-+]?\d+)?)\b`, flags: 'g',
    example: '0xFF 0b101 3.14 1e5 42', expected: ['0xFF', '0b101', '3.14', '1e5', '42'],
    explanation: 'Alternatives for 0x… hex, 0b… binary and plain decimals with optional fraction and exponent.',
    limitations: 'Misses numeric separators (1_000), BigInt suffixes (10n) and leading-dot numbers (.5).',
  },
  {
    id: 'lib-function-def', name: 'Function declarations', category: 'Programming', tags: ['javascript', 'function'],
    description: 'Finds `function name(` declarations; group 1 is the name.',
    pattern: R`\bfunction\s+([A-Za-z_$][\w$]*)\s*\(`, flags: 'g',
    example: 'function add(a,b){} function  _x ()', expected: ['function add(', 'function  _x ('],
    explanation: 'The keyword, whitespace, a captured identifier, optional whitespace and an opening parenthesis.',
    limitations: 'Does not find arrow functions, methods or anything inside strings and comments.',
  },
  {
    id: 'lib-todo', name: 'TODO / FIXME notes', category: 'Programming', tags: ['todo', 'comment'],
    description: 'Finds task markers and the rest of their line.',
    pattern: R`\b(?:TODO|FIXME|HACK)\b:?[ \t]*.*$`, flags: 'gm',
    example: '// TODO: fix\nok\n# FIXME later', expected: ['TODO: fix', 'FIXME later'],
    explanation: 'One of three markers, an optional colon and then everything to the end of the line.',
    limitations: 'Case-sensitive and not restricted to comments.',
  },
  {
    id: 'lib-semver', name: 'Semantic version', category: 'Programming', tags: ['version', 'semver'],
    description: 'Versions like 1.2.3 or 2.0.0-beta.1+build5; groups capture the parts.',
    pattern: R`\bv?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+([0-9A-Za-z.-]+))?\b`, flags: 'g',
    example: 'v1.2.3 and 2.0.0-beta.1+build5', expected: ['v1.2.3', '2.0.0-beta.1+build5'],
    explanation: 'Major, minor and patch numbers, then an optional pre-release after "-" and optional build metadata after "+".',
    limitations: 'Does not reject leading zeros that the semver spec forbids.',
  },

  // ------------------------------------------------------- Text processing
  {
    id: 'lib-multi-space', name: 'Collapse multiple spaces', category: 'Text Processing', tags: ['spaces', 'cleanup'], featured: true,
    description: 'Finds two or more spaces in a row; replace with one space.',
    pattern: R`[ ]{2,}`, flags: 'g', replacement: ' ',
    example: 'a   b  c', expected: ['   ', '  '], output: 'a b c',
    explanation: 'A literal space repeated two or more times. The brackets just make the space visible.',
    limitations: 'Tabs and other whitespace are not included; use [ \\t]{2,} for those.',
  },
  {
    id: 'lib-duplicate-words', name: 'Duplicate words', category: 'Text Processing', tags: ['duplicate', 'backreference'], featured: true,
    description: 'A word repeated right after itself; replace with $1 to remove the repeat.',
    pattern: R`\b(\w+)\s+\1\b`, flags: 'gi', replacement: '$1',
    example: 'This is is a test test of the the system', expected: ['is is', 'test test', 'the the'], output: 'This is a test of the system',
    explanation: '(\\w+) captures a word and \\1 requires the same word again after whitespace. The i flag ignores case.',
    limitations: 'Cannot tell intentional repeats ("that that") from accidents, and ASCII word boundaries apply.',
  },
  {
    id: 'lib-lines', name: 'Non-empty lines', category: 'Text Processing', tags: ['lines'],
    description: 'Extracts every line that has content.',
    pattern: R`^.+$`, flags: 'gm',
    example: 'a\n\nb', expected: ['a', 'b'],
    explanation: 'With the m flag ^ and $ match at line boundaries; .+ needs at least one character.',
    limitations: 'Lines containing only whitespace still count as non-empty. Windows line endings leave a trailing \\r only if the engine treats it as part of the line.',
  },
  {
    id: 'lib-trim', name: 'Trim whitespace', category: 'Text Processing', tags: ['trim', 'cleanup'],
    description: 'Leading and trailing whitespace; replace with nothing.',
    pattern: R`^\s+|\s+$`, flags: 'g', replacement: '',
    example: '  hi  ', expected: ['  ', '  '], output: 'hi',
    explanation: 'Either whitespace at the very start or whitespace at the very end.',
    limitations: 'String.prototype.trim() does the same job faster in code.',
  },
  {
    id: 'lib-blank-lines', name: 'Squash blank lines', category: 'Text Processing', tags: ['lines', 'cleanup'],
    description: 'Three or more newlines become exactly two.',
    pattern: R`\n{3,}`, flags: 'g', replacement: '\n\n',
    example: 'a\n\n\n\nb', expected: ['\n\n\n\n'], output: 'a\n\nb',
    explanation: 'A run of three or more newline characters is replaced by two, leaving a single blank line.',
    limitations: 'Lines that contain spaces are not blank to this pattern.',
  },
  {
    id: 'lib-trailing-space', name: 'Trailing whitespace', category: 'Text Processing', tags: ['whitespace', 'cleanup'],
    description: 'Spaces and tabs at the end of lines; replace with nothing.',
    pattern: R`[ \t]+$`, flags: 'gm', replacement: '',
    example: 'a  \nb\t\nc', expected: ['  ', '\t'], output: 'a\nb\nc',
    explanation: 'One or more spaces or tabs followed by the end of a line.',
    limitations: 'Does not touch other Unicode spaces.',
  },
  {
    id: 'lib-swap-names', name: 'Swap "Last, First"', category: 'Text Processing', tags: ['replace', 'groups'],
    description: 'Reorders names using capture groups in the replacement.',
    pattern: R`(\w+),\s*(\w+)`, flags: 'g', replacement: '$2 $1',
    example: 'Doe, John', expected: ['Doe, John'], output: 'John Doe',
    explanation: 'Two captured words separated by a comma; $2 $1 writes them back in the opposite order.',
    limitations: 'Single-word names only: hyphens, apostrophes and multi-part names are not handled.',
  },
  {
    id: 'lib-camel-snake', name: 'camelCase to snake_case (step 1)', category: 'Text Processing', tags: ['replace', 'case'],
    description: 'Inserts underscores at lower-to-upper transitions. Lowercase the result separately.',
    pattern: R`([a-z0-9])([A-Z])`, flags: 'g', replacement: '$1_$2',
    example: 'myVarName2X', expected: ['yV', 'rN', '2X'], output: 'my_Var_Name2_X',
    explanation: 'Captures the character before a capital and the capital itself, then writes them back with an underscore between.',
    limitations: 'Regular expressions cannot change letter case. Call toLowerCase() on the result.',
  },
  {
    id: 'lib-markdown-link', name: 'Markdown links', category: 'Text Processing', tags: ['markdown', 'links', 'replace'],
    description: 'Finds [text](url); the replacement turns them into "text (url)".',
    pattern: R`\[([^\]]+)\]\(([^)\s]+)\)`, flags: 'g', replacement: '$1 ($2)',
    example: '[Docs](https://a.b) and [x](y)', expected: ['[Docs](https://a.b)', '[x](y)'], output: 'Docs (https://a.b) and x (y)',
    explanation: 'Square brackets with captured text, then parentheses with a captured URL that has no spaces.',
    limitations: 'Does not handle nested brackets, parentheses inside URLs, titles or reference-style links.',
  },
  {
    id: 'lib-quoted', name: 'Quoted text', category: 'Text Processing', tags: ['quotes'],
    description: 'Text inside double quotes; group 1 is the content.',
    pattern: R`"([^"]*)"`, flags: 'g',
    example: 'say "hi" and "bye"', expected: ['"hi"', '"bye"'],
    explanation: 'A quote, any non-quote characters, and the closing quote.',
    limitations: 'Escaped quotes inside the text end the match early. See "String literals" for escape handling.',
  },
  {
    id: 'lib-words', name: 'Words with apostrophes', category: 'Text Processing', tags: ['words'],
    description: 'Splits text into words but keeps contractions together.',
    pattern: R`\b[\w']+\b`, flags: 'g',
    example: "Don't stop", expected: ["Don't", 'stop'],
    explanation: 'Word characters and apostrophes between word boundaries.',
    limitations: 'ASCII letters only, and quotes used as quotation marks become part of words in some cases.',
  },
  {
    id: 'lib-mentions', name: '@mentions and #hashtags', category: 'Text Processing', tags: ['social', 'hashtag'],
    description: 'Finds mentions and hashtags but not the @ inside email addresses.',
    pattern: R`(?<!\w)[@#][A-Za-z_]\w*`, flags: 'g',
    example: 'Hi @ann #regex mail@x.com', expected: ['@ann', '#regex'],
    explanation: 'A lookbehind rejects an @ or # that follows a word character, so mail@x is skipped.',
    limitations: 'ASCII only; platform-specific rules for allowed characters differ.',
  },
];

function getLibrary() { return LIBRARY.map((p) => Object.assign({ source: 'library' }, p)); }
function getById(id) { return LIBRARY.find((p) => p.id === id) || null; }

function search(query, category, favorites) {
  const q = String(query || '').trim().toLowerCase();
  return getLibrary().filter((p) => {
    if (category === '__fav') { if (!favorites || favorites.indexOf(p.id) < 0) return false; }
    else if (category && category !== 'All' && p.category !== category) return false;
    if (!q) return true;
    return (p.name + ' ' + p.description + ' ' + p.tags.join(' ') + ' ' + p.pattern + ' ' + p.category).toLowerCase().indexOf(q) >= 0;
  });
}

module.exports = { CATEGORIES, LIBRARY, getLibrary, getById, search };
