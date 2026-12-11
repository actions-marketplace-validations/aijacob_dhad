import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { audit, auditTarget, RULES } from '../src/index.js';

const ids = (r) => r.findings.map((f) => f.id);
const has = (r, id) => assert.ok(ids(r).includes(id), `expected ${id}, got ${ids(r).join(', ') || 'none'}`);
const lacks = (r, id) => assert.ok(!ids(r).includes(id), `did not expect ${id}: ${JSON.stringify(r.findings.find((f) => f.id === id), null, 1)}`);
const page = (body, { lang = 'ar', dir = 'rtl', head = '' } = {}) => `<!doctype html><html${lang === null ? '' : ` lang="${lang}"`}${dir === null ? '' : ` dir="${dir}"`}><head><meta charset="utf-8"><title>صفحة اختبار للأكاديمية</title>${head}</head><body>${body}</body></html>`;
const AR = '<p>تعلم البرمجة وبناء الروبوتات في مختبرنا بدبي مارينا للأعمار من ثماني سنوات إلى أربع عشرة سنة مع مدربين معتمدين.</p>';
const AR_LONG = AR.repeat(4);

test('every rule has a unique id, a category and a severity', () => {
  const seen = new Set();
  for (const r of RULES) {
    assert.match(r.id, /^DH-[A-Z]\d{2}$/);
    assert.ok(!seen.has(r.id), `duplicate ${r.id}`);
    seen.add(r.id);
    assert.ok(['high', 'medium', 'low', 'info'].includes(r.sev));
    assert.ok(r.title && typeof r.check === 'function');
  }
});

test('broken fixture: the issues a reviewer would expect', async () => {
  const { report } = await auditTarget('test/fixtures/broken-ar.html');
  for (const id of ['DH-C01', 'DH-C02', 'DH-C03', 'DH-S02', 'DH-S03', 'DH-S07', 'DH-D08', 'DH-D11', 'DH-F01', 'DH-L01', 'DH-L03', 'DH-L04', 'DH-T01', 'DH-T02', 'DH-T03', 'DH-T08', 'DH-T10', 'DH-T11', 'DH-S11', 'DH-S12']) has(report, id);
  assert.equal(report.facts.scope, 'rtl');
  assert.ok(report.score < 40);
  const css = report.findings.find((f) => f.id === 'DH-L01');
  assert.ok(css.examples.some((e) => e.file && e.file.endsWith('site.css')), 'linked stylesheet was read');
  assert.ok(!css.examples.some((e) => /\.modal/.test(e.text)), 'centered left:50% is not reported');
  assert.ok(!css.examples.some((e) => /\.center/.test(e.text)), 'mirrored margin pair is not reported');
});

test('clean Arabic and English fixtures score 100', async () => {
  for (const f of ['good-ar.html', 'good-en.html']) {
    const { report } = await auditTarget(`test/fixtures/${f}`);
    assert.equal(report.score, 100, `${f}: ${ids(report).join(', ')}`);
  }
});

test('Arabic page without dir, and with the wrong lang', async () => {
  const r = await audit(page(AR_LONG, { lang: 'en', dir: null }));
  has(r, 'DH-D01');
  has(r, 'DH-D03');
  const r2 = await audit(page(AR_LONG, { lang: null, dir: null }));
  has(r2, 'DH-D01');
  has(r2, 'DH-D02');
  assert.equal(r2.findings.find((f) => f.id === 'DH-D02').severity, 'high');
});

test('direction set only in CSS is counted as RTL but reported', async () => {
  const r = await audit(page(AR_LONG, { dir: null, head: '<style>html{direction:rtl}</style>' }));
  lacks(r, 'DH-D01');
  has(r, 'DH-D05');
});

test('English page with dir="rtl" (template copied)', async () => {
  const en = '<p>We teach kids to code and build robots in our Dubai Marina lab, with certified instructors and small classes for every age group.</p>'.repeat(2);
  const r = await audit(page(en, { lang: 'en', dir: 'rtl' }));
  has(r, 'DH-D04');
});

