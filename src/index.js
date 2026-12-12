import { readFile, stat } from 'node:fs/promises';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { parseHtml } from './parse.js';
import { parseCss, toLogical, physicalUtilities } from './css.js';
import { buildContext, runRules, CATEGORIES, POINTS, RULES, absUrl, normUrl } from './rules.js';
import { scripts } from './text.js';

export { parseHtml, parseCss, toLogical, CATEGORIES, POINTS, RULES };

export const VERSION = '1.0.0';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 dhad';
const MAX_HTML = 8 * 1024 * 1024;
const MAX_CSS = 2 * 1024 * 1024;
const MAX_SHEETS = 15;
// Library stylesheets: their left/right rules are the library's business, not the page's.
const VENDOR_CSS = /(font-?awesome|fontawesome|\bfa[-.]|swiper|slick|owl\.?carousel|animate(\.min)?\.css|aos(\.min)?\.css|bootstrap-icons|lightbox|fancybox|magnific|select2|flatpickr|intl-?tel-?input|leaflet|mapbox|jquery-ui|elementor\/assets\/lib|wp-includes|dashicons|fonts\.googleapis|fonts\.bunny|use\.typekit|cdn\.jsdelivr\.net\/npm\/(?:@fortawesome|swiper|aos)|recaptcha|gtranslate)/i;

// ---------------------------------------------------------------------------
// Network

// Private, loopback, link-local and other non-public ranges, IPv4 and IPv6.
const V4_BLOCKED = [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 4], ['240.0.0.0', 4],
];
const v4num = (ip) => ip.split('.').reduce((n, o) => n * 256 + Number(o), 0);
const v4Private = (ip) => V4_BLOCKED.some(([net, bits]) => {
  const size = 2 ** (32 - bits);
  return Math.floor(v4num(ip) / size) === Math.floor(v4num(net) / size);
});

// Expand an IPv6 address to eight 16-bit groups.
function v6groups(ip) {
  let s = ip.toLowerCase().split('%')[0];
  const v4 = /(\d+\.\d+\.\d+\.\d+)$/.exec(s);
  if (v4) {
    const n = v4num(v4[1]);
    s = s.slice(0, -v4[1].length) + `${(n >>> 16).toString(16)}:${(n & 0xffff).toString(16)}`;
  }
  const [head, tail] = s.split('::');
  const h = head ? head.split(':') : [];
  const t = tail !== undefined && tail ? tail.split(':') : [];
  const fill = tail !== undefined ? Array(8 - h.length - t.length).fill('0') : [];
  return [...h, ...fill, ...t].map((g) => parseInt(g || '0', 16));
}

