#!/usr/bin/env node
// Tiny GPU power sampler. Run it on the machine that holds the GPU(s):
//   node powerd.mjs            (PORT=7879 by default, listens on all interfaces)
// then set the endpoint's power_url to http://<gpu-host>:7879 in llmbench.
// GET /power -> { watts, gpus: [{ name, watts }] }   (all NVIDIA + AMD GPUs summed)
// NVIDIA: nvidia-smi. AMD: amdgpu hwmon in sysfs (no rocm-smi needed).
import http from 'node:http';
import fs from 'node:fs';
import { execFile } from 'node:child_process';

const nvidia = () => new Promise((resolve) => {
  execFile('nvidia-smi', ['--query-gpu=name,power.draw', '--format=csv,noheader,nounits'], { timeout: 2000 }, (err, out) => {
    if (err) return resolve([]);
    resolve(out.trim().split('\n').filter(Boolean).map((l) => { const [name, w] = l.split(',').map((s) => s.trim()); return { name, watts: parseFloat(w) }; }).filter((g) => Number.isFinite(g.watts)));
  });
});

function amd() {
  const gpus = [];
  let cards = [];
  try { cards = fs.readdirSync('/sys/class/drm').filter((c) => /^card\d+$/.test(c)); } catch { /* no drm */ }
  for (const c of cards) {
    const dev = `/sys/class/drm/${c}/device`;
    try {
      if (fs.readFileSync(`${dev}/vendor`, 'utf8').trim() !== '0x1002') continue;
      for (const h of fs.readdirSync(`${dev}/hwmon`)) {
        for (const f of ['power1_average', 'power1_input']) { // microwatts; RDNA3/4 expose _average, some only _input
          try { gpus.push({ name: `AMD ${c}`, watts: Number(fs.readFileSync(`${dev}/hwmon/${h}/${f}`, 'utf8')) / 1e6 }); break; } catch { /* try next */ }
        }
      }
    } catch { /* not readable */ }
  }
  return gpus;
}

http.createServer(async (req, res) => {
  if (req.url !== '/power') { res.writeHead(404).end(); return; }
  const gpus = [...(await nvidia()), ...amd()];
  res.writeHead(gpus.length ? 200 : 503, { 'content-type': 'application/json', 'access-control-allow-origin': '*' });
  res.end(JSON.stringify({ watts: gpus.reduce((a, g) => a + g.watts, 0), gpus }));
}).listen(Number(process.env.PORT) || 7879, () => console.log(`powerd on :${process.env.PORT || 7879}`));
