// core-compute.mjs - ESM host adapter for Galerina Core Compute
// (@galerina/core-compute, Stage 4 Batch 7).
//
// Decision policies live in pure .fungi modules compiled to zero-import WASM
// under ../wasm/. This adapter observes host values, passes binary flags
// (0 or 1) into the WASM policies, and rebuilds the exact public API shapes,
// diagnostics, and edge-case semantics of packages-ts/galerina-core-compute.
// Hostile getters that throw are contained exactly as the TypeScript oracle
// contains them.

import {
  I64_SAFE_HALF_BIGINT,
  bit,
  callByteClassifier,
  callByteValidator,
  callTwoStringEqualK3,
  isNonBlankWasmK3,
  isSafeI64,
  toI64,
  wasmModules,
} from "./_k3.mjs";

export { wasmModules };

const planWasm = wasmModules.planSelection;
const compatWasm = wasmModules.workloadCompatibility;
const gpuOpticalWasm = wasmModules.gpuOptical;
const governanceWasm = wasmModules.governanceAdmission;
const tokenWasm = wasmModules.tokenValidators;
const numericWasm = wasmModules.numericPolicy;

// ---------------------------------------------------------------------------
// Compute plan validation, target selection, offload and compute reports
// ---------------------------------------------------------------------------

export function validateComputePlan(plan) {
  const diagnostics = [];
  if (planWasm.planNameVerdictK3(bit(isNonBlankWasmK3(plan.name) !== 1)) !== 1) {
    diagnostics.push({
      code: "Galerina_COMPUTE_PLAN_NAME_REQUIRED",
      severity: "error",
      message: "Compute plan requires a name.",
      path: "name",
    });
  }
  if (planWasm.fallbackDuplicateVerdictK3(bit(plan.fallbackTargets.includes(plan.preferredTarget))) === 1) {
    diagnostics.push({
      code: "Galerina_COMPUTE_FALLBACK_DUPLICATES_PREFERRED_TARGET",
      severity: "warning",
      message: "Compute fallback target duplicates the preferred target.",
      path: "fallbackTargets",
    });
  }
  const memoryDeclared = plan.budget?.memoryBytes !== undefined;
  const memVal = memoryDeclared ? plan.budget.memoryBytes : 0;
  const memI64 = memoryDeclared && isSafeI64(memVal);
  if (numericWasm.positiveBudgetVerdictK3(bit(memoryDeclared), bit(memI64), toI64(memVal), bit(memoryDeclared && memVal <= 0)) !== 1) {
    diagnostics.push({
      code: "Galerina_COMPUTE_MEMORY_BUDGET_INVALID",
      severity: "error",
      message: "Compute memory budget must be positive when declared.",
      path: "budget.memoryBytes",
    });
  }
  const timeoutDeclared = plan.budget?.timeoutMs !== undefined;
  const toVal = timeoutDeclared ? plan.budget.timeoutMs : 0;
  const toI64Ok = timeoutDeclared && isSafeI64(toVal);
  if (numericWasm.positiveBudgetVerdictK3(bit(timeoutDeclared), bit(toI64Ok), toI64(toVal), bit(timeoutDeclared && toVal <= 0)) !== 1) {
    diagnostics.push({
      code: "Galerina_COMPUTE_TIMEOUT_BUDGET_INVALID",
      severity: "error",
      message: "Compute timeout budget must be positive when declared.",
      path: "budget.timeoutMs",
    });
  }
  return diagnostics;
}

export function selectComputeTarget(policy, capabilities) {
  let index = 0;
  for (const target of policy.prefer) {
    const capability = capabilities.find((item) => item.target === target);
    if (planWasm.candidateAvailableVerdictK3(bit(capability?.available === true)) === 1) {
      return {
        requested: "compute auto",
        selectedTarget: target,
        reason: "Target is available and appears first in preference order.",
        fallback: planWasm.selectionFallbackFlagK3(index) === 1,
        satisfied: true,
        warnings: [],
      };
    }
    index += 1;
  }

  const firstPreference = planWasm.emptyPreferenceFallbackK3(bit(policy.prefer[0] === undefined)) === 1
    ? "cpu.generic"
    : policy.prefer[0];
  const outcome = planWasm.noPreferenceOutcomeCode(bit(policy.fallbackRequired));
  const required = outcome === 1;

  return {
    requested: "compute auto",
    selectedTarget: firstPreference,
    reason: required
      ? "No preferred compute target is available."
      : "No preferred compute target is available; using first preference as a plan-only target.",
    fallback: true,
    satisfied: !required,
    warnings: [
      required
        ? "Required compute fallback could not be satisfied."
        : "Compute target selection is plan-only.",
    ],
  };
}

export function selectPreferredComputeTarget(preference, capabilities) {
  const orderedTargets = [preference.prefer, ...preference.fallback];
  const kindCode = planWasm.preferredWorkloadKindCode(
    bit(callByteValidator(tokenWasm, "isPreferredAiTargetK3", preference.prefer) === 1),
  );
  const autoSelection = selectComputeTarget(
    {
      workload: kindCode === 1 ? "ai-inference" : "general",
      prefer: orderedTargets,
      fallbackRequired: true,
      report: preference.reportFallback,
    },
    capabilities,
  );

  if (planWasm.explicitFallbackReportK3(bit(autoSelection.selectedTarget !== preference.prefer)) === 1) {
    return {
      ...autoSelection,
      warnings: [
        ...autoSelection.warnings,
        "Compute fallback was explicit and reportable; silent fallback is not allowed.",
      ],
    };
  }

  return autoSelection;
}

export function createComputeOffloadReport(plan, capabilities) {
  const diagnostics = validateComputeOffloadPlan(plan);
  const selections = plan.stages.map((stage) =>
    selectComputeTarget(
      {
        workload: plan.workload,
        prefer:
          planWasm.offloadStagePreferenceCode(bit(stage.fallbackTarget !== undefined)) === 2
            ? [stage.target, stage.fallbackTarget]
            : [stage.target],
        fallbackRequired: true,
        report: plan.report,
      },
      capabilities,
    ),
  );

  return {
    plan,
    selections,
    diagnostics,
    totalDataMovementBytes: sumDataMovementBytes(plan),
    fallbackUsed: planWasm.offloadFallbackUsedK3(bit(selections.some((selection) => selection.fallback))) === 1,
  };
}

export function createComputeReport(input) {
  const plans = input.plans ?? [];
  const capabilities = input.capabilities ?? [];
  const offloadPlans = input.offloadPlans ?? [];
  const diagnostics = plans.flatMap((plan) => validateComputePlan(plan));
  const offloads = offloadPlans.map((plan) =>
    createComputeOffloadReport(plan, capabilities),
  );

  diagnostics.push(
    ...offloads.flatMap((offload) => offload.diagnostics),
  );

  return {
    plans,
    capabilities,
    selections: [],
    offloads,
    diagnostics,
    warnings: diagnostics
      .filter((diagnostic) => planWasm.reportWarningIncludeK3(bit(diagnostic.severity === "warning")) === 1)
      .map((diagnostic) => diagnostic.message),
  };
}

function validateComputeOffloadPlan(plan) {
  const diagnostics = [];

  if (planWasm.offloadFlowVerdictK3(bit(isNonBlankWasmK3(plan.flow) !== 1)) !== 1) {
    diagnostics.push({
      code: "Galerina_COMPUTE_OFFLOAD_FLOW_REQUIRED",
      severity: "error",
      message: "Compute offload plan requires a flow name.",
      path: "flow",
    });
  }

  if (planWasm.offloadStagesVerdictK3(bit(plan.stages.length === 0)) !== 1) {
    diagnostics.push({
      code: "Galerina_COMPUTE_OFFLOAD_STAGE_REQUIRED",
      severity: "error",
      message: "Compute offload plan requires at least one stage.",
      path: "stages",
    });
  }

  plan.stages.forEach((stage, index) => {
    if (planWasm.offloadStageNameVerdictK3(bit(isNonBlankWasmK3(stage.name) !== 1)) !== 1) {
      diagnostics.push({
        code: "Galerina_COMPUTE_OFFLOAD_STAGE_NAME_REQUIRED",
        severity: "error",
        message: "Compute offload stage requires a name.",
        path: `stages.${index}.name`,
      });
    }

    if (planWasm.offloadStageOperationsVerdictK3(bit(stage.operations.length === 0)) !== 1) {
      diagnostics.push({
        code: "Galerina_COMPUTE_OFFLOAD_STAGE_OPERATION_REQUIRED",
        severity: "error",
        message: "Compute offload stage requires at least one operation.",
        path: `stages.${index}.operations`,
      });
    }

    for (const [movementIndex, movement] of stage.dataMovement.entries()) {
      const mI64 = isSafeI64(movement.bytes);
      if (numericWasm.nonNegativeBytesVerdictK3(bit(mI64), toI64(movement.bytes), bit(movement.bytes < 0)) !== 1) {
        diagnostics.push({
          code: "Galerina_COMPUTE_DATA_MOVEMENT_BYTES_INVALID",
          severity: "error",
          message: "Compute data movement bytes must not be negative.",
          path: `stages.${index}.dataMovement.${movementIndex}.bytes`,
        });
      }
    }
  });

  return diagnostics;
}

function sumDataMovementBytes(plan) {
  let total = 0;
  for (const stage of plan.stages) {
    for (const movement of stage.dataMovement) {
      const accOk = isSafeI64(total);
      const addOk = isSafeI64(movement.bytes);
      if (numericWasm.canAccumulateBytesK3(bit(accOk), bit(addOk), toI64(total), toI64(movement.bytes), I64_SAFE_HALF_BIGINT) === 1) {
        total = Number(numericWasm.accumulateBytesI64(toI64(total), toI64(movement.bytes)));
      } else {
        total += movement.bytes;
      }
    }
  }
  return total;
}

// ---------------------------------------------------------------------------
// Workload validation and target compatibility
// ---------------------------------------------------------------------------

export const RUNTIME_TARGETS = Object.freeze([
  "cpu", "node", "wasm", "browser-wasm", "wasi", "gpu", "optical_io", "photonic", "native", "serverless", "edge",
]);

