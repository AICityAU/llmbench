import { spawnSync } from 'node:child_process';
import { user, answerLine, result } from './util.mjs';

// "What does this program print?" — expected output is obtained by actually running the snippet
// (python3, at suite build time), never written by hand. Every snippet prints exactly one line.
const SNIPPETS = [
  // tier 1
  [1, `xs = [3, 1, 4, 1, 5, 9, 2, 6]\nprint(sorted(xs)[2:5], len(set(xs)))`],
  [1, `s = "hello world"\nprint(s.title().swapcase()[::2])`],
  [1, `print(sum(i * i for i in range(1, 6)), 17 // 5, -17 // 5, 17 % -5)`],
  // tier 2
  [2, `def f(a, acc=[]):\n    acc.append(a)\n    return acc\nf(1); f(2)\nprint(f(3))`],
  [2, `fs = [lambda: i for i in range(3)]\nprint([g() for g in fs])`],
  [2, `a = b = [1, 2]\nb += [3]\nc = a + [4]\nprint(a, c, a is b)`],
  [2, `d = {}\nfor w in "banana":\n    d[w] = d.get(w, 0) + 1\nprint(sorted(d.items(), key=lambda kv: (-kv[1], kv[0])))`],
  [2, `print(round(2.5), round(3.5), round(-0.5), round(1.005, 2))`],
  [2, `x = 10\ndef g():\n    x = 20\n    def h():\n        nonlocal x\n        x += 1\n        return x\n    return h() + x\nprint(g(), x)`],
  // tier 3
  [3, `def gen():\n    for i in range(3):\n        yield i\ng = gen()\nprint(list(g), list(g), sum(range(4)))`],
  [3, `class A:\n    items = []\n    def __init__(self, v):\n        self.items.append(v)\na, b = A(1), A(2)\nprint(a.items, len(b.items), A.items is a.items)`],
  [3, `def f():\n    try:\n        return "try"\n    finally:\n        print("fin", end=" ")\nprint(f())`],
  [3, `data = [("b", 2), ("a", 2), ("c", 1), ("d", 2)]\nprint([k for k, v in sorted(data, key=lambda t: t[1], reverse=True)])`],
  [3, `print([x for x in range(20) if x % 2 and x % 3][-3:], 7 & 3, 7 | 8, 7 ^ 2, 1 << 4 >> 2)`],
  [3, `import itertools\nprint(list(itertools.accumulate([1, 2, 3, 4], lambda a, b: a * b)), list(itertools.islice(itertools.cycle("ab"), 5)))`],
  [3, `s = "a,b;c d"\nimport re\nprint(re.split(r"[,; ]", s), "x".join(reversed(s.split(","))), s.partition(";")[2])`],
  // tier 4
  [4, `def deco(f):\n    calls = []\n    def w(*a):\n        calls.append(a)\n        return f(*a) + len(calls)\n    return w\n@deco\ndef add(a, b):\n    return a + b\nprint(add(1, 2), add(3, 4), add(0, 0))`],
  [4, `def f(n, memo={}):\n    if n < 2:\n        return n\n    if n not in memo:\n        memo[n] = f(n - 1) + f(n - 2)\n    return memo[n]\nprint(f(30), len(f.__defaults__[0]))`],
  [4, `def inner():\n    x = yield 1\n    y = yield x * 2\n    return y\ndef outer():\n    r = yield from inner()\n    yield r + 100\ng = outer()\nprint(next(g), g.send(5), g.send(7))`],
  [4, `class M(type):\n    count = 0\n    def __call__(cls, *a):\n        M.count += 1\n        return super().__call__(*a)\nclass K(metaclass=M):\n    pass\nK(); K(); K()\nprint(M.count)`],
  [4, `try:\n    try:\n        raise ValueError("a")\n    finally:\n        raise KeyError("b")\nexcept Exception as e:\n    print(type(e).__name__, type(e.__context__).__name__)`],
  [4, `from functools import reduce\nprint(reduce(lambda a, b: a * 10 + b, [d for d in map(int, "90210") if d], 0), "%5.1f|%-4d|%04d" % (3.14159, 42, 7))`],
  [4, `x = [1, 2, 3]\ny = x[:]\nz = x\nx.append(4)\ndef mod(l):\n    l = l + [5]\n    l.append(6)\n    return l\nprint(y, z, mod(x), x)`],
  [4, `class P:\n    def __init__(self):\n        self._v = 1\n    @property\n    def v(self):\n        return self._v * 2\n    @v.setter\n    def v(self, n):\n        self._v = n + 1\np = P()\np.v = 4\nprint(p.v, p._v, sorted({3: 1, 1: 2}.keys() | {2}))`],
  [4, `def f(*a, k=1, **kw):\n    return len(a) * 100 + k * 10 + len(kw)\nprint(f(1, 2, 3), f(1, k=5, z=1, y=2), f(*[1, 2], **{"k": 9}))`],
  // tier 5 — long state to track by hand: loops, recursion, tiny interpreters
  [5, `s = 7\nout = []\nfor _ in range(12):\n    s = (s * 31 + 17) % 101\n    out.append(s)\nout.sort(key=lambda v: (v % 7, -v))\nprint(out[:5], sum(out) % 13)`],
  [5, `def step(n):\n    return n // 2 if n % 2 == 0 else 3 * n + 1\nbest = (0, 0)\nfor start in range(1, 30):\n    n, c = start, 0\n    while n != 1:\n        n = step(n)\n        c += 1\n    if c >= best[1]:\n        best = (start, c)\nprint(best)`],
  [5, `prog = "PUSH 5;PUSH 3;ADD;DUP;MUL;PUSH 7;SWAP;SUB;DUP;PUSH 2;MOD;ADD"\nst = []\nfor ins in prog.split(";"):\n    op, *arg = ins.split()\n    if op == "PUSH": st.append(int(arg[0]))\n    elif op == "ADD": b, a = st.pop(), st.pop(); st.append(a + b)\n    elif op == "SUB": b, a = st.pop(), st.pop(); st.append(a - b)\n    elif op == "MUL": b, a = st.pop(), st.pop(); st.append(a * b)\n    elif op == "MOD": b, a = st.pop(), st.pop(); st.append(a % b)\n    elif op == "DUP": st.append(st[-1])\n    elif op == "SWAP": st[-1], st[-2] = st[-2], st[-1]\nprint(st)`],
  [5, `class V:\n    def __init__(self, x): self.x = x\n    def __eq__(self, o): return self.x % 5 == o.x % 5\n    def __hash__(self): return self.x % 5\n    def __repr__(self): return f"V{self.x}"\nA = {V(i) for i in [3, 8, 13, 4, 9, 11, 21]}\nB = {V(i) for i in [1, 6, 14, 20]}\nprint(sorted(map(repr, A | B)), sorted(map(repr, A & B)), len(A - B))`],
  [5, `from itertools import groupby\ns = "aaabccddddeffg"\nr = [(k, len(list(g))) for k, g in groupby(s)]\nenc = "".join(f"{k}{n}" if n > 1 else k for k, n in r)\nr.sort(key=lambda t: (-t[1], t[0]))\nprint(enc, r[:3], enc[::-1][:6])`],
  [5, `def f(n, k):\n    if n == 0: return [[]]\n    out = []\n    for first in range(1, min(k, n) + 1):\n        for rest in f(n - first, first):\n            out.append([first] + rest)\n    return out\nps = f(7, 7)\nprint(len(ps), ps[10], ps[-3], max(ps, key=lambda p: (len(p), p)))`],
  [5, `x = 0b101101\nacc = []\nfor i in range(6):\n    x = ((x << 1) | (x >> 5)) & 0b111111\n    x ^= i * 3\n    acc.append(x)\nprint(acc, bin(sum(acc))[2:], sum(1 for a in acc if a & 1))`],
  [5, `class C:\n    n = 0\n    def __init__(self):\n        C.n += 1\n        self.id = C.n\n    def __del__(self): pass\n    def __lt__(self, o): return self.id % 3 < o.id % 3 or (self.id % 3 == o.id % 3 and self.id > o.id)\nxs = [C() for _ in range(8)]\nprint([c.id for c in sorted(xs)], [c.id for c in sorted(xs, reverse=True)][:4])`],
];

