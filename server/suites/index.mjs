import { math } from './math.mjs';
import { logic } from './puzzles.mjs';
import { trace } from './trace.mjs';
import { code } from './code.mjs';
import { ifeval } from './ifeval.mjs';
import { json, tools, longctx } from './structured.mjs';

// Bump when item sets / scoring change: results of different versions are never mixed in leaderboards.
export const BENCH_VERSION = 'v3'; // v3: tier 5 (long exact DP / sudoku / 8-person puzzles / long traces, weight 8) added because strong 30B+ models scored 95% on v2.1
// Tier weights: harder prompts count more, so strong models are separated from small ones.
// Tiers 1-2 were dropped (every 8B+ model aces them, they only dilute the score): suites keep items of tier >= MIN_TIER.
export const MIN_TIER = 3;
export const TIER_WEIGHT = { 1: 1, 2: 2, 3: 3, 4: 4, 5: 8 };

// The speed suite is executed by a dedicated routine in runner.mjs.
export const speed = {
  id: 'speed',
  name: 'Speed & throughput',
  description: 'TTFT, decode tokens/s, prompt-processing tokens/s at 1k/4k/8k context, and 4-way parallel throughput.',
  category: 'performance',
  color: '#22d3ee',
  icon: 'gauge',
  special: true,
};

// Energy: needs a powerd.mjs sampler (endpoint power_url). Like speed it is executed by runner.mjs, never scored.
export const energy = {
  id: 'energy',
  name: 'Energy per token',
  description: 'GPU watts and joules per token (decode, prefill, 4-way parallel) measured against an idle baseline. Needs a power sampler on the GPU host.',
  category: 'performance',
  color: '#facc15',
  icon: 'gauge',
  special: true,
  count: 4,
};

export const SUITES = { speed, energy, math, logic, trace, code, ifeval, json, tools, longctx };
for (const s of Object.values(SUITES)) {
  if (s.special) continue;
  const b = s.build;
  s.build = (ctx) => b(ctx).filter((i) => (i.tier ?? 1) >= MIN_TIER);
}
export const QUALITY = Object.values(SUITES).filter((s) => !s.special).map((s) => s.id);

export function suiteMeta(ctx = {}) {
  return Object.values(SUITES).map((s) => ({
    id: s.id, name: s.name, description: s.description, category: s.category, color: s.color, icon: s.icon,
    count: s.special ? s.count ?? 7 : s.build({ ...ctx, ctxLimit: ctx.ctxLimit ?? 9000 }).length,
  }));
}
