import { RULES } from './rules.js';
import { VERSION } from './index.js';
import { label, attrs } from './report.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const TITLES = Object.fromEntries(RULES.map((r) => [r.id, r.title]));

export const MARK = `<svg viewBox="0 0 128 128" aria-hidden="true"><rect x="0" y="0" width="128" height="128" rx="30.72" fill="#1c1b18"/><g transform="translate(19.26 77.39) scale(0.06953 -0.06953)"><path d="M337 -240Q190 -240 113.0 -170.0Q36 -100 36 27Q36 72 48.5 127.0Q61 182 83 235L169 209Q150 167 138.0 123.5Q126 80 126 47Q126 -22 172.5 -60.5Q219 -99 300 -99H374Q466 -99 508.5 -59.0Q551 -19 551 66Q551 84 547.0 117.0Q543 150 531 205L521 255L617 274L627 224Q632 198 636.0 175.0Q640 152 642 131H644L697 221Q734 283 771.0 326.0Q808 369 848.0 396.0Q888 423 931.5 435.0Q975 447 1024 447Q1136 447 1193.5 386.0Q1251 325 1251 216Q1251 103 1189.0 51.5Q1127 0 997 0H642Q628 -123 553.5 -181.5Q479 -240 337 -240Z" fill="#f6f2ea"/><path d="M997 131Q1085 131 1122.0 149.5Q1159 168 1159 219Q1159 268 1130.5 292.0Q1102 316 1039 316H1009Q965 316 932.0 311.5Q899 307 871.5 294.5Q844 282 821.0 259.5Q798 237 775 202L732 137L735 131Z" fill="#f6f2ea"/><path d="M985 539Q961 539 945.5 553.5Q930 568 930 600Q930 633 945.5 647.5Q961 662 985 662H1002Q1026 662 1041.5 647.5Q1057 633 1057 600Q1057 568 1041.5 553.5Q1026 539 1002 539Z" fill="#d6a548"/></g></svg>`;

const CSS = `
:root{--paper:#f6f2ea;--card:#fffdf8;--ink:#1c1b18;--soft:#5e5a52;--line:#e4ddcf;--accent:#0e5a4a;--high:#b3412a;--med:#a8700f;--low:#6b675f;--ok:#2f7a4b;--tint:#efe8da}
@media (prefers-color-scheme:dark){:root:not([data-theme=light]) header svg{border-radius:10px;box-shadow:0 0 0 1px #3a372f}:root:not([data-theme=light]){--paper:#15140f;--card:#1d1c17;--ink:#efe9dc;--soft:#a8a296;--line:#34312a;--accent:#5fbfa4;--high:#e0775f;--med:#e1a94a;--low:#a19c91;--ok:#6cc08e;--tint:#24221c}}
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--paper);color:var(--ink);font:15px/1.6 Inter,"IBM Plex Sans Arabic",system-ui,-apple-system,"Segoe UI",Tahoma,sans-serif}
.wrap{max-width:920px;margin:0 auto;padding:40px 20px 80px}
header{display:flex;align-items:center;gap:14px;margin-bottom:36px}
header svg{width:40px;height:40px;flex:none}
.brand{font-weight:700;font-size:20px;letter-spacing:-.01em}
.brand small{display:block;font-weight:400;font-size:13px;color:var(--soft);letter-spacing:0;word-break:break-all}
.hero{display:grid;grid-template-columns:auto 1fr;gap:28px;align-items:center;padding:28px;background:var(--card);border:1px solid var(--line);border-radius:18px}
.score{font-size:76px;font-weight:700;line-height:.9;letter-spacing:-.04em}
.score span{font-size:22px;color:var(--soft);font-weight:500;letter-spacing:0}
.grade{display:inline-block;margin-top:10px;font-weight:700;font-size:13px;padding:3px 10px;border-radius:99px;background:var(--tint)}
.counts{display:flex;flex-wrap:wrap;gap:8px 18px;margin:0 0 10px;font-size:14px}
.counts b{font-size:18px;margin-inline-end:4px}
.h{color:var(--high)}.m{color:var(--med)}.l{color:var(--low)}.ok{color:var(--ok)}
.facts{color:var(--soft);font-size:13px;margin:0}
.cats{margin:28px 0 8px;display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:10px}
.cat{display:flex;justify-content:space-between;gap:10px;padding:12px 14px;border:1px solid var(--line);border-radius:12px;background:var(--card);font-size:14px}
.cat em{font-style:normal;color:var(--soft)}
h2{font-size:13px;text-transform:none;color:var(--soft);font-weight:600;margin:40px 0 12px}
.f{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:18px 20px;margin-bottom:12px}
.f header{margin:0 0 6px;gap:10px;flex-wrap:wrap}
.pill{font-size:11px;font-weight:700;padding:2px 8px;border-radius:6px;color:var(--card)}
.pill.high{background:var(--high)}.pill.medium{background:var(--med)}.pill.low{background:var(--low)}.pill.info{background:var(--soft)}
.id{font:12px/1 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;color:var(--soft)}
.t{font-weight:650;font-size:16px}
.n{color:var(--soft);font-size:13px}
.f p{margin:4px 0 10px;color:var(--ink);overflow-wrap:anywhere}.facts{overflow-wrap:anywhere}
.ex{list-style:none;margin:0 0 10px;padding:0;font-size:13.5px}
.ex li{padding:7px 10px;border-radius:8px;background:var(--tint);margin-bottom:5px;overflow-wrap:anywhere}
.ex code{font:12px ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;color:var(--soft);margin-inline-end:8px}
.ex i{font-style:normal;color:var(--soft)}
.fix{font-size:14px;border-inline-start:3px solid var(--accent);padding-block:2px;padding-inline:12px 0;margin:0}
.fix b{color:var(--accent)}
details{margin-top:28px;color:var(--soft);font-size:14px}
details ul{columns:2;padding-inline-start:18px}
footer{margin-top:48px;color:var(--soft);font-size:13px}
footer a{color:inherit}
table{border-collapse:collapse;width:100%;background:var(--card);border:1px solid var(--line);border-radius:12px;overflow:hidden;font-size:14px}
td,th{padding:9px 14px;border-bottom:1px solid var(--line);text-align:start}th{color:var(--soft);font-weight:600}
td.d{color:var(--med);font-weight:600}
td a{color:var(--ink);text-decoration-color:var(--line);text-underline-offset:3px;overflow-wrap:anywhere}td a:hover{text-decoration-color:var(--ink)}
.tw{overflow-x:auto;border-radius:12px;-webkit-overflow-scrolling:touch}
section>h2{color:var(--ink);font-size:15px;overflow-wrap:anywhere}
@media (max-width:620px){td,th{padding:8px 9px}.hero{grid-template-columns:1fr;gap:14px;padding:22px}.score{font-size:60px}details ul{columns:1}}
@media print{body{background:#fff}.f,.hero,.cat{break-inside:avoid}}
`;

