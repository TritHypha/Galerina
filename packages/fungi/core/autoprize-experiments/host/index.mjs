// RD-3998 rounding witness and isolated paired experiments.
// Every public operation reloads pinned artifacts and requests fresh authorization.
// Results are advisory: this module never changes the default.
import fs from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import { isProxy } from "node:util/types";
import { performance } from "node:perf_hooks";

export const AUTOPRIZE_EXPERIMENTS_WASM_PIN = Object.freeze({
  bytes: 2613,
  sha256: "cf9c846c64e382d1f7c8f896a0ecff78dcb5bca606e624a10dad7f05bf71a56e",
  imports: 0,
});
const PINS = Object.freeze({
  "src/autoprize_experiments.fungi": "a43a2b4990af6820c5ae4b1468afa68142b5888b8085dc53dc5716316feee632",
  "wasm/autoprize_experiments.wat": "23813a07e177f13309a32201a614cfa484f4bd79ab227c890f49b843bfdd4af1",
  "wasm/autoprize_experiments.wasm": AUTOPRIZE_EXPERIMENTS_WASM_PIN.sha256,
});
const MANIFEST_PIN = "56e0b300fd11bd517791c971f7bdd3d9615350691f34656639baad69a2d42a51";

const SCALE = 16777216;
const f32 = Math.fround;
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const integer = (v, lo, hi) => typeof v === "number" && Number.isInteger(v) && !Object.is(v, -0) && v >= lo && v <= hi;
const k3 = v => v === 1 || v === 0 || v === -1;

export const DEFAULT_CONFIGURATION = Object.freeze({ layout: 0, offset: 0, padding: 0, prefetch: 0 });
const config = (layout, offset, padding, prefetch) => Object.freeze({ layout, offset, padding, prefetch });
export const EXPERIMENTS = Object.freeze([
  Object.freeze({ name: "layout", factor: 1, control: config(0, 0, 0, 0), candidate: config(1, 0, 0, 0) }),
  Object.freeze({ name: "alignment", factor: 2, control: config(1, 1, 0, 0), candidate: config(1, 0, 0, 0) }),
  Object.freeze({ name: "scratch-padding", factor: 3, control: config(1, 0, 0, 0), candidate: config(1, 0, 16, 0) }),
  Object.freeze({ name: "prefetch", factor: 4, control: config(1, 0, 0, 0), candidate: config(1, 0, 0, 1) }),
]);
const FIELDS = ["layout", "offset", "padding", "prefetch"];
const SETTINGS = Object.freeze([
  Object.freeze({ size: 8, signed: true }),
  Object.freeze({ size: 8, signed: false }),
  Object.freeze({ size: 16, signed: true }),
  Object.freeze({ size: 16, signed: false }),
]);

function freeze(value) {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}

function result(verdict, reason, data = {}) {
  const v = k3(verdict) ? verdict : -1;
  return freeze({
    verdict: v,
    exit: v === 1 ? 1 : -1,
    reason,
    selectedDefault: "baseline",
    defaultChanged: false,
    fullPromotion: 0,
    ...data,
  });
}

