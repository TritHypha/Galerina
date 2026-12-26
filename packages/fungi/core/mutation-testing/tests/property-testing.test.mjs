// property-testing.test.mjs — RD-3981 deterministic property-based testing paired
// with @galerina/mutation-testing. Sequential (run with --test-concurrency=1).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  PROPERTY_WASM_PIN,
  SLICE_WASM_PINS,
  buildCrossSliceProperties,
  createRng,
  genInt,
  genTuple,
  loadAllSlices,
  loadSliceExports,
  makeSpec,
  mulberry32,
  propertyPolicy,
  replayReceipt,
  runCrossSliceSuite,
  runProperty,
  sha256Hex,
  shrinkCounterexample,
  splitMix32,
  tupleComplexity,
} from "../host/property-testing.mjs";
import { FAULT_CLASS, MUTANT_KIND, runMutationSuite, sha256Hex as mutSha256Hex } from "../host/index.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PKG_ROOT = path.resolve(HERE, "..");
const REPO_ROOT = path.resolve(PKG_ROOT, "../../../..");
const GALERINA_CLI = path.join(REPO_ROOT, "galerina.mjs");
const MEMORY_SRC = path.join(REPO_ROOT, "packages/fungi/memory/src");
const PROPERTY_SRC = path.join(PKG_ROOT, "src/property-testing.fungi");
const SUITE_SEED = 0x5eed3981;
const SUITE_CASES = 400;

test("1. property_testing.wasm pin: size, SHA-256, zero imports, manifest agreement", () => {
  const bytes = fs.readFileSync(path.join(PKG_ROOT, "wasm/property_testing.wasm"));
  assert.equal(bytes.length, PROPERTY_WASM_PIN.bytes);
  assert.equal(sha256Hex(bytes), PROPERTY_WASM_PIN.sha256);
  assert.equal(WebAssembly.Module.imports(new WebAssembly.Module(bytes)).length, 0);
  const manifest = JSON.parse(fs.readFileSync(path.join(PKG_ROOT, "wasm/property-testing-manifest.json"), "utf8"));
  const entry = manifest.modules.property_testing;
  assert.equal(entry.wasmBytes, PROPERTY_WASM_PIN.bytes);
  assert.equal(entry.wasmSha256, PROPERTY_WASM_PIN.sha256);
  assert.equal(entry.importCount, 0);
  assert.equal(entry.sourceSha256, sha256Hex(Buffer.from(fs.readFileSync(PROPERTY_SRC, "utf8").replaceAll("\r\n", "\n"), "utf8")));
});

test("2. Slices 1-4 pinned WASM artifacts load with exact size, SHA-256, and zero imports", () => {
  for (const name of Object.keys(SLICE_WASM_PINS)) {
    const pin = SLICE_WASM_PINS[name];
    const bytes = fs.readFileSync(new URL(pin.url, new URL("../host/property-testing.mjs", import.meta.url)));
    assert.equal(bytes.length, pin.bytes, name);
    assert.equal(sha256Hex(bytes), pin.sha256, name);
    const ex = loadSliceExports(name);
    assert.ok(Object.keys(ex).length > 0);
  }
  assert.throws(() => loadSliceExports("unified_allocation_ownership", Buffer.from([0, 97, 115, 109])));
});

test("3. Run-budget and seed validation gate", () => {
  assert.equal(propertyPolicy.runBudgetK3(1, 100, 100, 1000), 1);
  assert.equal(propertyPolicy.runBudgetK3(1, 99, 100, 1000), 0);
  assert.equal(propertyPolicy.runBudgetK3(0, 100, 100, 1000), 0);
  assert.equal(propertyPolicy.runBudgetK3(-1, 100, 100, 1000), -1);
  assert.equal(propertyPolicy.runBudgetK3(1, 1001, 100, 1000), -1);
  assert.equal(propertyPolicy.runBudgetK3(1, -1, 100, 1000), -1);
  assert.equal(propertyPolicy.runBudgetK3(1, 10, 0, 1000), -1);
  assert.equal(propertyPolicy.runBudgetK3(1, 10, 100, 50), -1);
  assert.equal(propertyPolicy.runBudgetK3(2, 100, 100, 1000), -1);
});

