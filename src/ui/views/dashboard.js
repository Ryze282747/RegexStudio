'use strict';
/** Home: animated hero, quick actions, stats, learning progress and recent activity. */
const { h, createScope, timeAgo, plural, truncate } = require('../dom');
const { icon } = require('../icons');
const C = require('../components');
const { getLibrary, getById } = require('../../data/library');
const { LESSONS } = require('../../data/lessons');
const { matchSync } = require('../../core/engine');
const { buildMatchSegments } = require('../../core/highlight');
const { tokenNode } = require('../editors');

const DEMOS = [
  { pattern: '\\b\\w+@\\w+\\.\\w+\\b', flags: 'g', text: 'Write to ann@example.com or bob@mail.org\nfor access.' },
  { pattern: '(\\d{4})-(\\d{2})-(\\d{2})', flags: 'g', text: 'Released 2024-05-17,\npatched on 2024-06-02.' },
  { pattern: '#[0-9a-f]{6}\\b', flags: 'gi', text: 'primary #FFB347\naccent #7cc4ff, bg #0d0f14' },
];

function heroDemo(scope) {
  const pat = h('div.dp');
  const txt = h('div.dt');
  const el = h('div.demo', { 'aria-hidden': 'true' }, pat, txt);
  let i = 0;
  let typed = 0;

  function paintText(d, matched) {
    txt.textContent = '';
    if (!matched) { txt.textContent = d.text; return; }
    const r = matchSync(d.pattern, d.flags, d.text);
    if (!r.ok) { txt.textContent = d.text; return; }
    buildMatchSegments(d.text, r.matches, { groups: false }).forEach((s) => {
      if (s.caret) return;
      txt.appendChild(s.match < 0 ? document.createTextNode(s.text) : h('span.mk' + (s.match % 2 ? '.alt' : ''), { style: { animationDelay: s.match * 140 + 'ms' } }, s.text));
    });
  }
  function frame() {
    const d = DEMOS[i % DEMOS.length];
    typed = 0;
    paintText(d, false);
    const reduce = !C.getHost() || C.getHost().dataset.motion === 'off' || (C.getHost().dataset.motion === 'auto' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    const step = () => {
      typed++;
      pat.textContent = '';
      pat.appendChild(h('span.delim', { style: { color: 'var(--muted)' } }, '/'));
      pat.appendChild(tokenNode(d.pattern.slice(0, typed), d.flags));
      pat.appendChild(h('span.delim', { style: { color: 'var(--muted)' } }, '/' + d.flags));
      pat.appendChild(h('span.cur'));
      if (typed < d.pattern.length) scope.timeout(step, 70);
      else { paintText(d, true); scope.timeout(() => { i++; frame(); }, 3600); }
    };
    if (reduce) {
      pat.textContent = '';
      pat.appendChild(h('span', '/')); pat.appendChild(tokenNode(d.pattern, d.flags)); pat.appendChild(h('span', '/' + d.flags));
      paintText(d, true);
      return;
    }
    scope.timeout(step, 350);
  }
  frame();
  return el;
}

function create(ctx) {
  const scope = createScope();
  const stats = ctx.patterns.stats();
  const lib = getLibrary();
  const nextId = ctx.progress.nextId();
  const nextLesson = nextId ? LESSONS.find((l) => l.id === nextId) : null;
  const pct = ctx.progress.percent();

  const hero = h('section.hero',
    h('h2', 'Understand regex, don’t just run it.'),
    h('p', 'Test patterns live, see every token explained, debug failures and learn the language, all offline inside Acode.'),
    heroDemo(scope),
    h('div.row.wrap', { style: { marginTop: '14px' } },
      h('button.btn.primary', { on: { click: () => ctx.navigate('test') } }, icon('flask', '', 18), 'Open tester'),
      h('button.btn', { on: { click: () => ctx.navigate('learn') } }, icon('book', '', 18), 'Start learning')));

  const quick = h('div.quick.stagger',
    qa('plus', 'New pattern', 'Start from a blank page', () => { ctx.workspace.reset(false); ctx.navigate('test'); }, 0),
    qa('flask', 'Test regex', 'Continue where you left off', () => ctx.navigate('test'), 1),
    qa('layers', 'Browse library', plural(lib.length, 'template'), () => ctx.navigate('library'), 2),
    qa('upload', 'Import collection', 'JSON or text file', () => ctx.navigate('patterns', { import: true }), 3),
    qa('history', 'Open recent', ctx.history.recent().length ? plural(ctx.history.recent().length, 'item') : 'Nothing opened yet', () => openRecentMenu(), 4));

  function qa(ic, t, sub, fn, i) {
    return h('button.qa', { style: { '--i': i }, on: { click: fn } }, h('span.tile-ic', icon(ic, '', 20)), h('span', t, h('small', sub)));
  }

  const statGrid = h('div.grid.c4.stagger',
    stat('Saved patterns', stats.total, 0), stat('Favorites', stats.favorites, 1),
    stat('Tested', ctx.history.count(), 2), stat('Lessons done', ctx.progress.count() + '/' + ctx.progress.total(), 3));
  function stat(label, value, i) {
    const b = h('b', '0');
    if (typeof value === 'number') C.countUp(b, value); else b.textContent = value;
    return h('div.stat', { style: { '--i': i } }, b, h('span', label));
  }

  const learnCard = h('section.card', { style: { display: 'flex', gap: '14px', alignItems: 'center' } },
    C.ring(pct, 'Course progress ' + pct + ' percent'),
    h('div.grow', h('div.card-t', 'Learn regex'),
      h('div', { style: { fontWeight: 700, margin: '2px 0' } }, nextLesson ? (ctx.progress.count() ? 'Next: ' : 'Start with: ') + nextLesson.title : 'Course complete'),
      h('div.xs.muted', nextLesson ? nextLesson.summary : 'You finished every lesson. Revisit any of them from the Learn tab.')),
    h('button.btn.primary.sm', { on: { click: () => ctx.navigate('learn', nextLesson ? { lesson: nextLesson.id } : {}) } }, nextLesson ? 'Continue' : 'Review', icon('arrowRight', '', 16)));

  /* featured templates */
  const featured = lib.filter((p) => p.featured).slice(0, 10);
  const featStrip = h('div.feat', featured.map((p) => h('button.fcard', { on: { click: () => ctx.openInTester(p, { library: true }) } },
    h('b', p.name), h('code', p.pattern), h('span.badge.accent', { style: { alignSelf: 'flex-start' } }, p.category))));

  /* recent lists */
  function listItem(ic, tone, title, sub, meta, fn, i) {
    return h('button.li', { style: { '--i': i }, on: { click: fn } }, h('span.tile-ic' + (tone ? '.' + tone : ''), icon(ic, '', 18)),
      h('div.grow', h('div.t', title), h('div.s', sub)), meta ? h('span.m', meta) : null);
  }
  function section(title, ic, nodes, emptyNode, action) {
    return h('section', h('div.card-h', icon(ic, '', 16), h('div.card-t', title), action ? h('button.btn.ghost.sm.end', { on: { click: action.fn } }, action.label) : null),
      nodes.length ? h('div.col.stagger', nodes) : emptyNode);
  }

  const saved = ctx.patterns.list().slice(0, 4);
  const favs = ctx.patterns.list().filter((p) => p.favorite).slice(0, 3);
  const libFavs = ctx.patterns.libraryFavorites().map(getById).filter(Boolean).slice(0, 3);
  const tested = ctx.history.list().slice(0, 4);
  const recent = ctx.history.recent().slice(0, 4);

  const savedSec = section('Recent patterns', 'star',
    saved.map((p, i) => listItem('star', '', p.name, truncate(p.pattern, 60), timeAgo(p.updatedAt), () => ctx.openInTester(p), i)),
    h('div.card', C.emptyState({ icon: 'star', title: 'No saved patterns yet', text: 'Save a pattern from the tester and it will show up here. Or start from a ready-made template.', action: { label: 'Browse templates', icon: 'layers', onClick: () => ctx.navigate('library') } })),
    saved.length ? { label: 'All', fn: () => ctx.navigate('patterns') } : null);

  const favSec = favs.length || libFavs.length ? section('Favorites', 'star',
    favs.map((p, i) => listItem('star', 'warn', p.name, truncate(p.pattern, 60), '', () => ctx.openInTester(p), i))
      .concat(libFavs.map((p, i) => listItem('layers', 'warn', p.name, truncate(p.pattern, 60), 'template', () => ctx.openInTester(p, { library: true }), i + favs.length))),
    null) : null;

  const testedSec = section('Recently tested', 'history',
    tested.map((e, i) => listItem('flask', 'info', truncate(e.pattern, 40), plural(e.matchCount, 'match', 'matches') + ' · /' + e.flags, timeAgo(e.time), () => {
      ctx.workspace.set({ pattern: e.pattern, flags: e.flags, text: e.text, name: '', id: null });
      ctx.navigate('test');
    }, i)),
    h('div.card', h('p.sm.muted', 'Patterns you test appear here. History stays on this device.')),
    tested.length ? { label: 'All', fn: () => ctx.navigate('history') } : null);

  const recentSec = recent.length ? section('Recently opened', 'folder',
    recent.map((r, i) => listItem(r.kind === 'library' ? 'layers' : 'star', 'ok', r.name, truncate(r.pattern, 60), timeAgo(r.time), () => {
      const rec = r.kind === 'library' ? getById(r.id) : ctx.patterns.get(r.id);
      if (rec) ctx.openInTester(rec, { library: r.kind === 'library' });
      else C.toast('That item no longer exists', 'info');
    }, i)), null) : null;

  function openRecentMenu() {
    const r = ctx.history.recent();
    if (!r.length) return C.toast('Nothing opened yet. Open a template or a saved pattern first.', 'info', 2800);
    C.sheet({
      title: 'Recently opened',
      items: r.map((x) => ({
        icon: x.kind === 'library' ? 'layers' : 'star', label: x.name, sub: truncate(x.pattern, 50),
        onClick: () => { const rec = x.kind === 'library' ? getById(x.id) : ctx.patterns.get(x.id); if (rec) ctx.openInTester(rec, { library: x.kind === 'library' }); else C.toast('That item no longer exists', 'info'); },
      })),
    });
  }

  const el = h('div.stack', hero, quick, statGrid, learnCard,
    h('section', h('div.card-h', icon('sparkle', '', 16), h('div.card-t', 'Popular templates'), h('button.btn.ghost.sm.end', { on: { click: () => ctx.navigate('library') } }, 'See all')), featStrip),
    h('div.grid.c2', h('div.stack', savedSec, favSec), h('div.stack', testedSec, recentSec)),
    h('p.xs.muted', { style: { textAlign: 'center', padding: '8px 0' } }, 'Everything runs on your device. No account, no tracking, no network.'));

  return { el, destroy() { scope.dispose(); } };
}

module.exports = { create };
