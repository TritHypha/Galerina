// data-pipeline.mjs - Thin ESM host adapter for Galerina data-pipeline (@galerina/data-pipeline, Product Packages Wave, Batch 2).
//
// Pure decision policies live in .fungi modules compiled to zero-import WASM under ../wasm/.
// Every Boolean branch condition observed by this adapter is decided by the WASM
// conditionVerdictK3 policy (+1 holds, -1 does not hold, 0 UNKNOWN -> branch not taken,
// fail closed). Public API shapes, diagnostics, and edge-case semantics match
// packages-ts/galerina-data-pipeline. This adapter has 0 imports from packages-ts/.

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

const contractPolicy = loadWasm("data_pipeline_contract_policy");

export const wasmModules = Object.freeze({
  contractPolicy,
});

// Route a host-observed condition through the WASM K3 policy. Only +1 takes the branch.
function k3if(condition) {
  return contractPolicy.conditionVerdictK3(condition ? 1 : 0) === 1;
}

// Bounded streaming pipeline contracts: sources, transforms, batch windows,
// backpressure, checkpointing, retry, quarantine, budgets and reports.
//
// "Bounded" is the invariant, not a preference. Every stage must carry a
// positive backpressure bound (a pipeline with no maxInFlight is a memory
// balloon), retries must be finite, checkpoints must actually recur, and the
// whole pipeline runs inside explicit memory and time budgets.
const KNOWN_SOURCE_KINDS = new Set([
    "file",
    "queue",
    "database",
    "http",
    "memory",
]);
const KNOWN_SATURATION_BEHAVIOURS = new Set([
    "block",
    "shed_oldest",
    "fail",
]);
function pipelineDiagnostic(code, severity, message, path) {
    return {
        code,
        severity,
        message,
        ...(path === undefined ? {} : { path }),
    };
}
function isPositiveSafeInteger(value) {
    return Number.isSafeInteger(value) && value > 0;
}
function isNonNegativeSafeInteger(value) {
    return Number.isSafeInteger(value) && value >= 0;
}
export function validateBackpressurePolicy(policy, path = "backpressure") {
    const diagnostics = [];
    if (k3if(!isPositiveSafeInteger(policy.maxInFlight))) {
        diagnostics.push(pipelineDiagnostic("Galerina_DATA_PIPELINE_BACKPRESSURE_BOUND_REQUIRED", "error", "Backpressure requires a positive integer maxInFlight; an unbounded stage is unsafe.", `${path}.maxInFlight`));
    }
    if (k3if(!KNOWN_SATURATION_BEHAVIOURS.has(policy.onSaturation))) {
        diagnostics.push(pipelineDiagnostic("Galerina_DATA_PIPELINE_SATURATION_MODE_UNKNOWN", "error", `Saturation behaviour "${String(policy.onSaturation)}" is not a known behaviour.`, `${path}.onSaturation`));
    }
    if (k3if(policy.onSaturation === "block")) {
        if (k3if(!isPositiveSafeInteger(policy.blockTimeoutMs))) {
            diagnostics.push(pipelineDiagnostic("Galerina_DATA_PIPELINE_BLOCK_TIMEOUT_REQUIRED", "error", "Blocking saturation requires a positive safe-integer blockTimeoutMs bound.", `${path}.blockTimeoutMs`));
        }
    }
    else if (k3if((policy.onSaturation === "fail" || policy.onSaturation === "shed_oldest")
        && Object.hasOwn(policy, "blockTimeoutMs"))) {
        diagnostics.push(pipelineDiagnostic("Galerina_DATA_PIPELINE_BLOCK_TIMEOUT_UNEXPECTED", "error", "Non-blocking saturation must not declare an unused blockTimeoutMs field.", `${path}.blockTimeoutMs`));
    }
    return diagnostics;
}
export function validateCheckpointPolicy(policy, path = "checkpoint") {
    const diagnostics = [];
    if (k3if(!isPositiveSafeInteger(policy.intervalItems))) {
        diagnostics.push(pipelineDiagnostic("Galerina_DATA_PIPELINE_CHECKPOINT_INTERVAL_REQUIRED", "error", "Checkpoint policy requires a positive integer intervalItems; a checkpoint that never fires is no checkpoint.", `${path}.intervalItems`));
    }
    if (k3if(policy.store.trim().length === 0)) {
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
    if (k3if(!(policy.backoffMs > 0) || !Number.isFinite(policy.backoffMs))) {
        diagnostics.push(pipelineDiagnostic("Galerina_DATA_PIPELINE_RETRY_BACKOFF_INVALID", "error", "Retry policy requires a positive finite backoffMs.", `${path}.backoffMs`));
    }
    else if (k3if(policy.maxBackoffMs !== undefined && policy.maxBackoffMs < policy.backoffMs)) {
        diagnostics.push(pipelineDiagnostic("Galerina_DATA_PIPELINE_RETRY_BACKOFF_INVALID", "error", "Retry policy maxBackoffMs must be at least backoffMs.", `${path}.maxBackoffMs`));
    }
    return diagnostics;
}
export function validateQuarantinePolicy(policy, path = "quarantine") {
    const diagnostics = [];
    if (k3if(policy.destination.trim().length === 0 || !isPositiveSafeInteger(policy.maxItems))) {
        diagnostics.push(pipelineDiagnostic("Galerina_DATA_PIPELINE_QUARANTINE_INVALID", "error", "Quarantine policy requires a destination and a positive integer maxItems.", path));
    }
    return diagnostics;
}
export function validatePipelineStage(stage, path = "stage") {
    const diagnostics = [];
    if (k3if(stage.name.trim().length === 0)) {
        diagnostics.push(pipelineDiagnostic("Galerina_DATA_PIPELINE_STAGE_NAME_REQUIRED", "error", "Pipeline stage requires a name.", `${path}.name`));
    }
    if (k3if(stage.transform.inputType.trim().length === 0 ||
        stage.transform.outputType.trim().length === 0)) {
        diagnostics.push(pipelineDiagnostic("Galerina_DATA_PIPELINE_TRANSFORM_TYPE_REQUIRED", "error", "Pipeline transform requires input and output types.", `${path}.transform`));
    }
    diagnostics.push(...validateBackpressurePolicy(stage.backpressure, `${path}.backpressure`));
    if (k3if(stage.batch !== undefined)) {
        if (k3if(!isPositiveSafeInteger(stage.batch.maxItems) ||
            !(stage.batch.maxDelayMs > 0) ||
            !Number.isFinite(stage.batch.maxDelayMs))) {
            diagnostics.push(pipelineDiagnostic("Galerina_DATA_PIPELINE_BATCH_BOUND_INVALID", "error", "Batch window requires positive maxItems and maxDelayMs bounds.", `${path}.batch`));
        }
    }
    if (k3if(stage.retry !== undefined)) {
        diagnostics.push(...validateRetryPolicy(stage.retry, `${path}.retry`));
    }
    return diagnostics;
}
export function validatePipelineDefinition(pipeline) {
    const diagnostics = [];
    if (k3if(pipeline.name.trim().length === 0)) {
        diagnostics.push(pipelineDiagnostic("Galerina_DATA_PIPELINE_NAME_REQUIRED", "error", "Pipeline requires a name.", "name"));
    }
    if (k3if(pipeline.source.name.trim().length === 0)) {
        diagnostics.push(pipelineDiagnostic("Galerina_DATA_PIPELINE_SOURCE_NAME_REQUIRED", "error", "Pipeline source requires a name.", "source.name"));
    }
    if (k3if(!KNOWN_SOURCE_KINDS.has(pipeline.source.kind))) {
        diagnostics.push(pipelineDiagnostic("Galerina_DATA_PIPELINE_SOURCE_KIND_UNKNOWN", "error", `Pipeline source kind "${String(pipeline.source.kind)}" is not a known kind.`, "source.kind"));
    }
    if (k3if(pipeline.stages.length === 0)) {
        diagnostics.push(pipelineDiagnostic("Galerina_DATA_PIPELINE_STAGES_REQUIRED", "error", "Pipeline requires at least one stage.", "stages"));
    }
    const stageNames = new Set();
    pipeline.stages.forEach((stage, index) => {
        diagnostics.push(...validatePipelineStage(stage, `stages.${index}`));
        if (k3if(stageNames.has(stage.name))) {
            diagnostics.push(pipelineDiagnostic("Galerina_DATA_PIPELINE_STAGE_DUPLICATE", "error", `Pipeline stage "${stage.name}" is declared more than once.`, `stages.${index}.name`));
        }
        stageNames.add(stage.name);
        // Typed flow: each stage must consume exactly what the previous stage
        // produces, or the pipeline is silently coercing data mid-stream.
        if (k3if(index > 0)) {
            const previous = pipeline.stages[index - 1];
            if (k3if(previous !== undefined &&
                previous.transform.outputType !== stage.transform.inputType)) {
                diagnostics.push(pipelineDiagnostic("Galerina_DATA_PIPELINE_STAGE_TYPE_MISMATCH", "error", `Stage "${stage.name}" consumes "${stage.transform.inputType}" but the previous stage produces "${previous.transform.outputType}".`, `stages.${index}.transform.inputType`));
            }
        }
    });
    diagnostics.push(...validateCheckpointPolicy(pipeline.checkpoint));
    if (k3if(!isPositiveSafeInteger(pipeline.budgets.memoryBytes))) {
        diagnostics.push(pipelineDiagnostic("Galerina_DATA_PIPELINE_MEMORY_BUDGET_REQUIRED", "error", "Pipeline requires a positive integer memoryBytes budget.", "budgets.memoryBytes"));
    }
    if (k3if(!(pipeline.budgets.timeoutMs > 0) || !Number.isFinite(pipeline.budgets.timeoutMs))) {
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
export function createPipelineReport(input) {
    const diagnostics = [];
    if (k3if(input.pipeline.trim().length === 0)) {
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
    if (k3if(isNonNegativeSafeInteger(input.failedCount) &&
        isNonNegativeSafeInteger(input.quarantinedCount) &&
        input.failedCount > 0 &&
        input.quarantinedCount < input.failedCount)) {
        diagnostics.push(pipelineDiagnostic("Galerina_DATA_PIPELINE_FAILURES_NOT_QUARANTINED", "warning", `${input.failedCount - input.quarantinedCount} failed items were not quarantined.`, "quarantinedCount"));
    }
    return {
        pipeline: input.pipeline,
        processedCount: input.processedCount,
        failedCount: input.failedCount,
        quarantinedCount: input.quarantinedCount,
        checkpointCount: input.checkpointCount,
        diagnostics,
        warnings: diagnostics
            .filter((diagnostic) => diagnostic.severity === "warning")
            .map((diagnostic) => diagnostic.message),
    };
}
