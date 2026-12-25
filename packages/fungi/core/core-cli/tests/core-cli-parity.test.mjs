import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { buildAll } from "../wasm/build-wasm.mjs";
import * as fungi from "../host/index.mjs";

// Direct imports of legacy pure modules (bypassing graph-command.js which requires uninstalled @galerina/devtools-graph-project)
import * as legacySecurity from "../../../../../archive-ts-packages/galerina-core-cli/dist/security.js";
import * as legacyOutput from "../../../../../archive-ts-packages/galerina-core-cli/dist/output.js";
import * as legacyBuild from "../../../../../archive-ts-packages/galerina-core-cli/dist/build/build-contracts.js";
import * as legacyPlan from "../../../../../archive-ts-packages/galerina-core-cli/dist/plan/plan-contracts.js";
import * as legacyDeployPolicy from "../../../../../archive-ts-packages/galerina-core-cli/dist/deploy/deploy-policy.js";
import * as legacyDeployRuntime from "../../../../../archive-ts-packages/galerina-core-cli/dist/deploy/deploy-runtime.js";
import * as legacyDeployVal from "../../../../../archive-ts-packages/galerina-core-cli/dist/deploy/deploy-validator.js";
import * as legacyPromote from "../../../../../archive-ts-packages/galerina-core-cli/dist/promote/promote-contracts.js";
import * as legacyPromoteCmd from "../../../../../archive-ts-packages/galerina-core-cli/dist/promote/promote-command.js";
import * as legacyExplainDenial from "../../../../../archive-ts-packages/galerina-core-cli/dist/explain/explain-denial.js";
import * as legacyExplainRuntime from "../../../../../archive-ts-packages/galerina-core-cli/dist/explain/explain-runtime.js";
import * as legacyExplainTrace from "../../../../../archive-ts-packages/galerina-core-cli/dist/explain/explain-trace.js";
import * as legacyExplainTree from "../../../../../archive-ts-packages/galerina-core-cli/dist/explain/explain-tree.js";
import * as legacyVerifyDeploy from "../../../../../archive-ts-packages/galerina-core-cli/dist/verify/verify-deploy.js";
import * as legacyVerifyIntegrity from "../../../../../archive-ts-packages/galerina-core-cli/dist/verify/verify-integrity.js";
import * as legacyVerifyManifest from "../../../../../archive-ts-packages/galerina-core-cli/dist/verify/verify-manifest.js";
import * as legacyVerifyRuntime from "../../../../../archive-ts-packages/galerina-core-cli/dist/verify/verify-runtime.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WASM_DIR = path.resolve(HERE, "..", "wasm");

test("core-cli WASM manifest matches compiled .fungi sources byte-for-byte", async () => {
  const manifest = await buildAll({ write: false });
  assert.equal(manifest.schema, "galerina.core-cli.wasm-manifest.v1");
  assert.deepEqual(Object.keys(manifest.modules).sort(), [
    "cli_build_plan_policy",
    "cli_deploy_promote_policy",
    "cli_explain_policy",
    "cli_routing_policy",
    "cli_verify_policy",
  ]);
  const flows = Object.values(manifest.modules).reduce((n, list) => n + list.length, 0);
  assert.equal(flows, 48);
  for (const name of Object.keys(manifest.modules)) {
    const mod = new WebAssembly.Module(fs.readFileSync(path.join(WASM_DIR, name + ".wasm")));
    assert.equal(WebAssembly.Module.imports(mod).length, 0, name + " must have 0 imports");
  }
});

