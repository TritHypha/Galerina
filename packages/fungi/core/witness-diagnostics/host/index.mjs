// Independent verification of prefix-selected checks and witness diagnostics.
// Every call reloads pinned artifacts and requests fresh authorization.
import fs from "node:fs";
import { createHash } from "node:crypto";
import { isProxy } from "node:util/types";
import { solveWitnessDiagnostics } from "./solver.mjs";

const SCHEMA = "galerina.witness-diagnostics.v1";
export const WITNESS_DIAGNOSTICS_WASM_PIN = Object.freeze({
  bytes: 1585,
  sha256: "85b48be9941a88a471b3f6b61512a74ec05c90414e81f593d095f20735300c69",
  imports: 0,
});
const PINS = Object.freeze({
  "src/witness_diagnostics.fungi": "1a4d6dd5008c68bc67f827c486fe06a825f276eb7451cca26013ac166aff13e7",
  "wasm/witness_diagnostics.wat": "9aff6bc0129b287fed99d5766c97cefd15a0a0843f30d600fe357b64fd491220",
  "wasm/witness_diagnostics.wasm": "85b48be9941a88a471b3f6b61512a74ec05c90414e81f593d095f20735300c69"
});

const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const integer = (v, lo, hi) => typeof v === "number" && Number.isInteger(v) && !Object.is(v, -0) && v >= lo && v <= hi;
const k3 = v => v === 1 || v === 0 || v === -1;
const I32_MIN = -2147483648;
const I32_MAX = 2147483647;

function result(verdict, reason, data = {}) {
  const v = k3(verdict) ? verdict : -1;
  return Object.freeze({ verdict: v, exit: v === 1 ? 1 : -1, reason, runtimeGuard: "retain", ...data });
}