export function isRuntimeTarget(value) {
  return callByteValidator(tokenWasm, "isRuntimeTargetK3", value) === 1;
}

function isNonNegativeSafeInteger(value) {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) return false;
  if (isSafeI64(value)) {
    return numericWasm.nonNegativeInt64VerdictK3(1, BigInt(value)) === 1;
  }
  return value >= 0;
}

function isStringList(value) {
  return Array.isArray(value) && value.every((item) => typeof item === "string" && item.length > 0);
}

const fieldInvalid = (valid) => compatWasm.fieldValidVerdictK3(bit(valid)) !== 1;

export function validateComputeWorkload(workload) {
  try {
    const out = [];
    const bad = (path, message) => {
      out.push({ code: "Galerina_COMPUTE_WORKLOAD_INVALID", severity: "error", message, path });
    };
    const plain = typeof workload === "object" && workload !== null && !Array.isArray(workload);
    if (compatWasm.workloadRecordVerdictK3(bit(plain)) !== 1) {
      bad("workload", "Compute workload must be a plain record.");
      return out;
    }
    const w = workload;
    if (fieldInvalid(isNonBlankWasmK3(w.id) === 1)) bad("id", "Workload id must be a non-empty string.");
    if (fieldInvalid(callByteClassifier(tokenWasm, "classifyWorkloadKindCode", w.kind, 0) > 0)) bad("kind", "Workload kind is not in the closed vocabulary.");
    if (fieldInvalid(isNonNegativeSafeInteger(w.operationCount))) bad("operationCount", "operationCount must be a non-negative safe integer.");
    if (fieldInvalid(isNonNegativeSafeInteger(w.memoryMb))) bad("memoryMb", "memoryMb must be a non-negative safe integer.");
    if (fieldInvalid(typeof w.deterministic === "boolean")) bad("deterministic", "deterministic must be Boolean.");
    if (fieldInvalid(isStringList(w.effects))) bad("effects", "effects must be a list of non-empty strings.");
    if (fieldInvalid(isStringList(w.requiredCapabilities))) bad("requiredCapabilities", "requiredCapabilities must be a list of non-empty strings.");
    for (const key of ["preferredTargets", "fallbackTargets"]) {
      const list = w[key];
      if (fieldInvalid(Array.isArray(list) && list.every(isRuntimeTarget))) bad(key, `${key} must list known RuntimeTarget values.`);
    }
    const shape = w.dataShape;
    const shapePlain = typeof shape === "object" && shape !== null && !Array.isArray(shape);
    if (compatWasm.workloadRecordVerdictK3(bit(shapePlain)) !== 1) {
      bad("dataShape", "dataShape must be a plain record.");
    } else {
      const s = shape;
      if (fieldInvalid(isNonNegativeSafeInteger(s.rank))) bad("dataShape.rank", "rank must be a non-negative safe integer.");
      const dimsValid = Array.isArray(s.dimensions) && s.dimensions.every(isNonNegativeSafeInteger);
      const rankOk = isSafeI64(s.rank);
      const dimsLenOk = dimsValid && isSafeI64(s.dimensions.length);
      const rankMatch = dimsLenOk && rankOk
        ? numericWasm.dimensionsRankMatchK3(bit(dimsValid), toI64(s.dimensions.length), bit(rankOk), toI64(s.rank)) === 1
        : (dimsValid && s.dimensions.length === s.rank);
      if (compatWasm.dimensionsVerdictK3(bit(dimsValid), bit(rankMatch)) !== 1) {
        bad("dataShape.dimensions", "dimensions must be rank non-negative safe integers.");
      }
      if (fieldInvalid(typeof s.elementType === "string" && s.elementType.length > 0)) bad("dataShape.elementType", "elementType must be a non-empty string.");
      if (fieldInvalid(isNonNegativeSafeInteger(s.byteSize))) bad("dataShape.byteSize", "byteSize must be a non-negative safe integer.");
      if (fieldInvalid(typeof s.sensitive === "boolean")) bad("dataShape.sensitive", "sensitive must be Boolean.");
      if (fieldInvalid(typeof s.streamable === "boolean")) bad("dataShape.streamable", "streamable must be Boolean.");
    }
    const dep = w.deployment;
    const depPlain = typeof dep === "object" && dep !== null && !Array.isArray(dep);
    if (compatWasm.workloadRecordVerdictK3(bit(depPlain)) !== 1) {
      bad("deployment", "deployment must be a plain record.");
    } else {
      const d = dep;
      if (fieldInvalid(callByteValidator(tokenWasm, "isDeploymentEnvironmentK3", d.environment) === 1)) bad("deployment.environment", "environment is not in the closed vocabulary.");
      if (fieldInvalid(typeof d.onDevice === "boolean")) bad("deployment.onDevice", "onDevice must be Boolean.");
      if (fieldInvalid(typeof d.networkAllowed === "boolean")) bad("deployment.networkAllowed", "networkAllowed must be Boolean.");
    }
    return out;
  } catch {
    return [{ code: "Galerina_COMPUTE_WORKLOAD_INVALID", severity: "error", message: "Workload fields threw during validation.", path: "workload" }];
  }
}

export const COMPATIBILITY_LEVELS = Object.freeze(["full", "partial", "degraded", "incompatible"]);

export const FUNGI_COMPAT_FORBIDDEN_EFFECT = "FUNGI-COMPAT-001";
export const FUNGI_COMPAT_UNSUPPORTED_EFFECT = "FUNGI-COMPAT-002";
export const FUNGI_COMPAT_MISSING_CAPABILITY = "FUNGI-COMPAT-003";
export const FUNGI_COMPAT_MEMORY_LIMIT = "FUNGI-COMPAT-004";
export const FUNGI_COMPAT_SENSITIVE_DATA = "FUNGI-COMPAT-005";

export const COMPAT_DIAGNOSTIC_REGISTRY = Object.freeze([
  Object.freeze({ code: FUNGI_COMPAT_FORBIDDEN_EFFECT, kind: "blocker", meaning: "Workload effect is forbidden on the target (for example storage.read in browser WASM)." }),
  Object.freeze({ code: FUNGI_COMPAT_UNSUPPORTED_EFFECT, kind: "blocker", meaning: "Workload effect is not in the target's supported allowlist; unknown effects fail closed." }),
  Object.freeze({ code: FUNGI_COMPAT_MISSING_CAPABILITY, kind: "blocker", meaning: "Target requires a capability the workload did not declare." }),
  Object.freeze({ code: FUNGI_COMPAT_MEMORY_LIMIT, kind: "blocker-or-warning", meaning: "Workload memory exceeds the target limit (blocker), or the target declares no limit so it cannot be verified (warning)." }),
  Object.freeze({ code: FUNGI_COMPAT_SENSITIVE_DATA, kind: "blocker", meaning: "Sensitive data on a target that does not allow sensitive data." }),
]);

const LEVEL_BY_CODE = Object.freeze({ 1: "full", 2: "partial", 3: "degraded", 4: "incompatible", 5: "partial" });

export function validateTarget(workload, profile) {
  const blockers = [];
  const warnings = [];
  for (const effect of workload.effects) {
    const code = compatWasm.effectCompatibilityCode(
      bit(profile.forbiddenEffects.includes(effect)),
      bit(profile.supportedEffects.includes(effect)),
    );
    if (code === 1) {
      blockers.push({ reason: `Effect ${effect} is forbidden on ${profile.target}.`, diagnosticCode: FUNGI_COMPAT_FORBIDDEN_EFFECT, effect });
    } else if (code !== 3) {
      blockers.push({ reason: `Effect ${effect} is not supported on ${profile.target}.`, diagnosticCode: FUNGI_COMPAT_UNSUPPORTED_EFFECT, effect });
    }
  }
  for (const capability of profile.requiredCapabilities) {
    if (compatWasm.requiredCapabilityVerdictK3(bit(workload.requiredCapabilities.includes(capability))) !== 1) {
      blockers.push({ reason: `${profile.target} requires capability ${capability}, which the workload did not declare.`, diagnosticCode: FUNGI_COMPAT_MISSING_CAPABILITY, capability });
    }
  }
  const limitDeclared = profile.memoryLimitMb !== undefined;
  const limitFiniteNonNeg = limitDeclared && typeof profile.memoryLimitMb === "number" && Number.isFinite(profile.memoryLimitMb) && profile.memoryLimitMb >= 0;
  const exactI64 = limitFiniteNonNeg && isSafeI64(workload.memoryMb) && isSafeI64(profile.memoryLimitMb);
  const memoryCode = numericWasm.memoryLimitNumericCode(
    bit(limitDeclared),
    bit(limitFiniteNonNeg),
    bit(exactI64),
    toI64(workload.memoryMb),
    toI64(profile.memoryLimitMb),
    bit(limitDeclared && workload.memoryMb > profile.memoryLimitMb),
  );
  if (memoryCode === 0) {
    warnings.push({ message: `${profile.target} declares no memory limit; ${workload.memoryMb} MB cannot be verified.`, diagnosticCode: FUNGI_COMPAT_MEMORY_LIMIT });
  } else if (memoryCode !== 1) {
    blockers.push({ reason: `Workload needs ${workload.memoryMb} MB; ${profile.target} allows ${String(profile.memoryLimitMb)} MB.`, diagnosticCode: FUNGI_COMPAT_MEMORY_LIMIT });
  }
  if (compatWasm.sensitiveDataVerdictK3(bit(Boolean(workload.dataShape.sensitive)), bit(profile.allowsSensitiveData === true)) === 1) {
    blockers.push({ reason: `Sensitive data is not allowed on ${profile.target}.`, diagnosticCode: FUNGI_COMPAT_SENSITIVE_DATA });
  }

  const levelCode = compatWasm.compatibilityLevelCode(
    bit(blockers.length > 0),
    bit(workload.preferredTargets.includes(profile.target)),
    bit(warnings.length > 0),
    bit(workload.fallbackTargets.includes(profile.target)),
  );
  if (levelCode === 5) {
    warnings.push({ message: `${profile.target} was not requested by the workload.`, diagnosticCode: "Galerina_COMPAT_TARGET_NOT_REQUESTED" });
  }
  const level = LEVEL_BY_CODE[levelCode] ?? "incompatible";

  const base = { target: profile.target, level, blockers: Object.freeze(blockers), warnings: Object.freeze(warnings) };
  const next = workload.fallbackTargets.find((t) => t !== profile.target);
  if (compatWasm.incompatibleFallbackAttachK3(bit(level === "incompatible"), bit(next !== undefined)) !== 1) {
    return Object.freeze(base);
  }
  return Object.freeze({ ...base, fallback: Object.freeze({ target: next, reason: `${profile.target} is incompatible; ${next} is the workload's declared fallback.` }) });
}

