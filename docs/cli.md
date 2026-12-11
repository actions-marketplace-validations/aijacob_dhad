# CLI reference

```text
dhad <url|file|folder|-> [more targets] [options]   audit pages
dhad pair <english> <arabic> [options]               compare two language versions of a page
dhad fix <file.html...> [--write | --check]          apply the safe markup fixes
dhad logical <file.css...> [--write | --check]       convert left/right CSS to logical properties
dhad mcp                                             run as an MCP server over stdio
dhad rules                                           list every rule
dhad explain <DH-ID>                                 what a rule checks and how to fix it (DH-D11 or D11)
dhad init                                            add a GitHub workflow and dhad.config.json
```

Run it without installing: `npx github:aijacob/dhad <target>`. Node 20 or newer. No dependencies.

## Audit

A target is a URL, an HTML file, a folder (its `index.html` is read), or `-` for standard input. Several targets can be given at once.

| Option | What it does |
|---|---|
| `--format text\|json\|md\|sarif\|github` | Output on stdout. `github` prints workflow annotations. Default `text`. |
| `--report <file>` | Also write a report. Format from the extension: `.html`, `.md`, `.json`, `.sarif`. With several pages, `.html` is one site report: average score, a table of pages, and the issues that repeat across pages. |
| `--min-score <n>` | Exit 1 if any page scores below `n`. |
| `--fail-on high\|medium\|low` | Exit 1 on any finding at this level or worse. |
| `--ignore <ids>` | Skip rules, comma separated. |
| `--severity ID=level` | Change one rule's level: `high`, `medium`, `low` or `info` (`info` costs no points). Repeatable. |
| `--pair` | With one URL: find the other language version through hreflang and compare the two (see `dhad pair`). |
| `--sitemap <url>` | Take pages from a sitemap (sitemap indexes are followed). Use with `--match <regex>` and `--limit <n>` (default 20). |
| `--render` | Run the page's JavaScript in headless Chromium first, then audit the rendered DOM. Needs Playwright in the project (`npm i -D playwright && npx playwright install chromium`). `DHAD_CHROMIUM=/path/to/chrome` uses an existing Chromium with `playwright-core`. Line numbers then refer to the rendered DOM. |
| `--baseline <file>` | Report only findings that are not in the baseline. The first run writes it. Scores stay real; `--fail-on` looks at new findings only. |
| `--update-baseline` | Rewrite the baseline with the current findings. |
| `--badge <file.svg>` | Write a score badge for the lowest-scoring page. |
| `--root <dir>` | Site root for stylesheets linked as `/css/site.css` when auditing files. |
| `--no-css` | Do not read linked stylesheets. |
| `--no-alternates` | Do not fetch hreflang alternates (skips DH-S08 to DH-S10). |
| `--config <file>` | Config file. `dhad.config.json` in the current folder is read automatically. |
| `--verbose` | Show every example instead of the first three. |
| `--no-color` | Plain output. `NO_COLOR` and `FORCE_COLOR` are respected. |

Exit codes: `0` passed, `1` a threshold failed, a page answered with an HTTP error (4xx or 5xx), or a page failed to load while others succeeded, `2` usage or load error.

### Config file

```json
{
  "targets": ["dist/ar/index.html", "dist/ar/contact/index.html"],
  "ignore": ["DH-T09"],
  "severity": { "DH-L01": "low" },
  "failOn": "high",
  "minScore": 70,
  "root": "dist"
}
```

Command-line options win over the file.

### Ignoring a rule on one page

```html
<!-- dhad-ignore DH-S05 DH-T09 -->
```

### In GitHub Actions

When `GITHUB_ACTIONS=true`, text output also prints annotations for the pull request, appends a Markdown summary to the job, and writes `score` and `grade` to `GITHUB_OUTPUT`. Set `DHAD_ANNOTATE=0` to turn the annotations off.

## Pair

```bash
dhad pair https://example.com/en/pricing https://example.com/ar/pricing
dhad pair en.html ar.html --report pair.html
```

The page with more Arabic script is treated as the Arabic side, whatever the order. Checks: numbers and prices (Arabic-Indic digits are converted first), phone, WhatsApp and email links, headings, buttons, form fields, images, copy volume, titles and descriptions, social links, and whether each page lists the other in hreflang. Accepts `--format text|json|md`, `--report`, `--min-score` and `--fail-on`.

## Fix

```bash
dhad fix page.html            # print the fixed HTML (or: cat page.html | dhad fix -)
dhad fix page.html --check    # list the fixes; exit 1 if there are any
dhad fix dist/ar/*.html --write
```

Applies only fixes whose right answer does not depend on taste:

| Rule | Fix |
|---|---|
| DH-D01, DH-D02 | `lang="ar"` and `dir="rtl"` on `<html>` of an Arabic page, when missing |
| DH-T12 | `<meta charset="utf-8">` when no charset is declared |
| DH-F01 | `dir="ltr"` on email, URL, phone and password inputs in RTL forms |
| DH-D11 | `dir="ltr"` on `tel:` links and `<bdi dir="ltr">` around phone numbers in RTL text |
| DH-S12 | `lang="en"` or `lang="ar"` on the language switcher link |
| DH-T08 | Persian digits in Arabic text to Arabic-Indic digits |
| DH-T10 | Latin commas, semicolons and question marks between Arabic words to ، ؛ ؟ |

It never changes an existing `lang` or `dir`, copy, CSS, hreflang or canonical URLs: those are listed as left for you. Text fields (DH-F02) are listed too: `dir="auto"` needs a CSS line as well, or an empty field shows its Arabic placeholder on the left in some browsers. `--no-text` skips the two text fixes. Running it twice changes nothing the second time. With `--write`, it prints the score before and after.

## Logical

```bash
dhad logical css/site.css --check
dhad logical css/*.css --write
```

Converts `margin-left/right`, `padding-left/right`, `left`/`right`, `border-left/right` (and their width, style and colour), corner radii, `scroll-margin` and `scroll-padding`, `text-align: left/right`, `float` and `clear` to logical properties and values. It leaves rules scoped to a direction (`[dir="rtl"]`, `.rtl`, `:dir()`, `:lang(ar)`) alone, converts `left: 0; right: auto` pairs together, and never touches `left: 50%` centred with `translateX(-50%)`. Four-value `margin` and `padding` shorthands with different sides are listed for you to split by hand.

`float: inline-start` and `inline-end` need Chrome 118, Safari 15 or Firefox 55 or newer.
