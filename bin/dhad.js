#!/usr/bin/env node
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync, appendFileSync } from 'node:fs';
import path from 'node:path';
import { auditTarget, load, parseHtml, toLogical, VERSION, RULES, CATEGORIES, _fetchText } from '../src/index.js';
import { comparePair } from '../src/pair.js';
import { toText, toMarkdown, toSarif, toGithub, pairToText, pairToMarkdown, label } from '../src/report.js';
import { toHtml, pairToHtml, toSiteHtml, badgeSvg } from '../src/html.js';
import { fixHtml } from '../src/fix.js';
import { rulesDoc, ruleSection } from '../src/docs.js';
import { baseLang, isRtlLang } from '../src/text.js';
import { absUrl } from '../src/rules.js';


const HELP = `dhad ${VERSION}: Arabic and RTL checker for websites

Usage
  dhad <url|file|folder|-> [more targets]   audit pages
  dhad pair <english> <arabic>              compare the two language versions of a page
  dhad fix <file.html...> [--write|--check] apply the safe markup fixes (lang, dir, inputs, phone links)
  dhad logical <file.css...> [--write]      convert left/right CSS to logical properties
  dhad mcp                                  run as an MCP server (stdio) for Claude and other agents
  dhad rules                                list every rule
  dhad explain <DH-ID>                      what a rule checks and how to fix it
  dhad init                                 add a GitHub workflow and a config file

Audit options
  --format <text|json|md|sarif|github>  output format (default text)
  --report <file>         also write a report; format from the extension: .html .md .json .sarif
  --min-score <n>         exit 1 if any page scores below n
  --fail-on <level>       exit 1 on any finding at this level or worse: high, medium, low
  --ignore <ids>          skip rules, comma separated (DH-L01,DH-S05)
  --severity <ID=level>   change a rule's level (DH-L01=low); repeatable
  --pair                  also find the other language version through hreflang and compare
  --sitemap <url>         audit pages from a sitemap   --limit <n> (default 20)
  --match <regex>         with --sitemap, only URLs that match (for example /ar/)
  --render                run the page's JavaScript first (needs Playwright in the project)
  --baseline <file>       report only findings that are not in the baseline (writes it on first run)
  --update-baseline       rewrite the baseline with the current findings
  --badge <file.svg>      write a score badge
  --root <dir>            site root for "/css/x.css" links when auditing files
  --no-css                do not read linked stylesheets
  --no-alternates         do not fetch hreflang alternates
  --config <file>         config file (dhad.config.json is read automatically)
  --verbose               show every example
  --no-color, --version, --help

Fix and logical options
  --check                 list the changes; exit 1 if there are any
  --write                 apply them to the files
  --no-text               fix: leave digits and punctuation inside Arabic text alone

Exit codes: 0 passed, 1 a threshold failed or a page answered with an HTTP error,
2 usage or load error.
Docs: https://github.com/aijacob/dhad`;

function parseArgs(argv) {
  const o = { _: [], severity: {}, ignore: [] };
  const take = (i) => { if (i + 1 >= argv.length || argv[i + 1].startsWith('--')) throw new Error(`${argv[i]} needs a value`); return argv[i + 1]; };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const [flag, inline] = a.startsWith('--') && a.includes('=') ? [a.slice(0, a.indexOf('=')), a.slice(a.indexOf('=') + 1)] : [a, undefined];
    const val = () => { if (inline !== undefined) return inline; const v = take(i); i++; return v; };
    switch (flag) {
      case '--help': case '-h': o.help = true; break;
      case '--version': case '-v': o.version = true; break;
      case '--format': case '-f': o.format = val(); break;
      case '--report': case '-o': o.report = val(); break;
      case '--min-score': o.minScore = Number(val()); break;
      case '--fail-on': o.failOn = val(); break;
      case '--ignore': o.ignore.push(...val().split(/[\s,]+/).filter(Boolean)); break;
      case '--severity': {
        const [id, lv] = val().split('=');
        if (!/^DH-[A-Z]\d{2}$/i.test(id || '') || !['high', 'medium', 'low', 'info'].includes(String(lv).toLowerCase())) throw new Error('--severity takes ID=level, for example DH-L01=low (levels: high, medium, low, info)');
        o.severity[id.toUpperCase()] = lv.toLowerCase();
        break;
      }
      case '--pair': o.pair = true; break;
      case '--sitemap': o.sitemap = val(); break;
      case '--limit': o.limit = Number(val()); if (!Number.isInteger(o.limit) || o.limit < 1) throw new Error('--limit must be a whole number above 0'); break;
      case '--match': o.match = val(); break;
      case '--root': o.root = val(); break;
      case '--config': o.config = val(); break;
      case '--no-css': o.css = false; break;
      case '--no-alternates': o.alternates = false; break;
      case '--verbose': o.verbose = true; break;
      case '--no-color': o.color = false; break;
      case '--write': case '-w': o.write = true; break;
      case '--check': o.check = true; break;
      case '--render': o.render = true; break;
      case '--baseline': o.baseline = val(); break;
      case '--update-baseline': o.updateBaseline = true; break;
      case '--badge': o.badge = val(); break;
      case '--no-text': o.text = false; break;
      case '--debug': o.debug = true; break;
      default:
        if (a.startsWith('--')) throw new Error(`unknown option ${a}`);
        o._.push(a);
    }
  }
  return o;
}

