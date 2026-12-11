import { RULES, CATEGORIES } from './rules.js';
import { VERSION } from './index.js';

const useColor = () => process.stdout.isTTY && !process.env.NO_COLOR && process.env.TERM !== 'dumb' || Boolean(process.env.FORCE_COLOR);
const paint = (on) => {
  const w = (a, b) => (s) => (on ? `\x1b[${a}m${s}\x1b[${b}m` : String(s));
  return { bold: w(1, 22), dim: w(2, 22), red: w(31, 39), yellow: w(33, 39), green: w(32, 39), cyan: w(36, 39), gray: w(90, 39), inverse: w(7, 27) };
};
// What the report is about, and the root lang/dir as written ("none" when absent).
export const label = (r) => r.url || r.target || 'HTML input';
export const attrs = (f) => `lang=${f.lang === null || f.lang === undefined ? '(none)' : `"${f.lang}"`} dir=${f.dir === null || f.dir === undefined ? '(none)' : `"${f.dir}"`}`;
const SEV_LABEL = { high: 'HIGH', medium: 'MED ', low: 'LOW ', info: 'INFO' };

const where = (e) => [e.file && e.file !== '<style>' ? e.file : '', e.line ? `L${e.line}` : ''].filter(Boolean).join(':');

export function toText(r, { color = useColor(), verbose = false } = {}) {
  const c = paint(color);
  const out = [];
  const g = r.grade;
  const gc = g === 'A' || g === 'B' ? c.green : g === 'C' || g === 'D' ? c.yellow : c.red;
  const scopeLine = {
    rtl: 'Arabic page',
    bilingual: 'Bilingual page',
    ltr: 'Left-to-right page with an Arabic version or Arabic snippets',
    'ltr-only': 'No Arabic content found; ran the checks that apply to any page',
  }[r.facts.scope];
  out.push('');
  out.push(`${c.bold('dhad')} ${c.gray(`v${VERSION}`)}  ${label(r)}`);
  const bits = [scopeLine];
  if (r.facts.scope !== 'ltr-only') bits.push(attrs(r.facts), `${r.facts.arabicShare}% Arabic script`);
  const own = r.facts.stylesheets.filter((s) => s.skipped !== 'library');
  const read = own.filter((s) => s.read).length;
  if (own.length) bits.push(read === own.length ? `${read} stylesheet${read > 1 ? 's' : ''} read` : `${read} of ${own.length} stylesheets read`);
  if (r.facts.network) bits.push(`${r.facts.network.alternates.filter((a) => !a.skipped).length} alternates fetched`);
  out.push(c.gray(bits.join(' · ')));
  if (r.error) out.push(c.red(`Page returned ${r.error}: score set to 0.`));
  out.push('');
  const nw = r.baseline ? 'new ' : '';
  out.push(`${c.bold('Score')} ${gc(c.bold(`${r.score}/100 ${g}`))}   ${c.red(`${r.summary.high} ${nw}high`)} · ${c.yellow(`${r.summary.medium} ${nw}medium`)} · ${r.summary.low} ${nw}low · ${c.green(`${r.summary.passed} passed`)}`);
  if (r.baseline) out.push(c.gray(r.baseline.written ? `Baseline written: ${r.baseline.known} finding${r.baseline.known === 1 ? '' : 's'} recorded. Later runs show only new ones.` : `${r.baseline.known} known finding${r.baseline.known === 1 ? ' is' : 's are'} in the baseline and not shown.`));
  out.push('');
  for (const cat of Object.values(r.categories)) {
    if (!cat.issues) continue;
    out.push(`  ${cat.label.padEnd(26)} ${c.gray(`${cat.issues} issue${cat.issues > 1 ? 's' : ''}, -${cat.pointsLost}`)}`);
  }
  if (r.findings.length) out.push('');
  for (const f of r.findings) {
    const sc = f.severity === 'high' ? c.red : f.severity === 'medium' ? c.yellow : c.gray;
    out.push(`${sc(c.bold(SEV_LABEL[f.severity]))}  ${c.cyan(f.id)}  ${c.bold(f.title)}${f.count > 1 ? c.gray(`  ×${f.count}`) : ''}`);
    out.push(wrap(f.detail, 6));
    const max = verbose ? 20 : 3;
    for (const e of f.examples.slice(0, max)) {
      const loc = where(e);
      out.push(`      ${loc ? c.gray(`${loc}  `) : ''}${e.text}${e.fix ? c.gray(`  → ${e.fix}`) : ''}`);
    }
    if (f.examples.length > max) out.push(c.gray(`      …and ${f.examples.length - max} more (--verbose)`));
    if (f.fix) out.push(`${c.green('      Fix:')} ${wrap(f.fix, 11).trimStart()}`);
    out.push('');
  }
  if (!r.findings.length) out.push(c.green(r.baseline ? 'No new issues.\n' : 'No issues found.\n'));
  return out.join('\n');
}

