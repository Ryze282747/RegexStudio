# Architecture

`src/main.js` boots the plugin; everything else is a module that is bundled into one `main.js` by `scripts/build.js` (no dependencies; CSS is inlined).

```
src/
  main.js              plugin lifecycle, commands, duplicate-init guard
  acode/integration.js every Acode API, feature-probed (sidebarApps, newEditorFile custom tab, commands, fs, fileBrowser, editor); ui/launcher.js is the sidebar panel. Mount order: tab, sidebar panel, full-screen page
  core/                UI-free and unit-tested
    parser.js          tokenizer + recursive-descent parser for JS regex (Annex B and u/v modes)
    engine.js          flags, validation, collectMatches / replaceText (worker-safe), GetSubstitution
    explain.js         AST -> readable entries
    diagnostics.js     syntax errors vs heuristics, backtracking risk
    runner.js          sync path or Web Worker with timeout and termination, result cache
    highlight.js       match/group/token segmentation
  modules/             storage, settings, patterns, history, import/export, compare, generator, workspace, progress, literal, events
  data/                library (templates) and lessons
  ui/                  dom helpers, theme, components, app shell/router, panes, views, style.css
```

Rules the code follows:

- Core modules never touch the DOM, so they run under `node --test`.
- Regex input is untrusted. It is never passed to `eval` or `Function`. Matching runs through native `RegExp`; risky patterns or long inputs go to a worker that is terminated on timeout.
- Views are `create(ctx, params) -> { el, destroy?, onShow? }` and are loaded lazily by the router.
- Storage is namespaced (`regexstudio:v1:`), validated on read; corrupt values are quarantined under `<key>.corrupt` rather than crashing.
- The user's source file is read-only unless the user taps an explicit insert action.
