import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  FAULT_CLASS,
  MANIFEST_SNAPSHOT,
  MEMORY_ENVELOPE_CATALOGUE,
  MUTANT_KIND,
  MUTATION_POLICY_SELF_CATALOGUE,
  evaluateCatalogueCoverageK3,
  observations,
  policy,
  runMutationSuite,
  sha256Hex,
  validateCatalogue,
} from "../host/index.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PKG_ROOT = path.resolve(HERE, "..");
const REPO_ROOT = path.resolve(PKG_ROOT, "../../../..");
const MEMORY_ENVELOPE_SRC = path.join(REPO_ROOT, "packages/fungi/core/memory-envelope/src/memory_envelope.fungi");
const MUTATION_POLICY_SRC = path.join(PKG_ROOT, "src/mutation_policy.fungi");

test("1. Zero-import WASM manifest pins and exports are verified", () => {
  for (const name of ["observations", "mutation_policy"]) {
    const entry = MANIFEST_SNAPSHOT.modules[name];
    assert.ok(entry, "manifest entry must exist for " + name);
    assert.equal(entry.importCount, 0, name + " must have 0 WASM imports");
    const wasmBytes = fs.readFileSync(path.join(PKG_ROOT, entry.wasm));
    assert.equal(sha256Hex(wasmBytes), entry.wasmSha256);
    const mod = new WebAssembly.Module(wasmBytes);
    assert.equal(WebAssembly.Module.imports(mod).length, 0);
  }
});

test("2. Policy fault-class, mutant-kind, and catalogue-coverage gates fail closed", () => {
  for (let id = 1; id <= 6; id++) {
    assert.equal(policy.faultClassValidK3(id), 1);
  }
  for (const bad of [-128, -1, 0, 7, 99]) {
    assert.equal(policy.faultClassValidK3(bad), -1);
  }
  assert.equal(policy.mutantKindValidK3(MUTANT_KIND.BEHAVIORAL), 1);
  assert.equal(policy.mutantKindValidK3(MUTANT_KIND.EQUIVALENT), 1);
  assert.equal(policy.mutantKindValidK3(0), -1);
  assert.equal(policy.mutantKindValidK3(3), -1);

  assert.equal(policy.catalogueCoverageK3(1, 1, 1, 1, 1, 1), 1);
  assert.equal(policy.catalogueCoverageK3(1, 1, 1, 1, 1, 0), 0);
  assert.equal(policy.catalogueCoverageK3(1, 2, 1, 1, 1, 1), -1);
  assert.equal(evaluateCatalogueCoverageK3(MEMORY_ENVELOPE_CATALOGUE), 1);
  assert.equal(validateCatalogue(MEMORY_ENVELOPE_CATALOGUE), true);
  assert.equal(validateCatalogue(MUTATION_POLICY_SELF_CATALOGUE), true);
});

