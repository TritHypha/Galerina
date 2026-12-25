// ai-neuromorphic.mjs - ESM host adapter for Galerina ai-neuromorphic (@galerina/ai-neuromorphic).
//
// Pure decisions live in zero-import .fungi WASM modules under ../wasm/:
//   neuromorphic_token_validators - closed fallback vocabulary ("cpu", "gpu", "reject"),
//                                   literals ("reject", "warning"), string byte equality
//   neuromorphic_bounds_policy    - trimmed-blank text, empty channel/target lists, positive
//                                   and non-negative safe-integer counts, strict zero
//   neuromorphic_policy           - spike time/order/amplitude conditions, timeout, fallback
//                                   vocabulary, empty-target outcome, warning lift, optional path
// Full ECMAScript trim and lone-surrogate-safe string equality come from
// @galerina/core-helpers via ./_k3.mjs. The host marshals values, iterates arrays with the
// native iteration methods, and builds result objects. Public API shapes, diagnostics, and
// edge-case semantics match archive-ts-packages/galerina-ai-neuromorphic.
// 0 imports from packages-ts/, 0 JS regexes, 0 JS Sets.

import {
  wasm,
  b,
  isSafeI64,
  literalK3,
  fallbackVocabularyK3,
  trimJsWhitespace,
} from "./_k3.mjs";

const bp = wasm.boundsPolicy;
const np = wasm.policy;

export const wasmModules = Object.freeze({
  tokenValidators: wasm.tokenValidators,
  boundsPolicy: bp,
  policy: np,
  neuromorphicPolicy: np,
});

const LITERAL = Object.freeze({
  reject: 3,
  warning: 4,
});

// A diagnostic condition holds unless WASM says -1. UNKNOWN (0) fails closed as a violation.
function holds(v) {
  return v !== -1;
}

function createNeuromorphicDiagnostic(code, severity, message, path) {
  return {
    code,
    severity,
    message,
    ...(np.optionalFieldPresentK3(b(path === undefined)) === 1 ? { path } : {}),
  };
}

// Legacy receiver.trim(). Primitive strings use the full 25-codepoint trim from
// @galerina/core-helpers; any other receiver keeps the native call and its TypeError text.
// Legacy: receiver.trim().length === 0. The caller passes the trimmed text of the
// original receiver expression so V8 TypeError text keeps the legacy receiver path.
function trimmedBlankK3(trimmed) {
  const length = trimmed.length;
  const safe = isSafeI64(length);
  return np.requiredTextMissingK3(bp.trimmedBlankK3(b(safe), safe ? BigInt(length) : 0n));
}

// Legacy: list.length === 0 (strict).
function zeroLengthK3(length) {
  if (isSafeI64(length)) return bp.zeroLengthViolationK3(1, BigInt(length), 0);
  return bp.zeroLengthViolationK3(0, 0n, b(length === 0));
}

// Legacy: !Number.isSafeInteger(v) || v <= 0.
function positiveSafeIntegerViolationK3(value) {
  const safe = Number.isSafeInteger(value);
  return bp.positiveSafeIntegerViolationK3(b(safe), safe ? BigInt(value) : 0n);
}

// Legacy: !Number.isSafeInteger(v) || v < 0.
function nonNegativeSafeIntegerViolationK3(value) {
  const safe = Number.isSafeInteger(value);
  return bp.nonNegativeSafeIntegerViolationK3(b(safe), safe ? BigInt(value) : 0n);
}

// Legacy: v === 0 (strict).
function strictZeroK3(value) {
  if (isSafeI64(value)) return bp.strictZeroK3(1, BigInt(value), 0);
  return bp.strictZeroK3(0, 0n, b(value === 0));
}

