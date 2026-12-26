import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import { proveCongruence, verifyCongruenceCertificate, CONGRUENCE_CLOSURE_WASM_PIN } from "../host/index.mjs";
import { solveCongruence } from "../host/solver.mjs";
import { buildCongruenceClosure } from "../wasm/build-wasm.mjs";
import { runPassiveMutations, formatPassiveReport } from "../../mutation-testing/host/passive-runner.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const catalogue = JSON.parse(fs.readFileSync(path.join(root, "src", "congruence_closure.fungi.mutations.json"), "utf8"));
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const authorize = () => 1;
const symbol = id => ({ kind: "symbol", id });
const constant = value => ({ kind: "constant", value });
const alias = target => ({ kind: "let", target });
const call = (flow, ...args) => ({ kind: "call", flow, args });

function problem(changes = {}) {
  return {
    flows: [{ arity: 1, pure: 1 }, { arity: 2, pure: 1 }, { arity: 0, pure: 1 }],
    terms: [
      symbol(0),       // 0: a
      symbol(1),       // 1: b
      alias(0),        // 2: let c = a
      call(0, 2),      // 3: f(c)
      call(0, 1),      // 4: f(b)
      call(1, 3, 0),   // 5: g(f(c), a)
      call(1, 4, 1),   // 6: g(f(b), b)
    ],
    equalities: [[0, 1]],
    disequalities: [],
    query: [5, 6],
    immutable: 1,
    ...changes,
  };
}

function capture(p = problem()) {
  let certificate;
  proveCongruence({
    problem: p, authorize,
    solve: (captured, binding) => {
      certificate = solveCongruence(captured, binding);
      return certificate;
    },
  });
  assert.ok(certificate);
  return certificate;
}

function verify(certificate, p = problem(), extra = {}) {
  return verifyCongruenceCertificate({ problem: p, certificate, authorize, ...extra });
}

function proved(r) {
  assert.equal(r.verdict, 1, JSON.stringify(r));
  assert.equal(r.exit, 1);
  assert.equal(r.reason, "equality-verified");
  assert.equal(r.runtimeGuard, "retain");
}

function refused(r, verdict, reason) {
  assert.equal(r.exit, -1, JSON.stringify(r));
  assert.notEqual(r.verdict, 1);
  if (verdict !== undefined) assert.equal(r.verdict, verdict, JSON.stringify(r));
  if (reason !== undefined) assert.equal(r.reason, reason, JSON.stringify(r));
  assert.equal(r.runtimeGuard, "retain");
  assert.equal(Object.hasOwn(r, "binding"), false);
}

test("WASM is deterministic, valid, pinned and has zero imports", async () => {
  const a = await buildCongruenceClosure();
  const b = await buildCongruenceClosure();
  assert.deepEqual(a, b);
  const bytes = fs.readFileSync(path.join(root, "wasm", "congruence_closure.wasm"));
  assert.equal(WebAssembly.validate(bytes), true);
  assert.equal(bytes.length, CONGRUENCE_CLOSURE_WASM_PIN.bytes);
  assert.equal(sha256(bytes), CONGRUENCE_CLOSURE_WASM_PIN.sha256);
  assert.equal(WebAssembly.Module.imports(new WebAssembly.Module(bytes)).length, 0);
});

test("policy agrees with independent reference assertions", () => {
  const bytes = fs.readFileSync(path.join(root, "wasm", "congruence_closure.wasm"));
  const ex = new WebAssembly.Instance(new WebAssembly.Module(bytes), {}).exports;
  assert.ok(catalogue.targets[0].tests.length <= 256);
  for (const t of catalogue.targets[0].tests) {
    assert.equal(ex[t.flow](...t.args), t.expected, JSON.stringify(t));
  }
});

test("nested congruence propagates through immutable aliases", () => {
  const r = proveCongruence({ problem: problem(), authorize });
  proved(r);
  assert.equal(Object.isFrozen(r), true);
  const c = capture();
  assert.equal(c.kind, "equality");
  assert.ok(c.steps.some(step => step.rule === "congruence"));
  assert.ok(c.steps.some(step => step.rule === "alias"));
  assert.deepEqual(verify(c), r);
  proved(proveCongruence({ problem: problem({ query: [6, 5] }), authorize }));
});

test("repeated symbols, constants, zero-argument calls and reflexivity are verified", () => {
  const terms = [symbol(4), symbol(4), constant(-1000000), constant(-1000000), call(2), call(2), constant(1000000)];
  for (const query of [[0, 1], [2, 3], [4, 5], [6, 6]]) {
    proved(proveCongruence({ problem: problem({ terms, equalities: [], query }), authorize }));
  }
  refused(proveCongruence({ problem: problem({ terms, equalities: [], query: [2, 6] }), authorize }), -1, "verified-counterexample");
});

