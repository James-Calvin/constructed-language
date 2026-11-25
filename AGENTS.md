# Agent guide

Read this before you change the repository. `README.md` covers what the app does. `ROADMAP.md` is the backlog.

## Ground rules

- **No build step and no dependencies.** Write plain browser JavaScript, HTML, and CSS. Don't add `package.json`, bundlers, frameworks, or npm packages unless the owner asks for them.
- **Never commit `private/`** or any dictionary export (`dictionary-*.md` / `dictionary-*.csv`). The repository is pushed to GitHub, and those files contain personal language data and private plans.
- **Don't edit `aws-config.js` or `CNAME`, and don't change the AWS resources they point to**, unless the owner asks.
- **Never touch the live database** while developing or testing. Tests must stub clients; they must not call AWS.

## Code structure

- Each feature module is an IIFE that publishes `window.SECRET_*` and also sets `module.exports` when it runs under Node:

  ```js
  (function (root) {
    "use strict";
    // ...
    const api = { /* ... */ };
    root.SECRET_EXAMPLE = api;
    if (typeof module !== "undefined" && module.exports) module.exports = api;
  })(typeof window !== "undefined" ? window : globalThis);
  ```

  A module that depends on another uses `require("./x.js")` under Node and `root.SECRET_X` in the browser. Follow the existing modules.
- Pages load scripts through `auth.js`. Each page lists them as `<script type="application/x-protected-script" data-protected-src="...">` placeholders, loaded **in document order** after sign-in. A new module must go in every page that uses it, before the scripts that depend on it.
- Large page controllers are `script.js` (generator), `dictionary.js`, `flashcards.js`, `meanings.js`, `settings.js`, and `word-building.js`. Put new logic in a small, testable module rather than growing these files.
- All shared data lives in a single DynamoDB table. Records are keyed by `rowId` + `timestamp` and told apart by payload fields (`conceptData`, `noteData`, `lexemeData`, `relationshipData`, `recipeData`, `recordType`, ...). `meaning-requests.js` `groupWords()` turns raw rows into dictionary words.
- Writes are conditional, to detect conflicts between the two collaborators. Don't replace them with blind puts. After a write, keep `dictionary-cache.js` correct: record confirmed writes, and invalidate the cache after uncertain or partial ones.
- `cooperative-refresh.js` polls every 30 seconds. Refreshes must not disturb active editing, cursor position, filters, or scroll position.
- User-entered text (words, definitions, notes) must never be inserted as HTML. Escape it, or use `textContent`.

## Tests

- Tests are `tests/*.test.cjs`, run directly with Node and using `node:assert/strict`. `tests/building-dom.cjs` provides a minimal fake DOM.
- After every change, run all the tests and confirm they pass:

  ```sh
  for f in tests/*.test.cjs; do node "$f" || echo "FAILED: $f"; done
  ```

- Add or update tests next to the module you change. UI tests may read the HTML files to check element IDs and script references.

## Workflow

- Commit messages are short and imperative (e.g. `Add card swiping`), with no body unless one is needed.
- When a change completes or alters a roadmap item, update `ROADMAP.md`. Mark an item `[x]` only once its behavior is implemented and verified.
- Live AWS checks and desktop/mobile browser checks are manual. Say so; don't claim them as verified.
