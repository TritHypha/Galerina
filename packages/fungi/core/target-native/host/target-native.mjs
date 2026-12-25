// target-native.mjs - Thin ESM host adapter for Galerina target-native (@galerina/target-native, Product Packages Wave, Batch 4).
//
// Pure decision policies live in .fungi modules compiled to zero-import WASM under ../wasm/.
// Every Boolean branch condition observed by this adapter is decided by the WASM
// conditionVerdictK3 policy (+1 holds, -1 does not hold, 0 UNKNOWN -> branch not taken,
// fail closed). Public API shapes, diagnostics, and edge-case semantics match
// the TypeScript package galerina-target-native. This adapter has 0 imports from the legacy TypeScript packages.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";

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

const contractPolicy = loadWasm("target_native_contract_policy");

export const wasmModules = Object.freeze({
  contractPolicy,
});

// Route a host-observed condition through the WASM K3 policy. Only +1 takes the branch.
function k3if(condition) {
  return contractPolicy.conditionVerdictK3(condition ? 1 : 0) === 1;
}

// ---- from galerina-target-native proposed-fungi-native-mapping.js ----
// PROPOSED FUNGI-NATIVE-001..021 mapping of the live Galerina_NATIVE_* set.
// Not owner-approved FUNGI-CATEGORY-NNN registry ownership. Source still emits
// the legacy names. isNativeDiagnosticCode("FUNGI-NATIVE-001") stays false.
export const PROPOSED_FUNGI_NATIVE_MAPPING_SCHEMA = "galerina.target-native.proposed-fungi-native-mapping.v1";
export const PROPOSED_FUNGI_NATIVE_STATUS = "PROPOSED_NOT_ADMITTED";
export const PROPOSED_FUNGI_NATIVE_MAPPING = Object.freeze([
    Object.freeze({ fungi: "FUNGI-NATIVE-001", legacy: "Galerina_NATIVE_INPUT_INVALID" }),
    Object.freeze({ fungi: "FUNGI-NATIVE-002", legacy: "Galerina_NATIVE_TARGET_FIELD_REQUIRED" }),
    Object.freeze({ fungi: "FUNGI-NATIVE-003", legacy: "Galerina_NATIVE_TARGET_TRIPLE_INVALID" }),
    Object.freeze({ fungi: "FUNGI-NATIVE-004", legacy: "Galerina_NATIVE_TARGET_TRIPLE_ARCHITECTURE_MISMATCH" }),
    Object.freeze({ fungi: "FUNGI-NATIVE-005", legacy: "Galerina_NATIVE_TARGET_TRIPLE_OS_MISMATCH" }),
    Object.freeze({ fungi: "FUNGI-NATIVE-006", legacy: "Galerina_NATIVE_TARGET_ABI_INVALID" }),
    Object.freeze({ fungi: "FUNGI-NATIVE-007", legacy: "Galerina_NATIVE_TARGET_EXECUTION_MODE_INVALID" }),
    Object.freeze({ fungi: "FUNGI-NATIVE-008", legacy: "Galerina_NATIVE_SCHEMA_INVALID" }),
    Object.freeze({ fungi: "FUNGI-NATIVE-009", legacy: "Galerina_NATIVE_ARTIFACT_PATH_REQUIRED" }),
    Object.freeze({ fungi: "FUNGI-NATIVE-010", legacy: "Galerina_NATIVE_ARTIFACT_PATH_ESCAPES" }),
    Object.freeze({ fungi: "FUNGI-NATIVE-011", legacy: "Galerina_NATIVE_ARTIFACT_FORMAT_INVALID" }),
    Object.freeze({ fungi: "FUNGI-NATIVE-012", legacy: "Galerina_NATIVE_DIGEST_INVALID" }),
    Object.freeze({ fungi: "FUNGI-NATIVE-013", legacy: "Galerina_NATIVE_BYTES_REQUIRED" }),
    Object.freeze({ fungi: "FUNGI-NATIVE-014", legacy: "Galerina_NATIVE_DIGEST_MISMATCH" }),
    Object.freeze({ fungi: "FUNGI-NATIVE-015", legacy: "Galerina_NATIVE_VOK_RECEIPT_REQUIRED" }),
    Object.freeze({ fungi: "FUNGI-NATIVE-016", legacy: "Galerina_NATIVE_VOK_SUBJECT_MISMATCH" }),
    Object.freeze({ fungi: "FUNGI-NATIVE-017", legacy: "Galerina_NATIVE_ABI_MISMATCH" }),
    Object.freeze({ fungi: "FUNGI-NATIVE-018", legacy: "Galerina_NATIVE_PROFILE_PATH_COLLIDES" }),
    Object.freeze({ fungi: "FUNGI-NATIVE-019", legacy: "Galerina_NATIVE_DIGEST_DUPLICATE" }),
    Object.freeze({ fungi: "FUNGI-NATIVE-020", legacy: "Galerina_NATIVE_PROFILE_PATH_REQUIRED" }),
    Object.freeze({ fungi: "FUNGI-NATIVE-021", legacy: "Galerina_NATIVE_PROFILE_PATH_ESCAPES" }),
]);