// A spike train must name its source and carry only physically-meaningful spikes:
// a named neuron, a finite non-negative time, and - when present - a positive
// amplitude. Spikes are expected in non-decreasing time order; an out-of-order
// train is a warning, not a hard error, because a caller may sort downstream.
export function validateSpikeTrain(train, path = "spikeTrain") {
  const diagnostics = [];

  if (holds(trimmedBlankK3(typeof train.source === "string" && trimJsWhitespace(train.source) !== null ? trimJsWhitespace(train.source) : train.source.trim()))) {
    diagnostics.push(createNeuromorphicDiagnostic(
      "Galerina_NEUROMORPHIC_SPIKE_SOURCE_REQUIRED",
      "error",
      "Spike train requires a source.",
      `${path}.source`,
    ));
  }

  let previousTimeMs = -Infinity;
  let reportedOrder = false;
  train.spikes.forEach((spike, index) => {
    const spikePath = `${path}.spikes.${index}`;

    if (holds(trimmedBlankK3(typeof spike.neuron === "string" && trimJsWhitespace(spike.neuron) !== null ? trimJsWhitespace(spike.neuron) : spike.neuron.trim()))) {
      diagnostics.push(createNeuromorphicDiagnostic(
        "Galerina_NEUROMORPHIC_SPIKE_NEURON_REQUIRED",
        "error",
        "Spike requires a neuron identifier.",
        `${spikePath}.neuron`,
      ));
    }

    const timeInvalid = np.spikeTimeInvalidK3(b(Number.isFinite(spike.timeMs)), b(spike.timeMs >= 0));
    if (holds(timeInvalid)) {
      diagnostics.push(createNeuromorphicDiagnostic(
        "Galerina_NEUROMORPHIC_SPIKE_TIME_INVALID",
        "error",
        "Spike time must be a finite, non-negative number of milliseconds.",
        `${spikePath}.timeMs`,
      ));
    } else {
      const orderWarning = np.spikeOrderWarningK3(b(spike.timeMs < previousTimeMs), b(reportedOrder));
      if (holds(orderWarning)) {
        diagnostics.push(createNeuromorphicDiagnostic(
          "Galerina_NEUROMORPHIC_SPIKE_ORDER_WARNING",
          "warning",
          "Spike train is not in non-decreasing time order.",
          `${spikePath}.timeMs`,
        ));
        reportedOrder = true;
      }
      previousTimeMs = spike.timeMs;
    }

    const amplitudeDefined = spike.amplitude !== undefined;
    const amplitudeInvalid = np.spikeAmplitudeInvalidK3(
      b(amplitudeDefined),
      amplitudeDefined ? b(Number.isFinite(spike.amplitude)) : 0,
      amplitudeDefined ? b(spike.amplitude > 0) : 0,
    );
    if (holds(amplitudeInvalid)) {
      diagnostics.push(createNeuromorphicDiagnostic(
        "Galerina_NEUROMORPHIC_SPIKE_AMPLITUDE_INVALID",
        "error",
        "Spike amplitude, when present, must be a finite positive number.",
        `${spikePath}.amplitude`,
      ));
    }
  });

  return diagnostics;
}

// A spiking model must be named, have at least one input and one output channel,
// a positive integer neuron count, and a non-negative integer synapse count. A
// model with neurons but zero synapses cannot propagate any signal - flagged as a
// warning so the caller can confirm the topology is intentional.
export function validateSpikingModel(model, path = "model") {
  const diagnostics = [];

  if (holds(trimmedBlankK3(typeof model.name === "string" && trimJsWhitespace(model.name) !== null ? trimJsWhitespace(model.name) : model.name.trim()))) {
    diagnostics.push(createNeuromorphicDiagnostic(
      "Galerina_NEUROMORPHIC_MODEL_NAME_REQUIRED",
      "error",
      "Spiking model requires a name.",
      `${path}.name`,
    ));
  }

  if (holds(zeroLengthK3(model.inputs.length))) {
    diagnostics.push(createNeuromorphicDiagnostic(
      "Galerina_NEUROMORPHIC_MODEL_INPUTS_REQUIRED",
      "error",
      "Spiking model requires at least one input channel.",
      `${path}.inputs`,
    ));
  }

  if (holds(zeroLengthK3(model.outputs.length))) {
    diagnostics.push(createNeuromorphicDiagnostic(
      "Galerina_NEUROMORPHIC_MODEL_OUTPUTS_REQUIRED",
      "error",
      "Spiking model requires at least one output channel.",
      `${path}.outputs`,
    ));
  }

  if (holds(positiveSafeIntegerViolationK3(model.neurons))) {
    diagnostics.push(createNeuromorphicDiagnostic(
      "Galerina_NEUROMORPHIC_MODEL_NEURONS_INVALID",
      "error",
      "Spiking model neuron count must be a positive safe integer.",
      `${path}.neurons`,
    ));
  }

  const synapsesInvalid = nonNegativeSafeIntegerViolationK3(model.synapses);
  if (holds(synapsesInvalid)) {
    diagnostics.push(createNeuromorphicDiagnostic(
      "Galerina_NEUROMORPHIC_MODEL_SYNAPSES_INVALID",
      "error",
      "Spiking model synapse count must be a non-negative safe integer.",
      `${path}.synapses`,
    ));
  } else if (holds(np.noSynapsesWarningK3(synapsesInvalid, strictZeroK3(model.synapses)))) {
    diagnostics.push(createNeuromorphicDiagnostic(
      "Galerina_NEUROMORPHIC_MODEL_NO_SYNAPSES",
      "warning",
      "Spiking model declares no synapses; neurons cannot propagate signal.",
      `${path}.synapses`,
    ));
  }

  return diagnostics;
}