test('invalid dir and lang values', async () => {
  const r = await audit(page(`<div dir="right" lang="arabic">${AR}</div><p lang="ar_AE">${AR}</p>`));
  const f = r.findings.find((x) => x.id === 'DH-D06');
  assert.ok(f && f.count === 3, JSON.stringify(f));
  assert.ok(f.examples.some((e) => /ar-AE/.test(e.fix)));
});

test('Arabic section inside an English page', async () => {
  const en = '<p>We teach kids to code and build robots in our Dubai Marina lab, with certified instructors.</p>'.repeat(4);
  const r = await audit(page(`${en}<section>${AR}</section>`, { lang: 'en', dir: 'ltr' }));
  has(r, 'DH-D07');
  has(r, 'DH-D09');
  const ok = await audit(page(`${en}<section lang="ar" dir="rtl">${AR}</section>`, { lang: 'en', dir: 'ltr' }));
  lacks(ok, 'DH-D07');
  lacks(ok, 'DH-D09');
  const auto = await audit(page(`${en}<section lang="ar" dir="auto">${AR}</section>`, { lang: 'en', dir: 'ltr' }));
  lacks(auto, 'DH-D07');
});

test('phone numbers: flagged in RTL text, not when isolated', async () => {
  has(await audit(page(`${AR}<p>اتصل بنا على +971 4 123 4567 الآن</p>`)), 'DH-D11');
  has(await audit(page(`${AR}<p>اتصل بنا على <a href="tel:+97141234567">04 123 4567</a></p>`)), 'DH-D11');
  lacks(await audit(page(`${AR}<p>اتصل بنا على <a href="tel:+97141234567" dir="ltr">+971 4 123 4567</a></p>`)), 'DH-D11');
  lacks(await audit(page(`${AR}<p>اتصل بنا على <bdi>+971 4 123 4567</bdi></p>`)), 'DH-D11');
  // Dates and plain digit runs are not reordered by the bidi algorithm.
  lacks(await audit(page(`${AR}<p>التاريخ 2026-12-11 والرقم 0529614900</p>`)), 'DH-D11');
});

test('icons: unflipped arrows flagged, mirrored ones not', async () => {
  has(await audit(page(`${AR}<a href="#">التالي <i class="fa fa-arrow-right"></i></a>`)), 'DH-L03');
  has(await audit(page(`${AR}<button><svg class="lucide lucide-chevron-left"></svg></button>`)), 'DH-L03');
  has(await audit(page(`${AR}<button><svg><use href="#icon-arrow-right"></use></svg></button>`)), 'DH-L03');
  has(await audit(page(`${AR}<button><span class="material-icons">arrow_forward</span></button>`)), 'DH-L03');
  lacks(await audit(page(`${AR}<a href="#">التالي <i class="fa fa-arrow-right fa-flip-horizontal"></i></a>`)), 'DH-L03');
  lacks(await audit(page(`${AR}<a href="#">التالي <i class="fa fa-arrow-right"></i></a>`, { head: '<style>[dir=rtl] .fa-arrow-right{transform:scaleX(-1)}</style>' })), 'DH-L03');
  lacks(await audit(page(`${AR}<i class="fa fa-arrow-down"></i>`)), 'DH-L03');
  // Material icon names never count as untranslated text.
  lacks(await audit(page(`${AR}<button><span class="material-icons">arrow_forward</span></button>`)), 'DH-C02');
});

test('text arrows: → at the end of an Arabic label is wrong, ← is right', async () => {
  has(await audit(page(`${AR}<a href="#">اقرأ المزيد →</a>`)), 'DH-L04');
  lacks(await audit(page(`${AR}<a href="#">اقرأ المزيد ←</a>`)), 'DH-L04');
  lacks(await audit(page(`${AR}<a href="#">→ رجوع</a>`)), 'DH-L04');
  lacks(await audit(page(`${AR}<a href="#">« المقال السابق</a>`)), 'DH-L04');
});

