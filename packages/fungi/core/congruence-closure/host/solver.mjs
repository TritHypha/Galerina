// Untrusted generator for congruence certificates. The host independently checks every result.
const SCHEMA = "galerina.congruence-closure.v1";

export function solveCongruence(problem, binding) {
  const terms = problem.terms;
  const parent = terms.map((_, i) => i);
  const find = x => {
    while (parent[x] !== x) x = parent[x];
    return x;
  };
  const adjacent = terms.map(() => []);
  function connect(a, b, edge) {
    const first = find(a);
    const second = find(b);
    if (first === second) return false;
    parent[second] = first;
    const item = { a, b, ...edge };
    adjacent[a].push({ to: b, edge: item });
    adjacent[b].push({ to: a, edge: item });
    return true;
  }

  const constants = new Map();
  const symbols = new Map();
  terms.forEach((term, i) => {
    if (term.kind === "let") connect(i, term.target, { rule: "alias" });
    if (term.kind === "constant") {
      if (constants.has(term.value)) connect(constants.get(term.value), i, { rule: "constant" });
      else constants.set(term.value, i);
    }
    if (term.kind === "symbol") {
      if (symbols.has(term.id)) connect(symbols.get(term.id), i, { rule: "symbol" });
      else symbols.set(term.id, i);
    }
  });
  problem.equalities.forEach(([a, b], assumption) => connect(a, b, { rule: "assume", assumption }));

  let changed = true;
  while (changed) {
    changed = false;
    for (let i = 0; i < terms.length; i++) {
      const left = terms[i];
      if (left.kind !== "call") continue;
      for (let j = i + 1; j < terms.length; j++) {
        const right = terms[j];
        if (right.kind !== "call" || left.flow !== right.flow || find(i) === find(j)) continue;
        if (left.args.length === right.args.length && left.args.every((arg, k) => find(arg) === find(right.args[k]))) {
          changed = connect(i, j, { rule: "congruence" }) || changed;
        }
      }
    }
  }

  const steps = [];
  const memo = new Map();
  function add(step) {
    if (steps.length >= 256) throw new RangeError("proof budget exceeded");
    steps.push(step);
    return steps.length - 1;
  }
  function edgeProof(edge) {
    if (edge.proof !== undefined) return edge.proof;
    const base = { rule: edge.rule, left: edge.a, right: edge.b };
    if (edge.rule === "assume") base.assumption = edge.assumption;
    if (edge.rule === "congruence") {
      const left = terms[edge.a];
      const right = terms[edge.b];
      base.premises = left.args.map((arg, k) => prove(arg, right.args[k]));
    }
    edge.proof = add(base);
    return edge.proof;
  }
  function prove(left, right) {
    const key = left + ":" + right;
    if (memo.has(key)) return memo.get(key);
    let result;
    if (left === right) {
      result = add({ rule: "reflexive", left, right });
    } else {
      const previous = new Map([[left, null]]);
      const queue = [left];
      for (let q = 0; q < queue.length && !previous.has(right); q++) {
        const current = queue[q];
        for (const next of adjacent[current]) {
          if (!previous.has(next.to)) {
            previous.set(next.to, { from: current, edge: next.edge });
            queue.push(next.to);
          }
        }
      }
      if (!previous.has(right)) throw new Error("no equality path");
      const path = [];
      for (let current = right; current !== left;) {
        const item = previous.get(current);
        path.unshift({ from: item.from, to: current, edge: item.edge });
        current = item.from;
      }
      for (const item of path) {
        let step = edgeProof(item.edge);
        if (item.edge.a !== item.from) {
          step = add({ rule: "symmetric", premise: step, left: item.from, right: item.to });
        }
        if (result === undefined) result = step;
        else result = add({ rule: "transitive", first: result, second: step, left, right: item.to });
      }
    }
    memo.set(key, result);
    return result;
  }

  const base = { schema: SCHEMA, binding };
  try {
    const groups = new Map();
    terms.forEach((term, i) => {
      const root = find(i);
      if (!groups.has(root)) groups.set(root, { constant: undefined, constantTerm: undefined });
      const group = groups.get(root);
      if (term.kind === "constant") {
        if (group.constantTerm === undefined) {
          group.constant = term.value;
          group.constantTerm = i;
        } else if (group.constant !== term.value && !group.conflict) {
          group.conflict = i;
        }
      }
    });
    for (const group of groups.values()) {
      if (group.conflict !== undefined) {
        const proof = prove(group.constantTerm, group.conflict);
        return { ...base, kind: "inconsistent", steps, conflict: { kind: "constants", proof } };
      }
    }
    for (let i = 0; i < problem.disequalities.length; i++) {
      const [a, b] = problem.disequalities[i];
      if (find(a) === find(b)) {
        const proof = prove(a, b);
        return { ...base, kind: "inconsistent", steps, conflict: { kind: "disequality", index: i, proof } };
      }
    }

    const used = new Set(constants.keys());
    let fresh = 0;
    for (const group of groups.values()) {
      if (group.constantTerm !== undefined) {
        group.value = group.constant;
      } else {
        while (used.has(fresh)) fresh++;
        group.value = fresh;
        used.add(fresh);
      }
    }
    const model = terms.map((_, i) => groups.get(find(i)).value);
    const [left, right] = problem.query;
    if (find(left) !== find(right)) return { ...base, kind: "counterexample", model };
    prove(left, right);
    return { ...base, kind: "equality", steps, model };
  } catch (error) {
    if (error instanceof RangeError) return undefined;
    throw error;
  }
}