test("4. Deny-dominant per-case fold and property verdict", () => {
  assert.equal(propertyPolicy.foldCaseK3(1, 1), 1);
  assert.equal(propertyPolicy.foldCaseK3(1, 0), 0);
  assert.equal(propertyPolicy.foldCaseK3(0, 1), 0);
  assert.equal(propertyPolicy.foldCaseK3(0, -1), -1);
  assert.equal(propertyPolicy.foldCaseK3(-1, 1), -1);
  assert.equal(propertyPolicy.foldCaseK3(1, -1), -1);
  assert.equal(propertyPolicy.foldCaseK3(-1, 0), -1);
  assert.equal(propertyPolicy.foldCaseK3(1, 7), 0);
  // +1 only when all N >= minCases verify +1 with 0 falsifications and 0 unknowns
  assert.equal(propertyPolicy.propertyVerdictK3(1, 100, 100, 100, 0, 0), 1);
  assert.equal(propertyPolicy.propertyVerdictK3(1, 100, 100, 99, 1, 0), -1);
  assert.equal(propertyPolicy.propertyVerdictK3(1, 100, 100, 99, 0, 1), 0);
  assert.equal(propertyPolicy.propertyVerdictK3(1, 99, 100, 99, 0, 0), 0);
  assert.equal(propertyPolicy.propertyVerdictK3(0, 100, 100, 100, 0, 0), 0);
  assert.equal(propertyPolicy.propertyVerdictK3(-1, 100, 100, 100, 0, 0), -1);
  assert.equal(propertyPolicy.propertyVerdictK3(1, 100, 100, 98, 1, 1), -1);
  assert.equal(propertyPolicy.propertyVerdictK3(1, 100, 100, 90, 0, 0), 0);
  assert.equal(propertyPolicy.propertyVerdictK3(1, 0, 1, 0, 0, 0), 0);
});

test("5. Shrink-step acceptance gate and seed replay receipt gate", () => {
  assert.equal(propertyPolicy.shrinkAcceptK3(10, 9, -1, 1), 1);
  assert.equal(propertyPolicy.shrinkAcceptK3(10, 10, -1, 1), -1);
  assert.equal(propertyPolicy.shrinkAcceptK3(10, 11, -1, 1), -1);
  assert.equal(propertyPolicy.shrinkAcceptK3(10, 9, 1, 1), -1);
  assert.equal(propertyPolicy.shrinkAcceptK3(10, 9, 0, 1), -1);
  assert.equal(propertyPolicy.shrinkAcceptK3(10, 9, -1, 0), 0);
  assert.equal(propertyPolicy.shrinkAcceptK3(-1, 0, -1, 1), -1);
  assert.equal(propertyPolicy.shrinkAcceptK3(10, 9, 5, 1), -1);
  assert.equal(propertyPolicy.seedReplayK3(1, 1, 1), 1);
  assert.equal(propertyPolicy.seedReplayK3(-1, 1, 1), -1);
  assert.equal(propertyPolicy.seedReplayK3(1, -1, 1), -1);
  assert.equal(propertyPolicy.seedReplayK3(1, 1, -1), -1);
  assert.equal(propertyPolicy.seedReplayK3(0, 1, 1), 0);
});

test("6. Combined property + mutation quality gate", () => {
  assert.equal(propertyPolicy.propertyMutationGateK3(1, 1, 10000, 10000, 0), 1);
  assert.equal(propertyPolicy.propertyMutationGateK3(-1, 1, 10000, 10000, 0), -1);
  assert.equal(propertyPolicy.propertyMutationGateK3(1, -1, 10000, 10000, 0), -1);
  assert.equal(propertyPolicy.propertyMutationGateK3(1, 1, 10000, 10000, 1), -1);
  assert.equal(propertyPolicy.propertyMutationGateK3(1, 1, 9000, 10000, 0), -1);
  assert.equal(propertyPolicy.propertyMutationGateK3(0, 1, 10000, 10000, 0), 0);
  assert.equal(propertyPolicy.propertyMutationGateK3(1, 0, 10000, 10000, 0), 0);
  assert.equal(propertyPolicy.propertyMutationGateK3(1, 1, -1, 10000, 0), 0);
  assert.equal(propertyPolicy.propertyMutationGateK3(2, 1, 10000, 10000, 0), 0);
  assert.equal(propertyPolicy.propertyMutationGateK3(-1, 0, 10000, 10000, 0), -1);
  assert.equal(propertyPolicy.propertyMutationGateK3(0, 1, 10000, 10000, 1), -1);
});

