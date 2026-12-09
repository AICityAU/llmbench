import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const LLAMA_SERVER = process.env.LLAMA_SERVER || '/opt/llama.cpp/build/bin/llama-server';
const logDir = path.join(process.env.LLMBENCH_DATA || path.join(here, '..', 'data'), 'logs');

export function guessMeta(name) {
  const s = String(name || '');
  const p = s.match(/(?:^|[^a-z0-9])(\d+(?:\.\d+)?)\s*[bB](?![a-z])/);
  const a = s.match(/[-_](A\d+(?:\.\d+)?)B/i); // MoE active params (info only)
  const qn = s.match(/\b(I?Q\d(?:_[A-Z0-9]+){0,2}|BF16|F16|F32|MXFP4|NVFP4)\b/i);
  const fam = s.match(/(qwen|llama|gemma|mistral|mixtral|phi|deepseek|glm|granite|liquid|lfm|smol|yi|command|olmo|nemotron|gpt-oss|kimi|minimax|twil)/i);
  return {
    params_b: p ? parseFloat(p[1]) : null,
    quant: qn ? qn[1].toUpperCase() : null,
    family: fam ? fam[1].toLowerCase() : null,
    active: a ? a[1] : null,
  };
}

function walk(dir, depth, out, seen) {
  if (depth < 0) return;
  let ents;
  try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of ents) {
    if (e.name === 'node_modules' || e.name === '.git' || e.name.startsWith('.Trash')) continue;
    const full = path.join(dir, e.name);
    let st;
    try { st = fs.statSync(full); } catch { continue; }
    if (st.isDirectory()) walk(full, depth - 1, out, seen);
    else if (/\.gguf$/i.test(e.name)) {
      let real = full;
      try { real = fs.realpathSync(full); } catch { /* keep */ }
      if (seen.has(real)) continue;
      seen.add(real);
      out.push({ path: full, name: e.name, size: st.size, mtime: st.mtimeMs, mmproj: /mmproj/i.test(e.name), ...guessMeta(e.name) });
    }
  }
}

export function scanGguf(extraDirs = []) {
  const home = os.homedir();
  const dirs = [
    ...(process.env.LLMBENCH_MODEL_DIRS ? process.env.LLMBENCH_MODEL_DIRS.split(':') : []),
    ...extraDirs,
    path.join(home, '.cache/huggingface/hub'),
    path.join(home, '.cache/llama.cpp'),
    path.join(home, 'models'),
    '/opt/llama.cpp/gguf',
    '/opt/llama.cpp/models',
    '/mnt/models',
    '/mnt/data/Models',
    '/mnt/data/Dev/models',
  ].filter(Boolean);
  const out = [];
  const seen = new Set();
  for (const d of [...new Set(dirs)]) if (fs.existsSync(d)) walk(d, 7, out, seen);
  return out.sort((a, b) => b.mtime - a.mtime);
}

function freePort(start = 9940) {
  return new Promise((resolve) => {
    const tryPort = (p) => {
      const s = net.createServer();
      s.once('error', () => tryPort(p + 1));
      s.once('listening', () => s.close(() => resolve(p)));
      s.listen(p, '127.0.0.1');
    };
    tryPort(start);
  });
}

// port -> { port, pid, child, path, status, started, log, error }
export const servers = new Map();

export function listServers() {
  return [...servers.values()].map((s) => ({ port: s.port, pid: s.pid, path: s.path, name: s.name, status: s.status, started: s.started, error: s.error, log: s.log, tail: s.tail?.slice(-1200) || '' }));
}

export async function launchServer({ path: modelPath, ctx = 32768, ngl = 99, parallel = 4, extra = '', port, alias }, onReady) {
  if (!fs.existsSync(LLAMA_SERVER)) throw new Error(`llama-server not found at ${LLAMA_SERVER} (set LLAMA_SERVER)`);
  if (!fs.existsSync(modelPath)) throw new Error('model file not found');
  const p = port || (await freePort());
  fs.mkdirSync(logDir, { recursive: true });
  const logFile = path.join(logDir, `llama-${p}.log`);
  const args = ['-m', modelPath, '--host', '127.0.0.1', '--port', String(p), '-c', String(ctx), '-ngl', String(ngl), '-np', String(parallel), '--jinja'];
  if (alias) args.push('--alias', alias);
  if (extra) args.push(...extra.split(/\s+/).filter(Boolean));
  const out = fs.openSync(logFile, 'a');
  const child = spawn(LLAMA_SERVER, args, { stdio: ['ignore', out, out], cwd: path.dirname(LLAMA_SERVER) });
  const entry = { port: p, pid: child.pid, child, path: modelPath, name: path.basename(modelPath), status: 'loading', started: Date.now(), log: logFile, error: null, tail: '' };
  servers.set(p, entry);
  child.on('exit', (code) => {
    entry.status = entry.status === 'stopping' ? 'stopped' : 'crashed';
    entry.error = code ? `exited with code ${code}` : null;
  });
  const deadline = Date.now() + 5 * 60_000;
  const poll = async () => {
    while (Date.now() < deadline && ['loading'].includes(entry.status)) {
      try {
        const r = await fetch(`http://127.0.0.1:${p}/health`);
        if (r.ok) { entry.status = 'ready'; await onReady?.(entry); return; }
      } catch { /* not up yet */ }
      try { entry.tail = fs.readFileSync(logFile, 'utf8').slice(-1500); } catch { /* ignore */ }
      await new Promise((r) => setTimeout(r, 1000));
    }
    if (entry.status === 'loading') { entry.status = 'crashed'; entry.error = 'timeout while loading'; child.kill('SIGTERM'); }
  };
  poll();
  return { port: p, pid: child.pid };
}

export function stopServer(port) {
  const s = servers.get(port);
  if (!s) return false;
  s.status = 'stopping';
  s.child.kill('SIGTERM');
  setTimeout(() => { try { s.child.kill('SIGKILL'); } catch { /* gone */ } }, 8000);
  return true;
}

export function stopAll() {
  for (const s of servers.values()) { try { s.child.kill('SIGTERM'); } catch { /* ignore */ } }
}
