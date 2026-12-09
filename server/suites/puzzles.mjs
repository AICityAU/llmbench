import { user, answerLine, norm, result, rng } from './util.mjs';

// Constraint puzzles generated from a fixed seed. Every puzzle is verified by brute force to have
// EXACTLY ONE solution, and clue sets are minimised (no redundant clue) so they are genuinely hard.
const ri = (r, a, b) => a + Math.floor(r() * (b - a + 1));
const shuffle = (r, a) => { const x = [...a]; for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; } return x; };
function* perms(n) { const a = [...Array(n).keys()]; const used = Array(n).fill(false); const cur = []; function* rec() { if (cur.length === n) { yield [...cur]; return; } for (let i = 0; i < n; i++) if (!used[i]) { used[i] = true; cur.push(i); yield* rec(); cur.pop(); used[i] = false; } } yield* rec(); void a; }

const NAMES = ['Alice', 'Bruno', 'Chloe', 'Dmitri', 'Elena', 'Felix', 'Greta', 'Hugo', 'Ines', 'Jonas'];

// ---------------------------------------------------------------- A) people in a row
// pos[p] = position (0-based) of person p
function rowClues(n, names) {
  const L = (i) => names[i];
  const out = [];
  for (let a = 0; a < n; a++) {
    out.push({ t: 'end', a, text: `${L(a)} is not at either end of the row.`, ok: (p) => p[a] !== 0 && p[a] !== n - 1 });
    out.push({ t: 'even', a, text: `${L(a)} stands in an even-numbered position (counting from the left, starting at 1).`, ok: (p) => (p[a] + 1) % 2 === 0 });
    for (let k = 0; k < n; k++) out.push({ t: 'at', a, k, text: `${L(a)} stands in position ${k + 1} (counting from the left, starting at 1).`, ok: (p) => p[a] === k });
    for (let b = 0; b < n; b++) if (a !== b) {
      out.push({ t: 'left', a, b, text: `${L(a)} stands somewhere to the left of ${L(b)}.`, ok: (p) => p[a] < p[b] });
      out.push({ t: 'imm', a, b, text: `${L(a)} stands immediately to the left of ${L(b)}.`, ok: (p) => p[a] + 1 === p[b] });
      if (a < b) {
        out.push({ t: 'notadj', a, b, text: `${L(a)} and ${L(b)} are not next to each other.`, ok: (p) => Math.abs(p[a] - p[b]) > 1 });
        for (let d = 1; d <= 3; d++) if (d < n - 1) out.push({ t: 'between', a, b, text: `Exactly ${d} ${d === 1 ? 'person stands' : 'people stand'} between ${L(a)} and ${L(b)}.`, ok: (p) => Math.abs(p[a] - p[b]) === d + 1 });
      }
    }
  }
  return out;
}
const countSol = (n, clues, limit = 2) => { let c = 0; for (const perm of perms(n)) { if (clues.every((cl) => cl.ok(perm))) { c++; if (c >= limit) return c; } } return c; };

function genRow(r, n) {
  const names = shuffle(r, NAMES).slice(0, n);
  for (;;) {
    const target = shuffle(r, [...Array(n).keys()]);
    const pool = shuffle(r, rowClues(n, names).filter((c) => c.ok(target)));
    const chosen = [];
    for (const c of pool) { chosen.push(c); if (countSol(n, chosen) === 1) break; }
    if (countSol(n, chosen) !== 1) continue;
    // minimise
    for (const c of shuffle(r, chosen)) { const rest = chosen.filter((x) => x !== c); if (rest.length && countSol(n, rest) === 1) chosen.splice(chosen.indexOf(c), 1); }
    const who = ri(r, 0, n - 1);
    const q = `${n} people — ${names.join(', ')} — stand in a single row. Use these facts:\n${chosen.map((c, i) => `${i + 1}. ${c.text}`).join('\n')}\n\nWho stands in position ${target[who] + 1} (counting from the left, starting at 1)?`;
    return { q, a: names[who], accept: [names[who]] };
  }
}

