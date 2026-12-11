// dhad fix: safe, mechanical fixes to an HTML file. Every change is one of a
// small set of edits whose correct form is not a matter of taste: a missing
// lang or dir on <html>, dir="ltr" on email and phone fields, isolating phone links, lang on the
// language switcher, a missing charset, Persian digits and Latin punctuation
// inside Arabic sentences. Anything that needs judgment (copy, CSS layout,
// hreflang URLs) is left for a person and listed as such.

import { parseHtml } from './parse.js';
import { buildContext } from './rules.js';
import { dominant, isRtlLang, baseLang, count, AR_LETTER_G } from './text.js';

const SWITCH_EN = /^(english|eng|en)$/i;
// Same shapes as DH-D11: a leading +, brackets, or three or more space-separated digit groups.
const PHONE = /\+\s?\d[\d\s()-]{5,}\d|\(\d{2,4}\)\s?\d[\d\s-]{4,}\d|\b\d{2,4}(?:\s+\d{2,4}){2,}\b/g;
const SWITCH_AR = /^(العربية|عربي|عربى|العربيه|arabic|ar)$/i;

function applyEdits(src, edits) {
  // Right to left through the source; edits at the same spot keep their written order.
  const sorted = edits.map((e, i) => ({ ...e, i })).sort((a, b) => b.at - a.at || (b.end ?? b.at) - (a.end ?? a.at) || b.i - a.i);
  let out = src;
  let lastAt = Infinity;
  for (const e of sorted) {
    const end = e.end ?? e.at;
    if (end > lastAt) continue; // overlapping edit: keep the first, skip the rest
    out = out.slice(0, e.at) + e.text + out.slice(end);
    lastAt = e.at;
  }
  return out;
}

const attr = (pos, name, value) => ({ at: pos.nameEnd, text: ` ${name}="${value}"` });

