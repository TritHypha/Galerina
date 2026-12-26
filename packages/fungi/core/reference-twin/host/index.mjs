// Independent differential verification of candidate programs against reference twins.
// Every call reloads pinned artifacts and requests fresh authorization.
import fs from "node:fs";
import { createHash } from "node:crypto";
import { isProxy } from "node:util/types";
import { solveReferenceTwin } from "./solver.mjs";

const SCHEMA = "galerina.reference-twin.v1";
export const REFERENCE_TWIN_WASM_PIN = Object.freeze({
  bytes: 2780,
  sha256: "aa1960b8da6f9e240761a7001cd34cf779f18f58b2670d25600b74a84e495a9e",
  imports: 0,
});
const PINS = Object.freeze({
  "src/reference_twin.fungi": "80324728e74c05f3d27738a993f52cb96b6dcfea6ab9989042cd8ac92c76ed2a",
  "wasm/reference_twin.wat": "509c32049cd961bb0a0b2f3c2c865a77b830850b3322151b2209c3ebd09b8850",
  "wasm/reference_twin.wasm": "aa1960b8da6f9e240761a7001cd34cf779f18f58b2670d25600b74a84e495a9e"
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
    if (sha256(bytes) !== pin) throw new Error("reference twin artifact pin mismatch");
    captured[name] = bytes;
  }
  const wasm = captured["wasm/reference_twin.wasm"];
  if (wasm.length !== REFERENCE_TWIN_WASM_PIN.bytes) throw new Error("reference twin artifact size mismatch");
  const module = new WebAssembly.Module(wasm);
  if (WebAssembly.Module.imports(module).length !== 0) throw new Error("reference twin WASM imports are forbidden");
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
  if (signal === undefined) return policy.rtActiveK3(0);
  try {
    return policy.rtActiveK3(abortedGetter.call(signal) ? 1 : 0);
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


const digest = v => typeof v === "string" && /^[0-9a-f]{64}$/.test(v);
const chunks = hex => Array.from({ length: 16 }, (_, i) => Number.parseInt(hex.slice(i * 4, i * 4 + 4), 16));

function detach(input, maxItems, maxNodes) {
  if (input === undefined) return { state: 0 };
  let remaining = maxNodes;
  let state = 1;
  const invalid = Symbol("invalid");
  function copy(v, depth) {
    remaining--;
    if (remaining < 0 || depth > 6) throw invalid;
    if (v === undefined) { state = 0; return undefined; }
    if (typeof v === "number") {
      if (!integer(v, I32_MIN, I32_MAX)) throw invalid;
      return v;
    }
    if (typeof v === "string") {
      if (v.length > 64) throw invalid;
      return v;
    }
    if (v === null || typeof v !== "object" || isProxy(v)) throw invalid;
    if (Array.isArray(v)) {
      const a = list(v, 0, maxItems);
      if (!a) throw invalid;
      return a.map(x => copy(x, depth + 1));
    }
    const proto = Object.getPrototypeOf(v);
    if (proto !== Object.prototype && proto !== null) throw invalid;
    const keys = Reflect.ownKeys(v);
    if (keys.length > 8) throw invalid;
    const out = Object.create(null);
    for (const key of keys) {
      if (typeof key !== "string" || ["__proto__", "constructor", "prototype"].includes(key)) throw invalid;
      const d = Object.getOwnPropertyDescriptor(v, key);
      if (!d || !("value" in d) || !d.enumerable) throw invalid;
      out[key] = copy(d.value, depth + 1);
    }
    return out;
  }
  try {
    return { state, value: copy(input, 0) };
  } catch (e) {
    if (e === invalid) return { state: -1 };
    throw e;
  }
}

function exact(value, fields) {
  return value !== null && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).length === fields.length && fields.every(f => Object.hasOwn(value, f));
}

const BINARY = new Map([["add", 1], ["sub", 2], ["mul", 3], ["min", 4], ["max", 5], ["lt", 6]]);
const FIELDS = new Map([
  ["const", ["value"]],
  ["add", ["left", "right"]],
  ["sub", ["left", "right"]],
  ["mul", ["left", "right"]],
  ["min", ["left", "right"]],
  ["max", ["left", "right"]],
  ["lt", ["left", "right"]],
  ["ensure", ["value", "lower", "upper"]],
  ["bounds", ["value", "length"]],
  ["select", ["condition", "left", "right"]],
]);

function compareDigest(policy, expected, actual) {
  if (!digest(expected) || !digest(actual)) return -1;
  const a = chunks(expected);
  const b = chunks(actual);
  let v = 1;
  for (let i = 0; i < 16; i++) v = policy.rtAndK3(v, policy.rtSameK3(a[i], b[i]));
  return v;
}

function captureProblem(policy, input) {
  const detached = detach(input, 256, 10000);
  if (detached.state === -1) return { state: -1 };
  let state = detached.state;
  const combine = v => { state = policy.rtAndK3(state, v); return v; };
  const rec = (v, fields) => {
    const r = record(v, fields);
    combine(r.state);
    return r.value ?? Object.create(null);
  };
  const items = (v, min, max) => {
    if (v === undefined) { combine(0); return []; }
    const out = list(v, min, max);
    if (!out) { combine(-1); return []; }
    combine(policy.rtRangeK3(out.length, min, max));
    return out;
  };
  const num = v => {
    if (v === undefined) { combine(0); return 0; }
    if (!integer(v, I32_MIN, I32_MAX)) { combine(-1); return 0; }
    return v;
  };
  const choice = (v, allowed) => {
    if (v === undefined) { combine(0); return ""; }
    if (typeof v !== "string" || !allowed.includes(v)) { combine(-1); return ""; }
    return v;
  };
  const interval = v => {
    const a = items(v, 2, 2).map(num);
    if (a.length !== 2) return [0, 0];
    combine(policy.rtRangeK3(a[0], I32_MIN, a[1]));
    return a;
  };

  const p = rec(detached.value, ["reference", "candidate", "mode", "budget"]);
  const mode = choice(p.mode, ["exhaustive", "sampled"]);
  const budget = num(p.budget);
  combine(policy.rtRangeK3(budget, 1, 256));

  const program = raw => {
    const f = rec(raw, ["contract", "nodes", "result"]);
    const c = rec(f.contract, ["inputs", "require", "ensure"]);
    const inputs = items(c.inputs, 1, 4).map(interval);
    const ref = (v, available) => {
      const n = num(v);
      combine(policy.rtReferenceK3(n, available));
      return n;
    };
    const require = items(c.require, 0, 8).map(rawPair => {
      const pair = items(rawPair, 2, 2);
      return pair.map(v => ref(v, inputs.length));
    });
    const ensure = interval(c.ensure);
    const nodes = items(f.nodes, 1, 32).map((rawNode, j) => {
      if (rawNode === undefined) { combine(0); return {}; }
      if (rawNode === null || typeof rawNode !== "object" || Array.isArray(rawNode)) { combine(-1); return {}; }
      const op = choice(rawNode.op, [...FIELDS.keys()]);
      if (!FIELDS.has(op)) return {};
      const fields = FIELDS.get(op);
      const n = rec(rawNode, ["op", ...fields]);
      const out = { op };
      for (const field of fields) {
        const reference = field === "left" || field === "right" || field === "condition" ||
          (field === "value" && op !== "const");
        out[field] = reference ? ref(n[field], inputs.length + j) : num(n[field]);
      }
      if (op === "ensure") combine(policy.rtRangeK3(out.lower, I32_MIN, out.upper));
      if (op === "bounds") combine(policy.rtRangeK3(out.length, 0, I32_MAX));
      return out;
    });
    const output = ref(f.result, inputs.length + nodes.length);
    return { contract: { inputs, require, ensure }, nodes, result: output };
  };

  const reference = program(p.reference);
  const candidate = program(p.candidate);
  if (state !== 1) return { state };
  const referenceContract = sha256(JSON.stringify([SCHEMA, "contract", reference.contract]));
  const candidateContract = sha256(JSON.stringify([SCHEMA, "contract", candidate.contract]));
  if (compareDigest(policy, referenceContract, candidateContract) !== 1) {
    return { state: -1, reason: "contract-mismatch" };
  }
  const problem = freeze({ reference, candidate, mode, budget });
  return { state: 1, problem, binding: sha256(JSON.stringify([SCHEMA, problem])) };
}

// Independently construct the canonical input sequence.
function canonicalInputs(problem) {
  const ranges = problem.reference.contract.inputs;
  const budget = problem.budget;
  let size = 1n;
  for (const [lower, upper] of ranges) size *= BigInt(upper) - BigInt(lower) + 1n;
  const exhaustive = problem.mode === "exhaustive" && size <= BigInt(budget);
  const sequence = [];
  const seen = new Set();

  const append = values => {
    if (sequence.length >= budget) return;
    const key = JSON.stringify(values);
    if (seen.has(key)) return;
    seen.add(key);
    sequence.push(values);
  };

  const at = ordinal => {
    let rest = BigInt(ordinal);
    const values = new Array(ranges.length);
    for (let i = ranges.length - 1; i >= 0; i--) {
      const lower = BigInt(ranges[i][0]);
      const width = BigInt(ranges[i][1]) - lower + 1n;
      values[i] = Number(lower + (rest % width));
      rest /= width;
    }
    return values;
  };

  if (exhaustive) {
    for (let i = 0; i < Number(size); i++) sequence.push(at(i));
    return { exhaustive: 1, sequence };
  }

  append(ranges.map(r => r[0]));
  append(ranges.map(r => r[1]));
  append(ranges.map(r => Math.min(r[1], Math.max(r[0], 0))));
  for (let i = 0; i < ranges.length; i++) {
    for (const side of [0, 1]) {
      const values = ranges.map(r => r[side]);
      values[i] = ranges[i][1 - side];
      append(values);
    }
  }
  let seed = 31n;
  for (let attempt = 0; attempt < budget * 4; attempt++) {
    if (sequence.length === budget) break;
    const values = [];
    for (const [lower, upper] of ranges) {
      seed = (48271n * seed) % 2147483647n;
      values.push(Number(BigInt(lower) + seed % (BigInt(upper) - BigInt(lower) + 1n)));
    }
    append(values);
  }
  if (sequence.length < budget && size <= 256n) {
    for (let i = 0; i < Number(size) && sequence.length < budget; i++) append(at(i));
  }
  return { exhaustive: 0, sequence };
}

function numbers(value, min, max) {
  const a = list(value, min, max);
  if (!a || !a.every(v => integer(v, I32_MIN, I32_MAX))) return undefined;
  return a;
}

function verifyExecution(policy, program, inputs, execution) {
  if (!exact(execution, ["status", "value", "values"])) return -1;
  const values = numbers(execution.values, 0, 32);
  if (!values) return -1;
  if (!integer(execution.status, I32_MIN, I32_MAX) || !integer(execution.value, I32_MIN, I32_MAX)) return -1;
  if (policy.rtOutcomeK3(execution.status, execution.value) !== 1) return -1;

  const contract = program.contract;
  let excluded = false;
  for (const [left, right] of contract.require) {
    const pre = policy.rtRequireK3(inputs[left], inputs[right]);
    if (pre === 2) excluded = true;
    else if (pre !== 1) return -1;
  }
  const terminal = (status, value, consumed) => policy.rtAndK3(
    policy.rtSameK3(status, execution.status),
    policy.rtAndK3(policy.rtSameK3(value, execution.value), policy.rtSameK3(consumed, values.length)),
  );
  if (excluded) return terminal(8, 0, 0);

  const slots = [...inputs];
  for (let j = 0; j < program.nodes.length; j++) {
    const n = program.nodes[j];
    let status = 1;
    if (BINARY.has(n.op)) status = policy.rtStepK3(BINARY.get(n.op), slots[n.left], slots[n.right]);
    else if (n.op === "ensure") status = policy.rtGuardK3(1, slots[n.value], n.lower, n.upper);
    else if (n.op === "bounds") status = policy.rtGuardK3(2, slots[n.value], 0, n.length);
    else if (n.op === "select") status = policy.rtConditionK3(slots[n.condition]);
    else if (n.op !== "const") return -1;

    if (status !== 1) {
      if ([2, 3, 4, 5, 6].includes(status)) return terminal(status, 0, j);
      return -1;
    }
    if (j >= values.length) return -1;
    const claimed = values[j];
    let verified = -1;
    if (BINARY.has(n.op)) verified = policy.rtValueK3(BINARY.get(n.op), slots[n.left], slots[n.right], claimed);
    else if (n.op === "const") verified = policy.rtSameK3(n.value, claimed);
    else if (n.op === "ensure" || n.op === "bounds") verified = policy.rtSameK3(slots[n.value], claimed);
    else if (n.op === "select") verified = policy.rtSelectK3(slots[n.condition], slots[n.left], slots[n.right], claimed);
    if (verified !== 1) return -1;
    slots.push(claimed);
  }
  const output = slots[program.result];
  const post = policy.rtPostK3(output, contract.ensure[0], contract.ensure[1]);
  if (post === 1) return terminal(1, output, program.nodes.length);
  if (post === 7) return terminal(7, 0, program.nodes.length);
  return -1;
}

const STATUS = Object.freeze({
  1: "value",
  2: "overflow",
  3: "ensure-failed",
  4: "bounds-failed",
  5: "unknown",
  6: "selection-denied",
  7: "postcondition-failed",
  8: "excluded",
});

function observable(execution) {
  return execution.status === 1
    ? { status: "value", value: execution.value }
    : { status: STATUS[execution.status] };
}

function checkCertificate(policy, captured, cert) {
  const deny = (reason, binding = 1) => ({ verified: -1, binding, reason });
  const { problem } = captured;
  if (!exact(cert, ["schema", "binding", "cases"])) return deny("invalid-certificate");
  if (cert.schema !== SCHEMA) return deny("invalid-certificate");
  const binding = compareDigest(policy, captured.binding, cert.binding);
  if (binding !== 1) return deny("binding-mismatch", -1);
  const cases = list(cert.cases, 0, 256);
  if (!cases) return deny("invalid-certificate");

  const { exhaustive, sequence } = canonicalInputs(problem);
  if (cases.length > sequence.length) return deny("coverage-denied");
  const ranges = problem.reference.contract.inputs;
  let admitted = 0;
  let unresolved = 0;
  let counterexample;
  let previous;

  for (let i = 0; i < cases.length; i++) {
    if (counterexample) return deny("cases-after-counterexample");
    const c = cases[i];
    if (!exact(c, ["inputs", "reference", "candidate"])) return deny("invalid-certificate");
    const inputs = numbers(c.inputs, ranges.length, ranges.length);
    if (!inputs) return deny("invalid-certificate");
    for (let j = 0; j < ranges.length; j++) {
      if (policy.rtRangeK3(inputs[j], ranges[j][0], ranges[j][1]) !== 1) return deny("input-denied");
      if (policy.rtSameK3(sequence[i][j], inputs[j]) !== 1) return deny("input-sequence-denied");
    }
    if (exhaustive === 1) {
      if (i === 0) {
        for (let j = 0; j < ranges.length; j++) {
          if (policy.rtSameK3(ranges[j][0], inputs[j]) !== 1) return deny("input-sequence-denied");
        }
      } else {
        let carry = 1;
        for (let j = ranges.length - 1; j >= 0; j--) {
          const step = policy.rtAdvanceK3(previous[j], inputs[j], ranges[j][0], ranges[j][1], carry);
          if (step === 1) carry = 0;
          else if (step === 2) carry = 1;
          else return deny("input-sequence-denied");
        }
        if (carry !== 0) return deny("input-sequence-denied");
      }
    }
    previous = inputs;

    if (verifyExecution(policy, problem.reference, inputs, c.reference) !== 1) return deny("reference-execution-denied");
    if (verifyExecution(policy, problem.candidate, inputs, c.candidate) !== 1) return deny("candidate-execution-denied");

    const comparison = policy.rtCompareK3(c.reference.status, c.reference.value, c.candidate.status, c.candidate.value);
    if (c.reference.status !== 8) admitted++;
    if (c.reference.status === 5 || c.candidate.status === 5) unresolved++;
    if (comparison !== 1) {
      counterexample = {
        index: i,
        inputs: [...inputs],
        reference: observable(c.reference),
        candidate: observable(c.candidate),
      };
    }
  }

  const analysis = counterexample ? -1 :
    policy.rtFinalK3(exhaustive, cases.length, sequence.length, admitted, unresolved);
  let reason = "reference-twin-verified";
  if (counterexample) reason = "counterexample-found";
  else if (analysis === 0) {
    if (unresolved > 0) reason = "execution-unknown";
    else if (cases.length < sequence.length) reason = "incomplete-certificate";
    else if (admitted === 0) reason = "no-admitted-inputs";
    else reason = "sampled-only";
  } else if (analysis !== 1) return deny("coverage-denied");

  const report = freeze({
    binding: captured.binding,
    coverage: exhaustive === 1 && cases.length === sequence.length ? "exhaustive" : "partial",
    checked: cases.length,
    expected: sequence.length,
    admitted,
    excluded: cases.length - admitted,
    ...(counterexample ? { counterexample } : {}),
  });
  return { verified: 1, binding: 1, analysis, reason, report };
}

function execute(input, generate) {
  try {
    const r = record(input, generate ? ["problem", "authorize"] : ["problem", "certificate", "authorize"],
      generate ? ["solve", "signal"] : ["signal"]);
    if (r.state !== 1) return result(r.state, "invalid-request");
    const o = r.value;
    if (typeof o.authorize !== "function" || isProxy(o.authorize)) return result(-1, "invalid-authorizer");
    const policy = loadPolicy();
    const initialAuth = callback(o.authorize, "reference-twin-start");
    const initial = policy.rtAndK3(initialAuth, active(policy, o.signal));
    if (policy.rtExitK3(initial) !== 1) return result(initial, "request-refused");

    const captured = captureProblem(policy, o.problem);
    if (captured.state !== 1) return result(captured.state, captured.reason ?? "invalid-problem");

    let certificate = o.certificate;
    if (generate) {
      const solve = Object.hasOwn(o, "solve") ? o.solve : solveReferenceTwin;
      if (solve === undefined) return result(0, "solver-missing");
      if (typeof solve !== "function" || isProxy(solve)) return result(-1, "invalid-solver");
      certificate = solve(captured.problem, captured.binding);
    }
    const snapshot = detach(certificate, 256, 40000);
    if (snapshot.state !== 1) return result(snapshot.state, "invalid-certificate");
    const checked = checkCertificate(policy, captured, snapshot.value);

    const finalAuth = callback(o.authorize, "reference-twin-release");
    const finalPolicy = loadPolicy();
    const finalChecked = checkCertificate(finalPolicy, captured, snapshot.value);
    const verified = finalPolicy.rtAndK3(checked.verified, finalChecked.verified);
    const binding = finalPolicy.rtAndK3(checked.binding, finalChecked.binding);
    const authorized = finalPolicy.rtAndK3(initialAuth, finalAuth);
    const release = finalPolicy.rtAdmitK3(verified, binding, authorized, active(finalPolicy, o.signal));
    if (finalPolicy.rtExitK3(release) !== 1) {
      return result(release === 1 ? -1 : release,
        verified !== 1 ? (checked.reason ?? "certificate-denied") : "release-refused");
    }
    const analysis = finalPolicy.rtAndK3(checked.analysis, finalChecked.analysis);
    if (finalPolicy.rtExitK3(analysis) === 1) return result(1, "reference-twin-verified", { report: finalChecked.report });
    if (analysis === 0 || (analysis === -1 && finalChecked.reason === "counterexample-found")) {
      return result(analysis, finalChecked.reason, { report: finalChecked.report });
    }
    return result(-1, "reference-twin-denied");
  } catch {
    return result(0, "operation-unresolved");
  }
}

/** Verify a supplied reference-twin differential certificate. */
export function verifyReferenceTwinCertificate(input) {
  return execute(input, false);
}

/** Generate and independently verify a reference-twin differential certificate. */
export function checkReferenceTwin(input) {
  return execute(input, true);
}
