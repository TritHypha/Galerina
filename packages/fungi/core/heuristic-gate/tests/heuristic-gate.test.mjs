import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import { runHeuristic, HEURISTIC_GATE_WASM_PIN } from "../host/index.mjs";
import { createHeuristicBundle, referenceHeuristic } from "../host/heuristic.mjs";
import { buildHeuristicGate } from "../wasm/build-wasm.mjs";
import { runPassiveMutations, formatPassiveReport } from "../../mutation-testing/host/passive-runner.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const catalogue = JSON.parse(fs.readFileSync(path.join(root, "src", "heuristic_gate.fungi.mutations.json"), "utf8"));
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const authorize = () => 1;
const sorting = () => ({ operation: "sort", values: [3, -1, 3, 0, -1] });
const minimum = () => ({ operation: "minimum", values: [4, -2, 7, -2] });
const matrix = () => ({
  operation: "matmul", rows: 2, inner: 3, columns: 2,
  left: [1, 2, 3, 4, 5, 6],
  right: [7, 8, 9, 10, 11, 12],
});
const run = (problem = sorting(), extra = {}) => runHeuristic({ problem, backend: "reference", authorize, ...extra });
const proposing = output => (_, challenge) => createHeuristicBundle(challenge, output);

function refused(r, verdict, reason) {
  assert.equal(r.exit, -1, JSON.stringify(r));
  assert.notEqual(r.verdict, 1);
  if (verdict !== undefined) assert.equal(r.verdict, verdict, JSON.stringify(r));
  if (reason !== undefined) assert.equal(r.reason, reason, JSON.stringify(r));
  assert.equal(r.runtimeGuard, "retain");
  for (const key of ["output", "values", "binding", "checksum", "checked", "operation", "backend"]) {
    assert.equal(Object.hasOwn(r, key), false);
  }
}

function accepted(r) {
  assert.equal(r.verdict, 1, JSON.stringify(r));
  assert.equal(r.exit, 1);
  assert.equal(r.reason, "heuristic-output-verified");
  assert.equal(r.runtimeGuard, "retain");
}

test("WASM is deterministic, valid, pinned and has zero imports", async () => {
  const a = await buildHeuristicGate();
  const b = await buildHeuristicGate();
  assert.deepEqual(a, b);
  const bytes = fs.readFileSync(path.join(root, "wasm", "heuristic_gate.wasm"));
  assert.equal(WebAssembly.validate(bytes), true);
  assert.equal(bytes.length, HEURISTIC_GATE_WASM_PIN.bytes);
  assert.equal(sha256(bytes), HEURISTIC_GATE_WASM_PIN.sha256);
  assert.equal(WebAssembly.Module.imports(new WebAssembly.Module(bytes)).length, 0);
});

test("policy agrees with independent reference assertions", () => {
  const bytes = fs.readFileSync(path.join(root, "wasm", "heuristic_gate.wasm"));
  const ex = new WebAssembly.Instance(new WebAssembly.Module(bytes), {}).exports;
  assert.ok(catalogue.targets[0].tests.length <= 256);
  for (const t of catalogue.targets[0].tests) {
    assert.equal(ex[t.flow](...t.args), t.expected, JSON.stringify(t));
  }
});

test("stable sorting releases an immutable verified permutation", async () => {
  const r = await run();
  accepted(r);
  assert.deepEqual(r.output, [1, 4, 3, 0, 2]);
  assert.deepEqual(r.values, [-1, -1, 0, 3, 3]);
  assert.equal(r.checked, 5);
  assert.equal(Object.isFrozen(r), true);
  assert.equal(Object.isFrozen(r.output), true);
  assert.equal(Object.isFrozen(r.values), true);
  for (const output of [
    [4, 1, 3, 0, 2], // unstable tie
    [1, 4, 3, 2, 0], // unstable tie
    [1, 1, 3, 0, 2], // duplicate
    [1, 4, 3, 0],
    [1, 4, 3, 0, 2, 2],
    [1, 4, 3, 0, 5],
    [1, 4, 3, 0, -1],
    [0, 1, 2, 3, 4],
  ]) refused(await run(sorting(), { heuristic: proposing(output) }), -1);
});

