// core-cli.mjs - Thin ESM host adapter for Galerina Core CLI
// (@galerina/core-cli, Stage 4 Batch 9).
//
// Pure decision policies live in 5 .fungi modules compiled to zero-import WASM
// under ../wasm/. This adapter observes host inputs, passes binary flags (0/1)
// or closed codes into the WASM policies, and preserves exact public API shapes
// and fail-closed diagnostics. Host I/O adapters (fs, process, stdio, child
// processes) remain on the admitted host boundary per Stage 0 Decision 1.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WASM_DIR = path.resolve(HERE, "..", "wasm");

function loadWasm(name) {
  const bytes = fs.readFileSync(path.join(WASM_DIR, name + ".wasm"));
  const mod = new WebAssembly.Module(bytes);
  if (WebAssembly.Module.imports(mod).length !== 0) {
    throw new Error(name + ".wasm must have 0 imports");
  }
  return new WebAssembly.Instance(mod).exports;
}

const routingPolicy = loadWasm("cli_routing_policy");
const buildPlanPolicy = loadWasm("cli_build_plan_policy");
const deployPromotePolicy = loadWasm("cli_deploy_promote_policy");
const explainPolicy = loadWasm("cli_explain_policy");
const verifyPolicy = loadWasm("cli_verify_policy");

export const wasmModules = Object.freeze({
  routingPolicy,
  buildPlanPolicy,
  deployPromotePolicy,
  explainPolicy,
  verifyPolicy,
});

const bit = (value) => (value ? 1 : 0);

// ---- Stage 0 Decision 1: Host boundary inventory (not moved to pure .fungi) ----
export const HOST_BOUNDARY_FILES = Object.freeze([
  "build/build-reporter.ts",
  "core-command.ts",
  "deploy/deploy-command.ts",
  "deploy/deploy-module-hash.ts",
  "deploy/deploy-report.ts",
  "explain/explain-command.ts",
  "explain/explain-reporter.ts",
  "graph-command.ts",
  "index.ts",
  "init-command.ts",
  "plan/plan-command.ts",
  "plan/plan-reporter.ts",
  "task-command.ts",
  "verify.ts",
  "verify/verify-command.ts",
  "verify/verify-deploy-command.ts",
  "verify/verify-deploy-reporter.ts",
  "verify/verify-reporter.ts",
]);

// ---- cli.ts / commands.ts / security.ts / output.ts ----
export const FUNGI_CLI_ENV_001 = "FUNGI-CLI-ENV-001";
export const FUNGI_CLI_ENV_002 = "FUNGI-CLI-ENV-002";
export const FUNGI_CLI_ENV_003 = "FUNGI-CLI-ENV-003";
export const FUNGI_CLI_001 = "FUNGI-CLI-001";
export const FUNGI_CLI_002 = "FUNGI-CLI-002";
export const FUNGI_CLI_003 = "FUNGI-CLI-003";
export const FUNGI_CLI_REDACT_001 = "FUNGI-CLI-REDACT-001";

export const CLI_ENVIRONMENTS = Object.freeze([
  "development",
  "test",
  "staging",
  "production",
]);

const VALID_ENVIRONMENTS = new Set(CLI_ENVIRONMENTS);
const DEFAULT_ENVIRONMENT = "development";
const VALID_ENVIRONMENT_LIST = CLI_ENVIRONMENTS.join(", ");
const VALID_ENVIRONMENT_CHOICES = CLI_ENVIRONMENTS.join("|");

function environmentError(code, safeMessage) {
  return Object.freeze({
    ok: false,
    error: Object.freeze({
      code,
      safeMessage,
      suggestedFix: `Pass --env <${VALID_ENVIRONMENT_CHOICES}>, or omit --env to use ${DEFAULT_ENVIRONMENT}.`,
    }),
  });
}

