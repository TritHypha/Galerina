// core-photonic.mjs — thin ESM host adapter for Galerina Core Photonic.
//
// All optical signal, mapping, plan, C10 diagnostic decode, and HOLD-row refusal
// verdicts execute inside the compiled zero-import photonic_policy.wasm and
// photonic_hold_pin.wasm modules.

import { readFileSync } from "node:fs";

function loadWasm(name) {
  const bytes = readFileSync(new URL(`../wasm/${name}.wasm`, import.meta.url));
  const mod = new WebAssembly.Module(bytes);
  if (WebAssembly.Module.imports(mod).length !== 0) {
    throw new Error(`core-photonic: ${name}.wasm must have zero imports`);
  }
  return new WebAssembly.Instance(mod).exports;
}

export const wasm = Object.freeze({
  policy: loadWasm("photonic_policy"),
  holdPin: loadWasm("photonic_hold_pin"),
});

const b = (cond) => (cond ? 1 : 0);

export const PHOTONIC_DIAGNOSTIC_SCHEMA = "fungi.photonic.diagnostic.v1";

const PHOTONIC_DIAGNOSTIC_ALLOWED = ["schema", "code", "severity", "message", "path", "suggestedFix"];
const PHOTONIC_DIAGNOSTIC_REQUIRED = ["schema", "code", "severity", "message"];
const PHOTONIC_DIAGNOSTIC_SEVERITIES = ["warning", "error"];

function freezePhotonicDiagnostics(diagnostics) {
  return Object.freeze([...diagnostics]);
}

function createPhotonicDiagnostic(code, severity, message, path, suggestedFix) {
  return Object.freeze({
    schema: PHOTONIC_DIAGNOSTIC_SCHEMA,
    code,
    severity,
    message,
    ...(path === undefined ? {} : { path }),
    ...(suggestedFix === undefined ? {} : { suggestedFix }),
  });
}

export function defineOpticalSignal(input) {
  const signal = {
    wavelength: { nanometers: input.nanometers },
    phase: { degrees: input.phaseDegrees },
    amplitude: { value: input.amplitude },
  };
  const diagnostics = validateOpticalSignal(signal);
  if (diagnostics.some((diagnostic) => diagnostic.severity === "error")) {
    throw new Error(diagnostics.map((diagnostic) => diagnostic.message).join(" "));
  }
  return signal;
}

export function validateOpticalSignal(signal, path = "signal") {
  const diagnostics = [];
  const wlOk = Number.isFinite(signal.wavelength.nanometers) && signal.wavelength.nanometers > 0;
  if (wasm.policy.wavelengthCode(b(wlOk)) === 1) {
    diagnostics.push(createPhotonicDiagnostic(
      "Galerina_PHOTONIC_WAVELENGTH_INVALID",
      "error",
      "Wavelength must be a positive finite nanometer value.",
      `${path}.wavelength.nanometers`,
    ));
  }
  const phaseOk = Number.isFinite(signal.phase.degrees);
  if (wasm.policy.phaseCode(b(phaseOk)) === 2) {
    diagnostics.push(createPhotonicDiagnostic(
      "Galerina_PHOTONIC_PHASE_INVALID",
      "error",
      "Phase must be a finite degree value.",
      `${path}.phase.degrees`,
    ));
  }
  const ampOk =
    Number.isFinite(signal.amplitude.value) &&
    !Object.is(signal.amplitude.value, -0) &&
    signal.amplitude.value >= 0 &&
    signal.amplitude.value <= 1;
  if (wasm.policy.amplitudeCode(b(ampOk)) === 3) {
    diagnostics.push(createPhotonicDiagnostic(
      "Galerina_PHOTONIC_AMPLITUDE_INVALID",
      "error",
      "Amplitude must be a finite value from 0 to 1, excluding IEEE signed zero.",
      `${path}.amplitude.value`,
    ));
  }
  return freezePhotonicDiagnostics(diagnostics);
}

