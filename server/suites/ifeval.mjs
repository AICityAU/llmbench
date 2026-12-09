import { user, wordCount, result, rng } from './util.mjs';

// Compositional instruction-following: each prompt stacks 2–5 independently verifiable constraints
// (tier = constraints − 1). Score = fraction of constraints satisfied; "passed" = all of them.
const ri = (r, a, b) => a + Math.floor(r() * (b - a + 1));
const pick = (r, a) => a[Math.floor(r() * a.length)];
const paras = (c) => String(c).trim().split(/\n\s*\n/).filter((p) => p.trim());
const sents = (c) => String(c).replace(/\n+/g, ' ').split(/(?<=[.!?])\s+/).filter((x) => /\w/.test(x));
const count = (c, re) => (String(c).match(re) || []).length;
const esc = (w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Each primitive: {group, conflicts[], make(r) -> {text, check(c) -> [ok, detail]}}
const P = {
  len_min: { group: 'len', make: (r) => { const n = pick(r, [120, 150, 180]); return { text: `The response must contain at least ${n} words.`, check: (c) => [wordCount(c) >= n, `${wordCount(c)} words`] }; } },
  len_max: { group: 'len', conflicts: ['sections'], make: (r) => { const n = pick(r, [60, 80, 100]); return { text: `The response must contain fewer than ${n} words.`, check: (c) => [wordCount(c) < n && wordCount(c) > 10, `${wordCount(c)} words`] }; } },
  paragraphs: { group: 'struct', make: (r) => { const n = ri(r, 2, 4); return { text: `Write exactly ${n} paragraphs, separated from each other by a blank line (no headings, no bullet points).`, check: (c) => [paras(c).length === n, `${paras(c).length} paragraphs`] }; } },
  bullets: { group: 'struct', conflicts: ['sent_len'], make: (r) => { const n = ri(r, 3, 6); return { text: `Present the answer as exactly ${n} markdown bullet points, each starting with "- ", and write nothing else (no intro, no outro).`, check: (c) => { const lines = String(c).trim().split('\n').filter((l) => l.trim()); const b = lines.filter((l) => /^\s*- /.test(l)).length; return [b === n && lines.length === n, `${b} bullets / ${lines.length} lines`]; } }; } },
  sections: { group: 'struct', conflicts: ['sent_len', 'len_max'], make: (r) => { const n = ri(r, 2, 4); return { text: `Divide the response into exactly ${n} sections. Start each section with the marker "SECTION X" on its own line, where X is the section number (1 to ${n}).`, check: (c) => { const m = [...String(c).matchAll(/^\s*SECTION (\d+)\s*$/gm)].map((x) => Number(x[1])); return [m.length === n && m.every((v, i) => v === i + 1), `markers: ${m.join(',') || 'none'}`]; } }; } },
  sentences: { group: 'struct', conflicts: ['sent_len'], make: (r) => { const n = ri(r, 4, 7); return { text: `Write exactly ${n} sentences in total (one single paragraph).`, check: (c) => [sents(c).length === n && paras(c).length === 1, `${sents(c).length} sentences / ${paras(c).length} paragraphs`] }; } },
  keyword: { group: 'kw', make: (r) => { const w = pick(r, ['energy', 'bridge', 'quiet', 'signal', 'harvest']); const k = ri(r, 2, 4); return { text: `Use the word "${w}" at least ${k} times.`, check: (c) => { const n = count(c, new RegExp(`\\b${w}\\b`, 'gi')); return [n >= k, `"${w}" x${n}`]; } }; } },
  forbid: { group: 'forbid', make: (r) => { const ws = [...new Set([pick(r, ['very', 'really', 'good']), pick(r, ['important', 'thing', 'many'])])]; return { text: `Never use the words ${ws.map((w) => `"${w}"`).join(' or ')} (in any capitalization).`, check: (c) => { const bad = ws.filter((w) => new RegExp(`\\b${w}\\b`, 'i').test(c)); return [!bad.length, bad.length ? `used: ${bad.join(',')}` : '']; } }; } },
  lowercase: { group: 'case', conflicts: ['postscript', 'sections', 'title'], make: () => ({ text: 'Write everything in lowercase letters: no capital letters anywhere.', check: (c) => [c === c.toLowerCase() && /[a-z]{4}/.test(c), 'has uppercase'] }) },
  uppercase: { group: 'case', conflicts: ['postscript'], make: () => ({ text: 'WRITE EVERYTHING IN CAPITAL LETTERS: no lowercase letters anywhere.', check: (c) => [c === c.toUpperCase() && /[A-Z]{4}/.test(c), 'has lowercase'] }) },
  no_commas: { group: 'commas', make: () => ({ text: 'Do not use any commas.', check: (c) => [!c.includes(','), 'contains a comma'] }) },
  title: { group: 'start', conflicts: ['paragraphs', 'sentences'], make: () => ({ text: 'Begin the response with a title wrapped in double angular brackets, like <<title>>, on its own first line.', check: (c) => [/^\s*<<[^<>\n]+>>\s*\n/.test(c), 'first line is not <<title>>'] }) },
  start_word: { group: 'start', conflicts: ['sections', 'bullets'], make: (r) => { const w = pick(r, ['Imagine', 'Today', 'Consider', 'Perhaps']); return { text: `The very first word of the response must be "${w}".`, check: (c) => [new RegExp(`^\\W*${w}\\b`, 'i').test(c), 'wrong first word'] }; } },
  quote_wrap: { group: 'start', conflicts: ['title', 'bullets', 'sections'], make: () => ({ text: 'Wrap the ENTIRE response in double quotation marks (the first and last characters must be ").', check: (c) => { const t = c.trim(); return [t.startsWith('"') && t.endsWith('"') && t.length > 20, 'not wrapped in quotes']; } }) },
  ends_with: { group: 'end', conflicts: ['bullets'], make: (r) => { const p = pick(r, ['that is all for now.', 'and so the journey continues.', 'thank you for reading.']); return { text: `The last words of the response must be exactly: "${p}"`, check: (c) => [c.trim().toLowerCase().endsWith(p.toLowerCase()), 'wrong ending'] }; } },
  postscript: { group: 'end', conflicts: ['lowercase', 'uppercase', 'bullets', 'quote_wrap'], make: () => ({ text: 'End the response with a postscript that starts with "P.S." (it must be the last paragraph).', check: (c) => [/^\s*P\.S\./.test(paras(c).pop() || ''), 'no P.S. last paragraph'] }) },
  placeholders: { group: 'ph', make: (r) => { const n = ri(r, 2, 4); return { text: `Include at least ${n} placeholders in square brackets, such as [address] or [name].`, check: (c) => { const k = count(c, /\[[^\[\]\n]+\]/g); return [k >= n, `${k} placeholders`]; } }; } },
  highlights: { group: 'hl', conflicts: ['uppercase'], make: (r) => { const n = ri(r, 2, 4); return { text: `Highlight at least ${n} phrases using markdown italics like *this phrase* (single asterisks).`, check: (c) => { const k = count(c, /(?<![*\w])\*[^*\n]{2,}\*(?!\*)/g); return [k >= n, `${k} highlights`]; } }; } },
  letter: { group: 'letter', make: (r) => { const l = pick(r, ['z', 'q', 'x', 'k']); const n = ri(r, 3, 6); return { text: `The letter "${l}" must appear at least ${n} times.`, check: (c) => { const k = count(c, new RegExp(l, 'gi')); return [k >= n, `"${l}" x${k}`]; } }; } },
  sent_len: { group: 'sentlen', make: (r) => { const n = pick(r, [12, 15, 18]); return { text: `Every sentence must contain at most ${n} words.`, check: (c) => { const worst = Math.max(0, ...sents(c).map(wordCount)); return [worst <= n && sents(c).length >= 2, `longest sentence ${worst} words`]; } }; } },
};
const KEYS = Object.keys(P);
const TOPICS = ['the benefits of walking to work', 'how a lighthouse works', 'a small bakery opening in a new town', 'the history of the bicycle', 'why sleep matters for learning', 'a trip by train across a mountain range', 'how to start a vegetable garden', 'the invention of the printing press', 'why cities build parks', 'a day in the life of a harbour pilot'];

function compose(r, n) {
  for (let attempt = 0; attempt < 500; attempt++) {
    const chosen = [];
    const groups = new Set();
    const order = [...KEYS].sort(() => r() - 0.5);
    for (const k of order) {
      const p = P[k];
      if (groups.has(p.group)) continue;
      if (chosen.some((c) => (P[c].conflicts || []).includes(k) || (p.conflicts || []).includes(c))) continue;
      chosen.push(k); groups.add(p.group);
      if (chosen.length === n) return chosen;
    }
  }
  throw new Error('cannot compose constraints');
}

let CACHE = null;
function build() {
  if (CACHE) return CACHE;
  const r = rng(424242);
  const out = [];
  const plan = [[1, 6], [2, 8], [3, 8], [4, 8]];
  for (const [tier, cnt] of plan) {
    for (let i = 0; i < cnt; i++) {
      const keys = compose(r, tier + 1);
      const cons = keys.map((k) => ({ k, ...P[k].make(r) }));
      const topic = pick(r, TOPICS);
      const prompt = `Write a short piece about ${topic}. Follow ALL of these requirements:\n${cons.map((c, j) => `${j + 1}. ${c.text}`).join('\n')}`;
      out.push({ id: `if-t${tier}-${i + 1}`, tier, prompt, cons });
    }
  }
  CACHE = out;
  return out;
}

export const ifeval = {
  id: 'ifeval',
  name: 'Instruction following',
  description: '30 prompts stacking 2–5 programmatically verified constraints (length, structure, keywords, case, endings…). Score = share of constraints met.',
  category: 'language',
  color: '#fbbf24',
  icon: 'listchecks',
  build: () =>
    build().map((p) => ({
      id: p.id,
      title: p.cons.map((c) => c.k).join(' + '),
      tier: p.tier,
      messages: user(p.prompt),
      grade: (res) => {
        const text = String(res.content ?? '');
        const rs = p.cons.map((c) => { let ok = false; let d = ''; try { [ok, d] = c.check(text); } catch { ok = false; } return { k: c.k, ok, d }; });
        const met = rs.filter((x) => x.ok).length;
        return result(met / rs.length, `${rs.length}/${rs.length} constraints`, `${met}/${rs.length}`, rs.filter((x) => !x.ok).map((x) => `✗ ${x.k}${x.d ? ` (${x.d})` : ''}`).join(' · '));
      },
    })),
};
