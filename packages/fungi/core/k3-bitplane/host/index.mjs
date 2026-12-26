// Independent verification of two-bitplane K3 lowering.
// Every call reloads pinned artifacts and requests fresh authorization.
import fs from "node:fs";
import { createHash } from "node:crypto";
import { isProxy } from "node:util/types";
import { solveK3Bitplane } from "./solver.mjs";

const SCHEMA = "galerina.k3-bitplane.v1";
export const K3_BITPLANE_WASM_PIN = Object.freeze({
  "bytes": 2079,
  "sha256": "41eae86fcee32180860d052bab3586ac1971bc7ad7ddae86ed15b950d3631e34",
  "imports": 0
});
const PINS = Object.freeze({
  "src/k3_bitplane.fungi": "13f5dc2c3cdf1cd5e6c828fcb98510d55dccdeae54be75cf0436ad17cbdaeaed",
  "wasm/k3_bitplane.wat": "916a41ee4e2ceb9c6cdd9aa7958ce3bb82bfb64bcb70bd743e9a077e3418ac7f",
  "wasm/k3_bitplane.wasm": "41eae86fcee32180860d052bab3586ac1971bc7ad7ddae86ed15b950d3631e34"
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
    if (sha256(bytes) !== pin) throw new Error("K3 bitplane artifact pin mismatch");
    captured[name] = bytes;
  }
  const wasm = captured["wasm/k3_bitplane.wasm"];
  if (wasm.length !== K3_BITPLANE_WASM_PIN.bytes) throw new Error("K3 bitplane artifact size mismatch");
  const module = new WebAssembly.Module(wasm);
  if (WebAssembly.Module.imports(module).length !== 0) throw new Error("K3 bitplane WASM imports are forbidden");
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
  if (signal === undefined) return policy.kbActiveK3(0);
  try {
    return policy.kbActiveK3(abortedGetter.call(signal) ? 1 : 0);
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
  const combine = v => { state = policy.kbAndK3(state, v); return v; };
  const missing = v => { combine(v === undefined ? 0 : -1); };
  const num = (v, lo = I32_MIN, hi = I32_MAX) => {
    if (integer(v, lo, hi)) return v;
    missing(v);
    return 0;
  };
  const items = (v, min, max) => {
    if (v === undefined) { combine(0); return []; }
    const out = list(v, min, max);
    if (!out) { combine(-1); return []; }
    combine(policy.kbRangeK3(out.length, min, max));
    return out;
  };
  const rec = (v, fields) => {
    const r = record(v, fields);
    if (r.state === -1) { combine(-1); return Object.create(null); }
    combine(r.state);
    return r.value;
  };
  const choice = (v, choices) => {
    if (typeof v === "string" && Object.hasOwn(choices, v)) return choices[v];
    missing(v);
    return 0;
  };

  const p = rec(input, ["schema", "encoding", "inputs", "nodes", "result", "purity", "effectCount",
    "uniform", "bounded", "simd", "storage", "publicData", "generation", "currentGeneration", "byteBudget"]);
  choice(p.schema, { "fungi.gir.v2": 1 });
  const encoding = choice(p.encoding, { internal: 1, wire: 2 });
  const rawInputs = items(p.inputs, 1, 4);
  const inputs = rawInputs.map(raw => items(raw, 1, 256));
  const length = inputs.length > 0 ? inputs[0].length : 0;
  for (const vector of inputs) {
    combine(policy.kbSameK3(length, vector.length));
    for (let lane = 0; lane < vector.length; lane++) {
      const v = vector[lane];
      if (v === undefined) { combine(0); continue; }
      if (!integer(v, I32_MIN, I32_MAX)) { combine(-1); continue; }
      if (encoding !== 0) {
        const decoded = encoding === 2 && v === -128 ? 0 : v;
        combine(policy.kbLaneK3(encoding, v, decoded));
      }
    }
  }
  let available = inputs.length;
  const reference = v => {
    const index = num(v);
    if (v !== undefined) {
      if (p.inputs === undefined || p.nodes === undefined) {
        combine(policy.kbRangeK3(index, 0, 11));
        combine(0);
      } else combine(policy.kbReferenceK3(index, available));
    }
    return index;
  };
  const nodes = items(p.nodes, 0, 8).map(raw => {
    const op = raw !== null && typeof raw === "object" && !isProxy(raw)
      ? Object.getOwnPropertyDescriptor(raw, "op")?.value : undefined;
    let node;
    if (op === "negate") {
      const n = rec(raw, ["op", "value"]);
      node = { op: "negate", value: reference(n.value) };
    } else if (op === "meet" || op === "join") {
      const n = rec(raw, ["op", "left", "right"]);
      node = { op, left: reference(n.left), right: reference(n.right) };
    } else {
      rec(raw, ["op"]);
      missing(op);
      node = { op: "invalid" };
    }
    available++;
    return node;
  });
  const selected = reference(p.result);
  const purity = num(p.purity, -1, 1);
  const effectCount = num(p.effectCount, 0, 8);
  const uniform = num(p.uniform, -1, 1);
  const bounded = num(p.bounded, -1, 1);
  const simd = num(p.simd, -1, 1);
  const storage = choice(p.storage, { transient: 1, stored: 2 });
  const publicData = num(p.publicData, -1, 1);
  const generation = num(p.generation, 1, I32_MAX);
  const currentGeneration = num(p.currentGeneration, 1, I32_MAX);
  const byteBudget = num(p.byteBudget, 0, 768);
  combine(policy.kbCustodyK3(storage, p.publicData === undefined ? 0 : publicData));
  combine(policy.kbGenerationK3(generation, currentGeneration));
  if (state !== 1) return { state };
  const problem = freeze({
    schema: p.schema, encoding: p.encoding, inputs, nodes, result: selected, purity, effectCount,
    uniform, bounded, simd, storage: p.storage, publicData, generation, currentGeneration, byteBudget,
  });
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
      const a = list(v, 0, 768);
      if (!a) throw fail;
      return a.map(x => copy(x, depth + 1));
    }
    const r = record(v, [], ["schema", "binding", "mode", "tag", "layout", "alignment", "planeBytes",
      "totalBytes", "columns", "positive", "negative", "buffer", "lowered", "op", "left", "right",
      "value", "result", "values", "wire"]);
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
    const top = record(value, ["schema", "binding", "mode", "tag", "layout", "buffer", "lowered", "result", "values", "wire"]);
    if (top.state !== 1) return { state: top.state };
    if (typeof value.schema !== "string" || typeof value.binding !== "string") return { state: -1 };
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

// Emit a zero-import WASM SIMD kernel from a verified bitplane certificate.
// The kernel rechecks every input lane before computing any output.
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

function encodeWasm(problem, cert) {
  const body = [0];
  const address = n => body.push(0x41, ...sleb(n));
  const load = n => body.push(0x41, ...sleb(n), 0xfd, 0x00, 0x04, 0x00);
  const store = n => body.push(0xfd, 0x0b, 0x04, 0x00);
  const and = () => body.push(0xfd, 0x4e);
  const or = () => body.push(0xfd, 0x50);
  const { columns, planeBytes } = cert.layout;
  for (let offset = 0; offset < planeBytes; offset += 16) {
    for (let i = 0; i < problem.inputs.length; i++) {
      load(columns[i].positive + offset);
      load(columns[i].negative + offset);
      and();
      body.push(0xfd, 0x53); // v128.any_true
      body.push(0x04, 0x40, 0x41, 0x7f, 0x0f, 0x0b); // if invalid, return -1
    }
  }
  for (let offset = 0; offset < planeBytes; offset += 16) {
    problem.nodes.forEach((node, j) => {
      const out = columns[problem.inputs.length + j];
      if (node.op === "negate") {
        const a = columns[node.value];
        address(out.positive + offset); load(a.negative + offset); store(0);
        address(out.negative + offset); load(a.positive + offset); store(0);
      } else {
        const a = columns[node.left];
        const b = columns[node.right];
        address(out.positive + offset);
        load(a.positive + offset); load(b.positive + offset);
        if (node.op === "meet") and(); else or();
        store(0);
        address(out.negative + offset);
        load(a.negative + offset); load(b.negative + offset);
        if (node.op === "meet") or(); else and();
        store(0);
      }
    });
  }
  body.push(0x41, 0x01, 0x0b);
  const section = (id, content) => [id, ...uleb(content.length), ...content];
  const name = text => { const b = [...Buffer.from(text, "ascii")]; return [...uleb(b.length), ...b]; };
  const bytes = Buffer.from([
    0, 0x61, 0x73, 0x6d, 1, 0, 0, 0,
    ...section(1, [1, 0x60, 0, 1, 0x7f]),
    ...section(3, [1, 0]),
    ...section(5, [1, 1, 1, 1]), // one fixed page of memory
    ...section(7, [2, ...name("run"), 0, 0, ...name("memory"), 2, 0]),
    ...section(10, [1, ...uleb(body.length), ...body]),
  ]);
  if (!WebAssembly.validate(bytes)) throw new Error("invalid lowered WASM");
  return bytes;
}

function checkCertificate(policy, captured, cert) {
  if (cert.schema !== SCHEMA || cert.binding !== captured.binding) {
    return { verified: -1, binding: -1, reason: "binding-mismatch" };
  }
  const { problem } = captured;
  const denied = reason => ({ verified: -1, binding: 1, reason });
  let verified = 1;
  const combine = v => { verified = policy.kbAndK3(verified, v); };
  const same = (expected, actual) => {
    if (!integer(actual, I32_MIN, I32_MAX)) { combine(-1); return; }
    combine(policy.kbSameK3(expected, actual));
  };

  const length = problem.inputs[0].length;
  const count = problem.inputs.length + problem.nodes.length;
  const planeBytes = length <= 128 ? 16 : 32;
  const required = count * 2 * planeBytes;
  const purity = policy.kbPurityK3(problem.purity, problem.effectCount);
  const plan = policy.kbPlanK3(purity, problem.uniform, problem.bounded, problem.simd, required, problem.byteBudget);
  const mode = cert.mode === "bitplane" ? 1 : cert.mode === "scalar" ? 2 : 0;
  const tag = cert.tag === "lockstep-pure" ? 1 : cert.tag === "scalar" ? 2 : 0;
  combine(policy.kbModeK3(plan, mode, tag));
  if (verified !== 1) return denied("plan-denied");

  if (!Array.isArray(cert.lowered) || !Array.isArray(cert.values) || !Array.isArray(cert.wire) || !Array.isArray(cert.buffer)) {
    return denied("lowering-denied");
  }
  const coverage = [
    [cert.lowered.length, problem.nodes.length],
    [cert.values.length, length],
    [cert.wire.length, length],
  ].map(([a, b]) => policy.kbCoverageK3(a, b));
  let covered = 1;
  for (const c of coverage) covered = policy.kbAndK3(covered, c);
  if (covered !== 1) return { verified: covered, binding: 1, reason: covered === 0 ? "certificate-incomplete" : "lowering-denied" };

  problem.nodes.forEach((node, i) => {
    const actual = cert.lowered[i];
    if (node.op === "negate") {
      if (!exact(actual, ["op", "value"]) || actual.op !== "negate") { combine(-1); return; }
      same(node.value, actual.value);
    } else {
      if (!exact(actual, ["op", "left", "right"]) || actual.op !== node.op) { combine(-1); return; }
      same(node.left, actual.left);
      same(node.right, actual.right);
    }
  });
  same(problem.result, cert.result);
  if (verified !== 1) return denied("lowering-denied");

  const layout = cert.layout;
  if (!exact(layout, ["alignment", "planeBytes", "totalBytes", "columns"]) || !Array.isArray(layout.columns)) {
    return denied("layout-denied");
  }
  if (mode === 1) {
    same(16, layout.alignment);
    if (!integer(layout.planeBytes, I32_MIN, I32_MAX) || !integer(layout.totalBytes, I32_MIN, I32_MAX)) return denied("layout-denied");
    combine(policy.kbPlaneK3(length, layout.planeBytes));
    combine(policy.kbSizeK3(count, planeBytes, layout.totalBytes));
    if (layout.columns.length !== count || cert.buffer.length !== required) return denied("layout-denied");
    for (let i = 0; i < count; i++) {
      const c = layout.columns[i];
      if (!exact(c, ["positive", "negative"]) || !integer(c.positive, I32_MIN, I32_MAX) || !integer(c.negative, I32_MIN, I32_MAX)) {
        return denied("layout-denied");
      }
      combine(policy.kbColumnK3(i, planeBytes, c.positive, c.negative));
    }
    for (const b of cert.buffer) {
      if (!integer(b, 0, 255)) return denied("layout-denied");
    }
  } else {
    same(0, layout.alignment);
    same(0, layout.planeBytes);
    same(0, layout.totalBytes);
    if (layout.columns.length !== 0 || cert.buffer.length !== 0) return denied("layout-denied");
  }
  if (verified !== 1) return denied("layout-denied");

  const encoding = problem.encoding === "internal" ? 1 : 2;
  const vectors = [];
  for (let lane = 0; lane < length; lane++) {
    const values = [];
    for (let i = 0; i < problem.inputs.length; i++) {
      const input = problem.inputs[i][lane];
      const decoded = encoding === 2 && input === -128 ? 0 : input;
      combine(policy.kbLaneK3(encoding, input, decoded));
      values.push(decoded);
    }
    for (const node of problem.nodes) {
      let left;
      let right;
      let operator;
      let claimed;
      if (node.op === "negate") {
        operator = 3;
        left = values[node.value];
        right = 0;
        claimed = left === 0 ? 0 : -left;
      } else {
        operator = node.op === "meet" ? 1 : 2;
        left = values[node.left];
        right = values[node.right];
        claimed = operator === 1 ? Math.min(left, right) : Math.max(left, right);
      }
      combine(policy.kbStepK3(operator, left, right, claimed));
      values.push(claimed);
    }
    vectors.push(values);
  }

  if (mode === 1) {
    for (let i = 0; i < count; i++) {
      const c = layout.columns[i];
      for (let lane = 0; lane < planeBytes * 8; lane++) {
        const positive = (cert.buffer[c.positive + Math.floor(lane / 8)] >> (lane % 8)) & 1;
        const negative = (cert.buffer[c.negative + Math.floor(lane / 8)] >> (lane % 8)) & 1;
        if (lane < length) combine(policy.kbBitsK3(vectors[lane][i], positive, negative));
        else combine(policy.kbPaddingK3(lane, length, positive, negative));
      }
    }
  }
  for (let lane = 0; lane < length; lane++) {
    const value = vectors[lane][problem.result];
    same(value, cert.values[lane]);
    if (!integer(cert.wire[lane], I32_MIN, I32_MAX)) combine(-1);
    else combine(policy.kbWireK3(value, cert.wire[lane]));
  }
  if (verified !== 1) return denied("values-denied");

  let wasm = "";
  let wasmSha256 = "";
  if (mode === 1) {
    const bytes = encodeWasm(problem, cert);
    const module = new WebAssembly.Module(bytes);
    if (WebAssembly.Module.imports(module).length !== 0) throw new Error("lowered WASM imports are forbidden");
    const instance = new WebAssembly.Instance(module, {});
    const memory = new Uint8Array(instance.exports.memory.buffer);
    try {
      memory.set(cert.buffer, 0);
      const inputBytes = problem.inputs.length * 2 * planeBytes;
      memory.fill(0, inputBytes, required);
      if (instance.exports.run() !== 1) return denied("execution-denied");
      for (let i = 0; i < required; i++) {
        if (memory[i] !== cert.buffer[i]) return denied("execution-denied");
      }
    } finally {
      memory.fill(0);
    }
    wasm = bytes.toString("hex");
    wasmSha256 = sha256(bytes);
  }

  let reason = "lockstep-pure";
  if (mode === 2) {
    if (problem.purity !== 1 || problem.effectCount !== 0) reason = "purity-unverified";
    else if (problem.uniform !== 1) reason = "uniformity-unverified";
    else if (problem.bounded !== 1) reason = "bounds-unverified";
    else if (problem.simd !== 1) reason = "simd-unverified";
    else reason = "buffer-budget";
  }
  const report = freeze({
    binding: captured.binding,
    mode: cert.mode,
    tag: cert.tag,
    reason,
    layout: structuredClone(layout),
    buffer: [...cert.buffer],
    lowered: cert.lowered.map(n => ({ ...n })),
    values: [...cert.values],
    wire: [...cert.wire],
    wasm,
    wasmSha256,
    advisory: 1,
  });
  return { verified, binding: 1, analysis: plan, report };
}

function execute(input, generate) {
  try {
    const r = record(input, generate ? ["problem", "authorize"] : ["problem", "certificate", "authorize"],
      generate ? ["solve", "signal"] : ["signal"]);
    if (r.state !== 1) return result(r.state, "invalid-request");
    const o = r.value;
    if (typeof o.authorize !== "function" || isProxy(o.authorize)) return result(-1, "invalid-authorizer");
    const policy = loadPolicy();
    const initialAuth = callback(o.authorize, "k3-bitplane-start");
    const initial = policy.kbAndK3(initialAuth, active(policy, o.signal));
    if (policy.kbExitK3(initial) !== 1) return result(initial, "request-refused");

    const captured = captureProblem(policy, o.problem);
    if (captured.state !== 1) return result(captured.state, "invalid-problem");

    let certificate = o.certificate;
    if (generate) {
      const solve = Object.hasOwn(o, "solve") ? o.solve : solveK3Bitplane;
      if (solve === undefined) return result(0, "solver-missing");
      if (typeof solve !== "function" || isProxy(solve)) return result(-1, "invalid-solver");
      certificate = solve(captured.problem, captured.binding);
    }
    const snapshot = captureCertificate(certificate);
    if (snapshot.state !== 1) return result(snapshot.state, "invalid-certificate");
    const checked = checkCertificate(policy, captured, snapshot.value);

    const finalAuth = callback(o.authorize, "k3-bitplane-release");
    const finalPolicy = loadPolicy();
    const finalChecked = checkCertificate(finalPolicy, captured, snapshot.value);
    const verified = finalPolicy.kbAndK3(checked.verified, finalChecked.verified);
    const binding = finalPolicy.kbAndK3(checked.binding, finalChecked.binding);
    const authorized = finalPolicy.kbAndK3(initialAuth, finalAuth);
    const release = finalPolicy.kbAdmitK3(verified, binding, authorized, active(finalPolicy, o.signal));
    if (finalPolicy.kbExitK3(release) !== 1) {
      return result(release === 1 ? -1 : release,
        verified !== 1 ? (checked.reason ?? "certificate-denied") : "release-refused");
    }
    const analysis = finalPolicy.kbAndK3(checked.analysis, finalChecked.analysis);
    if (finalPolicy.kbExitK3(analysis) === 1) return result(1, "k3-bitplane-verified", { report: finalChecked.report });
    if (analysis === 0) return result(0, "scalar-retained", { report: finalChecked.report });
    return result(-1, "k3-bitplane-denied");
  } catch {
    return result(0, "operation-unresolved");
  }
}

/** Verify a supplied k3-bitplane certificate. */
export function verifyK3BitplaneCertificate(input) {
  return execute(input, false);
}

/** Generate and independently verify a k3-bitplane lowering. */
export function checkK3Bitplane(input) {
  return execute(input, true);
}