test("3. Policy fail-closed classification rejects timeout, compile error, trap, drift, and pin-only as kills", () => {
  // Behavioral killed
  assert.equal(policy.classifyMutantStateCode(1, 0, 0, 1, 1, 1, 1, 0, 1), 1);
  assert.equal(policy.classifyMutantOutcomeK3(1, 0, 0, 1, 1, 1, 1, 0, 1), 1);

  // Behavioral survived (never auto-classified as equivalent)
  assert.equal(policy.classifyMutantStateCode(1, 0, 0, 1, 1, 0, 0, 0, 1), 2);
  assert.equal(policy.classifyMutantOutcomeK3(1, 0, 0, 1, 1, 0, 0, 0, 1), -1);

  // Compile error -> UNRESOLVED (0), NEVER killed (+1)
  assert.equal(policy.classifyMutantStateCode(0, 0, 0, 1, 1, 1, 1, 0, 1), 3);
  assert.equal(policy.classifyMutantOutcomeK3(0, 0, 0, 1, 1, 1, 1, 0, 1), 0);

  // Timeout -> UNRESOLVED (0), NEVER killed (+1) (strictly tighter than Stryker)
  assert.equal(policy.classifyMutantStateCode(1, 1, 0, 1, 1, 1, 1, 0, 1), 4);
  assert.equal(policy.classifyMutantOutcomeK3(1, 1, 0, 1, 1, 1, 1, 0, 1), 0);

  // Runtime trap -> UNRESOLVED (0)
  assert.equal(policy.classifyMutantStateCode(1, 0, 1, 1, 1, 1, 1, 0, 1), 5);
  assert.equal(policy.classifyMutantOutcomeK3(1, 0, 1, 1, 1, 1, 1, 0, 1), 0);

  // Signature drift -> UNRESOLVED (0)
  assert.equal(policy.classifyMutantStateCode(1, 0, 0, 0, 1, 1, 1, 0, 1), 6);
  assert.equal(policy.classifyMutantOutcomeK3(1, 0, 0, 0, 1, 1, 1, 0, 1), 0);

  // Baseline mismatch -> UNRESOLVED (0)
  assert.equal(policy.classifyMutantStateCode(1, 0, 0, 1, 0, 1, 1, 0, 1), 7);
  assert.equal(policy.classifyMutantOutcomeK3(1, 0, 0, 1, 0, 1, 1, 0, 1), 0);

  // Unexpected diff -> UNRESOLVED (0)
  assert.equal(policy.classifyMutantStateCode(1, 0, 0, 1, 1, 1, 0, 0, 1), 8);
  assert.equal(policy.classifyMutantOutcomeK3(1, 0, 0, 1, 1, 1, 0, 0, 1), 0);

  // Pin-only failure (no behavioral diff) -> SURVIVED_PIN_ONLY_REJECTED (-1)
  assert.equal(policy.classifyMutantStateCode(1, 0, 0, 1, 1, 0, 0, 1, 1), 9);
  assert.equal(policy.classifyMutantOutcomeK3(1, 0, 0, 1, 1, 0, 0, 1, 1), -1);

  // Equivalent confirmed separately (+1 in equivalent bucket) vs disproved (-1)
  assert.equal(policy.classifyMutantStateCode(1, 0, 0, 1, 1, 0, 0, 0, 2), 10);
  assert.equal(policy.classifyMutantOutcomeK3(1, 0, 0, 1, 1, 0, 0, 0, 2), 1);
  assert.equal(policy.classifyMutantStateCode(1, 0, 0, 1, 1, 1, 0, 0, 2), 11);
  assert.equal(policy.classifyMutantOutcomeK3(1, 0, 0, 1, 1, 1, 0, 0, 2), -1);

  // Out-of-domain / wire -128 -> UNRESOLVED (0)
  assert.equal(policy.classifyMutantStateCode(-128, 0, 0, 1, 1, 1, 1, 0, 1), 0);
  assert.equal(policy.classifyMutantOutcomeK3(-128, 0, 0, 1, 1, 1, 1, 0, 1), 0);
});

test("4. Suite admission, kill-score bps, zero-import gate, and source-restore integrity gates", () => {
  assert.equal(policy.wasmZeroImportGateK3(1, 0, 1, 1, 1), 1);
  assert.equal(policy.wasmZeroImportGateK3(1, 1, 1, 1, 1), -1);
  assert.equal(policy.wasmZeroImportGateK3(0, 0, 1, 1, 1), 0);

  assert.equal(policy.sourceRestoreIntegrityK3(1, 1, 1, 1), 1);
  assert.equal(policy.sourceRestoreIntegrityK3(1, 1, 0, 1), -1);
  assert.equal(policy.sourceRestoreIntegrityK3(1, 0, 1, 1), -1);
  assert.equal(policy.sourceRestoreIntegrityK3(1, 1, 1, 0), 0);

  // Suite admission: 100% behavioral killed, 0 survived, 0 unresolved, equivalent reported separately
  assert.equal(policy.suiteAdmissionK3(6, 6, 0, 0, 2, 0, 1), 1);
  // Any survived -> -1
  assert.equal(policy.suiteAdmissionK3(6, 5, 1, 0, 0, 0, 1), -1);
  // Any disproved equivalent -> -1
  assert.equal(policy.suiteAdmissionK3(6, 6, 0, 0, 0, 1, 1), -1);
  // Any unresolved -> 0 (fail closed)
  assert.equal(policy.suiteAdmissionK3(6, 5, 0, 1, 0, 0, 1), 0);
  // Empty behavioral suite -> 0 (cannot pass on equivalent mutants alone)
  assert.equal(policy.suiteAdmissionK3(0, 0, 0, 0, 3, 0, 1), 0);
  // Restore integrity violated -> -1
  assert.equal(policy.suiteAdmissionK3(6, 6, 0, 0, 0, 0, -1), -1);

  // Behavioral kill score bps keeps unresolved in denominator
  assert.equal(policy.behavioralKillScoreBps(6, 0, 0), 10000);
  assert.equal(policy.behavioralKillScoreBps(3, 1, 2), 5000);
  assert.equal(policy.behavioralKillScoreBps(0, 0, 0), -1);

  // Observations module parity
  assert.equal(observations.mutationEvidence(-1, 1, -1, 1), 1);
  assert.equal(observations.mutationExit(1), 1);
  assert.equal(observations.mutationEvidence(-1, -1, -1, 1), -1);
  assert.equal(observations.mutationExit(-1), -1);
});

