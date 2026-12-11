// Regression tests for the full audit: parser robustness, CSS edge cases, the
// private-network guard, fix, reports, MCP and CLI error handling.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawnSync, spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseHtml, decode } from '../src/parse.js';
import { parseCss, physicalUtilities } from '../src/css.js';
import { audit, isPrivateIp, _guard, _fetchText } from '../src/index.js';
import { selectorMatches, coversArabic } from '../src/rules.js';
import { checkLangTag } from '../src/codes.js';
import { fixHtml } from '../src/fix.js';
import { toMarkdown, toSarif } from '../src/report.js';
import { toSiteHtml } from '../src/html.js';
import { handle } from '../src/mcp.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BIN = path.join(ROOT, 'bin', 'dhad.js');
const run = (args, opts = {}) => spawnSync(process.execPath, [BIN, ...args], { encoding: 'utf8', cwd: opts.cwd || ROOT, input: opts.input, env: { ...process.env, NO_COLOR: '1', GITHUB_ACTIONS: '', GITHUB_STEP_SUMMARY: '', GITHUB_OUTPUT: '' } });
const AR = 'تعلم البرمجة وبناء الروبوتات في مختبرنا بدبي مارينا للأعمار من ثماني سنوات إلى أربع عشرة سنة';
const el = (tag, cls = '') => ({ tag, id: '', classes: new Set(cls.split(' ').filter(Boolean)) });
const ms = (fn) => { const t = performance.now(); fn(); return performance.now() - t; };

let tmp;
before(() => { tmp = mkdtempSync(path.join(tmpdir(), 'dhad-hard-')); });
after(() => rmSync(tmp, { recursive: true, force: true }));

// ------------------------------------------------------------------- parser

test('parser stays linear on hostile markup', () => {
  assert.ok(ms(() => parseHtml('<a title="x '.repeat(20000))) < 1500, 'unclosed double quotes');
  assert.ok(ms(() => parseHtml("<a title='x ".repeat(20000))) < 1500, 'unclosed single quotes');
  assert.ok(ms(() => parseHtml('<!--'.repeat(50000))) < 1500, 'unclosed comments');
  assert.ok(ms(() => parseHtml('<!x'.repeat(50000))) < 1500, 'unclosed declarations');
  const deep = parseHtml(`${'<div>'.repeat(20000)}<p>${AR}</p>${'</div>'.repeat(20000)}`);
  assert.ok(deep.blocks.length <= 513, 'nesting is capped like Chrome (512)');
});

test('a tag left open at the end of the file is dropped, as in a browser', () => {
  const d = parseHtml(`<p>${AR}</p><a title="never closed`);
  assert.equal(d.blocks.length, 1);
  assert.equal(d.links.length, 0);
});

test('quoted attribute values may hold ">"', () => {
  const d = parseHtml('<a href="/x" title="a > b" lang="en">English</a>');
  assert.equal(d.links[0].text, 'English');
  assert.equal(d.links[0].lang, 'en');
});

test('numeric character references outside Unicode become U+FFFD', () => {
  assert.equal(decode('&#0;'), '�');
  assert.equal(decode('&#xD800;'), '�');
  assert.equal(decode('&#x110000;'), '�');
  assert.equal(decode('&#x627;'), 'ا');
});

test('comments, doctype and processing instructions keep line numbers', () => {
  const d = parseHtml(`<!doctype html>\n<!-- a\nb -->\n<?xml x?>\n<p>${AR}</p>`);
  assert.equal(d.blocks[0].line, 5);
});

// ---------------------------------------------------------------------- CSS

test('rounded-tl and friends are physical utilities; real mirrored pairs are not', () => {
  assert.deepEqual(physicalUtilities('rounded-tl-lg p-4'), ['rounded-tl-lg']);
  assert.deepEqual(physicalUtilities('rounded-tl-lg rounded-tr-lg'), []);
  assert.deepEqual(physicalUtilities('rounded-bl rounded-br'), []);
  assert.deepEqual(physicalUtilities('ml-4 mr-4'), []);
  assert.deepEqual(physicalUtilities('border-l-2'), ['border-l-2']);
});

