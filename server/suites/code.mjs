import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { user, result } from './util.mjs';

// Each task = description + reference implementation + randomized differential tests (candidate vs reference).
// `kind: 'fn'`  -> tests = list of argument tuples compared with the reference (exceptions compared by type)
// `kind: 'custom'` -> tests = free python code using `_ns[NAME]` (reference) and the candidate in globals.
const R = String.raw;
const TASKS = [
  // ------------------------------------------------------------------ tier 1
  { tier: 1, name: 'roman_to_int', desc: 'Write `roman_to_int(s: str) -> int` converting a valid Roman numeral (1..3999, subtractive notation) to an integer.',
    ref: R`def roman_to_int(s):
    v={'I':1,'V':5,'X':10,'L':50,'C':100,'D':500,'M':1000}
    t=0
    for i,c in enumerate(s):
        if i+1<len(s) and v[c]<v[s[i+1]]: t-=v[c]
        else: t+=v[c]
    return t`,
    cases: R`def _rom(n):
    out=''
    for val,sym in [(1000,'M'),(900,'CM'),(500,'D'),(400,'CD'),(100,'C'),(90,'XC'),(50,'L'),(40,'XL'),(10,'X'),(9,'IX'),(5,'V'),(4,'IV'),(1,'I')]:
        while n>=val: out+=sym; n-=val
    return out
_cases=[(_rom(n),) for n in list(range(1,60))+[_rng.randint(60,3999) for _ in range(60)]+[3999,1994,2024]]` },
  { tier: 1, name: 'valid_brackets', desc: 'Write `valid_brackets(s: str) -> bool` returning True if every bracket from the set ()[]{} in s is correctly matched and nested. All other characters are ignored.',
    ref: R`def valid_brackets(s):
    st=[]; m={')':'(',']':'[','}':'{'}
    for c in s:
        if c in '([{': st.append(c)
        elif c in m:
            if not st or st.pop()!=m[c]: return False
    return not st`,
    cases: R`_cases=[(''.join(_rng.choice('()[]{}ab') for _ in range(_rng.randint(0,12))),) for _ in range(150)]+[('([]{})',),('(]',),('a(b[c]d)e',)]` },
  { tier: 1, name: 'max_subarray', desc: 'Write `max_subarray(nums: list[int]) -> int` returning the largest sum of any non-empty contiguous subarray.',
    ref: R`def max_subarray(nums):
    best=cur=nums[0]
    for x in nums[1:]:
        cur=max(x,cur+x); best=max(best,cur)
    return best`,
    cases: R`_cases=[([_rng.randint(-9,9) for _ in range(_rng.randint(1,15))],) for _ in range(100)]` },
  // ------------------------------------------------------------------ tier 2
  { tier: 2, name: 'longest_increasing_subsequence', desc: 'Write `longest_increasing_subsequence(nums: list[int]) -> int` returning the length of the longest STRICTLY increasing subsequence (not necessarily contiguous). Empty list -> 0.',
    ref: R`def longest_increasing_subsequence(nums):
    d=[1]*len(nums)
    for i in range(len(nums)):
        for j in range(i):
            if nums[j]<nums[i]: d[i]=max(d[i],d[j]+1)
    return max(d) if d else 0`,
    cases: R`_cases=[([_rng.randint(-15,15) for _ in range(_rng.randint(0,30))],) for _ in range(80)]` },
  { tier: 2, name: 'min_coins', desc: 'Write `min_coins(coins: list[int], amount: int) -> int` returning the minimum number of coins (unlimited supply of each denomination) needed to make exactly `amount`, or -1 if impossible. amount 0 -> 0.',
    ref: R`def min_coins(coins, amount):
    INF=10**9; d=[0]+[INF]*amount
    for a in range(1,amount+1):
        for c in coins:
            if c<=a and d[a-c]+1<d[a]: d[a]=d[a-c]+1
    return d[amount] if d[amount]<INF else -1`,
    cases: R`_cases=[([_rng.randint(2,13) for _ in range(_rng.randint(1,4))],_rng.randint(0,60)) for _ in range(120)]` },
  { tier: 2, name: 'word_break', desc: 'Write `word_break(s: str, words: list[str]) -> bool` returning True if s can be segmented into a sequence of one or more dictionary words (words may be reused). The empty string is segmentable.',
    ref: R`def word_break(s, words):
    ws=set(words); ok=[True]+[False]*len(s)
    for i in range(1,len(s)+1):
        for j in range(i):
            if ok[j] and s[j:i] in ws: ok[i]=True; break
    return ok[len(s)]`,
    cases: R`_cases=[(''.join(_rng.choice('ab') for _ in range(_rng.randint(0,14))),[''.join(_rng.choice('ab') for _ in range(_rng.randint(1,4))) for _ in range(_rng.randint(1,4))]) for _ in range(150)]` },
  { tier: 2, name: 'num_islands', desc: 'Write `num_islands(grid: list[str]) -> int` where grid is a list of equal-length strings of "0" and "1". Return the number of islands (maximal groups of "1" cells connected horizontally or vertically). Empty grid -> 0.',
    ref: R`def num_islands(grid):
    if not grid: return 0
    h,w=len(grid),len(grid[0]); seen=set(); n=0
    for i in range(h):
        for j in range(w):
            if grid[i][j]=='1' and (i,j) not in seen:
                n+=1; st=[(i,j)]; seen.add((i,j))
                while st:
                    a,b=st.pop()
                    for x,y in((a+1,b),(a-1,b),(a,b+1),(a,b-1)):
                        if 0<=x<h and 0<=y<w and grid[x][y]=='1' and (x,y) not in seen: seen.add((x,y)); st.append((x,y))
    return n`,
    cases: R`_cases=[]
for _ in range(80):
    h=_rng.randint(0,6); w=_rng.randint(1,6)
    _cases.append(([''.join(_rng.choice('0011') for _ in range(w)) for _ in range(h)],))` },
  { tier: 2, name: 'top_k_frequent', desc: 'Write `top_k_frequent(words: list[str], k: int) -> list[str]` returning the k most frequent words, ordered by decreasing frequency; ties are broken alphabetically (ascending). If there are fewer than k distinct words, return all.',
    ref: R`def top_k_frequent(words, k):
    from collections import Counter
    c=Counter(words)
    return sorted(c, key=lambda w:(-c[w],w))[:k]`,
    cases: R`_cases=[([_rng.choice(['a','b','c','d','e','ab']) for _ in range(_rng.randint(0,25))],_rng.randint(1,6)) for _ in range(100)]` },
  { tier: 2, name: 'Trie', desc: 'Write a class `Trie` with methods `insert(word)`, `search(word) -> bool` (exact word previously inserted), `starts_with(prefix) -> bool` and `count_prefix(prefix) -> int` (number of insert() calls whose word starts with prefix, counting duplicates). The empty prefix matches every word.', kind: 'custom',
    ref: R`class Trie:
    def __init__(self): self.w=[]
    def insert(self,word): self.w.append(word)
    def search(self,word): return word in self.w
    def starts_with(self,p): return any(x.startswith(p) for x in self.w)
    def count_prefix(self,p): return sum(1 for x in self.w if x.startswith(p))`,
    tests: R`for _t in range(40):
    a=Trie(); b=_ns['Trie']()
    for _ in range(40):
        op=_rng.choice(['i','s','p','c'])
        w=''.join(_rng.choice('abc') for _ in range(_rng.randint(0,4)))
        if op=='i': a.insert(w); b.insert(w)
        elif op=='s': assert a.search(w)==b.search(w),('search',w)
        elif op=='p': assert a.starts_with(w)==b.starts_with(w),('starts_with',w)
        else: assert a.count_prefix(w)==b.count_prefix(w),('count_prefix',w)` },
  { tier: 2, name: 'count_inversions', desc: 'Write `count_inversions(arr: list[int]) -> int` returning the number of pairs (i, j) with i < j and arr[i] > arr[j]. It must be efficient enough for 50,000 elements.',
    ref: R`def count_inversions(arr):
    n=0
    for i in range(len(arr)):
        for j in range(i+1,len(arr)):
            if arr[i]>arr[j]: n+=1
    return n`,
    solution: R`def count_inversions(arr):
    def sort(a):
        if len(a)<2: return a,0
        m=len(a)//2; l,x=sort(a[:m]); r,y=sort(a[m:]); out=[]; i=j=0; c=x+y
        while i<len(l) and j<len(r):
            if l[i]<=r[j]: out.append(l[i]); i+=1
            else: out.append(r[j]); j+=1; c+=len(l)-i
        out+=l[i:]+r[j:]
        return out,c
    return sort(list(arr))[1]`,
    cases: R`_cases=[([_rng.randint(-9,9) for _ in range(_rng.randint(0,25))],) for _ in range(80)]`,
    extra: R`import time as _t
_big=[(i*7919)%50021 for i in range(50000)]
_s=_t.time(); _r=count_inversions(_big); assert _t.time()-_s<5,'too slow (needs O(n log n))'
assert isinstance(_r,int)` },
  { tier: 2, name: 'permutations_unique', desc: 'Write `permutations_unique(nums: list[int]) -> list[list[int]]` returning all DISTINCT permutations of nums (which may contain duplicates), sorted in lexicographic order.',
    ref: R`def permutations_unique(nums):
    import itertools
    return [list(p) for p in sorted(set(itertools.permutations(nums)))]`,
    cases: R`_cases=[([_rng.randint(0,3) for _ in range(_rng.randint(0,6))],) for _ in range(60)]` },
  { tier: 2, name: 'knapsack', desc: 'Write `knapsack(weights: list[int], values: list[int], capacity: int) -> int` solving the 0/1 knapsack problem: the maximum total value of a subset of items whose total weight is at most capacity.',
    ref: R`def knapsack(weights, values, capacity):
    d=[0]*(capacity+1)
    for w,v in zip(weights,values):
        for c in range(capacity,w-1,-1): d[c]=max(d[c],d[c-w]+v)
    return d[capacity]`,
    cases: R`_cases=[]
for _ in range(100):
    n=_rng.randint(0,8)
    _cases.append(([_rng.randint(1,10) for _ in range(n)],[_rng.randint(1,20) for _ in range(n)],_rng.randint(0,30)))` },
  { tier: 2, name: 'game_of_life', desc: 'Write `game_of_life(board: list[list[int]], steps: int) -> list[list[int]]` applying Conway\'s Game of Life `steps` times on a finite board (cells outside the board are permanently dead; the board size never changes). Return the new board; do not mutate the input.',
    ref: R`def game_of_life(board, steps):
    h=len(board); w=len(board[0]) if h else 0
    b=[r[:] for r in board]
    for _ in range(steps):
        n=[[0]*w for _ in range(h)]
        for i in range(h):
            for j in range(w):
                c=sum(b[x][y] for x in range(i-1,i+2) for y in range(j-1,j+2) if 0<=x<h and 0<=y<w and (x,y)!=(i,j))
                n[i][j]=1 if (c==3 or (b[i][j] and c==2)) else 0
        b=n
    return b`,
    cases: R`_cases=[]
for _ in range(60):
    h=_rng.randint(1,6); w=_rng.randint(1,6)
    _cases.append(([[_rng.randint(0,1) for _ in range(w)] for _ in range(h)],_rng.randint(0,5)))` },
  // ------------------------------------------------------------------ tier 3
  { tier: 3, name: 'n_queens_count', desc: 'Write `n_queens_count(n: int) -> int` returning the number of distinct ways to place n non-attacking queens on an n×n chessboard (n >= 1).',
    ref: R`def n_queens_count(n):
    def rec(r,cols,d1,d2):
        if r==n: return 1
        t=0
        for c in range(n):
            if c in cols or r-c in d1 or r+c in d2: continue
            t+=rec(r+1,cols|{c},d1|{r-c},d2|{r+c})
        return t
    return rec(0,frozenset(),frozenset(),frozenset())`,
    cases: R`_cases=[(n,) for n in range(1,9)]` },
  { tier: 3, name: 'decode_string', desc: 'Write `decode_string(s: str) -> str` that decodes strings of the form k[encoded] meaning `encoded` repeated k times; k is a positive integer (possibly several digits) and encodings may be nested, e.g. "3[a2[c]]" -> "accaccacc", "2[ab]3[c]d" -> "ababcccd".',
    ref: R`def decode_string(s):
    st=[('',1)]; cur=''; num=0
    for ch in s:
        if ch.isdigit(): num=num*10+int(ch)
        elif ch=='[': st.append((cur,num)); cur=''; num=0
        elif ch==']':
            prev,k=st.pop(); cur=prev+cur*k
        else: cur+=ch
    return cur`,
    cases: R`def _g(d):
    out=''
    for _ in range(_rng.randint(1,3)):
        if d>0 and _rng.random()<0.5: out+=str(_rng.randint(1,12))+'['+_g(d-1)+']'
        else: out+=''.join(_rng.choice('abcxyz') for _ in range(_rng.randint(1,3)))
    return out
_cases=[(_g(3),) for _ in range(100)]` },
  { tier: 3, name: 'trap_rain_water', desc: 'Write `trap_rain_water(heights: list[int]) -> int` returning how many units of rain water are trapped between bars of the given non-negative heights (each bar has width 1).',
    ref: R`def trap_rain_water(h):
    t=0
    for i in range(len(h)):
        l=max(h[:i+1]); r=max(h[i:])
        t+=min(l,r)-h[i]
    return t`,
    cases: R`_cases=[([_rng.randint(0,6) for _ in range(_rng.randint(0,15))],) for _ in range(120)]` },
  { tier: 3, name: 'dijkstra', desc: 'Write `dijkstra(n: int, edges: list[tuple[int,int,int]], src: int) -> list[int]` for a DIRECTED graph with nodes 0..n-1 and edges (u, v, weight>=0). Return a list of shortest distances from src to every node, using -1 for unreachable nodes.',
    ref: R`def dijkstra(n, edges, src):
    import heapq
    adj=[[] for _ in range(n)]
    for u,v,w in edges: adj[u].append((v,w))
    d=[None]*n; d[src]=0; pq=[(0,src)]
    while pq:
        x,u=heapq.heappop(pq)
        if x>d[u]: continue
        for v,w in adj[u]:
            if d[v] is None or x+w<d[v]: d[v]=x+w; heapq.heappush(pq,(x+w,v))
    return [-1 if x is None else x for x in d]`,
    cases: R`_cases=[]
for _ in range(80):
    n=_rng.randint(1,8)
    _cases.append((n,[(_rng.randrange(n),_rng.randrange(n),_rng.randint(0,9)) for _ in range(_rng.randint(0,14))],_rng.randrange(n)))` },
  { tier: 3, name: 'longest_palindrome', desc: 'Write `longest_palindrome(s: str) -> str` returning a longest palindromic substring of s (any one of them if several; empty string for empty input).', kind: 'custom',
    ref: R`def longest_palindrome(s):
    best=''
    for i in range(len(s)):
        for j in range(i+1,len(s)+1):
            t=s[i:j]
            if t==t[::-1] and len(t)>len(best): best=t
    return best`,
    tests: R`for _ in range(150):
    s=''.join(_rng.choice('abc') for _ in range(_rng.randint(0,16)))
    r=longest_palindrome(s); e=_ns['longest_palindrome'](s)
    assert r==r[::-1] and r in s and len(r)==len(e),(s,r,e)` },
  { tier: 3, name: 'RateLimiter', desc: 'Write a class `RateLimiter` with `__init__(self, max_calls: int, period: int)` and `allow(self, t: int) -> bool`. Calls arrive with non-decreasing integer timestamps t. A call is allowed (returns True) if fewer than max_calls ALLOWED calls happened in the window (t - period, t], i.e. strictly after t-period and up to t. Rejected calls do not count toward the limit.', kind: 'custom',
    ref: R`class RateLimiter:
    def __init__(self, max_calls, period): self.m=max_calls; self.p=period; self.l=[]
    def allow(self, t):
        self.l=[x for x in self.l if x>t-self.p]
        if len(self.l)<self.m:
            self.l.append(t); return True
        return False`,
    tests: R`for _t in range(60):
    m=_rng.randint(1,4); p=_rng.randint(1,6)
    a=RateLimiter(m,p); b=_ns['RateLimiter'](m,p); t=0
    for _ in range(40):
        t+=_rng.randint(0,3)
        assert a.allow(t)==b.allow(t),(m,p,t)` },
  { tier: 3, name: 'topo_lex', desc: 'Write `topo_lex(graph: dict[str, list[str]]) -> list[str]` where graph[u] lists nodes that must come AFTER u (nodes that only appear as targets are also part of the graph). Return the LEXICOGRAPHICALLY SMALLEST topological ordering of all nodes, or raise ValueError if the graph contains a cycle.',
    ref: R`def topo_lex(graph):
    import heapq
    nodes=set(graph)
    for vs in graph.values(): nodes|=set(vs)
    indeg={n:0 for n in nodes}
    for u,vs in graph.items():
        for v in vs: indeg[v]+=1
    pq=[n for n in nodes if indeg[n]==0]; heapq.heapify(pq); out=[]
    while pq:
        u=heapq.heappop(pq); out.append(u)
        for v in graph.get(u,[]):
            indeg[v]-=1
            if indeg[v]==0: heapq.heappush(pq,v)
    if len(out)!=len(nodes): raise ValueError('cycle')
    return out`,
    cases: R`_cases=[]
for _ in range(100):
    names='abcdefg'[:_rng.randint(1,7)]
    g={}
    for _ in range(_rng.randint(0,8)):
        u=_rng.choice(names); v=_rng.choice(names)
        if u!=v and (_rng.random()<0.85 and u<v or _rng.random()<0.1): g.setdefault(u,[]).append(v)
    _cases.append((g,))` },
  { tier: 3, name: 'huffman_cost', desc: 'Write `huffman_cost(freqs: list[int]) -> int` returning the total weighted code length (sum over symbols of frequency × code length) of an optimal Huffman code for the given positive frequencies. With 0 or 1 symbols the cost is 0.',
    ref: R`def huffman_cost(freqs):
    import heapq
    h=list(freqs); heapq.heapify(h); t=0
    while len(h)>1:
        a=heapq.heappop(h); b=heapq.heappop(h); t+=a+b; heapq.heappush(h,a+b)
    return t`,
    cases: R`_cases=[([_rng.randint(1,30) for _ in range(_rng.randint(0,9))],) for _ in range(100)]` },
  { tier: 3, name: 'kth_smallest_matrix', desc: 'Write `kth_smallest_matrix(matrix: list[list[int]], k: int) -> int` where each row and each column of the n×n matrix is sorted in non-decreasing order. Return the k-th smallest element (1-based, counting duplicates).',
    ref: R`def kth_smallest_matrix(matrix, k):
    return sorted(x for r in matrix for x in r)[k-1]`,
    cases: R`_cases=[]
for _ in range(60):
    n=_rng.randint(1,6)
    def _mono():
        a=sorted(_rng.randint(0,6) for _ in range(n)); b=sorted(_rng.randint(0,6) for _ in range(n))
        return [[x+y for y in b] for x in a]
    m1=_mono(); m2=_mono()
    m=[[max(m1[i][j],m2[i][j]) for j in range(n)] for i in range(n)]
    _cases.append((m,_rng.randint(1,n*n)))` },
  // ------------------------------------------------------------------ tier 4
  { tier: 4, name: 'eval_expr', desc: 'Write `eval_expr(s: str) -> int` evaluating an arithmetic expression containing non-negative integers, the binary operators + - * / , parentheses, unary minus (e.g. "-(2+3)" or "4 * -2") and arbitrary spaces. Operators follow normal precedence and left-associativity; "/" is integer division TRUNCATING TOWARD ZERO (7/-2 = -3, -7/2 = -3). Do not use eval().',
    ref: R`def eval_expr(s):
    s=s.replace(' ',''); pos=[0]
    def peek(): return s[pos[0]] if pos[0]<len(s) else ''
    def expr():
        v=term()
        while peek() in ('+','-'):
            o=s[pos[0]]; pos[0]+=1; r=term(); v=v+r if o=='+' else v-r
        return v
    def term():
        v=factor()
        while peek() in ('*','/'):
            o=s[pos[0]]; pos[0]+=1; r=factor()
            if o=='*': v*=r
            else:
                q=abs(v)//abs(r); v=q if (v>=0)==(r>0) else -q
        return v
    def factor():
        c=peek()
        if c=='-': pos[0]+=1; return -factor()
        if c=='(': pos[0]+=1; v=expr(); pos[0]+=1; return v
        st=pos[0]
        while peek().isdigit(): pos[0]+=1
        return int(s[st:pos[0]])
    return expr()`,
    cases: R`def _ge(d):
    if d==0 or _rng.random()<0.25: return str(_rng.randint(0,20))
    a=_ge(d-1); b=_ge(d-1)
    if _rng.random()<0.15: b='-'+b if not b.startswith('-') else b
    e=a+' '+_rng.choice('+-*/')+' '+b
    if _rng.random()<0.5: e='('+e+')'
    if _rng.random()<0.1: e='-'+e if e.startswith('(') else e
    return e
_ref=_ns['eval_expr']; _cases=[]
while len(_cases)<150:
    e=_ge(3)
    try: _ref(e)
    except Exception: continue
    _cases.append((e,))
_cases+=[('7/-2',),('-7/2',),('-(2+3)*4',),(' 12 - 3 - 4 ',),('2*(3+(4-1))/3',)]` },
  { tier: 4, name: 'min_window', desc: 'Write `min_window(s: str, t: str) -> str` returning the shortest substring of s that contains every character of t with at least the same multiplicity (e.g. t="aab" needs two a\'s and one b). If several windows share the minimum length, return the leftmost; return "" if none exists or t is empty.',
    ref: R`def min_window(s, t):
    from collections import Counter
    if not t: return ''
    need=Counter(t); best=''
    for i in range(len(s)):
        for j in range(i+1,len(s)+1):
            w=Counter(s[i:j])
            if all(w[c]>=k for c,k in need.items()):
                if not best or j-i<len(best): best=s[i:j]
                break
    return best`,
    cases: R`_cases=[(''.join(_rng.choice('abc') for _ in range(_rng.randint(0,14))),''.join(_rng.choice('abc') for _ in range(_rng.randint(0,4)))) for _ in range(200)]` },
  { tier: 4, name: 'max_profit_k', desc: 'Write `max_profit_k(prices: list[int], k: int) -> int` returning the maximum profit from at most k buy-then-sell transactions on a stock whose daily prices are given (you must sell before buying again; one share at a time). k >= 0.',
    ref: R`def max_profit_k(prices, k):
    n=len(prices)
    if n<2 or k==0: return 0
    dp=[[0]*n for _ in range(k+1)]
    for t in range(1,k+1):
        best=-prices[0]
        for i in range(1,n):
            dp[t][i]=max(dp[t][i-1],prices[i]+best)
            best=max(best,dp[t-1][i]-prices[i])
    return dp[k][n-1]`,
    cases: R`_cases=[([_rng.randint(1,20) for _ in range(_rng.randint(0,12))],_rng.randint(0,4)) for _ in range(150)]` },
  { tier: 4, name: 'regex_match', desc: 'Write `regex_match(s: str, p: str) -> bool` implementing full-string regular-expression matching with only two special characters: "." matches any single character and "*" matches zero or more of the PRECEDING element (so ".*" matches anything). The pattern is always valid (never starts with "*", no "**"). Do not use the re module.',
    ref: R`def regex_match(s, p):
    from functools import lru_cache
    @lru_cache(None)
    def m(i,j):
        if j==len(p): return i==len(s)
        first=i<len(s) and p[j] in (s[i],'.')
        if j+1<len(p) and p[j+1]=='*': return m(i,j+2) or (first and m(i+1,j))
        return bool(first) and m(i+1,j+1)
    return m(0,0)`,
    cases: R`def _gp():
    out=''
    for _ in range(_rng.randint(0,5)):
        out+=_rng.choice('ab.')
        if _rng.random()<0.4: out+='*'
    return out
_cases=[(''.join(_rng.choice('ab') for _ in range(_rng.randint(0,8))),_gp()) for _ in range(300)]+[('aab','c*a*b'),('mississippi','mis*is*p*.'),('ab','.*'),('',''),('a','')]` },
];

