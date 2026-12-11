// Small CSS reader: enough to find physical (left/right) declarations, RTL
// overrides, font stacks and letter-spacing, with source offsets so the
// logical codemod can rewrite declarations in place. Not a full CSS parser.

const blankComments = (css) => css.replace(/\/\*[\s\S]*?(\*\/|$)/g, (c) => c.replace(/[^\n]/g, ' '));

// Selectors written for RTL (WordPress rtl.css, :dir(), [dir=rtl], .rtl, :lang(ar)).
export const RTL_SCOPE = /\[\s*dir\s*[~|^$*]?=\s*["']?rtl|:dir\(\s*rtl\s*\)|(^|[\s,>+~])(html|body)?\.rtl\b|\.is-rtl\b|\.dir-rtl\b|:lang\(\s*(ar|fa|he|ur)|\[\s*lang\s*[|^~*]?=\s*["']?(ar|fa|he|ur)|\[dir=["']?ltr|:dir\(\s*ltr\s*\)/i;

function splitTop(str, sep) {
  const out = [];
  let depth = 0;
  let quote = '';
  let start = 0;
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (quote) { if (ch === quote && str[i - 1] !== '\\') quote = ''; continue; }
    if (ch === '"' || ch === "'") quote = ch;
    else if (ch === '(') depth++;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    else if (ch === sep && depth === 0) { out.push([str.slice(start, i), start]); start = i + 1; }
  }
  out.push([str.slice(start), start]);
  return out;
}

export function parseDecls(body, base = 0) {
  const decls = [];
  for (const [part, at] of splitTop(body, ';')) {
    const colon = part.indexOf(':');
    if (colon === -1) continue;
    const prop = part.slice(0, colon).trim().toLowerCase();
    if (!prop || /[{}]/.test(prop)) continue;
    let value = part.slice(colon + 1).trim();
    const important = /!\s*important\s*$/i.test(value);
    value = value.replace(/!\s*important\s*$/i, '').trim();
    const lead = part.length - part.trimStart().length;
    decls.push({ prop, value, important, start: base + at + lead, end: base + at + part.trimEnd().length });
  }
  return decls;
}

