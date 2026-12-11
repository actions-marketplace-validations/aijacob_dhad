# Changelog

## 1.0.0 (2026-12-11)

First release.

- 54 rules for Arabic and RTL pages in six groups: direction and language, layout mirroring, Arabic text and type, translation, multilingual SEO, forms.
- Live hreflang checks for URLs: fetches the alternates and checks return links, redirects, noindex and language.
- Layout rules compare against the English version and report only stylesheets and utility classes both versions use. Typography rules follow the cascade.
- `dhad fix`: safe markup fixes (lang and dir, email and phone field direction, phone number isolation, switcher lang, charset, Persian digits, Arabic punctuation).
- `dhad logical`: converts physical left/right CSS to logical properties.
- `dhad pair`: compares the English and Arabic versions of a page (numbers and prices, contacts, sections, calls to action, forms, hreflang).
- `--render` for JavaScript apps (uses Playwright from the project), `--baseline` for adopting dhad on large sites, `--sitemap` for whole sites, `--badge`.
- Reports as text, JSON, Markdown, SARIF, GitHub annotations, a self-contained HTML page, and one HTML site report for many pages.
- GitHub Action with PR annotations, job summary, `score` and `grade` outputs; pre-commit hooks.
- MCP server (`dhad mcp`) with audit, pair, fix, logical-CSS and explain tools.
- Claude skill with a judgment-pass playbook for Arabic copy, and a Claude Code plugin (skill, `/dhad` command, MCP server).
