import { user, answerLine, result, rng } from './util.mjs';

// All problems are generated from a FIXED seed with answers computed in code,
// so every model sees identical prompts and every expected answer is exact.
const ri = (r, a, b) => a + Math.floor(r() * (b - a + 1));
const pick = (r, arr) => arr[Math.floor(r() * arr.length)];
const gcd = (a, b) => (b === 0n ? a : gcd(b, a % b));
const modpow = (b, e, m) => { let r = 1n; b %= m; while (e > 0n) { if (e & 1n) r = (r * b) % m; b = (b * b) % m; e >>= 1n; } return r; };
const C = (n, k) => { if (k < 0 || k > n) return 0n; let r = 1n; for (let i = 1; i <= k; i++) r = (r * BigInt(n - k + i)) / BigInt(i); return r; };
const digitSum = (x) => String(x).split('').reduce((a, c) => a + Number(c), 0);

// ---------- tier 1: multi-step word problems
const T1 = [
  (r) => { for (;;) { const p = ri(r, 3, 12), n = ri(r, 4, 15), d = pick(r, [10, 20, 25, 30, 40, 50]); const tot = (p * n * (100 - d)) / 100; if (Number.isInteger(tot)) { const bill = Math.ceil((tot + 1) / 50) * 50; return { q: `A store sells notebooks at $${p} each. Sam buys ${n} of them and gets a ${d}% discount on the whole purchase, then pays with a $${bill} bill. How many dollars of change does Sam get?`, a: String(bill - tot) }; } } },
  (r) => { const s1 = pick(r, [12, 15, 20, 30]), s2 = pick(r, [10, 12, 15, 20, 30]); const d1 = ri(r, 6, 40), d2 = ri(r, 6, 40); return { q: `A cyclist rides ${d1} km at ${s1} km/h and then ${d2} km at ${s2} km/h. How many minutes does the whole ride take?`, a: String((d1 * 60) / s1 + (d2 * 60) / s2) }; },
  (r) => { for (;;) { const P = ri(r, 2, 20) * 100, a = pick(r, [10, 20, 25, 50]), b = pick(r, [10, 20, 25, 50]); const v = (P * (100 + a) * (100 - b)) / 10000; if (Number.isInteger(v)) return { q: `The price of a jacket, $${P}, is first increased by ${a}% and then the new price is decreased by ${b}%. What is the final price in dollars?`, a: String(v) }; } },
  (r) => { const k = ri(r, 2, 4), L = ri(r, 5, 15), y = ri(r, 2, 9); const S = k * L + L + 2 * y; return { q: `Mia is ${k} times as old as Leo. In ${y} years, the sum of their ages will be ${S}. How old is Mia now?`, a: String(k * L) }; },
  (r) => { const [a, b, t] = pick(r, [[6, 3, 2], [12, 4, 3], [20, 5, 4], [15, 10, 6], [30, 20, 12], [12, 6, 4], [10, 15, 6], [24, 8, 6]]); return { q: `Machine A alone fills a tank in ${a} hours and machine B alone fills it in ${b} hours. Working together, how many hours do they take to fill the tank?`, a: String(t) }; },
  (r) => { for (;;) { const n = ri(r, 4, 9), m = ri(r, 10, 40), x = ri(r, 5, 80); if ((n * m + x) % (n + 1) === 0) return { q: `The mean of ${n} numbers is ${m}. A new number is added and the mean of all ${n + 1} numbers becomes ${(n * m + x) / (n + 1)}. What number was added?`, a: String(x) }; } },
];

