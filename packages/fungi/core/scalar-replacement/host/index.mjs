// Independent verification of GIR scalar replacement.
// Every call reloads pinned artifacts and requests fresh authorization.
import fs from "node:fs";
import { createHash } from "node:crypto";
import { isProxy } from "node:util/types";
import { solveScalarReplacement } from "./solver.mjs";

const SCHEMA = "galerina.scalar-replacement.v1";
export const SCALAR_REPLACEMENT_WASM_PIN = Object.freeze({
  bytes: 1736,
  sha256: "a19a114d69c76524c643c6486098cffaf81d4d5e596cb17cc052ae7d2803430a",
  imports: 0,
});
const PINS = Object.freeze({
  "src/scalar_replacement.fungi": "bf1d546e17c40b49c6d5831a6e7cecb55cde44d647d3c6270abe09f428be2ab6",
  "wasm/scalar_replacement.wat": "0bd144f0680f52492206c66be7bf0f173f56eaacba1dd01a1b6e0808c3b49f0f",
  "wasm/scalar_replacement.wasm": "a19a114d69c76524c643c6486098cffaf81d4d5e596cb17cc052ae7d2803430a"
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
    if (sha256(bytes) !== pin) throw new Error("scalar replacement artifact pin mismatch");
    captured[name] = bytes;
  }
  const wasm = captured["wasm/scalar_replacement.wasm"];
  if (wasm.length !== SCALAR_REPLACEMENT_WASM_PIN.bytes) throw new Error("scalar replacement artifact size mismatch");
  const module = new WebAssembly.Module(wasm);
  if (WebAssembly.Module.imports(module).length !== 0) throw new Error("scalar replacement WASM imports are forbidden");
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



const SCALAR = 1;
const RECORD = 2;
const EFFECT = 3;

const ORIGINAL = new Map([
  ["input", [1, ["index"], SCALAR]],
  ["const", [2, ["value"], SCALAR]],
  ["record", [3, ["fields", "promotion"], RECORD]],
  ["alias", [4, ["ref"], RECORD]],
  ["get", [5, ["ref", "field"], SCALAR]],
  ["set", [6, ["ref", "field", "value"], EFFECT]],
  ["add", [7, ["left", "right"], SCALAR]],
  ["escape", [8, ["ref"], EFFECT]],
  ["guard", [9, ["ref", "lower", "upper"], EFFECT]],
  ["release", [10, ["ref"], EFFECT]],
]);

const LOWERED = new Map([
  ...[...ORIGINAL].map(([op, [code, fields]]) => [op, [code, fields]]),
  ["split", [11, ["locals", "fields"]]],
  ["erase", [12, []]],
  ["local.get", [13, ["local", "source"]]],
  ["local.set", [14, ["local", "value"]]],
  ["clear", [15, ["locals"]]],
]);

function freeze(value) {
  if (value !== null && typeof value === "object") {
    for (const key of Object.keys(value)) freeze(value[key]);
    Object.freeze(value);
  }
  return value;
}

function captureProblem(policy, input) {
  let state = 1;
  const combine = v => { state = policy.srAndK3(state, v); return v; };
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
    combine(policy.srCountK3(out.length, min, max));
    return out;
  };
  const rec = (v, fields) => {
    const r = record(v, fields);
    if (r.state === -1) { combine(-1); return Object.create(null); }
    combine(r.state);
    return r.value;
  };

  const p = rec(input, ["inputs", "localBudget", "nodes", "outputs"]);
  const inputs = num(p.inputs);
  const localBudget = num(p.localBudget);
  combine(policy.srCountK3(inputs, 0, 8));
  combine(policy.srBudgetK3(0, localBudget));
  const nodes = items(p.nodes, 1, 32).map(raw => {
    const h = record(raw, ["op"], ["index", "value", "fields", "promotion", "ref", "field", "left", "right", "lower", "upper"]);
    if (h.state !== 1) { combine(h.state); return { op: "invalid" }; }
    const op = h.value.op;
    if (typeof op !== "string" || !ORIGINAL.has(op)) { combine(-1); return { op: "invalid" }; }
    const fields = ORIGINAL.get(op)[1];
    const n = rec(raw, ["op", ...fields]);
    const captured = { op };
    for (const field of fields) {
      captured[field] = field === "fields" ? items(n.fields, 1, 8).map(num) : num(n[field]);
    }
    return captured;
  });
  const outputs = items(p.outputs, 1, 16).map(num);
  if (state !== 1) return { state };

  const types = [];
  const roots = [];
  const records = new Map();
  const operand = (ref, owner, expected) => {
    if (combine(policy.srRefK3(ref, owner)) !== 1) return false;
    if (combine(policy.srTypeK3(types[ref], expected)) !== 1) return false;
    if (expected === RECORD) {
      const owner = records.get(roots[ref]);
      if (!owner) { combine(-1); return false; }
      if (combine(policy.srLiveK3(owner.live)) !== 1) return false;
    }
    return true;
  };

  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    types.push(ORIGINAL.get(n.op)[2]);
    roots.push(-1);
    switch (n.op) {
      case "input":
        combine(policy.srIndexK3(n.index, inputs));
        break;
      case "const":
        break;
      case "record": {
        for (const f of n.fields) operand(f, i, SCALAR);
        if (policy.srPlanK3(2, n.promotion, n.fields.length, localBudget) === -1) combine(-1);
        records.set(i, { fields: n.fields.length, promotion: n.promotion, escaped: 2, live: 1 });
        roots[i] = i;
        break;
      }
      case "alias":
        if (operand(n.ref, i, RECORD)) roots[i] = roots[n.ref];
        break;
      case "get":
      case "set":
        if (operand(n.ref, i, RECORD)) {
          combine(policy.srIndexK3(n.field, records.get(roots[n.ref]).fields));
        }
        if (n.op === "set") operand(n.value, i, SCALAR);
        break;
      case "add":
        operand(n.left, i, SCALAR);
        operand(n.right, i, SCALAR);
        break;
      case "escape":
        if (operand(n.ref, i, RECORD)) records.get(roots[n.ref]).escaped = 1;
        break;
      case "guard":
        operand(n.ref, i, SCALAR);
        combine(policy.srGuardK3(n.lower, n.upper));
        break;
      case "release":
        if (operand(n.ref, i, RECORD)) records.get(roots[n.ref]).live = -1;
        break;
      default:
        combine(-1);
    }
  }
  for (const o of outputs) operand(o, nodes.length, SCALAR);
  if (state !== 1) return { state };

  const problem = freeze({ inputs, localBudget, nodes, outputs });
  return { state: 1, problem, records, roots, binding: sha256(JSON.stringify([SCHEMA, problem])) };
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
    const r = record(v, [], ["schema", "binding", "records", "lowered", "outputs", "node", "mode", "locals",
      "op", "index", "value", "fields", "promotion", "ref", "field", "left", "right", "lower", "upper", "local", "source"]);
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
    const top = record(value, ["schema", "binding", "records", "lowered", "outputs"]);
    if (top.state !== 1) return { state: top.state };
    if (typeof value.schema !== "string" || typeof value.binding !== "string") return { state: -1 };
    if (!Array.isArray(value.records) || !Array.isArray(value.lowered) || !Array.isArray(value.outputs)) return { state: -1 };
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

