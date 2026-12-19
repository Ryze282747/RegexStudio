'use strict';
/**
 * Acode integration layer. Nothing else in the plugin touches the `acode`
 * global or `editorManager` directly.
 *
 * Every Acode API is feature-probed at runtime and guarded: if something is
 * missing in the user's Acode version the plugin falls back (overlay page,
 * clipboard, browser download) instead of throwing. `capabilities()` reports
 * what was actually detected, and Settings > About shows it.
 *
 * APIs used (all via the documented plugin surface):
 *   acode.setPluginInit / setPluginUnmount      lifecycle
 *   acode.require('page' | 'WCPage')            full screen page
 *   editorManager.editor.commands.add/removeCommand   command palette
 *   editorManager.editor.getSelectedText / insert / getValue
 *   acode.require('fs'), acode.require('fileBrowser') file import / export
 *   acode.require('editorFile') or editorManager.addNewFile   open text in a new tab
 */

function createIntegration(acodeApi, pluginId) {
  const win = typeof window !== 'undefined' ? window : {};
  const registeredCommands = [];
  let currentPage = null;
  let overlay = null;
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

  function capabilities() {
    const ed = editor();
    const caps = [
      { name: 'Acode plugin API', ok: !!(acodeApi && acodeApi.setPluginInit), note: acodeApi ? 'detected' : 'running outside Acode (standalone mode)' },
      { name: 'Page component', ok: !!req(['page', 'WCPage', 'wcPage']), note: 'used to show the full-screen workspace; an in-app overlay is used otherwise' },
      { name: 'Command palette', ok: !!(ed && ed.commands && typeof ed.commands.addCommand === 'function'), note: 'adds the "Regex Studio" commands' },
      { name: 'Editor selection', ok: !!(ed && typeof ed.getSelectedText === 'function'), note: 'send selected text to the tester' },
      { name: 'File system (fs)', ok: !!req(['fs']), note: 'import from / export to files' },
      { name: 'File browser', ok: !!req(['fileBrowser']), note: 'choose files and folders' },
      { name: 'Open in editor tab', ok: !!(req(['editorFile', 'EditorFile']) || (editorManager() && typeof editorManager().addNewFile === 'function')), note: 'open exports as a new tab' },
      { name: 'Clipboard', ok: !!((win.navigator && win.navigator.clipboard) || (win.cordova && win.cordova.plugins && win.cordova.plugins.clipboard)), note: 'copy / paste buttons' },
      { name: 'Web Workers', ok: typeof win.Worker !== 'undefined' && typeof win.Blob !== 'undefined', note: 'runs risky patterns off the UI thread with a timeout' },
      { name: 'Local storage', ok: (() => { try { return !!win.localStorage; } catch (e) { return false; } })(), note: 'saves patterns, settings and history' },
    ];
    return caps;
  }

  /* ---------------------------------------------------- editor access */
  function getSelection() {
    try { const ed = editor(); return ed && ed.getSelectedText ? String(ed.getSelectedText() || '') : ''; } catch (e) { return ''; }
  }
  function getEditorText() {
    try {
      const ed = editor();
      if (!ed || !ed.getValue) return null;
      const em = editorManager();
      const name = em && em.activeFile && em.activeFile.name ? em.activeFile.name : 'current file';
      return { name, text: String(ed.getValue() || '') };
    } catch (e) { return null; }
  }
  /** Inserts at the cursor. Only called from explicit user actions. */
  function insertText(text) {
    try { const ed = editor(); if (!ed || !ed.insert) return false; ed.insert(text); return true; } catch (e) { return false; }
  }
  function hasEditor() { return !!editor(); }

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

  function openInEditor(name, text) {
    try {
      const EditorFile = req(['editorFile', 'EditorFile']);
      if (typeof EditorFile === 'function') { new EditorFile(name, { text, isUnsaved: true }); return true; }
    } catch (e) { /* try next */ }
    try {
      const em = editorManager();
      if (em && typeof em.addNewFile === 'function') { em.addNewFile(name, { text, render: true }); return true; }
    } catch (e) { /* ignore */ }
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

  /* ------------------------------------------------------------- page */
  function topOffset(hostEl) {
    try { const t = hostEl.getBoundingClientRect().top; return t > 0 && t < 220 ? t : 0; } catch (e) { return 0; }
  }

  /**
   * Show `root` full screen. Prefers an Acode Page; falls back to an overlay.
   * Returns {mode, close()}.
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
    const ed = editor();
    if (!ed || !ed.commands || typeof ed.commands.addCommand !== 'function') return 0;
    let n = 0;
    list.forEach((c) => {
      try {
        ed.commands.addCommand({ name: c.name, description: c.description, bindKey: c.bindKey || null, exec: c.exec });
        registeredCommands.push(c.name);
        n++;
      } catch (e) { /* skip this command */ }
    });
    return n;
  }
  function unregisterCommands() {
    const ed = editor();
    registeredCommands.splice(0).forEach((name) => {
      try { if (ed && ed.commands && ed.commands.removeCommand) ed.commands.removeCommand(name); } catch (e) { /* ignore */ }
    });
  }
  function commandNames() { return registeredCommands.slice(); }

  function dispose() {
    unregisterCommands();
    closePage();
    cleanups.splice(0).forEach((f) => { try { f(); } catch (e) { /* ignore */ } });
  }

  return {
    capabilities, getSelection, getEditorText, insertText, hasEditor, notify,
    pickFile, saveToFolder, openInEditor, downloadFile,
    showPage, closePage, isOpen, registerCommands, unregisterCommands, commandNames, dispose,
    get inAcode() { return !!(acodeApi && acodeApi.setPluginInit); },
  };
}

module.exports = { createIntegration };
