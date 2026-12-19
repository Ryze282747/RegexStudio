# Development

```
node scripts/build.js      # dist/main.js
node --test "test/*.test.js"   # quote the glob
node scripts/package.js    # release/*.zip
```

- Add a view: create `src/ui/views/<id>.js` exporting `create(ctx, params)`, register it in `VIEWS`/`TITLES` in `src/ui/app.js`.
- Add a template: append to `src/data/library.js` with limitations; `test/library.test.js` verifies the example and expected matches by running the real engine.
- Add a lesson: `src/data/lessons.js`; `test/lessons.test.js` checks that the stored solution passes its own challenge.
- Browser testing: load `dist/main.js` in any page; without `window.acode` it exposes `window.RegexStudio.start()` and `window.__b.open()` style access for a harness (`start()` returns `{ open, commands, core }`).
- Modules listed in `docs/ARCHITECTURE.md`; each has a header comment describing its interface.