const HARNESS_PRELUDE = R`
import random as _r, copy as _c, json as _j, sys as _sys
_sys.setrecursionlimit(10000)
_rng = _r.Random(20261204)
def _same(a, b): return a == b
def _cmp(name, argsets):
    f = globals()[name]; g = _ns[name]
    for args in argsets:
        a1 = _c.deepcopy(args); a2 = _c.deepcopy(args)
        try: r1 = f(*a1)
        except Exception as e: r1 = ('EXC', type(e).__name__)
        try: r2 = g(*a2)
        except Exception as e: r2 = ('EXC', type(e).__name__)
        assert _same(r1, r2), (name, args, r1, r2)
`;

export function buildHarness(task, candidate) {
  const refJson = JSON.stringify(task.ref);
  const prelude = `${HARNESS_PRELUDE}\n_ns = {}\nexec(_j.loads(${JSON.stringify(refJson)}), _ns)\n`;
  const body = task.kind === 'custom'
    ? task.tests
    : `${task.cases}\n_cmp(${JSON.stringify(task.name)}, _cases)\n${task.extra || ''}`;
  return `${candidate}\n\n# ---- hidden tests ----\n${prelude}\n${body}\nprint("ALL_OK")\n`;
}

export function extractCode(content) {
  const text = String(content ?? '');
  const blocks = [...text.matchAll(/```(?:python|py|python3)?\s*\n([\s\S]*?)```/gi)].map((m) => m[1]);
  if (blocks.length) {
    const withDef = blocks.filter((b) => /\b(def|class)\s+\w+/.test(b));
    return (withDef.length ? withDef[withDef.length - 1] : blocks[blocks.length - 1]).trim();
  }
  const open = text.match(/```(?:python|py)?\s*\n([\s\S]*)$/i);
  if (open) return open[1].trim();
  return text.trim();
}

export function runPython(source, timeoutMs = 20000) {
  return new Promise((resolve) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'llmbench-'));
    const file = path.join(dir, 'main.py');
    fs.writeFileSync(file, source);
    const p = spawn('python3', ['-I', file], { cwd: dir, env: { PATH: process.env.PATH, HOME: dir, PYTHONDONTWRITEBYTECODE: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let killed = false;
    const timer = setTimeout(() => { killed = true; p.kill('SIGKILL'); }, timeoutMs);
    const add = (d) => { out += d; if (out.length > 4000) out = out.slice(-4000); };
    p.stdout.on('data', add); p.stderr.on('data', add);
    const done = (code, extra) => { clearTimeout(timer); fs.rmSync(dir, { recursive: true, force: true }); resolve({ ok: code === 0 && !killed && out.includes('ALL_OK'), out: killed ? 'timeout' : (extra || out.trim()), code }); };
    p.on('close', (code) => done(code));
    p.on('error', (e) => done(-1, String(e)));
  });
}

export const code = {
  id: 'code',
  name: 'Python coding',
  description: `Algorithmic tasks (DP, parsing, graphs, stateful classes) checked against reference implementations on randomized inputs, from medium to LeetCode-hard.`,
  category: 'code',
  color: '#34d399',
  icon: 'code',
  tasks: TASKS,
  build: () =>
    TASKS.map((t) => ({
      id: `code-t${t.tier}-${t.name}`,
      title: t.name,
      tier: t.tier,
      messages: user(`${t.desc}\n\nReturn the complete, self-contained Python 3 code (standard library only) in a single \`\`\`python code block. No tests, no usage examples, no explanation.`),
      grade: async (r) => {
        const src = extractCode(r.content);
        if (!src) return result(0, 'tests pass', 'no code', 'empty answer');
        const run = await runPython(buildHarness(t, src));
        const lines = run.out.split('\n').filter(Boolean);
        return result(run.ok ? 1 : 0, 'tests pass', run.ok ? 'pass' : 'fail', run.ok ? '' : lines.slice(-4).join('\n').slice(0, 500));
      },
    })),
};