test('physical CSS: ignored with an RTL stylesheet, downgraded with overrides', async () => {
  const css = '<style>.a{margin-left:10px}.b{padding-right:4px}.c{text-align:left}.d{float:right}</style>';
  const en = '<link rel="alternate" hreflang="en" href="https://s.ae/en/">';
  has(await audit(page(AR, { head: css + en })), 'DH-L01');
  has(await audit(page(`${AR}<a href="/en/">English</a>`, { head: css })), 'DH-L01');
  // Arabic-only site: left/right may be written for Arabic on purpose.
  lacks(await audit(page(AR, { head: css })), 'DH-L01');
  lacks(await audit(page(AR, { head: `${css}${en}<link rel="stylesheet" href="/wp-content/themes/x/rtl.css">` })), 'DH-L01');
  const overrides = Array.from({ length: 10 }, (_, i) => `[dir=rtl] .x${i}{margin-right:1px}`).join('');
  const r = await audit(page(AR, { head: `${css}${en}<style>${overrides}</style>` }));
  assert.equal(r.findings.find((f) => f.id === 'DH-L01').severity, 'low');
  // An English-only page is not checked for mirroring.
  lacks(await audit(page('<p>Hello there, this is an English page with plenty of words in it to count.</p>', { lang: 'en', dir: 'ltr', head: css })), 'DH-L01');
});

test('CSS forcing ltr on an Arabic page', async () => {
  has(await audit(page(AR, { head: '<style>body{direction:ltr}</style>' })), 'DH-L06');
  lacks(await audit(page(AR, { head: '<style>code{direction:ltr}</style>' })), 'DH-L06');
});

test('tailwind physical utilities in RTL content', async () => {
  const en = { head: '<link rel="alternate" hreflang="en" href="https://s.ae/en/">' };
  has(await audit(page(`${AR}<div class="ml-4 text-left">${AR}</div><div class="pr-2">${AR}</div>`, en)), 'DH-L02');
  lacks(await audit(page(`${AR}<div class="ml-4 text-left">${AR}</div><div class="pr-2">${AR}</div>`)), 'DH-L02'); // Arabic-only
  lacks(await audit(page(`${AR}<div class="ms-4 text-start">${AR}</div><div class="pe-2">${AR}</div>`, en)), 'DH-L02');
  lacks(await audit(page(`${AR}<div class="ml-4 rtl:mr-4 rtl:ml-0">${AR}</div><div class="ml-2 rtl:mr-2">${AR}</div>`, en)), 'DH-L02');
  // Mirrored pairs, centering and custom class names are not utilities pointing one way.
  lacks(await audit(page(`${AR}<div class="absolute left-0 right-0">${AR}</div><div class="left-1/2 -translate-x-1/2">${AR}</div><div class="right-wrapper ml-auto mr-auto">${AR}</div>`, en)), 'DH-L02');
});

test('fonts: Latin-only stacks flagged, Arabic or system Arabic fonts pass', async () => {
  has(await audit(page(AR_LONG, { head: '<style>body{font-family:Montserrat,sans-serif}</style>' })), 'DH-T01');
  lacks(await audit(page(AR_LONG, { head: '<style>body{font-family:Montserrat,Tajawal,sans-serif}</style>' })), 'DH-T01');
  lacks(await audit(page(AR_LONG, { head: '<style>body{font-family:"Dubai",sans-serif}</style>' })), 'DH-T01');
  lacks(await audit(page(AR_LONG, { head: '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Poppins&subset=arabic">' })), 'DH-T01');
  lacks(await audit(page(AR_LONG, { head: '<style>@font-face{font-family:Brand;src:url(b.woff2);unicode-range:U+0600-06FF}body{font-family:Brand}</style>' })), 'DH-T01');
  lacks(await audit(page(AR_LONG)), 'DH-T01'); // no font declared at all: system default
});

test('letter-spacing and italics on Arabic', async () => {
  has(await audit(page('<h1>عنوان الصفحة الرئيسية</h1>', { head: '<style>h1{letter-spacing:.1em}</style>' })), 'DH-T02');
  lacks(await audit(page('<h1>عنوان الصفحة الرئيسية</h1>', { head: '<style>h1{letter-spacing:.1em}:lang(ar) h1{letter-spacing:0}</style>' })), 'DH-T02');
  lacks(await audit(page(`${AR}<h1 lang="en" dir="ltr">Main title</h1>`, { head: '<style>.x{letter-spacing:2px}</style>' })), 'DH-T02');
  has(await audit(page(`<p>نص <em>مهم جدا هنا</em> للقراءة</p>${AR}`)), 'DH-T03');
});