// Returns { html, changes: [{ line, rule, what }], skipped: [{ rule, why }] }.
export function fixHtml(input, { text = true } = {}) {
  const changes = [];
  const skipped = [];
  let html = String(input);

  // Pass 1: the root element. Everything else depends on the page direction.
  let doc = parseHtml(html);
  let c = buildContext(doc, {}, {});
  const edits = [];
  if (c.hasRtl && c.rtlShare >= 0.5) {
    if (!doc.html.pos) {
      skipped.push({ rule: 'DH-D01', why: 'the page has no <html> element to put lang and dir on' });
    } else {
      const lang = c.persianish ? 'fa' : 'ar';
      if (doc.html.lang === null || doc.html.lang === '') {
        if (doc.html.lang === '') skipped.push({ rule: 'DH-D02', why: 'lang="" is set on purpose; not changed' });
        else { edits.push(attr(doc.html.pos, 'lang', lang)); changes.push({ line: doc.html.line, rule: 'DH-D02', what: `<html> lang="${lang}"` }); }
      } else if (!isRtlLang(doc.html.lang)) {
        skipped.push({ rule: 'DH-D03', why: `<html lang="${doc.html.lang}"> contradicts the Arabic text; change it by hand (it may be a shared template)` });
      }
      if (doc.html.dir === null && !c.cssDir) {
        edits.push(attr(doc.html.pos, 'dir', 'rtl'));
        changes.push({ line: doc.html.line, rule: 'DH-D01', what: '<html> dir="rtl"' });
      } else if (doc.html.dir !== null && String(doc.html.dir).toLowerCase() !== 'rtl') {
        skipped.push({ rule: 'DH-D01', why: `<html dir="${doc.html.dir}"> is set explicitly; change it by hand` });
      }
    }
  }
  if (c.hasRtl && !doc.charset && !doc.headPos) {
    skipped.push({ rule: 'DH-T12', why: 'no <head> tag to put <meta charset="utf-8"> in' });
  }
  if (c.hasRtl && !doc.charset && doc.headPos) {
    const eol = /\r\n/.test(html) ? '\r\n' : '\n';
    edits.push({ at: doc.headPos.end, text: `${eol}<meta charset="utf-8">` });
    changes.push({ line: lineAt(html, doc.headPos.end), rule: 'DH-T12', what: '<meta charset="utf-8">' });
  }
  html = applyEdits(html, edits);

  // Pass 2: everything inside, with the direction now known.
  doc = parseHtml(html);
  c = buildContext(doc, {}, {});
  const more = [];
  let freeText = 0;
  for (const i of doc.inputs) {
    if (!i.pos || i.ownDir) continue;
    if (['email', 'url', 'tel', 'password'].includes(i.type) && c.dirOf(i.dir) === 'rtl') {
      more.push(attr(i.pos, 'dir', 'ltr'));
      changes.push({ line: i.line, rule: 'DH-F01', what: `<input type="${i.type}"${i.name ? ` name="${i.name}"` : ''}> dir="ltr"` });
    } else if (['text', 'search', 'textarea'].includes(i.type) && (c.pageRtl || c.bilingual)) {
      freeText++;
    }
  }
  // dir="auto" alone moves an Arabic placeholder to the left in browsers that treat an
  // empty field as left to right, so it needs a CSS line as well: left for a person.
  if (freeText) {
    skipped.push({ rule: 'DH-F02', why: `${freeText} text field${freeText > 1 ? 's' : ''}: add dir="auto", plus the CSS [dir="auto"]:placeholder-shown { direction: rtl; } so empty fields keep an Arabic placeholder on the right` });
  }
  const pageIsRtl = c.rtlShare >= 0.5 || isRtlLang(c.htmlLang);
  // Text inside a tel: link that gets dir="ltr" is isolated by the link itself.
  const telRanges = [];
  for (const l of doc.links) {
    if (!l.pos) continue;
    const href = l.href.trim();
    if (/^tel:/i.test(href) && !l.ownDir && c.dirOf(l.dir) === 'rtl') {
      const close = html.toLowerCase().indexOf('</a', l.pos.end);
      telRanges.push([l.pos.end, close === -1 ? l.pos.end : close]);
      more.push(attr(l.pos, 'dir', 'ltr'));
      changes.push({ line: l.line, rule: 'DH-D11', what: `<a href="${href}"> dir="ltr"` });
      continue;
    }
    if (l.lang !== null || l.hreflang) continue;
    const t = l.text.trim();
    if (pageIsRtl && SWITCH_EN.test(t)) {
      more.push(attr(l.pos, 'lang', 'en'));
      changes.push({ line: l.line, rule: 'DH-S12', what: `<a>${t}</a> lang="en"` });
    } else if (!pageIsRtl && SWITCH_AR.test(t) && dominant(t) === 'rtl') {
      more.push(attr(l.pos, 'lang', 'ar'));
      changes.push({ line: l.line, rule: 'DH-S12', what: `<a>${t}</a> lang="ar"` });
    }
  }

  const arabicText = !c.persianish;
  for (const r of doc.runs) {
    if (r.start === undefined || r.srOnly) continue;
    const raw = html.slice(r.start, r.end);
    let next = raw;
    // Phone numbers in right-to-left text: isolate them so the digit groups keep their order.
    const inTel = telRanges.some(([a, b]) => r.start >= a && r.end <= b);
    if (!r.isolated && !inTel && c.dirOf(r.dir) === 'rtl' && !/[\u200E\u2066\u202A\u202D]/.test(raw)) {
      next = next.replace(PHONE, (m0) => {
        if (m0.replace(/\D/g, '').length < 7) return m0;
        changes.push({ line: r.line, rule: 'DH-D11', what: `<bdi dir="ltr">${m0.trim()}</bdi>` });
        const lead = m0.match(/^\s*/)[0];
        const tail = m0.match(/\s*$/)[0];
        return `${lead}<bdi dir="ltr">${m0.trim()}</bdi>${tail}`;
      });
    }
    if (text) {
      const ctxText = r.block?.text || r.text;
      if (dominant(ctxText) !== 'rtl' || (r.lang && !isRtlLang(r.lang))) { if (next !== raw) more.push({ at: r.start, end: r.end, text: next }); continue; }
      if (arabicText && baseLang(c.htmlLang) !== 'fa' && /[۰-۹]/.test(next)) {
        next = next.replace(/[۰-۹]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 0x06F0 + 0x0660));
        changes.push({ line: r.line, rule: 'DH-T08', what: 'Persian digits → Arabic-Indic digits' });
      }
      const marks = [];
      const punct = next
        .replace(/([\u0621-\u064A])(\s?),(?=\s?[\u0621-\u064A])/g, (m0, a, sp) => { marks.push(', → \u060C'); return `${a}${sp}\u060C`; })
        .replace(/([\u0621-\u064A])(\s?);(?=\s?[\u0621-\u064A])/g, (m0, a, sp) => { marks.push('; → \u061B'); return `${a}${sp}\u061B`; })
        .replace(/([\u0621-\u064A])(\s?)\?/g, (m0, a, sp) => { marks.push('? → \u061F'); return `${a}${sp}\u061F`; });
      if (punct !== next) {
        changes.push({ line: r.line, rule: 'DH-T10', what: `Arabic punctuation: ${[...new Set(marks)].join(', ')}` });
        next = punct;
      }
    }
    if (next !== raw) more.push({ at: r.start, end: r.end, text: next });
  }
  html = applyEdits(html, more);

  // What dhad never changes by itself.
  if (c.hasArabic && count(doc.text, AR_LETTER_G) > 20) {
    skipped.push({ rule: 'copy', why: 'translation and wording are left to a person (see the Claude skill)' });
  }
  if (doc.alternates.length) skipped.push({ rule: 'hreflang', why: 'hreflang and canonical URLs need the real site structure; fix them by hand' });
  changes.sort((x, y) => x.line - y.line);
  return { html, changes, skipped };
}

function lineAt(src, off) {
  let n = 1;
  for (let i = 0; i < off && i < src.length; i++) if (src.charCodeAt(i) === 10) n++;
  return n;
}