export function validatePhotonicMapping(mapping, path = "mapping") {
  const diagnostics = [];
  if (wasm.policy.mappingNameCode(b(mapping.galeriname.trim().length > 0)) === 4) {
    diagnostics.push(createPhotonicDiagnostic(
      "Galerina_PHOTONIC_LOGIC_NAME_REQUIRED",
      "error",
      "Photonic mapping requires a logic name.",
      `${path}.galeriname`,
    ));
  }
  if (wasm.policy.mappingStatesPresenceCode(b(mapping.states.length > 0)) === 5) {
    diagnostics.push(createPhotonicDiagnostic(
      "Galerina_PHOTONIC_MAPPING_STATES_REQUIRED",
      "error",
      "Photonic mapping requires at least one state.",
      `${path}.states`,
    ));
  }
  const seenStates = new Set();
  mapping.states.forEach((state, index) => {
    if (wasm.policy.mappingStateNameCode(b(state.state.trim().length > 0)) === 6) {
      diagnostics.push(createPhotonicDiagnostic(
        "Galerina_PHOTONIC_MAPPING_STATE_REQUIRED",
        "error",
        "Photonic mapping state names must be non-empty.",
        `${path}.states.${index}.state`,
      ));
    }
    if (wasm.policy.mappingStateDuplicateCode(b(seenStates.has(state.state))) === 7) {
      diagnostics.push(createPhotonicDiagnostic(
        "Galerina_PHOTONIC_MAPPING_STATE_DUPLICATE",
        "error",
        "Photonic mapping contains a duplicate logic state.",
        `${path}.states.${index}.state`,
      ));
    }
    seenStates.add(state.state);
    diagnostics.push(...validateOpticalSignal(state.signal, `${path}.states.${index}.signal`));
  });
  return freezePhotonicDiagnostics(diagnostics);
}

export function validatePhotonicPlan(plan) {
  const diagnostics = [];
  if (wasm.policy.planNameCode(b(plan.name.trim().length > 0)) === 8) {
    diagnostics.push(createPhotonicDiagnostic(
      "Galerina_PHOTONIC_PLAN_NAME_REQUIRED",
      "error",
      "Photonic plan requires a name.",
      "plan.name",
    ));
  }
  plan.channels.forEach((channel, index) => {
    if (wasm.policy.channelNameCode(b(channel.name.trim().length > 0)) === 9) {
      diagnostics.push(createPhotonicDiagnostic(
        "Galerina_PHOTONIC_CHANNEL_NAME_REQUIRED",
        "error",
        "Optical channels require names.",
        `plan.channels.${index}.name`,
      ));
    }
    diagnostics.push(...validateOpticalSignal(channel.signal, `plan.channels.${index}.signal`));
  });
  plan.mappings.forEach((mapping, index) => {
    diagnostics.push(...validatePhotonicMapping(mapping, `plan.mappings.${index}`));
  });
  return freezePhotonicDiagnostics(diagnostics);
}

export function createPhotonicReport(plan) {
  const diagnostics = validatePhotonicPlan(plan);
  return {
    plan,
    diagnostics,
    warnings: diagnostics
      .filter((diagnostic) => diagnostic.severity === "warning")
      .map((diagnostic) => diagnostic.message),
    channelCount: plan.channels.length,
  };
}

function capturePhotonicDiagnosticRecord(value) {
  try {
    if (
      typeof value !== "object" ||
      value === null ||
      Array.isArray(value) ||
      Object.getPrototypeOf(value) !== Object.prototype
    ) {
      return undefined;
    }
    const captured = {};
    for (const key of Reflect.ownKeys(value)) {
      if (typeof key !== "string" || !PHOTONIC_DIAGNOSTIC_ALLOWED.includes(key)) {
        return undefined;
      }
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      if (descriptor === undefined || !("value" in descriptor) || !descriptor.enumerable) {
        return undefined;
      }
      captured[key] = descriptor.value;
    }
    if (PHOTONIC_DIAGNOSTIC_REQUIRED.some((key) => !Object.prototype.hasOwnProperty.call(captured, key))) {
      return undefined;
    }
    return captured;
  } catch {
    return undefined;
  }
}

export function decodePhotonicDiagnostic(value, path = "diagnostic") {
  const invalid = () => ({
    ok: false,
    diagnostic: createPhotonicDiagnostic(
      "Galerina_PHOTONIC_DIAGNOSTIC_INVALID",
      "error",
      "A photonic diagnostic must be an exact fungi.photonic.diagnostic.v1 record.",
      path,
    ),
  });
  const record = capturePhotonicDiagnosticRecord(value);
  const recordShapeOk = record !== undefined;
  if (!recordShapeOk) {
    wasm.policy.diagnosticDecodeVerdictK3(0, 0, 0, 0, 0, 0);
    return invalid();
  }
  const { schema, code, severity, message, path: locator, suggestedFix } = record;
  const schemaOk = schema === PHOTONIC_DIAGNOSTIC_SCHEMA;
  const codeOk = typeof code === "string" && code.trim().length > 0;
  const severityOk = typeof severity === "string" && PHOTONIC_DIAGNOSTIC_SEVERITIES.includes(severity);
  const messageOk = typeof message === "string" && message.trim().length > 0;
  const optionalOk =
    (locator === undefined || (typeof locator === "string" && locator.trim().length > 0)) &&
    (suggestedFix === undefined || (typeof suggestedFix === "string" && suggestedFix.trim().length > 0));

  if (
    wasm.policy.diagnosticDecodeVerdictK3(
      b(recordShapeOk),
      b(schemaOk),
      b(codeOk),
      b(severityOk),
      b(messageOk),
      b(optionalOk),
    ) !== 1
  ) {
    return invalid();
  }

  return {
    ok: true,
    value: createPhotonicDiagnostic(
      code,
      severity,
      message,
      locator === undefined ? undefined : locator,
      suggestedFix === undefined ? undefined : suggestedFix,
    ),
  };
}