// ---------- tier 2
const T2 = [
  (r) => { const a = ri(r, 2, 12), b = BigInt(ri(r, 1000, 900000)), m = pick(r, [7, 11, 13, 17, 19, 23]); return { q: `What is the remainder when ${a}^${b} is divided by ${m}?`, a: String(modpow(BigInt(a), b, BigInt(m))) }; },
  (r) => { const ps = [2, 3, 5, 7]; for (;;) { const e = ps.map(() => ri(r, 0, 4)); const N = ps.reduce((acc, p, i) => acc * p ** e[i], 1); if (N > 5000 && N < 200000) return { q: `How many positive divisors does ${N} have?`, a: String(e.reduce((a, x) => a * (x + 1), 1)) }; } },
  (r) => { const a = pick(r, [3, 7, 13, 17, 19, 23]), n = ri(r, 50, 400); return { q: `What are the last two digits of ${a}^${n}? Answer with the two-digit number (e.g. 07).`, a: String(modpow(BigInt(a), BigInt(n), 100n)).padStart(2, '0'), pad: 2 }; },
  (r) => { const N = ri(r, 500, 2000); const [p, q, s] = pick(r, [[3, 5, 7], [2, 3, 5], [4, 6, 9], [3, 7, 11]]); let c = 0; for (let i = 1; i <= N; i++) if (i % p && i % q && i % s) c++; return { q: `How many integers from 1 to ${N} inclusive are divisible by none of ${p}, ${q} and ${s}?`, a: String(c) }; },
  (r) => { const N = ri(r, 100, 300), p = pick(r, [4, 6]), q = pick(r, [9, 10, 14, 15]); let s = 0; for (let i = 1; i <= N; i++) if (i % p === 0 || i % q === 0) s += i; return { q: `What is the sum of all positive integers up to ${N} that are divisible by ${p} or by ${q}?`, a: String(s) }; },
  (r) => { const a = ri(r, 201, 989), b = ri(r, 201, 989); return { q: `Compute ${a} × ${b}.`, a: String(a * b) }; },
  (r) => { const N = ri(r, 300, 5000), b = pick(r, [5, 6, 7, 9]); return { q: `Write ${N} in base ${b}. What is the sum of the digits of that base-${b} representation (as a decimal number)?`, a: String(N.toString(b).split('').reduce((s, c) => s + Number(c), 0)) }; },
  (r) => { const a = ri(r, 24, 98), b = ri(r, 24, 98); const g = gcd(BigInt(a), BigInt(b)); return { q: `Let g = gcd(${a}, ${b}) and l = lcm(${a}, ${b}). What is g + l?`, a: String(g + (BigInt(a) * BigInt(b)) / g) }; },
  (r) => { const n = ri(r, 200, 3000); let z = 0, p = 5; while (p <= n) { z += Math.floor(n / p); p *= 5; } return { q: `How many trailing zeros does ${n}! (n factorial) have in its decimal representation?`, a: String(z) }; },
  (r) => { const k = ri(r, 22, 32); return { q: `What is the sum of the decimal digits of 3^${k}?`, a: String(digitSum(3n ** BigInt(k))) }; },
];

