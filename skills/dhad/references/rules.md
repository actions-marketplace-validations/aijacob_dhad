# dhad rules

Every check dhad runs, grouped the way the report groups them. Each entry says what is checked, why it matters to a visitor, how to fix it, and when it is safe to ignore.

Severity sets the points a finding costs: high 10, medium 5, low 2, info 0. A rule costs its points once, however many times it matches. Score = 100 minus points lost.

Silence a rule for one page with an HTML comment anywhere in the file:

```html
<!-- dhad-ignore DH-L01 DH-S05 -->
```

or for a whole project in `dhad.config.json`: `{ "ignore": ["DH-S05"], "severity": { "DH-L01": "low" } }`.

---

## Direction and language

### DH-D01 Arabic page renders left to right
**high.** Half or more of the page's letters are Arabic script, but neither `<html>`, `<body>` nor the CSS sets the direction to right to left.

Without `dir="rtl"` the browser lays out the page left to right: text aligns left, sentence-final punctuation lands at the start of the line, lists indent on the wrong side and the bidi algorithm reorders mixed text badly. This is the first thing an Arabic reader notices.

Pages that put `dir="rtl"` on a wrapper around the content instead of on `<html>` get a **low** finding instead: the content is right to left, but modals, tooltips and banners rendered outside the wrapper are not.

dhad reads the HTML as served. If your app sets `dir` with JavaScript after load, the served HTML has no direction: render it on the server, or audit the rendered DOM (save `document.documentElement.outerHTML` and audit the file).

**Fix:** `<html lang="ar" dir="rtl">`.

### DH-D02 Page language not declared
**medium, high on Arabic pages.** `<html>` has no `lang`.

Screen readers choose the voice from `lang`, browsers choose fonts, quotes and hyphenation from it, and search engines use it as a language signal. On an Arabic page a missing `lang` usually means an English voice reading Arabic.

**Fix:** `<html lang="ar" dir="rtl">` or `<html lang="en">`.

### DH-D03 Declared language does not match the text
**high.** `lang="en"` on a page that is 60% or more Arabic script, or `lang="ar"` on a page that is almost all Latin letters. Usually a template or CMS default that nobody changed for the second language.

**Fix:** set `lang` to the language of the page. Mark sections in the other language with their own `lang`.

### DH-D04 dir="rtl" on a page with no RTL text
**medium.** The page is right to left but under 10% of its letters are RTL script. An English page built from the Arabic template: English is right aligned, and "Book now." renders as ".Book now".

**Fix:** `dir="ltr"` (or no `dir`) on English pages.

### DH-D05 Direction set in CSS only
**low.** `html { direction: rtl }` with no `dir` attribute. The W3C advises markup, not CSS, for direction: CSS is lost in reader mode, feeds, email clients and copy-paste, and HTML features such as `:dir()` and the `dirname` form attribute follow the `dir` attribute, not the CSS.

**Fix:** `dir="rtl"` on `<html>`, and remove `direction` from the stylesheet.

### DH-D06 Invalid dir or lang values
**medium.** `dir` must be `ltr`, `rtl` or `auto`. `lang` must be a BCP 47 tag with a hyphen: `ar`, `ar-AE`, `en-GB`. Common mistakes: `dir="right"`, `lang="arabic"`, `lang="ar_AE"`, `lang="en-UK"`. Browsers ignore an invalid `dir`, and an invalid `lang` names a language that browsers and screen readers do not recognise.

**Fix:** use the value dhad suggests next to each example.

### DH-D07 Arabic blocks inside left-to-right sections
**medium.** Paragraphs, headings or list items whose text is Arabic, inside a left-to-right context (an English page, or an LTR wrapper). They align left and their punctuation renders at the wrong end. Screen-reader-only text (`sr-only`, `visually-hidden`, `screen-reader-text`) is not counted: it is never drawn.

