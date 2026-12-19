'use strict';
/** Learn: a short interactive course plus a cheat sheet. */
const { h, clear, createScope, plural } = require('../dom');
const { icon } = require('../icons');
const C = require('../components');
const E = require('../editors');
const { TRACKS, LESSONS, CHEATSHEET, gradeChallenge } = require('../../data/lessons');
const { matchSync } = require('../../core/engine');

let tab = 'lessons';

function create(ctx, params) {
  const scope = createScope();
  const body = h('div');
  let tabsC = null;
  let open = params && params.lesson ? params.lesson : null;
  if (params && params.tab) tab = params.tab;

  function render() {
    clear(body);
    if (open) { body.appendChild(lessonPage(LESSONS.find((l) => l.id === open))); return; }
    body.appendChild(overview());
  }

  /* ------------------------------------------------------------ overview */
  function overview() {
    const pct = ctx.progress.percent();
    const nextId = ctx.progress.nextId();
    const next = LESSONS.find((l) => l.id === nextId);
    const head = h('section.card', { style: { display: 'flex', gap: '14px', alignItems: 'center' } },
      C.ring(pct, 'Course progress ' + pct + ' percent'),
      h('div.grow', h('h2', { style: { marginBottom: '2px' } }, 'Learn regex by doing'),
        h('div.sm.muted', ctx.progress.count() + ' of ' + ctx.progress.total() + ' lessons complete · about ' + LESSONS.reduce((a, l) => a + l.minutes, 0) + ' minutes in total')),
      next ? h('button.btn.primary.sm', { on: { click: () => { open = next.id; render(); } } }, ctx.progress.count() ? 'Continue' : 'Start', icon('arrowRight', '', 16)) : null);

    tabsC = C.tabs({ active: tab, items: [{ id: 'lessons', label: 'Lessons', icon: 'book' }, { id: 'cheat', label: 'Cheat sheet', icon: 'list' }], onChange: (id) => { tab = id; paintTab(); } });
    const content = h('div');
    function paintTab() {
      clear(content);
      content.appendChild(tab === 'cheat' ? cheat() : lessonList());
    }
    paintTab();
    return h('div.stack', head, tabsC.el, content);
  }

  function lessonList() {
    const wrap = h('div');
    TRACKS.forEach((t) => {
      const items = LESSONS.filter((l) => l.track === t.id);
      const done = items.filter((l) => ctx.progress.isDone(l.id)).length;
      wrap.appendChild(h('div.track',
        h('h3', t.name, h('span.badge' + (done === items.length ? '.ok' : ''), done + '/' + items.length)),
        h('p.sm.muted', { style: { marginBottom: '10px' } }, t.blurb),
        h('div.col.stagger', items.map((l, i) => {
          const isDone = ctx.progress.isDone(l.id);
          return h('button.li.lesson' + (isDone ? '.done' : ''), { style: { '--i': i }, on: { click: () => { open = l.id; render(); main().scrollTop = 0; } } },
            h('span.tile-ic', icon(l.icon || 'dot', '', 18)),
            h('div.grow', h('div.t', { style: { whiteSpace: 'normal' } }, l.title), h('div.m', { style: { whiteSpace: 'normal' } }, l.summary)),
            h('span.m', l.minutes + ' min'),
            h('span.done-mark', isDone ? icon('check', '', 14) : null));
        }))));
    });
    return wrap;
  }
  function main() { return ctx.root.querySelector('#rs-main') || { scrollTop: 0 }; }

  function cheat() {
    return h('div.grid.c2.stagger', CHEATSHEET.map((g, i) => h('section.card', { style: { '--i': i } },
      h('div.card-h', h('div.card-t', g.title)),
      g.rows.map((r) => h('div.cs-row', h('code', r[0]), h('span.sm', r[1]))))));
  }

  /* -------------------------------------------------------------- lesson */
  function block(b) {
    switch (b.t) {
      case 'p': return h('p', b.v);
      case 'code': return h('div.codeblock', { style: { margin: '8px 0' } }, b.v);
      case 'tip': return h('div.callout.tip', icon('sparkle', '', 18), h('div', b.v));
      case 'warn': return h('div.callout.warn', icon('alert', '', 18), h('div', b.v));
      case 'list': return h('ul', b.v.map((x) => h('li', x)));
      case 'table': return h('table', h('thead', h('tr', b.head.map((x) => h('th', x)))), h('tbody', b.rows.map((r) => h('tr', r.map((c) => h('td', c))))));
      default: return null;
    }
  }

  function lessonPage(l) {
    const idx = LESSONS.indexOf(l);
    const prev = LESSONS[idx - 1];
    const nxt = LESSONS[idx + 1];
    ctx.setSubtitle('Lesson ' + (idx + 1) + ' of ' + LESSONS.length);
    const page = h('div.stack');
    page.appendChild(h('div.row', h('button.btn.sm', { on: { click: () => { open = null; ctx.setSubtitle('Regex Studio'); render(); } } }, icon('arrowLeft', '', 16), 'All lessons'),
      h('span.end.badge', l.minutes + ' min'), ctx.progress.isDone(l.id) ? h('span.badge.ok', icon('check', '', 12), 'Done') : null));
    page.appendChild(h('section.card', h('h2', l.title), h('p.muted', l.summary),
      h('div.prose', { style: { marginTop: '12px' } }, l.body.map(block))));

    /* try it */
    let lastRes = null;
    const demoPat = E.patternInput({ pattern: l.demo.pattern, flags: l.demo.flags, onChange: () => tryRun() });
    const demoText = C.overlayEditor({
      value: l.demo.text, multiline: true, rows: 3, maxHeight: 220, label: 'Sample text',
      highlight: (v) => { const r = lastRes; return r && r.ok && r.text === v ? E.matchNode(v, r.matches, -1, 'groups') : null; },
      onInput: () => tryRun(),
    });
    const tryInfo = h('div.xs.muted', { style: { marginTop: '8px' } });
    function tryRun() {
      const { pattern, flags } = demoPat.get();
      const text = demoText.getValue();
      if (!pattern) { lastRes = null; tryInfo.textContent = 'Type a pattern to see matches.'; demoText.refresh(); demoPat.setError(false); return; }
      const r = matchSync(pattern, flags, text.slice(0, 5000), { maxMatches: 300 });
      lastRes = r.ok ? Object.assign({}, r, { text }) : null;
      demoPat.setError(!r.ok);
      tryInfo.textContent = r.ok ? plural(r.matches.length, 'match', 'matches') + (r.matches.length ? ': ' + r.matches.slice(0, 6).map((m) => JSON.stringify(m.text)).join(', ') + (r.matches.length > 6 ? ' …' : '') : '') : r.error.message;
      demoText.refresh();
    }
    page.appendChild(h('section.card',
      h('div.card-h', icon('flask', '', 16), h('div.card-t', 'Try it'), h('button.btn.ghost.sm.end', { on: { click: () => { demoPat.set({ pattern: l.demo.pattern, flags: l.demo.flags }, true); demoText.setValue(l.demo.text); tryRun(); } } }, icon('undo', '', 14), 'Reset')),
      h('p.sm.muted', { style: { marginBottom: '10px' } }, l.demo.caption),
      demoPat.el, h('div', { style: { height: '10px' } }), demoText.el, tryInfo));
    scope.timeout(tryRun, 0);

    /* challenge */
    page.appendChild(challenge(l));

    page.appendChild(h('div.row', prev ? h('button.btn', { on: { click: () => { open = prev.id; render(); main().scrollTop = 0; } } }, icon('arrowLeft', '', 16), 'Previous') : null,
      h('span.end'), nxt ? h('button.btn', { on: { click: () => { open = nxt.id; render(); main().scrollTop = 0; } } }, 'Next lesson', icon('arrowRight', '', 16)) : null));
    return page;
  }

  function challenge(l) {
    const ch = l.challenge;
    const pi = E.patternInput({ pattern: '', flags: ch.flags || '', onChange: () => { results.classList.add('hidden'); } });
    const results = h('div.col.hidden', { style: { marginTop: '12px' } });
    const verdict = h('div');
    const card = h('section.card', { style: { overflow: 'hidden' } });
    const hintBox = h('div.hidden');

    function check() {
      const { pattern, flags } = pi.get();
      const g = gradeChallenge(l, pattern, flags, { analyze: (p, f) => ctx.evaluator.analyze(p, f) });
      clear(results); clear(verdict);
      results.classList.remove('hidden');
      if (!g.ok) { results.appendChild(h('div.status.bad', icon('alert', '', 16), h('div', g.error))); return; }
      g.results.forEach((r, i) => results.appendChild(h('div.check.' + (r.pass ? 'pass' : 'fail'), { style: { '--i': i } },
        h('span.mark', r.pass ? icon('check', '', 14) : icon('x', '', 14)), h('div', h('code', r.input === '' ? '(empty)' : JSON.stringify(r.input)), h('div.xs.muted', r.expect + ' · ' + r.detail)), h('span.badge' + (r.pass ? '.ok' : '.bad'), r.pass ? 'pass' : 'fail'))));
      if (g.passed) {
        const first = ctx.progress.markDone(l.id);
        results.appendChild(h('div.status.ok', { style: { marginTop: '4px' } }, icon('trophy', '', 18), h('div', h('b', 'Challenge complete. '), first ? 'Lesson marked as done.' : 'Nice, you solved it again.')));
        if (first) { C.confetti(card); C.toast('Lesson complete', 'ok'); }
      } else results.appendChild(h('div.status.warn', { style: { marginTop: '4px' } }, icon('info', '', 16), h('div', 'Not yet. Read the failing cases, adjust your pattern and check again. Need a nudge? Use the hint.')));
    }

    card.appendChild(h('div.card-h', icon('trophy', '', 16), h('div.card-t', 'Challenge')));
    card.appendChild(h('p', { style: { marginBottom: '10px', fontWeight: 600 } }, ch.prompt));
    card.appendChild(pi.el);
    card.appendChild(h('div.row.wrap', { style: { marginTop: '10px' } },
      h('button.btn.primary', { on: { click: check } }, icon('check', '', 18), 'Check my answer'),
      h('button.btn', { on: { click: () => { hintBox.classList.remove('hidden'); clear(hintBox); hintBox.appendChild(h('div.callout.tip.prose', { style: { display: 'flex', gap: '10px', padding: '10px 12px', borderRadius: 'var(--r-sm)', background: 'var(--info-soft)', borderLeft: '3px solid var(--info)' } }, icon('sparkle', '', 18), h('div', ch.hint))); } } }, icon('sparkle', '', 16), 'Hint'),
      h('button.btn.ghost', { on: { click: showSolution } }, icon('eye', '', 16), 'Show solution')));
    card.appendChild(h('div', { style: { marginTop: '10px' } }, hintBox));
    card.appendChild(results);
    card.appendChild(verdict);

    async function showSolution() {
      const yes = await C.confirmDialog({ title: 'Show the solution?', message: 'Trying a bit longer usually teaches more. You can always peek.', confirmLabel: 'Show solution' });
      if (!yes) return;
      pi.set({ pattern: ch.solution, flags: ch.flags || pi.get().flags }, true);
      check();
    }
    return card;
  }

  render();
  return { el: h('div', body), destroy() { scope.dispose(); ctx.setSubtitle('Regex Studio'); } };
}

module.exports = { create };