export function buildCompatibilityReport(workload, profiles) {
  const diagnostics = [...validateComputeWorkload(workload)];
  const workloadId = compatWasm.workloadIdPresentK3(bit(typeof workload === "object" && workload !== null && typeof workload.id === "string")) === 1
    ? workload.id
    : "";
  if (compatWasm.compatibilityReportEarlyExitK3(bit(diagnostics.length > 0)) !== -1) {
    return Object.freeze({ schemaVersion: "galerina.compatibility.report.v0.2", workloadId, targets: Object.freeze([]), recommendedTarget: "none", diagnostics: Object.freeze(diagnostics) });
  }
  const seen = new Set();
  const targets = [];
  profiles.forEach((profile, index) => {
    if (compatWasm.duplicateProfileVerdictK3(bit(seen.has(profile.target))) === 1) {
      diagnostics.push({ code: "Galerina_COMPAT_DUPLICATE_PROFILE", severity: "error", message: `Duplicate profile for ${profile.target}; only the first is used.`, path: `profiles.${index}` });
      return;
    }
    seen.add(profile.target);
    targets.push(validateTarget(workload, profile));
  });
  let recommendedTarget = "none";
  for (const target of [...workload.preferredTargets, ...workload.fallbackTargets]) {
    const result = targets.find((r) => r.target === target);
    const code = compatWasm.recommendationCandidateCode(bit(result !== undefined), bit(result !== undefined && result.level === "incompatible"));
    if (code === 0) {
      diagnostics.push({ code: "Galerina_COMPAT_PROFILE_MISSING", severity: "warning", message: `No profile for requested target ${target}; it cannot be recommended.`, path: "profiles" });
      continue;
    }
    if (code === 1) {
      recommendedTarget = target;
      break;
    }
  }
  if (compatWasm.noCompatibleTargetVerdictK3(bit(recommendedTarget === "none")) !== -1) {
    diagnostics.push({ code: "Galerina_COMPAT_NO_COMPATIBLE_TARGET", severity: "error", message: "No requested target is compatible with this workload.", path: "targets" });
  }
  return Object.freeze({ schemaVersion: "galerina.compatibility.report.v0.2", workloadId, targets: Object.freeze(targets), recommendedTarget, diagnostics: Object.freeze(diagnostics) });
}

// ---------------------------------------------------------------------------
// Compute effects and runtime capabilities
// ---------------------------------------------------------------------------

export const COMPUTE_EFFECTS = Object.freeze([
  "accelerator",
  "optical_io",
  "distributed_compute",
  "high_memory",
  "parallel_compute",
]);

export const V1_ACTIVE_COMPUTE_EFFECTS = Object.freeze([
  "high_memory",
  "parallel_compute",
]);

function diag(code, message, path) {
  return Object.freeze({
    code,
    severity: "error",
    message,
    ...(path === undefined ? {} : { path }),
  });
}

export function isComputeEffectName(value) {
  return callByteClassifier(tokenWasm, "classifyComputeEffectCode", value, 0) > 0;
}

export function isV1ActiveComputeEffect(value) {
  const code = callByteClassifier(tokenWasm, "classifyComputeEffectCode", value, 0);
  return code === 1 || code === 2;
}

export function validateComputeEffectNames(value, path = "effects") {
  if (!Array.isArray(value)) {
    return [diag("Galerina_COMPUTE_EFFECTS_INVALID", "Compute effects must be an array of closed names.", path)];
  }
  const out = [];
  const seen = new Set();
  for (let i = 0; i < value.length; i += 1) {
    const item = value[i];
    const p = `${path}.${i}`;
    const code = governanceWasm.effectEntryCode(bit(isComputeEffectName(item)), bit(seen.has(item)));
    if (code !== 3) {
      if (code === 2) {
        out.push(diag("Galerina_COMPUTE_EFFECT_DUPLICATE", "Compute effect names must be unique.", p));
      } else {
        out.push(diag("Galerina_COMPUTE_EFFECT_UNKNOWN", "Compute effect name is not in the closed vocabulary.", p));
        continue;
      }
    }
    seen.add(item);
  }
  return out;
}

export function assertComputeEffectsAdmissible(effects, path = "effects") {
  const out = [];
  for (let i = 0; i < effects.length; i += 1) {
    const effect = effects[i];
    if (governanceWasm.effectAdmissionK3(bit(isV1ActiveComputeEffect(effect))) !== 1) {
      out.push(diag("Galerina_COMPUTE_EFFECT_NOT_ADMITTED", "Compute effect is planning-only under the v1 freeze (not admitted for execution).", `${path}.${i}`));
    }
  }
  return out;
}

export const COMPUTE_RUNTIME_CAPABILITIES = Object.freeze([
  "ComputeRuntime",
  "GpuRuntime",
  "AcceleratorRuntime",
  "OpticalTransport",
  "DistributedScheduler",
]);

export const V1_ACTIVE_COMPUTE_CAPABILITIES = Object.freeze(["ComputeRuntime"]);

export function isComputeRuntimeCapabilityName(value) {
  return callByteClassifier(tokenWasm, "classifyComputeCapabilityCode", value, 0) > 0;
}

export function isV1ActiveComputeCapability(value) {
  return callByteClassifier(tokenWasm, "classifyComputeCapabilityCode", value, 0) === 1;
}

export function validateComputeRuntimeCapabilityClaim(value, path = "capability") {
  const plain = typeof value === "object" && value !== null && !Array.isArray(value);
  if (governanceWasm.claimRecordVerdictK3(bit(plain)) !== 1) {
    return [diag("Galerina_COMPUTE_CAPABILITY_INVALID", "Capability claim must be a plain record.", path)];
  }
  const c = value;
  const out = [];
  for (const key of Object.keys(c)) {
    if (key !== "name" && key !== "availability") {
      out.push(diag("Galerina_COMPUTE_CAPABILITY_FIELD_UNKNOWN", "Capability claims may only carry known fields.", path));
      break;
    }
  }
  if (!isComputeRuntimeCapabilityName(c.name)) {
    out.push(diag("Galerina_COMPUTE_CAPABILITY_NAME_INVALID", "Capability name is not in the closed vocabulary.", `${path}.name`));
  }
  const availCode = callByteClassifier(tokenWasm, "classifyAvailabilityCode", c.availability, 0);
  if (availCode === 0) {
    out.push(diag("Galerina_COMPUTE_CAPABILITY_AVAILABILITY_INVALID", "availability must be available|planning_only|unavailable|unknown.", `${path}.availability`));
  }
  const freeze = governanceWasm.capabilityFreezeVerdictK3(
    bit(isComputeRuntimeCapabilityName(c.name)),
    bit(availCode === 1),
    bit(isComputeRuntimeCapabilityName(c.name) && isV1ActiveComputeCapability(c.name)),
  );
  if (freeze !== -1) {
    out.push(diag("Galerina_COMPUTE_CAPABILITY_V1_FREEZE", "Only ComputeRuntime may claim availability=available under the v1 freeze.", `${path}.availability`));
  }
  return out;
}

// ---------------------------------------------------------------------------
// GPU planning
// ---------------------------------------------------------------------------

export const FUNGI_COMPUTE_CODES = Object.freeze({
  "FUNGI-COMPUTE-001": "GPU backend not admitted under v1 freeze",
  "FUNGI-COMPUTE-002": "Workload invalid for GPU planning",
  "FUNGI-COMPUTE-003": "GPU requirements unsatisfiable under v1 freeze",
  "FUNGI-COMPUTE-004": "Sensitive data refused on GPU planning path",
  "FUNGI-COMPUTE-005": "CPU fallback required (GPU not executable)",
  "FUNGI-COMPUTE-006": "Workload below GPU advisory threshold",
  "FUNGI-COMPUTE-007": "Unsupported or unknown GPU precision",
});

export const FUNGI_COMPUTE_CODE_LIST = Object.freeze(Object.keys(FUNGI_COMPUTE_CODES));

export function isFungiComputeCode(value) {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(FUNGI_COMPUTE_CODES, value);
}

export const GPU_SUITABILITIES = Object.freeze(["high", "medium", "low", "unsuitable", "unknown"]);

export const GPU_PRECISIONS = Object.freeze(["fp32", "fp16", "bf16", "int8", "int4", "mixed", "unknown"]);

export function isGpuSuitability(value) {
  return typeof value === "string" && GPU_SUITABILITIES.includes(value);
}

export function isGpuPrecision(value) {
  return typeof value === "string" && GPU_PRECISIONS.includes(value);
}

export const GPU_RUNTIME_ARCHITECTURE_STAGES = Object.freeze([
  "compute_planner",
  "gpu_scheduler",
  "buffer_manager",
  "kernel_adapter",
  "gpu_backend",
]);

export const GPU_VENDOR_ADAPTERS = Object.freeze(["cuda", "rocm", "metal", "vulkan"]);

export const V1_ADMITTED_GPU_VENDOR_ADAPTERS = Object.freeze([]);

export function isGpuVendorAdapter(value) {
  return callByteValidator(tokenWasm, "isGpuVendorAdapterK3", value) === 1;
}

export function isGpuVendorAdapterAdmitted(value) {
  return gpuOpticalWasm.gpuVendorAdapterAdmissionK3(bit(isGpuVendorAdapter(value))) === 1;
}

export function cpuGpuFallback(reason) {
  return Object.freeze({ target: "cpu", reason });
}