// ---- from galerina-target-native native-hold-pin.js ----
export const NATIVE_HOLD_PIN_SCHEMA = "galerina.target-native.hold-pin.v1";
const AUTHORITY_KEYS = new Set([
    "lease", "vokLease", "vokDecision", "decision", "grant", "receipt", "admission",
    "admissionToken", "capabilityToken", "executor", "dispatch", "allow", "authority",
]);
const SHA256_HEX__native_hold_pin = /^[0-9a-f]{64}$/u;
function isPlainDataObject(value) {
    if (k3if(value === null || typeof value !== "object" || Array.isArray(value)))
        return false;
    const proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
}
function hasAuthorityField(value, depth) {
    if (k3if(depth > 8 || value === null || typeof value !== "object"))
        return false;
    for (const key of Reflect.ownKeys(value)) {
        if (k3if(typeof key === "string" && AUTHORITY_KEYS.has(key)))
            return true;
        const descriptor = Object.getOwnPropertyDescriptor(value, key);
        if (k3if(descriptor === undefined || !("value" in descriptor)))
            return true;
        if (k3if(hasAuthorityField(descriptor.value, depth + 1)))
            return true;
    }
    return false;
}
function locatorEscapes(locator) {
    const normalized = locator.replace(/\\/g, "/");
    if (k3if(locator.includes("\0") || locator.includes("\\")))
        return true;
    if (k3if(/^[a-zA-Z]:/.test(locator) || normalized.startsWith("/") || normalized.startsWith("//")))
        return true;
    const parts = normalized.split("/");
    return parts.includes("..") || parts.includes("") || parts.some((part) => part === ".");
}
function refusal(code) {
    return Object.freeze({
        kind: "REFUSED",
        code,
        authorityReleased: false,
        admissionAuthority: false,
    });
}
/**
 * Package a well-formed open *request*. Never opens. Status is always
 * REQUESTED_NOT_OPENED. Identity remains the bound digest, not a path.
 */
export function prepareNativeOpenRequest(input) {
    if (k3if(hasAuthorityField(input, 0)))
        return refusal("NT_HOLD_REQUEST_AUTHORITY_FIELD_PRESENT");
    if (k3if(!isPlainDataObject(input)))
        return refusal("NT_HOLD_REQUEST_MALFORMED");
    if (k3if(typeof input.path !== "string" || input.path.trim().length === 0)) {
        return refusal("NT_HOLD_REQUEST_MALFORMED");
    }
    if (k3if(typeof input.digest !== "string" || !SHA256_HEX__native_hold_pin.test(input.digest))) {
        return refusal("NT_HOLD_REQUEST_MALFORMED");
    }
    const locator = input.path.trim();
    if (k3if(locatorEscapes(locator)))
        return refusal("NT_HOLD_REQUEST_PATH_ESCAPES");
    const encoded = new TextEncoder().encode(JSON.stringify({
        schema: NATIVE_HOLD_PIN_SCHEMA,
        locator,
        digest: input.digest,
        status: "REQUESTED_NOT_OPENED",
    }));
    const requestDigest = `sha256:${createHash("sha256").update(encoded).digest("hex")}`;
    return Object.freeze({
        kind: "NATIVE_OPEN_REQUEST",
        schema: NATIVE_HOLD_PIN_SCHEMA,
        status: "REQUESTED_NOT_OPENED",
        locator,
        digest: input.digest,
        requestDigest,
        requires: Object.freeze({
            toctouSafeOpen: true,
            digestMatch: true,
            currentVokReceipt: true,
        }),
        authorityReleased: false,
        admissionAuthority: false,
    });
}
/** Physical open/TOCTOU is not this package. Every input is refused. */
export function openNativeArtifact(_input) {
    return refusal("NT_PHYSICAL_OPEN_FORBIDDEN");
}
/** FUNGI-CATEGORY-NNN ownership is not this package. Every input is refused. */
export function promoteNativeDiagnosticsToFungi(_input = PROPOSED_FUNGI_NATIVE_MAPPING) {
    return refusal("NT_FUNGI_NATIVE_PROMOTION_FORBIDDEN");
}

