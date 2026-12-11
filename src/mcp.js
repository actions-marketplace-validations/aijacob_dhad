// dhad as an MCP server over stdio (newline-delimited JSON-RPC 2.0), so Claude
// Desktop, Claude Code, Cursor and other MCP clients can call it as tools.
// No dependencies: the protocol subset needed for tools is small.

import { readFile } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import { auditTarget, audit, load, parseHtml, toLogical, VERSION } from './index.js';
import { comparePair } from './pair.js';
import { fixHtml } from './fix.js';
import { toMarkdown, pairToMarkdown } from './report.js';
import { rulesDoc, ruleSection } from './docs.js';
import { isRtlLang } from './text.js';
import { normUrl } from './rules.js';
const PROTOCOLS = ['2025-06-18', '2025-03-26', '2024-11-05'];

const TOOLS = [
  {
    name: 'dhad_audit',
    description: 'Check an Arabic, RTL or bilingual web page for direction, mirroring, broken Arabic text, untranslated strings, hreflang and form problems. Give a URL or a local HTML file path in "target", or raw HTML in "html". Returns a score and findings with line numbers and fixes.',
    inputSchema: {
      type: 'object',
      properties: {
        target: { type: 'string', description: 'URL (https://...) or path to an HTML file or folder.' },
        html: { type: 'string', description: 'Raw HTML to check instead of a target.' },
        pair: { type: 'boolean', description: 'Also compare with the other language version found through hreflang (URLs only).' },
        ignore: { type: 'array', items: { type: 'string' }, description: 'Rule ids to skip, for example ["DH-S05"].' },
        format: { type: 'string', enum: ['markdown', 'json'], description: 'markdown (default) for reading, json for the full report.' },
      },
    },
  },
  {
    name: 'dhad_pair',
    description: 'Compare the English and Arabic versions of the same page: prices and other numbers, phone and email links, sections, calls to action, forms, titles and hreflang. Takes two URLs or file paths.',
    inputSchema: {
      type: 'object',
      properties: { english: { type: 'string' }, arabic: { type: 'string' }, format: { type: 'string', enum: ['markdown', 'json'] } },
      required: ['english', 'arabic'],
    },
  },
  {
    name: 'dhad_fix_html',
    description: 'Apply dhad\'s safe markup fixes to HTML (lang and dir on <html>, dir="ltr" on email and phone inputs, isolate phone numbers, lang on the language switcher, charset, Persian digits and Latin punctuation in Arabic text). Returns the fixed HTML and the list of changes. Does not write files.',
    inputSchema: {
      type: 'object',
      properties: { html: { type: 'string' }, text: { type: 'boolean', description: 'Also fix digits and punctuation inside Arabic text (default true).' } },
      required: ['html'],
    },
  },
  {
    name: 'dhad_logical_css',
    description: 'Convert physical left/right CSS (margin-left, padding-right, left, text-align: left, float: right...) to logical properties so one stylesheet works in both directions. Returns the converted CSS, the changes, and what it left alone and why.',
    inputSchema: { type: 'object', properties: { css: { type: 'string' } }, required: ['css'] },
  },
  {
    name: 'dhad_explain',
    description: 'Explain a dhad rule: what it checks, why it matters to Arabic readers, how to fix it and when to ignore it.',
    inputSchema: { type: 'object', properties: { rule: { type: 'string', description: 'Rule id, for example DH-D11.' } }, required: ['rule'] },
  },
];

const text = (t) => ({ content: [{ type: 'text', text: t }] });

