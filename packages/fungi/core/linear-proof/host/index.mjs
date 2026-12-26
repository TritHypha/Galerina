// Independent verification of untrusted linear integer certificates.
// Every call reloads pinned artifacts and requests fresh authorization.
import fs from "node:fs";
import { createHash } from "node:crypto";
import { isProxy } from "node:util/types";
import { solveLinearProblem } from "./solver.mjs";

export const LINEAR_PROOF_WASM_PIN = Object.freeze({
  bytes: 2203,
  sha256: "66565cb5777a0d7147e3617761d594ac4874a6b27a2f00ef37a3eae8c065a00d",
  imports: 0,
});
const PINS = Object.freeze({
  "src/linear_proof.fungi": "58301b4c9de48d89af35128e6a4d519d3609db177d4dfb34ed901043f0dffc4c",
  "wasm/linear_proof.wat": "ec5e5d0c6767fdd71f413cd45cc48031867ab8838125cdbba8faa18d0248f11c",
  "wasm/linear_proof.wasm": LINEAR_PROOF_WASM_PIN.sha256,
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
    if (sha256(bytes) !== pin) throw new Error("linear proof artifact pin mismatch");
    captured[name] = bytes;
  }
  const wasm = captured["wasm/linear_proof.wasm"];
  if (wasm.length !== LINEAR_PROOF_WASM_PIN.bytes) throw new Error("linear proof artifact size mismatch");
  const module = new WebAssembly.Module(wasm);
  if (WebAssembly.Module.imports(module).length !== 0) throw new Error("linear proof WASM imports are forbidden");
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

const RELATIONS = Object.freeze({ lt: 1, le: 2, gt: 3, ge: 4, eq: 5 });

function relationCode(relation) {
  if (typeof relation !== "string" || !Object.hasOwn(RELATIONS, relation)) return -1;
  return RELATIONS[relation];
}

function captureProblem(policy, input) {
  const r = record(input, ["variables", "constraints", "goal"]);
  if (r.state !== 1) return { state: r.state };
  const { variables } = r.value;
  if (!integer(variables, 1, 8)) return { state: -1 };
  const constraints = list(r.value.constraints, 0, 16);
  if (!constraints) return { state: -1 };
  let state = policy.lpShapeK3(variables, constraints.length);
  const combine = v => { state = policy.lpAndK3(state, v); };

  function normalize(c) {
    const codes = c.relation === "eq" ? [2, 4] : [relationCode(c.relation)];
    const rows = [];
    for (const code of codes) {
      const coeffs = c.coeffs.map(v => policy.lpNormalizeCoefficient(code, v));
      const bound = policy.lpNormalizeBound(code, c.bound);
      if (coeffs.includes(I32_MAX) || bound === I32_MAX) { combine(-1); continue; }
      rows.push(Object.freeze({ coeffs: Object.freeze(coeffs), bound }));
    }
    return rows;
  }

  function constraint(inputConstraint) {
    const c = record(inputConstraint, ["coeffs", "relation", "bound"]);
    if (c.state !== 1) { combine(c.state); return undefined; }
    const coeffs = list(c.value.coeffs, variables, variables);
    const { relation, bound } = c.value;
    if (!coeffs || relationCode(relation) === -1 || !integer(bound, I32_MIN, I32_MAX)) {
      combine(-1); return undefined;
    }
    for (const coefficient of coeffs) {
      if (!integer(coefficient, I32_MIN, I32_MAX)) { combine(-1); return undefined; }
      combine(policy.lpInputK3(coefficient, bound));
    }
    return Object.freeze({ coeffs: Object.freeze(coeffs), relation, bound });
  }

  const capturedConstraints = constraints.map(constraint);
  const goal = constraint(r.value.goal);
  if (state !== 1) return { state };
  const assumptions = capturedConstraints.flatMap(normalize);
  const goals = normalize(goal);
  if (state !== 1) return { state };
  const problem = Object.freeze({
    variables,
    constraints: Object.freeze(capturedConstraints),
    goal,
  });
  const encode = c => [c.coeffs, c.relation, c.bound];
  const canonical = JSON.stringify([
    "galerina.linear-proof.v1",
    variables,
    capturedConstraints.map(encode),
    encode(goal),
  ]);
  return {
    state: 1, problem,
    assumptions: Object.freeze(assumptions),
    goals: Object.freeze(goals),
    binding: sha256(canonical),
  };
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
  const c = record(input, ["schema", "binding", "kind"], ["steps", "conclusions", "values"]);
  if (c.state !== 1) return { verified: c.state, binding: c.state, kind: 1 };
  const cert = c.value;
  const kind = cert.kind === "entailment" ? 1 : cert.kind === "counterexample" ? 2 : cert.kind === "inconsistent" ? 3 : -1;
  const binding = cert.schema === "galerina.linear-proof.v1" && typeof cert.binding === "string" && cert.binding === captured.binding ? 1 : -1;
  const deny = { verified: -1, binding, kind };
  const unknown = { verified: 0, binding, kind };
  if (kind === -1) return deny;
  const { problem, assumptions, goals } = captured;
  const { variables } = problem;

  if (kind === 2) {
    if (Object.hasOwn(cert, "steps") || Object.hasOwn(cert, "conclusions")) return deny;
    if (cert.values === undefined) return unknown;
    const values = list(cert.values, variables, variables);
    if (!values) return deny;
    for (const value of values) if (!integer(value, -1000, 1000)) return deny;
    const evaluate = row => {
      let sum = 0;
      for (let i = 0; i < variables; i++) {
        sum = policy.lpEvaluate(sum, row.coeffs[i], values[i]);
        if (sum === I32_MAX) return I32_MAX;
      }
      return sum;
    };
    let verified = 1;
    for (const row of assumptions) {
      const value = evaluate(row);
      if (value === I32_MAX) return deny;
      verified = policy.lpAndK3(verified, policy.lpSatisfiesK3(value, row.bound));
    }
    let violated = -1;
    for (const row of goals) {
      const value = evaluate(row);
      if (value === I32_MAX) return deny;
      if (policy.lpViolatesK3(value, row.bound) === 1) violated = 1;
    }
    verified = policy.lpAndK3(verified, violated);
    return { verified, binding, kind };
  }

  if (Object.hasOwn(cert, "values")) return deny;
  if (cert.steps === undefined || cert.conclusions === undefined) return unknown;
  const steps = list(cert.steps, 0, 16);
  const conclusions = list(cert.conclusions, kind === 1 ? goals.length : 1, kind === 1 ? goals.length : 1);
  if (!steps || !conclusions) return deny;
  const rows = [...assumptions];

  for (const inputStep of steps) {
    const s = record(inputStep, ["terms", "divisor", "coeffs", "bound", "remainder"]);
    if (s.state !== 1) return s.state === 0 ? unknown : deny;
    const { divisor, bound, remainder } = s.value;
    const terms = list(s.value.terms, 0, 16);
    const coeffs = list(s.value.coeffs, variables, variables);
    if (!terms || !coeffs) return deny;
    if (![divisor, bound, remainder, ...coeffs].every(v => integer(v, I32_MIN, I32_MAX))) return deny;

    const combined = new Array(variables).fill(0);
    let combinedBound = 0;
    let previous = -1;
    for (const inputTerm of terms) {
      const t = record(inputTerm, ["index", "multiplier"]);
      if (t.state !== 1) return t.state === 0 ? unknown : deny;
      const { index, multiplier } = t.value;
      if (!integer(index, I32_MIN, I32_MAX) || !integer(multiplier, I32_MIN, I32_MAX)) return deny;
      if (policy.lpReferenceK3(index, rows.length) !== 1) return deny;
      if (index <= previous) return deny;
      previous = index;
      const row = rows[index];
      for (let i = 0; i < variables; i++) {
        combined[i] = policy.lpCombineCoefficient(combined[i], row.coeffs[i], multiplier);
        if (combined[i] === I32_MAX) return deny;
      }
      combinedBound = policy.lpCombineBound(combinedBound, row.bound, multiplier);
      if (combinedBound === I32_MAX) return deny;
    }
    for (let i = 0; i < variables; i++) {
      if (policy.lpDivideCoefficientK3(combined[i], divisor, coeffs[i]) !== 1) return deny;
    }
    if (policy.lpDivideBoundK3(combinedBound, divisor, bound, remainder) !== 1) return deny;
    rows.push(Object.freeze({ coeffs: Object.freeze(coeffs), bound }));
  }

  let verified = 1;
  const derivedBounds = [];
  for (let j = 0; j < conclusions.length; j++) {
    const index = conclusions[j];
    if (!integer(index, I32_MIN, I32_MAX) || policy.lpReferenceK3(index, rows.length) !== 1) return deny;
    const row = rows[index];
    for (let i = 0; i < variables; i++) {
      const expected = kind === 1 ? goals[j].coeffs[i] : 0;
      verified = policy.lpAndK3(verified, policy.lpEntailCoefficientK3(row.coeffs[i], expected));
    }
    const checked = kind === 1
      ? policy.lpEntailBoundK3(row.bound, goals[j].bound)
      : policy.lpContradictionK3(row.bound);
    verified = policy.lpAndK3(verified, checked);
    derivedBounds.push(row.bound);
  }
  return {
    verified, binding, kind,
    conclusions: Object.freeze(conclusions),
    derivedBounds: Object.freeze(derivedBounds),
    stepCount: steps.length,
  };
}

function execute(input, generate) {
  try {
    const r = record(input, generate ? ["problem", "authorize"] : ["problem", "certificate", "authorize"],
      generate ? ["signal", "solve"] : ["signal"]);
    if (r.state !== 1) return result(r.state, "invalid-request");
    const o = r.value;
    if (typeof o.authorize !== "function" || isProxy(o.authorize)) return result(-1, "invalid-authorizer");
    const policy = loadPolicy();
    const initialAuth = authorization(o.authorize, "linear-proof-start");
    const initial = policy.lpAndK3(initialAuth, active(o.signal));
    if (policy.lpExitK3(initial) !== 1) return result(initial, "request-refused");
    const captured = captureProblem(policy, o.problem);
    if (captured.state !== 1) return result(captured.state, "invalid-problem");

    let certificate = o.certificate;
    if (generate) {
      const solve = Object.hasOwn(o, "solve") ? o.solve : solveLinearProblem;
      if (typeof solve !== "function" || isProxy(solve)) return result(-1, "invalid-solver");
      certificate = solve(captured.problem, captured.binding);
    }
    const checked = checkCertificate(policy, captured, certificate);

    // Reload artifacts and ask for authorization again immediately before release.
    const finalAuth = authorization(o.authorize, "linear-proof-release");
    const finalPolicy = loadPolicy();
    const auth = finalPolicy.lpAndK3(initialAuth, finalAuth);
    const certificateVerdict = finalPolicy.lpCertificateK3(checked.verified, checked.binding, auth, active(o.signal));
    const verdict = finalPolicy.lpAdmitK3(checked.kind, certificateVerdict);
    if (finalPolicy.lpExitK3(verdict) === 1) {
      return result(1, "entailment-verified", {
        binding: captured.binding,
        conclusions: checked.conclusions,
        derivedBounds: checked.derivedBounds,
        stepCount: checked.stepCount,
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
export function verifyLinearCertificate(input) {
  return execute(input, false);
}

/** Ask an untrusted solver for a certificate and independently verify it. */
export function proveLinearProblem(input) {
  return execute(input, true);
}