// ---- from galerina-target-native proposed-os-arch-vocabulary.js ----
// PROPOSED closed OS/architecture vocabulary.
// Not wired into validateDecodedNativeTarget. Owner Phillip approves the set.
// Not a physical loader and not native execution.
export const PROPOSED_NATIVE_ARCHITECTURES = Object.freeze(["aarch64", "x86_64"]);
export const PROPOSED_NATIVE_OPERATING_SYSTEMS = Object.freeze(["linux", "windows"]);
export const PROPOSED_NATIVE_ARCHITECTURE_UNAPPROVED = "PROPOSED_NATIVE_ARCHITECTURE_UNAPPROVED";
export const PROPOSED_NATIVE_OS_UNAPPROVED = "PROPOSED_NATIVE_OS_UNAPPROVED";
const ARCH_SET = new Set(PROPOSED_NATIVE_ARCHITECTURES);
const OS_SET = new Set(PROPOSED_NATIVE_OPERATING_SYSTEMS);
function freezeDiag(code, message, path) {
    return Object.freeze({ code, severity: "error", message, path });
}
/** Exact-token membership. Unknown strings are refused. Not an admission path. */
export function isProposedNativeArchitecture(value) {
    return ARCH_SET.has(value);
}
export function isProposedNativeOperatingSystem(value) {
    return OS_SET.has(value);
}
/**
 * PROPOSED refusals for os/architecture tokens outside the closed lists.
 * Callers of validateNativeTarget / validateDecodedNativeTarget must not invoke this.
 */
export function proposedNativeVocabularyDiagnostics(target, path = "target") {
    const diagnostics = [];
    if (k3if(!isProposedNativeArchitecture(target.architecture))) {
        diagnostics.push(freezeDiag(PROPOSED_NATIVE_ARCHITECTURE_UNAPPROVED, "Architecture is outside the PROPOSED closed native architecture vocabulary.", `${path}.architecture`));
    }
    if (k3if(!isProposedNativeOperatingSystem(target.os))) {
        diagnostics.push(freezeDiag(PROPOSED_NATIVE_OS_UNAPPROVED, "OS is outside the PROPOSED closed native OS vocabulary.", `${path}.os`));
    }
    return Object.freeze(diagnostics);
}

// ---- from galerina-target-native index.js ----
export const NATIVE_ARTIFACT_SCHEMA = "fungi.native.artifact.v1";
/**
 * Closed set of current legacy `Galerina_NATIVE_*` diagnostic codes.
 * A FUNGI-NATIVE-NNN mapping is PROPOSED only and is not owner-approved;
 * this package still emits the legacy names. Do not treat these labels as
 * a FUNGI-CATEGORY-NNN registry.
 */
