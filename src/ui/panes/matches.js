'use strict';
const { h, clear, plural, visible, truncate } = require('../dom');
const { icon } = require('../icons');
const C = require('../components');

const PAGE = 120;

function groupColor(n) { return 'var(--g' + (((n - 1) % 6) + 1) + ')'; }

function detail(m, res) {
  const rows = [
    ['Match', '#' + (m.__i + 1) + ' of ' + res.matches.length],
    ['Offset', m.index + ' → ' + m.end + ' (UTF-16 code units)'],
    ['Length', String(m.length)],
    ['Line:column', m.line + ':' + m.column],
  ];
  const dl = h('dl.kv', rows.map((r) => [h('dt', r[0]), h('dd', r[1])]));
  const nodes = [h('div.mono', { style: { marginBottom: '8px', overflowWrap: 'anywhere' } }, m.length ? visible(m.text) : '(empty match)'), dl];
  if (m.groups.length) {
    nodes.push(h('table.gtable',
      h('thead', h('tr', h('th', 'Group'), h('th', 'Name'), h('th', 'Text'), h('th', 'Span'))),
      h('tbody', m.groups.map((g) => h('tr',
        h('td', h('i.gdot', { style: { background: groupColor(g.n) } }), String(g.n)),
        h('td', g.name || '—'),
        h('td', g.text === null ? h('span.muted', 'did not participate') : g.text === '' ? h('span.muted', '(empty)') : visible(g.text)),
        h('td', g.text === null ? '—' : g.start + '–' + g.end + (g.approx ? ' ≈' : '')))))));
  } else nodes.push(h('p.sm.muted', { style: { marginTop: '8px' } }, 'This pattern has no capture groups.'));
  return nodes;
}

function notes(S, res) {
  const out = [];
  const add = (kind, text) => out.push(h('div.status.' + kind, icon(kind === 'bad' ? 'alert' : 'info', '', 16), h('div', text)));
  if (res.inputTruncated) add('warn', 'Only the first ' + res.maxInput.toLocaleString() + ' characters of the test string were processed (limit set in Settings). The text is not modified.');
  if (res.truncated) add('warn', 'Stopped after ' + res.matches.length.toLocaleString() + ' matches (the limit in Settings). There may be more.');
  if (res.timedOut) add('warn', 'Stopped early because evaluation took too long. Results shown are partial.');
  if (res.approxGroups) add('info', 'This engine does not support the d flag, so group positions are estimated (marked ≈).');
  if (S.flags.indexOf('g') < 0 && res.matches.length) add('info', 'Without the g flag only the first match is reported. Turn on g to find all matches.');
  return out;
}

