// Untrusted generator for dense K3 and enum switch certificates.
// The host checks every proposal with the independent .fungi policy.
export function solveDenseSwitch(problem, binding) {
  let remaining = problem.tableBudget;
  const lowered = problem.switches.map(s => {
    const keys = s.cases.map(c => c.key);
    const base = Math.min(...keys);
    const span = Math.max(...keys) - base + 1;
    const targets = s.targets.map(t => ({ verdict: t.verdict, value: t.value }));
    if (s.optimization === 1 && s.cases.length >= 2 && span <= 32 && span <= remaining) {
      const table = Array(span).fill(s.fallback);
      for (const c of s.cases) table[c.key - base] = c.target;
      remaining -= span;
      return { op: "br_table", base, table, fallback: s.fallback, targets };
    }
    return {
      op: "linear",
      cases: s.cases.map(c => ({ key: c.key, target: c.target })),
      fallback: s.fallback,
      targets,
    };
  });
  return { schema: "galerina.dense-switch.v1", binding, lowered };
}
