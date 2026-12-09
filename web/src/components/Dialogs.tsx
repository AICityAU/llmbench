import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Play, Plus, Radar, Plug, PenLine, HardDrive, Rocket, Square, Loader2, Zap, FlaskConical, Layers, ChevronRight, RefreshCw, Pencil } from 'lucide-react';
import { api } from '../api';
import { useStore, go } from '../store';
import { Modal, ModelPicker, SuiteIcon, Chip, Seg, SearchBox, Chevron, BackendChip, backendLabel } from './ui';
import { fmtBytes, shortName } from '../util';

// ============================================================ Run dialog
const PRESETS: { id: string; label: string; icon: any; suites: string[] | 'all' }[] = [
  { id: 'quick', label: 'Quick check', icon: Zap, suites: ['speed', 'math', 'logic', 'ifeval'] },
  { id: 'full', label: 'Full suite', icon: Layers, suites: 'all' },
  { id: 'brain', label: 'Brains', icon: FlaskConical, suites: ['math', 'logic', 'trace', 'code'] },
  { id: 'agent', label: 'Agentic', icon: Rocket, suites: ['json', 'tools', 'code', 'longctx'] },
  { id: 'speed', label: 'Speed only', icon: Zap, suites: ['speed'] },
];

export function RunDialog() {
  const { runDialog, closeRun, suites, defaults, models, toast, refreshRuns } = useStore();
  const [sel, setSel] = useState<number[]>([]);
  const [picked, setPicked] = useState<string[]>(['speed', 'math', 'logic', 'trace', 'code', 'ifeval']);
  const [adv, setAdv] = useState(false);
  const [cfg, setCfg] = useState<any>({});
  const [label, setLabel] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (runDialog.open) { setSel(runDialog.models); setCfg({ ...defaults }); } }, [runDialog.open]);

  const total = useMemo(() => suites.filter((s) => picked.includes(s.id)).reduce((a, s) => a + s.count, 0), [picked, suites]);
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const preset = (s: string[] | 'all') => setPicked(s === 'all' ? suites.map((x) => x.id) : s);

  async function start() {
    setBusy(true);
    try {
      const out = await api.post('/api/runs', { model_ids: sel, suites: picked, label: label || undefined, config: { ...cfg, maxTokens: Number(cfg.maxTokens), temperature: Number(cfg.temperature), concurrency: Number(cfg.concurrency), ctxLimit: cfg.ctxLimit ? Number(cfg.ctxLimit) : null } });
      toast(`${out.runs.length} benchmark${out.runs.length > 1 ? 's' : ''} queued`);
      await refreshRuns();
      closeRun();
      go(out.runs.length === 1 ? `/runs/${out.runs[0].id}` : '/runs');
    } catch (e: any) { toast(e.message, 'err'); } finally { setBusy(false); }
  }

  return (
    <Modal open={runDialog.open} onClose={closeRun} title="New benchmark" icon={<div className="logo-mark" style={{ width: 34, height: 34, borderRadius: 11 }}><Play size={16} color="#fff" /></div>} width={980}
      footer={<>
        <div className="muted small"><b style={{ color: 'var(--text)' }}>{sel.length}</b> model{sel.length !== 1 ? 's' : ''} · <b style={{ color: 'var(--text)' }}>{picked.length}</b> suites · ≈ <b style={{ color: 'var(--text)' }}>{total * Math.max(sel.length, 1)}</b> prompts</div>
        <div className="spacer" />
        <button className="btn ghost" onClick={closeRun}>Cancel</button>
        <button className="btn primary" disabled={!sel.length || !picked.length || busy} onClick={start}>{busy ? <Loader2 className="spin" /> : <Play />} Launch benchmark</button>
      </>}>
      <div className="grid" style={{ gridTemplateColumns: 'minmax(0, 0.9fr) minmax(0, 1.25fr)', gap: 28 }}>
        <div>
          <div className="card-title">1 · Models</div>
          <ModelPicker selected={sel} onChange={setSel} height={330} />
        </div>
        <div>
          <div className="card-title">2 · Test suites</div>
          <div className="row wrap" style={{ marginBottom: 14, gap: 8 }}>
            {PRESETS.map((p) => (<button key={p.id} className="btn sm" onClick={() => preset(p.suites)}><p.icon /> {p.label}</button>))}
          </div>
          <div className="grid g2" style={{ gap: 10 }}>
            {suites.map((s) => (
              <button key={s.id} className={`suite-pick ${picked.includes(s.id) ? 'on' : ''}`} style={{ ['--c' as any]: s.color }} onClick={() => toggle(s.id)}>
                <div className="suite-ic"><SuiteIcon name={s.icon} /></div>
                <div style={{ minWidth: 0 }}><b>{s.name} <span className="faint small" style={{ fontWeight: 500 }}>· {s.count}</span></b><span>{s.description}</span></div>
              </button>
            ))}
          </div>
          <button className="btn ghost sm" style={{ marginTop: 14 }} onClick={() => setAdv(!adv)}>Advanced settings <Chevron open={adv} /></button>
          <AnimatePresence>
            {adv && (
              <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} style={{ overflow: 'hidden' }}>
                <div className="grid g2" style={{ paddingTop: 12, gap: 12 }}>
                  <label className="field">Max tokens / answer<input className="input" type="number" value={cfg.maxTokens ?? ''} onChange={(e) => setCfg({ ...cfg, maxTokens: e.target.value })} /></label>
                  <label className="field">Temperature<input className="input" type="number" step="0.1" min="0" max="2" value={cfg.temperature ?? ''} onChange={(e) => setCfg({ ...cfg, temperature: e.target.value })} /></label>
                  <label className="field">Concurrent requests (quality)<input className="input" type="number" min="1" max="16" value={cfg.concurrency ?? ''} onChange={(e) => setCfg({ ...cfg, concurrency: e.target.value })} /></label>
                  <label className="field">Context limit override (tokens)<input className="input" type="number" placeholder="auto (n_ctx / slots)" value={cfg.ctxLimit ?? ''} onChange={(e) => setCfg({ ...cfg, ctxLimit: e.target.value })} /></label>
                  <label className="field">Thinking<select className="input" value={cfg.thinking ?? 'default'} onChange={(e) => setCfg({ ...cfg, thinking: e.target.value })}><option value="default">Model default</option><option value="off">Disable (enable_thinking=false)</option></select></label>
                  <label className="field">Run label (optional)<input className="input" placeholder="e.g. new quant, ctx 32k" value={label} onChange={(e) => setLabel(e.target.value)} /></label>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </Modal>
  );
}

