'use strict';
/**
 * Import / export for pattern collections.
 *  - JSON:  {"format":"regex-studio","version":1,"patterns":[...]}   (also accepts a bare array or a single object)
 *  - Text:  one pattern per entry, written as /pattern/flags with an optional "# Name" comment line before it.
 * Parsing is pure: nothing is written until the caller applies a plan from planImport().
 */
const { normalize, newId } = require('./patterns');
const { validate } = require('../core/engine');

const FORMAT = 'regex-studio';
const VERSION = 1;

function publicRecord(p) {
  const out = {
    id: p.id, name: p.name, pattern: p.pattern, flags: p.flags, description: p.description || '',
    category: p.category || 'Custom', tags: p.tags || [], favorite: !!p.favorite, examples: p.examples || [],
    createdAt: p.createdAt || 0, updatedAt: p.updatedAt || 0,
  };
  if (p.replacement !== undefined) out.replacement = p.replacement;
  return out;
}

function exportJSON(patterns, label) {
  return JSON.stringify({ format: FORMAT, version: VERSION, exportedAt: Date.now(), label: label || undefined, patterns: patterns.map(publicRecord) }, null, 2);
}

function exportText(patterns) {
  const lines = ['# Regex Studio collection (' + patterns.length + ' pattern' + (patterns.length === 1 ? '' : 's') + ')', '# Format: optional "# Name" line, then /pattern/flags', ''];
  patterns.forEach((p) => {
    lines.push('# ' + String(p.name || 'Untitled').replace(/[\r\n]+/g, ' '));
    lines.push('/' + p.pattern + '/' + (p.flags || ''));
    lines.push('');
  });
  return lines.join('\n');
}

function parseTextCollection(text) {
  const patterns = [];
  const errors = [];
  const warnings = [];
  let name = null;
  text.split(/\r?\n/).forEach((line, i) => {
    const t = line.trim();
    if (!t) return;
    if (t.charAt(0) === '#' && !/^#[0-9a-f]{3,8}$/i.test(t) && t.indexOf('/') !== 0) {
      const label = t.replace(/^#+\s*/, '');
      if (/^Regex Studio collection/i.test(label) || /^Format:/i.test(label)) return;
      name = label;
      return;
    }
    let pattern = t;
    let flags = '';
    const m = /^\/(.+)\/([a-z]*)$/.exec(t);
    if (m) { pattern = m[1]; flags = m[2]; }
    else warnings.push('Line ' + (i + 1) + ': no /…/ delimiters, treated as a bare pattern');
    patterns.push({ name: name || 'Imported pattern ' + (patterns.length + 1), pattern, flags });
    name = null;
  });
  if (!patterns.length) errors.push('No patterns found in the text.');
  return { patterns, errors, warnings };
}

/**
 * Parse and validate file contents. Returns
 * {format, patterns:[normalised records], errors:[fatal], warnings:[...], skipped:n}
 */
function parseImport(text) {
  const result = { format: 'unknown', patterns: [], errors: [], warnings: [], skipped: 0 };
  if (typeof text !== 'string' || !text.trim()) { result.errors.push('The file is empty.'); return result; }
  if (text.length > 5000000) { result.errors.push('The file is larger than 5 MB.'); return result; }
  const trimmed = text.replace(/^\uFEFF/, '').trim();
  let rawList;
  if (trimmed[0] === '{' || trimmed[0] === '[') {
    let data;
    try { data = JSON.parse(trimmed); } catch (e) { result.errors.push('Malformed JSON: ' + e.message); return result; }
    result.format = 'json';
    if (Array.isArray(data)) rawList = data;
    else if (data && Array.isArray(data.patterns)) {
      rawList = data.patterns;
      if (data.format && data.format !== FORMAT) result.warnings.push('File format is "' + data.format + '", expected "' + FORMAT + '". Importing anyway.');
      if (data.version && data.version > VERSION) result.warnings.push('File was written by a newer version (' + data.version + '). Some fields may be ignored.');
    } else if (data && typeof data.pattern === 'string') rawList = [data];
    else { result.errors.push('JSON does not contain a "patterns" array.'); return result; }
  } else {
    result.format = 'text';
    const t = parseTextCollection(trimmed);
    t.errors.forEach((e) => result.errors.push(e));
    t.warnings.forEach((w) => result.warnings.push(w));
    rawList = t.patterns;
    if (result.errors.length) return result;
  }
  const seen = {};
  rawList.forEach((item, i) => {
    const n = normalize(item, { allowEmpty: false });
    if (!n.ok) { result.skipped++; result.warnings.push('Entry ' + (i + 1) + ' skipped: ' + n.errors.join('; ')); return; }
    if (seen[n.record.id]) { result.warnings.push('Entry ' + (i + 1) + ' repeats the id "' + n.record.id + '" used earlier in the file; it was given a new id.'); n.record.id = newId(); }
    seen[n.record.id] = true;
    const v = validate(n.record.pattern, n.record.flags);
    if (!v.ok) n.record.invalid = v.error.message;
    result.patterns.push(n.record);
  });
  if (!result.patterns.length) result.errors.push('No valid patterns could be read from the file.');
  return result;
}

/**
 * Decide what an import would do, without applying it.
 * mode: 'merge' | 'replace'; onDuplicate (merge only): 'skip' | 'overwrite' | 'keep-both'
 */
function planImport(existing, incoming, mode, onDuplicate) {
  const plan = { mode, added: [], overwritten: [], skipped: [], duplicateIds: [], result: [] };
  const byId = {};
  existing.forEach((p) => { byId[p.id] = p; });
  const clean = (r) => { const c = Object.assign({}, r); delete c.invalid; return c; };

  if (mode === 'replace') {
    plan.result = incoming.map(clean);
    plan.added = plan.result.slice();
    incoming.forEach((p) => { if (byId[p.id]) plan.duplicateIds.push(p.id); });
    return plan;
  }
  let out = existing.slice();
  incoming.forEach((p) => {
    const rec = clean(p);
    if (byId[rec.id]) {
      plan.duplicateIds.push(rec.id);
      if (onDuplicate === 'overwrite') {
        out = out.map((x) => (x.id === rec.id ? Object.assign({}, rec, { updatedAt: Date.now() }) : x));
        plan.overwritten.push(rec);
      } else if (onDuplicate === 'keep-both') {
        const copy = Object.assign({}, rec, { id: newId(), name: rec.name + ' (imported)' });
        out.push(copy); plan.added.push(copy);
      } else plan.skipped.push(rec);
    } else {
      out.push(rec); plan.added.push(rec); byId[rec.id] = rec;
    }
  });
  plan.result = out;
  return plan;
}

function suggestFileName(kind, label) {
  const d = new Date();
  const stamp = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const base = (label || 'regex-studio-patterns').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'regex-studio-patterns';
  return base + '-' + stamp + (kind === 'text' ? '.txt' : '.json');
}

module.exports = { exportJSON, exportText, parseImport, parseTextCollection, planImport, suggestFileName, publicRecord, FORMAT, VERSION };
