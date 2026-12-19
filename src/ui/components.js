'use strict';
/** Reusable UI components: toasts, dialogs, sheets, tabs, overlay editors, flag bar. */
const { h, clear, createScope, copyText } = require('./dom');
const { icon } = require('./icons');
const { FLAGS, FLAG_ORDER, isFlagSupported } = require('../core/engine');
const { motionEnabled } = require('./theme');

let host = null;
let toastWrap = null;

function setHost(el) {
  host = el;
  toastWrap = h('div.toasts', { role: 'status', 'aria-live': 'polite' });
  el.appendChild(toastWrap);
}

function getHost() { return host; }

/* ---------------------------------------------------------------- toast */
function toast(message, kind, ms) {
  if (!toastWrap) return;
  const ic = kind === 'bad' ? 'alert' : kind === 'info' ? 'info' : 'check';
  const t = h('div.toast' + (kind ? '.' + kind : '.ok'), icon(ic, '', 18), h('span', String(message)));
  toastWrap.appendChild(t);
  while (toastWrap.children.length > 3) toastWrap.removeChild(toastWrap.firstChild);
  setTimeout(() => {
    t.classList.add('out');
    setTimeout(() => { if (t.parentNode) t.parentNode.removeChild(t); }, 260);
  }, ms || 2300);
}

function copyWithToast(text, label) {
  return copyText(text).then((ok) => {
    if (ok) toast((label || 'Copied') + ' to clipboard');
    else toast('Could not access the clipboard. Select the text and copy it manually.', 'bad', 3800);
    return ok;
  });
}

/* ------------------------------------------------------------- scrim/modal */
const openStack = [];
function onKey(e) {
  if (e.key === 'Escape' && openStack.length) { e.stopPropagation(); openStack[openStack.length - 1].close(); }
}

function openScrim(content, opts) {
  opts = opts || {};
  const scrim = h('div.scrim', { role: 'dialog', 'aria-modal': 'true' }, content);
  let closed = false;
  const api = {
    el: scrim,
    close(result) {
      if (closed) return;
      closed = true;
      const i = openStack.indexOf(api);
      if (i >= 0) openStack.splice(i, 1);
      if (!openStack.length) document.removeEventListener('keydown', onKey, true);
      scrim.classList.add('out');
      setTimeout(() => { if (scrim.parentNode) scrim.parentNode.removeChild(scrim); }, 170);
      if (opts.onClose) opts.onClose(result);
    },
  };
  scrim.addEventListener('mousedown', (e) => { if (e.target === scrim && !opts.persistent) api.close(); });
  scrim.addEventListener('touchstart', (e) => { if (e.target === scrim && !opts.persistent) api.close(); }, { passive: true });
  if (!openStack.length) document.addEventListener('keydown', onKey, true);
  openStack.push(api);
  host.appendChild(scrim);
  return api;
}

function closeAllDialogs() { openStack.slice().forEach((d) => d.close()); }

function modal(opts) {
  const footer = h('div.modal-f');
  let api;
  const el = h('div.modal' + (opts.wide ? '.wide' : ''),
    h('div.modal-h', h('h3', opts.title || ''), h('button.btn.ghost.icon.sm', { 'aria-label': 'Close', on: { click: () => api.close() } }, icon('x'))),
    h('div.modal-b', opts.body),
    footer);
  api = openScrim(el, { onClose: opts.onClose, persistent: opts.persistent });
  (opts.actions || []).forEach((a) => {
    footer.appendChild(h('button.btn' + (a.primary ? '.primary' : '') + (a.danger ? '.danger' : ''), {
      on: { click: () => { const r = a.onClick ? a.onClick(api) : undefined; if (a.close !== false && r !== false) api.close(a.value); } },
    }, a.icon ? icon(a.icon, '', 18) : null, a.label));
  });
  if (!(opts.actions || []).length) footer.classList.add('hidden');
  return api;
}

function confirmDialog(opts) {
  return new Promise((resolve) => {
    let result = false;
    modal({
      title: opts.title || 'Are you sure?',
      body: h('p', opts.message || ''),
      onClose: () => resolve(result),
      actions: [
        { label: opts.cancelLabel || 'Cancel' },
        { label: opts.confirmLabel || 'Confirm', primary: !opts.danger, danger: !!opts.danger, onClick: () => { result = true; } },
      ],
    });
  });
}