export function parseEnvironment(args) {
  const values = [];
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === "--env") {
      const next = args[index + 1];
      values.push(next === undefined || next.startsWith("-") ? undefined : next);
      if (next !== undefined && !next.startsWith("-")) index += 1;
    } else if (arg !== undefined && arg.startsWith("--env=")) {
      const inline = arg.slice("--env=".length);
      values.push(inline.length === 0 ? undefined : inline);
    }
  }

  const first = values[0];
  const valuePresent = bit(first !== undefined);
  const valueKnown = bit(first !== undefined && VALID_ENVIRONMENTS.has(first));
  const verdict = routingPolicy.cliEnvironmentVerdictK3(values.length, valuePresent, valueKnown);
  if (verdict === 1) {
    return Object.freeze({ ok: true, env: values.length === 0 ? DEFAULT_ENVIRONMENT : first });
  }
  const errCode = routingPolicy.cliEnvironmentErrorCode(values.length, valuePresent, valueKnown);
  if (errCode === 3) {
    return environmentError(FUNGI_CLI_ENV_003, "--env was given more than once; the environment is ambiguous.");
  }
  if (errCode === 2) {
    return environmentError(FUNGI_CLI_ENV_002, "--env was given without a value.");
  }
  return environmentError(
    FUNGI_CLI_ENV_001,
    `--env value is not a known environment (expected one of: ${VALID_ENVIRONMENT_LIST}).`
  );
}

const REDACTION = "SecureString(redacted)";
const DETECTORS = [
  { name: "bearer", pattern: /bearer\s+[a-z0-9._~+/=-]+/gi, bare: false },
  { name: "api-key-assign", pattern: /(api[_-]?key\s*=\s*)[^\s]+/gi, bare: false },
  { name: "token-assign", pattern: /(token\s*=\s*)[^\s]+/gi, bare: false },
  { name: "password-assign", pattern: /(password\s*=\s*)[^\s]+/gi, bare: false },
  { name: "secret-assign", pattern: /(secret[_-]?(?:key)?\s*[:=]\s*)[^\s]+/gi, bare: false },
  { name: "cookie-header", pattern: /(cookie\s*:\s*)[^\r\n]+/gi, bare: false },
  { name: "private-key-assign", pattern: /(private[_-]?key\s*=\s*)[^\s]+/gi, bare: false },
  { name: "pem-private-key", pattern: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g, bare: true },
  { name: "aws-access-key-id", pattern: /\b(?:AKIA|ASIA|AGPA|AIDA|AROA|AIPA|ANPA|ANVA|A3T)[0-9A-Z]{16}\b/g, bare: true },
  { name: "vcs-pat", pattern: /\bgh[pousr]_[A-Za-z0-9]{36,}\b/g, bare: true },
  { name: "slack-token", pattern: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g, bare: true },
  { name: "jwt", pattern: /\beyJ[A-Za-z0-9_-]{6,}\.eyJ[A-Za-z0-9_-]{6,}\.[A-Za-z0-9_-]{6,}\b/g, bare: true },
];

export function redactCliOutputChecked(value) {
  let text = value;
  let redactions = 0;
  const markers = [];
  for (const d of DETECTORS) {
    const counter = new RegExp(d.pattern.source, d.pattern.flags);
    const found = text.match(counter);
    if (!found || found.length === 0) continue;
    redactions += found.length;
    if (d.bare) markers.push(d.name);
    const replacer = new RegExp(d.pattern.source, d.pattern.flags);
    text = text.replace(replacer, (_match, prefix) => `${prefix ?? ""}${REDACTION}`);
  }
  const verdict = routingPolicy.cliRedactionTripwireK3(redactions, markers.length);
  return { text, redactions, tripwire: verdict !== 1, markers };
}

export function redactCliOutput(value) {
  return redactCliOutputChecked(value).text;
}

export function formatCliResult(result) {
  const lines = [result.message, ...(result.details ?? [])];
  const redacted = redactCliOutputChecked(lines.join("\n"));
  if (redacted.tripwire) {
    return `${FUNGI_CLI_REDACT_001}: redacted ${redacted.markers.length} bare credential token(s) [${redacted.markers.join(", ")}] — investigate upstream leak\n${redacted.text}`;
  }
  return redacted.text;
}

export function evaluateCliDispatch({ isHelp, commandKnown, envValid }) {
  return routingPolicy.cliCommandDispatchCode(bit(isHelp), bit(commandKnown), bit(envValid));
}

