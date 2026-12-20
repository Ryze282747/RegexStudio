# Known limitations

- **JavaScript only.** Other flavours differ. A pattern that works here may not work elsewhere.
- **Backtracking.** JavaScript regex can take exponential time on some patterns. Regex Studio flags suspicious shapes by static analysis (a heuristic: it can miss some and flag some safe ones) and runs risky patterns in a worker with a timeout. If Workers are unavailable on a device, high-risk patterns are blocked unless you choose to run them anyway, which can freeze the screen.
- **Input limit.** Test text beyond the configured limit (default 100,000 chars) is truncated for matching only and the UI says so. Match count is also capped (default 2,000).
- **Group positions.** Exact group offsets need the `d` flag. Without it they are approximated and marked.
- **Matches don't overlap.** Like `String.prototype.matchAll`, matching continues after the end of each match.
- **Templates are not validators.** The email, URL, phone and date templates check common shapes only. Each card says what it misses. Never rely on a regex alone to verify email addresses, URLs, or anything security-relevant.
- **Debugger.** "Why didn't it match" hints are heuristics built from prefix probing. They are labelled as such and never claim certainty.
- **Acode integration was not verified on a device.** See README → Honest status.

## Acode integration

- Sidebar icon, custom tab sizing, Shadow DOM rendering and sidebar `onSelected` timing were checked against Acode's documentation and a mock, not on a real device.
- Custom tabs require `acode.newEditorFile` (documented as versionCode 958+); `minVersionCode` stays 290 and older builds use the sidebar panel.
- Acode has no documented way to close the sidebar drawer, so it may stay open after opening the tab.
- While the Regex Studio tab is active, the code editor is hidden; selection and insert use the last file you were editing.
