'use strict';
const { h, clear, plural, truncate } = require('../dom');
const { icon } = require('../icons');
const C = require('../components');
const { buildProbes, analyze } = require('../../core/diagnostics');

function diagItem(d, i, api) {
  const ic = d.severity === 'error' ? 'alert' : d.severity === 'warning' ? 'warn' : 'info';
  const label = d.kind === 'syntax'
    ? h('span.badge.bad', 'Syntax error · certain')
    : h('span.badge.' + (d.severity === 'warning' ? 'warn' : 'info'), 'Suggestion · heuristic');
  return h('div.diag.' + d.severity, { style: { '--i': i } }, icon(ic, '', 18), h('div',
    h('div.row.wrap', label, d.end > d.start ? h('span.xs.muted', 'chars ' + d.start + '–' + d.end) : null),
    h('div', { style: { marginTop: '4px' } }, d.message),
    d.tip ? h('div.tip', d.tip) : null,
    d.end > d.start ? h('button.btn.sm.ghost', { style: { marginTop: '4px', paddingLeft: '0' }, on: { click: () => api.goToSource(d.start, d.end) } }, icon('crosshair', '', 16), 'Show in pattern') : null));
}

function render(container, S, api) {
  clear(container);
  const a = S.analysis;
  if (!S.pattern || !a) { container.appendChild(C.emptyState({ icon: 'bug', title: 'Nothing to debug yet', text: 'Diagnostics, safety warnings and failure analysis appear here as soon as you type a pattern.' })); return; }

  const items = [];
  a.syntax.forEach((d) => items.push(d));
  a.heuristics.filter((d) => d.severity !== 'info').forEach((d) => items.push(d));
  a.heuristics.filter((d) => d.severity === 'info').forEach((d) => items.push(d));

  const risk = a.risk.level;
  container.appendChild(h('div.row.wrap', { style: { marginBottom: '10px' } },
    h('span.badge.' + (a.syntax.length ? 'bad' : 'ok'), a.syntax.length ? plural(a.syntax.length, 'error') : 'Syntax valid'),
    h('span.badge.' + (risk === 'high' ? 'bad' : risk === 'low' ? 'warn' : 'ok'), risk === 'high' ? 'High backtracking risk' : risk === 'low' ? 'Some performance risk' : 'No known performance risk'),
    h('span.badge', plural(a.heuristics.length, 'suggestion'))));

  if (!items.length) container.appendChild(h('div.status.ok', icon('check', '', 16), h('div', 'No problems or suggestions. This is not a guarantee that the pattern does what you intend, only that nothing known to be suspicious was found.')));
  else container.appendChild(h('div.col', items.map((d, i) => diagItem(d, i, api))));

  container.appendChild(h('p.xs.muted', { style: { margin: '10px 0' } }, 'Syntax errors come from the parser and the JavaScript engine and are certain. Suggestions are heuristics: they flag common mistakes and may not apply to your intent.'));

  if (risk === 'high') {
    container.appendChild(h('div.status.warn', icon('shield', '', 16), h('div', 'Risky patterns run in a background worker with a ' + api.ctx.settings.get('timeoutMs') + ' ms limit. ' + (api.ctx.runner.workerAvailable ? 'Background workers are available here.' : 'Background workers are NOT available here, so this pattern will not run unless you choose "Run anyway".'))));
  }

  // ---------------------------------------------------------- failure analysis
  const box = h('div.card', { style: { marginTop: '14px' } }, h('div.card-h', h('div.card-t', 'Why no match?')));
  const out = h('div');
  const res = S.result;
  if (a.syntax.length) box.appendChild(h('p.sm.muted', 'Fix the syntax error first.'));
  else if (!S.text) box.appendChild(h('p.sm.muted', 'Add a test string to analyze.'));
  else if (res && res.ok && res.matches.length) box.appendChild(h('p.sm.muted', 'The pattern matches ' + plural(res.matches.length, 'time') + '. Failure analysis is offered when nothing matches.'));
  else if (res && !res.ok) box.appendChild(h('p.sm.muted', 'The pattern could not be evaluated, see the message above.'));
  else {
    box.appendChild(h('p.sm.muted', 'Tests progressively longer prefixes of your pattern against the text to find where matching stops, and tries common flags. This is a heuristic aid, not a proof.'));
    const btn = h('button.btn.primary.sm', { style: { marginTop: '8px' }, on: { click: () => analyzeFailure(btn, out, S, api) } }, icon('bug', '', 16), 'Analyze');
    box.appendChild(btn);
    box.appendChild(out);
  }
  container.appendChild(box);
}

