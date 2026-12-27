// Slice 86: End-to-end, adversarial, K3 boundary grid, warm-vs-clean parity,
// and 10-mutant security verification for @galerina/incremental-compile (Blood #4).
import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { buildIncrementalCompile } from "../wasm/build-wasm.mjs";
import {
  INCREMENTAL_COMPILE_WASM_PIN,
  INCREMENTAL_CACHE_SCHEMA,
  INCREMENTAL_TARGET_CODE,
  incExitK3,
  incAndK3,
  incTargetKindK3,
  incKeyCanonicalK3,
  incNoCachedAuthK3,
  incArtifactIntegrityK3,
  incSecurityRecheckK3,
  incStoreBoundK3,
  incReuseGateK3,
  incSelectiveTestK3,
  canonicalizeTrackedReads,
  computeCompilerDigest,
  computePolicyDigest,
  computeArtifactDigest,
  computeIncrementalCacheKey,
  inspectNoCachedAuth,
  isCachePathOutsideCheckout,
  verifyIncrementalArtifactReuse,
  createIncrementalCacheStore,
  planSelectiveTestRerun,
} from "../host/index.mjs";
import {
  runCompilerPipeline,
  auditHostHygiene,
  hashSource,
  computeGIRHash,
} from "../../core-compiler/host/index.mjs";
import { verifyDirectEmission } from "../../direct-gir-provenance/host/index.mjs";
import { parseProgram } from "../../core-compiler/host/parser.mjs";
import { compilePure } from "../../mutation-testing/wasm/build-passive-mutation.mjs";

const SAMPLE_FUNGI = [
  "@version 1",
  "pure flow addOne(x: Int) -> Int",
  "contract {",
  '  intent { "Return x plus one." }',
  "  effects {}",
  "}",
  "{",
  "  if x > 1000 { return 1000 }",
  "  if x < -1000 { return -1000 }",
  "  return x + 1",
  "}",
  "",
].join("\n");

const SAMPLE_WASM = new Uint8Array(fs.readFileSync(new URL("../wasm/incremental_compile.wasm", import.meta.url)));

const PROBE_VALUES = [-2147483648, -2, -1, 0, 1, 2, 7, 8, 2147483647];

