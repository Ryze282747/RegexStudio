'use strict';
/**
 * Acode integration layer. Nothing else in the plugin touches the `acode`
 * global or `editorManager` directly.
 *
 * Every Acode API is feature-probed at runtime and guarded: if something is
 * missing in the user's Acode version the plugin falls back instead of
 * throwing. `capabilities()` reports what was actually detected and
 * Settings > About shows it.
 *
 * APIs used, with the Acode documentation page each comes from:
 *   acode.setPluginInit / setPluginUnmount        global-apis/acode        lifecycle
 *   acode.require('sidebarApps').add/remove       interface-apis/sidebar-apps   sidebar icon
 *   acode.addIcon(name, src, {monochrome})        global-apis/acode        sidebar icon image
 *   acode.newEditorFile(name, {type:'custom',     editor-components/editor-file
 *       content, hideQuickTools}) + file.makeActive() / remove() / on('close')   workspace tab
 *   acode.require('commands').addCommand/removeCommand   utilities/commands   command palette
 *   editorManager.editor (CodeMirror EditorView), .files, .activeFile, .on('switch-file')
 *   acode.require('fs'), acode.require('fileBrowser')   import / export
 *   acode.require('page' | 'WCPage'), acode.require('actionStack')   last-resort fallback only
 *
 * Custom tabs need `acode.newEditorFile` (documented as versionCode 958+). When
 * it is missing the workspace is mounted inside the sidebar panel instead, and
 * only if there is no sidebar either does the old full-screen Page/overlay get used.
 */

