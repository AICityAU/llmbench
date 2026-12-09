import { q, now, parse, nn } from './db.mjs';
import { streamChat, probe, ollamaLoadedCtx } from './client.mjs';
import { SUITES, QUALITY, BENCH_VERSION, TIER_WEIGHT } from './suites/index.mjs';
import { rng, filler } from './suites/util.mjs';

// ------------------------------------------------------------------ events
const clients = new Set();
export function subscribe(res) {
  clients.add(res);
  res.on('close', () => clients.delete(res));
}
export function broadcast(type, payload) {
  const msg = `data: ${JSON.stringify({ type, ...payload })}\n\n`;
  for (const c of clients) {
    try { c.write(msg); } catch { clients.delete(c); }
  }
}

// ------------------------------------------------------------------ run state
const queue = [];
let current = null; // { runId, ctl }
let working = false;

export const DEFAULT_CONFIG = {
  maxTokens: 16384, // v3: thinking models need room; 8192 truncated hard tier-4/5 items
  temperature: 0.2,
  concurrency: 6,
  thinking: 'default', // default | off
  ctxLimit: null,
  speedRepeats: 3,
};

export function getRun(id) {
  const r = q.get(
    `SELECT r.*, m.model_id, m.label AS model_label, e.name AS endpoint_name, e.base_url, e.kind
     FROM runs r JOIN models m ON m.id=r.model_pk JOIN endpoints e ON e.id=m.endpoint_id WHERE r.id=?`, id);
  return r ? hydrate(r) : null;
}
export function hydrate(r) {
  return { ...r, suites: parse(r.suites, []), config: parse(r.config, {}), meta: parse(r.meta, {}) };
}

export function createRuns({ modelIds, suites, config = {}, label = null }) {
  const valid = suites.filter((s) => SUITES[s]);
  if (!valid.length) throw new Error('No valid suite selected');
  const cfg = { ...DEFAULT_CONFIG, ...Object.fromEntries(Object.entries(config).filter(([, v]) => v !== undefined && v !== '')) };
  const out = [];
  for (const mid of modelIds) {
    const m = q.get('SELECT id FROM models WHERE id=?', mid);
    if (!m) continue;
    const info = q.run(
      `INSERT INTO runs (model_pk,status,suites,config,label,created_at,bench) VALUES (?,?,?,?,?,?,?)`,
      mid, 'queued', JSON.stringify(valid), JSON.stringify(cfg), nn(label), now(), cfg.minTier > 1 ? `${BENCH_VERSION}-t${cfg.minTier}+` : BENCH_VERSION);
    const run = getRun(Number(info.lastInsertRowid));
    queue.push(run.id);
    out.push(run);
    broadcast('run', { run });
  }
  kick();
  return out;
}

export function cancelRun(id) {
  const qi = queue.indexOf(id);
  if (qi >= 0) {
    queue.splice(qi, 1);
    q.run(`UPDATE runs SET status='cancelled', finished_at=? WHERE id=?`, now(), id);
    broadcast('run', { run: getRun(id) });
    return true;
  }
  if (current && current.runId === id) { current.ctl.abort(); return true; }
  return false;
}