test('nested CSS combines every parent selector with every child selector', () => {
  const { rules } = parseCss('.a, .b { .c, .d { margin-left: 1px } &:hover { color: red } }');
  assert.deepEqual(rules.map((r) => r.selector), ['.a .c, .a .d, .b .c, .b .d', '.a:hover, .b:hover', '.a, .b']);
});

test('absurdly deep CSS nesting does not overflow the stack', () => {
  assert.doesNotThrow(() => parseCss('{'.repeat(100000)));
  assert.doesNotThrow(() => parseCss(`${'a{'.repeat(5000)}margin-left:1px${'}'.repeat(5000)}`));
});

test('child combinator needs the direct parent', () => {
  const p = el('p');
  assert.equal(selectorMatches('.nav > p', p, [el('div', 'nav')]), true);
  assert.equal(selectorMatches('.nav > p', p, [el('div', 'nav'), el('div')]), false);
  assert.equal(selectorMatches('.nav p', p, [el('div', 'nav'), el('div')]), true);
  assert.equal(selectorMatches('.a > .b p', p, [el('div', 'a'), el('div', 'b'), el('section')]), true);
});

test('unicode-range is read as numbers', () => {
  assert.equal(coversArabic('U+0000-FFFF'), true);
  assert.equal(coversArabic('U+0-10FFFF'), true);
  assert.equal(coversArabic('U+0600-06FF, U+200C-200E'), true);
  assert.equal(coversArabic('U+06??'), true);
  assert.equal(coversArabic('U+0000-00FF, U+0131'), false);
  assert.equal(coversArabic(''), false);
});

// -------------------------------------------------------------------- rules

test('DH-L01: style attributes get the same exemptions as stylesheets', async () => {
  const page = (style) => `<html lang="ar" dir="rtl"><head><link rel="alternate" hreflang="en" href="https://x.com/en/"></head><body>${`<p style="${style}">${AR}</p>`.repeat(4)}</body></html>`;
  const ids = async (h) => (await audit(h)).findings.map((f) => f.id);
  assert.ok(!(await ids(page('margin-left:10px;margin-right:10px'))).includes('DH-L01'), 'mirrored pair');
  assert.ok(!(await ids(page('left:50%;transform:translateX(-50%)'))).includes('DH-L01'), 'centered');
  assert.ok((await ids(page('margin-left:10px'))).includes('DH-L01'));
});

test('DH-S11 checks a Persian page against fa, not ar', async () => {
  const fa = 'این یک صفحه فارسی است که برای خوانندگان ایرانی نوشته شده و پیام\u200Cهای زیادی دارد';
  const page = (loc) => `<html lang="fa" dir="rtl"><head>${loc ? `<meta property="og:locale" content="${loc}">` : ''}</head><body><p>${fa}</p><p>${fa}</p></body></html>`;
  assert.ok(!(await audit(page('fa_IR'))).findings.some((f) => f.id === 'DH-S11'));
  const r = await audit(page('ar_AE'));
  assert.match(r.findings.find((f) => f.id === 'DH-S11').detail, /Persian page/);
});

test('lang tags with -u- and -t- extensions are valid', () => {
  assert.equal(checkLangTag('ar-u-nu-latn', { loose: true }).ok, true);
  assert.equal(checkLangTag('ar-EG-u-ca-islamic', { loose: true }).ok, true);
  assert.equal(checkLangTag('ar-UAE', { loose: true }).ok, false);
});

// ------------------------------------------------------------------ network

test('private-address guard covers IPv4 written inside IPv6', async () => {
  for (const ip of ['127.0.0.1', '10.0.0.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', '::', 'fd00::1', 'fe80::1',
    '::ffff:7f00:1', '::ffff:127.0.0.1', '::ffff:a9fe:a9fe', '::7f00:1', '64:ff9b::7f00:1', '198.18.0.1', '224.0.0.1']) {
    assert.equal(isPrivateIp(ip), true, ip);
  }
  for (const ip of ['8.8.8.8', '172.32.0.1', '100.128.0.1', '::ffff:808:808', '2606:4700::1111']) assert.equal(isPrivateIp(ip), false, ip);
  for (const u of ['http://[::ffff:127.0.0.1]/', 'http://[::ffff:a9fe:a9fe]/latest/meta-data', 'http://[64:ff9b::7f00:1]/']) {
    await assert.rejects(_guard(u, ''), /private-network/, u);
  }
});