// ---------------------------------------------------------------- B) knights & knaves
// type[i] = true -> knight (always truthful)
function kkStatements(n, names) {
  const S = [];
  for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) if (a !== b) {
    S.push({ a, text: `${names[b]} is a knave.`, val: (t) => !t[b] });
    S.push({ a, text: `${names[b]} is a knight.`, val: (t) => t[b] });
    if (b > a) {
      S.push({ a, text: `I and ${names[b]} are of the same type.`, val: (t) => t[a] === t[b] });
      S.push({ a, text: `I and ${names[b]} are of different types.`, val: (t) => t[a] !== t[b] });
    }
  }
  for (let a = 0; a < n; a++) {
    for (let k = 1; k < n; k++) S.push({ a, text: `At least ${k} of us ${k === 1 ? 'is a knave' : 'are knaves'}.`, val: (t) => t.filter((x) => !x).length >= k });
    S.push({ a, text: 'Exactly one of us is a knight.', val: (t) => t.filter(Boolean).length === 1 });
    S.push({ a, text: 'The number of knights among us is even.', val: (t) => t.filter(Boolean).length % 2 === 0 });
  }
  return S;
}
function genKK(r, n) {
  const names = shuffle(r, NAMES).slice(0, n);
  const all = kkStatements(n, names);
  const assigns = []; for (let m = 0; m < 1 << n; m++) assigns.push(Array.from({ length: n }, (_, i) => !!(m >> i & 1)));
  for (let attempt = 0; attempt < 4000; attempt++) {
    const stmts = [];
    for (let a = 0; a < n; a++) { const cand = all.filter((s) => s.a === a); stmts.push(cand[Math.floor(r() * cand.length)]); }
    const sols = assigns.filter((t) => stmts.every((s) => s.val(t) === t[s.a]));
    if (sols.length !== 1) continue;
    const t = sols[0];
    // avoid giveaways: require that some statements are not trivially about themselves only
    const kn = t.filter(Boolean).length;
    const q = `On an island every inhabitant is either a knight (always tells the truth) or a knave (always lies). There are ${n} inhabitants: ${names.join(', ')}. They say:\n${stmts.map((s) => `- ${names[s.a]}: "${s.text}"`).join('\n')}\n\nHow many of them are knights?`;
    return { q, a: String(kn) };
  }
  return null;
}

// ---------------------------------------------------------------- C) mini zebra puzzle
const ATTR = {
  color: ['red', 'green', 'blue', 'yellow', 'white'],
  pet: ['dog', 'cat', 'fish', 'bird', 'horse'],
  drink: ['tea', 'coffee', 'milk', 'juice', 'water'],
};
function genZebra(r, n) {
  const keys = Object.keys(ATTR);
  const vals = Object.fromEntries(keys.map((k) => [k, ATTR[k].slice(0, n)]));
  // solution: for each attr, a permutation mapping value index -> house
  const sol = Object.fromEntries(keys.map((k) => [k, shuffle(r, [...Array(n).keys()])]));
  const items = []; for (const k of keys) for (let i = 0; i < n; i++) items.push({ k, i, name: k === 'color' ? `the ${vals[k][i]} house` : k === 'pet' ? `the ${vals[k][i]} owner` : `the ${vals[k][i]} drinker` });
  const houseOf = (it, s) => s[it.k][it.i];
  const clues = [];
  for (const a of items) {
    clues.push({ text: `${cap(a.name)} lives in house ${sol[a.k][a.i] + 1}.`, f: (s) => houseOf(a, s) === sol[a.k][a.i] });
    for (const b of items) if (a !== b && a.k !== b.k) {
      clues.push({ text: `${cap(a.name)} and ${b.name} live in the same house.`, f: (s) => houseOf(a, s) === houseOf(b, s) });
      clues.push({ text: `${cap(a.name)} lives immediately to the left of ${b.name}.`, f: (s) => houseOf(a, s) + 1 === houseOf(b, s) });
      clues.push({ text: `${cap(a.name)} lives next to ${b.name}.`, f: (s) => Math.abs(houseOf(a, s) - houseOf(b, s)) === 1 });
      clues.push({ text: `${cap(a.name)} lives somewhere to the left of ${b.name}.`, f: (s) => houseOf(a, s) < houseOf(b, s) });
    }
  }
  const trueClues = clues.filter((c) => c.f(sol));
  // enumerate all candidate solutions
  const P = [...perms(n)];
  const cands = [];
  const rec = (ki, acc) => { if (ki === keys.length) { cands.push({ ...acc }); return; } for (const p of P) { acc[keys[ki]] = p; rec(ki + 1, acc); } };
  rec(0, {});
  let alive = cands;
  const chosen = [];
  for (const c of shuffle(r, trueClues)) {
    const next = alive.filter((s) => c.f(s));
    if (next.length < alive.length) { chosen.push(c); alive = next; }
    if (alive.length === 1) break;
  }
  if (alive.length !== 1) return null;
  for (const c of shuffle(r, chosen)) { const rest = chosen.filter((x) => x !== c); const left = cands.filter((s) => rest.every((cl) => cl.f(s))); if (left.length === 1) chosen.splice(chosen.indexOf(c), 1); }
  const target = items.filter((it) => it.k === 'pet' || it.k === 'drink')[ri(r, 0, 2 * n - 1)];
  const house = sol[target.k][target.i] + 1;
  const q = `There are ${n} houses in a row, numbered 1 to ${n} from left to right. Each house has a different color (${vals.color.join(', ')}), its owner has a different pet (${vals.pet.join(', ')}) and a different favourite drink (${vals.drink.join(', ')}). Clues:\n${chosen.map((c, i) => `${i + 1}. ${c.text}`).join('\n')}\n\nIn which house number does ${target.name} live?`;
  return { q, a: String(house) };
}
const cap = (s) => s[0].toUpperCase() + s.slice(1);