function promptDialog(opts) {
  return new Promise((resolve) => {
    let result = null;
    const input = opts.multiline
      ? h('textarea.input', { rows: opts.rows || 5, placeholder: opts.placeholder || '', spellcheck: 'false' })
      : h('input.input', { type: 'text', placeholder: opts.placeholder || '', spellcheck: 'false' });
    input.value = opts.value || '';
    const dlg = modal({
      title: opts.title || 'Enter a value',
      body: h('label.field', opts.label || '', input, opts.hint ? h('span.hint', opts.hint) : null),
      onClose: () => resolve(result),
      actions: [
        { label: 'Cancel' },
        { label: opts.confirmLabel || 'OK', primary: true, onClick: () => { result = input.value; } },
      ],
    });
    if (!opts.multiline) input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { result = input.value; dlg.close(); } });
    setTimeout(() => { try { input.focus(); input.select(); } catch (e) { /* ignore */ } }, 60);
  });
}

function sheet(opts) {
  let api;
  const list = h('div', (opts.items || []).filter(Boolean).map((it) => h('button.menu-item' + (it.danger ? '.danger' : ''), {
    on: { click: () => { api.close(); if (it.onClick) setTimeout(it.onClick, 120); } },
  }, icon(it.icon || 'dot', '', 22), h('span', it.label, it.sub ? h('small', it.sub) : null))));
  const el = h('div.sheet', h('div.grab'), opts.title ? h('div.modal-h', h('h3', opts.title)) : null, h('div', { style: { overflowY: 'auto' } }, list));
  api = openScrim(el, {});
  return api;
}

/* --------------------------------------------------------------- tabs */
function tabs(opts) {
  const thumb = h('span.tab-thumb');
  const buttons = {};
  let active = opts.active || opts.items[0].id;
  const el = h('div.tabs', { role: 'tablist' }, thumb, opts.items.map((it) => {
    const badge = h('span.badge' + (it.badge === undefined ? '.hidden' : ''), it.badge === undefined ? '' : String(it.badge));
    const b = h('button.tab', { role: 'tab', type: 'button', on: { click: () => { if (active !== it.id) { api.setActive(it.id); opts.onChange(it.id); } } } },
      it.icon ? icon(it.icon, '', 16) : null, h('span', it.label), badge);
    b._badge = badge;
    buttons[it.id] = b;
    return b;
  }));
  function place(animate) {
    const b = buttons[active];
    if (!b || !b.offsetWidth) return;
    if (!animate) thumb.style.transition = 'none';
    thumb.style.width = b.offsetWidth + 'px';
    thumb.style.transform = 'translateX(' + b.offsetLeft + 'px)';
    if (!animate) { thumb.offsetWidth; thumb.style.transition = ''; }
    try { b.scrollIntoView({ inline: 'nearest', block: 'nearest' }); } catch (e) { /* ignore */ }
  }
  const api = {
    el,
    setActive(id) {
      active = id;
      Object.keys(buttons).forEach((k) => { buttons[k].classList.toggle('on', k === id); buttons[k].setAttribute('aria-selected', k === id ? 'true' : 'false'); });
      place(true);
    },
    setBadge(id, n) {
      const b = buttons[id];
      if (!b) return;
      b._badge.classList.toggle('hidden', n === undefined || n === null);
      if (n !== undefined && n !== null && b._badge.textContent !== String(n)) { b._badge.textContent = String(n); b._badge.classList.remove('pop'); b._badge.offsetWidth; b._badge.classList.add('pop'); }
    },
    layout() { place(false); },
  };
  api.setActive(active);
  requestAnimationFrame(() => place(false));
  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(() => { if (!el.isConnected) { ro.disconnect(); return; } place(false); });
    ro.observe(el);
  }
  return api;
}

/* ------------------------------------------------------- overlay editor */
/**
 * Textarea with a syntax/match highlight layer underneath.
 * opts: {value, placeholder, multiline, rows, maxHeight, label, plain, onInput(value), highlight(value)->Node|null}
 */
