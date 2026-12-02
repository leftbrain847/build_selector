#!/usr/bin/env node
// Reads the Agentic Builds homepage and writes data/built.json: every build already shipped (slug, title, sprint day).
// The selector marks a backlog idea as built when its id or one of its `aka` slugs is in that list, so nothing
// about "what's built" is kept by hand.
//   node scripts/sync_builds.mjs [url-or-file]     default: the live homepage
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SOURCE = 'https://leftbrain847.github.io/';
const TILE = /<a\b[^>]*\bclass="tile"[^>]*>/g;
const attr = (tag, name) => {
  const m = tag.match(new RegExp(`\\b${name}="([^"]*)"`));
  return m ? m[1].replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'") : null;
};

// One entry per build slug (a build can appear on several shelves).
export function parseBuilds(html) {
  const out = new Map();
  for (const tag of html.match(TILE) ?? []) {
    const slug = (attr(tag, 'href') ?? '').match(/^builds\/([a-z0-9_]+)\/?$/)?.[1];
    if (!slug || out.has(slug)) continue;
    out.set(slug, { slug, title: attr(tag, 'data-title') ?? slug, sprint: attr(tag, 'data-sprint') });
  }
  return [...out.values()].sort((a, b) => a.slug.localeCompare(b.slug));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const src = process.argv[2] ?? SOURCE;
  const html = /^https?:/.test(src) ? await (await fetch(src)).text() : readFileSync(src, 'utf8');
  const builds = parseBuilds(html);
  if (!builds.length) throw new Error(`no build tiles found in ${src}; the homepage markup may have changed`);
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  writeFileSync(join(root, 'data/built.json'), JSON.stringify({ source: SOURCE, builds }, null, 2) + '\n');
  console.log(`${builds.length} builds -> data/built.json`);
}