**Fix:** wrap Arabic sections in `<section lang="ar" dir="rtl">`. For text of unknown language (names, reviews, user posts), use `dir="auto"`.

### DH-D08 English sentences with punctuation flipped by RTL
**medium.** An English sentence in a right-to-left context that ends with punctuation. In RTL the trailing full stop, colon or bracket is neutral and takes the paragraph direction, so it renders on the left: ".Free trial for new students".

**Fix:** `dir="ltr" lang="en"` on English blocks inside Arabic pages.

### DH-D09 Arabic text marked with another language
**medium.** Arabic blocks that inherit `lang="en"` (or no language). Screen readers read them with the wrong voice, which is unintelligible.

**Fix:** `lang="ar"` on each Arabic section.

### DH-D10 English text inside the Arabic page has no lang
**low.** English blocks of four words or more that inherit `lang="ar"`. Screen readers try to pronounce English with Arabic phonetics. Blocks already reported by DH-D08 are not counted again: the same fix covers both.

**Fix:** `lang="en" dir="ltr"` on those blocks.

### DH-D11 Phone numbers scrambled by RTL
**medium.** A phone number with a leading `+`, brackets or space-separated digit groups, in right-to-left text with no isolation. The Unicode bidi algorithm treats each digit group as its own run and lays the runs out right to left, so `+971 52 961 4900` can display as `4900 961 52 971+`. Dashes and dots between digits do not cause this, so dates like 2026-12-11 are not reported.

**Fix:** isolate the number: `<a href="tel:+971529614900" dir="ltr">+971 52 961 4900</a>`, or `<bdi dir="ltr">…</bdi>`.

---

## Layout mirroring

### DH-L01 Physical left/right CSS on an RTL page
**medium, low when RTL overrides exist.** Declarations such as `margin-left`, `padding-right`, `left`, `text-align: left`, `float: right` and `border-left` in rules that are not scoped to a direction, on an Arabic or bilingual page. They keep the left-to-right layout in Arabic: icons stay on the wrong side of the text, indents and borders sit on the wrong edge.

dhad reads inline `<style>`, `style=""` attributes and linked stylesheets (local files next to the HTML, or the live CSS for a URL). It does not count library stylesheets (Font Awesome, Swiper, Slick and similar), mirrored pairs (`margin-left: auto; margin-right: auto`), resets (`left: auto`, `inherit`, `none`), or `left: 50%` combined with `translateX(-50%)` centering. The rule is skipped when the page loads an RTL stylesheet (`rtl.css`, `-rtl.min.css`, `bootstrap.rtl.css`) or `<body class="rtl">`, which is how WordPress and Elementor mirror themes.

A lone `padding-left: 0` is still reported: on a list in RTL the default indent is on the right, so that reset does nothing for Arabic.

**Fix:** logical properties: `margin-inline-start/end`, `padding-inline-start/end`, `inset-inline-start/end`, `border-inline-start/end`, `text-align: start/end`, `float: inline-start/end`. `dhad logical style.css --write` converts them.

**Ignore when** the site mirrors through another mechanism dhad cannot see (a build step such as rtlcss that generates a separate RTL stylesheet served only to Arabic visitors).

### DH-L02 Physical utility classes in RTL content
**medium.** Tailwind or Bootstrap 4 classes such as `ml-4`, `pr-2`, `left-1/2`, `text-left`, `float-right`, `rounded-l-lg` on elements in right-to-left content with no `rtl:` variant on the same element. Only utility-shaped values count, so a custom class like `right-wrapper` is not reported. Skipped when the page loads an RTL stylesheet.

**Fix:** Tailwind 3.3+: `ms-` `me-` `ps-` `pe-` `start-` `end-` `text-start` `text-end` `rounded-s` `rounded-e` `border-s` `border-e`. Bootstrap 5 already uses `ms-`/`me-` and ships `bootstrap.rtl.css`.

