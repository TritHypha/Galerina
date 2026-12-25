// ai-neural.mjs - ESM host adapter for Galerina ai-neural (@galerina/ai-neural).
//
// Pure decisions live in zero-import .fungi WASM modules under ../wasm/:
//   neural_token_validators - data policy id grammar, sha256 digest grammar, closed
//                             vocabularies (provenance, personal-data basis, model format),
//                             literals ("refuse", "unscored", "scored", "no-personal-data",
//                             "error", "warning"), string byte equality
//   neural_bounds_policy    - empty shape, trimmed-blank, positive safe integer, artifact
//                             size ceiling, strict equality/inequality of numeric operands
//   neural_policy           - K3 diagnostic conditions, confidence and basis branch
//                             selection, shape equality folding, admission and verification
// Full ECMAScript trim, lone-surrogate-safe string equality, and Set-semantics snapshots
// come from @galerina/core-helpers via ./_k3.mjs. The host marshals values, iterates
// arrays with the native iteration methods, and builds result objects. Public API shapes,
// diagnostics, and edge-case semantics match archive-ts-packages/galerina-ai-neural.
// 0 imports from packages-ts/, 0 JS regexes, 0 JS Sets.

import {
  wasm,
  b,
  isSafeI64,
  literalK3,
  vocabularyK3,
  policyIdK3,
  sha256DigestK3,
  strictEqualK3,
  sameValueZeroK3,
  trimJsWhitespace,
  setSnapshot,
  snapshotHas,
} from "./_k3.mjs";

const tv = wasm.tokenValidators;
const bp = wasm.boundsPolicy;
const np = wasm.policy;

export const wasmModules = Object.freeze({
  tokenValidators: tv,
  boundsPolicy: bp,
  policy: np,
  neuralPolicy: np,
});

const LITERAL = Object.freeze({
  refuse: 1,
  unscored: 2,
  scored: 3,
  noPersonalData: 8,
  error: 14,
  warning: 15,
});

// A diagnostic condition holds unless WASM says -1. UNKNOWN (0) fails closed as a violation.
function holds(v) {
  return v !== -1;
}

function createNeuralDiagnostic(code, severity, message, path) {
  return {
    code,
    severity,
    message,
    ...(np.optionalFieldPresentK3(b(path === undefined)) === 1 ? { path } : {}),
  };
}

// Legacy receiver.trim(). Primitive strings use the full 25-codepoint trim from
// @galerina/core-helpers; any other receiver keeps the native call and its TypeError text.
function legacyTrim(value) {
  if (typeof value === "string") {
    const trimmed = trimJsWhitespace(value);
    if (trimmed !== null) return trimmed;
  }
  return value.trim();
}

// Legacy: text.trim().length === 0 on a primitive string receiver.
function trimmedBlankK3(text) {
  const length = legacyTrim(text).length;
  const safe = isSafeI64(length);
  return bp.trimmedBlankK3(b(safe), safe ? BigInt(length) : 0n);
}

// Legacy: typeof v !== "string" || v.trim().length === 0. trim() is only evaluated for strings.
function requiredTextMissingK3(value) {
  const isString = typeof value === "string";
  if (!isString) return np.requiredTextMissingK3(0, -1);
  return np.requiredTextMissingK3(1, trimmedBlankK3(value));
}

// Legacy: typeof v !== "string" || !PATTERN.test(v).
function patternInvalidK3(value, verdictOf) {
  const isString = typeof value === "string";
  if (!isString) return np.patternInvalidK3(0, -1);
  return np.patternInvalidK3(1, verdictOf(value));
}

// Legacy strict equality a === c as K3.
function equalK3(a, c) {
  if (isSafeI64(a) && isSafeI64(c)) return bp.strictEqualK3(1, BigInt(a), BigInt(c), 0);
  if (typeof a === "string" && typeof c === "string") return strictEqualK3(a, c);
  return bp.strictEqualK3(0, 0n, 0n, b(a === c));
}

// Legacy strict inequality a !== c as K3 (+1 unequal).
function unequalK3(a, c) {
  if (isSafeI64(a) && isSafeI64(c)) return bp.strictUnequalK3(1, BigInt(a), BigInt(c), 0);
  if (typeof a === "string" && typeof c === "string") {
    const eq = strictEqualK3(a, c);
    if (eq === 1) return -1;
    if (eq === -1) return 1;
    return 0;
  }
  return bp.strictUnequalK3(0, 0n, 0n, b(a !== c));
}