test("counterexample models distinguish unproved equalities and ordered arguments", () => {
  refused(proveCongruence({ problem: problem({ equalities: [] }), authorize }), -1, "verified-counterexample");
  const p = problem({
    terms: [symbol(0), symbol(1), call(1, 0, 1), call(1, 1, 0), call(0, 0)],
    equalities: [],
    disequalities: [[0, 1]],
    query: [2, 3],
  });
  refused(proveCongruence({ problem: p, authorize }), -1, "verified-counterexample");
});

test("inconsistent constants and disequalities are refused even for reflexive queries", () => {
  const p = problem({
    terms: [constant(1), constant(2), symbol(0), alias(2)],
    equalities: [[0, 2], [2, 1]],
    query: [3, 3],
  });
  const c = capture(p);
  assert.equal(c.kind, "inconsistent");
  assert.equal(c.conflict.kind, "constants");
  refused(verify(c, p), -1, "verified-inconsistency");

  const d = problem({ disequalities: [[6, 5]], query: [0, 0] });
  const dc = capture(d);
  assert.equal(dc.conflict.kind, "disequality");
  refused(verify(dc, d), -1, "verified-inconsistency");

  // A reflexive proof cannot hide inconsistent assumptions.
  const forged = { schema: c.schema, binding: c.binding, kind: "equality",
    steps: [{ rule: "reflexive", left: 3, right: 3 }], model: [1, 2, 1, 1] };
  refused(verify(forged, p), -1);
  forged.model = [1, 1, 1, 1];
  refused(verify(forged, p), -1);
});

test("iterative congruence discovers equalities whose arguments become equal later", () => {
  const p = problem({
    terms: [
      symbol(0), symbol(1), symbol(2),
      call(0, 0), call(0, 1),
      call(0, 3), call(0, 4),
      constant(0),
    ],
    equalities: [[2, 7], [1, 0]],
    query: [5, 6],
  });
  proved(proveCongruence({ problem: p, authorize }));

  // The outer calls become congruent only after an earlier iteration merges their arguments.
  const q = problem({
    terms: [
      symbol(0), symbol(1), symbol(2), symbol(3),
      call(0, 0), call(0, 1),
      call(0, 2), call(0, 3),
    ],
    equalities: [[2, 4], [3, 5], [0, 1]],
    query: [6, 7],
  });
  proved(proveCongruence({ problem: q, authorize }));
});

test("impure, unknown and mutable evidence never releases a proof", () => {
  for (const pure of [0, -1, -128, 2]) {
    const p = problem();
    p.flows[0].pure = pure;
    refused(proveCongruence({ problem: p, authorize }), pure === 0 ? 0 : -1);
  }
  for (const immutable of [0, -1, -128, 2]) {
    refused(proveCongruence({ problem: problem({ immutable }), authorize }), immutable === 0 ? 0 : -1);
  }
  refused(proveCongruence({ problem: problem({ immutable: 0, disequalities: [[0, 1]] }), authorize }), 0);
});

test("invalid term graphs, flow signatures and limits are denied", () => {
  const bad = [
    problem({ terms: [] }),
    problem({ terms: [alias(0)], equalities: [], query: [0, 0] }),
    problem({ terms: [alias(1), symbol(0)], equalities: [], query: [0, 0] }),
    problem({ terms: [symbol(0), call(0, 1)], equalities: [], query: [0, 0] }),
    problem({ terms: [symbol(0), call(3, 0)], equalities: [], query: [0, 0] }),
    problem({ terms: [symbol(0), call(1, 0)], equalities: [], query: [0, 0] }),
    problem({ terms: [constant(1000001)], equalities: [], query: [0, 0] }),
    problem({ terms: [symbol(-1)], equalities: [], query: [0, 0] }),
    problem({ terms: [{ kind: "mutable", id: 0 }], equalities: [], query: [0, 0] }),
    problem({ terms: [{ kind: "symbol", id: 0, value: 1 }], equalities: [], query: [0, 0] }),
    problem({ flows: [{ arity: 3, pure: 1 }] }),
    problem({ query: [0, 7] }),
    problem({ equalities: [[0]] }),
    problem({ disequalities: [[0, -1]] }),
    problem({ terms: Array.from({ length: 33 }, (_, i) => symbol(i)), equalities: [], query: [0, 0] }),
    problem({ equalities: Array.from({ length: 33 }, () => [0, 1]) }),
  ];
  for (const p of bad) refused(proveCongruence({ problem: p, authorize }), -1, "invalid-problem");

  const terms = Array.from({ length: 32 }, (_, i) => i === 0 ? symbol(0) : alias(i - 1));
  proved(proveCongruence({ problem: problem({ terms, equalities: [], query: [31, 0] }), authorize }));
});

