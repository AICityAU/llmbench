import { AnimatePresence, motion } from 'framer-motion';
import { LayoutDashboard, Boxes, GitCompare, History, Plus, Play, CheckCircle2, AlertCircle } from 'lucide-react';
import { useStore, useRoute, go } from './store';
import { RunDialog, AddModelDialog } from './components/Dialogs';
import Dashboard from './pages/Dashboard';
import Models from './pages/Models';
import Compare from './pages/Compare';
import Runs from './pages/Runs';

const NAV = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/models', label: 'Models', icon: Boxes },
  { to: '/compare', label: 'Compare', icon: GitCompare },
  { to: '/runs', label: 'History', icon: History },
];

export default function App() {
  const { activeRuns, openRun, setAddDialog, toasts, models } = useStore();
  const route = useRoute();
  const section = '/' + (route.segs[0] || '');
  const page = section === '/models' ? <Models /> : section === '/compare' ? <Compare /> : section === '/runs' ? <Runs /> : <Dashboard />;

  return (
    <>
      <div className="aurora"><div className="blob b1" /><div className="blob b2" /><div className="blob b3" /></div>
      <div className="grid-bg" />
      <div className="grain" />
      <div className="app">
        <aside className="sidebar">
          <div className="logo">
            <div className="logo-mark"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round"><path d="M5 19v-6M10 19V6M15 19v-9M20 19V9" /></svg></div>
            <div><b>LLM Bench</b><small>benchmark · compare · track</small></div>
          </div>
          {NAV.map((n) => {
            const active = section === n.to;
            return (
              <button key={n.to} className={`nav-item ${active ? 'active' : ''}`} onClick={() => go(n.to)}>
                {active && <motion.div layoutId="navpill" className="pill-bg" transition={{ type: 'spring', stiffness: 460, damping: 36 }} />}
                <n.icon size={18} /><span className="lbl">{n.label}</span>
                {n.to === '/runs' && activeRuns.length > 0 && <span className="nav-badge">{activeRuns.length} live</span>}
                {n.to === '/models' && models.length > 0 && <span className="nav-badge" style={{ background: 'rgba(255,255,255,.07)', color: 'var(--muted)' }}>{models.length}</span>}
              </button>
            );
          })}
          <div className="sidebar-foot">
            <button className="btn" onClick={() => setAddDialog(true)}><Plus /><span className="lbl">Add model</span></button>
            <button className="btn primary" onClick={() => openRun()}><Play /><span className="lbl">New benchmark</span></button>
          </div>
        </aside>
        <main className="main">
          <div className="page">
            <div className="page-inner">
              <AnimatePresence mode="wait" initial={false}>
                <motion.div key={section + (route.segs[1] || '')} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}>
                  {page}
                </motion.div>
              </AnimatePresence>
            </div>
          </div>
        </main>
      </div>
      <RunDialog />
      <AddModelDialog />
      <div className="toasts">
        <AnimatePresence>
          {toasts.map((t) => (
            <motion.div key={t.id} layout initial={{ opacity: 0, x: 60, scale: 0.9 }} animate={{ opacity: 1, x: 0, scale: 1 }} exit={{ opacity: 0, x: 60 }} className={`toast ${t.kind}`}>
              {t.kind === 'err' ? <AlertCircle size={18} /> : <CheckCircle2 size={18} />}{t.msg}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </>
  );
}