### DH-L03 Directional icons not mirrored
**medium.** Arrow, chevron, angle and caret icons pointing left or right (Font Awesome, Bootstrap Icons, Lucide, Remix, Material ligatures like `arrow_forward`, sprite `<use href="#arrow-right">`) inside RTL content, with no flip class (`fa-flip-horizontal`, `rtl-flip`, `rtl:-scale-x-100`) and no RTL-scoped CSS rule that flips icons.

In Arabic, "next" points left. An unflipped right arrow next to "التالي" points back into the text.

**Fix:** `[dir="rtl"] .icon-arrow { transform: scaleX(-1); }`. Flip only icons about direction; do not flip play buttons, checkmarks, clocks, logos or icons of physical objects.

### DH-L04 Text arrows point the wrong way in RTL labels
**medium.** Arabic link or button text ending in a right-pointing arrow character (→ ➜ ➔ ▶ ⇒) or starting with a left-pointing one. Unlike brackets and guillemets (› » ‹ «), these characters are not mirrored by the bidi algorithm, so the arrow points back at the label.

**Fix:** in Arabic, end "next / read more" labels with ←, start "back" labels with →. Better, use a mirrored icon.

### DH-L05 Asymmetric shorthands that cannot mirror
**low.** Four-value `margin`, `padding` or `border-width` shorthands with different left and right values, and asymmetric `border-radius`. They keep their left-to-right shape in RTL and `dhad logical` cannot split them for you.

**Fix:** `margin-block: 0 8px; margin-inline: 24px 0;`.

### DH-L06 CSS forces left to right on the page
**high.** A broad rule (`html`, `body`, `*`, `main`, `.container`, `#app`…) sets `direction: ltr` on an RTL page, overriding `dir="rtl"`. Not reported when an RTL-scoped rule sets `direction: rtl` again.

**Fix:** remove it, or scope it to `[dir="ltr"]`.

---

## Arabic text and type

### DH-T01 No Arabic font in the font stack
**medium.** The page has Arabic content, more than a language menu entry, and loads fonts, but none of them has Arabic glyphs. Arabic falls back to the device's own Arabic font, which differs between Windows, Apple devices and Android: several looks, none of them on brand.

dhad accepts known Arabic families (IBM Plex Sans Arabic, Noto Kufi/Naskh/Sans Arabic, Cairo, Tajawal, Almarai, Readex Pro, Amiri, Changa, El Messiri, Vazirmatn, the Dubai font and many more), any family named with Arabic, Kufi, Naskh, GE SS, 29LT or W23, system fonts that carry Arabic (Arial, Tahoma, Segoe UI, Times New Roman), Google Fonts with `subset=arabic`, and `@font-face` rules whose `unicode-range` covers the Arabic letters (U+0627 to U+064A). If no font is declared at all, the page uses the system font on purpose and nothing is reported.

**Fix:** `:lang(ar) { font-family: "IBM Plex Sans Arabic", sans-serif; }`.

### DH-T02 Letter-spacing breaks Arabic joining
**medium.** A non-zero `letter-spacing` on an element holding Arabic. Arabic letters connect, and CSS Text says tracking must not break those joins. Chrome (from 137) and Firefox (from 148) now ignore letter-spacing for cursive scripts, but Safari and WebKit still insert it and pull the word into pieces, and almost every browser on iPhone runs on WebKit, so the problem reaches iPhone visitors whatever browser they use.

dhad matches selectors against the elements that hold Arabic, including their ancestors (`.hero h1` only matches an `h1` inside `.hero`). Selectors it cannot evaluate statically (sibling combinators, `:nth-child()`, attribute selectors) are not counted, so a finding is only reported when the rule clearly reaches Arabic text. Rules on `html`, `body` or `*` count, because letter-spacing inherits. The check is skipped when an RTL or `:lang(ar)` rule resets `letter-spacing` to 0.

**Fix:** `:lang(ar) { letter-spacing: 0; }`.

