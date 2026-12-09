export const user = (content) => [{ role: 'user', content }];

export const norm = (s) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[  ]/g, ' ')
    .trim();

/** Content of the last \boxed{...} (brace-balanced), or null. Many models (Qwen family) answer this way. */
export function lastBoxed(content) {
  const t = String(content ?? '');
  const i = t.lastIndexOf('\\boxed{');
  if (i < 0) return null;
  let depth = 0;
  for (let j = i + 6; j < t.length; j++) {
    if (t[j] === '{') depth++;
    else if (t[j] === '}' && --depth === 0) {
      return t.slice(i + 7, j).replace(/\\(?:text|textbf|mathrm)\{([^}]*)\}/g, '$1').replace(/\\[,;! ]/g, ' ').replace(/\*+/g, '').trim() || null;
    }
  }
  return null;
}

/**
 * Final answer: text after the last "ANSWER:" marker (same line, or the next line when the marker ends its line),
 * else the last \boxed{...}, else null.
 */
export function answerLine(content) {
  const t = String(content ?? '');
  const m = [...t.matchAll(/answer[ \t]*[:：][ \t]*\n?[ \t]*\**[ \t]*([^\n]+)/gi)];
  if (m.length) {
    const line = m[m.length - 1][1].replace(/\*+/g, '').trim();
    return lastBoxed(line) ?? line.replace(/^\$+|\$+$/g, '').trim();
  }
  return lastBoxed(t);
}

export function lastNumber(text) {
  const m = String(text ?? '').replace(/(\d),(\d{3})/g, '$1$2').match(/-?\d+(?:\.\d+)?/g);
  return m ? parseFloat(m[m.length - 1]) : null;
}
export function firstNumber(text) {
  const m = String(text ?? '').replace(/(\d),(\d{3})/g, '$1$2').match(/-?\d+(?:\.\d+)?/);
  return m ? parseFloat(m[0]) : null;
}

export function extractJson(text) {
  let t = String(text ?? '').trim();
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) t = fence[1].trim();
  try { return JSON.parse(t); } catch { /* try substring */ }
  const a = t.indexOf('{');
  const b = t.lastIndexOf('}');
  if (a >= 0 && b > a) {
    try { return JSON.parse(t.slice(a, b + 1)); } catch { /* fallthrough */ }
  }
  return null;
}

export const wordCount = (s) => (String(s).trim().match(/\S+/g) || []).length;

export const result = (score, expected, got, detail) => ({ score, expected: String(expected ?? ''), got: String(got ?? ''), detail: detail ?? '' });

// Deterministic PRNG (mulberry32) so haystacks are reproducible per run seed.
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SUBJECTS = ['The harbour authority', 'A small bakery', 'The regional council', 'An old lighthouse keeper', 'The university library', 'A travelling merchant', 'The village school', 'A research team', 'The railway company', 'A local museum', 'The mountain rescue unit', 'A family of farmers'];
const VERBS = ['announced', 'recorded', 'reviewed', 'postponed', 'celebrated', 'documented', 'restored', 'inspected', 'expanded', 'surveyed'];
const OBJECTS = ['the seasonal schedule', 'a new set of guidelines', 'the annual inventory', 'several old maps', 'the winter supplies', 'a collection of letters', 'the east wing', 'the weather records', 'a shipment of timber', 'the morning routine'];
const TAILS = ['after weeks of careful planning.', 'despite the heavy rain.', 'to the surprise of the neighbours.', 'before the end of the month.', 'with help from volunteers.', 'as reported in the local paper.', 'following a long discussion.', 'which many had waited for.'];

/** Filler prose of roughly `tokens` tokens (≈ 4.2 chars/token). */
export function filler(tokens, rand, nonce = '') {
  const chars = Math.floor(tokens * 4.2);
  const parts = [];
  let len = 0;
  let sentences = 0;
  while (len < chars) {
    const s = `${SUBJECTS[(rand() * SUBJECTS.length) | 0]} ${VERBS[(rand() * VERBS.length) | 0]} ${OBJECTS[(rand() * OBJECTS.length) | 0]} ${TAILS[(rand() * TAILS.length) | 0]}`;
    parts.push(s);
    len += s.length + 1;
    sentences++;
    if (sentences % 6 === 0) { parts.push('\n\n'); len += 2; }
  }
  return (nonce ? `[doc ${nonce}] ` : '') + parts.join(' ');
}
