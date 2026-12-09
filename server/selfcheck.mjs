// Validates the benchmark itself: reference solutions must pass their own tests, and a junk
// candidate must fail every one (tests have teeth). Run: node server/selfcheck.mjs
import { code, buildHarness, runPython } from './suites/code.mjs';
let bad = 0;
for (const t of code.tasks) {
  const good = await runPython(buildHarness(t, t.solution || t.ref));
  const kind = t.kind === 'custom' ? t.name : t.name;
  const junk = await runPython(buildHarness(t, t.kind === 'custom' ? `class ${kind}:\n    def __init__(self,*a): pass\n    def __getattr__(self,n): return lambda *a: None\n` : `def ${kind}(*a): return None\n`));
  const okGood = good.ok, okJunk = !junk.ok;
  if (!okGood || !okJunk) bad++;
  console.log(`${okGood && okJunk ? 'OK  ' : 'FAIL'} t${t.tier} ${t.name.padEnd(32)} ref:${okGood ? 'pass' : 'FAIL ' + good.out.slice(-200)}  junk:${okJunk ? 'rejected' : 'ACCEPTED'}`);
}
console.log(bad ? `${bad} task(s) broken` : 'all code tasks validated');
process.exit(bad ? 1 : 0);
