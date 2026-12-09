// OpenAI-compatible streaming client with fine-grained timing (TTFT, decode tps, prompt tps).

import { fetch as undiciFetch, Agent } from "undici";

// Requests queued behind busy server slots (e.g. Ollama NUM_PARALLEL < concurrency) send no headers for a long
// time: disable undici default 300s headers/body timeouts (the run has its own abort signal).
const dispatcher = new Agent({ headersTimeout: 0, bodyTimeout: 0, connectTimeout: 30000 });
const fetch = (url, opts = {}) => undiciFetch(url, { ...opts, dispatcher });

const trimUrl = (u) => u.replace(/\/+$/, '').replace(/\/v1$/, '');
export const normalizeBase = trimUrl;

function headers(apiKey) {
  const h = { 'Content-Type': 'application/json' };
  if (apiKey) h.Authorization = `Bearer ${apiKey}`;
  return h;
}

async function getJson(url, apiKey, timeout = 4000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeout);
  try {
    const r = await fetch(url, { headers: headers(apiKey), signal: ctl.signal });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.json();
  } finally {
    clearTimeout(t);
  }
}

/** Detect server flavour + list models. */
export async function discover(baseUrl, apiKey) {
  const base = trimUrl(baseUrl);
  let kind = 'openai';
  let props = null;
  try {
    props = await getJson(`${base}/props`, apiKey, 2500);
    if (props && (props.default_generation_settings || props.total_slots !== undefined)) kind = 'llamacpp';
    else props = null;
  } catch { /* not llama.cpp */ }
  if (kind !== 'llamacpp') {
    try {
      const v = await getJson(`${base}/api/version`, apiKey, 2000);
      if (v && v.version) kind = 'ollama';
    } catch { /* ignore */ }
  }
  let models = [];
  const j = await getJson(`${base}/v1/models`, apiKey, 5000);
  if (Array.isArray(j.data)) models = j.data.map((m) => ({ id: m.id, meta: m.meta || null }));
  else if (Array.isArray(j.models)) models = j.models.map((m) => ({ id: m.model || m.name, meta: null }));
  return { base, kind, props, models };
}

export async function probe(baseUrl, apiKey, kind) {
  const base = trimUrl(baseUrl);
  const out = { n_ctx: null, slots: null, model_path: null, ftype: null };
  if (kind === 'llamacpp') {
    try {
      const p = await getJson(`${base}/props`, apiKey, 3000);
      out.n_ctx = p.default_generation_settings?.n_ctx ?? null;
      out.slots = p.total_slots ?? null;
      out.model_path = p.model_path ?? null;
      out.ftype = p.model_ftype ?? null;
    } catch { /* ignore */ }
  }
  return out;
}

/**
 * Ollama only: context window the model is actually loaded with (GET /api/ps), or null.
 * The OpenAI-compatible /v1 endpoint ignores options.num_ctx, so the server setting (OLLAMA_CONTEXT_LENGTH) rules:
 * a 4096 default silently truncates reasoning models mid-thought.
 */
export async function ollamaLoadedCtx(baseUrl, apiKey, modelId) {
  try {
    const j = await getJson(`${trimUrl(baseUrl)}/api/ps`, apiKey, 3000);
    const m = (j.models || []).find((x) => x.name === modelId || x.model === modelId);
    return m?.context_length ?? null;
  } catch { return null; }
}

/**
 * Stream one chat completion.
 * opts: {base, apiKey, kind, model, messages, tools, maxTokens, temperature, thinking, signal, topP}
 */
export async function streamChat(opts) {
  const { base, apiKey, kind, model, messages, tools, maxTokens = 2048, temperature = 0.2, thinking = 'default', signal } = opts;
  const body = {
    model,
    messages,
    stream: true,
    stream_options: { include_usage: true },
    max_tokens: maxTokens,
    temperature,
  };
  if (tools) body.tools = tools;
  if (kind === 'llamacpp') {
    body.cache_prompt = opts.cachePrompt ?? false;
    if (thinking === 'off') body.chat_template_kwargs = { enable_thinking: false };
  } else if (kind === 'ollama' && thinking === 'off') {
    body.think = false;
    body.reasoning_effort = 'none';
  }
  const res = {
    content: '', reasoning: '', toolCalls: [], finish: null, error: null,
    ttft: null, ttfc: null, total: null,
    promptTokens: null, completionTokens: null, chunks: 0,
    tps: null, ppTps: null, timings: null,
  };
  const t0 = performance.now();
  let tFirst = null;
  try {
    const r = await fetch(`${trimUrl(base)}/v1/chat/completions`, {
      method: 'POST', headers: headers(apiKey), body: JSON.stringify(body), signal,
    });
    if (!r.ok) {
      const txt = await r.text().catch(() => '');
      throw new Error(`HTTP ${r.status}: ${txt.slice(0, 300)}`);
    }
    const reader = r.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    const calls = [];
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let idx;
      while ((idx = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, idx).trim();
        buf = buf.slice(idx + 1);
        if (!line.startsWith('data:')) continue;
        const data = line.slice(5).trim();
        if (!data || data === '[DONE]') continue;
        let j;
        try { j = JSON.parse(data); } catch { continue; }
        if (j.error) throw new Error(j.error.message || JSON.stringify(j.error));
        if (j.usage) {
          res.promptTokens = j.usage.prompt_tokens ?? res.promptTokens;
          res.completionTokens = j.usage.completion_tokens ?? res.completionTokens;
        }
        if (j.timings) res.timings = j.timings;
        const ch = j.choices?.[0];
        if (!ch) continue;
        const d = ch.delta || {};
        const rc = d.reasoning_content ?? d.reasoning;
        const now = performance.now();
        if (rc) {
          if (tFirst === null) { tFirst = now; res.ttft = now - t0; }
          res.reasoning += rc; res.chunks++;
        }
        if (d.content) {
          if (tFirst === null) { tFirst = now; res.ttft = now - t0; }
          if (res.ttfc === null) res.ttfc = now - t0;
          res.content += d.content; res.chunks++;
        }
        if (d.tool_calls) {
          if (tFirst === null) { tFirst = now; res.ttft = now - t0; }
          if (res.ttfc === null) res.ttfc = now - t0;
          for (const tc of d.tool_calls) {
            const i = tc.index ?? 0;
            calls[i] ??= { id: tc.id, type: 'function', function: { name: '', arguments: '' } };
            if (tc.id) calls[i].id = tc.id;
            if (tc.function?.name) calls[i].function.name += tc.function.name;
            if (tc.function?.arguments) calls[i].function.arguments += tc.function.arguments;
          }
          res.chunks++;
        }
        if (ch.finish_reason) res.finish = ch.finish_reason;
      }
    }
    res.toolCalls = calls.filter(Boolean);
  } catch (e) {
    res.error = signal?.aborted ? 'aborted' : (e?.cause?.code ? `${e.message} (${e.cause.code})` : String(e.message || e));
  }
  const tEnd = performance.now();
  res.total = tEnd - t0;
  const ct = res.completionTokens ?? res.chunks;
  if (res.completionTokens == null) res.completionTokens = res.chunks;
  if (res.timings?.predicted_per_second) res.tps = res.timings.predicted_per_second;
  else if (tFirst !== null && ct > 1 && tEnd - tFirst > 5) res.tps = ((ct - 1) / (tEnd - tFirst)) * 1000;
  if (res.timings?.prompt_per_second) res.ppTps = res.timings.prompt_per_second;
  else if (res.promptTokens && res.ttft) res.ppTps = (res.promptTokens / res.ttft) * 1000;
  return res;
}