// ---------- tier 3
function lattice(a, b, bad) { const dp = Array.from({ length: a + 1 }, () => Array(b + 1).fill(0n)); for (let i = 0; i <= a; i++) for (let j = 0; j <= b; j++) { if (i === bad[0] && j === bad[1]) continue; if (i === 0 && j === 0) { dp[0][0] = 1n; continue; } dp[i][j] = (i ? dp[i - 1][j] : 0n) + (j ? dp[i][j - 1] : 0n); } return dp[a][b]; }
function bounded(nv, n, m) { let c = 0n; const rec = (i, left) => { if (i === nv - 1) { if (left >= 0 && left <= m) c++; return; } for (let x = 0; x <= Math.min(m, left); x++) rec(i + 1, left - x); }; rec(0, n); return c; }
function change(N, coins) { const dp = Array(N + 1).fill(0n); dp[0] = 1n; for (const c of coins) for (let i = c; i <= N; i++) dp[i] += dp[i - c]; return dp[N]; }
function noAdj(n, k) { let c = 0n; for (let m = 0; m < 1 << n; m++) { if (m & (m >> 1)) continue; let bits = 0, x = m; while (x) { bits += x & 1; x >>= 1; } if (bits === k) c++; } return c; }
function multisetPerms(word, ok) { const cnt = {}; for (const ch of word) cnt[ch] = (cnt[ch] || 0) + 1; const keys = Object.keys(cnt); let total = 0n; const n = word.length; const cur = []; const rec = () => { if (cur.length === n) { if (ok(cur)) total++; return; } for (const k of keys) if (cnt[k]) { cnt[k]--; cur.push(k); rec(); cur.pop(); cnt[k]++; } }; rec(); return total; }
function josephus(n, k) { let r = 0; for (let i = 2; i <= n; i++) r = (r + k) % i; return r + 1; }
const T3 = [
  (r) => { const a = ri(r, 5, 7), b = ri(r, 5, 7); const bad = [ri(r, 1, a - 1), ri(r, 1, b - 1)]; return { q: `A robot moves on a grid from (0,0) to (${a},${b}), each step moving exactly one unit right or one unit up. The point (${bad[0]},${bad[1]}) is blocked and cannot be visited. How many different paths are there?`, a: String(lattice(a, b, bad)) }; },
  (r) => { const nv = 4, m = ri(r, 4, 7), n = ri(r, 9, 14); return { q: `How many ordered quadruples (x1, x2, x3, x4) of integers satisfy x1 + x2 + x3 + x4 = ${n} with 0 ≤ xi ≤ ${m} for every i?`, a: String(bounded(nv, n, m)) }; },
  (r) => { const N = ri(r, 60, 120); const coins = pick(r, [[1, 5, 10, 25], [1, 2, 5, 10, 20], [1, 3, 7, 11]]); return { q: `In how many different ways can ${N} cents be paid using unlimited coins of values ${coins.join(', ')} cents? (Order does not matter.)`, a: String(change(N, coins)) }; },
  (r) => { const n = ri(r, 12, 17), k = ri(r, 4, 6); return { q: `How many binary strings of length ${n} contain exactly ${k} ones and no two adjacent ones?`, a: String(noAdj(n, k)) }; },
  (r) => { const n = ri(r, 14, 20), d = pick(r, [3, 4, 5]); let c = 0n; for (let m = 0; m < 1 << n; m++) { let s = 0; for (let i = 0; i < n; i++) if (m >> i & 1) s += i + 1; if (s % d === 0) c++; } return { q: `How many subsets (including the empty set) of {1, 2, ..., ${n}} have a sum of elements divisible by ${d}?`, a: String(c) }; },
  (r) => { const k = ri(r, 70, 99); return { q: `What is the sum of the decimal digits of 2^${k}?`, a: String(digitSum(2n ** BigInt(k))) }; },
  (r) => { const w = pick(r, ['BALLOON', 'LETTERS', 'COMMITTEE', 'STATISTICS'].filter((x) => x.length <= 10)); return { q: `How many distinct arrangements of the letters of the word ${w} have no two identical letters next to each other?`, a: String(multisetPerms(w, (a) => a.every((c, i) => i === 0 || c !== a[i - 1]))) }; },
  (r) => { const n = ri(r, 30, 80), k = pick(r, [2, 3, 5]); return { q: `Josephus problem: ${n} people stand in a circle numbered 1 to ${n}. Starting from person 1, every ${k === 2 ? '2nd' : k === 3 ? '3rd' : '5th'} person still in the circle is eliminated, continuing around the circle (counting restarts right after each elimination). What is the number of the last survivor?`, a: String(josephus(n, k)) }; },
  (r) => { const N = ri(r, 1500, 9999), s = pick(r, [10, 12, 14]); let c = 0; for (let i = 1; i <= N; i++) if (digitSum(i) === s) c++; return { q: `How many integers from 1 to ${N} inclusive have a digit sum equal to ${s}?`, a: String(c) }; },
  (r) => { const n = ri(r, 14, 20); const t = [1n, 1n, 2n]; for (let i = 3; i <= n; i++) t[i] = t[i - 1] + t[i - 2] + t[i - 3]; return { q: `A staircase has ${n} steps. You climb it taking 1, 2 or 3 steps at a time. In how many different ways can you reach the top?`, a: String(t[n]) }; },
];