function loadPolicy() {
  const captured = Object.create(null);
  for (const [name, pin] of Object.entries(PINS)) {
    const bytes = fs.readFileSync(new URL("../" + name, import.meta.url));
    if (sha256(bytes) !== pin) throw new Error("artifact pin mismatch");
    captured[name] = bytes;
  }
  const manifest = fs.readFileSync(new URL("../wasm/build-manifest.json", import.meta.url));
  if (sha256(manifest) !== MANIFEST_PIN) throw new Error("manifest pin mismatch");
  const wasm = captured["wasm/autoprize_experiments.wasm"];
  if (wasm.length !== AUTOPRIZE_EXPERIMENTS_WASM_PIN.bytes) throw new Error("artifact size mismatch");
  const module = new WebAssembly.Module(wasm);
  if (WebAssembly.Module.imports(module).length !== 0) throw new Error("WASM imports are forbidden");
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

function authorization(authorize, action) {
  if (authorize === undefined) return 0;
  if (typeof authorize !== "function" || isProxy(authorize)) return -1;
  try {
    const value = authorize(action);
    if (value === undefined) return 0;
    return k3(value) ? value : -1;
  } catch {
    return 0;
  }
}

function scalar(policy, value) {
  return policy.aeEvidenceK3(integer(value, -2147483648, 2147483647) ? value : -2);
}

function direct(a, b) {
  const [x, y, z, w] = a;
  const [d, e, g, h] = b;
  return [x * d + y * g, x * e + y * h, z * d + w * g, z * e + w * h];
}

function winograd(a, b) {
  const [x, y, z, w] = a;
  const [d, e, g, h] = b;
  const s1 = f32(z + w), s2 = f32(s1 - x), s3 = f32(x - z), s4 = f32(y - s2);
  const t1 = f32(e - d), t2 = f32(h - t1), t3 = f32(h - e), t4 = f32(t2 - g);
  const [p1, p2, p3, p4, p5, p6, p7] = [x * d, y * g, s4 * h, w * t4, s1 * t1, s2 * t2, s3 * t3].map(f32);
  const u2 = f32(p1 + p6), u3 = f32(u2 + p7);
  return [f32(p1 + p2), f32(f32(u2 + p3) + p5), f32(u3 - p4), f32(u3 + p5)];
}

function scaled(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) return undefined;
  const n = value * SCALE;
  return integer(n, -2147483647, 2147483646) ? (Object.is(n, -0) ? 0 : n) : undefined;
}

// Check both retained witnesses. Optional supplied outputs replace the host Winograd
// outputs only for regression checking; they never replace the reference.
function witness(policy, supplied) {
  let candidates;
  if (supplied !== undefined) {
    candidates = list(supplied, 2, 2);
    if (!candidates) return { verdict: -1 };
    candidates = candidates.map(row => list(row, 4, 4));
    if (candidates.some(row => !row)) return { verdict: -1 };
  }
  let verdict = 1;
  const cases = [];
  for (const [c, v] of [SCALE, 1].entries()) {
    const a = [1, 1, v / SCALE, 1];
    const b = [1, -1, -1, 1];
    const reference = direct(a, b);
    const rounded = candidates ? candidates[c] : winograd(a, b);
    for (let i = 0; i < 4; i++) {
      if (rounded[i] === undefined) {
        verdict = policy.aeAndK3(verdict, 0);
        continue;
      }
      const r = scaled(reference[i]), w = scaled(rounded[i]);
      const check = r === undefined || w === undefined ? -1 : policy.aeWitnessElementK3(v, i, r, w);
      verdict = policy.aeAndK3(verdict, check);
    }
    const maxError = rounded.every(x => typeof x === "number" && Number.isFinite(x))
      ? Math.max(...rounded.map((x, i) => Math.abs(x - reference[i])))
      : undefined;
    if (maxError === undefined) {
      if (!rounded.some(x => x === undefined)) verdict = policy.aeAndK3(verdict, -1);
    } else {
      const expected = c === 0 ? 0 : 1;
      verdict = policy.aeAndK3(verdict, policy.aeEqualK3(scaled(maxError) ?? -1, expected));
    }
    cases.push({
      v: v / SCALE,
      direct: reference.map(x => Object.is(x, -0) ? 0 : x),
      winograd: rounded.map(x => x === undefined ? "UNKNOWN" : (typeof x === "number" && Number.isFinite(x) ? (Object.is(x, -0) ? 0 : x) : "INVALID")),
      maxError: maxError === undefined ? "UNKNOWN" : maxError,
    });
  }
  return { verdict, cases };
}

export function checkRoundingWitness(options) {
  try {
    const r = record(options, ["authorize"], ["outputs"]);
    if (r.state !== 1) return result(r.state, "invalid-or-missing-options");
    const policy = loadPolicy();
    const auth = scalar(policy, authorization(r.value.authorize, "rounding-witness"));
    if (policy.aeExitK3(auth) !== 1) return result(auth, "authorization");
    let checked;
    if (Object.hasOwn(r.value, "outputs") && r.value.outputs === undefined) checked = { verdict: 0 };
    else checked = witness(policy, r.value.outputs);
    const finalAuth = scalar(policy, authorization(r.value.authorize, "rounding-witness-release"));
    const verdict = policy.aeAndK3(finalAuth, checked.verdict);
    if (policy.aeExitK3(verdict) !== 1) return result(verdict, "rounding-witness");
    return result(1, "rounding-witness", { cases: checked.cases });
  } catch {
    return result(-1, "host-integrity-or-execution");
  }
}