function wrap(text, indent, width = Math.min(process.stdout.columns || 100, 110)) {
  const pad = ' '.repeat(indent);
  const lines = [];
  let line = '';
  for (const w of String(text).split(/\s+/)) {
    if ((line + w).length + indent > width && line) { lines.push(pad + line.trimEnd()); line = ''; }
    line += `${w} `;
  }
  if (line.trim()) lines.push(pad + line.trimEnd());
  return lines.join('\n');
}

export function toMarkdown(r) {
  const out = [];
  out.push(`## dhad: ${r.score}/100 (${r.grade})`);
  out.push('');
  out.push(`**${escMd(label(r))}**  `);
  const nw = r.baseline ? 'new ' : '';
  out.push(`${r.summary.high} ${nw}high · ${r.summary.medium} ${nw}medium · ${r.summary.low} ${nw}low · ${r.summary.passed} passed · ${escMd(attrs(r.facts))} · ${r.facts.arabicShare}% Arabic script`);
  if (r.baseline) out.push('', r.baseline.written ? `Baseline written: ${r.baseline.known} findings recorded.` : `${r.baseline.known} known findings are in the baseline and not shown.`);
  out.push('');
  if (r.findings.length) {
    out.push('| Severity | Rule | Issue | Count |');
    out.push('|---|---|---|---|');
    for (const f of r.findings) out.push(`| ${f.severity} | ${f.id} | ${f.title} | ${f.count} |`);
    out.push('');
    for (const f of r.findings) {
      out.push(`### ${f.id} ${prose(f.title)}`);
      out.push('');
      out.push(prose(f.detail));
      out.push('');
      for (const e of f.examples.slice(0, 5)) out.push(`- ${where(e) ? `\`${where(e)}\` ` : ''}${escMd(e.text)}${e.fix ? ` → ${escMd(e.fix)}` : ''}`);
      if (f.examples.length) out.push('');
      if (f.fix) { out.push(`**Fix:** ${prose(f.fix)}`); out.push(''); }
    }
  } else {
    out.push(r.baseline ? 'No new issues.' : 'No issues found.');
  }
  return out.join('\n');
}
const escMd = (s) => String(s).replace(/([|<>`*_[\]])/g, '\\$1');
// Prose for Markdown: tags like <html> would be swallowed as HTML, so escape them,
// but leave `code spans` alone.
const prose = (s) => String(s).split(/(`[^`]*`)/).map((part, i) => (i % 2 ? part : part.replace(/</g, '&lt;').replace(/>/g, '&gt;'))).join('');
// GitHub's heading anchor for "### DH-D01 Arabic page renders left to right".
export const ruleAnchor = (r) => `${r.id} ${r.title}`.toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, '').trim().replace(/\s/g, '-');
export const RULES_URL = 'https://github.com/aijacob/dhad/blob/main/skills/dhad/references/rules.md';

export function toSarif(reports) {
  const list = Array.isArray(reports) ? reports : [reports];
  return JSON.stringify({
    version: '2.1.0',
    $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
    runs: [{
      tool: {
        driver: {
          name: 'dhad',
          version: VERSION,
          informationUri: 'https://github.com/aijacob/dhad',
          rules: RULES.map((r) => ({
            id: r.id,
            name: r.title.replace(/[^A-Za-z0-9]+/g, ''),
            shortDescription: { text: r.title },
            helpUri: `${RULES_URL}#${ruleAnchor(r)}`,
            properties: { category: CATEGORIES[r.cat], 'problem.severity': r.sev === 'high' ? 'error' : r.sev === 'info' ? 'recommendation' : 'warning' },
            defaultConfiguration: { level: r.sev === 'high' ? 'error' : r.sev === 'info' ? 'note' : 'warning' },
          })),
        },
      },
      results: list.flatMap((rep) => rep.findings.map((f) => {
        const ex = f.examples.find((e) => e.line) || {};
        const uri = ex.file && ex.file !== '<style>' && !/^https?:/.test(ex.file) ? ex.file : (rep.target && !/^https?:|^-$/.test(rep.target) ? rep.target : '');
        const loc = uri
          ? { physicalLocation: { artifactLocation: { uri: uri.replace(/\\/g, '/') }, ...(ex.line ? { region: { startLine: ex.line } } : {}) } }
          : { logicalLocations: [{ fullyQualifiedName: rep.url || rep.target }] };
        return {
          ruleId: f.id,
          level: f.severity === 'high' ? 'error' : f.severity === 'info' ? 'note' : 'warning',
          message: { text: `${f.title}: ${f.detail}${f.fix ? ` Fix: ${f.fix}` : ''}` },
          locations: [loc],
        };
      })),
    }],
  }, null, 2);
}

