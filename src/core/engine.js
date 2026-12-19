'use strict';
/**
 * Regex engine: validation, flag handling, match collection, replacement.
 *
 * This module is intentionally independent from the UI and from Acode so it
 * can be unit tested in plain Node. `collectMatches` and `replaceText` are
 * fully self-contained functions (no closure access) because the runner
 * serialises them with Function#toString to execute inside a Web Worker.
 */

const FLAGS = [
  { key: 'g', name: 'global', desc: 'Find all matches instead of stopping after the first one.' },
  { key: 'i', name: 'ignore case', desc: 'Letters match regardless of upper/lower case.' },
  { key: 'm', name: 'multiline', desc: '^ and $ match at the start and end of every line.' },
  { key: 's', name: 'dotAll', desc: 'The dot (.) also matches line breaks.' },
  { key: 'u', name: 'unicode', desc: 'Full Unicode mode: code points, \\p{…} escapes, stricter syntax.' },
  { key: 'v', name: 'unicodeSets', desc: 'Upgraded Unicode mode with set operations in classes. Cannot be combined with u.' },
  { key: 'y', name: 'sticky', desc: 'Each match must begin exactly where the previous one ended.' },
  { key: 'd', name: 'indices', desc: 'Record start/end positions for every capture group.' },
];
const FLAG_ORDER = 'dgimsuvy';

const supportCache = {};
function isFlagSupported(flag) {
  if (Object.prototype.hasOwnProperty.call(supportCache, flag)) return supportCache[flag];
  let ok;
  try { new RegExp('', flag); ok = true; } catch (e) { ok = false; }
  supportCache[flag] = ok;
  return ok;
}

function supportedFlags() {
  return FLAG_ORDER.split('').filter(isFlagSupported);
}

/** Parse and normalise a flag string. Never throws. */
function parseFlags(input) {
  const raw = String(input == null ? '' : input);
  const seen = {};
  const duplicates = [];
  const invalid = [];
  const unsupported = [];
  for (const ch of raw) {
    if (FLAG_ORDER.indexOf(ch) === -1) {
      if (invalid.indexOf(ch) === -1) invalid.push(ch);
    } else if (seen[ch]) {
      if (duplicates.indexOf(ch) === -1) duplicates.push(ch);
    } else {
      seen[ch] = true;
      if (!isFlagSupported(ch)) unsupported.push(ch);
    }
  }
  const conflicts = [];
  if (seen.u && seen.v) conflicts.push('The u and v flags cannot be used together.');
  const flags = FLAG_ORDER.split('').filter((f) => seen[f] && isFlagSupported(f)).join('');
  return {
    flags,
    invalid,
    duplicates,
    unsupported,
    conflicts,
    ok: !invalid.length && !duplicates.length && !unsupported.length && !conflicts.length,
  };
}

function describeFlagIssues(info) {
  const out = [];
  if (info.invalid.length) out.push('Unknown flag' + (info.invalid.length > 1 ? 's' : '') + ': ' + info.invalid.join(', '));
  if (info.duplicates.length) out.push('Duplicate flag' + (info.duplicates.length > 1 ? 's' : '') + ': ' + info.duplicates.join(', '));
  if (info.unsupported.length) out.push('Not supported by this JavaScript engine: ' + info.unsupported.join(', '));
  info.conflicts.forEach((c) => out.push(c));
  return out;
}

/** Strip V8's "Invalid regular expression: /x/: " prefix. */
function cleanErrorMessage(err) {
  let msg = String(err && err.message ? err.message : err);
  msg = msg.replace(/^Invalid regular expression:\s*/, '');
  const m = /^\/[\s\S]*\/[a-z]*:\s*([\s\S]*)$/.exec(msg);
  if (m) msg = m[1];
  return msg;
}

/** Validate a pattern + flags natively. Never throws. */
function validate(pattern, flags) {
  const flagInfo = parseFlags(flags);
  if (!flagInfo.ok) {
    return { ok: false, flagInfo, error: { message: describeFlagIssues(flagInfo).join(' '), source: 'flags' } };
  }
  try {
    new RegExp(pattern, flagInfo.flags);
    return { ok: true, flagInfo, flags: flagInfo.flags };
  } catch (e) {
    return { ok: false, flagInfo, error: { message: cleanErrorMessage(e), source: 'engine' } };
  }
}

/** Build a regular expression, returning {ok, regex} or {ok:false,error}. */
function compile(pattern, flags) {
  const v = validate(pattern, flags);
  if (!v.ok) return v;
  return { ok: true, regex: new RegExp(pattern, v.flags), flags: v.flags, flagInfo: v.flagInfo };
}

/** Build a line start table for line/column lookups. */
function buildLineStarts(text) {
  const starts = [0];
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c === 10) starts.push(i + 1);
    else if (c === 13) {
      if (text.charCodeAt(i + 1) === 10) i++;
      starts.push(i + 1);
    }
  }
  return starts;
}

