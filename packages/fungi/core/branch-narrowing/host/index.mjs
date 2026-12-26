// Independent verification of untrusted branch-sensitive interval certificates.
// Every call reloads pinned artifacts and requests fresh authorization.
import fs from "node:fs";
import { createHash } from "node:crypto";
import { isProxy } from "node:util/types";
import { solveBranchNarrowing } from "./solver.mjs";

const SCHEMA = "galerina.branch-narrowing.v1";
export const BRANCH_NARROWING_WASM_PIN = Object.freeze({
  bytes: 3112,
  sha256: "12612d3d7f7031a5e7db5a3cc38d00e347d9c505383eba2ead15c06f85715b20",
  imports: 0,
});
const PINS = Object.freeze({
  "src/branch_narrowing.fungi": "f3933c8a4ce378cacdf92c374b05e3877239bfb81c847197d09058a730c3c0a9",
  "wasm/branch_narrowing.wat": "58a52b0f25bfa1aef0b3bedc0e510fbc57e65a5b22ea821b8b27afd01bc7988d",
  "wasm/branch_narrowing.wasm": BRANCH_NARROWING_WASM_PIN.sha256,
});

const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const integer = (v, lo, hi) => typeof v === "number" && Number.isInteger(v) && !Object.is(v, -0) && v >= lo && v <= hi;
const k3 = v => v === 1 || v === 0 || v === -1;
const I32_MIN = -2147483648;
const I32_MAX = 2147483647;
const i32 = v => integer(v, I32_MIN, I32_MAX);

function result(verdict, reason, data = {}) {
  const v = k3(verdict) ? verdict : -1;
  return Object.freeze({ verdict: v, exit: v === 1 ? 1 : -1, reason, runtimeGuard: "retain", ...(v === 1 ? data : {}) });
}

function loadPolicy() {
  const captured = Object.create(null);
  for (const [name, pin] of Object.entries(PINS)) {
    const bytes = fs.readFileSync(new URL("../" + name, import.meta.url));
    if (sha256(bytes) !== pin) throw new Error("branch narrowing artifact pin mismatch");
    captured[name] = bytes;
  }
  const wasm = captured["wasm/branch_narrowing.wasm"];
  if (wasm.length !== BRANCH_NARROWING_WASM_PIN.bytes) throw new Error("branch narrowing artifact size mismatch");
  const module = new WebAssembly.Module(wasm);
  if (WebAssembly.Module.imports(module).length !== 0) throw new Error("branch narrowing WASM imports are forbidden");
  return new WebAssembly.Instance(module, {}).exports;
}

function record(value, required, optional = []) {
  if (value === undefined) return { state: 0 };
  if (value === null || typeof value !== "object" || isProxy(value) || Array.isArray(value)) return { state: -1 };
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return { state: -1 };
  const out = Object.create(null);
  let state = 1;
  for (const key of Reflect.ownKeys(value)) {
    if (typeof key !== "string" || (!required.includes(key) && !optional.includes(key))) return { state: -1 };
    const d = Object.getOwnPropertyDescriptor(value, key);
    if (!d || !("value" in d) || !d.enumerable) return { state: -1 };
    out[key] = d.value;
  }
  for (const key of required) if (!Object.hasOwn(out, key) || out[key] === undefined) state = 0;
  return { state, value: out };
}

function list(value, min, max) {
  if (!Array.isArray(value) || isProxy(value) || Object.getPrototypeOf(value) !== Array.prototype) return undefined;
  const length = Object.getOwnPropertyDescriptor(value, "length").value;
  if (length < min || length > max || Reflect.ownKeys(value).length !== length + 1) return undefined;
  const out = [];
  for (let i = 0; i < length; i++) {
    const d = Object.getOwnPropertyDescriptor(value, String(i));
    if (!d || !("value" in d) || !d.enumerable) return undefined;
    out.push(d.value);
  }
  return out;
}


function authorization(authorize, action) {
  try {
    const value = authorize(action);
    if (value === undefined) return 0;
    return k3(value) ? value : -1;
  } catch {
    return 0;
  }
}

