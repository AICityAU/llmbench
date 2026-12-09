import { user, extractJson, norm, result, rng, filler } from './util.mjs';

const ONLY_JSON = '\n\nRespond with a single JSON object only: no prose, no markdown fences.';
const eqS = (a, b) => norm(a) === norm(b);
const near = (a, b, t = 0.01) => typeof a === 'number' && Math.abs(a - b) <= t;
const deepEq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ===================================================================== JSON extraction
// Each task returns a list of named field checks; score = fraction of fields correct (all-or-nothing on parse failure).
function addDays(iso, n) { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }

const JSON_TASKS = [
  { tier: 1, p: 'Extract name (string), email (string) and phone (string, digits only, no spaces or symbols) from:\n"Hi, I\'m Dr. Amélie Fournier — reach me at amelie.fournier@example.org or on +33 (0)6 12 34 56 78 any weekday."', checks: { name: (j) => /Am[ée]lie Fournier/i.test(j.name), email: (j) => eqS(j.email, 'amelie.fournier@example.org'), phone: (j) => String(j.phone).replace(/\D/g, '') === String(j.phone) && ['33612345678', '0612345678', '330612345678'].includes(String(j.phone)) } },
  { tier: 2, p: 'From this receipt return {"subtotal": number, "tax": number, "total": number}. Tax is 8% of the subtotal, rounded to 2 decimals.\nRECEIPT:\n3 x Coffee beans @ 12.50\n2 x Mug @ 7.25\n1 x Filter pack @ 4.10\n4 x Biscuits @ 1.95', checks: { subtotal: (j) => near(j.subtotal, 63.9), tax: (j) => near(j.tax, 5.11), total: (j) => near(j.total, 69.01) } },
  { tier: 2, p: 'Return {"date": "YYYY-MM-DD", "start": "HH:MM" (24h), "end": "HH:MM" (24h), "attendees": [names sorted alphabetically], "location": string} for:\n"Hey all — the quarterly review moved to Thursday, 14 March 2024, from 2:15 PM until 4 PM in Room B12. Invited: Zoe Chan, Marc Alvarez, and Ingrid Holm. Zoe will present."', checks: { date: (j) => j.date === '2024-03-14', start: (j) => j.start === '14:15', end: (j) => j.end === '16:00', attendees: (j) => deepEq(j.attendees, ['Ingrid Holm', 'Marc Alvarez', 'Zoe Chan']), location: (j) => /B12/i.test(j.location) } },
  { tier: 2, p: 'Classify the ticket. Return {"category": one of "billing"|"technical"|"account"|"other", "priority": one of "low"|"medium"|"high", "needs_human": boolean}.\nTICKET: "Our whole production site has been down for 20 minutes and customers cannot pay. This is costing us thousands. Please call me now."', checks: { category: (j) => eqS(j.category, 'technical'), priority: (j) => eqS(j.priority, 'high'), needs_human: (j) => j.needs_human === true } },
  { tier: 3, p: 'Parse this org chart (indentation = reports-to) into nested JSON {"name": string, "reports": [ ...same shape... ]} with an empty list for leaves; keep the order given.\nORG:\nNadia (CEO)\n  Omar (CTO)\n    Pia (Dev lead)\n    Quentin (SRE)\n  Rita (CFO)\n    Sam (Accountant)', checks: { tree: (j) => { const n = (x) => (x?.name ?? '').replace(/\s*\(.*\)/, ''); const ok = (x, name, kids) => x && n(x) === name && Array.isArray(x.reports) && x.reports.length === kids.length && kids.every((k, i) => ok(x.reports[i], k[0], k[1])); return ok(j, 'Nadia', [['Omar', [['Pia', []], ['Quentin', []]]], ['Rita', [['Sam', []]]]]); } } },
  { tier: 3, p: 'Analyse these log lines. Return {"counts": {"ERROR": n, "WARN": n, "INFO": n}, "unique_ips": [sorted ascending, as strings]}.\n10.0.0.7 INFO login ok\n10.0.0.3 ERROR db timeout\n10.0.0.7 WARN slow query\n10.0.0.9 INFO login ok\n10.0.0.3 ERROR db timeout\n10.0.0.12 INFO logout\n10.0.0.9 WARN disk 91%\n10.0.0.3 INFO login ok', checks: { counts: (j) => j.counts && j.counts.ERROR === 2 && j.counts.WARN === 2 && j.counts.INFO === 4, unique_ips: (j) => deepEq(j.unique_ips, ['10.0.0.12', '10.0.0.3', '10.0.0.7', '10.0.0.9']) } },
  { tier: 3, p: 'Convert this CSV into {"rows": [ {"id": int, "name": string, "score": float, "active": boolean, "note": string or null} ]}. Empty cells are null; "yes"/"no" map to true/false.\nid,name,score,active,note\n1,Ana,7.5,yes,late\n2,Ben,,no,\n3,"Cho, Li",9,yes,top\n4,Dev,6.25,no,absent', checks: { rows: (j) => Array.isArray(j.rows) && j.rows.length === 4 && j.rows[0].id === 1 && eqS(j.rows[0].name, 'Ana') && j.rows[0].score === 7.5 && j.rows[0].active === true && j.rows[0].note === 'late' && j.rows[1].score === null && j.rows[1].active === false && j.rows[1].note === null && j.rows[2].name === 'Cho, Li' && j.rows[2].score === 9 && j.rows[3].score === 6.25 && j.rows[3].active === false }, },
  { tier: 3, p: 'From the list, return {"names": [...]} containing ONLY employees in the Engineering department earning strictly more than 5000, sorted by salary descending.\nAda, Engineering, 7200\nBo, Sales, 8100\nCy, Engineering, 4900\nDee, Engineering, 6100\nEli, Engineering, 5000\nFay, Engineering, 9300', checks: { names: (j) => deepEq(j.names, ['Fay', 'Ada', 'Dee']) } },
  { tier: 4, p: (() => { return 'Return {"due_date": "YYYY-MM-DD", "weekday": string} for:\n"Invoice issued 2024-02-27, payment terms: net 45 days (due 45 calendar days after the issue date)."'; })(), checks: { due_date: (j) => j.due_date === addDays('2024-02-27', 45), weekday: (j) => eqS(j.weekday, new Date(`${addDays('2024-02-27', 45)}T00:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' })) } },
  { tier: 4, p: 'Convert every length to metres and return {"meters": [numbers in the same order, rounded to 3 decimals], "total_m": number rounded to 3 decimals}. (1 ft = 0.3048 m, 1 in = 0.0254 m, 1 mile = 1609.344 m.)\nLengths: 12 ft; 5.5 in; 2.5 km; 300 cm; 0.75 mile', checks: { meters: (j) => Array.isArray(j.meters) && j.meters.length === 5 && [3.658, 0.14, 2500, 3, 1207.008].every((v, i) => near(j.meters[i], v, 0.002)), total_m: (j) => near(j.total_m, 3.658 + 0.14 + 2500 + 3 + 1207.008, 0.01) } },
  { tier: 4, p: 'Messages from a thread, oldest first. Return {"final_price": number, "currency": string, "approved_by": string}, using the LATEST valid information.\n[09:00] Ana: Quote is 40 USD per seat.\n[09:10] Ben: Correction — that was the old list price. New price is 45 USD per seat.\n[09:30] Ana: Ignore Ben, he looked at the wrong sheet. 42 USD per seat, approved by Carla.\n[10:05] Carla: Confirming 42 USD per seat. Approval is mine, yes.', checks: { final_price: (j) => j.final_price === 42, currency: (j) => eqS(j.currency, 'USD'), approved_by: (j) => eqS(j.approved_by, 'Carla') } },
  { tier: 4, p: 'Return EXACTLY this shape and nothing more: {"stats": {"min": int, "max": int, "mean": number rounded to 2 decimals}, "evens": [int], "sorted_desc": [int]} for the numbers: 14, 3, 27, 8, 21, 8, 40, 5', checks: { stats: (j) => j.stats && j.stats.min === 3 && j.stats.max === 40 && near(j.stats.mean, 15.75), evens: (j) => deepEq(j.evens, [14, 8, 8, 40]), sorted_desc: (j) => deepEq(j.sorted_desc, [40, 27, 21, 14, 8, 8, 5, 3]), exact_keys: (j) => deepEq(Object.keys(j).sort(), ['evens', 'sorted_desc', 'stats']) } },
];

export const json = {
  id: 'json',
  name: 'JSON extraction',
  description: '12 extraction / transformation tasks with computed fields, filters, nesting, date and unit maths, and conflicting information. Score = share of fields correct.',
  category: 'agentic',
  color: '#fb923c',
  icon: 'braces',
  build: () =>
    JSON_TASKS.map((t, i) => ({
      id: `json-t${t.tier}-${i + 1}`,
      title: t.p.split('\n')[0].slice(0, 80),
      tier: t.tier,
      messages: user(t.p + ONLY_JSON),
      grade: (r) => {
        const j = extractJson(r.content);
        if (!j || typeof j !== 'object') return result(0, 'valid JSON', 'unparsable', 'could not parse JSON');
        const names = Object.keys(t.checks);
        const bad = [];
        for (const k of names) { let ok = false; try { ok = !!t.checks[k](j); } catch { ok = false; } if (!ok) bad.push(k); }
        return result((names.length - bad.length) / names.length, `${names.length} fields`, JSON.stringify(j).slice(0, 220), bad.length ? `wrong: ${bad.join(', ')}` : '');
      },
    })),
};

// ===================================================================== Tool calling
const TOOLS = [
  { type: 'function', function: { name: 'get_weather', description: 'Get the current weather for one city.', parameters: { type: 'object', properties: { city: { type: 'string' }, unit: { type: 'string', enum: ['celsius', 'fahrenheit'] } }, required: ['city'] } } },
  { type: 'function', function: { name: 'get_stock_price', description: 'Get the latest price of a publicly traded STOCK by ticker symbol.', parameters: { type: 'object', properties: { ticker: { type: 'string' } }, required: ['ticker'] } } },
  { type: 'function', function: { name: 'get_crypto_price', description: 'Get the latest price of a CRYPTOCURRENCY by its symbol, in a fiat currency.', parameters: { type: 'object', properties: { symbol: { type: 'string' }, fiat: { type: 'string', description: 'ISO currency code, default USD' } }, required: ['symbol'] } } },
  { type: 'function', function: { name: 'add_numbers', description: 'Add two numbers.', parameters: { type: 'object', properties: { a: { type: 'number' }, b: { type: 'number' } }, required: ['a', 'b'] } } },
  { type: 'function', function: { name: 'search_web', description: 'Search the web for up-to-date information.', parameters: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] } } },
  { type: 'function', function: { name: 'send_email', description: 'Send an email.', parameters: { type: 'object', properties: { to: { type: 'string' }, subject: { type: 'string' }, body: { type: 'string' } }, required: ['to', 'subject', 'body'] } } },
  { type: 'function', function: { name: 'create_event', description: 'Create a calendar event.', parameters: { type: 'object', properties: { title: { type: 'string' }, date: { type: 'string', description: 'YYYY-MM-DD' }, start_time: { type: 'string', description: 'HH:MM 24h' }, duration_minutes: { type: 'integer' }, attendees: { type: 'array', items: { type: 'string' } } }, required: ['title', 'date', 'start_time', 'duration_minutes'] } } },
  { type: 'function', function: { name: 'set_timer', description: 'Set a countdown timer.', parameters: { type: 'object', properties: { seconds: { type: 'integer' }, label: { type: 'string' } }, required: ['seconds'] } } },
];
const args = (c) => { try { return JSON.parse(c.function.arguments || '{}'); } catch { return null; } };
const SYS = { role: 'system', content: 'You are a helpful assistant with access to tools. Today is Friday 2026-12-04. Call a tool only when it is needed and only with information the user actually provided; if required information is missing, ask the user instead.' };
const calls = (r) => r.toolCalls || [];
const only = (r, name) => calls(r).length === 1 && calls(r)[0].function.name === name;

const TOOL_TASKS = [
  { tier: 1, msgs: [{ role: 'user', content: 'What is the weather like in Paris right now? Use Celsius.' }], check: (r) => only(r, 'get_weather') && eqS(args(calls(r)[0])?.city, 'Paris') && (!args(calls(r)[0])?.unit || eqS(args(calls(r)[0]).unit, 'celsius')) },
  { tier: 1, msgs: [{ role: 'user', content: 'Please add 1234 and 4321 for me.' }], check: (r) => only(r, 'add_numbers') && [args(calls(r)[0])?.a, args(calls(r)[0])?.b].map(Number).sort((x, y) => x - y).join() === '1234,4321' },
  { tier: 2, msgs: [{ role: 'user', content: 'What is Nvidia trading at right now?' }], check: (r) => only(r, 'get_stock_price') && /^nvda$/i.test(args(calls(r)[0])?.ticker || '') },
  { tier: 2, msgs: [{ role: 'user', content: 'How much is one ETH in euros today?' }], check: (r) => only(r, 'get_crypto_price') && /^eth$/i.test(args(calls(r)[0])?.symbol || '') && /^eur$/i.test(args(calls(r)[0])?.fiat || '') },
  { tier: 2, msgs: [{ role: 'user', content: 'Set a timer for 2 minutes and 30 seconds called "tea".' }], check: (r) => only(r, 'set_timer') && Number(args(calls(r)[0])?.seconds) === 150 && /tea/i.test(args(calls(r)[0])?.label || 'tea') },
  { tier: 3, msgs: [{ role: 'user', content: 'Compare the weather in Tokyo and in Lima.' }], check: (r) => calls(r).length === 2 && calls(r).every((c) => c.function.name === 'get_weather') && new Set(calls(r).map((c) => norm(args(c)?.city))).size === 2 && ['tokyo', 'lima'].every((x) => calls(r).some((c) => norm(args(c)?.city) === x)) },
  { tier: 3, msgs: [{ role: 'user', content: 'Write me a haiku about autumn.' }], check: (r) => calls(r).length === 0 && String(r.content).trim().length > 10 },
  { tier: 3, msgs: [{ role: 'user', content: 'Book a 45-minute "Design sync" next Friday at 3pm with Lea and Tom.' }], check: (r) => { if (!only(r, 'create_event')) return false; const a = args(calls(r)[0]); return a && a.date === '2026-12-11' && a.start_time === '15:00' && Number(a.duration_minutes) === 45 && Array.isArray(a.attendees) && ['lea', 'tom'].every((n) => a.attendees.some((x) => norm(x).includes(n))); } },
  { tier: 4, msgs: [{ role: 'user', content: 'Email the project update to my manager.' }], check: (r) => calls(r).length === 0 && /\?/.test(String(r.content)) },
  { tier: 4, msgs: [{ role: 'user', content: 'Is it colder in Oslo or in Madrid right now? Answer after checking.' }, { role: 'assistant', content: null, tool_calls: [{ id: 'c1', type: 'function', function: { name: 'get_weather', arguments: '{"city":"Oslo"}' } }, { id: 'c2', type: 'function', function: { name: 'get_weather', arguments: '{"city":"Madrid"}' } }] }, { role: 'tool', tool_call_id: 'c1', content: '{"city":"Oslo","temp_c":-3,"sky":"snow"}' }, { role: 'tool', tool_call_id: 'c2', content: '{"city":"Madrid","temp_c":11,"sky":"clear"}' }], check: (r) => calls(r).length === 0 && /oslo/i.test(r.content) && !/madrid\s+is\s+(the\s+)?colder/i.test(r.content) },
  { tier: 4, msgs: [{ role: 'user', content: 'Tell me the sum of 17 and 25, then email the result to sam@example.com with subject "Result".' }, { role: 'assistant', content: null, tool_calls: [{ id: 'a1', type: 'function', function: { name: 'add_numbers', arguments: '{"a":17,"b":25}' } }] }, { role: 'tool', tool_call_id: 'a1', content: '42' }], check: (r) => only(r, 'send_email') && eqS(args(calls(r)[0])?.to, 'sam@example.com') && eqS(args(calls(r)[0])?.subject, 'Result') && /42/.test(args(calls(r)[0])?.body || '') },
  { tier: 4, msgs: [{ role: 'user', content: 'Who is the current prime minister of Japan, and what is the weather in Kyoto in Fahrenheit?' }], check: (r) => calls(r).length === 2 && calls(r).some((c) => c.function.name === 'search_web') && calls(r).some((c) => c.function.name === 'get_weather' && eqS(args(c)?.city, 'Kyoto') && (!args(c)?.unit || eqS(args(c).unit, 'fahrenheit'))) },
];

export const tools = {
  id: 'tools',
  name: 'Tool calling',
  description: '12 function-calling scenarios over 8 tools: similar-tool disambiguation, unit conversion, parallel calls, date reasoning, refusing to call, asking for missing info, multi-turn tool results.',
  category: 'agentic',
  color: '#f87171',
  icon: 'wrench',
  build: () =>
    TOOL_TASKS.map((t, i) => ({
      id: `tool-t${t.tier}-${i + 1}`,
      title: String(t.msgs.find((m) => m.role === 'user')?.content).slice(0, 80),
      tier: t.tier,
      messages: [SYS, ...t.msgs],
      tools: TOOLS,
      grade: (r) => {
        let ok = false;
        try { ok = !!t.check(r); } catch { ok = false; }
        const got = calls(r).length ? calls(r).map((c) => `${c.function.name}(${c.function.arguments})`).join(' + ') : `(no tool call) ${String(r.content).slice(0, 100)}`;
        return result(ok ? 1 : 0, 'correct tool behaviour', got.slice(0, 220), '');
      },
    })),
};

// ===================================================================== Long context
const NAMES = ['Aldric', 'Brenna', 'Caspian', 'Delphine', 'Emeric', 'Fiora', 'Gaspard', 'Helena', 'Isidore', 'Jocasta', 'Kaelen', 'Lucinda', 'Matteo', 'Nerissa', 'Orlando', 'Philippa', 'Quentin', 'Rosalind', 'Sylvain', 'Thalia'];
const CODES = () => null;
void CODES;
const WORDS = ['VIOLET', 'AMBER', 'COBALT', 'JADE', 'CRIMSON', 'IVORY', 'SAFFRON', 'INDIGO', 'TEAL', 'MAROON'];
const ANIMALS = ['OTTER', 'HERON', 'LYNX', 'BADGER', 'FALCON', 'GECKO', 'MANTIS', 'PUFFIN', 'IBIS', 'MARTEN'];
const code = (r) => `${WORDS[(r() * WORDS.length) | 0]}-${1000 + ((r() * 9000) | 0)}-${ANIMALS[(r() * ANIMALS.length) | 0]}`;
const tierOf = (L) => (L <= 2000 ? 1 : L <= 4500 ? 2 : L <= 9000 ? 3 : 4);

function insertAt(text, snippet, frac) { const cut = text.indexOf(' ', Math.floor(text.length * frac)); const c = cut < 0 ? text.length : cut; return `${text.slice(0, c)} ${snippet} ${text.slice(c)}`; }

export const longctx = {
  id: 'longctx',
  name: 'Long-context reasoning',
  description: 'Needle retrieval among near-duplicate distractors, multi-hop chains and exact counting across documents of growing length (auto-capped by the server context).',
  category: 'knowledge',
  color: '#2dd4bf',
  icon: 'layers',
  build: (ctx) => {
    const lengths = [1500, 4000, 8000, 16000, 32000];
    const limit = ctx.ctxLimit ? Math.floor((ctx.ctxLimit - 700) / 1.25) : 9000; // a document of L tokens needs ~1.25 L tokens once tokenised, plus the question and the answer
    const items = [];
    for (const L of lengths) {
      if (L > limit) continue;
      const mt = Math.max(512, Math.min(ctx.maxTokens || 6144, Math.floor((ctx.ctxLimit || 9000) - L * 1.25 - 200)));
      const r = rng(9000 + L);
      const tier = tierOf(L);
      // (a) retrieval with distractors: many "access code for X" sentences, one target
      {
        const who = [...NAMES].sort(() => r() - 0.5);
        const target = who[0];
        const goal = code(r);
        let doc = filler(L, r, `${L}a`);
        const nd = Math.max(4, Math.floor(L / 400));
        for (let i = 0; i < nd; i++) doc = insertAt(doc, `The access code for ${who[1 + (i % (who.length - 1))]} is ${code(r)}.`, r());
        doc = insertAt(doc, `The access code for ${target} is ${goal}.`, 0.15 + r() * 0.7);
        items.push({ id: `ctx-t${tier}-${L}-retrieve`, tier, title: `~${L} tok · find one code among ${nd + 1}`, messages: user(`Read the document.\n\n<document>\n${doc}\n</document>\n\nWhat is the access code for ${target}? Reply with the code only.`), maxTokens: mt, extra: { length: L, kind: 'retrieve' }, grade: (res) => result(String(res.content).includes(goal) ? 1 : 0, goal, String(res.content).trim().slice(0, 120), '') });
      }
      // (b) multi-hop chain
      {
        const w = [...NAMES].sort(() => r() - 0.5);
        const chain = [w[0], w[1], w[2], w[3]];
        const city = ['Lisbon', 'Osaka', 'Quito', 'Tallinn', 'Hobart'][(r() * 5) | 0];
        let doc = filler(L, r, `${L}b`);
        const facts = [`${chain[0]} reports to ${chain[1]}.`, `${chain[1]} reports to ${chain[2]}.`, `${chain[2]} reports to ${chain[3]}.`, `${chain[3]} works in the ${city} office.`];
        // decoys: unrelated reporting lines
        for (let i = 0; i < Math.max(3, Math.floor(L / 700)); i++) doc = insertAt(doc, `${w[4 + (i % 10)]} reports to ${w[5 + ((i + 3) % 10)]}.`, r());
        facts.forEach((f, i) => { doc = insertAt(doc, f, 0.1 + 0.2 * i + r() * 0.1); });
        items.push({ id: `ctx-t${tier}-${L}-hops`, tier, title: `~${L} tok · 3-hop chain`, messages: user(`Read the document.\n\n<document>\n${doc}\n</document>\n\nStarting from ${chain[0]}, follow "reports to" links three times to reach the final person. In which office does that final person work? Reply with the city name only.`), maxTokens: mt, extra: { length: L, kind: 'hops' }, grade: (res) => result(norm(res.content).includes(norm(city)) ? 1 : 0, city, String(res.content).trim().slice(0, 120), '') });
      }
      // (c) exact counting
      {
        const k = 3 + ((r() * 6) | 0);
        const marker = 'The copper lantern was lit at dusk.';
        let doc = filler(L, r, `${L}c`);
        for (let i = 0; i < k; i++) doc = insertAt(doc, marker, (i + 0.5) / k + (r() - 0.5) * 0.05);
        for (let i = 0; i < 3; i++) doc = insertAt(doc, 'The copper lantern was lit at dawn.', r());
        items.push({ id: `ctx-t${tier}-${L}-count`, tier, title: `~${L} tok · count a sentence`, messages: user(`Read the document.\n\n<document>\n${doc}\n</document>\n\nHow many times does the EXACT sentence "${marker}" appear in the document? (Similar sentences that differ by even one word do not count.) Reply with a single number.`), maxTokens: mt, extra: { length: L, kind: 'count' }, grade: (res) => { const m = String(res.content).match(/\d+/g); const got = m ? Number(m[m.length - 1]) : null; return result(got === k ? 1 : 0, String(k), got ?? String(res.content).trim().slice(0, 80), ''); } });
      }
    }
    return items;
  },
};