test("5. Live 6-class mutation run on real packages/fungi/core/memory-envelope/src/memory_envelope.fungi", () => {
  const preSha = sha256Hex(fs.readFileSync(MEMORY_ENVELOPE_SRC));
  const report = runMutationSuite({
    sourcePath: MEMORY_ENVELOPE_SRC,
    claims: MEMORY_ENVELOPE_CATALOGUE,
  });
  const postSha = sha256Hex(fs.readFileSync(MEMORY_ENVELOPE_SRC));

  assert.equal(preSha, postSha, "memory_envelope.fungi must remain byte-identical");
  assert.equal(report.restoreReceipt.integrityK3, 1);
  assert.equal(report.restoreReceipt.preSha256, preSha);
  assert.equal(report.restoreReceipt.postSha256, postSha);
  assert.equal(report.restoreReceipt.tempDirCleaned, true);
  assert.equal(report.catalogueCoverageK3, 1);
  assert.equal(report.admissionK3, 1);
  assert.equal(report.killScoreBps, 10000);
  assert.equal(report.behavioral.total, 6);
  assert.equal(report.behavioral.killed, 6);
  assert.equal(report.behavioral.survived, 0);
  assert.equal(report.behavioral.unresolved, 0);
  assert.equal(report.equivalent.total, 0);
  for (const row of report.behavioral.results) {
    assert.equal(row.stateName, "KILLED", row.id + " must be killed");
    assert.equal(row.verdictK3, 1);
    assert.equal(row.observationEvidence, 1);
    assert.equal(row.observationExit, 1);
  }
});

