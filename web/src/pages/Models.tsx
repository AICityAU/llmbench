import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Play, Plus, Check, GitCompare, Trash2, X, RefreshCw, Server, Pencil, Zap, Timer, Layers } from 'lucide-react';
import { api } from '../api';
import { useStore, useRoute, go } from '../store';
import { Card, ScoreRing, Chip, SearchBox, matchModel, Seg, Empty, Bar, SuiteIcon, Dot, StatusChip, BackendChip, backendLabel } from '../components/ui';
import { TrendChart } from '../components/Charts';
import { shortName, speedOf, energyOf, whPer1k, fmtWh, fmtNum, fmtMs, fmtPct, ago, modelColor, QUALITY, scoreColor } from '../util';

type Sort = 'score' | 'speed' | 'name' | 'recent';

export default function Models() {
  const { models, query, setQuery, suites, setAddDialog, openRun, loaded } = useStore();
  const route = useRoute();
  const [sort, setSort] = useState<Sort>('score');
  const [ep, setEp] = useState('all');
  const [be, setBe] = useState('all');
  const [only, setOnly] = useState<'all' | 'bench' | 'new' | 'archived'>('all');
  const [sel, setSel] = useState<number[]>([]);
  const openId = route.params.get('open') ? Number(route.params.get('open')) : null;

  const endpoints = useMemo(() => [...new Map(models.map((m) => [m.endpoint_id, m.endpoint_name])).entries()], [models]);
  const backends = useMemo(() => [...new Set(models.map((m) => backendLabel(m.kind, m.backend)))].sort(), [models]);
  const list = useMemo(() => {
    const l = models.filter((m) => matchModel(m, query) && (ep === 'all' || String(m.endpoint_id) === ep) && (be === 'all' || backendLabel(m.kind, m.backend) === be) && (only === 'archived' ? !!m.archived : !m.archived) && (only === 'all' || only === 'archived' || (only === 'bench' ? m.overall != null || m.run_count > 0 : m.run_count === 0)));
    const cmp: any = { score: (a: any, b: any) => (b.overall ?? -1) - (a.overall ?? -1), speed: (a: any, b: any) => (speedOf(b).tps ?? -1) - (speedOf(a).tps ?? -1), name: (a: any, b: any) => shortName(a).localeCompare(shortName(b)), recent: (a: any, b: any) => (b.last_run_at ?? 0) - (a.last_run_at ?? 0) };
    return [...l].sort(cmp[sort]);
  }, [models, query, sort, ep, be, only]);

  const toggle = (id: number) => setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const opened = models.find((m) => m.id === openId) || null;

  return (
    <div>
      <div className="page-head">
        <div><h1>Models</h1><p>{models.length} models across {endpoints.length} server{endpoints.length !== 1 ? 's' : ''}. Search, select several to compare, or open one to see its full history.</p></div>
        <div className="row"><button className="btn" onClick={() => setAddDialog(true)}><Plus /> Add model</button></div>
      </div>

      <div className="row wrap" style={{ marginBottom: 22, gap: 14 }}>
        <div style={{ flex: '1 1 360px', maxWidth: 520 }}><SearchBox value={query} onChange={setQuery} placeholder="Search a model, family, quant, server…" kbd="Ctrl K" /></div>
        <Seg id="sort" value={sort} onChange={setSort} options={[{ v: 'score', label: 'Best score' }, { v: 'speed', label: 'Fastest' }, { v: 'recent', label: 'Recent' }, { v: 'name', label: 'A–Z' }]} />
        <Seg id="only" value={only} onChange={setOnly} options={[{ v: 'all', label: 'All' }, { v: 'bench', label: 'Benchmarked' }, { v: 'new', label: 'Untested' }, { v: 'archived', label: 'Archived' }]} />
        <Seg id="be" value={be} onChange={setBe} options={[{ v: 'all', label: 'All backends' }, ...backends.map((b) => ({ v: b, label: b }))]} />
        {endpoints.length > 1 && (
          <select className="input" style={{ width: 'auto' }} value={ep} onChange={(e) => setEp(e.target.value)}>
            <option value="all">All servers</option>
            {endpoints.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        )}
      </div>

      {loaded && !list.length ? (
        <Empty icon={<Server />} title={models.length ? `No model matches “${query}”` : 'No models yet'} action={<button className="btn primary" onClick={() => setAddDialog(true)}><Plus /> Add a model</button>}>
          Can’t find the one you just downloaded? Add it by URL, by hand, or launch a GGUF file straight from disk.
        </Empty>
      ) : (
        <motion.div layout className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))' }}>
          <AnimatePresence mode="popLayout">
            {list.map((m, i) => <ModelCard key={m.id} m={m} i={i} selected={sel.includes(m.id)} onToggle={() => toggle(m.id)} onOpen={() => go(`/models?open=${m.id}`)} />)}
          </AnimatePresence>
        </motion.div>
      )}

      <AnimatePresence>
        {sel.length > 0 && (
          <motion.div initial={{ y: 80, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 80, opacity: 0 }} transition={{ type: 'spring', stiffness: 400, damping: 32 }}
            style={{ position: 'fixed', bottom: 26, left: '50%', translate: '-50% 0', zIndex: 30, padding: '12px 14px 12px 22px', borderRadius: 18, background: 'rgba(20,20,34,.92)', border: '1px solid rgba(139,92,246,.5)', backdropFilter: 'blur(20px)', display: 'flex', gap: 14, alignItems: 'center', boxShadow: '0 30px 80px -20px rgba(0,0,0,.9), 0 0 50px -10px rgba(139,92,246,.5)' }}>
            <b>{sel.length} selected</b>
            <button className="btn primary sm" onClick={() => openRun(sel)}><Play /> Benchmark</button>
            <button className="btn sm" disabled={sel.length < 2} onClick={() => go(`/compare?m=${sel.join(',')}`)}><GitCompare /> Compare</button>
            <button className="btn ghost sm icon" onClick={() => setSel([])}><X /></button>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>{opened && <ModelDrawer key={opened.id} m={opened} onClose={() => go('/models')} />}</AnimatePresence>
    </div>
  );
}

const Val = ({ s }: { s: string }) => { const i = s.lastIndexOf(' '); return i < 0 ? <>{s}</> : <>{s.slice(0, i)}<small className="u">{s.slice(i)}</small></>; };

function ModelCard({ m, i, selected, onToggle, onOpen }: any) {
  const { openRun, activeRuns } = useStore();
  const sp = speedOf(m);
  const running = activeRuns.find((r) => r.model_pk === m.id);
  const { suites: allSuites } = useStore();
  return (
    <motion.div layout initial={{ opacity: 0, y: 24, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, scale: 0.9 }} transition={{ delay: Math.min(i, 12) * 0.035, type: 'spring', stiffness: 300, damping: 30 }}>
      <Card lift className={`mcard ${selected ? 'sel' : ''}`} onClick={onOpen}>
        <div className="row" style={{ alignItems: 'flex-start', gap: 14 }}>
          <div onClick={(e) => { e.stopPropagation(); onToggle(); }} className={`check ${selected ? 'on' : ''}`} style={{ marginTop: 2 }}>{selected && <Check />}</div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <h3>{shortName(m)}</h3>
            <div className="row wrap" style={{ gap: 6, marginTop: 8 }}>
              <BackendChip kind={m.kind} backend={m.backend} />
              <Chip>{m.endpoint_name}</Chip>
              {m.params_b && <Chip>{m.params_b}B</Chip>}
              {m.quant && <Chip tone="violet">{m.quant}</Chip>}
              {m.custom ? <Chip tone="cyan">custom</Chip> : null}
              {running && <Chip tone="cyan" pulse>{running.status}</Chip>}
            </div>
          </div>
          <ScoreRing value={m.overall} size={62} />
        </div>

        <div className="suite-bars">
          {allSuites.filter((s) => s.id !== 'speed' && s.id !== 'energy').map((s) => {
            const v = m.suites?.[s.id]?.score;
            return (
              <div className="col" key={s.id} title={`${s.name}: ${v == null ? 'not run' : fmtPct(v)}`}>
                <motion.i initial={{ height: 4 }} animate={{ height: v == null ? 4 : `${Math.max(8, v * 100)}%` }} transition={{ duration: 0.9, delay: 0.1 + i * 0.02, ease: [0.22, 1, 0.36, 1] }}
                  style={{ background: v == null ? 'rgba(255,255,255,.08)' : `linear-gradient(180deg, ${s.color}, ${s.color}55)`, boxShadow: v == null ? 'none' : `0 0 14px ${s.color}44` }} />
              </div>
            );
          })}
        </div>

        <div className="stat-row">
          <div className="stat"><b>{sp.tps != null ? fmtNum(sp.tps, 0) : '—'}</b><span>tok/s</span></div>
          <div className="stat"><b>{sp.ttft != null ? <Val s={fmtMs(sp.ttft)} /> : '—'}</b><span>TTFT</span></div>
          <div className="stat" title="Prompt processing, tokens/s"><b>{sp.pp != null ? fmtNum(sp.pp, 0) : '—'}</b><span>prefill</span></div>
          <div className="stat" title="Net watt-hours per 1000 generated tokens (above idle)"><b>{fmtWh(whPer1k(energyOf(m).jpt))}</b><span>Wh/1k</span></div>
        </div>

        <div className="row">
          <span className="faint small">{m.run_count ? `${m.run_count} run${m.run_count > 1 ? 's' : ''} · ${ago(m.last_run_at)}` : 'never benchmarked'}</span>
          <div className="spacer" />
          <button className="btn sm primary" onClick={(e) => { e.stopPropagation(); openRun([m.id]); }}><Play /> Run</button>
        </div>
      </Card>
    </motion.div>
  );
}

function ModelDrawer({ m, onClose }: { m: any; onClose: () => void }) {
  const { suites, runs, openRun, refresh, toast } = useStore();
  const [hist, setHist] = useState<any[]>([]);
  const [editing, setEditing] = useState(false);
  const [label, setLabel] = useState(m.label || '');
  useEffect(() => { api.get(`/api/history?model=${m.id}`).then(setHist); }, [m.id, m.run_count]);
  useEffect(() => { const f = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); addEventListener('keydown', f); return () => removeEventListener('keydown', f); }, []);
  const mine = runs.filter((r) => r.model_pk === m.id);
  const sp = speedOf(m);
  const trend = hist.map((h, i) => ({ label: `#${h.id}`, quality: h.score != null ? Math.round(h.score * 100) : null, tps: h.speed?.decode_tps != null ? +h.speed.decode_tps.toFixed(1) : null }));

  return (
    <>
      <motion.div className="overlay" style={{ zIndex: 39, placeItems: 'stretch', padding: 0 }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
      <motion.aside className="drawer" initial={{ x: 80, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: 80, opacity: 0 }} transition={{ type: 'spring', stiffness: 340, damping: 36 }}>
        <div className="modal-head" style={{ padding: '20px 28px' }}>
          <Dot id={m.id} size={12} />
          <div style={{ minWidth: 0 }}>
            {editing ? (
              <div className="row"><input className="input" autoFocus value={label} onChange={(e) => setLabel(e.target.value)} onKeyDown={async (e) => { if (e.key === 'Enter') { await api.patch(`/api/models/${m.id}`, { label }); setEditing(false); refresh(); } }} placeholder="Display name" /></div>
            ) : <h2 style={{ fontSize: 19, wordBreak: 'break-word' }}>{shortName(m)}</h2>}
            <div className="row" style={{ gap: 6, marginTop: 6 }}><BackendChip kind={m.kind} backend={m.backend} /></div>
            <div className="msub mono" style={{ marginTop: 3 }}>{m.model_id} · {m.base_url}</div>
          </div>
          <div className="spacer" />
          <button className="btn icon ghost" onClick={() => setEditing(!editing)} title="Rename"><Pencil /></button>
          <button className="btn icon ghost" onClick={onClose}><X /></button>
        </div>
        <div className="drawer-body">
          <div className="row" style={{ gap: 20, marginBottom: 24 }}>
            <ScoreRing value={m.overall} size={140} stroke={12} />
            <div className="grid g2" style={{ flex: 1, gap: 10 }}>
              <div className="stat"><b>{sp.tps != null ? `${fmtNum(sp.tps, 1)}` : '—'}</b><span>decode tok/s</span></div>
              <div className="stat"><b>{sp.ttft != null ? fmtMs(sp.ttft) : '—'}</b><span>TTFT</span></div>
              <div className="stat"><b>{m.suites?.speed?.metrics?.parallel_tps != null ? fmtNum(m.suites.speed.metrics.parallel_tps, 0) : '—'}</b><span>parallel t/s</span></div>
              <div className="stat" title="Net watt-hours per 1000 generated tokens (above idle)"><b>{fmtWh(whPer1k(energyOf(m).jpt))}</b><span>Wh / 1k tok{energyOf(m).w != null ? ` · ${fmtNum(energyOf(m).w, 0)} W` : ''}</span></div>
            </div>
          </div>
          <div className="row wrap" style={{ marginBottom: 24 }}>
            <button className="btn primary" onClick={() => openRun([m.id])}><Play /> Benchmark</button>
            <button className="btn" onClick={() => go(`/compare?m=${m.id}`)}><GitCompare /> Compare…</button>
            <div className="spacer" />
            <button className="btn" title="Hide this model from the list but keep all its results (e.g. after uninstalling it)" onClick={async () => { try { await api.patch(`/api/models/${m.id}`, { archived: !m.archived }); toast(m.archived ? 'Model restored' : 'Model archived'); onClose(); refresh(); } catch (e: any) { toast(e.message, 'err'); } }}><Layers /> {m.archived ? 'Restore' : 'Archive'}</button>
            <button className="btn danger" onClick={async () => { if (!confirm(`Remove ${shortName(m)} and all its results?`)) return; try { await api.del(`/api/models/${m.id}`); toast('Model removed'); onClose(); refresh(); } catch (e: any) { toast(e.message, 'err'); } }}><Trash2 /> Remove</button>
          </div>

          <div className="card-title">Capabilities (latest run per suite)</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 28 }}>
            {suites.filter((s) => s.id !== 'speed' && s.id !== 'energy').map((s, i) => {
              const r = m.suites?.[s.id];
              return (
                <div key={s.id} className="row" style={{ gap: 12 }}>
                  <div className="suite-ic" style={{ ['--c' as any]: s.color, width: 30, height: 30 }}><SuiteIcon name={s.icon} /></div>
                  <div style={{ width: 150 }} className="small"><b>{s.name.replace(' (GSM-style)', '').replace(' (MCQ)', '')}</b></div>
                  <div style={{ flex: 1 }}><Bar value={r?.score ?? 0} color={r ? s.color : '#333'} delay={i * 0.05} /></div>
                  <span className="num" style={{ width: 90, textAlign: 'right' }}>{r ? <>{fmtPct(r.score)} <span className="faint small">{r.passed}/{r.n}</span></> : <span className="faint small">—</span>}</span>
                </div>
              );
            })}
          </div>

          {m.suites?.speed?.metrics?.pp && (
            <>
              <div className="card-title">Prompt processing</div>
              <div className="grid g3" style={{ marginBottom: 28, gap: 10 }}>
                {Object.entries<any>(m.suites.speed.metrics.pp).map(([k, v]) => <div key={k} className="stat"><b>{fmtNum(v.tps, 0)} t/s</b><span>{k} ctx · TTFT {fmtMs(v.ttft_ms)}</span></div>)}
              </div>
            </>
          )}

          <div className="card-title">Trend across runs</div>
          <TrendChart data={trend} lines={[{ key: 'quality', name: 'Quality %', color: '#8b5cf6' }, { key: 'tps', name: 'Decode t/s', color: '#22d3ee' }]} />

          <div className="card-title" style={{ marginTop: 28 }}>Runs</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {mine.length === 0 && <div className="muted small">No run yet.</div>}
            {mine.slice(0, 12).map((r) => (
              <div key={r.id} className="lb-row" style={{ gridTemplateColumns: '60px 1fr auto auto', padding: '10px 12px' }} onClick={() => go(`/runs/${r.id}`)}>
                <span className="mono faint">#{r.id}</span>
                <span className="small muted">{ago(r.created_at)} · {r.suites.length} suites{r.label ? ` · ${r.label}` : ''}</span>
                <span className="num" style={{ color: scoreColor(r.score) }}>{r.score != null ? fmtPct(r.score) : ''}</span>
                <StatusChip status={r.status} />
              </div>
            ))}
          </div>
        </div>
      </motion.aside>
    </>
  );
}
