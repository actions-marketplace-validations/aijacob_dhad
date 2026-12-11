// Zero-dependency HTML reader tuned for direction and language checks.
// It is not a spec-complete parser. It walks tags and text in document order
// with an open-element stack, so for every piece of text it knows the nearest
// dir and lang attributes, whether a bidi isolate (bdi, bdo, or an inline
// element with its own dir) protects it, and which block it belongs to.

const VOID = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta',
  'param', 'source', 'track', 'wbr',
]);
const RAW = new Set(['script', 'style', 'noscript', 'template', 'textarea', 'svg', 'select', 'math', 'title']);
// Elements whose text is read as one paragraph by the bidi algorithm.
const BLOCK = new Set([
  'html', 'body', 'p', 'div', 'section', 'article', 'aside', 'main', 'header', 'footer', 'nav', 'form',
  'ul', 'ol', 'li', 'dl', 'dt', 'dd', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'td', 'th', 'caption',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'figure', 'figcaption', 'pre', 'address',
  'details', 'summary', 'fieldset', 'legend', 'dialog', 'center', 'hgroup', 'search', 'menu', 'option',
]);
const CLOSES_P = new Set([
  'p', 'div', 'section', 'article', 'aside', 'main', 'header', 'footer', 'nav', 'form', 'ul', 'ol',
  'dl', 'table', 'blockquote', 'figure', 'pre', 'hr', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'details', 'fieldset',
]);
// Elements a browser shows in italic by default.
const ITALIC = new Set(['i', 'em', 'cite', 'var', 'dfn', 'address']);
// Text inside these is read as a label: a button, a link, a heading.
const LABEL_TAGS = new Set(['a', 'button', 'label', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'summary', 'legend', 'option', 'th', 'caption', 'figcaption', 'li', 'p', 'td', 'dt', 'dd', 'blockquote']);

const ENTITIES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00A0', rsquo: '’', lsquo: '‘',
  rdquo: '”', ldquo: '“', ndash: '–', mdash: '—', hellip: '…', copy: '©',
  reg: '®', trade: '™', middot: '·', bull: '•', times: '×', laquo: '«',
  raquo: '»', lsaquo: '‹', rsaquo: '›', larr: '←', rarr: '→', harr: '↔',
  lrm: '\u200E', rlm: '\u200F', zwj: '\u200D', zwnj: '\u200C', shy: '\u00AD', deg: '°', euro: '€',
};

export function decode(s) {
  return String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);?/gi, (m, e) => {
    if (e[0] === '#') {
      const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      if (!Number.isFinite(code)) return m;
      // Browsers show U+FFFD for NUL, surrogates and anything past U+10FFFF.
      if (code === 0 || code > 0x10FFFF || (code >= 0xD800 && code <= 0xDFFF)) return '\uFFFD';
      return String.fromCodePoint(code);
    }
    if (!m.endsWith(';')) return m;
    const v = ENTITIES[e.toLowerCase()];
    return v === undefined ? m : v;
  });
}