function gpuInterest(workload) {
  const kindCode = callByteClassifier(tokenWasm, "classifyWorkloadKindCode", workload.kind, 0);
  const opI64 = isSafeI64(workload.operationCount);
  const memI64 = isSafeI64(workload.memoryMb);
  const opHigh = opI64
    ? numericWasm.gpuOpThresholdK3(1, toI64(workload.operationCount)) === 1
    : workload.operationCount >= 10_000;
  const memHigh = memI64
    ? numericWasm.gpuMemoryThresholdK3(1, toI64(workload.memoryMb)) === 1
    : workload.memoryMb >= 512;
  return gpuOpticalWasm.gpuInterestVerdictK3(
    bit(numericWasm.gpuKindInterestK3(kindCode) === 1),
    bit(workload.preferredTargets.includes("gpu")),
    bit(workload.effects.some((e) => {
      const ec = callByteClassifier(tokenWasm, "classifyComputeEffectCode", e, 0);
      return ec === 2 || ec === 3;
    })),
    bit(opHigh),
    bit(memHigh),
  );
}

export function estimateGpuSuitability(workload) {
  try {
    const structuralValid = gpuOpticalWasm.structuralValidityVerdictK3(bit(validateComputeWorkload(workload).length > 0)) === 1;
    const interesting = structuralValid ? gpuInterest(workload) === 1 : false;
    const code = gpuOpticalWasm.gpuSuitabilityCode(bit(structuralValid), bit(interesting));
    if (code === 2) return "low";
    if (code === 3) return "unsuitable";
    return "unknown";
  } catch {
    return "unknown";
  }
}

function fungi(code, path) {
  return Object.freeze({
    code,
    severity: "error",
    message: FUNGI_COMPUTE_CODES[code],
    ...(path === undefined ? {} : { path }),
  });
}

const ELEMENT_PRECISION_BY_CODE = Object.freeze({
  1: "fp32",
  2: "fp16",
  3: "bf16",
  4: "int8",
  5: "int4",
});

function deriveRequirements(workload) {
  const elemCode = callByteClassifier(tokenWasm, "classifyElementPrecisionCode", workload.dataShape.elementType, 0);
  const fromElement = ELEMENT_PRECISION_BY_CODE[elemCode];
  const kindCode = callByteClassifier(tokenWasm, "classifyWorkloadKindCode", workload.kind, 0);
  const precisionCode = gpuOpticalWasm.gpuPrecisionCode(
    bit(elemCode > 0),
    bit(numericWasm.gpuKindMixedPrecisionK3(kindCode) === 1),
  );
  let precision;
  if (precisionCode === 2) {
    precision = "mixed";
  } else if (precisionCode === 3) {
    precision = fromElement;
  } else {
    precision = "unknown";
  }
  const opI64 = isSafeI64(workload.operationCount);
  const opHigh = opI64
    ? numericWasm.gpuOpThresholdK3(1, toI64(workload.operationCount)) === 1
    : workload.operationCount >= 10_000;
  const minMemoryMb = isSafeI64(workload.memoryMb)
    ? Number(numericWasm.gpuMinMemoryMbI64(toI64(workload.memoryMb)))
    : Math.max(0, workload.memoryMb);
  return Object.freeze({
    minMemoryMb,
    minParallelism: gpuOpticalWasm.gpuMinParallelism(bit(opHigh)),
    precision,
  });
}

function freezeGpuPlan(plan) {
  return Object.freeze({
    ...plan,
    reasons: Object.freeze([...plan.reasons]),
    requirements: Object.freeze({ ...plan.requirements }),
    fallback: Object.freeze({ ...plan.fallback }),
    diagnostics: Object.freeze(plan.diagnostics.map((d) => Object.freeze({ ...d }))),
  });
}

function invalidWorkloadPlan(extra = []) {
  return freezeGpuPlan({
    schemaVersion: "galerina.compute.gpu-plan.v0.2",
    suitability: "unknown",
    recommendedTarget: "cpu",
    reasons: ["workload_invalid", "gpu_not_admitted", "explicit_cpu_fallback"],
    requirements: Object.freeze({ minMemoryMb: 0, minParallelism: 0, precision: "unknown" }),
    fallback: cpuGpuFallback("workload_invalid"),
    diagnostics: [
      fungi("FUNGI-COMPUTE-002", "workload"),
      fungi("FUNGI-COMPUTE-001"),
      fungi("FUNGI-COMPUTE-005"),
      fungi("FUNGI-COMPUTE-007", "requirements.precision"),
      ...extra,
    ],
  });
}

const GPU_FALLBACK_REASON_BY_CODE = Object.freeze({ 1: "sensitive_data", 2: "workload_unsuitable", 3: "gpu_not_admitted" });

export function buildGpuPlan(workload) {
  try {
    const structural = validateComputeWorkload(workload);
    if (gpuOpticalWasm.structuralValidityVerdictK3(bit(structural.length > 0)) !== 1) {
      return invalidWorkloadPlan(structural);
    }

    const suitability = estimateGpuSuitability(workload);
    const requirements = deriveRequirements(workload);
    const reasons = ["gpu_not_admitted", "explicit_cpu_fallback"];
    const diagnostics = [
      fungi("FUNGI-COMPUTE-001"),
      fungi("FUNGI-COMPUTE-005"),
      fungi("FUNGI-COMPUTE-003", "requirements"),
    ];

    const sensitive = Boolean(workload.dataShape.sensitive);
    const unsuitable = suitability === "unsuitable";
    const mask = gpuOpticalWasm.gpuPlanDiagnosticMask(bit(sensitive), bit(unsuitable), bit(requirements.precision === "unknown"));

    if ((mask & 1) !== 0) {
      reasons.push("sensitive_data");
      diagnostics.push(fungi("FUNGI-COMPUTE-004", "dataShape.sensitive"));
    }
    if ((mask & 2) !== 0) {
      reasons.push("workload_unsuitable");
      diagnostics.push(fungi("FUNGI-COMPUTE-006", "workload"));
    }
    if ((mask & 4) !== 0) {
      diagnostics.push(fungi("FUNGI-COMPUTE-007", "requirements.precision"));
    }

    const reasonCode = gpuOpticalWasm.gpuFallbackReasonCode(bit(sensitive), bit(unsuitable));
    return freezeGpuPlan({
      schemaVersion: "galerina.compute.gpu-plan.v0.2",
      suitability,
      recommendedTarget: "cpu",
      reasons: Object.freeze(Array.from(new Set(reasons))),
      requirements,
      fallback: cpuGpuFallback(GPU_FALLBACK_REASON_BY_CODE[reasonCode] ?? "gpu_not_admitted"),
      diagnostics,
    });
  } catch {
    return invalidWorkloadPlan();
  }
}

export function createGpuPlanReport(plan) {
  const fungiCodes = plan.diagnostics
    .map((d) => d.code)
    .filter(isFungiComputeCode);
  return Object.freeze({
    schemaVersion: "galerina.compute.gpu-plan-report.v1",
    suitability: plan.suitability,
    recommendedTarget: plan.recommendedTarget,
    fallbackTarget: plan.fallback.target,
    fallbackReason: plan.fallback.reason,
    reasonCodes: Object.freeze([...plan.reasons]),
    fungiCodes: Object.freeze([...new Set(fungiCodes)]),
    advisoryOnly: true,
  });
}

// ---------------------------------------------------------------------------
// Optical / photonic planning
// ---------------------------------------------------------------------------

export const OPTICAL_NEEDS = Object.freeze(["none", "data_movement", "topology_aware", "high_bandwidth", "unknown"]);
export const OPTICAL_RECOMMENDED_MODES = Object.freeze(["none", "optical_io_awareness", "photonic_planning_only"]);
export const OPTICAL_FALLBACK_TARGETS = Object.freeze(["network_io", "cpu", "cluster_runtime"]);

export function isOpticalNeed(value) {
  return typeof value === "string" && OPTICAL_NEEDS.includes(value);
}
export function isOpticalRecommendedMode(value) {
  return typeof value === "string" && OPTICAL_RECOMMENDED_MODES.includes(value);
}
export function isOpticalFallbackTarget(value) {
  return typeof value === "string" && OPTICAL_FALLBACK_TARGETS.includes(value);
}

export function opticalFallback(target, reason) {
  return Object.freeze({ target, reason });
}

export function cpuOpticalFallback(reason) {
  return opticalFallback("cpu", reason);
}

export const OPTICAL_ROUTING_MODES = Object.freeze([
  "direct",
  "wavelength_multiplex",
  "space_division",
  "hybrid_electrical",
  "unspecified",
]);

export function isOpticalRoutingModeAdmitted(mode) {
  return gpuOpticalWasm.opticalRoutingModeAdmissionK3(bit(isOpticalRoutingMode(mode))) === 1;
}

export function isOpticalRoutingMode(value) {
  return typeof value === "string" && OPTICAL_ROUTING_MODES.includes(value);
}

export const DISTRIBUTED_GRAPH_ROLES = Object.freeze(["source", "sink", "relay", "aggregator", "unspecified"]);

export function isDistributedGraphRole(value) {
  return typeof value === "string" && DISTRIBUTED_GRAPH_ROLES.includes(value);
}

export function isDistributedGraphAdmitted() {
  return gpuOpticalWasm.isDistributedGraphAdmitted() === 1;
}

export const OPTICAL_RUNTIME_ARCHITECTURE_STAGES = Object.freeze([
  "optical_planner",
  "topology_resolver",
  "wavelength_allocator",
  "transport_adapter",
  "optical_backend",
]);

export const V1_OPTICAL_TRANSPORT_AVAILABILITY = "planning_only";

export const PHOTONIC_AUDIT_CATEGORIES = Object.freeze([
  "optical_plan",
  "optical_fallback",
  "optical_need",
  "optical_transport_refused",
]);

export function isPhotonicAuditCategory(value) {
  return typeof value === "string" && PHOTONIC_AUDIT_CATEGORIES.includes(value);
}

const OPTICAL_NEED_BY_CODE = Object.freeze({ 1: "topology_aware", 2: "high_bandwidth", 3: "data_movement", 4: "none" });