/** Continue a cancelled/failed run: keeps finished results, drops errored ones, runs only what is missing. */
const onlyBy = new Map(); // runId -> { suites, status }: partial pass (e.g. energy only) that must not touch the other suites
export function resumeRun(id, { add = [], redo = [], only = [] } = {}) {
  const run = getRun(id);
  if (!run) throw new Error('run not found');
  if (['queued', 'running'].includes(run.status) || queue.includes(id) || (current && current.runId === id)) throw new Error('run is already active');
  // add: extra suites appended to the run; redo: suites whose stored results are discarded and re-measured.
  const suites = [...new Set([...run.suites, ...add.filter((s) => SUITES[s])])];
  if (suites.length !== run.suites.length) q.run('UPDATE runs SET suites=? WHERE id=?', JSON.stringify(suites), id);
  for (const s of redo.filter((x) => suites.includes(x))) q.run('DELETE FROM results WHERE run_id=? AND suite=?', id, s);
  const scope = only.filter((x) => suites.includes(x));
  if (scope.length) { onlyBy.set(id, { suites: scope, status: run.status }); q.run(`DELETE FROM results WHERE run_id=? AND error IS NOT NULL AND suite IN (${scope.map(() => '?').join(',')})`, id, ...scope); }
  else { onlyBy.delete(id); q.run('DELETE FROM results WHERE run_id=? AND error IS NOT NULL', id); }
  const n = q.get('SELECT COUNT(*) AS n FROM results WHERE run_id=?', id).n;
  q.run(`UPDATE runs SET status='queued', error=NULL, finished_at=NULL, done_items=? WHERE id=?`, n, id);
  queue.push(id);
  broadcast('run', { run: getRun(id) });
  kick();
  return getRun(id);
}

export function isActive(id) {
  return queue.includes(id) || current?.runId === id;
}

export function recoverInterrupted() {
  q.run(`UPDATE runs SET status='failed', error='Interrupted by server restart', finished_at=? WHERE status IN ('queued','running')`, now());
}

async function kick() {
  if (working) return;
  working = true;
  try {
    while (queue.length) {
      const id = queue.shift();
      const run = getRun(id);
      if (!run || run.status !== 'queued') continue;
      await executeRun(run);
    }
  } finally {
    working = false;
  }
}

// ------------------------------------------------------------------ helpers
function lastUserText(messages) {
  const u = [...messages].reverse().find((m) => m.role === 'user');
  const t = typeof u?.content === 'string' ? u.content : JSON.stringify(u?.content);
  return t.length > 2400 ? `${t.slice(0, 1200)}\n\n[… ${t.length - 2000} chars omitted …]\n\n${t.slice(-800)}` : t;
}
const clip = (s, n = 20000) => (s && s.length > n ? `${s.slice(0, n)}…` : s ?? '');

