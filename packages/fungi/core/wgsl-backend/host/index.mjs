// Independent verification of WGSL lowering and passive routing.
// Every call reloads pinned artifacts and requests fresh authorization.
import fs from "node:fs";
import { createHash } from "node:crypto";
import { isProxy } from "node:util/types";
import { solveWgslBackend } from "./solver.mjs";

const SCHEMA = "galerina.wgsl-backend.v1";
export const WGSL_BACKEND_WASM_PIN = Object.freeze({
  "bytes": 2701,
  "sha256": "3c1e53c999f591e1a32ba3800698d5a160583fd15fef5a42d47bde821decce0e",
  "imports": 0
});
const PINS = Object.freeze({
  "src/wgsl_backend.fungi": "14fa04ffc402aba1477505485deeb10c278f740f4ab1e28843a316db163eca85",
  "wasm/wgsl_backend.wat": "90701628eb918d2e585ac3ef5a989cd83b823fa6a654899b3d2712c7ad64b301",
  "wasm/wgsl_backend.wasm": "3c1e53c999f591e1a32ba3800698d5a160583fd15fef5a42d47bde821decce0e"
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

const PASSIVE_PINS = Object.freeze({
  "src/passive_offload.fungi": "3e566c8b6127dcc6896d3b89afea164b96ae0f96462f57888244faf32564ecd7",
  "wasm/passive_offload.wat": "a14e5bff73f03938277f1076b96fedc60fc617714e8fd1d982ba64d3c35f115a",
  "wasm/passive_offload.wasm": "072b2701179b3fbb7ce5b43e69e90e3a27b7a67ee8c209d4f452ac11bd5bc8c9"
});

function instantiatePinned(base, pins, wasmName, size) {
  const captured = Object.create(null);
  for (const [name, pin] of Object.entries(pins)) {
    const bytes = fs.readFileSync(new URL(base + name, import.meta.url));
    if (sha256(bytes) !== pin) throw new Error("WGSL backend artifact pin mismatch");
    captured[name] = bytes;
  }
  const wasm = captured[wasmName];
  if (wasm.length !== size) throw new Error("WGSL backend artifact size mismatch");
  const module = new WebAssembly.Module(wasm);
  if (WebAssembly.Module.imports(module).length !== 0) throw new Error("WGSL backend WASM imports are forbidden");
  return new WebAssembly.Instance(module, {}).exports;
}

function loadPolicy() {
  const policy = instantiatePinned("../", PINS, "wasm/wgsl_backend.wasm", WGSL_BACKEND_WASM_PIN.bytes);
  const router = instantiatePinned("../../passive-offload/", PASSIVE_PINS, "wasm/passive_offload.wasm", 2091);
  return { policy, router };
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
  if (signal === undefined) return policy.wgActiveK3(0);
  try {
    return policy.wgActiveK3(abortedGetter.call(signal) ? 1 : 0);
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

const ROUTING = ["estCpuUs", "estGpuTotalUs", "hasSimd", "hasGpuShader", "gpuTempC", "gpuSlowdownTempC",
  "gpuPowerW", "gpuBoardLimitW", "gpuUtilPct", "gpuThrottleFlags", "cpuTempC", "telemetryAgeMs", "gpuPresent"];
const MAX_BYTES = 41943040;
const OPS = Object.freeze({ meet: 1, join: 2, negate: 3 });
const CERT_FIELDS = ["schema", "binding", "tier", "tag", "lowered", "result", "bindings", "totalBytes",
  "workgroupSize", "dispatch", "workUnitsK", "wgsl", "wgslSha256", "runtimeGuard"];

function exact(value, fields) {
  return value !== null && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).length === fields.length && fields.every(f => Object.hasOwn(value, f));
}

function captureProblemFields(policy, input, rejected) {
  let state = 1;
  const combine = v => { state = policy.wgAndK3(state, v); return v; };
  const missing = v => { combine(v === undefined ? 0 : -1); };
  const num = (v, lo = I32_MIN, hi = I32_MAX) => {
    if (integer(v, lo, hi)) {
      combine(policy.wgRangeK3(v, lo, hi));
      return v;
    }
    missing(v);
    return 0;
  };
  const rec = (v, fields) => {
    const r = record(v, fields);
    if (r.state === -1) { combine(-1); throw rejected; }
    combine(r.state);
    return r.value;
  };
  const choice = (v, choices) => {
    if (typeof v === "string" && Object.hasOwn(choices, v)) return choices[v];
    missing(v);
    return 0;
  };

  const p = rec(input, ["schema", "kernel", "purity", "effectCount", "uniform", "bounded", "storage",
    "publicData", "generation", "currentGeneration", "byteBudget", "routing"]);
  if (state === -1) return { state: -1 };
  choice(p.schema, { "fungi.gir.v2": 1 });
  const kind = p.kernel !== null && typeof p.kernel === "object" && !isProxy(p.kernel)
    ? Object.getOwnPropertyDescriptor(p.kernel, "kind")?.value : undefined;
  let kernel;
  if (kind === "k3") {
    const k = rec(p.kernel, ["kind", "encoding", "length", "inputCount", "nodes", "result"]);
    choice(k.encoding, { internal: 1, wire: 2 });
    const length = num(k.length, 1, 2097152);
    const inputCount = num(k.inputCount, 1, 4);
    let rawNodes = [];
    if (k.nodes === undefined) combine(0);
    else {
      const captured = list(k.nodes, 0, 8);
      if (!captured) combine(-1);
      else rawNodes = captured;
    }
    let available = inputCount;
    const reference = v => {
      const index = num(v, 0, 11);
      if (integer(v, 0, 11)) {
        if (available >= 1) combine(policy.wgReferenceK3(index, available));
        else combine(0);
      }
      return index;
    };
    const nodes = rawNodes.map(raw => {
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
    kernel = { kind: "k3", encoding: k.encoding, length, inputCount, nodes, result: reference(k.result) };
  } else if (kind === "matmul") {
    const k = rec(p.kernel, ["kind", "rows", "inner", "cols"]);
    kernel = { kind: "matmul", rows: num(k.rows, 1, 1024), inner: num(k.inner, 1, 1024), cols: num(k.cols, 1, 1024) };
  } else {
    rec(p.kernel, ["kind"]);
    missing(kind);
    kernel = { kind: "invalid" };
  }
  const purity = num(p.purity, -1, 1);
  const effectCount = num(p.effectCount, 0, 8);
  const uniform = num(p.uniform, -1, 1);
  const bounded = num(p.bounded, -1, 1);
  const storage = choice(p.storage, { transient: 1, stored: 2 });
  const publicData = num(p.publicData, -1, 1);
  const generation = num(p.generation, 1, I32_MAX);
  const currentGeneration = num(p.currentGeneration, 1, I32_MAX);
  const byteBudget = num(p.byteBudget, 0, MAX_BYTES);
  const r = rec(p.routing, ROUTING);
  const routing = {};
  for (const key of ROUTING) routing[key] = num(r[key]);
  combine(policy.wgCustodyK3(storage, publicData));
  combine(policy.wgGenerationK3(generation, currentGeneration));
  if (state !== 1) return { state };
  const problem = freeze({
    schema: p.schema, kernel, purity, effectCount, uniform, bounded, storage: p.storage, publicData,
    generation, currentGeneration, byteBudget, routing,
  });
  return { state: 1, problem, binding: sha256(JSON.stringify([SCHEMA, problem])) };
}

function captureProblem(policy, input) {
  const rejected = Symbol("rejected");
  try {
    return captureProblemFields(policy, input, rejected);
  } catch (e) {
    if (e === rejected) return { state: -1 };
    throw e;
  }
}

function captureCertificate(input) {
  const top = record(input, CERT_FIELDS);
  if (top.state !== 1) return { state: top.state };
  let remaining = 512;
  let missing = false;
  const fail = Symbol("invalid");
  function copy(v, depth) {
    remaining--;
    if (remaining < 0 || depth > 3) throw fail;
    if (v === undefined) { missing = true; throw fail; }
    if (typeof v === "string") {
      if (v.length > 16384) throw fail;
      return v;
    }
    if (typeof v === "number") {
      if (!integer(v, I32_MIN, I32_MAX)) throw fail;
      return v;
    }
    if (Array.isArray(v)) {
      const a = list(v, 0, 8);
      if (!a) throw fail;
      return a.map(x => copy(x, depth + 1));
    }
    const r = record(v, [], [...CERT_FIELDS, "op", "left", "right", "value", "access", "elements", "bytes"]);
    if (r.state !== 1) throw fail;
    const out = Object.create(null);
    for (const key of Object.keys(r.value)) out[key] = copy(r.value[key], depth + 1);
    return out;
  }
  try {
    const value = copy(top.value, 0);
    for (const key of ["schema", "binding", "tag", "wgsl", "wgslSha256", "runtimeGuard"]) {
      if (typeof value[key] !== "string") return { state: -1 };
    }
    return { state: 1, value: freeze(value) };
  } catch (e) {
    if (e === fail) return { state: missing ? 0 : -1 };
    throw e;
  }
}

function shape(k) {
  if (k.kind === "k3") {
    return {
      sizes: [...Array.from({ length: k.inputCount }, () => k.length), k.length],
      amount: k.length,
    };
  }
  return {
    sizes: [k.rows * k.inner, k.inner * k.cols, k.rows * k.cols],
    amount: k.rows * k.cols * k.inner,
  };
}

function selectTier(router, problem) {
  const k = problem.kernel;
  const r = problem.routing;
  const { amount } = shape(k);
  const parallel = k.kind === "k3";
  const units = Math.max(1, Math.floor(amount / (parallel ? 1000 : 500)));
  return router.selectComputeTier(
    parallel ? 1 : 2, units, r.estCpuUs, r.estGpuTotalUs, r.hasSimd, r.hasGpuShader, 0,
    r.gpuTempC, r.gpuSlowdownTempC, r.gpuPowerW, r.gpuBoardLimitW, r.gpuUtilPct,
    r.gpuThrottleFlags, r.cpuTempC, r.telemetryAgeMs, r.gpuPresent, parallel ? 0 : 1,
  );
}

// Independent reconstruction of the only WGSL text admitted for a captured kernel.
function expectedShader(k, sizes) {
  const out = [];
  const names = sizes.map((_, i) => i === sizes.length - 1 ? "dst" : "src" + i);
  names.forEach((name, i) => {
    out.push("@group(0) @binding(" + i + ")");
    out.push("var<storage, " + (i === sizes.length - 1 ? "read_write" : "read") + "> " + name + ": array<i32>;");
    out.push("");
  });
  out.push("@compute @workgroup_size(64, 1, 1)");
  out.push("fn main(@builtin(global_invocation_id) id: vec3<u32>) {");
  out.push("  let index = id.x;");
  const guard = (condition, failure) => {
    out.push("  if (" + condition + ") {");
    if (failure !== undefined) out.push("    dst[index] = " + failure + ";");
    out.push("    return;");
    out.push("  }");
  };
  guard("index >= " + sizes[sizes.length - 1] + "u");
  guard(names.map((name, i) => "arrayLength(&" + name + ") != " + sizes[i] + "u").join(" || "));
  if (k.kind === "k3") {
    for (let i = 0; i < k.inputCount; i++) {
      if (k.encoding === "wire") {
        out.push("  var v" + i + ": i32 = src" + i + "[index];");
        out.push("  if (v" + i + " == -128) {");
        out.push("    v" + i + " = 0;");
        out.push("  }");
      } else {
        out.push("  let v" + i + ": i32 = src" + i + "[index];");
      }
      guard("v" + i + " < -1 || v" + i + " > 1", "-128");
    }
    for (let j = 0; j < k.nodes.length; j++) {
      const n = k.nodes[j];
      let expression;
      switch (n.op) {
        case "meet": expression = "min(v" + n.left + ", v" + n.right + ")"; break;
        case "join": expression = "max(v" + n.left + ", v" + n.right + ")"; break;
        case "negate": expression = "-v" + n.value; break;
        default: throw new Error("unsupported operator");
      }
      out.push("  let v" + (k.inputCount + j) + ": i32 = " + expression + ";");
    }
    out.push("  dst[index] = v" + k.result + ";");
  } else {
    out.push(
      "  let row = index / " + k.cols + "u;",
      "  let col = index % " + k.cols + "u;",
      "  var sum: i32 = 0;",
      "  for (var k: u32 = 0u; k < " + k.inner + "u; k = k + 1u) {",
      "    let left = src0[row * " + k.inner + "u + k];",
      "    let right = src1[k * " + k.cols + "u + col];",
      "    if (left < -255 || left > 255 || right < -255 || right > 255) {",
      "      dst[index] = 2147483647;",
      "      return;",
      "    }",
      "    sum = sum + left * right;",
      "  }",
      "  dst[index] = sum;",
    );
  }
  out.push("}");
  return out.join("\n") + "\n";
}

function checkCertificate(loaded, captured, cert, shaderPin) {
  const { policy, router } = loaded;
  if (cert.schema !== SCHEMA || cert.binding !== captured.binding) {
    return { verified: -1, binding: -1, reason: "binding-mismatch" };
  }
  const { problem } = captured;
  const k = problem.kernel;
  const denied = reason => ({ verified: -1, binding: 1, reason });
  let verified = 1;
  const combine = v => { verified = policy.wgAndK3(verified, v); };
  const same = (expected, actual) => {
    if (!integer(actual, I32_MIN, I32_MAX)) { combine(-1); return; }
    combine(policy.wgSameK3(expected, actual));
  };
  const parallel = k.kind === "k3";
  const { sizes, amount } = shape(k);
  const count = sizes[sizes.length - 1];

  if (!parallel) {
    combine(policy.wgMatrixSizeK3(k.rows, k.inner, sizes[0]));
    combine(policy.wgMatrixSizeK3(k.inner, k.cols, sizes[1]));
    combine(policy.wgMatrixSizeK3(k.rows, k.cols, sizes[2]));
    combine(policy.wgMatrixOpsK3(sizes[2], k.inner, amount));
  }
  if (!Array.isArray(cert.bindings) || cert.bindings.length !== sizes.length) return denied("layout-denied");
  let total = 0;
  for (let i = 0; i < sizes.length; i++) {
    const b = cert.bindings[i];
    if (!exact(b, ["binding", "access", "elements", "bytes"])) return denied("layout-denied");
    same(sizes[i], b.elements);
    if (!integer(b.binding, 0, 4)) return denied("layout-denied");
    const writable = b.access === "read" ? 0 : b.access === "read_write" ? 1 : -1;
    combine(policy.wgBindingK3(i, sizes.length, b.binding, writable));
    if (!integer(b.bytes, 0, MAX_BYTES)) return denied("layout-denied");
    combine(policy.wgBytesK3(sizes[i], b.bytes));
    const next = total + sizes[i] * 4;
    combine(policy.wgAddBytesK3(total, sizes[i] * 4, next));
    total = next;
  }
  same(total, cert.totalBytes);
  if (!Array.isArray(cert.workgroupSize) || cert.workgroupSize.length !== 3 ||
      !Array.isArray(cert.dispatch) || cert.dispatch.length !== 3) return denied("dispatch-denied");
  same(64, cert.workgroupSize[0]);
  same(1, cert.workgroupSize[1]);
  same(1, cert.workgroupSize[2]);
  if (!integer(cert.dispatch[0], I32_MIN, I32_MAX)) return denied("dispatch-denied");
  combine(policy.wgDispatchK3(count, cert.dispatch[0]));
  same(1, cert.dispatch[1]);
  same(1, cert.dispatch[2]);
  if (!integer(cert.workUnitsK, I32_MIN, I32_MAX)) return denied("routing-denied");
  combine(parallel ? policy.wgParallelWorkK3(amount, cert.workUnitsK) : policy.wgMatrixWorkK3(amount, cert.workUnitsK));
  if (verified !== 1) return denied("layout-denied");

  const nodes = parallel ? k.nodes : [];
  if (!Array.isArray(cert.lowered) || cert.lowered.length !== nodes.length) return denied("lowering-denied");
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    const c = cert.lowered[i];
    const unary = n.op === "negate";
    if (!exact(c, unary ? ["op", "value"] : ["op", "left", "right"])) return denied("lowering-denied");
    if (typeof c.op !== "string" || !Object.hasOwn(OPS, c.op)) return denied("lowering-denied");
    const left = unary ? n.value : n.left;
    const right = unary ? 0 : n.right;
    const cl = unary ? c.value : c.left;
    const cr = unary ? 0 : c.right;
    if (!integer(cl, 0, 11) || !integer(cr, 0, 11)) return denied("lowering-denied");
    combine(policy.wgReferenceK3(cl, k.inputCount + i));
    combine(policy.wgReferenceK3(cr, k.inputCount + i));
    combine(policy.wgNodeK3(OPS[n.op], left, right, OPS[c.op], cl, cr));
  }
  same(parallel ? k.result : 0, cert.result);
  if (cert.runtimeGuard !== "retain") combine(-1);
  if (verified !== 1) return denied("lowering-denied");

  const plan = policy.wgPlanK3(policy.wgPurityK3(problem.purity, problem.effectCount),
    problem.uniform, problem.bounded, total, problem.byteBudget);
  if (plan === -1) return denied("plan-denied");
  if (cert.tag !== (plan === 1 ? "lockstep-pure" : "scalar")) return denied("plan-denied");
  const tier = selectTier(router, problem);
  if (!integer(cert.tier, I32_MIN, I32_MAX)) return denied("routing-denied");
  combine(policy.wgRouteK3(plan, tier, cert.tier));
  if (verified !== 1) return denied("routing-denied");

  const shader = cert.tier === 2 ? expectedShader(k, sizes) : "";
  const digest = shader === "" ? "" : sha256(shader);
  if (cert.wgsl !== shader || cert.wgslSha256 !== digest) return denied("shader-denied");
  if (shaderPin !== undefined && (cert.tier !== 2 || shaderPin !== digest)) {
    return { verified: -1, binding: -1, reason: "shader-pin-mismatch" };
  }

  let reason = "wgsl-tier-2";
  if (plan === 0) {
    if (problem.purity !== 1 || problem.effectCount !== 0) reason = "purity-unverified";
    else if (problem.uniform !== 1) reason = "uniformity-unverified";
    else if (problem.bounded !== 1) reason = "bounds-unverified";
    else reason = "buffer-budget";
  } else if (cert.tier !== 2) reason = "cpu-retained";

  const report = freeze({
    binding: captured.binding,
    tier: cert.tier,
    tag: cert.tag,
    reason,
    bindings: cert.bindings.map(b => ({ binding: b.binding, access: b.access, elements: b.elements, bytes: b.bytes })),
    totalBytes: total,
    entryPoint: "main",
    workgroupSize: [...cert.workgroupSize],
    dispatch: [...cert.dispatch],
    workUnitsK: cert.workUnitsK,
    wgsl: shader,
    wgslSha256: digest,
    advisory: 1,
  });
  return { verified, binding: 1, analysis: cert.tier === 2 ? 1 : 0, report };
}

function captureData(policy, problem, inputs, output) {
  const k = problem.kernel;
  const { sizes } = shape(k);
  const inputArrays = list(inputs, sizes.length - 1, sizes.length - 1);
  if (inputs === undefined || output === undefined) return { state: 0 };
  if (!inputArrays) return { state: -1 };
  const captured = [];
  for (let i = 0; i < inputArrays.length; i++) {
    const a = list(inputArrays[i], sizes[i], sizes[i]);
    if (!a) return { state: -1 };
    for (const v of a) {
      if (k.kind === "k3") {
        if (!integer(v, I32_MIN, I32_MAX)) return { state: -1 };
        const wire = k.encoding === "wire";
        const decoded = wire && v === -128 ? 0 : v;
        if (policy.wgDecodeK3(wire ? 2 : 1, v, decoded) !== 1) return { state: -1 };
      } else if (policy.wgRangeK3(integer(v, I32_MIN, I32_MAX) ? v : 256, -255, 255) !== 1) {
        return { state: -1 };
      }
    }
    captured.push(a);
  }
  const count = sizes[sizes.length - 1];
  const out = list(output, 0, count);
  if (!out) return { state: -1 };
  if (out.some(v => !integer(v, I32_MIN, I32_MAX))) return { state: -1 };
  return { state: 1, inputs: captured, output: out };
}

const POST = ["gpuTempC", "gpuSlowdownTempC", "gpuPowerW", "gpuBoardLimitW", "gpuUtilPct",
  "gpuThrottleFlags", "cpuTempC", "telemetryAgeMs"];

function checkData(loaded, problem, data, telemetry, shaderMatched) {
  const { policy, router } = loaded;
  const k = problem.kernel;
  const count = data.output.length;
  const { sizes } = shape(k);
  const expectedCount = sizes[sizes.length - 1];
  let verified = policy.wgCoverageK3(count, expectedCount);
  let mismatches = 0;
  const compare = v => {
    if (v !== 1) {
      mismatches++;
      verified = policy.wgAndK3(verified, -1);
    }
  };
  for (let i = 0; i < count; i++) {
    if (k.kind === "k3") {
      const wire = k.encoding === "wire";
      const values = data.inputs.map(a => wire && a[i] === -128 ? 0 : a[i]);
      for (const n of k.nodes) {
        const left = values[n.op === "negate" ? n.value : n.left];
        const right = n.op === "negate" ? 0 : values[n.right];
        let value;
        if (n.op === "meet") value = Math.min(left, right);
        else if (n.op === "join") value = Math.max(left, right);
        else value = left === 0 ? 0 : -left;
        if (policy.wgStepK3(OPS[n.op], left, right, value) !== 1) return -1;
        values.push(value);
      }
      compare(policy.wgSameK3(values[k.result], data.output[i]));
    } else {
      const row = Math.floor(i / k.cols);
      const col = i % k.cols;
      let sum = 0;
      for (let j = 0; j < k.inner; j++) {
        const left = data.inputs[0][row * k.inner + j];
        const right = data.inputs[1][j * k.cols + col];
        const next = sum + left * right;
        if (policy.wgMatrixStepK3(left, right, sum, next) !== 1) return -1;
        sum = next;
      }
      compare(policy.wgSameK3(sum, data.output[i]));
    }
  }
  const t = telemetry;
  const admitted = router.verifyOffloadResult(
    shaderMatched ? 1 : 0, 1, count, mismatches > 0 ? 1 : 0, 0,
    t.gpuTempC, t.gpuSlowdownTempC, t.gpuPowerW, t.gpuBoardLimitW, t.gpuUtilPct,
    t.gpuThrottleFlags, t.telemetryAgeMs, 1, count, expectedCount,
  );
  const cpu = t.cpuTempC < 0 || t.cpuTempC > 115 ? -1 : t.cpuTempC >= 75 ? -1 : 1;
  return policy.wgAndK3(verified, policy.wgAndK3(admitted, cpu));
}

function execute(input, mode) {
  try {
    const generate = mode === "generate";
    const results = mode === "results";
    const required = generate ? ["problem", "authorize"] :
      results ? ["problem", "certificate", "inputs", "output", "executedShaderSha256", "telemetry", "authorize"] :
      ["problem", "certificate", "authorize"];
    const optional = generate ? ["solve", "signal", "shaderPin"] : ["signal", "shaderPin"];
    const r = record(input, required, optional);
    if (r.state !== 1) return result(r.state, "invalid-request");
    const o = r.value;
    if (typeof o.authorize !== "function" || isProxy(o.authorize)) return result(-1, "invalid-authorizer");
    const hasPin = Object.hasOwn(o, "shaderPin");
    if (hasPin && (typeof o.shaderPin !== "string" || !/^[0-9a-f]{64}$/.test(o.shaderPin))) {
      return result(-1, "invalid-shader-pin");
    }
    const shaderPin = hasPin ? o.shaderPin : undefined;
    const loaded = loadPolicy();
    const policy = loaded.policy;
    const initialAuth = callback(o.authorize, results ? "wgsl-backend-result-start" : "wgsl-backend-start");
    const initial = policy.wgAndK3(initialAuth, active(policy, o.signal));
    if (policy.wgExitK3(initial) !== 1) return result(initial, "request-refused");

    const captured = captureProblem(policy, o.problem);
    if (captured.state !== 1) return result(captured.state, "invalid-problem");

    let certificate = o.certificate;
    if (generate) {
      const solve = Object.hasOwn(o, "solve") ? o.solve : solveWgslBackend;
      if (solve === undefined) return result(0, "solver-missing");
      if (typeof solve !== "function" || isProxy(solve)) return result(-1, "invalid-solver");
      certificate = solve(captured.problem, captured.binding, selectTier(loaded.router, captured.problem));
    }
    const snapshot = captureCertificate(certificate);
    if (snapshot.state !== 1) return result(snapshot.state, "invalid-certificate");
    const checked = checkCertificate(loaded, captured, snapshot.value, shaderPin);

    let data;
    let telemetry;
    let executed;
    let dataVerdict = 1;
    if (results) {
      if (checked.verified !== 1) return result(-1, checked.reason ?? "certificate-denied");
      if (checked.analysis !== 1) return result(0, "cpu-retained");
      executed = o.executedShaderSha256;
      if (typeof executed !== "string" || executed !== checked.report.wgslSha256) {
        return result(executed === undefined ? 0 : -1, "executed-shader-mismatch");
      }
      data = captureData(policy, captured.problem, o.inputs, o.output);
      if (data.state !== 1) return result(data.state, "invalid-data");
      const t = record(o.telemetry, POST);
      if (t.state !== 1) return result(t.state, "invalid-telemetry");
      telemetry = Object.create(null);
      for (const key of POST) {
        if (!integer(t.value[key], I32_MIN, I32_MAX)) return result(-1, "invalid-telemetry");
        telemetry[key] = t.value[key];
      }
      dataVerdict = checkData(loaded, captured.problem, data, telemetry, executed === checked.report.wgslSha256);
    }

    const finalAuth = callback(o.authorize, results ? "wgsl-backend-result-release" : "wgsl-backend-release");
    const finalLoaded = loadPolicy();
    const finalPolicy = finalLoaded.policy;
    const finalChecked = checkCertificate(finalLoaded, captured, snapshot.value, shaderPin);
    let verified = finalPolicy.wgAndK3(checked.verified, finalChecked.verified);
    if (results) {
      const again = checkData(finalLoaded, captured.problem, data, telemetry,
        executed === finalChecked.report?.wgslSha256);
      verified = finalPolicy.wgAndK3(verified, finalPolicy.wgAndK3(dataVerdict, again));
    }
    const binding = finalPolicy.wgAndK3(checked.binding, finalChecked.binding);
    const authorized = finalPolicy.wgAndK3(initialAuth, finalAuth);
    const release = finalPolicy.wgAdmitK3(verified, binding, authorized, active(finalPolicy, o.signal));
    if (finalPolicy.wgExitK3(release) !== 1) {
      return result(release === 1 ? -1 : release,
        verified !== 1 ? (checked.reason ?? (results ? "result-denied" : "certificate-denied")) : "release-refused");
    }
    const analysis = finalPolicy.wgAndK3(checked.analysis, finalChecked.analysis);
    if (finalPolicy.wgExitK3(analysis) === 1) {
      if (results) {
        return result(1, "wgsl-result-verified", {
          report: freeze({
            binding: captured.binding,
            wgslSha256: finalChecked.report.wgslSha256,
            values: [...data.output],
            advisory: 1,
          }),
        });
      }
      return result(1, "wgsl-backend-verified", { report: finalChecked.report });
    }
    if (analysis === 0) return result(0, "cpu-retained", { report: finalChecked.report });
    return result(-1, "wgsl-backend-denied");
  } catch {
    return result(0, "operation-unresolved");
  }
}

/** Verify a supplied WGSL lowering certificate. */
export function verifyWgslBackendCertificate(input) {
  return execute(input, "verify");
}

/** Generate and independently verify a WGSL lowering. */
export function checkWgslBackend(input) {
  return execute(input, "generate");
}

/** Independently verify every output value returned for a verified WGSL kernel. */
export function verifyWgslResult(input) {
  return execute(input, "results");
}