export function estimateOpticalNeed(workload) {
  try {
    if (gpuOpticalWasm.structuralValidityVerdictK3(bit(validateComputeWorkload(workload).length > 0)) !== 1) return "unknown";

    const prefersOptical =
      workload.preferredTargets.includes("optical_io") ||
      workload.preferredTargets.includes("photonic") ||
      workload.effects.includes("optical_io") ||
      workload.requiredCapabilities.includes("OpticalTransport");

    const kindCode = callByteClassifier(tokenWasm, "classifyWorkloadKindCode", workload.kind, 0);
    const memI64 = isSafeI64(workload.memoryMb);
    const bytesI64 = isSafeI64(workload.dataShape.byteSize);
    const opsI64 = isSafeI64(workload.operationCount);
    const topo = numericWasm.opticalTopologyTriggerK3(kindCode, bit(workload.dataShape.streamable)) === 1;
    const highBw = (memI64 && bytesI64)
      ? numericWasm.opticalHighBandwidthTriggerK3(kindCode, 1, toI64(workload.memoryMb), 1, toI64(workload.dataShape.byteSize)) === 1
      : (workload.kind === "stream" || workload.memoryMb >= 1024 || workload.dataShape.byteSize >= 64 * 1024 * 1024);
    const dataMov = opsI64
      ? numericWasm.opticalDataMovementTriggerK3(bit(prefersOptical), bit(workload.deployment.networkAllowed), kindCode, 1, toI64(workload.operationCount)) === 1
      : (prefersOptical || workload.deployment.networkAllowed || workload.kind === "batch" || workload.operationCount >= 10_000);
    const code = gpuOpticalWasm.opticalNeedCode(bit(topo), bit(highBw), bit(dataMov));
    return OPTICAL_NEED_BY_CODE[code] ?? "unknown";
  } catch {
    return "unknown";
  }
}

function opticalDiag(code, message, path) {
  return Object.freeze({
    code,
    severity: "error",
    message,
    ...(path === undefined ? {} : { path }),
  });
}

function freezeOpticalPlan(plan) {
  return Object.freeze({
    ...plan,
    fallback: Object.freeze({ ...plan.fallback }),
    diagnostics: Object.freeze(plan.diagnostics.map((d) => Object.freeze({ ...d }))),
  });
}

const OPTICAL_MODE_BY_CODE = Object.freeze({ 1: "none", 2: "photonic_planning_only", 3: "optical_io_awareness" });

function modeForNeed(need) {
  const needCode = need === "topology_aware" ? 1
    : need === "high_bandwidth" ? 2
      : need === "data_movement" ? 3
        : need === "none" ? 4
          : need === "unknown" ? 5
            : 0;
  return OPTICAL_MODE_BY_CODE[gpuOpticalWasm.opticalModeCode(needCode)] ?? "none";
}

function invalidOpticalPlan(extra = []) {
  return freezeOpticalPlan({
    schemaVersion: "galerina.compute.optical-plan.v0.2",
    need: "unknown",
    recommendedMode: "none",
    fallback: cpuOpticalFallback("workload_invalid"),
    diagnostics: [
      opticalDiag("Galerina_OPTICAL_WORKLOAD_INVALID", "Workload invalid for optical planning.", "workload"),
      opticalDiag("Galerina_OPTICAL_NOT_ADMITTED", "Optical/photonic backend not admitted under v1 freeze."),
      opticalDiag("Galerina_OPTICAL_CPU_FALLBACK", "CPU fallback required (optical not executable)."),
      ...extra,
    ],
  });
}

const OPTICAL_REASON_BY_CODE = Object.freeze({ 1: "no_optical_need", 2: "optical_not_admitted", 3: "sensitive_data", 4: "network_disallowed" });

export function buildOpticalPlan(workload) {
  try {
    const structural = validateComputeWorkload(workload);
    if (gpuOpticalWasm.structuralValidityVerdictK3(bit(structural.length > 0)) !== 1) {
      return invalidOpticalPlan(structural);
    }

    const need = estimateOpticalNeed(workload);
    const diagnostics = [
      opticalDiag("Galerina_OPTICAL_NOT_ADMITTED", "Optical/photonic backend not admitted under v1 freeze."),
      opticalDiag("Galerina_OPTICAL_CPU_FALLBACK", "CPU fallback required (optical not executable)."),
    ];
    const needNone = need === "none";
    let reasonCode = gpuOpticalWasm.opticalInitialReasonCode(bit(needNone));

    if (needNone) {
      diagnostics.push(opticalDiag("Galerina_OPTICAL_NO_NEED", "No optical need estimated for this workload."));
    }

    if (workload.dataShape.sensitive) {
      reasonCode = 3;
      diagnostics.push(
        opticalDiag("Galerina_OPTICAL_SENSITIVE", "Sensitive data refused on optical planning path.", "dataShape.sensitive"),
      );
    }

    const networkDiagnostic = gpuOpticalWasm.opticalNetworkDiagnosticK3(bit(!workload.deployment.networkAllowed), bit(needNone)) === 1;
    if (networkDiagnostic) {
      diagnostics.push(
        opticalDiag("Galerina_OPTICAL_NETWORK_DISALLOWED", "Deployment disallows network; optical path stays planning-only.", "deployment.networkAllowed"),
      );
    }
    if (gpuOpticalWasm.opticalNetworkReasonOverrideK3(bit(networkDiagnostic), reasonCode) === 1) {
      reasonCode = 4;
    }

    const reason = OPTICAL_REASON_BY_CODE[reasonCode] ?? "optical_not_admitted";
    const finalReason = gpuOpticalWasm.opticalFinalReasonCode(reasonCode) === 1 ? "explicit_cpu_fallback" : reason;
    return freezeOpticalPlan({
      schemaVersion: "galerina.compute.optical-plan.v0.2",
      need,
      recommendedMode: modeForNeed(need),
      fallback: cpuOpticalFallback(finalReason),
      diagnostics,
    });
  } catch {
    return invalidOpticalPlan();
  }
}

// ---------------------------------------------------------------------------
// Scheduler / planner responsibilities and compute audit event shapes
// ---------------------------------------------------------------------------

export const SCHEDULER_RESPONSIBILITIES = Object.freeze([
  "thermal_balancing",
  "queue_depth",
  "fairness",
  "fallback",
]);

export const PLANNER_RESPONSIBILITIES = Object.freeze([
  "parallelism",
  "memory",
  "energy_cost",
  "backend_suitability",
]);

export const COMPUTE_AUDIT_EVENT_KINDS = Object.freeze([
  "planner",
  "scheduler",
  "fallback",
  "distributed_execution",
]);

export const COMPUTE_AUDIT_SCHEMA_VERSION = "galerina.compute.audit-event.v0.1";

export const COMPUTE_AUDIT_OUTCOMES = Object.freeze([
  "planned",
  "refused",
  "fallback_selected",
  "not_admitted",
]);

function isPlainExact(input, fields) {
  try {
    if (typeof input !== "object" || input === null || Array.isArray(input)) return undefined;
    const proto = Object.getPrototypeOf(input);
    if (proto !== Object.prototype && proto !== null) return undefined;
    const keys = Reflect.ownKeys(input);
    if (keys.length !== fields.length) return undefined;
    const out = Object.create(null);
    for (const field of fields) {
      const descriptor = Object.getOwnPropertyDescriptor(input, field);
      if (descriptor === undefined || !("value" in descriptor) || descriptor.enumerable !== true) return undefined;
      out[field] = descriptor.value;
    }
    return out;
  } catch {
    return undefined;
  }
}

const auditDiag = (code, message, path) =>
  Object.freeze({
    code,
    severity: "error",
    message,
    ...(path === undefined ? {} : { path }),
  });

export function isSchedulerResponsibility(value) {
  return typeof value === "string" && SCHEDULER_RESPONSIBILITIES.includes(value);
}

export function isPlannerResponsibility(value) {
  return typeof value === "string" && PLANNER_RESPONSIBILITIES.includes(value);
}

export function isComputeAuditEventKind(value) {
  return typeof value === "string" && COMPUTE_AUDIT_EVENT_KINDS.includes(value);
}

export function isComputeAuditOutcome(value) {
  return typeof value === "string" && COMPUTE_AUDIT_OUTCOMES.includes(value);
}

export function validateSchedulerResponsibilityClaim(input) {
  const v = isPlainExact(input, ["name", "availability"]);
  if (governanceWasm.exactShapeVerdictK3(bit(v !== undefined)) !== 1) {
    return [auditDiag("Galerina_COMPUTE_SCHEDULER_CLAIM_SHAPE", "Scheduler responsibility claim is not the exact closed contract.")];
  }
  const out = [];
  if (!isSchedulerResponsibility(v.name)) {
    out.push(auditDiag("Galerina_COMPUTE_SCHEDULER_UNKNOWN", "Scheduler responsibility name is not admitted.", "name"));
  }
  if (governanceWasm.responsibilityAvailabilityVerdictK3(bit(callByteClassifier(tokenWasm, "classifyResponsibilityAvailabilityCode", v.availability, 0) > 0)) !== 1) {
    out.push(auditDiag("Galerina_COMPUTE_SCHEDULER_AVAILABILITY", "Scheduler responsibility availability is not admitted.", "availability"));
  }
  return Object.freeze(out);
}

export function validatePlannerResponsibilityClaim(input) {
  const v = isPlainExact(input, ["name", "availability"]);
  if (governanceWasm.exactShapeVerdictK3(bit(v !== undefined)) !== 1) {
    return [auditDiag("Galerina_COMPUTE_PLANNER_CLAIM_SHAPE", "Planner responsibility claim is not the exact closed contract.")];
  }
  const out = [];
  if (!isPlannerResponsibility(v.name)) {
    out.push(auditDiag("Galerina_COMPUTE_PLANNER_UNKNOWN", "Planner responsibility name is not admitted.", "name"));
  }
  if (governanceWasm.responsibilityAvailabilityVerdictK3(bit(callByteClassifier(tokenWasm, "classifyResponsibilityAvailabilityCode", v.availability, 0) > 0)) !== 1) {
    out.push(auditDiag("Galerina_COMPUTE_PLANNER_AVAILABILITY", "Planner responsibility availability is not admitted.", "availability"));
  }
  return Object.freeze(out);
}

const SUBJECT_BY_KIND = Object.freeze({
  planner: PLANNER_RESPONSIBILITIES,
  scheduler: SCHEDULER_RESPONSIBILITIES,
  fallback: Object.freeze(["cpu_fallback", "explicit_cpu_fallback", "not_admitted"]),
  distributed_execution: Object.freeze(["distributed_compute", "not_admitted"]),
});