// ---------- HOLD-PIN ----------

export const CORE_PHOTONIC_HOLD_PIN_SCHEMA = "galerina.core-photonic.hold-pin.v1";

export const CORE_PHOTONIC_HOLD_TOPICS = Object.freeze([
  "post-v1-simulation",
  "optical-transport-mode",
  "v02-runtime-planner",
  "fungi-photonic-meanings",
  "experimental-transport",
]);

const HOLD_REFUSAL_CODES = Object.freeze({
  1: "PHOTONIC_POST_V1_SIMULATION_FORBIDDEN",
  2: "PHOTONIC_TRANSPORT_MODE_FORBIDDEN",
  3: "PHOTONIC_RUNTIME_PLANNER_FORBIDDEN",
  4: "PHOTONIC_FUNGI_MEANINGS_FORBIDDEN",
  5: "PHOTONIC_EXPERIMENTAL_TRANSPORT_FORBIDDEN",
  6: "PHOTONIC_HOLD_REQUEST_AUTHORITY_FIELD_PRESENT",
  7: "PHOTONIC_HOLD_REQUEST_MALFORMED",
});

const AUTHORITY_KEYS = new Set([
  "lease", "vokLease", "vokDecision", "decision", "grant", "receipt", "admission",
  "admissionToken", "capabilityToken", "executor", "dispatch", "allow", "authority",
  "kernel", "transportMode", "experimentalRouting", "OpticalTransportMode",
  "PhotonicRuntimeTarget", "PhotonicExecutionPlan", "PhotonicCapability",
]);

const TOPIC_SET = new Set(CORE_PHOTONIC_HOLD_TOPICS);

function isPlainDataObject(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function hasAuthorityField(value, depth) {
  if (depth > 8 || value === null || typeof value !== "object") return false;
  for (const key of Reflect.ownKeys(value)) {
    if (typeof key === "string" && AUTHORITY_KEYS.has(key)) return true;
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (descriptor === undefined || !("value" in descriptor)) return true;
    if (hasAuthorityField(descriptor.value, depth + 1)) return true;
  }
  return false;
}

function refusalFromCode(codeNum) {
  return Object.freeze({
    kind: "REFUSED",
    code: HOLD_REFUSAL_CODES[codeNum] ?? "PHOTONIC_HOLD_REQUEST_MALFORMED",
    authorityReleased: false,
    admissionAuthority: false,
  });
}

export function prepareCorePhotonicHoldRequest(input) {
  const hasAuth = hasAuthorityField(input, 0);
  const plainObj = !hasAuth && isPlainDataObject(input);
  const topicValid = plainObj && typeof input.topic === "string" && TOPIC_SET.has(input.topic);
  const code = wasm.holdPin.holdRequestCode(b(hasAuth), b(plainObj), b(topicValid));
  if (code !== 0) {
    return refusalFromCode(code);
  }
  return Object.freeze({
    kind: "CORE_PHOTONIC_HOLD_REQUEST",
    schema: CORE_PHOTONIC_HOLD_PIN_SCHEMA,
    status: "REQUESTED_NOT_ADMITTED",
    topic: input.topic,
    requires: Object.freeze({
      ownerDecision: true,
      ownerV1ShipDecision: true,
      crossPackageTransportAdjudication: true,
      diagnosticMeaningOwner: true,
    }),
    authorityReleased: false,
    admissionAuthority: false,
  });
}

export function implementPostV1PhotonicSimulation(_input) {
  return refusalFromCode(wasm.holdPin.forbiddenActionCode(1));
}

export function admitOpticalTransportMode(_input) {
  return refusalFromCode(wasm.holdPin.forbiddenActionCode(2));
}

export function implementPhotonicRuntimePlanner(_input) {
  return refusalFromCode(wasm.holdPin.forbiddenActionCode(3));
}

export function rewriteFungiPhotonicMeanings(_input) {
  return refusalFromCode(wasm.holdPin.forbiddenActionCode(4));
}

export function addExperimentalPhotonicTransport(_input) {
  return refusalFromCode(wasm.holdPin.forbiddenActionCode(5));
}