// ---------- tier 4
function tile3(n) { const memo = new Map(); const f = (col, mask) => { if (col === n) return mask === 0 ? 1n : 0n; const key = col * 8 + mask; if (memo.has(key)) return memo.get(key); let tot = 0n; const go = (row, cur, nxt) => { if (row === 3) { tot += f(col + 1, nxt); return; } if (cur >> row & 1) return go(row + 1, cur, nxt); go(row + 1, cur | 1 << row, nxt | 1 << row); if (row < 2 && !(cur >> (row + 1) & 1)) go(row + 2, cur | 3 << row, nxt); }; go(0, mask, 0); memo.set(key, tot); return tot; }; return f(0, 0); }
function digitSumCount(len, s) { const dp = Array.from({ length: len + 1 }, () => Array(s + 1).fill(0n)); dp[0][0] = 1n; for (let i = 1; i <= len; i++) for (let t = 0; t <= s; t++) for (let d = 0; d <= 9 && d <= t; d++) dp[i][t] += dp[i - 1][t - d]; return dp[len][s]; }
function kings(n, k) { const cells = []; for (let i = 0; i < n * n; i++) cells.push(i); let c = 0n; const adj = (a, b) => Math.abs((a / n | 0) - (b / n | 0)) <= 1 && Math.abs(a % n - b % n) <= 1; const rec = (start, chosen) => { if (chosen.length === k) { c++; return; } for (let i = start; i < cells.length; i++) if (chosen.every((x) => !adj(x, i))) { chosen.push(i); rec(i + 1, chosen); chosen.pop(); } }; rec(0, []); return c; }
const frac = (p, q) => { const g = gcd(BigInt(p), BigInt(q)); return `${BigInt(p) / g}/${BigInt(q) / g}`; };
function runProb(n, run) { let good = 0; for (let m = 0; m < 1 << n; m++) { let best = 0, cur = 0; for (let i = 0; i < n; i++) { if (m >> i & 1) { cur++; best = Math.max(best, cur); } else cur = 0; } if (best >= run) good++; } return frac(good, 1 << n); }
function der(n) { const d = [1n, 0n]; for (let i = 2; i <= n; i++) d[i] = BigInt(i - 1) * (d[i - 1] + d[i - 2]); return d[n]; }
function delannoy(a, b) { const d = Array.from({ length: a + 1 }, () => Array(b + 1).fill(1n)); for (let i = 1; i <= a; i++) for (let j = 1; j <= b; j++) d[i][j] = d[i - 1][j] + d[i][j - 1] + d[i - 1][j - 1]; return d[a][b]; }
const T4 = [
  (r) => { const n = pick(r, [6, 8, 10, 12]); return { q: `In how many ways can a 3 × ${n} rectangle be tiled completely with 2 × 1 dominoes (each placed horizontally or vertically, no overlaps)?`, a: String(tile3(n)) }; },
  (r) => { const len = ri(r, 5, 7), s = ri(r, 20, 27); return { q: `How many ${len}-digit strings (leading zeros allowed, i.e. from ${'0'.repeat(len)} to ${'9'.repeat(len)}) have digits that sum to exactly ${s}?`, a: String(digitSumCount(len, s)) }; },
  (r) => { const n = pick(r, [4, 5]), k = n === 4 ? ri(r, 3, 4) : 3; return { q: `In how many ways can ${k} identical kings be placed on a ${n} × ${n} chessboard so that no two attack each other (no two share a side or a corner)?`, a: String(kings(n, k)) }; },
  (r) => { const n = ri(r, 7, 10), run = ri(r, 3, 4); return { q: `A fair coin is flipped ${n} times. What is the probability that there is a run of at least ${run} consecutive heads somewhere? Give the answer as a fraction in lowest terms (p/q).`, a: runProb(n, run) }; },
  (r) => { const n = ri(r, 8, 10), k = ri(r, 2, 3); const v = C(n, k) * der(n - k); return { q: `How many permutations of the numbers 1, 2, ..., ${n} have exactly ${k} fixed points (positions i where the i-th entry equals i)?`, a: String(v) }; },
  (r) => { const n = ri(r, 150, 400); let s = 0; for (let k = 1; k <= n; k++) s += Math.floor(n / k); return { q: `Compute the sum of floor(${n}/k) for k = 1, 2, ..., ${n}.`, a: String(s) }; },
  (r) => { const a = ri(r, 5, 7), b = ri(r, 5, 7); return { q: `A walker goes from (0,0) to (${a},${b}) using steps (+1,0), (0,+1) and (+1,+1). How many different step sequences are there?`, a: String(delannoy(a, b)) }; },
  (r) => { for (;;) { const m = [pick(r, [7, 9, 11]), pick(r, [13, 16, 17]), pick(r, [19, 23, 25])]; const x0 = ri(r, 50, 2000); const rem = m.map((v) => x0 % v); const M = m[0] * m[1] * m[2]; let x = x0 % M; if (x === 0) continue; return { q: `What is the smallest positive integer x such that x ≡ ${rem[0]} (mod ${m[0]}), x ≡ ${rem[1]} (mod ${m[1]}) and x ≡ ${rem[2]} (mod ${m[2]})?`, a: String((() => { for (let v = 1; ; v++) if (v % m[0] === rem[0] && v % m[1] === rem[1] && v % m[2] === rem[2]) return v; })()) }; } },
];


