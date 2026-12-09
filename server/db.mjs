import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const dataDir = process.env.LLMBENCH_DATA || path.join(here, '..', 'data');
fs.mkdirSync(dataDir, { recursive: true });

export const db = new DatabaseSync(path.join(dataDir, 'llmbench.sqlite'));
db.exec(`
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS endpoints (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  base_url TEXT NOT NULL UNIQUE,
  api_key TEXT,
  kind TEXT NOT NULL DEFAULT 'openai',      -- llamacpp | ollama | openai
  managed_pid INTEGER,                       -- set when llmbench launched the server itself
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS models (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  endpoint_id INTEGER NOT NULL REFERENCES endpoints(id) ON DELETE CASCADE,
  model_id TEXT NOT NULL,
  label TEXT,
  custom INTEGER NOT NULL DEFAULT 0,
  params_b REAL,
  quant TEXT,
  family TEXT,
  notes TEXT,
  created_at INTEGER NOT NULL,
  UNIQUE (endpoint_id, model_id)
);

CREATE TABLE IF NOT EXISTS runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  model_pk INTEGER NOT NULL REFERENCES models(id) ON DELETE CASCADE,
  status TEXT NOT NULL,                      -- queued | running | done | failed | cancelled
  suites TEXT NOT NULL,                      -- JSON array of suite ids
  config TEXT NOT NULL,                      -- JSON
  meta TEXT,                                 -- JSON (server probe)
  score REAL,                                -- overall quality score 0..1
  total_items INTEGER NOT NULL DEFAULT 0,
  done_items INTEGER NOT NULL DEFAULT 0,
  error TEXT,
  label TEXT,
  created_at INTEGER NOT NULL,
  started_at INTEGER,
  finished_at INTEGER
);

CREATE TABLE IF NOT EXISTS run_suites (
  run_id INTEGER NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
  suite TEXT NOT NULL,
  n INTEGER NOT NULL,
  passed INTEGER NOT NULL,
  score REAL,                                -- null for speed suite
  metrics TEXT,                              -- JSON
  PRIMARY KEY (run_id, suite)
);

CREATE TABLE IF NOT EXISTS results (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id INTEGER NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
  suite TEXT NOT NULL,
  item_id TEXT NOT NULL,
  title TEXT,
  prompt TEXT,
  response TEXT,
  reasoning TEXT,
  expected TEXT,
  got TEXT,
  score REAL,
  detail TEXT,
  error TEXT,
  ttft_ms REAL,
  ttfc_ms REAL,
  total_ms REAL,
  prompt_tokens INTEGER,
  completion_tokens INTEGER,
  tps REAL,
  pp_tps REAL,
  finish TEXT,
  extra TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_results_run ON results(run_id);
CREATE INDEX IF NOT EXISTS idx_runs_model ON runs(model_pk);
`);

// v1 = original (saturated) benchmark; new runs are tagged with the current BENCH_VERSION
try { db.exec("ALTER TABLE runs ADD COLUMN bench TEXT NOT NULL DEFAULT 'v1'"); } catch { /* already migrated */ }

try { db.exec('ALTER TABLE endpoints ADD COLUMN backend TEXT'); } catch { /* already migrated */ }
try { db.exec('ALTER TABLE endpoints ADD COLUMN power_url TEXT'); } catch { /* already migrated */ } // base URL of a powerd.mjs sampler on the GPU host (energy suite)
try { db.exec('ALTER TABLE models ADD COLUMN archived INTEGER NOT NULL DEFAULT 0'); } catch { /* already migrated */ } // hidden from the Models list, results kept

export const now = () => Date.now();
export const q = {
  all: (sql, ...p) => db.prepare(sql).all(...p),
  get: (sql, ...p) => db.prepare(sql).get(...p),
  run: (sql, ...p) => db.prepare(sql).run(...p),
};
export const nn = (v) => (v === undefined ? null : v);
export const parse = (s, d = null) => {
  if (s == null) return d;
  try { return JSON.parse(s); } catch { return d; }
};
