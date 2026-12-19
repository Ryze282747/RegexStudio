'use strict';
/**
 * Theme management. Preference is auto | dark | light. In "auto" the UI follows
 * the host (Acode) colours through CSS variables and picks a light or dark
 * accent tone by measuring the host background. Detection is best effort and
 * falls back to the OS colour scheme.
 */

function parseColor(str) {
  if (!str) return null;
  str = String(str).trim();
  let m = /^#([0-9a-f]{3,8})$/i.exec(str);
  if (m) {
    let x = m[1];
    if (x.length === 3 || x.length === 4) x = x.split('').map((c) => c + c).join('');
    return { r: parseInt(x.slice(0, 2), 16), g: parseInt(x.slice(2, 4), 16), b: parseInt(x.slice(4, 6), 16) };
  }
  m = /^rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)(?:[,\s/]+([\d.]+%?))?/i.exec(str);
  if (m) {
    if (m[4] !== undefined && parseFloat(m[4]) === 0) return null; // fully transparent
    return { r: +m[1], g: +m[2], b: +m[3] };
  }
  return null;
}

function luminance(c) {
  const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
}

function hostBackground() {
  try {
    const cs = getComputedStyle(document.documentElement);
    const v = cs.getPropertyValue('--secondary-color') || cs.getPropertyValue('--primary-color');
    let c = parseColor(v);
    if (c) return c;
    c = parseColor(getComputedStyle(document.body).backgroundColor);
    return c;
  } catch (e) { return null; }
}

function detectTone(pref) {
  if (pref === 'dark' || pref === 'light') return pref;
  const c = hostBackground();
  if (c) return luminance(c) < 0.4 ? 'dark' : 'light';
  try { if (window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches) return 'light'; } catch (e) { /* ignore */ }
  return 'dark';
}

function applyTheme(root, settings) {
  root.dataset.theme = settings.theme;
  root.dataset.tone = detectTone(settings.theme);
  root.dataset.motion = settings.animations === 'auto' ? 'auto' : settings.animations === 'off' ? 'off' : 'on';
}

/** Re-detect when the host theme changes (Acode swaps CSS variables on the document). */
function watchHost(onChange, scope) {
  if (typeof MutationObserver === 'undefined') return;
  let timer = null;
  const mo = new MutationObserver(() => { clearTimeout(timer); timer = setTimeout(onChange, 250); });
  try {
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['style', 'class', 'data-theme', 'theme'] });
    if (document.body) mo.observe(document.body, { attributes: true, attributeFilter: ['style', 'class', 'theme'] });
  } catch (e) { return; }
  scope.add(() => { clearTimeout(timer); mo.disconnect(); });
}

function motionEnabled(root) {
  const m = root.dataset.motion;
  if (m === 'off') return false;
  if (m === 'auto') {
    try { return !(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return true; }
  }
  return true;
}

module.exports = { applyTheme, detectTone, watchHost, parseColor, luminance, motionEnabled };