test('redirect loops end with an error, not an empty audit', async () => {
  const server = http.createServer((req, res) => { res.writeHead(302, { location: req.url }); res.end(); });
  await new Promise((r) => server.listen(0, r));
  const url = `http://127.0.0.1:${server.address().port}/loop`;
  try {
    await assert.rejects(_fetchText(url, { origin: url }), /too many redirects/);
  } finally { server.close(); }
});

test('a page that answers 404 fails the run', async () => {
  const server = http.createServer((req, res) => { res.writeHead(404, { 'content-type': 'text/html' }); res.end(`<p>${AR}</p>`); });
  await new Promise((r) => server.listen(0, r));
  const url = `http://127.0.0.1:${server.address().port}/gone`;
  try {
    const r = await new Promise((resolve) => {
      const p = spawn(process.execPath, [BIN, url, '--no-color'], { env: { ...process.env, GITHUB_ACTIONS: '' } });
      let err = '';
      p.stderr.on('data', (d) => { err += d; });
      p.on('close', (code) => resolve({ code, err }));
    });
    assert.equal(r.code, 1);
    assert.match(r.err, /page returned HTTP 404/);
  } finally { server.close(); }
});

// ---------------------------------------------------------------------- fix

test('fix does not wrap a phone number twice inside a tel: link', () => {
  const html = `<html><body><p>${AR} <a href="tel:+971529614900">+971 52 961 4900</a></p><p>${AR} +971 4 123 4567</p></body></html>`;
  const r = fixHtml(html);
  assert.equal((r.html.match(/<bdi/g) || []).length, 1);
  assert.match(r.html, /<a dir="ltr" href="tel:/);
  assert.equal(fixHtml(r.html).changes.length, 0);
});

test('fix keeps CRLF line endings', () => {
  const html = `<!doctype html>\r\n<html>\r\n<head>\r\n<title>x</title>\r\n</head>\r\n<body>\r\n<p>${AR}</p>\r\n</body>\r\n</html>\r\n`;
  const out = fixHtml(html).html;
  assert.match(out, /<meta charset="utf-8">/);
  assert.equal(out.split('\n').length, out.split('\r\n').length);
});

// ------------------------------------------------------------------ reports

test('Markdown keeps <html> visible and SARIF links to the rule heading', async () => {
  const r = await audit(`<html><body><p>${AR}</p><p>${AR}</p></body></html>`);
  const md = toMarkdown(r);
  assert.match(md, /The &lt;html&gt; element has no lang attribute/);
  assert.match(md, /\*\*HTML input\*\*/);
  assert.match(md, /lang=\(none\) dir=\(none\)/);
  const sarif = JSON.parse(toSarif(r));
  const d04 = sarif.runs[0].tool.driver.rules.find((x) => x.id === 'DH-D04');
  assert.equal(d04.helpUri, 'https://github.com/aijacob/dhad/blob/main/skills/dhad/references/rules.md#dh-d04-dirrtl-on-a-page-with-no-rtl-text');
  const doc = readFileSync(path.join(ROOT, 'skills/dhad/references/rules.md'), 'utf8');
  assert.match(doc, /^### DH-D04 dir="rtl" on a page with no RTL text$/m);
});

test('site report with no pages', () => {
  assert.match(toSiteHtml([]), /No pages were audited/);
});

// ---------------------------------------------------------------------- MCP

test('MCP answers malformed requests instead of crashing', async () => {
  for (const bad of [null, [], 5, 'x']) assert.equal((await handle(bad)).error.code, -32600);
  const noParams = await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: null });
  assert.equal(noParams.error.code, -32602);
  const r = await handle({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'dhad_audit', arguments: { html: `<p>${AR}</p>`, ignore: 'DH-D01, DH-D02', format: 'json' } } });
  const report = JSON.parse(r.result.content[0].text);
  assert.ok(!report.findings.some((f) => f.id === 'DH-D01' || f.id === 'DH-D02'));
  const ex = await handle({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'dhad_explain', arguments: { rule: 'd11' } } });
  assert.match(ex.result.content[0].text, /^### DH-D11/);
});

