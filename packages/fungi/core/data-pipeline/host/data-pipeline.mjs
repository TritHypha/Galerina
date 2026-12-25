// data-pipeline.mjs - Thin ESM host adapter for Galerina data-pipeline (@galerina/data-pipeline, Product Packages Wave, Batch 2).
//
// Pure pipeline source-kind and saturation-behaviour vocabularies, blank-string trimming (full
// ECMAScript trim set), stage transform type equality, diagnostic warning-severity matching,
// positive/non-negative safe-integer bounds, positive finite bounds (retry backoff, batch delay,
// timeout budget), retry maxBackoff ordering, non-blocking block-timeout refusal, quarantine and
// batch-window validity, empty stage lists, typed stage flow, and the unquarantined-failure warning
// with its exact difference live in zero-import .fungi WASM modules under ../wasm/.
// Every Boolean branch condition observed by this adapter is decided by a WASM K3 policy
// (+1 holds, -1 does not hold, 0 UNKNOWN -> branch not taken, fail closed). Public API shapes,
// diagnostics, and edge-case semantics match archive-ts-packages/galerina-data-pipeline.
// This adapter has 0 imports from packages-ts/, 0 JS regexes, and 0 JS vocabulary tables/Sets.

import {
  wasm,
  b,
  isSafeI64,
  toI64,
  callByteValidator,
  callTwoStringEqualK3,
  isNonBlankWasmK3,
} from "./_k3.mjs";

export const wasmModules = Object.freeze({
  tokenValidators: wasm.tokenValidators,
  contractPolicy: wasm.contractPolicy,
});

const cp = wasm.contractPolicy;
const tv = wasm.tokenValidators;

// Route a host-observed condition through the WASM K3 policy. Only +1 takes the branch.
function k3if(condition) {
  return cp.conditionVerdictK3(b(condition)) === 1;
}

// Blank-after-trim decision for string inputs. Call sites evaluate the native
// `<expr>.trim()` themselves for non-strings so hostile-input TypeError messages
// keep the legacy receiver text (e.g. "policy.store.trim is not a function").
function isBlankString(value) {
  return isNonBlankWasmK3(value) !== 1;
}

// Set.prototype.has never coerces: non-string values are simply not members.
function vocabK3(fnName, value) {
  if (typeof value !== "string") return -1;
  return callByteValidator(tv, fnName, value);
}

function isPositiveSafeInteger(value) {
  return cp.isPositiveSafeI64K3(b(isSafeI64(value)), toI64(value)) === 1;
}

function isNonNegativeSafeInteger(value) {
  return cp.isNonNegativeSafeI64K3(b(isSafeI64(value)), toI64(value)) === 1;
}

function lengthIsZero(length) {
  return cp.isZeroLengthK3(b(isSafeI64(length)), toI64(length)) === 1;
}

// Legacy: !(v > 0) || !Number.isFinite(v). The `> 0` observation runs first, as in legacy.
function isPositiveFinite(value) {
  const greaterThanZero = value > 0;
  const finite = Number.isFinite(value);
  return cp.isPositiveFiniteK3(b(greaterThanZero), b(finite)) === 1;
}

// Legacy strict !== between two transform types. Strings compare in WASM (constant time);
// any non-string operand keeps native strict inequality (no coercion, reference semantics).
// SameValueZero membership, matching Set.prototype.has (NaN equals NaN, +0 equals -0).
// Used for declared stage-name bookkeeping only; this is not a vocabulary table.
function sameValueZeroIncludes(list, value) {
  for (const item of list) {
    if (item === value) return true;
    if (item !== item && value !== value) return true;
  }
  return false;
}

function isWarningSeverity(severity) {
  if (typeof severity !== "string") return false;
  return callByteValidator(tv, "isWarningSeverityK3", severity) === 1;
}

