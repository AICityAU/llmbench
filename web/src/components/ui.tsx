import { ReactNode, useEffect, useMemo, useRef, useState, MouseEvent } from 'react';
import { AnimatePresence, motion, animate, useMotionValue, useTransform } from 'framer-motion';
import {
  Sigma, Puzzle, BookOpen, Code2, ListChecks, Braces, Wrench, Layers, Languages, Gauge, X, Check, Search, ChevronDown, Cpu,
} from 'lucide-react';
import { modelColor, scoreColor, shortName } from '../util';
import { useStore } from '../store';

export const ICONS: Record<string, any> = { sigma: Sigma, puzzle: Puzzle, book: BookOpen, code: Code2, listchecks: ListChecks, braces: Braces, wrench: Wrench, layers: Layers, languages: Languages, gauge: Gauge, search: Search };
export const SuiteIcon = ({ name }: { name: string }) => { const I = ICONS[name] || Cpu; return <I />; };

/** Card with cursor spotlight */
export function Card({ children, className = '', onClick, lift, style, ...rest }: any) {
  const onMove = (e: MouseEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty('--mx', `${e.clientX - r.left}px`);
    e.currentTarget.style.setProperty('--my', `${e.clientY - r.top}px`);
  };
  return (
    <div className={`card spot ${lift ? 'lift' : ''} ${className}`} onMouseMove={onMove} onClick={onClick} style={style} {...rest}>
      {children}
    </div>
  );
}

export function CountUp({ value, decimals = 0, suffix = '', prefix = '', duration = 1.1 }: { value: number | null | undefined; decimals?: number; suffix?: string; prefix?: string; duration?: number }) {
  const mv = useMotionValue(0);
  const txt = useTransform(mv, (v) => `${prefix}${v.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}${suffix}`);
  useEffect(() => { if (value == null) return; const c = animate(mv, value, { duration, ease: [0.22, 1, 0.36, 1] }); return () => c.stop(); }, [value]);
  if (value == null) return <>—</>;
  return <motion.span>{txt}</motion.span>;
}

export function ScoreRing({ value, size = 64, stroke = 7, label, color }: { value: number | null; size?: number; stroke?: number; label?: ReactNode; color?: string }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const col = color || scoreColor(value);
  const id = useMemo(() => `g${Math.random().toString(36).slice(2, 8)}`, []);
  return (
    <div style={{ width: size, height: size, position: 'relative', flex: 'none' }}>
      <svg width={size} height={size} style={{ transform: 'rotate(-90deg)' }}>
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={col} /><stop offset="1" stopColor={col} stopOpacity=".55" /></linearGradient>
        </defs>
        <circle cx={size / 2} cy={size / 2} r={r} stroke="rgba(255,255,255,.07)" strokeWidth={stroke} fill="none" />
        <motion.circle
          cx={size / 2} cy={size / 2} r={r} stroke={`url(#${id})`} strokeWidth={stroke} fill="none" strokeLinecap="round"
          strokeDasharray={c} initial={{ strokeDashoffset: c }} animate={{ strokeDashoffset: value == null ? c : c * (1 - value) }}
          transition={{ duration: 1.2, ease: [0.22, 1, 0.36, 1] }} style={{ filter: `drop-shadow(0 0 6px ${col}88)` }}
        />
      </svg>
      <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', fontWeight: 700, fontSize: size * 0.27, letterSpacing: '-0.03em' }}>
        {label ?? (value == null ? '—' : <CountUp value={value * 100} suffix="" duration={1} />)}
      </div>
    </div>
  );
}

export function Bar({ value, color, size = '', shimmer = false, delay = 0 }: { value: number; color?: string; size?: string; shimmer?: boolean; delay?: number }) {
  const col = color || scoreColor(value);
  return (
    <div className={`bar ${size} ${shimmer ? 'shimmer' : ''}`}>
      <motion.i style={{ background: `linear-gradient(90deg, ${col}aa, ${col})`, boxShadow: `0 0 14px ${col}66` }}
        initial={{ width: 0 }} animate={{ width: `${Math.max(0, Math.min(1, value)) * 100}%` }} transition={{ duration: 1, delay, ease: [0.22, 1, 0.36, 1] }} />
    </div>
  );
}