const abortedGetter = Object.getOwnPropertyDescriptor(AbortSignal.prototype, "aborted").get;
function active(signal) {
  if (signal === undefined) return 1;
  try {
    return abortedGetter.call(signal) ? -1 : 1;
  } catch {
    return -1;
  }
}



const OPERATORS = new Map([["<", 1], ["<=", 2], [">", 3], [">=", 4], ["==", 5], ["!=", 6]]);

function captureProblem(policy, input) {
  const r = record(input, ["variables", "paths", "obligations", "immutable"]);
  if (r.state !== 1) return { state: r.state };
  const v = r.value;
  let state = 1;
  const combine = x => { state = policy.bnAndK3(state, x); };
  const immutable = policy.bnEvidenceK3(i32(v.immutable) ? v.immutable : -1);
  combine(immutable);
  const rawVariables = list(v.variables, 1, 16);
  const rawPaths = list(v.paths, 1, 8);
  const rawObligations = list(v.obligations, 1, 16);
  if (!rawVariables || !rawPaths || !rawObligations) return { state: policy.bnAndK3(state, -1) };

  function interval(lower, upper) {
    if (!i32(lower) || !i32(upper)) { combine(-1); return Object.freeze([0, 0]); }
    combine(policy.bnIntervalK3(lower, upper));
    return Object.freeze([lower, upper]);
  }
  const variables = rawVariables.map(raw => {
    const values = list(raw, 2, 2);
    if (!values) { combine(-1); return Object.freeze([0, 0]); }
    return interval(values[0], values[1]);
  });
  function variable(value) {
    if (!i32(value)) { combine(-1); return 0; }
    combine(policy.bnIndexK3(value, variables.length));
    return value;
  }
  function comparison(raw, isCondition) {
    const fields = isCondition ? ["left", "op", "right", "branch"] : ["kind", "left", "op", "right"];
    const item = record(raw, fields);
    if (item.state !== 1) { combine(item.state); return Object.freeze({}); }
    const c = item.value;
    const left = variable(c.left);
    if (typeof c.op !== "string" || !OPERATORS.has(c.op)) combine(-1);
    const rightRecord = record(c.right, [], ["constant", "variable"]);
    let right = Object.freeze({ constant: 0 });
    if (rightRecord.state !== 1) combine(rightRecord.state);
    else {
      const keys = Object.keys(rightRecord.value);
      if (keys.length !== 1) combine(-1);
      else if (keys[0] === "constant") {
        if (!i32(rightRecord.value.constant)) combine(-1);
        else right = Object.freeze({ constant: rightRecord.value.constant });
      } else right = Object.freeze({ variable: variable(rightRecord.value.variable) });
    }
    if (isCondition) {
      if (typeof c.branch !== "boolean") combine(-1);
      return Object.freeze({ left, op: c.op, right, branch: c.branch });
    }
    return Object.freeze({ kind: "compare", left, op: c.op, right });
  }
  const paths = rawPaths.map(raw => {
    const conditions = list(raw, 0, 32);
    if (!conditions) { combine(-1); return Object.freeze([]); }
    return Object.freeze(conditions.map(c => comparison(c, true)));
  });
  const obligations = rawObligations.map(raw => {
    const item = record(raw, ["kind"], ["variable", "lower", "upper", "left", "op", "right"]);
    if (item.state !== 1) { combine(item.state); return Object.freeze({}); }
    if (item.value.kind === "compare") return comparison(raw, false);
    if (item.value.kind !== "range") { combine(-1); return Object.freeze({}); }
    const range = record(raw, ["kind", "variable", "lower", "upper"]);
    if (range.state !== 1) { combine(range.state); return Object.freeze({}); }
    const index = variable(range.value.variable);
    const [lower, upper] = interval(range.value.lower, range.value.upper);
    return Object.freeze({ kind: "range", variable: index, lower, upper });
  });
  if (state !== 1) return { state };
  const problem = Object.freeze({
    variables: Object.freeze(variables),
    paths: Object.freeze(paths),
    obligations: Object.freeze(obligations),
    immutable: v.immutable,
  });
  const binding = sha256(JSON.stringify([SCHEMA, problem]));
  return { state: 1, problem, immutable, binding };
}

