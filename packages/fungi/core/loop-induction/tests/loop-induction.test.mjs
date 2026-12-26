import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import { proveLoopInduction, verifyLoopCertificate, LOOP_INDUCTION_WASM_PIN } from "../host/index.mjs";
import { solveLoopInduction } from "../host/solver.mjs";
import { buildLoopInduction } from "../wasm/build-wasm.mjs";
import { runPassiveMutations, formatPassiveReport } from "../../mutation-testing/host/passive-runner.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const catalogue = JSON.parse(fs.readFileSync(path.join(root, "src", "loop_induction.fungi.mutations.json"), "utf8"));
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const range = (min, max = min) => ({ min, max });
const authorize = () => 1;

function problem(changes = {}) {
  return {
    direction: "ascending",
    initial: range(0, 2),
    step: range(1, 3),
    limit: range(8, 10),
    length: range(10, 12),
    fuel: 10,
    indexStable: 1,
    lengthStable: 1,
    accesses: [0],
    ...changes,
  };
}

function descending(changes = {}) {
  return problem({
    direction: "descending",
    initial: range(7, 9),
    step: range(1, 3),
    limit: range(0, 1),
    length: range(10, 11),
    fuel: 10,
    accesses: [0, -1],
    ...changes,
  });
}

function capture(p = problem()) {
  let certificate;
  proveLoopInduction({
    problem: p, authorize,
    solve: (captured, binding) => {
      certificate = solveLoopInduction(captured, binding);
      return certificate;
    },
  });
  assert.ok(certificate);
  return certificate;
}

function verify(certificate, p = problem(), extra = {}) {
  return verifyLoopCertificate({ problem: p, certificate, authorize, ...extra });
}

function refused(r, verdict, reason) {
  assert.equal(r.exit, -1);
  assert.notEqual(r.verdict, 1);
  if (verdict !== undefined) assert.equal(r.verdict, verdict, JSON.stringify(r));
  if (reason !== undefined) assert.equal(r.reason, reason, JSON.stringify(r));
  assert.equal(r.runtimeGuard, "retain");
  assert.equal(Object.hasOwn(r, "envelope"), false);
  assert.equal(Object.hasOwn(r, "binding"), false);
}

function simulate(p, start, stride, end, size) {
  const indices = [];
  let index = start;
  let safe = true;
  const ascending = p.direction === "ascending";
  while (ascending ? index < end : index > end) {
    if (indices.length > 10000) throw new Error("simulation budget exceeded");
    indices.push(index);
    for (const offset of p.accesses) {
      if (index + offset < 0 || index + offset >= size) safe = false;
    }
    index += ascending ? stride : -stride;
  }
  return { indices, terminal: index, safe: safe && indices.length <= p.fuel, accessSafe: safe };
}

test("WASM is deterministic, valid, pinned and has zero imports", async () => {
  const a = await buildLoopInduction();
  const b = await buildLoopInduction();
  assert.deepEqual(a, b);
  const bytes = fs.readFileSync(path.join(root, "wasm", "loop_induction.wasm"));
  assert.equal(WebAssembly.validate(bytes), true);
  assert.equal(bytes.length, LOOP_INDUCTION_WASM_PIN.bytes);
  assert.equal(sha256(bytes), LOOP_INDUCTION_WASM_PIN.sha256);
  assert.equal(WebAssembly.Module.imports(new WebAssembly.Module(bytes)).length, 0);
});

test("policy agrees with independent reference assertions", () => {
  const bytes = fs.readFileSync(path.join(root, "wasm", "loop_induction.wasm"));
  const ex = new WebAssembly.Instance(new WebAssembly.Module(bytes), {}).exports;
  assert.ok(catalogue.targets[0].tests.length <= 256);
  for (const t of catalogue.targets[0].tests) {
    assert.equal(ex[t.flow](...t.args), t.expected, JSON.stringify(t));
  }
});

test("ascending symbolic intervals produce a verified induction envelope", () => {
  const r = proveLoopInduction({ problem: problem(), authorize });
  assert.equal(r.verdict, 1, JSON.stringify(r));
  assert.equal(r.exit, 1);
  assert.equal(r.reason, "induction-verified");
  assert.deepEqual(r.envelope, { trips: 10, lowerIndex: 0, upperIndex: 9, terminalMin: 0, terminalMax: 12 });
  assert.equal(r.runtimeGuard, "retain");
  assert.equal(Object.isFrozen(r), true);
  assert.equal(Object.isFrozen(r.envelope), true);
  assert.deepEqual(verify(capture()), r);
});

