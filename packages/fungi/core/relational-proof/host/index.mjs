// Independent verification of untrusted relational certificates.
// Every call reloads pinned artifacts and requests fresh authorization.
import fs from "node:fs";
import { createHash } from "node:crypto";
import { isProxy } from "node:util/types";
import { solveRelationalProblem } from "./solver.mjs";

export const RELATIONAL_PROOF_WASM_PIN = Object.freeze({
  bytes: 1572,
  sha256: "c52946c138f94d285c23ec3600be14165a39d6ef10fe06473b530f835a112b41",
  imports: 0,
});
const PINS = Object.freeze({
  "src/relational_proof.fungi": "c981c34a71b873a797c4665f5ed5bee5539678a8081c53e21d12962013815e63",
  "wasm/relational_proof.wat": "48702c291280beacc34d545bf75d87858eefdf235d25617cb13e8c06015d15bd",
  "wasm/relational_proof.wasm": RELATIONAL_PROOF_WASM_PIN.sha256,
});

const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const integer = (v, lo, hi) => typeof v === "number" && Number.isInteger(v) && !Object.is(v, -0) && v >= lo && v <= hi;
const k3 = v => v === 1 || v === 0 || v === -1;
const I32_MIN = -2147483648;
const I32_MAX = 2147483647;

function result(verdict, reason, data = {}) {
  const v = k3(verdict) ? verdict : -1;
  return Object.freeze({ verdict: v, exit: v === 1 ? 1 : -1, reason, runtimeGuard: "retain", ...(v === 1 ? data : {}) });
}

