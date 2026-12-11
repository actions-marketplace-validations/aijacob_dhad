#!/usr/bin/env node
// Builds dist/dhad-skill.zip: the standalone Claude skill (SKILL.md at the top,
// references, and the CLI it runs as scripts/dhad.js). Pure Node, so it works
// the same on Windows, macOS and Linux. Usage: node scripts/build-skill.mjs [out.zip]

import { readFileSync, readdirSync, statSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateRawSync } from 'node:zlib';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.resolve(process.argv[2] || path.join(ROOT, 'dist', 'dhad-skill.zip'));

const files = [];
const add = (from, to) => files.push({ name: `dhad/${to}`, data: readFileSync(path.join(ROOT, from)) });
const walk = (dir, to) => {
  for (const f of readdirSync(path.join(ROOT, dir)).sort()) {
    const rel = path.join(dir, f);
    if (statSync(path.join(ROOT, rel)).isDirectory()) walk(rel, `${to}/${f}`);
    else add(rel, `${to}/${f}`);
  }
};
add('skills/dhad/SKILL.md', 'SKILL.md');
walk('skills/dhad/references', 'references');
// The CLI goes in scripts/, not bin/: Claude refuses uploads with files in a bin/ folder.
walk('bin', 'scripts');
walk('src', 'src');
add('LICENSE', 'LICENSE');
const pkg = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
// The bundle only needs ESM; no dev tooling.
files.push({ name: 'dhad/package.json', data: Buffer.from(`${JSON.stringify({ name: pkg.name, version: pkg.version, type: 'module', license: pkg.license }, null, 2)}\n`) });

// ---- minimal zip writer (deflate), enough for a skill bundle
const CRC = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (buf) => { let c = 0xFFFFFFFF; for (const b of buf) c = CRC[(c ^ b) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
const DOS_TIME = 0; // fixed timestamp (1980-01-01) so builds are reproducible
const DOS_DATE = (0 << 9) | (1 << 5) | 1;
const locals = [];
const centrals = [];
let offset = 0;
for (const f of files) {
  const name = Buffer.from(f.name, 'utf8');
  const comp = deflateRawSync(f.data, { level: 9 });
  const crc = crc32(f.data);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6); local.writeUInt16LE(8, 8);
  local.writeUInt16LE(DOS_TIME, 10); local.writeUInt16LE(DOS_DATE, 12); local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(comp.length, 18); local.writeUInt32LE(f.data.length, 22); local.writeUInt16LE(name.length, 26); local.writeUInt16LE(0, 28);
  locals.push(local, name, comp);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(0x0800, 8); central.writeUInt16LE(8, 10);
  central.writeUInt16LE(DOS_TIME, 12); central.writeUInt16LE(DOS_DATE, 14); central.writeUInt32LE(crc, 16); central.writeUInt32LE(comp.length, 20);
  central.writeUInt32LE(f.data.length, 24); central.writeUInt16LE(name.length, 28); central.writeUInt32LE(offset, 42);
  centrals.push(central, name);
  offset += 30 + name.length + comp.length;
}
const cdSize = centrals.reduce((s, b) => s + b.length, 0);
const end = Buffer.alloc(22);
end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
end.writeUInt32LE(cdSize, 12); end.writeUInt32LE(offset, 16);
mkdirSync(path.dirname(out), { recursive: true });
writeFileSync(out, Buffer.concat([...locals, ...centrals, end]));
process.stdout.write(`${path.relative(process.cwd(), out)}: ${files.length} files, dhad ${pkg.version}\n`);