test("core-cli WASM K3 fail-closed verdicts across all 5 modules", () => {
  const {
    routingPolicy: r,
    buildPlanPolicy: bp,
    deployPromotePolicy: dp,
    explainPolicy: ex,
    verifyPolicy: v,
  } = fungi.wasmModules;

  for (const mod of [r, bp, dp, ex, v]) {
    assert.equal(mod.isBinaryFlag(0), 1);
    assert.equal(mod.isBinaryFlag(1), 1);
    for (const bad of [-1, 2, 7, 2147483647, -2147483648]) {
      assert.equal(mod.isBinaryFlag(bad), 0);
    }
  }

  // routingPolicy
  assert.equal(r.cliEnvironmentCode(1, 0, 0, 0), 1);
  assert.equal(r.cliEnvironmentCode(0, 1, 0, 0), 2);
  assert.equal(r.cliEnvironmentCode(0, 0, 1, 0), 3);
  assert.equal(r.cliEnvironmentCode(0, 0, 0, 1), 4);
  assert.equal(r.cliEnvironmentCode(0, 0, 0, 0), -1);
  assert.equal(r.cliEnvironmentCode(1, 1, 0, 0), 0);
  assert.equal(r.cliEnvironmentCode(2, 0, 0, 0), 0);
  assert.equal(r.cliEnvironmentVerdictK3(0, 0, 0), 1);
  assert.equal(r.cliEnvironmentVerdictK3(1, 1, 1), 1);
  assert.equal(r.cliEnvironmentVerdictK3(1, 1, 0), -1);
  assert.equal(r.cliEnvironmentVerdictK3(1, 0, 0), -1);
  assert.equal(r.cliEnvironmentVerdictK3(2, 1, 1), -1);
  assert.equal(r.cliEnvironmentVerdictK3(-1, 1, 1), 0);
  assert.equal(r.cliEnvironmentErrorCode(0, 0, 0), 0);
  assert.equal(r.cliEnvironmentErrorCode(1, 1, 0), 1);
  assert.equal(r.cliEnvironmentErrorCode(1, 0, 0), 2);
  assert.equal(r.cliEnvironmentErrorCode(2, 1, 1), 3);
  assert.equal(r.cliEnvironmentErrorCode(-1, 0, 0), -1);
  assert.equal(r.cliCommandDispatchCode(1, 0, 0), 1);
  assert.equal(r.cliCommandDispatchCode(0, 1, 1), 2);
  assert.equal(r.cliCommandDispatchCode(0, 0, 1), 3);
  assert.equal(r.cliCommandDispatchCode(0, 1, 0), 4);
  assert.equal(r.cliCommandDispatchCode(2, 1, 1), 0);
  assert.equal(r.cliExitCodeFromOutcome(1, 0, 0, 0), 0);
  assert.equal(r.cliExitCodeFromOutcome(0, 1, 0, 0), 2);
  assert.equal(r.cliExitCodeFromOutcome(0, 0, 1, 0), 4);
  assert.equal(r.cliExitCodeFromOutcome(0, 0, 0, 1), 1);
  assert.equal(r.cliExitCodeFromOutcome(3, 0, 0, 0), -1);
  assert.equal(r.cliRedactionTripwireK3(0, 0), 1);
  assert.equal(r.cliRedactionTripwireK3(2, 0), 1);
  assert.equal(r.cliRedactionTripwireK3(2, 1), -1);
  assert.equal(r.cliRedactionTripwireK3(-1, 0), 0);
  assert.equal(r.cliRedactionTripwireK3(1, 2), 0);
  assert.equal(r.cliFailureStructureVerdictK3(1, 0), 1);
  assert.equal(r.cliFailureStructureVerdictK3(0, 0), -1);
  assert.equal(r.cliFailureStructureVerdictK3(1, 1), -1);
  assert.equal(r.cliFailureStructureVerdictK3(2, 0), 0);
  assert.equal(r.cliFlagParseVerdictK3(0, 0, 0), 1);
  assert.equal(r.cliFlagParseVerdictK3(1, 0, 0), -1);
  assert.equal(r.cliFlagParseVerdictK3(0, 1, 0), -1);
  assert.equal(r.cliFlagParseVerdictK3(0, 0, 1), -1);
  assert.equal(r.cliFlagParseVerdictK3(-1, 0, 0), 0);
  assert.equal(r.cliOutputFormatVerdictK3(1, 0), 1);
  assert.equal(r.cliOutputFormatVerdictK3(1, 1), -1);
  assert.equal(r.cliOutputFormatVerdictK3(0, 0), -1);
  assert.equal(r.cliOutputFormatVerdictK3(9, 0), 0);

  // buildPlanPolicy
  assert.equal(bp.buildTargetAdmissionK3(1), 1);
  assert.equal(bp.buildTargetAdmissionK3(0), -1);
  assert.equal(bp.buildTargetAdmissionK3(2), 0);
  assert.equal(bp.buildPathTokenVerdictK3(1, 1, 0, 0), 1);
  assert.equal(bp.buildPathTokenVerdictK3(1, 1, 1, 0), -1);
  assert.equal(bp.buildPathTokenVerdictK3(1, 0, 0, 0), -1);
  assert.equal(bp.buildPathTokenVerdictK3(0, 1, 0, 0), -1);
  assert.equal(bp.buildPathTokenVerdictK3(2, 1, 0, 0), 0);
  assert.equal(bp.buildResultConsistencyK3(1, 0, 2, 0), 1);
  assert.equal(bp.buildResultConsistencyK3(1, 1, 2, 0), -1);
  assert.equal(bp.buildResultConsistencyK3(0, 1, 0, 0), 1);
  assert.equal(bp.buildResultConsistencyK3(0, 0, 0, 0), -1);
  assert.equal(bp.buildResultConsistencyK3(1, 0, 2, 1), -1);
  assert.equal(bp.buildResultConsistencyK3(1, -1, 0, 0), 0);
  assert.equal(bp.buildWorkspaceAdmissionK3(1, 1, 1, 1, 1, 1), 1);
  assert.equal(bp.buildWorkspaceAdmissionK3(1, 1, 1, 0, 1, 1), -1);
  assert.equal(bp.buildWorkspaceAdmissionK3(2, 1, 1, 1, 1, 1), 0);
  assert.equal(bp.buildPipelineAdmissionK3(1), 1);
  assert.equal(bp.buildPipelineAdmissionK3(0), -1);
  assert.equal(bp.buildPipelineAdmissionK3(5), 0);
  assert.equal(bp.planTargetEstimateCode(1, 0, 0, 0, 0, 0), 7);
  assert.equal(bp.planTargetEstimateCode(0, 1, 0, 0, 0, 0), 6);
  assert.equal(bp.planTargetEstimateCode(0, 0, 1, 0, 0, 0), 2);
  assert.equal(bp.planTargetEstimateCode(0, 0, 0, 0, 0, 0), 1);
  assert.equal(bp.planTargetEstimateCode(2, 0, 0, 0, 0, 0), 0);
  assert.equal(bp.planGpuSuitabilityCode(1, 1, 0), 1);
  assert.equal(bp.planGpuSuitabilityCode(1, 0, 0), 2);
  assert.equal(bp.planGpuSuitabilityCode(1, 0, 1), 3);
  assert.equal(bp.planGpuSuitabilityCode(0, 0, 0), 4);
  assert.equal(bp.planGpuSuitabilityCode(9, 0, 0), 0);
  assert.equal(bp.planOpticalNeedCode(1, 0, 0), 1);
  assert.equal(bp.planOpticalNeedCode(0, 1, 0), 2);
  assert.equal(bp.planOpticalNeedCode(0, 1, 1), 3);
  assert.equal(bp.planOpticalNeedCode(0, 0, 0), 4);
  assert.equal(bp.planOpticalNeedCode(-1, 0, 0), 0);
  assert.equal(bp.planCompatibilityVerdictK3(1, 1, 1, 1), 1);
  assert.equal(bp.planCompatibilityVerdictK3(1, 0, 1, 1), -1);
  assert.equal(bp.planCompatibilityVerdictK3(1, 2, 1, 1), 0);

  // deployPromotePolicy
  assert.equal(dp.deployTargetAdmissionK3(1), 1);
  assert.equal(dp.deployTargetAdmissionK3(0), -1);
  assert.equal(dp.deployTargetAdmissionK3(3), 0);
  assert.equal(dp.deployEnvironmentAdmissionK3(1, 1), 1);
  assert.equal(dp.deployEnvironmentAdmissionK3(1, 0), -1);
  assert.equal(dp.deployEnvironmentAdmissionK3(0, 1), -1);
  assert.equal(dp.deployEnvironmentAdmissionK3(2, 1), 0);
  assert.equal(dp.deployEffectsAdmissionK3(1, 0, 1), 1);
  assert.equal(dp.deployEffectsAdmissionK3(1, 1, 0), -1);
  assert.equal(dp.deployEffectsAdmissionK3(0, 0, 1), -1);
  assert.equal(dp.deployEffectsAdmissionK3(1, 0, 2), 0);
  assert.equal(dp.deployRuntimeConsistencyK3(1, 1, 1), 1);
  assert.equal(dp.deployRuntimeConsistencyK3(0, 1, 1), -1);
  assert.equal(dp.deployRuntimeConsistencyK3(1, 2, 1), 0);
  assert.equal(dp.deployModuleHashVerdictK3(3, 0, 0), 1);
  assert.equal(dp.deployModuleHashVerdictK3(0, 0, 0), -1);
  assert.equal(dp.deployModuleHashVerdictK3(3, 1, 0), -1);
  assert.equal(dp.deployModuleHashVerdictK3(3, 0, 1), -1);
  assert.equal(dp.deployModuleHashVerdictK3(-1, 0, 0), 0);
  assert.equal(dp.promoteEnvironmentOrderCode(1), 1);
  assert.equal(dp.promoteEnvironmentOrderCode(4), 4);
  assert.equal(dp.promoteEnvironmentOrderCode(5), 0);
  assert.equal(dp.promoteSameEnvVerdictK3(3, 4), 1);
  assert.equal(dp.promoteSameEnvVerdictK3(3, 3), -1);
  assert.equal(dp.promoteSameEnvVerdictK3(0, 4), 0);
  assert.equal(dp.promoteRequestAdmissionK3(1, 1, 1, 1, 1, 1), 1);
  assert.equal(dp.promoteRequestAdmissionK3(1, 1, 0, 1, 1, 1), -1);
  assert.equal(dp.promoteRequestAdmissionK3(2, 1, 1, 1, 1, 1), 0);
  assert.equal(dp.promoteExitCode(1, 0, 0), 0);
  assert.equal(dp.promoteExitCode(0, 1, 0), 2);
  assert.equal(dp.promoteExitCode(0, 0, 1), 4);
  assert.equal(dp.promoteExitCode(2, 0, 0), -1);

  // explainPolicy
  assert.equal(ex.explainDenialSchemaVerdictK3(1, 1, 1), 1);
  assert.equal(ex.explainDenialSchemaVerdictK3(1, 1, 0), -1);
  assert.equal(ex.explainDenialSchemaVerdictK3(2, 1, 1), 0);
  assert.equal(ex.explainRuntimeProfileVerdictK3(1, 1, 1), 1);
  assert.equal(ex.explainRuntimeProfileVerdictK3(0, 1, 1), -1);
  assert.equal(ex.explainRuntimeProfileVerdictK3(1, 2, 1), 0);
  assert.equal(ex.explainTraceLabelVerdictK3(1, 3, 16), 1);
  assert.equal(ex.explainTraceLabelVerdictK3(1, 17, 16), -1);
  assert.equal(ex.explainTraceLabelVerdictK3(0, 0, 16), -1);
  assert.equal(ex.explainTraceLabelVerdictK3(1, -1, 16), 0);
  assert.equal(ex.explainDependencyTreeVerdictK3(1, 1, 0, 0, 0), 1);
  assert.equal(ex.explainDependencyTreeVerdictK3(1, 1, 1, 0, 0), -1);
  assert.equal(ex.explainDependencyTreeVerdictK3(1, 1, 0, 1, 0), -1);
  assert.equal(ex.explainDependencyTreeVerdictK3(1, 1, 0, 0, 1), -1);
  assert.equal(ex.explainDependencyTreeVerdictK3(1, 1, 0, -1, 0), 0);
  assert.equal(ex.explainEdgeBoundVerdictK3(10, 4096), 1);
  assert.equal(ex.explainEdgeBoundVerdictK3(4097, 4096), -1);
  assert.equal(ex.explainEdgeBoundVerdictK3(-1, 4096), 0);
  assert.equal(ex.explainResultConsistencyK3(1, 1, 0), 1);
  assert.equal(ex.explainResultConsistencyK3(1, 1, 1), -1);
  assert.equal(ex.explainResultConsistencyK3(2, 1, 0), 0);
  assert.equal(ex.explainManifestAdmissionK3(1, 1, 1), 1);
  assert.equal(ex.explainManifestAdmissionK3(1, 0, 1), -1);
  assert.equal(ex.explainManifestAdmissionK3(1, 1, 3), 0);

  // verifyPolicy
  assert.equal(v.verifyArtefactIntegrityK3(1, 1, 1, 1), 1);
  assert.equal(v.verifyArtefactIntegrityK3(1, 1, 0, 1), -1);
  assert.equal(v.verifyArtefactIntegrityK3(2, 1, 1, 1), 0);
  assert.equal(v.verifyRuntimeManifestSchemaK3(1, 1, 1, 1), 1);
  assert.equal(v.verifyRuntimeManifestSchemaK3(1, 0, 1, 1), -1);
  assert.equal(v.verifyRuntimeManifestSchemaK3(2, 1, 1, 1), 0);
  assert.equal(v.verifyRuntimeManifestGovernanceK3(1, 1, 1, 1), 1);
  assert.equal(v.verifyRuntimeManifestGovernanceK3(1, 0, 1, 1), -1);
  assert.equal(v.verifyRuntimeManifestGovernanceK3(1, 2, 1, 1), 0);
  assert.equal(v.verifyFileContainerK3(1, 1, 1, 0), 1);
  assert.equal(v.verifyFileContainerK3(1, 1, 1, 1), -1);
  assert.equal(v.verifyFileContainerK3(1, 1, 0, 0), -1);
  assert.equal(v.verifyFileContainerK3(2, 1, 1, 0), 0);
  assert.equal(v.verifyFileContainerErrorCode(1, 1, 1, 0), 0);
  assert.equal(v.verifyFileContainerErrorCode(1, 1, 1, 1), 18);
  assert.equal(v.verifyFileContainerErrorCode(1, 1, 0, 0), 17);
  assert.equal(v.verifyFileContainerErrorCode(0, 1, 1, 0), 6);
  assert.equal(v.verifyFileContainerErrorCode(2, 1, 1, 0), -1);
  assert.equal(v.verifyDeployReceiptMatchK3(1, 1, 1, 1, 1), 1);
  assert.equal(v.verifyDeployReceiptMatchK3(1, 1, 1, 0, 1), -1);
  assert.equal(v.verifyDeployReceiptMatchK3(2, 1, 1, 1, 1), 0);
  assert.equal(v.verifyAuditReportK3(1, 1, 1, 1), 1);
  assert.equal(v.verifyAuditReportK3(1, 1, 0, 1), -1);
  assert.equal(v.verifyAuditReportK3(2, 1, 1, 1), 0);
  assert.equal(v.verifyCapabilityReportK3(1, 1, 1, 0), 1);
  assert.equal(v.verifyCapabilityReportK3(1, 1, 1, 1), -1);
  assert.equal(v.verifyCapabilityReportK3(1, 1, 1, -1), 0);
  assert.equal(v.verifyRuntimeCompatibilityK3(1, 1, 1), 1);
  assert.equal(v.verifyRuntimeCompatibilityK3(1, 0, 1), -1);
  assert.equal(v.verifyRuntimeCompatibilityK3(1, 2, 1), 0);
});

