# GitHub Action

```yaml
- uses: aijacob/dhad@v1.0.0
  with:
    targets: |
      dist/ar/index.html
      dist/ar/contact/index.html
    fail-on: high
```

Findings appear as annotations on the pull request, a Markdown summary is added to the job, and the step fails when a threshold is crossed.

## Inputs

| Input | Default | What it does |
|---|---|---|
| `targets` | | URLs, files or folders, separated by spaces or new lines |
| `sitemap` | | Take pages from a sitemap |
| `match` | | With `sitemap`: only URLs matching this regular expression, for example `/ar/` |
| `limit` | `20` | With `sitemap`: maximum pages |
| `min-score` | `0` | Fail if any page scores below this |
| `fail-on` | | Fail on any finding at `high`, `medium` or `low` or worse |
| `ignore` | | Rule ids to skip, comma separated |
| `pair` | `false` | Compare the page with its other language version (one URL target) |
| `alternates` | `true` | Fetch hreflang alternates |
| `render` | `false` | Run each page's JavaScript first (installs Playwright and Chromium, about a minute) |
| `baseline` | | Baseline file: only new findings are reported and gate the build |
| `badge` | | Write an SVG score badge to this path |
| `root` | | Site root for `/css/...` stylesheet links in files |
| `config` | | Path to a config file (`dhad.config.json` is picked up anyway) |
| `report` | | Report file: `.html`, `.md`, `.json` or `.sarif` |

## Outputs

| Output | What it holds |
|---|---|
| `score` | The lowest score across the checked pages |
| `grade` | That page's grade, A to F |

## Recipes

Built site on every pull request, with the report kept as an artifact:

```yaml
name: dhad
on: [pull_request]
jobs:
  arabic:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - run: npm ci && npm run build
      - uses: aijacob/dhad@v1.0.0
        with:
          targets: dist/ar
          root: dist
          fail-on: high
          report: dhad-report.html
      - uses: actions/upload-artifact@v7
        if: always()
        with:
          name: dhad-report
          path: dhad-report.html
```

Nightly check of the live Arabic site, with findings in the Security tab:

```yaml
name: dhad nightly
on:
  schedule:
    - cron: '0 2 * * *'
permissions:
  contents: read
  security-events: write
jobs:
  arabic:
    runs-on: ubuntu-latest
    steps:
      - uses: aijacob/dhad@v1.0.0
        continue-on-error: true
        with:
          sitemap: https://example.com/sitemap.xml
          match: /ar/
          limit: 30
          report: dhad.sarif
      - uses: github/codeql-action/upload-sarif@v4
        with:
          sarif_file: dhad.sarif
          category: dhad
```

Adopting dhad on a big site without fixing everything first: commit a baseline, then fail only on new problems.

```yaml
      - uses: aijacob/dhad@v1.0.0
        with:
          targets: dist/ar
          baseline: .dhad-baseline.json
          fail-on: medium
```

Run `npx github:aijacob/dhad dist/ar --baseline .dhad-baseline.json` once locally and commit the file it writes.

## Notes

The audit runs on the runner. For URL targets the runner fetches the pages, their stylesheets and their hreflang alternates; dhad refuses to follow links into private networks from a public page (see SECURITY.md). With `render`, the pages' scripts run in headless Chromium on the runner.