function loadPolicy() {
  const captured = Object.create(null);
  for (const [name, pin] of Object.entries(PINS)) {
    const bytes = fs.readFileSync(new URL("../" + name, import.meta.url));
    if (sha256(bytes) !== pin) throw new Error("witness diagnostics artifact pin mismatch");
    captured[name] = bytes;
  }
  const wasm = captured["wasm/witness_diagnostics.wasm"];
  if (wasm.length !== WITNESS_DIAGNOSTICS_WASM_PIN.bytes) throw new Error("witness diagnostics artifact size mismatch");
  const module = new WebAssembly.Module(wasm);
  if (WebAssembly.Module.imports(module).length !== 0) throw new Error("witness diagnostics WASM imports are forbidden");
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


const KINDS = new Map([["require", 1], ["ensure", 2], ["bounds", 3]]);
const RESERVED = new Set([
  "if", "else", "match", "let", "return", "flow", "pure", "secure", "require", "ensure",
  "true", "false", "while", "check", "contract", "invariant", "deny", "ambig", "fault", "trap",
]);

function captureProblem(policy, input, only) {
  let state = 1;
  const combine = v => { state = policy.wdAndK3(state, v); return v; };
  const missing = v => { combine(v === undefined ? 0 : -1); };
  const num = (v, lo = I32_MIN, hi = I32_MAX) => {
    if (integer(v, lo, hi)) return v;
    missing(v);
    return 0;
  };
  const name = (v, prefix = false) => {
    if (typeof v !== "string") { missing(v); return ""; }
    combine(policy.wdCountK3(v.length, 1, 32));
    if (v.length < 1 || v.length > 32) return "";
    for (let i = 0; i < v.length; i++) combine(policy.wdCharK3(v.charCodeAt(i), i));
    if (!prefix && RESERVED.has(v)) combine(-1);
    return v;
  };
  const items = (v, min, max) => {
    if (v === undefined) { combine(0); return []; }
    const out = list(v, min, max);
    if (!out) { combine(-1); return []; }
    combine(policy.wdCountK3(out.length, min, max));
    return out;
  };
  const rec = (v, fields) => {
    const r = record(v, fields);
    if (r.state === -1) { combine(-1); return Object.create(null); }
    combine(r.state);
    return r.value;
  };

  const selector = only === "*" ? "*" : name(only, true);
  const p = rec(input, ["flows"]);
  const rawFlows = items(p.flows, 1, 16);
  const names = new Set();
  const flows = rawFlows.map((raw, i) => {
    const f = rec(raw, ["name", "depends", "values", "obligations"]);
    const flowName = name(f.name);
    if (names.has(flowName)) combine(-1);
    names.add(flowName);
    const depends = items(f.depends, 0, 16).map(d => {
      const value = num(d);
      combine(policy.wdDependencyK3(value, i));
      return value;
    });
    if (new Set(depends).size !== depends.length) combine(-1);
    const valueNames = new Set();
    const values = items(f.values, 0, 16).map(rawValue => {
      const v = rec(rawValue, ["name", "lower", "upper", "taint", "capability"]);
      const valueName = name(v.name);
      if (valueNames.has(valueName)) combine(-1);
      valueNames.add(valueName);
      const lower = num(v.lower);
      const upper = num(v.upper);
      combine(policy.wdIntervalK3(lower, upper));
      const evidence = e => {
        if (e === undefined) return 0;
        if (!integer(e, I32_MIN, I32_MAX)) { combine(-1); return -1; }
        return e;
      };
      const taint = evidence(v.taint);
      const capability = evidence(v.capability);
      // Normalize malformed evidence to denial while preserving missing evidence as unknown.
      const normalize = e => k3(e) ? e : -1;
      return Object.freeze({ name: valueName, lower, upper, taint: normalize(taint), capability: normalize(capability) });
    });
    const obligations = items(f.obligations, 0, 16).map(rawObligation => {
      const h = record(rawObligation, ["kind"], ["value", "lower", "upper", "length"]);
      if (h.state !== 1) { combine(h.state); return Object.freeze({}); }
      const kind = h.value.kind;
      if (typeof kind !== "string" || !KINDS.has(kind)) { combine(-1); return Object.freeze({}); }
      const fields = kind === "bounds" ? ["kind", "value", "length"] : ["kind", "value", "lower", "upper"];
      const o = rec(rawObligation, fields);
      const value = num(o.value);
      combine(policy.wdDependencyK3(value, values.length));
      if (kind === "bounds") {
        const length = num(o.length, 0, I32_MAX);
        return Object.freeze({ kind, value, length });
      }
      const lower = num(o.lower);
      const upper = num(o.upper);
      combine(policy.wdIntervalK3(lower, upper));
      return Object.freeze({ kind, value, lower, upper });
    });
    return Object.freeze({ name: flowName, depends: Object.freeze(depends), values: Object.freeze(values), obligations: Object.freeze(obligations) });
  });
  if (state !== 1) return { state };
  const problem = Object.freeze({ flows: Object.freeze(flows), only: selector });
  return { state: 1, problem, binding: sha256(JSON.stringify([SCHEMA, problem])) };
}

function directMatch(policy, flowName, only) {
  if (only === "*") return 1;
  if (policy.wdPrefixLengthK3(only.length, flowName.length) !== 1) return -1;
  for (let i = 0; i < only.length; i++) {
    if (policy.wdPrefixCharK3(only.charCodeAt(i), flowName.charCodeAt(i), i) !== 1) return -1;
  }
  return 1;
}

function captureCertificate(input) {
  const c = record(input, ["schema", "binding", "scope", "results"]);
  if (c.state !== 1) return { state: c.state };
  if (typeof c.value.schema !== "string" || typeof c.value.binding !== "string") return { state: -1 };
  if (c.value.schema.length > 64 || c.value.binding.length > 64) return { state: -1 };
  const scope = list(c.value.scope, 0, 16);
  const rows = list(c.value.results, 0, 16);
  if (!scope || !rows) return { state: -1 };
  if (!scope.every(v => integer(v, I32_MIN, I32_MAX))) return { state: -1 };
  const results = [];
  for (const row of rows) {
    const values = list(row, 0, 16);
    if (!values || !values.every(v => integer(v, I32_MIN, I32_MAX))) return { state: -1 };
    results.push(Object.freeze(values));
  }
  return {
    state: 1,
    value: Object.freeze({
      schema: c.value.schema, binding: c.value.binding,
      scope: Object.freeze(scope), results: Object.freeze(results),
    }),
  };
}

function literal(n) {
  return n === I32_MIN ? "(-2147483647 - 1)" : String(n);
}

function stub(kind, name, operator, bound) {
  const condition = name + " " + operator + " " + literal(bound);
  if (kind === "ensure") return "ensure " + condition;
  return "require (" + condition + ") {\n  deny: { return -1 }\n  ambig: { return 0 }\n}";
}

function checkCertificate(policy, captured, cert) {
  if (cert.schema !== SCHEMA || cert.binding !== captured.binding) {
    return { verified: -1, binding: -1, reason: "binding-mismatch" };
  }
  const { flows, only } = captured.problem;
  const { scope, results } = cert;
  let verified = policy.wdAndK3(
    policy.wdCoverageK3(scope.length, flows.length),
    policy.wdCoverageK3(results.length, flows.length),
  );
  if (verified !== 1) return { verified, binding: 1, reason: verified === 0 ? "certificate-incomplete" : "certificate-denied" };
  const combine = v => { verified = policy.wdAndK3(verified, v); };

  const direct = flows.map(f => directMatch(policy, f.name, only));
  for (let i = 0; i < flows.length; i++) {
    let supported = -1;
    for (let j = i + 1; j < flows.length; j++) {
      if (scope[j] === 1 && flows[j].depends.includes(i)) supported = 1;
    }
    combine(policy.wdScopeK3(direct[i], supported, scope[i]));
    for (const d of flows[i].depends) combine(policy.wdClosureK3(scope[i], scope[d]));
  }
  if (verified !== 1) return { verified: -1, binding: 1, reason: "scope-denied" };

  let analysis = 1;
  let obligationCount = 0;
  const checked = [];
  const diagnostics = [];
  for (let i = 0; i < flows.length; i++) {
    const f = flows[i];
    if (scope[i] === 2) {
      if (results[i].length !== 0) combine(-1);
      continue;
    }
    const coverage = policy.wdCoverageK3(results[i].length, f.obligations.length);
    combine(coverage);
    if (coverage !== 1) continue;
    checked.push(f.name);
    for (let j = 0; j < f.obligations.length; j++) {
      const o = f.obligations[j];
      const v = f.values[o.value];
      const kind = KINDS.get(o.kind);
      const first = o.kind === "bounds" ? o.length : o.lower;
      const second = o.kind === "bounds" ? 0 : o.upper;
      const range = policy.wdObligationK3(kind, v.lower, v.upper, first, second);
      const actual = policy.wdAndK3(range, policy.wdAndK3(v.taint, v.capability));
      combine(policy.wdClaimK3(actual, results[i][j]));
      analysis = policy.wdAndK3(analysis, actual);
      obligationCount++;
      if (actual === 0) {
        const facts = [];
        const stubs = [];
        if (policy.wdLowerFactK3(kind, v.lower, first) === 1) {
          const required = o.kind === "bounds" ? 0 : o.lower;
          facts.push(Object.freeze({ fact: "lower", actual: v.lower, required }));
          stubs.push(stub(o.kind, v.name, ">=", required));
        }
        if (policy.wdUpperFactK3(kind, v.upper, first, second) === 1) {
          const operator = o.kind === "bounds" ? "<" : "<=";
          const required = o.kind === "bounds" ? o.length : o.upper;
          facts.push(Object.freeze({ fact: "upper", actual: v.upper, required }));
          stubs.push(stub(o.kind, v.name, operator, required));
        }
        if (policy.wdEvidenceFactK3(v.taint) === 1) facts.push(Object.freeze({ fact: "taint", actual: 0 }));
        if (policy.wdEvidenceFactK3(v.capability) === 1) facts.push(Object.freeze({ fact: "capability", actual: 0 }));
        diagnostics.push(Object.freeze({
          flow: f.name, obligation: j, kind: o.kind, value: v.name,
          facts: Object.freeze(facts), stubs: Object.freeze(stubs),
        }));
      } else if (actual === -1) {
        diagnostics.push(Object.freeze({
          flow: f.name, obligation: j, kind: o.kind, value: v.name,
          facts: Object.freeze([]), stubs: Object.freeze([]), denied: 1,
        }));
      }
    }
  }
  const selected = direct.filter(d => d === 1).length;
  analysis = policy.wdAndK3(analysis, policy.wdAndK3(policy.wdNonemptyK3(selected), policy.wdNonemptyK3(obligationCount)));
  const report = Object.freeze({
    binding: captured.binding,
    checked: Object.freeze(checked),
    obligations: obligationCount,
    diagnostics: Object.freeze(diagnostics),
    scope: selected === flows.length ? "all-flows" : "selected-flows",
    advisory: 1,
  });
  return { verified, binding: 1, analysis, report, reason: verified === 0 ? "certificate-incomplete" : "certificate-denied" };
}

function execute(input, generate) {
  try {
    const r = record(input, generate ? ["problem", "only", "authorize"] : ["problem", "only", "certificate", "authorize"],
      generate ? ["solve", "signal"] : ["signal"]);
    if (r.state !== 1) return result(r.state, "invalid-request");
    const o = r.value;
    if (typeof o.authorize !== "function" || isProxy(o.authorize)) return result(-1, "invalid-authorizer");
    const policy = loadPolicy();
    const initialAuth = callback(o.authorize, "witness-diagnostics-start");
    const initial = policy.wdAndK3(initialAuth, active(o.signal));
    if (policy.wdExitK3(initial) !== 1) return result(initial, "request-refused");

    const captured = captureProblem(policy, o.problem, o.only);
    if (captured.state !== 1) return result(captured.state, "invalid-problem");

    let certificate = o.certificate;
    if (generate) {
      const solve = Object.hasOwn(o, "solve") ? o.solve : solveWitnessDiagnostics;
      if (solve === undefined) return result(0, "solver-missing");
      if (typeof solve !== "function" || isProxy(solve)) return result(-1, "invalid-solver");
      certificate = solve(captured.problem, captured.binding);
    }
    const snapshot = captureCertificate(certificate);
    if (snapshot.state !== 1) return result(snapshot.state, "invalid-certificate");
    const checked = checkCertificate(policy, captured, snapshot.value);

    const finalAuth = callback(o.authorize, "witness-diagnostics-release");
    const finalPolicy = loadPolicy();
    const finalChecked = checkCertificate(finalPolicy, captured, snapshot.value);
    const verified = finalPolicy.wdAndK3(checked.verified, finalChecked.verified);
    const binding = finalPolicy.wdAndK3(checked.binding, finalChecked.binding);
    const authorized = finalPolicy.wdAndK3(initialAuth, finalAuth);
    const release = finalPolicy.wdAdmitK3(verified, binding, authorized, active(o.signal));
    if (finalPolicy.wdExitK3(release) !== 1) {
      return result(release === 1 ? -1 : release,
        verified !== 1 ? (checked.reason ?? "certificate-denied") : "release-refused");
    }
    const analysis = finalPolicy.wdAndK3(checked.analysis, finalChecked.analysis);
    if (finalPolicy.wdExitK3(analysis) === 1) return result(1, "selected-obligations-verified", { report: finalChecked.report });
    if (analysis === 0) return result(0, "selected-obligations-unknown", { report: finalChecked.report });
    return result(-1, "selected-obligations-denied", { report: finalChecked.report });
  } catch {
    return result(0, "operation-unresolved");
  }
}

/** Verify a supplied diagnostic certificate. */
export function verifyWitnessCertificate(input) {
  return execute(input, false);
}

/** Check flows matching a prefix and their dependencies, or all flows with "*". */
export function checkWitnessDiagnostics(input) {
  return execute(input, true);
}
