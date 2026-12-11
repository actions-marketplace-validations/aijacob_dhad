import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync, copyFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fixHtml } from '../src/fix.js';
import { audit } from '../src/index.js';
import { handle } from '../src/mcp.js';
import { toSiteHtml, badgeSvg } from '../src/html.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BIN = path.join(ROOT, 'bin', 'dhad.js');
const FIX = (f) => path.join(ROOT, 'test', 'fixtures', f);
const run = (args, opts = {}) => spawnSync(process.execPath, [BIN, ...args], { encoding: 'utf8', cwd: opts.cwd || ROOT, env: { ...process.env, NO_COLOR: '1', GITHUB_ACTIONS: '', GITHUB_STEP_SUMMARY: '', GITHUB_OUTPUT: '', ...opts.env } });
const AR = '<p>تعلم البرمجة وبناء الروبوتات في مختبرنا بدبي مارينا للأعمار من ثماني سنوات إلى أربع عشرة سنة مع مدربين معتمدين.</p>'.repeat(3);
let tmp;
before(() => { tmp = mkdtempSync(path.join(tmpdir(), 'dhad-feat-')); });
after(() => rmSync(tmp, { recursive: true, force: true }));

// ------------------------------------------------------------------- fix

test('fix: adds lang and dir to an Arabic page, then fixes what depends on direction', async () => {
  const src = `<!doctype html>\n<html>\n<head><title>t</title></head>\n<body>${AR}<form><input type="email" name="e"><input type="text" name="n"></form></body></html>`;
  const { html, changes, skipped } = fixHtml(src);
  assert.match(html, /<html lang="ar" dir="rtl">/);
  assert.match(html, /<meta charset="utf-8">/);
  assert.match(html, /<input dir="ltr" type="email"/);
  // dir="auto" needs a CSS line too, so text fields are listed, not changed.
  assert.match(html, /<input type="text"/);
  assert.ok(skipped.some((k) => k.rule === 'DH-F02' && /placeholder-shown/.test(k.why)));
  assert.deepEqual([...new Set(changes.map((c) => c.rule))].sort(), ['DH-D01', 'DH-D02', 'DH-F01', 'DH-T12']);
  const before = await audit(src);
  const after = await audit(html);
  assert.ok(after.score > before.score, `${before.score} → ${after.score}`);
  for (const id of ['DH-D01', 'DH-D02', 'DH-F01']) assert.ok(!after.findings.some((f) => f.id === id), id);
});