function intervals(policy, input, count, allowEmpty = false) {
  const values = list(input, allowEmpty ? 0 : count, count);
  if (!values) return undefined;
  if (allowEmpty && values.length === 0) return [];
  if (values.length !== count) return undefined;
  const out = [];
  for (const raw of values) {
    const pair = list(raw, 2, 2);
    if (!pair || !i32(pair[0]) || !i32(pair[1]) || policy.bnIntervalK3(pair[0], pair[1]) !== 1) return undefined;
    out.push(Object.freeze(pair));
  }
  return Object.freeze(out);
}

function sameInterval(policy, a, b) {
  return policy.bnAndK3(policy.bnSameK3(a[0], b[0]), policy.bnSameK3(a[1], b[1]));
}

function checkStep(policy, previous, condition, next) {
  const and = (a, b) => policy.bnAndK3(a, b);
  const op = policy.bnEffectiveOperator(OPERATORS.get(condition.op), condition.branch ? 1 : 2);
  if (op === 0) return -1;
  const left = condition.left;
  const variableRight = Object.hasOwn(condition.right, "variable");
  const right = variableRight ? condition.right.variable : -1;
  const empty = next.length === 0;

  if (variableRight && right === left) {
    const state = policy.bnSelfState(op, previous[left][0], previous[left][1]);
    if (state === 2) return empty ? 1 : -1;
    if (state !== 1 || empty) return -1;
    let verdict = 1;
    for (let i = 0; i < previous.length; i++) verdict = and(verdict, sameInterval(policy, previous[i], next[i]));
    return verdict;
  }

  const a = previous[left];
  const b = variableRight ? previous[right] : [condition.right.constant, condition.right.constant];
  const reverse = policy.bnSwapOperator(op);
  const leftState = policy.bnNarrowState(op, a[0], a[1], b[0], b[1]);
  const rightState = variableRight ? policy.bnNarrowState(reverse, b[0], b[1], a[0], a[1]) : 1;
  if ((leftState !== 1 && leftState !== 2) || (rightState !== 1 && rightState !== 2)) return -1;
  if (leftState === 2 || rightState === 2) return empty ? 1 : -1;
  if (empty) return -1;

  let verdict = 1;
  verdict = and(verdict, policy.bnLowerK3(op, a[0], a[1], b[0], b[1], next[left][0]));
  verdict = and(verdict, policy.bnUpperK3(op, a[0], a[1], b[0], b[1], next[left][1]));
  if (variableRight) {
    verdict = and(verdict, policy.bnLowerK3(reverse, b[0], b[1], a[0], a[1], next[right][0]));
    verdict = and(verdict, policy.bnUpperK3(reverse, b[0], b[1], a[0], a[1], next[right][1]));
  }
  for (let i = 0; i < previous.length; i++) {
    if (i !== left && i !== right) verdict = and(verdict, sameInterval(policy, previous[i], next[i]));
  }
  return verdict;
}

function proveObligation(policy, state, obligation) {
  if (obligation.kind === "range") {
    const [lower, upper] = state[obligation.variable];
    return policy.bnRangeK3(lower, upper, obligation.lower, obligation.upper);
  }
  const op = OPERATORS.get(obligation.op);
  const a = state[obligation.left];
  if (Object.hasOwn(obligation.right, "variable") && obligation.right.variable === obligation.left) {
    const self = policy.bnSelfState(op, a[0], a[1]);
    if (self === 1) return 1;
    if (self === 2) return 0;
    return -1;
  }
  const b = Object.hasOwn(obligation.right, "variable")
    ? state[obligation.right.variable]
    : [obligation.right.constant, obligation.right.constant];
  return policy.bnProveK3(op, a[0], a[1], b[0], b[1]);
}

