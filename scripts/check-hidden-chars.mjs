#!/usr/bin/env node
// Fails when source or docs contain invisible or bidi control characters
// (they hide what code and text really say). Write them as \u escapes instead.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';

const ROOTS = ['src', 'bin', 'test', 'skills', 'scripts', 'docs', 'examples', 'commands', '.github', 'README.md', 'CHANGELOG.md', 'CONTRIBUTING.md', 'SECURITY.md', 'AGENTS.md', 'action.yml'];
const BAD = /[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/u;
const TEXT = /\.(m?js|json|md|ya?ml|html|css|txt)$/i;
let found = 0;
const walk = (p) => {
  const st = statSync(p, { throwIfNoEntry: false });
  if (!st) return;
  if (st.isDirectory()) { for (const f of readdirSync(p)) if (f !== 'node_modules') walk(path.join(p, f)); return; }
  if (!TEXT.test(p)) return;
  readFileSync(p, 'utf8').split('\n').forEach((line, i) => {
    const m = BAD.exec(line);
    if (m) { found++; console.log(`${p}:${i + 1}  U+${m[0].codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}`); }
  });
};
ROOTS.forEach(walk);
if (found) { console.error(`${found} hidden character${found > 1 ? 's' : ''}: write them as \\u escapes`); process.exit(1); }
console.log('no hidden or bidi control characters');