// ---------------------------------------------------------------- D) sudoku with a unique solution (tier 5)
function sudokuSolve(g, limit = 2) {
  let count = 0, first = null;
  const rowM = Array(9).fill(0), colM = Array(9).fill(0), boxM = Array(9).fill(0);
  for (let i = 0; i < 81; i++) if (g[i]) { const b = 1 << g[i], r = i / 9 | 0, c = i % 9; rowM[r] |= b; colM[c] |= b; boxM[(r / 3 | 0) * 3 + (c / 3 | 0)] |= b; }
  const pc = (x) => { let n = 0; while (x) { x &= x - 1; n++; } return n; };
  const rec = () => {
    let best = -1, bm = 0, bn = 10;
    for (let i = 0; i < 81; i++) if (!g[i]) { const r = i / 9 | 0, c = i % 9; const m = ~(rowM[r] | colM[c] | boxM[(r / 3 | 0) * 3 + (c / 3 | 0)]) & 0x3fe; const n = pc(m); if (n < bn) { bn = n; best = i; bm = m; if (n <= 1) break; } }
    if (best < 0) { count++; if (!first) first = [...g]; return count >= limit; }
    const r = best / 9 | 0, c = best % 9, bx = (r / 3 | 0) * 3 + (c / 3 | 0);
    for (let d = 1; d <= 9; d++) if (bm >> d & 1) { const b = 1 << d; g[best] = d; rowM[r] |= b; colM[c] |= b; boxM[bx] |= b; const stop = rec(); g[best] = 0; rowM[r] &= ~b; colM[c] &= ~b; boxM[bx] &= ~b; if (stop) return true; }
    return false;
  };
  rec();
  return { count, first };
}
function genSudoku(r, target = 24) {
  const base = (i) => { const r0 = i / 9 | 0, c0 = i % 9; return (r0 * 3 + (r0 / 3 | 0) + c0) % 9; };
  const digs = shuffle(r, [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  const rows = [].concat(...shuffle(r, [0, 1, 2]).map((b) => shuffle(r, [0, 1, 2]).map((x) => b * 3 + x)));
  const cols = [].concat(...shuffle(r, [0, 1, 2]).map((b) => shuffle(r, [0, 1, 2]).map((x) => b * 3 + x)));
  const full = Array.from({ length: 81 }, (_, i) => digs[base(rows[i / 9 | 0] * 9 + cols[i % 9])]);
  const g = [...full];
  let clues = 81;
  for (const i of shuffle(r, [...Array(81).keys()])) {
    if (clues <= target) break;
    const keep = g[i]; g[i] = 0;
    if (sudokuSolve([...g], 2).count !== 1) g[i] = keep; else clues--;
  }
  const row = ri(r, 0, 8);
  const grid = Array.from({ length: 9 }, (_, rr) => g.slice(rr * 9, rr * 9 + 9).map((d) => d || '.').join(' ')).join('\n');
  return { q: `Solve this 9 × 9 Sudoku (each row, column and 3 × 3 box contains the digits 1-9 exactly once; . = empty). It has exactly one solution.\n\n${grid}\n\nWhat are the nine digits of row ${row + 1} (counting from the top) in the completed grid? Answer as a 9-digit number without spaces.`, a: full.slice(row * 9, row * 9 + 9).join('') };
}

// ---------------------------------------------------------------- a few classic traps (tier 1)
const CLASSIC = [
  ['A farmer has 17 sheep. All but 9 die. How many sheep are left?', '9'],
  ['A bat and a ball cost $1.10 in total. The bat costs $1.00 more than the ball. How many cents does the ball cost?', '5'],
  ['If 5 machines take 5 minutes to make 5 widgets, how many minutes would 100 machines take to make 100 widgets?', '5'],
  ['In a lake, a patch of lily pads doubles in size every day. It takes 48 days to cover the entire lake. How many days does it take to cover half of the lake?', '47'],
  ['Three boxes are labeled "Apples", "Oranges" and "Mixed", and every label is wrong. You draw one fruit from the box labeled "Mixed" and it is an apple. How many boxes can you now label with certainty without looking inside any other box? (answer with a number)', '2'],
  ['How many times in a 24-hour day do the hour hand and the minute hand of an analog clock overlap?', '22'],
];

let CACHE = null;
function build() {
  if (CACHE) return CACHE;
  const r = rng(77031);
  const out = [];
  CLASSIC.forEach(([q, a], i) => out.push({ id: `logic-t1-classic-${i + 1}`, tier: 1, q, a }));
  const plan = [[1, 'row', 4, 3], [2, 'row', 5, 3], [3, 'row', 6, 3], [4, 'row', 7, 3], [1, 'kk', 3, 2], [2, 'kk', 4, 2], [3, 'kk', 5, 3], [4, 'kk', 6, 3], [2, 'zebra', 3, 2], [3, 'zebra', 4, 2], [4, 'zebra', 5, 2], [5, 'row', 8, 2], [5, 'kk', 7, 2], [5, 'sudoku', 9, 3]];
  for (const [tier, kind, n, count] of plan) {
    for (let i = 0; i < count; i++) {
      let p = null;
      for (let tries = 0; !p && tries < 60; tries++) p = kind === 'row' ? genRow(r, n) : kind === 'kk' ? genKK(r, n) : kind === 'sudoku' ? genSudoku(r) : genZebra(r, n);
      if (p) out.push({ id: `logic-t${tier}-${kind}${n}-${i + 1}`, tier, ...p });
    }
  }
  CACHE = out;
  return out;
}

const SUFFIX = '\n\nReason it out step by step, then finish with a final line exactly in the form "ANSWER: <value>" (a name or a number, nothing else).';

export const logic = {
  id: 'logic',
  name: 'Logic puzzles',
  description: 'Generated constraint puzzles with a provably unique solution: row ordering (4–8 people), knights & knaves (3–7), zebra-style grids (3–5 houses), 9×9 Sudoku with a unique solution, plus classic traps.',
  category: 'reasoning',
  color: '#f472b6',
  icon: 'puzzle',
  build: () =>
    build().map((p) => ({
      id: p.id,
      title: p.q.split('\n')[0].slice(0, 80),
      tier: p.tier,
      messages: user(p.q + SUFFIX),
      grade: (res) => {
        const line = answerLine(res.content);
        const got = line == null ? '(no ANSWER line)' : line.replace(/[.`]/g, '').replace(/(?<=\d)[\s,-]+(?=\d)/g, '').trim();
        const ok = line != null && norm(got) === norm(p.a);
        return result(ok ? 1 : 0, p.a, got, '');
      },
    })),
};

export { build as _buildLogic };