test('broken Arabic text: presentation forms, mojibake, overrides, embeddings', async () => {
  has(await audit(page(`${AR}<p>ﻣﺮﺣﺒﺎ</p>`)), 'DH-T04');
  // Honorific and basmala ligatures are used on purpose and are not presentation-form text.
  lacks(await audit(page(`${AR}<p>محمد ﷺ ﷽</p>`)), 'DH-T04');
  has(await audit(page('<p>Ø§Ù„Ø¹Ø±Ø¨ÙŠØ© Ù„ØºØ© Ø¬Ù…ÙŠÙ„Ø©</p>', { lang: 'ar', dir: 'rtl' })), 'DH-T05');
  has(await audit(page(`${AR}<a href="/files/invoice\u202Efdp.exe">invoice\u202Efdp.exe</a>`)), 'DH-T06');
  has(await audit(page(`${AR}<p>نص \u202B مفتوح بلا إغلاق</p>`)), 'DH-T07');
  lacks(await audit(page(`${AR}<p>نص \u2067 معزول \u2069 مغلق</p>`)), 'DH-T07');
});

test('digits and punctuation', async () => {
  has(await audit(page(`${AR}<p>خبرة ۵ سنوات</p>`)), 'DH-T08');
  lacks(await audit(page(`${AR}<p>خبرة ۵ سنوات</p>`, { lang: 'fa' })), 'DH-T08');
  has(await audit(page(`${AR}<p>السعر 99 درهم و 120 درهم</p><p>السعر ٩٩ درهم و ١٢٠ درهم</p>`)), 'DH-T09');
  has(await audit(page('<p>أولا, ثانيا, ثالثا, رابعا</p>' + AR)), 'DH-T10');
  lacks(await audit(page('<p>أولا، ثانيا، ثالثا، رابعا</p>' + AR)), 'DH-T10');
  has(await audit(page(`${AR}<h2>عـــرض خاص</h2>`)), 'DH-T11');
});

test('charset', async () => {
  const noCharset = `<!doctype html><html lang="ar" dir="rtl"><head><title>ت</title></head><body>${AR}</body></html>`;
  assert.equal((await audit(noCharset)).findings.find((f) => f.id === 'DH-T12').severity, 'low');
  const legacy = noCharset.replace('<head>', '<head><meta charset="windows-1256">');
  assert.equal((await audit(legacy)).findings.find((f) => f.id === 'DH-T12').severity, 'medium');
});

test('translation: dummy text, UI strings, metadata', async () => {
  has(await audit(page(`${AR}<p>لوريم إيبسوم دولار سيت أميت</p>`)), 'DH-C01');
  has(await audit(page(`${AR_LONG}<p>ه\u064Eذ\u064Eا الن\u064E\u0651ص\u064F\u0651 ه\u064Fو\u064E م\u0650ث\u064Eال\u064C ل\u0650ن\u064Eص\u064D\u0651 ي\u064Fم\u0652ك\u0650ن\u064F أ\u064Eن\u0652 ي\u064Fس\u0652ت\u064Eب\u0652د\u064Eل\u064E</p>`)), 'DH-C01');
  const ui = await audit(page(`${AR_LONG}<button>Add to cart</button><input type="search" placeholder="Search..."><a href="/">Read More »</a>`));
  has(ui, 'DH-C02');
  assert.equal(ui.findings.find((f) => f.id === 'DH-C02').count, 3);
  // A brand name or an explicitly English label is not an untranslated string.
  lacks(await audit(page(`${AR_LONG}<a href="/">Marina Robotics</a><a href="/en/" lang="en">Home</a>`)), 'DH-C02');
  const meta = await audit(page(AR_LONG, { head: '' }).replace('<title>صفحة اختبار للأكاديمية</title>', '<title>Robotics classes for kids in Dubai</title>'));
  has(meta, 'DH-C03');
});