test("minimum search requires the first minimum", async () => {
  const r = await run(minimum());
  accepted(r);
  assert.deepEqual(r.output, [1]);
  assert.deepEqual(r.values, [-2]);
  assert.equal(r.checked, 4);
  for (const output of [[0], [3], [4], [-1], [], [1, 1]]) {
    refused(await run(minimum(), { heuristic: proposing(output) }), -1);
  }
  accepted(await run({ operation: "minimum", values: [1000] }));
});

test("matrix multiplication verifies every output cell", async () => {
  const r = await run(matrix());
  accepted(r);
  assert.deepEqual(r.output, [58, 64, 139, 154]);
  assert.equal(r.checked, 4);
  for (let i = 0; i < 4; i++) {
    const output = [...r.output];
    output[i]++;
    refused(await run(matrix(), { heuristic: proposing(output) }), -1);
  }
  refused(await run(matrix(), { heuristic: proposing([58, 64, 139]) }), -1);
});

test("maximum bounded inputs and deterministic generated problems are verified", async () => {
  const full = (v) => Array(256).fill(v);
  const positive = await run({ operation: "matmul", rows: 16, inner: 16, columns: 16, left: full(1000), right: full(1000) });
  accepted(positive);
  assert.equal(positive.checked, 256);
  assert.ok(positive.output.every(v => v === 16000000));
  const negative = await run({ operation: "matmul", rows: 1, inner: 16, columns: 1, left: Array(16).fill(-1000), right: Array(16).fill(1000) });
  accepted(negative);
  assert.deepEqual(negative.output, [-16000000]);
  accepted(await run({ operation: "sort", values: Array.from({ length: 64 }, (_, i) => 32 - i) }));

  let seed = 24;
  const next = () => { seed = (seed * 48271) % 2147483647; return seed; };
  for (let n = 1; n <= 12; n++) {
    const values = Array.from({ length: n }, () => (next() % 11) - 5);
    const sorted = await run({ operation: "sort", values });
    accepted(sorted);
    assert.deepEqual(sorted.values, [...values].sort((a, b) => a - b));
    const min = await run({ operation: "minimum", values });
    accepted(min);
    assert.deepEqual(min.output, [values.indexOf(Math.min(...values))]);
  }
});

test("bundles are bound to the problem, backend and fresh challenge", async () => {
  let saved;
  accepted(await run(sorting(), { heuristic: (p, c) => { saved = referenceHeuristic(p, c); return saved; } }));
  refused(await run(sorting(), { heuristic: () => saved }), -1, "binding-mismatch");
  refused(await run({ operation: "sort", values: [1, 2, 3] }, { heuristic: () => saved }), -1, "binding-mismatch");
  for (const change of [
    { schema: "other" }, { binding: "0".repeat(64) }, { nonce: "0".repeat(64) }, { backend: "gpu" },
  ]) {
    refused(await run(sorting(), { heuristic: (p, c) => ({ ...referenceHeuristic(p, c), ...change }) }), -1, "binding-mismatch");
  }
  refused(await run(sorting(), {
    heuristic: (p, c) => ({ ...referenceHeuristic(p, c), output: [1, 4, 3, 0, 2].reverse() }),
  }), -1, "checksum-mismatch");
  refused(await run(sorting(), {
    heuristic: (p, c) => ({ ...referenceHeuristic(p, c), verified: true }),
  }), -1, "invalid-output-bundle");
});

test("missing results remain unknown and heuristic failures withhold output", async () => {
  refused(await run(sorting(), { heuristic: () => undefined }), 0, "invalid-output-bundle");
  refused(await run(sorting(), {
    heuristic: (p, c) => { const b = referenceHeuristic(p, c); delete b.output; return b; },
  }), 0, "invalid-output-bundle");
  refused(await run(sorting(), { heuristic: () => { throw new Error("failed"); } }), 0, "operation-unresolved");
  refused(await run(sorting(), { heuristic: async () => { throw new Error("failed"); } }), 0, "operation-unresolved");
  refused(await run(sorting(), { backend: "gpu", capability: () => 1 }), 0, "heuristic-missing");
  refused(await run(sorting(), { heuristic: 3 }), -1, "invalid-heuristic");
});