test("differential parity: security redaction and output formatting", () => {
  assert.equal(fungi.FUNGI_CLI_REDACT_001, legacySecurity.FUNGI_CLI_REDACT_001);
  const samples = [
    "clean build succeeded in 12ms",
    "token=supersecret123456 ok",
    "Authorization: Bearer abcdef1234567890",
    "Set-Cookie: sid=xyz123; HttpOnly",
    "leaked AKIA1234567890ABCDEF here",
    "pat ghp_1234567890abcdefghijklmnopqrstuvwxyz1234",
    "slack xoxb-1234567890-abcdef",
    "jwt eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c",
    "-----BEGIN PRIVATE KEY-----\nMIIBVQIBADANBgkqhkiG9w0\n-----END PRIVATE KEY-----",
  ];
  for (const s of samples) {
    assert.deepEqual(fungi.redactCliOutputChecked(s), legacySecurity.redactCliOutputChecked(s));
    assert.equal(fungi.redactCliOutput(s), legacySecurity.redactCliOutput(s));
    const res = { ok: true, code: 0, message: s, details: ["detail line"] };
    assert.equal(fungi.formatCliResult(res), legacyOutput.formatCliResult(res));
  }
});

test("differential parity: environment resolution (WASM-backed parseEnvironment)", () => {
  assert.deepEqual(fungi.parseEnvironment([]), { ok: true, env: "development" });
  assert.deepEqual(fungi.parseEnvironment(["build", "--env", "production"]), { ok: true, env: "production" });
  assert.deepEqual(fungi.parseEnvironment(["deploy", "--env=staging"]), { ok: true, env: "staging" });
  assert.deepEqual(fungi.parseEnvironment(["--env", "test"]), { ok: true, env: "test" });
  const bad = fungi.parseEnvironment(["--env", "prodution"]);
  assert.equal(bad.ok, false);
  assert.equal(bad.error.code, fungi.FUNGI_CLI_ENV_001);
  const missing = fungi.parseEnvironment(["--env"]);
  assert.equal(missing.ok, false);
  assert.equal(missing.error.code, fungi.FUNGI_CLI_ENV_002);
  const missingNextFlag = fungi.parseEnvironment(["--env", "--json"]);
  assert.equal(missingNextFlag.ok, false);
  assert.equal(missingNextFlag.error.code, fungi.FUNGI_CLI_ENV_002);
  const dup = fungi.parseEnvironment(["--env", "development", "--env=staging"]);
  assert.equal(dup.ok, false);
  assert.equal(dup.error.code, fungi.FUNGI_CLI_ENV_003);
});

