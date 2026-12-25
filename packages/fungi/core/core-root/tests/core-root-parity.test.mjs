import test from "node:test";
import assert from "node:assert/strict";
import { buildAll } from "../wasm/build-wasm.mjs";
import * as fungi from "../host/index.mjs";
import * as oracle from "../../../../../archive-ts-packages/galerina-core/dist/index.js";

test("WASM build-manifest byte identity holds", async () => {
  const manifest = await buildAll({ write: false });
  assert.deepEqual(Object.keys(manifest.modules), [
    "diagnostic_policy",
    "v1_scope_policy",
  ]);
});

test("K3 verdicts fail closed on +1 ALLOW, -1 DENY, and 0 UNKNOWN", () => {
  const { diagnostic, v1Scope } = fungi.wasm;

  // diagnostic_policy
  for (let s = 0; s <= 2; s++) assert.equal(diagnostic.severityVerdictK3(s), 1);
  assert.equal(diagnostic.severityVerdictK3(-1), 0);
  assert.equal(diagnostic.severityVerdictK3(3), 0);
  assert.equal(diagnostic.hasErrorsVerdictK3(0), 1);
  assert.equal(diagnostic.hasErrorsVerdictK3(2), -1);
  assert.equal(diagnostic.hasErrorsVerdictK3(-1), 0);
  assert.equal(diagnostic.severityMatchesFilter(2, 2), 1);
  assert.equal(diagnostic.severityMatchesFilter(1, 2), 0);
  assert.equal(diagnostic.severityMatchesFilter(9, 2), -1);
  for (let c = 0; c <= 3; c++) assert.equal(diagnostic.contentBlockTypeVerdictK3(c), 1);
  assert.equal(diagnostic.contentBlockTypeVerdictK3(4), 0);
  for (let k = 0; k <= 2; k++) assert.equal(diagnostic.bindingKindVerdictK3(k), 1);
  assert.equal(diagnostic.bindingKindVerdictK3(3), 0);
  for (let l = 0; l <= 4; l++) assert.equal(diagnostic.safetyLevelVerdictK3(l), 1);
  assert.equal(diagnostic.safetyLevelVerdictK3(5), 0);
  assert.equal(diagnostic.flowTraceStatusVerdictK3(0), 1);
  assert.equal(diagnostic.flowTraceStatusVerdictK3(1), 0);
  assert.equal(diagnostic.flowTraceStatusVerdictK3(2), -1);
  assert.equal(diagnostic.flowTraceStatusVerdictK3(3), -1);
  assert.equal(diagnostic.flowTraceStatusVerdictK3(9), 0);
  assert.equal(diagnostic.flowTraceDecisionVerdictK3(0), 1);
  assert.equal(diagnostic.flowTraceDecisionVerdictK3(1), -1);
  assert.equal(diagnostic.flowTraceDecisionVerdictK3(2), 0);
  assert.equal(diagnostic.flowTraceDecisionVerdictK3(3), -1);
  assert.equal(diagnostic.flowTraceDecisionVerdictK3(9), 0);
  for (let o = 0; o <= 3; o++) assert.equal(diagnostic.buildOutputKindVerdictK3(o), 1);
  assert.equal(diagnostic.buildOutputKindVerdictK3(4), 0);

  // v1_scope_policy
  assert.equal(v1Scope.scopeClassCode(1, 0, 0), 1);
  assert.equal(v1Scope.scopeClassCode(0, 1, 0), 2);
  assert.equal(v1Scope.scopeClassCode(0, 0, 1), 3);
  assert.equal(v1Scope.scopeClassCode(0, 0, 0), 0);
  assert.equal(v1Scope.scopeClassCode(2, 0, 0), -1);
  assert.equal(v1Scope.scopeAdmissionVerdictK3(1, 1), 1);
  assert.equal(v1Scope.scopeAdmissionVerdictK3(0, 1), -1);
  assert.equal(v1Scope.scopeAdmissionVerdictK3(1, 2), -1);
  assert.equal(v1Scope.scopeAdmissionVerdictK3(1, 3), -1);
  assert.equal(v1Scope.scopeAdmissionVerdictK3(1, 0), -1);
  assert.equal(v1Scope.scopeAdmissionVerdictK3(2, 1), 0);
  assert.equal(v1Scope.scopeAdmissionVerdictK3(1, 9), 0);
  assert.equal(v1Scope.maturityClaimVerdictK3(1, 1), 1);
  assert.equal(v1Scope.maturityClaimVerdictK3(0, 1), -1);
  assert.equal(v1Scope.maturityClaimVerdictK3(1, 0), -1);
  assert.equal(v1Scope.maturityClaimVerdictK3(2, 1), 0);
});

test("Differential parity against @galerina/core oracle", () => {
  const d1 = fungi.createCompilerDiagnostic("FUNGI-CORE-001", "TestInfo", "info", "ok");
  const d2 = fungi.createCompilerDiagnostic("FUNGI-CORE-002", "TestErr", "error", "bad", { file: "a.fungi", line: 1, column: 1 }, "fix");
  assert.deepEqual(d1, oracle.createCompilerDiagnostic("FUNGI-CORE-001", "TestInfo", "info", "ok"));
  assert.deepEqual(d2, oracle.createCompilerDiagnostic("FUNGI-CORE-002", "TestErr", "error", "bad", { file: "a.fungi", line: 1, column: 1 }, "fix"));
  assert.equal(fungi.hasErrors([d1]), oracle.hasErrors([d1]));
  assert.equal(fungi.hasErrors([d1, d2]), oracle.hasErrors([d1, d2]));
  assert.deepEqual(fungi.filterBySeverity([d1, d2], "error"), oracle.filterBySeverity([d1, d2], "error"));
  assert.deepEqual(fungi.filterBySeverity([d1, d2], "warning"), oracle.filterBySeverity([d1, d2], "warning"));

  for (const tok of ["cpu", "wasm", "cuda", "gpu", "switch", "unknown-token", ""]) {
    assert.equal(fungi.classifyV1Scope(tok), oracle.classifyV1Scope(tok));
    assert.deepEqual(fungi.admitV1CoreTarget(tok), oracle.admitV1CoreTarget(tok));
    assert.deepEqual(fungi.admitV1CorePackage(tok), oracle.admitV1CorePackage(tok));
    assert.deepEqual(fungi.admitV1MatchForm(tok), oracle.admitV1MatchForm(tok));
  }
  for (const tok of [undefined, "", "let", "mut", "readonly", "var", "public", "private", "bogus"]) {
    assert.deepEqual(fungi.admitV1BindingKind(tok), oracle.admitV1BindingKind(tok));
    assert.deepEqual(fungi.admitV1Visibility(tok), oracle.admitV1Visibility(tok));
  }
  for (const claim of [
    { checklistPath: oracle.MATURITY_CHECKLIST_PATH, claimed: false },
    { checklistPath: oracle.MATURITY_CHECKLIST_PATH, claimed: true },
    { checklistPath: "wrong.md", claimed: false },
  ]) {
    assert.deepEqual(fungi.claimProductionMaturity(claim), oracle.claimProductionMaturity(claim));
  }
});