test("descending loops and negative offsets are verified", () => {
  const p = descending();
  const r = proveLoopInduction({ problem: p, authorize });
  assert.equal(r.verdict, 1, JSON.stringify(r));
  assert.deepEqual(r.envelope, { trips: 9, lowerIndex: 1, upperIndex: 9, terminalMin: -2, terminalMax: 9 });
  assert.deepEqual(verify(capture(p), p), r);
});

test("loops that never execute are safe even for an empty array", () => {
  for (const p of [
    problem({ initial: range(0, 3), limit: range(0), length: range(0), fuel: 0 }),
    descending({ initial: range(0, 3), limit: range(3, 5), length: range(0), fuel: 0 }),
  ]) {
    const r = proveLoopInduction({ problem: p, authorize });
    assert.equal(r.verdict, 1, JSON.stringify(r));
    assert.deepEqual(r.envelope, {
      trips: 0, lowerIndex: 0, upperIndex: 0,
      terminalMin: p.initial.min, terminalMax: p.initial.max,
    });
  }
});

test("maximum domain values are checked without enumerating iterations", () => {
  const p = problem({
    initial: range(0), step: range(1), limit: range(1000000),
    length: range(1000000), fuel: 1000000,
  });
  const r = proveLoopInduction({ problem: p, authorize });
  assert.equal(r.verdict, 1, JSON.stringify(r));
  assert.equal(r.envelope.trips, 1000000);
  const wide = problem({
    initial: range(0), step: range(1000000), limit: range(1000000),
    length: range(1000000), fuel: 1,
  });
  assert.equal(proveLoopInduction({ problem: wide, authorize }).envelope.terminalMax, 1999999);
});

test("unsafe accesses and insufficient fuel produce verified counterexamples", () => {
  const cases = [
    problem({ accesses: [1] }),
    problem({ accesses: [-1] }),
    descending({ accesses: [-2] }),
    descending({ length: range(8) }),
    problem({ fuel: 2 }),
    descending({ fuel: 2 }),
    problem({ initial: range(0), limit: range(1), length: range(0) }),
  ];
  for (const p of cases) {
    const c = capture(p);
    assert.equal(c.kind, "counterexample", JSON.stringify(p));
    const sim = simulate(p, c.initial, c.step, c.limit, c.length);
    assert.equal(sim.safe, false);
    refused(verify(c, p), -1, "verified-counterexample");
  }
});

test("conservative interval uncertainty remains unknown", () => {
  // The lower and upper access bounds are conservative: when the initial index
  // is below the limit, the actual last index may still be smaller than limit - 1.
  const p = problem({
    initial: range(0), step: range(3), limit: range(2),
    length: range(1), fuel: 1, accesses: [0],
  });
  refused(proveLoopInduction({ problem: p, authorize }), 0, "certificate-unknown");

  const q = problem({
    initial: range(0, 5), step: range(1), limit: range(0, 5),
    length: range(5), fuel: 5, accesses: [0],
  });
  assert.equal(proveLoopInduction({ problem: q, authorize }).verdict, 1);
});

test("mutated or unknown index and length stability never release a proof", () => {
  for (const field of ["indexStable", "lengthStable"]) {
    refused(proveLoopInduction({ problem: problem({ [field]: 0 }), authorize }), 0, "invalid-problem");
    for (const value of [-1, -128, 2, true, "1"]) {
      refused(proveLoopInduction({ problem: problem({ [field]: value }), authorize }), -1, "invalid-problem");
    }
  }
  let solved = 0;
  refused(proveLoopInduction({
    problem: problem({ indexStable: 0, lengthStable: -1 }), authorize,
    solve: () => { solved++; return undefined; },
  }), -1);
  assert.equal(solved, 0);
});

test("forged and mismatched certificates are denied", () => {
  const c = capture();
  for (const name of Object.keys(c.envelope)) {
    refused(verify({ ...c, envelope: { ...c.envelope, [name]: c.envelope[name] + 1 } }), -1, "certificate-denied");
  }
  for (const change of [
    { kind: "unknown" },
    { schema: "other" },
    { binding: "0".repeat(64) },
    { verified: 1 },
    { initial: 0 },
    { envelope: { ...c.envelope, extra: 1 } },
    { envelope: { ...c.envelope, trips: 1.5 } },
  ]) refused(verify({ ...c, ...change }), -1);

  for (const change of [
    { direction: "descending" },
    { initial: range(0, 1) },
    { step: range(1, 2) },
    { limit: range(8, 9) },
    { length: range(10, 11) },
    { fuel: 11 },
    { accesses: [0, 0] },
  ]) refused(verify(c, problem(change)), -1, "certificate-denied");

  const safe = capture();
  const witness = {
    schema: safe.schema, binding: safe.binding, kind: "counterexample",
    initial: 0, step: 1, limit: 8, length: 10, endpoint: "first", access: 0,
  };
  refused(verify(witness), -1, "certificate-denied");
  refused(verify({ ...witness, endpoint: "last" }), -1, "certificate-denied");
  refused(verify({ ...witness, endpoint: "fuel", access: -1 }), -1, "certificate-denied");
  refused(verify({ ...witness, initial: 99 }), -1, "certificate-denied");
  refused(verify({ ...witness, access: 1 }), -1, "certificate-denied");
  refused(verify({ ...witness, endpoint: "middle" }), -1, "certificate-denied");
  refused(verify({ ...witness, envelope: safe.envelope }), -1, "certificate-denied");
});

