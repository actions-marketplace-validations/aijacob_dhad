import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync, copyFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BIN = path.join(ROOT, 'bin', 'dhad.js');
const FIX = (f) => path.join(ROOT, 'test', 'fixtures', f);
let tmp;
const run = (args, opts = {}) => spawnSync(process.execPath, [BIN, ...args], { encoding: 'utf8', cwd: opts.cwd || ROOT, env: { ...process.env, NO_COLOR: '1', GITHUB_ACTIONS: '', GITHUB_STEP_SUMMARY: '', GITHUB_OUTPUT: '', ...opts.env } });

before(() => { tmp = mkdtempSync(path.join(tmpdir(), 'dhad-')); });
after(() => rmSync(tmp, { recursive: true, force: true }));

test('--version and --help', () => {
  assert.match(run(['--version']).stdout, /^\d+\.\d+\.\d+\n$/);
  const h = run(['--help']);
  assert.equal(h.status, 0);
  assert.match(h.stdout, /dhad pair <english> <arabic>/);
});

test('text output and exit codes', () => {
  const r = run([FIX('broken-ar.html')]);
  assert.equal(r.status, 0, 'no threshold set: exit 0');
  assert.match(r.stdout, /Score 0\/100 F/);
  assert.equal(run([FIX('broken-ar.html'), '--fail-on', 'high']).status, 1);
  assert.equal(run([FIX('good-ar.html'), '--fail-on', 'low', '--min-score', '100']).status, 0);
  assert.equal(run([FIX('broken-ar.html'), '--min-score', '50']).status, 1);
});

test('usage and load errors exit 2', () => {
  assert.equal(run(['--nope']).status, 2);
  assert.equal(run(['does-not-exist.html']).status, 2);
  assert.equal(run([FIX('good-ar.html'), '--format', 'xml']).status, 2);
  assert.equal(run([FIX('good-ar.html'), '--fail-on', 'critical']).status, 2);
  assert.equal(run([FIX('good-ar.html'), '--min-score']).status, 2);
  assert.equal(run([]).status, 2);
});