function concrete(policy, values, condition) {
  const right = Object.hasOwn(condition.right, "variable") ? values[condition.right.variable] : condition.right.constant;
  return policy.bnConcreteK3(OPERATORS.get(condition.op), values[condition.left], right);
}

function checkCounterexample(policy, problem, input) {
  const r = record(input, ["path", "obligation", "values"]);
  if (r.state !== 1) return r.state;
  const c = r.value;
  const and = (a, b) => policy.bnAndK3(a, b);
  if (!i32(c.path) || policy.bnIndexK3(c.path, problem.paths.length) !== 1) return -1;
  if (!i32(c.obligation) || policy.bnIndexK3(c.obligation, problem.obligations.length) !== 1) return -1;
  const values = list(c.values, problem.variables.length, problem.variables.length);
  if (!values || !values.every(i32)) return -1;
  let verdict = 1;
  for (let i = 0; i < values.length; i++) {
    verdict = and(verdict, policy.bnMemberK3(values[i], problem.variables[i][0], problem.variables[i][1]));
  }
  for (const condition of problem.paths[c.path]) {
    const expected = condition.branch ? 1 : 2;
    verdict = and(verdict, policy.bnSameK3(concrete(policy, values, condition), expected));
  }
  const obligation = problem.obligations[c.obligation];
  if (obligation.kind === "range") {
    verdict = and(verdict, policy.bnOutsideK3(values[obligation.variable], obligation.lower, obligation.upper));
  } else {
    verdict = and(verdict, policy.bnSameK3(concrete(policy, values, obligation), 2));
  }
  return verdict;
}

function checkCertificate(policy, captured, input) {
  const c = record(input, ["schema", "binding", "kind"], ["paths", "joined", "counterexample"]);
  if (c.state !== 1) return { verified: c.state, binding: c.state, kind: 1 };
  const cert = c.value;
  const kinds = new Map([["safe", 1], ["counterexample", 2], ["unreachable", 3], ["inconclusive", 4]]);
  const kind = typeof cert.kind === "string" && kinds.has(cert.kind) ? kinds.get(cert.kind) : -1;
  const binding = cert.schema === SCHEMA && typeof cert.binding === "string" && cert.binding === captured.binding ? 1 : -1;
  const done = (verified, joined) => ({ verified, binding, kind, joined });
  if (kind === -1) return done(-1);
  const and = (a, b) => policy.bnAndK3(a, b);
  const p = captured.problem;

  if (!Object.hasOwn(cert, "paths") || !Object.hasOwn(cert, "joined")) return done(0);
  if (kind !== 2 && Object.hasOwn(cert, "counterexample")) return done(-1);

  const paths = list(cert.paths, p.paths.length, p.paths.length);
  if (!paths) return done(-1);
  const finals = [];
  let verified = 1;
  for (let i = 0; i < paths.length; i++) {
    const item = record(paths[i], ["steps"]);
    if (item.state !== 1) return done(item.state);
    const steps = list(item.value.steps, 0, 128);
    if (!steps) return done(-1);
    let state = p.variables;
    let empty = 0;
    for (let j = 0; j < steps.length; j++) {
      if (empty === 1) return done(-1);
      const step = record(steps[j], ["condition", "intervals"]);
      if (step.state !== 1) return done(step.state);
      const s = step.value;
      if (!i32(s.condition) || policy.bnOrderK3(j, p.paths[i].length, s.condition) !== 1) return done(-1);
      const next = intervals(policy, s.intervals, p.variables.length, true);
      if (next === undefined) return done(-1);
      verified = and(verified, checkStep(policy, state, p.paths[i][s.condition], next));
      if (verified !== 1) return done(verified);
      if (next.length === 0) empty = 1;
      state = next;
    }
    verified = and(verified, policy.bnCompleteK3(steps.length, p.paths[i].length, empty));
    if (verified !== 1) return done(verified);
    finals.push(empty === 1 ? undefined : state);
  }

  const reachable = finals.filter(state => state !== undefined);
  if (reachable.length === 0) {
    const joined = list(cert.joined, 0, 0);
    if (!joined || kind !== 3) return done(-1);
    return done(verified);
  }
  if (kind === 3) return done(-1);

  const joined = intervals(policy, cert.joined, p.variables.length);
  if (!joined) return done(-1);
  // Check the enclosing hull through pairwise joins verified by the policy.
  for (let i = 0; i < p.variables.length; i++) {
    let hull = reachable[0][i];
    for (let j = 1; j < reachable.length; j++) {
      const other = reachable[j][i];
      const candidate = j === reachable.length - 1
        ? joined[i]
        : [Math.min(hull[0], other[0]), Math.max(hull[1], other[1])];
      verified = and(verified, policy.bnJoinK3(hull[0], hull[1], other[0], other[1], candidate[0], candidate[1]));
      hull = candidate;
    }
    if (reachable.length === 1) verified = and(verified, sameInterval(policy, hull, joined[i]));
  }
  if (verified !== 1) return done(verified);

  let obligations = 1;
  for (const state of reachable) {
    for (const obligation of p.obligations) obligations = and(obligations, proveObligation(policy, state, obligation));
  }
  if (obligations === -1) return done(-1);
  if (kind === 1) return done(obligations, joined);
  if (obligations !== 0) return done(-1);
  if (kind === 2) return done(checkCounterexample(policy, p, cert.counterexample));
  return done(1);
}