export function isPrivateIp(ip) {
  const kind = isIP(ip);
  if (kind === 4) return v4Private(ip);
  if (kind !== 6) return false;
  const g = v6groups(ip);
  const v4 = (a, b) => `${a >> 8}.${a & 255}.${b >> 8}.${b & 255}`;
  if (g.every((x) => x === 0)) return true; // ::
  if (g.slice(0, 7).every((x) => x === 0) && g[7] === 1) return true; // ::1
  // IPv4-mapped (::ffff:a.b.c.d), IPv4-compatible (::a.b.c.d) and NAT64 (64:ff9b::a.b.c.d) carry an IPv4 address.
  if (g.slice(0, 5).every((x) => x === 0) && (g[5] === 0xffff || g[5] === 0)) return v4Private(v4(g[6], g[7]));
  if (g[0] === 0x64 && g[1] === 0xff9b) return v4Private(v4(g[6], g[7]));
  if ((g[0] & 0xfe00) === 0xfc00) return true; // fc00::/7 unique local
  if ((g[0] & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
  if ((g[0] & 0xff00) === 0xff00) return true; // multicast
  return false;
}

async function hostIsPrivate(hostname) {
  const h = hostname.replace(/^\[|\]$/g, '');
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.internal')) return true;
  if (isIP(h)) return isPrivateIp(h);
  try {
    const addrs = await lookup(h, { all: true });
    return addrs.some((a) => isPrivateIp(a.address));
  } catch {
    return false; // no local DNS (proxied environments): the request goes through the proxy
  }
}

// Pages can point hreflang and stylesheets anywhere. When the audited page is on
// the public internet, dhad refuses to follow links into private networks, so a
// hostile page cannot make a CI runner probe its internal services.
async function guard(url, origin) {
  let u;
  try { u = new URL(url); } catch { throw new Error('not a valid URL'); }
  if (!/^https?:$/.test(u.protocol)) throw new Error(`refusing ${u.protocol} URL`);
  if (origin && await hostIsPrivate(new URL(origin).hostname)) return u; // local testing: allow local links
  if (await hostIsPrivate(u.hostname)) throw new Error('refusing to fetch a private-network address');
  return u;
}

async function fetchText(url, { timeout = 20000, accept = 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8', max = MAX_HTML, origin = '', userAgent = UA } = {}) {
  await guard(url, origin);
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeout);
  try {
    let current = url;
    let res;
    // Follow redirects by hand so every hop passes the private-network guard.
    for (let hop = 0; hop < 6; hop++) {
      res = await fetch(current, { headers: { 'user-agent': userAgent, accept, 'accept-language': 'ar,en;q=0.8' }, redirect: 'manual', signal: ctrl.signal });
      if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
        const next = new URL(res.headers.get('location'), current).href;
        await guard(next, origin || url);
        await res.body?.cancel().catch(() => {});
        current = next;
        continue;
      }
      break;
    }
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
      await res.body?.cancel().catch(() => {});
      throw new Error('too many redirects');
    }
    const reader = res.body?.getReader();
    const chunks = [];
    let size = 0;
    if (reader) {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.length;
        if (size > max) { await reader.cancel().catch(() => {}); break; }
        chunks.push(value);
      }
    }
    const headers = Object.fromEntries([...res.headers].map(([k, v]) => [k.toLowerCase(), v]));
    const buf = Buffer.concat(chunks.map((c) => Buffer.from(c)));
    return { status: res.status, finalUrl: current, redirected: normUrl(current) !== normUrl(url), headers, body: decodeBody(buf, headers['content-type']) };
  } catch (e) {
    throw new Error(e.name === 'AbortError' ? `timed out after ${timeout / 1000}s` : (e.cause?.code || e.cause?.message || e.message), { cause: e });
  } finally {
    clearTimeout(t);
  }
}