test("forged proof steps and mismatched problem bindings are denied", () => {
  const original = capture();
  const variants = [];
  const change = fn => { const c = structuredClone(original); fn(c); variants.push(c); };
  change(c => { c.binding = "0".repeat(64); });
  change(c => { c.schema = "other"; });
  change(c => { c.kind = "other"; });
  change(c => { c.extra = 1; });
  change(c => { c.steps = []; });
  change(c => { c.steps = Array.from({ length: 257 }, () => ({ rule: "reflexive", left: 5, right: 5 })); });
  change(c => { c.steps = [{ rule: "reflexive", left: 5, right: 6 }]; });
  change(c => { c.steps.unshift({ rule: "symmetric", premise: 0, left: 0, right: 0 }); });
  change(c => { c.steps.unshift({ rule: "alias", left: 0, right: 1 }); });
  change(c => { c.steps.unshift({ rule: "constant", left: 0, right: 1 }); });
  change(c => { c.steps.unshift({ rule: "symbol", left: 0, right: 1 }); });
  change(c => { c.steps.unshift({ rule: "assume", assumption: 0, left: 0, right: 2 }); });
  change(c => { c.steps.unshift({ rule: "assume", assumption: 1, left: 0, right: 1 }); });
  change(c => { c.steps.unshift({ rule: "unknown", left: 0, right: 0 }); });
  change(c => { c.steps.unshift({ rule: "reflexive", left: 0, right: 0, premise: 0 }); });
  change(c => { c.steps.find(s => s.rule === "congruence").premises = []; });
  change(c => {
    c.steps = [
      { rule: "assume", assumption: 0, left: 0, right: 1 },
      { rule: "transitive", first: 0, second: 0, left: 0, right: 1 },
      { rule: "reflexive", left: 5, right: 5 },
    ];
  });
  change(c => { c.steps.push({ rule: "symmetric", premise: c.steps.length - 1, left: 6, right: 5 }); });
  for (const c of variants) refused(verify(c), -1);

  for (const p of [
    problem({ disequalities: [[0, 3]] }),
    problem({ query: [6, 5] }),
    problem({ equalities: [[1, 0]] }),
  ]) refused(verify(original, p), -1);
});

test("forged models and false contradiction certificates are denied", () => {
  const p = problem({ equalities: [] });
  const c = capture(p);
  assert.equal(c.kind, "counterexample");

  const same = structuredClone(c);
  same.model = same.model.map(() => 0);
  refused(verify(same, p), -1);

  const nonCongruent = structuredClone(c);
  nonCongruent.model = [0, 0, 0, 1, 2, 3, 4];
  refused(verify(nonCongruent, p), -1);

  const aliasMismatch = structuredClone(c);
  aliasMismatch.model[2] = 99;
  refused(verify(aliasMismatch, p), -1);

  const outside = structuredClone(c);
  outside.model[0] = 1000033;
  refused(verify(outside, p), -1);

  const repeated = problem({ terms: [symbol(0), symbol(0)], equalities: [], query: [0, 1] });
  const rc = capture(repeated);
  refused(verify({ schema: rc.schema, binding: rc.binding, kind: "counterexample", model: [0, 1] }, repeated), -1);

  const base = { schema: c.schema, binding: c.binding, kind: "inconsistent",
    steps: [{ rule: "reflexive", left: 0, right: 0 }] };
  refused(verify({ ...base, conflict: { kind: "constants", proof: 0 } }, p), -1);
  refused(verify({ ...base, conflict: { kind: "disequality", index: 0, proof: 0 } }, p), -1);
  refused(verify({ ...base, conflict: { kind: "constants", proof: 1 } }, p), -1);
  refused(verify({ ...base, conflict: { kind: "other", proof: 0 } }, p), -1);
});

test("missing evidence and solver failures remain unknown", () => {
  const c = capture();
  refused(verify(undefined), 0);
  for (const field of ["steps", "model"]) {
    const missing = structuredClone(c);
    delete missing[field];
    refused(verify(missing), 0);
  }
  const missingProblem = problem();
  delete missingProblem.immutable;
  refused(proveCongruence({ problem: missingProblem, authorize }), 0);
  refused(proveCongruence({ problem: problem(), authorize, solve: () => { throw new Error("solver failed"); } }), 0);
  refused(proveCongruence({ problem: problem(), authorize, solve: () => undefined }), 0);
});