test('fix: phone numbers, tel links, switcher, digits and punctuation', () => {
  const src = `<html lang="ar" dir="rtl"><head><meta charset="utf-8"></head><body>${AR}
<p>اتصل على +971 4 555 1234 أو <a href="tel:+97145551234">04 555 1234</a></p>
<p>خبرة ۵ سنوات, ولدينا فروع؟ هل تعرف?</p>
<a href="/en/">English</a></body></html>`;
  const { html } = fixHtml(src);
  assert.match(html, /<bdi dir="ltr">\+971 4 555 1234<\/bdi>/);
  assert.match(html, /<a dir="ltr" href="tel:/);
  assert.match(html, /<a lang="en" href="\/en\/">English<\/a>/);
  assert.match(html, /خبرة ٥ سنوات، ولدينا/);
  assert.match(html, /هل تعرف؟/);
  // Running it again changes nothing.
  const again = fixHtml(html);
  assert.equal(again.html, html);
  assert.equal(again.changes.length, 0);
});

test('fix: --no-text leaves text alone; markup is still fixed', () => {
  const src = `<html lang="ar" dir="rtl"><body>${AR}<p>خبرة ۵ سنوات, هنا</p><input type="tel"></body></html>`;
  const { html } = fixHtml(src, { text: false });
  assert.match(html, /۵ سنوات, هنا/);
  assert.match(html, /<input dir="ltr" type="tel">/);
});

test('fix: never touches English text, scripts, attributes or isolated numbers', () => {
  const src = `<html lang="ar" dir="rtl"><body>${AR}
<p lang="en" dir="ltr">Is it free? Yes, it is.</p>
<script>var q = "مرحبا, عالم?"; var n = "+971 4 555 1234";</script>
<img alt="خبرة, هنا?" src="a.png">
<bdi>+971 4 555 1234</bdi><span dir="ltr">+971 4 555 1235</span></body></html>`;
  const { html } = fixHtml(src);
  assert.ok(html.includes('Is it free? Yes, it is.'));
  assert.ok(html.includes('var q = "مرحبا, عالم?"; var n = "+971 4 555 1234";'));
  assert.ok(html.includes('alt="خبرة, هنا?"'));
  assert.ok(html.includes('<bdi>+971 4 555 1234</bdi><span dir="ltr">+971 4 555 1235</span>'));
});

test('fix: leaves explicit choices alone and says so', () => {
  const { html, skipped } = fixHtml(`<html lang="en" dir="ltr"><body>${AR}</body></html>`);
  assert.match(html, /<html lang="en" dir="ltr">/);
  assert.ok(skipped.some((s) => s.rule === 'DH-D03'));
  assert.ok(skipped.some((s) => s.rule === 'DH-D01'));
  // An English page is not given RTL attributes.
  const en = fixHtml('<html><body><p>An English page about robotics classes for children in Dubai.</p><input type="email"></body></html>');
  assert.equal(en.changes.length, 0);
});

test('fix CLI: --check, --write with score change, stdout', () => {
  const file = path.join(tmp, 'page.html');
  copyFileSync(FIX('broken-ar.html'), file);
  const check = run(['fix', file, '--check']);
  assert.equal(check.status, 1);
  assert.match(check.stdout, /DH-F01 {2}<input type="email" name="email"> dir="ltr"/);
  const w = run(['fix', file, '--write']);
  assert.equal(w.status, 0, w.stderr);
  assert.match(w.stderr, /fixes applied, score \d+ → \d+/);
  assert.equal(run(['fix', file, '--check']).status, 0);
  assert.match(run(['fix', FIX('broken-ar.html')]).stdout, /<bdi dir="ltr">\+971 52 961 4900<\/bdi>/);
  assert.equal(run(['fix', 'https://example.com/']).status, 2);
});

// -------------------------------------------------------------- baseline

test('baseline: first run records, later runs report only new findings', () => {
  const file = path.join(tmp, 'base.html');
  const base = path.join(tmp, 'dhad-baseline.json');
  copyFileSync(FIX('broken-ar.html'), file);
  const first = run([file, '--baseline', base, '--fail-on', 'high', '--format', 'json']);
  assert.equal(first.status, 0, 'recording a baseline never fails');
  assert.match(first.stderr, /baseline .* written/);
  assert.ok(JSON.parse(readFileSync(base, 'utf8')).findings.length > 10);
  const same = run([file, '--baseline', base, '--fail-on', 'high', '--format', 'json']);
  assert.equal(same.status, 0);
  assert.equal(JSON.parse(same.stdout).findings.length, 0);
  assert.ok(JSON.parse(same.stdout).baseline.known > 10);
  // A new problem appears: only it is reported, and it fails the gate.
  writeFileSync(file, readFileSync(file, 'utf8').replace('</main>', '<p>لوريم إيبسوم دولار سيت أميت</p></main>').replace('هذا النص هو مثال لنص يمكن أن يستبدل في نفس المساحة، لقد تم توليد هذا النص من مولد النص العربى.', 'نص حقيقي'));
  const next = run([file, '--baseline', base, '--fail-on', 'high', '--format', 'json']);
  const j = JSON.parse(next.stdout);
  assert.equal(next.status, 1);
  assert.deepEqual(j.findings.map((f) => f.id), ['DH-C01']);
  assert.equal(run([file, '--baseline', base, '--update-baseline']).status, 0);
  assert.equal(JSON.parse(run([file, '--baseline', base, '--format', 'json']).stdout).findings.length, 0);
});

// ------------------------------------------------------ site report, badge

test('site report for several pages and the badge', () => {
  const out = path.join(tmp, 'site.html');
  const badge = path.join(tmp, 'b/badge.svg');
  const r = run([FIX('broken-ar.html'), FIX('good-ar.html'), FIX('good-en.html'), '--report', out, '--badge', badge]);
  assert.equal(r.status, 0, r.stderr);
  const html = readFileSync(out, 'utf8');
  assert.equal((html.match(/<!doctype html>/gi) || []).length, 1, 'one document, not three');
  assert.match(html, /dhad site report/);
  assert.match(html, /Issues by number of pages affected/);
  assert.match(html, /href="#page-1"/);
  assert.match(readFileSync(badge, 'utf8'), /aria-label="dhad: 0 F"/);
  assert.match(r.stdout, /3 pages\n {2}\s*0 F/);
});

test('badge and site report render pure functions', () => {
  assert.match(badgeSvg(97, 'A'), /#2f7a4b/);
  const one = { url: '', target: 'x.html', score: 50, grade: 'D', summary: { high: 1, medium: 0, low: 0, info: 0, passed: 1 }, findings: [{ id: 'DH-C01', title: 't', severity: 'high', detail: '<b>', fix: '', count: 1, examples: [{ line: 1, text: '<script>' }] }] };
  const html = toSiteHtml([one, { ...one, target: 'y.html' }]);
  assert.ok(!html.includes('<script>'));
  assert.match(html, /2 of 2/);
});

// ------------------------------------------------------------------- mcp

test('mcp: initialize, list, call, errors', async () => {
  const init = await handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } });
  assert.equal(init.result.protocolVersion, '2025-06-18');
  assert.equal(init.result.serverInfo.name, 'dhad');
  const old = await handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '1999-01-01' } });
  assert.equal(old.result.protocolVersion, '2025-06-18');
  assert.equal(await handle({ jsonrpc: '2.0', method: 'notifications/initialized' }), null);
  const list = await handle({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
  assert.deepEqual(list.result.tools.map((t) => t.name), ['dhad_audit', 'dhad_pair', 'dhad_fix_html', 'dhad_logical_css', 'dhad_explain']);
  const a = await handle({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'dhad_audit', arguments: { html: `<html><body>${AR}</body></html>` } } });
  assert.match(a.result.content[0].text, /DH-D01/);
  const j = await handle({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'dhad_audit', arguments: { target: FIX('good-ar.html'), format: 'json' } } });
  assert.equal(JSON.parse(j.result.content[0].text).score, 100);
  const fx = await handle({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'dhad_fix_html', arguments: { html: `<html><body>${AR}</body></html>` } } });
  assert.match(JSON.parse(fx.result.content[0].text).html, /dir="rtl"/);
  const css = await handle({ jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'dhad_logical_css', arguments: { css: '.a{margin-left:4px}' } } });
  assert.match(JSON.parse(css.result.content[0].text).css, /margin-inline-start/);
  const ex = await handle({ jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name: 'dhad_explain', arguments: { rule: 'dh-d11' } } });
  assert.match(ex.result.content[0].text, /^### DH-D11/);
  const bad = await handle({ jsonrpc: '2.0', id: 8, method: 'tools/call', params: { name: 'dhad_audit', arguments: {} } });
  assert.equal(bad.result.isError, true);
  assert.equal((await handle({ jsonrpc: '2.0', id: 9, method: 'tools/call', params: { name: 'nope' } })).error.code, -32602);
  assert.equal((await handle({ jsonrpc: '2.0', id: 10, method: 'nope' })).error.code, -32601);
});

