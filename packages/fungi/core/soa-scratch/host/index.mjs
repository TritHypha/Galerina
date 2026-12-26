// Independent verification of reusable flat SoA scratch pools.
// Every call reloads pinned artifacts and requests fresh authorization.
import fs from "node:fs";
import { createHash } from "node:crypto";
import { isProxy } from "node:util/types";
import { solveSoaScratch } from "./solver.mjs";

const SCHEMA = "galerina.soa-scratch.v1";
export const SOA_SCRATCH_WASM_PIN = Object.freeze({
  bytes: 1799,
  sha256: "ba0b6590fd03ceb3a74e43b2dea5b17a668d2d045abbb637ca04f78c43e7150c",
  imports: 0,
});
const PINS = Object.freeze({
  "src/soa_scratch.fungi": "fcad96471636124c03123a07acd5cff169ec8c997fdd7d51c774df78627a636a",
  "wasm/soa_scratch.wat": "b5127cf1105df0d5194f48ed92919d5bdd94dca1f073ee07fee6eab4445a755b",
  "wasm/soa_scratch.wasm": "ba0b6590fd03ceb3a74e43b2dea5b17a668d2d045abbb637ca04f78c43e7150c"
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
    if (sha256(bytes) !== pin) throw new Error("SoA scratch artifact pin mismatch");
    captured[name] = bytes;
  }
  const wasm = captured["wasm/soa_scratch.wasm"];
  if (wasm.length !== SOA_SCRATCH_WASM_PIN.bytes) throw new Error("SoA scratch artifact size mismatch");
  const module = new WebAssembly.Module(wasm);
  if (WebAssembly.Module.imports(module).length !== 0) throw new Error("SoA scratch WASM imports are forbidden");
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
  if (signal === undefined) return policy.ssActiveK3(0);
  try {
    return policy.ssActiveK3(abortedGetter.call(signal) ? 1 : 0);
  } catch {
    return -1;
  }
}



const TYPES = Object.freeze(Object.assign(Object.create(null), { i8: 1, i16: 2, i32: 3 }));

function freeze(value) {
  if (value !== null && typeof value === "object") {
    for (const key of Object.keys(value)) freeze(value[key]);
    Object.freeze(value);
  }
  return value;
}

