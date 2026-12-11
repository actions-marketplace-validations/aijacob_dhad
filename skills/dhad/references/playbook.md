# Arabic web playbook

The checks a detector cannot run. Use this for the judgment pass after `dhad` has run, and when writing or reviewing Arabic pages by hand.

## 1. Direction and layout

The rule of thumb: **mirror what expresses order or direction, keep what represents a real object or a fixed convention.**

Mirror in RTL:
- Navigation order, breadcrumbs and their separators, pagination.
- Back and forward arrows, chevrons on "next" and "read more", carousel and slider controls.
- Icons that point along the reading direction (a "send" arrow, a "reply" arrow).
- Progress through steps (step 1 sits on the right).
- Text alignment, list indents, the side a form label sits on, the side of a drawer or sidebar.

Do not mirror:
- Logos, brand marks, photos of people and products.
- Media controls (play, fast-forward), clocks and anything clockwise.
- Checkmarks, the search magnifier, icons of physical objects.
- Phone numbers, email addresses, URLs, code, product codes: keep them left to right inside Arabic text.

Check by eye at phone width: the first thing a reader sees should be on the right, and a "next" arrow should point left.

## 2. Arabic typography

- Use a typeface designed for Arabic, ideally from the same family as the Latin one so they sit well together (IBM Plex Sans + IBM Plex Sans Arabic, Noto Sans + Noto Sans/Kufi Arabic).
- Arabic letters look smaller than Latin ones at the same font size. Most bilingual sites set Arabic a step larger, or pick a pairing whose sizes are matched.
- Give Arabic more line height than Latin (about 1.6 to 1.8 for body text) so dots and diacritics above and below the line do not collide.
- No letter-spacing, no italic, no all-caps tricks: Arabic has no capitals and no italic. Emphasise with weight, size or colour.
- Avoid stretching words with tatweel (ـ) for decoration.
- Justified Arabic is fine when the browser does it; do not force it with spaces or tatweel.

## 3. Copy: does it read as Arabic?

Signs of word-for-word translation:
- English word order kept: adjective chains, passive constructions, "it is" sentences.
- Literal UI phrases: "قم بالنقر هنا" (do the clicking here) where "انقر هنا" is enough; "يرجى" on every line.
- English idioms carried over literally ("كسر الجليد" for a feature called Icebreaker may work; "في نهاية اليوم" for "at the end of the day" usually does not).
- Long noun stacks translated from English headlines.
- Punctuation copied from English: Latin commas and question marks (dhad DH-T10 catches the obvious ones).

Register:
- Modern Standard Arabic (فصحى) is the safe default for websites, forms, legal and government text.
- Gulf dialect can work well in social posts and playful campaigns for a local audience. Mixing the two inside one page usually reads as inconsistent.
- Pick one form of address and keep it. Many brands use the masculine imperative as the default, others write inclusively (سجّل/سجّلي, or rephrase with a noun: "التسجيل مفتوح"). Whatever the choice, be consistent.

Terminology:
- Keep a glossary. The same English term should map to the same Arabic term everywhere (course, class, programme, workshop).
- Decide once how each brand and product name appears: kept in Latin, or transliterated. Do not mix within a page.

Calls to action:
- Short imperatives that say what happens: احجز حصتك، سجّل الآن، تواصل معنا، اطلب عرض سعر.
- Avoid vague verbs translated from English ("اكتشف المزيد" everywhere).

## 4. Numbers, dates and money

- Use one digit system per site. Western digits (0 to 9) and Arabic-Indic digits (٠ to ٩) are both correct Arabic; mixing them looks careless. Persian digits (۴ ۵ ۶) are wrong in Arabic text.
- Phone numbers: international format, kept left to right: `<a href="tel:+97145551234" dir="ltr">+971 4 555 1234</a>`.
- Dates: month names differ by region. Gulf and Egyptian usage is يناير، فبراير، مارس…; the Levant and Iraq use كانون الثاني، شباط، آذار…. Pick the one your audience reads.
- Money: in Arabic copy the currency usually follows the number (٢٥٠ درهم، 250 درهم). Keep prices identical across languages: `dhad pair` checks this.

## 5. Forms

- Labels right-aligned, inputs right to left by default.
- Email, URL, phone and password inputs: `dir="ltr"`.
- Name, message and search fields: `dir="auto"`, so English and Arabic both display correctly as they are typed, plus `[dir="auto"]:placeholder-shown { direction: rtl; }` so an empty field keeps its Arabic placeholder on the right.
- Translate everything around the form: placeholders, validation messages, success and error states, the submit button, consent text and the confirmation email.
- Phone fields: offer a country code. Many visitors in the Gulf have numbers from other countries.

## 6. Multilingual SEO

- One URL per language (`/ar/...`, `/en/...`), each canonical to itself.
- hreflang on every version, listing every version including itself, plus `x-default`: `ar-AE`, `en-AE`, `x-default`. Codes are ISO 639-1 language plus optional ISO 3166-1 region: never `ae`, `uae`, `en-UK`.
- Arabic title, meta description, Open Graph title and description, and `og:locale` `ar_AE` on the Arabic pages.
- Arabic URL slugs are allowed (they are percent-encoded in links). Many sites keep Latin slugs for both languages; both work as long as hreflang is right.

## 7. Test on the devices your audience uses

- Safari on iPhone renders Arabic differently from Chrome on Android: letter-spacing still breaks Arabic joining in Safari, and almost every browser on iPhone uses Safari's engine (WebKit).
- Read the page with a screen reader in Arabic (VoiceOver on iPhone, TalkBack on Android) for at least the hero and the form: `lang` attributes decide which voice reads each part.
- Check the WhatsApp and LinkedIn link previews of the Arabic page: they show the Open Graph title, description and image, so those need to be Arabic too.