function decodeBody(buf, type = '') {
  if (buf[0] === 0xEF && buf[1] === 0xBB && buf[2] === 0xBF) return new TextDecoder('utf-8').decode(buf);
  if (buf[0] === 0xFF && buf[1] === 0xFE) return new TextDecoder('utf-16le').decode(buf);
  if (buf[0] === 0xFE && buf[1] === 0xFF) return new TextDecoder('utf-16be').decode(buf);
  const cs = (/charset=([\w-]+)/i.exec(type || '') || [])[1] || (/<meta[^>]+charset=["']?([\w-]+)/i.exec(buf.subarray(0, 2048).toString('latin1')) || [])[1] || 'utf-8';
  try { return new TextDecoder(cs.toLowerCase()).decode(buf); } catch { return new TextDecoder('utf-8').decode(buf); }
}

// ---------------------------------------------------------------------------
// Loading

// ---------------------------------------------------------------------------
// Rendering (optional): for pages whose direction or copy is set by JavaScript.
// dhad has no dependencies, so Playwright is used only when the project has it.

async function loadPlaywright() {
  const tries = [path.join(process.cwd(), 'noop.js'), import.meta.url];
  for (const from of tries) {
    for (const name of ['playwright', 'playwright-core']) {
      try {
        const req = createRequire(from);
        return await import(pathToFileURL(req.resolve(name)).href);
      } catch { /* try the next one */ }
    }
  }
  throw new Error('--render needs Playwright: npm i -D playwright && npx playwright install chromium (or set DHAD_CHROMIUM to a Chromium binary and install playwright-core)');
}

async function render(target, opts = {}) {
  const pw = await loadPlaywright();
  const chromium = pw.chromium || pw.default?.chromium;
  const browser = await chromium.launch({ executablePath: process.env.DHAD_CHROMIUM || undefined });
  try {
    const isUrl = /^https?:\/\//i.test(target);
    let file = '';
    if (!isUrl) {
      file = target;
      const st = await stat(file).catch(() => null);
      if (!st) throw new Error(`no such file ${target}`);
      if (st.isDirectory()) file = path.join(file, 'index.html');
    }
    const url = isUrl ? target : pathToFileURL(path.resolve(file)).href;
    if (isUrl) await guard(url, url);
    const page = await browser.newPage({ userAgent: UA });
    // The page's own scripts run here, so hold them to the same private-network rule.
    if (isUrl) {
      const publicOrigin = !(await hostIsPrivate(new URL(url).hostname));
      await page.route('**/*', async (route) => {
        try {
          const u = new URL(route.request().url());
          if (publicOrigin && /^https?:$/.test(u.protocol) && await hostIsPrivate(u.hostname)) return route.abort();
        } catch { /* data: and blob: URLs */ }
        return route.continue();
      });
    }
    const res = await page.goto(url, { waitUntil: 'networkidle', timeout: opts.timeout || 45000 }).catch(async (e) => {
      if (/Timeout/i.test(e.message)) return null; // a page that never goes idle: use what has rendered
      throw e;
    });
    await page.waitForTimeout(400);
    // Runs in the browser, not in Node.
    const html = await page.evaluate(() => `<!doctype html>\n${globalThis.document.documentElement.outerHTML}`);
    const headers = res ? await res.allHeaders() : {};
    return isUrl
      ? { html, url: page.url(), requestUrl: target, status: res ? res.status() : 200, headers, kind: 'url', rendered: true }
      : { html, url: '', status: 200, headers: {}, kind: 'file', file: path.resolve(file), rendered: true };
  } finally {
    await browser.close();
  }
}

export async function load(target, opts = {}) {
  if (opts.render && target !== '-') return render(target, opts);
  if (/^https?:\/\//i.test(target)) {
    // origin: the page whose link led here. A link found on a public page may not reach a private address.
    const r = await fetchText(target, { ...opts, origin: opts.origin || target });
    const type = r.headers['content-type'] || '';
    if (type && !/html|xml/i.test(type)) throw new Error(`not an HTML page (content-type ${type})`);
    return { html: r.body, url: r.finalUrl, requestUrl: target, status: r.status, headers: r.headers, kind: 'url' };
  }
  if (target === '-') {
    const chunks = [];
    for await (const ch of process.stdin) chunks.push(ch);
    return { html: decodeBody(Buffer.concat(chunks), ''), url: '', status: 200, headers: {}, kind: 'stdin' };
  }
  let file = target;
  const st = await stat(file).catch(() => null);
  if (!st) throw new Error('no such file or folder');
  if (st.isDirectory()) {
    file = path.join(file, 'index.html');
    if (!(await stat(file).catch(() => null))) throw new Error('folder has no index.html (name the HTML file)');
  }
  // Honour a declared legacy charset (windows-1256, iso-8859-6) so Arabic is not garbled on read.
  return { html: decodeBody(await readFile(file), ''), url: '', status: 200, headers: {}, kind: 'file', file: path.resolve(file) };
}

async function readSheet(href, loaded, opts) {
  if (loaded.kind === 'url') {
    const url = absUrl(href, loaded.url);
    const r = await fetchText(url, { accept: 'text/css,*/*;q=0.1', max: MAX_CSS, timeout: 15000, origin: loaded.url });
    if (r.status >= 400) throw new Error(`HTTP ${r.status}`);
    return { css: r.body, name: url };
  }
  if (loaded.kind === 'file' && !/^(https?:)?\/\//i.test(href) && !/^data:/i.test(href)) {
    const base = path.dirname(loaded.file);
    const clean = decodeURI(href.split(/[?#]/)[0]);
    // Root-relative hrefs ("/assets/x.css") resolve against the site root given with --root, else the file's folder.
    const root = path.resolve(opts.root || base);
    const full = path.resolve(clean.startsWith('/') ? root : base, `.${clean.startsWith('/') ? clean : `/${clean}`}`);
    const inside = (dir) => full === dir || full.startsWith(dir + path.sep);
    if (!inside(root) && !inside(base) && !inside(process.cwd())) throw new Error('outside the site folder');
    const st = await stat(full);
    if (st.size > MAX_CSS) throw new Error('too large');
    return { css: await readFile(full, 'utf8'), name: path.relative(process.cwd(), full) || full };
  }
  throw new Error('remote stylesheet (pass a URL to read it)');
}

export async function gatherCss(doc, loaded = {}, opts = {}) {
  const fontFaces = [];
  const sheets = [];
  let rtlSheet = false;
  // Rules are kept in document order (inline <style> and linked sheets as they appear),
  // so checks that follow the cascade can let the later rule win.
  const blocks = [];
  for (const s of doc.styles) {
    const p = parseCss(s.css, { file: '<style>', line: s.line });
    blocks.push({ line: s.line, rules: p.rules });
    fontFaces.push(...p.fontFaces);
  }
  const wanted = doc.stylesheets.filter((s) => s.href && !/print/i.test(s.media));
  for (const s of wanted) {
    if (/(^|[/._-])rtl([/._-]|$)/i.test(s.href)) rtlSheet = true;
    if (VENDOR_CSS.test(s.href)) { sheets.push({ href: s.href, skipped: 'library' }); continue; }
    if (sheets.filter((x) => x.read).length >= MAX_SHEETS) { sheets.push({ href: s.href, skipped: 'limit' }); continue; }
    if (opts.css === false || loaded.kind === 'stdin' || !loaded.kind) { sheets.push({ href: s.href, skipped: 'not read' }); continue; }
    try {
      const { css, name } = await readSheet(s.href, loaded, opts);
      const p = parseCss(css, { file: name });
      blocks.push({ line: s.line, rules: p.rules });
      fontFaces.push(...p.fontFaces);
      sheets.push({ href: s.href, read: true, rules: p.rules.length });
    } catch (e) {
      sheets.push({ href: s.href, skipped: e.message });
    }
  }
  const rules = blocks.sort((x, y) => x.line - y.line).flatMap((b) => b.rules);
  return { rules, fontFaces, sheets, rtlSheet };
}

async function inPool(items, n, fn) {
  const out = new Array(items.length);
  let i = 0;
  const workers = Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) { const k = i++; out[k] = await fn(items[k]); }
  });
  await Promise.all(workers);
  return out;
}

export async function checkAlternates(doc, loaded, opts = {}) {
  const self = new Set([normUrl(loaded.url), normUrl(loaded.requestUrl || loaded.url)]);
  const seen = new Set();
  const targets = [];
  for (const a of doc.alternates) {
    if (!/^https?:\/\//i.test(a.href.trim())) continue;
    const url = absUrl(a.href, loaded.url);
    const key = normUrl(url);
    if (self.has(key) || seen.has(key)) continue;
    seen.add(key);
    targets.push({ hreflang: a.hreflang, url });
  }
  const limit = opts.maxAlternates ?? 8;
  return inPool(targets.slice(0, limit), 4, async (t) => {
    try {
      const r = await fetchText(t.url, { timeout: 15000, origin: loaded.url });
      const d = parseHtml(r.body);
      const sc = scripts(d.text);
      const robots = `${d.meta.robots || ''} ${r.headers['x-robots-tag'] || ''}`;
      return {
        ...t, ok: r.status < 400, status: r.status, finalUrl: r.finalUrl, redirected: r.redirected,
        noindex: /noindex/i.test(robots), lang: d.html.lang || '', alternates: d.alternates,
        rtlShare: sc.total ? sc.rtl / sc.total : 0, letters: sc.total,
        sheets: d.stylesheets.map((s) => absUrl(s.href, r.finalUrl)),
        utilities: [...new Set(d.tailwind.flatMap((t) => physicalUtilities(t.cls)))],
      };
    } catch (e) {
      return { ...t, ok: false, error: e.message };
    }
  }).then((res) => res.concat(targets.slice(limit).map((t) => ({ ...t, skipped: true }))));
}

// ---------------------------------------------------------------------------
// Audit

export function grade(score) {
  if (score >= 90) return 'A';
  if (score >= 80) return 'B';
  if (score >= 70) return 'C';
  if (score >= 55) return 'D';
  return 'F';
}

export function auditDoc(doc, css, opts = {}) {
  const ctx = buildContext(doc, css, opts);
  let { findings, passed } = runRules(ctx, opts);
  // An error or block page is not the page: report the status and nothing else.
  if (opts.status >= 400) { findings = []; passed = []; }
  for (const f of findings) {
    const sev = opts.severity?.[f.id];
    if (sev && POINTS[sev] !== undefined) { f.severity = sev; f.points = POINTS[sev]; }
  }
  const order = { high: 0, medium: 1, low: 2, info: 3 };
  findings.sort((a, b) => order[a.severity] - order[b.severity] || a.id.localeCompare(b.id));
  const error = opts.status >= 400;
  const lost = findings.reduce((s, f) => s + f.points, 0);
  const score = error ? 0 : Math.max(0, 100 - lost);
  const categories = {};
  for (const [key, label] of Object.entries(CATEGORIES)) {
    const fs = findings.filter((f) => f.category === key);
    categories[key] = { label, issues: fs.length, pointsLost: fs.reduce((s, f) => s + f.points, 0) };
  }
  const scope = ctx.pageRtl ? 'rtl' : ctx.bilingual ? 'bilingual' : ctx.rtlAlternate || ctx.hasRtl ? 'ltr' : 'ltr-only';
  return {
    tool: 'dhad',
    version: VERSION,
    target: opts.target || opts.url || '',
    url: opts.url || '',
    status: opts.status ?? 200,
    score,
    grade: grade(score),
    summary: {
      high: findings.filter((f) => f.severity === 'high').length,
      medium: findings.filter((f) => f.severity === 'medium').length,
      low: findings.filter((f) => f.severity === 'low').length,
      info: findings.filter((f) => f.severity === 'info').length,
      passed: passed.length,
    },
    facts: {
      scope,
      lang: doc.html.lang,
      dir: doc.html.dir,
      direction: ctx.rootDir,
      directionSource: ctx.htmlDir ? 'html' : ctx.bodyDir ? 'body' : ctx.cssDir ? 'css' : 'default',
      arabicShare: Math.round(ctx.rtlShare * 100),
      letters: { arabicScript: ctx.sc.ar, hebrew: ctx.sc.he, latin: ctx.sc.la },
      title: doc.title,
      alternates: doc.alternates.map((a) => ({ hreflang: a.hreflang, href: a.href })),
      canonical: doc.canonical,
      stylesheets: css.sheets || [],
      cssRules: (css.rules || []).length,
      rtlStylesheet: ctx.rtlSheet,
      network: opts.network ? { alternates: opts.network.alternates.map(({ alternates: _a, sheets: _s, utilities: _u, ...rest }) => rest) } : null,
    },
    categories,
    findings,
    passed,
  };
}

// Audit an HTML string. Reads only inline <style>; use auditTarget for linked CSS and network checks.
export async function audit(html, opts = {}) {
  const doc = parseHtml(html);
  const css = await gatherCss(doc, {}, opts);
  return auditDoc(doc, css, opts);
}

export async function auditTarget(target, opts = {}) {
  const loaded = await load(target, opts);
  const doc = parseHtml(loaded.html);
  const css = await gatherCss(doc, loaded, opts);
  let network = null;
  if (loaded.kind === 'url' && opts.alternates !== false && doc.alternates.length) {
    network = { alternates: await checkAlternates(doc, loaded, opts) };
  }
  const report = auditDoc(doc, css, {
    ...opts, target, url: loaded.url, requestUrl: loaded.requestUrl, status: loaded.status, header: loaded.headers, network,
  });
  report.facts.rendered = Boolean(loaded.rendered);
  if (loaded.status >= 400) report.error = `HTTP ${loaded.status}`;
  return { report, doc, loaded };
}

export { fetchText as _fetchText, guard as _guard };