function render(container, S, api) {
  clear(container);
  const res = S.result;
  if (!res) { container.appendChild(h('p.muted', 'Evaluating…')); return; }
  if (res.empty) {
    container.appendChild(C.emptyState({ icon: 'search', title: 'Type a pattern to begin', text: 'Matches appear here instantly, with positions, line numbers and capture groups.' }));
    return;
  }
  if (!res.ok) {
    container.appendChild(h('div.status.bad' + (res.blocked ? '.warn' : ''), icon('alert', '', 18), h('div', res.error ? res.error.message : 'Could not evaluate',
      res.blocked ? h('div', { style: { marginTop: '8px' } }, h('button.btn.sm', { on: { click: () => api.evaluateNow({ allowUnsafe: true }) } }, icon('play', '', 16), 'Run anyway (may freeze)')) : null)));
    return;
  }
  const matches = res.matches;
  matches.forEach((m, i) => { m.__i = i; });
  const n = matches.length;
  if (S.selected >= n) S.selected = Math.max(0, n - 1);
  const cur = n ? matches[S.selected] : null;

  const nav = h('div.nav-arrows',
    h('button.btn.icon.sm', { 'aria-label': 'Previous match', disabled: n < 2, on: { click: () => api.selectMatch((S.selected - 1 + n) % n, true) } }, icon('chevronLeft')),
    h('span.counter', n ? (S.selected + 1) + ' / ' + n : '0 / 0'),
    h('button.btn.icon.sm', { 'aria-label': 'Next match', disabled: n < 2, on: { click: () => api.selectMatch((S.selected + 1) % n, true) } }, icon('chevronRight')));

  const copyBtn = h('button.btn.sm', { disabled: !n, on: { click: () => copyMenu(S, res, cur) } }, icon('copy', '', 16), 'Copy');
  container.appendChild(h('div.row.wrap', { style: { marginBottom: '10px' } },
    h('span.badge.' + (n ? 'accent' : ''), plural(n, 'match', 'matches')),
    n ? h('span.xs.muted', 'first @' + matches[0].index + ' · last @' + matches[n - 1].index) : null,
    h('div.end.row', nav, copyBtn)));

  notes(S, res).forEach((x) => container.appendChild(x));

  if (!n) {
    container.appendChild(h('div.status', icon('info', '', 16), h('div', S.text ? 'No matches in the current text. Open the Debug tab for help finding out why.' : 'The test string is empty. Add some text to test against.')));
    return;
  }

  const shown = Math.min(n, S.shown || PAGE);
  const list = h('div.mlist');
  for (let i = 0; i < shown; i++) {
    const m = matches[i];
    const on = i === S.selected;
    const row = h('button.mrow' + (on ? '.on' : ''), { type: 'button', on: { click: () => api.selectMatch(i, true) } },
      h('span.n', '#' + (i + 1)),
      h('span.t', m.length ? visible(truncate(m.text, 80)) : '(empty match)'),
      h('span.p', '@' + m.index + ' · ' + m.length + ' · ' + m.line + ':' + m.column));
    list.appendChild(row);
    if (on) list.appendChild(h('div.mdetail', detail(m, res)));
  }
  container.appendChild(list);
  if (n > shown) container.appendChild(h('button.btn.sm', { style: { marginTop: '8px' }, on: { click: () => { S.shown = shown + PAGE; render(container, S, api); } } }, 'Show ' + Math.min(PAGE, n - shown) + ' more (' + (n - shown) + ' hidden)'));

  container.appendChild(h('details', { style: { marginTop: '12px' } },
    h('summary.sm.muted', { style: { cursor: 'pointer' } }, 'About overlapping matches'),
    h('p.sm.muted', { style: { marginTop: '6px' } }, 'A regular expression finds non-overlapping matches: after each match the search continues at the end of that match, so text that is part of one match cannot start another. To list overlapping candidates, wrap the pattern in a lookahead with a capture group, for example (?=(\\d\\d)), and read group 1.')));
}

function copyMenu(S, res, cur) {
  const ms = res.matches;
  C.sheet({
    title: 'Copy results',
    items: [
      { icon: 'list', label: 'All matches', sub: 'One per line', onClick: () => C.copyWithToast(ms.map((m) => m.text).join('\n'), plural(ms.length, 'match', 'matches') + ' copied') },
      { icon: 'brackets', label: 'As JSON', sub: 'Index, text, position and groups', onClick: () => C.copyWithToast(JSON.stringify(ms.map((m) => ({ index: m.index, end: m.end, length: m.length, line: m.line, column: m.column, text: m.text, groups: m.groups.map((g) => ({ n: g.n, name: g.name, text: g.text })) })), null, 2), 'JSON copied') },
      cur ? { icon: 'crosshair', label: 'Selected match', sub: '#' + (S.selected + 1) + ' at offset ' + cur.index, onClick: () => C.copyWithToast(cur.text, 'Match copied') } : null,
      { icon: 'hash', label: 'Match positions', sub: 'offset:length per match', onClick: () => C.copyWithToast(ms.map((m) => m.index + ':' + m.length).join('\n'), 'Positions copied') },
    ],
  });
}

module.exports = { render };