test("missing evidence and solver failures remain unknown", () => {
  refused(verify(undefined), 0);
  const c = capture();
  refused(verify({ schema: c.schema, binding: c.binding, kind: c.kind }), 0, "certificate-unknown");
  refused(verify({ ...c, envelope: { trips: 1 } }), 0, "certificate-unknown");
  refused(verify({ schema: c.schema, binding: c.binding, kind: "counterexample" }), 0, "certificate-unknown");
  refused(proveLoopInduction({ problem: problem(), authorize, solve: () => undefined }), 0);
  refused(proveLoopInduction({ problem: problem(), authorize, solve: () => { throw new Error("solver failed"); } }), 0, "operation-unresolved");
  refused(proveLoopInduction({ problem: undefined, authorize }), 0);
  const p = problem();
  delete p.lengthStable;
  refused(proveLoopInduction({ problem: p, authorize }), 0);
});

test("authorization is fresh and cancellation withholds release", () => {
  const calls = [];
  const r = proveLoopInduction({ problem: problem(), authorize: action => { calls.push(action); return 1; } });
  assert.equal(r.verdict, 1);
  assert.deepEqual(calls, ["loop-induction-start", "loop-induction-release"]);
  for (const [value, expected] of [[-1, -1], [0, 0], [-128, -1], [2, -1], [undefined, 0], [true, -1]]) {
    let solved = 0;
    refused(proveLoopInduction({
      problem: problem(), authorize: () => value,
      solve: () => { solved++; return undefined; },
    }), expected);
    assert.equal(solved, 0);
    refused(proveLoopInduction({
      problem: problem(),
      authorize: action => action === "loop-induction-release" ? value : 1,
    }), expected);
  }
  const controller = new AbortController();
  controller.abort();
  refused(proveLoopInduction({ problem: problem(), authorize, signal: controller.signal }), -1);
  const later = new AbortController();
  refused(proveLoopInduction({
    problem: problem(), authorize, signal: later.signal,
    solve: (p, binding) => { later.abort(); return solveLoopInduction(p, binding); },
  }), -1);
  refused(proveLoopInduction({ problem: problem(), authorize, signal: { aborted: false } }), -1);
  refused(proveLoopInduction({ problem: problem(), authorize: () => { throw new Error("unavailable"); } }), 0);
});

test("malformed inputs, accessors, proxies and reserved keys are refused", () => {
  for (const change of [
    { direction: "sideways" },
    { initial: range(-1, 0) },
    { initial: range(3, 2) },
    { step: range(0, 1) },
    { step: range(-1) },
    { limit: range(1000001) },
    { length: range(1.5) },
    { fuel: -1 },
    { fuel: -0 },
    { accesses: [] },
    { accesses: Array(9).fill(0) },
    { accesses: new Array(1) },
    { accesses: [1000001] },
    { extra: 1 },
  ]) refused(proveLoopInduction({ problem: problem(change), authorize }), -1);

  const reserved = JSON.parse('{"__proto__":{},' + JSON.stringify(problem()).slice(1));
  assert.equal(Object.hasOwn(reserved, "__proto__"), true);
  refused(proveLoopInduction({ problem: reserved, authorize }), -1);

  let reads = 0;
  const accessor = problem();
  Object.defineProperty(accessor, "initial", { enumerable: true, get() { reads++; return range(0); } });
  refused(proveLoopInduction({ problem: accessor, authorize }), -1);
  assert.equal(reads, 0);
  refused(proveLoopInduction({ problem: new Proxy(problem(), {}), authorize }), -1);
  refused(verify(new Proxy(capture(), {})), -1);
});

test("verification uses the captured problem even if the caller mutates its input", () => {
  const p = problem();
  const c = capture(p);
  const r = proveLoopInduction({
    problem: p, authorize,
    solve: (captured, binding) => {
      assert.equal(Object.isFrozen(captured), true);
      assert.equal(Object.isFrozen(captured.initial), true);
      assert.equal(Object.isFrozen(captured.accesses), true);
      p.length.min = 0;
      p.accesses[0] = 100;
      return solveLoopInduction(captured, binding);
    },
  });
  assert.equal(r.verdict, 1);
  refused(verify(c, p), -1, "certificate-denied");
});