function captureConfig(value) {
  const r = record(value, FIELDS);
  if (r.state !== 1) return { state: r.state };
  const c = r.value;
  if (!integer(c.layout, 0, 1) || !integer(c.offset, 0, 1) ||
      ![0, 16].includes(c.padding) || !integer(c.padding, 0, 16) ||
      !integer(c.prefetch, 0, 1)) return { state: -1 };
  return { state: 1, value: config(c.layout, c.offset, c.padding, c.prefetch) };
}

function isolation(policy, factor, control, candidate) {
  let mask = 0;
  for (let i = 0; i < FIELDS.length; i++) {
    if (control[FIELDS[i]] !== candidate[FIELDS[i]]) mask |= 1 << i;
  }
  return policy.aeIsolationK3(factor, mask);
}

export function checkExperimentIsolation(factor, control, candidate) {
  try {
    const policy = loadPolicy();
    const a = captureConfig(control), b = captureConfig(candidate);
    const states = policy.aeAndK3(a.state, b.state);
    if (states !== 1) return result(states, "experiment-configuration");
    const f = integer(factor, -2147483648, 2147483647) ? factor : -2;
    const verdict = isolation(policy, f, a.value, b.value);
    return result(verdict, "experiment-isolation");
  } catch {
    return result(-1, "host-integrity-or-execution");
  }
}

function storage(length, offset) {
  return new Float32Array(new ArrayBuffer((length + offset) * 4), offset * 4, length);
}

function multiply(policy, a, b, n, cfg) {
  let right = b;
  let stride = n;
  if (cfg.layout === 1) {
    stride = n + cfg.padding;
    right = storage(n * stride, cfg.offset);
    for (let k = 0; k < n; k++) {
      for (let j = 0; j < n; j++) right[k * stride + j] = b[k * n + j];
    }
  }
  const out = new Float32Array(n * n);
  let lookahead = 0;
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < n; k++) {
      const av = a[i * n + k];
      if (cfg.prefetch === 1 && k + 1 < n) {
        const next = (k + 1) * stride;
        if (policy.aePrefetchK3(next, right.length) !== 1) throw new Error("look-ahead outside buffer");
        lookahead += right[next];
      }
      for (let j = 0; j < n; j++) {
        out[i * n + j] = f32(out[i * n + j] + f32(av * right[k * stride + j]));
      }
    }
  }
  return { out, lookahead };
}

function inputs(size, signed, seed) {
  const a = new Float32Array(size * size);
  const b = new Float32Array(size * size);
  let state = seed >>> 0;
  const next = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const value = (state >>> 16) % 9;
    return signed ? (value - 4) / 4 : value / 4;
  };
  for (let i = 0; i < a.length; i++) { a[i] = next(); b[i] = next(); }
  return { a, b };
}

function referenceProduct(a, b, n) {
  const out = new Float64Array(n * n);
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < n; k++) {
      for (let j = 0; j < n; j++) out[i * n + j] += a[i * n + k] * b[k * n + j];
    }
  }
  return out;
}

function accuracy(policy, output, reference) {
  if (!output || output.length !== reference.length) return -1;
  let worst = 0;
  for (let i = 0; i < reference.length; i++) {
    const value = output[i];
    if (typeof value !== "number" || !Number.isFinite(value)) return policy.aeAccuracyK3(-1, 0, 2000);
    worst = Math.max(worst, Math.abs(value - reference[i]));
  }
  const units = Math.min(2147483647, Math.ceil(worst * 1000000));
  return policy.aeAccuracyK3(1, units, 2000);
}

