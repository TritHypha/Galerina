// Untrusted generator for branch-sensitive interval certificates.
const OPS = { "<": 1, "<=": 2, ">": 3, ">=": 4, "==": 5, "!=": 6 };
const INVERSE = { 1: 4, 2: 3, 3: 2, 4: 1, 5: 6, 6: 5 };
const SWAP = { 1: 3, 2: 4, 3: 1, 4: 2, 5: 5, 6: 6 };

export function compare(op, left, right) {
  switch (op) {
    case "<": return left < right;
    case "<=": return left <= right;
    case ">": return left > right;
    case ">=": return left >= right;
    case "==": return left === right;
    case "!=": return left !== right;
    default: return false;
  }
}

function narrow([lower, upper], op, [otherLower, otherUpper]) {
  let lo = lower;
  let hi = upper;
  if (op === 1) hi = Math.min(hi, otherUpper - 1);
  if (op === 2 || op === 5) hi = Math.min(hi, otherUpper);
  if (op === 3) lo = Math.max(lo, otherLower + 1);
  if (op === 4 || op === 5) lo = Math.max(lo, otherLower);
  if (op === 6 && otherLower === otherUpper) {
    if (lo === otherLower) lo += 1;
    if (hi === otherLower) hi -= 1;
  }
  return lo > hi ? undefined : [lo, hi];
}

function apply(state, condition) {
  const op = condition.branch ? OPS[condition.op] : INVERSE[OPS[condition.op]];
  const next = state.map(interval => [...interval]);
  const left = condition.left;
  if (Object.hasOwn(condition.right, "variable") && condition.right.variable === left) {
    return [2, 4, 5].includes(op) ? next : undefined;
  }
  const variableRight = Object.hasOwn(condition.right, "variable");
  const other = variableRight ? state[condition.right.variable] : [condition.right.constant, condition.right.constant];
  const a = narrow(state[left], op, other);
  if (a === undefined) return undefined;
  next[left] = a;
  if (variableRight) {
    const b = narrow(other, SWAP[op], state[left]);
    if (b === undefined) return undefined;
    next[condition.right.variable] = b;
  }
  return next;
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function proves(state, obligation) {
  if (obligation.kind === "range") {
    const [lo, hi] = state[obligation.variable];
    return lo >= obligation.lower && hi <= obligation.upper;
  }
  const [lo, hi] = state[obligation.left];
  if (Object.hasOwn(obligation.right, "variable") && obligation.right.variable === obligation.left) {
    return ["<=", ">=", "=="].includes(obligation.op);
  }
  const [a, b] = Object.hasOwn(obligation.right, "variable")
    ? state[obligation.right.variable]
    : [obligation.right.constant, obligation.right.constant];
  switch (obligation.op) {
    case "<": return hi < a;
    case "<=": return hi <= a;
    case ">": return lo > b;
    case ">=": return lo >= b;
    case "==": return lo === hi && a === b && lo === a;
    case "!=": return hi < a || lo > b;
    default: return false;
  }
}

function holds(values, condition) {
  const right = Object.hasOwn(condition.right, "variable") ? values[condition.right.variable] : condition.right.constant;
  return compare(condition.op, values[condition.left], right);
}

function satisfies(values, obligation) {
  if (obligation.kind === "range") {
    const value = values[obligation.variable];
    return value >= obligation.lower && value <= obligation.upper;
  }
  return holds(values, obligation);
}

function findCounterexample(problem, finals) {
  let budget = 4096;
  for (let pathIndex = 0; pathIndex < problem.paths.length; pathIndex++) {
    const state = finals[pathIndex];
    if (state === undefined) continue;
    const pending = problem.obligations.map((o, i) => proves(state, o) ? -1 : i).filter(i => i >= 0);
    if (pending.length === 0) continue;
    const candidates = state.map(([lo, hi], variable) => {
      const values = new Set([lo, hi, lo + 1, hi - 1]);
      const add = value => {
        for (const delta of [-1, 0, 1]) values.add(value + delta);
      };
      for (const condition of [...problem.paths[pathIndex], ...problem.obligations.filter(o => o.kind === "compare")]) {
        if (Object.hasOwn(condition.right, "constant")) add(condition.right.constant);
      }
      for (const obligation of problem.obligations) {
        if (obligation.kind === "range" && obligation.variable === variable) {
          add(obligation.lower);
          add(obligation.upper);
        }
      }
      if (lo <= 0 && hi >= 0) values.add(0);
      return [...values].filter(v => v >= lo && v <= hi).sort((a, b) => a - b);
    });
    let found;
    const values = [];
    function visit(index) {
      if (found !== undefined || budget <= 0) return;
      if (index === candidates.length) {
        budget--;
        if (!problem.paths[pathIndex].every(condition => holds(values, condition) === condition.branch)) return;
        const obligation = pending.find(i => !satisfies(values, problem.obligations[i]));
        if (obligation !== undefined) found = { path: pathIndex, obligation, values: [...values] };
        return;
      }
      for (const value of candidates[index]) {
        if (found !== undefined || budget <= 0) return;
        values.push(value);
        visit(index + 1);
        values.pop();
      }
    }
    visit(0);
    if (found !== undefined) return found;
  }
  return undefined;
}

export function solveBranchNarrowing(problem, binding) {
  const finals = [];
  const paths = problem.paths.map(conditions => {
    let state = problem.variables.map(interval => [...interval]);
    const steps = [];
    for (let round = 0; round < 4 && conditions.length > 0 && state !== undefined; round++) {
      const before = state;
      for (let condition = 0; condition < conditions.length; condition++) {
        state = apply(state, conditions[condition]);
        if (state === undefined) {
          steps.push({ condition, intervals: [] });
          break;
        }
        steps.push({ condition, intervals: state.map(interval => [...interval]) });
      }
      if (state !== undefined && same(before, state)) break;
    }
    finals.push(state);
    return { steps };
  });
  const reachable = finals.filter(state => state !== undefined);
  const base = { schema: "galerina.branch-narrowing.v1", binding };
  if (reachable.length === 0) return { ...base, kind: "unreachable", paths, joined: [] };
  const joined = problem.variables.map((_, i) => [
    Math.min(...reachable.map(state => state[i][0])),
    Math.max(...reachable.map(state => state[i][1])),
  ]);
  if (reachable.every(state => problem.obligations.every(o => proves(state, o)))) {
    return { ...base, kind: "safe", paths, joined };
  }
  const counterexample = findCounterexample(problem, finals);
  if (counterexample !== undefined) return { ...base, kind: "counterexample", paths, joined, counterexample };
  return { ...base, kind: "inconclusive", paths, joined };
}