test("generated certificates agree with exhaustive simulation of small interval problems", () => {
  let seed = 20;
  const next = n => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return (seed >>> 8) % n;
  };
  const interval = (lo, hi) => {
    const a = lo + next(hi - lo + 1);
    const b = lo + next(hi - lo + 1);
    return range(Math.min(a, b), Math.max(a, b));
  };
  const counts = { proved: 0, counterexample: 0, unknown: 0 };
  for (let run = 0; run < 120; run++) {
    const p = problem({
      direction: run % 2 === 0 ? "ascending" : "descending",
      initial: interval(0, 6),
      step: interval(1, 3),
      limit: interval(0, 6),
      length: interval(0, 7),
      fuel: next(7),
      accesses: [next(3) - 1],
    });
    // Narrow the generated intervals to keep enumeration small while retaining variation.
    for (const name of ["initial", "step", "limit", "length"]) {
      p[name].max = Math.min(p[name].max, p[name].min + 1);
    }
    const c = capture(p);
    const r = verify(c, p);
    let allSafe = true;
    const simulations = [];
    for (let start = p.initial.min; start <= p.initial.max; start++) {
      for (let stride = p.step.min; stride <= p.step.max; stride++) {
        for (let end = p.limit.min; end <= p.limit.max; end++) {
          for (let size = p.length.min; size <= p.length.max; size++) {
            const sim = simulate(p, start, stride, end, size);
            simulations.push(sim);
            if (!sim.safe) allSafe = false;
          }
        }
      }
    }
    if (r.verdict === 1) {
      counts.proved++;
      assert.equal(allSafe, true, JSON.stringify(p));
      for (const sim of simulations) {
        assert.ok(sim.indices.length <= r.envelope.trips);
        assert.ok(sim.terminal >= r.envelope.terminalMin && sim.terminal <= r.envelope.terminalMax);
        for (const index of sim.indices) {
          assert.ok(index >= r.envelope.lowerIndex && index <= r.envelope.upperIndex);
        }
      }
    } else if (r.reason === "verified-counterexample") {
      counts.counterexample++;
      assert.equal(allSafe, false, JSON.stringify(p));
      assert.equal(simulate(p, c.initial, c.step, c.limit, c.length).safe, false);
      refused(r, -1);
    } else {
      counts.unknown++;
      refused(r, 0, "certificate-unknown");
    }
  }
  assert.ok(counts.proved > 0 && counts.counterexample > 0, JSON.stringify(counts));
});

test("changed policy artifacts withhold verification", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "galerina-loop-induction-"));
  try {
    for (const name of ["host/index.mjs", "host/solver.mjs", "src/loop_induction.fungi", "wasm/loop_induction.wat", "wasm/loop_induction.wasm"]) {
      fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
      fs.copyFileSync(path.join(root, name), path.join(dir, name));
    }
    const copy = await import(pathToFileURL(path.join(dir, "host", "index.mjs")).href);
    assert.equal(copy.proveLoopInduction({ problem: problem(), authorize }).verdict, 1);
    for (const name of ["src/loop_induction.fungi", "wasm/loop_induction.wat", "wasm/loop_induction.wasm"]) {
      const file = path.join(dir, name);
      const original = fs.readFileSync(file);
      const changed = Buffer.from(original);
      changed[changed.length - 1] ^= 1;
      fs.writeFileSync(file, changed);
      refused(copy.proveLoopInduction({ problem: problem(), authorize }), 0, "operation-unresolved");
      fs.writeFileSync(file, original);
    }
    refused(copy.proveLoopInduction({
      problem: problem(),
      authorize: action => {
        if (action === "loop-induction-release") fs.appendFileSync(path.join(dir, "wasm", "loop_induction.wasm"), Buffer.from([0]));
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
    configName: "loop_induction.fungi.mutations.json",
  });
  assert.equal(r.verdict, 1, formatPassiveReport(r));
  assert.equal(r.behavioral.total, 73);
  assert.equal(r.behavioral.killed, 73);
  assert.equal(r.behavioral.survived, 0);
  assert.equal(r.behavioral.unresolved, 0);
  assert.equal(r.equivalent.total, 1);
  assert.equal(r.equivalent.consistent, 1);
  assert.equal(r.integrity.sourcesUnchanged, true);
  assert.equal(r.integrity.temporaryDirectoriesRemoved, true);
});
