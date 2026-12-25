// target-photonic.mjs - Thin ESM host adapter for Galerina target-photonic (@galerina/target-photonic, Product Packages Wave, Batch 4).
//
// Pure decision policies live in .fungi modules compiled to zero-import WASM under ../wasm/.
// Every Boolean branch condition observed by this adapter is decided by the WASM
// conditionVerdictK3 policy (+1 holds, -1 does not hold, 0 UNKNOWN -> branch not taken,
// fail closed). Public API shapes, diagnostics, and edge-case semantics match
// the TypeScript package galerina-target-photonic. This adapter has 0 imports from the legacy TypeScript packages.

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

const contractPolicy = loadWasm("target_photonic_contract_policy");

export const wasmModules = Object.freeze({
  contractPolicy,
});

// Route a host-observed condition through the WASM K3 policy. Only +1 takes the branch.
function k3if(condition) {
  return contractPolicy.conditionVerdictK3(condition ? 1 : 0) === 1;
}

// ---- from galerina-target-photonic index.js ----
// ── runtime contract helpers ──────────────────────────────────────────────────
// The interfaces above are the type contract; the helpers below enforce it at
// runtime for lowering plans that arrive as untrusted parsed JSON. Diagnostics
// use fungi.photonic.diagnostic.v1: message is redacted (the former
// safeMessage meaning), severity is required, path is a locator, and
// suggestedFix is advisory only. Fail-closed: physically impossible channels
// and silently-dropped operations are rejected.
export const PHOTONIC_DIAGNOSTIC_SCHEMA = "fungi.photonic.diagnostic.v1";
/**
 * Closed C10 token set. Meanings are unresolved (prior vs v0.2 tables).
 * This package still emits `Galerina_PHOTONIC_*` codes. FUNGI-PHOTONIC-001..006
 * ownership is PROPOSED only and is not promotion beyond planning evidence.
 */