test('hreflang: codes, relative URLs, self-reference, x-default, conflicts, canonical', async () => {
  const h = (alts, extra = '') => page(AR_LONG, { head: alts.map(([l, u]) => `<link rel="alternate" hreflang="${l}" href="${u}">`).join('') + extra });
  const bad = await audit(h([['ar_AE', 'https://s.ae/ar/'], ['en-UAE', 'https://s.ae/en/'], ['sa', 'https://s.ae/sa/'], ['ar-SA', 'https://s.ae/ksa/']]));
  const s02 = bad.findings.find((f) => f.id === 'DH-S02');
  assert.equal(s02.count, 3, JSON.stringify(s02.examples));
  assert.ok(s02.examples.some((e) => /Sanskrit/.test(e.fix)));
  has(await audit(h([['ar', '/ar/'], ['en', '/en/']])), 'DH-S03');
  has(await audit(h([['en', 'https://s.ae/en/'], ['fr', 'https://s.ae/fr/']])), 'DH-S04');
  has(await audit(h([['ar', 'https://s.ae/ar/'], ['en', 'https://s.ae/en/']])), 'DH-S05');
  has(await audit(h([['ar', 'https://s.ae/ar/'], ['en', 'https://s.ae/ar/']])), 'DH-S06');
  has(await audit(h([['ar', 'https://s.ae/ar/'], ['en', 'https://s.ae/en/']], '<link rel="canonical" href="https://s.ae/en/">')), 'DH-S07');
  const good = await audit(h([['ar-AE', 'https://s.ae/ar/'], ['en-AE', 'https://s.ae/en/'], ['x-default', 'https://s.ae/en/']], '<link rel="canonical" href="https://s.ae/ar/">'));
  for (const id of ['DH-S02', 'DH-S03', 'DH-S04', 'DH-S05', 'DH-S06', 'DH-S07']) lacks(good, id);
});

test('canonical dropping the /ar/ prefix is caught with a real URL; /en/ to root is not', async () => {
  const html = page(AR_LONG, { head: '<link rel="canonical" href="https://s.ae/courses">' });
  has(await audit(html, { url: 'https://s.ae/ar/courses' }), 'DH-S07');
  const en = page('<p>An English page about robotics classes for kids in Dubai with lots of words.</p>'.repeat(3), { lang: 'en', dir: 'ltr', head: '<link rel="canonical" href="https://s.ae/courses">' });
  lacks(await audit(en, { url: 'https://s.ae/en/courses' }), 'DH-S07');
});

test('language switcher without hreflang, flags, and missing lang', async () => {
  const r = await audit(page(`${AR_LONG}<a href="/en/">English</a>`));
  has(r, 'DH-S01');
  has(r, 'DH-S12');
  has(await audit(page(`${AR_LONG}<a href="/en/"><img src="/img/flags/gb.svg" alt="">English</a>`)), 'DH-S13');
});

test('forms: ltr fields and dir=auto', async () => {
  const r = await audit(page(`${AR}<form><input type="email"><input type="tel" dir="ltr"><input type="text"><textarea></textarea></form>`));
  assert.equal(r.findings.find((f) => f.id === 'DH-F01').count, 1);
  has(r, 'DH-F02');
});

test('an English-only page gets the ltr-only scope and no RTL findings', async () => {
  const html = page('<p>Plain English page with a decent amount of copy for the checks to run on.</p>'.repeat(3), { lang: 'en', dir: 'ltr', head: '<style>.a{margin-left:4px}</style>' })
    .replace('<title>صفحة اختبار للأكاديمية</title>', '<title>Robotics academy</title>');
  const r = await audit(html);
  assert.equal(r.facts.scope, 'ltr-only');
  assert.equal(r.score, 100, ids(r).join(', '));
});

test('ignore comments and options', async () => {
  const html = page(`${AR}<p>اتصل على +971 4 123 4567</p>`);
  has(await audit(html), 'DH-D11');
  lacks(await audit(`<!-- dhad-ignore DH-D11 -->${html}`), 'DH-D11');
  lacks(await audit(html, { ignore: ['dh-d11'] }), 'DH-D11');
  const re = await audit(html, { severity: { 'DH-D11': 'low' } });
  assert.equal(re.findings.find((f) => f.id === 'DH-D11').severity, 'low');
});