// Legacy: length === 0 (strict).
function zeroLengthK3(length) {
  if (isSafeI64(length)) return bp.zeroLengthViolationK3(1, BigInt(length), 0);
  return bp.zeroLengthViolationK3(0, 0n, b(length === 0));
}

// Legacy: !Number.isSafeInteger(v) || v <= 0.
function positiveSafeIntegerViolationK3(value) {
  const safe = Number.isSafeInteger(value);
  return bp.positiveSafeIntegerViolationK3(b(safe), safe ? BigInt(value) : 0n);
}

export function validateNeuralTensor(tensor, path = "tensor") {
  const diagnostics = [];

  if (holds(np.requiredTextMissingK3(1, trimmedBlankK3(tensor.elementType)))) {
    diagnostics.push(createNeuralDiagnostic(
      "Galerina_NEURAL_TENSOR_ELEMENT_TYPE_REQUIRED",
      "error",
      "Neural tensor requires an element type.",
      `${path}.elementType`,
    ));
  }

  if (holds(zeroLengthK3(tensor.shape.dimensions.length))) {
    diagnostics.push(createNeuralDiagnostic(
      "Galerina_NEURAL_TENSOR_SHAPE_REQUIRED",
      "error",
      "Neural tensor requires at least one shape dimension.",
      `${path}.shape.dimensions`,
    ));
  }

  tensor.shape.dimensions.forEach((dimension, index) => {
    if (holds(positiveSafeIntegerViolationK3(dimension))) {
      diagnostics.push(createNeuralDiagnostic(
        "Galerina_NEURAL_TENSOR_DIMENSION_INVALID",
        "error",
        "Neural tensor dimensions must be positive safe integers.",
        `${path}.shape.dimensions.${index}`,
      ));
    }
  });

  return diagnostics;
}

export function validateNeuralModel(model) {
  const diagnostics = [];

  if (holds(np.requiredTextMissingK3(1, trimmedBlankK3(model.name)))) {
    diagnostics.push(createNeuralDiagnostic(
      "Galerina_NEURAL_MODEL_NAME_REQUIRED",
      "error",
      "Neural model requires a name.",
      "model.name",
    ));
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
  let verdict = equalK3(left.elementType, right.elementType);
  if (verdict !== 1) return false;
  const leftDimensions = left.shape.dimensions;
  const rightDimensions = right.shape.dimensions;
  verdict = np.shapeEqualStepK3(verdict, equalK3(leftDimensions.length, rightDimensions.length));
  if (verdict !== 1) return false;
  const all = leftDimensions.every(
    (dimension, index) => np.shapeEqualStepK3(1, equalK3(dimension, rightDimensions[index])) === 1,
  );
  verdict = np.shapeEqualStepK3(verdict, b(all) === 1 ? 1 : -1);
  return verdict === 1;
}

function severityEqualsK3(severity, id) {
  if (typeof severity === "string") return np.severityEqualsK3(literalK3(severity, id));
  return np.severityEqualsK3(severity === (id === LITERAL.error ? "error" : "warning") ? 1 : -1);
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
      .filter((diagnostic) => severityEqualsK3(diagnostic.severity, LITERAL.warning) === 1)
      .map((diagnostic) => diagnostic.message),
  };
}

export const DEFAULT_NEURAL_CONFIDENCE_POLICY = Object.freeze({
  minimumConfidence: 0.9,
  onBelowMinimum: "refuse",
  onUnscored: "refuse",
});

function unitIntervalK3(value) {
  const isNumber = typeof value === "number";
  if (!isNumber) return np.unitIntervalK3(0, 0, 0, 0);
  return np.unitIntervalK3(1, b(Number.isFinite(value)), b(value >= 0), b(value <= 1));
}

