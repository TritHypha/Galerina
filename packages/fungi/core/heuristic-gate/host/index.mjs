// Independent CPU verification of untrusted heuristic search and compute results.
// Every call reloads pinned artifacts and requests fresh authorization.
import fs from "node:fs";
import { createHash, randomBytes } from "node:crypto";
import { isProxy, isPromise } from "node:util/types";
import { referenceHeuristic } from "./heuristic.mjs";

const SCHEMA = "galerina.heuristic-gate.v1";
export const HEURISTIC_GATE_WASM_PIN = Object.freeze({
  bytes: 1582,
  sha256: "80d12226da969579f4696a7a023997c1bff69c88e60b63b6352e3e3c8f65680c",
  imports: 0,
});
const PINS = Object.freeze({
  "src/heuristic_gate.fungi": "7fa138607099dcdaff418e876cf6a206a8faab44ddee309ff71f6809424d09c0",
  "wasm/heuristic_gate.wat": "fe44c15d3bd26510bc6a68133ee3fcc3bc5fc034fd6913903570a93263f14a19",
  "wasm/heuristic_gate.wasm": "80d12226da969579f4696a7a023997c1bff69c88e60b63b6352e3e3c8f65680c"
});

const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const integer = (v, lo, hi) => typeof v === "number" && Number.isInteger(v) && !Object.is(v, -0) && v >= lo && v <= hi;
const k3 = v => v === 1 || v === 0 || v === -1;
const I32_MIN = -2147483648;
const I32_MAX = 2147483647;
const BACKENDS = Object.freeze({ reference: 1, native: 2, simd: 3, gpu: 4 });
const OPERATIONS = Object.freeze({ sort: 1, minimum: 2, matmul: 3 });
const frozen = values => Object.freeze(values);

function result(verdict, reason, data = {}) {
  const v = k3(verdict) ? verdict : -1;
  return Object.freeze({ verdict: v, exit: v === 1 ? 1 : -1, reason, runtimeGuard: "retain", ...(v === 1 ? data : {}) });
}