export function parseAttrs(str = '') {
  const attrs = {};
  const re = /([^\s=/"'>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
  let m;
  while ((m = re.exec(str))) {
    const name = m[1].toLowerCase();
    const val = m[2] ?? m[3] ?? m[4] ?? '';
    if (!(name in attrs)) attrs[name] = decode(val);
  }
  return attrs;
}

const normDir = (v) => {
  const d = String(v ?? '').trim().toLowerCase();
  return d === 'ltr' || d === 'rtl' || d === 'auto' ? d : '';
};
const squash = (s) => s.replace(/[\s\u00A0]+/g, ' ').trim();

// Line number of an offset, computed lazily with a cached index of newlines.
function lineIndex(src) {
  const nl = [];
  for (let i = src.indexOf('\n'); i !== -1; i = src.indexOf('\n', i + 1)) nl.push(i);
  return (off) => {
    let lo = 0;
    let hi = nl.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (nl[mid] < off) lo = mid + 1; else hi = mid;
    }
    return lo + 1;
  };
}

const MAX_DEPTH = 512;

// Comments (<!-- -->), declarations (<!doctype>, <![CDATA[ ]]>) and processing
// instructions (<? ?>) replaced by spaces, newlines kept, so offsets and line
// numbers stay true. One pass; an unclosed comment runs to the end, as in a browser.
function blankMarkup(raw) {
  const parts = [];
  let i = 0;
  const blank = (a, b) => raw.slice(a, b).replace(/[^\n]/g, ' ');
  for (;;) {
    const at = raw.indexOf('<', i);
    if (at === -1) break;
    const next = raw[at + 1];
    let end = -1;
    if (raw.startsWith('<!--', at)) {
      const e = raw.indexOf('-->', at + 4);
      end = e === -1 ? raw.length : e + 3;
    } else if (next === '!') {
      const e = raw.indexOf('>', at + 2);
      end = e === -1 ? raw.length : e + 1;
    } else if (next === '?') {
      const e = raw.indexOf('>', at + 2);
      end = e === -1 ? raw.length : e + 1;
    }
    if (end === -1) { i = at + 1; continue; }
    parts.push(raw.slice(parts.pos ?? 0, at), blank(at, end));
    parts.pos = end;
    i = end;
  }
  parts.push(raw.slice(parts.pos ?? 0));
  return parts.join('');
}

// The next tag at or after "from", scanned the way a browser tokenizer does:
// quoted attribute values may contain ">", and a tag still open at the end of
// the input is dropped (m.eof). Linear in the input, unlike a regular expression,
// which rescans to the end for every "<" when a quote is never closed.
// Returns an array-like match: [full, name, attributes] with index and end.
function nextTag(src, from) {
  let i = from;
  for (;;) {
    i = src.indexOf('<', i);
    if (i === -1) return null;
    let j = i + 1;
    if (src[j] === '/') j++;
    if (/[a-zA-Z]/.test(src[j] || '')) break;
    i++;
  }
  let j = i + 1 + (src[i + 1] === '/' ? 1 : 0);
  const nameStart = j;
  while (j < src.length && /[a-zA-Z0-9:-]/.test(src[j])) j++;
  const name = src.slice(nameStart, j);
  const attrStart = j;
  const n = src.length;
  while (j < n) {
    const ch = src[j];
    if (ch === '>') {
      const m = [src.slice(i, j + 1), name, src.slice(attrStart, j)];
      m.index = i;
      m.end = j + 1;
      return m;
    }
    if (ch === '=') {
      j++;
      while (j < n && /\s/.test(src[j])) j++;
      const q = src[j];
      if (q === '"' || q === "'") {
        const close = src.indexOf(q, j + 1);
        if (close === -1) return { eof: true, index: i };
        j = close + 1;
      } else {
        while (j < n && !/[\s>]/.test(src[j])) j++;
      }
      continue;
    }
    j++;
  }
  return { eof: true, index: i };
}

export function parseHtml(html) {
  const raw = String(html);
  const ignores = new Set();
  for (const m of raw.matchAll(/<!--\s*dhad-ignore(?:-file)?\s+([^>]{0,500}?)-->/gi)) {
    for (const id of m[1].split(/[\s,]+/)) if (/^DH-[A-Z]\d{2}$/i.test(id)) ignores.add(id.toUpperCase());
  }
  // Blank out comments and declarations with spaces (newlines kept) so offsets and lines stay true.
  const src = blankMarkup(raw);
  const lineOf = lineIndex(src);

  const doc = {
    html: { lang: null, dir: null, line: 0, cls: '', id: '' },
    body: { lang: null, dir: null, cls: '', id: '' },
    title: '', titleLang: '', meta: {}, charset: '',
    canonical: '', alternates: [], stylesheets: [], styles: [], styleAttrs: [], fontLinks: [], jsonld: [],
    blocks: [], runs: [], labels: [], inputs: [], icons: [], italics: [], links: [], images: [],
    langAttrs: [], dirAttrs: [], tailwind: [], ignores: [...ignores],
    text: '',
  };

  const stack = []; // {tag, dir, lang, isoDir, block, attrs, label, line}
  const ctx = () => {
    let dir = '';
    let lang = '';
    let langFound = false;
    let isolated = false;
    let block = null;
    for (let i = stack.length - 1; i >= 0; i--) {
      const e = stack[i];
      if (!dir && e.dir) dir = e.dir;
      if (!langFound && e.lang !== null && e.lang !== undefined) { lang = e.lang; langFound = true; }
      if (!block && BLOCK.has(e.tag)) block = e.block;
      // An inline element with its own dir, or bdi/bdo, isolates its text from the block.
      if (!block && (e.tag === 'bdi' || e.tag === 'bdo' || e.dir)) isolated = true;
    }
    return { dir, lang, isolated, block };
  };

  // Ancestor chain (outermost first) for CSS selector matching.
  const ancestors = () => stack.map((e) => e.desc);
  const newBlock = (entry) => {
    const b = { tag: entry.tag, text: '', line: entry.line, dir: '', lang: '', attrs: entry.attrs, cls: entry.attrs.class || '', anc: ancestors() };
    const c = ctx();
    b.dir = entry.dir || c.dir;
    b.lang = entry.lang ?? c.lang;
    doc.blocks.push(b);
    return b;
  };

  let pendingSpace = false;
  const appendText = (rawText, at) => {
    const t = decode(rawText);
    if (!t.trim()) { pendingSpace = true; return; }
    const icon = stack.find((e) => e.icon);
    if (icon) { icon.icon.text += t; return; }
    const c = ctx();
    const line = lineOf(at);
    // Screen-reader-only text is not drawn, so it never shows a direction problem.
    const srOnly = stack.some((e) => e.srOnly);
    if (c.block && !srOnly) {
      c.block.text += (pendingSpace && c.block.text && !c.block.text.endsWith(' ') ? ' ' : '') + t;
    }
    doc.text += ` ${t}`;
    doc.runs.push({ text: squash(t), dir: c.dir, lang: c.lang, isolated: c.isolated, line, block: c.block, srOnly, start: at, end: at + rawText.length });
    for (const e of stack) if (e.label) e.label.text += (pendingSpace ? ' ' : '') + t;
    pendingSpace = false;
  };

  const popTo = (idx) => {
    while (stack.length > idx) finish(stack.pop());
  };
  const closeTag = (tag) => {
    for (let i = stack.length - 1; i >= 0; i--) {
      if (stack[i].tag === tag) { popTo(i); return; }
    }
  };

  function finish(e) {
    if (e.icon) {
      const name = squash(e.icon.text);
      if (/^(arrow_(forward|back)(_ios(_new)?)?|arrow_right_alt|chevron_(left|right)|navigate_(next|before)|east|west|keyboard_arrow_(left|right)|keyboard_double_arrow_(left|right)|trending_flat)$/.test(name)) {
        doc.icons.push({ name, cls: e.attrs.class || '', dir: e.icon.dir, line: e.line, svg: false });
      }
    }
    if (e.label) {
      const text = squash(e.label.text);
      if (text) doc.labels.push({ kind: e.tag, text, dir: e.label.dir, lang: e.label.lang, line: e.line, attrs: e.attrs, href: e.attrs.href ?? null, anc: e.anc });
      if (e.tag === 'a') doc.links.push({ text, href: e.attrs.href ?? '', hreflang: e.attrs.hreflang || '', lang: e.attrs.lang ?? null, ownDir: e.dir, dir: e.label.dir, line: e.line, cls: e.attrs.class || '', img: e.hasImg || null, pos: e.pos });
      if (ITALIC.has(e.tag)) doc.italics.push({ tag: e.tag, text, lang: e.label.lang, line: e.line });
    }
    if (e.block) e.block.text = squash(e.block.text);
  }

  let last = 0;
  let m;
  while ((m = nextTag(src, last))) {
    if (m.eof) { if (m.index > last) appendText(src.slice(last, m.index), last); last = src.length; break; }
    if (m.index > last) appendText(src.slice(last, m.index), last);
    last = m.end;
    const full = m[0];
    const tag = m[1].toLowerCase();
    const closing = full[1] === '/';
    const attrs = closing ? {} : parseAttrs(m[2]);
    const line = lineOf(m.index);
    // Where the start tag sits in the source, for dhad fix.
    const pos = { start: m.index, end: m.index + full.length, nameEnd: m.index + 1 + m[1].length };

    if (!closing && RAW.has(tag) && !full.endsWith('/>')) {
      const endRe = new RegExp(`</${tag}\\s*>`, 'ig');
      endRe.lastIndex = last;
      const end = endRe.exec(src);
      const inner = end ? src.slice(last, end.index) : src.slice(last);
      const innerAt = last;
      last = end ? endRe.lastIndex : src.length;
      const c = ctx();
      if (tag === 'title') {
        if (!doc.title) { doc.title = squash(decode(inner)); doc.titleLang = attrs.lang ?? c.lang; }
      } else if (tag === 'script') {
        if (/ld\+json/i.test(attrs.type || '')) doc.jsonld.push({ text: inner, line });
      } else if (tag === 'style') {
        doc.styles.push({ css: inner, line: lineOf(innerAt), media: attrs.media || '' });
      } else if (tag === 'select') {
        for (const o of inner.matchAll(/<option\b([^>]*)>([\s\S]*?)(?=<\/option|<option\b|$)/gi)) {
          const t = squash(decode(o[2].replace(/<[^>]*>/g, ' ')));
          if (t) doc.labels.push({ kind: 'option', text: t, dir: normDir(attrs.dir) || c.dir, lang: attrs.lang ?? c.lang, line, attrs: parseAttrs(o[1]) });
        }
        recordField(tag, attrs, line, c, pos);
      } else if (tag === 'textarea') {
        recordField(tag, attrs, line, c, pos);
      } else if (tag === 'svg') {
        const use = /<use\b[^>]*?(?:xlink:)?href\s*=\s*["']([^"']+)/i.exec(inner);
        recordIcon({ ...attrs, href: use ? use[1] : '' }, line, { ...c, dir: normDir(attrs.dir) || c.dir }, true);
      }
      continue;
    }

    if (closing) {
      if (!VOID.has(tag)) closeTag(tag);
      if (BLOCK.has(tag) || tag === 'br') pendingSpace = true;
      continue;
    }
    if (BLOCK.has(tag) || tag === 'br' || tag === 'img' || tag === 'input') pendingSpace = true;

    // Implicit end tags.
    if (CLOSES_P.has(tag)) {
      const p = stack.map((e) => e.tag).lastIndexOf('p');
      if (p !== -1 && stack.slice(p + 1).every((e) => !BLOCK.has(e.tag))) popTo(p);
    }
    if (tag === 'li' || tag === 'option' || tag === 'dt' || tag === 'dd') {
      const tags = stack.map((e) => e.tag);
      const same = tag === 'dt' || tag === 'dd' ? Math.max(tags.lastIndexOf('dt'), tags.lastIndexOf('dd')) : tags.lastIndexOf(tag);
      const list = Math.max(tags.lastIndexOf('ul'), tags.lastIndexOf('ol'), tags.lastIndexOf('dl'), tags.lastIndexOf('select'));
      if (same > list) popTo(same);
    }
    if ((tag === 'td' || tag === 'th' || tag === 'tr')) {
      const tags = stack.map((e) => e.tag);
      const cell = Math.max(tags.lastIndexOf('td'), tags.lastIndexOf('th'));
      const row = tags.lastIndexOf('tr');
      if (tag === 'tr' && row > tags.lastIndexOf('table')) popTo(row);
      else if (cell > row) popTo(cell);
    }

    const c = ctx();
    const ownDir = 'dir' in attrs ? normDir(attrs.dir) : '';
    const ownLang = 'lang' in attrs ? attrs.lang.trim() : ('xml:lang' in attrs ? attrs['xml:lang'].trim() : null);
    if ('dir' in attrs) doc.dirAttrs.push({ tag, value: attrs.dir, line });
    if (ownLang !== null) doc.langAttrs.push({ tag, value: ownLang, line });
    if (attrs.style) doc.styleAttrs.push({ css: attrs.style, tag, line, dir: ownDir || c.dir, lang: ownLang ?? c.lang });
    if (attrs.class && /(^|[\s:])!?-?(?:m[lr]|p[lr]|left|right|text-(?:left|right)|float-(?:left|right)|rounded-[lr]|rounded-[tb][lr]|border-[lr])(?:-|\s|$)/.test(attrs.class)) {
      doc.tailwind.push({ cls: attrs.class, tag, line, dir: ownDir || c.dir });
    }

    if (tag === 'head' && !doc.headPos) doc.headPos = pos;
    if (tag === 'html') {
      doc.html = { lang: ownLang, dir: 'dir' in attrs ? attrs.dir : null, line, cls: attrs.class || '', id: attrs.id || '', pos };
    }
    if (tag === 'body') doc.body = { lang: ownLang, dir: 'dir' in attrs ? attrs.dir : null, cls: attrs.class || '', id: attrs.id || '' };
    if (tag === 'meta') {
      const key = (attrs.name || attrs.property || attrs['http-equiv'] || '').toLowerCase();
      if (key) doc.meta[key] = attrs.content ?? '';
      if (attrs.charset) doc.charset = attrs.charset.toLowerCase();
      if (key === 'content-type') {
        const cs = /charset=([\w-]+)/i.exec(attrs.content || '');
        if (cs && !doc.charset) doc.charset = cs[1].toLowerCase();
      }
    }
    if (tag === 'link') {
      const rel = (attrs.rel || '').toLowerCase().split(/\s+/);
      const href = attrs.href || '';
      if (rel.includes('stylesheet')) doc.stylesheets.push({ href, media: attrs.media || '', line });
      if (rel.includes('canonical') && !doc.canonical) doc.canonical = href;
      if (rel.includes('alternate') && 'hreflang' in attrs) doc.alternates.push({ hreflang: attrs.hreflang, href, line });
      if (/fonts\.googleapis\.com|fonts\.bunny\.net|api\.fontshare\.com/i.test(href)) doc.fontLinks.push(href);
    }
    if (tag === 'img') {
      doc.images.push({ src: attrs.src || attrs['data-src'] || '', alt: attrs.alt ?? null, dir: ownDir || c.dir, lang: ownLang ?? c.lang, line, cls: attrs.class || '' });
      const parentA = [...stack].reverse().find((e) => e.tag === 'a');
      if (parentA) parentA.hasImg = { src: attrs.src || attrs['data-src'] || '', alt: attrs.alt || '' };
    }
    if (tag === 'input') recordField(tag, attrs, line, { ...c, dir: ownDir || c.dir, lang: ownLang ?? c.lang }, pos);
    if (tag === 'i' || tag === 'span' || tag === 'em' || tag === 'img') recordIcon(attrs, line, { ...c, dir: ownDir || c.dir });

    for (const a of ['aria-label', 'title']) {
      if (attrs[a] && tag !== 'html' && tag !== 'link' && tag !== 'abbr') {
        doc.labels.push({ kind: a, text: squash(attrs[a]), dir: ownDir || c.dir, lang: ownLang ?? c.lang, line, attrs });
      }
    }

    if (VOID.has(tag) || full.endsWith('/>')) continue;
    // Chrome's parser stops nesting at 512 levels; deeper elements become siblings.
    // Capping here keeps hostile input linear.
    if (stack.length >= MAX_DEPTH) continue;
    const entry = { tag, dir: ownDir, lang: ownLang, attrs, line, pos, desc: { tag, id: attrs.id || '', classes: new Set(String(attrs.class || '').split(/\s+/).filter(Boolean)) } };
    entry.anc = ancestors();
    if (/(^|\s)(sr-only|visually-hidden|screen-reader-text|screen-reader-only|screenreader|a11y-hidden|element-invisible|offscreen)(\s|$)/.test(attrs.class || '')) entry.srOnly = true;
    if (/(^|\s)material-(icons|symbols)[\w-]*/.test(attrs.class || '')) entry.icon = { text: '', dir: ownDir || c.dir };
    else if (LABEL_TAGS.has(tag) || ITALIC.has(tag)) entry.label = { text: '', dir: ownDir || c.dir, lang: ownLang ?? c.lang };
    if (BLOCK.has(tag)) entry.block = newBlock(entry);
    stack.push(entry);
  }
  if (last < src.length) appendText(src.slice(last), last);
  popTo(0);

  function recordField(tag, attrs, line, c, pos) {
    const type = tag === 'input' ? (attrs.type || 'text').toLowerCase() : tag;
    if (type === 'hidden') return;
    const field = {
      tag, type, name: attrs.name || '', ownDir: normDir(attrs.dir), dir: normDir(attrs.dir) || c.dir,
      lang: attrs.lang ?? c.lang, placeholder: squash(attrs.placeholder || ''), inputmode: attrs.inputmode || '',
      autocomplete: attrs.autocomplete || '', pattern: attrs.pattern ?? null, line, pos,
    };
    doc.inputs.push(field);
    if (field.placeholder) doc.labels.push({ kind: 'placeholder', text: field.placeholder, dir: field.dir, lang: field.lang, line, attrs });
    if ((type === 'submit' || type === 'button') && attrs.value) doc.labels.push({ kind: 'button', text: squash(attrs.value), dir: field.dir, lang: field.lang, line, attrs });
  }

  function recordIcon(attrs, line, c, svg = false) {
    const cls = `${attrs.class || ''} ${attrs['data-lucide'] || ''} ${attrs['data-icon'] || ''} ${attrs.icon || ''} ${attrs.href || ''} ${attrs['xlink:href'] || ''} ${attrs.src ? attrs.src.replace(/^.*\//, '').replace(/\.\w+$/, '') : ''}`;
    if (!/(arrow|chevron|angle|caret|long-arrow|next|prev|forward|back)/i.test(cls)) return;
    const m = /(?:^|[\s#:_/-])((?:long-)?(?:arrow|chevron|angle|caret)s?)[-_](?:(?:circle|double|square|small|alt|narrow|thin|long|sm)[-_])?(left|right|forward|back|next|prev(?:ious)?)(?![a-z])/i.exec(cls)
      || /(?:^|[\s#:_-])(arrow|chevron|angle|caret)(left|right)\b/i.exec(cls)
      || /(?:^|[\s#:_-])(navigate)[-_](next|before)\b/i.exec(cls);
    if (!m) return;
    doc.icons.push({ name: m[0].trim().replace(/^[#:_/-]/, ''), cls: attrs.class || '', dir: c.dir, line, svg });
  }

  doc.text = squash(doc.text);
  return doc;
}