export function validateNeuralConfidencePolicy(policy) {
  const diagnostics = [];
  if (holds(np.unitIntervalInvalidK3(unitIntervalK3(policy.minimumConfidence)))) {
    diagnostics.push(createNeuralDiagnostic("Galerina_NEURAL_CONFIDENCE_POLICY_FLOOR_INVALID", "error", "Confidence floor must be a finite number in [0, 1].", "policy.minimumConfidence"));
  }
  if (holds(np.literalMismatchK3(literalK3(policy.onBelowMinimum, LITERAL.refuse)))) {
    diagnostics.push(createNeuralDiagnostic("Galerina_NEURAL_CONFIDENCE_POLICY_ACTION_INVALID", "error", "Below-floor results can only be refused.", "policy.onBelowMinimum"));
  }
  if (holds(np.literalMismatchK3(literalK3(policy.onUnscored, LITERAL.refuse)))) {
    diagnostics.push(createNeuralDiagnostic("Galerina_NEURAL_CONFIDENCE_POLICY_ACTION_INVALID", "error", "Unscored results can only be refused.", "policy.onUnscored"));
  }
  return diagnostics;
}

export function evaluateNeuralInferenceResult(
  result,
  expectedOutputs,
  policy = DEFAULT_NEURAL_CONFIDENCE_POLICY,
) {
  const diagnostics = [...validateNeuralConfidencePolicy(policy)];
  if (holds(np.notStrictFalseK3(b(result.outputTrusted === false)))) {
    diagnostics.push(createNeuralDiagnostic("Galerina_NEURAL_RESULT_TRUST_CLAIM", "error", "Inference output can never be marked trusted.", "result.outputTrusted"));
  }
  const lengthUnequal = unequalK3(result.outputs.length, expectedOutputs.length);
  let allSame = 1;
  if (lengthUnequal === -1) {
    const every = result.outputs.every(
      (tensor, index) => index < expectedOutputs.length && isSameTensorShape(tensor, expectedOutputs[index]),
    );
    allSame = every ? 1 : -1;
  }
  if (holds(np.shapeMismatchK3(lengthUnequal, allSame))) {
    diagnostics.push(createNeuralDiagnostic("Galerina_NEURAL_RESULT_SHAPE_MISMATCH", "error", "Inference outputs must match the model's declared output tensors exactly.", "result.outputs"));
  }
  const confidence = result.confidence;
  const kindUnscored = literalK3(confidence.kind, LITERAL.unscored);
  let kindScored = -1;
  let valueUnit = -1;
  let floorUnit = -1;
  let belowFloor = 0;
  if (kindUnscored !== 1) {
    kindScored = literalK3(confidence.kind, LITERAL.scored);
    if (kindScored === 1) {
      valueUnit = unitIntervalK3(confidence.value);
      if (valueUnit === 1) {
        floorUnit = unitIntervalK3(policy.minimumConfidence);
        if (floorUnit === 1) belowFloor = b(confidence.value < policy.minimumConfidence);
      }
    }
  }
  const code = np.confidenceDiagnosticCode(kindUnscored, kindScored, valueUnit, floorUnit, belowFloor);
  if (code === 1) {
    diagnostics.push(createNeuralDiagnostic("Galerina_NEURAL_RESULT_UNSCORED", "error", "Unscored inference results are refused.", "result.confidence"));
  }
  if (code === 2) {
    diagnostics.push(createNeuralDiagnostic("Galerina_NEURAL_RESULT_CONFIDENCE_INVALID", "error", "Confidence must be a finite number in [0, 1].", "result.confidence.value"));
  }
  if (code === 3) {
    diagnostics.push(createNeuralDiagnostic("Galerina_NEURAL_RESULT_BELOW_CONFIDENCE_FLOOR", "error", "Confidence is below the policy floor.", "result.confidence.value"));
  }
  if (code === 0) {
    diagnostics.push(createNeuralDiagnostic("Galerina_NEURAL_RESULT_CONFIDENCE_INVALID", "error", "Confidence must be a finite number in [0, 1].", "result.confidence.value"));
  }
  const frozen = Object.freeze(diagnostics);
  let errorCount = 0;
  diagnostics.forEach((diagnostic) => {
    if (severityEqualsK3(diagnostic.severity, LITERAL.error) === 1) errorCount += 1;
  });
  return np.neuralInferenceAdmissionK3(errorCount) !== 1
    ? Object.freeze({ status: "REFUSED", authorityReleased: false, diagnostics: frozen })
    : Object.freeze({ status: "ADMITTED_ADVISORY", authorityReleased: false, diagnostics: frozen });
}