export function validateComputeAuditEventShape(input) {
  const v = isPlainExact(input, ["schemaVersion", "kind", "subject", "outcome"]);
  if (governanceWasm.exactShapeVerdictK3(bit(v !== undefined)) !== 1) {
    return [auditDiag("Galerina_COMPUTE_AUDIT_SHAPE", "Compute audit event is not the exact closed contract.")];
  }
  const out = [];
  if (callTwoStringEqualK3(v.schemaVersion, COMPUTE_AUDIT_SCHEMA_VERSION) !== 1) {
    out.push(auditDiag("Galerina_COMPUTE_AUDIT_VERSION", "Compute audit event schemaVersion is not admitted.", "schemaVersion"));
  }
  if (!isComputeAuditEventKind(v.kind)) {
    out.push(auditDiag("Galerina_COMPUTE_AUDIT_KIND", "Compute audit event kind is not admitted.", "kind"));
  }
  if (!isComputeAuditOutcome(v.outcome)) {
    out.push(auditDiag("Galerina_COMPUTE_AUDIT_OUTCOME", "Compute audit event outcome is not admitted.", "outcome"));
  }
  const kindKnown = isComputeAuditEventKind(v.kind);
  const subjectIsString = typeof v.subject === "string";
  const subjectAllowed = kindKnown && subjectIsString && SUBJECT_BY_KIND[v.kind].includes(v.subject);
  if (governanceWasm.auditSubjectVerdictK3(bit(kindKnown), bit(subjectIsString), bit(subjectAllowed)) !== 1) {
    out.push(auditDiag("Galerina_COMPUTE_AUDIT_SUBJECT", "Compute audit event subject is not admitted for its kind.", "subject"));
  }
  return Object.freeze(out);
}

export function buildComputeAuditEvent(input) {
  const diagnostics = validateComputeAuditEventShape(input);
  if (governanceWasm.auditBuildVerdictK3(bit(diagnostics.length > 0)) !== 1) {
    return Object.freeze({ ok: false, diagnostics });
  }
  const v = input;
  return Object.freeze({
    ok: true,
    event: Object.freeze({
      schemaVersion: COMPUTE_AUDIT_SCHEMA_VERSION,
      kind: v.kind,
      subject: v.subject,
      outcome: v.outcome,
    }),
  });
}

export function defaultSchedulerResponsibilityClaims() {
  return Object.freeze(
    SCHEDULER_RESPONSIBILITIES.map((name) => Object.freeze({ name, availability: "planning_only" })),
  );
}

export function defaultPlannerResponsibilityClaims() {
  return Object.freeze(
    PLANNER_RESPONSIBILITIES.map((name) => Object.freeze({ name, availability: "planning_only" })),
  );
}

// ---------------------------------------------------------------------------
// Specialist hardware taxonomy
// ---------------------------------------------------------------------------

export const SPECIALIST_HARDWARE_CLASSES = Object.freeze([
  "cpu",
  "gpu",
  "npu",
  "tpu",
  "vpu",
  "fpga",
  "asic",
]);

export const V1_ACTIVE_SPECIALIST_CLASSES = Object.freeze(["cpu"]);

export function isSpecialistHardwareClass(value) {
  return callByteClassifier(tokenWasm, "classifySpecialistHardwareClassCode", value, 0) > 0;
}

export function isV1ActiveSpecialistClass(value) {
  return callByteClassifier(tokenWasm, "classifySpecialistHardwareClassCode", value, 0) === 1;
}

export function validateSpecialistHardwareTarget(value, path = "target") {
  const out = [];
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return [auditDiag("Galerina_COMPUTE_SPECIALIST_TARGET_INVALID", "Specialist hardware target must be a plain record.", path)];
  }
  const t = value;
  for (const key of Object.keys(t)) {
    if (!["schema", "id", "hardwareClass", "vendor", "availability", "maxDataSensitivity", "auditRequired", "features"].includes(key)) {
      out.push(auditDiag("Galerina_COMPUTE_SPECIALIST_FIELD_UNKNOWN", "Specialist hardware targets may only carry known fields.", path));
      break;
    }
  }
  if (callTwoStringEqualK3(t.schema, "galerina.compute.specialist-hardware.v1") !== 1) {
    out.push(auditDiag("Galerina_COMPUTE_SPECIALIST_SCHEMA_INVALID", "schema must be galerina.compute.specialist-hardware.v1.", `${path}.schema`));
  }
  if (callByteValidator(tokenWasm, "isSpecialistIdK3", t.id) !== 1) {
    out.push(auditDiag("Galerina_COMPUTE_SPECIALIST_ID_INVALID", "id must be a short dotted identifier.", `${path}.id`));
  }
  const classCode = callByteClassifier(tokenWasm, "classifySpecialistHardwareClassCode", t.hardwareClass, 0);
  if (classCode === 0) {
    out.push(auditDiag("Galerina_COMPUTE_SPECIALIST_CLASS_INVALID", `hardwareClass must be one of: ${SPECIALIST_HARDWARE_CLASSES.join(", ")}.`, `${path}.hardwareClass`));
  }
  if (callByteValidator(tokenWasm, "isSpecialistVendorK3", t.vendor) !== 1) {
    out.push(auditDiag("Galerina_COMPUTE_SPECIALIST_VENDOR_INVALID", "vendor must be a short identifier.", `${path}.vendor`));
  }
  const availCode = callByteClassifier(tokenWasm, "classifyAvailabilityCode", t.availability, 0);
  if (availCode === 0) {
    out.push(auditDiag("Galerina_COMPUTE_SPECIALIST_AVAILABILITY_INVALID", "availability must be available|planning_only|unavailable|unknown.", `${path}.availability`));
  }
  if (t.auditRequired !== true) {
    out.push(auditDiag("Galerina_COMPUTE_SPECIALIST_AUDIT_REQUIRED", "auditRequired must be true.", `${path}.auditRequired`));
  }
  if (t.maxDataSensitivity !== undefined) {
    if (callByteClassifier(tokenWasm, "classifySensitivityRankK3", t.maxDataSensitivity, -1) < 0) {
      out.push(auditDiag("Galerina_COMPUTE_SPECIALIST_SENSITIVITY_INVALID", "maxDataSensitivity is not a known sensitivity.", `${path}.maxDataSensitivity`));
    }
  }
  if (!Array.isArray(t.features) || t.features.some((f) => callByteValidator(tokenWasm, "isSpecialistFeatureK3", f) !== 1)) {
    out.push(auditDiag("Galerina_COMPUTE_SPECIALIST_FEATURES_INVALID", "features must be an array of short identifiers.", `${path}.features`));
  } else if (new Set(t.features).size !== t.features.length) {
    out.push(auditDiag("Galerina_COMPUTE_SPECIALIST_FEATURES_INVALID", "features must be unique.", `${path}.features`));
  }
  const classKnown = classCode > 0;
  const freeze = governanceWasm.specialistFreezeVerdictK3(
    bit(availCode === 1),
    bit(classKnown),
    bit(classCode === 1),
  );
  if (freeze !== -1) {
    out.push(auditDiag("Galerina_COMPUTE_SPECIALIST_V1_FREEZE", "Non-CPU specialist hardware may not claim availability \"available\" under the v1 freeze.", `${path}.availability`));
  }
  return out;
}

export function specialistTargetAllowsSensitivity(target, sensitivity) {
  const targetValid = validateSpecialistHardwareTarget(target).length === 0;
  const maxDeclared = targetValid && target.maxDataSensitivity !== undefined;
  const reqRank = callByteClassifier(tokenWasm, "classifySensitivityRankK3", sensitivity, -1);
  const maxRank = maxDeclared
    ? callByteClassifier(tokenWasm, "classifySensitivityRankK3", target.maxDataSensitivity, -1)
    : -1;
  return numericWasm.specialistSensitivityAllowRankK3(bit(targetValid), bit(maxDeclared), reqRank, maxRank) === 1;
}

export function freezeSpecialistHardwareTarget(input) {
  return Object.freeze({
    schema: "galerina.compute.specialist-hardware.v1",
    id: input.id,
    hardwareClass: input.hardwareClass,
    vendor: input.vendor,
    availability: input.availability,
    ...(input.maxDataSensitivity === undefined ? {} : { maxDataSensitivity: input.maxDataSensitivity }),
    auditRequired: true,
    features: Object.freeze([...input.features]),
  });
}

// ---------------------------------------------------------------------------
// HOLD pin (quantum never admitted)
// ---------------------------------------------------------------------------

export const CORE_COMPUTE_HOLD_PIN_SCHEMA = "galerina.core-compute.hold-pin.v1";

export const CORE_COMPUTE_HOLD_TOPICS = Object.freeze([
  "quantum-target",
  "quantum-planning-rules",
  "quantum-execution",
]);