test("6. Live user .fungi app mutation run: behavioral kills, surviving mutant, compile error, pin-only rejection, and separate equivalent reporting", () => {
  const appDir = fs.mkdtempSync(path.join(os.tmpdir(), "fungi-user-app-mut-"));
  const appPath = path.join(appDir, "order_gate.fungi");
  const appSrc = [
    "@version 1",
    "pure flow admitOrder(qty: Int, limit: Int) -> Int",
    'contract { intent { "Admit order only when qty >= 1 and qty <= limit." } effects {} }',
    "{",
    "  if qty < 1 { return -1 }",
    "  if qty > limit { return -1 }",
    "  let ok: Int = 1",
    "  return ok",
    "}",
    "",
  ].join("\n");
  fs.writeFileSync(appPath, appSrc, "utf8");

  try {
    // (a) Clean passing run with 1 behavioral kill + 1 separately reported equivalent mutant
    const passReport = runMutationSuite({
      sourcePath: appPath,
      claims: [
        {
          id: "app-boundary-limit",
          faultClass: FAULT_CLASS.BOUNDARY_OFF_BY_ONE,
          kind: MUTANT_KIND.BEHAVIORAL,
          find: "if qty > limit { return -1 }",
          edit: "if qty >= limit { return -1 }",
          flow: "admitOrder",
          args: [10, 10],
          expected: 1,
          predictedFault: -1,
        },
        {
          id: "app-equiv-local-rename",
          faultClass: FAULT_CLASS.GUARD_DROP_OR_WIDEN,
          kind: MUTANT_KIND.EQUIVALENT,
          find: "let ok: Int = 1\n  return ok",
          edit: "let admitted: Int = 1\n  return admitted",
          flow: "admitOrder",
          args: [5, 10],
          expected: 1,
        },
      ],
    });
    assert.equal(passReport.admissionK3, 1);
    assert.equal(passReport.killScoreBps, 10000);
    assert.equal(passReport.behavioral.total, 1);
    assert.equal(passReport.behavioral.killed, 1);
    assert.equal(passReport.equivalent.total, 1);
    assert.equal(passReport.equivalent.confirmed, 1);
    assert.equal(passReport.equivalent.results[0].stateName, "EQUIVALENT_CONFIRMED_SEPARATE");
    assert.equal(passReport.restoreReceipt.integrityK3, 1);

    // (b) Compile error -> UNRESOLVED (0), NEVER killed
    const compileErrReport = runMutationSuite({
      sourcePath: appPath,
      claims: [
        {
          id: "app-broken-syntax",
          faultClass: FAULT_CLASS.GUARD_DROP_OR_WIDEN,
          kind: MUTANT_KIND.BEHAVIORAL,
          find: "return ok",
          edit: "return )",
          flow: "admitOrder",
          args: [5, 10],
          expected: 1,
          predictedFault: -1,
        },
      ],
    });
    assert.equal(compileErrReport.admissionK3, 0);
    assert.equal(compileErrReport.behavioral.unresolved, 1);
    assert.equal(compileErrReport.behavioral.killed, 0);
    assert.equal(compileErrReport.behavioral.results[0].stateName, "UNRESOLVED_COMPILE_ERROR");

    // (c) Surviving mutant + pin-only failure -> DENY (-1)
    const surviveReport = runMutationSuite({
      sourcePath: appPath,
      claims: [
        {
          id: "app-surviving-witness",
          faultClass: FAULT_CLASS.BOUNDARY_OFF_BY_ONE,
          kind: MUTANT_KIND.BEHAVIORAL,
          find: "if qty > limit { return -1 }",
          edit: "if qty >= limit { return -1 }",
          flow: "admitOrder",
          args: [5, 10],
          expected: 1,
          predictedFault: -1,
        },
        {
          id: "app-pin-only-rejected",
          faultClass: FAULT_CLASS.GUARD_DROP_OR_WIDEN,
          kind: MUTANT_KIND.BEHAVIORAL,
          find: "let ok: Int = 1",
          edit: "let ok: Int = 1 + 0",
          flow: "admitOrder",
          args: [5, 10],
          expected: 1,
          predictedFault: -1,
          pinOnlyFailure: true,
        },
      ],
    });
    assert.equal(surviveReport.admissionK3, -1);
    assert.equal(surviveReport.behavioral.survived, 2);
    assert.equal(surviveReport.behavioral.results[0].stateName, "SURVIVED");
    assert.equal(surviveReport.behavioral.results[1].stateName, "SURVIVED_PIN_ONLY_REJECTED");

    // (d) Disproved equivalent mutant -> DENY (-1)
    const disprovedEquivReport = runMutationSuite({
      sourcePath: appPath,
      claims: [
        {
          id: "app-disproved-equiv",
          faultClass: FAULT_CLASS.GUARD_DROP_OR_WIDEN,
          kind: MUTANT_KIND.EQUIVALENT,
          find: "if qty < 1 { return -1 }",
          edit: "if qty < 1 { return 1 }",
          flow: "admitOrder",
          args: [0, 10],
          expected: -1,
        },
      ],
    });
    assert.equal(disprovedEquivReport.admissionK3, -1);
    assert.equal(disprovedEquivReport.equivalent.disproved, 1);
    assert.equal(disprovedEquivReport.equivalent.results[0].stateName, "EQUIVALENT_DISPROVED_BEHAVIORAL");

    assert.equal(fs.readFileSync(appPath, "utf8"), appSrc, "user app source must be untouched");
  } finally {
    fs.rmSync(appDir, { recursive: true, force: true });
  }
});

test("7. Self-mutation dogfooding (M1-M6) on src/mutation_policy.fungi kills all 6 planted faults", () => {
  const preSha = sha256Hex(fs.readFileSync(MUTATION_POLICY_SRC));
  const report = runMutationSuite({
    sourcePath: MUTATION_POLICY_SRC,
    claims: MUTATION_POLICY_SELF_CATALOGUE,
  });
  const postSha = sha256Hex(fs.readFileSync(MUTATION_POLICY_SRC));

  assert.equal(preSha, postSha);
  assert.equal(report.restoreReceipt.integrityK3, 1);
  assert.equal(report.admissionK3, 1);
  assert.equal(report.killScoreBps, 10000);
  assert.equal(report.behavioral.total, 6);
  assert.equal(report.behavioral.killed, 6);
  assert.equal(report.behavioral.survived, 0);
  assert.equal(report.behavioral.unresolved, 0);
});