// ---------- tier 5: long exact computations / DP that cannot be guessed or shortcut (the separator for strong models)
function domino4(n) { const memo = new Map(); const f = (col, mask) => { if (col === n) return mask === 0 ? 1n : 0n; const key = col * 16 + mask; if (memo.has(key)) return memo.get(key); let tot = 0n; const go = (row, cur, nxt) => { if (row === 4) { tot += f(col + 1, nxt); return; } if (cur >> row & 1) return go(row + 1, cur, nxt); go(row + 1, cur | 1 << row, nxt | 1 << row); if (row < 3 && !(cur >> (row + 1) & 1)) go(row + 2, cur | 3 << row, nxt); }; go(0, mask, 0); memo.set(key, tot); return tot; }; return f(0, 0); }
function closedWalks(adj, L, v0) { let vec = adj.map((_, i) => (i === v0 ? 1n : 0n)); for (let s = 0; s < L; s++) vec = adj.map((nb) => nb.reduce((a, j) => a + vec[j], 0n)); return vec[v0]; }
function cube() { return Array.from({ length: 8 }, (_, v) => [0, 1, 2].map((b) => v ^ (1 << b))); }
function petersen() { const adj = Array.from({ length: 10 }, () => []); const e = (a, b) => { adj[a].push(b); adj[b].push(a); }; for (let i = 0; i < 5; i++) { e(i, (i + 1) % 5); e(i, i + 5); e(5 + i, 5 + (i + 2) % 5); } return adj; }
function avoidStrings(n, banned) { let c = 0n; const rec = (s) => { if (banned.some((b) => s.endsWith(b))) return; if (s.length === n) { c++; return; } for (const ch of 'abc') rec(s + ch); }; rec(''); return c; }
function distinctParts(N, M) { const dp = Array(N + 1).fill(0n); dp[0] = 1n; for (let p = 1; p <= M; p++) for (let i = N; i >= p; i--) dp[i] += dp[i - p]; return dp[N]; }
function matrixSums(n, rs, cs) { const memo = new Map(); const f = (row, cnt) => { if (row === n) return cnt.every((x) => x === cs) ? 1n : 0n; const key = row + ':' + cnt.join(','); if (memo.has(key)) return memo.get(key); let tot = 0n; const rec = (j, left, cur) => { if (left === 0) { tot += f(row + 1, cur); return; } if (j >= n || n - j < left) return; if (cur[j] < cs) { const c2 = [...cur]; c2[j]++; rec(j + 1, left - 1, c2); } rec(j + 1, left, cur); }; rec(0, rs, cnt); memo.set(key, tot); return tot; }; return f(0, Array(n).fill(0)); }
function permanent(zero, n) { const dp = new Map([[0, 1n]]); for (let i = 0; i < n; i++) { const nx = new Map(); for (const [m, v] of dp) for (let j = 0; j < n; j++) if (!(m >> j & 1) && !zero[i][j]) nx.set(m | 1 << j, (nx.get(m | 1 << j) || 0n) + v); dp.clear(); for (const [k, v] of nx) dp.set(k, v); } return dp.get((1 << n) - 1) || 0n; }
function allFaces(n, k) { let good = 0n, tot = 0n; const rec = (d, seen) => { if (d === n) { tot++; if (seen === (1 << k) - 1) good++; return; } for (let f = 0; f < 6; f++) rec(d + 1, f < k ? seen | 1 << f : seen); }; rec(0, 0); return frac(good, tot); }
function colorings(adj, k) { const n = adj.length; const col = Array(n).fill(-1); let c = 0n; const rec = (v) => { if (v === n) { c++; return; } for (let x = 0; x < k; x++) if (adj[v].every((u) => col[u] !== x)) { col[v] = x; rec(v + 1); col[v] = -1; } }; rec(0); return c; }
const T5 = [
  (r) => { const n = ri(r, 9, 11); return { q: `In how many ways can a 4 × ${n} rectangle be tiled completely with 2 × 1 dominoes (horizontal or vertical, no overlaps)?`, a: String(domino4(n)) }; },
  (r) => { const L = ri(r, 11, 14); return { q: `Consider the graph of a 3-dimensional cube (8 vertices, 12 edges). How many closed walks of length ${L} start and end at one fixed vertex? (A walk may revisit vertices and edges.)`, a: String(closedWalks(cube(), L, 0)) }; },
  (r) => { const n = ri(r, 12, 14); const banned = pick(r, [['abc', 'cc'], ['aa', 'bcb'], ['ab', 'ca', 'bb']]); return { q: `How many strings of length ${n} over the alphabet {a, b, c} contain none of these as a substring: ${banned.map((b) => `"${b}"`).join(', ')}?`, a: String(avoidStrings(n, banned)) }; },
  (r) => { const N = ri(r, 45, 60), m = pick(r, [97, 101, 103, 107]); let s = 0n; for (let k = 1; k <= N; k++) s += modpow(BigInt(k), BigInt(k), BigInt(m)); return { q: `Compute (1^1 + 2^2 + 3^3 + ... + ${N}^${N}) mod ${m}.`, a: String(s % BigInt(m)) }; },
  (r) => { const N = ri(r, 70, 95), M = ri(r, 14, 20); return { q: `In how many ways can ${N} be written as a sum of distinct positive integers, each at most ${M}? (Order does not matter.)`, a: String(distinctParts(N, M)) }; },
  (r) => { const n = pick(r, [7, 8]), k = 3; return { q: `How many ${n} × ${n} matrices with entries in {0, 1} have every row sum and every column sum equal to ${k}?`, a: String(matrixSums(n, k, k)) }; },
  (r) => { const n = 9; const zero = Array.from({ length: n }, () => Array.from({ length: n }, () => r() < 0.35)); return { q: `A ${n} × ${n} board has some forbidden squares, marked X below (. = allowed).\n${zero.map((row) => row.map((z) => (z ? 'X' : '.')).join(' ')).join('\n')}\nIn how many ways can ${n} rooks be placed on allowed squares so that no two share a row or a column?`, a: String(permanent(zero, n)) }; },
  (r) => { const n = ri(r, 8, 9); const k = pick(r, [5, 6]); return { q: `A fair six-sided die is rolled ${n} times. What is the probability that each of the faces 1 through ${k} appears at least once? Give the answer as a fraction in lowest terms (p/q).`, a: allFaces(n, k) }; },
  (r) => { const k = ri(r, 3, 4); return { q: `The Petersen graph has 10 vertices, 15 edges and is 3-regular; its outer 5-cycle is 0-1-2-3-4, its inner pentagram is 5-7-9-6-8, and the spokes join i to i+5. How many proper vertex colourings with ${k + 1} colours (adjacent vertices get different colours; all colours need not be used) does it have?`, a: String(colorings(petersen(), k + 1)) }; },
];

