'use strict';
/**
 * Dependency-free bundler: concatenates src/**.js, src/**.css and plugin.json
 * into one self-contained dist/main.js (CommonJS-style module registry).
 * Usage: node scripts/build.js
 */
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const srcDir = path.join(root, 'src');
const dist = path.join(root, 'dist');

function walk(dir, out) {
  fs.readdirSync(dir, { withFileTypes: true }).forEach((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (/\.(js|css)$/.test(e.name)) out.push(p);
  });
  return out;
}

function minifyCss(css) {
  return css
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ')
    .replace(/\s*([{};,>])\s*/g, '$1')
    .replace(/;}/g, '}')
    .trim();
}

function build() {
  const plugin = JSON.parse(fs.readFileSync(path.join(root, 'plugin.json'), 'utf8'));
  const files = walk(srcDir, []).sort();
  const parts = [];
  const add = (id, body) => parts.push(JSON.stringify(id) + ':function(module,exports,require){\n' + body + '\n}');

  files.forEach((f) => {
    const id = path.relative(root, f).split(path.sep).join('/');
    const text = fs.readFileSync(f, 'utf8');
    if (f.endsWith('.css')) add(id, 'module.exports=' + JSON.stringify(minifyCss(text)) + ';');
    else add(id, text.replace(/^'use strict';\s*/, ''));
  });
  add('plugin.json', 'module.exports=' + JSON.stringify(plugin) + ';');

  const banner = '/*! Regex Studio ' + plugin.version + ' | ' + plugin.id + ' | MIT | offline-first, no telemetry */\n';
  const out = banner + '(function(){\n"use strict";\nvar defs={\n' + parts.join(',\n') + '\n};\nvar cache={};\n' +
    'function norm(p){var o=[];p.split("/").forEach(function(s){if(s===".."){o.pop();}else if(s&&s!=="."){o.push(s);}});return o.join("/");}\n' +
    'function resolve(from,req){var dir=from.split("/").slice(0,-1).join("/");var id=norm((dir?dir+"/":"")+req);if(defs[id])return id;if(defs[id+".js"])return id+".js";if(defs[id+"/index.js"])return id+"/index.js";throw new Error("Regex Studio: module not found: "+req+" (from "+from+")");}\n' +
    'function load(id){if(cache[id])return cache[id].exports;var m={exports:{}};cache[id]=m;defs[id].call(m.exports,m,m.exports,function(r){return load(resolve(id,r));});return m.exports;}\n' +
    'load("src/main.js");\n})();\n';

  fs.mkdirSync(dist, { recursive: true });
  fs.writeFileSync(path.join(dist, 'main.js'), out);
  return { bytes: Buffer.byteLength(out), modules: files.length + 1, version: plugin.version };
}

if (require.main === module) {
  const r = build();
  console.log('Built dist/main.js: ' + (r.bytes / 1024).toFixed(1) + ' KB, ' + r.modules + ' modules, v' + r.version);
}
module.exports = { build };
