// Independent verification of untrusted symbolic loop-induction certificates.
// Every call reloads pinned artifacts and requests fresh authorization.
import fs from "node:fs";
import { createHash } from "node:crypto";
import { isProxy } from "node:util/types";
import { solveLoopInduction } from "./solver.mjs";

const SCHEMA = "galerina.loop-induction.v1";
export const LOOP_INDUCTION_WASM_PIN = Object.freeze({
  bytes: 2169,
  sha256: "213dcecfc47f7f1d33966588a42a68a4b80107d51aa7b2bcad2fc8efec938681",
  imports: 0,
});
const PINS = Object.freeze({
  "src/loop_induction.fungi": "9e7d265f4e1e3dbf2406fdd617f4a3980275f692a5b8926999ac3a93b27600d5",
  "wasm/loop_induction.wat": "5a614ec3c514de44febef0ea996f9f8e2793f4b3ed4354b960f09bb410d0978e",
  "wasm/loop_induction.wasm": LOOP_INDUCTION_WASM_PIN.sha256,
});

const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const integer = (v, lo, hi) => typeof v === "number" && Number.isInteger(v) && !Object.is(v, -0) && v >= lo && v <= hi;
const k3 = v => v === 1 || v === 0 || v === -1;
const I32_MIN = -2147483648;
const I32_MAX = 2147483647;
const i32 = v => integer(v, I32_MIN, I32_MAX);

function result(verdict, reason, data = {}) {
  const v = k3(verdict) ? verdict : -1;
  return Object.freeze({ verdict: v, exit: v === 1 ? 1 : -1, reason, runtimeGuard: "retain", ...(v === 1 ? data : {}) });
}

