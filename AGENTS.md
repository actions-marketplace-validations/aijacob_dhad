# Notes for AI agents working on this repo

- dhad has no runtime dependencies. Do not add any. ESLint is the only dev dependency.
- Rules live in `src/rules.js`. Each rule is `{ id, cat, sev, title, check(ctx) }`; `check` returns `null` or `{ detail, fix, count, examples }`. The context is built in `buildContext`.
- Every rule needs a section in `skills/dhad/references/rules.md` (a test enforces it) and tests for what is reported and what is not.
- A finding must be something an Arabic reader would see or a search engine would act on. When unsure, do not report. False positives are worse than misses.
- Factual claims in messages and docs (browser behaviour, Google's rules) need a source. Do not invent numbers.
- Never put literal bidi or invisible characters (U+200B to U+200F, U+202A to U+202E, U+2066 to U+2069) in source or docs. Write them as `\u` escapes. CI checks this.
- Run `npm test` and `npm run lint` before finishing.
- Writing style for docs and messages: plain, specific, no em dashes, no hype.
