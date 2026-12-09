import { createContext, useContext, useEffect, useMemo, useRef, useState, useCallback, ReactNode } from 'react';
import { api, Model, Run, Suite } from './api';

type LiveItem = any;
interface Store {
  models: Model[]; runs: Run[]; suites: Suite[]; defaults: any; stats: any; loaded: boolean;
  live: Record<number, LiveItem[]>; current: Record<number, string>;
  query: string; setQuery: (q: string) => void;
  refresh: () => Promise<void>; refreshRuns: () => Promise<void>;
  toast: (msg: string, kind?: 'ok' | 'err') => void; toasts: { id: number; msg: string; kind: string }[];
  runDialog: { open: boolean; models: number[] }; openRun: (models?: number[]) => void; closeRun: () => void;
  addDialog: boolean; setAddDialog: (b: boolean) => void;
  activeRuns: Run[];
}
const Ctx = createContext<Store>(null as any);
export const useStore = () => useContext(Ctx);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [models, setModels] = useState<Model[]>([]);
  const [runs, setRuns] = useState<Run[]>([]);
  const [suites, setSuites] = useState<Suite[]>([]);
  const [defaults, setDefaults] = useState<any>({});
  const [stats, setStats] = useState<any>({});
  const [loaded, setLoaded] = useState(false);
  const [live, setLive] = useState<Record<number, LiveItem[]>>({});
  const [current, setCurrent] = useState<Record<number, string>>({});
  const [query, setQuery] = useState('');
  const [toasts, setToasts] = useState<any[]>([]);
  const [runDialog, setRunDialog] = useState({ open: false, models: [] as number[] });
  const [addDialog, setAddDialog] = useState(false);
  const tid = useRef(0);

  const toast = useCallback((msg: string, kind: 'ok' | 'err' = 'ok') => {
    const id = ++tid.current;
    setToasts((t) => [...t, { id, msg, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4200);
  }, []);

  const refreshModels = useCallback(async () => { setModels(await api.get('/api/models')); setStats(await api.get('/api/stats')); }, []);
  const refreshRuns = useCallback(async () => { setRuns(await api.get('/api/runs?limit=300')); }, []);
  const refresh = useCallback(async () => { await Promise.all([refreshModels(), refreshRuns()]); }, [refreshModels, refreshRuns]);

  useEffect(() => {
    (async () => {
      const s = await api.get('/api/suites');
      setSuites(s.suites); setDefaults(s.defaults);
      await refresh();
      setLoaded(true);
    })().catch((e) => toast(`API unreachable: ${e.message}`, 'err'));
  }, []);

  useEffect(() => {
    let es: EventSource; let stop = false; let t: any;
    const connect = () => {
      es = new EventSource('/api/events');
      es.onmessage = (ev) => {
        const m = JSON.parse(ev.data);
        if (m.type === 'run') {
          if (m.deleted) { setRuns((rs) => rs.filter((r) => r.id !== m.deleted)); return; }
          const r = m.run;
          setRuns((rs) => { const i = rs.findIndex((x) => x.id === r.id); if (i < 0) return [{ ...r, suite_results: {} }, ...rs]; const c = [...rs]; c[i] = { ...c[i], ...r }; return c; });
          if (['done', 'failed', 'cancelled'].includes(r.status)) { refresh(); }
        } else if (m.type === 'item') {
          setLive((l) => ({ ...l, [m.run_id]: [...(l[m.run_id] || []), m.item] }));
          setRuns((rs) => rs.map((r) => (r.id === m.run_id ? { ...r, done_items: m.done, total_items: m.total } : r)));
        } else if (m.type === 'suite') {
          setCurrent((c) => ({ ...c, [m.run_id]: m.suite }));
        } else if (m.type === 'models' || m.type === 'server') {
          refreshModels();
        }
      };
      es.onerror = () => { es.close(); if (!stop) t = setTimeout(connect, 2000); };
    };
    connect();
    return () => { stop = true; clearTimeout(t); es?.close(); };
  }, []);

  const activeRuns = useMemo(() => runs.filter((r) => r.status === 'running' || r.status === 'queued'), [runs]);

  const value: Store = {
    models, runs, suites, defaults, stats, loaded, live, current, query, setQuery, refresh, refreshRuns, toast, toasts,
    runDialog, openRun: (m = []) => setRunDialog({ open: true, models: m }), closeRun: () => setRunDialog({ open: false, models: [] }),
    addDialog, setAddDialog, activeRuns,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

// ---- hash router
export function useRoute() {
  const [h, setH] = useState(() => location.hash.slice(1) || '/');
  useEffect(() => { const f = () => setH(location.hash.slice(1) || '/'); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  const [path, qs] = h.split('?');
  return { path, params: new URLSearchParams(qs || ''), segs: path.split('/').filter(Boolean) };
}
export const go = (to: string) => { location.hash = to; };
