// Untrusted generator for selected-flow diagnostic certificates.
// The host checks every proposal with the independent .fungi policy.
export function solveWitnessDiagnostics(problem, binding) {
  const flows = problem.flows;
  const scope = flows.map(f => problem.only === "*" || f.name.startsWith(problem.only) ? 1 : 2);
  for (let i = flows.length - 1; i >= 0; i--) {
    if (scope[i] === 1) for (const d of flows[i].depends) scope[d] = 1;
  }
  const results = flows.map((f, i) => {
    if (scope[i] !== 1) return [];
    return f.obligations.map(o => {
      const v = f.values[o.value];
      let range;
      if (o.kind === "bounds") {
        if (o.length === 0 || v.upper < 0 || v.lower >= o.length) range = -1;
        else if (v.lower < 0 || v.upper >= o.length) range = 0;
        else range = 1;
      } else {
        if (v.upper < o.lower || v.lower > o.upper) range = -1;
        else if (v.lower < o.lower || v.upper > o.upper) range = 0;
        else range = 1;
      }
      const all = [range, v.taint, v.capability];
      if (all.includes(-1)) return -1;
      if (all.includes(0)) return 0;
      return 1;
    });
  });
  return { schema: "galerina.witness-diagnostics.v1", binding, scope, results };
}