// A neuromorphic plan must name its flow + model, declare a bounded event ceiling
// and timeout (unbounded event streams are unsafe), and use a known fallback. A
// plan with no target preference AND a "reject" fallback can never execute - that
// is a hard error, not a warning.
export function validateNeuromorphicPlan(plan, path = "plan") {
  const diagnostics = [];

  if (holds(trimmedBlankK3(typeof plan.flow === "string" && trimJsWhitespace(plan.flow) !== null ? trimJsWhitespace(plan.flow) : plan.flow.trim()))) {
    diagnostics.push(createNeuromorphicDiagnostic(
      "Galerina_NEUROMORPHIC_PLAN_FLOW_REQUIRED",
      "error",
      "Neuromorphic plan requires a flow.",
      `${path}.flow`,
    ));
  }

  if (holds(trimmedBlankK3(typeof plan.model === "string" && trimJsWhitespace(plan.model) !== null ? trimJsWhitespace(plan.model) : plan.model.trim()))) {
    diagnostics.push(createNeuromorphicDiagnostic(
      "Galerina_NEUROMORPHIC_PLAN_MODEL_REQUIRED",
      "error",
      "Neuromorphic plan requires a model.",
      `${path}.model`,
    ));
  }

  if (holds(positiveSafeIntegerViolationK3(plan.maxEvents))) {
    diagnostics.push(createNeuromorphicDiagnostic(
      "Galerina_NEUROMORPHIC_PLAN_MAX_EVENTS_REQUIRED",
      "error",
      "Neuromorphic plan requires a positive event ceiling (unbounded streams are unsafe).",
      `${path}.maxEvents`,
    ));
  }

  if (holds(np.timeoutMissingK3(b(plan.timeoutMs > 0)))) {
    diagnostics.push(createNeuromorphicDiagnostic(
      "Galerina_NEUROMORPHIC_PLAN_TIMEOUT_REQUIRED",
      "error",
      "Neuromorphic plan requires a positive timeout.",
      `${path}.timeoutMs`,
    ));
  }

  const fallbackIsString = typeof plan.fallback === "string";
  const fallbackUnknown = np.fallbackUnknownK3(b(fallbackIsString), fallbackIsString ? fallbackVocabularyK3(plan.fallback) : -1);
  if (holds(fallbackUnknown)) {
    diagnostics.push(createNeuromorphicDiagnostic(
      "Galerina_NEUROMORPHIC_PLAN_FALLBACK_INVALID",
      "error",
      "Neuromorphic plan fallback must be one of: cpu, gpu, reject.",
      `${path}.fallback`,
    ));
  }

  const emptyTargets = zeroLengthK3(plan.targetPreference.length);
  if (emptyTargets !== -1) {
    const rejectK3 = fallbackIsString ? np.literalEqualsPassK3(literalK3(plan.fallback, LITERAL.reject)) : -1;
    const outcome = np.emptyTargetOutcome(emptyTargets, rejectK3);
    if (outcome === 2) {
      diagnostics.push(createNeuromorphicDiagnostic(
        "Galerina_NEUROMORPHIC_PLAN_NO_TARGET_PREFERENCE",
        "warning",
        `Neuromorphic plan has no target preference; it will always use the "${plan.fallback}" fallback.`,
        `${path}.targetPreference`,
      ));
    } else {
      diagnostics.push(createNeuromorphicDiagnostic(
        "Galerina_NEUROMORPHIC_PLAN_UNSATISFIABLE",
        "error",
        "Neuromorphic plan has no target preference and rejects fallback; it can never execute.",
        `${path}.targetPreference`,
      ));
    }
  }

  return diagnostics;
}

// Build a neuromorphic report over a set of plans, surfacing every plan's
// diagnostics and lifting warnings to the report level.
export function createNeuromorphicReport(input) {
  const warnings = [];

  input.plans.forEach((plan, index) => {
    for (const diagnostic of validateNeuromorphicPlan(plan, `plans.${index}`)) {
      const severityIsString = typeof diagnostic.severity === "string";
      const warning = np.severityIsWarningK3(b(severityIsString), severityIsString ? literalK3(diagnostic.severity, LITERAL.warning) : -1);
      if (warning === 1) warnings.push(diagnostic.message);
    }
  });

  return {
    plans: input.plans,
    warnings,
  };
}