test('mcp: stdio round trip', () => {
  const input = [
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } } },
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    { jsonrpc: '2.0', id: 2, method: 'tools/list' },
  ].map((m) => JSON.stringify(m)).join('\n') + '\nnot json\n';
  const r = spawnSync(process.execPath, [BIN, 'mcp'], { input, encoding: 'utf8' });
  const lines = r.stdout.trim().split('\n').map((l) => JSON.parse(l));
  assert.equal(lines.length, 3);
  assert.ok(lines.some((l) => l.id === 1 && l.result.serverInfo));
  assert.ok(lines.some((l) => l.id === 2 && l.result.tools.length === 5));
  assert.ok(lines.some((l) => l.error?.code === -32700));
});

// ---------------------------------------------------------------- render

const hasPlaywright = (() => {
  for (const name of ['playwright', 'playwright-core']) {
    try { createRequire(path.join(process.cwd(), 'noop.js')).resolve(name); return true; } catch { /* next */ }
  }
  return false;
})();

test('--render audits the DOM after scripts run', { skip: !hasPlaywright && 'Playwright not installed' }, () => {
  const file = path.join(tmp, 'spa.html');
  writeFileSync(file, `<!doctype html><html><head><meta charset="utf-8"><title>App</title></head><body><div id="app"></div><script>
document.documentElement.lang='ar';document.documentElement.dir='rtl';
document.getElementById('app').innerHTML='<h1>دروس الروبوتات للأطفال</h1><p>'+'تعلم البرمجة وبناء الروبوتات في مختبرنا بدبي. '.repeat(4)+'</p><button>Submit</button>';
</script></body></html>`);
  const plain = JSON.parse(run([file, '--format', 'json']).stdout);
  assert.equal(plain.facts.scope, 'ltr-only');
  const r = run([file, '--render', '--format', 'json']);
  const j = JSON.parse(r.stdout);
  assert.equal(j.facts.rendered, true, r.stderr);
  assert.equal(j.facts.scope, 'rtl');
  assert.ok(j.findings.some((f) => f.id === 'DH-C02'));
});

test('plugin files are valid and point at real paths', async () => {
  const plugin = JSON.parse(readFileSync(path.join(ROOT, '.claude-plugin', 'plugin.json'), 'utf8'));
  const market = JSON.parse(readFileSync(path.join(ROOT, '.claude-plugin', 'marketplace.json'), 'utf8'));
  const mcp = JSON.parse(readFileSync(path.join(ROOT, '.mcp.json'), 'utf8'));
  const pkg = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(plugin.version, pkg.version);
  const { VERSION } = await import('../src/index.js');
  assert.equal(VERSION, pkg.version);
  assert.equal(market.plugins[0].version, pkg.version);
  assert.ok(existsSync(path.join(ROOT, 'skills', 'dhad', 'SKILL.md')));
  assert.deepEqual(mcp.mcpServers.dhad.args, ['${CLAUDE_PLUGIN_ROOT}/bin/dhad.js', 'mcp']);
  const action = readFileSync(path.join(ROOT, 'action.yml'), 'utf8');
  assert.match(action, /bin\/dhad\.js/);
});

test('fix on a realistic page: one command takes it from D to A', () => {
  const file = path.join(tmp, 'landing.html');
  copyFileSync(FIX('fixable-ar.html'), file);
  const before = JSON.parse(run([file, '--format', 'json']).stdout).score;
  const w = run(['fix', file, '--write']);
  const after = JSON.parse(run([file, '--format', 'json']).stdout);
  assert.ok(before < 70, `${before}`);
  assert.ok(after.score >= 90, `${after.score}: ${after.findings.map((f) => f.id)}`);
  // What is left: DH-S01 (hreflang needs the real URLs) and DH-F02 (needs a CSS line too).
  assert.match(w.stderr, /findings 7 → 2/);
});