test("7. Deterministic SplitMix32 / Mulberry32 generators are reproducible and never use Math.random", () => {
  const hostSrc = fs.readFileSync(path.join(PKG_ROOT, "host/property-testing.mjs"), "utf8");
  assert.equal(hostSrc.includes("Math.random("), false);
  assert.equal(hostSrc.includes("packages-ts/"), false);
  assert.equal(hostSrc.includes("new Set("), false);
  assert.equal(hostSrc.includes("new Map("), false);
  for (const algo of ["splitmix32", "mulberry32"]) {
    const a = createRng(42, algo);
    const b = createRng(42, algo);
    const c = createRng(43, algo);
    const seqA = [];
    const seqB = [];
    const seqC = [];
    for (let i = 0; i < 64; i++) {
      seqA.push(a());
      seqB.push(b());
      seqC.push(c());
    }
    assert.deepEqual(seqA, seqB);
    assert.notDeepEqual(seqA, seqC);
    for (const v of seqA) assert.ok(Number.isInteger(v) && v >= 0 && v <= 4294967295);
  }
  assert.equal(typeof splitMix32(1), "function");
  assert.equal(typeof mulberry32(1), "function");
  const g = createRng(7, "splitmix32");
  for (let i = 0; i < 500; i++) {
    const v = genInt(g, -5, 5);
    assert.ok(v >= -5 && v <= 5);
  }
  assert.deepEqual(genTuple(createRng(9, "mulberry32"), [[0, 3], [-2, 2]]), genTuple(createRng(9, "mulberry32"), [[0, 3], [-2, 2]]));
});

test("8. Property runner receipts replay deterministically; budget shortfalls withhold", () => {
  const slices = loadAllSlices();
  const props = buildCrossSliceProperties(slices);
  const spec = makeSpec(props[0], 12345, 200, "splitmix32");
  const receipt = runProperty(spec);
  assert.equal(receipt.verdictK3, 1);
  const replay = replayReceipt(spec, receipt);
  assert.equal(replay.replayK3, 1);
  assert.equal(replay.replay.traceSha256, receipt.traceSha256);
  const other = runProperty(makeSpec(props[0], 54321, 200, "splitmix32"));
  assert.notEqual(other.traceSha256, receipt.traceSha256);
  const tampered = Object.assign({}, receipt, { traceSha256: "00" });
  assert.equal(replayReceipt(spec, tampered).replayK3, -1);
  const short = runProperty(Object.assign({}, makeSpec(props[0], 1, 10, "splitmix32"), { minCases: 100 }));
  assert.equal(short.budgetK3, 0);
  assert.equal(short.verdictK3, 0);
});

test("9. Deterministic shrinking reaches a minimal counterexample", () => {
  // Synthetic failing property: fails iff a >= 7 and b >= 3. Minimal counterexample [7, 3].
  const evaluate = (t) => (t[0] >= 7 && t[1] >= 3 ? -1 : 1);
  const s1 = shrinkCounterexample([900, 400], evaluate, 10000);
  assert.deepEqual(s1.counterexample.slice(), [7, 3]);
  const s2 = shrinkCounterexample([900, 400], evaluate, 10000);
  assert.deepEqual(s2.counterexample.slice(), s1.counterexample.slice());
  assert.ok(s1.complexity < tupleComplexity([900, 400]));
  const notFailing = shrinkCounterexample([1, 1], evaluate, 100);
  assert.equal(notFailing.acceptedShrinks, 0);
});

