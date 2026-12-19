#!/usr/bin/env node
'use strict';
/**
 * Builds the release plugin zip and the source zip into ./release.
 * Requires the `zip` command line tool. Run `node scripts/package.js`.
 */
const fs = require('fs');
const path = require('path');
const cp = require('child_process');

const root = path.join(__dirname, '..');
const plugin = JSON.parse(fs.readFileSync(path.join(root, 'plugin.json'), 'utf8'));
const out = path.join(root, 'release');
const stage = path.join(out, '.stage');

function rm(p) { fs.rmSync(p, { recursive: true, force: true }); }
function zip(cwd, target, args) {
  try { cp.execFileSync('zip', ['-X', '-q', '-r', target].concat(args), { cwd }); } catch (e) {
    console.error('The `zip` command is required to package the release.'); process.exit(1);
  }
}

console.log('Building...');
cp.execFileSync(process.execPath, [path.join(__dirname, 'build.js')], { stdio: 'inherit' });
console.log('Testing...');
cp.execFileSync(process.execPath, ['--test', ...fs.readdirSync(path.join(root, 'test')).filter((f) => f.endsWith('.test.js')).map((f) => path.join('test', f))], { cwd: root, stdio: 'inherit' });

rm(out); fs.mkdirSync(stage, { recursive: true });
const name = 'Regex Studio ' + plugin.version;

// 1) plugin zip: only what Acode needs at the zip root
const pdir = path.join(stage, 'plugin');
fs.mkdirSync(pdir);
fs.copyFileSync(path.join(root, 'plugin.json'), path.join(pdir, 'plugin.json'));
fs.copyFileSync(path.join(root, 'dist', 'main.js'), path.join(pdir, 'main.js'));
fs.copyFileSync(path.join(root, 'icon.png'), path.join(pdir, 'icon.png'));
fs.copyFileSync(
  path.join(root, 'README.md'),
  path.join(pdir, plugin.readme || 'README.md')
);
fs.copyFileSync(
  path.join(root, 'CHANGELOG.md'),
  path.join(pdir, plugin.changelogs || 'CHANGELOG.md')
);
const pluginZip = path.join(out, name + ' plugin.zip');
zip(pdir, pluginZip, ['.']);

// 2) source zip: everything except build output and junk
const sdir = path.join(stage, 'regex-studio');
fs.mkdirSync(sdir);
const skip = new Set(['dist', 'release', 'node_modules', '.git', '.DS_Store']);
(function copy(from, to) {
  for (const e of fs.readdirSync(from, { withFileTypes: true })) {
    if (skip.has(e.name) || e.name.endsWith('.zip')) continue;
    const a = path.join(from, e.name); const b = path.join(to, e.name);
    if (e.isDirectory()) { fs.mkdirSync(b); copy(a, b); } else fs.copyFileSync(a, b);
  }
})(root, sdir);
zip(stage, path.join(out, name + ' source.zip'), ['regex-studio']);

rm(stage);
console.log('Created:'); fs.readdirSync(out).forEach((f) => console.log('  release/' + f + '  ' + (fs.statSync(path.join(out, f)).size / 1024).toFixed(0) + ' KB'));