export function evaluateCliExitCode({ ok, isUsageError, isValidationError, isRuntimeFailure }) {
  return routingPolicy.cliExitCodeFromOutcome(
    bit(ok),
    bit(isUsageError),
    bit(isValidationError),
    bit(isRuntimeFailure)
  );
}

export function evaluateCliFlagParse({ unknownFlagCount, missingValueCount, duplicateFlagCount }) {
  return routingPolicy.cliFlagParseVerdictK3(unknownFlagCount, missingValueCount, duplicateFlagCount);
}

// ---- build/build-contracts.ts & plan/plan-contracts.ts ----
export const FUNGI_BUILD_001 = "FUNGI-BUILD-001";
export const FUNGI_BUILD_002 = "FUNGI-BUILD-002";
export const FUNGI_BUILD_003 = "FUNGI-BUILD-003";
export const FUNGI_BUILD_004 = "FUNGI-BUILD-004";
export const FUNGI_BUILD_005 = "FUNGI-BUILD-005";

export const BUILD_RUNTIME_TARGETS = Object.freeze([
  "node",
  "wasm",
  "native",
  "serverless",
  "edge",
  "gpu",
  "photonic",
]);

export const BUILD_RESULT_FIELDS = Object.freeze([
  "success",
  "artefacts",
  "diagnostics",
  "manifestPath",
  "duration",
]);

export const BUILD_WORKSPACE_INPUT_FIELDS = Object.freeze([
  "workspace",
  "target",
  "strict",
  "profile",
  "outDir",
]);

export function isBuildRuntimeTarget(value) {
  const known = typeof value === "string" && BUILD_RUNTIME_TARGETS.includes(value);
  return buildPlanPolicy.buildTargetAdmissionK3(bit(known)) === 1;
}

export function evaluateBuildPathToken({ nonEmpty, isRelative, hasTraversal, hasControlChar }) {
  return buildPlanPolicy.buildPathTokenVerdictK3(
    bit(nonEmpty),
    bit(isRelative),
    bit(hasTraversal),
    bit(hasControlChar)
  );
}

export function evaluateBuildResultConsistency({ success, diagnosticCount, artefactCount, hasDuplicatePath }) {
  return buildPlanPolicy.buildResultConsistencyK3(
    bit(success),
    diagnosticCount,
    artefactCount,
    bit(hasDuplicatePath)
  );
}

export function evaluateBuildWorkspaceAdmission({
  closedRecord,
  workspaceValid,
  outDirValid,
  targetKnown,
  strictBool,
  profileValid,
}) {
  return buildPlanPolicy.buildWorkspaceAdmissionK3(
    bit(closedRecord),
    bit(workspaceValid),
    bit(outDirValid),
    bit(targetKnown),
    bit(strictBool),
    bit(profileValid)
  );
}

export const FUNGI_PLAN_001 = "FUNGI-PLAN-001";
export const FUNGI_PLAN_002 = "FUNGI-PLAN-002";
export const FUNGI_PLAN_003 = "FUNGI-PLAN-003";
export const FUNGI_PLAN_004 = "FUNGI-PLAN-004";

export const PLAN_RUNTIME_TARGETS = Object.freeze([
  "node",
  "wasm",
  "native",
  "serverless",
  "edge",
  "gpu",
  "photonic",
]);

export const PLAN_GPU_SUITABILITIES = Object.freeze([
  "high",
  "medium",
  "low",
  "unsuitable",
  "unknown",
]);

export const PLAN_OPTICAL_NEEDS = Object.freeze([
  "none",
  "data_movement",
  "topology_aware",
  "high_bandwidth",
  "unknown",
]);

export const PLAN_OPTICAL_MODES = Object.freeze([
  "none",
  "optical_io_awareness",
  "photonic_planning_only",
]);

export const PLAN_OPTICAL_FALLBACK_TARGETS = Object.freeze([
  "network_io",
  "cpu",
  "cluster_runtime",
]);

export const PLAN_WASM_TARGETS = Object.freeze(["wasm"]);
export const PLAN_GPU_SCHEMA = "galerina.plan.gpu/v1";
export const PLAN_OPTICAL_SCHEMA = "galerina.plan.optical/v1";
export const PLAN_COMPAT_SCHEMA = "galerina.plan.compatibility/v1";

