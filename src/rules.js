import {
  AR_LETTER_G, scripts, dominant, count, nonArabicLetters, presentationForms, bidiBalance,
  isRtlLang, baseLang, MOJIBAKE, truncate,
} from './text.js';
import { PHYSICAL, physicalExempt, asymmetricShorthand, familiesOf, RTL_SCOPE, physicalUtilities, parseDecls } from './css.js';
import { checkLangTag, LOOKS_LIKE_COUNTRY, LANG_NAMES } from './codes.js';

export const CATEGORIES = {
  direction: 'Direction and language',
  layout: 'Layout mirroring',
  type: 'Arabic text and type',
  copy: 'Translation',
  seo: 'Multilingual SEO',
  forms: 'Forms',
};
export const POINTS = { high: 10, medium: 5, low: 2, info: 0 };

// ---------------------------------------------------------------------------
// Word lists

// Interface strings that are never brand names. Seen on an Arabic page, they were not translated.
const UI_STRINGS = new Set(`submit|send|send message|read more|learn more|more|see more|view more|show more|load more|see all|view all|show all|
contact|contact us|get in touch|home|about|about us|our story|services|our services|products|blog|news|careers|faq|faqs|help|support|
next|previous|prev|back|go back|close|cancel|ok|okay|yes|no|done|save|edit|delete|remove|confirm|apply|reset|clear|search|menu|
login|log in|logout|log out|sign in|sign out|sign up|register|create account|my account|account|profile|forgot password|
forgot your password?|password|username|email|email address|your email|enter your email|enter email|name|your name|full name|first name|
last name|phone|phone number|mobile|mobile number|message|your message|subject|company|city|country|address|date|time|
subscribe|subscribe now|newsletter|join now|join us|get started|start now|start free trial|try for free|try it free|book now|
book a demo|request a demo|request a quote|get a quote|apply now|enroll now|register now|buy now|shop now|order now|add to cart|
add to bag|cart|checkout|proceed to checkout|continue|continue shopping|view cart|total|subtotal|quantity|price|free|sold out|
out of stock|in stock|download|download now|upload|browse|choose file|select|choose|select an option|please select|optional|required|
privacy policy|privacy|terms|terms of use|terms and conditions|terms & conditions|cookie policy|cookies|accept|accept all|decline|
reject all|manage cookies|all rights reserved|copyright|follow us|share|share this|reply|leave a reply|leave a comment|post comment|
comments|categories|category|tags|recent posts|related posts|related articles|popular posts|archives|posted by|by|on|in|
no results found|nothing found|page not found|loading|loading...|please wait|watch video|play|pause|skip|skip to content|
filter|filters|sort by|sort|view details|details|quick view|wishlist|compare|reviews|write a review|rating|our team|team|
testimonials|gallery|portfolio|events|pricing|plans|features|solutions|partners|clients|locations|branches|call us|call now|
chat with us|live chat|subscribe to our newsletter|stay updated|get directions|open in maps|enquire now|inquire now|enquiry`
  .split(/\|\s*/).map((s) => s.trim()).filter(Boolean));

const EN_STOP = new Set('the and of to a in is are we you your our for with on at by from this that it be as or not can will more now here all get how what why who when'.split(' '));

// Fonts that carry Arabic glyphs. System fonts count: Arial, Tahoma and Segoe UI ship Arabic.
const ARABIC_FONTS = new Set([
  'cairo', 'tajawal', 'almarai', 'amiri', 'amiri quran', 'readex pro', 'changa', 'el messiri', 'lalezar', 'harmattan', 'lateef',
  'scheherazade', 'scheherazade new', 'markazi text', 'mada', 'baloo bhaijaan', 'baloo bhaijaan 2', 'reem kufi', 'mirza', 'katibeh',
  'rakkas', 'vibes', 'lemonada', 'jomhuria', 'zain', 'alexandria', 'vazirmatn', 'vazir', 'kufam', 'marhey', 'beiruti', 'alkalami',
  'ruwudu', 'gulzar', 'qahiri', 'blaka', 'handjet', 'sahel', 'shabnam', 'samim', 'estedad', 'iransans', 'iranyekan', 'yekan',
  'janna', 'janna lt', 'bahij', 'swissra', 'expo arabic', 'tanha', 'mikhak', 'noto sans', 'noto serif',
  'arial', 'tahoma', 'segoe ui', 'times new roman', 'calibri', 'microsoft sans serif', 'courier new', 'geeza pro', 'sf arabic',
  'sf pro arabic', 'al nile', 'baghdad', 'damascus', 'al bayan', 'mshtakan', 'kufi standard gk', 'diwan kufi', 'farah', 'nadeem',
  'sana', 'muna', 'arabic typesetting', 'sakkal majalla', 'traditional arabic', 'simplified arabic', 'andalus', 'aldhabi', 'urdu typesetting',
  'dubai', 'dubai font', 'dubai-regular', 'dubai-medium', 'dubai-bold', 'dubai-light',
]);
const ARABIC_FONT_HINT = /arab|kufi|naskh|ruqaa|thuluth|farsi|persian|urdu|nastaliq|\bdubai\b|\bge[ -]?ss\b|29\s?lt|hacen|w23|w20|sakkal|majalla|geeza/i;

// A leading +, brackets, or three or more space-separated digit groups (DH-D11, DH-T09).
const PHONE = /\+\s?\d[\d\s()-]{5,}\d|\(\d{2,4}\)\s?\d[\d\s-]{4,}\d|\b\d{2,4}(?:\s+\d{2,4}){2,}\b/u;
const PHONE_G = new RegExp(PHONE.source, 'gu');

const RIGHT_ARROWS = '→➜➔⟶▶►⇒⮕➡➝➞⭢⇨❯❱➤';
const LEFT_ARROWS = '←⟵◀◄⇐⬅⭠⇦❮❰';

// ---------------------------------------------------------------------------
// Context

const resolve = (dir, root) => dir || root;
const words = (s) => s.split(/\s+/).filter((w) => /[A-Za-z\u0600-ۿ]/.test(w));
const latinOnly = (s) => { const c = scripts(s); return c.la >= 2 && c.rtl === 0; };
const stripUi = (s) => s.toLowerCase().replace(/[←-⇿➔-➿▶◀►◄⬅-⮕»«›‹›»«‹>|•·:!.,*+\-–—]+/gu, ' ').replace(/\s+/g, ' ').trim();

// ---------------------------------------------------------------------------
// A small selector matcher. It answers "could this rule apply to this element?"
// conservatively: anything it cannot evaluate (sibling combinators, structural
// pseudo-classes, attribute selectors, pseudo-elements) counts as no match, so
// a finding is only reported when the rule clearly targets the element.

const STATE = /^:(hover|focus|focus-visible|focus-within|active|visited|link|any-link|target)$/i;

function parseCompound(src) {
  const c = { tag: '', id: '', classes: [], ok: true };
  const re = /(\*|[a-z][\w-]*)|#([\w-]+)|\.([\w-]+)|(::?[\w-]+(?:\([^()]*(?:\([^()]*\)[^()]*)*\))?)|(\[[^\]]*\])|(.)/gi;
  let m;
  while ((m = re.exec(src))) {
    if (m[1]) c.tag = m[1].toLowerCase();
    else if (m[2]) c.id = m[2];
    else if (m[3]) c.classes.push(m[3]);
    else if (m[4]) {
      const p = m[4].toLowerCase();
      if (p === ':root') c.tag = 'html';
      else if (!STATE.test(p)) c.ok = false;
    } else if (m[5] || m[6]) c.ok = false;
  }
  return c;
}

function parseSelector(sel) {
  const parts = [];
  let cur = '';
  let depth = 0;
  let combinator = ' ';
  const push = () => { if (cur.trim()) parts.push({ comb: combinator, ...parseCompound(cur.trim()) }); cur = ''; };
  for (const ch of sel.trim()) {
    if (ch === '(' || ch === '[') depth++;
    if (ch === ')' || ch === ']') depth--;
    if (depth === 0 && (ch === ' ' || ch === '>' || ch === '+' || ch === '~')) {
      if (cur.trim()) { push(); combinator = ' '; }
      if (ch !== ' ') combinator = ch;
      continue;
    }
    cur += ch;
  }
  push();
  return parts;
}

const compoundMatches = (c, el) => c.ok
  && (!c.tag || c.tag === '*' || c.tag === el.tag)
  && (!c.id || c.id === el.id)
  && c.classes.every((k) => el.classes.has(k));

// el: {tag, id, classes:Set}; anc: ancestors outermost first.
export function selectorMatches(selector, el, anc = []) {
  return selector.split(/,(?![^(]*\))/).some((one) => {
    const parts = parseSelector(one);
    if (!parts.length) return false;
    if (parts.some((p, i) => i > 0 && (p.comb === '+' || p.comb === '~'))) return false;
    const last = parts[parts.length - 1];
    if (!compoundMatches(last, el)) return false;
    // Walk the ancestors right to left. "a b" takes any ancestor, "a > b" only the parent.
    const from = (i, a) => {
      if (i < 0) return true;
      if (parts[i + 1].comb === '>') return a > 0 && compoundMatches(parts[i], anc[a - 1]) && from(i - 1, a - 1);
      for (let j = a - 1; j >= 0; j--) if (compoundMatches(parts[i], anc[j]) && from(i - 1, j)) return true;
      return false;
    };
    return from(parts.length - 2, anc.length);
  });
}

// Highest specificity among the selectors in a list that match the element, as
// one number (ids, classes, tags), or -1 when none matches.
function matchSpecificity(selector, el, anc = []) {
  let best = -1;
  for (const one of selector.split(/,(?![^(]*\))/)) {
    if (!selectorMatches(one, el, anc)) continue;
    const parts = parseSelector(one);
    let spec = 0;
    for (const p of parts) spec += (p.id ? 10000 : 0) + p.classes.length * 100 + (p.tag && p.tag !== '*' ? 1 : 0);
    if (spec > best) best = spec;
  }
  return best;
}

function inheritsFromRoot(selector, doc) {
  const html = { tag: 'html', id: doc.html.id || '', classes: new Set(String(doc.html.cls || '').split(/\s+/).filter(Boolean)) };
  const body = { tag: 'body', id: doc.body.id || '', classes: new Set(String(doc.body.cls || '').split(/\s+/).filter(Boolean)) };
  return selector.split(/,(?![^(]*\))/).some((one) => {
    const p = parseSelector(one);
    return (p.length === 1 && p[0].tag === '*' && !p[0].classes.length && !p[0].id && p[0].ok)
      || selectorMatches(one, html, []) || selectorMatches(one, body, [html]);
  });
}