function lineColumn(lineStarts, index) {
  let lo = 0;
  let hi = lineStarts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (lineStarts[mid] <= index) lo = mid; else hi = mid - 1;
  }
  return { line: lo + 1, column: index - lineStarts[lo] + 1 };
}

/**
 * Collect matches. SELF-CONTAINED: no references to outer scope.
 * req: {pattern, flags, text, maxMatches, maxMillis}
 */
function collectMatches(req) {
  var pattern = req.pattern;
  var flags = req.flags || '';
  var text = req.text || '';
  var maxMatches = req.maxMatches || 2000;
  var maxMillis = req.maxMillis || 0;
  var started = Date.now();

  var unicode = flags.indexOf('u') >= 0 || flags.indexOf('v') >= 0;
  var vmode = flags.indexOf('v') >= 0;
  var isGlobal = flags.indexOf('g') >= 0;
  var isSticky = flags.indexOf('y') >= 0;

  var re = null;
  var haveIndices = flags.indexOf('d') >= 0;
  if (!haveIndices) {
    try { re = new RegExp(pattern, flags + 'd'); haveIndices = true; } catch (e) { re = null; }
  }
  if (!re) re = new RegExp(pattern, flags);

  // Capture group count and names (name table indexed by group number).
  var groupCount = new RegExp(pattern + '|', flags.replace(/[gy]/g, '')).exec('').length - 1;
  var names = [null];
  (function scan() {
    var inClass = false;
    var depth = 0;
    for (var i = 0; i < pattern.length; i++) {
      var c = pattern[i];
      if (c === '\\') { i++; continue; }
      if (inClass) {
        if (c === '[' && vmode) depth++;
        else if (c === ']') { depth--; if (depth <= 0) inClass = false; }
        continue;
      }
      if (c === '[') { inClass = true; depth = 1; continue; }
      if (c === '(') {
        if (pattern[i + 1] === '?') {
          if (pattern[i + 2] === '<' && pattern[i + 3] !== '=' && pattern[i + 3] !== '!') {
            var end = pattern.indexOf('>', i + 3);
            names.push(end > 0 ? pattern.slice(i + 3, end) : null);
          }
        } else names.push(null);
      }
    }
  })();

  // Line table.
  var lineStarts = [0];
  for (var li = 0; li < text.length; li++) {
    var cc = text.charCodeAt(li);
    if (cc === 10) lineStarts.push(li + 1);
    else if (cc === 13) { if (text.charCodeAt(li + 1) === 10) li++; lineStarts.push(li + 1); }
  }
  function lineCol(index) {
    var lo = 0, hi = lineStarts.length - 1;
    while (lo < hi) {
      var mid = (lo + hi + 1) >> 1;
      if (lineStarts[mid] <= index) lo = mid; else hi = mid - 1;
    }
    return { line: lo + 1, column: index - lineStarts[lo] + 1 };
  }

  var matches = [];
  var truncated = false;
  var timedOut = false;
  var approxGroups = false;
  var guard = 0;
  re.lastIndex = 0;

  while (true) {
    var m = re.exec(text);
    if (!m) break;
    var start = m.index;
    var end2 = start + m[0].length;
    var groups = [];
    var named = {};
    for (var g = 1; g < m.length; g++) {
      var gtext = m[g];
      var gs = -1, ge = -1, approx = false;
      if (gtext !== undefined) {
        if (haveIndices && m.indices && m.indices[g]) { gs = m.indices[g][0]; ge = m.indices[g][1]; }
        else {
          var at = m[0].indexOf(gtext);
          gs = start + (at < 0 ? 0 : at); ge = gs + gtext.length; approx = true; approxGroups = true;
        }
      }
      var nm = names[g] || null;
      groups.push({ n: g, name: nm, text: gtext === undefined ? null : gtext, start: gs, end: ge, approx: approx });
      if (nm && gtext !== undefined) named[nm] = gtext;
    }
    var lc = lineCol(start);
    matches.push({
      index: start, end: end2, length: m[0].length, text: m[0],
      line: lc.line, column: lc.column,
      groups: groups, namedGroups: named,
    });
    if (!isGlobal) break;
    if (m[0].length === 0) {
      var next = re.lastIndex;
      if (unicode && next < text.length) {
        var hi2 = text.charCodeAt(next);
        if (hi2 >= 0xD800 && hi2 <= 0xDBFF && next + 1 < text.length) {
          var lo2 = text.charCodeAt(next + 1);
          if (lo2 >= 0xDC00 && lo2 <= 0xDFFF) next++;
        }
      }
      re.lastIndex = next + 1;
      if (re.lastIndex > text.length) break;
    }
    if (matches.length >= maxMatches) { truncated = true; break; }
    if (maxMillis && (++guard & 31) === 0 && Date.now() - started > maxMillis) { timedOut = true; break; }
  }

  return {
    ok: true,
    matches: matches,
    groupCount: groupCount,
    groupNames: names,
    hasNamedGroups: names.some(function (n) { return !!n; }),
    truncated: truncated,
    timedOut: timedOut,
    approxGroups: approxGroups,
    textLength: text.length,
    elapsed: Date.now() - started,
  };
}