test("differential parity: build, plan, deploy, promote, explain, and verify closed vocabularies & guards", () => {
  // Build
  assert.deepEqual(fungi.BUILD_RUNTIME_TARGETS, legacyBuild.BUILD_RUNTIME_TARGETS);
  assert.deepEqual(fungi.BUILD_RESULT_FIELDS, legacyBuild.BUILD_RESULT_FIELDS);
  assert.deepEqual(fungi.BUILD_WORKSPACE_INPUT_FIELDS, legacyBuild.BUILD_WORKSPACE_INPUT_FIELDS);
  for (const x of [...legacyBuild.BUILD_RUNTIME_TARGETS, "invalid", "", null, 42]) {
    assert.equal(fungi.isBuildRuntimeTarget(x), legacyBuild.isBuildRuntimeTarget(x));
  }

  // Plan
  assert.deepEqual(fungi.PLAN_RUNTIME_TARGETS, legacyPlan.PLAN_RUNTIME_TARGETS);
  assert.deepEqual(fungi.PLAN_GPU_SUITABILITIES, legacyPlan.PLAN_GPU_SUITABILITIES);
  assert.deepEqual(fungi.PLAN_OPTICAL_NEEDS, legacyPlan.PLAN_OPTICAL_NEEDS);
  assert.deepEqual(fungi.PLAN_OPTICAL_MODES, legacyPlan.PLAN_OPTICAL_MODES);
  assert.deepEqual(fungi.PLAN_OPTICAL_FALLBACK_TARGETS, legacyPlan.PLAN_OPTICAL_FALLBACK_TARGETS);
  assert.deepEqual(fungi.PLAN_WASM_TARGETS, legacyPlan.PLAN_WASM_TARGETS);
  assert.equal(fungi.PLAN_GPU_SCHEMA, legacyPlan.PLAN_GPU_SCHEMA);
  assert.equal(fungi.PLAN_OPTICAL_SCHEMA, legacyPlan.PLAN_OPTICAL_SCHEMA);
  assert.equal(fungi.PLAN_COMPAT_SCHEMA, legacyPlan.PLAN_COMPAT_SCHEMA);
  for (const x of ["node", "wasm", "photonic", "bogus", 0]) {
    assert.equal(fungi.isPlanRuntimeTarget(x), legacyPlan.isPlanRuntimeTarget(x));
  }
  for (const x of [...legacyPlan.PLAN_GPU_SUITABILITIES, "bogus"]) {
    assert.equal(fungi.isPlanGpuSuitability(x), legacyPlan.isPlanGpuSuitability(x));
  }
  for (const x of [...legacyPlan.PLAN_OPTICAL_NEEDS, "bogus"]) {
    assert.equal(fungi.isPlanOpticalNeed(x), legacyPlan.isPlanOpticalNeed(x));
  }
  for (const x of [...legacyPlan.PLAN_OPTICAL_MODES, "bogus"]) {
    assert.equal(fungi.isPlanOpticalMode(x), legacyPlan.isPlanOpticalMode(x));
  }
  for (const x of [...legacyPlan.PLAN_OPTICAL_FALLBACK_TARGETS, "bogus"]) {
    assert.equal(fungi.isPlanOpticalFallbackTarget(x), legacyPlan.isPlanOpticalFallbackTarget(x));
  }
  for (const x of ["wasm", "node", null]) {
    assert.equal(fungi.isPlanWasmTarget(x), legacyPlan.isPlanWasmTarget(x));
  }

  // Deploy
  assert.equal(fungi.DEPLOY_POLICY_SCHEMA, legacyDeployPolicy.DEPLOY_POLICY_SCHEMA);
  assert.deepEqual(fungi.DEPLOY_POLICY_ENVIRONMENTS, legacyDeployPolicy.DEPLOY_POLICY_ENVIRONMENTS);
  assert.equal(fungi.DEPLOY_RUNTIME_SCHEMA, legacyDeployRuntime.DEPLOY_RUNTIME_SCHEMA);
  assert.deepEqual(fungi.DEPLOYMENT_TARGETS, legacyDeployVal.DEPLOYMENT_TARGETS);
  for (const x of [...legacyDeployVal.DEPLOYMENT_TARGETS, "unknown", null]) {
    assert.equal(fungi.isDeploymentTarget(x), legacyDeployVal.isDeploymentTarget(x));
  }

  // Promote
  assert.deepEqual(fungi.PROMOTE_ENVIRONMENTS, legacyPromote.PROMOTE_ENVIRONMENTS);
  assert.deepEqual(fungi.PROMOTE_TARGETS, legacyPromote.PROMOTE_TARGETS);
  assert.equal(fungi.PROMOTE_REQUEST_SCHEMA, legacyPromote.PROMOTE_REQUEST_SCHEMA);
  assert.equal(fungi.PROMOTE_EXIT_OK, legacyPromoteCmd.PROMOTE_EXIT_OK);
  assert.equal(fungi.PROMOTE_EXIT_USAGE, legacyPromoteCmd.PROMOTE_EXIT_USAGE);
  assert.equal(fungi.PROMOTE_EXIT_VALIDATION, legacyPromoteCmd.PROMOTE_EXIT_VALIDATION);
  for (const x of [...legacyPromote.PROMOTE_ENVIRONMENTS, "qa", ""]) {
    assert.equal(fungi.isPromoteEnvironment(x), legacyPromote.isPromoteEnvironment(x));
  }
  for (const x of [...legacyPromote.PROMOTE_TARGETS, "bogus"]) {
    assert.equal(fungi.isPromoteTarget(x), legacyPromote.isPromoteTarget(x));
  }

  // Explain
  assert.equal(fungi.DEPLOYMENT_DENIAL_SCHEMA, legacyExplainDenial.DEPLOYMENT_DENIAL_SCHEMA);
  assert.deepEqual(fungi.DEPLOYMENT_DENIAL_REASON_CODES, legacyExplainDenial.DEPLOYMENT_DENIAL_REASON_CODES);
  assert.equal(fungi.EXPLAIN_RUNTIME_PROFILE_SCHEMA, legacyExplainRuntime.EXPLAIN_RUNTIME_PROFILE_SCHEMA);
  assert.deepEqual(fungi.EXPLAIN_RUNTIME_TARGETS, legacyExplainRuntime.EXPLAIN_RUNTIME_TARGETS);
  assert.deepEqual(fungi.EXPLAIN_TRACE_LABELS, legacyExplainTrace.EXPLAIN_TRACE_LABELS);
  assert.equal(fungi.EXPLAIN_DEPENDENCY_TREE_SCHEMA, legacyExplainTree.EXPLAIN_DEPENDENCY_TREE_SCHEMA);
  for (const x of [...legacyExplainDenial.DEPLOYMENT_DENIAL_REASON_CODES, "other"]) {
    assert.equal(fungi.isDeploymentDenialReasonCode(x), legacyExplainDenial.isDeploymentDenialReasonCode(x));
  }
  for (const x of [...legacyExplainRuntime.EXPLAIN_RUNTIME_TARGETS, "other"]) {
    assert.equal(fungi.isExplainRuntimeTarget(x), legacyExplainRuntime.isExplainRuntimeTarget(x));
  }
  for (const x of [...legacyExplainTrace.EXPLAIN_TRACE_LABELS, "other"]) {
    assert.equal(fungi.isExplainTraceLabel(x), legacyExplainTrace.isExplainTraceLabel(x));
  }

  // Verify
  assert.deepEqual(fungi.VDEPLOY_TARGETS, legacyVerifyDeploy.VDEPLOY_TARGETS);
  assert.equal(fungi.RUNNING_VERSION_RECEIPT_SCHEMA, legacyVerifyDeploy.RUNNING_VERSION_RECEIPT_SCHEMA);
  assert.equal(fungi.BUILD_MANIFEST_SLICE_SCHEMA, legacyVerifyDeploy.BUILD_MANIFEST_SLICE_SCHEMA);
  for (const x of [...legacyVerifyDeploy.VDEPLOY_TARGETS, "bad"]) {
    assert.equal(fungi.isVDeployTarget(x), legacyVerifyDeploy.isVDeployTarget(x));
  }
  assert.deepEqual(fungi.BUILD_ARTEFACT_FIELDS, legacyVerifyIntegrity.BUILD_ARTEFACT_FIELDS);
  assert.deepEqual(fungi.BUILD_ARTEFACT_KINDS, legacyVerifyIntegrity.BUILD_ARTEFACT_KINDS);
  assert.equal(fungi.RUNTIME_MANIFEST_SCHEMA, legacyVerifyManifest.RUNTIME_MANIFEST_SCHEMA);
  assert.deepEqual(fungi.RUNTIME_MANIFEST_FIELDS, legacyVerifyManifest.RUNTIME_MANIFEST_FIELDS);
  assert.deepEqual(fungi.RUNTIME_MANIFEST_GOVERNANCE_FLAGS, legacyVerifyManifest.RUNTIME_MANIFEST_GOVERNANCE_FLAGS);
  assert.deepEqual(fungi.RUNTIME_MANIFEST_QUALIFIERS, legacyVerifyManifest.RUNTIME_MANIFEST_QUALIFIERS);
  assert.deepEqual(fungi.RUNTIME_MANIFEST_COMPUTE_TARGETS, legacyVerifyManifest.RUNTIME_MANIFEST_COMPUTE_TARGETS);
  assert.equal(fungi.RUNTIME_MANIFEST_MAX_SET, legacyVerifyManifest.RUNTIME_MANIFEST_MAX_SET);
  assert.equal(fungi.FILE_CONTAINER_SCHEMA, legacyVerifyManifest.FILE_CONTAINER_SCHEMA);
  assert.equal(fungi.ALL_ZERO_OPERATIONAL_PIN, legacyVerifyManifest.ALL_ZERO_OPERATIONAL_PIN);
  assert.equal(fungi.AUDIT_REPORT_SCHEMA, legacyVerifyRuntime.AUDIT_REPORT_SCHEMA);
  assert.equal(fungi.CAPABILITY_REPORT_SCHEMA, legacyVerifyRuntime.CAPABILITY_REPORT_SCHEMA);
  assert.deepEqual(fungi.AUDIT_REPORT_CATEGORIES, legacyVerifyRuntime.AUDIT_REPORT_CATEGORIES);
  assert.deepEqual(fungi.AUDIT_REPORT_STATUSES, legacyVerifyRuntime.AUDIT_REPORT_STATUSES);
});