test('parser survives hostile and broken markup', async () => {
  const nasty = [
    '', '<', '<<<>>>', '<html', '<p dir=rtl>نص', '<div class="a>b">نص</div>', '<script>if(a<b){}</script><p>نص</p>',
    '<!-- <p dir="ltr"> -->', `<p>${'<span>'.repeat(5000)}نص${'</span>'.repeat(5000)}</p>`,
    '<svg><use href="#arrow-right"></svg>', '<select><option>Select<option>Choose</select>', '<table><tr><td>a<td>b</table>',
    `<p>${'&#x202E;'.repeat(3)}</p>`, '<a href="javascript:void(0)">→</a>', '<style>@media{a{b:c}', '<style>/* unclosed',
    readFileSync('test/fixtures/broken-ar.html', 'utf8').slice(0, 900),
  ];
  for (const n of nasty) {
    const r = await audit(n);
    assert.ok(Number.isFinite(r.score), JSON.stringify(n.slice(0, 40)));
  }
});

test('parser speed on a large page', async () => {
  const big = page(`${AR}<div class="ml-2"><a href="#">نص</a><i class="fa-arrow-right"></i></div>`.repeat(4000));
  const t = Date.now();
  await audit(big);
  assert.ok(Date.now() - t < 4000, `took ${Date.now() - t}ms`);
});

// Regressions from the live-site sweep -------------------------------------------------

test('letter-spacing: only rules that really target the Arabic element count', async () => {
  const h = (css, body) => page(body, { head: `<style>${css}</style>` });
  const body = '<div id="notice"><a href="#">انتقل إلى الصفحة</a></div><p><a href="#">رابط عربي آخر هنا</a></p>';
  lacks(await audit(h('#notice > a:nth-child(2){letter-spacing:1px}', body)), 'DH-T02'); // structural pseudo: not evaluated
  lacks(await audit(h('u > i{letter-spacing:1.5px}', `${body}<i>الخليج العربي</i>`)), 'DH-T02'); // no <u> ancestor
  lacks(await audit(h('.other h1{letter-spacing:2px}', '<h1>عنوان الصفحة الرئيسية</h1>')), 'DH-T02');
  has(await audit(h('.hero h1{letter-spacing:2px}', '<section class="hero"><h1>عنوان الصفحة الرئيسية</h1></section>')), 'DH-T02');
  has(await audit(h('#notice a:hover{letter-spacing:1px}', body)), 'DH-T02');
  has(await audit(h('body{letter-spacing:.5px}', body)), 'DH-T02');
  lacks(await audit(h('h1 + p{letter-spacing:2px}', '<h1>عنوان</h1><p>نص عربي طويل هنا</p>')), 'DH-T02');
});

test('Arabic font names with weights are recognised', async () => {
  for (const f of ['"Almarai Light"', 'Cairo-Bold', '"IBM Plex Sans Arabic SemiBold"', 'Tajawal_ExtraBold']) {
    lacks(await audit(page(AR_LONG, { head: `<style>body{font-family:${f},sans-serif}</style>` })), 'DH-T01');
  }
});

test('country-lookalike hreflang codes only on small sets', async () => {
  const set = (codes) => page(AR_LONG, { head: codes.map((c) => `<link rel="alternate" hreflang="${c}" href="https://s.ae/${c}/">`).join('') });
  const small = (await audit(set(['ar', 'en', 'ae']))).findings.find((f) => f.id === 'DH-S02');
  assert.ok(small && /Avestan/.test(small.examples[0].fix));
  const many = await audit(set(['ar', 'en', 'fr', 'de', 'es', 'it', 'uk', 'ru', 'tr']));
  lacks(many, 'DH-S02');
});

test('lang attributes: valid BCP 47 variants pass, common mistakes do not', async () => {
  const tags = (vals) => page(vals.map((v) => `<p lang="${v}">${AR}</p>`).join(''));
  lacks(await audit(tags(['be-tarask', 'nap-x-tara', 'en-simple', 'zh-Hant-TW', 'sr-Latn', 'es-419', 'x-klingon', 'ar-AE'])), 'DH-D06');
  const bad = (await audit(tags(['ar_AE', 'arabic', 'en-UK', 'en-UAE']))).findings.find((f) => f.id === 'DH-D06');
  assert.equal(bad.count, 4);
});