### DH-T03 Faux italic on Arabic text
**low.** `<em>`, `<i>`, `<cite>`, `<var>`, `<dfn>`, `<address>` or `font-style: italic` on Arabic. Arabic has no italic; the browser slants the glyphs, which reads as broken.

**Fix:** `:lang(ar) em, :lang(ar) i { font-style: normal; font-weight: 700; }`.

### DH-T04 Pre-shaped Arabic (presentation forms)
**high.** Four or more characters from the Arabic Presentation Forms blocks (U+FB50 to U+FDFF, U+FE70 to U+FEFF). These are glyph shapes, not letters. They come from text copied out of PDFs or exported from design tools that shaped the text themselves. The page looks right, but nothing can search, index, translate or read it aloud, and it is often stored in reverse order. Characters used on purpose are not counted: the ornate parentheses around Quran quotes (U+FD3E, U+FD3F), the honorific ligatures such as ﷺ, the word ligatures for Allah and Muhammad (U+FDF0 to U+FDF9), the Rial sign ﷼ and the basmala (U+FDFD).

**Fix:** replace with real Unicode text from the original source.

### DH-T05 Garbled Arabic (encoding error)
**high.** Sequences such as `Ø§Ù„` that appear when UTF-8 Arabic is decoded as Latin-1 or Windows-1252: the page shows gibberish.

**Fix:** UTF-8 files, `Content-Type: text/html; charset=utf-8`, `<meta charset="utf-8">` first in `<head>`, and a check of database connection charset (MySQL `utf8mb4`).

### DH-T06 Bidi override characters in the text
**high.** U+202D (LRO) or U+202E (RLO) in text, labels or links. Overrides force the display order of characters, so what is shown differs from what is stored, copied and indexed. It is the trick behind spoofed file names (the file name `invoice` + U+202E + `fdp.exe` displays as `invoiceexe.pdf`).

**Fix:** remove them. Use `dir`, `<bdi>`, or a single U+200F / U+200E mark.

### DH-T07 Unbalanced bidi embedding characters
**medium.** A block opens LRE, RLE, LRO, RLO (closed by PDF U+202C) or LRI, RLI, FSI (closed by PDI U+2069) and never closes it. The direction leaks into what follows. Common in text pasted from Word or WhatsApp.

**Fix:** close each one, or replace them with markup.

### DH-T08 Persian digits in Arabic text
**medium.** Extended Arabic-Indic digits (U+06F0 to U+06F9: ۴ ۵ ۶), used for Persian and Urdu, in Arabic copy. Arabic uses U+0660 to U+0669 (٤ ٥ ٦); 4, 5 and 6 are drawn differently. They usually come from a Persian keyboard layout or a plugin. Skipped on Persian and Urdu pages.

**Fix:** convert to Arabic-Indic or Western digits.

### DH-T09 Two digit systems in Arabic copy
**low.** Arabic text uses Western digits (0-9) in some places and Arabic-Indic (٠-٩) in others.

**Fix:** pick one per site. Western digits are the common choice in the UAE and Gulf for prices, dates and phone numbers.

### DH-T10 Latin punctuation in Arabic sentences
**low.** Three or more English commas, question marks or semicolons directly after Arabic words.

**Fix:** Arabic comma ، (U+060C), question mark ؟ (U+061F), semicolon ؛ (U+061B).

### DH-T11 Tatweel used to stretch words
**low.** Two or more tatweel characters (U+0640, ـ) in a row, used to stretch a word for visual effect. The stretched word no longer matches searches or screen-reader dictionaries.

**Fix:** remove it.

### DH-T12 Arabic page without UTF-8
**medium; low when no encoding is declared.** The page declares a legacy encoding (windows-1256, iso-8859-6) or none at all. Checked against the HTTP `Content-Type` header for URLs and `<meta charset>` for files.

**Fix:** UTF-8 everywhere, declared with `<meta charset="utf-8">`.