/**
 * Replace using native JS semantics. SELF-CONTAINED.
 * req: {pattern, flags, text, replacement}
 */
function replaceText(req) {
  var flags = req.flags || '';
  var re = new RegExp(req.pattern, flags);
  var output = req.text.replace(re, req.replacement);
  var count = 0;
  var global = flags.indexOf('g') >= 0;
  var unicode = flags.indexOf('u') >= 0 || flags.indexOf('v') >= 0;
  var probe = new RegExp(req.pattern, flags.indexOf('g') >= 0 || flags.indexOf('y') >= 0 ? flags : flags);
  probe.lastIndex = 0;
  if (!global) {
    count = probe.exec(req.text) ? 1 : 0;
  } else {
    while (true) {
      var m = probe.exec(req.text);
      if (!m) break;
      count++;
      if (m[0].length === 0) {
        var next = probe.lastIndex;
        if (unicode && next < req.text.length) {
          var hi = req.text.charCodeAt(next);
          if (hi >= 0xD800 && hi <= 0xDBFF) next++;
        }
        probe.lastIndex = next + 1;
        if (probe.lastIndex > req.text.length) break;
      }
      if (count > 100000) break;
    }
  }
  return { ok: true, output: output, count: count, changed: output !== req.text };
}

/** Expand a JS replacement template for one match (GetSubstitution). */
function expandTemplate(template, m, text, groupCount, hasNamed) {
  let out = '';
  const groupText = (k) => {
    const g = m.groups[k - 1];
    return g && g.text != null ? g.text : '';
  };
  for (let i = 0; i < template.length; i++) {
    const c = template[i];
    if (c !== '$' || i === template.length - 1) { out += c; continue; }
    const n = template[i + 1];
    if (n === '$') { out += '$'; i++; }
    else if (n === '&') { out += m.text; i++; }
    else if (n === '`') { out += text.slice(0, m.index); i++; }
    else if (n === "'") { out += text.slice(m.end); i++; }
    else if (n >= '0' && n <= '9') {
      const d2 = template[i + 2];
      const two = d2 !== undefined && d2 >= '0' && d2 <= '9' ? parseInt(n + d2, 10) : NaN;
      if (!isNaN(two) && two >= 1 && two <= groupCount) { out += groupText(two); i += 2; }
      else {
        const one = parseInt(n, 10);
        if (one >= 1 && one <= groupCount) { out += groupText(one); i += 1; }
        else out += '$';
      }
    } else if (n === '<') {
      if (!hasNamed) out += '$';
      else {
        const end = template.indexOf('>', i + 2);
        if (end < 0) out += '$';
        else {
          const name = template.slice(i + 2, end);
          out += m.namedGroups && m.namedGroups[name] != null ? m.namedGroups[name] : '';
          i = end;
        }
      }
    } else out += '$';
  }
  return out;
}

/** Synchronous convenience wrapper: validates then collects. */
function matchSync(pattern, flags, text, opts) {
  const v = validate(pattern, flags);
  if (!v.ok) return { ok: false, error: v.error, flagInfo: v.flagInfo };
  try {
    return collectMatches(Object.assign({ pattern, flags: v.flags, text }, opts || {}));
  } catch (e) {
    return { ok: false, error: { message: cleanErrorMessage(e), source: 'engine' } };
  }
}

function replaceSync(pattern, flags, text, replacement) {
  const v = validate(pattern, flags);
  if (!v.ok) return { ok: false, error: v.error };
  try {
    return replaceText({ pattern, flags: v.flags, text, replacement });
  } catch (e) {
    return { ok: false, error: { message: cleanErrorMessage(e), source: 'engine' } };
  }
}

/** Convert a plain string to a literal-matching regex source. */
function escapeRegex(str) {
  return String(str).replace(/[\\^$.*+?()[\]{}|\/]/g, '\\$&');
}

/** Escape a char for use inside a character class. */
function escapeClassChar(ch) {
  return String(ch).replace(/[\\\]\[^-]/g, '\\$&');
}

module.exports = {
  FLAGS, FLAG_ORDER, isFlagSupported, supportedFlags, parseFlags, describeFlagIssues,
  cleanErrorMessage, validate, compile, buildLineStarts, lineColumn,
  collectMatches, replaceText, expandTemplate, matchSync, replaceSync,
  escapeRegex, escapeClassChar,
};