export function isPlanRuntimeTarget(value) {
  const known = typeof value === "string" && PLAN_RUNTIME_TARGETS.includes(value);
  return buildPlanPolicy.buildTargetAdmissionK3(bit(known)) === 1;
}
export function isPlanGpuSuitability(value) {
  return typeof value === "string" && PLAN_GPU_SUITABILITIES.includes(value);
}
export function isPlanOpticalNeed(value) {
  return typeof value === "string" && PLAN_OPTICAL_NEEDS.includes(value);
}
export function isPlanOpticalMode(value) {
  return typeof value === "string" && PLAN_OPTICAL_MODES.includes(value);
}
export function isPlanOpticalFallbackTarget(value) {
  return typeof value === "string" && PLAN_OPTICAL_FALLBACK_TARGETS.includes(value);
}
export function isPlanWasmTarget(value) {
  return typeof value === "string" && PLAN_WASM_TARGETS.includes(value);
}

const PLAN_TARGET_BY_CODE = Object.freeze({
  1: "node",
  2: "wasm",
  3: "native",
  4: "serverless",
  5: "edge",
  6: "gpu",
  7: "photonic",
});

export function evaluatePlanTargetEstimate({
  hasOptical,
  hasGpu,
  preferWasm,
  preferNative,
  preferEdge,
  preferServerless,
}) {
  const code = buildPlanPolicy.planTargetEstimateCode(
    bit(hasOptical),
    bit(hasGpu),
    bit(preferWasm),
    bit(preferNative),
    bit(preferEdge),
    bit(preferServerless)
  );
  return PLAN_TARGET_BY_CODE[code] ?? null;
}

export function evaluatePlanGpuSuitability({ parallelOps, matrixHeavy, memoryBound }) {
  return buildPlanPolicy.planGpuSuitabilityCode(bit(parallelOps), bit(matrixHeavy), bit(memoryBound));
}

export function evaluatePlanOpticalNeed({ requiresOptical, highBandwidth, fallbackAvailable }) {
  return buildPlanPolicy.planOpticalNeedCode(bit(requiresOptical), bit(highBandwidth), bit(fallbackAvailable));
}

export function evaluatePlanCompatibility({ targetKnown, wasmCompatible, gpuCompatible, opticalCompatible }) {
  return buildPlanPolicy.planCompatibilityVerdictK3(
    bit(targetKnown),
    bit(wasmCompatible),
    bit(gpuCompatible),
    bit(opticalCompatible)
  );
}

// ---- deploy/* & promote/* ----
export const DEPLOY_POLICY_SCHEMA = "galerina.deploy-policy/v1";
export const DEPLOY_POLICY_ENVIRONMENTS = Object.freeze([
  "development",
  "test",
  "staging",
  "production",
]);
export const DEPLOY_RUNTIME_SCHEMA = "galerina.deploy-runtime/v1";
export const FUNGI_DEPLOY_001 = "FUNGI-DEPLOY-001";
export const FUNGI_DEPLOY_002 = "FUNGI-DEPLOY-002";
export const FUNGI_DEPLOY_003 = "FUNGI-DEPLOY-003";
export const FUNGI_DEPLOY_004 = "FUNGI-DEPLOY-004";
export const FUNGI_DEPLOY_005 = "FUNGI-DEPLOY-005";
export const FUNGI_DEPLOY_006 = "FUNGI-DEPLOY-006";
export const FUNGI_DEPLOY_007 = "FUNGI-DEPLOY-007";
export const FUNGI_DEPLOY_008 = "FUNGI-DEPLOY-008";
export const FUNGI_DEPLOY_009 = "FUNGI-DEPLOY-009";
export const DEPLOYMENT_TARGETS = Object.freeze([
  "node",
  "wasm",
  "native",
  "serverless",
  "edge",
  "gpu",
  "photonic",
]);

export function isDeploymentTarget(value) {
  const known = typeof value === "string" && DEPLOYMENT_TARGETS.includes(value);
  return deployPromotePolicy.deployTargetAdmissionK3(bit(known)) === 1;
}