export function checkMatrixOutput(output, reference) {
  try {
    const policy = loadPolicy();
    const a = list(output, 1, 4096), b = list(reference, 1, 4096);
    if (output === undefined || reference === undefined) return result(0, "matrix-output");
    if (!a || !b || b.some(x => typeof x !== "number" || !Number.isFinite(x))) return result(-1, "matrix-output");
    if (a.some(x => x === undefined)) {
      const invalid = a.some(x => x !== undefined && (typeof x !== "number" || !Number.isFinite(x)));
      return result(invalid || a.length !== b.length ? -1 : 0, "matrix-output");
    }
    return result(accuracy(policy, a, b), "matrix-output");
  } catch {
    return result(-1, "host-integrity-or-execution");
  }
}

function cpuMicros() {
  const t = process.threadCpuUsage();
  return t.user + t.system;
}

let sink = 0;
function measure(policy, data, reference, size, cfg, repetitions) {
  let last;
  const cpuStart = cpuMicros();
  const start = performance.now();
  for (let i = 0; i < repetitions; i++) {
    last = multiply(policy, data.a, data.b, size, cfg);
    sink += last.lookahead;
  }
  const elapsed = performance.now() - start;
  const cpu = cpuMicros() - cpuStart;
  return {
    elapsed: Math.max(1, Math.round(elapsed * 1000000)),
    cpu: Math.round(cpu),
    accuracy: accuracy(policy, last.out, reference),
  };
}

// Normalize aggregate times into the bounded integer domain while preserving ratios.
function gain(policy, baseline, candidate) {
  if (!Number.isFinite(baseline) || !Number.isFinite(candidate)) return -1;
  if (baseline < 0 || candidate < 0) return -1;
  if (baseline === 0 || candidate === 0) return 0;
  const divisor = Math.max(1, Math.ceil(Math.max(baseline, candidate) / 20000000));
  const a = Math.floor(baseline / divisor), b = Math.ceil(candidate / divisor);
  if (a < 1 || b < 1) return 0;
  return policy.aeGainK3(a, b);
}

const PAIR_FIELDS = [
  "session", "stage", "experiment", "index", "setting", "baselineId", "candidateId",
  "order", "control", "candidate", "baselineElapsed", "candidateElapsed",
  "baselineCpu", "candidateCpu", "baselineAccuracy", "candidateAccuracy",
];

function evaluateStage(policy, rowsInput, session, stage, experiment, seen) {
  if (rowsInput === undefined) return { verdict: 0 };
  const rows = list(rowsInput, 0, 64);
  if (!rows) return { verdict: -1 };
  let verdict = 1, failures = 0, forward = 0, reverse = 0;
  let be = 0, ce = 0, bc = 0, cc = 0;
  const settings = SETTINGS.map(() => ({ be: 0, ce: 0, bc: 0, cc: 0, count: 0 }));
  for (let i = 0; i < rows.length; i++) {
    const r = record(rows[i], PAIR_FIELDS);
    if (r.state !== 1) {
      verdict = policy.aeAndK3(verdict, r.state);
      continue;
    }
    const p = r.value;
    const control = captureConfig(p.control), candidate = captureConfig(p.candidate);
    const configState = policy.aeAndK3(control.state, candidate.state);
    let isolated = configState;
    if (configState === 1) {
      isolated = isolation(policy, experiment.factor, control.value, candidate.value);
      for (const field of FIELDS) {
        if (control.value[field] !== experiment.control[field] || candidate.value[field] !== experiment.candidate[field]) isolated = -1;
      }
    }
    let fresh = 1;
    for (const id of [p.baselineId, p.candidateId]) {
      if (typeof id !== "string" || id.length < 1 || id.length > 128) fresh = -1;
      else if (seen.has(id)) fresh = -1;
      else seen.add(id);
    }
    const binding = p.session === session && p.stage === stage && p.experiment === experiment.name &&
      p.index === i && p.setting === Math.floor(i / 2) % SETTINGS.length ? 1 : -1;
    const acc = policy.aeAndK3(scalar(policy, p.baselineAccuracy), scalar(policy, p.candidateAccuracy));
    if (acc !== 1) failures++;
    const order = integer(p.order, 0, 2) ? p.order : -2;
    verdict = policy.aeAndK3(verdict, policy.aePairK3(fresh, binding, isolated, acc, order, i));
    if (order === 1) forward++;
    if (order === 2) reverse++;
    const times = [p.baselineElapsed, p.candidateElapsed, p.baselineCpu, p.candidateCpu];
    if (!times.every(t => integer(t, 0, 1000000000000))) {
      verdict = policy.aeAndK3(verdict, -1);
      continue;
    }
    if (p.baselineElapsed === 0 || p.candidateElapsed === 0) verdict = policy.aeAndK3(verdict, -1);
    if (p.baselineCpu === 0 || p.candidateCpu === 0) verdict = policy.aeAndK3(verdict, 0);
    be += p.baselineElapsed; ce += p.candidateElapsed;
    bc += p.baselineCpu; cc += p.candidateCpu;
    if (integer(p.setting, 0, SETTINGS.length - 1)) {
      const s = settings[p.setting];
      s.be += p.baselineElapsed; s.ce += p.candidateElapsed;
      s.bc += p.baselineCpu; s.cc += p.candidateCpu;
      s.count++;
    }
  }
  let wins = 0;
  for (const s of settings) {
    if (s.count === 0) verdict = policy.aeAndK3(verdict, 0);
    else if (gain(policy, s.be, s.ce) === 1 && gain(policy, s.bc, s.cc) === 1) wins++;
  }
  const elapsed = gain(policy, be, ce), cpu = gain(policy, bc, cc);
  const summary = policy.aeStageK3(rows.length, failures, forward, reverse, wins, SETTINGS.length, elapsed, cpu);
  verdict = policy.aeAndK3(verdict, summary);
  return {
    verdict,
    pairs: rows.length,
    accuracyFailures: failures,
    forward,
    reverse,
    wins,
    settings: SETTINGS.length,
    baselineElapsedNs: be,
    candidateElapsedNs: ce,
    baselineCpuMicros: bc,
    candidateCpuMicros: cc,
  };
}

