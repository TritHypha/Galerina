// Independent verification of proof-carrying guard certificates.
// Every call reloads pinned artifacts and requests fresh authorization.
import fs from "node:fs";
import { createHash } from "node:crypto";
import { isProxy } from "node:util/types";
import { solveGuardProof } from "./solver.mjs";

const SCHEMA = "galerina.guard-proof.v1";
export const GUARD_PROOF_WASM_PIN = Object.freeze({
  bytes: 2663,
  sha256: "30ed92945f2aa0d5fef4cefe0ee744025f1ca28e2ffab4adbc0ef56ca3aa5a1e",
  imports: 0,
});
const PINS = Object.freeze({
  "src/guard_proof.fungi": "e689ba9cd72e42d782da94c68f53a8c0c3ad83277218a193892357e0e89f28de",
  "wasm/guard_proof.wat": "cd8bf222a4f9e292e81c76dd87bb7c4da5aa1e2c122d644c776e782cf5a8e125",
  "wasm/guard_proof.wasm": "30ed92945f2aa0d5fef4cefe0ee744025f1ca28e2ffab4adbc0ef56ca3aa5a1e"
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
    if (sha256(bytes) !== pin) throw new Error("guard proof artifact pin mismatch");
    captured[name] = bytes;
  }
  const wasm = captured["wasm/guard_proof.wasm"];
  if (wasm.length !== GUARD_PROOF_WASM_PIN.bytes) throw new Error("guard proof artifact size mismatch");
  const module = new WebAssembly.Module(wasm);
  if (WebAssembly.Module.imports(module).length !== 0) throw new Error("guard proof WASM imports are forbidden");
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

function callback(fn, argument) {
  if (typeof fn !== "function" || isProxy(fn)) return -1;
  try {
    const value = fn(argument);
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


// Certificates are bounded trees of plain records, arrays, strings and integers.
function detach(value, depth = 0, budget = { remaining: 1024 }) {
  if (value === undefined) return { state: 0 };
  budget.remaining--;
  if (budget.remaining < 0 || depth > 5) return { state: -1 };
  if (typeof value === "string") return value.length <= 128 ? { state: 1, value } : { state: -1 };
  if (typeof value === "number") return integer(value, I32_MIN, I32_MAX) ? { state: 1, value } : { state: -1 };
  if (value === null || typeof value !== "object" || isProxy(value)) return { state: -1 };
  if (Array.isArray(value)) {
    const items = list(value, 0, 32);
    if (!items) return { state: -1 };
    const out = [];
    let state = 1;
    for (const item of items) {
      const d = detach(item, depth + 1, budget);
      if (d.state === -1) return { state: -1 };
      if (d.state === 0) state = 0;
      out.push(d.value);
    }
    return { state, value: Object.freeze(out) };
  }
  const allowed = ["schema", "binding", "kind", "steps", "inputs", "values", "failure", "range", "corners"];
  const r = record(value, [], allowed);
  if (r.state !== 1) return { state: r.state };
  const out = {};
  let state = 1;
  for (const key of Object.keys(r.value)) {
    const d = detach(r.value[key], depth + 1, budget);
    if (d.state === -1) return { state: -1 };
    if (d.state === 0) state = 0;
    out[key] = d.value;
  }
  return { state, value: Object.freeze(out) };
}

const BINARY = new Map([["add", 1], ["sub", 2], ["mul", 3], ["min", 4], ["max", 5]]);
const FIELDS = new Map([
  ["const", ["op", "value"]],
  ["add", ["op", "left", "right"]],
  ["sub", ["op", "left", "right"]],
  ["mul", ["op", "left", "right"]],
  ["min", ["op", "left", "right"]],
  ["max", ["op", "left", "right"]],
  ["ensure", ["op", "value", "lower", "upper"]],
  ["bounds", ["op", "value", "length"]],
]);

function captureProblem(policy, input) {
  const r = record(input, ["inputs", "nodes", "immutable"]);
  if (r.state !== 1) return { state: r.state };
  let state = 1;
  const combine = v => { state = policy.gpAndK3(state, v); return v; };
  const num = v => {
    if (v === undefined) { combine(0); return 0; }
    if (!integer(v, I32_MIN, I32_MAX)) { combine(-1); return 0; }
    return v;
  };
  const immutable = policy.gpEvidenceK3(r.value.immutable === undefined ? 0 : integer(r.value.immutable, I32_MIN, I32_MAX) ? r.value.immutable : -1);
  combine(immutable);

  const rawInputs = r.value.inputs;
  const rawNodes = r.value.nodes;
  if (rawInputs === undefined || rawNodes === undefined) {
    if (rawInputs !== undefined && !list(rawInputs, 1, 8)) combine(-1);
    if (rawNodes !== undefined && !list(rawNodes, 1, 32)) combine(-1);
    combine(0);
    return { state };
  }
  const inputList = list(rawInputs, 1, 8);
  const nodeList = list(rawNodes, 1, 32);
  if (!inputList || !nodeList) { combine(-1); return { state }; }
  combine(policy.gpShapeK3(inputList.length, nodeList.length));

  const inputs = inputList.map(raw => {
    if (raw === undefined) { combine(0); return Object.freeze([0, 0]); }
    const pair = list(raw, 2, 2);
    if (!pair) { combine(-1); return Object.freeze([0, 0]); }
    const lo = num(pair[0]);
    const hi = num(pair[1]);
    combine(policy.gpIntervalK3(lo, hi));
    return Object.freeze([lo, hi]);
  });

  let guards = 0;
  const nodes = nodeList.map((raw, j) => {
    const head = record(raw, ["op"], ["value", "left", "right", "lower", "upper", "length"]);
    if (head.state !== 1) { combine(head.state); return Object.freeze({}); }
    const op = head.value.op;
    if (typeof op !== "string" || !FIELDS.has(op)) { combine(-1); return Object.freeze({}); }
    const item = record(raw, FIELDS.get(op));
    if (item.state !== 1) { combine(item.state); return Object.freeze({}); }
    const n = { op };
    const available = inputs.length + j;
    for (const field of FIELDS.get(op).slice(1)) {
      const value = num(item.value[field]);
      n[field] = value;
      const reference = field === "left" || field === "right" || (field === "value" && (op === "ensure" || op === "bounds"));
      if (reference) combine(policy.gpReferenceK3(value, available));
    }
    if (op === "ensure") combine(policy.gpIntervalK3(n.lower, n.upper));
    if (op === "bounds") combine(policy.gpLengthK3(n.length));
    if (["add", "sub", "mul", "ensure", "bounds"].includes(op)) guards++;
    return Object.freeze(n);
  });
  combine(policy.gpGuardCountK3(guards));
  if (state !== 1) return { state };
  const problem = Object.freeze({ inputs: Object.freeze(inputs), nodes: Object.freeze(nodes), immutable });
  return { state: 1, problem, immutable, guards, binding: sha256(JSON.stringify([SCHEMA, problem])) };
}

function checkCertificate(policy, captured, input) {
  const head = record(input, ["schema", "binding", "kind"], ["steps", "inputs", "values", "failure"]);
  if (head.state !== 1) return { verified: head.state, binding: 1, kind: "invalid" };
  if (head.value.schema !== SCHEMA || typeof head.value.binding !== "string" || head.value.binding !== captured.binding) {
    return { verified: -1, binding: -1, kind: "invalid", reason: "binding-mismatch" };
  }
  const kind = head.value.kind;
  let state = 1;
  const combine = v => { state = policy.gpAndK3(state, v); };
  const done = () => ({ verified: state, binding: 1, kind });
  const fail = v => { combine(v); return done(); };

  function numbers(raw, min, max) {
    if (raw === undefined) { combine(0); return undefined; }
    const values = list(raw, min, max);
    if (!values) { combine(-1); return undefined; }
    for (const v of values) {
      if (v === undefined) combine(0);
      else if (!integer(v, I32_MIN, I32_MAX)) combine(-1);
    }
    return values.every(v => integer(v, I32_MIN, I32_MAX)) ? values : undefined;
  }

  const { inputs, nodes } = captured.problem;

  if (kind === "inconclusive") {
    const c = record(input, ["schema", "binding", "kind"]);
    return { verified: c.state === 1 ? 0 : c.state, binding: 1, kind };
  }

  if (kind === "safe") {
    const c = record(input, ["schema", "binding", "kind", "steps"]);
    if (c.state !== 1) return fail(c.state);
    if (c.value.steps === undefined) return fail(0);
    const steps = list(c.value.steps, 0, nodes.length);
    if (!steps) return fail(-1);
    const ranges = inputs.map(r => [...r]);
    let checked = 0;
    for (let j = 0; j < steps.length; j++) {
      const n = nodes[j];
      const s = record(steps[j], ["range", "corners"]);
      if (s.state !== 1) return fail(s.state);
      const range = numbers(s.value.range, 2, 2);
      if (!range) return done();
      combine(policy.gpIntervalK3(range[0], range[1]));
      const binary = BINARY.has(n.op);
      const cs = numbers(s.value.corners, binary ? 4 : 0, binary ? 4 : 0);
      if (!cs) return done();

      if (n.op === "const") {
        combine(policy.gpSameK3(n.value, n.value, range[0], range[1]));
      } else if (n.op === "ensure" || n.op === "bounds") {
        const a = ranges[n.value];
        combine(policy.gpSameK3(a[0], a[1], range[0], range[1]));
        if (n.op === "ensure") combine(policy.gpEnsureK3(a[0], a[1], n.lower, n.upper));
        else combine(policy.gpBoundsK3(a[0], a[1], n.length));
      } else {
        const a = ranges[n.left];
        const b = ranges[n.right];
        const op = BINARY.get(n.op);
        combine(policy.gpExactK3(op, a[0], b[0], cs[0]));
        combine(policy.gpExactK3(op, a[0], b[1], cs[1]));
        combine(policy.gpExactK3(op, a[1], b[0], cs[2]));
        combine(policy.gpExactK3(op, a[1], b[1], cs[3]));
        combine(policy.gpHullK3(cs[0], cs[1], cs[2], cs[3], range[0], range[1]));
      }
      ranges.push([...range]);
      checked++;
    }
    combine(policy.gpCoverageK3(checked, nodes.length));
    combine(policy.gpGuardCountK3(captured.guards));
    return { ...done(), ranges: Object.freeze(ranges.map(r => Object.freeze(r))), checked };
  }

  if (kind === "counterexample") {
    const c = record(input, ["schema", "binding", "kind", "inputs", "values", "failure"]);
    if (c.state !== 1) return fail(c.state);
    const assignment = numbers(c.value.inputs, inputs.length, inputs.length);
    const previous = numbers(c.value.values, 0, nodes.length - 1);
    if (!assignment || !previous) return done();
    if (c.value.failure === undefined) return fail(0);
    if (!integer(c.value.failure, I32_MIN, I32_MAX)) return fail(-1);
    const failure = c.value.failure;
    if (policy.gpReferenceK3(failure, inputs.length + nodes.length) !== 1 || failure < inputs.length) return fail(-1);
    const failedIndex = failure - inputs.length;
    if (previous.length !== failedIndex) return fail(-1);

    for (let i = 0; i < inputs.length; i++) {
      combine(policy.gpMemberK3(assignment[i], inputs[i][0], inputs[i][1]));
    }
    const values = [...assignment, ...previous];
    for (let j = 0; j <= failedIndex; j++) {
      const n = nodes[j];
      const last = j === failedIndex;
      const actual = values[inputs.length + j];
      if (n.op === "const") {
        if (last) combine(-1);
        else combine(policy.gpSameK3(n.value, n.value, actual, actual));
      } else if (n.op === "ensure" || n.op === "bounds") {
        const v = values[n.value];
        if (last) {
          if (n.op === "ensure") combine(policy.gpEnsureFailureK3(v, n.lower, n.upper));
          else combine(policy.gpBoundsFailureK3(v, n.length));
        } else {
          combine(policy.gpSameK3(v, v, actual, actual));
          if (n.op === "ensure") combine(policy.gpEnsureK3(v, v, n.lower, n.upper) === 1 ? 1 : -1);
          else combine(policy.gpBoundsK3(v, v, n.length) === 1 ? 1 : -1);
        }
      } else {
        const op = BINARY.get(n.op);
        if (last) combine(policy.gpOverflowK3(op, values[n.left], values[n.right]));
        else combine(policy.gpExactK3(op, values[n.left], values[n.right], actual));
      }
    }
    return done();
  }
  return fail(-1);
}

function execute(input, generate) {
  try {
    const r = record(input, generate ? ["problem", "authorize"] : ["problem", "certificate", "authorize"],
      generate ? ["solve", "signal"] : ["signal"]);
    if (r.state !== 1) return result(r.state, "invalid-request");
    const o = r.value;
    if (typeof o.authorize !== "function" || isProxy(o.authorize)) return result(-1, "invalid-authorizer");
    const policy = loadPolicy();
    const initialAuth = callback(o.authorize, "guard-proof-start");
    const initial = policy.gpAndK3(initialAuth, active(o.signal));
    if (policy.gpExitK3(initial) !== 1) return result(initial, "request-refused");

    const captured = captureProblem(policy, o.problem);
    if (captured.state !== 1) return result(captured.state, "invalid-problem");

    let certificate = o.certificate;
    if (generate) {
      const solve = Object.hasOwn(o, "solve") ? o.solve : solveGuardProof;
      if (solve === undefined) return result(0, "solver-missing");
      if (typeof solve !== "function" || isProxy(solve)) return result(-1, "invalid-solver");
      certificate = solve(captured.problem, captured.binding);
    }

    // Capture a detached certificate so later callbacks cannot change verified evidence.
    const snapshot = detach(certificate);
    if (snapshot.state !== 1) return result(snapshot.state, "invalid-certificate");
    const checked = checkCertificate(policy, captured, snapshot.value);

    const finalAuth = callback(o.authorize, "guard-proof-release");
    const finalPolicy = loadPolicy();
    const finalChecked = checkCertificate(finalPolicy, captured, snapshot.value);
    const verified = finalPolicy.gpAndK3(checked.verified, finalChecked.verified);
    const binding = finalPolicy.gpAndK3(checked.binding, finalChecked.binding);
    const authorized = finalPolicy.gpAndK3(initialAuth, finalAuth);
    const verdict = finalPolicy.gpAdmitK3(verified, binding, captured.immutable, authorized, active(o.signal));
    if (finalPolicy.gpExitK3(verdict) === 1) {
      if (finalChecked.kind === "safe") {
        return result(1, "guards-verified", {
          binding: captured.binding,
          ranges: finalChecked.ranges,
          checked: finalChecked.checked,
          guards: captured.guards,
        });
      }
      if (finalChecked.kind === "counterexample") return result(-1, "verified-counterexample");
    }
    return result(verdict === 1 ? -1 : verdict,
      checked.reason ?? (verdict === 0 ? "certificate-unknown" : "certificate-denied"));
  } catch {
    return result(0, "operation-unresolved");
  }
}

/** Verify a supplied certificate against the caller's guarded program. */
export function verifyGuardCertificate(input) {
  return execute(input, false);
}

/** Ask an untrusted solver for a certificate and independently verify it. */
export function proveGuards(input) {
  return execute(input, true);
}