function checkCertificate(policy, captured, cert) {
  if (cert.schema !== SCHEMA || cert.binding !== captured.binding) {
    return { verified: -1, binding: -1, reason: "binding-mismatch" };
  }
  const { problem, records, roots } = captured;
  const { nodes, localBudget } = problem;
  let verified = policy.srAndK3(
    policy.srCoverageK3(cert.records.length, records.size),
    policy.srAndK3(
      policy.srCoverageK3(cert.lowered.length, nodes.length),
      policy.srCoverageK3(cert.outputs.length, problem.outputs.length),
    ),
  );
  if (verified !== 1) return { verified, binding: 1, reason: verified === 0 ? "certificate-incomplete" : "certificate-denied" };
  const combine = v => { verified = policy.srAndK3(verified, v); };
  const same = (expected, actual) => {
    if (Array.isArray(expected)) {
      if (!Array.isArray(actual) || actual.length !== expected.length) { combine(-1); return; }
      for (let i = 0; i < expected.length; i++) same(expected[i], actual[i]);
      return;
    }
    if (!integer(actual, I32_MIN, I32_MAX)) { combine(-1); return; }
    combine(policy.srSameK3(expected, actual));
  };

  const plans = new Map();
  const reportRecords = [];
  let used = 0;
  let promoted = 0;
  let index = 0;
  for (const [node, r] of records) {
    const c = cert.records[index++];
    if (!exact(c, ["node", "mode", "locals"]) || !integer(c.mode, I32_MIN, I32_MAX) || !Array.isArray(c.locals)) {
      return { verified: -1, binding: 1, reason: "record-plan-denied" };
    }
    same(node, c.node);
    const remaining = localBudget - used;
    const plan = policy.srPlanK3(r.escaped, r.promotion, r.fields, remaining);
    combine(policy.srModeK3(plan, c.mode));
    if (verified !== 1) return { verified: -1, binding: 1, reason: "record-plan-denied" };
    if (c.mode === 1) {
      if (c.locals.length !== r.fields) return { verified: -1, binding: 1, reason: "local-plan-denied" };
      for (let f = 0; f < r.fields; f++) {
        if (!integer(c.locals[f], I32_MIN, I32_MAX)) return { verified: -1, binding: 1, reason: "local-plan-denied" };
        combine(policy.srLocalK3(used, f, r.fields, c.locals[f]));
      }
      used += r.fields;
      promoted++;
      combine(policy.srBudgetK3(used, localBudget));
    } else if (c.locals.length !== 0) {
      combine(-1);
    }
    if (verified !== 1) return { verified: -1, binding: 1, reason: "local-plan-denied" };
    plans.set(node, { mode: c.mode, locals: c.locals });
    let reason = "promoted";
    if (c.mode === 2) {
      if (r.escaped === 1) reason = "escaped";
      else if (r.promotion === -1) reason = "promotion-forbidden";
      else if (r.promotion === 0) reason = "promotion-unknown";
      else if (r.fields > 4) reason = "large-record";
      else reason = "local-budget";
    }
    reportRecords.push({ node, mode: c.mode === 1 ? "promoted" : "retained", locals: [...c.locals], reason });
  }

  const contents = new Map();
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    const l = cert.lowered[i];
    if (l === null || typeof l !== "object" || Array.isArray(l) || typeof l.op !== "string" || !LOWERED.has(l.op)) {
      return { verified: -1, binding: 1, reason: "lowering-denied" };
    }
    const [lowerCode, lowerFields] = LOWERED.get(l.op);
    if (!exact(l, ["op", ...lowerFields])) return { verified: -1, binding: 1, reason: "lowering-denied" };
    const root = n.op === "record" ? i : (["alias", "get", "set", "escape", "release"].includes(n.op) ? roots[n.ref] : -1);
    let plan;
    if (["record", "alias", "get", "set", "escape", "release"].includes(n.op)) plan = plans.get(root);
    const mode = plan ? plan.mode : 3;
    combine(policy.srLowerK3(ORIGINAL.get(n.op)[0], mode, lowerCode));
    if (verified !== 1) return { verified: -1, binding: 1, reason: "lowering-denied" };

    if (mode === 1) {
      switch (n.op) {
        case "record":
          same(plan.locals, l.locals);
          same(n.fields, l.fields);
          break;
        case "alias":
          break;
        case "get":
          same(plan.locals[n.field], l.local);
          same(contents.get(root)[n.field], l.source);
          break;
        case "set":
          same(plan.locals[n.field], l.local);
          same(n.value, l.value);
          break;
        case "release":
          same(plan.locals, l.locals);
          break;
        default:
          combine(-1);
      }
    } else {
      for (const field of ORIGINAL.get(n.op)[1]) same(n[field], l[field]);
    }

    if (n.op === "record") contents.set(i, [...n.fields]);
    if (n.op === "set") contents.get(root)[n.field] = n.value;
  }
  same(problem.outputs, cert.outputs);
  if (verified !== 1) return { verified: verified === 0 ? 0 : -1, binding: 1, reason: "lowering-denied" };

  const report = freeze({
    binding: captured.binding,
    records: reportRecords,
    lowered: cert.lowered.map(l => structuredClone(l)),
    outputs: [...cert.outputs],
    promoted,
    retained: records.size - promoted,
    localsUsed: used,
    advisory: 1,
  });
  return { verified, binding: 1, analysis: policy.srPromotedK3(promoted), report };
}

