'use strict';
/** Small DOM helpers shared by every view. No framework. */

const SVG_NS = 'http://www.w3.org/2000/svg';

/**
 * h('div.card#id', {class:'x', on:{click}}, child, ...) -> HTMLElement
 * Children may be strings, numbers, Nodes, arrays or null/false (ignored).
 */
function h(tagSpec, props) {
  const m = /^([a-zA-Z][a-zA-Z0-9]*)?((?:[.#][\w-]+)*)$/.exec(tagSpec) || [];
  const tag = m[1] || 'div';
  const el = document.createElement(tag);
  (m[2] || '').replace(/([.#])([\w-]+)/g, (all, kind, name) => {
    if (kind === '#') el.id = name; else el.classList.add(name);
    return all;
  });
  let start = 1;
  if (props && typeof props === 'object' && !(props instanceof Node) && !Array.isArray(props)) {
    start = 2;
    Object.keys(props).forEach((k) => {
      const v = props[k];
      if (v === undefined || v === null || v === false) return;
      if (k === 'class') String(v).split(/\s+/).filter(Boolean).forEach((c) => el.classList.add(c));
      else if (k === 'style' && typeof v === 'object') Object.keys(v).forEach((s) => { if (s.indexOf('--') === 0) el.style.setProperty(s, v[s]); else el.style[s] = v[s]; });
      else if (k === 'on') Object.keys(v).forEach((ev) => el.addEventListener(ev, v[ev]));
      else if (k === 'dataset') Object.keys(v).forEach((d) => { el.dataset[d] = v[d]; });
      else if (k === 'html') el.innerHTML = v;
      else if (k === 'value') el.value = v;
      else if (k === 'checked' || k === 'disabled' || k === 'selected' || k === 'readOnly' || k === 'hidden') el[k] = !!v;
      else if (v === true) el.setAttribute(k, '');
      else el.setAttribute(k, v);
    });
  }
  append(el, Array.prototype.slice.call(arguments, start));
  return el;
}

function append(el, children) {
  children.forEach((c) => {
    if (c === null || c === undefined || c === false) return;
    if (Array.isArray(c)) append(el, c);
    else if (c instanceof Node) el.appendChild(c);
    else el.appendChild(document.createTextNode(String(c)));
  });
  return el;
}

function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); return el; }

function svg(inner, cls, size) {
  const s = document.createElementNS(SVG_NS, 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('width', size || 20);
  s.setAttribute('height', size || 20);
  s.setAttribute('fill', 'none');
  s.setAttribute('stroke', 'currentColor');
  s.setAttribute('stroke-width', '2');
  s.setAttribute('stroke-linecap', 'round');
  s.setAttribute('stroke-linejoin', 'round');
  s.setAttribute('aria-hidden', 'true');
  s.setAttribute('focusable', 'false');
  if (cls) s.setAttribute('class', cls);
  s.innerHTML = inner;
  return s;
}

function debounce(fn, ms) {
  let t = null;
  const d = function debounced() {
    const args = arguments;
    const self = this;
    clearTimeout(t);
    if (!ms) { fn.apply(self, args); return; }
    t = setTimeout(() => { t = null; fn.apply(self, args); }, ms);
  };
  d.cancel = () => { clearTimeout(t); t = null; };
  d.flush = () => { /* not needed */ };
  return d;
}

/** Collects timers/listeners so a view can release everything at once. */
function createScope() {
  const cleanups = [];
  let disposed = false;
  return {
    get disposed() { return disposed; },
    timeout(fn, ms) { const t = setTimeout(() => { if (!disposed) fn(); }, ms); cleanups.push(() => clearTimeout(t)); return t; },
    interval(fn, ms) { const t = setInterval(() => { if (!disposed) fn(); }, ms); cleanups.push(() => clearInterval(t)); return t; },
    listen(target, ev, fn, opts) { target.addEventListener(ev, fn, opts); cleanups.push(() => target.removeEventListener(ev, fn, opts)); },
    add(fn) { if (disposed) { try { fn(); } catch (e) { /* ignore */ } } else cleanups.push(fn); },
    debounce(fn, ms) { const d = debounce(fn, ms); cleanups.push(d.cancel); return d; },
    dispose() { disposed = true; while (cleanups.length) { try { cleanups.pop()(); } catch (e) { /* ignore */ } } },
  };
}

function copyText(text) {
  const done = (ok) => ok;
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText && window.isSecureContext !== false) {
      return navigator.clipboard.writeText(text).then(() => true, () => legacyCopy(text));
    }
  } catch (e) { /* fall through */ }
  return Promise.resolve(done(legacyCopy(text)));
}

function legacyCopy(text) {
  try {
    if (window.cordova && window.cordova.plugins && window.cordova.plugins.clipboard) {
      window.cordova.plugins.clipboard.copy(text);
      return true;
    }
  } catch (e) { /* fall through */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;top:-1000px;opacity:0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand && document.execCommand('copy');
    document.body.removeChild(ta);
    return !!ok;
  } catch (e) { return false; }
}

function readClipboard() {
  try {
    if (navigator.clipboard && navigator.clipboard.readText) return navigator.clipboard.readText().catch(() => cordovaPaste());
  } catch (e) { /* fall through */ }
  return cordovaPaste();
}
function cordovaPaste() {
  return new Promise((resolve) => {
    try {
      if (window.cordova && window.cordova.plugins && window.cordova.plugins.clipboard) {
        window.cordova.plugins.clipboard.paste((t) => resolve(t || ''), () => resolve(null));
        return;
      }
    } catch (e) { /* ignore */ }
    resolve(null);
  });
}

function timeAgo(ts) {
  const s = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (s < 45) return 'just now';
  if (s < 3600) return Math.round(s / 60) + ' min ago';
  if (s < 86400) return Math.round(s / 3600) + ' h ago';
  if (s < 86400 * 30) return Math.round(s / 86400) + ' d ago';
  return new Date(ts).toLocaleDateString();
}

function plural(n, one, many) { return n + ' ' + (n === 1 ? one : (many || one + 's')); }

function truncate(s, n) { s = String(s); return s.length > n ? s.slice(0, n - 1) + '…' : s; }

/** Visible form of whitespace for lists of matched text. */
function visible(s) {
  return String(s).replace(/\n/g, '↵').replace(/\r/g, '␍').replace(/\t/g, '→').replace(/ /g, '·');
}

module.exports = { h, clear, svg, debounce, createScope, copyText, readClipboard, timeAgo, plural, truncate, visible, append };
