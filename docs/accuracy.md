# How dhad stays accurate

A checker that cries wolf gets switched off. dhad is built to report a problem only when it can show the evidence, and to say nothing when it cannot tell.

## Calibrated on live sites

Every rule was run against more than 30 live Arabic and bilingual sites (government portals, universities, banks, telecoms, retailers, news sites and international organisations) and a set of English-only sites, and the findings were reviewed by hand, rule by rule. Each rule that misfired was tightened, and every fix has a regression test. Examples of what that changed:

- **Letter-spacing and line height** are matched against the elements that actually hold Arabic, including their ancestors. Selectors that cannot be evaluated without a browser (`:nth-child`, sibling combinators, attribute selectors) are not counted.
- **Country-like hreflang codes.** `ae` (Avestan) and `sa` (Sanskrit) are reported on a site with a few languages, where they are almost always mistakes for the UAE and Saudi Arabia. On a site listing dozens of languages, `uk` is Ukrainian and is left alone.
- **x-default** may redirect: Google suggests it for locale-redirecting homepages.
- **Timeouts and dropped connections** when fetching alternates are not reported as broken pages.
- **Language menus** that list "عربي" and "فارسی" do not make an English page bilingual.
- **Screen-reader-only text** is not checked for visual direction problems.
- **Wikipedia-style language directories** (more than 30 language links) are not treated as a translation switcher.

## Proof before blame on layout

`margin-left` on an Arabic page is only certainly wrong when the same stylesheet also serves the English version. For URL audits, dhad fetches the English alternate and reports only the stylesheets and utility classes both pages load. On an Arabic-only site, where left/right may have been written for Arabic on purpose, the layout rules do not run. Mirrored pairs (`left: 0; right: 0`), resets and `translateX(-50%)` centring are never reported.

## Facts checked against sources

- hreflang follows Google's documentation: ISO 639-1 language codes, optional ISO 3166-1 alpha-2 regions, script subtags allowed, `es-419` and other UN M.49 regions not supported, x-default for fallback and locale-redirecting pages.
- Letter-spacing on Arabic: Chrome 137 and Firefox 148 ignore it for cursive scripts; WebKit (Safari, and almost every browser on iPhone) still applies it and breaks the joins.
- The bidi behaviour behind DH-D08 and DH-D11 is the Unicode Bidirectional Algorithm (UAX #9): neutral characters at the end of a run take the paragraph direction, and space-separated digit groups in right-to-left text are laid out right to left.

## Known limits

- dhad reads HTML as served. Use `--render` for pages that set `dir` or their copy with JavaScript.
- It does not judge translation quality. The Claude skill's judgment pass covers that.
- It does not look at pixels. Check the Arabic page on an iPhone before you ship.

Report a false positive with the URL or a minimal HTML snippet in an issue. Those are fixed first.
