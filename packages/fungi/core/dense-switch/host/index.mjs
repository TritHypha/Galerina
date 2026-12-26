// Independent verification of dense br_table lowering.
// Every call reloads pinned artifacts and requests fresh authorization.
import fs from "node:fs";
import { createHash } from "node:crypto";
import { isProxy } from "node:util/types";
import { solveDenseSwitch } from "./solver.mjs";

const SCHEMA = "galerina.dense-switch.v1";
export const DENSE_SWITCH_WASM_PIN = Object.freeze({
  bytes: 1505,
  sha256: "e0cfdc16ccffaaa7e09b6ecc4dc98b456ccb40377d202baaf90a5b97875b1146",
  imports: 0,
});
const PINS = Object.freeze({
  "src/dense_switch.fungi": "a0e1043568dd009d33eae197ea4055397e86d07ee519c112a9f1e074b47281b7",
  "wasm/dense_switch.wat": "8efd96b6ee6206a8337c5e8f845e769adf1ea8abb705a3be8393280eb434c9d2",
  "wasm/dense_switch.wasm": "e0cfdc16ccffaaa7e09b6ecc4dc98b456ccb40377d202baaf90a5b97875b1146"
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
    if (sha256(bytes) !== pin) throw new Error("dense switch artifact pin mismatch");
    captured[name] = bytes;
  }
  const wasm = captured["wasm/dense_switch.wasm"];
  if (wasm.length !== DENSE_SWITCH_WASM_PIN.bytes) throw new Error("dense switch artifact size mismatch");
  const module = new WebAssembly.Module(wasm);
  if (WebAssembly.Module.imports(module).length !== 0) throw new Error("dense switch WASM imports are forbidden");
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
  if (signal === undefined) return policy.dsActiveK3(0);
  try {
    return policy.dsActiveK3(abortedGetter.call(signal) ? 1 : 0);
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

function captureProblem(policy, input) {
  let state = 1;
  const combine = v => { state = policy.dsAndK3(state, v); return v; };
  const missing = v => { combine(v === undefined ? 0 : -1); };
  const num = v => {
    if (integer(v, I32_MIN, I32_MAX)) return v;
    missing(v);
    return 0;
  };
  const items = (v, min, max) => {
    if (v === undefined) { combine(0); return []; }
    const out = list(v, min, max);
    if (!out) { combine(-1); return []; }
    combine(policy.dsCountK3(out.length, min, max));
    return out;
  };
  const rec = (v, fields) => {
    const r = record(v, fields);
    if (r.state === -1) { combine(-1); return Object.create(null); }
    combine(r.state);
    return r.value;
  };

  const p = rec(input, ["tableBudget", "switches"]);
  const tableBudget = num(p.tableBudget);
  combine(policy.dsBudgetK3(0, tableBudget));
  const switches = items(p.switches, 1, 8).map(raw => {
    const s = rec(raw, ["kind", "cases", "fallback", "targets", "optimization"]);
    let kind = 0;
    if (s.kind === "k3") kind = 1;
    else if (s.kind === "enum") kind = 2;
    else missing(s.kind);
    const targets = items(s.targets, 1, 32).map(rawTarget => {
      const t = rec(rawTarget, ["verdict", "value"]);
      const verdict = num(t.verdict);
      const value = num(t.value);
      if (t.verdict !== undefined && t.value !== undefined) combine(policy.dsTerminalK3(verdict, value));
      return { verdict, value };
    });
    const target = v => {
      const t = num(v);
      if (v === undefined) return -1;
      return combine(policy.dsTargetK3(t, targets.length)) === 1 ? t : -1;
    };
    const cases = items(s.cases, 1, 32).map(rawCase => {
      const c = rec(rawCase, ["key", "target"]);
      const key = num(c.key);
      const t = target(c.target);
      if (c.key !== undefined && kind !== 0) combine(policy.dsKeyK3(kind, key));
      if (kind === 1 && c.key !== undefined && t >= 0 && targets[t]) combine(policy.dsK3RouteK3(key, targets[t].verdict));
      return { key, target: t };
    });
    for (let i = 0; i < cases.length; i++) {
      for (let j = 0; j < i; j++) combine(policy.dsDistinctK3(cases[i].key, cases[j].key));
    }
    if (kind === 1 && s.cases !== undefined) combine(policy.dsCountK3(cases.length, 3, 3));
    const fallback = target(s.fallback);
    if (fallback >= 0 && kind !== 0 && targets[fallback]) combine(policy.dsFallbackK3(kind, targets[fallback].verdict));
    const optimization = num(s.optimization);
    if (s.optimization !== undefined && !k3(optimization)) combine(-1);

    return { kind: s.kind, cases, fallback, targets, optimization };
  });
  if (state !== 1) return { state };
  const problem = freeze({ tableBudget, switches });
  return { state: 1, problem, binding: sha256(JSON.stringify([SCHEMA, problem])) };
}

function captureCertificate(input) {
  if (input === undefined) return { state: 0 };
  let remaining = 4096;
  let state = 1;
  const fail = Symbol("invalid");
  function copy(v, depth) {
    remaining--;
    if (remaining < 0 || depth > 5) throw fail;
    if (v === undefined) { state = state === -1 ? -1 : 0; throw fail; }
    if (typeof v === "string") {
      if (v.length > 64) throw fail;
      return v;
    }
    if (typeof v === "number") {
      if (!integer(v, I32_MIN, I32_MAX)) throw fail;
      return v;
    }
    if (Array.isArray(v)) {
      const a = list(v, 0, 32);
      if (!a) throw fail;
      return a.map(x => copy(x, depth + 1));
    }
    const r = record(v, [], ["schema", "binding", "lowered", "op", "base", "table", "fallback", "cases", "key", "target", "targets", "verdict", "value"]);
    if (r.state !== 1) throw fail;
    const out = {};
    for (const key of Object.keys(r.value)) {
      if (r.value[key] === undefined) { state = 0; throw fail; }
      out[key] = copy(r.value[key], depth + 1);
    }
    return out;
  }
  try {
    const value = copy(input, 0);
    const top = record(value, ["schema", "binding", "lowered"]);
    if (top.state !== 1) return { state: top.state };
    if (typeof value.schema !== "string" || typeof value.binding !== "string") return { state: -1 };
    if (!Array.isArray(value.lowered)) return { state: -1 };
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

function uleb(n) {
  const out = [];
  do {
    let b = n & 0x7f;
    n = Math.floor(n / 128);
    if (n !== 0) b |= 0x80;
    out.push(b);
  } while (n !== 0);
  return out;
}

function sleb(n) {
  const out = [];
  for (;;) {
    const b = n & 0x7f;
    n >>= 7;
    if ((n === 0 && (b & 0x40) === 0) || (n === -1 && (b & 0x40) !== 0)) {
      out.push(b);
      return out;
    }
    out.push(b | 0x80);
  }
}

// Encode only verified lowerings. Each exported function returns [verdict, value].
function encodeWasm(lowered) {
  const section = (id, content) => [id, ...uleb(content.length), ...content];
  const vec = items => [...uleb(items.length), ...items.flat()];
  const constant = n => [0x41, ...sleb(n)];
  const bodies = lowered.map(l => {
    const n = l.targets.length;
    const depth = t => uleb(n - 1 - t);
    const body = [0];
    for (let j = 0; j < n; j++) body.push(0x02, 0x40);
    if (l.op === "br_table") {
      body.push(0x20, 0, ...constant(l.base), 0x6b, 0x0e, ...uleb(l.table.length));
      for (const t of l.table) body.push(...depth(t));
      body.push(...depth(l.fallback));
    } else {
      for (const c of l.cases) {
        body.push(0x20, 0, ...constant(c.key), 0x46, 0x0d, ...depth(c.target));
      }
      body.push(0x0c, ...depth(l.fallback));
    }
    for (let j = n - 1; j >= 0; j--) {
      body.push(0x0b, ...constant(l.targets[j].verdict), ...constant(l.targets[j].value), 0x0f);
    }
    body.push(0x0b);
    return [...uleb(body.length), ...body];
  });
  const exports = lowered.map((_, i) => {
    const name = [...Buffer.from("switch" + i, "ascii")];
    return [...uleb(name.length), ...name, 0, ...uleb(i)];
  });
  const bytes = Buffer.from([
    0, 0x61, 0x73, 0x6d, 1, 0, 0, 0,
    ...section(1, [1, 0x60, 1, 0x7f, 2, 0x7f, 0x7f]),
    ...section(3, vec(lowered.map(() => [0]))),
    ...section(7, vec(exports)),
    ...section(10, vec(bodies)),
  ]);
  if (!WebAssembly.validate(bytes)) throw new Error("invalid lowered WASM");
  return bytes;
}

function checkCertificate(policy, captured, cert) {
  if (cert.schema !== SCHEMA || cert.binding !== captured.binding) {
    return { verified: -1, binding: -1, reason: "binding-mismatch" };
  }
  const { problem } = captured;
  let verified = policy.dsCoverageK3(cert.lowered.length, problem.switches.length);
  if (verified !== 1) return { verified, binding: 1, reason: verified === 0 ? "certificate-incomplete" : "certificate-denied" };
  const combine = v => { verified = policy.dsAndK3(verified, v); };
  const same = (expected, actual) => {
    if (!integer(actual, I32_MIN, I32_MAX)) { combine(-1); return; }
    combine(policy.dsSameK3(expected, actual));
  };
  const denied = reason => ({ verified: -1, binding: 1, reason });

  let used = 0;
  let dense = 0;
  const plans = [];
  for (let i = 0; i < problem.switches.length; i++) {
    const s = problem.switches[i];
    const l = cert.lowered[i];
    const keys = s.cases.map(c => c.key);
    const base = Math.min(...keys);
    const span = Math.min(33, Math.max(...keys) - base + 1);
    const plan = policy.dsPlanK3(s.optimization, s.cases.length, span, problem.tableBudget - used);
    if (l === null || typeof l !== "object" || Array.isArray(l)) return denied("lowering-denied");
    const mode = l.op === "br_table" ? 1 : l.op === "linear" ? 2 : 0;
    combine(policy.dsModeK3(plan, mode));
    if (verified !== 1) return denied("plan-denied");

    const fields = mode === 1
      ? ["op", "base", "table", "fallback", "targets"]
      : ["op", "cases", "fallback", "targets"];
    if (!exact(l, fields)) return denied("lowering-denied");
    same(s.fallback, l.fallback);
    if (!Array.isArray(l.targets) || l.targets.length !== s.targets.length) return denied("lowering-denied");
    for (let j = 0; j < s.targets.length; j++) {
      const t = l.targets[j];
      if (!exact(t, ["verdict", "value"])) return denied("lowering-denied");
      same(s.targets[j].verdict, t.verdict);
      same(s.targets[j].value, t.value);
    }

    if (mode === 1) {
      same(base, l.base);
      if (!Array.isArray(l.table) || l.table.length !== span) return denied("lowering-denied");
      let matched = 0;
      for (let slot = 0; slot < l.table.length; slot++) {
        const actual = l.table[slot];
        if (!integer(actual, I32_MIN, I32_MAX)) return denied("lowering-denied");
        combine(policy.dsTargetK3(actual, s.targets.length));
        let expected = s.fallback;
        for (const c of s.cases) {
          if (policy.dsPositionK3(base, slot, c.key) === 1) {
            expected = c.target;
            matched++;
          }
        }
        same(expected, actual);
      }
      same(s.cases.length, matched);
      used += span;
      dense++;
      combine(policy.dsBudgetK3(used, problem.tableBudget));
    } else {
      if (!Array.isArray(l.cases) || l.cases.length !== s.cases.length) return denied("lowering-denied");
      for (let j = 0; j < s.cases.length; j++) {
        const c = l.cases[j];
        if (!exact(c, ["key", "target"])) return denied("lowering-denied");
        same(s.cases[j].key, c.key);
        same(s.cases[j].target, c.target);
      }
    }
    if (verified !== 1) return denied("lowering-denied");

    let reason = "dense";
    if (mode === 2) {
      if (s.optimization === -1) reason = "optimization-forbidden";
      else if (s.optimization === 0) reason = "optimization-unknown";
      else if (s.cases.length < 2) reason = "single-case";
      else if (span > 32) reason = "sparse";
      else reason = "table-budget";
    }
    plans.push({ mode: mode === 1 ? "br_table" : "linear", reason });
  }

  const bytes = encodeWasm(cert.lowered);
  const report = freeze({
    binding: captured.binding,
    plans,
    lowered: cert.lowered.map(l => structuredClone(l)),
    dense,
    retained: problem.switches.length - dense,
    tableEntries: used,
    wasm: bytes.toString("hex"),
    wasmSha256: sha256(bytes),
    advisory: 1,
  });
  return { verified, binding: 1, analysis: policy.dsOptimizedK3(dense), report };
}

function execute(input, generate) {
  try {
    const r = record(input, generate ? ["problem", "authorize"] : ["problem", "certificate", "authorize"],
      generate ? ["solve", "signal"] : ["signal"]);
    if (r.state !== 1) return result(r.state, "invalid-request");
    const o = r.value;
    if (typeof o.authorize !== "function" || isProxy(o.authorize)) return result(-1, "invalid-authorizer");
    const policy = loadPolicy();
    const initialAuth = callback(o.authorize, "dense-switch-start");
    const initial = policy.dsAndK3(initialAuth, active(policy, o.signal));
    if (policy.dsExitK3(initial) !== 1) return result(initial, "request-refused");

    const captured = captureProblem(policy, o.problem);
    if (captured.state !== 1) return result(captured.state, "invalid-problem");

    let certificate = o.certificate;
    if (generate) {
      const solve = Object.hasOwn(o, "solve") ? o.solve : solveDenseSwitch;
      if (solve === undefined) return result(0, "solver-missing");
      if (typeof solve !== "function" || isProxy(solve)) return result(-1, "invalid-solver");
      certificate = solve(captured.problem, captured.binding);
    }
    const snapshot = captureCertificate(certificate);
    if (snapshot.state !== 1) return result(snapshot.state, "invalid-certificate");
    const checked = checkCertificate(policy, captured, snapshot.value);

    const finalAuth = callback(o.authorize, "dense-switch-release");
    const finalPolicy = loadPolicy();
    const finalChecked = checkCertificate(finalPolicy, captured, snapshot.value);
    const verified = finalPolicy.dsAndK3(checked.verified, finalChecked.verified);
    const binding = finalPolicy.dsAndK3(checked.binding, finalChecked.binding);
    const authorized = finalPolicy.dsAndK3(initialAuth, finalAuth);
    const release = finalPolicy.dsAdmitK3(verified, binding, authorized, active(finalPolicy, o.signal));
    if (finalPolicy.dsExitK3(release) !== 1) {
      return result(release === 1 ? -1 : release,
        verified !== 1 ? (checked.reason ?? "certificate-denied") : "release-refused");
    }
    const analysis = finalPolicy.dsAndK3(checked.analysis, finalChecked.analysis);
    if (finalPolicy.dsExitK3(analysis) === 1) return result(1, "dense-switch-verified", { report: finalChecked.report });
    if (analysis === 0) return result(0, "no-dense-switch", { report: finalChecked.report });
    return result(-1, "dense-switch-denied");
  } catch {
    return result(0, "operation-unresolved");
  }
}

/** Verify a supplied dense-switch certificate. */
export function verifyDenseSwitchCertificate(input) {
  return execute(input, false);
}

/** Generate and independently verify a dense-switch lowering. */
export function checkDenseSwitch(input) {
  return execute(input, true);
}