function overlayEditor(opts) {
  const ta = h('textarea.ov-input', {
    rows: opts.rows || 1, placeholder: opts.placeholder || '', spellcheck: 'false', autocapitalize: 'off',
    autocomplete: 'off', autocorrect: 'off', 'aria-label': opts.label || 'Editor', wrap: 'soft',
  });
  const back = h('div.ov-back', { 'aria-hidden': 'true' });
  const el = h('div.ov' + (opts.plain ? '.plain' : ''), back, ta);
  ta.value = opts.value || '';
  if (opts.readOnly) ta.readOnly = true;
  const multiline = opts.multiline !== false;

  function fit() {
    ta.style.height = 'auto';
    let hgt = ta.scrollHeight + 2;
    if (opts.maxHeight && hgt > opts.maxHeight) hgt = opts.maxHeight;
    ta.style.height = hgt + 'px';
  }
  function refresh() {
    if (!opts.plain) {
      clear(back);
      const node = opts.highlight ? opts.highlight(ta.value) : null;
      if (node) back.appendChild(node); else back.appendChild(document.createTextNode(ta.value));
      back.appendChild(document.createTextNode('\u200b'));
      back.scrollTop = ta.scrollTop;
    }
  }
  function sync() { back.scrollTop = ta.scrollTop; }
  ta.addEventListener('scroll', sync, { passive: true });
  ta.addEventListener('input', () => {
    if (!multiline && /[\r\n]/.test(ta.value)) ta.value = ta.value.replace(/[\r\n]+/g, '');
    fit(); refresh();
    if (opts.onInput) opts.onInput(ta.value);
  });
  if (!multiline) ta.addEventListener('keydown', (e) => { if (e.key === 'Enter') e.preventDefault(); });
  fit(); refresh();

  return {
    el, textarea: ta,
    getValue: () => ta.value,
    setValue(v) { ta.value = v == null ? '' : String(v); fit(); refresh(); },
    refresh() { fit(); refresh(); },
    focus() { try { ta.focus(); } catch (e) { /* ignore */ } },
    setError(bad) { el.classList.toggle('bad', !!bad); },
    select(start, end) {
      try { ta.focus(); ta.setSelectionRange(start, end); } catch (e) { /* ignore */ }
    },
    revealCurrent() {
      const c = back.querySelector('.mk.cur');
      if (!c) return;
      const top = c.offsetTop;
      if (ta.scrollHeight > ta.clientHeight + 2) { ta.scrollTop = Math.max(0, top - ta.clientHeight / 3); sync(); }
      try { c.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (e) { /* ignore */ }
    },
    layout() { fit(); refresh(); },
  };
}

/* ------------------------------------------------------------- flag bar */
function flagBar(opts) {
  let flags = opts.flags || '';
  const chips = {};
  const caption = h('div.xs.muted', { style: { minHeight: '18px', marginTop: '6px' } });
  const el = h('div', h('div.row.wrap', { style: { gap: '6px' } }, FLAG_ORDER.split('').map((f) => {
    const info = FLAGS.find((x) => x.key === f);
    const supported = isFlagSupported(f);
    const c = h('button.chip.flagchip' + (supported ? '' : '.off'), {
      type: 'button', 'aria-pressed': 'false', 'aria-label': info.name + ' flag' + (supported ? '' : ' (not supported by this engine)'),
      on: { click: () => toggle(f) },
    }, f);
    chips[f] = c;
    return c;
  })), caption);

  function describe(f) {
    const info = FLAGS.find((x) => x.key === f);
    if (!isFlagSupported(f)) return f + ' (' + info.name + '): not supported by the JavaScript engine in this app.';
    return f + ' · ' + info.name + ': ' + info.desc;
  }
  function paint() {
    Object.keys(chips).forEach((k) => { const on = flags.indexOf(k) >= 0; chips[k].classList.toggle('on', on); chips[k].setAttribute('aria-pressed', on ? 'true' : 'false'); });
  }
  function toggle(f) {
    if (flags.indexOf(f) >= 0) flags = flags.replace(f, '');
    else {
      flags += f;
      if (f === 'u') flags = flags.replace('v', '');
      if (f === 'v') flags = flags.replace('u', '');
    }
    flags = FLAG_ORDER.split('').filter((x) => flags.indexOf(x) >= 0).join('');
    paint();
    caption.textContent = describe(f) + (flags.indexOf(f) >= 0 ? '' : '  (off)');
    opts.onChange(flags);
  }
  paint();
  caption.textContent = flags ? flags.split('').map((f) => FLAGS.find((x) => x.key === f).name).join(' · ') : 'No flags: first match only, case-sensitive.';
  return {
    el,
    set(next) { flags = next || ''; paint(); },
    get: () => flags,
  };
}

/* ------------------------------------------------------------ small bits */
function emptyState(o) {
  return h('div.empty', h('div.art', icon(o.icon || 'sparkle', '', 30)), h('b', o.title), h('p.sm', o.text || ''),
    o.action ? h('button.btn.primary', { on: { click: o.action.onClick } }, o.action.icon ? icon(o.action.icon, '', 18) : null, o.action.label) : null,
    o.action2 ? h('button.btn.ghost', { on: { click: o.action2.onClick } }, o.action2.label) : null);
}

function switchEl(checked, onChange, label) {
  const input = h('input', { type: 'checkbox', checked: !!checked, 'aria-label': label || 'toggle', on: { change: () => onChange(input.checked) } });
  return h('label.switch', input, h('i'));
}

function countUp(el, to, ms) {
  const root = host;
  if (!root || !motionEnabled(root) || to < 2) { el.textContent = String(to); return; }
  const start = performance.now();
  const dur = ms || 700;
  function step(now) {
    const t = Math.min(1, (now - start) / dur);
    const eased = 1 - Math.pow(1 - t, 3);
    el.textContent = String(Math.round(to * eased));
    if (t < 1 && el.isConnected) requestAnimationFrame(step); else el.textContent = String(to);
  }
  requestAnimationFrame(step);
}

function ring(pct, label) {
  const r = 26;
  const c = 2 * Math.PI * r;
  const wrap = h('div.ring', { role: 'img', 'aria-label': label || pct + '%' });
  wrap.innerHTML = '<svg width="64" height="64" viewBox="0 0 64 64"><circle class="bg" cx="32" cy="32" r="' + r + '"/><circle class="fg" cx="32" cy="32" r="' + r + '" stroke-dasharray="' + c.toFixed(2) + '" stroke-dashoffset="' + c.toFixed(2) + '"/></svg>';
  const b = h('b', pct + '%');
  wrap.appendChild(b);
  const fg = wrap.querySelector('.fg');
  requestAnimationFrame(() => requestAnimationFrame(() => { fg.style.strokeDashoffset = (c * (1 - pct / 100)).toFixed(2); }));
  return wrap;
}

function confetti(container) {
  const root = host;
  if (!root || !motionEnabled(root)) return;
  const colors = ['var(--accent)', 'var(--ok)', 'var(--info)', 'var(--t-qty)', 'var(--warn)'];
  const wrap = h('div.confetti');
  for (let i = 0; i < 36; i++) {
    const ang = Math.random() * Math.PI * 2;
    const dist = 90 + Math.random() * 150;
    wrap.appendChild(h('i', { style: { '--i': i, '--x': Math.cos(ang) * dist + 'px', '--y': Math.sin(ang) * dist - 30 + 'px', '--r': (Math.random() * 720 - 360) + 'deg', background: colors[i % colors.length] } }));
  }
  container.appendChild(wrap);
  setTimeout(() => { if (wrap.parentNode) wrap.parentNode.removeChild(wrap); }, 2200);
}

/** One delegated listener gives every .btn a touch ripple. */
function installRipple(root, scope) {
  scope.listen(root, 'pointerdown', (e) => {
    const b = e.target.closest && e.target.closest('.btn');
    if (!b || b.disabled || !motionEnabled(root)) return;
    const r = b.getBoundingClientRect();
    const size = Math.max(r.width, r.height);
    const s = h('span.rip', { style: { width: size + 'px', height: size + 'px', left: e.clientX - r.left - size / 2 + 'px', top: e.clientY - r.top - size / 2 + 'px' } });
    b.appendChild(s);
    setTimeout(() => { if (s.parentNode) s.parentNode.removeChild(s); }, 600);
  }, { passive: true });
}

function section(title, ...children) {
  return h('div', h('div.card-h', h('div.card-t', title)), children);
}

module.exports = {
  setHost, getHost, toast, copyWithToast, modal, confirmDialog, promptDialog, sheet, closeAllDialogs,
  tabs, overlayEditor, flagBar, emptyState, switchEl, countUp, ring, confetti, installRipple, section, createScope,
};
