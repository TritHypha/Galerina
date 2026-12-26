// Independent verification of export fingerprints for incremental builds.
// Every call reloads pinned artifacts and requests fresh authorization.
import fs from "node:fs";
import { createHash } from "node:crypto";
import { isProxy } from "node:util/types";
import { solveExportFingerprint } from "./solver.mjs";

const SCHEMA = "galerina.export-fingerprint.v1";
export const EXPORT_FINGERPRINT_WASM_PIN = Object.freeze({
  bytes: 1211,
  sha256: "fa79dc9768e7455328c671d538bf526dc86f863463bb454bdc55a11f2072da02",
  imports: 0,
});
const PINS = Object.freeze({
  "src/export_fingerprint.fungi": "1293ab88b44eae8114c27167ac2b20db308c1d8c89fd5007b5d8daa8dcab0349",
  "wasm/export_fingerprint.wat": "0be5f001457be16fc4a20627cba22d79102927076c9e472243338b837d05795b",
  "wasm/export_fingerprint.wasm": "fa79dc9768e7455328c671d538bf526dc86f863463bb454bdc55a11f2072da02"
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
    if (sha256(bytes) !== pin) throw new Error("export fingerprint artifact pin mismatch");
    captured[name] = bytes;
  }
  const wasm = captured["wasm/export_fingerprint.wasm"];
  if (wasm.length !== EXPORT_FINGERPRINT_WASM_PIN.bytes) throw new Error("export fingerprint artifact size mismatch");
  const module = new WebAssembly.Module(wasm);
  if (WebAssembly.Module.imports(module).length !== 0) throw new Error("export fingerprint WASM imports are forbidden");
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

function active(policy, signal) {
  if (signal === undefined) return policy.efActiveK3(0);
  try {
    return policy.efActiveK3(abortedGetter.call(signal) ? 1 : 0);
  } catch {
    return -1;
  }
}




function freeze(value) {
  if (value !== null && typeof value === "object") {
    for (const key of Object.keys(value)) freeze(value[key]);
    Object.freeze(value);
  }
  return value;
}

const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const digest = v => typeof v === "string" && /^[0-9a-f]{64}$/.test(v);
const identifier = v => typeof v === "string" && /^[A-Za-z_][A-Za-z0-9_]{0,47}$/.test(v) &&
  v !== "__proto__" && v !== "constructor" && v !== "prototype";
const text = (v, max) => typeof v === "string" && v.length <= max && v.isWellFormed() &&
  v.normalize("NFC") === v && !v.includes("\r") && !v.includes("\0");
const chunks = hex => Array.from({ length: 16 }, (_, i) => Number.parseInt(hex.slice(i * 4, i * 4 + 4), 16));
const visibility = f => f.visibility === "exported" ? 1 : f.visibility === "private" ? 2 : 0;
const TYPES = ["Int", "Bool", "Trit", "Verdict"];

function captureProblem(policy, input) {
  let state = 1;
  const combine = v => { state = policy.efAndK3(state, v); return v; };
  const check = (v, valid, fallback) => {
    if (v === undefined) { combine(0); return fallback; }
    if (!valid(v)) { combine(-1); return fallback; }
    return v;
  };
  const name = v => check(v, identifier, "");
  const hash = v => check(v, digest, "");
  const string = (v, max) => check(v, x => text(x, max), "");
  const range = (v, lo, hi) => {
    if (v === undefined) { combine(0); return 0; }
    if (!integer(v, I32_MIN, I32_MAX)) { combine(-1); return 0; }
    combine(policy.efRangeK3(v, lo, hi));
    return v;
  };
  const items = (v, min, max) => {
    if (v === undefined) { combine(0); return []; }
    const out = list(v, min, max);
    if (!out) { combine(-1); return []; }
    combine(policy.efRangeK3(out.length, min, max));
    return out;
  };
  const rec = (v, fields) => {
    const r = record(v, fields);
    if (r.state === -1) { combine(-1); return Object.create(null); }
    combine(r.state);
    return r.value ?? Object.create(null);
  };
  const unique = values => {
    const present = values.filter(v => v !== "");
    combine(policy.efSameK3(present.length, new Set(present).size));
    return values;
  };
  const names = (v, min, max) => unique(items(v, min, max).map(name)).sort(compare);

  const snapshot = raw => {
    const s = rec(raw, ["module", "compiler", "policyVersion", "checked", "flows"]);
    const module = name(s.module);
    const compiler = hash(s.compiler);
    const policyVersion = range(s.policyVersion, 1, I32_MAX);
    const checked = range(s.checked, -1, 1);
    if (s.checked === -1) combine(-1);
    const flows = items(s.flows, 1, 16).map(rawFlow => {
      const f = rec(rawFlow, ["name", "visibility", "params", "returns", "effects", "contract", "inlining", "pure", "body", "calls"]);
      const flowName = name(f.name);
      const vis = check(f.visibility, v => v === "exported" || v === "private", "");
      const params = items(f.params, 0, 8).map(rawParam => {
        const p = rec(rawParam, ["name", "type"]);
        return { name: name(p.name), type: check(p.type, t => TYPES.includes(t), "") };
      });
      unique(params.map(p => p.name));
      const returns = check(f.returns, t => TYPES.includes(t), "");
      const effects = names(f.effects, 0, 8);
      const contract = string(f.contract, 512);
      const inlining = range(f.inlining, -1, 1);
      const pure = range(f.pure, -1, 1);
      const body = string(f.body, 2048);
      const calls = names(f.calls, 0, 16);
      if (k3(f.inlining) && k3(f.pure) && Array.isArray(f.effects)) {
        combine(policy.efInlineK3(inlining, pure, effects.length));
      }
      return { name: flowName, visibility: vis, params, returns, effects, contract, inlining, pure, body, calls };
    });
    unique(flows.map(f => f.name));
    const byName = new Map(flows.map(f => [f.name, f]));
    for (const f of flows) {
      for (const call of f.calls) {
        if (call !== "" && !byName.has(call)) combine(-1);
      }
    }
    flows.sort((a, b) => compare(a.name, b.name));
    return { module, compiler, policyVersion, checked, flows };
  };

  const p = rec(input, ["previous", "current", "consumers"]);
  const previous = snapshot(p.previous);
  const current = snapshot(p.current);
  if (previous.module !== "" && current.module !== "") {
    combine(policy.efSameK3(1, previous.module === current.module ? 1 : 0));
  }
  const previousFlows = new Map(previous.flows.map(f => [f.name, f]));
  const consumers = items(p.consumers, 1, 16).map(raw => {
    const c = rec(raw, ["name", "imports", "artifact", "artifactDigest", "fingerprint"]);
    const consumerName = name(c.name);
    const imports = names(c.imports, 1, 8);
    const artifact = string(c.artifact, 4096);
    const artifactDigest = hash(c.artifactDigest);
    const fingerprint = hash(c.fingerprint);
    for (const imported of imports) {
      if (imported === "") continue;
      const f = previousFlows.get(imported);
      combine(f ? policy.efExportedK3(visibility(f)) : -1);
    }
    if (digest(artifactDigest) && typeof c.artifact === "string" && text(c.artifact, 4096)) {
      combine(compareDigest(policy, sha256(artifact), artifactDigest));
    }
    return { name: consumerName, imports, artifact, artifactDigest, fingerprint };
  });
  unique(consumers.map(c => c.name));
  if (state !== 1) return { state };
  const problem = freeze({ previous, current, consumers });
  return { state: 1, problem, binding: sha256(JSON.stringify([SCHEMA, problem])) };
}

function compareDigest(policy, expected, actual) {
  if (!digest(expected) || !digest(actual)) return -1;
  const a = chunks(expected);
  const b = chunks(actual);
  let v = 1;
  for (let i = 0; i < 16; i++) v = policy.efAndK3(v, policy.efDigestK3(a[i], b[i]));
  return v;
}

function captureCertificate(input) {
  if (input === undefined) return { state: 0 };
  let remaining = 20000;
  let state = 1;
  const fail = Symbol("invalid");
  function copy(v, depth) {
    remaining--;
    if (remaining < 0 || depth > 6) throw fail;
    if (v === undefined) { state = -1; throw fail; }
    if (typeof v === "string") {
      if (v.length > 64) throw fail;
      return v;
    }
    if (Array.isArray(v)) {
      const a = list(v, 0, 16);
      if (!a) throw fail;
      return a.map(x => copy(x, depth + 1));
    }
    const r = record(v, [], ["schema", "binding", "consumers", "name", "previous", "current",
      "previousFingerprint", "currentFingerprint", "action", "flow", "included"]);
    if (r.state !== 1) throw fail;
    const out = Object.create(null);
    for (const key of Object.keys(r.value)) out[key] = copy(r.value[key], depth + 1);
    return out;
  }
  try {
    const value = copy(input, 0);
    const top = record(value, ["schema", "binding", "consumers"]);
    if (top.state !== 1) return { state: top.state };
    if (typeof value.schema !== "string" || typeof value.binding !== "string" || !Array.isArray(value.consumers)) {
      return { state: -1 };
    }
    return { state: 1, value: freeze(value) };
  } catch (e) {
    if (e === fail) return { state: state === 0 ? 0 : -1 };
    throw e;
  }
}

function exact(value, fields) {
  return value !== null && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).length === fields.length && fields.every(f => Object.hasOwn(value, f));
}