const page = (title, body) => `<!doctype html>
<html lang="en" dir="ltr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="generator" content="dhad ${VERSION}">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;600;700&family=Inter:wght@400;500;600;700&display=swap">
<style>${CSS}</style>
</head>
<body><div class="wrap">${body}
<footer>Generated by <a href="https://github.com/aijacob/dhad">dhad</a> v${VERSION} · ${new Date().toISOString().slice(0, 10)}</footer>
</div></body></html>
`;

const example = (e) => `<li>${e.line || e.file ? `<code>${esc([e.file && e.file !== '<style>' ? e.file : '', e.line ? `L${e.line}` : ''].filter(Boolean).join(':'))}</code>` : ''}<bdi>${esc(e.text)}</bdi>${e.fix ? ` <i>→ ${esc(e.fix)}</i>` : ''}</li>`;

export function toHtml(r) {
  const scope = { rtl: 'Arabic page', bilingual: 'Bilingual page', ltr: 'Left-to-right page', 'ltr-only': 'No Arabic content found' }[r.facts.scope];
  const facts = [scope, attrs(r.facts), `${r.facts.arabicShare}% Arabic script`];
  const own = r.facts.stylesheets.filter((s) => s.skipped !== 'library');
  if (own.length) facts.push(`${own.filter((s) => s.read).length} of ${own.length} stylesheets read`);
  if (r.facts.network) facts.push(`${r.facts.network.alternates.filter((a) => !a.skipped).length} alternate pages fetched`);
  const cats = Object.values(r.categories).map((c) => `<div class="cat"><span>${esc(c.label)}</span><em>${c.issues ? `${c.issues} issue${c.issues > 1 ? 's' : ''}` : '<span class="ok">clear</span>'}</em></div>`).join('');
  const findings = r.findings.map((f) => `
<article class="f" id="${f.id.toLowerCase()}">
  <header><span class="pill ${f.severity}">${f.severity.toUpperCase()}</span><span class="id">${f.id}</span><span class="t">${esc(f.title)}</span>${f.count > 1 ? `<span class="n">×${f.count}</span>` : ''}</header>
  <p>${esc(f.detail)}</p>
  ${f.examples.length ? `<ul class="ex">${f.examples.slice(0, 8).map(example).join('')}</ul>` : ''}
  ${f.fix ? `<p class="fix"><b>Fix</b> ${esc(f.fix)}</p>` : ''}
</article>`).join('');
  const body = `
<header>${MARK}<div class="brand">dhad report<small>${esc(label(r))}</small></div></header>
<section class="hero">
  <div><div class="score">${r.score}<span>/100</span></div><span class="grade">Grade ${r.grade}</span></div>
  <div>
    <p class="counts"><span class="h"><b>${r.summary.high}</b>high</span><span class="m"><b>${r.summary.medium}</b>medium</span><span class="l"><b>${r.summary.low}</b>low</span><span class="ok"><b>${r.summary.passed}</b>passed</span></p>
    <p class="facts">${facts.map(esc).join(' · ')}</p>
    ${r.error ? `<p class="facts h">The page returned ${esc(r.error)}.</p>` : ''}
    ${r.baseline ? `<p class="facts">${r.baseline.written ? `Baseline written: ${r.baseline.known} findings recorded.` : `${r.baseline.known} known findings are in the baseline and not shown.`}</p>` : ''}
  </div>
</section>
<div class="cats">${cats}</div>
${r.findings.length ? `<h2>${r.findings.length} ${r.baseline ? 'new ' : ''}issue${r.findings.length > 1 ? 's' : ''}, most serious first</h2>${findings}` : `<h2>${r.baseline ? 'No new issues' : 'No issues found'}</h2>`}
<details><summary>${r.passed.length} checks passed</summary><ul>${r.passed.map((id) => `<li><span class="id">${id}</span> ${esc(TITLES[id] || '')}</li>`).join('')}</ul></details>`;
  return page(`dhad: ${r.score}/100 ${label(r)}`, body);
}

