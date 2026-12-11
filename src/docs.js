import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));

// rules.md lives in skills/dhad/references in the repo and the npm package, and
// in references/ next to SKILL.md in the standalone skill bundle.
export function rulesDoc() {
  for (const p of [path.join(HERE, '..', 'skills', 'dhad', 'references', 'rules.md'), path.join(HERE, '..', 'references', 'rules.md')]) {
    if (existsSync(p)) return p;
  }
  throw new Error('rules.md not found next to dhad');
}

export function ruleSection(doc, id) {
  const clean = String(id).toUpperCase().replace(/[^A-Z0-9-]/g, '');
  const m = new RegExp(`^### ${clean}\\b[\\s\\S]*?(?=^### |^## |(?![\\s\\S]))`, 'm').exec(doc);
  return m ? m[0].trim() : '';
}