export const FUNGI_PHOTONIC_DIAGNOSTIC_CODES = Object.freeze([
    "FUNGI-PHOTONIC-001",
    "FUNGI-PHOTONIC-002",
    "FUNGI-PHOTONIC-003",
    "FUNGI-PHOTONIC-004",
    "FUNGI-PHOTONIC-005",
    "FUNGI-PHOTONIC-006",
]);
const FUNGI_PHOTONIC_DIAGNOSTIC_CODE_SET = new Set(FUNGI_PHOTONIC_DIAGNOSTIC_CODES);
export function isFungiPhotonicDiagnosticCode(code) {
    return FUNGI_PHOTONIC_DIAGNOSTIC_CODE_SET.has(code);
}
const PHOTONIC_DIAGNOSTIC_ALLOWED = [
    "schema",
    "code",
    "severity",
    "message",
    "path",
    "suggestedFix",
];
const PHOTONIC_DIAGNOSTIC_REQUIRED = [
    "schema",
    "code",
    "severity",
    "message",
];
const PHOTONIC_DIAGNOSTIC_SEVERITIES = [
    "warning",
    "error",
];
const PHOTONIC_STATUSES = [
    "photonic-compatible",
    "photonic-simulation-only",
    "optical-io-only",
    "fallback-required",
    "unsupported",
];
const PHOTONIC_ACTUAL_TARGETS = [
    "photonic_hardware",
    "photonic_sim",
    "photonic_plan",
    "optical_io_interconnect",
    "cpu_fallback",
    "unsupported",
];
const PHOTONIC_OPERATIONS = [
    "matrix-multiply",
    "vector-transform",
    "logic-mapping",
    "tensor-transfer",
    "remote-memory-read",
    "distributed-reduce",
    "signal-routing",
    "unsupported",
];
const MAX_PHOTONIC_TEXT = 256;
const MAX_PHOTONIC_ITEMS = 256;
function hasField(record, field) {
    return Object.prototype.hasOwnProperty.call(record, field);
}
function boundedPhotonicText(value) {
    return typeof value === "string" && value.length <= MAX_PHOTONIC_TEXT;
}
function cloneableData(value) {
    try {
        globalThis.structuredClone(value);
        return true;
    }
    catch {
        return false;
    }
}
function captureExactRecord(value, allowedFields) {
    try {
        if (k3if(typeof value !== "object" || value === undefined || value === null ||
            Array.isArray(value) || Object.getPrototypeOf(value) !== Object.prototype)) {
            return undefined;
        }
        const allowed = new Set(allowedFields);
        const captured = {};
        for (const key of Reflect.ownKeys(value)) {
            if (k3if(typeof key !== "string" || !allowed.has(key)))
                return undefined;
            const descriptor = Object.getOwnPropertyDescriptor(value, key);
            if (k3if(descriptor === undefined || !("value" in descriptor) || !descriptor.enumerable)) {
                return undefined;
            }
            captured[key] = descriptor.value;
        }
        return captured;
    }
    catch {
        return undefined;
    }
}
function captureDenseArray(value) {
    try {
        if (k3if(!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype)) {
            return undefined;
        }
        const lengthDescriptor = Object.getOwnPropertyDescriptor(value, "length");
        if (k3if(lengthDescriptor === undefined || !("value" in lengthDescriptor) ||
            !Number.isSafeInteger(lengthDescriptor.value) ||
            lengthDescriptor.value < 0 || lengthDescriptor.value > MAX_PHOTONIC_ITEMS)) {
            return undefined;
        }
        const length = lengthDescriptor.value;
        const ownKeys = Reflect.ownKeys(value);
        if (k3if(ownKeys.length !== length + 1))
            return undefined;
        const captured = [];
        for (let index = 0; index < length; index += 1) {
            const descriptor = Object.getOwnPropertyDescriptor(value, String(index));
            if (k3if(descriptor === undefined || !("value" in descriptor) || !descriptor.enumerable)) {
                return undefined;
            }
            captured.push(descriptor.value);
        }
        return captured;
    }
    catch {
        return undefined;
    }
}
function decodeOpticalChannel(value) {
    const record = captureExactRecord(value, [
        "channelId", "wavelengthNm", "phaseDegrees", "amplitude",
    ]);
    if (k3if(record === undefined || !hasField(record, "channelId") ||
        !hasField(record, "wavelengthNm") || !boundedPhotonicText(record.channelId) ||
        typeof record.wavelengthNm !== "number" || !cloneableData(value))) {
        return undefined;
    }
    if (k3if(hasField(record, "phaseDegrees") && record.phaseDegrees !== undefined &&
        typeof record.phaseDegrees !== "number"))
        return undefined;
    if (k3if(hasField(record, "amplitude") && record.amplitude !== undefined &&
        typeof record.amplitude !== "number"))
        return undefined;
    return {
        channelId: record.channelId,
        wavelengthNm: record.wavelengthNm,
        ...(record.phaseDegrees === undefined ? {} : { phaseDegrees: record.phaseDegrees }),
        ...(record.amplitude === undefined ? {} : { amplitude: record.amplitude }),
    };
}
function decodeMappedOperation(value) {
    const record = captureExactRecord(value, [
        "operation", "sourceOperation", "targetOperation", "channels",
    ]);
    const channels = record === undefined ? undefined : captureDenseArray(record.channels);
    if (k3if(record === undefined || channels === undefined ||
        !hasField(record, "operation") || !hasField(record, "sourceOperation") ||
        !hasField(record, "targetOperation") || !boundedPhotonicText(record.operation) ||
        !PHOTONIC_OPERATIONS.includes(record.operation) ||
        !boundedPhotonicText(record.sourceOperation) ||
        !boundedPhotonicText(record.targetOperation)))
        return undefined;
    const decodedChannels = [];
    for (const channel of channels) {
        const decoded = decodeOpticalChannel(channel);
        if (k3if(decoded === undefined))
            return undefined;
        decodedChannels.push(decoded);
    }
    if (k3if(!cloneableData(value)))
        return undefined;
    return {
        operation: record.operation,
        sourceOperation: record.sourceOperation,
        targetOperation: record.targetOperation,
        channels: decodedChannels,
    };
}
function decodeUnsupportedOperation(value) {
    const record = captureExactRecord(value, ["operation", "reason", "suggestedFallback"]);
    if (k3if(record === undefined || !boundedPhotonicText(record.operation) ||
        !boundedPhotonicText(record.reason) || !boundedPhotonicText(record.suggestedFallback) ||
        !cloneableData(value)))
        return undefined;
    return {
        operation: record.operation,
        reason: record.reason,
        suggestedFallback: record.suggestedFallback,
    };
}
function decodePhotonicLoweringPlan(value) {
    const record = captureExactRecord(value, [
        "flow", "targetCapability", "status", "mappedOperations", "unsupportedOperations",
    ]);
    const mapped = record === undefined ? undefined : captureDenseArray(record.mappedOperations);
    const unsupported = record === undefined ? undefined : captureDenseArray(record.unsupportedOperations);
    if (k3if(record === undefined || mapped === undefined || unsupported === undefined ||
        !hasField(record, "flow") || !hasField(record, "targetCapability") ||
        !hasField(record, "status") || !boundedPhotonicText(record.flow) ||
        !boundedPhotonicText(record.targetCapability) || !boundedPhotonicText(record.status))) {
        return undefined;
    }
    const decodedMapped = [];
    for (const operation of mapped) {
        const decoded = decodeMappedOperation(operation);
        if (k3if(decoded === undefined))
            return undefined;
        decodedMapped.push(decoded);
    }
    const decodedUnsupported = [];
    for (const operation of unsupported) {
        const decoded = decodeUnsupportedOperation(operation);
        if (k3if(decoded === undefined))
            return undefined;
        decodedUnsupported.push(decoded);
    }
    if (k3if(!cloneableData(value)))
        return undefined;
    return {
        flow: record.flow,
        targetCapability: record.targetCapability,
        status: record.status,
        mappedOperations: decodedMapped,
        unsupportedOperations: decodedUnsupported,
    };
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
function photonicDiagnostic(code, message, path, suggestedFix) {
    return createPhotonicDiagnostic(code, "error", message, path, suggestedFix);
}
function freezePhotonicDiagnostics(diagnostics) {
    return Object.freeze([...diagnostics]);
}
function capturePhotonicDiagnosticRecord(value) {
    try {
        if (k3if(typeof value !== "object" || value === null || Array.isArray(value) ||
            Object.getPrototypeOf(value) !== Object.prototype)) {
            return undefined;
        }
        const captured = {};
        for (const key of Reflect.ownKeys(value)) {
            if (k3if(typeof key !== "string" || !PHOTONIC_DIAGNOSTIC_ALLOWED.includes(key))) {
                return undefined;
            }
            const descriptor = Object.getOwnPropertyDescriptor(value, key);
            if (k3if(descriptor === undefined || !("value" in descriptor) || !descriptor.enumerable)) {
                return undefined;
            }
            captured[key] = descriptor.value;
        }
        if (k3if(PHOTONIC_DIAGNOSTIC_REQUIRED.some((key) => !Object.prototype.hasOwnProperty.call(captured, key)))) {
            return undefined;
        }
        return captured;
    }
    catch {
        return undefined;
    }
}
export function decodePhotonicDiagnostic(value, path = "diagnostic") {
    const invalid = () => ({
        ok: false,
        diagnostic: photonicDiagnostic("Galerina_PHOTONIC_DIAGNOSTIC_INVALID", "A photonic diagnostic must be an exact fungi.photonic.diagnostic.v1 record.", path, "Supply schema, code, severity, and a redacted message; do not use safeMessage."),
    });
    const record = capturePhotonicDiagnosticRecord(value);
    if (k3if(record === undefined))
        return invalid();
    const { schema, code, severity, message, path: locator, suggestedFix } = record;
    if (k3if(schema !== PHOTONIC_DIAGNOSTIC_SCHEMA ||
        typeof code !== "string" || code.trim().length === 0 ||
        typeof severity !== "string" ||
        !PHOTONIC_DIAGNOSTIC_SEVERITIES.includes(severity) ||
        typeof message !== "string" || message.trim().length === 0 ||
        (locator !== undefined && (typeof locator !== "string" || locator.trim().length === 0)) ||
        (suggestedFix !== undefined && (typeof suggestedFix !== "string" || suggestedFix.trim().length === 0)) ||
        (code.startsWith("FUNGI-PHOTONIC-") && !isFungiPhotonicDiagnosticCode(code)))) {
        return invalid();
    }
    return {
        ok: true,
        value: createPhotonicDiagnostic(code, severity, message, locator === undefined ? undefined : locator, suggestedFix === undefined ? undefined : suggestedFix),
    };
}
/** Decode the runtime target label before it can enter an execution-plan report. */
export function decodePhotonicActualTarget(value, path = "actualTarget") {
    if (k3if(typeof value === "string" && PHOTONIC_ACTUAL_TARGETS.includes(value))) {
        return { ok: true, value: value };
    }
    return {
        ok: false,
        diagnostic: photonicDiagnostic("Galerina_PHOTONIC_ACTUAL_TARGET_INVALID", "A photonic execution target must use an admitted runtime label.", path, `Set ${path} to one of the admitted photonic target labels.`),
    };
}
// An optical channel must sit at a physical wavelength (> 0 nm), and — when
// declared — a finite phase and a normalised amplitude in (0, 1].
export function validateOpticalChannelLayout(channel, path = "channel") {
    const decoded = decodeOpticalChannel(channel);
    if (k3if(decoded === undefined)) {
        return freezePhotonicDiagnostics([photonicDiagnostic("Galerina_PHOTONIC_CHANNEL_RECORD_INVALID", "An optical channel must be an exact own-data record.", path, `Replace ${path} with a plain record containing only its admitted fields.`)]);
    }
    const diagnostics = [];
    if (k3if(decoded.channelId.trim().length === 0)) {
        diagnostics.push(photonicDiagnostic("Galerina_PHOTONIC_CHANNEL_ID_REQUIRED", "An optical channel requires an identifier.", `${path}.channelId`, `Set ${path}.channelId to a non-empty value.`));
    }
    if (k3if(!Number.isFinite(decoded.wavelengthNm) || decoded.wavelengthNm <= 0)) {
        diagnostics.push(photonicDiagnostic("Galerina_PHOTONIC_WAVELENGTH_INVALID", "An optical channel wavelength must be a positive number of nanometres.", `${path}.wavelengthNm`, `Set ${path}.wavelengthNm to a finite value greater than 0.`));
    }
    if (k3if(decoded.phaseDegrees !== undefined && !Number.isFinite(decoded.phaseDegrees))) {
        diagnostics.push(photonicDiagnostic("Galerina_PHOTONIC_PHASE_INVALID", "An optical channel phase, when set, must be a finite number of degrees.", `${path}.phaseDegrees`, `Set ${path}.phaseDegrees to a finite value.`));
    }
    if (k3if(decoded.amplitude !== undefined &&
        (!Number.isFinite(decoded.amplitude) ||
            Object.is(decoded.amplitude, -0) ||
            decoded.amplitude < 0 ||
            decoded.amplitude > 1))) {
        diagnostics.push(photonicDiagnostic("Galerina_PHOTONIC_AMPLITUDE_INVALID", "An optical channel amplitude, when set, must be a finite value in [0, 1], excluding IEEE signed zero.", `${path}.amplitude`, `Set ${path}.amplitude to a finite value from 0 to 1 that is not signed zero.`));
    }
    return freezePhotonicDiagnostics(diagnostics);
}
// A lowering plan must carry a known status, explain every unsupported operation
// (a reason AND a concrete fallback — never a silent drop), and actually do
// something (map at least one operation unless it is explicitly unsupported).
export function validatePhotonicLoweringPlan(plan, path = "plan") {
    const decoded = decodePhotonicLoweringPlan(plan);
    if (k3if(decoded === undefined)) {
        return freezePhotonicDiagnostics([photonicDiagnostic("Galerina_PHOTONIC_PLAN_RECORD_INVALID", "A photonic lowering plan must be an exact own-data record with dense nested arrays.", path, `Replace ${path} with a complete plain lowering-plan record.`)]);
    }
    const diagnostics = [];
    if (k3if(!PHOTONIC_STATUSES.includes(decoded.status))) {
        diagnostics.push(photonicDiagnostic("Galerina_PHOTONIC_STATUS_INVALID", "A lowering plan status must be one of the known photonic target statuses.", `${path}.status`, `Set ${path}.status to one of: ${PHOTONIC_STATUSES.join(", ")}.`));
    }
    decoded.mappedOperations.forEach((mapping, mappingIndex) => {
        if (k3if(!PHOTONIC_OPERATIONS.includes(mapping.operation))) {
            diagnostics.push(photonicDiagnostic("Galerina_PHOTONIC_MAPPED_OP_INVALID", "A mapped photonic operation must use a known operation kind.", `${path}.mappedOperations.${mappingIndex}.operation`, `Set ${path}.mappedOperations.${mappingIndex}.operation to a known operation.`));
        }
        mapping.channels.forEach((channel, channelIndex) => {
            diagnostics.push(...validateOpticalChannelLayout(channel, `${path}.mappedOperations.${mappingIndex}.channels.${channelIndex}`));
        });
    });
    decoded.unsupportedOperations.forEach((op, index) => {
        if (k3if(op.reason.trim().length === 0 || op.suggestedFallback.trim().length === 0)) {
            diagnostics.push(photonicDiagnostic("Galerina_PHOTONIC_UNSUPPORTED_OP_UNEXPLAINED", "An unsupported operation must carry both a reason and a suggested fallback.", `${path}.unsupportedOperations.${index}`, `Populate ${path}.unsupportedOperations.${index}.reason and .suggestedFallback.`));
        }
    });
    if (k3if(decoded.status === "photonic-compatible" && decoded.unsupportedOperations.length > 0)) {
        diagnostics.push(photonicDiagnostic("Galerina_PHOTONIC_STATUS_INCONSISTENT", "A plan marked photonic-compatible must not carry unsupported operations.", `${path}.status`, `Either map the unsupported operations or set ${path}.status to fallback-required.`));
    }
    if (k3if(decoded.mappedOperations.length === 0 &&
        decoded.unsupportedOperations.length === 0 &&
        decoded.status !== "unsupported")) {
        diagnostics.push(photonicDiagnostic("Galerina_PHOTONIC_PLAN_EMPTY", "A lowering plan maps no operations and reports none unsupported.", path, `Populate ${path}.mappedOperations or mark ${path}.status as unsupported.`));
    }
    return freezePhotonicDiagnostics(diagnostics);
}
