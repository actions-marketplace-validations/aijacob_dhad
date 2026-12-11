# Contributing

Thanks for helping make Arabic websites work properly.

## Reporting a false positive

The most useful contribution. Open an issue with the rule id, the URL or a minimal HTML snippet that triggers it, and why it is not a problem. A finding that is wrong costs more trust than a finding that is missing, so these get fixed first.

## Proposing a rule

A good rule:

- describes something an Arabic reader actually sees or a search engine actually does;
- can be detected from HTML and CSS without a browser, with few false positives;
- has a source when it makes a factual claim (a spec, a browser bug, Google's documentation, an established style guide);
- comes with a fix someone can apply.

## Working on the code

```bash
git clone https://github.com/aijacob/dhad && cd dhad
npm install        # ESLint only; dhad itself has no dependencies
npm test
npm run lint
node bin/dhad.js test/fixtures/broken-ar.html
```

You need Node 20 or newer. Where things live:

- `src/parse.js` reads the HTML (direction, language, blocks, labels, inputs, icons).
- `src/css.js` reads CSS and does the logical-property conversion.
- `src/rules.js` holds every rule. Each one is a small `check(context)` that returns `null` or a finding.
- `src/pair.js` compares two language versions.
- `src/fix.js` applies the safe markup fixes; `src/mcp.js` is the MCP server.
- `src/report.js` and `src/html.js` render text, Markdown, SARIF, annotations and HTML.
- `skills/dhad/` is the Claude skill; `skills/dhad/references/rules.md` documents every rule, and a test fails if a rule is missing from it.
- `scripts/build-skill.mjs` builds the standalone skill zip for releases.

When you change a rule:

1. Add a test that fails without your change, both for what should be reported and for what should not.
2. Run the rule on a few real Arabic sites and check every finding by hand.
3. Update `skills/dhad/references/rules.md`.

Keep source files free of invisible and bidi control characters; write them as `\u` escapes.