function captureProblem(policy, input) {
  let state = 1;
  const combine = v => { state = policy.ssAndK3(state, v); return v; };
  const missing = v => { combine(v === undefined ? 0 : -1); };
  const num = v => {
    if (integer(v, I32_MIN, I32_MAX)) return v;
    missing(v);
    return 0;
  };
  const range = (v, lo, hi) => {
    const n = num(v);
    if (v !== undefined && integer(v, I32_MIN, I32_MAX)) combine(policy.ssRangeK3(n, lo, hi));
    return n;
  };
  const items = (v, min, max) => {
    if (v === undefined) { combine(0); return []; }
    const out = list(v, min, max);
    if (!out) { combine(-1); return []; }
    combine(policy.ssRangeK3(out.length, min, max));
    return out;
  };
  const rec = (v, fields) => {
    const r = record(v, fields);
    if (r.state === -1) { combine(-1); return Object.create(null); }
    combine(r.state);
    return r.value;
  };

  const p = rec(input, ["workers", "capacity", "leases", "operations"]);
  const workers = range(p.workers, 1, 4);
  const capacity = range(p.capacity, 0, 256);
  let previous = 0;
  const leases = items(p.leases, 1, 16).map(raw => {
    const l = rec(raw, ["worker", "rows", "columns", "begin", "end", "reuse"]);
    const worker = num(l.worker);
    if (integer(l.worker, I32_MIN, I32_MAX)) combine(policy.ssIndexK3(worker, workers));
    const rows = range(l.rows, 1, 32);
    const columns = items(l.columns, 1, 8).map(c => {
      if (c !== "i8" && c !== "i16" && c !== "i32") missing(c);
      return c;
    });
    const begin = range(l.begin, 0, 63);
    const end = range(l.end, 1, 64);
    if (integer(l.begin, 0, 63) && integer(l.end, 1, 64)) {
      combine(policy.ssLifetimeK3(begin, end));
      combine(policy.ssOrderK3(previous, begin));
      previous = begin;
    }
    const reuse = range(l.reuse, -1, 1);
    return { worker, rows, columns, begin, end, reuse };
  });

  previous = 0;
  const generations = Array(Math.max(0, Math.min(4, workers))).fill(0);
  const leaseGenerations = leases.map(l => {
    if (l.worker >= 0 && l.worker < generations.length) {
      generations[l.worker]++;
      return generations[l.worker];
    }
    return 0;
  });
  const operations = items(p.operations, 0, 128).map(raw => {
    const opDescriptor = raw !== null && typeof raw === "object" && !isProxy(raw)
      ? Object.getOwnPropertyDescriptor(raw, "op") : undefined;
    const isWrite = opDescriptor !== undefined && "value" in opDescriptor && opDescriptor.value === "write";
    const fields = ["op", "lease", "worker", "generation", "column", "row", "time"];
    const o = rec(raw, isWrite ? [...fields, "value"] : fields);
    const op = o.op;
    if (op !== undefined && op !== "write" && op !== "read") combine(-1);
    const lease = num(o.lease);
    if (integer(o.lease, I32_MIN, I32_MAX)) combine(policy.ssIndexK3(lease, leases.length));
    const worker = range(o.worker, 0, 3);
    const generation = range(o.generation, 1, 16);
    const column = range(o.column, 0, 7);
    const row = range(o.row, 0, 31);
    const time = range(o.time, 0, 64);
    if (integer(o.time, 0, 64)) {
      combine(policy.ssOrderK3(previous, time));
      previous = time;
    }
    const l = integer(o.lease, 0, leases.length - 1) ? leases[lease] : undefined;
    if (l) {
      if (integer(o.worker, I32_MIN, I32_MAX)) combine(policy.ssSameK3(l.worker, worker));
      if (integer(o.generation, I32_MIN, I32_MAX)) combine(policy.ssSameK3(leaseGenerations[lease], generation));
      if (integer(o.column, I32_MIN, I32_MAX)) combine(policy.ssIndexK3(column, l.columns.length));
      if (integer(o.row, I32_MIN, I32_MAX)) combine(policy.ssIndexK3(row, l.rows));
      if (integer(o.time, I32_MIN, I32_MAX)) combine(policy.ssAccessK3(time, l.begin, l.end));
    }
    const out = { op, lease, worker, generation, column, row, time };
    if (op === "write") {
      out.value = num(o.value);
      if (l && integer(o.value, I32_MIN, I32_MAX) && integer(o.column, 0, l.columns.length - 1)) {
        const kind = TYPES[l.columns[column]];
        if (kind !== undefined) combine(policy.ssValueK3(kind, out.value));
      }
    }
    return out;
  });
  if (state !== 1) return { state };
  const problem = freeze({ workers, capacity, leases, operations });
  return { state: 1, problem, leaseGenerations, binding: sha256(JSON.stringify([SCHEMA, problem])) };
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
      const a = list(v, 0, 128);
      if (!a) throw fail;
      return a.map(x => copy(x, depth + 1));
    }
    const r = record(v, [], ["schema", "binding", "layouts", "addresses", "mode", "worker", "generation", "offset", "stride", "length"]);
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
    const top = record(value, ["schema", "binding", "layouts", "addresses"]);
    if (top.state !== 1) return { state: top.state };
    if (typeof value.schema !== "string" || typeof value.binding !== "string") return { state: -1 };
    if (!Array.isArray(value.layouts) || !Array.isArray(value.addresses)) return { state: -1 };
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
  const { problem, leaseGenerations } = captured;
  const denied = (reason, verified = -1) => ({ verified, binding: 1, reason });
  const layoutCoverage = policy.ssCoverageK3(cert.layouts.length, problem.leases.length);
  if (layoutCoverage !== 1) return denied(layoutCoverage === 0 ? "certificate-incomplete" : "certificate-denied", layoutCoverage);
  const addressCoverage = policy.ssCoverageK3(cert.addresses.length, problem.operations.length);
  if (addressCoverage !== 1) return denied(addressCoverage === 0 ? "certificate-incomplete" : "certificate-denied", addressCoverage);

  const pools = Array.from({ length: problem.workers }, () => ({
    cells: new Int32Array(problem.capacity),
    highWater: 0,
  }));
  let reused = 0;
  let requestedCells = 0;
  let clearedCells = 0;
  const released = problem.leases.map(() => false);

  function releaseThrough(time) {
    for (let i = 0; i < problem.leases.length; i++) {
      if (released[i] || i >= allocated) continue;
      const lease = problem.leases[i];
      if (policy.ssLiveK3(lease.end, time) !== 0) continue;
      const l = cert.layouts[i];
      const cells = pools[l.worker].cells;
      for (let a = l.offset; a < l.offset + l.length; a++) {
        cells[a] = 0;
        if (policy.ssClearK3(cells[a]) !== 1) return -1;
        clearedCells++;
      }
      released[i] = true;
    }
    return 1;
  }

  let allocated = 0;
  try {
    for (let i = 0; i < problem.leases.length; i++) {
      const lease = problem.leases[i];
      const l = cert.layouts[i];
      if (!exact(l, ["mode", "worker", "generation", "offset", "stride", "length"])) return denied("layout-denied");
      for (const key of ["worker", "generation", "offset", "stride", "length"]) {
        if (!integer(l[key], I32_MIN, I32_MAX)) return denied("layout-denied");
      }
      const mode = l.mode === "reuse" ? 1 : l.mode === "fresh" ? 2 : 0;
      const pool = pools[lease.worker];
      let v = 1;
      const combine = x => { v = policy.ssAndK3(v, x); };
      combine(policy.ssModeK3(lease.reuse, mode));
      combine(policy.ssSameK3(lease.worker, l.worker));
      combine(policy.ssSameK3(leaseGenerations[i], l.generation));
      combine(policy.ssLayoutK3(lease.rows, lease.columns.length, l.stride, l.length));
      combine(policy.ssFitK3(l.offset, l.length, problem.capacity));
      combine(policy.ssPlacementK3(mode, l.offset, pool.highWater));
      if (v !== 1) return denied("layout-denied", v);

      const available = offset => {
        if (policy.ssFitK3(offset, l.length, problem.capacity) !== 1) return false;
        for (let j = 0; j < i; j++) {
          const previous = problem.leases[j];
          if (previous.worker !== lease.worker) continue;
          const live = policy.ssLiveK3(previous.end, lease.begin);
          if (live === 0) continue;
          if (live !== 1) return false;
          const other = cert.layouts[j];
          if (policy.ssDisjointK3(offset, offset + l.length, other.offset, other.offset + other.length) !== 1) return false;
        }
        return true;
      };
      if (!available(l.offset)) return denied("layout-denied");
      if (mode === 1) {
        for (let earlier = 0; earlier < l.offset; earlier += 4) {
          if (available(earlier)) return denied("layout-denied");
        }
      }
      if (l.offset < pool.highWater) reused++;
      pool.highWater = Math.max(pool.highWater, l.offset + l.length);
      requestedCells += l.length;
      allocated++;
    }

    const initialized = problem.leases.map(() => new Set());
    const reads = [];
    for (let i = 0; i < problem.operations.length; i++) {
      const o = problem.operations[i];
      if (releaseThrough(o.time) !== 1) return denied("clearing-denied");
      const lease = problem.leases[o.lease];
      const l = cert.layouts[o.lease];
      const address = cert.addresses[i];
      if (!integer(address, I32_MIN, I32_MAX)) return denied("address-denied");
      let v = policy.ssAddressK3(l.offset, o.column, l.stride, o.row, address);
      v = policy.ssAndK3(v, policy.ssIndexK3(address, problem.capacity));
      v = policy.ssAndK3(v, policy.ssAccessK3(o.time, lease.begin, lease.end));
      if (v !== 1 || released[o.lease]) return denied("address-denied", v === 1 ? -1 : v);
      const cells = pools[l.worker].cells;
      if (o.op === "write") {
        if (policy.ssValueK3(TYPES[lease.columns[o.column]], o.value) !== 1) return denied("value-denied");
        cells[address] = o.value;
        initialized[o.lease].add(address);
      } else {
        const ready = policy.ssInitializedK3(initialized[o.lease].has(address) ? 1 : 0);
        if (ready !== 1) return denied("uninitialized-read", ready);
        reads.push({ operation: i, value: cells[address] });
      }
    }
    if (releaseThrough(64) !== 1) return denied("clearing-denied");
    for (const pool of pools) {
      for (const value of pool.cells) {
        if (policy.ssClearK3(value) !== 1) return denied("clearing-denied");
      }
    }
    const report = freeze({
      binding: captured.binding,
      layouts: cert.layouts.map(l => ({ ...l })),
      addresses: [...cert.addresses],
      reads,
      reused,
      highWater: pools.map(p => p.highWater),
      requestedCells,
      clearedCells,
      advisory: 1,
    });
    return { verified: 1, binding: 1, analysis: policy.ssReusedK3(reused), report };
  } finally {
    for (const pool of pools) pool.cells.fill(0);
  }
}