export function pairToHtml(p) {
  const rows = [['Headings (h1 to h3)', 'headings'], ['Buttons', 'ctas'], ['Form fields', 'fields'], ['Images', 'images'], ['Numbers', 'numbers']]
    .map(([k, key]) => `<tr><td>${k}</td><td${p.english[key] !== p.arabic[key] ? ' class="d"' : ''}>${p.english[key]}</td><td${p.english[key] !== p.arabic[key] ? ' class="d"' : ''}>${p.arabic[key]}</td></tr>`).join('');
  const findings = p.findings.map((f) => `
<article class="f">
  <header><span class="pill ${f.severity}">${f.severity.toUpperCase()}</span><span class="id">${f.id}</span><span class="t">${esc(f.title)}</span></header>
  <p>${esc(f.detail)}</p>
  ${f.examples.length ? `<ul class="ex">${f.examples.slice(0, 10).map(example).join('')}</ul>` : ''}
  ${f.fix ? `<p class="fix"><b>Fix</b> ${esc(f.fix)}</p>` : ''}
</article>`).join('');
  const body = `
<header>${MARK}<div class="brand">dhad pair<small>${esc(p.english.url || p.english.label)} ⇄ ${esc(p.arabic.url || p.arabic.label)}</small></div></header>
<section class="hero"><div><div class="score">${p.score}<span>/100</span></div><span class="grade">Parity</span></div>
<div><p class="facts">English and Arabic versions compared: structure, calls to action, forms, numbers, contacts and hreflang.</p></div></section>
<h2>Side by side</h2>
<table><tr><th></th><th>English</th><th>Arabic</th></tr>${rows}</table>
${p.findings.length ? `<h2>${p.findings.length} difference${p.findings.length > 1 ? 's' : ''}</h2>${findings}` : '<h2>The two versions match</h2>'}`;
  return page(`dhad pair: ${p.score}/100`, body);
}

const card = (f) => `
<article class="f">
  <header><span class="pill ${f.severity}">${f.severity.toUpperCase()}</span><span class="id">${f.id}</span><span class="t">${esc(f.title)}</span>${f.count > 1 ? `<span class="n">×${f.count}</span>` : ''}</header>
  <p>${esc(f.detail)}</p>
  ${f.examples.length ? `<ul class="ex">${f.examples.slice(0, 6).map(example).join('')}</ul>` : ''}
  ${f.fix ? `<p class="fix"><b>Fix</b> ${esc(f.fix)}</p>` : ''}
</article>`;

