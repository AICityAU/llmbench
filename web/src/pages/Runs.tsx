import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { History, Trash2, Square, ChevronRight, ArrowLeft, Play, Clock, RotateCcw, Cpu, Brain, Search as SearchIcon, Zap } from 'lucide-react';
import { api } from '../api';
import { useStore, useRoute, go } from '../store';
import { Card, ScoreRing, StatusChip, SearchBox, Seg, Empty, Bar, Chip, SuiteIcon, CountUp, Dot, Chevron } from '../components/ui';
import { LiveSpark } from '../components/Charts';
import { shortName, fmtMs, fmtPct, fmtNum, fmtInt, ago, scoreColor, modelColor, whPer1k, fmtWh } from '../util';

export default function Runs() {
  const route = useRoute();
  const id = route.segs[1] ? Number(route.segs[1]) : null;
  return id ? <RunDetail id={id} /> : <RunList />;
}

const dur = (r: any) => (r.started_at ? fmtMs((r.finished_at || Date.now()) - r.started_at) : '—');

function RunList() {
  const { runs, refreshRuns, toast, suites, loaded } = useStore();
  const [q, setQ] = useState('');
  const [st, setSt] = useState('all');
  const list = useMemo(() => runs.filter((r) => (st === 'all' || r.status === st) && (!q || `${r.model_id} ${r.model_label || ''} ${r.label || ''} ${r.endpoint_name}`.toLowerCase().includes(q.toLowerCase()))), [runs, q, st]);
  return (
    <div>
      <div className="page-head"><div><h1>History</h1><p>Every benchmark ever launched, with scores, speed and the full prompt-by-prompt record.</p></div></div>
      <div className="row wrap" style={{ marginBottom: 20, gap: 14 }}>
        <div style={{ flex: '1 1 320px', maxWidth: 460 }}><SearchBox value={q} onChange={setQ} placeholder="Filter by model, label, server…" /></div>
        <Seg id="st" value={st} onChange={setSt} options={[{ v: 'all', label: 'All' }, { v: 'running', label: 'Running' }, { v: 'done', label: 'Done' }, { v: 'failed', label: 'Failed' }]} />
      </div>
      {loaded && !list.length ? <Empty icon={<History />} title="No runs">Launch a benchmark from the “New benchmark” button.</Empty> : (
        <Card>
          <div style={{ overflowX: 'auto' }}>
            <table className="tbl">
              <thead><tr><th>#</th><th>Model</th><th>Status</th><th>Suites</th><th style={{ textAlign: 'right' }}>Score</th><th style={{ textAlign: 'right' }}>Decode</th><th style={{ textAlign: 'right' }}>TTFT</th><th>Duration</th><th>When</th><th /></tr></thead>
              <tbody>
                <AnimatePresence initial={false}>
                  {list.map((r) => {
                    const sp = r.suite_results?.speed?.metrics;
                    return (
                      <motion.tr key={r.id} layout initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="click" onClick={() => go(`/runs/${r.id}`)}>
                        <td className="mono faint">{r.id}</td>
                        <td><div className="row" style={{ gap: 8 }}><Dot id={r.model_pk} size={8} /><div><div className="mname" style={{ maxWidth: 260 }}>{shortName({ model_id: r.model_id, label: r.model_label })}</div>{r.label && <div className="msub">{r.label}</div>}</div></div></td>
                        <td>{r.status === 'running' ? <div style={{ width: 130 }}><div className="row small" style={{ marginBottom: 5 }}><StatusChip status="running" /><span className="muted">{r.done_items}/{r.total_items}</span></div><Bar value={r.total_items ? r.done_items / r.total_items : 0} color="#22d3ee" size="sm" shimmer /></div> : <StatusChip status={r.status} />}</td>
                        <td><div className="row" style={{ gap: 4 }}>{r.suites.map((s: string) => { const m = suites.find((x) => x.id === s); return <span key={s} title={m?.name} style={{ color: m?.color, display: 'inline-flex' }}><span style={{ width: 16, height: 16, display: 'inline-flex' }}><SuiteIcon name={m?.icon || ''} /></span></span>; })}</div></td>
                        <td className="num" style={{ textAlign: 'right', color: scoreColor(r.score), fontSize: 15 }}>{r.score != null ? fmtPct(r.score) : '—'}</td>
                        <td className="num" style={{ textAlign: 'right' }}>{sp?.decode_tps != null ? `${fmtNum(sp.decode_tps, 0)} t/s` : '—'}</td>
                        <td className="num" style={{ textAlign: 'right' }}>{sp?.ttft_ms != null ? fmtMs(sp.ttft_ms) : '—'}</td>
                        <td className="muted">{dur(r)}</td>
                        <td className="muted">{ago(r.created_at)}</td>
                        <td onClick={(e) => e.stopPropagation()}>
                          {(r.status === 'running' || r.status === 'queued')
                            ? <button className="btn sm danger icon" title="Cancel" onClick={async () => { await api.post(`/api/runs/${r.id}/cancel`); toast('Cancelling…'); }}><Square /></button>
                            : <button className="btn sm ghost icon" title="Delete" onClick={async () => { if (!confirm(`Delete run #${r.id}?`)) return; await api.del(`/api/runs/${r.id}`); refreshRuns(); }}><Trash2 /></button>}
                        </td>
                      </motion.tr>
                    );
                  })}
                </AnimatePresence>
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}

// ============================================================ detail
function RunDetail({ id }: { id: number }) {
  const { runs, suites, live, current, toast, openRun, refreshRuns } = useStore();
  const [data, setData] = useState<any>(null);
  const [filter, setFilter] = useState<'all' | 'fail'>('all');
  const [openSuite, setOpenSuite] = useState<string | null>(null);
  const live_run = runs.find((r) => r.id === id);
  const status = live_run?.status ?? data?.run?.status;

  const load = () => api.get(`/api/runs/${id}`).then(setData).catch((e) => toast(e.message, 'err'));
  useEffect(() => { setData(null); load(); }, [id]);
  useEffect(() => { if (status && ['done', 'failed', 'cancelled'].includes(status)) load(); }, [status]);

  if (!data) return <div className="skeleton" style={{ height: 300 }} />;
  const run = { ...data.run, ...(live_run || {}) };
  const running = run.status === 'running' || run.status === 'queued';
  const pct = run.total_items ? run.done_items / run.total_items : 0;
  const items: any[] = running ? (live[id] || []) : data.results;
  const liveTps = (live[id] || []).map((i) => i.tps).filter((v) => v != null);
  const curSuite = current[id];
  const sp = data.suites.speed?.metrics;
  const en = data.suites.energy?.metrics; // set once the Energy suite has been measured

  return (
    <div>
      <button className="btn ghost sm" onClick={() => go('/runs')} style={{ marginBottom: 14 }}><ArrowLeft /> History</button>
      <div className="page-head" style={{ marginTop: 0 }}>
        <div>
          <div className="row" style={{ gap: 12, marginBottom: 8 }}><StatusChip status={run.status} /><span className="mono faint">run #{run.id}</span>{run.label && <Chip tone="violet">{run.label}</Chip>}</div>
          <h1 style={{ fontSize: 28 }}>{shortName({ model_id: run.model_id, label: run.model_label })}</h1>
          <p className="mono" style={{ fontSize: 12.5 }}>{run.model_id} · {run.base_url} · started {ago(run.started_at || run.created_at)} · {dur(run)}</p>
        </div>
        <div className="row">
          {running ? <button className="btn danger" onClick={async () => { await api.post(`/api/runs/${id}/cancel`); toast('Cancelling…'); }}><Square /> Stop</button> : <>
            {(run.status === 'cancelled' || run.status === 'failed') && run.done_items < run.total_items && <button className="btn primary" onClick={async () => { try { await api.post(`/api/runs/${id}/resume`); toast('Resuming…'); } catch (e: any) { toast(String(e?.message || e)); } }}><Play /> Resume ({run.done_items}/{run.total_items})</button>}
            {run.status === 'done' && <button className="btn" title="Run only the items this run is missing (e.g. long-context documents that did not fit the context at the time)" onClick={async () => { try { await api.post(`/api/runs/${id}/resume`); toast('Looking for missing items…'); } catch (e: any) { toast(String(e?.message || e)); } }}><Play /> Run missing items</button>}
            <button className="btn" title="Add the Energy suite to this run (needs a power sampler on the GPU host: set the server's power URL in Servers). Existing results are kept." onClick={async () => { try { await api.post(`/api/runs/${id}/resume`, run.suites.includes('energy') && data.suites.energy?.metrics?.decode_j_per_tok != null ? { redo: ['energy'], only: ['energy'] } : { suites: ['energy'], only: ['energy'] }); toast('Measuring energy…'); } catch (e: any) { toast(String(e?.message || e)); } }}><Zap /> {data.suites.energy?.metrics?.decode_j_per_tok != null ? 'Re-measure energy' : 'Measure energy'}</button>
            <button className="btn" onClick={() => openRun([run.model_pk])}><RotateCcw /> Run again</button>
            <button className="btn danger" onClick={async () => { if (!confirm('Delete this run?')) return; await api.del(`/api/runs/${id}`); refreshRuns(); go('/runs'); }}><Trash2 /> Delete</button></>}
        </div>
      </div>

      {run.error && <div className="card card-pad" style={{ borderColor: 'rgba(248,113,113,.4)', color: 'var(--red)', marginBottom: 18 }}>{run.error}</div>}

      {running && (
        <Card className="card-pad" style={{ marginBottom: 18, borderColor: 'rgba(34,211,238,.35)' }}>
          <div className="row" style={{ marginBottom: 14 }}>
            <div className="live-dot" /><b>{run.status === 'queued' ? 'Waiting in queue…' : `Running ${curSuite ? suites.find((s) => s.id === curSuite)?.name : ''}`}</b>
            <div className="spacer" /><span className="num" style={{ fontSize: 22 }}><CountUp value={pct * 100} decimals={0} suffix="%" duration={0.4} /></span>
            <span className="muted small">{run.done_items}/{run.total_items}</span>
          </div>
          <Bar value={pct} color="#22d3ee" size="lg" shimmer />
          <div className="grid g-main" style={{ marginTop: 18, gap: 24 }}>
            <div>
              <div className="card-title" style={{ marginBottom: 6 }}><Zap /> Live decode speed</div>
              <LiveSpark values={liveTps.slice(-60)} />
              <div className="row small muted" style={{ gap: 18 }}><span>last: <b className="num" style={{ color: 'var(--text)' }}>{liveTps.length ? fmtNum(liveTps[liveTps.length - 1], 1) : '—'} t/s</b></span><span>avg: <b className="num" style={{ color: 'var(--text)' }}>{liveTps.length ? fmtNum(liveTps.reduce((a: number, b: number) => a + b, 0) / liveTps.length, 1) : '—'} t/s</b></span></div>
            </div>
            <div style={{ maxHeight: 200, overflow: 'hidden', display: 'flex', flexDirection: 'column-reverse', gap: 4 }}>
              <AnimatePresence initial={false}>
                {[...(live[id] || [])].slice(-6).map((it) => (
                  <motion.div key={it.id} layout initial={{ opacity: 0, y: -10, height: 0 }} animate={{ opacity: 1, y: 0, height: 'auto' }} className="row small" style={{ gap: 10, padding: '5px 10px', borderRadius: 10, background: 'rgba(255,255,255,.03)' }}>
                    <span style={{ color: it.score == null ? 'var(--cyan)' : it.score >= 0.999 ? 'var(--green)' : 'var(--red)', fontWeight: 700, width: 14 }}>{it.score == null ? '•' : it.score >= 0.999 ? '✓' : '✗'}</span>
                    <span style={{ flex: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{it.item_id}</span>
                    <span className="muted mono">{it.tps != null ? `${fmtNum(it.tps, 0)} t/s` : ''}</span>
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>
          </div>
        </Card>
      )}

      {!running && (
        <div className="grid" style={{ gridTemplateColumns: '240px 1fr', gap: 18, marginBottom: 18 }}>
          <Card className="card-pad" style={{ display: 'grid', placeItems: 'center', textAlign: 'center' }}>
            <div><div className="card-title" style={{ justifyContent: 'center' }}>Overall</div><ScoreRing value={run.score} size={128} stroke={11} />
              <div className="muted small" style={{ marginTop: 12 }}>mean of {Object.values<any>(data.suites).filter((s) => s.score != null).length} quality suites</div></div>
          </Card>
          <div className="grid g2" style={{ gap: 12 }}>
            {[
              { l: 'Decode speed', v: sp?.decode_tps, f: (v: number) => `${fmtNum(v, 1)} t/s`, i: Zap, c: '#22d3ee' },
              { l: 'Time to first token', v: sp?.ttft_ms, f: fmtMs, i: Clock, c: '#a78bfa' },
              { l: 'Parallel throughput', v: sp?.parallel_tps, f: (v: number) => `${fmtNum(v, 0)} t/s ×${sp?.parallel_n}`, i: Cpu, c: '#f472b6' },
              { l: 'Prompt processing', v: sp?.pp ? Math.max(...Object.values<any>(sp.pp).map((x) => x.tps || 0)) : null, f: (v: number) => `${fmtNum(v, 0)} t/s`, i: Brain, c: '#34d399' },
            ].map((k) => (
              <Card key={k.l} className="kpi" style={{ padding: '16px 20px' }}>
                <div className="l"><span className="ic" style={{ background: `${k.c}22`, color: k.c }}><k.i /></span>{k.l}</div>
                <div className="v" style={{ fontSize: 26 }}>{k.v != null ? k.f(k.v) : <span className="faint">—</span>}</div>
              </Card>
            ))}
          </div>
        </div>
      )}

      {!running && (sp?.pp || en?.decode_j_per_tok != null) && (
        <Card className="card-pad" style={{ marginBottom: 18 }}>
          <h3 className="card-title"><Zap /> Prompt processing by context size & Energy</h3>
          <div className="grid g3">
            {Object.entries<any>(sp?.pp || {}).map(([k, v]) => <div key={k} className="stat"><b>{fmtNum(v.tps, 0)} t/s</b><span>{k} · {fmtInt(v.tokens)} tok · TTFT {fmtMs(v.ttft_ms)}</span></div>)}
            {en?.decode_j_per_tok != null && <div className="stat"><b>{fmtWh(whPer1k(en.decode_j_per_tok))} Wh/1k tok</b><span>energy · decode</span></div>}
          </div>
        </Card>
      )}

      <div className="row" style={{ margin: '28px 0 14px' }}>
        <h3 className="card-title" style={{ margin: 0 }}>Suites & prompts</h3><div className="spacer" />
        <Seg id="flt" value={filter} onChange={setFilter} options={[{ v: 'all', label: 'All prompts' }, { v: 'fail', label: 'Failures only' }]} />
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {run.suites.map((sid: string) => {
          const s = suites.find((x) => x.id === sid)!;
          const sr = data.suites[sid];
          const rows = items.filter((r) => r.suite === sid && (filter === 'all' || (r.score != null && r.score < 0.999) || r.error));
          const isOpen = openSuite === sid;
          return (
            <Card key={sid}>
              <div className="row" style={{ padding: '16px 20px', cursor: 'pointer', gap: 14 }} onClick={() => setOpenSuite(isOpen ? null : sid)}>
                <div className="suite-ic" style={{ ['--c' as any]: s?.color }}><SuiteIcon name={s?.icon || ''} /></div>
                <div style={{ flex: 1, minWidth: 0 }}><b>{s?.name}</b><div className="msub">{sr ? `${sr.passed}/${sr.n} ${sid === 'speed' || sid === 'energy' ? 'measured' : 'passed'}` : running ? 'pending…' : 'no data'}{sr?.metrics?.errors ? ` · ${sr.metrics.errors} errors` : ''}{sid === 'energy' && sr?.metrics?.decode_j_per_tok != null ? ` · ${fmtWh(whPer1k(sr.metrics.decode_j_per_tok))} Wh/1k tok decode · ${fmtNum(sr.metrics.decode_w, 0)} W (idle ${fmtNum(sr.metrics.idle_w, 0)} W)${sr.metrics.parallel_j_per_tok != null ? ` · ${fmtWh(whPer1k(sr.metrics.parallel_j_per_tok))} Wh/1k tok parallel` : ''}` : ''}{sr?.metrics?.truncated && sid !== 'speed' ? ` · ${sr.metrics.truncated} truncated` : ''}</div></div>
                {sr && sid !== 'speed' && sid !== 'energy' && <div style={{ width: 200 }}><Bar value={sr.score ?? 0} color={s?.color} /></div>}
                {sr && sid !== 'speed' && sid !== 'energy' && <span className="num" style={{ width: 56, textAlign: 'right', fontSize: 16, color: scoreColor(sr.score) }}>{fmtPct(sr.score)}</span>}
                {sr && <span className="muted small mono" style={{ width: 90, textAlign: 'right' }}>{sr.metrics.avg_tps != null ? `${fmtNum(sr.metrics.avg_tps, 0)} t/s` : ''}</span>}
                {!running && sid !== 'speed' && sid !== 'energy' && <button className="btn sm ghost icon" title={`Re-run the ${s?.name} suite only (discards its stored results)`} onClick={async (e) => { e.stopPropagation(); if (!confirm(`Re-run only "${s?.name}"? Its stored results in this run will be replaced.`)) return; try { await api.post(`/api/runs/${id}/resume`, { redo: [sid] }); toast('Re-running suite…'); } catch (er: any) { toast(String(er?.message || er)); } }}><RotateCcw /></button>}
                <Chevron open={isOpen} />
              </div>
              {sid === 'energy' && <EnergyPanel rows={items.filter((r) => r.suite === 'energy')} running={running} />}
              <AnimatePresence initial={false}>
                {isOpen && (
                  <motion.div initial={{ height: 0 }} animate={{ height: 'auto' }} exit={{ height: 0 }} style={{ overflow: 'hidden' }}>
                    <div style={{ borderTop: '1px solid var(--border)' }}>
                      {sid === 'longctx' && sr?.metrics?.by_length && (
                        <div className="row wrap" style={{ gap: 10, padding: '14px 20px' }}>{Object.entries<any>(sr.metrics.by_length).map(([k, v]) => <Chip key={k} tone={v >= 0.99 ? 'green' : v > 0.5 ? 'amber' : 'red'}>~{Number(k) / 1000}k tok · {fmtPct(v)}</Chip>)}</div>
                      )}
                      {rows.length === 0 && <div className="muted small" style={{ padding: 20 }}>{filter === 'fail' ? 'No failures 🎉' : 'No prompts yet.'}</div>}
                      {rows.map((r) => <ItemRow key={r.id} r={r} />)}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </Card>
          );
        })}
        {!run.suites.includes('energy') && !running && (
          <Card className="card-pad">
            <div className="row" style={{ gap: 14 }}>
              <div className="suite-ic" style={{ ['--c' as any]: '#facc15' }}><Zap /></div>
              <div style={{ flex: 1 }}><b>Energy per token</b><div className="msub">Not measured yet. Needs a power sampler (powerd.mjs) on the GPU host and its URL set on the server (Servers → ⚡ power URL). Existing results are kept.</div></div>
              <button className="btn" onClick={async () => { try { await api.post(`/api/runs/${id}/resume`, { suites: ['energy'], only: ['energy'] }); toast('Measuring energy…'); } catch (e: any) { toast(String(e?.message || e)); } }}><Zap /> Measure energy</button>
            </div>
          </Card>
        )}
      </div>

      <Card className="card-pad" style={{ marginTop: 22 }}>
        <h3 className="card-title">Configuration & server</h3>
        <div className="grid g2" style={{ gap: 6 }}>
          {Object.entries({ ...run.config, ...(run.meta || {}) }).map(([k, v]: any) => (
            <div key={k} className="row small" style={{ justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px dashed var(--border)' }}><span className="muted">{k}</span><span className="mono" style={{ maxWidth: 360, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{v == null ? '—' : String(v)}</span></div>
          ))}
        </div>
      </Card>
    </div>
  );
}

function EnergyPanel({ rows, running }: { rows: any[]; running: boolean }) {
  const ex = (r: any) => { try { return JSON.parse(r.extra || '{}'); } catch { return {}; } };
  const ok = rows.filter((r) => !r.error);
  const errs = rows.filter((r) => r.error);
  const NAMES: Record<string, string> = { idle: 'Idle (model loaded)', decode: 'Decode', 'prefill-4k': 'Prefill 4k', parallel: '4 parallel streams' };
  return (
    <div style={{ borderTop: '1px solid var(--border)', padding: '14px 20px' }}>
      {errs.map((r) => <div key={r.id} className="small" style={{ color: 'var(--red)', marginBottom: 8 }}>⚠ {r.error}</div>)}
      {ok.length === 0 && !errs.length && <div className="muted small">{running ? 'Measuring… (about 1 minute)' : 'No measurement yet.'}</div>}
      {ok.length > 0 && (
        <table className="tbl" style={{ width: '100%' }}>
          <thead><tr><th>Step</th><th style={{ textAlign: 'right' }}>Avg W</th><th style={{ textAlign: 'right' }}>Peak W</th><th style={{ textAlign: 'right' }}>Time</th><th style={{ textAlign: 'right' }}>Tokens</th><th style={{ textAlign: 'right' }}>Net J</th><th style={{ textAlign: 'right' }}>Wh / 1k tok</th></tr></thead>
          <tbody>{ok.map((r) => { const e = ex(r); return (
            <tr key={r.id}>
              <td>{NAMES[r.item_id] || r.item_id}</td>
              <td className="num" style={{ textAlign: 'right' }}>{e.avg_w != null ? fmtNum(e.avg_w, 0) : '—'}</td>
              <td className="num" style={{ textAlign: 'right' }}>{e.peak_w != null ? fmtNum(e.peak_w, 0) : '—'}</td>
              <td className="num" style={{ textAlign: 'right' }}>{e.secs != null ? `${fmtNum(e.secs, 1)} s` : '—'}</td>
              <td className="num" style={{ textAlign: 'right' }}>{e.tokens ? fmtNum(e.tokens, 0) : '—'}</td>
              <td className="num" style={{ textAlign: 'right' }}>{e.net_joules != null ? fmtNum(e.net_joules, 0) : '—'}</td>
              <td className="num" style={{ textAlign: 'right', fontWeight: 700 }}>{fmtWh(whPer1k(e.j_per_tok))}</td>
            </tr>); })}</tbody>
        </table>
      )}
      {ok.length > 0 && <div className="faint small" style={{ marginTop: 8 }}>Net J = energy above the idle baseline. Wh / 1k tok = watt-hours per 1000 generated tokens (per 1000 prompt tokens for Prefill); 1 Wh = 3600 J.</div>}
    </div>
  );
}

function ItemRow({ r }: { r: any }) {
  const [open, setOpen] = useState(false);
  const [full, setFull] = useState<any>(null);
  useEffect(() => { if (open && !full) api.get(`/api/results/${r.id}`).then(setFull); }, [open]);
  const ok = r.score != null && r.score >= 0.999;
  const col = r.score == null ? 'var(--cyan)' : ok ? 'var(--green)' : 'var(--red)';
  return (
    <div style={{ borderBottom: '1px solid var(--border)' }}>
      <div className="row" style={{ padding: '10px 20px', cursor: 'pointer', gap: 14 }} onClick={() => setOpen(!open)}>
        <span style={{ color: col, fontWeight: 800, width: 16 }}>{r.score == null ? '•' : ok ? '✓' : r.score > 0 ? '◐' : '✗'}</span>
        <span className="mono small" style={{ width: 170, flex: 'none', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.item_id}</span>
        <span className="small muted" style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.error ? <span style={{ color: 'var(--red)' }}>{r.error}</span> : r.score == null ? r.title : `expected ${r.expected} · got ${(r.got || '').replace(/\s+/g, ' ')}`}</span>
        <span className="mono small faint" style={{ width: 70, textAlign: 'right' }}>{fmtMs(r.ttft_ms)}</span>
        <span className="mono small faint" style={{ width: 70, textAlign: 'right' }}>{r.tps != null ? `${fmtNum(r.tps, 0)} t/s` : ''}</span>
        <span className="mono small faint" style={{ width: 62, textAlign: 'right' }}>{r.completion_tokens ?? ''} tok</span>
        <ChevronRight size={15} style={{ transition: 'transform .2s', transform: open ? 'rotate(90deg)' : 'none', flex: 'none' }} />
      </div>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} style={{ overflow: 'hidden' }}>
            <div style={{ padding: '4px 20px 20px 50px', display: 'grid', gap: 12 }}>
              {!full ? <div className="skeleton" style={{ height: 80 }} /> : <>
                {r.detail && <div className="small" style={{ color: 'var(--amber)' }}>⚑ {r.detail}</div>}
                <div><div className="faint small" style={{ marginBottom: 5 }}>PROMPT</div><div className="pre">{full.prompt}</div></div>
                {full.reasoning && <div><div className="faint small" style={{ marginBottom: 5 }}>REASONING ({full.reasoning.length.toLocaleString()} chars)</div><div className="pre think">{full.reasoning}</div></div>}
                <div><div className="faint small" style={{ marginBottom: 5 }}>RESPONSE</div><div className="pre">{full.response || '(empty)'}</div></div>
                <div className="row small muted wrap" style={{ gap: 18 }}>
                  <span>TTFT <b className="num">{fmtMs(r.ttft_ms)}</b></span>
                  <span>first answer token <b className="num">{fmtMs(r.ttfc_ms)}</b></span>
                  <span>total <b className="num">{fmtMs(r.total_ms)}</b></span>
                  <span>prompt <b className="num">{r.prompt_tokens ?? '—'}</b> tok</span>
                  <span>prefill <b className="num">{r.pp_tps ? `${fmtNum(r.pp_tps, 0)} t/s` : '—'}</b></span>
                  <span>finish <b>{r.finish ?? '—'}</b></span>
                </div>
              </>}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
