// Untrusted generator for GIR scalar-replacement certificates.
// The host checks every proposal with the independent .fungi policy.
export function solveScalarReplacement(problem, binding) {
  const roots = [];
  const escaped = new Set();
  problem.nodes.forEach((n, i) => {
    if (n.op === "record") roots[i] = i;
    else if (["alias", "get", "set", "escape", "release"].includes(n.op)) roots[i] = roots[n.ref];
    if (n.op === "escape") escaped.add(roots[i]);
  });

  const records = [];
  const plans = new Map();
  let used = 0;
  problem.nodes.forEach((n, i) => {
    if (n.op !== "record") return;
    const promote = !escaped.has(i) && n.promotion === 1 && n.fields.length <= 4 &&
      used + n.fields.length <= problem.localBudget;
    const locals = promote ? n.fields.map((_, f) => used + f) : [];
    used += locals.length;
    const entry = { node: i, mode: promote ? 1 : 2, locals };
    records.push(entry);
    plans.set(i, entry);
  });

  const contents = new Map();
  const lowered = problem.nodes.map((n, i) => {
    const root = roots[i];
    const plan = plans.get(root);
    let result = structuredClone(n);
    if (plan && plan.mode === 1) {
      switch (n.op) {
        case "record": result = { op: "split", locals: [...plan.locals], fields: [...n.fields] }; break;
        case "alias": result = { op: "erase" }; break;
        case "get": result = { op: "local.get", local: plan.locals[n.field], source: contents.get(root)[n.field] }; break;
        case "set": result = { op: "local.set", local: plan.locals[n.field], value: n.value }; break;
        case "release": result = { op: "clear", locals: [...plan.locals] }; break;
      }
    }
    if (n.op === "record") contents.set(i, [...n.fields]);
    if (n.op === "set") contents.get(root)[n.field] = n.value;
    return result;
  });
  return { schema: "galerina.scalar-replacement.v1", binding, records, lowered, outputs: [...problem.outputs] };
}