test("authorization is fresh and cancellation withholds release", () => {
  const calls = [];
  proved(proveCongruence({ problem: problem(), authorize: action => { calls.push(action); return 1; } }));
  assert.deepEqual(calls, ["congruence-closure-start", "congruence-closure-release"]);
  for (const value of [0, -1, -128, undefined, true]) {
    refused(proveCongruence({ problem: problem(), authorize: () => value }), value === 0 || value === undefined ? 0 : -1);
    refused(proveCongruence({
      problem: problem(),
      authorize: action => action === "congruence-closure-release" ? value : 1,
    }), value === 0 || value === undefined ? 0 : -1);
  }
  refused(proveCongruence({ problem: problem(), authorize: () => { throw new Error("unavailable"); } }), 0);
  const controller = new AbortController();
  controller.abort();
  refused(proveCongruence({ problem: problem(), authorize, signal: controller.signal }), -1);
  const later = new AbortController();
  refused(proveCongruence({
    problem: problem(), authorize, signal: later.signal,
    solve: (p, binding) => { later.abort(); return solveCongruence(p, binding); },
  }), -1);
});

test("malformed inputs, accessors, proxies and reserved keys are refused", () => {
  let reads = 0;
  const accessor = problem();
  Object.defineProperty(accessor, "immutable", { enumerable: true, get() { reads++; return 1; } });
  refused(proveCongruence({ problem: accessor, authorize }), -1);
  assert.equal(reads, 0);
  refused(proveCongruence({ problem: new Proxy(problem(), {}), authorize }), -1);
  const reserved = JSON.parse(JSON.stringify(problem()).slice(0, -1) + ',"__proto__":{"x":1}}');
  refused(proveCongruence({ problem: reserved, authorize }), -1);
  refused(proveCongruence({ problem: Object.assign(Object.create({ inherited: 1 }), problem()), authorize }), -1);

  const sparse = problem();
  delete sparse.terms[0];
  refused(proveCongruence({ problem: sparse, authorize }), -1);
  const getterArray = problem();
  Object.defineProperty(getterArray.query, "0", { enumerable: true, get() { reads++; return 5; } });
  refused(proveCongruence({ problem: getterArray, authorize }), -1);
  assert.equal(reads, 0);
  for (const value of [null, NaN, Infinity, -0, "1"]) {
    refused(proveCongruence({ problem: problem({ immutable: value }), authorize }), -1);
  }
  const c = capture();
  refused(verify(new Proxy(c, {})), -1);
  c.steps[0] = new Proxy(c.steps[0], {});
  refused(verify(c), -1);
});

test("verification uses the captured problem even if the caller mutates its input", () => {
  const p = problem();
  const r = proveCongruence({
    problem: p, authorize,
    solve: (captured, binding) => {
      assert.equal(Object.isFrozen(captured), true);
      assert.equal(Object.isFrozen(captured.terms[5].args), true);
      p.equalities.length = 0;
      p.query = [0, 3];
      return solveCongruence(captured, binding);
    },
  });
  proved(r);
  refused(proveCongruence({ problem: p, authorize }), -1, "verified-counterexample");
});

test("generated certificates agree with independent exhaustive small interpretations", () => {
  // Two input symbols and two unary applications. Enumerate Boolean interpretations.
  let provedCount = 0;
  let counterCount = 0;
  let inconsistentCount = 0;
  const terms = [symbol(0), symbol(1), constant(0), call(0, 0), call(0, 1), alias(3)];
  const candidates = [[0, 1], [0, 2], [3, 4], [1, 3], [4, 2]];
  for (let mask = 0; mask < 32; mask++) {
    const equalities = candidates.filter((_, i) => (mask & (1 << i)) !== 0);
    for (const disequalities of [[], [[0, 2]]]) {
      const interpretations = [];
      for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) {
        for (let f0 = 0; f0 < 2; f0++) for (let f1 = 0; f1 < 2; f1++) {
          const f = [f0, f1];
          const values = [a, b, 0, f[a], f[b], f[a]];
          if (equalities.every(([x, y]) => values[x] === values[y]) &&
              disequalities.every(([x, y]) => values[x] !== values[y])) interpretations.push(values);
        }
      }
      for (const query of [[3, 4], [5, 2], [0, 1]]) {
        const p = problem({ terms, equalities, disequalities, query });
        const c = capture(p);
        const r = verify(c, p);
        if (c.kind === "equality") {
          proved(r); provedCount++;
          for (const values of interpretations) assert.equal(values[query[0]], values[query[1]]);
        } else if (c.kind === "counterexample") {
          refused(r, -1, "verified-counterexample"); counterCount++;
        } else {
          refused(r, -1, "verified-inconsistency"); inconsistentCount++;
          assert.equal(interpretations.length, 0);
        }
      }
    }
  }
  assert.ok(provedCount > 0 && counterCount > 0 && inconsistentCount > 0);
});