function loadPolicy() {
  const captured = Object.create(null);
  for (const [name, pin] of Object.entries(PINS)) {
    const bytes = fs.readFileSync(new URL("../" + name, import.meta.url));
    if (sha256(bytes) !== pin) throw new Error("loop induction artifact pin mismatch");
    captured[name] = bytes;
  }
  const wasm = captured["wasm/loop_induction.wasm"];
  if (wasm.length !== LOOP_INDUCTION_WASM_PIN.bytes) throw new Error("loop induction artifact size mismatch");
  const module = new WebAssembly.Module(wasm);
  if (WebAssembly.Module.imports(module).length !== 0) throw new Error("loop induction WASM imports are forbidden");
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

const INTERVALS = ["initial", "step", "limit", "length"];
const ENVELOPE = ["trips", "lowerIndex", "upperIndex", "terminalMin", "terminalMax"];

function captureProblem(policy, input) {
  const r = record(input, ["direction", ...INTERVALS, "fuel", "indexStable", "lengthStable", "accesses"]);
  if (r.state !== 1) return { state: r.state };
  const v = r.value;
  const direction = v.direction === "ascending" ? 1 : v.direction === "descending" ? 2 : -1;
  if (direction === -1) return { state: -1 };
  let state = 1;
  const combine = x => { state = policy.liAndK3(state, x); };
  const ranges = {};
  for (const name of INTERVALS) {
    const interval = record(v[name], ["min", "max"]);
    if (interval.state !== 1) { combine(interval.state); continue; }
    const { min, max } = interval.value;
    if (!i32(min) || !i32(max)) { combine(-1); continue; }
    combine(name === "step" ? policy.liStepK3(min, max) : policy.liIntervalK3(min, max));
    ranges[name] = Object.freeze({ min, max });
  }
  if (!integer(v.fuel, 0, 1000000)) combine(-1);
  const stable = policy.liStabilityK3(
    i32(v.indexStable) ? v.indexStable : -1,
    i32(v.lengthStable) ? v.lengthStable : -1,
  );
  combine(stable);
  const accesses = list(v.accesses, 1, 8);
  if (!accesses || !accesses.every(x => integer(x, -1000000, 1000000))) combine(-1);
  if (state !== 1) return { state };
  const problem = Object.freeze({
    direction: v.direction,
    ...ranges,
    fuel: v.fuel,
    indexStable: v.indexStable,
    lengthStable: v.lengthStable,
    accesses: Object.freeze(accesses),
  });
  const canonical = JSON.stringify([
    SCHEMA, problem.direction,
    ...INTERVALS.map(name => [problem[name].min, problem[name].max]),
    problem.fuel, problem.indexStable, problem.lengthStable, problem.accesses,
  ]);
  return { state: 1, problem, direction, stable, binding: sha256(canonical) };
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

// Derive the envelope independently. The invariant is that every body entry
// lies between lowerIndex and upperIndex, and every update moves toward the limit.
function deriveEnvelope(policy, captured) {
  const { problem: p, direction } = captured;
  const ascending = direction === 1;
  const start = ascending ? p.initial.min : p.initial.max;
  const limit = ascending ? p.limit.max : p.limit.min;
  const distance = policy.liDistance(direction, start, limit);
  const trips = policy.liTrips(distance, p.step.min);
  if (trips === I32_MAX) throw new Error("loop envelope refused");
  if (trips === 0) {
    return { trips: 0, lowerIndex: 0, upperIndex: 0, terminalMin: p.initial.min, terminalMax: p.initial.max };
  }
  const lowerIndex = policy.liIndexBound(direction, 1, start, limit);
  const upperIndex = policy.liIndexBound(direction, 2, start, limit);
  const terminal = policy.liTerminal(direction, start, limit, p.step.max);
  const merged = policy.liMergeTerminal(direction, ascending ? p.initial.max : p.initial.min, terminal);
  if ([lowerIndex, upperIndex, terminal, merged].includes(I32_MAX)) throw new Error("loop envelope refused");
  return {
    trips, lowerIndex, upperIndex,
    terminalMin: ascending ? p.initial.min : merged,
    terminalMax: ascending ? merged : p.initial.max,
  };
}

function checkCertificate(policy, captured, input) {
  const c = record(input, ["schema", "binding", "kind"], ["envelope", "initial", "step", "limit", "length", "endpoint", "access"]);
  if (c.state !== 1) return { verified: c.state, binding: c.state, kind: 1 };
  const cert = c.value;
  const kind = cert.kind === "induction" ? 1 : cert.kind === "counterexample" ? 2 : -1;
  const binding = cert.schema === SCHEMA && typeof cert.binding === "string" && cert.binding === captured.binding ? 1 : -1;
  const deny = { verified: -1, binding, kind };
  const unknown = { verified: 0, binding, kind };
  const { problem: p, direction } = captured;
  const and = (a, b) => policy.liAndK3(a, b);

  if (kind === 1) {
    if (Object.keys(cert).some(key => !["schema", "binding", "kind", "envelope"].includes(key))) return deny;
    const e = record(cert.envelope, ENVELOPE);
    if (e.state === 0) return unknown;
    if (e.state !== 1) return deny;
    const derived = deriveEnvelope(policy, captured);
    let verified = 1;
    for (const name of ENVELOPE) {
      if (!i32(e.value[name])) return deny;
      verified = and(verified, policy.liEqualK3(derived[name], e.value[name]));
    }
    if (verified !== 1) return deny;
    verified = and(verified, policy.liFuelK3(derived.trips, p.fuel));
    for (const offset of p.accesses) {
      verified = and(verified, policy.liAccessK3(derived.trips, derived.lowerIndex, derived.upperIndex, offset, p.length.min));
    }
    return { verified, binding, kind, envelope: Object.freeze(derived) };
  }

  if (kind === 2) {
    if (Object.hasOwn(cert, "envelope")) return deny;
    const fields = [...INTERVALS, "endpoint", "access"];
    if (fields.some(name => !Object.hasOwn(cert, name) || cert[name] === undefined)) return unknown;
    for (const name of INTERVALS) {
      if (!i32(cert[name]) || policy.liMemberK3(cert[name], p[name].min, p[name].max) !== 1) return deny;
    }
    if (cert.endpoint === "fuel") {
      if (cert.access !== -1) return deny;
      const distance = policy.liDistance(direction, cert.initial, cert.limit);
      const trips = policy.liTrips(distance, cert.step);
      return { verified: policy.liUnsafeFuelK3(trips, p.fuel), binding, kind };
    }
    const endpoint = cert.endpoint === "first" ? 1 : cert.endpoint === "last" ? 2 : -1;
    if (endpoint === -1 || !integer(cert.access, 0, p.accesses.length - 1)) return deny;
    const index = policy.liEndpoint(direction, cert.initial, cert.limit, cert.step, endpoint);
    if (index === I32_MAX) return deny;
    return { verified: policy.liUnsafeAccessK3(index, p.accesses[cert.access], cert.length), binding, kind };
  }
  return deny;
}

function execute(input, generate) {
  try {
    const r = record(input, generate ? ["problem", "authorize"] : ["problem", "certificate", "authorize"],
      generate ? ["signal", "solve"] : ["signal"]);
    if (r.state !== 1) return result(r.state, "invalid-request");
    const o = r.value;
    if (typeof o.authorize !== "function" || isProxy(o.authorize)) return result(-1, "invalid-authorizer");
    const policy = loadPolicy();
    const initialAuth = authorization(o.authorize, "loop-induction-start");
    const initial = policy.liAndK3(initialAuth, active(o.signal));
    if (policy.liExitK3(initial) !== 1) return result(initial, "request-refused");
    const captured = captureProblem(policy, o.problem);
    if (captured.state !== 1) return result(captured.state, "invalid-problem");

    let certificate = o.certificate;
    if (generate) {
      const solve = Object.hasOwn(o, "solve") ? o.solve : solveLoopInduction;
      if (typeof solve !== "function" || isProxy(solve)) return result(-1, "invalid-solver");
      certificate = solve(captured.problem, captured.binding);
    }
    const checked = checkCertificate(policy, captured, certificate);

    // Reload artifacts and ask for authorization again immediately before release.
    const finalAuth = authorization(o.authorize, "loop-induction-release");
    const finalPolicy = loadPolicy();
    const auth = finalPolicy.liAndK3(initialAuth, finalAuth);
    const certificateVerdict = finalPolicy.liReleaseK3(checked.verified, checked.binding, captured.stable, auth, active(o.signal));
    const verdict = finalPolicy.liAdmitK3(checked.kind, certificateVerdict);
    if (finalPolicy.liExitK3(verdict) === 1) {
      return result(1, "induction-verified", { binding: captured.binding, envelope: checked.envelope });
    }
    if (certificateVerdict === 1 && checked.kind === 2) return result(-1, "verified-counterexample");
    return result(verdict, verdict === 0 ? "certificate-unknown" : "certificate-denied");
  } catch {
    return result(0, "operation-unresolved");
  }
}

/** Verify a supplied certificate against the caller's loop description. */
export function verifyLoopCertificate(input) {
  return execute(input, false);
}

/** Ask an untrusted solver for a certificate and independently verify it. */
export function proveLoopInduction(input) {
  return execute(input, true);
}
