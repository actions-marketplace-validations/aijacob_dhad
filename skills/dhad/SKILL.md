---
name: dhad
description: Arabic and RTL website checker. Use when asked to check, audit, QA or fix an Arabic, RTL or bilingual Arabic/English website or page, review the Arabic version of a site, check that a page renders right to left, mirror a layout or icons for RTL, convert CSS to logical properties, check hreflang between Arabic and English, or compare the English and Arabic versions of a page for drift. Runs a zero-dependency detector (54 rules plus 10 pair checks) on a URL, HTML file, folder or sitemap, then a judgment pass on the Arabic copy, and returns a prioritized fix list with code fixes.
---

# dhad

Find what breaks Arabic websites, then fix it. Two passes:

1. **Detector** (`dhad.js`, see "Where the CLI is" below): deterministic rules for direction and language, layout mirroring, Arabic text and type, translation leftovers, multilingual SEO and forms, plus a pair mode that compares the English and Arabic versions of a page. Same input, same output. Every finding has a line number and a one-line fix.
2. **Judgment pass** (you): what a linter cannot see. Translation quality, register, terminology, cultural fit, and how the page looks.

Never skip pass 1 and never stop at pass 1.

## Step 1: get the page

| Input | What to do |
|---|---|
| A URL | Run the detector on it. It also reads the live CSS and fetches the hreflang alternates. |
| A local `.html` file or built site (`dist/`, `out/`) | Run it on the file or folder. Pass `--root dist` if stylesheets are linked as `/css/x.css`. |
| Pasted HTML or an Elementor block | Save it to a temp `.html` file and run on that. |
| A screenshot only | Skip the detector, say so, and do the judgment pass from the image. |
| A whole site | `--sitemap https://site.com/sitemap.xml --match /ar/ --limit 20`, then focus on the worst pages. |
| Two pages (English and Arabic) | `dhad pair <english> <arabic>`. |

If the page is a JavaScript app that sets `dir` or renders copy after load, the served HTML is an empty shell. Add `--render` when the project has Playwright installed (it runs the page's scripts in headless Chromium first). Otherwise get the rendered DOM with a browser tool (`document.documentElement.outerHTML`), save it, and audit that file. Say which one you audited.

## Where the CLI is

Use the first that exists, and call it `dhad` below:

1. `scripts/dhad.js` in this skill's folder (the standalone skill bundle);
2. `../../bin/dhad.js` from this skill's folder (installed as a plugin or from the repo);
3. `npx github:aijacob/dhad` (needs network).

Node 20 or newer, no install step. If the person has the dhad MCP server connected, its `dhad_audit`, `dhad_pair`, `dhad_fix_html` and `dhad_logical_css` tools do the same job.

## Step 2: run the detector

```bash
node dhad.js <url-or-file> --format json
node dhad.js https://site.com/ar/ --pair --format json   # also compare with the English version
node dhad.js pair en.html ar.html --format json
node dhad.js --sitemap https://site.com/sitemap.xml --match /ar/ --report site.html   # whole site, one report
```


| Flag | Use it when |
|---|---|
| `--pair` | The page has an hreflang link to its other language. Finds it and adds the parity check (prices, contacts, sections, forms). |
| `--report dhad-report.html` | The person will share the audit (client, developer). Self-contained page, every finding with its fix. |
| `--ignore DH-S05` / `--severity DH-L01=low` | A rule does not apply to this project. |
| `--no-alternates` | Offline, or the alternates are slow. Network rules (DH-S08 to S10) are skipped. |

With `--pair` the JSON is `{ reports: [report], pair }`; otherwise it is the report itself (an array for several pages). Read `facts` first: `scope` (`rtl`, `bilingual`, `ltr`, `ltr-only`), `arabicShare`, `direction` and where it came from, the hreflang set, which stylesheets were read. Then `findings`: each has `detail`, `fix` and `examples` with line numbers. `dhad explain <ID>` or `references/rules.md` explains any rule.

Sanity-check before reporting. The detector reads markup and CSS, not pixels. Drop a finding when the page clearly contradicts it and say you dropped it and why. Things to know:

- Layout rules (DH-L01, L02, L05) only run when an English version exists (hreflang or a link to it), and for URLs they count only stylesheets and classes the English page also uses. On an Arabic-only site, left/right CSS may be written for Arabic on purpose.
- dhad cannot see `dir` set by JavaScript (see above).
- An error or bot-block page reports only its status. Do not audit the block page.

## Step 3: judgment pass

Work through `references/playbook.md`. Read the Arabic copy itself, quoting it. At minimum:

1. Does it read as Arabic written for Arabic readers, or as English translated word for word? Look for English word order, literal idioms, calques ("قم بالنقر هنا"), and sentences that only make sense back-translated.
2. Register and voice. Modern Standard Arabic or Gulf dialect, formal or friendly: is it consistent, and does it suit the brand and the audience?
3. Terminology. Is the same English term translated the same way everywhere (course, class, programme)? Are brand and product names kept or transliterated consistently?
4. Calls to action. Short imperatives that say what happens (احجز حصتك، سجّل الآن). Check gender and number agreement where the copy addresses the reader.
5. Numbers, dates, prices. One digit system, Arabic month names consistent with the market, currency written the local way.
6. Look. If you have a browser tool, screenshot the page at phone width: mirrored layout, arrows, icon sides, truncated Arabic, cramped line height.

Do not invent problems. If you are unsure whether a phrasing is wrong, say it is a judgment call and why. Never change meaning, prices, legal text or names when you rewrite.

## Step 4: report

Lead with the score and the three fixes that matter most, then group the rest:

1. Fix first: high findings, and anything that makes the page look broken to an Arabic reader.
2. Then: medium findings and copy problems from the judgment pass, each with the corrected Arabic.
3. Polish: low findings.

For every code fix give the exact change (`<html lang="ar" dir="rtl">`, `<a href="tel:..." dir="ltr">`, the logical property). For copy fixes give before and after in Arabic, with a short English gloss so non-Arabic readers can follow.

## Step 5: fix (when asked)

- Markup: `node dhad.js fix page.html --check` lists the safe fixes (lang and dir on `<html>`, `dir="ltr"` on email and phone inputs, phone numbers isolated with `<bdi dir="ltr">`, lang on the language switcher, a missing charset, Persian digits and Latin punctuation inside Arabic text); `--write` applies them and prints the score before and after. Use `--no-text` to leave text untouched. It never touches copy, hreflang or CSS.
- Anything `fix` leaves (English blocks that need `lang="en" dir="ltr"`, a wrong `lang` on a shared template): edit by hand.
- CSS: `node dhad.js logical style.css --check` lists conversions; `--write` applies them. It leaves rules already scoped to `[dir=rtl]` alone and will not touch centering done with `left: 50%` plus `translateX(-50%)`. Read what it skipped.
- Copy: rewrite only what the person approved.
- Re-run the detector and report the before and after scores.
