'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { createIntegration } = require('../src/acode/integration');

function mockEnv() {
  const log = { icons: [], sbAdd: [], sbRemove: [], cmdAdd: [], cmdRemove: [], tabs: [] };
  const docA = { toString: () => 'abc def' };
  const state = { doc: docA, selection: { main: { from: 4, to: 7 } } };
  state.doc.sliceString = (a, b) => 'abc def'.slice(a, b);
  const view = { state, dispatched: [], dispatch(t) { this.dispatched.push(t); } };
  const em = { files: [], activeFile: { name: 'a.js' }, editor: view, handlers: {}, on(e, f) { this.handlers[e] = f; }, off(e) { delete this.handlers[e]; } };
  global.window = { editorManager: em };
  const acode = {
    require: (n) => (n === 'sidebarApps' ? { add: (...a) => log.sbAdd.push(a), remove: (id) => log.sbRemove.push(id) } : n === 'commands' ? { addCommand: (c) => log.cmdAdd.push(c), removeCommand: (n2) => log.cmdRemove.push(n2) } : null),
    addIcon: (n, s, o) => log.icons.push([n, o]),
    newEditorFile: (name, o) => {
      const hs = {};
      const f = { name, o, on: (e, fn) => { hs[e] = fn; }, off: (e) => { delete hs[e]; }, makeActive: () => { f.active = (f.active || 0) + 1; }, remove: () => { const i = em.files.indexOf(f); if (i >= 0) em.files.splice(i, 1); if (hs.close) hs.close(); }, hs };
      em.files.push(f); log.tabs.push(f); return f;
    },
  };
  return { acode, em, view, log, docA };
}
test.afterEach(() => { delete global.window; });

test('custom tab: created once, refocused, close callback fires, reopen works', () => {
  const { acode, log } = mockEnv();
  const i = createIntegration(acode, 'x');
  assert.ok(i.tabSupported());
  let closed = 0;
  const r1 = i.openTab({ name: 'Regex Studio', content: {}, onClose: () => closed++ });
  const r2 = i.openTab({ name: 'Regex Studio', content: {}, onClose: () => closed++ });
  assert.strictEqual(log.tabs.length, 1);
  assert.ok(r1.ok && !r1.existing && r2.existing);
  assert.strictEqual(log.tabs[0].o.type, 'custom');
  assert.ok(log.tabs[0].active >= 1);
  log.tabs[0].remove();
  assert.strictEqual(closed, 1);
  assert.ok(!i.hasTab());
  i.openTab({ name: 'Regex Studio', content: {}, onClose: () => {} });
  assert.strictEqual(log.tabs.length, 2);
});

test('dispose closes tab without firing onClose twice, removes sidebar and commands', () => {
  const { acode, log } = mockEnv();
  const i = createIntegration(acode, 'x');
  assert.ok(i.addSidebar({ id: 'rs', title: 'T', iconName: 'ic', iconSrc: 'data:', fallbackIcon: 'file', init() {}, onSelected() {} }));
  assert.deepStrictEqual(log.icons[0], ['ic', { monochrome: true }]);
  assert.strictEqual(log.sbAdd[0][0], 'ic');
  assert.strictEqual(log.sbAdd[0][1], 'rs');
  i.registerCommands([{ name: 'a:b', description: 'd', exec() {} }]);
  assert.strictEqual(log.cmdAdd.length, 1);
  let closed = 0;
  i.openTab({ name: 'n', content: {}, onClose: () => closed++ });
  i.dispose();
  assert.deepStrictEqual(log.sbRemove, ['rs']);
  assert.deepStrictEqual(log.cmdRemove, ['a:b']);
  assert.strictEqual(closed, 0);
  assert.strictEqual(log.tabs[0].hs.close, undefined);
});

test('addSidebar falls back to a plain icon class without addIcon', () => {
  const { acode, log } = mockEnv();
  delete acode.addIcon;
  const i = createIntegration(acode, 'x');
  i.addSidebar({ id: 'rs', title: 'T', iconName: 'ic', iconSrc: 's', fallbackIcon: 'file file_type_default', init() {}, onSelected() {} });
  assert.strictEqual(log.sbAdd[0][0], 'file file_type_default');
});

test('tab unsupported without newEditorFile', () => {
  const { acode } = mockEnv();
  delete acode.newEditorFile;
  const i = createIntegration(acode, 'x');
  assert.ok(!i.tabSupported());
  assert.ok(!i.openTab({ name: 'n', content: {} }).ok);
});

test('editor access: selection, text, guarded insert', () => {
  const { acode, view } = mockEnv();
  const i = createIntegration(acode, 'x');
  assert.strictEqual(i.getSelection(), 'def');
  assert.strictEqual(i.getEditorText().text, 'abc def');
  assert.ok(i.insertText('Z'));
  assert.strictEqual(view.dispatched[0].changes.insert, 'Z');
});

test('insert refuses when the editor switched to another document', () => {
  const { acode, view, em } = mockEnv();
  const i = createIntegration(acode, 'x');
  i.openTab({ name: 'Regex Studio', content: {} });
  em.activeFile = em.files[em.files.length - 1]; // our tab is now the active one
  view.state = { doc: { toString: () => 'other', sliceString: () => '' }, selection: { main: { from: 0, to: 0 } } };
  assert.strictEqual(i.insertText('Z'), false);
  assert.strictEqual(view.dispatched.length, 0);
});

test('commands fall back to editor.commands and capture target on exec', () => {
  const { acode, view } = mockEnv();
  acode.require = () => null;
  const added = [], removed = [];
  view.commands = { addCommand: (c) => added.push(c), removeCommand: (n) => removed.push(n) };
  const i = createIntegration(acode, 'x');
  let ran = 0;
  i.registerCommands([{ name: 'a:b', description: 'd', exec: () => { ran++; } }]);
  assert.strictEqual(added.length, 1);
  assert.strictEqual(added[0].exec(view, {}), true);
  assert.strictEqual(ran, 1);
  i.dispose();
  assert.deepStrictEqual(removed, ['a:b']);
});