test('canonical check trusts the text over a wrong lang attribute', async () => {
  const html = page(AR_LONG, { lang: 'en', dir: null, head: '<link rel="canonical" href="https://s.ae/ar"><link rel="alternate" hreflang="ar" href="https://s.ae/ar"><link rel="alternate" hreflang="en" href="https://s.ae/en">' });
  const r = await audit(html);
  has(r, 'DH-D03');
  lacks(r, 'DH-S07');
});

test('dir on a wrapper instead of <html> is low severity', async () => {
  const r = await audit(page(`<div dir="rtl">${AR_LONG}</div>`, { dir: null }));
  assert.equal(r.findings.find((f) => f.id === 'DH-D01').severity, 'low');
});

test('direction from a class on body', async () => {
  const html = page(AR_LONG, { dir: null, head: '<style>.right-to-left{direction:rtl}</style>' }).replace('<body>', '<body class="sf-body right-to-left">');
  const r = await audit(html);
  lacks(r, 'DH-D01');
  has(r, 'DH-D05');
});

test('an error or block page reports only its status', async () => {
  const r = await audit('<html><body><p>Your request has been blocked for security reasons.</p></body></html>', { status: 403 });
  assert.equal(r.score, 0);
  assert.equal(r.findings.length, 0);
});

test('short digit groups are not phone numbers', async () => {
  lacks(await audit(page(`${AR}<p>الرمز 12 12 12 فقط</p>`)), 'DH-D11');
});