export function evaluateDeployEnvironment({ envKnown, envAllowedByPolicy }) {
  return deployPromotePolicy.deployEnvironmentAdmissionK3(bit(envKnown), bit(envAllowedByPolicy));
}

export function evaluateDeployEffects({ allEffectsDeclared, anyForbiddenEffect, strictPolicy }) {
  return deployPromotePolicy.deployEffectsAdmissionK3(
    bit(allEffectsDeclared),
    bit(anyForbiddenEffect),
    bit(strictPolicy)
  );
}

export function evaluateDeployRuntimeConsistency({ targetMatches, profileSchemaValid, capabilitiesCompatible }) {
  return deployPromotePolicy.deployRuntimeConsistencyK3(
    bit(targetMatches),
    bit(profileSchemaValid),
    bit(capabilitiesCompatible)
  );
}

export function evaluateDeployModuleHashes({ artefactCount, mismatchCount, missingCount }) {
  return deployPromotePolicy.deployModuleHashVerdictK3(artefactCount, mismatchCount, missingCount);
}

export const FUNGI_PROMOTE_001 = "FUNGI-PROMOTE-001";
export const FUNGI_PROMOTE_002 = "FUNGI-PROMOTE-002";
export const FUNGI_PROMOTE_003 = "FUNGI-PROMOTE-003";
export const FUNGI_PROMOTE_004 = "FUNGI-PROMOTE-004";
export const FUNGI_PROMOTE_005 = "FUNGI-PROMOTE-005";
export const FUNGI_CLI_PROMOTE_001 = "FUNGI-CLI-PROMOTE-001";
export const FUNGI_CLI_PROMOTE_002 = "FUNGI-CLI-PROMOTE-002";
export const FUNGI_CLI_PROMOTE_003 = "FUNGI-CLI-PROMOTE-003";
export const FUNGI_CLI_PROMOTE_004 = "FUNGI-CLI-PROMOTE-004";
export const PROMOTE_EXIT_OK = 0;
export const PROMOTE_EXIT_USAGE = 2;
export const PROMOTE_EXIT_VALIDATION = 4;

export const PROMOTE_ENVIRONMENTS = Object.freeze([
  "development",
  "test",
  "staging",
  "production",
]);

export const PROMOTE_TARGETS = Object.freeze([
  "node",
  "wasm",
  "native",
  "serverless",
  "edge",
  "gpu",
  "photonic",
]);

export const PROMOTE_REQUEST_SCHEMA = "galerina.promote-request/v1";
export const PROMOTE_REQUEST_FIELDS = Object.freeze([
  "schema",
  "fromEnvironment",
  "toEnvironment",
  "buildHash",
  "target",
  "moduleHash",
]);
export const PROMOTE_RESULT_FIELDS = Object.freeze([
  "success",
  "admitted",
  "diagnostics",
  "fromEnvironment",
  "toEnvironment",
  "buildHash",
  "target",
  "reportPath",
]);

const ENV_CODE = Object.freeze({
  development: 1,
  test: 2,
  staging: 3,
  production: 4,
});

export function isPromoteEnvironment(value) {
  const code = typeof value === "string" ? (ENV_CODE[value] ?? 0) : 0;
  return deployPromotePolicy.promoteEnvironmentOrderCode(code) > 0;
}

export function isPromoteTarget(value) {
  const known = typeof value === "string" && PROMOTE_TARGETS.includes(value);
  return deployPromotePolicy.deployTargetAdmissionK3(bit(known)) === 1;
}

export function evaluatePromoteTransition(fromEnv, toEnv) {
  const fromCode = typeof fromEnv === "string" ? (ENV_CODE[fromEnv] ?? 0) : 0;
  const toCode = typeof toEnv === "string" ? (ENV_CODE[toEnv] ?? 0) : 0;
  return deployPromotePolicy.promoteSameEnvVerdictK3(fromCode, toCode);
}

export function evaluatePromoteExitCode({ ok, isUsageError, isValidationError }) {
  return deployPromotePolicy.promoteExitCode(bit(ok), bit(isUsageError), bit(isValidationError));
}