// ============================================================ Add model dialog
export function AddModelDialog() {
  const { addDialog, setAddDialog } = useStore();
  const [tab, setTab] = useState<'server' | 'manual' | 'local'>('server');
  return (
    <Modal open={addDialog} onClose={() => setAddDialog(false)} title="Add a model" icon={<div className="logo-mark" style={{ width: 34, height: 34, borderRadius: 11 }}><Plus size={18} color="#fff" /></div>} width={900}>
      <Seg id="addtab" value={tab} onChange={setTab} options={[{ v: 'server', label: 'Connect a server' }, { v: 'manual', label: 'Manual model' }, { v: 'local', label: 'Local GGUF file' }]} />
      <div style={{ marginTop: 22 }}>
        {tab === 'server' && <ServerTab />}
        {tab === 'manual' && <ManualTab />}
        {tab === 'local' && <LocalTab />}
      </div>
    </Modal>
  );
}

function ServerTab() {
  const { toast, refresh } = useStore();
  const [url, setUrl] = useState('http://127.0.0.1:');
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [scan, setScan] = useState(false);
  return (
    <div className="grid" style={{ gap: 18 }}>
      <p className="muted" style={{ margin: 0, lineHeight: 1.6 }}>Point LLM Bench at any OpenAI-compatible server (llama.cpp <code className="mono">llama-server</code>, Ollama, vLLM, LM Studio, a hosted API…). Every model it exposes is imported automatically.</p>
      <div className="grid g2">
        <label className="field">Base URL<input className="input mono" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="http://127.0.0.1:9931" /></label>
        <label className="field">API key (optional)<input className="input mono" type="password" value={key} onChange={(e) => setKey(e.target.value)} placeholder="sk-…" /></label>
      </div>
      <div className="row">
        <button className="btn primary" disabled={busy || !url} onClick={async () => {
          setBusy(true);
          try { const r = await api.post('/api/endpoints', { base_url: url, api_key: key || undefined }); toast(`Connected · ${r.found} model(s) found, ${r.added} new`); await refresh(); }
          catch (e: any) { toast(e.message, 'err'); } finally { setBusy(false); }
        }}>{busy ? <Loader2 className="spin" /> : <Plug />} Connect & import</button>
        <button className="btn" disabled={scan} onClick={async () => {
          setScan(true);
          try { const r = await api.post('/api/endpoints/scan'); toast(`Scan finished · ${r.found.length} server(s) on localhost`); await refresh(); } catch (e: any) { toast(e.message, 'err'); } finally { setScan(false); }
        }}>{scan ? <Loader2 className="spin" /> : <Radar />} Scan localhost</button>
      </div>
      <EndpointList />
    </div>
  );
}

