// Independent verification of untrusted congruence certificates.
// Every call reloads pinned artifacts and requests fresh authorization.
import fs from "node:fs";
import { createHash } from "node:crypto";
import { isProxy } from "node:util/types";
import { solveCongruence } from "./solver.mjs";

const SCHEMA = "galerina.congruence-closure.v1";
export const CONGRUENCE_CLOSURE_WASM_PIN = Object.freeze({
  bytes: 1680,
  sha256: "f8f75c1b9a2116a592507fb3e3ea06cf3327f404805ab68e2e45d407de01e657",
  imports: 0,
});
const PINS = Object.freeze({
  "src/congruence_closure.fungi": "b7bcc163def962b67df9f07dfcf25ba3751c5edf525af1ead5120b9b42fb7896",
  "wasm/congruence_closure.wat": "0c1a1b4319ac77e073ace61c5dadafb9087a763742255a7fcaeef371f72ef08b",
  "wasm/congruence_closure.wasm": CONGRUENCE_CLOSURE_WASM_PIN.sha256,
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
    if (sha256(bytes) !== pin) throw new Error("congruence closure artifact pin mismatch");
    captured[name] = bytes;
  }
  const wasm = captured["wasm/congruence_closure.wasm"];
  if (wasm.length !== CONGRUENCE_CLOSURE_WASM_PIN.bytes) throw new Error("congruence closure artifact size mismatch");
  const module = new WebAssembly.Module(wasm);
  if (WebAssembly.Module.imports(module).length !== 0) throw new Error("congruence closure WASM imports are forbidden");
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


function captureProblem(policy, input) {
  const r = record(input, ["terms", "flows", "equalities", "disequalities", "query", "immutable"]);
  if (r.state !== 1) return { state: r.state };
  const v = r.value;
  let state = 1;
  const combine = x => { state = policy.ccAndK3(state, x); };
  const immutable = policy.ccEvidenceK3(i32(v.immutable) ? v.immutable : -1);
  combine(immutable);

  const rawFlows = list(v.flows, 0, 16);
  const rawTerms = list(v.terms, 1, 32);
  const rawEqualities = list(v.equalities, 0, 32);
  const rawDisequalities = list(v.disequalities, 0, 32);
  if (!rawFlows || !rawTerms || !rawEqualities || !rawDisequalities) return { state: policy.ccAndK3(state, -1) };

  const flows = [];
  for (const inputFlow of rawFlows) {
    const item = record(inputFlow, ["arity", "pure"]);
    if (item.state !== 1) { combine(item.state); flows.push(null); continue; }
    const { arity, pure } = item.value;
    if (!i32(arity) || !i32(pure)) { combine(-1); flows.push(null); continue; }
    combine(policy.ccFlowK3(pure, arity, arity));
    flows.push(Object.freeze({ arity, pure }));
  }

  const terms = [];
  const ref = (owner, value) => i32(value) ? policy.ccReferenceK3(owner, value) : -1;
  rawTerms.forEach((inputTerm, i) => {
    const kindRecord = record(inputTerm, ["kind"], ["id", "value", "target", "flow", "args"]);
    if (kindRecord.state !== 1) { combine(kindRecord.state); terms.push(null); return; }
    const t = kindRecord.value;
    const shapes = {
      symbol: ["kind", "id"],
      constant: ["kind", "value"],
      let: ["kind", "target"],
      call: ["kind", "flow", "args"],
    };
    if (typeof t.kind !== "string" || !Object.hasOwn(shapes, t.kind)) { combine(-1); terms.push(null); return; }
    const shaped = record(inputTerm, shapes[t.kind]);
    if (shaped.state !== 1) { combine(shaped.state); terms.push(null); return; }
    const s = shaped.value;
    if (s.kind === "symbol") {
      if (!integer(s.id, 0, 1000000)) { combine(-1); terms.push(null); return; }
      combine(policy.ccConstantK3(s.id));
      terms.push(Object.freeze({ kind: "symbol", id: s.id }));
    } else if (s.kind === "constant") {
      if (!i32(s.value)) { combine(-1); terms.push(null); return; }
      combine(policy.ccConstantK3(s.value));
      terms.push(Object.freeze({ kind: "constant", value: s.value }));
    } else if (s.kind === "let") {
      const valid = ref(i, s.target);
      combine(valid);
      terms.push(valid === 1 ? Object.freeze({ kind: "let", target: s.target }) : null);
    } else {
      const args = list(s.args, 0, 2);
      if (!args || !i32(s.flow) || policy.ccIndexK3(s.flow, flows.length) !== 1) {
        combine(-1); terms.push(null); return;
      }
      const flow = flows[s.flow];
      if (flow === null) { combine(-1); terms.push(null); return; }
      combine(policy.ccFlowK3(flow.pure, flow.arity, args.length));
      let valid = 1;
      for (const arg of args) valid = policy.ccAndK3(valid, ref(i, arg));
      combine(valid);
      terms.push(valid === 1 ? Object.freeze({ kind: "call", flow: s.flow, args: Object.freeze(args) }) : null);
    }
  });

  function pair(inputPair) {
    const values = list(inputPair, 2, 2);
    if (!values || !values.every(x => i32(x) && policy.ccIndexK3(x, terms.length) === 1)) {
      combine(-1);
      return Object.freeze([]);
    }
    return Object.freeze(values);
  }
  const equalities = rawEqualities.map(pair);
  const disequalities = rawDisequalities.map(pair);
  const query = pair(v.query);
  if (state !== 1) return { state };
  const problem = Object.freeze({
    terms: Object.freeze(terms),
    flows: Object.freeze(flows),
    equalities: Object.freeze(equalities),
    disequalities: Object.freeze(disequalities),
    query,
    immutable: v.immutable,
  });
  const canonical = JSON.stringify([
    SCHEMA,
    problem.flows.map(flow => [flow.arity, flow.pure]),
    problem.terms.map(term => {
      if (term.kind === "symbol") return ["symbol", term.id];
      if (term.kind === "constant") return ["constant", term.value];
      if (term.kind === "let") return ["let", term.target];
      return ["call", term.flow, term.args];
    }),
    problem.equalities, problem.disequalities, problem.query, problem.immutable,
  ]);
  return { state: 1, problem, immutable, binding: sha256(canonical) };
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


const KIND = Object.freeze({ symbol: 1, constant: 2, let: 3, call: 4 });
const RULES = new Map([
  ["reflexive", []],
  ["alias", []],
  ["constant", []],
  ["symbol", []],
  ["assume", ["assumption"]],
  ["symmetric", ["premise"]],
  ["transitive", ["first", "second"]],
  ["congruence", ["premises"]],
]);

function checkModel(policy, p, input) {
  if (input === undefined) return 0;
  const model = list(input, p.terms.length, p.terms.length);
  if (!model) return -1;
  if (model.some(value => value === undefined)) return 0;
  let verified = 1;
  const and = x => { verified = policy.ccAndK3(verified, x); };
  for (const value of model) {
    if (!i32(value)) return -1;
    and(policy.ccModelValueK3(value));
  }
  if (verified !== 1) return verified;

  for (let i = 0; i < p.terms.length; i++) {
    const term = p.terms[i];
    if (term.kind === "constant") and(policy.ccModelConstantK3(term.value, model[i]));
    if (term.kind === "let") and(policy.ccModelEqualK3(model[i], model[term.target]));
    for (let j = 0; j < i; j++) {
      const earlier = p.terms[j];
      if (term.kind === "symbol" && earlier.kind === "symbol" && term.id === earlier.id) {
        and(policy.ccModelEqualK3(model[i], model[j]));
      }
      if (term.kind === "call" && earlier.kind === "call" && term.flow === earlier.flow) {
        let args = 1;
        for (let k = 0; k < term.args.length; k++) {
          args = policy.ccArgumentsK3(args, model[term.args[k]], model[earlier.args[k]]);
        }
        and(policy.ccModelCongruenceK3(args, model[i], model[j]));
      }
    }
  }
  for (const [a, b] of p.equalities) and(policy.ccModelEqualK3(model[a], model[b]));
  for (const [a, b] of p.disequalities) and(policy.ccModelDistinctK3(model[a], model[b]));
  return verified;
}

function checkProof(policy, p, input) {
  if (input === undefined) return { state: 0 };
  const steps = list(input, 1, 256);
  if (!steps) return { state: -1 };
  const proved = [];
  const and = (a, b) => policy.ccAndK3(a, b);
  const term = x => i32(x) && policy.ccIndexK3(x, p.terms.length) === 1;

  for (let i = 0; i < steps.length; i++) {
    if (steps[i] === undefined) return { state: 0 };
    const header = record(steps[i], ["rule", "left", "right"], ["assumption", "premise", "first", "second", "premises"]);
    if (header.state !== 1) return { state: header.state };
    const rule = header.value.rule;
    if (typeof rule !== "string" || !RULES.has(rule)) return { state: -1 };
    const shaped = record(steps[i], ["rule", "left", "right", ...RULES.get(rule)]);
    if (shaped.state !== 1) return { state: shaped.state };
    const s = shaped.value;
    if (!term(s.left) || !term(s.right)) return { state: -1 };
    const left = p.terms[s.left];
    const right = p.terms[s.right];
    let verified = -1;

    const premise = index => {
      if (!i32(index) || policy.ccPremiseK3(i, index) !== 1) return undefined;
      return proved[index];
    };

    if (rule === "reflexive") {
      verified = policy.ccSameK3(s.left, s.right);
    } else if (rule === "alias") {
      verified = policy.ccAliasK3(KIND[left.kind], left.kind === "let" ? left.target : -1, s.right);
    } else if (rule === "constant") {
      verified = policy.ccConstantsK3(KIND[left.kind], left.kind === "constant" ? left.value : 0,
        KIND[right.kind], right.kind === "constant" ? right.value : 0);
    } else if (rule === "symbol") {
      verified = policy.ccSymbolsK3(KIND[left.kind], left.kind === "symbol" ? left.id : 0,
        KIND[right.kind], right.kind === "symbol" ? right.id : 0);
    } else if (rule === "assume") {
      if (!i32(s.assumption) || policy.ccIndexK3(s.assumption, p.equalities.length) !== 1) return { state: -1 };
      const assumption = p.equalities[s.assumption];
      verified = policy.ccDirectedK3(s.left, s.right, assumption[0], assumption[1]);
    } else if (rule === "symmetric") {
      const prior = premise(s.premise);
      if (prior === undefined) return { state: -1 };
      verified = policy.ccDirectedK3(s.left, s.right, prior.right, prior.left);
    } else if (rule === "transitive") {
      const first = premise(s.first);
      const second = premise(s.second);
      if (first === undefined || second === undefined) return { state: -1 };
      verified = policy.ccTransitiveK3(first.left, first.right, second.left, second.right, s.left, s.right);
    } else if (rule === "congruence") {
      verified = policy.ccCongruenceK3(KIND[left.kind], left.kind === "call" ? left.flow : -1,
        KIND[right.kind], right.kind === "call" ? right.flow : -1);
      if (verified !== 1) return { state: verified };
      const premises = list(s.premises, left.args.length, left.args.length);
      if (!premises) return { state: -1 };
      verified = and(verified, policy.ccSameK3(left.args.length, right.args.length));
      for (let k = 0; k < left.args.length; k++) {
        const prior = premise(premises[k]);
        if (prior === undefined) return { state: -1 };
        verified = and(verified, policy.ccDirectedK3(prior.left, prior.right, left.args[k], right.args[k]));
      }
    }
    if (verified !== 1) return { state: verified === 0 ? 0 : -1 };
    proved.push(Object.freeze({ left: s.left, right: s.right }));
  }
  return { state: 1, proved };
}

function checkCertificate(policy, captured, input) {
  const c = record(input, ["schema", "binding", "kind"], ["steps", "model", "conflict"]);
  if (c.state !== 1) return { verified: c.state, binding: c.state, kind: 1 };
  const cert = c.value;
  const kind = cert.kind === "equality" ? 1 : cert.kind === "counterexample" ? 2 : cert.kind === "inconsistent" ? 3 : -1;
  const binding = cert.schema === SCHEMA && typeof cert.binding === "string" && cert.binding === captured.binding ? 1 : -1;
  const done = verified => ({ verified, binding, kind });
  const p = captured.problem;
  const and = (a, b) => policy.ccAndK3(a, b);
  if (kind === -1) return done(-1);
  const fields = kind === 1 ? ["steps", "model"] : kind === 2 ? ["model"] : ["steps", "conflict"];
  if (Object.keys(cert).some(key => !["schema", "binding", "kind", ...fields].includes(key))) return done(-1);

  if (kind === 2) {
    const model = checkModel(policy, p, cert.model);
    if (model !== 1) return done(model);
    const values = list(cert.model, p.terms.length, p.terms.length);
    if (!values) return done(-1);
    return done(policy.ccModelDistinctK3(values[p.query[0]], values[p.query[1]]));
  }

  const proof = checkProof(policy, p, cert.steps);
  if (proof.state !== 1) return done(proof.state);
  const last = proof.proved[proof.proved.length - 1];

  if (kind === 1) {
    const equality = policy.ccDirectedK3(last.left, last.right, p.query[0], p.query[1]);
    return done(and(equality, checkModel(policy, p, cert.model)));
  }

  const conflict = record(cert.conflict, ["kind", "proof"], ["index"]);
  if (conflict.state !== 1) return done(conflict.state);
  const cf = conflict.value;
  if (!i32(cf.proof) || policy.ccIndexK3(cf.proof, proof.proved.length) !== 1) return done(-1);
  const fact = proof.proved[cf.proof];
  if (cf.kind === "constants") {
    if (Object.hasOwn(cf, "index")) return done(-1);
    const left = p.terms[fact.left];
    const right = p.terms[fact.right];
    return done(policy.ccConstantConflictK3(
      KIND[left.kind], left.kind === "constant" ? left.value : 0,
      KIND[right.kind], right.kind === "constant" ? right.value : 0));
  }
  if (cf.kind === "disequality") {
    if (!Object.hasOwn(cf, "index") || cf.index === undefined) return done(0);
    if (!i32(cf.index) || policy.ccIndexK3(cf.index, p.disequalities.length) !== 1) return done(-1);
    const pair = p.disequalities[cf.index];
    return done(policy.ccDisequalityConflictK3(fact.left, fact.right, pair[0], pair[1]));
  }
  return done(-1);
}

function execute(input, generate) {
  try {
    const r = record(input, generate ? ["problem", "authorize"] : ["problem", "certificate", "authorize"],
      generate ? ["signal", "solve"] : ["signal"]);
    if (r.state !== 1) return result(r.state, "invalid-request");
    const o = r.value;
    if (typeof o.authorize !== "function" || isProxy(o.authorize)) return result(-1, "invalid-authorizer");
    const policy = loadPolicy();
    const initialAuth = authorization(o.authorize, "congruence-closure-start");
    const initial = policy.ccAndK3(initialAuth, active(o.signal));
    if (policy.ccExitK3(initial) !== 1) return result(initial, "request-refused");
    const captured = captureProblem(policy, o.problem);
    if (captured.state !== 1) return result(captured.state, "invalid-problem");

    let certificate = o.certificate;
    if (generate) {
      const solve = Object.hasOwn(o, "solve") ? o.solve : solveCongruence;
      if (typeof solve !== "function" || isProxy(solve)) return result(-1, "invalid-solver");
      certificate = solve(captured.problem, captured.binding);
    }
    const checked = checkCertificate(policy, captured, certificate);

    // Reload artifacts and ask for authorization again immediately before release.
    const finalAuth = authorization(o.authorize, "congruence-closure-release");
    const finalPolicy = loadPolicy();
    const auth = finalPolicy.ccAndK3(initialAuth, finalAuth);
    const certificateVerdict = finalPolicy.ccReleaseK3(checked.verified, checked.binding, captured.immutable, auth, active(o.signal));
    const verdict = finalPolicy.ccAdmitK3(checked.kind, certificateVerdict);
    if (finalPolicy.ccExitK3(verdict) === 1) {
      return result(1, "equality-verified", { binding: captured.binding });
    }
    if (certificateVerdict === 1 && checked.kind === 2) return result(-1, "verified-counterexample");
    if (certificateVerdict === 1 && checked.kind === 3) return result(-1, "verified-inconsistency");
    return result(verdict, verdict === 0 ? "certificate-unknown" : "certificate-denied");
  } catch {
    return result(0, "operation-unresolved");
  }
}

/** Verify a supplied certificate against the caller's congruence problem. */
export function verifyCongruenceCertificate(input) {
  return execute(input, false);
}

/** Ask an untrusted solver for a certificate and independently verify it. */
export function proveCongruence(input) {
  return execute(input, true);
}