// ---- explain/* ----
export const FUNGI_EXPLAIN_001 = "FUNGI-EXPLAIN-001";
export const FUNGI_EXPLAIN_002 = "FUNGI-EXPLAIN-002";
export const FUNGI_EXPLAIN_003 = "FUNGI-EXPLAIN-003";
export const FUNGI_EXPLAIN_004 = "FUNGI-EXPLAIN-004";
export const FUNGI_EXPLAIN_005 = "FUNGI-EXPLAIN-005";
export const FUNGI_EXPLAIN_006 = "FUNGI-EXPLAIN-006";
export const FUNGI_EXPLAIN_007 = "FUNGI-EXPLAIN-007";
export const FUNGI_EXPLAIN_008 = "FUNGI-EXPLAIN-008";
export const FUNGI_EXPLAIN_009 = "FUNGI-EXPLAIN-009";
export const FUNGI_EXPLAIN_010 = "FUNGI-EXPLAIN-010";

export const DEPLOYMENT_DENIAL_SCHEMA = "galerina.deployment-denial/v1";
export const DEPLOYMENT_DENIAL_REASON_CODES = Object.freeze([
  "effect",
  "capability",
  "target",
  "verified",
  "module",
  "integrity",
  "policy",
]);

export const EXPLAIN_RUNTIME_PROFILE_SCHEMA = "galerina.explain-runtime/v1";
export const EXPLAIN_RUNTIME_TARGETS = Object.freeze([
  "node",
  "browser",
  "edge",
  "wasm",
  "worker",
]);

export const EXPLAIN_TRACE_LABELS = Object.freeze([
  "import",
  "effect",
  "capability",
  "boundary",
  "dependency",
  "denial",
]);

export const EXPLAIN_DEPENDENCY_TREE_SCHEMA = "galerina.explain-dependency-tree/v1";

export function isDeploymentDenialReasonCode(value) {
  return typeof value === "string" && DEPLOYMENT_DENIAL_REASON_CODES.includes(value);
}
export function isExplainRuntimeTarget(value) {
  return typeof value === "string" && EXPLAIN_RUNTIME_TARGETS.includes(value);
}
export function isExplainTraceLabel(value) {
  return typeof value === "string" && EXPLAIN_TRACE_LABELS.includes(value);
}

export function evaluateExplainDenial({ schemaMatches, closedRecord, reasonCodeKnown }) {
  return explainPolicy.explainDenialSchemaVerdictK3(bit(schemaMatches), bit(closedRecord), bit(reasonCodeKnown));
}
export function evaluateExplainRuntimeProfile({ schemaMatches, closedRecord, targetKnown }) {
  return explainPolicy.explainRuntimeProfileVerdictK3(bit(schemaMatches), bit(closedRecord), bit(targetKnown));
}
export function evaluateExplainTraceLabel({ labelKnown, depth, maxDepth }) {
  return explainPolicy.explainTraceLabelVerdictK3(bit(labelKnown), depth, maxDepth);
}
export function evaluateExplainDependencyTree({
  schemaMatches,
  closedRecord,
  hasCycle,
  danglingEdgeCount,
  duplicateEdgeCount,
}) {
  return explainPolicy.explainDependencyTreeVerdictK3(
    bit(schemaMatches),
    bit(closedRecord),
    bit(hasCycle),
    danglingEdgeCount,
    duplicateEdgeCount
  );
}

// ---- verify/* ----
export const FUNGI_VDEPLOY_001 = "FUNGI-VDEPLOY-001";
export const FUNGI_VDEPLOY_002 = "FUNGI-VDEPLOY-002";
export const FUNGI_VDEPLOY_003 = "FUNGI-VDEPLOY-003";
export const FUNGI_VDEPLOY_004 = "FUNGI-VDEPLOY-004";
export const FUNGI_VDEPLOY_005 = "FUNGI-VDEPLOY-005";
export const VDEPLOY_TARGETS = Object.freeze([
  "node",
  "wasm",
  "native",
  "serverless",
  "edge",
  "gpu",
  "photonic",
]);
export const RUNNING_VERSION_RECEIPT_SCHEMA = "galerina.running-version-receipt/v1";
export const BUILD_MANIFEST_SLICE_SCHEMA = "galerina.build-manifest-slice/v1";

