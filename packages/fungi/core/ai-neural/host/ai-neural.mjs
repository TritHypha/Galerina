// ai-neural.mjs - Thin ESM host adapter for Galerina ai-neural (Product Packages Wave, Batch 1).
//
// Pure decision policies live in .fungi modules compiled to zero-import WASM under ../wasm/.
// Every Boolean branch condition observed by this adapter is decided by the WASM
// conditionVerdictK3 policy (+1 holds, -1 does not hold, 0 UNKNOWN -> branch not taken,
// fail closed). Public API shapes, diagnostics, and edge-case semantics match
// packages-ts/galerina-ai-neural. This adapter has 0 imports from packages-ts/.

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

export const wasmModules = Object.freeze({
  neuralPolicy: loadWasm("neural_policy"),
});

// Route a host-observed condition through the WASM K3 policy. Only +1 takes the branch.
function k3if(condition) {
  return wasmModules.neuralPolicy.conditionVerdictK3(condition ? 1 : 0) === 1;
}

export function validateNeuralTensor(tensor, path = "tensor") {
    const diagnostics = [];
    if (k3if(tensor.elementType.trim().length === 0)) {
        diagnostics.push(createNeuralDiagnostic("Galerina_NEURAL_TENSOR_ELEMENT_TYPE_REQUIRED", "error", "Neural tensor requires an element type.", `${path}.elementType`));
    }
    if (k3if(tensor.shape.dimensions.length === 0)) {
        diagnostics.push(createNeuralDiagnostic("Galerina_NEURAL_TENSOR_SHAPE_REQUIRED", "error", "Neural tensor requires at least one shape dimension.", `${path}.shape.dimensions`));
    }
    tensor.shape.dimensions.forEach((dimension, index) => {
        if (k3if(!Number.isSafeInteger(dimension) || dimension <= 0)) {
            diagnostics.push(createNeuralDiagnostic("Galerina_NEURAL_TENSOR_DIMENSION_INVALID", "error", "Neural tensor dimensions must be positive safe integers.", `${path}.shape.dimensions.${index}`));
        }
    });
    return diagnostics;
}
export function validateNeuralModel(model) {
    const diagnostics = [];
    if (k3if(model.name.trim().length === 0)) {
        diagnostics.push(createNeuralDiagnostic("Galerina_NEURAL_MODEL_NAME_REQUIRED", "error", "Neural model requires a name.", "model.name"));
    }
    model.inputs.forEach((tensor, index) => {
        diagnostics.push(...validateNeuralTensor(tensor, `model.inputs.${index}`));
    });
    model.outputs.forEach((tensor, index) => {
        diagnostics.push(...validateNeuralTensor(tensor, `model.outputs.${index}`));
    });
    return diagnostics;
}
export function isSameTensorShape(left, right) {
    return (left.elementType === right.elementType &&
        left.shape.dimensions.length === right.shape.dimensions.length &&
        left.shape.dimensions.every((dimension, index) => dimension === right.shape.dimensions[index]));
}
export function createNeuralReport(input) {
    const diagnostics = validateNeuralModel(input.model);
    return {
        model: input.model.name,
        task: input.model.task,
        inferencePlans: input.inferencePlans ?? [],
        trainingPlans: input.trainingPlans ?? [],
        diagnostics,
        warnings: diagnostics
            .filter((diagnostic) => diagnostic.severity === "warning")
            .map((diagnostic) => diagnostic.message),
    };
}
function createNeuralDiagnostic(code, severity, message, path) {
    return {
        code,
        severity,
        message,
        ...(path === undefined ? {} : { path }),
    };
}
export const DEFAULT_NEURAL_CONFIDENCE_POLICY = Object.freeze({
    minimumConfidence: 0.9,
    onBelowMinimum: "refuse",
    onUnscored: "refuse",
});
function isUnitInterval(value) {
    return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1;
}
export function validateNeuralConfidencePolicy(policy) {
    const diagnostics = [];
    if (k3if(!isUnitInterval(policy.minimumConfidence))) {
        diagnostics.push(createNeuralDiagnostic("Galerina_NEURAL_CONFIDENCE_POLICY_FLOOR_INVALID", "error", "Confidence floor must be a finite number in [0, 1].", "policy.minimumConfidence"));
    }
    if (k3if(policy.onBelowMinimum !== "refuse")) {
        diagnostics.push(createNeuralDiagnostic("Galerina_NEURAL_CONFIDENCE_POLICY_ACTION_INVALID", "error", "Below-floor results can only be refused.", "policy.onBelowMinimum"));
    }
    if (k3if(policy.onUnscored !== "refuse")) {
        diagnostics.push(createNeuralDiagnostic("Galerina_NEURAL_CONFIDENCE_POLICY_ACTION_INVALID", "error", "Unscored results can only be refused.", "policy.onUnscored"));
    }
    return diagnostics;
}
export function evaluateNeuralInferenceResult(result, expectedOutputs, policy = DEFAULT_NEURAL_CONFIDENCE_POLICY) {
    const diagnostics = [...validateNeuralConfidencePolicy(policy)];
    if (k3if(result.outputTrusted !== false)) {
        diagnostics.push(createNeuralDiagnostic("Galerina_NEURAL_RESULT_TRUST_CLAIM", "error", "Inference output can never be marked trusted.", "result.outputTrusted"));
    }
    if (k3if(result.outputs.length !== expectedOutputs.length
        || !result.outputs.every((tensor, index) => index < expectedOutputs.length && isSameTensorShape(tensor, expectedOutputs[index])))) {
        diagnostics.push(createNeuralDiagnostic("Galerina_NEURAL_RESULT_SHAPE_MISMATCH", "error", "Inference outputs must match the model's declared output tensors exactly.", "result.outputs"));
    }
    const confidence = result.confidence;
    if (k3if(confidence.kind === "unscored")) {
        diagnostics.push(createNeuralDiagnostic("Galerina_NEURAL_RESULT_UNSCORED", "error", "Unscored inference results are refused.", "result.confidence"));
    }
    else if (k3if(confidence.kind !== "scored" || !isUnitInterval(confidence.value))) {
        diagnostics.push(createNeuralDiagnostic("Galerina_NEURAL_RESULT_CONFIDENCE_INVALID", "error", "Confidence must be a finite number in [0, 1].", "result.confidence.value"));
    }
    else if (k3if(isUnitInterval(policy.minimumConfidence) && confidence.value < policy.minimumConfidence)) {
        diagnostics.push(createNeuralDiagnostic("Galerina_NEURAL_RESULT_BELOW_CONFIDENCE_FLOOR", "error", "Confidence is below the policy floor.", "result.confidence.value"));
    }
    const frozen = Object.freeze(diagnostics);
    return wasmModules.neuralPolicy.neuralInferenceAdmissionK3(diagnostics.filter((diagnostic) => diagnostic.severity === "error").length) !== 1
        ? Object.freeze({ status: "REFUSED", authorityReleased: false, diagnostics: frozen })
        : Object.freeze({ status: "ADMITTED_ADVISORY", authorityReleased: false, diagnostics: frozen });
}
const NEURAL_PROVENANCE = new Set(["owner-supplied", "licensed", "public-domain", "synthetic"]);
const NEURAL_PERSONAL_DATA_BASIS = new Set(["no-personal-data", "consent-recorded", "contract-recorded"]);
const SHA256_DIGEST = /^sha256:[0-9a-f]{64}$/u;
const POLICY_ID = /^[a-z][a-z0-9]*(?:[.-][a-z0-9]+){0,7}$/u;
export function validateNeuralTrainingDataPolicy(policy, path = "dataPolicy") {
    const diagnostics = [];
    const fail = (code, message, field) => diagnostics.push(createNeuralDiagnostic(code, "error", message, `${path}.${field}`));
    if (k3if(typeof policy.id !== "string" || !POLICY_ID.test(policy.id)))
        fail("Galerina_NEURAL_DATA_POLICY_ID_INVALID", "Data policy id must be a lowercase dotted token.", "id");
    if (k3if(typeof policy.dataset !== "string" || policy.dataset.trim().length === 0))
        fail("Galerina_NEURAL_DATA_POLICY_DATASET_REQUIRED", "Data policy requires a dataset name.", "dataset");
    if (k3if(!NEURAL_PROVENANCE.has(policy.provenance)))
        fail("Galerina_NEURAL_DATA_POLICY_PROVENANCE_UNKNOWN", "Dataset provenance is not one of the closed set.", "provenance");
    if (k3if(typeof policy.licence !== "string" || policy.licence.trim().length === 0))
        fail("Galerina_NEURAL_DATA_POLICY_LICENCE_REQUIRED", "Every dataset needs a recorded licence.", "licence");
    if (k3if(typeof policy.datasetDigest !== "string" || !SHA256_DIGEST.test(policy.datasetDigest)))
        fail("Galerina_NEURAL_DATA_POLICY_DIGEST_INVALID", "Dataset digest must be sha256:<64 lowercase hex>.", "datasetDigest");
    if (k3if(typeof policy.containsPersonalData !== "boolean"))
        fail("Galerina_NEURAL_DATA_POLICY_PERSONAL_DATA_FLAG", "containsPersonalData must be an explicit boolean.", "containsPersonalData");
    if (k3if(!NEURAL_PERSONAL_DATA_BASIS.has(policy.personalDataBasis))) {
        fail("Galerina_NEURAL_DATA_POLICY_BASIS_UNKNOWN", "Personal-data basis is not one of the closed set.", "personalDataBasis");
    }
    else if (k3if(policy.containsPersonalData === true && policy.personalDataBasis === "no-personal-data")) {
        fail("Galerina_NEURAL_DATA_POLICY_BASIS_REQUIRED", "Personal data requires a recorded consent or contract basis.", "personalDataBasis");
    }
    else if (k3if(policy.containsPersonalData === false && policy.personalDataBasis !== "no-personal-data")) {
        fail("Galerina_NEURAL_DATA_POLICY_BASIS_CONTRADICTION", "A basis is recorded for data declared free of personal data.", "personalDataBasis");
    }
    if (k3if(!Number.isSafeInteger(policy.maxRecords) || policy.maxRecords <= 0))
        fail("Galerina_NEURAL_DATA_POLICY_MAX_RECORDS_INVALID", "maxRecords must be a positive safe integer.", "maxRecords");
    return diagnostics;
}
export function validateNeuralTrainingPlanDataPolicy(plan, policies) {
    const diagnostics = [];
    const ids = new Set();
    policies.forEach((policy, index) => {
        diagnostics.push(...validateNeuralTrainingDataPolicy(policy, `policies.${index}`));
        if (k3if(ids.has(policy.id)))
            diagnostics.push(createNeuralDiagnostic("Galerina_NEURAL_DATA_POLICY_DUPLICATE", "error", "Data policy ids must be unique.", `policies.${index}.id`));
        ids.add(policy.id);
    });
    const matches = policies.filter((policy) => policy.id === plan.dataPolicy);
    if (k3if(matches.length !== 1)) {
        diagnostics.push(createNeuralDiagnostic("Galerina_NEURAL_DATA_POLICY_UNREGISTERED", "error", "Training plan names a data policy that is not registered exactly once.", "plan.dataPolicy"));
    }
    else if (k3if(matches[0].dataset !== plan.dataset)) {
        diagnostics.push(createNeuralDiagnostic("Galerina_NEURAL_DATA_POLICY_DATASET_MISMATCH", "error", "Training plan dataset differs from its data policy dataset.", "plan.dataset"));
    }
    return diagnostics;
}
export const DEFAULT_NEURAL_MODEL_LOAD_POLICY = Object.freeze({
    allowedFormats: Object.freeze(["safetensors", "onnx"]),
    maxBytes: 4 * 1024 * 1024 * 1024,
});
const NEURAL_MODEL_FORMATS = new Set(["onnx", "safetensors", "gguf"]);
export function verifyNeuralModelArtifact(reference, observed, policy = DEFAULT_NEURAL_MODEL_LOAD_POLICY) {
    const diagnostics = [];
    const fail = (code, message, field) => diagnostics.push(createNeuralDiagnostic(code, "error", message, field));
    if (k3if(typeof reference.model !== "string" || reference.model.trim().length === 0))
        fail("Galerina_NEURAL_ARTIFACT_MODEL_REQUIRED", "Artifact must name its model.", "reference.model");
    if (k3if(!NEURAL_MODEL_FORMATS.has(reference.format)))
        fail("Galerina_NEURAL_ARTIFACT_FORMAT_UNKNOWN", "Artifact format is not one of the closed set.", "reference.format");
    else if (k3if(!policy.allowedFormats.includes(reference.format)))
        fail("Galerina_NEURAL_ARTIFACT_FORMAT_DENIED", "Artifact format is not allowed by the load policy.", "reference.format");
    if (k3if(typeof reference.sha256 !== "string" || !SHA256_DIGEST.test(reference.sha256)))
        fail("Galerina_NEURAL_ARTIFACT_DIGEST_INVALID", "Pinned digest must be sha256:<64 lowercase hex>.", "reference.sha256");
    if (k3if(!Number.isSafeInteger(reference.byteLength) || reference.byteLength <= 0))
        fail("Galerina_NEURAL_ARTIFACT_SIZE_INVALID", "Pinned byteLength must be a positive safe integer.", "reference.byteLength");
    else if (k3if(!Number.isSafeInteger(policy.maxBytes) || policy.maxBytes <= 0 || reference.byteLength > policy.maxBytes))
        fail("Galerina_NEURAL_ARTIFACT_TOO_LARGE", "Artifact exceeds the load policy size ceiling.", "reference.byteLength");
    if (k3if(typeof observed.sha256 !== "string" || !SHA256_DIGEST.test(observed.sha256) || observed.sha256 !== reference.sha256))
        fail("Galerina_NEURAL_ARTIFACT_DIGEST_MISMATCH", "Observed digest does not equal the pinned digest.", "observed.sha256");
    if (k3if(observed.byteLength !== reference.byteLength))
        fail("Galerina_NEURAL_ARTIFACT_SIZE_MISMATCH", "Observed size does not equal the pinned size.", "observed.byteLength");
    const frozen = Object.freeze(diagnostics);
    return wasmModules.neuralPolicy.neuralArtifactVerificationK3(diagnostics.length) === 1
        ? Object.freeze({ status: "VERIFIED_NOT_LOADED", loadAuthorized: false, diagnostics: frozen })
        : Object.freeze({ status: "REFUSED", loadAuthorized: false, diagnostics: frozen });
}
