// Untrusted bounded difference-constraint solver.
// Its output has no authority until host/index.mjs independently checks it.
// Node 0 is the constant zero; an edge means x[to] - x[from] <= bound.

function normalize(problem) {
  const edges = problem.constraints.map(e => ({ from: e.from, to: e.to, bound: e.bound }));
  for (const b of problem.branches) {
    if (b.relation === "lt") edges.push({ from: 0, to: b.variable, bound: b.bound - 1 });
    if (b.relation === "le") edges.push({ from: 0, to: b.variable, bound: b.bound });
    if (b.relation === "gt") edges.push({ from: b.variable, to: 0, bound: -b.bound - 1 });
    if (b.relation === "ge") edges.push({ from: b.variable, to: 0, bound: -b.bound });
  }
  return edges;
}

function search(edges, nodes, source, virtual) {
  const dist = new Array(nodes).fill(virtual ? 0 : Infinity);
  const prev = new Array(nodes).fill(-1);
  if (!virtual) dist[source] = 0;
  let changed = -1;
  for (let round = 0; round < nodes; round++) {
    changed = -1;
    for (let i = 0; i < edges.length; i++) {
      const e = edges[i];
      if (dist[e.from] !== Infinity && dist[e.from] + e.bound < dist[e.to]) {
        dist[e.to] = dist[e.from] + e.bound;
        prev[e.to] = i;
        changed = e.to;
      }
    }
    if (changed === -1) return { dist, prev, cycle: undefined };
  }
  let node = changed;
  for (let i = 0; i < nodes; i++) node = edges[prev[node]].from;
  const start = node;
  const cycle = [];
  do {
    const index = prev[node];
    cycle.push(index);
    node = edges[index].from;
  } while (node !== start && cycle.length <= nodes);
  cycle.reverse();
  return { dist, prev, cycle };
}

export function solveRelationalProblem(problem, binding) {
  const edges = normalize(problem);
  const nodes = problem.variables + 1;
  const base = { schema: "galerina.relational-proof.v1", binding };
  const all = search(edges, nodes, 0, true);
  if (all.cycle) return { ...base, kind: "inconsistent", path: all.cycle };

  const goal = problem.goal;
  const from = search(edges, nodes, goal.from, false);
  if (from.dist[goal.to] <= goal.bound) {
    const path = [];
    let node = goal.to;
    while (node !== goal.from && path.length <= nodes) {
      const index = from.prev[node];
      if (index < 0) return undefined;
      path.push(index);
      node = edges[index].from;
    }
    path.reverse();
    return { ...base, kind: "entailment", path };
  }

  const negated = [...edges, { from: goal.to, to: goal.from, bound: -goal.bound - 1 }];
  const counter = search(negated, nodes, 0, true);
  if (counter.cycle) return undefined;
  const values = counter.dist.slice(1).map(v => v - counter.dist[0]);
  return { ...base, kind: "counterexample", values };
}