### DH-T13 Line height too tight for Arabic text
**low.** Arabic paragraphs (`p`, `blockquote`, `dd`, `figcaption`, 40 Arabic letters or more) end up with a line height under 1.3. dhad follows the cascade: the winning rule on the paragraph itself (specificity, then source order), or failing that the nearest ancestor's, since line height inherits. So normalize.css's `html { line-height: 1.15 }` is only reported when nothing overrides it for the paragraph. Unitless, percentage, `em`, `px` with a `font-size` in the same rule, and the `font` shorthand are read. Headlines, list items and table cells are left alone: tight headings are a design choice, and their line boxes often come from inline children. Skipped when an RTL or `:lang(ar)` rule opens the line height up again.

Arabic carries dots and diacritics above and below the letters. At 1.15 to 1.25, they touch the lines around them.

**Fix:** `:lang(ar) p { line-height: 1.7; }` (about 1.6 to 1.8 for Arabic body text).

### DH-C01 Placeholder text left on the page
**high.** Dummy text published: "Lorem ipsum", the Arabic dummy paragraph "هذا النص هو مثال لنص يمكن أن يستبدل في نفس المساحة" (with or without diacritics), its transliteration "لوريم إيبسوم", or page-builder defaults like "Add your heading here". The Arabic one is the Arabic world's lorem ipsum, and it ships easily when nobody on the team reads Arabic.

**Fix:** real copy.

### DH-C02 Untranslated buttons and labels
**high.** On an Arabic page, interface text that is still English: buttons, links, form labels, placeholders, select options, aria-labels and image alts that exactly match common UI strings ("Submit", "Read more", "Add to cart", "Privacy Policy", "All rights reserved", "Search…"). These come from themes and plugins, so translators working in the page editor never see them. Brand names and anything explicitly marked `lang="en"` are not reported.

**Fix:** translate them in the theme or plugin language files (WordPress: Loco Translate, WPML String Translation, Polylang strings).

### DH-C03 Title or description in the wrong language
**medium.** An Arabic page whose `<title>`, meta description, `og:title` or `og:description` is English, or an English page whose title is Arabic. Search results and WhatsApp or LinkedIn previews show the wrong language.

**Fix:** write them per language in the SEO plugin.

### DH-C04 English paragraphs left in the Arabic page
**low.** On a page that is 70% or more Arabic, English paragraphs of six words or more that read as sentences. Skipped for blocks marked `lang="en"`.

**Fix:** translate, or mark intentional English with `lang="en" dir="ltr"`.

### DH-C05 English alt text and accessible names on the Arabic page
**low.** Two or more English `alt`, `aria-label` or `title` values of two words or more on an Arabic page.

**Fix:** translate them with the visible copy.


### DH-C06 English dates in Arabic copy
**low.** Arabic blocks containing English month or weekday names ("15 January 2027", "Dec 11, 2026"). Dates usually come from a template, plugin or API that formats them in English whatever the page language. Blocks marked `lang="en"` are skipped.

**Fix:** format with the page locale: `new Intl.DateTimeFormat("ar-AE", { dateStyle: "long" })` in JavaScript, or the site language plus `date_i18n()` in WordPress.

---

## Multilingual SEO