async function analyzeFailure(btn, out, S, api) {
  btn.disabled = true;
  clear(out);
  out.appendChild(h('p.sm.muted', { style: { marginTop: '8px' } }, 'Analyzing…'));
  const flags = S.analysis.flags;
  const probes = buildProbes(S.analysis.parsed, S.pattern).slice(0, 40);
  const results = [];
  const run = async (pattern, fl) => {
    const r = await api.ctx.evaluator.evaluate({ pattern, flags: fl, text: S.text });
    return r.result && r.result.ok ? r.result.matches.length : (r.result && r.result.timedOut ? -1 : 0);
  };
  for (const p of probes) {
    const cnt = await run(p.source, flags);
    results.push({ p, cnt });
  }
  const flagTests = [];
  for (const f of ['i', 'm', 's']) {
    if (flags.indexOf(f) >= 0) continue;
    if (f === 'm' && !/[\^$]/.test(S.pattern)) continue;
    if (f === 's' && S.pattern.indexOf('.') < 0) continue;
    const fl = flags + f;
    const cnt = await run(S.pattern, fl);
    if (cnt > 0) flagTests.push({ f, cnt });
  }
  clear(out);
  btn.disabled = false;

  // Per top-level alternative: longest prefix that still matches somewhere.
  const byAlt = {};
  results.forEach((r) => { (byAlt[r.p.alt] = byAlt[r.p.alt] || []).push(r); });
  Object.keys(byAlt).forEach((alt) => {
    const list = byAlt[alt];
    const total = list[0].p.total;
    let ok = 0;
    list.forEach((r) => { if (r.cnt > 0 && r.p.count === ok + 1) ok = r.p.count; });
    const header = Object.keys(byAlt).length > 1 ? h('b', 'Alternative ' + (Number(alt) + 1)) : null;
    const nextRec = list.find((r) => r.p.count === ok + 1);
    let verdict;
    if (ok === 0) verdict = 'Even the first part "' + truncate(list[0].p.lastRaw, 30) + '" was not found in the text.';
    else if (ok >= total) verdict = 'Every prefix of this part matches somewhere; check anchors, flags or the order in which parts appear.';
    else verdict = 'The first ' + plural(ok, 'part') + ' of ' + total + ' match somewhere, but adding "' + truncate(nextRec.p.lastRaw, 30) + '" leaves no match.';
    out.appendChild(h('div', { style: { marginTop: '12px' } }, header,
      h('div.status.' + (ok === 0 || ok < total ? 'warn' : ''), { style: { marginTop: header ? '6px' : '0' } }, icon('info', '', 16), h('div', verdict, h('div.xs.muted', { style: { marginTop: '4px' } }, 'Heuristic: backtracking, lookarounds and alternation can make the real reason different.')))));
    list.forEach((r, i) => out.appendChild(h('div.probe', { style: { '--i': i } },
      h('span.badge.' + (r.cnt > 0 ? 'ok' : r.cnt < 0 ? 'warn' : 'bad'), r.cnt > 0 ? '✓ ' + r.cnt : r.cnt < 0 ? 'timeout' : '✗ none'),
      h('code', truncate(r.p.source, 60)))));
  });
  if (flagTests.length) {
    out.appendChild(h('div.status.ok', { style: { marginTop: '12px' } }, icon('flag', '', 16), h('div',
      flagTests.map((t) => h('div', 'With the ', h('b', t.f), ' flag enabled the pattern matches ' + plural(t.cnt, 'time') + '.')),
      h('button.btn.sm', { style: { marginTop: '6px' }, on: { click: () => api.setFlags(S.flags + flagTests[0].f) } }, icon('flag', '', 16), 'Turn on ' + flagTests[0].f))));
  }
  if (S.pattern.indexOf('^') >= 0 && S.flags.indexOf('m') < 0 && S.text.indexOf('\n') >= 0) {
    out.appendChild(h('p.xs.muted', { style: { marginTop: '10px' } }, 'Reminder: ^ and $ match only at the start and end of the whole text unless the m flag is on.'));
  }
}

module.exports = { render };
