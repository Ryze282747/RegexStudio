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
const { createLauncher } = require('./ui/launcher');

let booted = null; // {core, integration, app, launcher}

const ICON_NAME = 'regexstudio-icon';
// Simple "regex" glyph: asterisk over an underscore. Used as a mask in the text colour on newer Acode.
const ICON_SRC = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#f0a030" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v9M7.6 5.5l8.8 4M16.4 5.5l-8.8 4"/><path d="M5 20h3M12 20h7"/></svg>');

function start(acodeApi) {
  if (booted) return booted; // prevents duplicate initialisation
  const storage = createStorage();
  const integration = createIntegration(acodeApi, plugin.id);
  const core = createCore(storage);
  booted = { core, integration, app: null, launcher: null };
  let sidebarContainer = null;
  const bootedAt = Date.now();
  let tabFailed = false; // set when Acode refuses to create the custom tab

  function mountMode() {
    if (integration.tabSupported() && !tabFailed) return 'tab';
    if (tabFailed) return integration.inAcode ? 'page' : 'overlay';
    if (sidebarContainer) return 'panel';
    return integration.inAcode ? 'page' : 'overlay';
  }

  function release(app) {
    if (booted && booted.app === app) { app.destroy(); booted.app = null; }
    if (booted && booted.launcher) { booted.launcher.el.classList.remove('hidden'); booted.launcher.refresh(); }
  }

  /** Open the workspace (or focus the existing one). Never creates a second instance. */
  function open(opts) {
    opts = opts || {};
    const mode = mountMode();
    if (booted.app) {
      const alive = mode === 'tab' ? integration.hasTab() : mode === 'panel' ? !!booted.app.el.parentNode : integration.isOpen();
      if (alive) {
        if (opts.view) booted.app.navigate(opts.view, opts.params);
        if (mode === 'tab') integration.focusTab();
        booted.app.fit();
        return booted.app;
      }
      booted.app.destroy();
      booted.app = null;
    }
    const app = createApp(core, integration, {
      mode,
      initialView: opts.view || 'dashboard',
      initialParams: opts.params,
      overlayClose: mode === 'overlay' ? () => integration.closePage() : null,
    });
    booted.app = app;
    if (mode === 'tab') {
      const res = integration.openTab({ name: 'Regex Studio', content: app.el, onClose: () => release(app) });
      if (!res.ok) {
        // This Acode build rejected the custom tab: remember that and use the page fallback instead.
        reportError(new Error(res.error || 'tab failed'), 'openTab');
        tabFailed = true;
        booted.app = null;
        app.destroy();
        fallbackNotice('Editor tab unavailable (' + String(res.error || 'unknown').slice(0, 160) + '). Opened as a page instead.');
        return open(opts);
      }
      // Some Acode builds create the tab but ignore custom content. Verify it really mounted.
      setTimeout(() => {
        if (!booted || booted.app !== app || app.el.isConnected) return;
        integration.closeTab();
        tabFailed = true;
        booted.app = null;
        app.destroy();
        fallbackNotice('Editor tab stayed empty on this Acode version. Opened as a page instead.');
        open(opts);
      }, 700);
    } else if (mode === 'panel') {
      if (booted.launcher) booted.launcher.el.classList.add('hidden');
      sidebarContainer.appendChild(app.el);
    } else {
      integration.showPage(app.el, 'Regex Studio', () => release(app));
    }
    app.fit();
    return app;
  }

  function fallbackNotice(msg) {
    if (!integration.notify(msg)) { try { console.log('[Regex Studio] ' + msg); } catch (e) { /* ignore */ } }
  }

  function testSelection() {
    const sel = integration.getSelection();
    if (!sel) { notify('Select some text in the editor first.'); return; }
    core.workspace.set({ text: sel });
    core.ui.resultTab = 'matches';
    open({ view: 'test' });
  }

  if (integration.sidebarSupported()) {
    integration.addSidebar({
      id: 'regex-studio', title: 'Regex Studio',
      iconName: ICON_NAME, iconSrc: ICON_SRC, fallbackIcon: 'file file_type_default',
      init(container) {
        sidebarContainer = container;
        booted.launcher = createLauncher(core, {
          open, testSelection,
          openRecent: (r) => { core.workspace.load(r, { library: r.kind === 'library' }); open({ view: 'test' }); },
          hasSelection: () => !!integration.getSelection(),
        });
        container.appendChild(booted.launcher.el);
      },
      onSelected(container) {
        if (!booted) return;
        sidebarContainer = container;
        if (booted.launcher) booted.launcher.refresh();
        // Acode may re-select the last sidebar app while starting; do not pop a tab open for that.
        if (Date.now() - bootedAt < 1500) return;
        if (mountMode() === 'tab' || !booted.app) {
          // Tapping the sidebar icon opens (or focuses) the tab directly, then tucks the drawer away.
          if (open() && mountMode() === 'tab') integration.closeSidebar();
        } else booted.app.fit();
      },
    });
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
    { name: 'regex-studio:open', description: 'Regex Studio: Open', exec: () => { open(); } },
    { name: 'regex-studio:test-selection', description: 'Regex Studio: Test Selected Text', exec: () => testSelection() },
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
  try { if (b.launcher) b.launcher.dispose(); } catch (e) { reportError(e, 'stop:launcher'); }
  try { if (b.app) b.app.destroy(); } catch (e) { reportError(e, 'stop:app'); }
  try { b.integration.dispose(); } catch (e) { reportError(e, 'stop:integration'); }
  try { b.core.dispose(); } catch (e) { reportError(e, 'stop:core'); }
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