test("1. byte-identical zero-import WASM pin, host hygiene, and K3 boundary grid (0 out-of-grid allows)", async () => {
  const manifest = await buildIncrementalCompile({ write: false });
  assert.equal(manifest.imports, 0);
  assert.equal(manifest.artifacts["wasm/incremental_compile.wasm"].sha256, INCREMENTAL_COMPILE_WASM_PIN.sha256);
  assert.equal(manifest.artifacts["wasm/incremental_compile.wasm"].bytes, INCREMENTAL_COMPILE_WASM_PIN.bytes);

  const incHygiene = auditHostHygiene(new URL("../host", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
  assert.equal(incHygiene.ok, true, JSON.stringify(incHygiene));
  assert.equal(incHygiene.tsImportCount, 0);
  assert.equal(incHygiene.regexCount, 0);
  assert.equal(incHygiene.setMapCount, 0);

  const coreHygiene = auditHostHygiene(new URL("../../core-compiler/host", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
  assert.equal(coreHygiene.ok, true, JSON.stringify(coreHygiene));

  // incExitK3: only 1 -> 1; every other probe -> -1
  let exitAllows = 0;
  for (const v of PROBE_VALUES) {
    const out = incExitK3(v);
    if (out === 1) {
      assert.equal(v, 1);
      exitAllows += 1;
    } else {
      assert.equal(out, -1);
    }
  }
  assert.equal(exitAllows, 1);

  // incTargetKindK3: 0 -> 0, 1..7 -> 1, else -> -1
  for (const v of PROBE_VALUES) {
    const out = incTargetKindK3(v);
    if (v === 0) assert.equal(out, 0);
    else if (v >= 1 && v <= 7) assert.equal(out, 1);
    else assert.equal(out, -1);
  }

  // incNoCachedAuthK3: only (0, 0, 0) -> +1
  const flags = [-1, 0, 1, 2];
  let noAuthAllows = 0;
  for (const a of flags) {
    for (const b of flags) {
      for (const c of flags) {
        const out = incNoCachedAuthK3(a, b, c);
        if (a === 0 && b === 0 && c === 0) {
          assert.equal(out, 1);
          noAuthAllows += 1;
        } else {
          assert.equal(out, -1);
        }
      }
    }
  }
  assert.equal(noAuthAllows, 1);

  // incReuseGateK3 cartesian grid over {-1, 0, 1, 2}
  const k3Grid = [-1, 0, 1, 2];
  let reuseAllows = 0;
  for (const a of k3Grid) {
    for (const b of k3Grid) {
      for (const c of k3Grid) {
        for (const d of k3Grid) {
          for (const e of k3Grid) {
            const out = incReuseGateK3(a, b, c, d, e);
            assert.ok(out === -1 || out === 0 || out === 1);
            if (out === 1) {
              assert.equal(a, 1);
              assert.equal(b, 1);
              assert.equal(c, 1);
              assert.equal(d, 1);
              assert.equal(e, 1);
              reuseAllows += 1;
            }
          }
        }
      }
    }
  }
  assert.equal(reuseAllows, 1);
});

test("2. sound content-addressed cache keys with tracked negative/absent reads and non-authoritative mtime", () => {
  const sourceHash = hashSource(SAMPLE_FUNGI);
  const compilerDigest = computeCompilerDigest({ core: "a".repeat(64) });
  const policyDigest = computePolicyDigest({ governanceMode: "production", policyVersion: 1 });
  const depA = { kind: "present", id: "dep/a.fungi", digest: "1".repeat(64), mtimeMs: 1000 };
  const depB = { kind: "absent", id: "dep/optional.fungi", mtimeMs: 2000 };

  const k1 = computeIncrementalCacheKey({
    sourceHash,
    dependencies: [depB, depA],
    compilerDigest,
    policyDigest,
    target: "gir",
  });
  assert.equal(k1.ok, true);
  assert.equal(k1.cacheKey.length, 64);

  // Changing only advisory mtimeMs produces identical cacheKey (timestamps never authoritative)
  const kSameMtime = computeIncrementalCacheKey({
    sourceHash,
    dependencies: [
      { kind: "present", id: "dep/a.fungi", digest: "1".repeat(64), mtimeMs: 9999999 },
      { kind: "absent", id: "dep/optional.fungi", mtimeMs: 1 },
    ],
    compilerDigest,
    policyDigest,
    target: "gir",
  });
  assert.equal(kSameMtime.ok, true);
  assert.equal(kSameMtime.cacheKey, k1.cacheKey);

  // Changing absent read -> present read invalidates key
  const kDepCreated = computeIncrementalCacheKey({
    sourceHash,
    dependencies: [
      { kind: "present", id: "dep/a.fungi", digest: "1".repeat(64) },
      { kind: "present", id: "dep/optional.fungi", digest: "2".repeat(64) },
    ],
    compilerDigest,
    policyDigest,
    target: "gir",
  });
  assert.equal(kDepCreated.ok, true);
  assert.notEqual(kDepCreated.cacheKey, k1.cacheKey);

  // Changing compilerDigest, policyDigest, or target invalidates key
  const kDiffCompiler = computeIncrementalCacheKey({
    sourceHash,
    dependencies: [depA, depB],
    compilerDigest: computeCompilerDigest({ core: "b".repeat(64) }),
    policyDigest,
    target: "gir",
  });
  assert.notEqual(kDiffCompiler.cacheKey, k1.cacheKey);

  const kDiffPolicy = computeIncrementalCacheKey({
    sourceHash,
    dependencies: [depA, depB],
    compilerDigest,
    policyDigest: computePolicyDigest({ governanceMode: "production", policyVersion: 2 }),
    target: "gir",
  });
  assert.notEqual(kDiffPolicy.cacheKey, k1.cacheKey);

  const kDiffTarget = computeIncrementalCacheKey({
    sourceHash,
    dependencies: [depA, depB],
    compilerDigest,
    policyDigest,
    target: "wasm-standalone",
  });
  assert.notEqual(kDiffTarget.cacheKey, k1.cacheKey);

  // Contradictory duplicate dependency read refused (FUNGI-INC-001)
  const kDup = computeIncrementalCacheKey({
    sourceHash,
    dependencies: [
      { kind: "present", id: "dep/a.fungi", digest: "1".repeat(64) },
      { kind: "absent", id: "dep/a.fungi" },
    ],
    compilerDigest,
    policyDigest,
    target: "gir",
  });
  assert.equal(kDup.ok, false);
  assert.equal(kDup.verdict, -1);
  assert.ok(kDup.diagnostics.some(d => d.code === "FUNGI-INC-001"));

  // Unsorted rejected when requirePreSortedDeps: true
  const kUnsorted = computeIncrementalCacheKey({
    sourceHash,
    dependencies: [depB, depA],
    compilerDigest,
    policyDigest,
    target: "gir",
    requirePreSortedDeps: true,
  });
  assert.equal(kUnsorted.ok, false);
  assert.equal(kUnsorted.verdict, -1);

  // Short hash & unknown target refused
  const kBad = computeIncrementalCacheKey({
    sourceHash: "abcd",
    dependencies: [],
    compilerDigest,
    policyDigest,
    target: "unlisted-backend",
  });
  assert.equal(kBad.ok, false);
  assert.equal(kBad.verdict, -1);
});

test("3. zero-trust refusal of cached authorization, VerifiedUnit, and capability grants (FUNGI-INC-002)", () => {
  const store = createIncrementalCacheStore();
  const base = {
    schema: INCREMENTAL_CACHE_SCHEMA,
    cacheKey: "a".repeat(64),
    target: "gir",
    sourceHash: "b".repeat(64),
    girHash: "c".repeat(64),
    wasmHash: null,
    artifactDigest: "d".repeat(64),
    gir: { flows: [] },
    wasm: null,
  };

  for (const [label, tainted] of [
    ["authorized", { ...base, authorized: true }],
    ["cachedAuth", { ...base, cachedAuth: 1 }],
    ["verifiedUnit", { ...base, verifiedUnit: { token: "forged" } }],
    ["nested grants", { ...base, gir: { meta: { capabilityGrants: ["fs.read"] } } }],
    ["nested hmac", { ...base, gir: { items: [{ hmac: "00".repeat(32) }] } }],
  ]) {
    const scan = inspectNoCachedAuth(tainted);
    assert.equal(scan.ok, false, label);
    assert.equal(scan.verdict, -1, label);
    assert.ok(scan.diagnostics.some(d => d.code === "FUNGI-INC-002"), label);

    const put = store.put(tainted);
    assert.equal(put.ok, false, "store.put must refuse " + label);
    assert.equal(put.verdict, -1);
  }
});

test("4. end-to-end runCompilerPipeline warm incremental hit equals clean rebuild byte-for-byte with fresh VerifiedUnit", async () => {
  const store = createIncrementalCacheStore();
  const deps = [
    { kind: "present", id: "lib/math.fungi", digest: "3".repeat(64) },
    { kind: "absent", id: "lib/override.fungi" },
  ];

  const clean = await runCompilerPipeline(SAMPLE_FUNGI, {
    file: "sample.fungi",
    target: "wasm-standalone",
    wasmBytes: SAMPLE_WASM,
    dependencies: deps,
  });
  assert.equal(clean.ok, true);
  assert.equal(clean.incremental.mode, "bypass");

  const miss = await runCompilerPipeline(SAMPLE_FUNGI, {
    file: "sample.fungi",
    target: "wasm-standalone",
    wasmBytes: SAMPLE_WASM,
    dependencies: deps,
    incrementalCache: store,
  });
  assert.equal(miss.ok, true);
  assert.equal(miss.incremental.mode, "miss");
  assert.equal(miss.incremental.stored, true);
  assert.equal(miss.incremental.reusedGir, false);
  assert.equal(miss.incremental.reusedWasm, false);

  const hit = await runCompilerPipeline(SAMPLE_FUNGI, {
    file: "sample.fungi",
    target: "wasm-standalone",
    wasmBytes: SAMPLE_WASM,
    dependencies: deps,
    incrementalCache: store,
  });
  assert.equal(hit.ok, true);
  assert.equal(hit.incremental.mode, "hit");
  assert.equal(hit.incremental.reusedGir, true);
  assert.equal(hit.incremental.reusedWasm, true);
  assert.equal(hit.incremental.verdict, 1);

  // Warm-vs-clean byte-for-byte parity
  assert.equal(hit.girHash, clean.girHash);
  assert.equal(hit.wasmHash, clean.wasmHash);
  assert.deepEqual(JSON.parse(JSON.stringify({ ...hit.gir, generatedAt: "" })), JSON.parse(JSON.stringify({ ...clean.gir, generatedAt: "" })));
  assert.deepEqual(Buffer.from(hit.wasm), Buffer.from(clean.wasm));
  assert.equal(hit.wasmImports, 0);
  assert.equal(hit.postOptVerdict, 1);
  assert.ok(hit.verifiedUnit !== null);

  // Stored cache entry must contain ZERO authorization or VerifiedUnit fields
  const rawStored = store.get(hit.incremental.cacheKey);
  assert.equal(inspectNoCachedAuth(rawStored).ok, true);
  assert.equal(rawStored.verifiedUnit, undefined);
  assert.equal(store.stats().hits, 1);
});

test("5. runCompilerPipeline refuses tampered cache entries, injected cachedAuth, and policy-changed stale entries", async () => {
  const store = createIncrementalCacheStore();
  const first = await runCompilerPipeline(SAMPLE_FUNGI, {
    file: "sample.fungi",
    target: "gir",
    incrementalCache: store,
  });
  assert.equal(first.ok, true);
  const key = first.incremental.cacheKey;

  // Policy change -> different cacheKey -> miss (never reuses stale entry)
  const diffPolicy = await runCompilerPipeline(SAMPLE_FUNGI, {
    file: "sample.fungi",
    target: "gir",
    policyVersion: 2,
    incrementalCache: store,
  });
  assert.equal(diffPolicy.ok, true);
  assert.equal(diffPolicy.incremental.mode, "miss");
  assert.notEqual(diffPolicy.incremental.cacheKey, key);

  // Tampered GIR in a custom malicious store -> REFUSED (FUNGI-INC-003), GIR & VerifiedUnit withheld
  const validEntry = store.get(key);
  const tamperedEntry = JSON.parse(JSON.stringify(validEntry));
  tamperedEntry.gir.flows[0].name = "tamperedFlow";
  const maliciousStore = {
    outsideCheckoutK3: 1,
    limits: store.limits,
    get: () => tamperedEntry,
    put: () => ({ ok: false, verdict: -1, diagnostics: [] }),
    recordHit: () => {},
    recordRefusal: () => {},
  };
  const tamperedRes = await runCompilerPipeline(SAMPLE_FUNGI, {
    file: "sample.fungi",
    target: "gir",
    incrementalCache: maliciousStore,
  });
  assert.equal(tamperedRes.ok, false);
  assert.equal(tamperedRes.incremental.mode, "refused");
  assert.equal(tamperedRes.gir, null);
  assert.equal(tamperedRes.verifiedUnit, null);
  assert.ok(tamperedRes.diagnostics.some(d => d.code === "FUNGI-INC-003"));

  // Injected cachedAuth in malicious store -> REFUSED (FUNGI-INC-002)
  const authTaintedStore = {
    outsideCheckoutK3: 1,
    limits: store.limits,
    get: () => ({ ...validEntry, cachedAuthorization: true }),
    put: () => ({ ok: false, verdict: -1, diagnostics: [] }),
    recordHit: () => {},
    recordRefusal: () => {},
  };
  const authRes = await runCompilerPipeline(SAMPLE_FUNGI, {
    file: "sample.fungi",
    target: "gir",
    incrementalCache: authTaintedStore,
  });
  assert.equal(authRes.ok, false);
  assert.equal(authRes.incremental.mode, "refused");
  assert.equal(authRes.gir, null);
  assert.ok(authRes.diagnostics.some(d => d.code === "FUNGI-INC-002"));

  // Malformed dependencies -> REFUSED (FUNGI-INC-001)
  const badDepsRes = await runCompilerPipeline(SAMPLE_FUNGI, {
    file: "sample.fungi",
    target: "gir",
    dependencies: [{ kind: "present", id: "x", digest: "not-a-sha256" }],
    incrementalCache: store,
  });
  assert.equal(badDepsRes.ok, false);
  assert.equal(badDepsRes.incremental.mode, "refused");
  assert.equal(badDepsRes.gir, null);
  assert.ok(badDepsRes.diagnostics.some(d => d.code === "FUNGI-INC-001"));
});

test("6. direct-gir-provenance verifyDirectEmission enforces incremental reuse gate", async () => {
  const store = createIncrementalCacheStore();
  const compiled = await runCompilerPipeline(SAMPLE_FUNGI, {
    file: "sample.fungi",
    target: "gir",
    incrementalCache: store,
  });
  assert.equal(compiled.ok, true);
  const entry = store.get(compiled.incremental.cacheKey);
  const parsed = parseProgram(SAMPLE_FUNGI, "sample.fungi");

  // Auth-tainted incremental entry is refused by verifyDirectEmission
  assert.throws(() => {
    verifyDirectEmission(
      parsed.ast,
      parsed.flows,
      {
        file: "sample.fungi",
        incrementalCacheEntry: { ...entry, authorized: true },
        incrementalExpected: {
          cacheKey: entry.cacheKey,
          target: "gir",
          currentPolicyCheckK3: 1,
          girInvariantsK3: 1,
          postOptK3: 1,
          freshVerifiedUnitK3: 1,
        },
        computeGirHash: computeGIRHash,
      },
      parseProgram,
    );
  });
});

test("7. outside-checkout disk cache enforcement and deterministic size-bounded pruning (FUNGI-INC-005)", async () => {
  // Inside current git checkout must be refused
  const insideRepo = path.resolve(new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"), "tmp-cache");
  assert.equal(isCachePathOutsideCheckout(insideRepo), -1);
  assert.throws(() => createIncrementalCacheStore({ cacheDir: insideRepo }), /FUNGI-INC-005/);

  // Outside checkout in os.tmpdir() succeeds, persists, and prunes within maxEntries
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "galerina-inc-cache-"));
  try {
    assert.equal(isCachePathOutsideCheckout(tmpDir), 1);
    const diskStore = createIncrementalCacheStore({ cacheDir: tmpDir, maxEntries: 2 });

    const r1 = await runCompilerPipeline(SAMPLE_FUNGI, { file: "a.fungi", target: "gir", policyVersion: 1, incrementalCache: diskStore });
    const r2 = await runCompilerPipeline(SAMPLE_FUNGI, { file: "a.fungi", target: "gir", policyVersion: 2, incrementalCache: diskStore });
    const r3 = await runCompilerPipeline(SAMPLE_FUNGI, { file: "a.fungi", target: "gir", policyVersion: 3, incrementalCache: diskStore });
    assert.equal(r1.ok && r2.ok && r3.ok, true);

    // maxEntries = 2 -> r1 evicted, r2 & r3 retained
    assert.equal(diskStore.stats().entries, 2);
    assert.equal(diskStore.stats().evictions, 1);
    assert.equal(diskStore.get(r1.incremental.cacheKey), null);
    assert.ok(diskStore.get(r3.incremental.cacheKey) !== null);

    // Fresh store instance reading from same outside-checkout cacheDir gets warm hit
    const diskStore2 = createIncrementalCacheStore({ cacheDir: tmpDir, maxEntries: 4 });
    const warmFromDisk = await runCompilerPipeline(SAMPLE_FUNGI, { file: "a.fungi", target: "gir", policyVersion: 3, incrementalCache: diskStore2 });
    assert.equal(warmFromDisk.ok, true);
    assert.equal(warmFromDisk.incremental.mode, "hit");
    assert.equal(warmFromDisk.girHash, r3.girHash);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("8. selective test rerun planner identifies impacted tests and requires warm-vs-clean parity", () => {
  const prev = [
    { name: "alpha", body: "x + 1" },
    { name: "beta", body: "x + 2" },
    { name: "gamma", body: "x + 3" },
  ];
  const cur = [
    { name: "alpha", body: "x + 1" },
    { name: "beta", body: "x + 20" },
    { name: "gamma", body: "x + 3" },
  ];
  const reach = [
    { test: "t_alpha", reaches: ["alpha"] },
    { test: "t_beta", reaches: ["beta"] },
    { test: "t_combo", reaches: ["alpha", "beta"] },
    { test: "t_gamma", reaches: ["gamma"] },
  ];

  const plan = planSelectiveTestRerun({ previousFlows: prev, currentFlows: cur, testReachability: reach, cleanParityK3: 1 });
  assert.equal(plan.ok, true);
  assert.deepEqual(plan.changedFlows, ["beta"]);
  assert.deepEqual(plan.impactedTests, ["t_beta", "t_combo"]);
  assert.deepEqual(plan.skippedTests, ["t_alpha", "t_gamma"]);

  // Failed clean parity refuses selective rerun
  const badParity = planSelectiveTestRerun({ previousFlows: prev, currentFlows: cur, testReachability: reach, cleanParityK3: -1 });
  assert.equal(badParity.ok, false);
  assert.equal(badParity.verdict, -1);
});

test("9. 10/10 security mutants killed against incremental_compile.fungi (0 survivors)", async () => {
  const srcPath = new URL("../src/incremental_compile.fungi", import.meta.url);
  const original = fs.readFileSync(srcPath, "utf8");

  const mutants = [
    {
      name: "M1: widen incExitK3 default arm to return 1",
      needle: "      _ => return -1\n  }",
      replace: "      _ => return 1\n  }",
      probe: (ex) => ex.incExitK3(0) === -1 && ex.incExitK3(-1) === -1,
    },
    {
      name: "M2: widen incTargetKindK3 unknown default to return 1",
      needle: "      7 => return 1\n      _ => return -1",
      replace: "      7 => return 1\n      _ => return 1",
      probe: (ex) => ex.incTargetKindK3(99) === -1,
    },
    {
      name: "M3: delete hasCachedAuth == 1 guard",
      needle: "  if hasCachedAuth == 1 { return -1 }\n",
      replace: "",
      probe: (ex) => ex.incNoCachedAuthK3(1, 0, 0) === -1,
      alsoMutate: ["  if hasCachedAuth != 0 { return -1 }\n", ""],
    },
    {
      name: "M4: delete hasStoredVerifiedUnit == 1 guard",
      needle: "  if hasStoredVerifiedUnit == 1 { return -1 }\n",
      replace: "",
      probe: (ex) => ex.incNoCachedAuthK3(0, 1, 0) === -1,
      alsoMutate: ["  if hasStoredVerifiedUnit != 0 { return -1 }\n", ""],
    },
    {
      name: "M5: delete hasStoredGrant == 1 guard",
      needle: "  if hasStoredGrant == 1 { return -1 }\n",
      replace: "",
      probe: (ex) => ex.incNoCachedAuthK3(0, 0, 1) === -1,
      alsoMutate: ["  if hasStoredGrant != 0 { return -1 }\n", ""],
    },
    {
      name: "M6: drop zeroImportK3 in incArtifactIntegrityK3",
      needle: "  return incAndK3(ab, zeroImportK3)",
      replace: "  return ab",
      probe: (ex) => ex.incArtifactIntegrityK3(1, 1, 1, 1, -1) === -1,
    },
    {
      name: "M7: drop freshVerifiedUnitK3 in incSecurityRecheckK3",
      needle: "  let b: Int = incAndK3(postOptK3, freshVerifiedUnitK3)",
      replace: "  let b: Int = incAndK3(postOptK3, 1)",
      probe: (ex) => ex.incSecurityRecheckK3(1, 1, 1, -1) === -1,
    },
    {
      name: "M8: drop currentPolicyCheckK3 in incSecurityRecheckK3",
      needle: "  let a: Int = incAndK3(currentPolicyCheckK3, girInvariantsK3)",
      replace: "  let a: Int = incAndK3(1, girInvariantsK3)",
      probe: (ex) => ex.incSecurityRecheckK3(-1, 1, 1, 1) === -1,
    },
    {
      name: "M9: drop entryBytes > maxEntryBytes bound in incStoreBoundK3",
      needle: "  if entryBytes > maxEntryBytes { return -1 }\n",
      replace: "",
      probe: (ex) => ex.incStoreBoundK3(500, 100, 500, 1000, 1) === -1,
    },
    {
      name: "M10: drop outsideCheckoutK3 in incStoreBoundK3",
      needle: "  return incAndK3(1, outsideCheckoutK3)",
      replace: "  return 1",
      probe: (ex) => ex.incStoreBoundK3(10, 100, 10, 1000, -1) === -1,
    },
  ];

  let killed = 0;
  for (const m of mutants) {
    assert.ok(original.includes(m.needle), "needle missing for " + m.name);
    let mutated = original.replace(m.needle, m.replace);
    if (m.alsoMutate) {
      assert.ok(mutated.includes(m.alsoMutate[0]), "alsoMutate needle missing for " + m.name);
      mutated = mutated.replace(m.alsoMutate[0], m.alsoMutate[1]);
    }
    const compiled = await compilePure(mutated, "mutant.fungi");
    const inst = new WebAssembly.Instance(compiled.module, {});
    const survived = m.probe(inst.exports);
    assert.equal(survived, false, "SURVIVING MUTANT: " + m.name);
    killed += 1;
  }
  assert.equal(killed, 10);
});
