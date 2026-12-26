// Untrusted bounded solver for general linear integer constraints.
// Its output has no authority until host/index.mjs independently checks it.

const SCHEMA = "galerina.linear-proof.v1";

function normalizeOne(c) {
  const upper = { coeffs: [...c.coeffs], bound: c.bound };
  const lower = { coeffs: c.coeffs.map(v => v === 0 ? 0 : -v), bound: c.bound === 0 ? 0 : -c.bound };
  if (c.relation === "lt") return [{ ...upper, bound: upper.bound - 1 }];
  if (c.relation === "le") return [upper];
  if (c.relation === "gt") return [{ ...lower, bound: lower.bound - 1 }];
  if (c.relation === "ge") return [lower];
  return [upper, lower];
}

function gcd(a, b) {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x;
}

const keyOf = n => JSON.stringify(n.coeffs);
const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

export function solveLinearProblem(problem, binding) {
  const base = { schema: SCHEMA, binding };
  const assumptions = problem.constraints.flatMap(normalizeOne);
  const goals = normalizeOne(problem.goal);
  const nodes = [];
  const best = new Map();

  function add(node) {
    if (node.coeffs.some(v => v < -512 || v > 512) || node.bound < -10000 || node.bound > 10000) return false;
    const key = keyOf(node);
    const previous = best.get(key);
    if (previous && previous.bound <= node.bound) return false;
    best.set(key, node);
    nodes.push(node);
    return true;
  }

  function derive(parents) {
    const coeffs = new Array(problem.variables).fill(0);
    let bound = 0;
    for (const { node, multiplier } of parents) {
      for (let i = 0; i < coeffs.length; i++) coeffs[i] += node.coeffs[i] * multiplier;
      bound += node.bound * multiplier;
    }
    if (coeffs.some(v => Math.abs(v) > 139264) || Math.abs(bound) > 2720000) return;
    const common = coeffs.reduce((g, v) => gcd(g, v), 0);
    const divisor = common >= 2 && common <= 32 ? common : 1;
    const reduced = coeffs.map(v => v === 0 ? 0 : v / divisor);
    const tightened = Math.floor(bound / divisor);
    const remainder = bound - divisor * tightened;
    add({ coeffs: reduced, bound: tightened === 0 ? 0 : tightened, parents, divisor, remainder });
  }

  assumptions.forEach((c, index) => {
    const node = { coeffs: [...c.coeffs], bound: c.bound, index };
    nodes.push(node);
    const key = keyOf(node);
    const previous = best.get(key);
    if (!previous || c.bound < previous.bound) best.set(key, node);
  });
  for (const node of nodes.slice()) {
    const common = node.coeffs.reduce((g, v) => gcd(g, v), 0);
    if (common >= 2) derive([{ node, multiplier: 1 }]);
  }

  function emit(kind, conclusions) {
    const steps = [];
    const assigned = new Map();
    function visit(node) {
      if (node.index !== undefined) return node.index;
      if (assigned.has(node)) return assigned.get(node);
      const terms = node.parents.map(p => ({ index: visit(p.node), multiplier: p.multiplier })).sort((x, y) => x.index - y.index);
      // The checker assigns derived indices after the original constraints.
      const index = assumptions.length + steps.length;
      steps.push({
        terms,
        divisor: node.divisor,
        coeffs: [...node.coeffs],
        bound: node.bound,
        remainder: node.remainder,
      });
      assigned.set(node, index);
      return index;
    }
    const indices = conclusions.map(visit);
    if (steps.length > 16) return undefined;
    return { ...base, kind, steps, conclusions: indices };
  }

  // Look for directly opposing constraints before releasing an implication.
  function scanInitialPairs() {
    const initial = nodes.slice();
    for (let j = 1; j < initial.length; j++) {
      for (let i = 0; i < j; i++) {
        const a = initial[i];
        const b = initial[j];
        const pivot = a.coeffs.findIndex(v => v !== 0);
        if (pivot < 0) continue;
        const x = a.coeffs[pivot];
        const y = b.coeffs[pivot];
        if (!((x > 0 && y < 0) || (x < 0 && y > 0))) continue;
        const g = gcd(x, y);
        const ma = Math.abs(y) / g;
        const mb = Math.abs(x) / g;
        if (ma <= 16 && mb <= 16 && a.coeffs.every((v, k) => v * ma + b.coeffs[k] * mb === 0)) {
          if (a.bound * ma + b.bound * mb < 0) {
            derive([{ node: a, multiplier: ma }, { node: b, multiplier: mb }]);
          }
        }
      }
    }
  }

  function findProof() {
    const contradiction = nodes.find(n => n.coeffs.every(v => v === 0) && n.bound < 0);
    if (contradiction) {
      const cert = emit("inconsistent", [contradiction]);
      if (cert) return cert;
    }
    const found = [];
    for (const goal of goals) {
      let match = nodes.find(n => same(n.coeffs, goal.coeffs) && n.bound <= goal.bound);
      if (!match && goal.coeffs.every(v => v === 0) && goal.bound >= 0) {
        match = { coeffs: [...goal.coeffs], bound: 0, parents: [], divisor: 1, remainder: 0 };
      }
      if (!match) {
        // A positive multiple of the goal may be available even when its common
        // divisor exceeded the reduction limit.
        for (const n of nodes) {
          for (let factor = 2; factor <= 32 && !match; factor++) {
            if (n.coeffs.every((v, i) => v === factor * goal.coeffs[i]) && Math.floor(n.bound / factor) <= goal.bound) {
              const tightened = Math.floor(n.bound / factor);
              match = {
                coeffs: [...goal.coeffs],
                bound: tightened === 0 ? 0 : tightened,
                parents: [{ node: n, multiplier: 1 }],
                divisor: factor,
                remainder: n.bound - factor * tightened,
              };
            }
          }
          if (match) break;
        }
      }
      if (!match) {
        for (const n of nodes) {
          for (let factor = 2; factor <= 16; factor++) {
            const bound = n.bound * factor;
            if (bound >= -10000 && bound <= 10000 &&
                n.coeffs.every((v, i) => v * factor === goal.coeffs[i]) &&
                bound <= goal.bound) {
              match = {
                coeffs: [...goal.coeffs],
                bound: bound === 0 ? 0 : bound,
                parents: [{ node: n, multiplier: factor }],
                divisor: 1,
                remainder: 0,
              };
              break;
            }
          }
          if (match) break;
        }
      }
      if (!match) return undefined;
      found.push(match);
    }
    return emit("entailment", found);
  }

  function evaluate(c, values) {
    return c.coeffs.reduce((sum, v, i) => sum + v * values[i], 0);
  }

  function counterexample() {
    const candidates = new Set([0, 1, -1, 2, -2, 3, -3, 4, -4]);
    for (const c of [...assumptions, ...goals]) {
      for (const v of [c.bound, c.bound - 1, c.bound + 1, -c.bound, -c.bound - 1, -c.bound + 1]) {
        if (Number.isInteger(v) && v >= -1000 && v <= 1000) candidates.add(v === 0 ? 0 : v);
      }
    }
    const domain = [...candidates];
    const valid = values =>
      assumptions.every(c => evaluate(c, values) <= c.bound) &&
      goals.some(c => evaluate(c, values) > c.bound);
    const values = new Array(problem.variables).fill(0);
    let visited = 0;
    function search(position) {
      if (visited >= 20000) return false;
      if (position === values.length) {
        visited++;
        return valid(values);
      }
      for (const v of domain) {
        values[position] = v;
        if (search(position + 1)) return true;
        if (visited >= 20000) break;
      }
      return false;
    }
    if (search(0)) return { ...base, kind: "counterexample", values: [...values] };
    return undefined;
  }

  scanInitialPairs();
  let proof = findProof();
  if (proof) return proof;

  // Try small combinations of the original constraints directly against each goal.
  // Keep the unreduced combination as well, because the goal may use that scale.
  const initial = nodes.slice(0, 32);
  for (let j = 0; j < initial.length; j++) {
    for (let i = 0; i < j; i++) {
      for (let ma = 1; ma <= 3; ma++) {
        for (let mb = 1; mb <= 3; mb++) {
          const a = initial[i];
          const b = initial[j];
          const coeffs = a.coeffs.map((v, k) => v * ma + b.coeffs[k] * mb);
          const bound = a.bound * ma + b.bound * mb;
          const parents = [{ node: a, multiplier: ma }, { node: b, multiplier: mb }];
          if (goals.some(g => same(g.coeffs, coeffs) && bound <= g.bound)) {
            add({ coeffs, bound: bound === 0 ? 0 : bound, parents, divisor: 1, remainder: 0 });
          } else if (ma === 1 && mb === 1) {
            derive(parents);
          }
        }
      }
    }
  }
  proof = findProof();
  if (proof) return proof;

  // Search a small set of assignments before expanding the derivation pool.
  const quick = counterexample();
  if (quick) return quick;

  let combinations = 0;
  const limit = 240;
  for (let j = 0; j < nodes.length && j < limit; j++) {
    for (let i = 0; i < j; i++) {
      const a = nodes[i];
      const b = nodes[j];
      const pairs = new Map();
      for (let v = 0; v < problem.variables; v++) {
        const x = a.coeffs[v];
        const y = b.coeffs[v];
        if ((x > 0 && y < 0) || (x < 0 && y > 0)) {
          const g = gcd(x, y);
          const ma = Math.abs(y) / g;
          const mb = Math.abs(x) / g;
          if (ma <= 16 && mb <= 16) pairs.set(ma + "," + mb, [ma, mb]);
        }
      }

      if (!pairs.has("1,1")) pairs.set("1,1", [1, 1]);
      for (const [ma, mb] of pairs.values()) {
        if (++combinations > 6000) return undefined;
        derive([{ node: a, multiplier: ma }, { node: b, multiplier: mb }]);
        if (nodes.length >= limit) break;
      }
      if (nodes.length >= limit) break;
    }
    proof = findProof();
    if (proof) return proof;
  }
  return undefined;
}
