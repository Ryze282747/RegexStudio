
# Regex Studio

**Offline regular-expression workspace, tester, debugger and learning environment for Acode.**

Write, test, understand, debug, compare and build regular expressions in one place. Explore syntax through visual explanations, inspect matching behavior, create reusable patterns, and learn regex through interactive lessons — all offline, directly inside Acode.

Regex Studio integrates into Acode through its sidebar. Open its dedicated workspace pane whenever you need regex tools while keeping Acode's existing editor and workspace accessible.

---

## Features

- **Live regex tester** - Write patterns, toggle flags, test against text, inspect matches, capture groups, positions and lengths.
- **Syntax highlighting** - Pattern editor with syntax colouring and individual flag toggles.
- **Pattern explainer** - Token-by-token plain-language explanations generated from a real parser. Select an explanation to locate its corresponding pattern section.
- **Visual syntax tree** - Explore a collapsible tree of regex structures. Select nodes to inspect their meaning and jump to their source ranges.
- **Regex debugger** - Identify actual syntax errors separately from heuristic warnings, inspect match-failure hints and detect potentially expensive backtracking patterns.
- **Pattern templates** - 49 curated regex patterns with search, categories, favourites, copy, duplicate and open-in-tester actions. Every template documents its limitations.
- **Interactive learning** - 4 learning tracks, 16 lessons, live examples, graded challenges, hints, solutions, progress tracking and a regex cheat sheet.
- **Pattern manager** - Create, edit, duplicate and delete reusable patterns with tags, categories, favourites and custom test cases. Supports import and export.
- **Pattern comparison** - Compare two regex patterns against the same text, including match agreement, capture-group differences and plain-language explanations.
- **Replacement tool** - Preview replacements using JavaScript replacement semantics, with results displayed per match.
- **Regex builder** - Configure pattern requirements and generate verified regular expressions with sample inputs and explanations.
- **Test history** - Reopen recent tests, remove individual entries, clear history and configure storage limits.
- **Settings** - Configure themes, animations, live testing, debounce, execution limits, default flags, auto-save and other preferences.
- **Sidebar integration** - Open Regex Studio directly from Acode's sidebar in its dedicated workspace pane without replacing the main editor.
- **Offline and private** - Runs locally without cloud accounts, external services or runtime dependencies.

## Screens

| Screen | What it does |
|--------|--------------|
| **Home** | Animated overview, quick actions, statistics, learning progress and recent items |
| **Tester** | Pattern editor, flag controls, live matching, capture groups, match navigation and position information |
| **Explain** | Token-by-token explanations with source highlighting |
| **Tree** | Collapsible visual syntax tree with node inspection and source navigation |
| **Debug** | Syntax diagnostics, heuristic warnings, match-failure hints and backtracking risk analysis |
| **Templates** | Browse 49 curated patterns with search, categories, favourites and limitations |
| **Learn** | Four learning tracks, 16 lessons, interactive examples, challenges, hints and solutions |
| **My Patterns** | Personal regex collection with CRUD operations, tags, categories, favourites, test cases and import/export |
| **Compare** | Side-by-side pattern comparison, match agreement and group differences |
| **Replace** | JavaScript-compatible replacement with per-match previews |
| **Builder** | Generate regex patterns from configurable requirements and verify them using samples |
| **History** | Recent tests with reopen, delete and clear actions |
| **Settings** | Theme, animations, live mode, debounce, limits, default flags and persistence options |

---

## Sidebar Integration

Regex Studio integrates directly into Acode's workspace through a dedicated sidebar icon.

Instead of replacing Acode's entire interface or running as a separate application, Regex Studio opens inside its own workspace pane.

### How it works

1. Open Acode.
2. Locate the Regex Studio icon in the sidebar.
3. Tap the icon to open the Regex Studio workspace.
4. Use its available tools and features inside Acode.
5. Switch back to your regular editor whenever needed.

The sidebar provides convenient access to Regex Studio while keeping Acode's existing editor and other workspace functionality accessible.

## Commands

| Command | Description |
|---------|-------------|
| `Regex Studio: Open` | Opens the Regex Studio workspace inside Acode. |

---

## How to use

### 1. Open Regex Studio

1. Open Acode.
2. Find the Regex Studio icon in the sidebar.
3. Tap the icon to open its workspace pane.
4. The Regex Studio interface will appear inside Acode.