function loadPolicy() {
  const captured = Object.create(null);
  for (const [name, pin] of Object.entries(PINS)) {
    const bytes = fs.readFileSync(new URL("../" + name, import.meta.url));
    if (sha256(bytes) !== pin) throw new Error("relational proof artifact pin mismatch");
    captured[name] = bytes;
  }
  const wasm = captured["wasm/relational_proof.wasm"];
  if (wasm.length !== RELATIONAL_PROOF_WASM_PIN.bytes) throw new Error("relational proof artifact size mismatch");
  const module = new WebAssembly.Module(wasm);
  if (WebAssembly.Module.imports(module).length !== 0) throw new Error("relational proof WASM imports are forbidden");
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

function captureProblem(policy, input) {
  const r = record(input, ["variables", "constraints", "branches", "goal"]);
  if (r.state !== 1) return { state: r.state };
  const { variables } = r.value;
  if (!integer(variables, 1, 16)) return { state: -1 };
  const constraints = list(r.value.constraints, 0, 64);
  const branches = list(r.value.branches, 0, 32);
  if (!constraints || !branches) return { state: -1 };
  const edges = [];
  let state = 1;
  const combine = v => { state = policy.rpAndK3(state, v); };

  function edge(inputEdge) {
    const e = record(inputEdge, ["from", "to", "bound"]);
    if (e.state !== 1) { combine(e.state); return undefined; }
    const { from, to, bound } = e.value;
    if (![from, to, bound].every(v => integer(v, I32_MIN, I32_MAX))) { combine(-1); return undefined; }
    const checked = policy.rpEdgeK3(from, to, bound, variables);
    combine(checked);
    if (checked !== 1) return undefined;
    return Object.freeze({ from, to, bound });
  }

  const capturedConstraints = constraints.map(edge);
  for (const e of capturedConstraints) if (e) edges.push(e);
  const capturedBranches = branches.map(inputBranch => {
    const b = record(inputBranch, ["variable", "relation", "bound"]);
    if (b.state !== 1) { combine(b.state); return undefined; }
    const { variable, relation, bound } = b.value;
    const code = relation === "lt" ? 1 : relation === "le" ? 2 : relation === "gt" ? 3 : relation === "ge" ? 4 : -1;
    if (!integer(variable, I32_MIN, I32_MAX) || !integer(bound, I32_MIN, I32_MAX) || code === -1) {
      combine(-1); return undefined;
    }
    const normalized = policy.rpBranchBound(variable, code, bound, variables);
    if (normalized === I32_MAX) { combine(-1); return undefined; }
    const upper = code === 1 || code === 2;
    edges.push(Object.freeze({ from: upper ? 0 : variable, to: upper ? variable : 0, bound: normalized }));
    return Object.freeze({ variable, relation, bound });
  });
  const goal = edge(r.value.goal);
  if (state !== 1) return { state };
  const problem = Object.freeze({
    variables,
    constraints: Object.freeze(capturedConstraints),
    branches: Object.freeze(capturedBranches),
    goal,
  });
  const canonical = JSON.stringify([
    "galerina.relational-proof.v1",
    variables,
    capturedConstraints.map(e => [e.from, e.to, e.bound]),
    capturedBranches.map(b => [b.variable, b.relation, b.bound]),
    [goal.from, goal.to, goal.bound],
  ]);
  return { state: 1, problem, edges: Object.freeze(edges), binding: sha256(canonical) };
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

function checkCertificate(policy, captured, input) {
  const c = record(input, ["schema", "binding", "kind"], ["path", "values"]);
  if (c.state !== 1) return { verified: c.state, binding: c.state, kind: 1 };
  const cert = c.value;
  const kind = cert.kind === "entailment" ? 1 : cert.kind === "counterexample" ? 2 : cert.kind === "inconsistent" ? 3 : -1;
  const binding = cert.schema === "galerina.relational-proof.v1" && typeof cert.binding === "string" && cert.binding === captured.binding ? 1 : -1;
  const deny = { verified: -1, binding, kind };
  if (kind === -1) return deny;
  const { problem, edges } = captured;
  const { goal, variables } = problem;

  if (kind === 2) {
    if (Object.hasOwn(cert, "path")) return deny;
    if (cert.values === undefined) return { verified: 0, binding, kind };
    const values = list(cert.values, variables, variables);
    if (!values) return deny;
    for (const value of values) {
      if (!integer(value, I32_MIN, I32_MAX) || policy.rpValueK3(value) !== 1) return deny;
    }
    const assignment = [0, ...values];
    let verified = 1;
    for (const e of edges) {
      verified = policy.rpAndK3(verified, policy.rpSatisfiesK3(assignment[e.from], assignment[e.to], e.bound));
    }
    verified = policy.rpAndK3(verified, policy.rpViolatesK3(assignment[goal.from], assignment[goal.to], goal.bound));
    return { verified, binding, kind, values: Object.freeze(values) };
  }

  if (Object.hasOwn(cert, "values")) return deny;
  if (cert.path === undefined) return { verified: 0, binding, kind };
  const path = list(cert.path, kind === 3 ? 1 : 0, 17);
  if (!path) return deny;
  for (const index of path) if (!integer(index, 0, edges.length - 1)) return deny;
  const start = kind === 3 ? edges[path[0]].from : goal.from;
  let current = start;
  let accumulated = 0;
  for (let step = 0; step < path.length; step++) {
    const e = edges[path[step]];
    if (policy.rpStepK3(current, accumulated, step, e.from, e.to, e.bound, variables) !== 1) return deny;
    accumulated = policy.rpSum(accumulated, e.bound);
    if (accumulated === I32_MAX) return deny;
    current = e.to;
  }
  const verified = kind === 1
    ? policy.rpEntailK3(current, accumulated, path.length, goal.to, goal.bound, variables)
    : policy.rpCycleK3(start, current, accumulated, path.length, variables);
  return { verified, binding, kind, path: Object.freeze(path), accumulated };
}

function execute(input, generate) {
  try {
    const r = record(input, generate ? ["problem", "authorize"] : ["problem", "certificate", "authorize"],
      generate ? ["signal", "solve"] : ["signal"]);
    if (r.state !== 1) return result(r.state, "invalid-request");
    const o = r.value;
    if (typeof o.authorize !== "function" || isProxy(o.authorize)) return result(-1, "invalid-authorizer");
    const policy = loadPolicy();
    const initialAuth = authorization(o.authorize, "relational-proof-start");
    const initial = policy.rpAndK3(initialAuth, active(o.signal));
    if (policy.rpExitK3(initial) !== 1) return result(initial, "request-refused");
    const captured = captureProblem(policy, o.problem);
    if (captured.state !== 1) return result(captured.state, "invalid-problem");

    let certificate = o.certificate;
    if (generate) {
      const solve = Object.hasOwn(o, "solve") ? o.solve : solveRelationalProblem;
      if (typeof solve !== "function" || isProxy(solve)) return result(-1, "invalid-solver");
      certificate = solve(captured.problem, captured.binding);
    }
    const checked = checkCertificate(policy, captured, certificate);

    // Reload artifacts and ask for authorization again immediately before release.
    const finalAuth = authorization(o.authorize, "relational-proof-release");
    const finalPolicy = loadPolicy();
    const auth = finalPolicy.rpAndK3(initialAuth, finalAuth);
    const certificateVerdict = finalPolicy.rpCertificateK3(checked.verified, checked.binding, auth, active(o.signal));
    const verdict = finalPolicy.rpAdmitK3(checked.kind, certificateVerdict);
    if (finalPolicy.rpExitK3(verdict) === 1) {
      return result(1, "entailment-verified", {
        binding: captured.binding,
        path: checked.path,
        derivedBound: checked.accumulated,
      });
    }
    if (certificateVerdict === 1 && checked.kind === 2) return result(-1, "verified-counterexample");
    if (certificateVerdict === 1 && checked.kind === 3) return result(-1, "verified-inconsistent-assumptions");
    return result(verdict, verdict === 0 ? "certificate-unknown" : "certificate-denied");
  } catch {
    return result(0, "operation-unresolved");
  }
}

/** Verify a supplied certificate against the caller's problem. */
export function verifyRelationalCertificate(input) {
  return execute(input, false);
}

/** Ask an untrusted solver for a certificate and independently verify it. */
export function proveRelationalProblem(input) {
  return execute(input, true);
}