function createIntegration(acodeApi, pluginId) {
  const win = typeof window !== 'undefined' ? window : {};
  const registeredCommands = [];
  let removeCommandFn = null;
  let currentPage = null;
  let overlay = null;
  let tab = null; // { file, closed, handler }
  let sidebarId = null;
  let target = null; // snapshot of the last code editor the user was in
  const cleanups = [];

  function req(names) {
    if (!acodeApi || typeof acodeApi.require !== 'function') return null;
    for (let i = 0; i < names.length; i++) {
      try { const m = acodeApi.require(names[i]); if (m) return m; } catch (e) { /* try next */ }
    }
    return null;
  }
  const editorManager = () => win.editorManager || null;
  const editor = () => { const em = editorManager(); return em && em.editor ? em.editor : null; };
  /** A CodeMirror 6 EditorView has `state.doc` and `dispatch`. */
  const cmView = (ed) => (ed && ed.state && ed.state.doc && typeof ed.dispatch === 'function' ? ed : null);

  function tabSupported() { return !!(acodeApi && typeof acodeApi.newEditorFile === 'function'); }
  function sidebarSupported() { const sb = req(['sidebarApps']); return !!(sb && typeof sb.add === 'function'); }
  function commandsModule() { const m = req(['commands']); return m && typeof m.addCommand === 'function' ? m : null; }

  function capabilities() {
    const ed = editor();
    const legacyCmds = !!(ed && ed.commands && typeof ed.commands.addCommand === 'function');
    return [
      { name: 'Acode plugin API', ok: !!(acodeApi && acodeApi.setPluginInit), note: acodeApi ? 'detected' : 'running outside Acode (standalone mode)' },
      { name: 'Sidebar app', ok: sidebarSupported(), note: 'adds the Regex Studio icon to the Acode sidebar' },
      { name: 'Custom editor tab', ok: tabSupported(), note: 'opens the workspace as a tab next to your files; otherwise it opens in the sidebar panel' },
      { name: 'Command palette', ok: !!commandsModule() || legacyCmds, note: commandsModule() ? 'adds the "Regex Studio" commands' : 'using the older editor command API' },
      { name: 'Editor access', ok: !!ed, note: cmView(ed) ? 'CodeMirror editor: read the selection, insert on request' : 'send selected text to the tester' },
      { name: 'File system (fs)', ok: !!req(['fs']), note: 'import from / export to files' },
      { name: 'File browser', ok: !!req(['fileBrowser']), note: 'choose files and folders' },
      { name: 'Open export in editor tab', ok: !!(tabSupported() || req(['EditorFile', 'editorFile'])), note: 'open exports as a new unsaved tab' },
      { name: 'Clipboard', ok: !!((win.navigator && win.navigator.clipboard) || (win.cordova && win.cordova.plugins && win.cordova.plugins.clipboard)), note: 'copy / paste buttons' },
      { name: 'Web Workers', ok: typeof win.Worker !== 'undefined' && typeof win.Blob !== 'undefined', note: 'runs risky patterns off the UI thread with a timeout' },
      { name: 'Local storage', ok: (() => { try { return !!win.localStorage; } catch (e) { return false; } })(), note: 'saves patterns, settings and history' },
    ];
  }

  /* ---------------------------------------------------- editor access */
  const isOurTab = (file) => !!(tab && !tab.closed && file === tab.file);

  /**
   * Remember which code editor the user was working in. While the Regex Studio
   * tab is active the editor view is hidden, so reads use this snapshot (an
   * immutable CodeMirror state) instead of whatever view happens to be current.
   */
  function captureTarget() {
    try {
      const em = editorManager();
      if (!em || !em.editor || isOurTab(em.activeFile)) return;
      const name = em.activeFile && em.activeFile.name ? em.activeFile.name : 'current file';
      const v = cmView(em.editor);
      if (v) { target = { kind: 'cm', view: v, state: v.state, name }; return; }
      const ed = em.editor;
      target = {
        kind: 'legacy', view: ed, name,
        text: typeof ed.getValue === 'function' ? String(ed.getValue() || '') : '',
        sel: typeof ed.getCopyText === 'function' ? String(ed.getCopyText() || '') : (typeof ed.getSelectedText === 'function' ? String(ed.getSelectedText() || '') : ''),
      };
    } catch (e) { /* ignore */ }
  }
  function currentTarget() {
    const em = editorManager();
    if (!em || !em.editor) return null;
    if (!isOurTab(em.activeFile)) captureTarget();
    return target;
  }

  function getSelection() {
    try {
      const t = currentTarget();
      if (!t) return '';
      if (t.kind === 'cm') {
        const r = t.state.selection.main;
        return r.empty ? '' : t.state.doc.sliceString(r.from, r.to);
      }
      return t.sel || '';
    } catch (e) { return ''; }
  }
  function getEditorText() {
    try {
      const t = currentTarget();
      if (!t) return null;
      return { name: t.name, text: t.kind === 'cm' ? t.state.doc.toString() : t.text };
    } catch (e) { return null; }
  }
  /**
   * Inserts at the cursor of the code editor. Only called from explicit user
   * actions. Refuses if that editor no longer shows the document we read from,
   * so it can never write into a different file by accident.
   */
  function insertText(text) {
    try {
      const t = currentTarget();
      if (!t) return false;
      if (t.kind === 'cm') {
        const v = t.view;
        if (v.state.doc !== t.state.doc) return false;
        const r = v.state.selection.main;
        v.dispatch({ changes: { from: r.from, to: r.to, insert: text }, selection: { anchor: r.from + text.length }, scrollIntoView: true, userEvent: 'input' });
        t.state = v.state;
        return true;
      }
      if (typeof t.view.insert === 'function') { t.view.insert(text); return true; }
      return false;
    } catch (e) { return false; }
  }
  function hasEditor() { return !!editor(); }
  function editorTargetName() { const t = currentTarget(); return t ? t.name : null; }

  // Track the user's code editor as they move between tabs.
  (function watchEditor() {
    const em = editorManager();
    if (!em || typeof em.on !== 'function') return;
    const fn = () => captureTarget();
    try { em.on('switch-file', fn); cleanups.push(() => { try { if (em.off) em.off('switch-file', fn); } catch (e) { /* ignore */ } }); } catch (e) { /* ignore */ }
  })();

  function notify(message) {
    try { if (typeof win.toast === 'function') { win.toast(message, 3000); return true; } } catch (e) { /* ignore */ }
    return false;
  }

  /* ------------------------------------------------------------ files */
  async function pickFile() {
    const fb = req(['fileBrowser']);
    const fsMod = req(['fs']);
    if (!fb || !fsMod) return { error: 'The Acode file browser is not available in this version.' };
    try {
      const sel = await fb('file', 'Select a Regex Studio file (.json or .txt)');
      if (!sel || !sel.url) return null;
      let text = await fsMod(sel.url).readFile('utf-8');
      if (typeof text !== 'string') text = new TextDecoder('utf-8').decode(text);
      return { name: sel.name || String(sel.url).split('/').pop(), text };
    } catch (e) {
      return { error: 'Could not read the file: ' + (e && e.message ? e.message : e) };
    }
  }

  async function saveToFolder(name, text) {
    const fb = req(['fileBrowser']);
    const fsMod = req(['fs']);
    if (!fb || !fsMod) return { ok: false, error: 'The Acode file browser is not available in this version.' };
    try {
      const sel = await fb('folder', 'Choose a folder for ' + name);
      if (!sel || !sel.url) return { ok: false, cancelled: true };
      await fsMod(sel.url).createFile(name, text);
      return { ok: true, where: (sel.name || sel.url) + '/' + name };
    } catch (e) {
      return { ok: false, error: 'Could not save the file: ' + (e && e.message ? e.message : e) };
    }
  }

  /** Opens text as a new, unsaved editor tab. */
  function openInEditor(name, text) {
    try {
      if (tabSupported()) { acodeApi.newEditorFile(name, { text, isUnsaved: true }); return true; }
      const EditorFile = req(['EditorFile', 'editorFile']);
      if (typeof EditorFile === 'function') { new EditorFile(name, { text, isUnsaved: true }); return true; }
    } catch (e) { /* fall through */ }
    return false;
  }

  /** Browser fallback for environments without Acode file APIs. */
  function downloadFile(name, text, mime) {
    try {
      const blob = new Blob([text], { type: mime || 'text/plain' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = name; a.style.display = 'none';
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      return true;
    } catch (e) { return false; }
  }

  /* ------------------------------------------------- workspace tab */
  /** True while our tab exists in Acode's open file list. */
  function hasTab() {
    if (!tab || tab.closed) return false;
    const em = editorManager();
    if (em && Array.isArray(em.files) && em.files.indexOf(tab.file) < 0) { tab.closed = true; tab = null; return false; }
    return true;
  }

  /**
   * Opens `content` (an HTMLElement) as a custom editor tab, or focuses the
   * existing one. Returns { ok, existing, error }.
   */
  function openTab(opts) {
    if (!tabSupported()) return { ok: false, error: 'Custom editor tabs are not available in this Acode version.' };
    captureTarget();
    if (hasTab()) {
      try { tab.file.makeActive(); } catch (e) { /* ignore */ }
      return { ok: true, existing: true };
    }
    const em = editorManager();
    const before = em && Array.isArray(em.files) ? em.files.slice() : [];
    const makers = [
      ['newEditorFile', (o) => acodeApi.newEditorFile(opts.name, o)],
      ['EditorFile', (o) => { const EF = req(['EditorFile', 'editorFile']); if (!EF) throw new Error('EditorFile class missing'); return new EF(opts.name, o); }],
    ];
    const errors = [];
    for (let k = 0; k < makers.length; k++) {
      let file = null;
      try {
        file = makers[k][1]({ type: 'custom', content: opts.content, hideQuickTools: true, render: true });
        if (!file) throw new Error('no file returned');
        const t = { file, closed: false, handler: null };
        t.handler = () => {
          if (t.closed) return;
          t.closed = true;
          if (tab === t) tab = null;
          try { if (opts.onClose) opts.onClose(); } catch (e) { /* ignore */ }
        };
        try { if (typeof file.on === 'function') file.on('close', t.handler); } catch (e) { /* tab still works without the close hook */ }
        tab = t;
        return { ok: true, existing: false };
      } catch (e) {
        errors.push(makers[k][0] + ': ' + (e && e.message ? e.message : String(e)));
        // Never leave an empty ghost tab behind.
        try { if (file && typeof file.remove === 'function') file.remove(true); } catch (x) { /* ignore */ }
        try {
          const now = em && Array.isArray(em.files) ? em.files.slice() : [];
          now.forEach((f) => { if (before.indexOf(f) < 0 && f && typeof f.remove === 'function') { try { f.remove(true); } catch (x) { /* ignore */ } } });
        } catch (x) { /* ignore */ }
        if (k === 0 && !req(['EditorFile', 'editorFile'])) break;
      }
    }
    return { ok: false, error: errors.join(' | ') };
  }
  function focusTab() { if (hasTab()) { try { tab.file.makeActive(); return true; } catch (e) { /* ignore */ } } return false; }
  function closeTab() {
    if (!tab) return;
    const t = tab;
    tab = null; t.closed = true;
    try { if (t.file.off && t.handler) t.file.off('close', t.handler); } catch (e) { /* ignore */ }
    try { t.file.remove(true); } catch (e) { /* ignore */ }
  }

  /* ----------------------------------------------------------- sidebar */
  /**
   * spec: { id, title, iconName, iconSrc, fallbackIcon, init(container), onSelected(container) }
   * Returns true if the sidebar app was registered.
   */
  function addSidebar(spec) {
    const sb = req(['sidebarApps']);
    if (!sb || typeof sb.add !== 'function') return false;
    let cls = spec.fallbackIcon;
    try {
      if (typeof acodeApi.addIcon === 'function') { acodeApi.addIcon(spec.iconName, spec.iconSrc, { monochrome: true }); cls = spec.iconName; }
    } catch (e) { cls = spec.fallbackIcon; }
    try {
      sb.add(cls, spec.id, spec.title, spec.init, false, spec.onSelected);
      sidebarId = spec.id;
      return true;
    } catch (e) { return false; }
  }
  /**
   * Best effort: close the sidebar drawer so the tab is visible. Acode documents no
   * API for this, so it only acts when the drawer element reports itself open and
   * the built-in 'toggle-sidebar' command exists; any failure is ignored.
   */
  function closeSidebar() {
    try {
      const el = win.document && win.document.getElementById('sidebar');
      if (!el || !el.classList.contains('open')) return false;
      if (typeof acodeApi.exec === 'function') { acodeApi.exec('toggle-sidebar'); return true; }
    } catch (e) { /* ignore */ }
    return false;
  }
  function removeSidebar() {
    if (!sidebarId) return;
    try { const sb = req(['sidebarApps']); if (sb && typeof sb.remove === 'function') sb.remove(sidebarId); } catch (e) { /* ignore */ }
    sidebarId = null;
  }

  /* ------------------------------------------- full-screen page (fallback) */
  function topOffset(hostEl) {
    try { const t = hostEl.getBoundingClientRect().top; return t > 0 && t < 220 ? t : 0; } catch (e) { return 0; }
  }

  /**
   * Last-resort display for Acode builds with neither custom tabs nor sidebar
   * apps. Prefers an Acode Page; falls back to an overlay. Returns {mode, close()}.
   */
  function showPage(root, title, onHidden) {
    if (currentPage || overlay) return { mode: currentPage ? 'page' : 'overlay', existing: true, close: closePage };
    let hidden = false;
    const finish = () => { if (hidden) return; hidden = true; currentPage = null; overlay = null; removeActionStack(); if (onHidden) onHidden(); };

    const Page = req(['page', 'WCPage', 'wcPage']);
    if (typeof Page === 'function') {
      try {
        const page = Page(title);
        if (page && typeof page.show === 'function') {
          try { page.body = root; } catch (e) { /* body setter may not exist */ }
          page.show();
          page.onhide = () => { finish(); };
          if (!root.isConnected) { try { page.appendChild(root); } catch (e) { /* ignore */ } }
          if (root.isConnected) {
            currentPage = page;
            const top = topOffset(root.parentElement || root);
            if (top) root.style.top = top + 'px';
            return { mode: 'page', close: closePage };
          }
          try { page.hide(); } catch (e) { /* ignore */ }
        }
      } catch (e) { /* fall back to overlay */ }
    }
    document.body.appendChild(root);
    root.style.zIndex = '99999';
    overlay = root;
    pushActionStack(closePage);
    return { mode: 'overlay', close: closePage };

    function closePage() {
      if (currentPage) { try { currentPage.hide(); } catch (e) { /* ignore */ } finish(); }
      else if (overlay) { if (overlay.parentNode) overlay.parentNode.removeChild(overlay); finish(); }
    }
  }

  function closePage() {
    if (currentPage) { try { currentPage.hide(); } catch (e) { /* ignore */ } currentPage = null; }
    if (overlay) { if (overlay.parentNode) overlay.parentNode.removeChild(overlay); overlay = null; }
    removeActionStack();
  }
  function isOpen() { return !!(currentPage || overlay); }

  function pushActionStack(fn) {
    try { const as = req(['actionStack']); if (as && as.push) as.push({ id: pluginId, action: fn }); } catch (e) { /* ignore */ }
  }
  function removeActionStack() {
    try { const as = req(['actionStack']); if (as && as.remove) as.remove(pluginId); } catch (e) { /* ignore */ }
  }

  /* --------------------------------------------------------- commands */
  function registerCommands(list) {
    const mod = commandsModule();
    const ed = editor();
    let add; let remove;
    if (mod) { add = (c) => mod.addCommand(c); remove = (n) => mod.removeCommand(n); }
    else if (ed && ed.commands && typeof ed.commands.addCommand === 'function') { add = (c) => ed.commands.addCommand(c); remove = (n) => ed.commands.removeCommand(n); }
    else return 0;
    removeCommandFn = remove;
    let n = 0;
    list.forEach((c) => {
      try {
        const d = { name: c.name, description: c.description, exec: (view, args) => { try { captureTarget(); c.exec(view, args); } catch (e) { /* keep the palette alive */ } return true; } };
        if (c.bindKey) d.bindKey = c.bindKey;
        add(d);
        registeredCommands.push(c.name);
        n++;
      } catch (e) { /* skip this command */ }
    });
    return n;
  }
  function unregisterCommands() {
    registeredCommands.splice(0).forEach((name) => {
      try { if (removeCommandFn) removeCommandFn(name); } catch (e) { /* ignore */ }
    });
    removeCommandFn = null;
  }
  function commandNames() { return registeredCommands.slice(); }

  function dispose() {
    unregisterCommands();
    removeSidebar();
    closeTab();
    closePage();
    target = null;
    cleanups.splice(0).forEach((f) => { try { f(); } catch (e) { /* ignore */ } });
  }

  return {
    capabilities, getSelection, getEditorText, insertText, hasEditor, editorTargetName, captureTarget, notify,
    pickFile, saveToFolder, openInEditor, downloadFile,
    tabSupported, sidebarSupported, openTab, focusTab, closeTab, hasTab, addSidebar, removeSidebar, closeSidebar,
    showPage, closePage, isOpen, registerCommands, unregisterCommands, commandNames, dispose,
    get inAcode() { return !!(acodeApi && acodeApi.setPluginInit); },
  };
}

module.exports = { createIntegration };