Alternatively, run **Regex Studio: Open** from the Command Palette.

### 2. Test your first regular expression

1. Open **Tester**.
2. Enter a regular expression in the pattern editor.
3. Enter the text you want to test.
4. Enable or disable the available regex flags.
5. Inspect the matching results.

For example:

```regex
\b[A-Z][a-z]+\b
```

Test it against:

```text
Hello world. Welcome to Regex Studio.
```

The tester displays matching results, including their positions, lengths and capture groups when available.

### 3. Understand a regular expression

Open **Explain** to inspect a pattern token by token.

The explainer uses the regex parser to identify the components of your expression and describe their meanings in plain language.

You can select an explanation row to locate the corresponding part of the original pattern.

### 4. Explore the syntax tree

Open **Tree** to inspect the structure of your regular expression.

The visualizer presents a collapsible syntax tree containing the parsed regex structures.

Select a node to inspect its meaning and jump to its corresponding source range.

### 5. Debug your patterns

Open **Debug** to inspect potential problems.

The diagnostic system separates:

- **Syntax errors** - Actual problems identified by the parser.
- **Heuristic warnings** - Advisory suggestions about potentially problematic patterns.
- **Match-failure hints** - Suggestions that help explain why a pattern might not match.
- **Backtracking risk** - Identifies patterns that may cause expensive matching behavior.

Syntax errors and heuristic warnings are intentionally kept separate so that suggestions are not mistaken for actual parsing failures.

### 6. Use pattern templates

Open **Templates** to explore the built-in collection of 49 regex patterns.

You can:

1. Search for a pattern.
2. Browse available categories.
3. Mark useful patterns as favourites.
4. Copy a pattern.
5. Save a copy to your personal collection.
6. Open a pattern directly in the tester.

Each template includes information about its intended use and limitations.

### 7. Learn regular expressions

Open **Learn** to access the interactive regex course.

The learning environment includes:

- 4 learning tracks.
- 16 structured lessons.
- Interactive examples.
- Graded challenges.
- Hints and solutions.
- Learning progress tracking.
- A regex cheat sheet.

Lessons include practical exercises that let you experiment with patterns and check your answers.

### 8. Manage your personal patterns

Open **My Patterns** to manage your own regex collection.

Available operations include:

- Create a pattern.
- Edit an existing pattern.
- Duplicate patterns.
- Delete patterns.
- Organize patterns using tags and categories.
- Mark patterns as favourites.
- Attach custom test cases.
- Import and export your collection.

Test cases support positive and negative expectations. Prefixing a test case with `!` indicates that the pattern must not match it.

### 9. Compare regular expressions

Open **Compare** to evaluate two patterns against the same input text.

The comparison tool provides:

- Match agreement.
- Differences between matched results.
- Capture-group differences.
- Plain-language explanations of pattern differences.

This is useful when evaluating alternative implementations of the same matching requirement.

### 10. Replace matched text

Open **Replace** to perform regex-based text replacements.

The replacement tool follows JavaScript replacement semantics and provides a per-match preview so you can inspect the expected changes before using the result.

### 11. Generate regular expressions

Open **Builder** to construct regular expressions using configurable requirements.

Instead of writing the entire expression manually, configure the available options and let the builder generate a pattern.

Generated patterns are verified using sample inputs and include an explanation of the resulting expression.

### 12. Review previous tests

Open **History** to access recent regex tests.

You can:

- Reopen previous tests.
- Delete individual history entries.
- Clear the entire history.
- Configure the maximum history size through Settings.

### 13. Configure the workspace

Open **Settings** to customize the Regex Studio experience.

| Setting | Meaning |
|---------|---------|
| **Theme** | Configure the interface appearance |
| **Animations** | Enable or disable interface animations |
| **Live mode** | Configure automatic regex testing |
| **Debounce** | Control the delay before live testing |
| **Limits** | Configure execution and input limits |
| **Default flags** | Choose the default regex flags |
| **Auto-save** | Configure automatic saving behavior |
| **History size** | Control the number of stored history entries |

---

## Regex Engine and Compatibility

Regex Studio uses JavaScript regular-expression semantics for matching and replacement.

The engine supports features including:

- Global and sticky matching.
- Unicode matching and property escapes.
- Named capture groups.
- Match indices.
- Lookahead and lookbehind.
- Character classes.
- Backreferences.
- Nested groups and quantifiers.
- Zero-length match handling.
- JavaScript-compatible replacement templates.

Some newer or proposed regex syntax may be recognized by the parser even when the underlying JavaScript regex engine does not support executing it.

Parser recognition and actual engine support are reported separately.

---

## Installation

1. Open Acode > **Plugins**.
2. Install Regex Studio from a local ZIP file.
3. Locate the Regex Studio icon in the sidebar.
4. Tap the icon to open its workspace pane.

Alternatively, build the plugin ZIP from the source repository using the development instructions below.

---

## Requirements

- Acode editor.
- Acode plugin support compatible with the plugin's required APIs.
- No external accounts or cloud services.
- No runtime dependencies.

**Development requirement:** Node.js 20+ is recommended for building, testing and packaging.

---

## Limitations

- **Acode API availability varies.** Integration APIs are feature-detected at runtime, with fallbacks where available.
- **Regex engine compatibility.** Execution follows the available JavaScript regex engine. Parser recognition does not guarantee that every syntax extension can be executed.
- **Backtracking analysis is advisory.** Risk diagnostics identify potentially problematic structures but cannot guarantee that every expensive pattern will be detected.
- **Execution limits apply.** Pattern execution is subject to configured input and execution limits to help prevent expensive matching operations.
- **Storage availability varies.** Persistence depends on the storage capabilities available in the Acode environment.

Open **Settings → About** to inspect which Acode integration capabilities were detected.

For additional technical information, see:

- `docs/DEVELOPMENT.md`
- `docs/ARCHITECTURE.md`
- `docs/REGEX_SYNTAX.md`
- `docs/USAGE.md`
- `docs/LIMITATIONS.md`

---

## Development

Clone the repository:

```bash
git clone https://github.com/Ryze282747/RegexStudio.git
cd RegexStudio
```

### Build

```bash
node scripts/build.js
```

Bundles the plugin into:

```text
dist/main.js
```

### Run tests

```bash
node --test test/*.test.js
```

Runs the automated test suite using Node.js's built-in test runner.

### Package

```bash
node scripts/package.js
```

Builds the plugin, runs the automated tests and generates the release ZIP files inside `release/`.

The packaging process requires the system `zip` command.

Expected output:

```text
release/
├── Regex Studio 1.0.0 plugin.zip
└── Regex Studio 1.0.0 source.zip
```

The plugin ZIP contains the files required for installation, while the source ZIP contains the project source files.

### Testing status

The project includes 139 automated tests covering:

- Regex engine.
- Regex parser.
- Pattern validation.
- Matching and replacement.
- Unicode handling.
- Lessons and challenges.
- Pattern library.
- Storage and persistence.
- Pattern management.
- History.
- Comparison.
- Regex generator.
- Syntax highlighting.
- Diagnostics.
- Execution runner.
- Backtracking protection.

The automated suite and headless-browser checks cover the implemented functionality.

The Acode-specific integration should also be tested on a real Acode device to verify sidebar behavior, workspace lifecycle and compatibility.

---

## Project Information

| | |
|---|---|
| **Plugin Name** | Regex Studio |
| **Plugin ID** | `dev.zylle.regexstudio` |
| **Author** | Zylle Mojica |
| **Version** | 1.0.0 |
| **License** | MIT |
| **Platform** | Acode |
| **Price** | Free |
| **GitHub** | [Ryze282747/RegexStudio](https://github.com/Ryze282747/RegexStudio) |

## Author

**Zylle Mojica**

- GitHub: [Ryze282747](https://github.com/Ryze282747)
- Acode: [Profile](https://acode.app/profile/31227)

## Other Plugins

Explore other projects by the author:

- **Acode Network Lab** - Offline educational network simulator for Acode.
- **ErrorLens** - Diagnostics and error analysis for Acode.
- **Flask LSP** - Flask-aware language server integration.
- **Flask Snippets** - Flask development snippet collection.

## Contributing

Bug reports, suggestions and feedback are welcome through the author's GitHub repository.

Contributions should preserve the project's offline-first architecture, existing functionality and compatibility goals.

## License

Regex Studio is licensed under the MIT License.

See [LICENSE](LICENSE) for the complete license text.
