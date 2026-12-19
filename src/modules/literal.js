'use strict';
/** Parse "/pattern/flags" literals as they appear in source code. */
const { parseFlags } = require('../core/engine');

function parse(text) {
  const t = String(text == null ? '' : text).trim();
  const m = /^\/([\s\S]+)\/([a-z]*)$/.exec(t);
  if (m) {
    const f = parseFlags(m[2]);
    return { pattern: m[1], flags: f.ok ? f.flags : m[2], literal: true };
  }
  return { pattern: String(text == null ? '' : text), flags: 'g', literal: false };
}

/** The `/pattern/flags` source form, escaping unescaped forward slashes. */
function format(pattern, flags) {
  let out = '';
  let inClass = false;
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i];
    if (c === '\\') { out += c + (pattern[i + 1] || ''); i++; continue; }
    if (c === '[') inClass = true;
    else if (c === ']') inClass = false;
    out += c === '/' && !inClass ? '\\/' : c;
  }
  return '/' + out + '/' + (flags || '');
}

module.exports = { parse, format };