// One page for a whole site audit: a table of pages, the issues that repeat
// across pages (usually one template fix), then each page's findings.
export function toSiteHtml(reports) {
  const ok = reports.filter((r) => !r.error);
  const avg = ok.length ? Math.round(ok.reduce((s, r) => s + r.score, 0) / ok.length) : 0;
  if (!reports.length) return page('dhad site report', `<header>${MARK}<div class="brand">dhad site report<small>0 pages</small></div></header><h2>No pages were audited</h2>`);
  const worst = reports.reduce((w, r) => (r.score < w.score ? r : w), reports[0]);
  const freq = new Map();
  for (const r of ok) {
    for (const f of r.findings) {
      const e = freq.get(f.id) || { id: f.id, title: f.title, severity: f.severity, pages: 0 };
      e.pages++;
      freq.set(f.id, e);
    }
  }
  const order = { high: 0, medium: 1, low: 2, info: 3 };
  const common = [...freq.values()].sort((a, b) => b.pages - a.pages || order[a.severity] - order[b.severity]);
  const repeated = common.filter((e) => e.pages > 1).length;
  const anchor = (i) => `page-${i + 1}`;
  const rows = reports.map((r, i) => `<tr><td><a href="#${anchor(i)}">${esc(label(r))}</a></td><td class="${r.score >= 80 ? 'ok' : r.score >= 55 ? 'm' : 'h'}"><b>${r.score}</b> ${r.grade}</td><td class="h">${r.summary.high}</td><td class="m">${r.summary.medium}</td><td>${r.summary.low}</td></tr>`).join('');
  const commonRows = common.slice(0, 15).map((e) => `<tr><td><span class="pill ${e.severity}">${e.severity.toUpperCase()}</span></td><td><span class="id">${e.id}</span> ${esc(e.title)}</td><td>${e.pages} of ${ok.length}</td></tr>`).join('');
  const sections = reports.map((r, i) => `
<section id="${anchor(i)}">
  <h2>${esc(label(r))} · ${r.score}/100 ${r.grade}${r.error ? ` · ${esc(r.error)}` : ''}</h2>
  ${r.findings.length ? r.findings.map(card).join('') : '<p class="facts">No issues found.</p>'}
</section>`).join('');
  const body = `
<header>${MARK}<div class="brand">dhad site report<small>${reports.length} pages</small></div></header>
<section class="hero">
  <div><div class="score">${avg}<span>/100</span></div><span class="grade">Average</span></div>
  <div>
    <p class="counts"><span><b>${reports.length}</b>pages</span><span class="h"><b>${ok.reduce((s, r) => s + r.summary.high, 0)}</b>high</span><span class="m"><b>${ok.reduce((s, r) => s + r.summary.medium, 0)}</b>medium</span><span class="l"><b>${ok.reduce((s, r) => s + r.summary.low, 0)}</b>low</span></p>
    <p class="facts">Lowest: ${esc(label(worst))} at ${worst.score}/100</p>
  </div>
</section>
${common.length ? `<h2>Issues by number of pages affected</h2>${repeated ? `<p class="facts">${repeated} issue${repeated > 1 ? 's appear' : ' appears'} on more than one page. Those are usually one fix in the shared template.</p>` : ''}<div class="tw"><table><tr><th></th><th>Rule</th><th>Pages</th></tr>${commonRows}</table></div>` : ''}
<h2>Pages</h2>
<div class="tw"><table><tr><th>Page</th><th>Score</th><th>High</th><th>Med</th><th>Low</th></tr>${rows}</table></div>
${sections}`;
  return page(`dhad site report: ${avg}/100 average`, body);
}

// A small flat badge, shields style, with the score and grade.
export function badgeSvg(score, grade) {
  const color = { A: '#2f7a4b', B: '#4f7d2a', C: '#a8700f', D: '#b9582a', F: '#b3412a' }[grade] || '#5e5a52';
  const left = 'dhad';
  const right = `${score} ${grade}`;
  const lw = 10 + left.length * 7;
  const rw = 10 + right.length * 7.2;
  const w = Math.round(lw + rw);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="20" role="img" aria-label="dhad: ${right}">
<title>dhad: ${right}</title>
<clipPath id="r"><rect width="${w}" height="20" rx="3" fill="#fff"/></clipPath>
<g clip-path="url(#r)"><rect width="${lw}" height="20" fill="#1c1b18"/><rect x="${lw}" width="${rw}" height="20" fill="${color}"/></g>
<g fill="#fff" text-anchor="middle" font-family="Verdana,Geneva,DejaVu Sans,sans-serif" font-size="11">
<text x="${lw / 2}" y="14">${left}</text><text x="${lw + rw / 2}" y="14">${right}</text></g>
</svg>
`;
}
