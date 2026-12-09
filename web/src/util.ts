export const QUALITY = ['math', 'logic', 'trace', 'code', 'ifeval', 'json', 'tools', 'longctx'];
export const SHORT: Record<string, string> = { math: 'Math', logic: 'Logic', knowledge: 'Knowledge', trace: 'Code reading', code: 'Coding', ifeval: 'Instructions', json: 'JSON', tools: 'Tools', longctx: 'Long context' };
/** Fable 5.2 is shown as a reference CEILING (= 100% by definition). It is not a measured result. */
export const REFERENCE = { name: 'Fable 5.2', color: '#fbbf24', note: 'Reference ceiling: defined as 100%, not measured' };
export const TIER_LABEL: Record<number, string> = { 1: 'Easy', 2: 'Medium', 3: 'Hard', 4: 'Expert' };

export function hash(s: string) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
const PALETTE = ['#8b5cf6', '#22d3ee', '#f472b6', '#34d399', '#fbbf24', '#fb923c', '#60a5fa', '#f87171', '#a3e635', '#e879f9', '#2dd4bf', '#c084fc'];
// Hash colours can collide (2 models, same colour). A comparison assigns each selected model its own colour by position.
const scoped = new Map<string, string>();
export function assignColors(ids: (number | string)[]) {
  scoped.clear();
  const free = PALETTE.filter((c) => c !== REFERENCE.color); // amber is the reference model's colour
  ids.forEach((id, i) => scoped.set(String(id), free[i % free.length]));
}
export const modelColor = (id: number | string) => scoped.get(String(id)) ?? PALETTE[hash(String(id)) % PALETTE.length];

export function shortName(m: any) {
  if (!m) return '?';
  if (m.label) return m.label;
  const id: string = m.model_id || '';
  return id.replace(/^.*\/(?=[^/]+$)/, '').replace(/\.gguf$/i, '');
}
export const fmtPct = (v: number | null | undefined, d = 0) => (v == null ? '—' : `${(v * 100).toFixed(d)}%`);
export const fmtNum = (v: number | null | undefined, d = 1) => (v == null || Number.isNaN(v) ? '—' : v >= 1000 ? `${(v / 1000).toFixed(v >= 10000 ? 0 : 1)}k` : v.toFixed(d));
export const fmtInt = (v: number | null | undefined) => (v == null ? '—' : Math.round(v).toLocaleString('en-US'));
export function fmtMs(ms: number | null | undefined) {
  if (ms == null) return '—';
  if (ms < 1000) return `${Math.round(ms)} ms`;
  if (ms < 60000) return `${(ms / 1000).toFixed(ms < 10000 ? 2 : 1)} s`;
  return `${Math.floor(ms / 60000)}m ${Math.round((ms % 60000) / 1000)}s`;
}
export function fmtBytes(b: number) { const u = ['B', 'KB', 'MB', 'GB', 'TB']; let i = 0; while (b >= 1024 && i < 4) { b /= 1024; i++; } return `${b.toFixed(i > 1 ? 1 : 0)} ${u[i]}`; }
export function ago(t: number | null) {
  if (!t) return 'never';
  const s = (Date.now() - t) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 86400 * 30) return `${Math.floor(s / 86400)} d ago`;
  return new Date(t).toLocaleDateString();
}
export const scoreColor = (v: number | null) => (v == null ? '#5f5d73' : v >= 0.85 ? '#34d399' : v >= 0.65 ? '#a3e635' : v >= 0.45 ? '#fbbf24' : v >= 0.25 ? '#fb923c' : '#f87171');
export const median = (a: number[]) => { const s = a.filter((x) => x != null && !Number.isNaN(x)).sort((x, y) => x - y); if (!s.length) return null; const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

/** J/token -> Wh per 1000 tokens (1 Wh = 3600 J); stored data stays in joules */
export const whPer1k = (j: number | null | undefined) => (j == null ? null : j / 3.6);
export const fmtWh = (v: number | null | undefined) => (v == null ? '—' : v.toFixed(v < 0.1 ? 3 : 2));

/** energy metrics of a model row (from the latest energy suite; J/tok is net of idle) */
export function energyOf(m: any) {
  const e = m?.suites?.energy?.metrics;
  return { jpt: e?.decode_j_per_tok ?? null, w: e?.decode_w ?? null, idle: e?.idle_w ?? null, pre: e?.prefill_j_per_tok ?? null, par: e?.parallel_j_per_tok ?? null };
}

/** best speed metrics of a model row (from latest speed suite) */
export function speedOf(m: any) {
  const s = m?.suites?.speed?.metrics;
  return { tps: s?.decode_tps ?? null, ttft: s?.ttft_ms ?? null, pp: s?.pp ? (s.pp['4k']?.tps ?? s.pp['1k']?.tps ?? Object.values<any>(s.pp)[0]?.tps ?? null) : null, par: s?.parallel_tps ?? null };
}