function EndpointList() {
  const [eps, setEps] = useState<any[]>([]);
  const { toast, refresh, models } = useStore();
  const load = () => api.get('/api/endpoints').then(setEps);
  useEffect(() => { load(); }, [models.length]);
  if (!eps.length) return null;
  return (
    <div>
      <div className="card-title" style={{ marginTop: 6 }}>Known servers</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {eps.map((e) => (
          <div key={e.id} className="row" style={{ padding: '10px 14px', borderRadius: 12, background: 'rgba(255,255,255,.03)', border: '1px solid var(--border)' }}>
            <div style={{ minWidth: 0 }}><div className="mname mono" style={{ fontSize: 13 }}>{e.base_url}</div><div className="msub">{models.filter((m) => m.endpoint_id === e.id).length} models</div></div>
            <div className="spacer" /><BackendEdit e={e} onSaved={() => { load(); refresh(); }} /><PowerEdit e={e} onSaved={() => { load(); refresh(); }} />{e.managed && <Chip tone="green">managed</Chip>}
            <button className="btn sm" onClick={async () => { try { const r = await api.post(`/api/endpoints/${e.id}/refresh`); toast(`Refreshed · ${r.added} new model(s)`); refresh(); } catch (er: any) { toast(er.message, 'err'); } }}><RefreshCw /> Refresh</button>
            <button className="btn sm danger" onClick={async () => { await api.del(`/api/endpoints/${e.id}`); toast('Server removed'); load(); refresh(); }}>Remove</button>
          </div>
        ))}
      </div>
    </div>
  );
}