test("generated certificates agree with closure over finite equality graphs", () => {
  // Independent reference: saturate an explicit relation without using the solver's union-find.
  let seed = 21;
  const random = n => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return (seed >>> 8) % n;
  };
  for (let iteration = 0; iteration < 80; iteration++) {
    const terms = [symbol(0), symbol(1), constant(random(2))];
    for (let i = 3; i < 10; i++) {
      const choice = random(3);
      if (choice === 0) terms.push(alias(random(i)));
      else if (choice === 1) terms.push(call(0, random(i)));
      else terms.push(call(1, random(i), random(i)));
    }
    const equalities = Array.from({ length: random(4) }, () => [random(10), random(10)]);
    const disequalities = random(3) === 0 ? [[random(10), random(10)]] : [];
    const query = [random(10), random(10)];
    const n = terms.length;
    const eq = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => i === j));
    const set = (i, j) => { eq[i][j] = true; eq[j][i] = true; };
    for (const [i, j] of equalities) set(i, j);
    let changed = true;
    while (changed) {
      const before = JSON.stringify(eq);
      for (let i = 0; i < n; i++) {
        const a = terms[i];
        if (a.kind === "let") set(i, a.target);
        for (let j = 0; j < n; j++) {
          const b = terms[j];
          if (a.kind === "constant" && b.kind === "constant" && a.value === b.value) set(i, j);
          if (a.kind === "call" && b.kind === "call" && a.flow === b.flow &&
              a.args.every((arg, k) => eq[arg][b.args[k]])) set(i, j);
          for (let k = 0; k < n; k++) if (eq[i][k] && eq[k][j]) set(i, j);
        }
      }
      changed = before !== JSON.stringify(eq);
    }
    let inconsistent = disequalities.some(([i, j]) => eq[i][j]);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      if (terms[i].kind === "constant" && terms[j].kind === "constant" &&
          terms[i].value !== terms[j].value && eq[i][j]) inconsistent = true;
    }
    const p = problem({ terms, equalities, disequalities, query });
    const r = proveCongruence({ problem: p, authorize });
    if (inconsistent) refused(r, -1, "verified-inconsistency");
    else if (eq[query[0]][query[1]]) proved(r);
    else refused(r, -1, "verified-counterexample");
  }
});

test("changed policy artifacts withhold verification", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "galerina-congruence-closure-"));
  try {
    for (const name of ["host/index.mjs", "host/solver.mjs", "src/congruence_closure.fungi", "wasm/congruence_closure.wat", "wasm/congruence_closure.wasm"]) {
      fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
      fs.copyFileSync(path.join(root, name), path.join(dir, name));
    }
    const copy = await import(pathToFileURL(path.join(dir, "host", "index.mjs")).href);
    proved(copy.proveCongruence({ problem: problem(), authorize }));
    for (const name of ["src/congruence_closure.fungi", "wasm/congruence_closure.wat", "wasm/congruence_closure.wasm"]) {
      const file = path.join(dir, name);
      const original = fs.readFileSync(file);
      const changed = Buffer.from(original);
      changed[changed.length - 1] ^= 1;
      fs.writeFileSync(file, changed);
      refused(copy.proveCongruence({ problem: problem(), authorize }), 0, "operation-unresolved");
      fs.writeFileSync(file, original);
    }
    refused(copy.proveCongruence({
      problem: problem(),
      authorize: action => {
        if (action === "congruence-closure-release") fs.appendFileSync(path.join(dir, "wasm", "congruence_closure.wasm"), Buffer.from([0]));
        return 1;
      },
    }), 0, "operation-unresolved");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("passive mutation runner kills every targeted behavioural mutant", async () => {
  const r = await runPassiveMutations({
    root: path.join(root, "src"),
    configName: "congruence_closure.fungi.mutations.json",
  });
  assert.equal(r.verdict, 1, formatPassiveReport(r));
  assert.equal(r.behavioral.total, 65);
  assert.equal(r.behavioral.killed, 65);
  assert.equal(r.behavioral.survived, 0);
  assert.equal(r.behavioral.unresolved, 0);
  assert.equal(r.equivalent.total, 1);
  assert.equal(r.equivalent.consistent, 1);
  assert.equal(r.integrity.sourcesUnchanged, true);
  assert.equal(r.integrity.temporaryDirectoriesRemoved, true);
});
