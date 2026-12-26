// Untrusted generator for reference-twin differential certificates.
// The host independently checks every proposal with the .fungi policy.
const MIN = -2147483648n;
const MAX = 2147483647n;
const BINARY = new Set(["add", "sub", "mul", "min", "max", "lt"]);

function domainSize(inputs) {
  return inputs.reduce((size, [lo, hi]) => size * (BigInt(hi) - BigInt(lo) + 1n), 1n);
}

export function generateCases(problem) {
  const inputs = problem.reference.contract.inputs;
  const size = domainSize(inputs);
  const budget = problem.budget;
  const out = [];
  const seen = new Set();
  const add = values => {
    if (out.length >= budget) return;
    const key = values.join(",");
    if (!seen.has(key)) {
      seen.add(key);
      out.push([...values]);
    }
  };
  function* enumerate() {
    const current = inputs.map(([lo]) => lo);
    while (true) {
      yield [...current];
      let i = current.length - 1;
      while (i >= 0 && current[i] === inputs[i][1]) {
        current[i] = inputs[i][0];
        i--;
      }
      if (i < 0) return;
      current[i]++;
    }
  }
  if (problem.mode === "exhaustive" && size <= BigInt(budget)) {
    for (const values of enumerate()) out.push(values);
    return out;
  }
  add(inputs.map(([lo]) => lo));
  add(inputs.map(([, hi]) => hi));
  add(inputs.map(([lo, hi]) => lo > 0 ? lo : hi < 0 ? hi : 0));
  for (let i = 0; i < inputs.length; i++) {
    const a = inputs.map(([lo]) => lo);
    a[i] = inputs[i][1];
    add(a);
    const b = inputs.map(([, hi]) => hi);
    b[i] = inputs[i][0];
    add(b);
  }
  let seed = 31n;
  for (let attempt = 0; attempt < budget * 4 && out.length < budget; attempt++) {
    add(inputs.map(([lo, hi]) => {
      seed = (seed * 48271n) % 2147483647n;
      const width = BigInt(hi) - BigInt(lo) + 1n;
      return Number(BigInt(lo) + (seed % width));
    }));
  }
  if (out.length < budget && size <= 256n) {
    for (const values of enumerate()) {
      add(values);
      if (out.length >= budget) break;
    }
  }
  return out;
}

function evaluate(program, inputs) {
  const c = program.contract;
  for (const [left, right] of c.require) {
    if (inputs[left] > inputs[right]) return { status: 8, value: 0, values: [] };
  }
  const slots = [...inputs];
  const values = [];
  const fail = status => ({ status, value: 0, values });
  for (const n of program.nodes) {
    let v;
    if (n.op === "const") {
      v = n.value;
    } else if (BINARY.has(n.op)) {
      const a = BigInt(slots[n.left]);
      const b = BigInt(slots[n.right]);
      let r;
      if (n.op === "add") r = a + b;
      if (n.op === "sub") r = a - b;
      if (n.op === "mul") r = a * b;
      if (n.op === "min") r = a < b ? a : b;
      if (n.op === "max") r = a > b ? a : b;
      if (n.op === "lt") r = a < b ? 1n : -1n;
      if (r < MIN || r > MAX) return fail(2);
      v = Number(r);
    } else if (n.op === "ensure") {
      v = slots[n.value];
      if (v < n.lower || v > n.upper) return fail(3);
    } else if (n.op === "bounds") {
      v = slots[n.value];
      if (v < 0 || v >= n.length) return fail(4);
    } else if (n.op === "select") {
      const condition = slots[n.condition];
      if (condition === 0) return fail(5);
      if (condition !== 1 && condition !== -1) return fail(6);
      v = condition === 1 ? slots[n.left] : slots[n.right];
    } else {
      throw new Error("unsupported operation");
    }
    slots.push(v);
    values.push(v);
  }
  const value = slots[program.result];
  if (value < c.ensure[0] || value > c.ensure[1]) return fail(7);
  return { status: 1, value, values };
}

export function solveReferenceTwin(problem, binding) {
  const cases = [];
  for (const inputs of generateCases(problem)) {
    const reference = evaluate(problem.reference, inputs);
    const candidate = evaluate(problem.candidate, inputs);
    cases.push({ inputs, reference, candidate });
    if (reference.status !== candidate.status || reference.value !== candidate.value ||
        reference.status === 7 || candidate.status === 7) break;
  }
  return { schema: "galerina.reference-twin.v1", binding, cases };
}
