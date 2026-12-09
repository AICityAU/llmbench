import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { GitCompare, Crown, Gauge, Timer, Zap, Layers, Play } from 'lucide-react';
import { api } from '../api';
import { useStore, useRoute, go } from '../store';
import { Card, ModelPicker, Dot, Empty, Seg } from '../components/ui';
import { RadarCompare, SuiteBars, MetricBars } from '../components/Charts';
import { shortName, speedOf, energyOf, whPer1k, fmtWh, fmtPct, fmtNum, fmtMs, modelColor, assignColors, REFERENCE } from '../util';

export default function Compare() {
  const { models, suites, openRun } = useStore();
  const route = useRoute();
  const ids = useMemo(() => (route.params.get('m') || '').split(',').filter(Boolean).map(Number), [route.params.toString()]);
  const sel = ids.map((id) => models.find((m) => m.id === id)).filter(Boolean);
  assignColors(ids); // before any child renders: every selected model gets a unique colour
  useEffect(() => () => assignColors([]), []); // back to hash colours on other pages
  const setIds = (n: number[]) => go(n.length ? `/compare?m=${n.join(',')}` : '/compare');
  const [view, setView] = useState<'overview' | 'items'>('overview');

  // quality-suite table with winner highlight
  const qs = suites.filter((s) => s.id !== 'speed' && s.id !== 'energy');
  const best = (get: (m: any) => number | null, hi = true) => {
    const vals = sel.map(get).filter((v) => v != null) as number[];
    if (vals.length < 2) return null;
    return hi ? Math.max(...vals) : Math.min(...vals);
  };

  return (
    <div>
      <div className="page-head">
        <div><h1>Compare</h1><p>Pick up to 6 models. Scores come from each model’s latest run per suite.</p></div>
        {sel.length > 0 && <button className="btn primary" onClick={() => openRun(sel.map((m: any) => m.id))}><Play /> Re-benchmark these</button>}
      </div>

      <Card className="card-pad" style={{ marginBottom: 18 }}>
        <ModelPicker selected={ids} onChange={setIds} max={6} height={200} />
      </Card>

      {sel.length < 1 ? (
        <Empty icon={<GitCompare />} title="Select models to compare">Search above and tick two or more benchmarked models — radar, per-suite bars, speed and an item-by-item heatmap appear here.</Empty>
      ) : (
        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} key={ids.join()}>
          <div style={{ marginBottom: 18 }}><Seg id="cmpview" value={view} onChange={setView} options={[{ v: 'overview', label: 'Overview' }, { v: 'items', label: 'Item heatmap' }]} /></div>
          {view === 'overview' ? (
            <>
              <div className="grid g2" style={{ marginBottom: 18 }}>
                <Card className="card-pad"><h3 className="card-title"><Gauge /> Capability radar</h3><RadarCompare models={sel} suites={suites} /></Card>
                <Card className="card-pad"><h3 className="card-title"><Layers /> Score by suite</h3><SuiteBars models={sel} suites={suites} /></Card>
              </div>
              <div className="grid g2" style={{ marginBottom: 18 }}>
                <Card className="card-pad"><h3 className="card-title"><Zap /> Decode speed (tokens/s)</h3><MetricBars models={sel} pick={(m) => speedOf(m).tps} unit="t/s" /></Card>
                <Card className="card-pad"><h3 className="card-title"><Timer /> Time to first token</h3><MetricBars models={sel} pick={(m) => speedOf(m).ttft} unit="ms" better="low" /></Card>
                <Card className="card-pad"><h3 className="card-title"><Zap /> Prompt processing (t/s @4k)</h3><MetricBars models={sel} pick={(m) => speedOf(m).pp} unit="t/s" /></Card>
                <Card className="card-pad"><h3 className="card-title"><Layers /> Parallel throughput (t/s)</h3><MetricBars models={sel} pick={(m) => speedOf(m).par} unit="t/s" /></Card>
                <Card className="card-pad"><h3 className="card-title"><Zap /> Energy per 1000 tokens (Wh, lower is better)</h3><MetricBars models={sel} pick={(m) => whPer1k(energyOf(m).jpt)} unit="Wh/1k tok" better="low" /></Card>
              </div>
              <Card>
                <div style={{ overflowX: 'auto' }}>
                  <table className="tbl">
                    <thead><tr><th>Metric</th><th title={REFERENCE.note} style={{ color: REFERENCE.color }}>★ {REFERENCE.name}</th>{sel.map((m: any) => <th key={m.id}><span className="row" style={{ gap: 7 }}><Dot id={m.id} size={8} />{shortName(m)}</span></th>)}</tr></thead>
                    <tbody>
                      {[{ n: 'Overall', get: (m: any) => m.overall, f: fmtPct, hi: true, strong: true },
                        ...qs.map((s) => ({ n: s.name, get: (m: any) => m.suites?.[s.id]?.score ?? null, f: fmtPct, hi: true, strong: false })),
                        { n: 'Decode t/s', get: (m: any) => speedOf(m).tps, f: (v: number) => fmtNum(v, 1), hi: true },
                        { n: 'TTFT', get: (m: any) => speedOf(m).ttft, f: fmtMs, hi: false },
                        { n: 'Prefill t/s (4k)', get: (m: any) => speedOf(m).pp, f: (v: number) => fmtNum(v, 0), hi: true },
                        { n: 'Parallel t/s', get: (m: any) => speedOf(m).par, f: (v: number) => fmtNum(v, 0), hi: true },
                        { n: 'Energy Wh / 1k tokens (decode)', get: (m: any) => whPer1k(energyOf(m).jpt), f: fmtWh, hi: false },
                        { n: 'GPU watts (decode)', get: (m: any) => energyOf(m).w, f: (v: number) => fmtNum(v, 0), hi: false },
                        { n: 'Energy Wh / 1k tokens (4-way parallel)', get: (m: any) => whPer1k(energyOf(m).par), f: fmtWh, hi: false },
                        { n: 'Avg tokens / answer', get: (m: any) => m.suites?.math?.metrics?.avg_tokens ?? null, f: (v: number) => fmtNum(v, 0), hi: false },
                      ].map((row: any) => {
                        const b = best(row.get, row.hi);
                        return (
                          <tr key={row.n}>
                            <td style={{ fontWeight: row.strong ? 700 : 500, color: row.strong ? 'var(--text)' : 'var(--muted)' }}>{row.n}</td>
                            <td className="num" style={{ color: REFERENCE.color }}>{row.f === fmtPct ? '100%' : <span className="faint">—</span>}</td>
                            {sel.map((m: any) => { const v = row.get(m); const win = b != null && v === b; return <td key={m.id} className={`num ${win ? 'best' : ''}`}>{v == null ? <span className="faint">—</span> : <>{row.f(v)} {win && <Crown size={13} style={{ verticalAlign: -1 }} />}</>}</td>; })}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </Card>
            </>
          ) : <Heatmap sel={sel} />}
        </motion.div>
      )}
    </div>
  );
}

function Heatmap({ sel }: { sel: any[] }) {
  const { suites } = useStore();
  const [data, setData] = useState<Record<number, any>>({});
  const runIds = useMemo(() => [...new Set(sel.flatMap((m) => Object.values<any>(m.suites || {}).map((s) => s.run_id)))], [sel.map((m) => m.id).join()]);
  useEffect(() => { runIds.forEach((id) => { if (!data[id]) api.get(`/api/runs/${id}`).then((d) => setData((x) => ({ ...x, [id]: d }))); }); }, [runIds.join()]);

  const bySuite = useMemo(() => {
    const out: Record<string, { id: string; title: string; scores: Record<number, number | null> }[]> = {};
    for (const s of suites) {
      if (s.id === 'speed' || s.id === 'energy') continue;
      const items = new Map<string, any>();
      for (const m of sel) {
        const rid = m.suites?.[s.id]?.run_id;
        const d = data[rid];
        if (!d) continue;
        for (const r of d.results) {
          if (r.suite !== s.id) continue;
          if (!items.has(r.item_id)) items.set(r.item_id, { id: r.item_id, title: r.title, scores: {} });
          items.get(r.item_id).scores[m.id] = r.score;
        }
      }
      out[s.id] = [...items.values()];
    }
    return out;
  }, [data, sel, suites]);

  const col = (v: number | null | undefined) => v == null ? 'rgba(255,255,255,.05)' : v >= 0.999 ? '#34d399' : v > 0 ? '#fbbf24' : '#f87171';
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div className="row small muted" style={{ gap: 18 }}><span className="row" style={{ gap: 6 }}><i className="dotc" style={{ background: '#34d399', color: '#34d399' }} />pass</span><span className="row" style={{ gap: 6 }}><i className="dotc" style={{ background: '#f87171', color: '#f87171' }} />fail</span><span className="row" style={{ gap: 6 }}><i className="dotc" style={{ background: 'rgba(255,255,255,.2)', color: 'transparent' }} />not run</span><span>· disagreements are outlined</span></div>
      {suites.filter((s) => s.id !== 'speed' && s.id !== 'energy').map((s) => {
        const items = bySuite[s.id] || [];
        if (!items.length) return null;
        return (
          <Card key={s.id} className="card-pad">
            <h3 className="card-title" style={{ color: s.color }}>{s.name}</h3>
            <div className="grid" style={{ gridTemplateColumns: `180px repeat(${sel.length}, 1fr)`, gap: 6, alignItems: 'center' }}>
              <span />{sel.map((m) => <span key={m.id} className="small muted" style={{ textAlign: 'center', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{shortName(m)}</span>)}
              {items.map((it) => {
                const vals = sel.map((m) => it.scores[m.id]).filter((v) => v != null);
                const disagree = vals.length > 1 && new Set(vals.map((v) => (v as number) >= 0.999)).size > 1;
                return (
                  <div key={it.id} style={{ display: 'contents' }}>
                    <span className="small muted" title={it.title} style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{it.id}</span>
                    {sel.map((m) => <div key={m.id} title={`${shortName(m)} · ${it.title}`} style={{ height: 22, borderRadius: 6, background: col(it.scores[m.id]), opacity: it.scores[m.id] == null ? 1 : 0.85, outline: disagree ? '2px solid rgba(255,255,255,.55)' : 'none', outlineOffset: 1 }} />)}
                  </div>
                );
              })}
            </div>
          </Card>
        );
      })}
    </div>
  );
}