function evaluateEvidence(policy, evidence, session, auth, witnessVerdict) {
  const r = record(evidence, EXPERIMENTS.map(e => e.name));
  if (r.state === -1) return { verdict: -1, experiments: [] };
  const seen = new Set();
  const stagesSeen = new Set();
  let independent = 1;
  const experiments = [];
  const verdicts = [];
  for (const experiment of EXPERIMENTS) {
    const value = r.value ? r.value[experiment.name] : undefined;
    const e = record(value, ["initial", "confirmation", "initialStage", "confirmationStage"]);
    if (e.state !== 1) {
      verdicts.push(e.state);
      experiments.push({ name: experiment.name, verdict: e.state });
      continue;
    }
    const v = e.value;
    if (v.initialStage !== experiment.name + ":initial" || v.confirmationStage !== experiment.name + ":confirmation") independent = -1;
    for (const stage of [v.initialStage, v.confirmationStage]) {
      if (stagesSeen.has(stage)) independent = -1;
      stagesSeen.add(stage);
    }
    const initial = evaluateStage(policy, v.initial, session, v.initialStage, experiment, seen);
    const confirmation = evaluateStage(policy, v.confirmation, session, v.confirmationStage, experiment, seen);
    const verdict = policy.aeAndK3(initial.verdict, confirmation.verdict);
    verdicts.push(verdict);
    experiments.push({ name: experiment.name, verdict, initial, confirmation });
  }
  const rollback = policy.aeEqualK3(
    DEFAULT_CONFIGURATION.layout + DEFAULT_CONFIGURATION.offset + DEFAULT_CONFIGURATION.padding + DEFAULT_CONFIGURATION.prefetch,
    0,
  );
  const verdict = policy.aeReviewK3(auth, witnessVerdict, ...verdicts, independent, rollback);
  return { verdict: policy.aeAndK3(verdict, r.state), experiments };
}

