// Untrusted generator for guard certificates. Every certificate is checked independently.
const MIN = -2147483648;
const MAX = 2147483647;
const fit = v => Number.isInteger(v) && v >= MIN && v <= MAX;
const norm = v => v === 0 ? 0 : v;

function apply(op, a, b) {
  switch (op) {
    case "add": return norm(a + b);
    case "sub": return norm(a - b);
    case "mul": return norm(a * b);
    case "min": return Math.min(a, b);
    case "max": return Math.max(a, b);
    default: return undefined;
  }
}

function corners(a, b) {
  return [[a[0], b[0]], [a[0], b[1]], [a[1], b[0]], [a[1], b[1]]];
}

function counterexample(problem, inputs, base) {
  const values = [...inputs];
  for (let j = 0; j < problem.nodes.length; j++) {
    const n = problem.nodes[j];
    let value;
    let failed = false;
    if (n.op === "const") value = n.value;
    else if (n.op === "ensure") {
      value = values[n.value];
      failed = value < n.lower || value > n.upper;
    } else if (n.op === "bounds") {
      value = values[n.value];
      failed = value < 0 || value >= n.length;
    } else {
      value = apply(n.op, values[n.left], values[n.right]);
      failed = !fit(value);
    }
    if (failed) {
      return { ...base, kind: "counterexample", inputs: [...inputs], values: values.slice(inputs.length), failure: inputs.length + j };
    }
    values.push(value);
  }
  return undefined;
}

export function solveGuardProof(problem, binding) {
  const base = { schema: "galerina.guard-proof.v1", binding };
  const ranges = problem.inputs.map(r => [...r]);
  const steps = [];
  let safe = true;
  for (const n of problem.nodes) {
    let range;
    let cs = [];
    if (n.op === "const") range = [n.value, n.value];
    else if (n.op === "ensure" || n.op === "bounds") {
      range = [...ranges[n.value]];
      if (n.op === "ensure" && (range[0] < n.lower || range[1] > n.upper)) safe = false;
      if (n.op === "bounds" && (range[0] < 0 || range[1] >= n.length)) safe = false;
    } else {
      cs = corners(ranges[n.left], ranges[n.right]).map(([a, b]) => apply(n.op, a, b));
      if (!cs.every(fit)) { safe = false; break; }
      range = [Math.min(...cs), Math.max(...cs)];
    }
    ranges.push(range);
    steps.push({ range, corners: cs });
  }
  if (safe) return { ...base, kind: "safe", steps };

  const candidates = problem.inputs.map(([lo, hi]) => {
    const set = new Set([lo, hi]);
    for (const v of [lo + 1, hi - 1, -1, 0, 1]) if (v >= lo && v <= hi) set.add(norm(v));
    return [...set];
  });

  // Try uniform selections first so every endpoint combination is not required
  // before reaching the upper endpoints of a many-input problem.
  const seen = new Set();
  let budget = 512;
  function attempt(inputs) {
    const key = JSON.stringify(inputs);
    if (seen.has(key) || budget <= 0) return undefined;
    seen.add(key);
    budget--;
    return counterexample(problem, inputs, base);
  }
  for (let k = 0; k < 7; k++) {
    const found = attempt(candidates.map(c => c[Math.min(k, c.length - 1)]));
    if (found) return found;
  }
  for (let i = 0; i < candidates.length; i++) {
    for (const v of candidates[i]) {
      const inputs = problem.inputs.map(r => r[0]);
      inputs[i] = v;
      const found = attempt(inputs);
      if (found) return found;
    }
  }
  let seed = 25;
  while (budget > 0) {
    const inputs = problem.inputs.map(([lo, hi], i) => {
      seed = (seed * 48271) % 2147483647;
      if (seed % 2 === 0) return candidates[i][seed % candidates[i].length];
      return norm(lo + (seed % (hi - lo + 1)));
    });
    const before = seen.size;
    const found = attempt(inputs);
    if (found) return found;
    if (seen.size === before) budget--;
  }
  return { ...base, kind: "inconclusive" };
}