// Returns { rules: [{selector, decls, start, line, media, rtl}], fontFaces: [{family, range}], imports: [href] }
export function parseCss(input, { file = '', line: baseLine = 1 } = {}) {
  const css = blankComments(String(input));
  const rules = [];
  const fontFaces = [];
  const imports = [];
  const nl = [];
  for (let i = css.indexOf('\n'); i !== -1; i = css.indexOf('\n', i + 1)) nl.push(i);
  const lineAt = (off) => {
    let lo = 0;
    let hi = nl.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (nl[mid] < off) lo = mid + 1; else hi = mid; }
    return baseLine + lo;
  };

  const findClose = (from) => {
    let depth = 1;
    let quote = '';
    for (let i = from; i < css.length; i++) {
      const ch = css[i];
      if (quote) { if (ch === quote && css[i - 1] !== '\\') quote = ''; continue; }
      if (ch === '"' || ch === "'") quote = ch;
      else if (ch === '{') depth++;
      else if (ch === '}' && --depth === 0) return i;
    }
    return css.length;
  };

  // Nesting deeper than this is not real CSS; it is skipped so hostile input cannot overflow the stack.
  const MAX_NEST = 24;
  function walk(from, to, media, parentSel, depth = 0) {
    let i = from;
    while (i < to) {
      const open = css.indexOf('{', i);
      const semi = css.indexOf(';', i);
      if (open === -1 || open >= to) {
        // Trailing declarations inside a nested rule are handled by the caller.
        const tail = css.slice(i, to);
        for (const m of tail.matchAll(/@import\s+(?:url\()?\s*["']?([^"')\s;]+)/gi)) imports.push(m[1]);
        return;
      }
      // At-rule statements such as @import or @charset end with ';' before any '{'.
      const head = css.slice(i, open);
      if (semi !== -1 && semi < open && /^\s*@/.test(css.slice(i, semi + 1))) {
        const stmt = css.slice(i, semi);
        const imp = /@import\s+(?:url\()?\s*["']?([^"')\s;]+)/i.exec(stmt);
        if (imp) imports.push(imp[1]);
        i = semi + 1;
        continue;
      }
      const close = findClose(open + 1);
      const prelude = head.trim();
      if (/^@font-face\b/i.test(prelude)) {
        const ds = parseDecls(css.slice(open + 1, close), open + 1);
        const fam = ds.find((d) => d.prop === 'font-family');
        const range = ds.find((d) => d.prop === 'unicode-range');
        if (fam) fontFaces.push({ family: fam.value.replace(/["']/g, '').trim().toLowerCase(), range: range ? range.value : '' });
      } else if (/^@(media|supports|layer|container|document|scope)\b/i.test(prelude)) {
        if (depth < MAX_NEST) walk(open + 1, close, `${media} ${prelude}`.trim(), parentSel, depth + 1);
      } else if (/^@/.test(prelude)) {
        // @keyframes, @page, @property and friends: skip.
      } else {
        // Strip any leading declarations that belong to the parent (CSS nesting).
        const selector = prelude.replace(/^[\s\S]*;/, '').trim();
        // CSS nesting: every child selector is combined with every parent selector.
        const sel = parentSel
          ? splitTop(parentSel, ',').flatMap(([p]) => splitTop(selector, ',').map(([c]) => (c.includes('&') ? c.replace(/&/g, p.trim()) : `${p.trim()} ${c.trim()}`))).join(', ')
          : selector;
        const body = css.slice(open + 1, close);
        let flat = body;
        if (body.includes('{')) {
          // Nested rules: keep only this rule's own declarations, recurse into children.
          if (depth < MAX_NEST) walk(open + 1, close, media, sel, depth + 1);
          flat = body.replace(/[^;{}]*\{[^{}]*\}/g, (s) => s.replace(/[^\n]/g, ' '));
        }
        rules.push({
          selector: sel.replace(/\s+/g, ' '),
          decls: parseDecls(flat, open + 1),
          start: i + (head.length - head.trimStart().length),
          line: lineAt(open),
          file,
          media,
          rtl: RTL_SCOPE.test(sel) || /\bdir\s*=\s*rtl\b/i.test(media),
        });
      }
      i = close + 1;
    }
  }
  walk(0, css.length, '', '');
  return { rules, fontFaces, imports, source: css };
}

export function familiesOf(value) {
  return value.split(',').map((f) => f.replace(/["']/g, '').trim().toLowerCase()).filter(Boolean);
}

// ---------------------------------------------------------------------------
// Physical utility classes (Tailwind, Bootstrap 4). Values only, so a custom
// class such as "right-wrapper" is not mistaken for one.

const UV = '(?:\\d+(?:\\.\\d+)?|\\d+\\/\\d+|px|auto|full|screen|\\[[^\\]]+\\])';
const PHYS_UTIL = new RegExp(`^-?(?:m[lr]|p[lr]|left|right)-${UV}$|^text-(?:left|right)$|^float-(?:left|right)$|^rounded-(?:[lr]|[tb][lr])(?:-(?:none|sm|md|lg|xl|2xl|3xl|full|\\[[^\\]]+\\]))?$|^border-[lr](?:-\\d+)?$`);

// Physical utility tokens on one element that actually point one way. Mirrored
// pairs (left-0 right-0, mx written as ml-4 mr-4) and centering (left-1/2 with
// -translate-x-1/2) are dropped. Returns [] when the element has rtl:/ltr: variants.
export function physicalUtilities(classAttr) {
  const toks = String(classAttr || '').split(/\s+/).filter(Boolean);
  if (toks.some((k) => /^(rtl|ltr):/.test(k))) return [];
  const bare = toks.map((k) => k.replace(/^(?:[a-z0-9-]+:)*!?/, ''));
  const set = new Set(bare);
  // The token that mirrors k: ml-4 and mr-4, left-0 and right-0, rounded-tl and rounded-tr.
  const swap = { l: 'r', r: 'l', left: 'right', right: 'left' };
  const mate = (k) => k
    .replace(/^(-?(?:m|p))([lr])-/, (m0, a, b) => `${a}${swap[b]}-`)
    .replace(/^(-?)(left|right)-/, (m0, a, b) => `${a}${swap[b]}-`)
    .replace(/^(rounded-[tb]?)([lr])(?=-|$)/, (m0, a, b) => `${a}${swap[b]}`)
    .replace(/^(border-)([lr])(?=-|$)/, (m0, a, b) => `${a}${swap[b]}`);
  const centered = set.has('-translate-x-1/2') || set.has('translate-x-[-50%]');
  return bare.filter((k) => PHYS_UTIL.test(k) && !set.has(mate(k)) && !(centered && /^left-1\/2$|^right-1\/2$/.test(k)));
}

// ---------------------------------------------------------------------------
// Physical to logical properties.

const PROP_MAP = {
  'margin-left': 'margin-inline-start',
  'margin-right': 'margin-inline-end',
  'padding-left': 'padding-inline-start',
  'padding-right': 'padding-inline-end',
  'border-left': 'border-inline-start',
  'border-right': 'border-inline-end',
  'border-left-width': 'border-inline-start-width',
  'border-right-width': 'border-inline-end-width',
  'border-left-style': 'border-inline-start-style',
  'border-right-style': 'border-inline-end-style',
  'border-left-color': 'border-inline-start-color',
  'border-right-color': 'border-inline-end-color',
  'border-top-left-radius': 'border-start-start-radius',
  'border-top-right-radius': 'border-start-end-radius',
  'border-bottom-left-radius': 'border-end-start-radius',
  'border-bottom-right-radius': 'border-end-end-radius',
  left: 'inset-inline-start',
  right: 'inset-inline-end',
  'scroll-margin-left': 'scroll-margin-inline-start',
  'scroll-margin-right': 'scroll-margin-inline-end',
  'scroll-padding-left': 'scroll-padding-inline-start',
  'scroll-padding-right': 'scroll-padding-inline-end',
};
const VALUE_PROPS = {
  'text-align': { left: 'start', right: 'end' },
  float: { left: 'inline-start', right: 'inline-end' },
  clear: { left: 'inline-start', right: 'inline-end' },
};
export const PHYSICAL = new Set([...Object.keys(PROP_MAP), ...Object.keys(VALUE_PROPS)]);

const PAIR = {
  'margin-left': 'margin-right', 'margin-right': 'margin-left',
  'padding-left': 'padding-right', 'padding-right': 'padding-left',
  'border-left': 'border-right', 'border-right': 'border-left',
  'border-left-width': 'border-right-width', 'border-right-width': 'border-left-width',
  'border-left-style': 'border-right-style', 'border-right-style': 'border-left-style',
  'border-left-color': 'border-right-color', 'border-right-color': 'border-left-color',
  left: 'right', right: 'left',
  'scroll-margin-left': 'scroll-margin-right', 'scroll-margin-right': 'scroll-margin-left',
  'scroll-padding-left': 'scroll-padding-right', 'scroll-padding-right': 'scroll-padding-left',
  'border-top-left-radius': 'border-top-right-radius', 'border-top-right-radius': 'border-top-left-radius',
  'border-bottom-left-radius': 'border-bottom-right-radius', 'border-bottom-right-radius': 'border-bottom-left-radius',
};

// Why a physical declaration is safe to leave alone, or '' when it is directional.
export function physicalExempt(decl, decls) {
  const { prop } = decl;
  const value = decl.value.toLowerCase();
  if (VALUE_PROPS[prop]) {
    return VALUE_PROPS[prop][value] ? '' : 'not left or right';
  }
  if (!PROP_MAP[prop]) return 'not physical';
  const mate = PAIR[prop] && decls.find((d) => d.prop === PAIR[prop]);
  if (mate && mate.value.toLowerCase().replace(/\s+/g, '') === value.replace(/\s+/g, '')) return 'mirrored pair';
  if ((prop === 'left' || prop === 'right') && /^(50%|calc\(50%)/.test(value)
    && decls.some((d) => /transform|translate/.test(d.prop) && /translate(x|3d)?\(\s*-50%/i.test(d.value))) return 'centered';
  // Keywords that switch the side off. "auto" only does that for left/right;
  // margin-left:auto pushes a flex item to the right, so it is directional.
  // A lone zero is directional too: padding-left:0 on a list does not remove
  // the indent of an RTL list, which sits on the right.
  if (/^(inherit|initial|unset|revert|revert-layer|none)$/.test(value)) return 'reset';
  if (value === 'auto' && (prop === 'left' || prop === 'right')) return 'reset';
  return '';
}

// Four-value margin/padding shorthands with different left and right: cannot be
// mapped to a single logical property, so they are reported, never rewritten.
export function asymmetricShorthand(decl) {
  if (decl.prop !== 'margin' && decl.prop !== 'padding' && decl.prop !== 'inset' && decl.prop !== 'border-width' && decl.prop !== 'border-radius') return false;
  if (/var\(|calc\(|\//.test(decl.value)) return false;
  const parts = decl.value.trim().split(/\s+/);
  if (decl.prop === 'border-radius') return parts.length >= 2 && parts.length <= 4 && (parts.length === 4 ? parts[0] !== parts[1] || parts[2] !== parts[3] : parts.length === 2 ? false : parts[0] !== parts[1]);
  return parts.length === 4 && parts[1] !== parts[3];
}

// Rewrite physical declarations to logical ones. Rules that are already scoped
// to a direction ([dir=rtl], .rtl, :dir()) are left untouched: flipping them
// would undo the override. Returns { css, changes: [{line, from, to}], skipped: [...] }.
export function toLogical(input, { file = '' } = {}) {
  const src = String(input);
  const { rules } = parseCss(src, { file });
  const edits = [];
  const skipped = [];
  for (const r of rules) {
    for (const d of r.decls) {
      if (!PHYSICAL.has(d.prop)) {
        if (asymmetricShorthand(d)) skipped.push({ line: r.line, selector: r.selector, decl: `${d.prop}: ${d.value}`, why: 'four-value shorthand with different left and right; split it into block and inline-start/end by hand' });
        continue;
      }
      if (r.rtl) { skipped.push({ line: r.line, selector: r.selector, decl: `${d.prop}: ${d.value}`, why: 'rule is already scoped to a direction' }); continue; }
      const exempt = physicalExempt(d, r.decls);
      if (exempt === 'centered') { skipped.push({ line: r.line, selector: r.selector, decl: `${d.prop}: ${d.value}`, why: 'centered with translateX(-50%); converting it would push the element off-center in RTL' }); continue; }
      // A reset such as "right: auto" stays physical unless its mate is converted: then
      // "inset-inline-start: 0" and a physical "right: auto" would both set "right" in RTL.
      if (exempt === 'reset') {
        const mate = PAIR[d.prop] && r.decls.find((x) => x.prop === PAIR[d.prop]);
        if (!mate || physicalExempt(mate, r.decls) === 'reset' || physicalExempt(mate, r.decls) === 'centered') continue;
      } else if (exempt && exempt !== 'mirrored pair') continue;
      const text = src.slice(d.start, d.end);
      let next;
      if (PROP_MAP[d.prop]) {
        next = text.replace(/^(\s*)[\w-]+/, (m0, ws) => ws + PROP_MAP[d.prop]);
      } else {
        const to = VALUE_PROPS[d.prop][d.value.toLowerCase()];
        next = text.replace(/:\s*(left|right)\b/i, (m0) => m0.replace(/left|right/i, to));
      }
      if (next !== text) edits.push({ start: d.start, end: d.end, text: next, line: r.line, from: text.trim(), to: next.trim() });
    }
  }
  edits.sort((a, b) => b.start - a.start);
  let out = src;
  for (const e of edits) out = out.slice(0, e.start) + e.text + out.slice(e.end);
  return { css: out, changes: edits.reverse().map(({ line, from, to }) => ({ line, from, to })), skipped };
}