function execute(input, generate) {
  try {
    const r = record(input, generate ? ["problem", "authorize"] : ["problem", "certificate", "authorize"],
      generate ? ["solve", "signal"] : ["signal"]);
    if (r.state !== 1) return result(r.state, "invalid-request");
    const o = r.value;
    if (typeof o.authorize !== "function" || isProxy(o.authorize)) return result(-1, "invalid-authorizer");
    const policy = loadPolicy();
    const initialAuth = callback(o.authorize, "scalar-replacement-start");
    const initial = policy.srAndK3(initialAuth, active(o.signal));
    if (policy.srExitK3(initial) !== 1) return result(initial, "request-refused");

    const captured = captureProblem(policy, o.problem);
    if (captured.state !== 1) return result(captured.state, "invalid-problem");

    let certificate = o.certificate;
    if (generate) {
      const solve = Object.hasOwn(o, "solve") ? o.solve : solveScalarReplacement;
      if (solve === undefined) return result(0, "solver-missing");
      if (typeof solve !== "function" || isProxy(solve)) return result(-1, "invalid-solver");
      certificate = solve(captured.problem, captured.binding);
    }
    const snapshot = captureCertificate(certificate);
    if (snapshot.state !== 1) return result(snapshot.state, "invalid-certificate");
    const checked = checkCertificate(policy, captured, snapshot.value);

    const finalAuth = callback(o.authorize, "scalar-replacement-release");
    const finalPolicy = loadPolicy();
    const finalChecked = checkCertificate(finalPolicy, captured, snapshot.value);
    const verified = finalPolicy.srAndK3(checked.verified, finalChecked.verified);
    const binding = finalPolicy.srAndK3(checked.binding, finalChecked.binding);
    const authorized = finalPolicy.srAndK3(initialAuth, finalAuth);
    const release = finalPolicy.srAdmitK3(verified, binding, authorized, active(o.signal));
    if (finalPolicy.srExitK3(release) !== 1) {
      return result(release === 1 ? -1 : release,
        verified !== 1 ? (checked.reason ?? "certificate-denied") : "release-refused");
    }
    const analysis = finalPolicy.srAndK3(checked.analysis, finalChecked.analysis);
    if (finalPolicy.srExitK3(analysis) === 1) return result(1, "scalar-replacement-verified", { report: finalChecked.report });
    if (analysis === 0) return result(0, "no-record-promoted", { report: finalChecked.report });
    return result(-1, "scalar-replacement-denied");
  } catch {
    return result(0, "operation-unresolved");
  }
}

/** Verify a supplied scalar-replacement certificate. */
export function verifyScalarReplacementCertificate(input) {
  return execute(input, false);
}

/** Generate and independently verify a scalar-replacement lowering. */
export function checkScalarReplacement(input) {
  return execute(input, true);
}