// Evaluate captured measurements for diagnosis or regression testing.
// Supplied evidence is never a reusable authorization and never changes a default.
export function evaluateExperimentEvidence(options) {
  try {
    const r = record(options, ["authorize", "session", "evidence"]);
    if (r.state !== 1) return result(r.state, "invalid-or-missing-options");
    const { authorize, session, evidence } = r.value;
    if (typeof session !== "string" || session.length < 1 || session.length > 128) return result(-1, "invalid-session");
    const policy = loadPolicy();
    const auth = scalar(policy, authorization(authorize, "evaluate-experiments"));
    if (policy.aeExitK3(auth) !== 1) return result(auth, "authorization");
    const w = witness(policy);
    const evaluated = evaluateEvidence(policy, evidence, session, auth, w.verdict);
    const finalPolicy = loadPolicy();
    const finalAuth = scalar(finalPolicy, authorization(authorize, "release-experiment-review"));
    const verdict = finalPolicy.aeAndK3(finalAuth, evaluated.verdict);
    if (finalPolicy.aeExitK3(finalAuth) !== 1) return result(finalAuth, "authorization");
    return result(verdict, "experiment-review", { diagnosticOnly: true, experiments: evaluated.experiments });
  } catch {
    return result(-1, "host-integrity-or-execution");
  }
}

// Run four separate experiments, each with an initial and a fresh confirmation stage.
export function runAutoPrizeExperiments(options) {
  try {
    const r = record(options, ["authorize"], ["repetitions"]);
    if (r.state !== 1) return result(r.state, "invalid-or-missing-options");
    const authorize = r.value.authorize;
    const repetitions = Object.hasOwn(r.value, "repetitions") ? r.value.repetitions : 20;
    if (!integer(repetitions, 1, 200)) return result(repetitions === undefined ? 0 : -1, "invalid-repetitions");
    let policy = loadPolicy();
    let auth = scalar(policy, authorization(authorize, "start-experiments"));
    if (policy.aeExitK3(auth) !== 1) return result(auth, "authorization");
    const w = witness(policy);
    if (policy.aeExitK3(w.verdict) !== 1) return result(w.verdict, "rounding-witness");

    const session = randomUUID();
    const evidence = Object.create(null);
    let seed = 3998;
    for (const experiment of EXPERIMENTS) {
      policy = loadPolicy();
      auth = scalar(policy, authorization(authorize, "experiment:" + experiment.name));
      if (policy.aeExitK3(auth) !== 1) return result(auth, "authorization");
      const entry = {
        initialStage: experiment.name + ":initial",
        confirmationStage: experiment.name + ":confirmation",
        initial: [],
        confirmation: [],
      };
      for (const phase of ["initial", "confirmation"]) {
        const stage = entry[phase + "Stage"];
        for (let index = 0; index < 16; index++) {
          const setting = Math.floor(index / 2) % SETTINGS.length;
          const { size, signed } = SETTINGS[setting];
          const data = inputs(size, signed, seed++);
          const reference = referenceProduct(data.a, data.b, size);
          // Warm both variants outside the measured interval.
          multiply(policy, data.a, data.b, size, experiment.control);
          multiply(policy, data.a, data.b, size, experiment.candidate);
          const order = index % 2 === 0 ? 1 : 2;
          let baseline, candidate;
          if (order === 1) {
            baseline = measure(policy, data, reference, size, experiment.control, repetitions);
            candidate = measure(policy, data, reference, size, experiment.candidate, repetitions);
          } else {
            candidate = measure(policy, data, reference, size, experiment.candidate, repetitions);
            baseline = measure(policy, data, reference, size, experiment.control, repetitions);
          }
          entry[phase].push({
            session, stage, experiment: experiment.name, index, setting,
            baselineId: randomUUID(), candidateId: randomUUID(), order,
            control: experiment.control, candidate: experiment.candidate,
            baselineElapsed: baseline.elapsed, candidateElapsed: candidate.elapsed,
            baselineCpu: baseline.cpu, candidateCpu: candidate.cpu,
            baselineAccuracy: baseline.accuracy, candidateAccuracy: candidate.accuracy,
          });
        }
      }
      evidence[experiment.name] = entry;
    }
    policy = loadPolicy();
    auth = scalar(policy, authorization(authorize, "release-experiment-review"));
    if (policy.aeExitK3(auth) !== 1) return result(auth, "authorization");
    const finalWitness = witness(policy);
    const plainEvidence = { ...evidence };
    const evaluated = evaluateEvidence(policy, plainEvidence, session, auth, finalWitness.verdict);
    return result(evaluated.verdict, "experiment-review", {
      session,
      witness: finalWitness.cases,
      experiments: evaluated.experiments,
      evidence: plainEvidence,
    });
  } catch {
    return result(-1, "host-integrity-or-execution");
  }
}