function cssDirection(rules, doc) {
  let dir = '';
  for (const r of rules) {
    if (/\[\s*dir|:dir\(/i.test(r.selector)) continue;
    const d = r.decls.find((x) => x.prop === 'direction');
    if (!d || !/^(rtl|ltr)$/i.test(d.value)) continue;
    const html = { tag: 'html', id: doc.html.id || '', classes: new Set(String(doc.html.cls || '').split(/\s+/).filter(Boolean)) };
    const body = { tag: 'body', id: doc.body.id || '', classes: new Set(String(doc.body.cls || '').split(/\s+/).filter(Boolean)) };
    if (selectorMatches(r.selector, html, []) || selectorMatches(r.selector, body, [html])) dir = d.value.toLowerCase();
  }
  return dir;
}

// Does a @font-face unicode-range include the Arabic block? "U+0600-06FF",
// "U+06??", "U+0-10FFFF". No range at all means every character.
export function coversArabic(range) {
  if (!String(range || '').trim()) return false;
  return String(range).split(',').some((part) => {
    const m = /^\s*u\+([0-9a-f?]{1,6})(?:-([0-9a-f]{1,6}))?\s*$/i.exec(part);
    if (!m) return false;
    const lo = parseInt(m[1].replace(/\?/g, '0'), 16);
    const hi = m[2] ? parseInt(m[2], 16) : parseInt(m[1].replace(/\?/g, 'f'), 16);
    return lo <= 0x064A && hi >= 0x0627;
  });
}

// Font family names carry weights and styles: "Almarai Light", "Cairo-Bold".
const fontKey = (f) => f.toLowerCase().replace(/[-_]+/g, ' ')
  .replace(/\s+(thin|hairline|extra ?light|ultra ?light|light|regular|normal|book|medium|semi ?bold|demi ?bold|bold|extra ?bold|ultra ?bold|black|heavy|italic|oblique|variable|vf|\d{3})\b/g, '')
  .replace(/\s+/g, ' ').trim();

export function buildContext(doc, css = {}, opts = {}) {
  const rules = css.rules || [];
  const sc = scripts(doc.text);
  const htmlLang = doc.html.lang;
  const htmlDirRaw = doc.html.dir;
  const htmlDir = ['ltr', 'rtl', 'auto'].includes(String(htmlDirRaw || '').toLowerCase()) ? htmlDirRaw.toLowerCase() : '';
  const bodyDir = ['ltr', 'rtl'].includes(String(doc.body.dir || '').toLowerCase()) ? doc.body.dir.toLowerCase() : '';
  const cssDir = cssDirection(rules, doc);
  const rootDir = htmlDir || bodyDir || cssDir || 'ltr';
  const rtlShare = sc.total ? sc.rtl / sc.total : 0;
  const langBase = baseLang(htmlLang);
  const persianish = ['fa', 'ur', 'ps', 'ku', 'ckb', 'sd', 'ug'].includes(langBase) || (sc.ar > 40 && nonArabicLetters(doc.text) / sc.ar > 0.02);
  const hasArabic = sc.ar >= 20;
  const arabicContent = sc.ar >= 150 || (sc.ar >= 20 && rtlShare >= 0.1);
  const hasRtl = sc.rtl >= 20;
  const rtlSheet = Boolean(css.rtlSheet) || doc.stylesheets.some((s) => /(^|[/._-])rtl([/._-]|$)/i.test(s.href)) || /(^|\s)rtl(\s|$)/.test(doc.body.cls || '');
  const rtlRules = rules.filter((r) => r.rtl).length;
  const altLangs = new Set(doc.alternates.map((a) => baseLang(a.hreflang)));
  // Bilingual means real content in both scripts, not a language menu listing "عربي".
  const bilingual = sc.rtl >= 150 && sc.la >= 150 && rtlShare >= 0.12 && rtlShare < 0.5;
  const rtlAlternate = [...altLangs].some(isRtlLang);
  const pageRtl = rootDir === 'rtl' || rtlShare >= 0.5;

  const elOf = (tag, attrs = {}) => ({ tag, id: attrs.id || '', classes: new Set(String(attrs.class || '').split(/\s+/).filter(Boolean)) });
  const textEls = [
    ...doc.blocks.filter((b) => b.text).map((b) => ({ ...elOf(b.tag, b.attrs), text: b.text, dir: b.dir, lang: b.lang, line: b.line, anc: b.anc || [] })),
    ...doc.labels.filter((l) => !['placeholder', 'aria-label', 'title', 'option'].includes(l.kind)).map((l) => ({ ...elOf(l.kind, l.attrs), text: l.text, dir: l.dir, lang: l.lang, line: l.line, anc: l.anc || [] })),
  ];
  const arabicEls = textEls.filter((e) => dominant(e.text) === 'rtl' && count(e.text, AR_LETTER_G) >= 3);

  // Does an English (left-to-right) version of this page exist? Physical CSS is only a
  // certain bug when one stylesheet or template serves both directions.
  const ltrAlternates = (opts.network?.alternates || []).filter((a) => a.ok && !/^x-default$/i.test(a.hreflang) && !isRtlLang(a.hreflang) && !isRtlLang(a.lang));
  const ltrCounterpart = bilingual || [...altLangs].some((l) => l && l !== 'x-default' && !isRtlLang(l))
    || doc.links.some((l) => /^(english|en|eng)$/i.test(l.text.trim()) || (l.hreflang && !isRtlLang(l.hreflang)));
  const sheetKey = (u) => String(u).split(/[?#]/)[0].replace(/^https?:\/\/(www\.)?/i, '').toLowerCase();
  let sharedSheets = null;
  let sharedUtilities = null;
  if (ltrAlternates.length) {
    sharedSheets = new Set(ltrAlternates.flatMap((a) => (a.sheets || []).map(sheetKey)));
    sharedUtilities = new Set(ltrAlternates.flatMap((a) => a.utilities || []));
  }

  // Per block, from its text runs: is all of its text inside an inline isolate
  // (<span dir="ltr">, <bdi>), and which language is its text actually marked as?
  const blockInfo = new Map();
  for (const r of doc.runs) {
    if (!r.block || r.srOnly) continue;
    const n = (r.text.match(/\p{L}/gu) || []).length;
    if (!n) continue;
    const i = blockInfo.get(r.block) || { letters: 0, isolated: 0, langs: new Map() };
    i.letters += n;
    if (r.isolated) i.isolated += n;
    i.langs.set(r.lang, (i.langs.get(r.lang) || 0) + n);
    blockInfo.set(r.block, i);
  }
  const isolatedBlock = (b) => { const i = blockInfo.get(b); return Boolean(i && i.isolated === i.letters); };
  const langOf = (b) => { const i = blockInfo.get(b); return i && i.langs.size === 1 ? [...i.langs.keys()][0] : b.lang; };

  // The page's language: the lang attribute, unless the text clearly says otherwise (DH-D03).
  const fromText = sc.total > 60 ? (rtlShare >= 0.6 ? (persianish ? 'fa' : 'ar') : rtlShare <= 0.1 ? 'en' : '') : '';
  const pageLang = (fromText && (isRtlLang(fromText) !== isRtlLang(langBase) || !langBase)) ? fromText : langBase || fromText;

  return {
    ltrCounterpart, sharedSheets, sharedUtilities, sheetKey, pageLang, fromText, isolatedBlock, langOf,
    doc, opts, rules, fontFaces: css.fontFaces || [], sheets: css.sheets || [], sc, rtlShare, htmlLang, htmlDirRaw, htmlDir, bodyDir, cssDir,
    rootDir, langBase, persianish, hasArabic, arabicContent, hasRtl, rtlSheet, rtlRules, bilingual, rtlAlternate, pageRtl, arabicEls, textEls,
    url: opts.url || '', network: opts.network || null, header: opts.header || {},
    dirOf: (d) => resolve(d, rootDir),
  };
}

// Line height as a multiple of the font size, or 0 when it cannot be told from the rule.
function lineRatio(value, decls, fontShorthand = '') {
  const v = String(value || '').trim().toLowerCase();
  if (!v || v === 'normal' || /var\(|calc\(/.test(v)) return 0;
  if (/^[\d.]+$/.test(v)) return parseFloat(v);
  if (/^[\d.]+%$/.test(v)) return parseFloat(v) / 100;
  if (/^[\d.]+em$/.test(v)) return parseFloat(v);
  const px = /^([\d.]+)px$/.exec(v);
  if (px) {
    const fs = (decls.find((d) => d.prop === 'font-size') || {}).value || (/([\d.]+px)/.exec(fontShorthand) || [])[1] || '';
    const f = /^([\d.]+)px$/.exec(String(fs).trim());
    return f ? parseFloat(px[1]) / parseFloat(f[1]) : 0;
  }
  return 0;
}

// ---------------------------------------------------------------------------
// Rules

const ex = (line, text, extra = {}) => ({ line, text: truncate(text), ...extra });
const sample = (arr, n = 5) => arr.slice(0, n);

export const RULES = [
  // ---------------------------------------------------------------- direction
  {
    id: 'DH-D01', cat: 'direction', sev: 'high', title: 'Arabic page renders left to right',
    check(c) {
      if (!c.hasRtl || c.rtlShare < 0.5 || c.rootDir === 'rtl') return null;
      // dir="rtl" on a wrapper instead of <html>: the content is right to left, but
      // anything outside the wrapper (dialogs, tooltips, the scrollbar) is not.
      let inRtl = 0;
      let all = 0;
      for (const b of c.doc.blocks) {
        const n = count(b.text, AR_LETTER_G);
        all += n;
        if (b.dir === 'rtl') inRtl += n;
      }
      if (all && inRtl / all >= 0.8) {
        return {
          severity: 'low',
          detail: 'The Arabic content sits inside an element with dir="rtl", but <html> itself is left to right. Anything rendered outside that wrapper (modals, tooltips, cookie banners, the page scrollbar) stays left to right.',
          fix: 'Move dir="rtl" (and lang="ar") to the <html> element.',
          examples: [ex(c.doc.html.line, `<html${c.htmlLang !== null ? ` lang="${c.htmlLang}"` : ''}>`)],
        };
      }
      return {
        detail: `${Math.round(c.rtlShare * 100)}% of the letters on the page are Arabic script, but the page direction is ${c.htmlDir ? `dir="${c.htmlDir}"` : 'not set (so left to right)'}. Text aligns left, punctuation lands on the wrong end and the layout does not mirror.`,
        fix: 'Set it on the root element: <html lang="ar" dir="rtl">.',
        examples: [ex(c.doc.html.line, `<html${c.htmlLang !== null ? ` lang="${c.htmlLang}"` : ''}${c.htmlDirRaw !== null ? ` dir="${c.htmlDirRaw}"` : ''}>`)],
      };
    },
  },
  {
    id: 'DH-D02', cat: 'direction', sev: 'medium', title: 'Page language not declared',
    check(c) {
      if (c.htmlLang && c.htmlLang.trim()) return null;
      if (c.sc.total < 20) return null;
      const guess = c.rtlShare >= 0.5 ? (c.persianish ? 'fa' : 'ar') : 'en';
      return {
        severity: c.rtlShare >= 0.5 ? 'high' : 'medium',
        detail: 'The <html> element has no lang attribute. Screen readers pick the wrong voice, browsers guess the font and hyphenation, and search engines guess the language.',
        fix: `<html lang="${guess}"${guess !== 'en' ? ' dir="rtl"' : ''}>`,
        examples: [ex(c.doc.html.line, '<html>')],
      };
    },
  },
  {
    id: 'DH-D03', cat: 'direction', sev: 'high', title: 'Declared language does not match the text',
    check(c) {
      if (!c.htmlLang || c.sc.total < 60) return null;
      const rtlLang = isRtlLang(c.htmlLang);
      if (!rtlLang && c.rtlShare >= 0.6) {
        return {
          detail: `<html lang="${c.htmlLang}"> but ${Math.round(c.rtlShare * 100)}% of the letters are Arabic script. Screen readers read Arabic with a ${c.htmlLang} voice and search engines may index the page under the wrong language.`,
          fix: `<html lang="${c.persianish ? 'fa' : 'ar'}" dir="rtl">`,
          examples: [ex(c.doc.html.line, `<html lang="${c.htmlLang}">`)],
        };
      }
      if (rtlLang && c.rtlShare < 0.15 && c.sc.la > 200) {
        return {
          detail: `<html lang="${c.htmlLang}"> but only ${Math.round(c.rtlShare * 100)}% of the letters are RTL script. This looks like an English page built from an Arabic template.`,
          fix: '<html lang="en" dir="ltr">, and keep lang="ar" dir="rtl" for the Arabic sections only.',
          examples: [ex(c.doc.html.line, `<html lang="${c.htmlLang}">`)],
        };
      }
      return null;
    },
  },
  {
    id: 'DH-D04', cat: 'direction', sev: 'medium', title: 'dir="rtl" on a page with no RTL text',
    check(c) {
      if (c.rootDir !== 'rtl' || c.rtlShare >= 0.1 || c.sc.la < 150) return null;
      return {
        detail: `The page is set right to left but ${Math.round((1 - c.rtlShare) * 100)}% of its letters are Latin. English text is right-aligned and its punctuation moves to the wrong end.`,
        fix: 'Use dir="ltr" (or remove dir) on this page. Keep dir="rtl" for the Arabic version.',
        examples: [ex(c.doc.html.line, `dir="${c.htmlDir || c.bodyDir || c.cssDir}"`)],
      };
    },
  },
  {
    id: 'DH-D05', cat: 'direction', sev: 'low', title: 'Direction set in CSS only',
    check(c) {
      if (c.cssDir !== 'rtl' || c.htmlDir || c.bodyDir) return null;
      return {
        detail: 'The page is made right to left with CSS direction: rtl, not the dir attribute. Direction is part of the content, not its style: CSS is lost in reader mode, feeds, email and copy-paste, and HTML features such as :dir() selectors and the dirname form attribute follow the dir attribute, not the CSS.',
        fix: 'Put dir="rtl" on <html> and remove direction from the CSS.',
      };
    },
  },
  {
    id: 'DH-D06', cat: 'direction', sev: 'medium', title: 'Invalid dir or lang values',
    check(c) {
      const bad = [];
      for (const d of c.doc.dirAttrs) {
        if (!/^(ltr|rtl|auto)$/i.test(String(d.value).trim())) bad.push(ex(d.line, `<${d.tag} dir="${d.value}">`, { fix: 'dir must be ltr, rtl or auto' }));
      }
      for (const l of c.doc.langAttrs) {
        if (l.value === '') continue;
        const r = checkLangTag(l.value, { loose: true });
        if (!r.ok) bad.push(ex(l.line, `<${l.tag} lang="${l.value}">`, { fix: `${r.problem}${r.fix ? `; use "${r.fix}"` : ''}` }));
      }
      if (!bad.length) return null;
      return {
        count: bad.length,
        detail: `${bad.length} dir or lang value${bad.length > 1 ? 's are' : ' is'} not valid. Browsers ignore an invalid dir, and an invalid lang is a language that browsers and screen readers do not recognise.`,
        fix: 'Use lang="ar", lang="en", lang="ar-AE" (hyphen, ISO codes) and dir="rtl", dir="ltr" or dir="auto".',
        examples: sample(bad),
      };
    },
  },
  {
    id: 'DH-D07', cat: 'direction', sev: 'medium', title: 'Arabic blocks inside left-to-right sections',
    check(c) {
      const hits = c.doc.blocks.filter((b) => b.text && count(b.text, AR_LETTER_G) >= 8 && dominant(b.text) === 'rtl'
        && !['rtl', 'auto'].includes(c.dirOf(b.dir)) && !c.isolatedBlock(b));
      if (!hits.length || (c.rootDir !== 'rtl' && c.rtlShare >= 0.5)) return null; // D01 covers the whole page
      return {
        count: hits.length,
        detail: `${hits.length} Arabic block${hits.length > 1 ? 's sit' : ' sits'} in a left-to-right context. They align left, and full stops, question marks and brackets render at the wrong end.`,
        fix: 'Wrap Arabic sections in an element with dir="rtl" lang="ar". For text whose language you do not know (names, user content), use dir="auto".',
        examples: sample(hits.map((b) => ex(b.line, b.text))),
      };
    },
  },
  {
    id: 'DH-D08', cat: 'direction', sev: 'medium', title: 'English sentences with punctuation flipped by RTL',
    check(c) {
      const hits = c.doc.blocks.filter((b) => b.text && c.dirOf(b.dir) === 'rtl' && !c.isolatedBlock(b) && dominant(b.text) === 'ltr'
        && words(b.text).length >= 3 && /^[A-Za-z0-9"'(]/.test(b.text) && /[.!?:;%)\]]["']?$/.test(b.text));
      if (!hits.length) return null;
      return {
        count: hits.length,
        detail: `${hits.length} English block${hits.length > 1 ? 's inherit' : ' inherits'} right to left. The closing punctuation renders on the left, before the first word (".Book your seat").`,
        fix: 'Add dir="ltr" lang="en" to English blocks inside the Arabic page.',
        examples: sample(hits.map((b) => ex(b.line, b.text))),
      };
    },
  },
  {
    id: 'DH-D09', cat: 'direction', sev: 'medium', title: 'Arabic text marked with another language',
    check(c) {
      if (isRtlLang(c.htmlLang) || (c.rtlShare >= 0.6 && !c.htmlLang)) return null; // D02 or D03 covers it
      if (c.rtlShare >= 0.6) return null;
      const hits = c.doc.blocks.filter((b) => b.text && count(b.text, AR_LETTER_G) >= 8 && dominant(b.text) === 'rtl' && !isRtlLang(c.langOf(b)));
      if (!hits.length) return null;
      return {
        count: hits.length,
        detail: `${hits.length} Arabic block${hits.length > 1 ? 's are' : ' is'} inside lang="${c.htmlLang || '(none)'}" with no lang="ar" of ${hits.length > 1 ? 'their' : 'its'} own. Screen readers read ${hits.length > 1 ? 'them' : 'it'} with an English voice, which is noise.`,
        fix: 'Add lang="ar" (and dir="rtl") to each Arabic section.',
        examples: sample(hits.map((b) => ex(b.line, b.text))),
      };
    },
  },
  {
    id: 'DH-D10', cat: 'direction', sev: 'low', title: 'English text inside the Arabic page has no lang',
    check(c) {
      if (!isRtlLang(c.htmlLang)) return null;
      // Blocks DH-D08 already reports (ending in punctuation) are left to it: one fix covers both.
      const hits = c.doc.blocks.filter((b) => b.text && dominant(b.text) === 'ltr' && words(b.text).length >= 4 && isRtlLang(c.langOf(b))
        && !(c.dirOf(b.dir) === 'rtl' && !c.isolatedBlock(b) && /^[A-Za-z0-9"'(]/.test(b.text) && /[.!?:;%)\]]["']?$/.test(b.text)));
      if (!hits.length) return null;
      return {
        count: hits.length,
        detail: `${hits.length} English block${hits.length > 1 ? 's are' : ' is'} marked as Arabic by inheritance. Screen readers try to read English words with an Arabic voice.`,
        fix: 'Add lang="en" dir="ltr" to English blocks (quotes, product names in sentences, code).',
        examples: sample(hits.map((b) => ex(b.line, b.text))),
      };
    },
  },
  {
    id: 'DH-D11', cat: 'direction', sev: 'medium', title: 'Phone numbers scrambled by RTL',
    check(c) {
      const hits = [];
      for (const r of c.doc.runs) {
        if (r.isolated || r.srOnly || c.dirOf(r.dir) !== 'rtl') continue;
        if (/[\u200E\u2066\u202A\u202D]/.test(r.text)) continue;
        const m = PHONE.exec(r.text.replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x660)));
        // Seven digits or more: "12 12 12" is a code or a date, not a phone number.
        if (m && m[0].replace(/\D/g, '').length >= 7) hits.push(ex(r.line, m[0].trim()));
      }
      if (!hits.length) return null;
      return {
        count: hits.length,
        detail: `${hits.length} phone number${hits.length > 1 ? 's sit' : ' sits'} in right-to-left text without isolation. The bidi algorithm reorders the digit groups and moves "+" to the far end, so "+971 52 961 4900" can show as "4900 961 52 971+".`,
        fix: 'Wrap numbers in <bdi dir="ltr"> or <span dir="ltr">, for example <a href="tel:+971529614900" dir="ltr">+971 52 961 4900</a>.',
        examples: sample(hits),
      };
    },
  },

  // ------------------------------------------------------------------- layout
  {
    id: 'DH-L01', cat: 'layout', sev: 'medium', title: 'Physical left/right CSS on an RTL page',
    check(c) {
      if (!c.pageRtl && !c.bilingual) return null;
      if (c.rtlSheet) return null;
      // An Arabic-only site may use left/right on purpose, written for Arabic.
      if (!c.ltrCounterpart) return null;
      const shared = c.sharedSheets;
      const hits = [];
      for (const r of c.rules) {
        if (r.rtl) continue;
        if (shared && !shared.has(c.sheetKey(r.file))) continue; // known not to serve the English version
        for (const d of r.decls) {
          if (!PHYSICAL.has(d.prop) || physicalExempt(d, r.decls)) continue;
          hits.push(ex(r.line, `${r.selector} { ${d.prop}: ${d.value} }`, { file: r.file }));
        }
      }
      for (const s of shared ? [] : c.doc.styleAttrs) {
        if (c.dirOf(s.dir) !== 'rtl' && !c.bilingual) continue;
        const decls = parseDecls(String(s.css));
        for (const d of decls) {
          if (!PHYSICAL.has(d.prop) || physicalExempt(d, decls)) continue;
          hits.push(ex(s.line, `<${s.tag} style="${d.prop}: ${d.value}">`));
        }
      }
      if (hits.length < 3) return null;
      const some = c.rtlRules >= 10;
      const why = shared
        ? 'in stylesheets the English version also loads. One stylesheet serves both directions, so each of these is wrong in one of the two languages'
        : c.bilingual
          ? 'on a page that holds both Arabic and English'
          : 'and this page has an English version that likely shares the stylesheet';
      return {
        severity: some ? 'low' : 'medium',
        count: hits.length,
        detail: `${hits.length} declarations position things by left and right, ${why}${some ? `. ${c.rtlRules} RTL override rules exist, so some are handled, but each one here still needs its own override` : ''}. Typical result in Arabic: icons on the wrong side of the text, indents and borders on the wrong edge, text aligned left.`,
        fix: 'Use logical properties: margin-inline-start/end, padding-inline-start/end, inset-inline-start/end, text-align: start/end. `dhad logical style.css --write` converts them for you.',
        examples: sample(hits, 6),
      };
    },
  },
  {
    id: 'DH-L02', cat: 'layout', sev: 'medium', title: 'Physical utility classes in RTL content',
    check(c) {
      if (c.rtlSheet || !c.ltrCounterpart) return null;
      const shared = c.sharedUtilities;
      const hits = [];
      for (const t of c.doc.tailwind) {
        if (c.dirOf(t.dir) !== 'rtl') continue;
        // With the English page fetched, only classes the English markup uses too: a shared template.
        const phys = physicalUtilities(t.cls).filter((k) => !shared || shared.has(k));
        if (phys.length) hits.push(ex(t.line, `<${t.tag} class="… ${phys.slice(0, 3).join(' ')} …">`));
      }
      if (hits.length < 2) return null;
      return {
        count: hits.length,
        detail: `${hits.length} element${hits.length > 1 ? 's' : ''} in right-to-left content use left/right utility classes (ml-, pr-, text-left, float-right)${shared ? ' that the English page uses too' : ''}. They do not flip, so a template shared by both languages is wrong in one of them.`,
        fix: 'Tailwind 3.3+: ms-/me-, ps-/pe-, start-/end-, text-start/text-end, rounded-s/-e, border-s/-e. Bootstrap 5: ms-/me-, ps-/pe-, text-start/end, float-start/end. Or add rtl: variants.',
        examples: sample(hits),
      };
    },
  },
  {
    id: 'DH-L03', cat: 'layout', sev: 'medium', title: 'Directional icons not mirrored',
    check(c) {
      const globalFlip = c.rules.some((r) => r.rtl && r.decls.some((d) => /transform|scale|rotate/.test(d.prop) && /scalex\(\s*-1|scale\(\s*-1|rotatey?\(\s*180|rotate\(\s*180/i.test(d.value)));
      if (globalFlip) return null;
      const hits = c.doc.icons.filter((i) => c.dirOf(i.dir) === 'rtl' && !/flip|mirror|rtl|rotate-180|scale-x-\[?-1|-scale-x-100/i.test(i.cls));
      if (!hits.length) return null;
      return {
        count: hits.length,
        detail: `${hits.length} arrow or chevron icon${hits.length > 1 ? 's point' : ' points'} the left-to-right way inside right-to-left content. In Arabic, "next" points left and "back" points right; an unflipped arrow points back at the button text.`,
        fix: 'Mirror directional icons in RTL: [dir="rtl"] .icon-arrow { transform: scaleX(-1); }, or swap to the opposite icon. Do not flip icons that are not about direction (play, check, clock).',
        examples: sample(hits.map((i) => ex(i.line, i.name))),
      };
    },
  },
  {
    id: 'DH-L04', cat: 'layout', sev: 'medium', title: 'Text arrows point the wrong way in RTL labels',
    check(c) {
      const right = new RegExp(`[${RIGHT_ARROWS}]\\s*$`, 'u');
      const leftStart = new RegExp(`^\\s*[${LEFT_ARROWS}]`, 'u');
      const hits = c.doc.labels.filter((l) => (l.kind === 'a' || l.kind === 'button' || l.kind === 'li')
        && c.dirOf(l.dir) === 'rtl' && count(l.text, AR_LETTER_G) >= 2
        && (right.test(l.text) || leftStart.test(l.text)));
      if (!hits.length) return null;
      return {
        count: hits.length,
        detail: `${hits.length} Arabic link or button label${hits.length > 1 ? 's use' : ' uses'} an arrow that points back into the text. Arrows like → do not mirror in RTL: at the end of an Arabic label it should be ←.`,
        fix: 'In Arabic labels use ← for "next / read more" and → for "back". Better: use an icon and mirror it with CSS.',
        examples: sample(hits.map((l) => ex(l.line, l.text))),
      };
    },
  },
  {
    id: 'DH-L05', cat: 'layout', sev: 'low', title: 'Asymmetric shorthands that cannot mirror',
    check(c) {
      if ((!c.pageRtl && !c.bilingual) || c.rtlSheet || !c.ltrCounterpart) return null;
      const hits = [];
      for (const r of c.rules) {
        if (r.rtl) continue;
        if (c.sharedSheets && !c.sharedSheets.has(c.sheetKey(r.file))) continue;
        for (const d of r.decls) if (asymmetricShorthand(d)) hits.push(ex(r.line, `${r.selector} { ${d.prop}: ${d.value} }`, { file: r.file }));
      }
      if (hits.length < 3) return null;
      return {
        count: hits.length,
        detail: `${hits.length} margin, padding or border-radius shorthands set a different left and right. They keep the left-to-right shape in Arabic.`,
        fix: 'Split them: margin-block: 0 8px; margin-inline: 24px 0; (start then end).',
        examples: sample(hits),
      };
    },
  },
  {
    id: 'DH-L06', cat: 'layout', sev: 'high', title: 'CSS forces left to right on the page',
    check(c) {
      if (!c.pageRtl) return null;
      // A later [dir=rtl] or :lang(ar) rule that sets direction back to rtl undoes it.
      if (c.rules.some((r) => r.rtl && r.decls.some((d) => d.prop === 'direction' && /^rtl$/i.test(d.value)))) return null;
      const hits = [];
      for (const r of c.rules) {
        if (r.rtl) continue;
        const d = r.decls.find((x) => x.prop === 'direction' && /^ltr$/i.test(x.value));
        if (!d) continue;
        if (/(^|,)\s*(html|body|:root|\*|main|#page|\.site|\.wrapper|\.container|\.page|#app|#root)\s*(,|$)/i.test(r.selector)) hits.push(ex(r.line, `${r.selector} { direction: ltr }`, { file: r.file }));
      }
      if (!hits.length) return null;
      return {
        count: hits.length,
        detail: 'A broad CSS rule sets direction: ltr, which overrides dir="rtl" on everything it matches.',
        fix: 'Remove direction from these rules, or scope them to [dir="ltr"].',
        examples: sample(hits),
      };
    },
  },

  // --------------------------------------------------------------------- type
  {
    id: 'DH-T01', cat: 'type', sev: 'medium', title: 'No Arabic font in the font stack',
    check(c) {
      if (!c.arabicContent) return null;
      const fams = new Set();
      const add = (v) => familiesOf(v).forEach((f) => fams.add(f));
      for (const r of c.rules) {
        for (const d of r.decls) {
          if (d.prop === 'font-family') add(d.value);
          if (d.prop === 'font') { const m = /[\d.]+(?:px|em|rem|%|pt|vw|vh)(?:\s*\/\s*[\w.%]+)?\s+(.+)$/i.exec(d.value); if (m) add(m[1]); }
        }
      }
      for (const s of c.doc.styleAttrs) { const m = /font-family\s*:\s*([^;]+)/i.exec(s.css); if (m) add(m[1]); }
      for (const href of c.doc.fontLinks) {
        if (/subset=[^&]*arabic/i.test(href)) return null;
        for (const m of href.matchAll(/family=([^&:]+)/g)) fams.add(decodeURIComponent(m[1]).replace(/\+/g, ' ').toLowerCase());
      }
      for (const f of c.fontFaces) {
        if (coversArabic(f.range)) return null;
        fams.add(f.family);
      }
      const named = [...fams].filter((f) => !/^(var\(|inherit|initial|unset|sans-serif|serif|monospace|cursive|fantasy|system-ui|ui-[\w-]+|-apple-system|blinkmacsystemfont|emoji|math|fangsong)/.test(f));
      if (!named.length) return null;
      if (named.some((f) => ARABIC_FONTS.has(f) || ARABIC_FONTS.has(fontKey(f)) || ARABIC_FONT_HINT.test(f))) return null;
      return {
        detail: `The page has Arabic text but every font it loads is Latin-only (${named.slice(0, 5).join(', ')}). Arabic falls back to the device's own Arabic font, which differs between Windows, Apple devices and Android, so the Arabic page looks different on every device and does not match the brand.`,
        fix: 'Add an Arabic face and use it for lang="ar": IBM Plex Sans Arabic, Noto Kufi Arabic, Readex Pro, Cairo, Tajawal or Almarai. :lang(ar) { font-family: "IBM Plex Sans Arabic", sans-serif; }',
      };
    },
  },
  {
    id: 'DH-T02', cat: 'type', sev: 'medium', title: 'Letter-spacing breaks Arabic joining',
    check(c) {
      if (!c.arabicEls.length) return null;
      const reset = c.rules.some((r) => (RTL_SCOPE.test(r.selector)) && r.decls.some((d) => d.prop === 'letter-spacing' && /^(0|0px|0em|normal)$/i.test(d.value)));
      if (reset) return null;
      const hits = [];
      for (const r of c.rules) {
        if (r.rtl) continue;
        const d = r.decls.find((x) => x.prop === 'letter-spacing' && !/^(0|0px|0em|0rem|normal|inherit|initial|unset)$/i.test(x.value) && !/^var\(/.test(x.value));
        if (!d) continue;
        const el = inheritsFromRoot(r.selector, c.doc) ? c.arabicEls[0] : c.arabicEls.find((e) => selectorMatches(r.selector, e, e.anc));
        if (el) hits.push(ex(r.line, `${r.selector} { letter-spacing: ${d.value} } → "${truncate(el.text, 30)}"`, { file: r.file }));
      }
      for (const s of c.doc.styleAttrs) {
        const m = /letter-spacing\s*:\s*([^;]+)/i.exec(s.css);
        if (m && !/^\s*(0|0px|normal)\s*$/i.test(m[1]) && isRtlLang(s.lang)) hits.push(ex(s.line, `<${s.tag} style="letter-spacing: ${m[1].trim()}">`));
      }
      if (!hits.length) return null;
      return {
        count: hits.length,
        detail: `${hits.length} rule${hits.length > 1 ? 's add' : ' adds'} letter-spacing to elements that hold Arabic. Arabic letters join. Safari still inserts the spacing and pulls Arabic words apart, and so does almost every browser on iPhone, since they run on WebKit. Chrome 137+ and Firefox 148+ ignore letter-spacing for Arabic.`,
        fix: 'Reset it for Arabic: :lang(ar) { letter-spacing: 0; } (or [dir="rtl"] ...). Use font weight or size for emphasis instead.',
        examples: sample(hits),
      };
    },
  },
  {
    id: 'DH-T03', cat: 'type', sev: 'low', title: 'Faux italic on Arabic text',
    check(c) {
      const reset = c.rules.some((r) => RTL_SCOPE.test(r.selector) && r.decls.some((d) => d.prop === 'font-style' && /normal/i.test(d.value)));
      if (reset) return null;
      const hits = c.doc.italics.filter((i) => count(i.text, AR_LETTER_G) >= 3 && dominant(i.text) === 'rtl').map((i) => ex(i.line, `<${i.tag}>${i.text}</${i.tag}>`));
      for (const r of c.rules) {
        if (r.rtl) continue;
        if (!r.decls.some((d) => d.prop === 'font-style' && /italic|oblique/i.test(d.value))) continue;
        const el = inheritsFromRoot(r.selector, c.doc) ? c.arabicEls[0] : c.arabicEls.find((e) => selectorMatches(r.selector, e, e.anc));
        if (el) hits.push(ex(r.line, `${r.selector} { font-style: italic } → "${truncate(el.text, 30)}"`, { file: r.file }));
      }
      if (!hits.length) return null;
      return {
        count: hits.length,
        detail: `${hits.length} Arabic run${hits.length > 1 ? 's are' : ' is'} set in italic. Arabic has no italic, so the browser slants the glyphs, which reads as broken.`,
        fix: ':lang(ar) em, :lang(ar) i, :lang(ar) cite { font-style: normal; font-weight: 700; } and emphasise with weight or colour.',
        examples: sample(hits),
      };
    },
  },
  {
    id: 'DH-T04', cat: 'type', sev: 'high', title: 'Pre-shaped Arabic (presentation forms)',
    check(c) {
      const all = [c.doc.text, c.doc.title, ...c.doc.labels.map((l) => l.text)].join(' ');
      const n = presentationForms(all);
      if (n < 4) return null;
      const where = c.doc.runs.find((r) => presentationForms(r.text) > 0) || c.doc.labels.find((l) => presentationForms(l.text) > 0);
      return {
        count: n,
        detail: `${n} characters are Arabic presentation forms: glyph shapes baked in by a PDF or design tool, not real letters. The text cannot be searched, indexed, copied or read by a screen reader, and it often appears in reverse order.`,
        fix: 'Replace it with the original Unicode text (type it, or copy from the source document, not from a PDF or an image export).',
        examples: where ? [ex(where.line, where.text)] : [],
      };
    },
  },
  {
    id: 'DH-T05', cat: 'type', sev: 'high', title: 'Garbled Arabic (encoding error)',
    check(c) {
      const all = `${c.doc.text} ${c.doc.title}`;
      const n = count(all, MOJIBAKE);
      if (n < 6) return null;
      const where = c.doc.runs.find((r) => count(r.text, MOJIBAKE) > 0);
      return {
        count: n,
        detail: 'Arabic UTF-8 bytes are being shown as Latin-1 characters ("Ø§Ù„..."). Visitors see gibberish.',
        fix: 'Save the file as UTF-8, serve Content-Type: text/html; charset=utf-8, put <meta charset="utf-8"> first in <head>, and re-import any database text that was double-encoded.',
        examples: where ? [ex(where.line, where.text)] : [],
      };
    },
  },
  {
    id: 'DH-T06', cat: 'type', sev: 'high', title: 'Bidi override characters in the text',
    check(c) {
      const all = [c.doc.text, c.doc.title, ...c.doc.labels.map((l) => l.text), ...c.doc.links.map((l) => l.href)].join(' ');
      const { overrides } = bidiBalance(all);
      if (!overrides) return null;
      const where = c.doc.runs.find((r) => /[\u202D\u202E]/.test(r.text));
      return {
        count: overrides,
        detail: `${overrides} LRO/RLO override character${overrides > 1 ? 's force' : ' forces'} the display order of the text. Overrides are how spoofed file names and links ("invoice\\u202Efdp.exe") are made, and they make the visible text differ from what is copied or indexed.`,
        fix: 'Remove U+202D and U+202E. To set direction use dir="rtl"/"ltr" or <bdi>; for a single mark use U+200F (RLM) or U+200E (LRM).',
        examples: where ? [ex(where.line, where.text.replace(/[\u202D\u202E]/g, '⟦OVERRIDE⟧'))] : [],
      };
    },
  },
  {
    id: 'DH-T07', cat: 'type', sev: 'medium', title: 'Unbalanced bidi embedding characters',
    check(c) {
      const hits = [];
      for (const r of [...c.doc.blocks.map((b) => ({ line: b.line, text: b.text })), { line: 0, text: c.doc.title }]) {
        const b = bidiBalance(r.text);
        if (b.embedOpen > b.pdf || b.isoOpen > b.pdi) hits.push(ex(r.line, r.text.replace(/[\u202A-\u202E\u2066-\u2069]/g, '⟦·⟧')));
      }
      if (!hits.length) return null;
      return {
        count: hits.length,
        detail: `${hits.length} block${hits.length > 1 ? 's open' : ' opens'} a bidi embedding or isolate (LRE, RLE, LRI, RLI, FSI) without closing it. The direction leaks into the text after it.`,
        fix: 'Close every embedding with U+202C (PDF) and every isolate with U+2069 (PDI), or replace them with <bdi> / dir attributes.',
        examples: sample(hits),
      };
    },
  },
  {
    id: 'DH-T08', cat: 'type', sev: 'medium', title: 'Persian digits in Arabic text',
    check(c) {
      if (c.persianish) return null;
      const hits = c.doc.blocks.filter((b) => /[۰-۹]/.test(b.text) && dominant(b.text) === 'rtl');
      if (!hits.length) return null;
      return {
        count: hits.length,
        detail: `${hits.length} Arabic block${hits.length > 1 ? 's use' : ' uses'} Persian digits (۴ ۵ ۶) instead of Arabic-Indic (٤ ٥ ٦). They look wrong to Arabic readers and break search and number parsing.`,
        fix: 'Use Arabic-Indic digits ٠١٢٣٤٥٦٧٨٩ (U+0660 to U+0669) or Western digits. Check the keyboard layout or CMS plugin that produced them.',
        examples: sample(hits.map((b) => ex(b.line, b.text))),
      };
    },
  },
  {
    id: 'DH-T09', cat: 'type', sev: 'low', title: 'Two digit systems in Arabic copy',
    check(c) {
      let west = 0;
      let east = 0;
      const exWest = [];
      const exEast = [];
      for (const b of c.doc.blocks) {
        if (dominant(b.text) !== 'rtl') continue;
        // Phone numbers are written in Western digits even in Arabic-Indic copy: not counted.
        const w = (b.text.replace(PHONE_G, ' ').match(/[0-9]+/g) || []).length;
        const e = (b.text.match(/[٠-٩]+/g) || []).length;
        west += w; east += e;
        if (w && exWest.length < 2) exWest.push(ex(b.line, b.text));
        if (e && exEast.length < 2 && !exWest.some((x) => x.line === b.line && x.text === truncate(b.text))) exEast.push(ex(b.line, b.text));
      }
      if (west < 2 || east < 2) return null;
      return {
        detail: `The Arabic copy mixes Western digits (${west} numbers) with Arabic-Indic digits (${east} numbers). Prices and dates look inconsistent from one section to the next.`,
        fix: 'Pick one system for the Arabic site and convert the rest. In the UAE and Gulf, Western digits are the common choice for prices and phone numbers.',
        examples: [...exWest, ...exEast],
      };
    },
  },
  {
    id: 'DH-T10', cat: 'type', sev: 'low', title: 'Latin punctuation in Arabic sentences',
    check(c) {
      let n = 0;
      const hits = [];
      for (const b of c.doc.blocks) {
        if (dominant(b.text) !== 'rtl') continue;
        const k = count(b.text, /[ء-ي]\s?,(?=\s?[ء-ي])|[ء-ي]\s?\?|[ء-ي]\s?;(?=\s?[ء-ي])/gu);
        if (k) { n += k; if (hits.length < 5) hits.push(ex(b.line, b.text)); }
      }
      if (n < 3) return null;
      return {
        count: n,
        detail: `${n} English commas, question marks or semicolons sit between Arabic words. They render mirrored or too small next to Arabic letters and read as a translation shortcut.`,
        fix: 'Use Arabic punctuation: comma ، (U+060C), question mark ؟ (U+061F), semicolon ؛ (U+061B).',
        examples: hits,
      };
    },
  },
  {
    id: 'DH-T11', cat: 'type', sev: 'low', title: 'Tatweel used to stretch words',
    check(c) {
      const hits = c.doc.blocks.filter((b) => /ـ{2,}/.test(b.text));
      if (!hits.length) return null;
      return {
        count: hits.length,
        detail: `${hits.length} block${hits.length > 1 ? 's stretch' : ' stretches'} words with repeated tatweel (ـــ). The stretched word no longer matches in search, and screen readers spell it out.`,
        fix: 'Remove the tatweel characters. For justified Arabic, let the browser handle it (text-align: justify).',
        examples: sample(hits.map((b) => ex(b.line, b.text))),
      };
    },
  },
  {
    id: 'DH-T12', cat: 'type', sev: 'medium', title: 'Arabic page without UTF-8',
    check(c) {
      if (!c.hasRtl) return null;
      const headerCs = (/charset=([\w-]+)/i.exec(c.header['content-type'] || '') || [])[1]?.toLowerCase() || '';
      const cs = headerCs || c.doc.charset;
      if (/^utf-?8$/i.test(cs)) return null;
      if (!cs) {
        return {
          severity: 'low',
          detail: 'No character encoding is declared. Arabic text turns into gibberish when the server, a proxy or a browser guesses wrong.',
          fix: 'Add <meta charset="utf-8"> as the first element in <head>.',
        };
      }
      return {
        detail: `The page declares ${cs}. Legacy Arabic encodings (windows-1256, iso-8859-6) break on copy-paste into other systems and cannot hold emoji or other scripts.`,
        fix: 'Convert the files and database to UTF-8 and declare <meta charset="utf-8">.',
      };
    },
  },

  {
    id: 'DH-T13', cat: 'type', sev: 'low', title: 'Line height too tight for Arabic text',
    check(c) {
      if (!c.arabicContent) return null;
      // An RTL or :lang(ar) rule that opens the line height up again handles it.
      const opened = c.rules.some((r) => RTL_SCOPE.test(r.selector) && r.decls.some((d) => d.prop === 'line-height' && lineRatio(d.value, r.decls) >= 1.3));
      if (opened) return null;
      // Paragraph text only: list items and table cells are often headlines or labels
      // whose line boxes are set by inline children dhad does not model.
      const BODY = new Set(['p', 'dd', 'blockquote', 'figcaption']);
      const body = c.arabicEls.filter((e) => BODY.has(e.tag) && count(e.text, AR_LETTER_G) >= 40);
      if (!body.length) return null;
      // Follow the cascade: the line height an element gets is the winning rule on the
      // element itself, or failing that the nearest ancestor's (it inherits). So a
      // normalize.css "html { line-height: 1.15 }" overridden by "p { line-height: 1.7 }"
      // is not a problem.
      const lh = c.rules.filter((r) => !r.rtl && !/print/i.test(r.media) && r.decls.some((d) => d.prop === 'line-height' || (d.prop === 'font' && /\/\s*[\d.]/.test(d.value))));
      if (!lh.length) return null;
      const valueOf = (r) => {
        const d = [...r.decls].reverse().find((x) => x.prop === 'line-height' || (x.prop === 'font' && /\/\s*[\d.]/.test(x.value)));
        if (d.prop === 'line-height') return { text: d.value, ratio: lineRatio(d.value, r.decls) };
        return { text: d.value, ratio: lineRatio((/\/\s*([\d.]+(?:px|em|rem|%)?)/.exec(d.value) || [])[1] || '', r.decls, d.value) };
      };
      const winner = (el, anc) => {
        let best = null;
        lh.forEach((r, order) => {
          const spec = matchSpecificity(r.selector, el, anc);
          if (spec < 0) return;
          if (!best || spec > best.spec || (spec === best.spec && order > best.order)) best = { r, spec, order };
        });
        return best?.r || null;
      };
      const byRule = new Map();
      for (const e of body) {
        let rule = winner(e, e.anc);
        for (let i = e.anc.length - 1; !rule && i >= 0; i--) rule = winner(e.anc[i], e.anc.slice(0, i));
        if (!rule) continue;
        const v = valueOf(rule);
        if (!(v.ratio > 0 && v.ratio < 1.3)) continue;
        if (!byRule.has(rule)) byRule.set(rule, { v, el: e });
      }
      if (!byRule.size) return null;
      const hits = [...byRule].map(([r, { v, el }]) => ex(r.line, `${r.selector} { line-height: ${v.text} } → "${truncate(el.text, 30)}"`, { file: r.file }));
      return {
        count: hits.length,
        detail: `Arabic paragraphs end up with a line height under 1.3 (${hits.length} rule${hits.length > 1 ? 's' : ''}, after following the cascade). Arabic carries dots and marks above and below the letters, so at English line heights they touch the lines around them and paragraphs read as a dense block.`,
        fix: ':lang(ar) p, :lang(ar) li { line-height: 1.7; } (about 1.6 to 1.8 for Arabic body text).',
        examples: sample(hits),
      };
    },
  },
  // --------------------------------------------------------------------- copy
  {
    id: 'DH-C01', cat: 'copy', sev: 'high', title: 'Placeholder text left on the page',
    check(c) {
      const hay = [c.doc.text, c.doc.title, ...c.doc.labels.map((l) => l.text), c.doc.meta.description || ''].join(' \n ');
      const norm = hay.replace(/[\u064B-\u0652ـ]/g, '');
      const found = [];
      if (/هذا النص هو مثال لنص/.test(norm)) found.push('هذا النص هو مثال لنص يمكن أن يستبدل…');
      if (/لوريم\s+[إا]يبسوم/.test(norm)) found.push('لوريم إيبسوم…');
      if (/\blorem ipsum\b/i.test(hay)) found.push('Lorem ipsum…');
      if (/\b(?:Your|Add your|Insert) (?:heading|title|text) here\b/i.test(hay)) found.push('"Add your heading here"');
      if (!found.length) return null;
      const where = c.doc.runs.find((r) => /هذا النص هو مثال|لوريم|lorem ipsum|(?:heading|title|text) here/i.test(r.text.replace(/[\u064B-\u0652ـ]/g, '')));
      return {
        count: found.length,
        detail: `Dummy text is still published (${found.join(', ')}). The Arabic dummy paragraph is the Arabic world's lorem ipsum, and it is easy to miss when nobody on the team reads Arabic.`,
        fix: 'Replace it with real copy before the page goes live.',
        examples: where ? [ex(where.line, where.text)] : [],
      };
    },
  },
  {
    id: 'DH-C02', cat: 'copy', sev: 'high', title: 'Untranslated buttons and labels',
    check(c) {
      if (c.rtlShare < 0.5 && !isRtlLang(c.htmlLang)) return null;
      const seen = new Map();
      for (const l of c.doc.labels) {
        if (!latinOnly(l.text)) continue;
        const key = stripUi(l.text);
        if (!UI_STRINGS.has(key)) continue;
        if (l.lang && !isRtlLang(l.lang)) continue; // deliberately marked as another language
        if (!seen.has(key)) seen.set(key, ex(l.line, `${l.kind === 'placeholder' ? 'placeholder: ' : l.kind === 'aria-label' ? 'aria-label: ' : ''}${l.text}`));
      }
      for (const i of c.doc.images) {
        if (i.alt && latinOnly(i.alt) && UI_STRINGS.has(stripUi(i.alt)) && !seen.has(stripUi(i.alt))) seen.set(stripUi(i.alt), ex(i.line, `alt: ${i.alt}`));
      }
      if (!seen.size) return null;
      return {
        count: seen.size,
        detail: `The page is Arabic but ${seen.size} interface string${seen.size > 1 ? 's are' : ' is'} still in English. Template and plugin strings (buttons, form labels, footers) are the ones translators never see.`,
        fix: 'Translate them in the theme or plugin language files (WordPress: Loco Translate or WPML String Translation), not only in the page editor.',
        examples: sample([...seen.values()], 8),
      };
    },
  },
  {
    id: 'DH-C03', cat: 'copy', sev: 'medium', title: 'Title or description in the wrong language',
    check(c) {
      if (c.sc.total < 80) return null;
      const fields = [
        ['title', c.doc.title],
        ['meta description', c.doc.meta.description || ''],
        ['og:title', c.doc.meta['og:title'] || ''],
        ['og:description', c.doc.meta['og:description'] || ''],
      ];
      const hits = [];
      for (const [name, v] of fields) {
        if (!v) continue;
        const s = scripts(v);
        if (c.rtlShare >= 0.6 && s.rtl === 0 && words(v).length >= (name === 'title' ? 4 : 6)) hits.push(ex(0, `${name}: ${v}`));
        if (c.rtlShare <= 0.1 && s.rtl >= 6 && dominant(v) === 'rtl') hits.push(ex(0, `${name}: ${v}`));
      }
      if (!hits.length) return null;
      const arabic = c.rtlShare >= 0.6;
      return {
        count: hits.length,
        detail: `The page is ${arabic ? 'Arabic' : 'English'} but ${hits.length} of its title and description fields ${hits.length > 1 ? 'are' : 'is'} in ${arabic ? 'English' : 'Arabic'}. Search results and link previews show the wrong language.`,
        fix: `Write the ${arabic ? 'Arabic' : 'English'} title and description for this version. In WordPress with Yoast or Rank Math, they are set per language.`,
        examples: hits,
      };
    },
  },
  {
    id: 'DH-C04', cat: 'copy', sev: 'low', title: 'English paragraphs left in the Arabic page',
    check(c) {
      if (c.rtlShare < 0.7) return null;
      const hits = c.doc.blocks.filter((b) => {
        if (dominant(b.text) !== 'ltr' || (c.langOf(b) && !isRtlLang(c.langOf(b)))) return false;
        const w = b.text.toLowerCase().split(/\s+/);
        return w.length >= 6 && w.filter((x) => EN_STOP.has(x)).length >= 2;
      });
      if (!hits.length) return null;
      return {
        count: hits.length,
        detail: `${hits.length} English paragraph${hits.length > 1 ? 's' : ''} in the Arabic page ${hits.length > 1 ? 'have' : 'has'} no Arabic version.`,
        fix: 'Translate them, or if they are meant to stay English (a quote, a legal notice), mark them lang="en" dir="ltr".',
        examples: sample(hits.map((b) => ex(b.line, b.text))),
      };
    },
  },
  {
    id: 'DH-C05', cat: 'copy', sev: 'low', title: 'English alt text and accessible names on the Arabic page',
    check(c) {
      if (c.rtlShare < 0.6) return null;
      const hits = [];
      const marked = (lang) => lang && !isRtlLang(lang);
      for (const i of c.doc.images) if (i.alt && latinOnly(i.alt) && words(i.alt).length >= 2 && !marked(i.lang)) hits.push(ex(i.line, `alt: ${i.alt}`));
      for (const l of c.doc.labels) if ((l.kind === 'aria-label' || l.kind === 'title') && latinOnly(l.text) && words(l.text).length >= 2 && !marked(l.lang) && !UI_STRINGS.has(stripUi(l.text))) hits.push(ex(l.line, `${l.kind}: ${l.text}`));
      if (hits.length < 2) return null;
      return {
        count: hits.length,
        detail: `${hits.length} image descriptions or aria-labels are in English. Arabic screen reader users hear English, and image search indexes the Arabic page with English text.`,
        fix: 'Translate alt, aria-label and title attributes along with the visible copy.',
        examples: sample(hits),
      };
    },
  },

  {
    id: 'DH-C06', cat: 'copy', sev: 'low', title: 'English dates in Arabic copy',
    check(c) {
      const MONTH = /\b(January|February|March|April|May|June|July|August|September|October|November|December|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\b|\b(Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)\.?\s+\d{1,4}\b|\b\d{1,2}\s+(Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)\b/;
      const hits = c.doc.blocks.filter((b) => b.text && dominant(b.text) === 'rtl' && count(b.text, AR_LETTER_G) >= 6 && MONTH.test(b.text) && !(c.langOf(b) && !isRtlLang(c.langOf(b))));
      if (!hits.length) return null;
      return {
        count: hits.length,
        detail: `${hits.length} Arabic block${hits.length > 1 ? 's contain' : ' contains'} English month or day names. Dates usually come from a template or plugin that formats them in English whatever the page language.`,
        fix: 'Format dates with the page locale: in JavaScript new Intl.DateTimeFormat("ar-AE", { dateStyle: "long" }); in WordPress set the site language so date_i18n() returns Arabic month names (يناير، فبراير…).',
        examples: sample(hits.map((b) => ex(b.line, b.text))),
      };
    },
  },
  // ---------------------------------------------------------------------- seo
  {
    id: 'DH-S01', cat: 'seo', sev: 'medium', title: 'Language switcher without hreflang',
    check(c) {
      if (c.doc.alternates.length) return null;
      const sw = switcherLinks(c);
      if (!sw.length) return null;
      // Dozens of language links (Wikipedia, international bodies) are a directory of
      // separate sites, not translations of this page.
      if (c.doc.links.filter((l) => l.hreflang).length > 30) return null;
      return {
        detail: 'The page links to another language version but declares no hreflang alternates. Google may show the English page to Arabic searchers (and the other way round), or treat the two versions as duplicates.',
        fix: 'In <head> of every version: <link rel="alternate" hreflang="en" href="https://site.com/en/page">, <link rel="alternate" hreflang="ar" href="https://site.com/ar/page">, plus hreflang="x-default".',
        examples: sample(sw.map((l) => ex(l.line, `${l.text} → ${l.href}`)), 3),
      };
    },
  },
  {
    id: 'DH-S02', cat: 'seo', sev: 'high', title: 'Invalid hreflang codes',
    check(c) {
      const hits = [];
      // On a site with many languages "uk" really is Ukrainian and "sa" Sanskrit.
      const langs = new Set(c.doc.alternates.map((a) => baseLang(a.hreflang)));
      for (const a of c.doc.alternates) {
        const v = String(a.hreflang).trim();
        const bare = v.toLowerCase();
        const fetched = c.network?.alternates?.find((x) => x.hreflang === a.hreflang && x.ok);
        if (LOOKS_LIKE_COUNTRY[bare] && langs.size <= 6 && baseLang(c.htmlLang) !== bare && !(fetched && baseLang(fetched.lang) === bare)) {
          const k = LOOKS_LIKE_COUNTRY[bare];
          hits.push(ex(a.line, `hreflang="${v}"`, { fix: `"${bare}" is ${k.lang}, not ${k.meant}. Use ${k.fix}.` }));
          continue;
        }
        const r = checkLangTag(v, { hreflang: true });
        if (!r.ok) hits.push(ex(a.line, `hreflang="${v}"`, { fix: `${r.problem}${r.fix ? `; use ${r.fix}` : ''}` }));
      }
      if (!hits.length) return null;
      return {
        count: hits.length,
        detail: `${hits.length} hreflang value${hits.length > 1 ? 's are' : ' is'} wrong. Google ignores invalid values, and a valid-but-wrong one targets another language entirely ("ae" is Avestan, "sa" is Sanskrit).`,
        fix: 'Use ISO 639-1 language, optionally a hyphen and an ISO 3166-1 region: ar, ar-AE, en-AE, en-GB, x-default.',
        examples: sample(hits),
      };
    },
  },
  {
    id: 'DH-S03', cat: 'seo', sev: 'high', title: 'Relative hreflang URLs',
    check(c) {
      const hits = c.doc.alternates.filter((a) => !/^https?:\/\//i.test(a.href.trim()));
      if (!hits.length) return null;
      return {
        count: hits.length,
        detail: `${hits.length} hreflang link${hits.length > 1 ? 's use' : ' uses'} a relative URL. Google requires fully qualified URLs in hreflang and ignores the rest.`,
        fix: 'Write the full URL with scheme and host: https://example.com/ar/page.',
        examples: sample(hits.map((a) => ex(a.line, `hreflang="${a.hreflang}" href="${a.href}"`))),
      };
    },
  },
  {
    id: 'DH-S04', cat: 'seo', sev: 'medium', title: 'hreflang set does not include this page',
    check(c) {
      if (!c.doc.alternates.length) return null;
      // With a real page URL, compare URLs. For a file, compare languages: the
      // canonical cannot stand in for the page's URL because it may be wrong (DH-S07).
      if (c.url) {
        const self = selfUrls(c);
        if (c.doc.alternates.some((a) => self.has(normUrl(absUrl(a.href, c.url))))) return null;
        // A self entry that redirects here still names this page (DH-S09 reports the redirect).
        if (c.network?.alternates?.some((a) => a.ok && self.has(normUrl(a.finalUrl)))) return null;
        return {
          detail: 'The page lists hreflang alternates but none of them points to this page itself. Every version must list all versions, including itself.',
          fix: `Add <link rel="alternate" hreflang="${c.langBase || 'ar'}" href="${c.url || 'this page URL'}">.`,
        };
      }
      if (!c.langBase) return null;
      if (c.doc.alternates.some((a) => baseLang(a.hreflang) === c.langBase)) return null;
      return {
        detail: `The page is lang="${c.htmlLang}" but none of its hreflang alternates is ${c.langBase}. Every version must list itself.`,
        fix: `Add <link rel="alternate" hreflang="${c.langBase}" href="(this page's full URL)">.`,
      };
    },
  },
  {
    id: 'DH-S05', cat: 'seo', sev: 'low', title: 'No x-default',
    check(c) {
      if (c.doc.alternates.length < 2 || c.doc.alternates.some((a) => /^x-default$/i.test(a.hreflang.trim()))) return null;
      return {
        detail: 'hreflang alternates exist but there is no x-default, the page Google shows when no listed language matches the searcher.',
        fix: '<link rel="alternate" hreflang="x-default" href="https://site.com/"> (usually the language chooser or the main market version).',
      };
    },
  },
  {
    id: 'DH-S06', cat: 'seo', sev: 'high', title: 'Conflicting hreflang entries',
    check(c) {
      const byCode = new Map();
      const byUrl = new Map();
      const hits = [];
      for (const a of c.doc.alternates) {
        const code = a.hreflang.trim().toLowerCase();
        const url = normUrl(absUrl(a.href, c.url));
        if (byCode.has(code) && byCode.get(code) !== url) hits.push(ex(a.line, `hreflang="${a.hreflang}" points to two URLs`));
        byCode.set(code, url);
        if (code !== 'x-default') {
          const lang = baseLang(code);
          const prev = byUrl.get(url);
          if (prev && prev !== lang) hits.push(ex(a.line, `${a.href} is listed as both "${prev}" and "${lang}"`));
          byUrl.set(url, lang);
        }
      }
      if (!hits.length) return null;
      return {
        count: hits.length,
        detail: 'The hreflang set contradicts itself, so search engines cannot tell which entry is right and may ignore them.',
        fix: 'One URL per language code, and one language per URL.',
        examples: sample(hits),
      };
    },
  },
  {
    id: 'DH-S07', cat: 'seo', sev: 'high', title: 'Canonical points to the other language',
    check(c) {
      if (!c.doc.canonical) return null;
      const canon = normUrl(absUrl(c.doc.canonical, c.url));
      // c.pageLang trusts the text over a lang attribute that contradicts it (DH-D03 reports that).
      const { pageLang, fromText } = c;
      const alt = c.doc.alternates.find((a) => normUrl(absUrl(a.href, c.url)) === canon);
      const sameSide = (a, b) => a === b || (fromText === 'en' && !isRtlLang(a) && !isRtlLang(b));
      if (alt && pageLang && !sameSide(baseLang(alt.hreflang), pageLang) && !/^x-default$/i.test(alt.hreflang.trim())) {
        return {
          detail: `This ${LANG_NAMES[pageLang] || pageLang} page's canonical is ${c.doc.canonical}, which hreflang lists as the ${LANG_NAMES[baseLang(alt.hreflang)] || alt.hreflang} version. A canonical across languages tells Google this page is a duplicate of the other version, so it can drop out of search results.`,
          fix: 'Each language version should be canonical to itself.',
          examples: [ex(0, `<link rel="canonical" href="${c.doc.canonical}">`)],
        };
      }
      if (c.url) {
        // Only RTL prefixes: /en/page canonical to /page is a normal default-language setup.
        const seg = /^\/(ar|fa|ur|he)(?:[-_][a-z]{2})?(?=\/|$)/i.exec(safePath(c.url));
        const cseg = /^\/(ar|fa|ur|he|en)(?:[-_][a-z]{2})?(?=\/|$)/i.exec(safePath(canon));
        if (seg && sameHost(c.url, canon) && (!cseg || cseg[1].toLowerCase() !== seg[1].toLowerCase())) {
          return {
            detail: `The URL is under /${seg[1]}/ but the canonical (${c.doc.canonical}) is not. A canonical across languages tells Google this page is a duplicate of the other version, so it can drop out of search results.`,
            fix: 'Point the canonical at this page\'s own URL.',
            examples: [ex(0, `<link rel="canonical" href="${c.doc.canonical}">`)],
          };
        }
      }
      return null;
    },
  },
  {
    id: 'DH-S08', cat: 'seo', sev: 'high', title: 'Alternate pages do not link back',
    network: true,
    check(c) {
      const alts = c.network?.alternates;
      if (!alts) return null;
      const self = selfUrls(c);
      // URLs that are this page: our own URL and canonical, any alternate that redirects
      // to us, and our own entry in our hreflang set.
      for (const a of alts) if (a.ok && self.has(normUrl(a.finalUrl))) self.add(normUrl(a.url));
      for (const a of c.doc.alternates) {
        if (c.langBase && a.hreflang.toLowerCase() === String(c.htmlLang).toLowerCase()) self.add(normUrl(absUrl(a.href, c.url)));
      }
      const hits = alts.filter((a) => a.ok && !self.has(normUrl(a.finalUrl)) && a.alternates && !a.alternates.some((x) => self.has(normUrl(absUrl(x.href, a.finalUrl)))));
      if (!hits.length) return null;
      return {
        count: hits.length,
        detail: `${hits.length} alternate version${hits.length > 1 ? 's do' : ' does'} not list this page in ${hits.length > 1 ? 'their' : 'its'} hreflang. Google ignores hreflang that is not confirmed from both sides.`,
        fix: 'Every version must carry the same complete hreflang set, pointing at each other.',
        examples: sample(hits.map((a) => ex(0, `${a.hreflang}: ${a.url}`))),
      };
    },
  },
  {
    id: 'DH-S09', cat: 'seo', sev: 'high', title: 'Broken or redirecting alternate URLs',
    network: true,
    check(c) {
      const alts = c.network?.alternates;
      if (!alts) return null;
      // An x-default that redirects by locale is what Google suggests x-default is for.
      // Timeouts and dropped connections say more about the network than the site: not reported.
      const broken = (a) => (a.status && a.status >= 400) || /ENOTFOUND|EAI_AGAIN|invalid host|not a valid URL|refusing/i.test(a.error || '');
      const hits = alts.filter((a) => !a.skipped && (broken(a) || (a.ok && (a.noindex || (a.redirected && !/^x-default$/i.test(a.hreflang.trim()))))));
      if (!hits.length) return null;
      return {
        count: hits.length,
        detail: `${hits.length} hreflang URL${hits.length > 1 ? 's do' : ' does'} not return a clean, indexable 200. hreflang should name the final, indexable URL of each version: an error page, a redirect or a noindex page is not the version Google can show, and it cannot confirm the link back.`,
        fix: 'Point hreflang at the final URL of each version, and make sure each version is indexable.',
        examples: sample(hits.map((a) => ex(0, `${a.hreflang}: ${a.url} → ${a.error || (a.noindex ? 'noindex' : `${a.status}${a.redirected ? ` redirects to ${a.finalUrl}` : ''}`)}`))),
      };
    },
  },
  {
    id: 'DH-S10', cat: 'seo', sev: 'medium', title: 'Alternate page is not in the language it claims',
    network: true,
    check(c) {
      const alts = c.network?.alternates;
      if (!alts) return null;
      const hits = alts.filter((a) => a.ok && !/^x-default$/i.test(a.hreflang)
        && ((a.lang && baseLang(a.lang) !== baseLang(a.hreflang))
          || (isRtlLang(a.hreflang) && a.letters > 100 && a.rtlShare < 0.3)));
      if (!hits.length) return null;
      return {
        count: hits.length,
        detail: `${hits.length} alternate${hits.length > 1 ? 's are' : ' is'} declared as one language but ${hits.length > 1 ? 'are' : 'is'} another.`,
        fix: 'Check the hreflang codes and the lang attribute on each version.',
        examples: sample(hits.map((a) => ex(0, `hreflang="${a.hreflang}" → ${a.url} has lang="${a.lang || 'none'}"${a.rtlShare !== undefined ? `, ${Math.round(a.rtlShare * 100)}% Arabic` : ''}`))),
      };
    },
  },
  {
    id: 'DH-S11', cat: 'seo', sev: 'low', title: 'og:locale missing or wrong',
    check(c) {
      if (c.rtlShare < 0.6 || !c.hasArabic) return null;
      const lang = isRtlLang(c.pageLang) ? c.pageLang : 'ar';
      const name = LANG_NAMES[lang] || lang;
      const loc = c.doc.meta['og:locale'];
      if (loc && new RegExp(`^${lang}_[A-Z]{2}$`).test(loc.trim())) return null;
      return {
        detail: loc ? `og:locale is "${loc}" on ${/^[aeiou]/i.test(name) ? 'an' : 'a'} ${name} page.${/-/.test(loc) ? ' It also uses a hyphen; Open Graph uses an underscore.' : ''}` : `The ${name} page has no og:locale. Open Graph assumes en_US when it is missing, so platforms that read it, Facebook among them, take the page for English.`,
        fix: `<meta property="og:locale" content="${lang}_${{ ar: 'AE', fa: 'IR', ur: 'PK', ps: 'AF', ckb: 'IQ', ku: 'IQ', sd: 'PK', ug: 'CN' }[lang] || 'XX'}">, plus og:locale:alternate for each other language version (for example en_AE).`,
      };
    },
  },
  {
    id: 'DH-S12', cat: 'seo', sev: 'low', title: 'Language switcher links lack lang',
    check(c) {
      const hits = switcherLinks(c).filter((l) => {
        const target = dominant(l.text) === 'rtl' ? 'rtl' : 'ltr';
        const pageIsRtl = c.rtlShare >= 0.5 || isRtlLang(c.htmlLang);
        return ((target === 'rtl') !== pageIsRtl) && l.lang === null && !l.hreflang;
      });
      if (!hits.length) return null;
      return {
        count: hits.length,
        detail: 'The link to the other language has no lang attribute, so screen readers read "العربية" with an English voice (or "English" with an Arabic one).',
        fix: '<a href="/ar/" lang="ar" hreflang="ar">العربية</a> and <a href="/en/" lang="en" hreflang="en">English</a>.',
        examples: sample(hits.map((l) => ex(l.line, l.text))),
      };
    },
  },
  {
    id: 'DH-S13', cat: 'seo', sev: 'info', title: 'Flags used for languages',
    check(c) {
      const flagRe = /[\u{1F1E6}-\u{1F1FF}]{2}|(^|[/_-])flags?([/_.-]|$)/u;
      const hits = switcherLinks(c, true).filter((l) => flagRe.test(l.text) || (l.img && flagRe.test(`${l.img.src} ${l.img.alt}`)));
      if (!hits.length) return null;
      return {
        detail: 'The language switcher uses country flags. Arabic is spoken in over 20 countries and English in many more; a Saudi or UK flag tells an Emirati or Indian visitor it is not for them.',
        fix: 'Label languages with their own name: العربية, English.',
        examples: sample(hits.map((l) => ex(l.line, l.text || l.img?.src || ''))),
      };
    },
  },

  {
    id: 'DH-S14', cat: 'seo', sev: 'low', title: 'Language switcher drops visitors on the homepage',
    check(c) {
      if (!c.doc.alternates.length) return null;
      const here = safePath(c.url || absUrl(c.doc.canonical, 'https://x.invalid/'));
      const isRoot = (p) => /^\/?([a-z]{2}([-_][a-z]{2})?\/?)?$/i.test(p.replace(/\/index\.(html?|php)$/i, '/'));
      if (!here || isRoot(here)) return null;
      const deep = c.doc.alternates.filter((a) => !/^x-default$/i.test(a.hreflang) && !isRoot(safePath(absUrl(a.href, c.url || 'https://x.invalid/'))));
      if (!deep.length) return null;
      const hits = switcherLinks(c).filter((l) => {
        const h = l.href.trim();
        if (!h || /^(#|javascript:|mailto:|tel:)/i.test(h)) return false;
        const path = safePath(absUrl(h, c.url || 'https://x.invalid/'));
        return path !== '' && isRoot(path) && !/[?&](lang|language|locale)=/i.test(h) ? true : false;
      });
      if (!hits.length) return null;
      return {
        detail: 'This page has a translated version, but the language switcher links to the other language\'s homepage. Visitors who switch lose their place and have to find the page again.',
        fix: 'Point the switcher at the matching page, the same URL the hreflang link uses.',
        examples: sample(hits.map((l) => ex(l.line, `${l.text || '(image)'} → ${l.href}`)), 3),
      };
    },
  },
  {
    id: 'DH-S15', cat: 'seo', sev: 'low', title: 'Language signals disagree',
    check(c) {
      if (!c.pageLang) return null;
      const hits = [];
      for (const j of c.doc.jsonld) {
        for (const m of j.text.matchAll(/"inLanguage"\s*:\s*"([^"]+)"/g)) {
          const l = baseLang(m[1]);
          if (l && l !== c.pageLang && !(c.pageLang === 'en' && !isRtlLang(l))) hits.push(ex(j.line, `JSON-LD "inLanguage": "${m[1]}"`));
        }
      }
      const cl = c.header['content-language'];
      if (cl && !cl.split(',').some((x) => baseLang(x) === c.pageLang)) hits.push(ex(0, `Content-Language: ${cl}`));
      if (!hits.length) return null;
      return {
        count: hits.length,
        detail: `The page is ${c.pageLang === 'ar' ? 'Arabic' : c.pageLang}, but its structured data or HTTP headers say otherwise. Search engines and AI assistants read these as language signals; conflicting ones blur which version to show.`,
        fix: `Set "inLanguage": "${c.pageLang === 'ar' ? 'ar-AE' : c.pageLang}" in the JSON-LD of this version, and send the matching Content-Language header (or none).`,
        examples: sample(hits, 4),
      };
    },
  },
  // -------------------------------------------------------------------- forms
  {
    id: 'DH-F01', cat: 'forms', sev: 'medium', title: 'Email, URL and phone fields inherit RTL',
    check(c) {
      const hits = c.doc.inputs.filter((i) => ['email', 'url', 'tel', 'password'].includes(i.type) && !i.ownDir && c.dirOf(i.dir) === 'rtl');
      if (!hits.length) return null;
      return {
        count: hits.length,
        detail: `${hits.length} field${hits.length > 1 ? 's' : ''} for email, web address, phone or password ${hits.length > 1 ? 'are' : 'is'} right to left. Typed values right-align and "@", dots and "+" jump around as the visitor types.`,
        fix: 'Add dir="ltr" to these inputs (and keep the label right to left). In CSS: [dir="rtl"] input[type="email"], [dir="rtl"] input[type="tel"] { direction: ltr; text-align: right; }',
        examples: sample(hits.map((i) => ex(i.line, `<input type="${i.type}"${i.name ? ` name="${i.name}"` : ''}>`))),
      };
    },
  },
  {
    id: 'DH-F02', cat: 'forms', sev: 'low', title: 'Free-text fields without dir="auto"',
    check(c) {
      if (!c.bilingual && !c.pageRtl) return null;
      const hits = c.doc.inputs.filter((i) => ['text', 'search', 'textarea'].includes(i.type) && !i.ownDir);
      if (!hits.length) return null;
      return {
        count: hits.length,
        detail: `${hits.length} text field${hits.length > 1 ? 's' : ''} on ${c.pageRtl ? 'an Arabic' : 'a bilingual'} page ${hits.length > 1 ? 'have' : 'has'} a fixed direction. People type names and messages in Arabic and English; with a fixed direction the other language renders with punctuation on the wrong end.`,
        fix: 'Add dir="auto" to text inputs and textareas, so each field takes the direction of what is typed. Some browsers treat an empty dir="auto" field as left to right, which moves an Arabic placeholder to the left; keep it on the right with [dir="auto"]:placeholder-shown { direction: rtl; }. Submit with dirname="fieldname.dir" if the server needs the direction.',
        examples: sample(hits.map((i) => ex(i.line, `<${i.tag === 'textarea' ? 'textarea' : `input type="${i.type}"`}${i.name ? ` name="${i.name}"` : ''}>`))),
      };
    },
  },
  {
    id: 'DH-F03', cat: 'forms', sev: 'medium', title: 'Input patterns reject Arabic digits',
    check(c) {
      if (!c.pageRtl && !c.bilingual) return null;
      // A pattern is a regular expression: \d and [0-9] match Western digits only.
      const hits = c.doc.inputs.filter((i) => i.pattern && /\\d|0-9/.test(i.pattern) && !/\u0660|\\u0660/i.test(i.pattern));
      if (!hits.length) return null;
      return {
        count: hits.length,
        detail: `${hits.length} field${hits.length > 1 ? 's' : ''} validate${hits.length > 1 ? '' : 's'} digits with [0-9] or \\d. Arabic keyboard layouts on phones and computers can type Arabic-Indic digits (٠١٢٣٤٥٦٧٨٩), which those patterns reject, so a correct phone number or code fails validation.`,
        fix: 'Accept both digit sets, pattern="[0-9٠-٩]{9,12}", and convert to Western digits before saving; or drop the pattern and validate on the server after converting.',
        examples: sample(hits.map((i) => ex(i.line, `<input type="${i.type}"${i.name ? ` name="${i.name}"` : ''} pattern="${i.pattern}">`))),
      };
    },
  },
];

// ---------------------------------------------------------------------------
// URL helpers shared by SEO rules

export function absUrl(href, base) {
  try { return new URL(String(href).trim(), base || undefined).href; } catch { return String(href).trim(); }
}
export function normUrl(u) {
  try {
    const x = new URL(u);
    x.hash = '';
    const path = x.pathname.replace(/\/index\.(html?|php)$/i, '/').replace(/\/+$/, '') || '/';
    return `${x.protocol}//${x.host.toLowerCase().replace(/^www\./, '')}${path}${x.search}`;
  } catch { return String(u).replace(/\/+$/, ''); }
}
function safePath(u) { try { return new URL(u).pathname; } catch { return ''; } }
function sameHost(a, b) { try { return new URL(a).host.replace(/^www\./, '') === new URL(b).host.replace(/^www\./, ''); } catch { return false; } }

function selfUrls(c) {
  const s = new Set();
  if (c.url) s.add(normUrl(c.url));
  if (c.opts.requestUrl) s.add(normUrl(c.opts.requestUrl));
  if (c.doc.canonical && /^https?:/i.test(absUrl(c.doc.canonical, c.url))) s.add(normUrl(absUrl(c.doc.canonical, c.url)));
  return s;
}

function switcherLinks(c, any = false) {
  const NAMES = /^(english|eng|en|العربية|عربي|عربى|العربيه|arabic|ar|عر|ع|e|فارسی|اردو)$/i;
  const file = (l) => (l.img?.src || '').split(/[?#]/)[0].split('/').pop() || '';
  return c.doc.links.filter((l) => {
    const t = l.text.replace(/[\u{1F1E6}-\u{1F1FF}]/gu, '').trim();
    if (NAMES.test(t) || l.hreflang) return true;
    if (any && l.img && /(^|[/_-])flags?([/_.-]|$)/i.test(l.img.src)) return true;
    if (!t && /^(ar|en|arabic|english|flag[-_]?(ae|sa|gb|us|uk))\.(svg|png|webp|gif|jpe?g)$/i.test(file(l))) return true;
    return false;
  });
}

// ---------------------------------------------------------------------------

export function runRules(c, opts = {}) {
  const ignore = new Set((opts.ignore || []).map((s) => s.toUpperCase()).concat(c.doc.ignores));
  const findings = [];
  const passed = [];
  for (const r of RULES) {
    if (ignore.has(r.id)) continue;
    if (r.network && !c.network) continue;
    let res;
    try { res = r.check(c); } catch (e) {
      res = null;
      if (opts.debug) throw e;
    }
    if (!res) { passed.push(r.id); continue; }
    const severity = res.severity || r.sev;
    findings.push({
      id: r.id, category: r.cat, severity, title: r.title,
      detail: res.detail, fix: res.fix || '', count: res.count || 1, examples: res.examples || [],
      points: POINTS[severity],
    });
  }
  return { findings, passed };
}