function isPlainDataObject(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function hasAuthorityField(value, depth) {
  if (numericWasm.holdDepthExceededK3(depth) === 1 || value === null || typeof value !== "object") return false;
  for (const key of Reflect.ownKeys(value)) {
    if (typeof key === "string" && callByteValidator(tokenWasm, "isAuthorityKeyK3", key) === 1) return true;
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (descriptor === undefined || !("value" in descriptor)) return true;
    if (hasAuthorityField(descriptor.value, depth + 1)) return true;
  }
  return false;
}

function refusal(code) {
  return Object.freeze({
    kind: "REFUSED",
    code,
    authorityReleased: false,
    admissionAuthority: false,
  });
}

export function prepareCoreComputeHoldRequest(input) {
  const authority = hasAuthorityField(input, 0);
  const plain = authority ? false : isPlainDataObject(input);
  const topic = plain ? input.topic : undefined;
  const topicKnown = callByteValidator(tokenWasm, "isHoldTopicK3", topic) === 1;
  const decision = governanceWasm.holdRequestDecisionCode(bit(authority), bit(plain), bit(topicKnown));
  if (decision === 3) {
    return Object.freeze({
      kind: "CORE_COMPUTE_HOLD_REQUEST",
      schema: CORE_COMPUTE_HOLD_PIN_SCHEMA,
      status: "REQUESTED_NOT_ADMITTED",
      topic,
      requires: Object.freeze({
        ownerDecision: true,
        ownerV1ShipDecision: true,
      }),
      authorityReleased: false,
      admissionAuthority: false,
    });
  }
  if (decision === 1) return refusal("COMPUTE_HOLD_REQUEST_AUTHORITY_FIELD_PRESENT");
  return refusal("COMPUTE_HOLD_REQUEST_MALFORMED");
}

export function admitQuantumRuntimeTarget(_input) {
  governanceWasm.quantumHoldRefusalK3();
  return refusal("COMPUTE_QUANTUM_TARGET_FORBIDDEN");
}

export function implementQuantumPlanningRules(_input) {
  governanceWasm.quantumHoldRefusalK3();
  return refusal("COMPUTE_QUANTUM_PLANNING_FORBIDDEN");
}

export function executeQuantumCompute(_input) {
  governanceWasm.quantumHoldRefusalK3();
  return refusal("COMPUTE_QUANTUM_EXECUTION_FORBIDDEN");
}

// ---------------------------------------------------------------------------
// RD-0855 alternative-plan planning (proposal only)
// ---------------------------------------------------------------------------

export const RD0855_PLAN_SCHEMA = "galerina.compute.rd0855-alternative-plan.v1";
export const ADMITTED_TRIT_WIDTHS_V1 = Object.freeze([1, 32, 64, 256]);
export const FALLBACK_TIER_ORDER = Object.freeze([
  "requested-width",
  "k3-trit",
  "binary-same-semantics",
]);
export const PERMITTED_PLAN_REASONS = Object.freeze([
  "unavailable",
  "incompatible",
]);
export const TERMINAL_PLAN_SKIP_CLASSES = Object.freeze([
  "deny",
  "revoked",
  "invalid_evidence",
  "stale_evidence",
  "unknown_outcome",
  "partial_effect",
  "cleanup_failure",
  "effect_occurred",
  "degraded_semantics",
  "different_two_valued_algorithm",
  "task_policy_substitution",
]);
export const ELIGIBLE_PLAN_SKIP_CLASSES = Object.freeze([
  "unavailable",
  "incompatible",
  "unregistered_width",
]);
export const TASK_POLICY_ISSUER = "OWNER-REVISIT";
export const COORDINATOR_PACKAGE = "OWNER-REVISIT";
export const ALTERNATIVE_ATTEMPT_BUDGET_OWNER = "OWNER-REVISIT";

const refuse = (code, message, path) => Object.freeze({ code, severity: "error", message, path });
const isPositiveInt = (value) => {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) return false;
  return isSafeI64(value) ? numericWasm.positiveInt64VerdictK3(1, BigInt(value)) === 1 : value > 0;
};
const isNonNegativeInt = (value) => {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) return false;
  return isSafeI64(value) ? numericWasm.nonNegativeInt64VerdictK3(1, BigInt(value)) === 1 : value >= 0;
};
const isNonEmptyString = (value) => isNonBlankWasmK3(value) === 1;
const PLAN_SKIP_CLASSES = Object.freeze([
  "unavailable",
  "incompatible",
  "deny",
  "revoked",
  "invalid_evidence",
  "stale_evidence",
  "unknown_outcome",
  "partial_effect",
  "cleanup_failure",
  "effect_occurred",
  "degraded_semantics",
  "different_two_valued_algorithm",
  "task_policy_substitution",
  "unregistered_width",
  "binary_step_unresolved",
  "binary_while_k3_runnable",
  "budget_exhausted",
  "deadline_exceeded",
  "resource_exhausted",
  "cyclic_chain",
  "skip_class_required",
]);
const isPlanSkipClass = (value) => callByteClassifier(tokenWasm, "classifyPlanSkipClassCode", value, 0) > 0;

export const DEFAULT_TASK_ATTEMPT_BUDGET = Object.freeze({
  maxAttempts: 2,
  deadlineMs: 10_000,
  cpuMs: 5_000,
  memoryBytes: 256 * 1024 * 1024,
  acceleratorMs: 0,
});
export const DEFAULT_TASK_ATTEMPT_USAGE = Object.freeze({
  attemptsAlready: 0,
  elapsedMs: 0,
  cpuMs: 0,
  memoryBytes: 0,
  acceleratorMs: 0,
});

const base = {
  schema: RD0855_PLAN_SCHEMA,
  executable: false,
  authorityReleased: false,
  slideAdmission: "not-evaluated",
  vokDecision: "not-evaluated",
  taskPolicyIssuer: TASK_POLICY_ISSUER,
  coordinatorPackage: COORDINATOR_PACKAGE,
  budgetOwner: ALTERNATIVE_ATTEMPT_BUDGET_OWNER,
};

function decisionRefuse(linkedAttemptId, proposedPlanId, keptRefusal, diagnostics) {
  return Object.freeze({
    ...base,
    status: "REFUSED",
    proposedTier: "",
    proposedPlanId,
    linkedAttemptId,
    keptRefusal,
    diagnostics: Object.freeze([...diagnostics]),
  });
}

function decisionPropose(proposedTier, proposedPlanId, linkedAttemptId) {
  return Object.freeze({
    ...base,
    status: "PROPOSED",
    proposedTier,
    proposedPlanId,
    linkedAttemptId,
    keptRefusal: "",
    diagnostics: Object.freeze([]),
  });
}

export function validateTaskAttemptBudget(budget) {
  const d = [];
  if (!isPositiveInt(budget.maxAttempts)) {
    d.push(refuse("Galerina_COMPUTE_REPLAN_BUDGET_INVALID", "Attempt budget maxAttempts must be a positive safe integer.", "maxAttempts"));
  }
  if (!isPositiveInt(budget.deadlineMs)) {
    d.push(refuse("Galerina_COMPUTE_REPLAN_DEADLINE_INVALID", "Attempt budget deadlineMs must be a positive safe integer.", "deadlineMs"));
  }
  if (!isPositiveInt(budget.cpuMs)) {
    d.push(refuse("Galerina_COMPUTE_REPLAN_CPU_BUDGET_INVALID", "Attempt budget cpuMs must be a positive safe integer.", "cpuMs"));
  }
  if (!isPositiveInt(budget.memoryBytes)) {
    d.push(refuse("Galerina_COMPUTE_REPLAN_MEMORY_BUDGET_INVALID", "Attempt budget memoryBytes must be a positive safe integer.", "memoryBytes"));
  }
  if (!isNonNegativeInt(budget.acceleratorMs)) {
    d.push(refuse("Galerina_COMPUTE_REPLAN_ACCELERATOR_BUDGET_INVALID", "Attempt budget acceleratorMs must be a non-negative safe integer.", "acceleratorMs"));
  }
  return Object.freeze(d);
}

export function classifyPlanSkip(request) {
  const policyMismatch = callTwoStringEqualK3(request.proposedTaskPolicyId, request.admittedTaskPolicyId) !== 1;
  const code = governanceWasm.rd0855SkipClassCode(
    bit(request.effectOccurred),
    bit(policyMismatch),
    bit(isPlanSkipClass(request.skipClass)),
  );
  if (code === 1) return "effect_occurred";
  if (code === 2) return "task_policy_substitution";
  if (code === 4) return request.skipClass;
  return "skip_class_required";
}