async function loadConfig(o) {
  const file = o.config || (existsSync('dhad.config.json') ? 'dhad.config.json' : '');
  if (!file) return o;
  let cfg;
  try { cfg = JSON.parse(await readFile(file, 'utf8')); } catch (e) { throw new Error(`could not read ${file}: ${e.message}`, { cause: e }); }
  if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) throw new Error(`${file} must hold a JSON object`);
  const list = (k) => {
    if (cfg[k] === undefined) return [];
    if (!Array.isArray(cfg[k]) || cfg[k].some((x) => typeof x !== 'string')) throw new Error(`${file}: "${k}" must be a list of strings`);
    return cfg[k];
  };
  const sev = cfg.severity ?? {};
  if (typeof sev !== 'object' || Array.isArray(sev) || Object.values(sev).some((v) => !['high', 'medium', 'low', 'info'].includes(v))) {
    throw new Error(`${file}: "severity" maps rule ids to high, medium, low or info`);
  }
  if (cfg.failOn !== undefined && LEVEL[cfg.failOn] === undefined) throw new Error(`${file}: "failOn" must be high, medium or low`);
  if (cfg.minScore !== undefined && !Number.isFinite(cfg.minScore)) throw new Error(`${file}: "minScore" must be a number`);
  cfg.ignore = list('ignore');
  cfg.targets = list('targets');
  cfg.severity = Object.fromEntries(Object.entries(sev).map(([k, v]) => [k.toUpperCase(), v]));
  return {
    ...o,
    ignore: [...(cfg.ignore || []), ...o.ignore],
    severity: { ...(cfg.severity || {}), ...o.severity },
    minScore: o.minScore ?? cfg.minScore,
    failOn: o.failOn ?? cfg.failOn,
    root: o.root ?? cfg.root,
    _: o._.length ? o._ : (cfg.targets || []),
  };
}

async function sitemapUrls(url, limit = 20, match = '') {
  const re = match ? new RegExp(match) : null;
  const out = [];
  const queue = [url];
  const seen = new Set();
  while (queue.length && out.length < limit && seen.size < 10) {
    const u = queue.shift();
    if (seen.has(u)) continue;
    seen.add(u);
    const r = await _fetchText(u, { accept: 'application/xml,text/xml,*/*', origin: url, timeout: 20000 });
    if (r.status >= 400) throw new Error(`sitemap ${u} returned HTTP ${r.status}`);
    const locs = [...r.body.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map((m) => m[1].replace(/&amp;/g, '&'));
    if (/<sitemapindex/i.test(r.body)) {
      const subs = re ? [...locs.filter((l) => re.test(l)), ...locs.filter((l) => !re.test(l))] : locs;
      queue.push(...subs);
    } else {
      for (const l of locs) if ((!re || re.test(l)) && out.length < limit) out.push(l);
    }
  }
  return out;
}

const LEVEL = { high: 3, medium: 2, low: 1, info: 0 };

async function writeReport(file, reports, pair) {
  const ext = path.extname(file).toLowerCase();
  let body;
  if (pair) body = ext === '.html' ? pairToHtml(pair) : ext === '.md' ? pairToMarkdown(pair) : JSON.stringify(pair, null, 2);
  else if (ext === '.html') body = reports.length === 1 ? toHtml(reports[0]) : toSiteHtml(reports);
  else if (ext === '.md') body = reports.map(toMarkdown).join('\n\n---\n\n');
  else if (ext === '.sarif') body = toSarif(reports);
  else if (ext === '.json') body = JSON.stringify(reports.length === 1 ? reports[0] : reports, null, 2);
  else throw new Error(`--report: unknown extension "${ext}" (use .html, .md, .json or .sarif)`);
  if (path.dirname(file) !== '.') await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, body);
  return file;
}