test('json, md, sarif and github formats', () => {
  const j = JSON.parse(run([FIX('broken-ar.html'), '--format', 'json']).stdout);
  assert.equal(j.tool, 'dhad');
  assert.ok(j.findings.length > 10);
  const two = JSON.parse(run([FIX('broken-ar.html'), FIX('good-ar.html'), '--format', 'json']).stdout);
  assert.equal(two.length, 2);
  assert.match(run([FIX('broken-ar.html'), '--format', 'md']).stdout, /^## dhad: \d+\/100/m);
  const s = JSON.parse(run([FIX('broken-ar.html'), '--format', 'sarif']).stdout);
  assert.equal(s.version, '2.1.0');
  assert.ok(s.runs[0].results.length > 10);
  assert.ok(s.runs[0].results.some((x) => x.locations[0].physicalLocation?.region?.startLine > 0));
  const g = run([FIX('broken-ar.html'), '--format', 'github']).stdout;
  assert.match(g, /^::error file=.*broken-ar\.html,line=\d+,title=DH-/m);
});

test('reports: html, md, json, sarif files', () => {
  for (const ext of ['html', 'md', 'json', 'sarif']) {
    const f = path.join(tmp, `out/report.${ext}`);
    const r = run([FIX('broken-ar.html'), '--report', f]);
    assert.equal(r.status, 0, r.stderr);
    assert.ok(existsSync(f));
  }
  const html = readFileSync(path.join(tmp, 'out/report.html'), 'utf8');
  assert.match(html, /<bdi>/);
  assert.match(html, /DH-C01/);
  assert.ok(!/<script/i.test(html), 'report has no scripts');
  assert.equal(run([FIX('good-ar.html'), '--report', path.join(tmp, 'x.pdf')]).status, 2);
});

test('the HTML report escapes page content', () => {
  const evil = path.join(tmp, 'evil.html');
  writeFileSync(evil, '<html lang="ar" dir="rtl"><body><p>نص عربي هنا للاختبار</p><button>Submit<img src=x onerror=alert(1)></button><p>"><script>alert(1)</script>هذا النص هو مثال لنص</p></body></html>');
  const out = path.join(tmp, 'evil-report.html');
  run([evil, '--report', out]);
  const html = readFileSync(out, 'utf8');
  assert.ok(!/<script>alert/.test(html));
  assert.ok(!/<img src=x/.test(html));
});

test('pair command', () => {
  const r = run(['pair', FIX('drift-en.html'), FIX('good-ar.html')]);
  assert.equal(r.status, 0);
  assert.match(r.stdout, /Numbers differ/);
  assert.match(r.stdout, /Contact details differ/);
  const j = JSON.parse(run(['pair', FIX('good-ar.html'), FIX('good-en.html'), '--format', 'json']).stdout);
  assert.equal(j.score, 100, JSON.stringify(j.findings));
  assert.equal(j.arabic.lang, 'ar', 'the more Arabic page is put on the Arabic side whatever the order');
  assert.equal(run(['pair', FIX('drift-en.html'), FIX('good-ar.html'), '--fail-on', 'high']).status, 1);
  const out = path.join(tmp, 'pair.html');
  run(['pair', FIX('drift-en.html'), FIX('good-ar.html'), '--report', out]);
  assert.match(readFileSync(out, 'utf8'), /Side by side/);
  assert.equal(run(['pair', FIX('good-ar.html')]).status, 2);
});

test('logical: stdout, --check, --write', () => {
  const css = path.join(tmp, 'site.css');
  copyFileSync(FIX('css/site.css'), css);
  const out = run(['logical', css]).stdout;
  assert.match(out, /padding-inline-start: 24px/);
  assert.match(out, /\.modal \{ position: fixed; left: 50%/);
  const check = run(['logical', css, '--check']);
  assert.equal(check.status, 1);
  assert.match(check.stdout, /site\.css:2 {2}padding-left: 24px {2}→ {2}padding-inline-start: 24px/);
  assert.equal(run(['logical', css, '--write']).status, 0);
  assert.equal(run(['logical', css, '--check']).status, 0, 'nothing left after --write');
  assert.ok(readFileSync(css, 'utf8').includes('inset-inline-end: auto'));
});

test('logical leaves direction-scoped rules alone', () => {
  const css = path.join(tmp, 'scoped.css');
  writeFileSync(css, '.a{margin-left:4px}\n[dir="rtl"] .a{margin-left:0;margin-right:4px}\nhtml[dir=rtl] .b{float:right}\n.rtl .c{left:0}\n');
  const out = run(['logical', css]).stdout;
  assert.equal(out, '.a{margin-inline-start:4px}\n[dir="rtl"] .a{margin-left:0;margin-right:4px}\nhtml[dir=rtl] .b{float:right}\n.rtl .c{left:0}\n');
});

test('rules and explain', () => {
  const r = run(['rules']).stdout;
  assert.match(r, /DH-D01/);
  assert.match(r, /DH-S08 .*URL only/);
  const e = run(['explain', 'dh-s02']);
  assert.equal(e.status, 0, e.stderr);
  assert.match(e.stdout, /### DH-S02/);
  assert.equal(run(['explain', 'DH-Z99']).status, 2);
});

test('every rule is documented in references/rules.md', () => {
  const doc = readFileSync(path.join(ROOT, 'skills', 'dhad', 'references', 'rules.md'), 'utf8');
  const listed = run(['rules']).stdout.match(/DH-[A-Z]\d{2}/g);
  for (const id of new Set([...listed, ...Array.from({ length: 10 }, (_, i) => `DH-P${String(i + 1).padStart(2, '0')}`)])) {
    assert.match(doc, new RegExp(`^### ${id}\\b`, 'm'), `${id} missing from rules.md`);
  }
});

test('config file is read', () => {
  const dir = path.join(tmp, 'cfg');
  mkdirSync(dir, { recursive: true });
  copyFileSync(FIX('broken-ar.html'), path.join(dir, 'index.html'));
  writeFileSync(path.join(dir, 'dhad.config.json'), JSON.stringify({ ignore: ['DH-C01'], failOn: 'high', targets: ['index.html'] }));
  const r = run(['--format', 'json'], { cwd: dir });
  assert.equal(r.status, 1, 'failOn from config');
  assert.ok(!JSON.parse(r.stdout).findings.some((f) => f.id === 'DH-C01'));
});

test('init writes a workflow and a config', () => {
  const dir = path.join(tmp, 'init');
  mkdirSync(dir, { recursive: true });
  run(['init'], { cwd: dir });
  assert.match(readFileSync(path.join(dir, '.github/workflows/dhad.yml'), 'utf8'), /uses: aijacob\/dhad@v\d/);
  assert.ok(existsSync(path.join(dir, 'dhad.config.json')));
  assert.match(run(['init'], { cwd: dir }).stdout, /Nothing to do/);
});

test('a folder target audits its index.html, stdin works', () => {
  const dir = path.join(tmp, 'site');
  mkdirSync(dir, { recursive: true });
  copyFileSync(FIX('good-ar.html'), path.join(dir, 'index.html'));
  assert.match(run([dir]).stdout, /100\/100/);
  const r = spawnSync(process.execPath, [BIN, '-', '--format', 'json'], { input: readFileSync(FIX('broken-ar.html')), encoding: 'utf8' });
  assert.ok(JSON.parse(r.stdout).findings.length > 5);
});

test('linked CSS outside the site folder is not read', () => {
  const dir = path.join(tmp, 'escape');
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(tmp, 'secret.css'), '.x{margin-left:1px}');
  writeFileSync(path.join(dir, 'index.html'), '<html lang="ar" dir="rtl"><head><link rel="stylesheet" href="../secret.css"></head><body><p>نص عربي للاختبار هنا</p></body></html>');
  const j = JSON.parse(run([path.join(dir, 'index.html'), '--format', 'json'], { cwd: dir }).stdout);
  assert.match(j.facts.stylesheets[0].skipped, /outside/);
});

test('GitHub Actions: annotations, job summary and outputs', () => {
  const summary = path.join(tmp, 'summary.md');
  const output = path.join(tmp, 'output.txt');
  writeFileSync(summary, '');
  writeFileSync(output, '');
  const r = run([FIX('broken-ar.html'), FIX('good-ar.html')], { env: { GITHUB_ACTIONS: 'true', GITHUB_STEP_SUMMARY: summary, GITHUB_OUTPUT: output } });
  assert.match(r.stdout, /^::(error|warning) /m);
  assert.match(readFileSync(summary, 'utf8'), /## dhad: \d+\/100/);
  assert.match(readFileSync(output, 'utf8'), /^score=0\ngrade=F$/m, 'lowest score wins');
});
