# Constructed Language Tool

A small, private web app for building a constructed language together. It generates words from configurable phonology rules, keeps a shared dictionary with an approval workflow, and offers flashcards, analytics, and dictionary downloads.

It is a static site: plain HTML, CSS, and browser JavaScript with no build step and no package dependencies. Shared data lives in AWS (DynamoDB for words and settings, Polly for pronunciation audio), accessed from the browser through a Cognito identity pool.

## Pages

| Page | What it does |
| --- | --- |
| `index.html` | Word generator. **Rules** mode uses syllable counts, starts-with/ends-with constraints, and normalization that favors underused sounds. **Current distribution** mode builds words symbol by symbol from how often each symbol follows another in saved words. |
| `dictionary.html` | Shared dictionary: Defined, Candidate, and Undefined categories, search, hearts, approvals, notes, and Markdown/CSV downloads. |
| `meanings.html` | Concepts that still need a word, and assigning words to them. |
| `flashcards.html` | Study rounds over dictionary words and shared sentence cards. |
| `settings.html` | Phonology rules: vowels, consonants, syllable patterns, and transition/ending bans. |
| `analytics.html` | Symbol-frequency charts for saved words, and a table of P(next symbol \| previous symbol). |
| `word-building.html` | Compound workbench (reachable by URL; intentionally not in the navigation). |

Every page loads `auth.js` first, which shows a sign-in screen and then loads the page's scripts. This gate only hides the interface. It does not protect the data in AWS.

## Running locally

Serve the folder over HTTP from `localhost`. The sign-in screen uses the Web Crypto API, which needs a secure context, so opening the files with `file://` won't work.

```sh
python -m http.server 8000
# then open http://localhost:8000
```

AWS settings are in `aws-config.js`. If you leave `region` or `identityPoolId` blank, AWS-backed features stay hidden.

## Tests

The tests are plain Node scripts (Node 18+) with no test runner or dependencies. Run one:

```sh
node tests/dictionary-export.test.cjs
```

Run all of them:

```sh
for f in tests/*.test.cjs; do node "$f" || echo "FAILED: $f"; done
```

The tests use a small fake DOM and in-memory stubs. They never contact AWS.

## Dictionary downloads

From the Download panel on the Dictionary page:

- **Markdown** gives a compact, classical-style dictionary with one line per word, grouped under guide letters:

  ```markdown
  ## K

  **ku** /kə/ — person; them; they
  ```

  You can add definition dates and notes. The contents can be the full Defined dictionary or the current filtered list.
- **CSV** gives the current filtered list with richer structured data: author, dates, hearts, notes, and relationships.

## Project files

- `ROADMAP.md` is the feature backlog and records what has been verified.
- `private/` is git-ignored. Use it for personal exports and planning notes that shouldn't be pushed.