function saveResult(run, suite, item, res, graded, extra) {
  const info = q.run(
    `INSERT INTO results (run_id,suite,item_id,title,prompt,response,reasoning,expected,got,score,detail,error,ttft_ms,ttfc_ms,total_ms,prompt_tokens,completion_tokens,tps,pp_tps,finish,extra,created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    run.id, suite, item.id, nn(item.title), lastUserText(item.messages), clip(res.content),
    clip(res.reasoning, 30000), nn(graded?.expected), nn(graded?.got), nn(graded?.score), nn(graded?.detail), nn(res.error),
    nn(res.ttft), nn(res.ttfc), nn(res.total), nn(res.promptTokens), nn(res.completionTokens), nn(res.tps), nn(res.ppTps),
    nn(res.finish), extra ? JSON.stringify(extra) : null, now());
  const row = q.get('SELECT * FROM results WHERE id=?', Number(info.lastInsertRowid));
  q.run('UPDATE runs SET done_items = done_items + 1 WHERE id=?', run.id);
  const done = q.get('SELECT done_items, total_items FROM runs WHERE id=?', run.id);
  broadcast('item', { run_id: run.id, item: slim(row), done: done.done_items, total: done.total_items });
  return row;
}
const slim = (r) => ({ ...r, prompt: undefined, response: undefined, reasoning: undefined });

async function pool(items, conc, fn, signal) {
  let i = 0;
  const workers = Array.from({ length: Math.max(1, Math.min(conc, items.length)) }, async () => {
    while (i < items.length && !signal.aborted) {
      const my = items[i++];
      await fn(my);
    }
  });
  await Promise.all(workers);
}

// ------------------------------------------------------------------ speed suite
function speedPlan(ctxLimit, slots, repeats) {
  const plan = [];
  for (let i = 1; i <= repeats; i++) plan.push({ id: `gen-${i}`, kind: 'gen' });
  const sizes = [1000, 4000, 8000].filter((s) => s <= ctxLimit - 400);
  for (const s of sizes) plan.push({ id: `pp-${s / 1000}k`, kind: 'pp', tokens: s });
  const n = Math.max(2, Math.min(4, slots || 4));
  plan.push({ id: `parallel-${n}`, kind: 'parallel', n });
  return plan;
}

async function runSpeed(run, model, cfg, ctxLimit, slots, ctl, doneIds = new Set()) {
  const base = { base: model.base_url, apiKey: model.api_key, kind: model.kind, model: model.model_id, thinking: cfg.thinking, signal: ctl.signal, temperature: 0.7 };
  const rand = rng(run.id * 7919);
  const GEN = 'Write a long, detailed essay about the history of computing, from the abacus to modern AI. Be thorough.';
  for (const step of speedPlan(ctxLimit, slots, cfg.speedRepeats)) {
    if (doneIds.has(step.id)) continue;
    if (ctl.signal.aborted) return;
    const item = { id: step.id, title: step.kind === 'gen' ? 'Generation (256 tok)' : step.kind === 'pp' ? `Prompt processing ~${step.tokens} tok` : `${step.n} parallel streams`, messages: [{ role: 'user', content: GEN }] };
    if (step.kind === 'gen') {
      const res = await streamChat({ ...base, messages: [{ role: 'user', content: `${GEN} (variation ${run.id}-${step.id})` }], maxTokens: 256 });
      saveResult(run, 'speed', item, res, { score: null, detail: res.error || '' }, { kind: 'gen' });
    } else if (step.kind === 'pp') {
      const prompt = `${filler(step.tokens, rand, `${run.id}-${Date.now()}`)}\n\nReply with the single word OK.`;
      item.messages = [{ role: 'user', content: prompt }];
      const res = await streamChat({ ...base, messages: item.messages, maxTokens: 4, temperature: 0 });
      saveResult(run, 'speed', item, res, { score: null, detail: res.error || '' }, { kind: 'pp', tokens: step.tokens });
    } else {
      const t0 = performance.now();
      const rs = await Promise.all(Array.from({ length: step.n }, (_, k) =>
        streamChat({ ...base, messages: [{ role: 'user', content: `${GEN} (stream ${k}-${run.id}-${Date.now()})` }], maxTokens: 200 })));
      const wall = (performance.now() - t0) / 1000;
      const toks = rs.reduce((a, r) => a + (r.completionTokens || 0), 0);
      const agg = {
        content: '', reasoning: '', error: rs.find((r) => r.error)?.error || null,
        ttft: Math.max(...rs.map((r) => r.ttft || 0)), ttfc: null, total: wall * 1000,
        promptTokens: rs.reduce((a, r) => a + (r.promptTokens || 0), 0), completionTokens: toks,
        tps: toks / wall, ppTps: null, finish: 'stop',
      };
      saveResult(run, 'speed', item, agg, { score: null, detail: agg.error || '' }, { kind: 'parallel', n: step.n, per_stream_tps: rs.map((r) => r.tps) });
    }
  }
}

// ------------------------------------------------------------------ energy suite
// Polls the endpoint's powerd.mjs while `fn` runs; joules = trapezoid integral of watts over time.
async function measure(powerUrl, fn, signal) {
  const samples = [];
  const tick = async () => {
    try { const j = await (await fetch(`${powerUrl}/power`, { signal: AbortSignal.timeout(2000) })).json(); if (Number.isFinite(j.watts)) samples.push([performance.now(), j.watts]); } catch { /* missed sample */ }
  };
  await tick();
  const timer = setInterval(tick, 400);
  let out;
  try { out = await fn(); } finally { clearInterval(timer); }
  await tick();
  let joules = 0;
  for (let i = 1; i < samples.length; i++) joules += ((samples[i][1] + samples[i - 1][1]) / 2) * ((samples[i][0] - samples[i - 1][0]) / 1000);
  const secs = samples.length > 1 ? (samples.at(-1)[0] - samples[0][0]) / 1000 : 0;
  return { out, joules, secs, avgW: secs ? joules / secs : null, peakW: samples.length ? Math.max(...samples.map((s) => s[1])) : null, n: samples.length };
}

function energyPlan(ctxLimit, slots) {
  const plan = [{ id: 'idle', kind: 'idle' }, { id: 'decode', kind: 'decode' }];
  if (ctxLimit >= 4400) plan.push({ id: 'prefill-4k', kind: 'prefill', tokens: 4000, reps: 3 });
  plan.push({ id: 'parallel', kind: 'parallel', n: Math.max(2, Math.min(4, slots || 4)) });
  return plan;
}

async function runEnergy(run, model, cfg, ctxLimit, slots, ctl, doneIds = new Set()) {
  const base = { base: model.base_url, apiKey: model.api_key, kind: model.kind, model: model.model_id, thinking: cfg.thinking, signal: ctl.signal, temperature: 0.7 };
  const fail = (step, msg) => saveResult(run, 'energy', { id: step.id, title: step.id, messages: [{ role: 'user', content: '' }] }, { error: msg }, { score: null, detail: msg }, { kind: step.kind });
  if (!model.power_url) { fail({ id: 'setup', kind: 'setup' }, 'no power_url on this endpoint: run server/powerd.mjs on the GPU host and PATCH /api/endpoints/:id {power_url}'); return; }
  try { const j = await (await fetch(`${model.power_url}/power`, { signal: AbortSignal.timeout(3000) })).json(); if (!Number.isFinite(j.watts)) throw new Error('no watts'); }
  catch (e) { fail({ id: 'setup', kind: 'setup' }, `power sampler unreachable at ${model.power_url} (${e.message})`); return; }
  // Load the model first so idle = "model resident, nothing running", not "model unloaded".
  await streamChat({ ...base, messages: [{ role: 'user', content: 'hi' }], maxTokens: 1, temperature: 0 });
  const rand = rng(run.id * 104729);
  const GEN = 'Write a long, detailed essay about the history of computing, from the abacus to modern AI. Be thorough.';
  let idleW = parse(q.get(`SELECT extra FROM results WHERE run_id=? AND suite='energy' AND item_id='idle'`, run.id)?.extra, {})?.avg_w ?? null;
  for (const step of energyPlan(ctxLimit, slots)) {
    if (doneIds.has(step.id)) continue;
    if (ctl.signal.aborted) return;
    const item = { id: step.id, title: { idle: 'Idle baseline (model loaded)', decode: 'Decode (512 tok)', prefill: `Prefill ~${step.tokens} tok x${step.reps}`, parallel: `${step.n} parallel streams` }[step.kind], messages: [{ role: 'user', content: GEN }] };
    const m = await measure(model.power_url, async () => {
      if (step.kind === 'idle') { await new Promise((r) => setTimeout(r, 6000)); return { content: '', completionTokens: 0, promptTokens: 0 }; }
      if (step.kind === 'decode') return streamChat({ ...base, messages: [{ role: 'user', content: `${GEN} (energy ${run.id}-${Date.now()})` }], maxTokens: 512 });
      if (step.kind === 'prefill') {
        const rs = [];
        for (let i = 0; i < step.reps; i++) rs.push(await streamChat({ ...base, temperature: 0, maxTokens: 1, messages: [{ role: 'user', content: `${filler(step.tokens, rand, `${run.id}-${Date.now()}-${i}`)}\n\nReply with the single word OK.` }] }));
        return { error: rs.find((r) => r.error)?.error, content: '', completionTokens: 0, promptTokens: rs.reduce((a, r) => a + (r.promptTokens || 0), 0) };
      }
      const rs = await Promise.all(Array.from({ length: step.n }, (_, k) => streamChat({ ...base, maxTokens: 256, messages: [{ role: 'user', content: `${GEN} (stream ${k}-${run.id}-${Date.now()})` }] })));
      return { error: rs.find((r) => r.error)?.error, content: '', completionTokens: rs.reduce((a, r) => a + (r.completionTokens || 0), 0), promptTokens: rs.reduce((a, r) => a + (r.promptTokens || 0), 0) };
    }, ctl.signal);
    const res = m.out;
    if (step.kind === 'idle') idleW = m.avgW;
    const net = idleW != null ? Math.max(0, m.joules - idleW * m.secs) : null; // joules above the idle baseline
    const toks = step.kind === 'prefill' ? res.promptTokens : res.completionTokens;
    const err = res.error || (m.n < 2 ? 'power sampler returned no samples' : null);
    saveResult(run, 'energy', item, { ...res, error: err, content: '', total: m.secs * 1000 }, { score: null, detail: err || '' },
      { kind: step.kind, joules: m.joules, net_joules: net, avg_w: m.avgW, peak_w: m.peakW, idle_w: idleW, secs: m.secs, samples: m.n, tokens: toks, j_per_tok: toks && net != null ? net / toks : null, gross_j_per_tok: toks ? m.joules / toks : null });
  }
}

// ------------------------------------------------------------------ main executor
async function executeRun(run) {
  const model = q.get(
    `SELECT m.*, e.base_url, e.api_key, e.kind, e.power_url FROM models m JOIN endpoints e ON e.id=m.endpoint_id WHERE m.id=?`, run.model_pk);
  const ctl = new AbortController();
  current = { runId: run.id, ctl };
  const cfg = { ...DEFAULT_CONFIG, ...run.config };
  const part = onlyBy.get(run.id); onlyBy.delete(run.id);
  let status = 'done';
  let error = null;
  try {
    const meta = await probe(model.base_url, model.api_key, model.kind);
    const slots = meta.slots || null;
    const ctxLimit = cfg.ctxLimit ? Number(cfg.ctxLimit) : meta.n_ctx || 8192; // llama.cpp /props n_ctx is already the per-slot context (the whole pool with --kv-unified): do not divide by slots again
    meta.ctx_limit = ctxLimit;
    if (model.kind === 'ollama' && !part) {
      // Load the model with a 1-token request, then check the context it was really loaded with.
      await streamChat({ base: model.base_url, apiKey: model.api_key, kind: model.kind, model: model.model_id, messages: [{ role: 'user', content: 'hi' }], maxTokens: 1, temperature: 0, thinking: 'off', signal: ctl.signal });
      meta.num_ctx = await ollamaLoadedCtx(model.base_url, model.api_key, model.model_id);
      const need = Math.min(Number(cfg.maxTokens) || 16384, 16384) + 2048;
      if (meta.num_ctx && meta.num_ctx < need) throw new Error(`Ollama loaded this model with a ${meta.num_ctx}-token context, too small for reasoning answers (need >= ${need}). Set OLLAMA_CONTEXT_LENGTH=32768 on the server and restart it; the run was not started so scores are not silently truncated.`);
    }
    const conc = Math.max(1, Math.min(Number(cfg.concurrency) || 1, slots || 8));

    // Build the plan
    const plan = [];
    let total = 0;
    for (const sid of run.suites) {
      const s = SUITES[sid];
      if (s.special) { const sp = s.id === 'energy' ? energyPlan(ctxLimit, slots) : speedPlan(ctxLimit, slots, cfg.speedRepeats); plan.push({ s, count: sp.length }); total += sp.length; continue; }
      const items = s.build({ ctxLimit, maxTokens: cfg.maxTokens, seed: run.id }).filter((i) => !(cfg.minTier > 1) || (i.tier ?? 1) >= cfg.minTier); // partial runs (minTier) get their own bench tag
      plan.push({ s, items }); total += items.length;
    }
    // Resuming: results already stored (errors were removed by resumeRun) are skipped.
    const doneBySuite = new Map();
    for (const r of q.all('SELECT suite, item_id FROM results WHERE run_id=?', run.id)) { if (!doneBySuite.has(r.suite)) doneBySuite.set(r.suite, new Set()); doneBySuite.get(r.suite).add(r.item_id); }
    const already = [...doneBySuite.values()].reduce((a, s) => a + s.size, 0);
    // Keep a trace of the server settings of each pass: results of one run may come from different configurations.
    if (already > 0) meta.history = [...(run.meta?.history || [{ pass: 'first', n_ctx: run.meta?.n_ctx ?? null, ctx_limit: run.meta?.ctx_limit ?? null }]), { pass: 'resume', at: now(), n_ctx: meta.n_ctx ?? null, ctx_limit: meta.ctx_limit }];
    q.run(`UPDATE runs SET status='running', started_at=COALESCE(started_at, ?), meta=?, total_items=?, done_items=? WHERE id=?`, now(), JSON.stringify(meta), total, already, run.id);
    broadcast('run', { run: getRun(run.id) });

    let consecutiveErrors = 0;
    for (const p of plan) {
      if (ctl.signal.aborted) break;
      if (part && !part.suites.includes(p.s.id)) continue;
      broadcast('suite', { run_id: run.id, suite: p.s.id });
      if (p.s.special) {
        if (p.s.id === 'energy') await runEnergy(run, model, cfg, ctxLimit, slots, ctl, doneBySuite.get('energy'));
        else await runSpeed(run, model, cfg, ctxLimit, slots, ctl, doneBySuite.get('speed'));
        continue;
      }
      await pool(p.items.filter((i) => !doneBySuite.get(p.s.id)?.has(i.id)), conc, async (item) => {
        if (ctl.signal.aborted) return;
        const res = await streamChat({
          base: model.base_url, apiKey: model.api_key, kind: model.kind, model: model.model_id,
          messages: item.messages, tools: item.tools, maxTokens: item.maxTokens || cfg.maxTokens,
          temperature: cfg.temperature, thinking: cfg.thinking, signal: ctl.signal,
        });
        if (ctl.signal.aborted && res.error === 'aborted') return;
        let graded;
        if (res.error) {
          graded = { score: 0, expected: '', got: '', detail: `request error: ${res.error}` };
          consecutiveErrors++;
        } else {
          consecutiveErrors = 0;
          try { graded = await item.grade(res); } catch (e) { graded = { score: 0, expected: '', got: '', detail: `grader error: ${e.message}` }; }
          if (res.finish === 'length') graded.detail = `${graded.detail ? `${graded.detail} · ` : ''}hit max_tokens (${res.completionTokens} tok)`;
        }
        saveResult(run, p.s.id, item, res, graded, { ...item.extra, tier: item.tier ?? 1, w: TIER_WEIGHT[item.tier ?? 1] ?? 1 });
        if (consecutiveErrors >= 5) { error = 'Aborted after 5 consecutive request errors (is the server up?)'; ctl.abort(); status = 'failed'; }
      }, ctl.signal);
    }
    if (ctl.signal.aborted && status !== 'failed') status = 'cancelled';
  } catch (e) {
    status = 'failed';
    error = String(e?.message || e);
  }
  finalizeRun(run.id);
  if (part && status === 'done') status = part.status; // a partial pass leaves the run's status as it was
  q.run(`UPDATE runs SET status=?, error=?, finished_at=? WHERE id=?`, status, nn(error), now(), run.id);
  current = null;
  broadcast('run', { run: getRun(run.id) });
}

// ------------------------------------------------------------------ aggregation
const median = (a) => { const s = a.filter((x) => x != null && !Number.isNaN(x)).sort((x, y) => x - y); if (!s.length) return null; const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const mean = (a) => { const s = a.filter((x) => x != null && !Number.isNaN(x)); return s.length ? s.reduce((x, y) => x + y, 0) / s.length : null; };

export function finalizeRun(runId) {
  q.run('DELETE FROM run_suites WHERE run_id=?', runId);
  const rows = q.all('SELECT * FROM results WHERE run_id=?', runId);
  const bySuite = new Map();
  for (const r of rows) { if (!bySuite.has(r.suite)) bySuite.set(r.suite, []); bySuite.get(r.suite).push(r); }
  const scores = [];
  for (const [suite, rs] of bySuite) {
    const metrics = {
      p50_ttft_ms: median(rs.map((r) => r.ttft_ms)),
      avg_tps: mean(rs.map((r) => r.tps)),
      avg_tokens: mean(rs.map((r) => r.completion_tokens)),
      avg_ms: mean(rs.map((r) => r.total_ms)),
      errors: rs.filter((r) => r.error).length,
      truncated: rs.filter((r) => r.finish === 'length').length,
    };
    let score = null;
    let passed = 0;
    if (suite === 'energy') {
      const e = Object.fromEntries(rs.filter((r) => !r.error).map((r) => [r.item_id, parse(r.extra, {})]));
      metrics.idle_w = e.idle?.avg_w ?? null;
      metrics.decode_w = e.decode?.avg_w ?? null;
      metrics.decode_j_per_tok = e.decode?.j_per_tok ?? null;
      metrics.prefill_j_per_tok = e['prefill-4k']?.j_per_tok ?? null; // per prompt token
      metrics.parallel_w = e.parallel?.avg_w ?? null;
      metrics.parallel_j_per_tok = e.parallel?.j_per_tok ?? null;
      metrics.peak_w = Math.max(0, ...Object.values(e).map((x) => x.peak_w || 0)) || null;
      passed = Object.keys(e).length;
    } else if (suite === 'speed') {
      const gen = rs.filter((r) => parse(r.extra, {})?.kind === 'gen');
      const pp = rs.filter((r) => parse(r.extra, {})?.kind === 'pp');
      const par = rs.find((r) => parse(r.extra, {})?.kind === 'parallel');
      metrics.ttft_ms = median(gen.map((r) => r.ttft_ms));
      metrics.decode_tps = median(gen.map((r) => r.tps));
      metrics.pp = Object.fromEntries(pp.map((r) => [`${parse(r.extra).tokens / 1000}k`, { tps: r.pp_tps, ttft_ms: r.ttft_ms, tokens: r.prompt_tokens }]));
      metrics.parallel_tps = par?.tps ?? null;
      metrics.parallel_n = par ? parse(par.extra).n : null;
      passed = rs.filter((r) => !r.error).length;
    } else {
      const wOf = (r) => parse(r.extra, {})?.w ?? 1;
      const wsum = rs.reduce((a, r) => a + wOf(r), 0);
      score = wsum ? rs.reduce((a, r) => a + wOf(r) * (r.score ?? 0), 0) / wsum : null;
      passed = rs.filter((r) => (r.score ?? 0) >= 0.999).length;
      const byTier = {};
      for (const r of rs) { const t = parse(r.extra, {})?.tier ?? 1; (byTier[t] ??= []).push(r.score ?? 0); }
      metrics.by_tier = Object.fromEntries(Object.entries(byTier).map(([t, v]) => [t, { score: mean(v), n: v.length }]));
      if (suite === 'longctx') {
        const by = {};
        for (const r of rs) { const e = parse(r.extra, {}); (by[e.length] ??= []).push(r.score ?? 0); }
        metrics.by_length = Object.fromEntries(Object.entries(by).map(([k, v]) => [k, mean(v)]));
      }
      scores.push(score);
    }
    q.run('INSERT INTO run_suites (run_id,suite,n,passed,score,metrics) VALUES (?,?,?,?,?,?)', runId, suite, rs.length, passed, nn(score), JSON.stringify(metrics));
  }
  q.run('UPDATE runs SET score=? WHERE id=?', scores.length ? mean(scores) : null, runId);
}

export { QUALITY };
