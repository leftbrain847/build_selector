// Build selector scoring. Pure functions: no DOM, no network. The page inlines this file at build time.

// Hours left before the sprint day locks (midnight in the configured time zone).
export function hoursLeft(cfg, now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: cfg.timeZone, hour: 'numeric', minute: 'numeric', hourCycle: 'h23',
  }).formatToParts(now);
  const get = (t) => Number(parts.find((p) => p.type === t).value);
  return Math.max(0, cfg.dayLocksAt - (get('hour') + get('minute') / 60));
}

// Effective weight of each factor for an idea's lane, after any user overrides.
export function weightsFor(cfg, lane, overrides = {}) {
  const doubled = new Set(cfg.lanes[lane]?.doubles ?? []);
  const out = {};
  for (const [id, f] of Object.entries(cfg.factors)) {
    const base = overrides[id] ?? f.weight;
    out[id] = doubled.has(id) ? base * cfg.laneMultiplier : base;
  }
  return out;
}

// The Agentic Builds entry this idea already shipped as (matched on its id or any `aka` slug), or null.
export function builtAs(idea, built = []) {
  const names = new Set([idea.id, ...(idea.aka ?? [])]);
  return built.find((b) => names.has(b.slug)) ?? null;
}

// Which gates an idea fails. fits_tonight is computed from the idea's min_hours and the time window; an idea
// already on Agentic Builds fails fresh_purpose whatever its own flag says.
export function failedGates(cfg, idea, windowHours, built = []) {
  const failed = [];
  for (const id of Object.keys(cfg.gates)) {
    let pass = idea.gates?.[id] === true;
    if (id === 'fits_tonight') pass = (idea.min_hours ?? Infinity) <= windowHours;
    if (id === 'fresh_purpose' && builtAs(idea, built)) pass = false;
    if (!pass) failed.push(id);
  }
  return failed;
}

export function evaluate(cfg, idea, { windowHours = Infinity, overrides = {}, built = [] } = {}) {
  if (!cfg.lanes[idea.lane]) throw new Error(`${idea.id}: unknown lane "${idea.lane}"`);
  const w = weightsFor(cfg, idea.lane, overrides);
  let got = 0;
  let max = 0;
  const breakdown = [];
  for (const id of Object.keys(cfg.factors)) {
    const v = idea.scores?.[id];
    if (!Number.isInteger(v) || v < 0 || v > cfg.scale) throw new Error(`${idea.id}: ${id} must be an integer 0-${cfg.scale}`);
    got += w[id] * v;
    max += w[id] * cfg.scale;
    breakdown.push({ id, value: v, weight: w[id] });
  }
  const score = max ? Math.round((got / max) * 100) : 0;
  const failed = failedGates(cfg, idea, windowHours, built);
  return { id: idea.id, score, failed, eligible: failed.length === 0, built: builtAs(idea, built), breakdown };
}

// Eligible ideas first, then by score; ties go to taste (higher), then effort (lower). Self ratings never move a
// score, only break ties.
export function rank(cfg, ideas, opts = {}) {
  return ideas
    .map((idea) => ({ idea, ...evaluate(cfg, idea, opts) }))
    .sort((a, b) =>
      (b.eligible - a.eligible) ||
      (b.score - a.score) ||
      ((b.idea.self?.taste ?? 0) - (a.idea.self?.taste ?? 0)) ||
      ((a.idea.self?.effort ?? 3) - (b.idea.self?.effort ?? 3)));
}