test("10. Live cross-slice K3 properties over Slices 1-4 pinned WASM all verify (+1)", () => {
  const suite = runCrossSliceSuite({ seed: SUITE_SEED, cases: SUITE_CASES });
  assert.equal(suite.propertyCount, 46);
  for (const r of suite.receipts) {
    assert.equal(r.verdictK3, 1, r.property + " verdict " + r.verdictK3 + " counterexample " + JSON.stringify(r.counterexample));
    assert.equal(r.falsified, 0);
    assert.equal(r.unknown, 0);
    assert.equal(r.casesRun, SUITE_CASES);
  }
  assert.equal(suite.suiteVerdictK3, 1);
  const again = runCrossSliceSuite({ seed: SUITE_SEED, cases: SUITE_CASES });
  assert.deepEqual(again.receipts.map((r) => r.traceSha256), suite.receipts.map((r) => r.traceSha256));
  const names = suite.receipts.map((r) => r.property);
  for (const required of [
    "rd3978:fencing-non-regression-always-denies",
    "rd3980:already-refunded-never-allows-apply",
    "rd3980:duplicate-replay-never-double-credits",
    "rd3986:unverified-or-residual-wipe-never-releases",
    "rd3986:tainted-deny-is-strictly-terminal",
    "rd3977:missing-vote-or-in-doubt-never-commits",
    "rd3977:in-doubt-state-never-authorizes-unverified-commit",
    "rd3977:conflicting-decision-always-denies",
  ]) {
    assert.ok(names.includes(required), required);
  }
});