test('a file saved as windows-1256 is decoded with its declared charset', async () => {
  const { mkdtempSync, writeFileSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const path = await import('node:path');
  const dir = mkdtempSync(path.join(tmpdir(), 'dhad-enc-'));
  const file = path.join(dir, 'legacy.html');
  // "مرحبا بكم في دبي" in windows-1256, repeated.
  const word = Buffer.from([0xE3, 0xD1, 0xCD, 0xC8, 0xC7, 0x20, 0xC8, 0xDF, 0xE3, 0x20, 0xDD, 0xED, 0x20, 0xCF, 0xC8, 0xED, 0x20]);
  writeFileSync(file, Buffer.concat([Buffer.from('<html lang="ar" dir="rtl"><head><meta charset="windows-1256"><title>t</title></head><body><p>'), ...Array(8).fill(word), Buffer.from('</p></body></html>')]));
  const { report } = await auditTarget(file);
  assert.ok(report.facts.arabicShare > 90, `${report.facts.arabicShare}`);
  lacks(report, 'DH-T05');
  assert.equal(report.findings.find((f) => f.id === 'DH-T12').severity, 'medium');
});

// Rules added in the second round --------------------------------------------------------

test('DH-F03: digit patterns that reject Arabic-Indic digits', async () => {
  const f = (p) => page(`${AR}<form><input type="tel" name="phone" pattern="${p}"></form>`);
  has(await audit(f('[0-9]{9,12}')), 'DH-F03');
  has(await audit(f('\\d{6}')), 'DH-F03');
  lacks(await audit(f('[0-9٠-٩]{9,12}')), 'DH-F03');
  lacks(await audit(f('[0-9\\u0660-\\u0669]{9,12}')), 'DH-F03');
  lacks(await audit(f('[A-Za-z]+')), 'DH-F03');
  // English-only page: not checked.
  lacks(await audit(page('<p>An English page with a form for kids classes in Dubai and more words.</p><input type="tel" pattern="[0-9]+">', { lang: 'en', dir: 'ltr' })), 'DH-F03');
});

test('DH-C06: English month and day names inside Arabic copy', async () => {
  has(await audit(page(`${AR}<p>تبدأ الدورة في 15 January 2027 في مختبرنا</p>`)), 'DH-C06');
  has(await audit(page(`${AR}<p>آخر تحديث Dec 11, 2026 من فريقنا</p>`)), 'DH-C06');
  lacks(await audit(page(`${AR}<p>تبدأ الدورة في 15 يناير 2027 في مختبرنا</p>`)), 'DH-C06');
  // "May" alone in an English quote marked lang="en" is fine.
  lacks(await audit(page(`${AR}<p lang="en" dir="ltr">Classes start in January.</p>`)), 'DH-C06');
});

test('DH-T13: tight line height on Arabic body text', async () => {
  const P = `<p class="lead">${'تعلم البرمجة وبناء الروبوتات في مختبرنا بدبي مارينا. '.repeat(3)}</p>`;
  has(await audit(page(P, { head: '<style>p{line-height:1.2}</style>' })), 'DH-T13');
  has(await audit(page(P, { head: '<style>.lead{font-size:16px;line-height:18px}</style>' })), 'DH-T13');
  lacks(await audit(page(P, { head: '<style>p{line-height:1.375}</style>' })), 'DH-T13'); // tight-ish, not cramped
  has(await audit(page(P, { head: '<style>body{font:16px/1.25 Tajawal,sans-serif}</style>' })), 'DH-T13');
  lacks(await audit(page(P, { head: '<style>p{line-height:1.7}</style>' })), 'DH-T13');
  lacks(await audit(page(P, { head: '<style>p{line-height:1.2}:lang(ar) p{line-height:1.7}</style>' })), 'DH-T13');
  // Tight headings are a design choice, not body text.
  lacks(await audit(page(`<h1>عنوان الصفحة الرئيسية للأكاديمية في دبي مارينا للأطفال</h1>${P}`, { head: '<style>h1{line-height:1.1}</style>' })), 'DH-T13');
});

test('DH-S14: switcher that drops visitors on the homepage', async () => {
  const head = '<link rel="canonical" href="https://s.ae/ar/courses/robotics"><link rel="alternate" hreflang="ar" href="https://s.ae/ar/courses/robotics"><link rel="alternate" hreflang="en" href="https://s.ae/en/courses/robotics">';
  has(await audit(page(`${AR_LONG}<a href="/en/" lang="en">English</a>`, { head })), 'DH-S14');
  lacks(await audit(page(`${AR_LONG}<a href="/en/courses/robotics" lang="en">English</a>`, { head })), 'DH-S14');
  // On the homepage itself, a link to the other homepage is right.
  const home = '<link rel="canonical" href="https://s.ae/ar/"><link rel="alternate" hreflang="ar" href="https://s.ae/ar/"><link rel="alternate" hreflang="en" href="https://s.ae/en/">';
  lacks(await audit(page(`${AR_LONG}<a href="/en/" lang="en">English</a>`, { head: home })), 'DH-S14');
});

test('DH-S15: JSON-LD and headers that name another language', async () => {
  const ld = (l) => `<script type="application/ld+json">{"@context":"https://schema.org","@type":"WebPage","inLanguage":"${l}"}</script>`;
  has(await audit(page(AR_LONG, { head: ld('en-US') })), 'DH-S15');
  lacks(await audit(page(AR_LONG, { head: ld('ar-AE') })), 'DH-S15');
  has(await audit(page(AR_LONG), { header: { 'content-language': 'en' } }), 'DH-S15');
  lacks(await audit(page(AR_LONG), { header: { 'content-language': 'ar-AE' } }), 'DH-S15');
});

test('DH-T13 follows the cascade (normalize.css is not a finding)', async () => {
  const P = `<div class="content"><p>${'تعلم البرمجة وبناء الروبوتات في مختبرنا بدبي مارينا. '.repeat(3)}</p></div>`;
  lacks(await audit(page(P, { head: '<style>html{line-height:1.15}p{line-height:1.7}</style>' })), 'DH-T13');
  lacks(await audit(page(P, { head: '<style>body{line-height:1}.content p{line-height:1.8}</style>' })), 'DH-T13');
  lacks(await audit(page(P, { head: '<style>html{line-height:1.15}body{line-height:1.6}</style>' })), 'DH-T13');
  has(await audit(page(P, { head: '<style>html{line-height:1.15}</style>' })), 'DH-T13');
  // Later rules win at equal specificity, more specific rules win whatever the order.
  has(await audit(page(P, { head: '<style>p{line-height:1.7}p{line-height:1.2}</style>' })), 'DH-T13');
  lacks(await audit(page(P, { head: '<style>.content p{line-height:1.7}p{line-height:1.2}</style>' })), 'DH-T13');
});