export function proposeAlternativePlan(request) {
  const linked = isNonEmptyString(request.refusedAttemptId) ? request.refusedAttemptId : "";
  const planId = isNonEmptyString(request.proposedPlanId) ? request.proposedPlanId : "";
  if (!isNonEmptyString(request.taskId)) {
    return decisionRefuse(linked, planId, "task-id", [
      refuse("Galerina_COMPUTE_REPLAN_TASK_ID", "taskId must be a non-empty string.", "taskId"),
    ]);
  }
  if (!isNonEmptyString(request.admittedTaskPolicyId) || !isNonEmptyString(request.proposedTaskPolicyId)) {
    return decisionRefuse(linked, planId, "task-policy", [
      refuse("Galerina_COMPUTE_REPLAN_TASK_POLICY", "Admitted and proposed task-policy ids must be non-empty strings.", "admittedTaskPolicyId"),
    ]);
  }
  if (callTwoStringEqualK3(request.proposedTaskPolicyId, request.admittedTaskPolicyId) !== 1) {
    return decisionRefuse(linked, planId, "task_policy_substitution", [
      refuse("Galerina_COMPUTE_REPLAN_POLICY_SUBSTITUTION", "An alternative plan must reuse the unchanged admitted task policy.", "proposedTaskPolicyId"),
    ]);
  }
  if (!isNonEmptyString(request.refusedAttemptId) || !isNonEmptyString(request.proposedPlanId)) {
    return decisionRefuse(linked, planId, "plan-identity", [
      refuse("Galerina_COMPUTE_REPLAN_PLAN_IDENTITY", "refusedAttemptId and proposedPlanId must be non-empty strings.", "proposedPlanId"),
    ]);
  }
  if (!Array.isArray(request.priorAttemptIds) || request.priorAttemptIds.some((id) => !isNonEmptyString(id))) {
    return decisionRefuse(linked, planId, "prior-attempts", [
      refuse("Galerina_COMPUTE_REPLAN_PRIOR_ATTEMPTS", "priorAttemptIds must be a list of non-empty strings.", "priorAttemptIds"),
    ]);
  }
  const requestedTierCode = callByteClassifier(tokenWasm, "classifyFallbackTierCode", request.requestedTier, 0);
  const proposedTierCode = callByteClassifier(tokenWasm, "classifyFallbackTierCode", request.proposedTier, 0);
  if (requestedTierCode === 0 || proposedTierCode === 0) {
    return decisionRefuse(linked, planId, "tier", [
      refuse("Galerina_COMPUTE_REPLAN_TIER", "Fallback tier must be requested-width, k3-trit or binary-same-semantics.", "proposedTier"),
    ]);
  }
  const binarySemanticsCode = callByteClassifier(tokenWasm, "classifyBinarySemanticsCode", request.binarySemantics, 0);
  if (binarySemanticsCode === 0) {
    return decisionRefuse(linked, planId, "binary-semantics", [
      refuse("Galerina_COMPUTE_REPLAN_BINARY_SEMANTICS", "binarySemantics must be same, degraded or different-two-valued.", "binarySemantics"),
    ]);
  }
  if (typeof request.effectOccurred !== "boolean" || typeof request.k3TritRunnable !== "boolean" || typeof request.k3TritUnprocessable !== "boolean") {
    return decisionRefuse(linked, planId, "skip_class_required", [
      refuse("Galerina_COMPUTE_REPLAN_FLAGS", "effectOccurred, k3TritRunnable and k3TritUnprocessable must be booleans.", "effectOccurred"),
    ]);
  }
  if (governanceWasm.rd0855K3StateConflictK3(bit(request.k3TritRunnable), bit(request.k3TritUnprocessable)) !== -1) {
    return decisionRefuse(linked, planId, "skip_class_required", [
      refuse("Galerina_COMPUTE_REPLAN_K3_STATE", "K3 Trit cannot be both runnable and unprocessable.", "k3TritRunnable"),
    ]);
  }
  const budgetDiags = validateTaskAttemptBudget(request.budget);
  if (budgetDiags.length > 0) {
    return decisionRefuse(linked, planId, "budget", budgetDiags);
  }
  const usage = request.usage;
  if (!isNonNegativeInt(usage.attemptsAlready)
    || !isNonNegativeInt(usage.elapsedMs)
    || !isNonNegativeInt(usage.cpuMs)
    || !isNonNegativeInt(usage.memoryBytes)
    || !isNonNegativeInt(usage.acceleratorMs)) {
    return decisionRefuse(linked, planId, "usage", [
      refuse("Galerina_COMPUTE_REPLAN_USAGE_INVALID", "Attempt usage must use non-negative safe integers.", "usage"),
    ]);
  }
  const attemptsExhausted = (isSafeI64(usage.attemptsAlready) && isSafeI64(request.budget.maxAttempts))
    ? numericWasm.rd0855BudgetExhaustedK3(1, toI64(usage.attemptsAlready), 1, toI64(request.budget.maxAttempts)) === 1
    : usage.attemptsAlready >= request.budget.maxAttempts;
  if (attemptsExhausted) {
    return decisionRefuse(linked, planId, "budget_exhausted", [
      refuse("Galerina_COMPUTE_REPLAN_BUDGET_EXHAUSTED", "No remaining alternative attempts for this task.", "maxAttempts"),
    ]);
  }
  const deadlineExceeded = (isSafeI64(usage.elapsedMs) && isSafeI64(request.budget.deadlineMs))
    ? numericWasm.rd0855BudgetExhaustedK3(1, toI64(usage.elapsedMs), 1, toI64(request.budget.deadlineMs)) === 1
    : usage.elapsedMs >= request.budget.deadlineMs;
  if (deadlineExceeded) {
    return decisionRefuse(linked, planId, "deadline_exceeded", [
      refuse("Galerina_COMPUTE_REPLAN_DEADLINE", "The shared task deadline has already elapsed.", "deadlineMs"),
    ]);
  }
  const cpuExceeded = (isSafeI64(usage.cpuMs) && isSafeI64(request.budget.cpuMs))
    ? numericWasm.rd0855ResourceLimitExceededK3(1, toI64(usage.cpuMs), 1, toI64(request.budget.cpuMs)) === 1
    : usage.cpuMs > request.budget.cpuMs;
  const memExceeded = (isSafeI64(usage.memoryBytes) && isSafeI64(request.budget.memoryBytes))
    ? numericWasm.rd0855ResourceLimitExceededK3(1, toI64(usage.memoryBytes), 1, toI64(request.budget.memoryBytes)) === 1
    : usage.memoryBytes > request.budget.memoryBytes;
  const accExceeded = (isSafeI64(usage.acceleratorMs) && isSafeI64(request.budget.acceleratorMs))
    ? numericWasm.rd0855ResourceLimitExceededK3(1, toI64(usage.acceleratorMs), 1, toI64(request.budget.acceleratorMs)) === 1
    : usage.acceleratorMs > request.budget.acceleratorMs;
  if (governanceWasm.rd0855ResourceExhaustedK3(bit(cpuExceeded), bit(memExceeded), bit(accExceeded)) !== -1) {
    return decisionRefuse(linked, planId, "resource_exhausted", [
      refuse("Galerina_COMPUTE_REPLAN_RESOURCE_EXHAUSTED", "Shared CPU, memory or accelerator budget is exhausted.", "usage"),
    ]);
  }
  if (governanceWasm.rd0855CyclicChainK3(
    bit(callTwoStringEqualK3(request.proposedPlanId, request.refusedAttemptId) === 1),
    bit(request.priorAttemptIds.some((id) => callTwoStringEqualK3(id, request.proposedPlanId) === 1)),
  ) !== -1) {
    return decisionRefuse(linked, planId, "cyclic_chain", [
      refuse("Galerina_COMPUTE_REPLAN_CYCLIC", "A cyclic alternative-plan chain refuses.", "proposedPlanId"),
    ]);
  }
  if (!isPositiveInt(request.requestedTritWidth)) {
    return decisionRefuse(linked, planId, "unregistered_width", [
      refuse("Galerina_COMPUTE_REPLAN_WIDTH_INVALID", "Requested trit-width must be a positive safe integer.", "requestedTritWidth"),
    ]);
  }
  if (!isPositiveInt(request.proposedTritWidth)) {
    return decisionRefuse(linked, planId, "unregistered_width", [
      refuse("Galerina_COMPUTE_REPLAN_WIDTH_INVALID", "Proposed trit-width must be a positive safe integer.", "proposedTritWidth"),
    ]);
  }
  const propWidthI64 = isSafeI64(request.proposedTritWidth);
  const tierGate = numericWasm.rd0855ProposedTierGateCode(proposedTierCode, bit(propWidthI64), toI64(request.proposedTritWidth));
  if (tierGate === 1) {
    return decisionRefuse(linked, planId, "unregistered_width", [
      refuse("Galerina_COMPUTE_REPLAN_WIDTH_UNREGISTERED", "Proposed trit-width is not an admitted v1 execution profile.", "proposedTritWidth"),
    ]);
  }
  const skip = classifyPlanSkip(request);
  const skipCode = callByteClassifier(tokenWasm, "classifyPlanSkipClassCode", skip, 0);
  const eligibility = governanceWasm.rd0855SkipEligibilityCode(
    bit(skipCode === 1),
    bit(skipCode === 2),
  );
  if (eligibility !== 2) {
    if (eligibility === 1) {
      return decisionRefuse(linked, planId, skip, [
        refuse("Galerina_COMPUTE_REPLAN_TERMINAL", "Terminal skip keeps the original typed refusal and never becomes retry permission.", "skipClass"),
      ]);
    }
    return decisionRefuse(linked, planId, skip, [
      refuse("Galerina_COMPUTE_REPLAN_NOT_ELIGIBLE", "Only authenticated pre-effect unavailability, incompatibility or an unregistered requested width may propose an alternative.", "skipClass"),
    ]);
  }
  if (tierGate === 2) {
    return decisionRefuse(linked, planId, "tier", [
      refuse("Galerina_COMPUTE_REPLAN_NOT_ALTERNATIVE", "The requested-width tier is the original attempt, not an alternative plan.", "proposedTier"),
    ]);
  }
  if (tierGate === 3) {
    const k3Decision = numericWasm.rd0855K3TierDecisionCode(
      requestedTierCode,
      bit(request.k3TritRunnable),
      bit(request.k3TritUnprocessable),
      bit(propWidthI64),
      toI64(request.proposedTritWidth),
    );
    if (k3Decision === 1) {
      return decisionRefuse(linked, planId, "tier", [
        refuse("Galerina_COMPUTE_REPLAN_TIER_ORDER", "K3 Trit is the second tier and follows only a requested-width attempt.", "proposedTier"),
      ]);
    }
    if (k3Decision === 2) {
      return decisionRefuse(linked, planId, "skip_class_required", [
        refuse("Galerina_COMPUTE_REPLAN_K3_NOT_RUNNABLE", "A K3 Trit alternative is proposed only when that logic can run.", "k3TritRunnable"),
      ]);
    }
    if (k3Decision === 3) {
      return decisionRefuse(linked, planId, "unregistered_width", [
        refuse("Galerina_COMPUTE_REPLAN_K3_WIDTH", "Standard Galerina Trit (K3) uses admitted trit-width 1.", "proposedTritWidth"),
      ]);
    }
    return decisionPropose("k3-trit", request.proposedPlanId, request.refusedAttemptId);
  }
  const binDecision = numericWasm.rd0855BinaryTierDecisionCode(
    requestedTierCode,
    bit(request.k3TritRunnable),
    bit(request.k3TritUnprocessable),
    binarySemanticsCode,
  );
  if (binDecision === 1) {
    return decisionRefuse(linked, planId, "binary_while_k3_runnable", [
      refuse("Galerina_COMPUTE_REPLAN_BINARY_WHILE_K3_RUNNABLE", "Binary is proposed only after K3 Trit is authenticated as unprocessable.", "proposedTier"),
    ]);
  }
  if (binDecision === 2) {
    return decisionRefuse(linked, planId, "skip_class_required", [
      refuse("Galerina_COMPUTE_REPLAN_K3_STILL_PROCESSABLE", "Binary is proposed only after K3 Trit is authenticated as unprocessable.", "k3TritUnprocessable"),
    ]);
  }
  if (binDecision === 3) {
    return decisionRefuse(linked, planId, "degraded_semantics", [
      refuse("Galerina_COMPUTE_REPLAN_DEGRADED", "Degraded semantics refuse; an alternative must implement the same task semantics.", "binarySemantics"),
    ]);
  }
  if (binDecision === 4) {
    return decisionRefuse(linked, planId, "different_two_valued_algorithm", [
      refuse("Galerina_COMPUTE_REPLAN_DIFFERENT_ALGORITHM", "A different two-valued algorithm refuses; K3 still decides permission.", "binarySemantics"),
    ]);
  }
  if (binDecision === 5) {
    return decisionRefuse(linked, planId, "tier", [
      refuse("Galerina_COMPUTE_REPLAN_TIER_ORDER", "Binary same-semantics is the third tier and follows only an unprocessable K3 Trit attempt.", "proposedTier"),
    ]);
  }
  return decisionPropose("binary-same-semantics", request.proposedPlanId, request.refusedAttemptId);
}