let CACHE = null;
function build() {
  if (CACHE) return CACHE;
  CACHE = SNIPPETS.map(([tier, code], i) => {
    const r = spawnSync('python3', ['-I', '-c', code], { encoding: 'utf8', timeout: 10000 });
    if (r.status !== 0) throw new Error(`trace snippet ${i} failed: ${r.stderr}`);
    const out = r.stdout.replace(/\n$/, '');
    if (out.includes('\n')) throw new Error(`trace snippet ${i} printed several lines`);
    return { id: `trace-t${tier}-${i + 1}`, tier, code, expected: out };
  });
  return CACHE;
}

const clean = (s) => String(s ?? '').replace(/^\s*`+(?:text|python|plaintext)?\s*/i, '').replace(/`+\s*$/g, '').replace(/\s+/g, ' ').trim();

export const trace = {
  id: 'trace',
  name: 'Code reading',
  description: '24 Python programs: predict the exact output (closures, mutability, generators, metaclasses, exceptions…). Expected output comes from really executing each program.',
  category: 'code',
  color: '#2dd4bf',
  icon: 'search',
  build: () =>
    build().map((p) => ({
      id: p.id,
      title: p.code.split('\n').slice(0, 2).join(' ⏎ ').slice(0, 80),
      tier: p.tier,
      messages: user(`What exactly does this Python 3 program print? Every character matters (spacing, quotes, brackets).\n\n\`\`\`python\n${p.code}\n\`\`\`\n\nThink it through, then finish with a final line exactly in the form "ANSWER: <the exact single line of output>".`),
      grade: (res) => {
        const line = answerLine(res.content);
        const got = line == null ? '(no ANSWER line)' : clean(line);
        return result(line != null && got === clean(p.expected) ? 1 : 0, p.expected, got, '');
      },
    })),
};