function execute(input, generate) {
  try {
    const r = record(input, generate ? ["problem", "authorize"] : ["problem", "certificate", "authorize"],
      generate ? ["signal", "solve"] : ["signal"]);
    if (r.state !== 1) return result(r.state, "invalid-request");
    const o = r.value;
    if (typeof o.authorize !== "function" || isProxy(o.authorize)) return result(-1, "invalid-authorizer");
    const policy = loadPolicy();
    const initialAuth = authorization(o.authorize, "branch-narrowing-start");
    const initial = policy.bnAndK3(initialAuth, active(o.signal));
    if (policy.bnExitK3(initial) !== 1) return result(initial, "request-refused");
    const captured = captureProblem(policy, o.problem);
    if (captured.state !== 1) return result(captured.state, "invalid-problem");

    let certificate = o.certificate;
    if (generate) {
      const solve = Object.hasOwn(o, "solve") ? o.solve : solveBranchNarrowing;
      if (typeof solve !== "function" || isProxy(solve)) return result(-1, "invalid-solver");
      certificate = solve(captured.problem, captured.binding);
    }
    const checked = checkCertificate(policy, captured, certificate);

    // Reload artifacts and ask for authorization again immediately before release.
    const finalAuth = authorization(o.authorize, "branch-narrowing-release");
    const finalPolicy = loadPolicy();
    const auth = finalPolicy.bnAndK3(initialAuth, finalAuth);
    const certificateVerdict = finalPolicy.bnReleaseK3(checked.verified, checked.binding, captured.immutable, auth, active(o.signal));
    const verdict = finalPolicy.bnAdmitK3(checked.kind, certificateVerdict);
    if (finalPolicy.bnExitK3(verdict) === 1) {
      return result(1, "branch-safety-verified", { binding: captured.binding, joined: checked.joined });
    }
    if (certificateVerdict === 1 && checked.kind === 2) return result(-1, "verified-counterexample");
    if (certificateVerdict === 1 && checked.kind === 3) return result(-1, "verified-unreachable");
    return result(verdict, verdict === 0 ? "certificate-unknown" : "certificate-denied");
  } catch {
    return result(0, "operation-unresolved");
  }
}

/** Verify a supplied certificate against the caller's branch-narrowing problem. */
export function verifyBranchNarrowingCertificate(input) {
  return execute(input, false);
}

/** Ask an untrusted solver for a certificate and independently verify it. */
export function proveBranchNarrowing(input) {
  return execute(input, true);
}
