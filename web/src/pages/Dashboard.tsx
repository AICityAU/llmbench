import { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Play, Plus, Server, Trophy, FlaskConical, Timer, Hash, CheckCircle2, Activity, ArrowRight, Gauge } from 'lucide-react';
import { useStore, go } from '../store';
import { Card, CountUp, Bar, Dot, Seg, Empty, StatusChip, ScoreRing, backendLabel } from '../components/ui';
import { RadarCompare, SpeedQuality } from '../components/Charts';
import { fmtNum, fmtMs, fmtPct, shortName, speedOf, modelColor, ago, scoreColor, REFERENCE } from '../util';

const container: any = { hidden: {}, show: { transition: { staggerChildren: 0.06 } } };
const item: any = { hidden: { opacity: 0, y: 18 }, show: { opacity: 1, y: 0, transition: { duration: 0.6, ease: [0.22, 1, 0.36, 1] } } };

type Metric = 'quality' | 'decode' | 'prefill' | 'latency';

export default function Dashboard() {
  const { models, runs, stats, suites, openRun, setAddDialog, loaded, live } = useStore();
  const [metric, setMetric] = useState<Metric>('quality');

  const ranked = useMemo(() => {
    const rows = models.filter((m) => m.overall != null || speedOf(m).tps != null).map((m) => ({ m, sp: speedOf(m) }));
    const val = (r: any) => metric === 'quality' ? r.m.overall : metric === 'decode' ? r.sp.tps : metric === 'prefill' ? r.sp.pp : r.sp.ttft;
    const f = rows.filter((r) => val(r) != null);
    f.sort((a, b) => (metric === 'latency' ? val(a) - val(b) : val(b) - val(a)));
    const max = Math.max(...f.map(val), 1);
    const min = Math.min(...f.map(val), 1);
    return f.slice(0, 8).map((r) => ({ ...r, v: val(r), norm: metric === 'quality' ? val(r) : metric === 'latency' ? min / val(r) : val(r) / max }));
  }, [models, metric]);

  const top = useMemo(() => models.filter((m) => m.overall != null).sort((a, b) => b.overall - a.overall).slice(0, 4), [models]);
  const withData = models.filter((m) => m.overall != null).length;
  const passRate = stats.results ? stats.passed / stats.results : null;
  const recent = runs.slice(0, 6);

  if (loaded && !models.length) {
    return (
      <Empty icon={<Server />} title="Connect your first model" action={<button className="btn primary" onClick={() => setAddDialog(true)}><Plus /> Add a model</button>}>
        LLM Bench talks to any OpenAI-compatible server. Start <code className="mono">llama-server</code> or Ollama, then connect it — or pick a GGUF file from disk and launch it right here.
      </Empty>
    );
  }

  const fmtVal = (v: number) => metric === 'quality' ? fmtPct(v) : metric === 'latency' ? fmtMs(v) : `${fmtNum(v, 0)} t/s`;

  return (
    <motion.div variants={container} initial="hidden" animate="show">
      <motion.div variants={item} className="page-head">
        <div>
          <h1>Benchmark <span className="grad-text">every model</span>, track every run.</h1>
          <p>Reasoning, code, knowledge, tool use, long context and raw speed — scored automatically, stored forever, compared at a glance.</p>
        </div>
        <div className="row">
          <button className="btn" onClick={() => setAddDialog(true)}><Plus /> Add model</button>
          <button className="btn primary" onClick={() => openRun()}><Play /> New benchmark</button>
        </div>
      </motion.div>

      <motion.div variants={item} className="grid g4" style={{ marginBottom: 18 }}>
        {[
          { l: 'Models tracked', v: models.length, sub: `${withData} benchmarked`, icon: Server, c: '#8b5cf6' },
          { l: 'Benchmark runs', v: stats.runs_done ?? 0, sub: `${stats.runs ?? 0} total incl. failed`, icon: FlaskConical, c: '#22d3ee' },
          { l: 'Prompts graded', v: stats.results ?? 0, sub: passRate != null ? `${(passRate * 100).toFixed(0)}% pass rate overall` : '—', icon: CheckCircle2, c: '#34d399' },
          { l: 'Tokens generated', v: stats.tokens ?? 0, sub: 'across all benchmarks', icon: Hash, c: '#f472b6' },
        ].map((k) => (
          <Card key={k.l} className="kpi">
            <div className="l"><span className="ic" style={{ background: `${k.c}22`, color: k.c }}><k.icon /></span>{k.l}</div>
            <div className="v"><CountUp value={k.v} /></div>
            <div className="sub">{k.sub}</div>
          </Card>
        ))}
      </motion.div>

      <motion.div variants={item} className="grid g-main" style={{ marginBottom: 18 }}>
        <Card className="card-pad">
          <div className="row" style={{ marginBottom: 14 }}>
            <h3 className="card-title" style={{ margin: 0 }}><Trophy /> Leaderboard</h3>
            <div className="spacer" />
            <Seg id="lb" value={metric} onChange={setMetric} options={[{ v: 'quality', label: 'Quality' }, { v: 'decode', label: 'Decode' }, { v: 'prefill', label: 'Prefill' }, { v: 'latency', label: 'TTFT' }]} />
          </div>
          {ranked.length === 0 ? <div className="muted" style={{ padding: 40, textAlign: 'center' }}>No results yet — launch a benchmark.</div> : (
            <div>
              <div className="lb-row lb-head"><span>#</span><span>Model</span><span>{metric === 'quality' ? 'Overall score' : 'Measured'}</span><span style={{ textAlign: 'right' }}>{metric === 'quality' ? 'Score' : metric === 'latency' ? 'TTFT' : 'Value'}</span><span style={{ textAlign: 'right' }}>{metric === 'quality' ? 'Decode' : 'Quality'}</span></div>
              {metric === 'quality' && (
                <div className="lb-row" style={{ cursor: 'default', background: 'rgba(251,191,36,.06)', borderColor: 'rgba(251,191,36,.25)', marginBottom: 6 }} title={REFERENCE.note}>
                  <span className="rank r1">★</span>
                  <div style={{ minWidth: 0 }}><div className="mname">{REFERENCE.name}</div><div className="msub">reference ceiling · not measured</div></div>
                  <Bar value={1} color={REFERENCE.color} />
                  <span className="num" style={{ textAlign: 'right', fontSize: 15, color: REFERENCE.color }}>100%</span>
                  <span className="num faint" style={{ textAlign: 'right' }}>—</span>
                </div>
              )}
              {ranked.map((r, i) => (
                <motion.div key={r.m.id} layout className="lb-row" onClick={() => go(`/models?open=${r.m.id}`)} initial={{ opacity: 0, x: -14 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.05 * i }}>
                  <span className={`rank ${i < 3 ? `r${i + 1}` : ''}`}>{i + 1}</span>
                  <div style={{ minWidth: 0 }}>
                    <div className="row" style={{ gap: 8 }}><Dot id={r.m.id} size={8} /><span className="mname">{shortName(r.m)}</span></div>
                    <div className="msub">{backendLabel(r.m.kind, r.m.backend)} · {r.m.endpoint_name}{r.m.params_b ? ` · ${r.m.params_b}B` : ''}{r.m.quant ? ` · ${r.m.quant}` : ''}</div>
                  </div>
                  <Bar value={r.norm} color={metric === 'quality' ? scoreColor(r.v) : modelColor(r.m.id)} delay={0.05 * i} />
                  <span className="num" style={{ textAlign: 'right', fontSize: 15 }}>{fmtVal(r.v)}</span>
                  <span className="num muted" style={{ textAlign: 'right' }}>{metric === 'quality' ? (r.sp.tps != null ? `${fmtNum(r.sp.tps, 0)} t/s` : '—') : fmtPct(r.m.overall)}</span>
                </motion.div>
              ))}
            </div>
          )}
        </Card>

        <Card className="card-pad">
          <h3 className="card-title"><Gauge /> Capability profile · top {top.length || ''} <span className="faint" style={{ textTransform: 'none', letterSpacing: 0, fontWeight: 500 }}>(dashed = {REFERENCE.name} ceiling)</span></h3>
          {top.length ? <RadarCompare models={top} suites={suites} height={350} /> : <div className="muted" style={{ padding: 60, textAlign: 'center' }}>Run quality suites to unlock the radar.</div>}
        </Card>
      </motion.div>

      <motion.div variants={item} className="grid g-main">
        <Card className="card-pad">
          <h3 className="card-title"><Activity /> Speed vs quality</h3>
          <SpeedQuality models={models} />
        </Card>
        <Card className="card-pad">
          <div className="row" style={{ marginBottom: 14 }}>
            <h3 className="card-title" style={{ margin: 0 }}><Timer /> Recent runs</h3><div className="spacer" />
            <button className="btn ghost sm" onClick={() => go('/runs')}>All history <ArrowRight /></button>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {recent.length === 0 && <div className="muted" style={{ padding: 30, textAlign: 'center' }}>Nothing yet.</div>}
            {recent.map((r) => (
              <div key={r.id} className="lb-row" style={{ gridTemplateColumns: 'minmax(0,1fr) auto auto', padding: '10px 12px' }} onClick={() => go(`/runs/${r.id}`)}>
                <div style={{ minWidth: 0 }}>
                  <div className="mname">{shortName({ model_id: r.model_id, label: r.model_label })}</div>
                  <div className="msub">#{r.id} · {ago(r.created_at)}{r.status === 'running' ? ` · ${r.done_items}/${r.total_items}` : ''}</div>
                </div>
                {r.status === 'done' ? <ScoreRing value={r.score} size={40} stroke={5} /> : <StatusChip status={r.status} />}
                <span className="faint">›</span>
              </div>
            ))}
          </div>
        </Card>
      </motion.div>
    </motion.div>
  );
}
