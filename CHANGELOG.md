# Changelog

## 1.0.0 (integration revision)

- Regex Studio no longer takes over the screen. A sidebar icon opens a launcher panel; **Open workspace** opens Regex Studio as a tab in the editor area (`acode.newEditorFile` custom tab). Files, explorer and other tabs stay usable.
- One instance only: repeated clicks or commands focus the existing tab. Closing the tab cleans up; reopening restores your workspace.
- Layout now adapts to the pane width (not the window), with a slimmer header in the tab.
- Fallbacks: sidebar panel if custom tabs are unavailable, full-screen page only if there is no sidebar either.
- Commands use the documented `commands` module; editor reads/inserts use the CodeMirror 6 API and never write into a different file than the one read.
- Removed use of a non-existent `editorManager.addNewFile`.
- Plugin id, author, license and `minVersionCode` unchanged.

## 1.0.0

First release.

- Tester with live matching, group colouring, match navigation and line/column positions
- Explainer built on a real tokenizer and parser, with errors reported at positions
- Tree visualizer, debugger (syntax errors kept separate from heuristics) and backtracking safeguards
- Library of 49 templates in 5 categories, each with limitations stated
- Interactive Learn section: 4 tracks, 16 lessons with graded challenges, plus a cheat sheet
- My patterns with test cases, favourites, JSON and text import/export (merge or replace)
- Compare, Replace playground, Pattern builder, History and Settings
- Animated, themed UI that follows Acode's colours; reduced-motion respected
- Acode commands: Open, Test Selected Text, Explain Selected Regex, Save Current Pattern, Open Pattern Library