function loadPolicy() {
  const captured = Object.create(null);
  for (const [name, pin] of Object.entries(PINS)) {
    const bytes = fs.readFileSync(new URL("../" + name, import.meta.url));
    if (sha256(bytes) !== pin) throw new Error("heuristic gate artifact pin mismatch");
    captured[name] = bytes;
  }
  const wasm = captured["wasm/heuristic_gate.wasm"];
  if (wasm.length !== HEURISTIC_GATE_WASM_PIN.bytes) throw new Error("heuristic gate artifact size mismatch");
  const module = new WebAssembly.Module(wasm);
  if (WebAssembly.Module.imports(module).length !== 0) throw new Error("heuristic gate WASM imports are forbidden");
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

function code(table, value) {
  return typeof value === "string" && Object.hasOwn(table, value) ? table[value] : -1;
}

function captureProblem(policy, input) {
  const r = record(input, ["operation"], ["values", "rows", "inner", "columns", "left", "right"]);
  if (r.state !== 1) return { state: r.state };
  const p = r.value;
  const operation = code(OPERATIONS, p.operation);
  if (policy.hgOperationK3(operation) !== 1) return { state: -1 };
  const expected = operation === 3 ? ["operation", "rows", "inner", "columns", "left", "right"] : ["operation", "values"];
  if (Object.keys(p).some(key => !expected.includes(key))) return { state: -1 };

  let state = 1;
  const combine = v => { state = policy.hgAndK3(state, v); };
  function values(inputValues, min, max) {
    if (inputValues === undefined) { combine(0); return undefined; }
    const captured = list(inputValues, min, max);
    if (!captured) { combine(-1); return undefined; }
    for (const value of captured) {
      if (value === undefined) combine(0);
      else if (!integer(value, I32_MIN, I32_MAX)) combine(-1);
      else combine(policy.hgValueK3(value));
    }
    return frozen(captured);
  }

  let problem;
  let canonical;
  if (operation === 3) {
    const { rows, inner, columns } = p;
    for (const dimension of [rows, inner, columns]) {
      if (dimension === undefined) combine(0);
      else if (!integer(dimension, I32_MIN, I32_MAX)) combine(-1);
      else combine(policy.hgDimensionK3(dimension));
    }
    if (state !== 1) return { state };
    const left = values(p.left, rows * inner, rows * inner);
    const right = values(p.right, inner * columns, inner * columns);
    if (state !== 1) return { state };
    problem = Object.freeze({ operation: p.operation, rows, inner, columns, left, right });
    canonical = [SCHEMA, p.operation, rows, inner, columns, left, right];
  } else {
    const vector = values(p.values, 1, 64);
    if (state !== 1) return { state };
    const shape = policy.hgVectorK3(vector.length);
    if (shape !== 1) return { state: shape };
    problem = Object.freeze({ operation: p.operation, values: vector });
    canonical = [SCHEMA, p.operation, vector];
  }
  return { state: 1, problem, binding: sha256(JSON.stringify(canonical)) };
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
const addListener = EventTarget.prototype.addEventListener;
const removeListener = EventTarget.prototype.removeEventListener;
const promiseThen = Promise.prototype.then;

function active(signal) {
  if (signal === undefined) return 1;
  try {
    return abortedGetter.call(signal) ? -1 : 1;
  } catch {
    return -1;
  }
}

function capability(policy, o, backend) {
  if (backend === 1) return policy.hgCapabilityK3(backend, 0);
  if (!Object.hasOwn(o, "capability") || o.capability === undefined) return policy.hgCapabilityK3(backend, 0);
  return policy.hgCapabilityK3(backend, callback(o.capability, o.backend));
}

const CANCELLED = Symbol("cancelled");
function settle(value, signal) {
  if (!isPromise(value)) return Promise.resolve({ value });
  return new Promise((resolve, reject) => {
    let finished = false;
    const finish = (fn, v) => {
      if (finished) return;
      finished = true;
      if (signal !== undefined) removeListener.call(signal, "abort", onAbort);
      fn(v);
    };
    const onAbort = () => finish(resolve, CANCELLED);
    promiseThen.call(value, v => finish(resolve, { value: v }), e => finish(reject, e));
    if (signal !== undefined) {
      addListener.call(signal, "abort", onAbort, { once: true });
      if (active(signal) !== 1) onAbort();
    }
  });
}

function captureBundle(input, challenge) {
  const r = record(input, ["schema", "binding", "nonce", "backend", "output", "checksum"]);
  if (r.state !== 1) return { state: r.state };
  const b = r.value;
  if (b.schema !== SCHEMA || b.binding !== challenge.binding || b.nonce !== challenge.nonce || b.backend !== challenge.backend) {
    return { state: -1, reason: "binding-mismatch" };
  }
  const output = list(b.output, 0, 256);
  if (!output) return { state: -1 };
  for (const value of output) {
    if (value === undefined) return { state: 0 };
    if (!integer(value, I32_MIN, I32_MAX)) return { state: -1 };
  }
  const checksum = sha256(JSON.stringify([b.schema, b.binding, b.nonce, b.backend, output]));
  if (typeof b.checksum !== "string" || b.checksum !== checksum) return { state: -1, reason: "checksum-mismatch" };
  return { state: 1, output: frozen(output), checksum };
}

function verifyOutput(policy, problem, output) {
  const expected = problem.operation === "sort" ? problem.values.length
    : problem.operation === "minimum" ? 1
    : problem.rows * problem.columns;
  if (output.length !== expected) return { verified: -1, checked: 0 };

  let verified = 1;
  let checked = 0;
  let required = expected;
  const combine = v => { verified = policy.hgAndK3(verified, v); };

  if (problem.operation === "sort") {
    const values = problem.values;
    for (let i = 0; i < output.length; i++) {
      const index = output[i];
      const valid = policy.hgIndexK3(index, values.length);
      combine(valid);
      if (valid !== 1) continue;
      for (let j = 0; j < i; j++) {
        if (policy.hgIndexK3(output[j], values.length) === 1) {
          combine(policy.hgDistinctK3(output[j], index));
        }
      }
      if (i > 0 && policy.hgIndexK3(output[i - 1], values.length) === 1) {
        const previous = output[i - 1];
        combine(policy.hgOrderK3(values[previous], previous, values[index], index));
      }
      checked++;
    }
  } else if (problem.operation === "minimum") {
    const values = problem.values;
    const index = output[0];
    const valid = policy.hgIndexK3(index, values.length);
    combine(valid);
    required = values.length;
    if (valid === 1) {
      for (let i = 0; i < values.length; i++) {
        combine(policy.hgMinimumK3(values[index], index, values[i], i));
        checked++;
      }
    }
  } else if (problem.operation === "matmul") {
    for (let i = 0; i < problem.rows; i++) {
      for (let j = 0; j < problem.columns; j++) {
        let sum = 0;
        for (let k = 0; k < problem.inner; k++) {
          sum = policy.hgAccumulate(sum, problem.left[i * problem.inner + k], problem.right[k * problem.columns + j]);
          if (sum === I32_MAX) return { verified: -1, checked };
        }
        const position = i * problem.columns + j;
        combine(policy.hgExactK3(output[position], sum));
        checked++;
      }
    }
  } else {
    return { verified: -1, checked: 0 };
  }
  combine(policy.hgCoverageK3(checked, required));
  return { verified, checked };
}

/** Run an untrusted heuristic and release its output only after independent verification. */
export async function runHeuristic(input) {
  try {
    const r = record(input, ["problem", "backend", "authorize"], ["heuristic", "capability", "signal"]);
    if (r.state !== 1) return result(r.state, "invalid-request");
    const o = r.value;
    if (typeof o.authorize !== "function" || isProxy(o.authorize)) return result(-1, "invalid-authorizer");
    const policy = loadPolicy();
    const initialAuth = callback(o.authorize, "heuristic-gate-start");
    const initial = policy.hgAndK3(initialAuth, active(o.signal));
    if (policy.hgExitK3(initial) !== 1) return result(initial, "request-refused");

    const backend = code(BACKENDS, o.backend);
    if (policy.hgBackendK3(backend) !== 1) return result(-1, "invalid-backend");
    const captured = captureProblem(policy, o.problem);
    if (captured.state !== 1) return result(captured.state, "invalid-problem");

    const initialCapability = capability(policy, o, backend);
    if (policy.hgExitK3(initialCapability) !== 1) return result(initialCapability, "capability-refused");
    if (active(o.signal) !== 1) return result(-1, "request-refused");

    const heuristic = Object.hasOwn(o, "heuristic") ? o.heuristic : (backend === 1 ? referenceHeuristic : undefined);
    if (heuristic === undefined) return result(0, "heuristic-missing");
    if (typeof heuristic !== "function" || isProxy(heuristic)) return result(-1, "invalid-heuristic");

    const challenge = Object.freeze({
      schema: SCHEMA,
      binding: captured.binding,
      nonce: randomBytes(32).toString("hex"),
      backend: o.backend,
    });
    const settled = await settle(heuristic(captured.problem, challenge), o.signal);
    if (settled === CANCELLED || active(o.signal) !== 1) return result(-1, "request-cancelled");
    const produced = settled.value;
    const bundle = captureBundle(produced, challenge);
    if (bundle.state !== 1) return result(bundle.state, bundle.reason ?? "invalid-output-bundle");

    const checked = verifyOutput(policy, captured.problem, bundle.output);

    // The final callbacks may revoke authorization or capability. Reload artifacts afterwards.
    const finalAuth = callback(o.authorize, "heuristic-gate-release");
    const finalCapability = capability(policy, o, backend);
    const finalPolicy = loadPolicy();
    const finalChecked = verifyOutput(finalPolicy, captured.problem, bundle.output);
    const verified = finalPolicy.hgAndK3(checked.verified, finalChecked.verified);
    const authorized = finalPolicy.hgAndK3(initialAuth, finalAuth);
    const capable = finalPolicy.hgAndK3(initialCapability, finalCapability);
    const verdict = finalPolicy.hgAdmitK3(verified, bundle.state, authorized, capable, active(o.signal));
    if (finalPolicy.hgExitK3(verdict) === 1) {
      const data = {
        operation: captured.problem.operation,
        backend: o.backend,
        binding: captured.binding,
        checksum: bundle.checksum,
        output: bundle.output,
        checked: finalChecked.checked,
      };
      if (captured.problem.operation === "sort") {
        return result(1, "heuristic-output-verified", {
          ...data,
          values: frozen(bundle.output.map(index => captured.problem.values[index])),
        });
      }
      if (captured.problem.operation === "minimum") {
        return result(1, "heuristic-output-verified", {
          ...data,
          values: frozen([captured.problem.values[bundle.output[0]]]),
        });
      }
      return result(1, "heuristic-output-verified", { ...data, values: bundle.output });
    }
    return result(verdict, verdict === 0 ? "verification-unknown" : "verification-denied");
  } catch {
    return result(0, "operation-unresolved");
  }
}