export const Dot = ({ id, size = 10 }: { id: any; size?: number }) => <span className="dotc" style={{ color: modelColor(id), background: modelColor(id), width: size, height: size }} />;

export function Chip({ children, tone = '', pulse = false, dot = false, title }: { children: ReactNode; tone?: string; pulse?: boolean; dot?: boolean; title?: string }) {
  return <span title={title} className={`chip ${tone} ${dot || pulse ? 'dot' : ''} ${pulse ? 'pulse' : ''}`}>{children}</span>;
}

const BACKENDS: Record<string, [string, string, string]> = {
  ollama: ['Ollama', 'cyan', 'Served by Ollama (Ollama-managed model store)'],
  llamacpp: ['llama.cpp', 'violet', 'GGUF served by llama.cpp (llama-server)'],
  openai: ['OpenAI API', '', 'Generic OpenAI-compatible server'],
};
export const backendLabel = (kind?: string, backend?: string | null) => backend || (BACKENDS[kind || 'openai'] || [kind || 'API', '', ''])[0];
export function BackendChip({ kind, backend }: { kind?: string; backend?: string | null }) {
  const [text, tone, title] = BACKENDS[kind || 'openai'] || [kind || 'API', '', ''];
  return <Chip tone={tone} title={backend ? `${backend} (protocol: ${text})` : title}>{backend || text}</Chip>;
}

export function StatusChip({ status }: { status: string }) {
  const map: any = { done: ['green', 'Completed'], running: ['cyan', 'Running'], queued: ['amber', 'Queued'], failed: ['red', 'Failed'], cancelled: ['', 'Cancelled'] };
  const [tone, text] = map[status] || ['', status];
  return <Chip tone={tone} dot pulse={status === 'running'}>{text}</Chip>;
}

export function Seg<T extends string>({ value, options, onChange, id }: { value: T; options: { v: T; label: ReactNode }[]; onChange: (v: any) => void; id: string }) {
  return (
    <div className="seg">
      {options.map((o) => (
        <button key={o.v} className={value === o.v ? 'on' : ''} onClick={() => onChange(o.v)}>
          {value === o.v && <motion.div layoutId={`seg-${id}`} className="seg-bg" transition={{ type: 'spring', stiffness: 500, damping: 38 }} />}
          <span>{o.label}</span>
        </button>
      ))}
    </div>
  );
}

export function Modal({ open, onClose, title, icon, children, footer, width }: { open: boolean; onClose: () => void; title: ReactNode; icon?: ReactNode; children: ReactNode; footer?: ReactNode; width?: number }) {
  useEffect(() => { if (!open) return; const f = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); addEventListener('keydown', f); return () => removeEventListener('keydown', f); }, [open]);
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="overlay" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
          <motion.div className="modal" style={width ? { width: Math.min(width, 9999) } : undefined} initial={{ opacity: 0, y: 30, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 20, scale: 0.97 }} transition={{ type: 'spring', stiffness: 420, damping: 36 }}>
            <div className="modal-head">
              {icon}
              <h2>{title}</h2>
              <div className="spacer" />
              <button className="btn icon ghost" onClick={onClose}><X /></button>
            </div>
            <div className="modal-body">{children}</div>
            {footer && <div className="modal-foot">{footer}</div>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function Empty({ icon, title, children, action }: { icon: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <motion.div className="empty" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}>
      <div className="ic">{icon}</div>
      <h3>{title}</h3>
      <div style={{ maxWidth: 440, margin: '0 auto 22px', lineHeight: 1.6 }}>{children}</div>
      {action}
    </motion.div>
  );
}