function counterpart(doc, loaded) {
  const pageLang = baseLang(doc.html.lang);
  const want = isRtlLang(pageLang) ? (l) => !isRtlLang(l) && l !== 'x-default' : (l) => isRtlLang(l);
  const alt = doc.alternates.find((a) => want(baseLang(a.hreflang)) && /^https?:/i.test(absUrl(a.href, loaded.url)));
  return alt ? absUrl(alt.href, loaded.url) : '';
}

async function cmdAudit(o) {
  let targets = o._;
  if (o.sitemap) {
    const urls = await sitemapUrls(o.sitemap, o.limit || 20, o.match);
    if (!urls.length) throw new Error(`no page URLs found in ${o.sitemap}${o.match ? ` matching ${o.match}` : ''} (gzipped sitemaps are not read)`);
    targets = [...targets, ...urls];
  }
  if (o.pair && targets.length > 1) process.stderr.write('dhad: --pair works with one page at a time; skipped.\n');
  if (!targets.length) { process.stderr.write(`${HELP}\n`); return 2; }
  if (o.format && !['text', 'json', 'md', 'sarif', 'github'].includes(o.format)) throw new Error(`--format must be text, json, md, sarif or github`);
  if (o.failOn && LEVEL[o.failOn] === undefined) throw new Error('--fail-on must be high, medium or low');
  if (o.minScore !== undefined && !Number.isFinite(o.minScore)) throw new Error('--min-score must be a number');
  const reports = [];
  let failed = false;
  let loadError = false;
  let pairResult = null;
  for (const t of targets) {
    try {
      const { report, doc, loaded } = await auditTarget(t, o);
      reports.push(report);
      // A page that answers 404 or 500 is not checked; say so and fail the run.
      if (report.error) { loadError = true; process.stderr.write(`dhad: ${t}: page returned ${report.error}\n`); }
      if (o.pair && targets.length === 1) {
        const other = counterpart(doc, loaded);
        if (!other) {
          process.stderr.write('dhad: --pair found no hreflang link to the other language version.\n');
        } else {
          const l2 = await load(other, { ...o, origin: loaded.url });
          const d2 = parseHtml(l2.html);
          pairResult = comparePair(doc, d2, { urlA: loaded.url, urlB: l2.url, labelA: loaded.url, labelB: l2.url });
        }
      }
    } catch (e) {
      loadError = true;
      process.stderr.write(`dhad: ${t}: ${e.message}\n`);
      if (o.debug) throw e;
    }
  }
  let baselineNote = '';
  if (o.baseline && reports.length) {
    if (!existsSync(o.baseline) || o.updateBaseline) {
      const keys = [...new Set(reports.flatMap(fingerprints))].sort();
      await writeFile(o.baseline, `${JSON.stringify({ tool: 'dhad', version: VERSION, created: new Date().toISOString(), findings: keys }, null, 2)}\n`);
      const total = reports.reduce((n, r) => n + r.findings.length, 0);
      baselineNote = `dhad: baseline ${o.baseline} written with ${total} finding${total === 1 ? '' : 's'}; later runs report only new ones.\n`;
      for (const r of reports) { r.baseline = { known: r.findings.length, written: true }; r.findings = []; recount(r); }
    } else {
      let known;
      try { known = new Set(JSON.parse(await readFile(o.baseline, 'utf8')).findings); } catch (e) { throw new Error(`could not read baseline ${o.baseline}: ${e.message}`, { cause: e }); }
      for (const r of reports) applyBaseline(r, known);
    }
  }
  for (const r of reports) {
    // With a baseline, the score stays the page's real score; fail-on looks only at new findings.
    if (o.minScore !== undefined && r.score < o.minScore) failed = true;
    if (o.failOn && r.findings.some((f) => LEVEL[f.severity] >= LEVEL[o.failOn])) failed = true;
  }
  if (pairResult && o.failOn && pairResult.findings.some((f) => LEVEL[f.severity] >= LEVEL[o.failOn])) failed = true;

  const fmt = o.format || 'text';
  if (reports.length) {
    if (fmt === 'json') process.stdout.write(`${JSON.stringify(pairResult ? { reports, pair: pairResult } : reports.length === 1 ? reports[0] : reports, null, 2)}\n`);
    else if (fmt === 'md') process.stdout.write(`${reports.map(toMarkdown).join('\n\n---\n\n')}${pairResult ? `\n\n${pairToMarkdown(pairResult)}` : ''}\n`);
    else if (fmt === 'sarif') process.stdout.write(`${toSarif(reports)}\n`);
    else if (fmt === 'github') process.stdout.write(`${reports.map(toGithub).filter(Boolean).join('\n')}\n`);
    else {
      for (const r of reports) process.stdout.write(`${toText(r, { color: o.color, verbose: o.verbose })}\n`);
      if (pairResult) process.stdout.write(`${pairToText(pairResult, { color: o.color })}\n`);
      if (reports.length > 1) {
        const width = Math.min(70, Math.max(...reports.map((r) => label(r).length)));
        process.stdout.write(`\n${reports.length} pages\n`);
        for (const r of [...reports].sort((a, b) => a.score - b.score)) {
          const name = label(r);
          process.stdout.write(`  ${String(r.score).padStart(3)} ${r.grade}  ${(name.length > width ? `…${name.slice(-(width - 1))}` : name).padEnd(width)}  ${r.summary.high} high · ${r.summary.medium} medium · ${r.summary.low} low${r.error ? `  (${r.error})` : ''}\n`);
        }
      }
    }
  }
  if (process.env.GITHUB_ACTIONS === 'true' && fmt === 'text' && process.env.DHAD_ANNOTATE !== '0') {
    const ann = reports.map(toGithub).filter(Boolean).join('\n');
    if (ann) process.stdout.write(`${ann}\n`);
  }
  if (process.env.GITHUB_OUTPUT && reports.length) {
    const worst = reports.reduce((w, r) => (r.score < w.score ? r : w));
    try { appendFileSync(process.env.GITHUB_OUTPUT, `score=${worst.score}\ngrade=${worst.grade}\n`); } catch { /* outputs are optional */ }
  }
  if (process.env.GITHUB_STEP_SUMMARY && reports.length) {
    try { appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${reports.map(toMarkdown).join('\n\n')}${pairResult ? `\n\n${pairToMarkdown(pairResult)}` : ''}\n`); } catch { /* summary is optional */ }
  }
  if (baselineNote) process.stderr.write(baselineNote);
  if (o.badge && reports.length) {
    const worst = reports.reduce((w, r) => (r.score < w.score ? r : w));
    if (path.dirname(o.badge) !== '.') await mkdir(path.dirname(o.badge), { recursive: true });
    await writeFile(o.badge, badgeSvg(worst.score, worst.grade));
    process.stderr.write(`dhad: badge written to ${o.badge}\n`);
  }
  if (o.report && reports.length) {
    const f = await writeReport(o.report, reports, null);
    process.stderr.write(`dhad: report written to ${f}\n`);
    if (pairResult) {
      const pf = o.report.replace(/(\.\w+)$/, '-pair$1');
      await writeReport(pf, reports, pairResult);
      process.stderr.write(`dhad: pair report written to ${pf}\n`);
    }
  }
  if (loadError && !reports.length) return 2;
  return failed || loadError ? 1 : 0;
}

async function cmdPair(o) {
  const [a, b] = o._;
  if (!a || !b) throw new Error('usage: dhad pair <english> <arabic>');
  const [la, lb] = await Promise.all([load(a, o), load(b, o)]);
  const p = comparePair(parseHtml(la.html), parseHtml(lb.html), { urlA: la.url, urlB: lb.url, labelA: la.url || a, labelB: lb.url || b });
  const fmt = o.format || 'text';
  if (fmt === 'json') process.stdout.write(`${JSON.stringify(p, null, 2)}\n`);
  else if (fmt === 'md') process.stdout.write(`${pairToMarkdown(p)}\n`);
  else process.stdout.write(`${pairToText(p, { color: o.color })}\n`);
  if (o.report) {
    await writeReport(o.report, [], p);
    process.stderr.write(`dhad: report written to ${o.report}\n`);
  }
  const failed = (o.minScore !== undefined && p.score < o.minScore) || (o.failOn && p.findings.some((f) => LEVEL[f.severity] >= LEVEL[o.failOn]));
  return failed ? 1 : 0;
}

async function cmdFix(o) {
  if (!o._.length) throw new Error('usage: dhad fix <file.html...> [--write | --check] [--no-text]');
  let total = 0;
  for (const file of o._) {
    if (/^https?:/i.test(file)) throw new Error('dhad fix works on files; download the page first');
    if (file === '-' && o.write) throw new Error('--write needs a file; with - the fixed HTML goes to stdout');
    const loaded = await load(file, {});
    const { html, changes, skipped } = fixHtml(loaded.html, { text: o.text !== false });
    total += changes.length;
    if (o.write || o.check) {
      const w = Math.max(0, ...changes.map((c) => `${file}:${c.line}`.length));
      for (const c of changes) process.stdout.write(`${`${file}:${c.line}`.padEnd(w)}  ${c.rule}  ${c.what}\n`);
      for (const k of skipped) process.stderr.write(`${file}  not changed  ${k.rule}: ${k.why}\n`);
    }
    if (o.write) {
      if (changes.length) {
        const before = (await auditTarget(file, { ...o, alternates: false })).report;
        await writeFile(loaded.file, html);
        const after = (await auditTarget(file, { ...o, alternates: false })).report;
        const n = (r) => r.findings.length;
        process.stderr.write(`${file}: ${changes.length} fix${changes.length === 1 ? '' : 'es'} applied, score ${before.score} → ${after.score}, findings ${n(before)} → ${n(after)}\n`);
      } else {
        process.stderr.write(`${file}: nothing to fix automatically\n`);
      }
    } else if (!o.check) {
      process.stdout.write(html);
    }
  }
  if (o.check) {
    process.stderr.write(`${total} fix${total === 1 ? '' : 'es'} available\n`);
    return total ? 1 : 0;
  }
  return 0;
}

// Stable keys for baselines: page, rule, and the example text (line numbers move).
function fingerprints(r) {
  const page = r.url || r.target;
  return r.findings.flatMap((f) => (f.examples.length ? f.examples.map((e) => `${page}|${f.id}|${e.text}`) : [`${page}|${f.id}|`]));
}

function applyBaseline(r, known) {
  const page = r.url || r.target;
  let hidden = 0;
  r.findings = r.findings.filter((f) => {
    if (!f.examples.length) {
      const old = known.has(`${page}|${f.id}|`);
      if (old) hidden++;
      return !old;
    }
    const fresh = f.examples.filter((e) => !known.has(`${page}|${f.id}|${e.text}`));
    if (!fresh.length) { hidden++; return false; }
    if (fresh.length < f.examples.length) { f.count = fresh.length; f.examples = fresh; }
    return true;
  });
  r.baseline = { known: hidden };
  recount(r);
}

// After a baseline: counts and categories describe the new findings only. The
// score stays the page's real score.
function recount(r) {
  const n = (sev) => r.findings.filter((f) => f.severity === sev).length;
  r.summary = { ...r.summary, high: n('high'), medium: n('medium'), low: n('low'), info: n('info') };
  for (const [key, cat] of Object.entries(r.categories)) {
    const fs = r.findings.filter((f) => f.category === key);
    cat.issues = fs.length;
    cat.pointsLost = fs.reduce((sum, f) => sum + f.points, 0);
  }
}

async function cmdLogical(o) {
  if (!o._.length) throw new Error('usage: dhad logical <file.css...> [--write | --check]');
  let total = 0;
  for (const file of o._) {
    const src = await readFile(file, 'utf8');
    const { css, changes, skipped } = toLogical(src, { file });
    total += changes.length;
    if (o.write) {
      if (changes.length) await writeFile(file, css);
      process.stderr.write(`${file}: ${changes.length} declaration${changes.length === 1 ? '' : 's'} converted${skipped.length ? `, ${skipped.length} left for you` : ''}\n`);
    } else if (o.check) {
      for (const c of changes) process.stdout.write(`${file}:${c.line}  ${c.from}  →  ${c.to}\n`);
    } else if (o._.length === 1) {
      process.stdout.write(css);
    } else {
      process.stdout.write(`/* ${file} */\n${css}\n`);
    }
    for (const s of skipped) process.stderr.write(`${file}:${s.line}  kept  ${s.selector} { ${s.decl} }  (${s.why})\n`);
  }
  if (o.check) {
    process.stderr.write(`${total} physical declaration${total === 1 ? '' : 's'} to convert\n`);
    return total ? 1 : 0;
  }
  return 0;
}

async function cmdRules() {
  let last = '';
  for (const r of RULES) {
    if (r.cat !== last) { process.stdout.write(`\n${CATEGORIES[r.cat]}\n`); last = r.cat; }
    process.stdout.write(`  ${r.id}  ${r.sev.padEnd(6)}  ${r.title}${r.network ? '  (URL only)' : ''}\n`);
  }
  process.stdout.write('\nPair checks (dhad pair): DH-P01 to DH-P10\n');
  return 0;
}

async function cmdExplain(o) {
  let id = (o._[0] || '').toUpperCase();
  if (/^[A-Z]\d{2}$/.test(id)) id = `DH-${id}`;
  if (!/^DH-[A-Z]\d{2}$/.test(id)) throw new Error('usage: dhad explain DH-L01');
  const section = ruleSection(await readFile(rulesDoc(), 'utf8'), id);
  if (!section) throw new Error(`no rule ${id}`);
  process.stdout.write(`${section}\n`);
  return 0;
}

async function cmdInit() {
  const wf = '.github/workflows/dhad.yml';
  const made = [];
  if (!existsSync(wf)) {
    await mkdir(path.dirname(wf), { recursive: true });
    await writeFile(wf, `name: dhad

on:
  pull_request:
  push:
    branches: [main]

jobs:
  arabic-check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      # Point targets at your built Arabic pages or live URLs.
      - uses: aijacob/dhad@v${VERSION}
        with:
          targets: |
            dist/ar/index.html
          fail-on: high
          report: dhad-report.html
      - uses: actions/upload-artifact@v7
        if: always()
        with:
          name: dhad-report
          path: dhad-report.html
`);
    made.push(wf);
  }
  if (!existsSync('dhad.config.json')) {
    await writeFile('dhad.config.json', `${JSON.stringify({ ignore: [], severity: {}, failOn: 'high' }, null, 2)}\n`);
    made.push('dhad.config.json');
  }
  process.stdout.write(made.length ? `Created ${made.join(' and ')}.\n` : 'Nothing to do: both files already exist.\n');
  return 0;
}

async function main() {
  let o;
  try { o = parseArgs(process.argv.slice(2)); } catch (e) { process.stderr.write(`dhad: ${e.message}\n`); return 2; }
  if (o.version) { process.stdout.write(`${VERSION}\n`); return 0; }
  if (o.help) { process.stdout.write(`${HELP}\n`); return 0; }
  const cmd = o._[0];
  try {
    if (cmd === 'pair') { o._.shift(); return await cmdPair(o); }
    if (cmd === 'logical') { o._.shift(); return await cmdLogical(o); }
    if (cmd === 'fix') { o._.shift(); return await cmdFix(o); }
    if (cmd === 'mcp') { const { serve } = await import('../src/mcp.js'); await serve(); return 0; }
    if (cmd === 'rules') return await cmdRules();
    if (cmd === 'explain') { o._.shift(); return await cmdExplain(o); }
    if (cmd === 'init') return await cmdInit();
    o = await loadConfig(o);
    return await cmdAudit(o);
  } catch (e) {
    process.stderr.write(`dhad: ${e.message}\n`);
    if (o.debug) process.stderr.write(`${e.stack}\n`);
    return 2;
  }
}

// "dhad rules | head" closes the pipe early: stop quietly instead of throwing EPIPE.
process.stdout.on('error', (e) => { if (e.code === 'EPIPE') process.exit(process.exitCode ?? 0); else throw e; });

main().then((code) => { process.exitCode = code; });
