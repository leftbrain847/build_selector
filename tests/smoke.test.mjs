import { test } from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { evaluate, failedGates, hoursLeft, rank, weightsFor } from '../src/score.mjs';
import { buildPage } from '../scripts/build.mjs';

const cfg = JSON.parse(readFileSync(new URL('../config/selector.config.json', import.meta.url)));
const { ideas } = JSON.parse(readFileSync(new URL('../data/ideas.json', import.meta.url)));
const base = (o = {}) => ({
  id: 'x', lane: 'use', min_hours: 1, gates: { fresh_purpose: true, public_safe: true },
  scores: { compounding: 0, repeat_use: 0, work_transfer: 0, depth: 0, market: 0, hands_off_money: 0, launch_ready: 0 }, ...o,
});

test('every seeded idea is valid against the config', () => {
  const ids = new Set();
  for (const i of ideas) {
    assert.ok(!ids.has(i.id), `duplicate ${i.id}`); ids.add(i.id);
    assert.doesNotThrow(() => evaluate(cfg, i), i.id);
  }
});

test('lane doubles its factors', () => {
  const w = weightsFor(cfg, 'money');
  assert.equal(w.market, cfg.factors.market.weight * cfg.laneMultiplier);
  assert.equal(w.repeat_use, cfg.factors.repeat_use.weight);
  assert.equal(weightsFor(cfg, 'money', { market: 0 }).market, 0);
});

test('score is 0-100 and all-max is 100', () => {
  const max = Object.fromEntries(Object.keys(cfg.factors).map((k) => [k, cfg.scale]));
  assert.equal(evaluate(cfg, base({ scores: max })).score, 100);
  assert.equal(evaluate(cfg, base()).score, 0);
});

test('same scores rank differently by lane', () => {
  const s = { ...base().scores, repeat_use: 3 };
  assert.ok(evaluate(cfg, base({ lane: 'use', scores: s })).score > evaluate(cfg, base({ lane: 'money', scores: s })).score);
});

test('gates: reused engine is fine, stale purpose and over-time slices are not', () => {
  assert.deepEqual(failedGates(cfg, base(), 2), []);
  assert.deepEqual(failedGates(cfg, base({ min_hours: 3 }), 2), ['fits_tonight']);
  assert.deepEqual(failedGates(cfg, base({ gates: { public_safe: true } }), 2), ['fresh_purpose']);
});

test('rejects out-of-range scores and unknown lanes', () => {
  assert.throws(() => evaluate(cfg, base({ scores: { ...base().scores, depth: 4 } })), /depth/);
  assert.throws(() => evaluate(cfg, base({ lane: 'nope' })), /lane/);
});

test('eligible ideas rank first; taste then effort break ties', () => {
  const a = base({ id: 'a', self: { taste: 1, effort: 1 } });
  const b = base({ id: 'b', self: { taste: 3, effort: 3 } });
  const c = base({ id: 'c', self: { taste: 3, effort: 0 } });
  const blocked = base({ id: 'z', min_hours: 9, scores: { ...base().scores, repeat_use: 3 } });
  assert.deepEqual(rank(cfg, [a, blocked, b, c], { windowHours: 2 }).map((r) => r.id), ['c', 'b', 'a', 'z']);
});

test('hours left counts down to midnight Eastern', () => {
  assert.equal(hoursLeft(cfg, new Date('2026-12-02T03:00:00Z')), 2); // 10pm ET
  assert.equal(hoursLeft(cfg, new Date('2026-12-02T04:30:00Z')), 0.5);
});

test('tonight: the seeded backlog picks the selector', () => {
  assert.equal(rank(cfg, ideas, { windowHours: 1 })[0].id, 'build_selector');
});

test('built page is self-contained and its script runs', () => {
  const html = buildPage();
  assert.ok(!/(src|href)=["']?https?:/i.test(html), 'no external loads');
  assert.ok(!html.includes('/*__'), 'all placeholders filled');
  const js = html.match(/<script>([\s\S]*)<\/script>/)[1];
  const calls = [];
  const stub = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => '' : stub()), apply: () => stub(), set: () => true });
  const ctx = { document: stub(), localStorage: { getItem: () => null, setItem: () => {} }, Option: function () {}, Intl, Date, JSON, Math, Number, Object, Set, Infinity, console: { log: (m) => calls.push(m) } };
  assert.doesNotThrow(() => vm.runInNewContext(js, ctx));
});

import { parseBuilds } from '../scripts/sync_builds.mjs';
import { builtAs } from '../src/score.mjs';
const { builds } = JSON.parse(readFileSync(new URL('../data/built.json', import.meta.url)));

test('parses build tiles from the Agentic Builds homepage, one per slug', () => {
  const html = '<a class="tile" href="builds/crunchy/" data-sprint="2026-11-18" data-title="Crunchy &amp; co">x</a>'
    + '<a class="tile" href="builds/crunchy/" data-title="Crunchy">dup</a><a class="tile" href="https://x.y/">ext</a>'
    + '<a class="tile" href="builds/kart/" data-title="Kart">k</a><a href="builds/no_tile/">n</a>';
  assert.deepEqual(parseBuilds(html), [
    { slug: 'crunchy', title: 'Crunchy & co', sprint: '2026-11-18' },
    { slug: 'kart', title: 'Kart', sprint: null },
  ]);
});

test('an idea already on Agentic Builds fails fresh purpose, matched by id or aka', () => {
  const b = [{ slug: 'artist_map', title: 'Artist Map' }];
  assert.equal(builtAs(base({ id: 'spotify_map', aka: ['artist_map'] }), b).title, 'Artist Map');
  assert.equal(builtAs(base({ id: 'artist_map' }), b).slug, 'artist_map');
  assert.equal(builtAs(base({ id: 'other' }), b), null);
  assert.deepEqual(failedGates(cfg, base({ id: 'artist_map' }), 9, b), ['fresh_purpose']);
});

test('synced list marks the seeded ideas you already built', () => {
  const hit = rank(cfg, ideas, { windowHours: 9, built: builds }).filter((r) => r.built).map((r) => r.id).sort();
  assert.deepEqual(hit, ['congress_blocs', 'crunchy', 'data_quality_monitor', 'spotify_map']);
});

test('an idea already mocked up still fits with minutes left', () => {
  assert.equal(rank(cfg, ideas, { windowHours: 0.5, built: builds })[0].id, 'build_selector');
});

test('page locks itself down: CSP blocks all network, no HTML injection sinks', () => {
  const html = buildPage();
  assert.match(html, /http-equiv="Content-Security-Policy" content="default-src 'none'/);
  assert.ok(!/innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function/.test(html));
});
