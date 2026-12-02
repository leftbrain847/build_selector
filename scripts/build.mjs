#!/usr/bin/env node
// Builds one self-contained page: dist/index.html, with config, ideas and scoring inlined. No network at runtime.
//   node scripts/build.mjs [outFile]
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');
// Inline JSON safely inside <script>: escape "<" so no value can close the tag.
const inline = (obj) => JSON.stringify(obj).replace(/</g, '\\u003c');

export function buildPage() {
  const config = JSON.parse(read('config/selector.config.json'));
  const ideas = JSON.parse(read('data/ideas.json'));
  const built = JSON.parse(read('data/built.json'));
  const score = read('src/score.mjs').replace(/^export /gm, '');
  return read('src/page.html')
    .replace('/*__CONFIG__*/null', () => inline(config))
    .replace('/*__IDEAS__*/null', () => inline(ideas))
    .replace('/*__BUILT__*/null', () => inline(built))
    .replace('/*__SCORE__*/', () => score);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = resolve(process.argv[2] ?? join(root, 'dist/index.html'));
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, buildPage());
  console.log(`wrote ${out}`);
}