const SUFFIX = '\n\nThink it through carefully, then finish with a final line exactly in the form "ANSWER: <value>" (a plain number, or a fraction p/q when asked).';

function normAns(s) {
  return String(s ?? '').replace(/[,\s$]/g, '').replace(/\*+/g, '').replace(/\.$/, '').replace(/^\\?\(?\\?frac\{(\d+)\}\{(\d+)\}\)?$/, '$1/$2');
}

let CACHE = null;
function build() {
  if (CACHE) return CACHE;
  const r = rng(20261204);
  const out = [];
  const add = (tier, list) => list.forEach((t, i) => { const p = t(r); out.push({ ...p, tier, id: `math-t${tier}-${i + 1}` }); });
  add(1, T1); add(2, T2); add(3, T3); add(4, T4); add(5, T5);
  CACHE = out;
  return out;
}

export const math = {
  id: 'math',
  name: 'Math & combinatorics',
  description: '27 generated problems in 3 difficulty tiers (combinatorics → olympiad-style counting → long exact DP computations). Exact answers computed in code.',
  category: 'reasoning',
  color: '#a78bfa',
  icon: 'sigma',
  build: () =>
    build().map((p) => ({
      id: p.id,
      title: p.q.slice(0, 80),
      tier: p.tier,
      messages: user(p.q + SUFFIX),
      grade: (res) => {
        const line = answerLine(res.content);
        const got = line == null ? '(no ANSWER line)' : normAns(line);
        const ok = line != null && got === normAns(p.a);
        return result(ok ? 1 : 0, p.a, got, '');
      },
    })),
};