export function isVDeployTarget(value) {
  const known = typeof value === "string" && VDEPLOY_TARGETS.includes(value);
  return deployPromotePolicy.deployTargetAdmissionK3(bit(known)) === 1;
}

export const BUILD_ARTEFACT_FIELDS = Object.freeze(["path", "kind", "hash", "target"]);
export const BUILD_ARTEFACT_KINDS = Object.freeze(["manifest", "bundle", "report", "hash", "map"]);

export const RUNTIME_MANIFEST_SCHEMA = "fungi.runtime.manifest.v1";
export const FUNGI_VERIFY_006 = "FUNGI-VERIFY-006";
export const FUNGI_VERIFY_007 = "FUNGI-VERIFY-007";
export const FUNGI_VERIFY_008 = "FUNGI-VERIFY-008";
export const FUNGI_VERIFY_009 = "FUNGI-VERIFY-009";
export const FUNGI_VERIFY_010 = "FUNGI-VERIFY-010";
export const FUNGI_VERIFY_011 = "FUNGI-VERIFY-011";
export const FUNGI_VERIFY_012 = "FUNGI-VERIFY-012";
export const FUNGI_VERIFY_013 = "FUNGI-VERIFY-013";
export const FUNGI_VERIFY_014 = "FUNGI-VERIFY-014";
export const FUNGI_VERIFY_015 = "FUNGI-VERIFY-015";
export const FUNGI_VERIFY_016 = "FUNGI-VERIFY-016";
export const FUNGI_VERIFY_017 = "FUNGI-VERIFY-017";
export const FUNGI_VERIFY_018 = "FUNGI-VERIFY-018";

export const RUNTIME_MANIFEST_FIELDS = Object.freeze([
  "schemaVersion",
  "flow",
  "qualifier",
  "requiresAudit",
  "deniesRemote",
  "allowedEffects",
  "requiredContext",
  "computeTarget",
  "governanceFlagsMask",
  "proofObligations",
  "policyPurposes",
  "verified",
  "arenaLimitMb",
]);

export const RUNTIME_MANIFEST_GOVERNANCE_FLAGS = Object.freeze({
  RequiresAudit: 1 << 0,
  DenyRemote: 1 << 1,
  ContainsPII: 1 << 2,
  AllowsNetwork: 1 << 3,
  RequiresActor: 1 << 4,
  ProductionStrict: 1 << 5,
  RequiresIntent: 1 << 6,
  HasPolicy: 1 << 7,
});

export const RUNTIME_MANIFEST_QUALIFIERS = Object.freeze(["flow", "secure", "pure", "guarded"]);
export const RUNTIME_MANIFEST_COMPUTE_TARGETS = Object.freeze(["best"]);
export const RUNTIME_MANIFEST_MAX_SET = 4096;

export const FILE_CONTAINER_SCHEMA = "galerina.manifest.v1";
export const ALL_ZERO_OPERATIONAL_PIN = "0000000000000000000000000000000000000000000000000000000000000000";

function snapshotPlainRecord(value) {
  try {
    if (value === null || typeof value !== "object" || Array.isArray(value)) return { ok: false };
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return { ok: false };
    const values = new Map();
    for (const key of Reflect.ownKeys(value)) {
      if (typeof key !== "string") return { ok: false };
      const d = Object.getOwnPropertyDescriptor(value, key);
      if (d === undefined || !("value" in d) || d.get !== undefined || d.set !== undefined) return { ok: false };
      values.set(key, d.value);
    }
    return { ok: true, values };
  } catch {
    return { ok: false };
  }
}

function hasNonEmptySignature(values) {
  if (!values.has("signature")) return false;
  const sig = values.get("signature");
  if (typeof sig === "string") return sig.length > 0;
  if (sig !== null && typeof sig === "object" && !Array.isArray(sig)) return true;
  return false;
}

const manifestDiag = (code, message, field, index) =>
  Object.freeze({ code, severity: "error", message, field, index });

