// Script and character helpers. Everything here works on plain strings.

export const AR_LETTER = /[ؠ-يٮ-ۓەۮۯۺ-ۼۿݐ-ݿࢠ-ࣉﭐ-﷿ﹰ-ﻼ]/u;
export const AR_LETTER_G = new RegExp(AR_LETTER.source, 'gu');
export const HE_LETTER_G = /[א-תׯ-ײיִ-ﭏ]/gu;
export const LATIN_LETTER_G = /[A-Za-zÀ-ɏ]/gu;

// Letters only Persian, Urdu and other non-Arabic languages use.
const NON_ARABIC_LETTERS = /[پچژگکیٹڈڑںھہے]/gu;

// Presentation forms: pre-shaped glyphs (a PDF or design tool baked the shapes in).
// Characters used on purpose are left out: the ornate parentheses around Quran
// quotes (U+FD3E, U+FD3F), the honorific ligatures (U+FD40 to U+FD4F, U+FDCF,
// U+FDFA, U+FDFB, U+FDFE, U+FDFF), the word ligatures for Allah, Muhammad and
// others (U+FDF0 to U+FDF9), the Rial sign (U+FDFC) and the basmala (U+FDFD).
const PRESENTATION = /[\uFB50-\uFD3D\uFD50-\uFDC7\uFE70-\uFEFC]/gu;

export const count = (s, re) => {
  re.lastIndex = 0;
  const m = s.match(re);
  return m ? m.length : 0;
};

export function scripts(s) {
  const ar = count(s, AR_LETTER_G);
  const he = count(s, HE_LETTER_G);
  const la = count(s, LATIN_LETTER_G);
  return { ar, he, la, rtl: ar + he, total: ar + he + la };
}

// "rtl" when at least 60% of the letters are RTL script, "ltr" when 60% are Latin,
// "mixed" otherwise, "none" when there are fewer than 2 letters.
export function dominant(s) {
  const c = scripts(s);
  if (c.total < 2) return 'none';
  if (c.rtl / c.total >= 0.6) return 'rtl';
  if (c.la / c.total >= 0.6) return 'ltr';
  return 'mixed';
}

export const nonArabicLetters = (s) => count(s, NON_ARABIC_LETTERS);
export const presentationForms = (s) => count(s, PRESENTATION);

export const RTL_LANGS = new Set(['ar', 'fa', 'he', 'iw', 'ur', 'ps', 'sd', 'ug', 'yi', 'ckb', 'dv', 'ku', 'ks']);
export const baseLang = (lang) => String(lang || '').trim().toLowerCase().split(/[-_]/)[0];
export const isRtlLang = (lang) => RTL_LANGS.has(baseLang(lang));

// Bidi formatting characters: LRE/RLE/LRO/RLO open an embedding that PDF closes,
// LRI/RLI/FSI open an isolate that PDI closes. LRO/RLO force display order.
export function bidiBalance(s) {
  const embedOpen = count(s, /[\u202A\u202B\u202D\u202E]/gu);
  const pdf = count(s, /\u202C/gu);
  const isoOpen = count(s, /[\u2066-\u2068]/gu);
  const pdi = count(s, /\u2069/gu);
  const overrides = count(s, /[\u202D\u202E]/gu);
  return { embedOpen, pdf, isoOpen, pdi, overrides };
}

// Digit systems.
export const DIGITS = {
  western: /[0-9]+/gu,
  arabicIndic: /[٠-٩]+/gu,
  persian: /[۰-۹]+/gu,
};

export function toWesternDigits(s) {
  return s.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06F0));
}

// UTF-8 Arabic decoded as Latin-1/Windows-1252: "Ø§Ù„Ø¹Ø±Ø¨ÙŠØ©".
export const MOJIBAKE = /[ØÙÚÛ][\u0080-¿ŒœŠšŸŽžƒˆ˜–—‘-„†-•…‰‹›€™]/gu;

export const truncate = (s, n = 70) => {
  const t = String(s).replace(/\s+/g, ' ').trim();
  return [...t].length > n ? `${[...t].slice(0, n - 1).join('')}…` : t;
};