// Independently derive the interface visible to one consumer.
function derive(policy, snapshot, imports) {
  const flows = new Map(snapshot.flows.map(f => [f.name, f]));
  const entries = [];
  const content = [];
  let available = 1;
  for (const imported of [...imports].sort(compare)) {
    const root = flows.get(imported);
    if (!root || policy.efExportedK3(visibility(root)) !== 1) {
      available = 2;
      entries.push({ flow: imported, included: [] });
      content.push([imported, "unavailable"]);
      continue;
    }
    const reached = new Set();
    const pending = [imported];
    while (pending.length > 0) {
      const n = pending.pop();
      if (reached.has(n)) continue;
      reached.add(n);
      const f = flows.get(n);
      if (!f) throw new Error("unresolved flow");
      const expansion = policy.efExpandK3(visibility(f), f.inlining);
      if (expansion === 1) {
        for (const call of f.calls) pending.push(call);
      } else if (expansion !== 2) {
        throw new Error("invalid expansion");
      }
    }
    const included = [...reached].sort(compare);
    entries.push({ flow: imported, included });
    const encoded = included.map(n => {
      const f = flows.get(n);
      const expansion = policy.efExpandK3(visibility(f), f.inlining);
      let implementation;
      if (expansion === 1) implementation = [f.body, [...f.calls].sort(compare)];
      else if (expansion === 2) implementation = "interface-only";
      else throw new Error("invalid expansion");
      return [
        f.name,
        f.visibility,
        f.params.map(p => [p.name, p.type]),
        f.returns,
        [...f.effects].sort(compare),
        f.contract,
        f.inlining,
        f.pure,
        implementation,
      ];
    });
    content.push([imported, encoded]);
  }
  const fingerprint = sha256(JSON.stringify([
    "galerina.export-fingerprint.consumer.v1",
    snapshot.module, snapshot.compiler, snapshot.policyVersion, content,
  ]));
  return { entries, fingerprint, available };
}