### DH-S01 Language switcher without hreflang
**medium.** The page links to its other language ("English", "العربية", or a link with `hreflang`) but declares no `<link rel="alternate" hreflang>`. Google may show the wrong version to searchers or fold the two together as duplicates. Not reported when the page links to more than 30 languages (a directory of separate sites, like Wikipedia's language list).

**Fix:** a full hreflang set in `<head>` of every version, including itself and `x-default`.

### DH-S02 Invalid hreflang codes
**high.** hreflang values that are not ISO 639-1 language codes with an optional ISO 3166-1 region. It also catches valid codes that mean something else: `ae` is Avestan (not the UAE), `sa` is Sanskrit (not Saudi Arabia), `kw` is Cornish (not Kuwait), `om` is Oromo (not Oman), `uk` is Ukrainian (not the UK). Also reported: an underscore instead of a hyphen (`ar_AE`), country names (`en-UAE`, `en-UK`, `ar-KSA`), retired codes (`iw`, `in`) and numeric regions.

**Fix:** `ar`, `ar-AE`, `en-AE`, `en-GB`, `x-default`.

### DH-S03 Relative hreflang URLs
**high.** `href="/ar/page"` in an hreflang link. Google requires absolute URLs.

**Fix:** `https://example.com/ar/page`.

### DH-S04 hreflang set does not include this page
**medium.** Every version must list itself. For a URL, dhad compares the page's own URL (and canonical); for a file, it checks for an alternate in the page's own `lang`.

**Fix:** add the self-referencing alternate.

### DH-S05 No x-default
**low.** Alternates exist but none is `x-default`, the fallback for searchers whose language is not listed.

**Fix:** `<link rel="alternate" hreflang="x-default" href="https://example.com/">`.

### DH-S06 Conflicting hreflang entries
**high.** One language code pointing to two URLs, or one URL listed under two languages. Search engines cannot tell which entry is right and may ignore them.

**Fix:** one URL per code, one code per URL.

### DH-S07 Canonical points to the other language
**high.** The Arabic page's canonical is the English URL (or the reverse), detected through the hreflang set, or by a URL under `/ar/` whose canonical drops the prefix. A cross-language canonical tells Google the Arabic page is a duplicate of the English one, so it can drop out of Arabic search results. `/en/page` with a canonical of `/page` is not reported: that is a normal default-language setup.

**Fix:** each version canonical to itself.

### DH-S08 Alternate pages do not link back
**high, URL audits only.** dhad fetches each hreflang alternate (up to 8) and checks that it lists this page. Google ignores hreflang that is not confirmed from both sides. A return link to a URL that redirects here, or to this page's own entry in its hreflang set, counts (DH-S09 reports the redirect). Skip with `--no-alternates`.

**Fix:** the same hreflang set on every version.

### DH-S09 Broken or redirecting alternate URLs
**high, URL audits only.** An alternate that returns an HTTP error, points at a host that does not exist, redirects elsewhere, or is `noindex` (meta robots or `X-Robots-Tag`). Timeouts and dropped connections are not reported, since they say more about the network than the site. An `x-default` that redirects by locale is fine: Google suggests x-default for exactly that kind of page.

**Fix:** point hreflang at the final, indexable URL.

### DH-S10 Alternate page is not in the language it claims
**medium, URL audits only.** The alternate's `lang` differs from its hreflang code, or an alternate declared as Arabic is under 30% Arabic script.

**Fix:** correct the hreflang code or the page.

### DH-S11 og:locale missing or wrong
**low.** An Arabic-script page with no `og:locale`, one for another language, or a hyphenated one (Open Graph uses `ar_AE`). A Persian or Urdu page is checked against its own language (`fa_IR`, `ur_PK`).

**Fix:** `<meta property="og:locale" content="ar_AE">` plus `og:locale:alternate`.

### DH-S12 Language switcher links lack lang
**low.** The link to the other language has neither `lang` nor `hreflang`, so a screen reader pronounces "العربية" with the English voice (or "English" with the Arabic one).

**Fix:** `<a href="/ar/" lang="ar" hreflang="ar">العربية</a>`.

### DH-S13 Flags used for languages
**info.** Flag emoji or flag images in the language switcher. Languages are not countries: Arabic is official in over 20 of them.

**Fix:** language names in their own language.


### DH-S14 Language switcher drops visitors on the homepage
**low.** The page is deeper than a homepage, hreflang points to a matching page in the other language, but the switcher link goes to the other language's homepage (`/en/`, `/`). Visitors who switch lose their place. Switchers using a `?lang=` parameter are not reported.

**Fix:** link the switcher to the same URL the hreflang link uses.

### DH-S15 Language signals disagree
**low.** JSON-LD `inLanguage`, or the HTTP `Content-Language` header (URL audits), names a different language from the page. The page's language comes from its text when the `lang` attribute contradicts it.

**Fix:** `"inLanguage": "ar-AE"` in the Arabic version's structured data, and a matching `Content-Language` header or none.

---

## Forms

### DH-F01 Email, URL and phone fields inherit RTL
**medium.** `type="email"`, `url`, `tel` and `password` inputs in right-to-left forms with no `dir`. Typed values right-align, and `@`, dots and `+` jump around while typing.

**Fix:** `dir="ltr"` on these inputs, or `[dir="rtl"] input[type="email"] { direction: ltr; text-align: right; }`.

### DH-F02 Free-text fields without dir="auto"
**low.** Text inputs, search boxes and textareas with no `dir` on an Arabic or bilingual page. Visitors type in both languages.

**Fix:** `dir="auto"`, which follows the first strong character typed. Some browsers (Chrome among them) treat an empty `dir="auto"` field as left to right, which moves an Arabic placeholder to the left, so add `[dir="auto"]:placeholder-shown { direction: rtl; }` as well. Add `dirname="message.dir"` if the server needs the direction. `dhad fix` lists these fields but does not change them, because the CSS line is part of the fix.


### DH-F03 Input patterns reject Arabic digits
**medium.** On Arabic and bilingual pages, a `pattern` that validates digits with `[0-9]` or `\d`. HTML patterns are regular expressions, and `\d` matches only Western digits, but Arabic keyboard layouts can type Arabic-Indic digits (٠ to ٩), and visitors who keep the Arabic layout while filling a form do. A correct phone number or code then fails validation with a message the visitor cannot act on.

**Fix:** accept both sets, `pattern="[0-9\u0660-\u0669]{9,12}"`, and convert to Western digits before saving; or validate on the server after converting.

---

## Pair checks (`dhad pair <english> <arabic>`)

The pair command compares the two language versions of one page. The page with more Arabic script is treated as the Arabic side, whatever order you pass them in.

### DH-P00 Neither page is Arabic
**high.** The more Arabic of the two pages is under 40% Arabic script, so there is no Arabic version to compare. Check the URLs or file names.

### DH-P01 Numbers differ between versions
**high when 3 or more, else medium.** Prices, percentages, decimals and numbers of three digits or more that appear in one version only. Arabic-Indic digits are converted first, thousands separators (`,` `٬`) are ignored, and phone numbers are left to DH-P02. This is where stale prices and old dates hide.

### DH-P02 Contact details differ
**high.** `tel:`, `mailto:` and WhatsApp links that are not the same in both versions.

### DH-P03 Sections missing from one version
**medium.** The h1 to h3 heading count differs by two or more (and 20% or more).

### DH-P04 Different number of calls to action
**medium.** Buttons and button-styled links differ by two or more.

### DH-P05 Forms are not the same
**medium.** A different number of form fields.

### DH-P06 Different number of images
**low.** Image counts differ by three or more (and 30% or more).

### DH-P07 Arabic version is much shorter or longer
**medium (shorter) or low (longer).** Arabic copy has fewer letters than the same English copy, because short vowels are not written. On nine bilingual sites measured for dhad (Apple, IKEA, Mozilla, Careem, the UN, WHO, Emaar, King Saud University and UAE University) the Arabic home page had 68 to 95% of the English letter count. Below 45% or above 150% means content is missing on one side.

### DH-P08 Versions do not reference each other
**high.** With two URLs: each page must list the other in hreflang. With files: the English page must list an Arabic alternate and the Arabic page an English one.

### DH-P09 Titles and descriptions not localized
**medium.** A title or meta description missing on one side, or the same title on both.

### DH-P10 Social links differ
**low.** The versions link to different social profiles. Sometimes intentional (a separate Arabic account); often stale.