// Bounded streaming pipeline contracts: sources, transforms, batch windows,
// backpressure, checkpointing, retry, quarantine, budgets and reports.
//
// "Bounded" is the invariant, not a preference. Every stage must carry a
// positive backpressure bound (a pipeline with no maxInFlight is a memory
// balloon), retries must be finite, checkpoints must actually recur, and the
// whole pipeline runs inside explicit memory and time budgets.
function pipelineDiagnostic(code, severity, message, path) {
    return {
        code,
        severity,
        message,
        ...(path === undefined ? {} : { path }),
    };
}
export function validateBackpressurePolicy(policy, path = "backpressure") {
    const diagnostics = [];
    if (k3if(!isPositiveSafeInteger(policy.maxInFlight))) {
        diagnostics.push(pipelineDiagnostic("Galerina_DATA_PIPELINE_BACKPRESSURE_BOUND_REQUIRED", "error", "Backpressure requires a positive integer maxInFlight; an unbounded stage is unsafe.", `${path}.maxInFlight`));
    }
    if (k3if(vocabK3("isKnownSaturationBehaviourK3", policy.onSaturation) !== 1)) {
        diagnostics.push(pipelineDiagnostic("Galerina_DATA_PIPELINE_SATURATION_MODE_UNKNOWN", "error", `Saturation behaviour "${String(policy.onSaturation)}" is not a known behaviour.`, `${path}.onSaturation`));
    }
    if (k3if(vocabK3("isBlockSaturationK3", policy.onSaturation) === 1)) {
        if (k3if(!isPositiveSafeInteger(policy.blockTimeoutMs))) {
            diagnostics.push(pipelineDiagnostic("Galerina_DATA_PIPELINE_BLOCK_TIMEOUT_REQUIRED", "error", "Blocking saturation requires a positive safe-integer blockTimeoutMs bound.", `${path}.blockTimeoutMs`));
        }
    }
    else if (k3if(nonBlockingTimeoutUnexpected(policy) === 1)) {
        diagnostics.push(pipelineDiagnostic("Galerina_DATA_PIPELINE_BLOCK_TIMEOUT_UNEXPECTED", "error", "Non-blocking saturation must not declare an unused blockTimeoutMs field.", `${path}.blockTimeoutMs`));
    }
    return diagnostics;
}
// Legacy else-if: (onSaturation === "fail" || onSaturation === "shed_oldest") && Object.hasOwn(policy, "blockTimeoutMs").
// Object.hasOwn is only evaluated when the saturation arm is a known non-blocking arm, as in legacy.
function nonBlockingTimeoutUnexpected(policy) {
    const nonBlockingK3 = vocabK3("isNonBlockingSaturationK3", policy.onSaturation);
    if (nonBlockingK3 !== 1) {
        return cp.blockTimeoutUnexpectedK3(nonBlockingK3, 0);
    }
    return cp.blockTimeoutUnexpectedK3(nonBlockingK3, b(Object.hasOwn(policy, "blockTimeoutMs")));
}
export function validateCheckpointPolicy(policy, path = "checkpoint") {
    const diagnostics = [];
    if (k3if(!isPositiveSafeInteger(policy.intervalItems))) {
        diagnostics.push(pipelineDiagnostic("Galerina_DATA_PIPELINE_CHECKPOINT_INTERVAL_REQUIRED", "error", "Checkpoint policy requires a positive integer intervalItems; a checkpoint that never fires is no checkpoint.", `${path}.intervalItems`));
    }
    if (k3if((typeof policy.store === "string" ? isBlankString(policy.store) : policy.store.trim().length === 0))) {
        diagnostics.push(pipelineDiagnostic("Galerina_DATA_PIPELINE_CHECKPOINT_STORE_REQUIRED", "error", "Checkpoint policy requires a store reference.", `${path}.store`));
    }
    return diagnostics;
}
export function validateRetryPolicy(policy, path = "retry") {
    const diagnostics = [];
    // Infinite retries are an unbounded loop wearing an error handler's coat.
    if (k3if(!isPositiveSafeInteger(policy.maxAttempts))) {
        diagnostics.push(pipelineDiagnostic("Galerina_DATA_PIPELINE_RETRY_BOUND_REQUIRED", "error", "Retry policy requires a positive integer maxAttempts.", `${path}.maxAttempts`));
    }
    if (k3if(!isPositiveFinite(policy.backoffMs))) {
        diagnostics.push(pipelineDiagnostic("Galerina_DATA_PIPELINE_RETRY_BACKOFF_INVALID", "error", "Retry policy requires a positive finite backoffMs.", `${path}.backoffMs`));
    }
    else if (k3if(maxBackoffBelow(policy) === 1)) {
        diagnostics.push(pipelineDiagnostic("Galerina_DATA_PIPELINE_RETRY_BACKOFF_INVALID", "error", "Retry policy maxBackoffMs must be at least backoffMs.", `${path}.maxBackoffMs`));
    }
    return diagnostics;
}
// Legacy else-if: maxBackoffMs !== undefined && maxBackoffMs < backoffMs.
// The ordering comparison is only evaluated when maxBackoffMs is present, as in legacy.
function maxBackoffBelow(policy) {
    const present = policy.maxBackoffMs !== undefined;
    if (!present) {
        return cp.maxBackoffBelowK3(0, 0);
    }
    return cp.maxBackoffBelowK3(1, b(policy.maxBackoffMs < policy.backoffMs));
}
export function validateQuarantinePolicy(policy, path = "quarantine") {
    const diagnostics = [];
    if (k3if(quarantineInvalid(policy))) {
        diagnostics.push(pipelineDiagnostic("Galerina_DATA_PIPELINE_QUARANTINE_INVALID", "error", "Quarantine policy requires a destination and a positive integer maxItems.", path));
    }
    return diagnostics;
}
// Legacy: destination.trim().length === 0 || !isPositiveSafeInteger(maxItems).
// maxItems is only read when the destination is not blank, as in legacy short-circuit evaluation.
function quarantineInvalid(policy) {
    const blank = (typeof policy.destination === "string" ? isBlankString(policy.destination) : policy.destination.trim().length === 0);
    if (blank) {
        return cp.quarantineInvalidK3(1, 1) === 1;
    }
    const maxItemsK3 = cp.isPositiveSafeI64K3(b(isSafeI64(policy.maxItems)), toI64(policy.maxItems));
    return cp.quarantineInvalidK3(0, maxItemsK3) === 1;
}
export function validatePipelineStage(stage, path = "stage") {
    const diagnostics = [];
    if (k3if((typeof stage.name === "string" ? isBlankString(stage.name) : stage.name.trim().length === 0))) {
        diagnostics.push(pipelineDiagnostic("Galerina_DATA_PIPELINE_STAGE_NAME_REQUIRED", "error", "Pipeline stage requires a name.", `${path}.name`));
    }
    if (k3if(transformTypeBlank(stage))) {
        diagnostics.push(pipelineDiagnostic("Galerina_DATA_PIPELINE_TRANSFORM_TYPE_REQUIRED", "error", "Pipeline transform requires input and output types.", `${path}.transform`));
    }
    diagnostics.push(...validateBackpressurePolicy(stage.backpressure, `${path}.backpressure`));
    if (k3if(stage.batch !== undefined)) {
        if (k3if(batchBoundInvalid(stage.batch))) {
            diagnostics.push(pipelineDiagnostic("Galerina_DATA_PIPELINE_BATCH_BOUND_INVALID", "error", "Batch window requires positive maxItems and maxDelayMs bounds.", `${path}.batch`));
        }
    }
    if (k3if(stage.retry !== undefined)) {
        diagnostics.push(...validateRetryPolicy(stage.retry, `${path}.retry`));
    }
    return diagnostics;
}
// Legacy: inputType.trim().length === 0 || outputType.trim().length === 0.
// outputType is only read when inputType is not blank, as in legacy short-circuit evaluation.
function transformTypeBlank(stage) {
    const inputBlank = (typeof stage.transform.inputType === "string" ? isBlankString(stage.transform.inputType) : stage.transform.inputType.trim().length === 0);
    if (inputBlank) {
        return true;
    }
    return (typeof stage.transform.outputType === "string" ? isBlankString(stage.transform.outputType) : stage.transform.outputType.trim().length === 0);
}
// Legacy: !isPositiveSafeInteger(maxItems) || !(maxDelayMs > 0) || !Number.isFinite(maxDelayMs).
// maxDelayMs is only read when maxItems is a positive safe integer, as in legacy short-circuit evaluation.
function batchBoundInvalid(batch) {
    const maxItemsK3 = cp.isPositiveSafeI64K3(b(isSafeI64(batch.maxItems)), toI64(batch.maxItems));
    if (maxItemsK3 !== 1) {
        return cp.batchBoundInvalidK3(maxItemsK3, 1) === 1;
    }
    const greaterThanZero = batch.maxDelayMs > 0;
    const finite = Number.isFinite(batch.maxDelayMs);
    const delayK3 = cp.isPositiveFiniteK3(b(greaterThanZero), b(finite));
    return cp.batchBoundInvalidK3(maxItemsK3, delayK3) === 1;
}
export function validatePipelineDefinition(pipeline) {
    const diagnostics = [];
    if (k3if((typeof pipeline.name === "string" ? isBlankString(pipeline.name) : pipeline.name.trim().length === 0))) {
        diagnostics.push(pipelineDiagnostic("Galerina_DATA_PIPELINE_NAME_REQUIRED", "error", "Pipeline requires a name.", "name"));
    }
    if (k3if((typeof pipeline.source.name === "string" ? isBlankString(pipeline.source.name) : pipeline.source.name.trim().length === 0))) {
        diagnostics.push(pipelineDiagnostic("Galerina_DATA_PIPELINE_SOURCE_NAME_REQUIRED", "error", "Pipeline source requires a name.", "source.name"));
    }
    if (k3if(vocabK3("isKnownPipelineSourceKindK3", pipeline.source.kind) !== 1)) {
        diagnostics.push(pipelineDiagnostic("Galerina_DATA_PIPELINE_SOURCE_KIND_UNKNOWN", "error", `Pipeline source kind "${String(pipeline.source.kind)}" is not a known kind.`, "source.kind"));
    }
    if (k3if(lengthIsZero(pipeline.stages.length))) {
        diagnostics.push(pipelineDiagnostic("Galerina_DATA_PIPELINE_STAGES_REQUIRED", "error", "Pipeline requires at least one stage.", "stages"));
    }
    const stageNames = [];
    pipeline.stages.forEach((stage, index) => {
        diagnostics.push(...validatePipelineStage(stage, `stages.${index}`));
        if (k3if(sameValueZeroIncludes(stageNames, stage.name))) {
            diagnostics.push(pipelineDiagnostic("Galerina_DATA_PIPELINE_STAGE_DUPLICATE", "error", `Pipeline stage "${stage.name}" is declared more than once.`, `stages.${index}.name`));
        }
        stageNames.push(stage.name);
        // Typed flow: each stage must consume exactly what the previous stage
        // produces, or the pipeline is silently coercing data mid-stream.
        if (k3if(stageTypeMismatch(pipeline, stage, index))) {
            diagnostics.push(pipelineDiagnostic("Galerina_DATA_PIPELINE_STAGE_TYPE_MISMATCH", "error", `Stage "${stage.name}" consumes "${stage.transform.inputType}" but the previous stage produces "${pipeline.stages[index - 1].transform.outputType}".`, `stages.${index}.transform.inputType`));
        }
    });
    diagnostics.push(...validateCheckpointPolicy(pipeline.checkpoint));
    if (k3if(!isPositiveSafeInteger(pipeline.budgets.memoryBytes))) {
        diagnostics.push(pipelineDiagnostic("Galerina_DATA_PIPELINE_MEMORY_BUDGET_REQUIRED", "error", "Pipeline requires a positive integer memoryBytes budget.", "budgets.memoryBytes"));
    }
    if (k3if(!isPositiveFinite(pipeline.budgets.timeoutMs))) {
        diagnostics.push(pipelineDiagnostic("Galerina_DATA_PIPELINE_TIMEOUT_REQUIRED", "error", "Pipeline requires a positive timeoutMs budget.", "budgets.timeoutMs"));
    }
    if (k3if(pipeline.quarantine === undefined)) {
        // Without a quarantine destination, failed items either block the stream
        // or vanish. Valid (a pipeline may crash-fast instead) but never silent.
        diagnostics.push(pipelineDiagnostic("Galerina_DATA_PIPELINE_QUARANTINE_UNDECLARED", "warning", "Pipeline declares no quarantine policy; failed items have no declared destination.", "quarantine"));
    }
    else {
        diagnostics.push(...validateQuarantinePolicy(pipeline.quarantine));
    }
    return diagnostics;
}
// Legacy: index > 0 && previous !== undefined && previous.transform.outputType !== stage.transform.inputType.
// previous and its transform types are only read when index > 0 (and previous is present), as in legacy.
function stageTypeMismatch(pipeline, stage, index) {
    if (!(index > 0)) {
        return cp.stageTypeMismatchK3(0, 0, 1) === 1;
    }
    const previous = pipeline.stages[index - 1];
    if (previous === undefined) {
        return cp.stageTypeMismatchK3(1, 0, 1) === 1;
    }
    const previousOutput = previous.transform.outputType;
    const inputType = stage.transform.inputType;
    let equalK3;
    if (typeof previousOutput === "string" && typeof inputType === "string") {
        equalK3 = callTwoStringEqualK3(tv, previousOutput, inputType);
    }
    else {
        equalK3 = previousOutput === inputType ? 1 : -1;
    }
    return cp.stageTypeMismatchK3(1, 1, equalK3) === 1;
}
export function createPipelineReport(input) {
    const diagnostics = [];
    if (k3if((typeof input.pipeline === "string" ? isBlankString(input.pipeline) : input.pipeline.trim().length === 0))) {
        diagnostics.push(pipelineDiagnostic("Galerina_DATA_PIPELINE_NAME_REQUIRED", "error", "Pipeline report requires a pipeline name.", "pipeline"));
    }
    for (const [name, value] of [
        ["processedCount", input.processedCount],
        ["failedCount", input.failedCount],
        ["quarantinedCount", input.quarantinedCount],
        ["checkpointCount", input.checkpointCount],
    ]) {
        if (k3if(!isNonNegativeSafeInteger(value))) {
            diagnostics.push(pipelineDiagnostic("Galerina_DATA_PIPELINE_COUNT_INVALID", "error", `Pipeline report ${name} must be a non-negative integer.`, name));
        }
    }
    // Failures that were not quarantined went... where? Surface the gap.
    if (k3if(failuresNotQuarantined(input))) {
        const missing = cp.unquarantinedFailureCount(toI64(input.failedCount), toI64(input.quarantinedCount));
        diagnostics.push(pipelineDiagnostic("Galerina_DATA_PIPELINE_FAILURES_NOT_QUARANTINED", "warning", `${missing} failed items were not quarantined.`, "quarantinedCount"));
    }
    return {
        pipeline: input.pipeline,
        processedCount: input.processedCount,
        failedCount: input.failedCount,
        quarantinedCount: input.quarantinedCount,
        checkpointCount: input.checkpointCount,
        diagnostics,
        warnings: diagnostics
            .filter((diagnostic) => isWarningSeverity(diagnostic.severity))
            .map((diagnostic) => diagnostic.message),
    };
}
// Legacy: isNonNegativeSafeInteger(failedCount) && isNonNegativeSafeInteger(quarantinedCount)
// && failedCount > 0 && quarantinedCount < failedCount. Both counts are safe integers when valid.
function failuresNotQuarantined(input) {
    const failedCount = input.failedCount;
    const failedSafe = isSafeI64(failedCount);
    if (!failedSafe || failedCount < 0) {
        return cp.failuresNotQuarantinedK3(b(failedSafe), toI64(failedCount), 1, 0n) === 1;
    }
    const quarantinedCount = input.quarantinedCount;
    return cp.failuresNotQuarantinedK3(1, toI64(failedCount), b(isSafeI64(quarantinedCount)), toI64(quarantinedCount)) === 1;
}
