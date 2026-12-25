// target-wasm.mjs - Thin ESM host adapter for Galerina target-wasm (@galerina/target-wasm, Product Packages Wave, Batch 4).
//
// Pure decision policies live in .fungi modules compiled to zero-import WASM under ../wasm/.
// Every Boolean branch condition observed by this adapter is decided by the WASM
// conditionVerdictK3 policy (+1 holds, -1 does not hold, 0 UNKNOWN -> branch not taken,
// fail closed). Public API shapes, diagnostics, and edge-case semantics match
// the TypeScript package galerina-target-wasm. This adapter has 0 imports from the legacy TypeScript packages.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { isProxy as isNodeProxy } from "node:util/types";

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

const contractPolicy = loadWasm("target_wasm_contract_policy");

export const wasmModules = Object.freeze({
  contractPolicy,
});

// Route a host-observed condition through the WASM K3 policy. Only +1 takes the branch.
function k3if(condition) {
  return contractPolicy.conditionVerdictK3(condition ? 1 : 0) === 1;
}

// ---- from galerina-target-wasm index.js ----
export const WASM_ARTEFACT_SCHEMA = "fungi.wasm.artefact.v1";
export const WASM_FALLBACK_SCHEMA = "fungi.wasm.fallback.v1";
export const WASM_HANDOFF_SCHEMA = "fungi.wasm.handoff.v1";
/** Owned diagnostic registry. Legacy Galerina_WASM_* names are retired. */
export const WASM_DIAGNOSTIC_REGISTRY = Object.freeze({
    "FUNGI-WASM-001": "input refused",
    "FUNGI-WASM-002": "artefact schema invalid",
    "FUNGI-WASM-003": "artefact path required",
    "FUNGI-WASM-004": "artefact path escapes",
    "FUNGI-WASM-005": "runtime invalid",
    "FUNGI-WASM-006": "digest invalid",
    "FUNGI-WASM-007": "digest mismatch",
    "FUNGI-WASM-008": "bytes required",
    "FUNGI-WASM-009": "attestation digest invalid",
    "FUNGI-WASM-010": "attestation forged",
    "FUNGI-WASM-011": "attestation profile invalid",
    "FUNGI-WASM-012": "certified signature required",
    "FUNGI-WASM-013": "limits invalid",
    "FUNGI-WASM-014": "no exports",
    "FUNGI-WASM-015": "export duplicate",
    "FUNGI-WASM-016": "import duplicate",
    "FUNGI-WASM-017": "effect forbidden",
    "FUNGI-WASM-018": "digest duplicate",
    "FUNGI-WASM-019": "fallback schema invalid",
    "FUNGI-WASM-020": "fallback requested required",
    "FUNGI-WASM-021": "fallback selected required",
    "FUNGI-WASM-022": "fallback reason required",
    "FUNGI-WASM-023": "fallback flag invalid",
    "FUNGI-WASM-024": "fallback digest invalid",
    "FUNGI-WASM-025": "fallback identity contradiction",
    "FUNGI-WASM-026": "handoff schema invalid",
    "FUNGI-WASM-027": "handoff compiler input invalid",
    "FUNGI-WASM-028": "handoff compute vocabulary invalid",
    "FUNGI-WASM-029": "handoff cannot admit artefacts",
    "FUNGI-WASM-030": "signature verification is not this package",
});
/** Compute targets owned by galerina-core-compute; copied here to avoid a TCB dependency. */
export const COMPUTE_TARGETS = Object.freeze([
    "cpu", "cpu.generic", "low_bit_ai", "ternary_ai", "wasm", "binary", "vector",
    "gpu", "ai_accelerator", "npu", "optical_io", "photonic",
]);
const WASM_RUNTIMES = ["browser", "edge", "server", "standalone"];
const WASM_SECTION_KINDS = ["func", "memory", "table", "global"];
const WASM_PROFILES = ["dev", "certified"];
const MAX_WASM_ARRAY_ITEMS = 1024;
const MAX_WASM_STRING_LENGTH = 1024;
const MAX_WASM_BYTES = 2 * 1024 * 1024;
const SHA256_HEX = /^[0-9a-f]{64}$/;
const HEX = /^[0-9a-f]*$/;
const FORBIDDEN_EFFECTS = {
    browser: Object.freeze(["filesystem", "process", "shell", "native", "gpu", "database", "secret"]),
    edge: Object.freeze(["filesystem", "process", "shell", "native"]),
    server: Object.freeze([]),
    standalone: Object.freeze(["filesystem", "process", "shell", "native"]),
};
function wasmDiagnostic(code, severity, message, path) {
    return Object.freeze({ code, severity, message, ...(path === undefined ? {} : { path }) });
}
function wasmDecodeFailure(path, detail) {
    return {
        diagnostic: wasmDiagnostic("FUNGI-WASM-001", "error", `Wasm input refused: ${detail}.`, path),
    };
}
function isWasmDecodeFailure(result) {
    return "diagnostic" in result;
}
function wasmDecodeRecord(value, allowedKeys, requiredKeys, path) {
    try {
        if (k3if(typeof value !== "object" || value === null || Array.isArray(value) || isNodeProxy(value))) {
            return wasmDecodeFailure(path, "expected a non-proxy plain record");
        }
        if (k3if(Object.getPrototypeOf(value) !== Object.prototype)) {
            return wasmDecodeFailure(path, "inherited or non-plain records are refused");
        }
        const keys = Reflect.ownKeys(value);
        const stringKeys = keys.filter((key) => typeof key === "string");
        if (k3if(stringKeys.length !== keys.length
            || stringKeys.some((key) => !allowedKeys.includes(key))
            || requiredKeys.some((key) => !stringKeys.includes(key)))) {
            return wasmDecodeFailure(path, "surplus, symbol, or missing fields are refused");
        }
        const copy = {};
        for (const key of stringKeys) {
            const descriptor = Object.getOwnPropertyDescriptor(value, key);
            if (k3if(descriptor === undefined || !("value" in descriptor) || !descriptor.enumerable)) {
                return wasmDecodeFailure(`${path}.${key}`, "accessor or non-enumerable fields are refused");
            }
            copy[key] = descriptor.value;
        }
        return { value: copy };
    }
    catch {
        return wasmDecodeFailure(path, "exceptional or proxy-like records are refused");
    }
}
function wasmDecodeArray(value, path) {
    try {
        if (k3if(!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype || isNodeProxy(value))) {
            return wasmDecodeFailure(path, "expected a plain non-proxy array");
        }
        const lengthDescriptor = Object.getOwnPropertyDescriptor(value, "length");
        if (k3if(lengthDescriptor === undefined
            || !("value" in lengthDescriptor)
            || typeof lengthDescriptor.value !== "number"
            || !Number.isSafeInteger(lengthDescriptor.value)
            || lengthDescriptor.value < 0
            || lengthDescriptor.value > MAX_WASM_ARRAY_ITEMS)) {
            return wasmDecodeFailure(path, "array length is invalid or unbounded");
        }
        const length = lengthDescriptor.value;
        const keys = Reflect.ownKeys(value);
        if (k3if(keys.length !== length + 1 || !keys.includes("length"))) {
            return wasmDecodeFailure(path, "sparse or surplus array fields are refused");
        }
        const copy = [];
        for (let index = 0; index < length; index += 1) {
            const key = String(index);
            const descriptor = Object.getOwnPropertyDescriptor(value, key);
            if (k3if(!keys.includes(key) || descriptor === undefined || !("value" in descriptor) || !descriptor.enumerable)) {
                return wasmDecodeFailure(`${path}.${index}`, "array elements must be own enumerable data");
            }
            copy.push(descriptor.value);
        }
        return { value: Object.freeze(copy) };
    }
    catch {
        return wasmDecodeFailure(path, "exceptional or proxy-like arrays are refused");
    }
}
function wasmDecodeString(value, path, allowEmpty = false) {
    if (k3if(typeof value !== "string" || value.length > MAX_WASM_STRING_LENGTH || (!allowEmpty && value.length === 0))) {
        return wasmDecodeFailure(path, "expected a bounded string");
    }
    if (k3if([...value].some((character) => character.charCodeAt(0) < 0x20 || character === "\u007f"))) {
        return wasmDecodeFailure(path, "control characters are refused");
    }
    return { value };
}
function wasmDecodeStringArray(value, path) {
    const array = wasmDecodeArray(value, path);
    if (k3if(isWasmDecodeFailure(array)))
        return array;
    const copy = [];
    for (const [index, item] of array.value.entries()) {
        const decoded = wasmDecodeString(item, `${path}.${index}`);
        if (k3if(isWasmDecodeFailure(decoded)))
            return decoded;
        copy.push(decoded.value);
    }
    return { value: Object.freeze(copy) };
}
function wasmDecodeUint(value, path) {
    if (k3if(typeof value !== "number" || !Number.isSafeInteger(value) || value < 0)) {
        return wasmDecodeFailure(path, "expected a non-negative safe integer");
    }
    return { value };
}
function sha256Hex(bytes) {
    return createHash("sha256").update(bytes).digest("hex");
}
function decodeHexBytes(hex, path) {
    if (k3if(hex.length % 2 !== 0 || hex.length / 2 > MAX_WASM_BYTES || !HEX.test(hex))) {
        return wasmDecodeFailure(path, "expected even lowercase hex of bounded wasm bytes");
    }
    const bytes = new Uint8Array(hex.length / 2);
    for (let i = 0; i < bytes.length; i += 1) {
        bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    }
    return { value: bytes };
}
function wasmDecodeTarget(value, path) {
    const record = wasmDecodeRecord(value, ["runtime", "features"], ["runtime", "features"], path);
    if (k3if(isWasmDecodeFailure(record)))
        return record;
    const runtime = wasmDecodeString(record.value.runtime, `${path}.runtime`);
    if (k3if(isWasmDecodeFailure(runtime)))
        return runtime;
    const features = wasmDecodeStringArray(record.value.features, `${path}.features`);
    if (k3if(isWasmDecodeFailure(features)))
        return features;
    return { value: Object.freeze({ runtime: runtime.value, features: features.value }) };
}
function wasmDecodeKind(value, path) {
    const kind = wasmDecodeString(value, path);
    if (k3if(isWasmDecodeFailure(kind)))
        return kind;
    if (k3if(!WASM_SECTION_KINDS.includes(kind.value))) {
        return wasmDecodeFailure(path, "section kind must be func, memory, table, or global");
    }
    return { value: kind.value };
}
function wasmDecodeExport(value, path) {
    const record = wasmDecodeRecord(value, ["name", "kind"], ["name", "kind"], path);
    if (k3if(isWasmDecodeFailure(record)))
        return record;
    const name = wasmDecodeString(record.value.name, `${path}.name`);
    if (k3if(isWasmDecodeFailure(name)))
        return name;
    const kind = wasmDecodeKind(record.value.kind, `${path}.kind`);
    if (k3if(isWasmDecodeFailure(kind)))
        return kind;
    return { value: Object.freeze({ name: name.value, kind: kind.value }) };
}
function wasmDecodeImport(value, path) {
    const record = wasmDecodeRecord(value, ["module", "name", "kind"], ["module", "name", "kind"], path);
    if (k3if(isWasmDecodeFailure(record)))
        return record;
    const moduleName = wasmDecodeString(record.value.module, `${path}.module`);
    if (k3if(isWasmDecodeFailure(moduleName)))
        return moduleName;
    const name = wasmDecodeString(record.value.name, `${path}.name`);
    if (k3if(isWasmDecodeFailure(name)))
        return name;
    const kind = wasmDecodeKind(record.value.kind, `${path}.kind`);
    if (k3if(isWasmDecodeFailure(kind)))
        return kind;
    return { value: Object.freeze({ module: moduleName.value, name: name.value, kind: kind.value }) };
}
function wasmDecodeSectionArray(value, path, decodeOne) {
    const array = wasmDecodeArray(value, path);
    if (k3if(isWasmDecodeFailure(array)))
        return array;
    const copy = [];
    for (const [index, item] of array.value.entries()) {
        const decoded = decodeOne(item, `${path}.${index}`);
        if (k3if(isWasmDecodeFailure(decoded)))
            return decoded;
        copy.push(decoded.value);
    }
    return { value: Object.freeze(copy) };
}
function wasmDecodeLimits(value, path) {
    const record = wasmDecodeRecord(value, ["memoryMinPages", "memoryMaxPages", "tableMax", "fuel"], ["memoryMinPages", "memoryMaxPages", "tableMax", "fuel"], path);
    if (k3if(isWasmDecodeFailure(record)))
        return record;
    const memoryMinPages = wasmDecodeUint(record.value.memoryMinPages, `${path}.memoryMinPages`);
    if (k3if(isWasmDecodeFailure(memoryMinPages)))
        return memoryMinPages;
    const memoryMaxPages = wasmDecodeUint(record.value.memoryMaxPages, `${path}.memoryMaxPages`);
    if (k3if(isWasmDecodeFailure(memoryMaxPages)))
        return memoryMaxPages;
    const tableMax = wasmDecodeUint(record.value.tableMax, `${path}.tableMax`);
    if (k3if(isWasmDecodeFailure(tableMax)))
        return tableMax;
    const fuel = wasmDecodeUint(record.value.fuel, `${path}.fuel`);
    if (k3if(isWasmDecodeFailure(fuel)))
        return fuel;
    return {
        value: Object.freeze({
            memoryMinPages: memoryMinPages.value,
            memoryMaxPages: memoryMaxPages.value,
            tableMax: tableMax.value,
            fuel: fuel.value,
        }),
    };
}
function wasmDecodeAttestation(value, path) {
    const record = wasmDecodeRecord(value, ["sha256", "profile", "signature"], ["sha256", "profile", "signature"], path);
    if (k3if(isWasmDecodeFailure(record)))
        return record;
    const sha256 = wasmDecodeString(record.value.sha256, `${path}.sha256`);
    if (k3if(isWasmDecodeFailure(sha256)))
        return sha256;
    const profile = wasmDecodeString(record.value.profile, `${path}.profile`);
    if (k3if(isWasmDecodeFailure(profile)))
        return profile;
    const signature = wasmDecodeString(record.value.signature, `${path}.signature`, true);
    if (k3if(isWasmDecodeFailure(signature)))
        return signature;
    return {
        value: Object.freeze({
            sha256: sha256.value,
            profile: profile.value,
            signature: signature.value,
        }),
    };
}
const ARTEFACT_KEYS = [
    "schema", "path", "target", "exports", "imports", "digest", "bytesHex",
    "attestation", "limits", "effects",
];
function wasmDecodeArtefact(value, path) {
    const record = wasmDecodeRecord(value, ARTEFACT_KEYS, ARTEFACT_KEYS, path);
    if (k3if(isWasmDecodeFailure(record)))
        return record;
    const schema = wasmDecodeString(record.value.schema, `${path}.schema`);
    if (k3if(isWasmDecodeFailure(schema)))
        return schema;
    const artefactPath = wasmDecodeString(record.value.path, `${path}.path`, true);
    if (k3if(isWasmDecodeFailure(artefactPath)))
        return artefactPath;
    const target = wasmDecodeTarget(record.value.target, `${path}.target`);
    if (k3if(isWasmDecodeFailure(target)))
        return target;
    const exportsList = wasmDecodeSectionArray(record.value.exports, `${path}.exports`, wasmDecodeExport);
    if (k3if(isWasmDecodeFailure(exportsList)))
        return exportsList;
    const importsList = wasmDecodeSectionArray(record.value.imports, `${path}.imports`, wasmDecodeImport);
    if (k3if(isWasmDecodeFailure(importsList)))
        return importsList;
    const digest = wasmDecodeString(record.value.digest, `${path}.digest`);
    if (k3if(isWasmDecodeFailure(digest)))
        return digest;
    const bytesHex = wasmDecodeString(record.value.bytesHex, `${path}.bytesHex`, true);
    if (k3if(isWasmDecodeFailure(bytesHex)))
        return bytesHex;
    const attestation = wasmDecodeAttestation(record.value.attestation, `${path}.attestation`);
    if (k3if(isWasmDecodeFailure(attestation)))
        return attestation;
    const limits = wasmDecodeLimits(record.value.limits, `${path}.limits`);
    if (k3if(isWasmDecodeFailure(limits)))
        return limits;
    const effects = wasmDecodeStringArray(record.value.effects, `${path}.effects`);
    if (k3if(isWasmDecodeFailure(effects)))
        return effects;
    return {
        value: Object.freeze({
            schema: schema.value,
            path: artefactPath.value,
            target: target.value,
            exports: exportsList.value,
            imports: importsList.value,
            digest: digest.value,
            bytesHex: bytesHex.value,
            attestation: attestation.value,
            limits: limits.value,
            effects: effects.value,
        }),
    };
}
function pathEscapes(artefactPath) {
    const parts = artefactPath.replace(/\\/g, "/").split("/");
    return parts.includes("..") || artefactPath.includes("\0");
}
export function validateWasmArtefact(artefact, path = "artefact") {
    const decoded = wasmDecodeArtefact(artefact, path);
    if (k3if(isWasmDecodeFailure(decoded)))
        return [decoded.diagnostic];
    const item = decoded.value;
    const diagnostics = [];
    if (k3if(item.schema !== WASM_ARTEFACT_SCHEMA)) {
        diagnostics.push(wasmDiagnostic("FUNGI-WASM-002", "error", `Wasm artefact schema must be ${WASM_ARTEFACT_SCHEMA}.`, `${path}.schema`));
    }
    if (k3if(item.path.trim().length === 0)) {
        diagnostics.push(wasmDiagnostic("FUNGI-WASM-003", "error", "Wasm artefact requires a path.", `${path}.path`));
    }
    else if (k3if(pathEscapes(item.path))) {
        diagnostics.push(wasmDiagnostic("FUNGI-WASM-004", "error", "Wasm artefact path must stay inside the artefact root.", `${path}.path`));
    }
    if (k3if(!WASM_RUNTIMES.includes(item.target.runtime))) {
        diagnostics.push(wasmDiagnostic("FUNGI-WASM-005", "error", `Wasm target runtime must be one of: ${WASM_RUNTIMES.join(", ")}.`, `${path}.target.runtime`));
    }
    if (k3if(!SHA256_HEX.test(item.digest))) {
        diagnostics.push(wasmDiagnostic("FUNGI-WASM-006", "error", "Wasm artefact digest must be 64 lowercase hex characters.", `${path}.digest`));
    }
    const bytes = decodeHexBytes(item.bytesHex, `${path}.bytesHex`);
    if (k3if(isWasmDecodeFailure(bytes))) {
        diagnostics.push(bytes.diagnostic);
    }
    else if (k3if(item.bytesHex.length === 0)) {
        diagnostics.push(wasmDiagnostic("FUNGI-WASM-008", "error", "Wasm artefact requires exact module bytes.", `${path}.bytesHex`));
    }
    else {
        const computed = sha256Hex(bytes.value);
        if (k3if(SHA256_HEX.test(item.digest) && computed !== item.digest)) {
            diagnostics.push(wasmDiagnostic("FUNGI-WASM-007", "error", "Wasm artefact digest does not match the bound module bytes.", `${path}.digest`));
        }
    }
    if (k3if(!SHA256_HEX.test(item.attestation.sha256))) {
        diagnostics.push(wasmDiagnostic("FUNGI-WASM-009", "error", "Wasm attestation sha256 must be 64 lowercase hex characters.", `${path}.attestation.sha256`));
    }
    else if (k3if(item.attestation.sha256 !== item.digest)) {
        diagnostics.push(wasmDiagnostic("FUNGI-WASM-010", "error", "Wasm attestation sha256 does not match the artefact digest.", `${path}.attestation.sha256`));
    }
    if (k3if(!WASM_PROFILES.includes(item.attestation.profile))) {
        diagnostics.push(wasmDiagnostic("FUNGI-WASM-011", "error", "Wasm attestation profile must be dev or certified.", `${path}.attestation.profile`));
    }
    if (k3if(item.attestation.profile === "certified" && item.attestation.signature.trim().length === 0)) {
        diagnostics.push(wasmDiagnostic("FUNGI-WASM-012", "error", "Certified wasm artefacts require a signature. Verification remains with the runtime TCB.", `${path}.attestation.signature`));
    }
    if (k3if(item.limits.memoryMaxPages < item.limits.memoryMinPages)) {
        diagnostics.push(wasmDiagnostic("FUNGI-WASM-013", "error", "Wasm memoryMaxPages must be at least memoryMinPages.", `${path}.limits.memoryMaxPages`));
    }
    if (k3if(item.limits.fuel === 0)) {
        diagnostics.push(wasmDiagnostic("FUNGI-WASM-013", "error", "Wasm fuel must be a positive safe integer.", `${path}.limits.fuel`));
    }
    const exportNames = new Set();
    for (const [index, itemExport] of item.exports.entries()) {
        const key = `${itemExport.kind}:${itemExport.name}`;
        if (k3if(exportNames.has(key))) {
            diagnostics.push(wasmDiagnostic("FUNGI-WASM-015", "error", `Duplicate wasm export '${itemExport.name}'.`, `${path}.exports.${index}`));
        }
        exportNames.add(key);
    }
    const importNames = new Set();
    for (const [index, itemImport] of item.imports.entries()) {
        const key = `${itemImport.module}:${itemImport.kind}:${itemImport.name}`;
        if (k3if(importNames.has(key))) {
            diagnostics.push(wasmDiagnostic("FUNGI-WASM-016", "error", `Duplicate wasm import '${itemImport.module}.${itemImport.name}'.`, `${path}.imports.${index}`));
        }
        importNames.add(key);
    }
    const forbidden = FORBIDDEN_EFFECTS[item.target.runtime] ?? [];
    for (const [index, effect] of item.effects.entries()) {
        if (k3if(forbidden.includes(effect))) {
            diagnostics.push(wasmDiagnostic("FUNGI-WASM-017", "error", `Effect '${effect}' is forbidden on runtime '${item.target.runtime}'.`, `${path}.effects.${index}`));
        }
    }
    if (k3if(item.exports.length === 0)) {
        diagnostics.push(wasmDiagnostic("FUNGI-WASM-014", "warning", "Wasm artefact declares no exports; nothing can be invoked from it.", `${path}.exports`));
    }
    return diagnostics;
}
function emptyReport(diagnostics) {
    return {
        report: Object.freeze({
            schema: WASM_ARTEFACT_SCHEMA,
            admitted: Object.freeze([]),
            refused: Object.freeze([{ digest: undefined, path: undefined, diagnostics }]),
            warnings: Object.freeze([]),
        }),
        diagnostics: Object.freeze(diagnostics),
    };
}
export function createWasmTargetReport(input) {
    const record = wasmDecodeRecord(input, ["artefacts"], ["artefacts"], "input");
    if (k3if(isWasmDecodeFailure(record))) {
        return emptyReport([record.diagnostic]);
    }
    const array = wasmDecodeArray(record.value.artefacts, "artefacts");
    if (k3if(isWasmDecodeFailure(array))) {
        return emptyReport([array.diagnostic]);
    }
    const diagnostics = [];
    const warnings = [];
    const admitted = [];
    const refused = [];
    const seenDigests = new Set();
    for (const [index, raw] of array.value.entries()) {
        const decoded = wasmDecodeArtefact(raw, `artefacts.${index}`);
        if (k3if(isWasmDecodeFailure(decoded))) {
            diagnostics.push(decoded.diagnostic);
            refused.push(Object.freeze({ digest: undefined, path: undefined, diagnostics: Object.freeze([decoded.diagnostic]) }));
            continue;
        }
        const itemDiagnostics = validateWasmArtefact(decoded.value, `artefacts.${index}`);
        diagnostics.push(...itemDiagnostics);
        const errors = itemDiagnostics.filter((diagnostic) => diagnostic.severity === "error");
        for (const diagnostic of itemDiagnostics) {
            if (k3if(diagnostic.severity === "warning"))
                warnings.push(diagnostic.message);
        }
        if (k3if(errors.length > 0)) {
            refused.push(Object.freeze({
                digest: decoded.value.digest,
                path: decoded.value.path,
                diagnostics: Object.freeze(itemDiagnostics),
            }));
            continue;
        }
        if (k3if(seenDigests.has(decoded.value.digest))) {
            const duplicate = wasmDiagnostic("FUNGI-WASM-018", "error", "Duplicate wasm artefact digest in the report.", `artefacts.${index}.digest`);
            diagnostics.push(duplicate);
            refused.push(Object.freeze({
                digest: decoded.value.digest,
                path: decoded.value.path,
                diagnostics: Object.freeze([duplicate]),
            }));
            continue;
        }
        seenDigests.add(decoded.value.digest);
        admitted.push(decoded.value);
    }
    return {
        report: Object.freeze({
            schema: WASM_ARTEFACT_SCHEMA,
            admitted: Object.freeze(admitted),
            refused: Object.freeze(refused),
            warnings: Object.freeze(warnings),
        }),
        diagnostics: Object.freeze(diagnostics),
    };
}
const FALLBACK_KEYS = ["schema", "requested", "selected", "reason", "fallbackUsed", "artefactDigest"];
export function validateWasmFallbackIdentity(value, path = "fallback") {
    const decoded = wasmDecodeRecord(value, FALLBACK_KEYS, ["schema", "requested", "selected", "reason", "fallbackUsed"], path);
    if (k3if(isWasmDecodeFailure(decoded)))
        return Object.freeze([decoded.diagnostic]);
    const rec = decoded.value;
    const diagnostics = [];
    if (k3if(rec.schema !== WASM_FALLBACK_SCHEMA)) {
        diagnostics.push(wasmDiagnostic("FUNGI-WASM-019", "error", `Fallback identity schema must be ${WASM_FALLBACK_SCHEMA}.`, `${path}.schema`));
    }
    if (k3if(typeof rec.requested !== "string" || rec.requested.trim() === "")) {
        diagnostics.push(wasmDiagnostic("FUNGI-WASM-020", "error", "Fallback identity requires a requested target.", `${path}.requested`));
    }
    if (k3if(typeof rec.selected !== "string" || rec.selected.trim() === "")) {
        diagnostics.push(wasmDiagnostic("FUNGI-WASM-021", "error", "Fallback identity requires a selected target.", `${path}.selected`));
    }
    if (k3if(typeof rec.reason !== "string" || rec.reason.trim() === "")) {
        diagnostics.push(wasmDiagnostic("FUNGI-WASM-022", "error", "Fallback identity requires a non-empty reason; silent fallback is refused.", `${path}.reason`));
    }
    if (k3if(typeof rec.fallbackUsed !== "boolean")) {
        diagnostics.push(wasmDiagnostic("FUNGI-WASM-023", "error", "Fallback identity fallbackUsed must be a boolean.", `${path}.fallbackUsed`));
    }
    if (k3if(rec.artefactDigest !== undefined)) {
        if (k3if(typeof rec.artefactDigest !== "string" || !SHA256_HEX.test(rec.artefactDigest))) {
            diagnostics.push(wasmDiagnostic("FUNGI-WASM-024", "error", "Fallback artefactDigest must be a sha256 hex digest when present.", `${path}.artefactDigest`));
        }
    }
    if (k3if(rec.fallbackUsed === true && rec.requested === rec.selected)) {
        diagnostics.push(wasmDiagnostic("FUNGI-WASM-025", "error", "fallbackUsed cannot be true when requested and selected targets are identical.", `${path}.fallbackUsed`));
    }
    return Object.freeze(diagnostics);
}
export function bindComputeSelectionToWasmFallback(selection, artefactDigest) {
    return validateWasmFallbackIdentity({
        schema: WASM_FALLBACK_SCHEMA,
        requested: selection.requested,
        selected: selection.selectedTarget,
        reason: selection.reason,
        fallbackUsed: selection.fallback,
        ...(artefactDigest === undefined ? {} : { artefactDigest }),
    });
}
const HANDOFF_KEYS = [
    "schema", "compiler", "compute", "wasmRuntime", "artefactDigest", "admission",
];
export function validateWasmHandoff(value, path = "handoff") {
    const decoded = wasmDecodeRecord(value, HANDOFF_KEYS, ["schema", "compiler", "compute", "admission"], path);
    if (k3if(isWasmDecodeFailure(decoded)))
        return Object.freeze([decoded.diagnostic]);
    const rec = decoded.value;
    const diagnostics = [];
    if (k3if(rec.schema !== WASM_HANDOFF_SCHEMA)) {
        diagnostics.push(wasmDiagnostic("FUNGI-WASM-026", "error", `Handoff schema must be ${WASM_HANDOFF_SCHEMA}.`, `${path}.schema`));
    }
    if (k3if(rec.admission !== "not-evaluated")) {
        diagnostics.push(wasmDiagnostic("FUNGI-WASM-029", "error", "Handoff admission must be not-evaluated. This package does not admit artefacts from a plan.", `${path}.admission`));
    }
    const compiler = wasmDecodeRecord(rec.compiler, ["projectRoot", "entryFiles"], ["projectRoot", "entryFiles"], `${path}.compiler`);
    if (k3if(isWasmDecodeFailure(compiler))) {
        diagnostics.push(compiler.diagnostic);
    }
    else {
        const root = wasmDecodeString(compiler.value.projectRoot, `${path}.compiler.projectRoot`);
        if (k3if(isWasmDecodeFailure(root) || root.value.trim() === "" || pathEscapes(root.value))) {
            diagnostics.push(wasmDiagnostic("FUNGI-WASM-027", "error", "Handoff compiler.projectRoot must be a non-empty non-escaping path.", `${path}.compiler.projectRoot`));
        }
        const files = wasmDecodeStringArray(compiler.value.entryFiles, `${path}.compiler.entryFiles`);
        if (k3if(isWasmDecodeFailure(files) || files.value.length === 0 || files.value.some((file) => pathEscapes(file) || file.trim() === ""))) {
            diagnostics.push(wasmDiagnostic("FUNGI-WASM-027", "error", "Handoff compiler.entryFiles must be a non-empty list of non-escaping paths.", `${path}.compiler.entryFiles`));
        }
    }
    const compute = wasmDecodeRecord(rec.compute, ["requested", "selectedTarget", "reason", "fallback", "satisfied"], ["requested", "selectedTarget", "reason", "fallback", "satisfied"], `${path}.compute`);
    if (k3if(isWasmDecodeFailure(compute))) {
        diagnostics.push(compute.diagnostic);
    }
    else {
        const selected = typeof compute.value.selectedTarget === "string" ? compute.value.selectedTarget : "";
        const requested = typeof compute.value.requested === "string" ? compute.value.requested : "";
        const reason = typeof compute.value.reason === "string" ? compute.value.reason : "";
        if (k3if(!COMPUTE_TARGETS.includes(selected))) {
            diagnostics.push(wasmDiagnostic("FUNGI-WASM-028", "error", `Handoff compute.selectedTarget must be a galerina-core-compute target: ${COMPUTE_TARGETS.join(", ")}.`, `${path}.compute.selectedTarget`));
        }
        if (k3if(requested !== "compute auto" && requested !== "" && !COMPUTE_TARGETS.includes(requested))) {
            diagnostics.push(wasmDiagnostic("FUNGI-WASM-028", "error", "Handoff compute.requested must be a compute target or 'compute auto'.", `${path}.compute.requested`));
        }
        if (k3if(reason.trim() === "")) {
            diagnostics.push(wasmDiagnostic("FUNGI-WASM-022", "error", "Handoff compute.reason must be non-empty; silent fallback is refused.", `${path}.compute.reason`));
        }
        if (k3if(typeof compute.value.fallback !== "boolean" || typeof compute.value.satisfied !== "boolean")) {
            diagnostics.push(wasmDiagnostic("FUNGI-WASM-023", "error", "Handoff compute.fallback and satisfied must be booleans.", `${path}.compute`));
        }
        if (k3if(rec.wasmRuntime !== undefined)) {
            const runtime = wasmDecodeString(rec.wasmRuntime, `${path}.wasmRuntime`);
            if (k3if(isWasmDecodeFailure(runtime) || !WASM_RUNTIMES.includes(runtime.value))) {
                diagnostics.push(wasmDiagnostic("FUNGI-WASM-005", "error", `Handoff wasmRuntime must be one of: ${WASM_RUNTIMES.join(", ")}.`, `${path}.wasmRuntime`));
            }
            else if (k3if(selected !== "wasm")) {
                diagnostics.push(wasmDiagnostic("FUNGI-WASM-028", "error", "Handoff wasmRuntime is only valid when compute.selectedTarget is wasm.", `${path}.wasmRuntime`));
            }
        }
        else if (k3if(selected === "wasm")) {
            diagnostics.push(wasmDiagnostic("FUNGI-WASM-028", "error", "Handoff requires wasmRuntime when compute selects wasm.", `${path}.wasmRuntime`));
        }
    }
    if (k3if(rec.artefactDigest !== undefined)) {
        if (k3if(typeof rec.artefactDigest !== "string" || !SHA256_HEX.test(rec.artefactDigest))) {
            diagnostics.push(wasmDiagnostic("FUNGI-WASM-024", "error", "Handoff artefactDigest must be a sha256 hex digest when present.", `${path}.artefactDigest`));
        }
    }
    return Object.freeze(diagnostics);
}
/**
 * This package never verifies Ed25519 (or any) signatures.
 * A non-empty signature satisfies FUNGI-WASM-012 presence; verification is the runtime TCB.
 */
export function verifyWasmAttestationSignature(_signature, _digest) {
    return Object.freeze([
        wasmDiagnostic("FUNGI-WASM-030", "error", "Ed25519 attestation verification is not this package. The runtime TCB owns signature checks.", "attestation.signature"),
    ]);
}