export function verifyFileContainer(record) {
  const out = [];
  const done = () => Object.freeze({ success: false, diagnostics: Object.freeze([...out]) });
  const snap = snapshotPlainRecord(record);
  const closedRecord = bit(snap.ok);
  const schemaVersion = snap.ok ? snap.values.get("schemaVersion") : undefined;
  const schemaMatches = bit(typeof schemaVersion === "string" && schemaVersion === FILE_CONTAINER_SCHEMA);
  const hasSig = bit(snap.ok && hasNonEmptySignature(snap.values));
  // Operational pins are currently all-zero (zero-trust fail-closed).
  const allZeroPin = 1;

  const verdict = verifyPolicy.verifyFileContainerK3(schemaMatches, closedRecord, hasSig, allZeroPin);
  if (verdict === 1) {
    return Object.freeze({ success: true, diagnostics: Object.freeze([]) });
  }
  if (!snap.ok) {
    out.push(manifestDiag(FUNGI_VERIFY_017, "File container must be a plain data object (no accessors, symbols or custom prototype).", "container", -1));
    return done();
  }
  if (schemaMatches === 0) {
    out.push(manifestDiag(FUNGI_VERIFY_017, "File container schemaVersion is not galerina.manifest.v1; nested fields are not interpreted.", "schemaVersion", -1));
    return done();
  }
  if (hasSig === 0) {
    out.push(manifestDiag(FUNGI_VERIFY_017, "File container is unsigned; verify refuses it.", "signature", -1));
    return done();
  }
  out.push(manifestDiag(FUNGI_VERIFY_018, "Operational pins are all-zero; a file-container signature cannot verify.", "signature", -1));
  return done();
}

export const AUDIT_REPORT_SCHEMA = "galerina.report.audit.v1";
export const CAPABILITY_REPORT_SCHEMA = "galerina.report.capability.v1";
export const AUDIT_REPORT_CATEGORIES = Object.freeze([
  "effect", "capability", "boundary", "secret", "network", "policy", "denial", "proof",
]);
export const AUDIT_REPORT_STATUSES = Object.freeze([
  "allowed", "denied", "warning", "error", "executed", "verified",
]);

export function evaluateVerifyArtefactIntegrity({ kindKnown, hashFormatValid, hashMatches, pathSafe }) {
  return verifyPolicy.verifyArtefactIntegrityK3(
    bit(kindKnown),
    bit(hashFormatValid),
    bit(hashMatches),
    bit(pathSafe)
  );
}

export function evaluateVerifyRuntimeManifest({
  closedRecord,
  schemaMatches,
  qualifierKnown,
  targetKnown,
  flagsConsistent,
  verifiedFlag,
  obligationsBound,
  setSizeWithinMax,
}) {
  const s = verifyPolicy.verifyRuntimeManifestSchemaK3(
    bit(closedRecord),
    bit(schemaMatches),
    bit(qualifierKnown),
    bit(targetKnown)
  );
  if (s !== 1) return s;
  return verifyPolicy.verifyRuntimeManifestGovernanceK3(
    bit(flagsConsistent),
    bit(verifiedFlag),
    bit(obligationsBound),
    bit(setSizeWithinMax)
  );
}

export function evaluateVerifyDeployReceiptMatch({
  receiptValid,
  manifestValid,
  targetMatches,
  buildHashMatches,
  moduleHashMatches,
}) {
  return verifyPolicy.verifyDeployReceiptMatchK3(
    bit(receiptValid),
    bit(manifestValid),
    bit(targetMatches),
    bit(buildHashMatches),
    bit(moduleHashMatches)
  );
}

export function evaluateVerifyAuditReport({ schemaMatches, closedRecord, categoryKnown, statusKnown }) {
  return verifyPolicy.verifyAuditReportK3(
    bit(schemaMatches),
    bit(closedRecord),
    bit(categoryKnown),
    bit(statusKnown)
  );
}

export function evaluateVerifyCapabilityReport({ schemaMatches, closedRecord, allRowsClosed, deniedCount }) {
  return verifyPolicy.verifyCapabilityReportK3(
    bit(schemaMatches),
    bit(closedRecord),
    bit(allRowsClosed),
    deniedCount
  );
}

export function evaluateVerifyRuntimeCompatibility({ auditValid, capabilityValid, runtimeTargetMatches }) {
  return verifyPolicy.verifyRuntimeCompatibilityK3(
    bit(auditValid),
    bit(capabilityValid),
    bit(runtimeTargetMatches)
  );
}