function execute(input, generate) {
  try {
    const r = record(input, generate ? ["problem", "authorize"] : ["problem", "certificate", "authorize"],
      generate ? ["solve", "signal"] : ["signal"]);
    if (r.state !== 1) return result(r.state, "invalid-request");
    const o = r.value;
    if (typeof o.authorize !== "function" || isProxy(o.authorize)) return result(-1, "invalid-authorizer");
    const policy = loadPolicy();
    const initialAuth = callback(o.authorize, "soa-scratch-start");
    const initial = policy.ssAndK3(initialAuth, active(policy, o.signal));
    if (policy.ssExitK3(initial) !== 1) return result(initial, "request-refused");

    const captured = captureProblem(policy, o.problem);
    if (captured.state !== 1) return result(captured.state, "invalid-problem");

    let certificate = o.certificate;
    if (generate) {
      const solve = Object.hasOwn(o, "solve") ? o.solve : solveSoaScratch;
      if (solve === undefined) return result(0, "solver-missing");
      if (typeof solve !== "function" || isProxy(solve)) return result(-1, "invalid-solver");
      certificate = solve(captured.problem, captured.binding);
    }
    const snapshot = captureCertificate(certificate);
    if (snapshot.state !== 1) return result(snapshot.state, "invalid-certificate");
    const checked = checkCertificate(policy, captured, snapshot.value);

    const finalAuth = callback(o.authorize, "soa-scratch-release");
    const finalPolicy = loadPolicy();
    const finalChecked = checkCertificate(finalPolicy, captured, snapshot.value);
    const verified = finalPolicy.ssAndK3(checked.verified, finalChecked.verified);
    const binding = finalPolicy.ssAndK3(checked.binding, finalChecked.binding);
    const authorized = finalPolicy.ssAndK3(initialAuth, finalAuth);
    const release = finalPolicy.ssAdmitK3(verified, binding, authorized, active(finalPolicy, o.signal));
    if (finalPolicy.ssExitK3(release) !== 1) {
      return result(release === 1 ? -1 : release,
        verified !== 1 ? (checked.reason ?? "certificate-denied") : "release-refused");
    }
    const analysis = finalPolicy.ssAndK3(checked.analysis, finalChecked.analysis);
    if (finalPolicy.ssExitK3(analysis) === 1) return result(1, "soa-scratch-verified", { report: finalChecked.report });
    if (analysis === 0) return result(0, "no-scratch-reuse", { report: finalChecked.report });
    return result(-1, "soa-scratch-denied");
  } catch {
    return result(0, "operation-unresolved");
  }
}

/** Verify a supplied SoA scratch certificate. */
export function verifySoaScratchCertificate(input) {
  return execute(input, false);
}

/** Generate and independently verify a SoA scratch plan. */
export function checkSoaScratch(input) {
  return execute(input, true);
}