function sameText(policy, expected, actual) {
  if (typeof expected !== "string" || typeof actual !== "string") return -1;
  return compareDigest(policy, sha256(expected), sha256(actual));
}

function checkEntries(policy, expected, claimed) {
  if (!Array.isArray(claimed)) return -1;
  const coverage = policy.efCoverageK3(claimed.length, expected.length);
  if (coverage !== 1) return coverage;
  let v = 1;
  for (let i = 0; i < expected.length; i++) {
    const e = expected[i];
    const c = claimed[i];
    if (!exact(c, ["flow", "included"]) || !Array.isArray(c.included)) return -1;
    v = policy.efAndK3(v, sameText(policy, e.flow, c.flow));
    const count = policy.efSameK3(c.included.length, e.included.length);
    v = policy.efAndK3(v, count);
    if (count === 1) {
      for (let j = 0; j < e.included.length; j++) {
        v = policy.efAndK3(v, sameText(policy, e.included[j], c.included[j]));
      }
    }
  }
  return v;
}

function checkCertificate(policy, captured, cert) {
  if (cert.schema !== SCHEMA || compareDigest(policy, captured.binding, cert.binding) !== 1) {
    return { verified: -1, binding: -1, reason: "binding-mismatch" };
  }
  const { previous, current, consumers } = captured.problem;
  const denied = (reason, verified = -1) => ({ verified, binding: 1, reason });
  const coverage = policy.efCoverageK3(cert.consumers.length, consumers.length);
  if (coverage !== 1) return denied(coverage === 0 ? "certificate-incomplete" : "certificate-denied", coverage);

  let context = policy.efContextK3(previous.policyVersion, current.policyVersion);
  const compilerBefore = chunks(previous.compiler);
  const compilerAfter = chunks(current.compiler);
  for (let i = 0; i < 16; i++) {
    context = policy.efMergeK3(context, policy.efCompareK3(compilerBefore[i], compilerAfter[i]));
  }
  const checked = policy.efAndK3(previous.checked, current.checked);
  let skipped = 0;
  const plan = [];
  for (let i = 0; i < consumers.length; i++) {
    const consumer = consumers[i];
    const c = cert.consumers[i];
    if (!exact(c, ["name", "previous", "current", "previousFingerprint", "currentFingerprint", "action"])) {
      return denied("certificate-denied");
    }
    const before = derive(policy, previous, consumer.imports);
    const after = derive(policy, current, consumer.imports);
    if (compareDigest(policy, before.fingerprint, consumer.fingerprint) !== 1) {
      return denied("cached-fingerprint-mismatch");
    }
    if (compareDigest(policy, sha256(consumer.artifact), consumer.artifactDigest) !== 1) {
      return denied("cached-artifact-mismatch");
    }
    let v = sameText(policy, consumer.name, c.name);
    v = policy.efAndK3(v, checkEntries(policy, before.entries, c.previous));
    v = policy.efAndK3(v, checkEntries(policy, after.entries, c.current));
    v = policy.efAndK3(v, compareDigest(policy, before.fingerprint, c.previousFingerprint));
    v = policy.efAndK3(v, compareDigest(policy, after.fingerprint, c.currentFingerprint));
    if (v !== 1) return denied(v === 0 ? "certificate-incomplete" : "fingerprint-denied", v);

    const a = chunks(before.fingerprint);
    const b = chunks(after.fingerprint);
    let comparison = 1;
    for (let j = 0; j < 16; j++) {
      comparison = policy.efMergeK3(comparison, policy.efCompareK3(a[j], b[j]));
    }
    const action = policy.efPlanK3(comparison, context, after.available, checked);
    const claimed = c.action === "skip" ? 1 : c.action === "rebuild" ? 2 : 0;
    const verifiedAction = policy.efActionK3(action, claimed);
    if (verifiedAction !== 1) return denied("action-denied", verifiedAction);
    if (action === 1) skipped++;
    plan.push({
      name: consumer.name,
      action: action === 1 ? "skip" : "rebuild",
      previousFingerprint: before.fingerprint,
      currentFingerprint: after.fingerprint,
      artifactDigest: consumer.artifactDigest,
    });
  }
  const report = freeze({
    binding: captured.binding,
    module: current.module,
    compiler: current.compiler,
    policyVersion: current.policyVersion,
    consumers: plan,
    skipped,
    rebuild: consumers.length - skipped,
    advisory: 1,
  });
  return { verified: 1, binding: 1, analysis: policy.efSavedK3(skipped, checked), report };
}