function compileMutantWasm(srcFile, find, edit, occurrence) {
  const original = fs.readFileSync(path.join(MEMORY_SRC, srcFile), "utf8").replaceAll("\r\n", "\n");
  let idx = -1;
  for (let k = 0; k < occurrence; k++) {
    idx = original.indexOf(find, idx + 1);
    assert.ok(idx >= 0, "mutant anchor missing: " + find);
  }
  const mutated = original.slice(0, idx) + edit + original.slice(idx + find.length);
  assert.notEqual(mutated, original);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rd3981-mut-"));
  try {
    const fp = path.join(dir, "case.fungi");
    fs.writeFileSync(fp, mutated, "utf8");
    execFileSync(process.execPath, [GALERINA_CLI, "build", fp], { cwd: dir, timeout: 120000, stdio: "pipe", windowsHide: true });
    const bytes = fs.readFileSync(path.join(dir, "build", "case.wasm"));
    assert.equal(WebAssembly.Module.imports(new WebAssembly.Module(bytes)).length, 0);
    return bytes;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const LIVE_WASM_MUTANTS = [
  ["rd3978-fencing-le-to-lt", "unified_allocation_ownership", "unified-allocation-ownership.fungi", "fencingToken <= highWaterToken { return -1 }", "fencingToken < highWaterToken { return -1 }", 1],
  ["rd3980-refunded-fresh-allows", "unified_allocation_ownership", "unified-allocation-ownership.fungi", "if alreadyRefundedFlag != 0 { return -1 }", "if alreadyRefundedFlag != 0 { return 1 }", 2],
  ["rd3980-noop-apply-allows", "unified_allocation_ownership", "unified-allocation-ownership.fungi", "    2 => return -1", "    2 => return 1", 1],
  ["rd3986-release-non-zeroized-allows", "secret_zeroization", "secret-zeroization.fungi", "  if slotState != 3 { return -1 }", "  if slotState != 3 { return 1 }", 1],
  ["rd3986-tainted-not-terminal", "secret_zeroization", "secret-zeroization.fungi", "    4 => return -1", "    4 => return 1", 1],
  ["rd3986-residual-allows", "secret_zeroization", "secret-zeroization.fungi", "if nonZeroResidualCount > 0 { return -1 }", "if nonZeroResidualCount > 0 { return 1 }", 1],
  ["rd3977-missing-vote-commits", "two_phase_commit", "two-phase-commit.fungi", "if yesCount != participantCount { return 0 }", "if yesCount != participantCount { return 1 }", 1],
  ["rd3977-conflict-allows", "two_phase_commit", "two-phase-commit.fungi", "if appliedDecision != incomingDecision { return -1 }", "if appliedDecision != incomingDecision { return 1 }", 1],
  ["rd3979-seq-gap-allows", "owner_journal", "owner-journal.fungi", "if seq != expectedSeq { return -1 }", "if seq != expectedSeq { return 1 }", 1],
  ["rd3976-torn-tail-allows", "owner_journal", "owner-journal.fungi", "    4 => return -1", "    4 => return 1", 1],
];

test("11. Paired mutation proof: live .fungi WASM mutants of Slices 1-4 are killed 100% with shrunk counterexamples", () => {
  let killed = 0;
  for (const [id, artifact, file, find, edit, occ] of LIVE_WASM_MUTANTS) {
    const bytes = compileMutantWasm(file, find, edit, occ);
    const slices = Object.assign({}, loadAllSlices());
    slices[artifact] = loadSliceExports(artifact, bytes);
    const suite = runCrossSliceSuite({ seed: SUITE_SEED, cases: SUITE_CASES, slices });
    assert.equal(suite.suiteVerdictK3, -1, id + " survived the property runner");
    const failing = suite.receipts.filter((r) => r.verdictK3 === -1);
    assert.ok(failing.length >= 1, id);
    for (const f of failing) {
      assert.ok(f.shrunkCounterexample !== null, id + " missing shrunk counterexample");
      assert.ok(tupleComplexity(f.shrunkCounterexample) <= tupleComplexity(f.counterexample), id);
    }
    const gate = propertyPolicy.propertyMutationGateK3(suite.suiteVerdictK3, 1, 10000, 10000, 0);
    assert.equal(gate, -1, id);
    killed = killed + 1;
  }
  assert.equal(killed, LIVE_WASM_MUTANTS.length);
  console.log("live WASM mutants killed " + killed + "/" + LIVE_WASM_MUTANTS.length);
});

// Host bypass mutants: wrap a pinned slice export so the host adapter "bypasses" the gate.
const HOST_BYPASS_MUTANTS = [
  ["rd3978-host-bypass-equal-token", "unified_allocation_ownership", "uaoFencingTokenK3", (orig) => function (a0, a1, a2, a3, a4, a5, a6) { return (a2 === 1 && a3 === 1 && a0 === a1 && a0 >= 1 ? 1 : orig(a0, a1, a2, a3, a4, a5, a6)); }],
  ["rd3978-host-bypass-stale-token", "unified_allocation_ownership", "uaoFencingTokenK3", (orig) => function (a0, a1, a2, a3, a4, a5, a6) { return (orig(a0, a1, a2, a3, a4, a5, a6) === -1 && a4 === a5 ? 1 : orig(a0, a1, a2, a3, a4, a5, a6)); }],
  ["rd3980-host-bypass-double-refund", "unified_allocation_ownership", "uaoIdempotencyApplyK3", (orig) => function (a0) { return (a0 === 2 ? 1 : orig(a0)); }],
  ["rd3980-host-bypass-refunded-action", "unified_allocation_ownership", "uaoIdempotencyAction", (orig) => function (a0, a1, a2, a3, a4, a5, a6, a7, a8) { return (a6 !== 0 && a2 === 0 ? 1 : orig(a0, a1, a2, a3, a4, a5, a6, a7, a8)); }],
  ["rd3986-host-bypass-release", "secret_zeroization", "szReleaseReuseGateK3", (orig) => function (a0, a1, a2, a3) { return 1; }],
  ["rd3986-host-bypass-tainted-transition", "secret_zeroization", "szStateTransitionK3", (orig) => function (from, to) { return (from === 4 ? 1 : orig(from, to)); }],
  ["rd3977-host-bypass-quorum", "two_phase_commit", "tpcPrepareQuorumGateK3", (orig) => function (a0, a1, a2, a3, a4, a5, a6, a7, a8, a9) { return (orig(a0, a1, a2, a3, a4, a5, a6, a7, a8, a9) === 0 ? 1 : orig(a0, a1, a2, a3, a4, a5, a6)); }],
  ["rd3977-host-bypass-in-doubt", "two_phase_commit", "tpcInDoubtRefusalK3", (orig) => function (a0, a1, a2, a3, a4, a5, a6, a7) { return (a1 <= 2 ? 1 : orig(a0, a1, a2, a3, a4, a5, a6, a7)); }],
  ["rd3977-host-bypass-conflict", "two_phase_commit", "tpcConflictDecisionK3", (orig) => function (a0, a1, a2, a3) { return 1; }],
  ["rd3976-host-bypass-journal-combine", "owner_journal", "journalSetCombineK3", (orig) => function (a, b) { return (a === -1 || b === -1 ? 0 : orig(a, b)); }],
];

test("12. Paired mutation proof: host bypass mutants are killed 100% with shrunk counterexamples", () => {
  let killed = 0;
  for (const [id, artifact, exportName, wrap] of HOST_BYPASS_MUTANTS) {
    const slices = Object.assign({}, loadAllSlices());
    const target = Object.assign({}, slices[artifact]);
    target[exportName] = wrap(slices[artifact][exportName]);
    slices[artifact] = target;
    const suite = runCrossSliceSuite({ seed: SUITE_SEED, cases: SUITE_CASES, slices });
    assert.equal(suite.suiteVerdictK3, -1, id + " survived the property runner");
    const failing = suite.receipts.filter((r) => r.verdictK3 === -1);
    assert.ok(failing.length >= 1 && failing[0].shrunkCounterexample !== null, id);
    killed = killed + 1;
  }
  assert.equal(killed, HOST_BYPASS_MUTANTS.length);
  console.log("host bypass mutants killed " + killed + "/" + HOST_BYPASS_MUTANTS.length);
});

const PROPERTY_POLICY_MUTANTS = Object.freeze([
  Object.freeze({ id: "pt-m1-falsified-withheld", faultClass: FAULT_CLASS.DENY_OVER_UNKNOWN_DOMINANCE, kind: MUTANT_KIND.BEHAVIORAL, find: "  if falsifiedCount > 0 { return -1 }", edit: "  if falsifiedCount > 0 { return 0 }", flow: "ptPropertyVerdictK3", args: Object.freeze([1, 100, 100, 99, 1, 0]), expected: -1, predictedFault: 0 }),
  Object.freeze({ id: "pt-m2-unknown-passes", faultClass: FAULT_CLASS.GUARD_DROP_OR_WIDEN, kind: MUTANT_KIND.BEHAVIORAL, find: "  if unknownCount > 0 { return 0 }", edit: "  if unknownCount > 0 { return 1 }", flow: "ptPropertyVerdictK3", args: Object.freeze([1, 100, 100, 99, 0, 1]), expected: 0, predictedFault: 1 }),
  Object.freeze({ id: "pt-m3-shrink-nonreproducing-accepted", faultClass: FAULT_CLASS.GUARD_DROP_OR_WIDEN, kind: MUTANT_KIND.BEHAVIORAL, find: "  if candidateVerdictK3 != -1 { return -1 }", edit: "  if candidateVerdictK3 != -1 { return 1 }", flow: "ptShrinkAcceptK3", args: Object.freeze([10, 9, 1, 1]), expected: -1, predictedFault: 1 }),
  Object.freeze({ id: "pt-m4-shrink-nondecreasing-accepted", faultClass: FAULT_CLASS.BOUNDARY_OFF_BY_ONE, kind: MUTANT_KIND.BEHAVIORAL, find: "  if candidateComplexity >= originalComplexity { return -1 }", edit: "  if candidateComplexity > originalComplexity { return -1 }", flow: "ptShrinkAcceptK3", args: Object.freeze([10, 10, -1, 1]), expected: -1, predictedFault: 1 }),
  Object.freeze({ id: "pt-m5-critical-survivor-admitted", faultClass: FAULT_CLASS.GUARD_DROP_OR_WIDEN, kind: MUTANT_KIND.BEHAVIORAL, find: "  if survivingCritical > 0 { return -1 }", edit: "  if survivingCritical > 0 { return 1 }", flow: "ptPropertyMutationGateK3", args: Object.freeze([1, 1, 10000, 10000, 1]), expected: -1, predictedFault: 1 }),
  Object.freeze({ id: "pt-m6-property-deny-withheld", faultClass: FAULT_CLASS.DENY_OVER_UNKNOWN_DOMINANCE, kind: MUTANT_KIND.BEHAVIORAL, find: "  if propertyVerdictK3 == -1 { return -1 }", edit: "  if propertyVerdictK3 == -1 { return 0 }", flow: "ptPropertyMutationGateK3", args: Object.freeze([-1, 1, 10000, 10000, 0]), expected: -1, predictedFault: 0 }),
  Object.freeze({ id: "pt-m7-fold-deny-lost", faultClass: FAULT_CLASS.DENY_OVER_UNKNOWN_DOMINANCE, kind: MUTANT_KIND.BEHAVIORAL, find: "  if caseK3 == -1 { return -1 }", edit: "  if caseK3 == -1 { return 0 }", flow: "ptFoldCaseK3", args: Object.freeze([1, -1]), expected: -1, predictedFault: 0 }),
  Object.freeze({ id: "pt-m8-budget-shortfall-allowed", faultClass: FAULT_CLASS.CANCEL_WORKER_WITHHOLDING, kind: MUTANT_KIND.BEHAVIORAL, find: "  if casesRequested < minCases { return 0 }", edit: "  if casesRequested < minCases { return 1 }", flow: "ptRunBudgetK3", args: Object.freeze([1, 99, 100, 1000]), expected: 0, predictedFault: 1 }),
  Object.freeze({ id: "pt-m9-replay-mismatch-withheld", faultClass: FAULT_CLASS.DENY_OVER_UNKNOWN_DOMINANCE, kind: MUTANT_KIND.BEHAVIORAL, find: "  if traceDigestMatch == -1 { return -1 }", edit: "  if traceDigestMatch == -1 { return 0 }", flow: "ptSeedReplayK3", args: Object.freeze([1, 1, -1]), expected: -1, predictedFault: 0 }),
  Object.freeze({ id: "pt-m10-k3-domain-widened", faultClass: FAULT_CLASS.OUT_OF_DOMAIN_AND_WIRE_MINUS_128, kind: MUTANT_KIND.BEHAVIORAL, find: "pure flow ptIsK3Code(v: Int) -> Int\ncontract {\n  intent { \"Return 1 iff v is a valid internal K3 code (-1, 0, or +1); 0 otherwise.\" }\n  effects {}\n}\n{\n  if v < -1 { return 0 }", edit: "pure flow ptIsK3Code(v: Int) -> Int\ncontract {\n  intent { \"Return 1 iff v is a valid internal K3 code (-1, 0, or +1); 0 otherwise.\" }\n  effects {}\n}\n{\n  if v < -129 { return 0 }", flow: "ptIsK3Code", args: Object.freeze([-128]), expected: 0, predictedFault: 1 }),
]);

test("13. Self-mutation of src/property-testing.fungi via the mutation-testing runner kills all planted faults", () => {
  const pre = mutSha256Hex(fs.readFileSync(PROPERTY_SRC));
  const report = runMutationSuite({ sourcePath: PROPERTY_SRC, claims: PROPERTY_POLICY_MUTANTS });
  const post = mutSha256Hex(fs.readFileSync(PROPERTY_SRC));
  assert.equal(pre, post);
  for (const r of report.behavioral.results) {
    assert.equal(r.stateName, "KILLED", r.id + " -> " + r.stateName + " baseline=" + r.baselineValue + " mutant=" + r.mutantValue);
  }
  assert.equal(report.restoreReceipt.integrityK3, 1);
  assert.equal(report.behavioral.total, PROPERTY_POLICY_MUTANTS.length);
  assert.equal(report.behavioral.killed, PROPERTY_POLICY_MUTANTS.length);
  assert.equal(report.admissionK3, 1);
  assert.equal(report.killScoreBps, 10000);
  const gate = propertyPolicy.propertyMutationGateK3(1, report.admissionK3, report.killScoreBps, 10000, report.behavioral.survived);
  assert.equal(gate, 1);
  console.log("property_testing.fungi self-mutants killed " + report.behavioral.killed + "/" + report.behavioral.total);
});
