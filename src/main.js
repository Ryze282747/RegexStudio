'use strict';
/**
 * Plugin entry point. Registers the Acode lifecycle hooks, commands and the
 * launcher. All real work lives in src/ui, src/core and src/modules.
 */
const plugin = require('../plugin.json');
const { createStorage } = require('./modules/storage');
const { createIntegration } = require('./acode/integration');
const { createCore, createApp } = require('./ui/app');
const { reportError } = require('./modules/events');
const { parse: parseLiteral } = require('./modules/literal');
const style = require('./ui/style.css');

const STYLE_ID = 'regex-studio-style';
let booted = null; // {core, integration, app}

function injectStyle() {
  if (document.getElementById(STYLE_ID)) return;
  const el = document.createElement('style');
  el.id = STYLE_ID;
  el.textContent = style;
  document.head.appendChild(el);
}
function removeStyle() {
  const el = document.getElementById(STYLE_ID);
  if (el && el.parentNode) el.parentNode.removeChild(el);
}

function start(acodeApi) {
  if (booted) return booted; // prevents duplicate initialisation
  injectStyle();
  const storage = createStorage();
  const integration = createIntegration(acodeApi, plugin.id);
  const core = createCore(storage);
  booted = { core, integration, app: null };

  function open(opts) {
    opts = opts || {};
    if (booted.app) {
      if (integration.isOpen()) { if (opts.view) booted.app.navigate(opts.view, opts.params); return booted.app; }
      booted.app.destroy();
      booted.app = null;
    }
    const app = createApp(core, integration, {
      initialView: opts.view || 'dashboard',
      initialParams: opts.params,
      overlayClose: () => integration.closePage(),
    });
    booted.app = app;
    const shown = integration.showPage(app.el, 'Regex Studio', () => {
      if (booted && booted.app === app) { app.destroy(); booted.app = null; }
    });
    // In a native Acode Page the page header already has a back arrow.
    if (shown.mode === 'page') { const x = app.el.querySelector('button[aria-label="Close Regex Studio"]'); if (x) x.classList.add('hidden'); }
    return app;
  }

  function saveCurrent() {
    const ws = core.workspace.get();
    if (!ws.pattern) { notify('Nothing to save: the pattern is empty.'); return; }
    const res = core.patterns.save({ id: ws.id || undefined, name: ws.name || 'Saved from command', pattern: ws.pattern, flags: ws.flags, description: ws.description, category: ws.category, tags: ws.tags, examples: ws.text ? [{ input: ws.text.slice(0, 500) }] : [] });
    if (res.ok) { core.workspace.markSaved(res.record.id); notify('Saved "' + res.record.name + '"'); }
    else notify('Could not save: ' + res.errors.join(', '));
  }
  function notify(msg) {
    if (booted.app && booted.app.ctx) booted.app.ctx.toast(msg);
    else if (!integration.notify(msg)) { try { console.log('[Regex Studio] ' + msg); } catch (e) { /* ignore */ } }
  }

  const commands = [
    { name: 'regex-studio:open', description: 'Regex Studio: Open', exec: () => open() },
    {
      name: 'regex-studio:test-selection', description: 'Regex Studio: Test Selected Text',
      exec: () => {
        const sel = integration.getSelection();
        if (!sel) { notify('Select some text in the editor first.'); return; }
        core.workspace.set({ text: sel });
        core.ui.resultTab = 'matches';
        open({ view: 'test' });
      },
    },
    {
      name: 'regex-studio:explain-selection', description: 'Regex Studio: Explain Selected Regex',
      exec: () => {
        const sel = integration.getSelection();
        if (!sel) { notify('Select a regular expression in the editor first (a /pattern/flags literal or the bare pattern).'); return; }
        const lit = parseLiteral(sel);
        core.workspace.set({ pattern: lit.pattern, flags: lit.flags });
        core.ui.resultTab = 'explain';
        open({ view: 'test' });
      },
    },
    { name: 'regex-studio:save-pattern', description: 'Regex Studio: Save Current Pattern', exec: () => saveCurrent() },
    { name: 'regex-studio:open-library', description: 'Regex Studio: Open Pattern Library', exec: () => open({ view: 'library' }) },
  ];
  integration.registerCommands(commands);
  booted.open = open;
  booted.commands = commands;
  return booted;
}

function stop() {
  if (!booted) return;
  const b = booted;
  booted = null;
  try { if (b.app) b.app.destroy(); } catch (e) { reportError(e, 'stop:app'); }
  try { b.integration.dispose(); } catch (e) { reportError(e, 'stop:integration'); }
  try { b.core.dispose(); } catch (e) { reportError(e, 'stop:core'); }
  removeStyle();
}

if (typeof window !== 'undefined' && window.acode && typeof window.acode.setPluginInit === 'function') {
  const acodeApi = window.acode;
  acodeApi.setPluginInit(plugin.id, async () => {
    try { start(acodeApi); } catch (e) { reportError(e, 'init'); try { if (typeof window.toast === 'function') window.toast('Regex Studio failed to start: ' + e.message, 4000); } catch (x) { /* ignore */ } }
  });
  acodeApi.setPluginUnmount(plugin.id, () => stop());
} else if (typeof window !== 'undefined') {
  // Standalone (browser / dev harness) mode.
  window.RegexStudio = { start: () => start(null), stop, plugin };
}

module.exports = { start, stop, plugin };