function execute(input, generate) {
  try {
    const r = record(input, generate ? ["problem", "authorize"] : ["problem", "certificate", "authorize"],
      generate ? ["solve", "signal"] : ["signal"]);
    if (r.state !== 1) return result(r.state, "invalid-request");
    const o = r.value;
    if (typeof o.authorize !== "function" || isProxy(o.authorize)) return result(-1, "invalid-authorizer");
    const policy = loadPolicy();
    const initialAuth = callback(o.authorize, "export-fingerprint-start");
    const initial = policy.efAndK3(initialAuth, active(policy, o.signal));
    if (policy.efExitK3(initial) !== 1) return result(initial, "request-refused");

    const captured = captureProblem(policy, o.problem);
    if (captured.state !== 1) return result(captured.state, "invalid-problem");

    let certificate = o.certificate;
    if (generate) {
      const solve = Object.hasOwn(o, "solve") ? o.solve : solveExportFingerprint;
      if (solve === undefined) return result(0, "solver-missing");
      if (typeof solve !== "function" || isProxy(solve)) return result(-1, "invalid-solver");
      certificate = solve(captured.problem, captured.binding);
    }
    const snapshot = captureCertificate(certificate);
    if (snapshot.state !== 1) return result(snapshot.state, "invalid-certificate");
    const checked = checkCertificate(policy, captured, snapshot.value);

    const finalAuth = callback(o.authorize, "export-fingerprint-release");
    const finalPolicy = loadPolicy();
    const finalChecked = checkCertificate(finalPolicy, captured, snapshot.value);
    const verified = finalPolicy.efAndK3(checked.verified, finalChecked.verified);
    const binding = finalPolicy.efAndK3(checked.binding, finalChecked.binding);
    const authorized = finalPolicy.efAndK3(initialAuth, finalAuth);
    const release = finalPolicy.efAdmitK3(verified, binding, authorized, active(finalPolicy, o.signal));
    if (finalPolicy.efExitK3(release) !== 1) {
      return result(release === 1 ? -1 : release,
        verified !== 1 ? (checked.reason ?? "certificate-denied") : "release-refused");
    }
    const analysis = finalPolicy.efAndK3(checked.analysis, finalChecked.analysis);
    if (finalPolicy.efExitK3(analysis) === 1) return result(1, "export-fingerprint-verified", { report: finalChecked.report });
    if (analysis === 0) return result(0, captured.problem.previous.checked === 0 || captured.problem.current.checked === 0 ? "module-check-unknown" : "no-downstream-reuse", { report: finalChecked.report });
    return result(-1, "export-fingerprint-denied");
  } catch {
    return result(0, "operation-unresolved");
  }
}

/** Verify a supplied export fingerprint certificate. */
export function verifyExportFingerprintCertificate(input) {
  return execute(input, false);
}

/** Generate and independently verify an export fingerprint plan. */
export function checkExportFingerprint(input) {
  return execute(input, true);
}