// ---------------------------------------------------------------------- CLI

test('CLI rejects bad option values and explains folders without index.html', () => {
  const dir = path.join(tmp, 'site');
  mkdirSync(dir);
  assert.match(run([dir]).stderr, /folder has no index\.html/);
  assert.match(run(['x.html', '--severity', 'DH-L01=urgent']).stderr, /--severity takes ID=level/);
  assert.match(run(['x.html', '--limit', '0']).stderr, /--limit must be/);
  const cfg = path.join(tmp, 'bad.json');
  writeFileSync(cfg, '{"ignore":"DH-S05"}');
  const r = run(['x.html', '--config', cfg]);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /"ignore" must be a list/);
  assert.match(run(['explain', 'd11']).stdout, /^### DH-D11/);
  assert.match(run(['fix', '-', '--write'], { input: '<p>x</p>' }).stderr, /--write needs a file/);
});

test('CLI exits quietly when the reader closes the pipe', { skip: process.platform === 'win32' && 'needs a POSIX shell' }, () => {
  const r = spawnSync('bash', ['-c', `"${process.execPath}" "${BIN}" rules | head -1`], { encoding: 'utf8' });
  assert.doesNotMatch(r.stderr, /EPIPE/);
});

test('presentation forms used on purpose are not DH-T04', async () => {
  const rial = `<html lang="ar" dir="rtl"><body>${`<p>${AR} السعر ١٠٠ ﷼</p>`.repeat(6)}<p>﴾${AR}﴿ ﷺ ﷽</p></body></html>`;
  assert.ok(!(await audit(rial)).findings.some((f) => f.id === 'DH-T04'));
  const shaped = `<html lang="ar" dir="rtl"><body><p>${AR}</p><p>ﻣﺮﺣﺒﺎ</p></body></html>`;
  assert.ok((await audit(shaped)).findings.some((f) => f.id === 'DH-T04'));
});

test('a baseline run says what it hid', () => {
  const dir = path.join(tmp, 'base');
  mkdirSync(dir);
  const page = path.join(dir, 'p.html');
  writeFileSync(page, readFileSync(path.join(ROOT, 'test/fixtures/broken-ar.html')));
  const base = path.join(dir, 'b.json');
  const first = run([page, '--baseline', base]);
  assert.match(first.stdout, /Baseline written: \d+ findings recorded/);
  assert.match(first.stdout, /0 new high/);
  const second = run([page, '--baseline', base, '--format', 'json']);
  const r = JSON.parse(second.stdout);
  assert.equal(r.findings.length, 0);
  assert.ok(r.baseline.known > 0);
  assert.ok(Object.values(r.categories).every((c) => c.issues === 0));
});

test('English wrapped in an inline dir="ltr" isolate is not flipped or unmarked', async () => {
  const page = `<html lang="ar" dir="rtl"><body><p>${AR}</p><p>${AR}</p><p><span dir="ltr" lang="en">Classes are taught in Arabic and English.</span></p></body></html>`;
  const ids = (await audit(page)).findings.map((f) => f.id);
  for (const id of ['DH-D08', 'DH-D10', 'DH-C04']) assert.ok(!ids.includes(id), id);
  const bare = `<html lang="ar" dir="rtl"><body><p>${AR}</p><p>${AR}</p><p>Classes are taught in Arabic and English.</p></body></html>`;
  assert.ok((await audit(bare)).findings.some((f) => f.id === 'DH-D08'));
});

test('DH-T09 does not count phone numbers as a second digit system', async () => {
  const page = `<html lang="ar" dir="rtl"><body><p>${AR} من ٨ إلى ١٤ سنة</p><p>اتصل بنا على <a href="tel:+97145551234" dir="ltr">+971 4 555 1234</a> أو +971 50 123 4567</p></body></html>`;
  assert.ok(!(await audit(page)).findings.some((f) => f.id === 'DH-T09'));
});
