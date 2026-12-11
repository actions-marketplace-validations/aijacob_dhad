import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { auditTarget, _guard } from '../src/index.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let server;
let base;
const AR = '<p>تعلم البرمجة وبناء الروبوتات في مختبرنا بدبي مارينا للأعمار من ثماني سنوات إلى أربع عشرة سنة.</p>'.repeat(3);
const EN = '<p>Learn to code and build robots in our Dubai Marina lab, for ages eight to fourteen, with certified instructors.</p>'.repeat(3);
const alts = (b, set) => set.map(([l, p]) => `<link rel="alternate" hreflang="${l}" href="${b}${p}">`).join('');

before(async () => {
  server = http.createServer((req, res) => {
    const b = `http://127.0.0.1:${server.address().port}`;
    const html = (body, code = 200, headers = {}) => { res.writeHead(code, { 'content-type': 'text/html; charset=utf-8', ...headers }); res.end(body); };
    const full = [['ar', '/ar/'], ['en', '/en/'], ['x-default', '/en/']];
    switch (req.url.split('?')[0]) {
      case '/ar/':
        return html(`<html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>الروبوتات</title><link rel="canonical" href="${b}/ar/">${alts(b, full)}<link rel="stylesheet" href="/ar.css"></head><body>${AR}<a href="tel:+97141234567">+971 4 123 4567</a></body></html>`);
      case '/en/':
        return html(`<html lang="en"><head><meta charset="utf-8"><title>Robotics</title>${alts(b, full)}</head><body>${EN}<a href="tel:+97141234500">+971 4 123 4500</a></body></html>`);
      case '/ar.css':
      case '/site.css':
        res.writeHead(200, { 'content-type': 'text/css' });
        return res.end(`${req.url.startsWith('/site.css') ? '.shared' : '.aronly'}{margin-left:4px}.b{padding-right:2px}.c{text-align:left}`);
      // Arabic and English pages that share /site.css; the Arabic one also loads /ar.css.
      case '/ar2/':
        return html(`<html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>الروبوتات</title>${alts(b, [['ar', '/ar2/'], ['en', '/en2/']])}<link rel="stylesheet" href="/site.css?ver=ar"><link rel="stylesheet" href="/ar.css"></head><body>${AR}<div class="ml-4">${AR}</div><div class="pr-2">${AR}</div><div class="pl-6">${AR}</div></body></html>`);
      case '/en2/':
        return html(`<html lang="en"><head><meta charset="utf-8"><title>Robotics</title>${alts(b, [['ar', '/ar2/'], ['en', '/en2/']])}<link rel="stylesheet" href="/site.css?ver=en"></head><body>${EN}<div class="ml-4">${EN}</div><div class="pr-2">${EN}</div></body></html>`);
      // An Arabic page whose alternates are broken in every way dhad checks.
      case '/broken/':
        return html(`<html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>الروبوتات</title>${alts(b, [['ar', '/broken/'], ['en', '/no-return/'], ['fr', '/missing/'], ['de', '/moved/'], ['es', '/noindex/'], ['ar-SA', '/not-arabic/']])}</head><body>${AR}</body></html>`);
      case '/no-return/':
        return html(`<html lang="en"><head><title>x</title>${alts(b, [['en', '/no-return/']])}</head><body>${EN}</body></html>`);
      case '/moved/':
        res.writeHead(301, { location: '/en/' });
        return res.end();
      case '/noindex/':
        return html(`<html lang="es"><head><title>x</title>${alts(b, [['ar', '/broken/']])}</head><body>${EN}</body></html>`, 200, { 'x-robots-tag': 'noindex' });
      case '/not-arabic/':
        return html(`<html lang="ar"><head><title>x</title>${alts(b, [['ar', '/broken/']])}</head><body>${EN}</body></html>`);
      case '/sitemap.xml':
        res.writeHead(200, { 'content-type': 'application/xml' });
        return res.end(`<?xml version="1.0"?><urlset><url><loc>${b}/ar/</loc></url><url><loc>${b}/en/</loc></url></urlset>`);
      case '/500':
        return html('oops', 500);
      default:
        return html('not found', 404);
    }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

const ids = (r) => r.findings.map((f) => f.id);

test('a healthy pair of URLs passes the hreflang network checks', async () => {
  const { report } = await auditTarget(`${base}/ar/`);
  for (const id of ['DH-S08', 'DH-S09', 'DH-S10', 'DH-S04']) assert.ok(!ids(report).includes(id), `${id}: ${JSON.stringify(report.findings.find((f) => f.id === id))}`);
  assert.equal(report.facts.network.alternates.length, 1, 'self and duplicate URLs are not fetched twice');
  assert.ok(report.facts.stylesheets.some((s) => s.read), 'linked CSS was fetched');
  // ar.css is loaded only by the Arabic page, so its left/right rules are written for Arabic.
  assert.ok(!ids(report).includes('DH-L01'));
});

test('layout rules count only CSS and classes the English version shares', async () => {
  const { report } = await auditTarget(`${base}/ar2/`);
  const l01 = report.findings.find((f) => f.id === 'DH-L01');
  assert.ok(l01, ids(report).join(' '));
  assert.ok(l01.examples.every((e) => /\.shared|\.b|\.c/.test(e.text) && /site\.css/.test(e.file)), JSON.stringify(l01.examples));
  assert.match(l01.detail, /English version also loads/);
  const l02 = report.findings.find((f) => f.id === 'DH-L02');
  assert.equal(l02.count, 2, 'pl-6 is only on the Arabic page');
});

test('alternates that do not link back, redirect, noindex or are the wrong language', async () => {
  const { report } = await auditTarget(`${base}/broken/`);
  const get = (id) => report.findings.find((f) => f.id === id);
  assert.ok(get('DH-S08'), 'no return link');
  assert.ok(get('DH-S08').examples.some((e) => /no-return/.test(e.text)));
  const s09 = get('DH-S09').examples.map((e) => e.text).join(' | ');
  assert.match(s09, /missing\/ → 404/);
  assert.match(s09, /moved\/ → 301|moved\/ → 200 redirects/);
  assert.match(s09, /noindex/);
  assert.ok(get('DH-S10').examples.some((e) => /not-arabic/.test(e.text)));
});

test('--no-alternates skips network checks', async () => {
  const { report } = await auditTarget(`${base}/broken/`, { alternates: false });
  assert.equal(report.facts.network, null);
  assert.ok(!ids(report).some((id) => ['DH-S08', 'DH-S09', 'DH-S10'].includes(id)));
});

test('an HTTP error page scores 0', async () => {
  const { report } = await auditTarget(`${base}/500`);
  assert.equal(report.score, 0);
  assert.equal(report.error, 'HTTP 500');
});

test('the private-network guard', async () => {
  // From a public page, links into private networks are refused...
  await assert.rejects(_guard('http://127.0.0.1/x', 'https://example.com/'), /private-network/);
  await assert.rejects(_guard('http://169.254.169.254/latest/meta-data/', 'https://example.com/'), /private-network/);
  await assert.rejects(_guard('http://[::1]/', 'https://example.com/'), /private-network/);
  await assert.rejects(_guard('http://localhost:3000/', 'https://example.com/'), /private-network/);
  await assert.rejects(_guard('file:///etc/passwd', 'https://example.com/'), /refusing file:/);
  // ...but auditing a local dev server may follow its own local links.
  await _guard('http://127.0.0.1:5173/ar/', 'http://127.0.0.1:5173/');
});

const cli = (args) => new Promise((resolve) => {
  const p = spawn(process.execPath, [path.join(ROOT, 'bin/dhad.js'), ...args], { env: { ...process.env, NO_COLOR: '1', GITHUB_ACTIONS: '', GITHUB_STEP_SUMMARY: '', GITHUB_OUTPUT: '' } });
  let out = '';
  let err = '';
  p.stdout.on('data', (d) => { out += d; });
  p.stderr.on('data', (d) => { err += d; });
  p.on('close', (code) => resolve({ code, out, err }));
});

test('--pair finds the other language through hreflang', async () => {
  const r = await cli([`${base}/ar/`, '--pair', '--format', 'json']);
  const j = JSON.parse(r.out);
  assert.ok(j.pair, r.err);
  assert.equal(j.pair.arabic.url, `${base}/ar/`);
  assert.ok(j.pair.findings.some((f) => f.id === 'DH-P02'), 'different phone numbers');
  assert.ok(!j.pair.findings.some((f) => f.id === 'DH-P08'), 'they reference each other');
});

test('--sitemap with --match', async () => {
  const r = await cli(['--sitemap', `${base}/sitemap.xml`, '--match', '/ar/', '--format', 'json']);
  const j = JSON.parse(r.out);
  assert.equal(j.url, `${base}/ar/`, r.err);
});

test('pair accepts URLs', async () => {
  const r = await cli(['pair', `${base}/en/`, `${base}/ar/`, '--format', 'json']);
  const j = JSON.parse(r.out);
  assert.equal(j.english.url, `${base}/en/`);
});
