// Re-grades stored responses of answer-extraction suites with the current graders, then re-aggregates the runs.
// Usage: LLMBENCH_DATA=<dir> node server/regrade.mjs [--from v2] [--apply]    (dry run unless --apply)
import { q, parse, nn } from './db.mjs';
import { SUITES, BENCH_VERSION } from './suites/index.mjs';
import { finalizeRun } from './runner.mjs';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const from = arg('--from', 'v2');
const apply = process.argv.includes('--apply');
const SUITE_IDS = ['math', 'logic', 'trace'];

for (const run of q.all('SELECT * FROM runs WHERE bench=? ORDER BY id', from)) {
  const cfg = parse(run.config, {});
  const before = { score: run.score };
  let changed = 0; let mismatched = 0;
  for (const sid of SUITE_IDS) {
    const items = new Map(SUITES[sid].build({ ctxLimit: cfg.ctxLimit ?? 8192, maxTokens: cfg.maxTokens, seed: run.id }).map((i) => [i.id, i]));
    for (const r of q.all('SELECT * FROM results WHERE run_id=? AND suite=?', run.id, sid)) {
      const item = items.get(r.item_id);
      if (!item || r.error) continue;
      const g = await item.grade({ content: r.response || '', reasoning: r.reasoning || '', finish: r.finish, completionTokens: r.completion_tokens });
      if (r.expected != null && String(g.expected) !== String(r.expected)) { mismatched++; continue; } // item differs from the one asked: leave alone
      if (r.finish === 'length') g.detail = `${g.detail ? `${g.detail} · ` : ''}hit max_tokens (${r.completion_tokens} tok)`;
      if ((r.score ?? 0) !== g.score || r.got !== g.got) {
        changed++;
        if (apply) q.run('UPDATE results SET score=?, got=?, detail=? WHERE id=?', g.score, nn(g.got), nn(g.detail), r.id);
      }
    }
  }
  if (apply) { finalizeRun(run.id); q.run('UPDATE runs SET bench=? WHERE id=?', BENCH_VERSION, run.id); }
  const after = apply ? q.get('SELECT score FROM runs WHERE id=?', run.id).score : null;
  console.log(`run #${run.id} (${run.status}) items changed: ${changed}${mismatched ? `, skipped (item mismatch): ${mismatched}` : ''}  score ${before.score?.toFixed(3) ?? '—'}${apply ? ` -> ${after?.toFixed(3) ?? '—'}` : ' (dry run)'}`);
}