export function validateNeuralTrainingDataPolicy(policy, path = "dataPolicy") {
  const diagnostics = [];
  const fail = (code, message, field) => diagnostics.push(createNeuralDiagnostic(code, "error", message, `${path}.${field}`));
  if (holds(patternInvalidK3(policy.id, policyIdK3))) fail("Galerina_NEURAL_DATA_POLICY_ID_INVALID", "Data policy id must be a lowercase dotted token.", "id");
  if (holds(requiredTextMissingK3(policy.dataset))) fail("Galerina_NEURAL_DATA_POLICY_DATASET_REQUIRED", "Data policy requires a dataset name.", "dataset");
  if (holds(np.vocabularyUnknownK3(vocabularyK3(policy.provenance, "provenanceKnownK3")))) fail("Galerina_NEURAL_DATA_POLICY_PROVENANCE_UNKNOWN", "Dataset provenance is not one of the closed set.", "provenance");
  if (holds(requiredTextMissingK3(policy.licence))) fail("Galerina_NEURAL_DATA_POLICY_LICENCE_REQUIRED", "Every dataset needs a recorded licence.", "licence");
  if (holds(patternInvalidK3(policy.datasetDigest, sha256DigestK3))) fail("Galerina_NEURAL_DATA_POLICY_DIGEST_INVALID", "Dataset digest must be sha256:<64 lowercase hex>.", "datasetDigest");
  if (holds(np.notBooleanViolationK3(b(typeof policy.containsPersonalData === "boolean")))) fail("Galerina_NEURAL_DATA_POLICY_PERSONAL_DATA_FLAG", "containsPersonalData must be an explicit boolean.", "containsPersonalData");
  const basisKnown = vocabularyK3(policy.personalDataBasis, "personalDataBasisKnownK3");
  if (holds(np.vocabularyUnknownK3(basisKnown))) {
    fail("Galerina_NEURAL_DATA_POLICY_BASIS_UNKNOWN", "Personal-data basis is not one of the closed set.", "personalDataBasis");
  } else {
    const basisCode = np.personalDataBasisDiagnosticCode(
      b(policy.containsPersonalData === true),
      b(policy.containsPersonalData === false),
      literalK3(policy.personalDataBasis, LITERAL.noPersonalData),
    );
    if (basisCode === 1) {
      fail("Galerina_NEURAL_DATA_POLICY_BASIS_REQUIRED", "Personal data requires a recorded consent or contract basis.", "personalDataBasis");
    }
    if (basisCode === 2) {
      fail("Galerina_NEURAL_DATA_POLICY_BASIS_CONTRADICTION", "A basis is recorded for data declared free of personal data.", "personalDataBasis");
    }
  }
  if (holds(positiveSafeIntegerViolationK3(policy.maxRecords))) fail("Galerina_NEURAL_DATA_POLICY_MAX_RECORDS_INVALID", "maxRecords must be a positive safe integer.", "maxRecords");
  return diagnostics;
}

export function validateNeuralTrainingPlanDataPolicy(plan, policies) {
  const diagnostics = [];
  let ids = setSnapshot([]);
  policies.forEach((policy, index) => {
    diagnostics.push(...validateNeuralTrainingDataPolicy(policy, `policies.${index}`));
    if (holds(np.duplicateIdK3(b(snapshotHas(ids, policy.id))))) diagnostics.push(createNeuralDiagnostic("Galerina_NEURAL_DATA_POLICY_DUPLICATE", "error", "Data policy ids must be unique.", `policies.${index}.id`));
    ids = setSnapshot([...ids, policy.id]);
  });
  const matches = policies.filter((policy) => strictEqualK3OrNative(policy.id, plan.dataPolicy));
  if (holds(np.planUnregisteredK3(matches.length))) {
    diagnostics.push(createNeuralDiagnostic("Galerina_NEURAL_DATA_POLICY_UNREGISTERED", "error", "Training plan names a data policy that is not registered exactly once.", "plan.dataPolicy"));
  } else if (holds(np.planDatasetMismatchK3(unequalK3(matches[0].dataset, plan.dataset)))) {
    diagnostics.push(createNeuralDiagnostic("Galerina_NEURAL_DATA_POLICY_DATASET_MISMATCH", "error", "Training plan dataset differs from its data policy dataset.", "plan.dataset"));
  }
  return diagnostics;
}

