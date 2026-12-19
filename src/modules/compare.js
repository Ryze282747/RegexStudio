'use strict';
/** Pattern comparison: pure functions working on collectMatches() results. */
const { parseFlags } = require('../core/engine');

/**
 * Classify matches of A and B on the same text.
 * Each match gets a `status`:
 *   'same'  both found the identical span
 *   'diff'  both start at the same index but end differently
 *   'only'  the other pattern has no match starting here
 */
function compareMatches(a, b) {
  const bByStart = {};
  b.forEach((m, i) => { (bByStart[m.index] || (bByStart[m.index] = [])).push(i); });
  const usedB = {};
  const outA = a.map((m) => {
    const cand = (bByStart[m.index] || []).filter((i) => !usedB[i]);
    if (!cand.length) return { m, status: 'only' };
    const i = cand[0];
    usedB[i] = true;
    const other = b[i];
    return { m, other, status: other.end === m.end ? 'same' : 'diff' };
  });
  const outB = b.map((m, i) => {
    if (!usedB[i]) return { m, status: 'only' };
    const other = outA.find((x) => x.other === m);
    return { m, other: other.m, status: other.status };
  });
  const groupDiffs = [];
  outA.forEach((x) => {
    if (x.status !== 'same') return;
    const ga = x.m.groups.map((g) => g.text);
    const gb = x.other.groups.map((g) => g.text);
    if (ga.length !== gb.length || ga.some((t, i) => t !== gb[i])) groupDiffs.push({ index: x.m.index, a: ga, b: gb, text: x.m.text });
  });
  return { a: outA, b: outB, groupDiffs };
}

function countStatus(list, s) { return list.filter((x) => x.status === s).length; }

/** Human readable differences. `pa`/`pb`: {pattern, flags, result}. */
function explainDifferences(pa, pb, cmp) {
  const lines = [];
  const ra = pa.result;
  const rb = pb.result;
  if (!ra || !ra.ok || !rb || !rb.ok) return ['Fix the invalid pattern first, then the comparison can run.'];
  const na = ra.matches.length;
  const nb = rb.matches.length;
  if (pa.pattern === pb.pattern && pa.flags === pb.flags) lines.push('Both patterns and flags are identical.');
  if (na === nb) lines.push('Both found ' + na + ' match' + (na === 1 ? '' : 'es') + '.');
  else lines.push('A found ' + na + ' match' + (na === 1 ? '' : 'es') + ' and B found ' + nb + ' (' + (na > nb ? 'A' : 'B') + ' found ' + Math.abs(na - nb) + ' more).');
  const fa = parseFlags(pa.flags).flags;
  const fb = parseFlags(pb.flags).flags;
  if (fa !== fb) {
    const onlyA = fa.split('').filter((f) => fb.indexOf(f) < 0);
    const onlyB = fb.split('').filter((f) => fa.indexOf(f) < 0);
    const parts = [];
    if (onlyA.length) parts.push('only A has ' + onlyA.join(', '));
    if (onlyB.length) parts.push('only B has ' + onlyB.join(', '));
    lines.push('Flags differ: ' + parts.join('; ') + '.' + (flagHint(onlyA.concat(onlyB))));
  }
  const diff = countStatus(cmp.a, 'diff');
  if (diff) {
    const aLonger = cmp.a.filter((x) => x.status === 'diff' && x.m.length > x.other.length).length;
    const bLonger = diff - aLonger;
    lines.push(diff + ' match' + (diff === 1 ? '' : 'es') + ' start at the same place but end differently' +
      (aLonger && !bLonger ? ': A always matches more text than B (A is "greedier" here).' : bLonger && !aLonger ? ': B always matches more text than A (B is "greedier" here).' : '.'));
  }
  const oa = countStatus(cmp.a, 'only');
  const ob = countStatus(cmp.b, 'only');
  if (oa) lines.push(oa + ' match' + (oa === 1 ? '' : 'es') + ' found only by A, e.g. "' + preview(cmp.a.find((x) => x.status === 'only').m.text) + '".');
  if (ob) lines.push(ob + ' match' + (ob === 1 ? '' : 'es') + ' found only by B, e.g. "' + preview(cmp.b.find((x) => x.status === 'only').m.text) + '".');
  if (ra.groupCount !== rb.groupCount) lines.push('A has ' + ra.groupCount + ' capture group' + (ra.groupCount === 1 ? '' : 's') + ' and B has ' + rb.groupCount + '.');
  if (cmp.groupDiffs.length) lines.push('Captured groups differ for ' + cmp.groupDiffs.length + ' identical match' + (cmp.groupDiffs.length === 1 ? '' : 'es') + '.');
  if (!oa && !ob && !diff && na === nb && !cmp.groupDiffs.length && na > 0) lines.push('On this text the two patterns behave identically. They may still differ on other input.');
  if (na === 0 && nb === 0) lines.push('Neither pattern matched anything in this text.');
  return lines;
}

function flagHint(flags) {
  const h = { i: ' The i flag ignores letter case.', g: ' Without g only the first match is reported.', m: ' The m flag changes how ^ and $ behave across lines.', s: ' The s flag lets . match line breaks.', u: ' The u flag changes how Unicode characters are matched.' };
  const f = flags.find((x) => h[x]);
  return f ? h[f] : '';
}

function preview(s) { s = String(s); return s.length > 30 ? s.slice(0, 30) + '…' : s; }

module.exports = { compareMatches, explainDifferences };