test("malformed problems are rejected before invoking the heuristic", async () => {
  let calls = 0;
  const heuristic = (p, c) => { calls++; return referenceHeuristic(p, c); };
  const bad = [
    null, [], {},
    { operation: "unknown", values: [1] },
    { operation: "__proto__", values: [1] },
    { operation: "sort", values: [] },
    { operation: "sort", values: Array(65).fill(0) },
    { operation: "sort", values: [1001] },
    { operation: "sort", values: [-1001] },
    { operation: "sort", values: [1.5] },
    { operation: "sort", values: [-0] },
    { operation: "sort", values: [Number.NaN] },
    { operation: "sort", values: [Number.POSITIVE_INFINITY] },
    { operation: "sort", values: new Array(2) },
    { operation: "sort", values: [1], rows: 1 },
    { ...matrix(), left: [1, 2] },
    { ...matrix(), rows: 17 },
    { ...matrix(), inner: 0 },
  ];
  for (const p of bad) {
    const r = await runHeuristic({ problem: p, backend: "reference", authorize, heuristic });
    refused(r);
  }
  refused(await runHeuristic({ backend: "reference", authorize, heuristic }), 0);
  refused(await run({ operation: "sort" }, { heuristic }), 0, "invalid-problem");
  assert.equal(calls, 0);
  refused(await run(sorting(), { backend: "tpu", heuristic }), -1, "invalid-backend");
  refused(await run(sorting(), { backend: "constructor", heuristic }), -1, "invalid-backend");
});

test("accessors, proxies and noninteger outputs are refused without invoking getters", async () => {
  let reads = 0;
  const accessor = { operation: "sort" };
  Object.defineProperty(accessor, "values", { enumerable: true, get() { reads++; return [1]; } });
  refused(await run(accessor), -1);
  refused(await run(new Proxy(sorting(), {})), -1);
  refused(await run({ operation: "sort", values: new Proxy([1], {}) }), -1);
  refused(await run(JSON.parse('{"operation":"sort","values":[1],"__proto__":{}}')), -1);
  refused(await run(sorting(), { heuristic: () => new Proxy({}, {}) }), -1);
  refused(await run(sorting(), {
    heuristic: () => Object.defineProperty({}, "then", { enumerable: true, get() { reads++; return undefined; } }),
  }), -1);
  refused(await run(sorting(), {
    heuristic: () => {
      let fulfill;
      const pending = new Promise(resolve => { fulfill = resolve; });
      // Fulfillment itself reads a returned object's then property in JavaScript.
      // Use a proxy here to check that an asynchronously delivered proxy is refused.
      fulfill(new Proxy({}, {}));
      return pending;
    },
  }), -1);
  for (const output of [[1.2], [-0], [Number.NaN], [null], ["1"], [2147483648]]) {
    refused(await run(minimum(), { heuristic: proposing(output) }), -1);
  }
  assert.equal(reads, 0);
});

test("authorization is fresh at start and release", async () => {
  for (const value of [0, -1, -128, true, undefined]) {
    let calls = 0;
    const expected = value === 0 || value === undefined ? 0 : -1;
    refused(await run(sorting(), {
      authorize: () => value,
      heuristic: (p, c) => { calls++; return referenceHeuristic(p, c); },
    }), expected, "request-refused");
    assert.equal(calls, 0);
    refused(await run(sorting(), {
      authorize: action => action === "heuristic-gate-release" ? value : 1,
    }), expected);
  }
  const actions = [];
  accepted(await run(sorting(), { authorize: action => { actions.push(action); return 1; } }));
  assert.deepEqual(actions, ["heuristic-gate-start", "heuristic-gate-release"]);
  refused(await run(sorting(), { authorize: () => { throw new Error("unavailable"); } }), 0);
  refused(await run(sorting(), { authorize: undefined }), 0);
});

test("accelerated backends require fresh capability evidence", async () => {
  for (const backend of ["native", "simd", "gpu"]) {
    const seen = [];
    accepted(await run(matrix(), {
      backend,
      heuristic: async (p, c) => referenceHeuristic(p, c),
      capability: b => { seen.push(b); return 1; },
    }));
    assert.deepEqual(seen, [backend, backend]);
    let calls = 0;
    const heuristic = (p, c) => { calls++; return referenceHeuristic(p, c); };
    refused(await run(matrix(), { backend, heuristic }), 0, "capability-refused");
    refused(await run(matrix(), { backend, heuristic, capability: () => -1 }), -1, "capability-refused");
    assert.equal(calls, 0);
    let checks = 0;
    refused(await run(matrix(), { backend, heuristic, capability: () => ++checks === 1 ? 1 : 0 }), 0);
    checks = 0;
    refused(await run(matrix(), { backend, heuristic, capability: () => ++checks === 1 ? 1 : -1 }), -1);
  }
});