function PowerEdit({ e, onSaved }: { e: any; onSaved: () => void }) {
  const { toast } = useStore();
  const [edit, setEdit] = useState(false);
  const [v, setV] = useState(e.power_url || '');
  const save = async () => { try { await api.patch(`/api/endpoints/${e.id}`, { power_url: v }); setEdit(false); onSaved(); } catch (er: any) { toast(er.message, 'err'); } };
  if (!edit) return <button className="btn sm ghost" title="URL of server/powerd.mjs running on the GPU host (used by the Energy suite)" onClick={() => setEdit(true)}><Zap /> {e.power_url ? e.power_url.replace(/^https?:\/\//, '') : 'power URL'}</button>;
  return (
    <>
      <input className="input" style={{ width: 230, padding: '4px 10px' }} autoFocus value={v} placeholder="http://gpu-host:7879" onChange={(x) => setV(x.target.value)} onKeyDown={(x) => { if (x.key === 'Enter') save(); if (x.key === 'Escape') setEdit(false); }} />
      <button className="btn sm" onClick={save}>OK</button>
    </>
  );
}

function BackendEdit({ e, onSaved }: { e: any; onSaved: () => void }) {
  const { toast } = useStore();
  const [edit, setEdit] = useState(false);
  const [v, setV] = useState(e.backend || '');
  const save = async () => { try { await api.patch(`/api/endpoints/${e.id}`, { backend: v }); setEdit(false); onSaved(); } catch (er: any) { toast(er.message, 'err'); } };
  if (!edit) return (
    <>
      <BackendChip kind={e.kind} backend={e.backend} />
      <button className="btn sm ghost icon" title="Rename backend (display only)" onClick={() => setEdit(true)}><Pencil /></button>
    </>
  );
  return (
    <>
      <input className="input" style={{ width: 150, padding: '4px 10px' }} autoFocus list="backend-names" value={v} placeholder={backendLabel(e.kind)} onChange={(x) => setV(x.target.value)} onKeyDown={(x) => { if (x.key === 'Enter') save(); if (x.key === 'Escape') setEdit(false); }} />
      <datalist id="backend-names"><option value="Strata" /><option value="llama.cpp" /><option value="Ollama" /><option value="vLLM" /><option value="LM Studio" /></datalist>
      <button className="btn sm" onClick={save}>OK</button>
    </>
  );
}

function ManualTab() {
  const { toast, refresh, setAddDialog } = useStore();
  const [eps, setEps] = useState<any[]>([]);
  const [epId, setEpId] = useState<string>('');
  const [url, setUrl] = useState('');
  const [mid, setMid] = useState('');
  const [label, setLabel] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { api.get('/api/endpoints').then((e) => { setEps(e); if (e[0]) setEpId(String(e[0].id)); else setEpId('new'); }); }, []);
  return (
    <div className="grid" style={{ gap: 16 }}>
      <p className="muted" style={{ margin: 0, lineHeight: 1.6 }}>Register a model by hand — handy for a model you just downloaded and loaded under a name the server does not list (Ollama tag, a router that loads on demand, a hosted model id…).</p>
      <div className="grid g2">
        <label className="field">Server
          <select className="input" value={epId} onChange={(e) => setEpId(e.target.value)}>
            {eps.map((e) => <option key={e.id} value={e.id}>{e.base_url} ({backendLabel(e.kind, e.backend)})</option>)}
            <option value="new">＋ New server URL…</option>
          </select>
        </label>
        {epId === 'new' && <label className="field">New server URL<input className="input mono" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="http://10.1.8.90:11434" /></label>}
        <label className="field">Model id (as sent to the API)<input className="input mono" value={mid} onChange={(e) => setMid(e.target.value)} placeholder="qwen3:8b-q4_K_M" /></label>
        <label className="field">Display name (optional)<input className="input" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Qwen3 8B Q4" /></label>
      </div>
      <div><button className="btn primary" disabled={busy || !mid || (epId === 'new' && !url)} onClick={async () => {
        setBusy(true);
        try { await api.post('/api/models', { endpoint_id: epId !== 'new' ? Number(epId) : undefined, base_url: epId === 'new' ? url : undefined, model_id: mid, label: label || undefined }); toast('Model added'); await refresh(); setAddDialog(false); }
        catch (e: any) { toast(e.message, 'err'); } finally { setBusy(false); }
      }}>{busy ? <Loader2 className="spin" /> : <PenLine />} Add model</button></div>
    </div>
  );
}

function LocalTab() {
  const { toast } = useStore();
  const [files, setFiles] = useState<any[] | null>(null);
  const [servers, setServers] = useState<any[]>([]);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [opt, setOpt] = useState({ ctx: 32768, parallel: 4, ngl: 99, extra: '' });
  const load = () => api.get('/api/local/servers').then(setServers);
  useEffect(() => { api.get('/api/local/gguf').then(setFiles); load(); const t = setInterval(load, 2000); return () => clearInterval(t); }, []);
  const shown = (files || []).filter((f) => `${f.name} ${f.path}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="grid" style={{ gap: 16 }}>
      <p className="muted" style={{ margin: 0, lineHeight: 1.6 }}>Pick a GGUF from disk (newest first). LLM Bench starts a dedicated <code className="mono">llama-server</code> for it, waits until it is ready and adds it to your models. Servers started here are stopped when LLM Bench exits.</p>
      {servers.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {servers.map((s) => (
            <div key={s.port} className="row" style={{ padding: '10px 14px', borderRadius: 12, background: 'rgba(255,255,255,.03)', border: '1px solid var(--border)' }}>
              <HardDrive size={16} />
              <div style={{ minWidth: 0 }}><div className="mname">{s.name}</div><div className="msub mono">:{s.port} · pid {s.pid}</div></div>
              <div className="spacer" />
              <Chip tone={s.status === 'ready' ? 'green' : s.status === 'loading' ? 'amber' : 'red'} pulse={s.status === 'loading'}>{s.status}</Chip>
              {s.error && <span className="small" style={{ color: 'var(--red)' }}>{s.error}</span>}
              {(s.status === 'ready' || s.status === 'loading') && <button className="btn sm danger" onClick={async () => { await api.del(`/api/local/servers/${s.port}`); load(); }}><Square /> Stop</button>}
            </div>
          ))}
        </div>
      )}
      <SearchBox value={q} onChange={setQ} placeholder="Filter GGUF files…" />
      <div style={{ maxHeight: 360, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
        {files === null && [0, 1, 2].map((i) => <div key={i} className="skeleton" style={{ height: 56 }} />)}
        {files && !shown.length && <div className="muted" style={{ textAlign: 'center', padding: 30 }}>No GGUF found in the scanned folders. Set <code className="mono">LLMBENCH_MODEL_DIRS=/path/a:/path/b</code>.</div>}
        {shown.map((f) => (
          <div key={f.path} style={{ borderRadius: 14, border: '1px solid var(--border)', background: open === f.path ? 'rgba(139,92,246,.08)' : 'rgba(255,255,255,.025)' }}>
            <div className="row" style={{ padding: '11px 14px', cursor: 'pointer' }} onClick={() => setOpen(open === f.path ? null : f.path)}>
              <div style={{ minWidth: 0 }}><div className="mname">{f.name}</div><div className="msub mono">{f.path.replace(/^\/home\/[^/]+/, '~')}</div></div>
              <div className="spacer" />
              {f.params_b && <Chip>{f.params_b}B</Chip>}{f.quant && <Chip tone="violet">{f.quant}</Chip>}<Chip>{fmtBytes(f.size)}</Chip>
              <ChevronRight size={16} style={{ transition: 'transform .2s', transform: open === f.path ? 'rotate(90deg)' : 'none' }} />
            </div>
            <AnimatePresence>
              {open === f.path && (
                <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} style={{ overflow: 'hidden' }}>
                  <div className="grid" style={{ padding: '4px 14px 16px', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12 }}>
                    <label className="field">Total context<input className="input" type="number" value={opt.ctx} onChange={(e) => setOpt({ ...opt, ctx: Number(e.target.value) })} /></label>
                    <label className="field">Parallel slots<input className="input" type="number" value={opt.parallel} onChange={(e) => setOpt({ ...opt, parallel: Number(e.target.value) })} /></label>
                    <label className="field">GPU layers<input className="input" type="number" value={opt.ngl} onChange={(e) => setOpt({ ...opt, ngl: Number(e.target.value) })} /></label>
                    <label className="field">Extra args<input className="input mono" placeholder="-fa on" value={opt.extra} onChange={(e) => setOpt({ ...opt, extra: e.target.value })} /></label>
                    <div style={{ gridColumn: '1 / -1' }}>
                      <button className="btn primary" onClick={async () => { try { await api.post('/api/local/launch', { path: f.path, ...opt }); toast(`Starting ${f.name}…`); setOpen(null); load(); } catch (e: any) { toast(e.message, 'err'); } }}><Rocket /> Launch & add</button>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        ))}
      </div>
    </div>
  );
}