async function callTool(name, args = {}) {
  switch (name) {
    case 'dhad_audit': {
      const opts = { ignore: Array.isArray(args.ignore) ? args.ignore.map(String) : String(args.ignore || '').split(/[\s,]+/).filter(Boolean) };
      let report;
      let pair = null;
      if (typeof args.html === 'string' && args.html) {
        report = await audit(args.html, opts);
      } else if (args.target) {
        const res = await auditTarget(String(args.target), opts);
        report = res.report;
        if (args.pair && res.loaded.kind === 'url') {
          // The other language: an LTR alternate for an Arabic page, an RTL one otherwise.
          const rtlPage = isRtlLang(res.report.facts.lang) || res.report.facts.arabicShare >= 50;
          const self = normUrl(res.loaded.url);
          const alt = res.doc.alternates.find((a) => /^https?:/i.test(a.href.trim()) && !/^x-default$/i.test(a.hreflang)
            && isRtlLang(a.hreflang) !== rtlPage && normUrl(a.href.trim()) !== self);
          if (alt) {
            const other = await load(alt.href.trim(), { origin: res.loaded.url });
            pair = comparePair(res.doc, parseHtml(other.html), { urlA: res.loaded.url, urlB: other.url, labelA: res.loaded.url, labelB: other.url });
          }
        }
      } else {
        throw new Error('give "target" (URL or file path) or "html"');
      }
      if (args.format === 'json') return text(JSON.stringify(pair ? { report, pair } : report, null, 2));
      return text(`${toMarkdown(report)}${pair ? `\n\n${pairToMarkdown(pair)}` : ''}`);
    }
    case 'dhad_pair': {
      const [a, b] = await Promise.all([load(String(args.english), {}), load(String(args.arabic), {})]);
      const p = comparePair(parseHtml(a.html), parseHtml(b.html), { urlA: a.url, urlB: b.url, labelA: a.url || args.english, labelB: b.url || args.arabic });
      return text(args.format === 'json' ? JSON.stringify(p, null, 2) : pairToMarkdown(p));
    }
    case 'dhad_fix_html': {
      const r = fixHtml(String(args.html || ''), { text: args.text !== false });
      return text(JSON.stringify(r, null, 2));
    }
    case 'dhad_logical_css': {
      return text(JSON.stringify(toLogical(String(args.css || '')), null, 2));
    }
    case 'dhad_explain': {
      let id = String(args.rule || '').trim().toUpperCase();
      if (/^[A-Z]\d{2}$/.test(id)) id = `DH-${id}`;
      const section = ruleSection(await readFile(rulesDoc(), 'utf8'), id);
      if (!section) throw new Error(`no rule ${id}`);
      return text(section);
    }
    default:
      throw Object.assign(new Error(`unknown tool ${name}`), { code: -32602 });
  }
}

export async function handle(msg) {
  if (!msg || typeof msg !== 'object' || Array.isArray(msg)) return { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'invalid request' } };
  const { id, method } = msg;
  const params = msg.params && typeof msg.params === 'object' ? msg.params : {};
  const reply = (result) => ({ jsonrpc: '2.0', id, result });
  const fail = (code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });
  if (id === undefined || id === null) return null; // notifications need no answer
  switch (method) {
    case 'initialize':
      return reply({
        protocolVersion: PROTOCOLS.includes(params.protocolVersion) ? params.protocolVersion : PROTOCOLS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'dhad', title: 'dhad Arabic and RTL checker', version: VERSION },
        instructions: 'Use dhad_audit on Arabic or bilingual pages, dhad_pair to compare English and Arabic versions, dhad_fix_html and dhad_logical_css to fix markup and CSS, dhad_explain for any rule id in a finding.',
      });
    case 'ping':
      return reply({});
    case 'tools/list':
      return reply({ tools: TOOLS });
    case 'tools/call':
      try {
        return reply(await callTool(params.name, params.arguments && typeof params.arguments === 'object' ? params.arguments : {}));
      } catch (e) {
        if (e.code === -32602) return fail(-32602, e.message);
        return reply({ ...text(`dhad: ${e.message}`), isError: true });
      }
    default:
      return fail(-32601, `method not found: ${method}`);
  }
}

export function serve({ input = process.stdin, output = process.stdout } = {}) {
  const rl = createInterface({ input, crlfDelay: Infinity });
  const write = (obj) => output.write(`${JSON.stringify(obj)}\n`);
  let pending = 0;
  let closed = false;
  return new Promise((resolve) => {
    const done = () => { if (closed && !pending) resolve(); };
    rl.on('line', async (line) => {
      if (!line.trim()) return;
      let msg;
      try { msg = JSON.parse(line); } catch { write({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'parse error' } }); return; }
      pending++;
      try {
        const res = await handle(msg);
        if (res) write(res);
      } catch (e) {
        write({ jsonrpc: '2.0', id: msg?.id ?? null, error: { code: -32603, message: e.message } });
      } finally {
        pending--;
        done();
      }
    });
    rl.on('close', () => { closed = true; done(); });
  });
}