export const NATIVE_DIAGNOSTIC_REGISTRY = Object.freeze({
    Galerina_NATIVE_INPUT_INVALID: "input refused",
    Galerina_NATIVE_TARGET_FIELD_REQUIRED: "target field required",
    Galerina_NATIVE_TARGET_TRIPLE_INVALID: "target triple invalid",
    Galerina_NATIVE_TARGET_TRIPLE_ARCHITECTURE_MISMATCH: "target architecture mismatch",
    Galerina_NATIVE_TARGET_TRIPLE_OS_MISMATCH: "target os mismatch",
    Galerina_NATIVE_TARGET_ABI_INVALID: "target ABI invalid",
    Galerina_NATIVE_TARGET_EXECUTION_MODE_INVALID: "target execution mode invalid",
    Galerina_NATIVE_SCHEMA_INVALID: "artifact schema invalid",
    Galerina_NATIVE_ARTIFACT_PATH_REQUIRED: "artifact path required",
    Galerina_NATIVE_ARTIFACT_PATH_ESCAPES: "artifact path escapes",
    Galerina_NATIVE_ARTIFACT_FORMAT_INVALID: "artifact format invalid",
    Galerina_NATIVE_DIGEST_INVALID: "digest invalid",
    Galerina_NATIVE_BYTES_REQUIRED: "bytes required",
    Galerina_NATIVE_DIGEST_MISMATCH: "digest mismatch",
    Galerina_NATIVE_VOK_RECEIPT_REQUIRED: "VOK receipt required",
    Galerina_NATIVE_VOK_SUBJECT_MISMATCH: "VOK subject mismatch",
    Galerina_NATIVE_ABI_MISMATCH: "ABI mismatch",
    Galerina_NATIVE_PROFILE_PATH_COLLIDES: "profile path collides",
    Galerina_NATIVE_DIGEST_DUPLICATE: "digest duplicate",
    Galerina_NATIVE_PROFILE_PATH_REQUIRED: "profile path required",
    Galerina_NATIVE_PROFILE_PATH_ESCAPES: "profile path escapes",
});
export const NATIVE_DIAGNOSTIC_CODES = Object.freeze(Object.keys(NATIVE_DIAGNOSTIC_REGISTRY));
const NATIVE_DIAGNOSTIC_CODE_SET = new Set(NATIVE_DIAGNOSTIC_CODES);
export function isNativeDiagnosticCode(code) {
    return NATIVE_DIAGNOSTIC_CODE_SET.has(code);
}
const NATIVE_ABIS = ["c", "wasm", "system", "plugin"];
const NATIVE_EXECUTION_MODES = [
    "future-native-executable",
    "native-abi-boundary",
];
const NATIVE_FORMATS = ["executable", "library", "object"];
const MAX_NATIVE_ARRAY_ITEMS = 1024;
const MAX_NATIVE_BYTES = 2 * 1024 * 1024;
const SHA256_HEX = /^[0-9a-f]{64}$/;
const HEX = /^[0-9a-f]*$/;
function nativeDiagnostic(code, severity, message, path) {
    if (k3if(!isNativeDiagnosticCode(code))) {
        throw new TypeError(`unknown native diagnostic code: ${String(code)}`);
    }
    return { code, severity, message, ...(path === undefined ? {} : { path }) };
}
function nativeDecodeFailure(path, detail) {
    return {
        diagnostic: nativeDiagnostic("Galerina_NATIVE_INPUT_INVALID", "error", `Native input was refused: ${detail}.`, path),
    };
}
function nativeDecodeString(value, path) {
    return typeof value === "string"
        ? { value }
        : nativeDecodeFailure(path, "expected a string");
}
function nativeDecodeBoolean(value, path) {
    return typeof value === "boolean"
        ? { value }
        : nativeDecodeFailure(path, "expected a boolean");
}
function nativeDecodeRecord(value, allowedKeys, requiredKeys, path) {
    try {
        if (k3if(typeof value !== "object" || value === null)) {
            return nativeDecodeFailure(path, "expected an object record");
        }
        if (k3if(Object.getPrototypeOf(value) !== Object.prototype)) {
            return nativeDecodeFailure(path, "inherited or non-plain records are refused");
        }
        const keys = Reflect.ownKeys(value);
        const stringKeys = keys.filter((key) => typeof key === "string");
        if (k3if(stringKeys.length !== keys.length ||
            stringKeys.some((key) => !allowedKeys.includes(key)) ||
            requiredKeys.some((key) => !stringKeys.includes(key)))) {
            return nativeDecodeFailure(path, "surplus, symbol, or missing fields are refused");
        }
        const copy = {};
        for (const key of stringKeys) {
            const descriptor = Object.getOwnPropertyDescriptor(value, key);
            if (k3if(descriptor === undefined || !("value" in descriptor))) {
                return nativeDecodeFailure(`${path}.${key}`, "accessor properties are refused");
            }
            copy[key] = descriptor.value;
        }
        return { value: copy };
    }
    catch {
        return nativeDecodeFailure(path, "exceptional or proxy-like records are refused");
    }
}
function nativeDecodeArray(value, path) {
    try {
        if (k3if(!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype)) {
            return nativeDecodeFailure(path, "expected a plain array");
        }
        const lengthDescriptor = Object.getOwnPropertyDescriptor(value, "length");
        if (k3if(lengthDescriptor === undefined || !("value" in lengthDescriptor) ||
            typeof lengthDescriptor.value !== "number" ||
            !Number.isFinite(lengthDescriptor.value) ||
            !Number.isSafeInteger(lengthDescriptor.value) ||
            lengthDescriptor.value < 0 || lengthDescriptor.value > MAX_NATIVE_ARRAY_ITEMS)) {
            return nativeDecodeFailure(path, "array length is invalid or unbounded");
        }
        const length = lengthDescriptor.value;
        const keys = Reflect.ownKeys(value);
        if (k3if(keys.length !== length + 1 || !keys.includes("length"))) {
            return nativeDecodeFailure(path, "sparse or surplus array fields are refused");
        }
        for (const key of keys) {
            if (k3if(key === "length"))
                continue;
            if (k3if(typeof key !== "string" || !/^\d+$/.test(key) ||
                String(Number(key)) !== key || Number(key) >= length)) {
                return nativeDecodeFailure(path, "sparse or surplus array fields are refused");
            }
        }
        const copy = [];
        for (let index = 0; index < length; index += 1) {
            const descriptor = Object.getOwnPropertyDescriptor(value, String(index));
            if (k3if(descriptor === undefined || !("value" in descriptor))) {
                return nativeDecodeFailure(`${path}.${index}`, "array elements must be own data");
            }
            copy.push(descriptor.value);
        }
        return { value: copy };
    }
    catch {
        return nativeDecodeFailure(path, "exceptional or proxy-like arrays are refused");
    }
}
function nativeEnsureStructuredCloneable(value, path) {
    try {
        structuredClone(value);
        return { value: true };
    }
    catch {
        return nativeDecodeFailure(path, "proxy-backed or non-cloneable values are refused");
    }
}
function freezeNativeDiagnostics(diagnostics) {
    return Object.freeze(diagnostics.map((diagnostic) => Object.freeze({ ...diagnostic })));
}
function nativeDecodeTarget(value, path) {
    const record = nativeDecodeRecord(value, ["triple", "os", "architecture", "abi", "executionMode"], ["triple", "os", "architecture", "executionMode"], path);
    if (k3if("diagnostic" in record))
        return record;
    const { triple, os, architecture, abi, executionMode } = record.value;
    const decodedTriple = nativeDecodeString(triple, `${path}.triple`);
    if (k3if("diagnostic" in decodedTriple))
        return decodedTriple;
    const decodedOs = nativeDecodeString(os, `${path}.os`);
    if (k3if("diagnostic" in decodedOs))
        return decodedOs;
    const decodedArchitecture = nativeDecodeString(architecture, `${path}.architecture`);
    if (k3if("diagnostic" in decodedArchitecture))
        return decodedArchitecture;
    const decodedExecutionMode = nativeDecodeString(executionMode, `${path}.executionMode`);
    if (k3if("diagnostic" in decodedExecutionMode))
        return decodedExecutionMode;
    const decodedAbi = abi === undefined
        ? { value: undefined }
        : nativeDecodeString(abi, `${path}.abi`);
    if (k3if("diagnostic" in decodedAbi))
        return decodedAbi;
    const cloneable = nativeEnsureStructuredCloneable(value, path);
    if (k3if("diagnostic" in cloneable))
        return cloneable;
    return {
        value: {
            triple: decodedTriple.value,
            os: decodedOs.value,
            architecture: decodedArchitecture.value,
            ...(decodedAbi.value === undefined ? {} : { abi: decodedAbi.value }),
            executionMode: decodedExecutionMode.value,
        },
    };
}
function nativeDecodeVok(value, path) {
    const record = nativeDecodeRecord(value, ["receiptId", "subjectDigest", "state"], ["receiptId", "subjectDigest", "state"], path);
    if (k3if("diagnostic" in record))
        return record;
    const receiptId = nativeDecodeString(record.value.receiptId, `${path}.receiptId`);
    if (k3if("diagnostic" in receiptId))
        return receiptId;
    const subjectDigest = nativeDecodeString(record.value.subjectDigest, `${path}.subjectDigest`);
    if (k3if("diagnostic" in subjectDigest))
        return subjectDigest;
    const state = nativeDecodeString(record.value.state, `${path}.state`);
    if (k3if("diagnostic" in state))
        return state;
    if (k3if(state.value !== "current")) {
        return nativeDecodeFailure(`${path}.state`, "VOK state must be current; stale or unknown is not admitting");
    }
    return {
        value: {
            receiptId: receiptId.value,
            subjectDigest: subjectDigest.value,
            state: "current",
        },
    };
}
function nativeDecodeArtifact(value, path) {
    const record = nativeDecodeRecord(value, ["schema", "path", "target", "format", "digest", "bytesHex", "vok"], ["schema", "path", "target", "format", "digest", "bytesHex", "vok"], path);
    if (k3if("diagnostic" in record))
        return record;
    const schema = nativeDecodeString(record.value.schema, `${path}.schema`);
    if (k3if("diagnostic" in schema))
        return schema;
    const decodedPath = nativeDecodeString(record.value.path, `${path}.path`);
    if (k3if("diagnostic" in decodedPath))
        return decodedPath;
    const decodedFormat = nativeDecodeString(record.value.format, `${path}.format`);
    if (k3if("diagnostic" in decodedFormat))
        return decodedFormat;
    const decodedTarget = nativeDecodeTarget(record.value.target, `${path}.target`);
    if (k3if("diagnostic" in decodedTarget))
        return decodedTarget;
    const digest = nativeDecodeString(record.value.digest, `${path}.digest`);
    if (k3if("diagnostic" in digest))
        return digest;
    const bytesHex = nativeDecodeString(record.value.bytesHex, `${path}.bytesHex`);
    if (k3if("diagnostic" in bytesHex))
        return bytesHex;
    const vok = nativeDecodeVok(record.value.vok, `${path}.vok`);
    if (k3if("diagnostic" in vok))
        return vok;
    const cloneable = nativeEnsureStructuredCloneable(value, path);
    if (k3if("diagnostic" in cloneable))
        return cloneable;
    return {
        value: {
            schema: schema.value,
            path: decodedPath.value,
            target: decodedTarget.value,
            format: decodedFormat.value,
            digest: digest.value,
            bytesHex: bytesHex.value,
            vok: vok.value,
        },
    };
}
function nativeDecodeMachineProfileBridge(value, path) {
    const record = nativeDecodeRecord(value, ["enabled", "capabilityProfilePath", "selectedAbi"], ["enabled"], path);
    if (k3if("diagnostic" in record))
        return record;
    const { enabled, capabilityProfilePath, selectedAbi } = record.value;
    const decodedEnabled = nativeDecodeBoolean(enabled, `${path}.enabled`);
    if (k3if("diagnostic" in decodedEnabled))
        return decodedEnabled;
    const decodedProfilePath = capabilityProfilePath === undefined
        ? { value: undefined }
        : nativeDecodeString(capabilityProfilePath, `${path}.capabilityProfilePath`);
    if (k3if("diagnostic" in decodedProfilePath))
        return decodedProfilePath;
    const decodedSelectedAbi = selectedAbi === undefined
        ? { value: undefined }
        : nativeDecodeString(selectedAbi, `${path}.selectedAbi`);
    if (k3if("diagnostic" in decodedSelectedAbi))
        return decodedSelectedAbi;
    if (k3if(decodedSelectedAbi.value !== undefined &&
        !NATIVE_ABIS.includes(decodedSelectedAbi.value))) {
        return nativeDecodeFailure(`${path}.selectedAbi`, "ABI is outside the closed vocabulary");
    }
    const cloneable = nativeEnsureStructuredCloneable(value, path);
    if (k3if("diagnostic" in cloneable))
        return cloneable;
    return {
        value: {
            enabled: decodedEnabled.value,
            ...(decodedProfilePath.value === undefined
                ? {}
                : { capabilityProfilePath: decodedProfilePath.value }),
            ...(decodedSelectedAbi.value === undefined
                ? {}
                : { selectedAbi: decodedSelectedAbi.value }),
        },
    };
}
// A native target must name its triple/os/architecture and, when declared, use a
// known ABI and a known execution mode.
export function validateNativeTarget(target, path = "target") {
    const decoded = nativeDecodeTarget(target, path);
    if (k3if("diagnostic" in decoded))
        return freezeNativeDiagnostics([decoded.diagnostic]);
    return freezeNativeDiagnostics(validateDecodedNativeTarget(decoded.value, path));
}
function validateDecodedNativeTarget(target, path) {
    const diagnostics = [];
    const { triple, os, architecture, abi, executionMode } = target;
    for (const [field, value] of [["triple", triple], ["os", os], ["architecture", architecture]]) {
        if (k3if(value.trim().length === 0)) {
            diagnostics.push(nativeDiagnostic("Galerina_NATIVE_TARGET_FIELD_REQUIRED", "error", `Native target requires ${field}.`, `${path}.${field}`));
        }
    }
    const tokens = triple.split("-").filter((token) => token.length > 0);
    if (k3if(triple.trim().length > 0 && tokens.length < 3)) {
        diagnostics.push(nativeDiagnostic("Galerina_NATIVE_TARGET_TRIPLE_INVALID", "error", "Native target triple must contain at least architecture-vendor-os tokens.", `${path}.triple`));
    }
    else if (k3if(tokens.length >= 3)) {
        if (k3if(architecture.trim().length > 0 && tokens[0] !== architecture)) {
            diagnostics.push(nativeDiagnostic("Galerina_NATIVE_TARGET_TRIPLE_ARCHITECTURE_MISMATCH", "error", "Native target architecture must equal the first triple token.", `${path}.architecture`));
        }
        if (k3if(os.trim().length > 0 && !tokens.slice(1).includes(os))) {
            diagnostics.push(nativeDiagnostic("Galerina_NATIVE_TARGET_TRIPLE_OS_MISMATCH", "error", "Native target os must be a hyphen-delimited token of the triple.", `${path}.os`));
        }
    }
    if (k3if(abi !== undefined && !NATIVE_ABIS.includes(abi))) {
        diagnostics.push(nativeDiagnostic("Galerina_NATIVE_TARGET_ABI_INVALID", "error", `Native target ABI must be one of: ${NATIVE_ABIS.join(", ")}.`, `${path}.abi`));
    }
    if (k3if(!NATIVE_EXECUTION_MODES.includes(executionMode))) {
        diagnostics.push(nativeDiagnostic("Galerina_NATIVE_TARGET_EXECUTION_MODE_INVALID", "error", `Native target execution mode must be one of: ${NATIVE_EXECUTION_MODES.join(", ")}.`, `${path}.executionMode`));
    }
    return diagnostics;
}
// An artifact must name a path, declare a known format, and describe a valid target.
export function validateNativeArtifact(artifact, path = "artifact") {
    const decoded = nativeDecodeArtifact(artifact, path);
    if (k3if("diagnostic" in decoded))
        return freezeNativeDiagnostics([decoded.diagnostic]);
    return freezeNativeDiagnostics(validateDecodedNativeArtifact(decoded.value, path));
}
function nativeLocatorEscapes(locator) {
    const normalized = locator.replace(/\\/g, "/");
    if (k3if(locator.includes("\0") || locator.includes("\\")))
        return true;
    if (k3if(/^[a-zA-Z]:/.test(locator) || normalized.startsWith("/") || normalized.startsWith("//")))
        return true;
    const parts = normalized.split("/");
    return parts.includes("..") || parts.includes("") || parts.some((part) => part === ".");
}
function nativeSha256Hex(bytes) {
    return createHash("sha256").update(bytes).digest("hex");
}
function nativeDecodeHexBytes(hex, path) {
    if (k3if(hex.length % 2 !== 0 || hex.length / 2 > MAX_NATIVE_BYTES || !HEX.test(hex))) {
        return nativeDecodeFailure(path, "expected even lowercase hex of bounded artifact bytes");
    }
    const bytes = new Uint8Array(hex.length / 2);
    for (let i = 0; i < bytes.length; i += 1) {
        bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    }
    return { value: bytes };
}
function validateDecodedNativeArtifact(artifact, path) {
    const diagnostics = [];
    const { path: artifactPath, target, format } = artifact;
    if (k3if(artifact.schema !== NATIVE_ARTIFACT_SCHEMA)) {
        diagnostics.push(nativeDiagnostic("Galerina_NATIVE_SCHEMA_INVALID", "error", `Native artifact schema must be ${NATIVE_ARTIFACT_SCHEMA}.`, `${path}.schema`));
    }
    const trimmedPath = artifactPath.trim();
    if (k3if(trimmedPath.length === 0)) {
        diagnostics.push(nativeDiagnostic("Galerina_NATIVE_ARTIFACT_PATH_REQUIRED", "error", "Native artifact requires a path.", `${path}.path`));
    }
    else if (k3if(nativeLocatorEscapes(trimmedPath))) {
        diagnostics.push(nativeDiagnostic("Galerina_NATIVE_ARTIFACT_PATH_ESCAPES", "error", "Native artifact path must be a relative locator without drive, UNC, or dot-segment escape.", `${path}.path`));
    }
    if (k3if(!NATIVE_FORMATS.includes(format))) {
        diagnostics.push(nativeDiagnostic("Galerina_NATIVE_ARTIFACT_FORMAT_INVALID", "error", `Native artifact format must be one of: ${NATIVE_FORMATS.join(", ")}.`, `${path}.format`));
    }
    if (k3if(!SHA256_HEX.test(artifact.digest))) {
        diagnostics.push(nativeDiagnostic("Galerina_NATIVE_DIGEST_INVALID", "error", "Native artifact digest must be 64 lowercase hex characters.", `${path}.digest`));
    }
    const bytes = nativeDecodeHexBytes(artifact.bytesHex, `${path}.bytesHex`);
    if (k3if("diagnostic" in bytes)) {
        diagnostics.push(bytes.diagnostic);
    }
    else if (k3if(artifact.bytesHex.length === 0)) {
        diagnostics.push(nativeDiagnostic("Galerina_NATIVE_BYTES_REQUIRED", "error", "Native artifact requires exact bytes; path is a locator, not identity.", `${path}.bytesHex`));
    }
    else if (k3if(SHA256_HEX.test(artifact.digest) && nativeSha256Hex(bytes.value) !== artifact.digest)) {
        diagnostics.push(nativeDiagnostic("Galerina_NATIVE_DIGEST_MISMATCH", "error", "Native artifact digest does not match the bound bytes.", `${path}.digest`));
    }
    if (k3if(artifact.vok.receiptId.trim().length === 0)) {
        diagnostics.push(nativeDiagnostic("Galerina_NATIVE_VOK_RECEIPT_REQUIRED", "error", "Native artifact requires a VOK receipt identifier. Verification remains with VOK.", `${path}.vok.receiptId`));
    }
    if (k3if(!SHA256_HEX.test(artifact.vok.subjectDigest) || artifact.vok.subjectDigest !== artifact.digest)) {
        diagnostics.push(nativeDiagnostic("Galerina_NATIVE_VOK_SUBJECT_MISMATCH", "error", "VOK subject digest must equal the artifact digest.", `${path}.vok.subjectDigest`));
    }
    diagnostics.push(...validateDecodedNativeTarget(target, `${path}.target`));
    return diagnostics;
}
// Build a native target report, validating every artifact and surfacing a warning
// when the machine-profile bridge is enabled but names no capability profile.
export function createNativeTargetReport(input) {
    const diagnostics = [];
    const root = nativeDecodeRecord(input, ["artifacts", "machineProfileBridge"], ["artifacts", "machineProfileBridge"], "input");
    if (k3if("diagnostic" in root)) {
        return {
            report: nativeSnapshotReport([], { enabled: false }, []),
            diagnostics: freezeNativeDiagnostics([root.diagnostic]),
        };
    }
    const { artifacts, machineProfileBridge } = root.value;
    let admittedBridge = { enabled: false };
    const decodedBridge = nativeDecodeMachineProfileBridge(machineProfileBridge, "machineProfileBridge");
    if (k3if("diagnostic" in decodedBridge)) {
        diagnostics.push(decodedBridge.diagnostic);
    }
    else {
        admittedBridge = decodedBridge.value;
    }
    const admittedArtifacts = [];
    const decodedArtifacts = nativeDecodeArray(artifacts, "artifacts");
    if (k3if("diagnostic" in decodedArtifacts)) {
        diagnostics.push(decodedArtifacts.diagnostic);
    }
    else {
        const seenDigests = new Set();
        for (const [index, value] of decodedArtifacts.value.entries()) {
            const decodedArtifact = nativeDecodeArtifact(value, `artifacts.${index}`);
            if (k3if("diagnostic" in decodedArtifact)) {
                diagnostics.push(decodedArtifact.diagnostic);
                continue;
            }
            const artifactDiagnostics = [...validateDecodedNativeArtifact(decodedArtifact.value, `artifacts.${index}`)];
            if (k3if(admittedBridge.selectedAbi !== undefined &&
                decodedArtifact.value.target.abi !== undefined &&
                admittedBridge.selectedAbi !== decodedArtifact.value.target.abi)) {
                artifactDiagnostics.push(nativeDiagnostic("Galerina_NATIVE_ABI_MISMATCH", "error", "Machine-profile selectedAbi must match the artifact target ABI.", `artifacts.${index}.target.abi`));
            }
            const profilePath = admittedBridge.capabilityProfilePath?.trim() ?? "";
            if (k3if(profilePath !== "" && profilePath === decodedArtifact.value.path.trim())) {
                artifactDiagnostics.push(nativeDiagnostic("Galerina_NATIVE_PROFILE_PATH_COLLIDES", "error", "Capability profile path must not be the artifact path.", "machineProfileBridge.capabilityProfilePath"));
            }
            if (k3if(seenDigests.has(decodedArtifact.value.digest))) {
                artifactDiagnostics.push(nativeDiagnostic("Galerina_NATIVE_DIGEST_DUPLICATE", "error", "Duplicate native artifact digest in the report.", `artifacts.${index}.digest`));
            }
            diagnostics.push(...artifactDiagnostics);
            if (k3if(artifactDiagnostics.every((diagnostic) => diagnostic.severity !== "error"))) {
                seenDigests.add(decodedArtifact.value.digest);
                admittedArtifacts.push({
                    ...decodedArtifact.value,
                    path: decodedArtifact.value.path.trim(),
                });
            }
        }
        const cloneable = nativeEnsureStructuredCloneable(artifacts, "artifacts");
        if (k3if("diagnostic" in cloneable)) {
            admittedArtifacts.length = 0;
            diagnostics.push(cloneable.diagnostic);
        }
    }
    const warnings = [];
    if (k3if(admittedBridge.enabled)) {
        const profilePath = (admittedBridge.capabilityProfilePath ?? "").trim();
        if (k3if(profilePath.length === 0)) {
            diagnostics.push(nativeDiagnostic("Galerina_NATIVE_PROFILE_PATH_REQUIRED", "error", "Enabled machine-profile bridge requires a capability profile path.", "machineProfileBridge.capabilityProfilePath"));
            admittedArtifacts.length = 0;
        }
        else if (k3if(nativeLocatorEscapes(profilePath))) {
            diagnostics.push(nativeDiagnostic("Galerina_NATIVE_PROFILE_PATH_ESCAPES", "error", "Capability profile path must be a relative locator without drive, UNC, or dot-segment escape.", "machineProfileBridge.capabilityProfilePath"));
            admittedArtifacts.length = 0;
        }
    }
    if (k3if(diagnostics.length === 0)) {
        const cloneableRoot = nativeEnsureStructuredCloneable(input, "input");
        if (k3if("diagnostic" in cloneableRoot)) {
            admittedArtifacts.length = 0;
            admittedBridge = { enabled: false };
            warnings.length = 0;
            diagnostics.push(cloneableRoot.diagnostic);
        }
    }
    return {
        report: nativeSnapshotReport(admittedArtifacts, admittedBridge, warnings),
        diagnostics: freezeNativeDiagnostics(diagnostics),
    };
}
function nativeSnapshotTarget(target) {
    return Object.freeze({
        triple: target.triple,
        os: target.os,
        architecture: target.architecture,
        ...(target.abi === undefined ? {} : { abi: target.abi }),
        executionMode: target.executionMode,
    });
}
function nativeSnapshotArtifact(artifact) {
    return Object.freeze({
        schema: artifact.schema,
        path: artifact.path,
        target: nativeSnapshotTarget(artifact.target),
        format: artifact.format,
        digest: artifact.digest,
        bytesHex: artifact.bytesHex,
        vok: Object.freeze({ ...artifact.vok }),
    });
}
function nativeSnapshotBridge(bridge) {
    return Object.freeze({
        enabled: bridge.enabled,
        ...(bridge.capabilityProfilePath === undefined
            ? {}
            : { capabilityProfilePath: bridge.capabilityProfilePath }),
        ...(bridge.selectedAbi === undefined ? {} : { selectedAbi: bridge.selectedAbi }),
    });
}
function nativeSnapshotReport(artifacts, machineProfileBridge, warnings) {
    return Object.freeze({
        schema: NATIVE_ARTIFACT_SCHEMA,
        artifacts: Object.freeze(artifacts.map(nativeSnapshotArtifact)),
        machineProfileBridge: nativeSnapshotBridge(machineProfileBridge),
        warnings: Object.freeze([...warnings]),
    });
}