export function SearchBox({ value, onChange, placeholder, kbd, autoFocus }: { value: string; onChange: (v: string) => void; placeholder: string; kbd?: string; autoFocus?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!kbd) return;
    const f = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); ref.current?.focus(); } };
    addEventListener('keydown', f); return () => removeEventListener('keydown', f);
  }, [kbd]);
  return (
    <div className="search">
      <Search />
      <input ref={ref} className="input" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} autoFocus={autoFocus} />
      {kbd && !value && <kbd>{kbd}</kbd>}
    </div>
  );
}

/** fuzzy-ish multi token match */
export function matchModel(m: any, q: string) {
  const t = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!t.length) return true;
  const hay = `${m.model_id} ${m.label || ''} ${m.endpoint_name} ${m.base_url} ${backendLabel(m.kind, m.backend)} ${m.family || ''} ${m.quant || ''} ${m.params_b ? `${m.params_b}b` : ''}`.toLowerCase();
  return t.every((x) => hay.includes(x));
}

/** Searchable multi-select of models */
export function ModelPicker({ selected, onChange, max = 99, onlyWithResults = false, height = 260 }: { selected: number[]; onChange: (ids: number[]) => void; max?: number; onlyWithResults?: boolean; height?: number }) {
  const { models } = useStore();
  const [q, setQ] = useState('');
  const list = models.filter((m) => matchModel(m, q) && (!onlyWithResults || m.overall != null));
  const toggle = (id: number) => {
    if (selected.includes(id)) onChange(selected.filter((x) => x !== id));
    else if (selected.length < max) onChange([...selected, id]);
  };
  return (
    <div>
      <SearchBox value={q} onChange={setQ} placeholder="Search models, families, quantisations…" />
      {selected.length > 0 && (
        <div className="row wrap" style={{ margin: '12px 0 4px', gap: 8 }}>
          <AnimatePresence>
            {selected.map((id) => { const m = models.find((x) => x.id === id); if (!m) return null; return (
              <motion.span key={id} layout initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.8 }} className="chip violet" style={{ cursor: 'pointer', borderColor: modelColor(id) }} onClick={() => toggle(id)}>
                <Dot id={id} size={7} /> {shortName(m)} <X size={12} />
              </motion.span>); })}
          </AnimatePresence>
        </div>
      )}
      <div style={{ marginTop: 12, maxHeight: height, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4, paddingRight: 4 }}>
        {list.length === 0 && <div className="muted small" style={{ padding: 16, textAlign: 'center' }}>No model matches “{q}”</div>}
        {list.map((m) => {
          const on = selected.includes(m.id);
          return (
            <button key={m.id} onClick={() => toggle(m.id)} className="lb-row" style={{ gridTemplateColumns: '24px 1fr auto', textAlign: 'left', background: on ? 'rgba(139,92,246,.12)' : undefined, borderColor: on ? 'rgba(139,92,246,.4)' : undefined, padding: '10px 14px' }}>
              <span className={`check ${on ? 'on' : ''}`}>{on && <Check />}</span>
              <span style={{ minWidth: 0 }}>
                <span className="mname" style={{ display: 'block' }}>{shortName(m)}</span>
                <span className="msub" style={{ display: 'block' }}>{backendLabel(m.kind, m.backend)} · {m.endpoint_name}{m.params_b ? ` · ${m.params_b}B` : ''}{m.quant ? ` · ${m.quant}` : ''}</span>
              </span>
              {m.overall != null ? <span className="num" style={{ color: scoreColor(m.overall) }}>{Math.round(m.overall * 100)}</span> : <span className="faint small">no data</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function ChartTooltip({ active, payload, label, fmt }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div className="tooltip-box">
      {label != null && <div className="t">{label}</div>}
      {payload.map((p: any, i: number) => (
        <div className="r" key={i}>
          <span className="row" style={{ gap: 7 }}><span className="dotc" style={{ width: 8, height: 8, background: p.color || p.fill, color: p.color || p.fill }} />{p.name}</span>
          <b className="num">{fmt ? fmt(p.value, p) : p.value}</b>
        </div>
      ))}
    </div>
  );
}

export const Chevron = ({ open }: { open: boolean }) => <ChevronDown size={16} style={{ transition: 'transform .25s', transform: open ? 'rotate(180deg)' : 'none' }} />;
