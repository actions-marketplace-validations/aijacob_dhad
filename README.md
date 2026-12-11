<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/banner-dark.png">
  <img src="assets/banner.png" alt="dhad: finds what breaks Arabic websites, and fixes what it safely can" width="100%">
</picture>

<p align="center">
  <a href="https://github.com/aijacob/dhad/actions/workflows/ci.yml"><img src="https://github.com/aijacob/dhad/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-1c1b18" alt="MIT license"></a>
  <img src="https://img.shields.io/badge/dependencies-0-1c1b18" alt="Zero dependencies">
  <img src="https://img.shields.io/badge/node-%3E%3D20-1c1b18" alt="Node 20 or newer">
  <img src="https://img.shields.io/badge/MCP-server-1c1b18" alt="MCP server">
</p>

**dhad** checks Arabic and bilingual websites for the problems Arabic readers see first: a page that renders left to right, phone numbers whose digits come out in the wrong order, arrows that point the wrong way, buttons nobody translated, hreflang that sends Arabic searchers to the English page, and prices that differ between the English and Arabic versions. Every finding comes with the line it is on and a fix, and `dhad fix` applies the mechanical ones for you.

The name is ض, the letter that gives Arabic its old name: *the language of the dhad* (لغة الضاد).

```bash
npx github:aijacob/dhad https://example.com/ar/
```

Nothing to install and no API keys. It runs as a CLI, a GitHub Action, an MCP server and a Claude skill.

<p align="center"><img src="assets/before-after.png" alt="The same Arabic landing page before and after the fixes dhad lists: the menu and button in English, faux italic, a full stop at the wrong end of an English sentence, a scrambled phone number and a backwards arrow, then all five fixed. Score 69, then 100." width="100%"></p>

