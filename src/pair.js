// Compare the English and Arabic versions of the same page. Translations drift:
// a price changes on one side, a section is added to English and never reaches
// Arabic, a phone number is updated in one place. These checks find that drift.

import { scripts, toWesternDigits, truncate, baseLang } from './text.js';
import { POINTS, normUrl, absUrl } from './rules.js';

const sev = (s) => ({ severity: s, points: POINTS[s] });

function facts(doc, url) {
  // Phone numbers are compared as contacts (DH-P02), so take them out of the number check.
  const text = toWesternDigits(doc.text).replace(/(?:\+|00)\d[\d\s().-]{6,}\d|\b0\d{1,2}[\s.-]?\d{3}[\s.-]?\d{4}\b/g, ' ');
  const sc = scripts(doc.text);
  const headings = doc.labels.filter((l) => /^h[1-3]$/.test(l.kind));
  const ctas = doc.labels.filter((l) => l.kind === 'button' || (l.kind === 'a' && /(^|[\s_-])(btn|button|cta)([\s_-]|$)/i.test(l.attrs?.class || '')));
  const fields = doc.inputs.filter((i) => !['submit', 'button', 'reset', 'image'].includes(i.type));
  // Significant numbers: prices, percentages, quantities, years. Thousands separators removed.
  const nums = new Map();
  const NUM = /(?:AED|USD|SAR|QAR|KWD|OMR|BHD|EUR|GBP|INR|Dhs?\.?|[$€£₹]|درهم|د\.إ|ريال|ر\.س)?\s?\d{1,3}(?:[,٬\u202F\u00A0']\d{3})+(?:[.٫]\d+)?|\d+(?:[.٫]\d+)?\s?%|\d{3,}(?:[.٫]\d+)?|\d+[.٫]\d+/gu;
  for (const m of text.matchAll(NUM)) {
    const raw = m[0].trim();
    const n = raw.replace(/[^\d.٫%]/g, '').replace(/٫/g, '.');
    if (!n || n === '%' || n.length < 2) continue;
    if (/^0+$/.test(n)) continue;
    if (!nums.has(n)) nums.set(n, raw);
  }
  const contacts = new Set();
  for (const l of doc.links) {
    const h = l.href.trim();
    if (/^tel:/i.test(h)) contacts.add(`tel:${h.replace(/[^\d+]/g, '').replace(/^00/, '+')}`);
    else if (/^mailto:/i.test(h)) contacts.add(`mailto:${h.slice(7).split('?')[0].toLowerCase()}`);
    else if (/wa\.me\/|api\.whatsapp\.com\/send\?phone=|whatsapp:\/\/send\?phone=/i.test(h)) contacts.add(`whatsapp:${(/(?:wa\.me\/|phone=)\+?(\d+)/i.exec(h) || [])[1] || h}`);
  }
  const social = new Set();
  for (const l of doc.links) {
    const m = /^https?:\/\/(?:www\.)?(instagram\.com|facebook\.com|x\.com|twitter\.com|linkedin\.com|youtube\.com|tiktok\.com|snapchat\.com)\/([^/?#]+)/i.exec(l.href.trim());
    if (m) social.add(`${m[1].toLowerCase().replace('twitter.com', 'x.com')}/${m[2].toLowerCase()}`);
  }
  return {
    url, lang: doc.html.lang || '', title: doc.title, description: doc.meta.description || '',
    rtlShare: sc.total ? sc.rtl / sc.total : 0, letters: sc.total, latin: sc.la, rtl: sc.rtl,
    headings, ctas, fields, images: doc.images.length,
    nums, contacts, social, alternates: doc.alternates, canonical: doc.canonical,
  };
}

const diffSet = (a, b) => [...a].filter((x) => !b.has(x));

export function comparePair(docA, docB, { urlA = '', urlB = '', labelA = 'A', labelB = 'B' } = {}) {
  let A = { ...facts(docA, urlA), label: labelA };
  let B = { ...facts(docB, urlB), label: labelB };
  // Put the more-Arabic page second.
  if (A.rtlShare > B.rtlShare) [A, B] = [B, A];
  const en = A;
  const ar = B;
  const findings = [];
  const add = (id, severity, title, detail, fix, examples = []) => findings.push({ id, ...sev(severity), title, detail, fix, examples, count: examples.length || 1 });

  if (ar.rtlShare < 0.4) {
    add('DH-P00', 'high', 'Neither page is Arabic', `${ar.label} is only ${Math.round(ar.rtlShare * 100)}% Arabic script. Pass the English page and the Arabic page.`, 'dhad pair <english> <arabic>');
  }

  // Numbers that exist on one side only.
  const onlyEn = diffSet(new Set(en.nums.keys()), new Set(ar.nums.keys()));
  const onlyAr = diffSet(new Set(ar.nums.keys()), new Set(en.nums.keys()));
  if (onlyEn.length || onlyAr.length) {
    const ex = [
      ...onlyEn.slice(0, 6).map((n) => ({ text: `only in ${en.label}: ${en.nums.get(n)}` })),
      ...onlyAr.slice(0, 6).map((n) => ({ text: `only in ${ar.label}: ${ar.nums.get(n)}` })),
    ];
    const n = onlyEn.length + onlyAr.length;
    add('DH-P01', n >= 3 ? 'high' : 'medium', 'Numbers differ between versions',
      `${n} number${n > 1 ? 's' : ''} (prices, percentages, dates, quantities) appear in one version and not the other. This is how stale prices and old dates survive on the Arabic site.`,
      'Check each one. Digits are compared after converting Arabic-Indic digits, so ٤٩٩ and 499 count as the same number.', ex);
  }

  const cOnlyEn = diffSet(en.contacts, ar.contacts);
  const cOnlyAr = diffSet(ar.contacts, en.contacts);
  if (cOnlyEn.length || cOnlyAr.length) {
    add('DH-P02', 'high', 'Contact details differ', 'Phone, WhatsApp or email links are not the same in both versions. One side has an old or a different number.',
      'Use the same contact links in both versions (or confirm the difference is intended).',
      [...cOnlyEn.map((x) => ({ text: `only in ${en.label}: ${x}` })), ...cOnlyAr.map((x) => ({ text: `only in ${ar.label}: ${x}` }))].slice(0, 8));
  }

  const hEn = en.headings.length;
  const hAr = ar.headings.length;
  if (Math.abs(hEn - hAr) >= 2 && Math.abs(hEn - hAr) / Math.max(hEn, hAr, 1) >= 0.2) {
    const more = hEn > hAr ? en : ar;
    add('DH-P03', 'medium', 'Sections missing from one version',
      `${en.label} has ${hEn} headings (h1 to h3) and ${ar.label} has ${hAr}. ${more === en ? 'The Arabic page is missing sections' : 'The English page is missing sections'}.`,
      'Bring both versions to the same structure. The headings of the longer page are listed above.',
      more.headings.slice(0, 10).map((h) => ({ line: h.line, text: `${h.kind}: ${truncate(h.text, 60)}` })));
  }

  if (Math.abs(en.ctas.length - ar.ctas.length) >= 2) {
    add('DH-P04', 'medium', 'Different number of calls to action',
      `${en.label} has ${en.ctas.length} buttons and ${ar.label} has ${ar.ctas.length}. Visitors in one language get fewer ways to act.`,
      'Match the calls to action in both versions.',
      (en.ctas.length > ar.ctas.length ? en : ar).ctas.slice(0, 8).map((x) => ({ line: x.line, text: x.text })));
  }

  if (en.fields.length !== ar.fields.length && (en.fields.length || ar.fields.length)) {
    add('DH-P05', 'medium', 'Forms are not the same',
      `${en.label} has ${en.fields.length} form fields and ${ar.label} has ${ar.fields.length}. Leads from one language arrive with different data, or a required field is missing.`,
      'Use the same form (translated) on both versions.',
      [...en.fields.slice(0, 6).map((f) => ({ text: `${en.label}: ${f.type}${f.name ? ` ${f.name}` : ''}` })), ...ar.fields.slice(0, 6).map((f) => ({ text: `${ar.label}: ${f.type}${f.name ? ` ${f.name}` : ''}` }))]);
  }

  if (Math.abs(en.images - ar.images) >= 3 && Math.abs(en.images - ar.images) / Math.max(en.images, ar.images) >= 0.3) {
    add('DH-P06', 'low', 'Different number of images', `${en.label} has ${en.images} images and ${ar.label} has ${ar.images}.`, 'Check for missing or extra media.');
  }

  // Copy volume: on nine bilingual sites measured (rules.md, DH-P07) Arabic ran 68 to 95% of the English letter count.
  if (en.latin > 300 && ar.rtl > 0) {
    const ratio = ar.rtl / en.latin;
    if (ratio < 0.45 || ratio > 1.5) {
      add('DH-P07', ratio < 0.45 ? 'medium' : 'low', ratio < 0.45 ? 'Arabic version is much shorter' : 'Arabic version is much longer',
        `The Arabic page has ${Math.round(ratio * 100)}% as many letters as the English one. Translated pages usually land between about 70 and 95% (Arabic leaves short vowels unwritten), so ${ratio < 0.45 ? 'whole passages are probably untranslated or cut' : 'the English page may be missing content'}.`,
        'Compare the two section by section.');
    }
  }

  // hreflang links between the two.
  if (en.url && ar.url) {
    const linksTo = (from, to) => from.alternates.some((a) => normUrl(absUrl(a.href, from.url)) === normUrl(to.url));
    const missing = [];
    if (!linksTo(en, ar)) missing.push({ text: `${en.label} has no hreflang pointing to ${ar.url}` });
    if (!linksTo(ar, en)) missing.push({ text: `${ar.label} has no hreflang pointing to ${en.url}` });
    if (missing.length) add('DH-P08', 'high', 'Versions do not reference each other', 'hreflang must be confirmed from both sides, or Google ignores it.', 'Add the full hreflang set to both pages.', missing);
  } else if (en.alternates.length || ar.alternates.length) {
    const langsEn = new Set(en.alternates.map((a) => baseLang(a.hreflang)));
    const langsAr = new Set(ar.alternates.map((a) => baseLang(a.hreflang)));
    const miss = [];
    if (!langsEn.has('ar')) miss.push({ text: `${en.label} lists no Arabic alternate` });
    if (!langsAr.has('en')) miss.push({ text: `${ar.label} lists no English alternate` });
    if (miss.length) add('DH-P08', 'high', 'Versions do not reference each other', 'hreflang must be confirmed from both sides, or Google ignores it.', 'Add the full hreflang set to both pages.', miss);
  }

  const meta = [];
  if (en.title && !ar.title) meta.push({ text: `${ar.label} has no <title>` });
  if (ar.title && !en.title) meta.push({ text: `${en.label} has no <title>` });
  if (en.description && !ar.description) meta.push({ text: `${ar.label} has no meta description` });
  if (ar.description && !en.description) meta.push({ text: `${en.label} has no meta description` });
  if (en.title && ar.title && en.title === ar.title) meta.push({ text: `Both pages have the same title: ${truncate(en.title, 60)}` });
  if (meta.length) add('DH-P09', 'medium', 'Titles and descriptions not localized', 'Each version needs its own title and description in its own language.', 'Write them per language.', meta);

  const sOnlyEn = diffSet(en.social, ar.social);
  const sOnlyAr = diffSet(ar.social, en.social);
  if (sOnlyEn.length || sOnlyAr.length) {
    add('DH-P10', 'low', 'Social links differ', 'The two versions link to different social profiles.', 'Check whether the difference is intended (a separate Arabic account) or stale.',
      [...sOnlyEn.map((x) => ({ text: `only in ${en.label}: ${x}` })), ...sOnlyAr.map((x) => ({ text: `only in ${ar.label}: ${x}` }))].slice(0, 6));
  }

  const order = { high: 0, medium: 1, low: 2, info: 3 };
  findings.sort((a, b) => order[a.severity] - order[b.severity] || a.id.localeCompare(b.id));
  const score = Math.max(0, 100 - findings.reduce((s, f) => s + f.points, 0));
  return {
    tool: 'dhad', mode: 'pair', score,
    english: { label: en.label, url: en.url, lang: en.lang, title: en.title, headings: hEn, ctas: en.ctas.length, fields: en.fields.length, images: en.images, letters: en.latin, numbers: en.nums.size },
    arabic: { label: ar.label, url: ar.url, lang: ar.lang, title: ar.title, headings: hAr, ctas: ar.ctas.length, fields: ar.fields.length, images: ar.images, letters: ar.rtl, numbers: ar.nums.size },
    findings,
  };
}
