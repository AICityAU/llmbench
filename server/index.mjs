import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { q, now, parse, nn } from './db.mjs';
import { discover, normalizeBase } from './client.mjs';
import { SUITES, QUALITY, suiteMeta, BENCH_VERSION } from './suites/index.mjs';
import { createRuns, cancelRun, resumeRun, getRun, hydrate, isActive, subscribe, broadcast, recoverInterrupted, DEFAULT_CONFIG } from './runner.mjs';
import { guessMeta, scanGguf, launchServer, listServers, stopServer, stopAll, LLAMA_SERVER } from './local.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 7878);
const HOST = process.env.HOST || '127.0.0.1';
const app = express();
app.use(express.json({ limit: '2mb' }));

recoverInterrupted();

// ------------------------------------------------------------------ helpers
const publicEndpoint = (e) => ({ id: e.id, name: e.name, base_url: e.base_url, kind: e.kind, backend: e.backend || null, power_url: e.power_url || null, has_key: !!e.api_key, managed: !!e.managed_pid, created_at: e.created_at });

function upsertEndpoint({ base_url, name, api_key, kind }) {
  const base = normalizeBase(base_url);
  let e = q.get('SELECT * FROM endpoints WHERE base_url=?', base);
  if (!e) {
    const info = q.run('INSERT INTO endpoints (name,base_url,api_key,kind,created_at) VALUES (?,?,?,?,?)', name || base.replace(/^https?:\/\//, ''), base, nn(api_key), kind || 'openai', now());
    e = q.get('SELECT * FROM endpoints WHERE id=?', Number(info.lastInsertRowid));
  } else {
    q.run('UPDATE endpoints SET kind=COALESCE(?,kind), api_key=COALESCE(?,api_key), name=COALESCE(?,name) WHERE id=?', nn(kind), nn(api_key), nn(name), e.id);
    e = q.get('SELECT * FROM endpoints WHERE id=?', e.id);
  }
  return e;
}

function upsertModel(endpointId, modelId, { custom = 0, label = null, ftype = null } = {}) {
  const g = guessMeta(modelId);
  const ex = q.get('SELECT * FROM models WHERE endpoint_id=? AND model_id=?', endpointId, modelId);
  if (ex) return { model: ex, created: false };
  const info = q.run('INSERT INTO models (endpoint_id,model_id,label,custom,params_b,quant,family,created_at) VALUES (?,?,?,?,?,?,?,?)',
    endpointId, modelId, nn(label), custom, nn(g.params_b), nn(ftype ? String(ftype).replace(/^MOSTLY_/, '') : g.quant), nn(g.family), now());
  return { model: q.get('SELECT * FROM models WHERE id=?', Number(info.lastInsertRowid)), created: true };
}

async function connect(body) {
  const d = await discover(body.base_url, body.api_key);
  const e = upsertEndpoint({ base_url: d.base, name: body.name, api_key: body.api_key, kind: d.kind });
  const added = [];
  for (const m of d.models) {
    const ftype = d.kind === 'llamacpp' && d.models.length === 1 ? d.props?.model_ftype : null;
    const r = upsertModel(e.id, m.id, { ftype });
    if (r.created) added.push(r.model);
  }
  return { endpoint: publicEndpoint(e), found: d.models.length, added: added.length };
}

const COMMON_PORTS = [8080, 8081, 8000, 1234, 11434, 5000, ...Array.from({ length: 100 }, (_, i) => 9900 + i)];
async function scanLocal() {
  const hits = await Promise.all(COMMON_PORTS.map(async (p) => {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 900);
    try {
      const r = await fetch(`http://127.0.0.1:${p}/v1/models`, { signal: ctl.signal });
      return r.ok ? p : null;
    } catch { return null; } finally { clearTimeout(t); }
  }));
  const out = [];
  for (const p of hits.filter(Boolean)) {
    try { out.push(await connect({ base_url: `http://127.0.0.1:${p}`, name: `local:${p}` })); } catch { /* skip */ }
  }
  return out;
}

function leaderboardFold() {
  const rows = q.all(
    `SELECT rs.*, r.model_pk, r.created_at AS run_created FROM run_suites rs JOIN runs r ON r.id=rs.run_id
     WHERE r.status IN ('done','cancelled','failed') AND r.bench=? ORDER BY r.id ASC`, BENCH_VERSION);
  const byModel = new Map();
  for (const r of rows) {
    if (!byModel.has(r.model_pk)) byModel.set(r.model_pk, {});
    byModel.get(r.model_pk)[r.suite] = { run_id: r.run_id, n: r.n, passed: r.passed, score: r.score, metrics: parse(r.metrics, {}), at: r.run_created };
  }
  return byModel;
}

function modelRows() {
  const fold = leaderboardFold();
  const counts = new Map(q.all(`SELECT model_pk, COUNT(*) c, MAX(created_at) last FROM runs GROUP BY model_pk`).map((r) => [r.model_pk, r]));
  return q.all(`SELECT m.*, e.name AS endpoint_name, e.base_url, e.kind, e.backend, e.managed_pid FROM models m JOIN endpoints e ON e.id=m.endpoint_id ORDER BY m.id`).map((m) => {
    const suites = fold.get(m.id) || {};
    const qs = QUALITY.map((s) => suites[s]?.score).filter((v) => v != null);
    const c = counts.get(m.id);
    return {
      ...m, managed: !!m.managed_pid, managed_pid: undefined, suites,
      overall: qs.length ? qs.reduce((a, b) => a + b, 0) / qs.length : null,
      coverage: qs.length, run_count: c?.c || 0, last_run_at: c?.last || null,
    };
  });
}

// ------------------------------------------------------------------ routes: meta
app.get('/api/health', (_q, res) => res.json({ ok: true, llama_server: LLAMA_SERVER, llama_server_exists: fs.existsSync(LLAMA_SERVER), launch_disabled: process.env.LLMBENCH_DISABLE_LAUNCH === '1' }));
app.get('/api/suites', (_q, res) => res.json({ suites: suiteMeta(), defaults: DEFAULT_CONFIG, bench: BENCH_VERSION }));

app.get('/api/stats', (_q, res) => {
  const s = q.get(`SELECT (SELECT COUNT(*) FROM models) models, (SELECT COUNT(*) FROM endpoints) endpoints,
    (SELECT COUNT(*) FROM runs WHERE status='done') runs_done, (SELECT COUNT(*) FROM runs) runs,
    (SELECT COUNT(*) FROM results) results, (SELECT COUNT(*) FROM results WHERE score>=0.999) passed,
    (SELECT COALESCE(SUM(completion_tokens),0) FROM results) tokens`);
  res.json(s);
});

// ------------------------------------------------------------------ routes: endpoints & models
app.get('/api/endpoints', (_q, res) => res.json(q.all('SELECT * FROM endpoints ORDER BY id').map(publicEndpoint)));

app.post('/api/endpoints', async (req, res) => {
  try {
    if (!req.body.base_url) throw new Error('base_url required');
    const out = await connect(req.body);
    broadcast('models', {});
    res.json(out);
  } catch (e) { res.status(400).json({ error: `Could not reach server: ${e.message}` }); }
});

app.post('/api/endpoints/scan', async (_q, res) => {
  const found = await scanLocal();
  broadcast('models', {});
  res.json({ found });
});

app.post('/api/endpoints/:id/refresh', async (req, res) => {
  const e = q.get('SELECT * FROM endpoints WHERE id=?', Number(req.params.id));
  if (!e) return res.status(404).json({ error: 'not found' });
  try { const out = await connect({ base_url: e.base_url, api_key: e.api_key }); broadcast('models', {}); res.json(out); }
  catch (err) { res.status(400).json({ error: err.message }); }
});

// Display-only labels: `backend` (e.g. "Strata" for a llama.cpp server) never changes how requests are sent (`kind` does that).
app.patch('/api/endpoints/:id', (req, res) => {
  const id = Number(req.params.id);
  const e = q.get('SELECT * FROM endpoints WHERE id=?', id);
  if (!e) return res.status(404).json({ error: 'not found' });
  const b = req.body || {};
  if (b.backend !== undefined) q.run('UPDATE endpoints SET backend=? WHERE id=?', String(b.backend).trim().slice(0, 40) || null, id);
  if (b.power_url !== undefined) q.run('UPDATE endpoints SET power_url=? WHERE id=?', String(b.power_url).trim().replace(/\/+$/, '') || null, id);
  if (b.name !== undefined && String(b.name).trim()) q.run('UPDATE endpoints SET name=? WHERE id=?', String(b.name).trim().slice(0, 80), id);
  broadcast('models', {});
  res.json(publicEndpoint(q.get('SELECT * FROM endpoints WHERE id=?', id)));
});

app.delete('/api/endpoints/:id', (req, res) => {
  q.run('DELETE FROM endpoints WHERE id=?', Number(req.params.id));
  broadcast('models', {});
  res.json({ ok: true });
});

app.get('/api/models', (_q, res) => res.json(modelRows()));

// Manually register any model (not discoverable via /v1/models, or on a server that is not up yet)
app.post('/api/models', async (req, res) => {
  try {
    const { endpoint_id, base_url, api_key, model_id, label } = req.body;
    if (!model_id) throw new Error('model_id required');
    let e;
    if (endpoint_id) e = q.get('SELECT * FROM endpoints WHERE id=?', Number(endpoint_id));
    else if (base_url) {
      let kind = 'openai';
      try { kind = (await discover(base_url, api_key)).kind; } catch { /* offline is fine */ }
      e = upsertEndpoint({ base_url, api_key, kind });
    }
    if (!e) throw new Error('endpoint not found');
    const { model, created } = upsertModel(e.id, model_id, { custom: 1, label });
    if (!created && label) q.run('UPDATE models SET label=? WHERE id=?', label, model.id);
    broadcast('models', {});
    res.json({ model: modelRows().find((m) => m.id === model.id), created });
  } catch (e) { res.status(400).json({ error: e.message }); }
});

app.patch('/api/models/:id', (req, res) => {
  const { label, notes, archived } = req.body;
  q.run('UPDATE models SET label=COALESCE(?,label), notes=COALESCE(?,notes), archived=COALESCE(?,archived) WHERE id=?', nn(label), nn(notes), archived == null ? null : archived ? 1 : 0, Number(req.params.id));
  broadcast('models', {});
  res.json({ ok: true });
});

app.delete('/api/models/:id', (req, res) => {
  const id = Number(req.params.id);
  const busy = q.get(`SELECT id FROM runs WHERE model_pk=? AND status IN ('queued','running')`, id);
  if (busy) return res.status(409).json({ error: 'model has an active run' });
  q.run('DELETE FROM models WHERE id=?', id);
  broadcast('models', {});
  res.json({ ok: true });
});

// ------------------------------------------------------------------ routes: local GGUF files / managed llama-server
// On hosts without llama-server/GPU (e.g. a web server) set LLMBENCH_DISABLE_LAUNCH=1
if (process.env.LLMBENCH_DISABLE_LAUNCH === '1') app.use('/api/local', (_q, res) => res.status(403).json({ error: 'local server launching is disabled on this host' }));
app.get('/api/local/gguf', (_q, res) => res.json(scanGguf().filter((f) => !f.mmproj)));
app.get('/api/local/servers', (_q, res) => res.json(listServers()));

app.post('/api/local/launch', async (req, res) => {
  try {
    const { path: p, ctx, ngl, parallel, extra } = req.body;
    if (!p) throw new Error('path required');
    const base = path.basename(p).replace(/\.gguf$/i, '');
    const out = await launchServer({ path: p, ctx: ctx || 32768, ngl: ngl ?? 99, parallel: parallel || 4, extra, alias: base }, async (entry) => {
      const e = upsertEndpoint({ base_url: `http://127.0.0.1:${entry.port}`, name: `llama-server:${entry.port}`, kind: 'llamacpp' });
      q.run('UPDATE endpoints SET managed_pid=? WHERE id=?', entry.pid, e.id);
      await connect({ base_url: `http://127.0.0.1:${entry.port}` });
      broadcast('models', {});
      broadcast('server', { port: entry.port, status: 'ready' });
    });
    res.json(out);
  } catch (e) { res.status(400).json({ error: e.message }); }
});

app.delete('/api/local/servers/:port', (req, res) => {
  const port = Number(req.params.port);
  const ok = stopServer(port);
  q.run('UPDATE endpoints SET managed_pid=NULL WHERE base_url=?', `http://127.0.0.1:${port}`);
  setTimeout(() => broadcast('server', { port, status: 'stopped' }), 500);
  res.json({ ok });
});

// ------------------------------------------------------------------ routes: runs
app.post('/api/runs', (req, res) => {
  try {
    const { model_ids, suites, config, label } = req.body;
    if (!Array.isArray(model_ids) || !model_ids.length) throw new Error('select at least one model');
    const runs = createRuns({ modelIds: model_ids.map(Number), suites: suites?.length ? suites : Object.keys(SUITES), config, label });
    res.json({ runs });
  } catch (e) { res.status(400).json({ error: e.message }); }
});

app.get('/api/runs', (req, res) => {
  const lim = Math.min(Number(req.query.limit) || 200, 1000);
  const where = [];
  const params = [];
  if (req.query.model) { where.push('r.model_pk=?'); params.push(Number(req.query.model)); }
  if (req.query.status) { where.push('r.status=?'); params.push(String(req.query.status)); }
  const rows = q.all(
    `SELECT r.*, m.model_id, m.label AS model_label, e.name AS endpoint_name, e.base_url, e.kind
     FROM runs r JOIN models m ON m.id=r.model_pk JOIN endpoints e ON e.id=m.endpoint_id
     ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY r.id DESC LIMIT ${lim}`, ...params);
  const suites = q.all('SELECT * FROM run_suites WHERE run_id IN (SELECT id FROM (SELECT id FROM runs ORDER BY id DESC LIMIT 1000))');
  const by = new Map();
  for (const s of suites) { if (!by.has(s.run_id)) by.set(s.run_id, {}); by.get(s.run_id)[s.suite] = { n: s.n, passed: s.passed, score: s.score, metrics: parse(s.metrics, {}) }; }
  res.json(rows.map((r) => ({ ...hydrate(r), suite_results: by.get(r.id) || {} })));
});

app.get('/api/runs/:id', (req, res) => {
  const run = getRun(Number(req.params.id));
  if (!run) return res.status(404).json({ error: 'not found' });
  const suites = Object.fromEntries(q.all('SELECT * FROM run_suites WHERE run_id=?', run.id).map((s) => [s.suite, { n: s.n, passed: s.passed, score: s.score, metrics: parse(s.metrics, {}) }]));
  const results = q.all(
    `SELECT id,run_id,suite,item_id,title,expected,got,score,detail,error,ttft_ms,ttfc_ms,total_ms,prompt_tokens,completion_tokens,tps,pp_tps,finish,extra,created_at FROM results WHERE run_id=? ORDER BY id`, run.id);
  res.json({ run, suites, results });
});

app.get('/api/results/:id', (req, res) => {
  const r = q.get('SELECT * FROM results WHERE id=?', Number(req.params.id));
  if (!r) return res.status(404).json({ error: 'not found' });
  res.json(r);
});

app.post('/api/runs/:id/resume', (req, res) => {
  try { res.json({ run: resumeRun(Number(req.params.id), { add: req.body?.suites || [], redo: req.body?.redo || [], only: req.body?.only || [] }) }); } catch (e) { res.status(400).json({ error: e.message }); }
});
app.post('/api/runs/:id/cancel', (req, res) => res.json({ ok: cancelRun(Number(req.params.id)) }));

app.delete('/api/runs/:id', (req, res) => {
  const id = Number(req.params.id);
  if (isActive(id)) return res.status(409).json({ error: 'run is active, cancel it first' });
  q.run('DELETE FROM runs WHERE id=?', id);
  broadcast('models', {});
  broadcast('run', { run: null, deleted: id });
  res.json({ ok: true });
});

// Score history per model (for trend charts)
app.get('/api/history', (req, res) => {
  const rows = q.all(
    `SELECT r.id, r.model_pk, r.score, r.created_at, r.status, r.label,
            (SELECT metrics FROM run_suites WHERE run_id=r.id AND suite='speed') AS speed
     FROM runs r WHERE r.status IN ('done','cancelled') AND r.bench='${BENCH_VERSION}' ${req.query.model ? 'AND r.model_pk=?' : ''} ORDER BY r.id`, ...(req.query.model ? [Number(req.query.model)] : []));
  res.json(rows.map((r) => ({ ...r, speed: parse(r.speed, null) })));
});

// ------------------------------------------------------------------ SSE
app.get('/api/events', (req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  res.write(`data: ${JSON.stringify({ type: 'hello' })}\n\n`);
  subscribe(res);
  const hb = setInterval(() => res.write(': hb\n\n'), 20000);
  res.on('close', () => clearInterval(hb));
});

// ------------------------------------------------------------------ static (production build)
const dist = path.join(here, '..', 'web', 'dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get(/^\/(?!api).*/, (_q, res) => res.sendFile(path.join(dist, 'index.html')));
}

app.listen(PORT, HOST, async () => {
  console.log(`llmbench API on http://${HOST}:${PORT}${fs.existsSync(dist) ? '  (serving built UI)' : '  (UI: run `npm run dev`)'}`);
  if (!q.get('SELECT COUNT(*) c FROM endpoints').c) {
    const found = await scanLocal();
    if (found.length) console.log(`auto-registered ${found.length} local server(s)`);
  }
});

for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { stopAll(); process.exit(0); });