test("caller mutation during asynchronous work cannot change the captured problem", async () => {
  const p = sorting();
  let retained;
  const r = await run(p, {
    heuristic: async (snapshot, challenge) => {
      assert.equal(Object.isFrozen(snapshot), true);
      assert.equal(Object.isFrozen(snapshot.values), true);
      assert.equal(Object.isFrozen(challenge), true);
      p.values.fill(99);
      await Promise.resolve();
      retained = referenceHeuristic(snapshot, challenge);
      return retained;
    },
    authorize: action => {
      if (action === "heuristic-gate-release") retained.output.fill(0);
      return 1;
    },
  });
  accepted(r);
  assert.deepEqual(r.output, [1, 4, 3, 0, 2]);
  assert.deepEqual(r.values, [-1, -1, 0, 3, 3]);
});

test("cancellation before, during and after heuristic execution withholds output", async () => {
  const before = new AbortController();
  before.abort();
  let calls = 0;
  refused(await run(sorting(), { signal: before.signal, heuristic: () => { calls++; } }), -1, "request-refused");
  assert.equal(calls, 0);

  const during = new AbortController();
  let rejectLate;
  const pending = run(sorting(), {
    signal: during.signal,
    heuristic: () => new Promise((_, reject) => { rejectLate = reject; }),
  });
  await Promise.resolve();
  during.abort();
  refused(await pending, -1, "request-cancelled");
  rejectLate(new Error("late failure"));

  const after = new AbortController();
  refused(await run(sorting(), {
    signal: after.signal,
    authorize: action => { if (action === "heuristic-gate-release") after.abort(); return 1; },
  }), -1);
  refused(await run(sorting(), { signal: {} }), -1, "request-refused");
});

test("tampered policy artifacts are refused at start and before release", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "galerina-heuristic-gate-"));
  try {
    for (const name of ["host/index.mjs", "host/heuristic.mjs", "src/heuristic_gate.fungi", "wasm/heuristic_gate.wat", "wasm/heuristic_gate.wasm"]) {
      fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
      fs.copyFileSync(path.join(root, name), path.join(dir, name));
    }
    const copy = await import(pathToFileURL(path.join(dir, "host", "index.mjs")).href);
    const request = extra => ({ problem: sorting(), backend: "reference", authorize, ...extra });
    accepted(await copy.runHeuristic(request()));
    for (const name of ["src/heuristic_gate.fungi", "wasm/heuristic_gate.wat", "wasm/heuristic_gate.wasm"]) {
      const file = path.join(dir, name);
      const original = fs.readFileSync(file);
      const changed = Buffer.from(original);
      changed[changed.length - 1] ^= 1;
      fs.writeFileSync(file, changed);
      refused(await copy.runHeuristic(request()), 0, "operation-unresolved");
      fs.writeFileSync(file, original);
    }
    refused(await copy.runHeuristic(request({
      authorize: action => {
        if (action === "heuristic-gate-release") fs.appendFileSync(path.join(dir, "wasm", "heuristic_gate.wasm"), Buffer.from([0]));
        return 1;
      },
    })), 0, "operation-unresolved");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("passive mutation runner kills every targeted behavioural mutant", async () => {
  const r = await runPassiveMutations({
    root: path.join(root, "src"),
    configName: "heuristic_gate.fungi.mutations.json",
  });
  assert.equal(r.verdict, 1, formatPassiveReport(r));
  assert.equal(r.behavioral.total, 98);
  assert.equal(r.behavioral.killed, 98);
  assert.equal(r.behavioral.survived, 0);
  assert.equal(r.behavioral.unresolved, 0);
  assert.equal(r.equivalent.total, 1);
  assert.equal(r.equivalent.consistent, 1);
  assert.equal(r.integrity.sourcesUnchanged, true);
  assert.equal(r.integrity.temporaryDirectoriesRemoved, true);
});