test("differential parity: verifyFileContainer matches legacy fail-closed diagnostics", () => {
  const getterTrap = Object.defineProperty({}, "schemaVersion", {
    enumerable: true,
    get() { throw new Error("boom"); },
  });
  const cases = [
    null,
    42,
    [],
    getterTrap,
    { schemaVersion: "wrong.v1" },
    { schemaVersion: "galerina.manifest.v1" },
    { schemaVersion: "galerina.manifest.v1", signature: "" },
    { schemaVersion: "galerina.manifest.v1", signature: "deadbeef" },
    { schemaVersion: "galerina.manifest.v1", signature: { alg: "ed25519" } },
  ];
  for (const c of cases) {
    assert.deepEqual(fungi.verifyFileContainer(c), legacyVerifyManifest.verifyFileContainer(c));
  }
});

test("host adapter WASM evaluators and Stage 0 Decision 1 host boundary inventory", () => {
  assert.equal(fungi.evaluateCliDispatch({ isHelp: false, commandKnown: true, envValid: true }), 2);
  assert.equal(fungi.evaluateCliExitCode({ ok: false, isUsageError: true, isValidationError: false, isRuntimeFailure: false }), 2);
  assert.equal(fungi.evaluateCliFlagParse({ unknownFlagCount: 0, missingValueCount: 0, duplicateFlagCount: 0 }), 1);
  assert.equal(fungi.evaluateBuildPathToken({ nonEmpty: true, isRelative: true, hasTraversal: false, hasControlChar: false }), 1);
  assert.equal(fungi.evaluateBuildResultConsistency({ success: true, diagnosticCount: 0, artefactCount: 1, hasDuplicatePath: false }), 1);
  assert.equal(fungi.evaluateBuildWorkspaceAdmission({ closedRecord: true, workspaceValid: true, outDirValid: true, targetKnown: true, strictBool: true, profileValid: true }), 1);
  assert.equal(fungi.evaluatePlanTargetEstimate({ hasOptical: true, hasGpu: false, preferWasm: false, preferNative: false, preferEdge: false, preferServerless: false }), "photonic");
  assert.equal(fungi.evaluatePlanTargetEstimate({ hasOptical: false, hasGpu: false, preferWasm: true, preferNative: false, preferEdge: false, preferServerless: false }), "wasm");
  assert.equal(fungi.evaluatePlanGpuSuitability({ parallelOps: true, matrixHeavy: true, memoryBound: false }), 1);
  assert.equal(fungi.evaluatePlanOpticalNeed({ requiresOptical: false, highBandwidth: true, fallbackAvailable: false }), 2);
  assert.equal(fungi.evaluatePlanCompatibility({ targetKnown: true, wasmCompatible: true, gpuCompatible: true, opticalCompatible: true }), 1);
  assert.equal(fungi.evaluateDeployEnvironment({ envKnown: true, envAllowedByPolicy: true }), 1);
  assert.equal(fungi.evaluateDeployEffects({ allEffectsDeclared: true, anyForbiddenEffect: false, strictPolicy: true }), 1);
  assert.equal(fungi.evaluateDeployRuntimeConsistency({ targetMatches: true, profileSchemaValid: true, capabilitiesCompatible: true }), 1);
  assert.equal(fungi.evaluateDeployModuleHashes({ artefactCount: 2, mismatchCount: 0, missingCount: 0 }), 1);
  assert.equal(fungi.evaluatePromoteTransition("staging", "production"), 1);
  assert.equal(fungi.evaluatePromoteTransition("staging", "staging"), -1);
  assert.equal(fungi.evaluatePromoteExitCode({ ok: true, isUsageError: false, isValidationError: false }), 0);
  assert.equal(fungi.evaluateExplainDenial({ schemaMatches: true, closedRecord: true, reasonCodeKnown: true }), 1);
  assert.equal(fungi.evaluateExplainRuntimeProfile({ schemaMatches: true, closedRecord: true, targetKnown: true }), 1);
  assert.equal(fungi.evaluateExplainTraceLabel({ labelKnown: true, depth: 2, maxDepth: 16 }), 1);
  assert.equal(fungi.evaluateExplainDependencyTree({ schemaMatches: true, closedRecord: true, hasCycle: false, danglingEdgeCount: 0, duplicateEdgeCount: 0 }), 1);
  assert.equal(fungi.evaluateVerifyArtefactIntegrity({ kindKnown: true, hashFormatValid: true, hashMatches: true, pathSafe: true }), 1);
  assert.equal(fungi.evaluateVerifyRuntimeManifest({ closedRecord: true, schemaMatches: true, qualifierKnown: true, targetKnown: true, flagsConsistent: true, verifiedFlag: true, obligationsBound: true, setSizeWithinMax: true }), 1);
  assert.equal(fungi.evaluateVerifyDeployReceiptMatch({ receiptValid: true, manifestValid: true, targetMatches: true, buildHashMatches: true, moduleHashMatches: true }), 1);
  assert.equal(fungi.evaluateVerifyAuditReport({ schemaMatches: true, closedRecord: true, categoryKnown: true, statusKnown: true }), 1);
  assert.equal(fungi.evaluateVerifyCapabilityReport({ schemaMatches: true, closedRecord: true, allRowsClosed: true, deniedCount: 0 }), 1);
  assert.equal(fungi.evaluateVerifyRuntimeCompatibility({ auditValid: true, capabilityValid: true, runtimeTargetMatches: true }), 1);
  assert.equal(fungi.HOST_BOUNDARY_FILES.length, 18);
});