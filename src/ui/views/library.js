'use strict';
/** Library and templates: search, category chips, favourites, expandable cards. */
const { h, clear, createScope, plural, visible } = require('../dom');
const { icon } = require('../icons');
const C = require('../components');
const { CATEGORIES, search, getLibrary } = require('../../data/library');
const literal = require('../../modules/literal');
const { tokenNode } = require('../editors');

const CAT_ICON = { 'Basic Patterns': 'hash', 'Web Development': 'globe', 'Data Validation': 'shield', 'Programming': 'brackets', 'Text Processing': 'text' };

function create(ctx, params) {
  const scope = createScope();
  const ui = ctx.ui;
  if (params && params.category) ui.libraryCat = params.category;
  if (ui.libraryCat === undefined || ui.libraryCat === null) ui.libraryCat = ctx.settings.get('defaultCategory');
  let query = ui.libraryQuery || '';

  const searchIn = h('input.input', { type: 'search', placeholder: 'Search templates: email, date, url…', 'aria-label': 'Search templates', value: query });
  const chipsEl = h('div.chips', { role: 'tablist', 'aria-label': 'Categories' });
  const listEl = h('div.col.stagger');
  const countEl = h('span.xs.muted');
  const featWrap = h('div');

  function cats() {
    return [{ id: 'All', label: 'All', icon: 'layers' }, { id: '__fav', label: 'Favorites', icon: 'star' }]
      .concat(CATEGORIES.map((c) => ({ id: c, label: c, icon: CAT_ICON[c] || 'dot' })));
  }
  function paintChips() {
    clear(chipsEl);
    cats().forEach((c) => {
      const b = h('button.chip' + (ui.libraryCat === c.id ? '.on' : ''), { type: 'button', role: 'tab', 'aria-selected': ui.libraryCat === c.id ? 'true' : 'false', on: { click: () => { ui.libraryCat = c.id; paintChips(); paintList(); } } }, icon(c.icon, '', 14), c.label);
      chipsEl.appendChild(b);
    });
  }

  function paintFeatured() {
    clear(featWrap);
    if (query || ui.libraryCat !== 'All') return;
    const feat = getLibrary().filter((p) => p.featured);
    if (!feat.length) return;
    featWrap.appendChild(h('div.card-h', icon('sparkle', '', 16), h('div.card-t', 'Popular')));
    featWrap.appendChild(h('div.feat', feat.map((p) => h('button.fcard', { on: { click: () => { ui.libraryOpen = p.id; paintList(); setTimeout(() => { const t = listEl.querySelector('.tcard.open'); if (t) t.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, 60); } } },
      h('b', p.name), h('code', p.pattern), h('span.badge.accent', { style: { alignSelf: 'flex-start' } }, p.category)))));
  }

  function paintList() {
    clear(listEl);
    const items = search(query, ui.libraryCat === 'All' ? null : ui.libraryCat, ctx.patterns.libraryFavorites());
    countEl.textContent = plural(items.length, 'template');
    paintFeatured();
    if (!items.length) {
      listEl.appendChild(C.emptyState(ui.libraryCat === '__fav' && !query
        ? { icon: 'star', title: 'No favorites yet', text: 'Tap the star on any template to keep it here for quick access.', action: { label: 'Show all templates', onClick: () => { ui.libraryCat = 'All'; paintChips(); paintList(); } } }
        : { icon: 'search', title: 'No templates match', text: 'Try a shorter search or another category.', action: { label: 'Clear filters', onClick: () => { query = ''; ui.libraryQuery = ''; searchIn.value = ''; ui.libraryCat = 'All'; paintChips(); paintList(); } } }));
      return;
    }
    items.forEach((p, i) => listEl.appendChild(card(p, i)));
  }

  function card(p, i) {
    const open = ui.libraryOpen === p.id;
    const fav = ctx.patterns.isLibraryFavorite(p.id);
    const starBtn = h('button.btn.ghost.icon.sm.star' + (fav ? '.on' : ''), { 'aria-label': fav ? 'Remove from favorites' : 'Add to favorites', 'aria-pressed': fav ? 'true' : 'false',
      on: { click: (e) => { e.stopPropagation(); const on = ctx.patterns.toggleLibraryFavorite(p.id); starBtn.classList.toggle('on', on); starBtn.setAttribute('aria-pressed', on ? 'true' : 'false'); C.toast(on ? 'Added to favorites' : 'Removed from favorites', 'info', 1400); if (ui.libraryCat === '__fav' && !on) setTimeout(paintList, 250); } } }, icon('star', '', 18));
    const pv = h('div.pv', literal.format(p.pattern, p.flags));
    const head = h('button.head', { type: 'button', 'aria-expanded': open ? 'true' : 'false', on: { click: () => toggle(p.id, c) } },
      h('span.tile-ic', icon(CAT_ICON[p.category] || 'dot', '', 18)),
      h('div.grow', h('div', { style: { fontWeight: 700 } }, p.name), h('div.xs.muted', p.description), pv),
      icon('chevronDown', 'fold-chev', 18));
    const c = h('article.card.tcard' + (open ? '.open' : ''), { style: { '--i': Math.min(i, 12) } },
      h('div.row', { style: { alignItems: 'stretch' } }, h('div.grow', head), h('div', { style: { padding: '8px 6px 0 0' } }, starBtn)),
      h('div.more', h('div', open ? body(p) : null)));
    return c;
  }

  function toggle(id, c) {
    const opening = ui.libraryOpen !== id;
    // close previously open card smoothly
    const prev = listEl.querySelector('.tcard.open');
    if (prev && prev !== c) { prev.classList.remove('open'); prev.querySelector('.head').setAttribute('aria-expanded', 'false'); }
    ui.libraryOpen = opening ? id : null;
    const more = c.querySelector('.more > div');
    if (opening) {
      const p = search('', null).find((x) => x.id === id);
      clear(more); more.appendChild(body(p));
    }
    c.classList.toggle('open', opening);
    c.querySelector('.head').setAttribute('aria-expanded', opening ? 'true' : 'false');
  }

  function body(p) {
    const inner = h('div.inner');
    inner.appendChild(h('div.codeblock', tokenNode(p.pattern, p.flags), h('span.muted', '  flags: ' + (p.flags || 'none'))));
    inner.appendChild(h('div.grid.c2',
      h('div', h('div.card-t', 'Example input'), h('div.codeblock', { style: { marginTop: '6px' } }, p.example)),
      h('div', h('div.card-t', 'Expected matches'), h('div.codeblock', { style: { marginTop: '6px' } }, p.expected && p.expected.length ? p.expected.map((x) => visible(x)).join('\n') : '(no matches)'))));
    inner.appendChild(h('div', h('div.card-t', 'How it works'), h('p.sm', { style: { marginTop: '4px' } }, p.explanation)));
    inner.appendChild(h('div.limits', h('b', 'Limitations. '), p.limitations));
    if (p.tags && p.tags.length) inner.appendChild(h('div.row.wrap', { style: { gap: '6px' } }, p.tags.map((t) => h('span.badge', '#' + t))));
    inner.appendChild(h('div.row.wrap',
      h('button.btn.primary', { on: { click: () => ctx.openInTester(p, { library: true }) } }, icon('flask', '', 18), 'Use template'),
      h('button.btn', { on: { click: () => C.copyWithToast(literal.format(p.pattern, p.flags), 'Pattern copied') } }, icon('copy', '', 16), 'Copy'),
      h('button.btn', { on: { click: () => duplicate(p) } }, icon('plus', '', 16), 'Save a copy'),
      h('button.btn.ghost', { on: { click: () => ctx.openInTester(p, { library: true, tab: 'explain' }) } }, icon('text', '', 16), 'Explain')));
    return inner;
  }

  function duplicate(p) {
    const res = ctx.patterns.create({ name: p.name + ' (copy)', pattern: p.pattern, flags: p.flags, description: p.description, category: 'Custom', tags: p.tags, examples: [{ input: p.example }] });
    if (!res.ok) return C.toast(res.errors.join(' '), 'bad');
    C.toast('Saved to My patterns. Edit it freely.');
  }

  searchIn.addEventListener('input', scope.debounce(() => { query = searchIn.value; ui.libraryQuery = query; paintList(); }, 120));

  paintChips(); paintList();

  const el = h('div.stack',
    h('div.page-h', h('div.grow', h('h2', 'Templates'), h('p', 'Ready-made patterns for common jobs. Each one lists what it does not cover, because no short regex is a complete validator.'))),
    h('div.stack', searchIn, chipsEl, h('div.row', countEl)),
    featWrap, listEl);

  return {
    el,
    onShow() { if (ui.libraryOpen) { const t = listEl.querySelector('.tcard.open'); if (t) setTimeout(() => t.scrollIntoView({ block: 'center' }), 60); } },
    destroy() { scope.dispose(); },
  };
}

module.exports = { create };