function strictEqualK3OrNative(a, c) {
  return strictEqualK3Pair(a, c) === 1;
}

function strictEqualK3Pair(a, c) {
  if (typeof a === "string" && typeof c === "string") return strictEqualK3(a, c);
  return a === c ? 1 : -1;
}

export const DEFAULT_NEURAL_MODEL_LOAD_POLICY = Object.freeze({
  allowedFormats: Object.freeze(["safetensors", "onnx"]),
  maxBytes: 4 * 1024 * 1024 * 1024,
});

// Array.prototype.includes membership (SameValueZero). Non-array receivers, and arrays
// whose includes method was replaced, keep the native method call and its errors.
function includesK3(list, value) {
  if (Array.isArray(list) && list.includes === Array.prototype.includes) {
    let found = -1;
    for (let i = 0; i < list.length; i += 1) {
      if (sameValueZeroK3(list[i], value) === 1) found = 1;
    }
    return found;
  }
  return list.includes(value) ? 1 : -1;
}

export function verifyNeuralModelArtifact(
  reference,
  observed,
  policy = DEFAULT_NEURAL_MODEL_LOAD_POLICY,
) {
  const diagnostics = [];
  const fail = (code, message, field) => diagnostics.push(createNeuralDiagnostic(code, "error", message, field));
  if (holds(requiredTextMissingK3(reference.model))) fail("Galerina_NEURAL_ARTIFACT_MODEL_REQUIRED", "Artifact must name its model.", "reference.model");
  const formatKnown = vocabularyK3(reference.format, "modelFormatKnownK3");
  let allowed = -1;
  if (formatKnown === 1) allowed = includesK3(policy.allowedFormats, reference.format);
  const formatCode = np.artifactFormatDiagnosticCode(formatKnown, allowed);
  if (formatCode === 1) fail("Galerina_NEURAL_ARTIFACT_FORMAT_UNKNOWN", "Artifact format is not one of the closed set.", "reference.format");
  if (formatCode === 2) fail("Galerina_NEURAL_ARTIFACT_FORMAT_DENIED", "Artifact format is not allowed by the load policy.", "reference.format");
  if (holds(patternInvalidK3(reference.sha256, sha256DigestK3))) fail("Galerina_NEURAL_ARTIFACT_DIGEST_INVALID", "Pinned digest must be sha256:<64 lowercase hex>.", "reference.sha256");
  const sizeInvalid = positiveSafeIntegerViolationK3(reference.byteLength);
  if (holds(sizeInvalid)) {
    fail("Galerina_NEURAL_ARTIFACT_SIZE_INVALID", "Pinned byteLength must be a positive safe integer.", "reference.byteLength");
  } else {
    const maxSafe = Number.isSafeInteger(policy.maxBytes);
    if (holds(bp.artifactTooLargeK3(b(maxSafe), maxSafe ? BigInt(policy.maxBytes) : 0n, BigInt(reference.byteLength)))) fail("Galerina_NEURAL_ARTIFACT_TOO_LARGE", "Artifact exceeds the load policy size ceiling.", "reference.byteLength");
  }
  const observedIsString = typeof observed.sha256 === "string";
  let observedValid = -1;
  let observedEqual = -1;
  if (observedIsString) {
    observedValid = sha256DigestK3(observed.sha256);
    if (observedValid === 1) observedEqual = strictEqualK3Pair(observed.sha256, reference.sha256);
  }
  if (holds(np.observedDigestMismatchK3(b(observedIsString), observedValid, observedEqual))) fail("Galerina_NEURAL_ARTIFACT_DIGEST_MISMATCH", "Observed digest does not equal the pinned digest.", "observed.sha256");
  if (holds(unequalK3(observed.byteLength, reference.byteLength))) fail("Galerina_NEURAL_ARTIFACT_SIZE_MISMATCH", "Observed size does not equal the pinned size.", "observed.byteLength");
  const frozen = Object.freeze(diagnostics);
  return np.neuralArtifactVerificationK3(diagnostics.length) === 1
    ? Object.freeze({ status: "VERIFIED_NOT_LOADED", loadAuthorized: false, diagnostics: frozen })
    : Object.freeze({ status: "REFUSED", loadAuthorized: false, diagnostics: frozen });
}