// GitHub workflow commands: annotations on the pull request diff.
export function toGithub(r) {
  const esc = (s) => String(s).replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
  const escProp = (s) => esc(s).replace(/:/g, '%3A').replace(/,/g, '%2C');
  return r.findings.map((f) => {
    const ex = f.examples.find((e) => e.line) || {};
    const file = ex.file && ex.file !== '<style>' && !/^https?:/.test(ex.file) ? ex.file : (!/^https?:|^-$/.test(r.target) ? r.target : '');
    const level = f.severity === 'high' ? 'error' : f.severity === 'info' ? 'notice' : 'warning';
    const props = [file ? `file=${escProp(file)}` : '', file && ex.line ? `line=${ex.line}` : '', `title=${escProp(`${f.id} ${f.title}`)}`].filter(Boolean).join(',');
    return `::${level} ${props}::${esc(`${f.detail}${f.fix ? ` Fix: ${f.fix}` : ''}`)}`;
  }).join('\n');
}

export function pairToText(p, { color = useColor() } = {}) {
  const c = paint(color);
  const out = [''];
  out.push(`${c.bold('dhad pair')}  ${p.english.url || p.english.label}  ⇄  ${p.arabic.url || p.arabic.label}`);
  out.push('');
  const row = (k, a, b) => `  ${k.padEnd(12)} ${String(a).padStart(6)}  ${String(b).padStart(6)}${a !== b ? c.yellow('  ≠') : ''}`;
  out.push(c.gray(`  ${''.padEnd(12)} ${'EN'.padStart(6)}  ${'AR'.padStart(6)}`));
  out.push(row('headings', p.english.headings, p.arabic.headings));
  out.push(row('buttons', p.english.ctas, p.arabic.ctas));
  out.push(row('form fields', p.english.fields, p.arabic.fields));
  out.push(row('images', p.english.images, p.arabic.images));
  out.push(row('numbers', p.english.numbers, p.arabic.numbers));
  out.push('');
  const g = p.score >= 90 ? c.green : p.score >= 70 ? c.yellow : c.red;
  out.push(`${c.bold('Parity')} ${g(c.bold(`${p.score}/100`))}`);
  out.push('');
  for (const f of p.findings) {
    const sc = f.severity === 'high' ? c.red : f.severity === 'medium' ? c.yellow : c.gray;
    out.push(`${sc(c.bold(SEV_LABEL[f.severity]))}  ${c.cyan(f.id)}  ${c.bold(f.title)}`);
    out.push(wrap(f.detail, 6));
    for (const e of f.examples.slice(0, 8)) out.push(`      ${e.text}`);
    if (f.fix) out.push(`${c.green('      Fix:')} ${wrap(f.fix, 11).trimStart()}`);
    out.push('');
  }
  if (!p.findings.length) out.push(c.green('The two versions match.\n'));
  return out.join('\n');
}

export function pairToMarkdown(p) {
  const out = [`## dhad pair: ${p.score}/100`, '', `${p.english.url || p.english.label} ⇄ ${p.arabic.url || p.arabic.label}`, ''];
  out.push('| | EN | AR |', '|---|---|---|');
  for (const [label, k] of [['Headings (h1 to h3)', 'headings'], ['Buttons', 'ctas'], ['Form fields', 'fields'], ['Images', 'images'], ['Numbers', 'numbers']]) out.push(`| ${label} | ${p.english[k]} | ${p.arabic[k]} |`);
  out.push('');
  for (const f of p.findings) {
    out.push(`### ${f.id} ${f.title}`, '', prose(f.detail), '');
    for (const e of f.examples.slice(0, 8)) out.push(`- ${escMd(e.text)}`);
    out.push('', `**Fix:** ${prose(f.fix)}`, '');
  }
  return out.join('\n');
}