**Contents:** [Why](#why) · [What it checks](#what-it-checks) · [Fix](#fix-what-can-be-fixed) · [EN/AR drift](#compare-the-english-and-arabic-versions) · [Reports](#reports-badges-and-whole-sites) · [GitHub Action](#github-action) · [Claude and MCP](#claude-skill-plugin-and-mcp-server) · [Accuracy](#how-it-stays-accurate) · [Usage](#usage)

## Why

Many Arabic websites are built in English first and translated. The words get translated. Much of the rest does not:

- `dir="rtl"` is missing, or set on a wrapper, so the page still runs left to right.
- The CSS says `margin-left` and `float: right`, so icons and indents sit on the wrong side.
- `+971 52 961 4900` shows up as `4900 961 52 971+`.
- The theme's "Submit" and "Read more" never reach the translator.
- The phone field rejects Arabic-Indic digits.
- `hreflang="ae"` targets Avestan, not the UAE.
- The Arabic page's canonical points at the English one, so it can drop out of Arabic search results.

A team that does not read Arabic rarely notices any of this, and general linters and SEO tools do not look for it. dhad does.

## What it checks

54 rules in six groups, plus 10 checks that compare the two language versions. The [rule reference](skills/dhad/references/rules.md) explains each one: what it catches, why it matters, how to fix it and when to ignore it.

| Group | Examples |
|---|---|
| **Direction and language** | Arabic page without `dir="rtl"`; `lang="en"` on Arabic text; Arabic sections inside English pages; English sentences whose full stop moves to the front; phone numbers reordered by the bidi algorithm; invalid `lang` and `dir` values |
| **Layout mirroring** | `margin-left`, `float: right`, `text-align: left` in CSS the English site shares; Tailwind `ml-4` and `text-left` in RTL content; arrow and chevron icons that are not flipped; `→` at the end of an Arabic label; CSS that forces `direction: ltr` |
| **Arabic text and type** | No Arabic font loaded; letter-spacing that breaks Arabic joining; faux italic; cramped line height; pre-shaped "presentation form" text pasted from PDFs; encoding gibberish (`Ø§Ù„`); bidi override characters; Persian digits in Arabic; two digit systems; English punctuation; tatweel stretching |
| **Translation** | The Arabic dummy text (`هذا النص هو مثال لنص`) left on the page; English buttons, labels and placeholders; English titles and descriptions; English month names in Arabic dates; untranslated paragraphs and alt text |
| **Multilingual SEO** | Invalid hreflang codes (`ae`, `en-UK`, `ar_AE`, `es-419`); relative URLs; missing self-reference and x-default; conflicts; a canonical that points at the other language; alternates that do not link back, redirect or are noindex (checked live); a switcher that drops visitors on the homepage; JSON-LD `inLanguage` and `Content-Language` that disagree; `og:locale` |
| **Forms** | Email and phone inputs that inherit RTL; free-text fields without `dir="auto"`; `pattern="[0-9]+"` that rejects Arabic-Indic digits |

`dhad rules` lists them all, and `dhad explain D11` explains any one.

## Fix what can be fixed

```bash
npx github:aijacob/dhad fix dist/ar/index.html --check    # list the fixes
npx github:aijacob/dhad fix dist/ar/*.html --write        # apply them
```

<p align="center"><img src="assets/fix.png" alt="dhad fix applying ten fixes to an Arabic landing page and raising its score from 64 to 93" width="88%"></p>

`dhad fix` makes only the changes that have one right answer, and with `--write` it prints the score before and after: `lang` and `dir` on `<html>`, `dir="ltr"` on email and phone fields, `<bdi dir="ltr">` around phone numbers, `lang` on the language switcher, a missing charset, and Persian digits and Latin punctuation inside Arabic sentences. It never touches copy, CSS, hreflang or an existing `lang` or `dir`, and it lists what it left for you. Run it twice and the second run changes nothing.

For CSS, `dhad logical` rewrites physical properties as logical ones, so one stylesheet works in both directions:

```bash
npx github:aijacob/dhad logical css/site.css --check
npx github:aijacob/dhad logical css/site.css --write
```

`margin-left` becomes `margin-inline-start`, `left` becomes `inset-inline-start`, `text-align: left` becomes `start`. Rules already scoped to `[dir="rtl"]` are left alone, `left: 0; right: auto` pairs are converted together, and `left: 50%` centred with `translateX(-50%)` is never touched, because converting it would push the element off centre in Arabic.

## Compare the English and Arabic versions

Translations drift. A price changes on the English page and nobody updates the Arabic one, or a new section ships in English only.

```bash
npx github:aijacob/dhad pair https://example.com/en/pricing https://example.com/ar/pricing

# or let dhad find the English page through hreflang
npx github:aijacob/dhad https://example.com/ar/pricing --pair
```

<p align="center"><img src="assets/pair.png" alt="dhad pair showing prices and phone numbers that differ between the English and Arabic pages" width="88%"></p>

It compares prices and other significant numbers (Arabic-Indic digits are converted first, so ٤٩٩ matches 499), phone, WhatsApp and email links, headings, calls to action, form fields, images, copy length, titles and the hreflang links between the two pages.

## Reports, badges and whole sites

```bash
npx github:aijacob/dhad https://example.com/ar/ --report dhad-report.html
npx github:aijacob/dhad --sitemap https://example.com/sitemap.xml --match /ar/ \
  --limit 30 --report site.html --badge dhad.svg
```

The HTML report is one self-contained page you can send to a client or a developer, with every finding and its fix. It follows the reader's light or dark setting and works on a phone. For several pages it becomes a site report that lists the issues shared by many pages first, since those are usually one fix in the template. Reports also come as `.md`, `.json` and `.sarif`, and `--badge` writes an SVG score badge.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/report-dark.png">
  <img src="assets/report.png" alt="The dhad HTML report for a broken Arabic page" width="100%">
</picture>

On a large site, record a baseline once and fail only on new problems:

```bash
npx github:aijacob/dhad dist/ar --baseline .dhad-baseline.json --fail-on high
```

For pages that set `dir` or render their copy with JavaScript, add `--render`: dhad runs the page in headless Chromium first and checks the result. It uses Playwright from your project (`npm i -D playwright && npx playwright install chromium`), so dhad itself stays dependency-free.

## GitHub Action

```yaml
- uses: actions/checkout@v7
- uses: aijacob/dhad@v1.0.0
  with:
    targets: |
      dist/ar/index.html
      dist/ar/contact/index.html
    fail-on: high
    report: dhad-report.html
```

Findings show up as annotations on the pull request and in the job summary, and the `score` and `grade` outputs hold the result of the lowest-scoring page. Other inputs include `sitemap`, `pair`, `render`, `baseline` and `badge`. [docs/github-action.md](docs/github-action.md) has recipes, such as a nightly check of the live site with results in the Security tab. `dhad init` writes a starter workflow, and a [pre-commit](https://pre-commit.com) hook is included.

## Claude skill, plugin and MCP server

The **Claude skill** runs the detector, then reads the Arabic copy itself for what a linter cannot judge: word-for-word translation, register, terminology, calls to action and how the page looks. It reports the fixes in order of impact, with corrected Arabic and an English gloss for each, and applies them when you ask.

- **Claude Code:** `/plugin marketplace add aijacob/dhad`, then `/plugin install dhad@dhad`. This adds the skill, a `/dhad` command and the MCP server.
- **Claude apps:** download `dhad-skill.zip` from the [latest release](https://github.com/aijacob/dhad/releases/latest), then add it from the Plugins page (Add, then Upload plugin).

The **MCP server** (`dhad mcp`) gives any MCP client five tools: audit a page, compare two versions, fix HTML, convert CSS and explain a rule. For Claude Desktop or Cursor:

```json
{ "mcpServers": { "dhad": { "command": "npx", "args": ["-y", "github:aijacob/dhad", "mcp"] } } }
```

Then ask *"Check the Arabic version of example.com"* or *"Compare our English and Arabic pricing pages"*. Setup for each client is in [docs/mcp.md](docs/mcp.md).

## How it stays accurate

A checker that reports problems that are not there gets switched off, so dhad reports only what it can show.

- **Tested on real sites.** The rules were run on more than 30 live Arabic and bilingual sites (government, universities, banks, telecoms, retailers, news) and on English-only sites, and every finding was read by hand. Each rule that misfired was tightened and got a regression test. Sites with no Arabic content and a sound hreflang setup score 100.
- **Proof before blaming the layout.** `margin-left` is only certainly wrong when one stylesheet serves both languages. For a URL, dhad fetches the English version and reports only the stylesheets and utility classes both pages use. On an Arabic-only site, where left and right may be written for Arabic on purpose, the layout rules do not run.
- **The cascade, not just the stylesheet.** Typography rules match selectors against the elements that hold Arabic, with their ancestors, and line height follows specificity and source order, so a `normalize.css` default that your own CSS overrides is not reported.
- **Sources for every claim.** hreflang rules follow Google's documentation. The letter-spacing rule reflects current browsers: Chrome 137+ and Firefox 148+ ignore letter-spacing on Arabic, while Safari, and almost every browser on iPhone, still pulls the letters apart.

More, including the known limits, in [docs/accuracy.md](docs/accuracy.md).

## Usage

```text
dhad <url|file|folder|-> [more targets]       audit pages
dhad pair <english> <arabic>                  compare the two language versions of a page
dhad fix <file.html...> [--check|--write]     apply the safe markup fixes
dhad logical <file.css...> [--check|--write]  convert left/right CSS to logical properties
dhad mcp | rules | explain <id> | init

--format text|json|md|sarif|github   --report <file>   --badge <file.svg>
--min-score <n>   --fail-on high|medium|low   --baseline <file>
--ignore <ids>   --severity ID=level   --pair   --render
--sitemap <url> --match <regex> --limit <n>   --root <dir>   --no-css   --no-alternates
```

Exit codes: 0 passed, 1 a threshold failed or a page answered with an HTTP error, 2 usage or load error. Silence a rule on one page with `<!-- dhad-ignore DH-S05 -->`, or for a project in [dhad.config.json](examples/dhad.config.json). Every option is in [docs/cli.md](docs/cli.md).

## Docs

| | |
|---|---|
| [Rule reference](skills/dhad/references/rules.md) | Every rule: what it catches, why, the fix, when to ignore it |
| [Arabic web playbook](skills/dhad/references/playbook.md) | What a linter cannot check: mirroring, typography, copy, numbers, forms, SEO |
| [CLI](docs/cli.md) | Every command and option |
| [GitHub Action](docs/github-action.md) | Inputs, outputs and recipes |
| [MCP server](docs/mcp.md) | Setup for Claude Code, Claude Desktop and Cursor |
| [Accuracy](docs/accuracy.md) | How findings are kept trustworthy, and the limits |
| [Examples](examples/) | Config, workflows, pre-commit |

## Safety

dhad only reads, apart from the files you tell `fix` and `logical` to write and the reports you ask for. When it audits a public URL it will not follow hreflang or stylesheet links into private networks (localhost, 10.x, 169.254.x and the like, in IPv4 and IPv6), and `--render` holds the page's own scripts to the same rule. Local stylesheets are read only from inside the site folder. See [SECURITY.md](SECURITY.md).

## Contributing

False positives are the most useful report you can send: open an issue with the URL or a small HTML snippet. Rule ideas with a source (a spec, a browser bug, a style guide) are welcome too. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT. Built by [Athul Iyju Jacob](https://athuliyjujacob.com) in Dubai.
