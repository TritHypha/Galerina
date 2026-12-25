// target-gpu.mjs - Thin ESM host adapter for Galerina target-gpu (@galerina/target-gpu, Product Packages Wave, Batch 4).
//
// Pure decision policies live in .fungi modules compiled to zero-import WASM under ../wasm/.
// Every Boolean branch condition observed by this adapter is decided by the WASM
// conditionVerdictK3 policy (+1 holds, -1 does not hold, 0 UNKNOWN -> branch not taken,
// fail closed). Public API shapes, diagnostics, and edge-case semantics match
// the TypeScript package galerina-target-gpu. This adapter has 0 imports from the legacy TypeScript packages.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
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

const contractPolicy = loadWasm("target_gpu_contract_policy");

export const wasmModules = Object.freeze({
  contractPolicy,
});

// Route a host-observed condition through the WASM K3 policy. Only +1 takes the branch.
function k3if(condition) {
  return contractPolicy.conditionVerdictK3(condition ? 1 : 0) === 1;
}

// ---- from galerina-target-gpu proposed-fungi-gpu-mapping.js ----
// PROPOSED FUNGI-GPU-001..005 mapping of the live Galerina_GPU_* set.
// Not owner-approved FUNGI-CATEGORY-NNN registry ownership. Source still emits
// the legacy names. GPU_DIAGNOSTIC_CODES does not include FUNGI-GPU-*.
export const PROPOSED_FUNGI_GPU_MAPPING_SCHEMA = "galerina.target-gpu.proposed-fungi-gpu-mapping.v1";
export const PROPOSED_FUNGI_GPU_STATUS = "PROPOSED_NOT_ADMITTED";
export const PROPOSED_FUNGI_GPU_MAPPING = Object.freeze([
    Object.freeze({ fungi: "FUNGI-GPU-001", legacy: "Galerina_GPU_INPUT_REFUSED" }),
    Object.freeze({ fungi: "FUNGI-GPU-002", legacy: "Galerina_GPU_PLAN_FLOW_REQUIRED" }),
    Object.freeze({ fungi: "FUNGI-GPU-003", legacy: "Galerina_GPU_PLAN_BACKEND_INVALID" }),
    Object.freeze({ fungi: "FUNGI-GPU-004", legacy: "Galerina_GPU_PLAN_BACKEND_UNAVAILABLE" }),
    Object.freeze({ fungi: "FUNGI-GPU-005", legacy: "Galerina_GPU_PLAN_NO_OPERATIONS" }),
]);

// ---- from galerina-target-gpu gpu-hold-pin.js ----
export const GPU_HOLD_PIN_SCHEMA = "galerina.target-gpu.hold-pin.v1";
const AUTHORITY_KEYS = new Set([
    "lease", "vokLease", "vokDecision", "decision", "grant", "receipt", "admission",
    "admissionToken", "capabilityToken", "executor", "dispatch", "allow", "authority",
]);
const MAX_GPU_ARRAY_ITEMS__gpu_hold_pin = 1024;
const MAX_GPU_STRING_LENGTH__gpu_hold_pin = 512;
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
function boundedString(value) {
    if (k3if(typeof value !== "string" || value.length === 0 || value.length > MAX_GPU_STRING_LENGTH__gpu_hold_pin))
        return null;
    if (k3if(value.trim().length === 0))
        return null;
    return value;
}
function boundedStringArray(value) {
    if (k3if(!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype))
        return null;
    if (k3if(value.length === 0 || value.length > MAX_GPU_ARRAY_ITEMS__gpu_hold_pin))
        return null;
    const copy = [];
    for (const item of value) {
        const decoded = boundedString(item);
        if (k3if(decoded === null))
            return null;
        copy.push(decoded);
    }
    return Object.freeze(copy);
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
 * Package a well-formed GPU admission *request*. Never admits.
 * Status is always REQUESTED_NOT_ADMITTED.
 */
export function prepareGpuAdmissionRequest(input) {
    if (k3if(hasAuthorityField(input, 0)))
        return refusal("GPU_HOLD_REQUEST_AUTHORITY_FIELD_PRESENT");
    if (k3if(!isPlainDataObject(input)))
        return refusal("GPU_HOLD_REQUEST_MALFORMED");
    const backend = boundedString(input.backend);
    const flow = boundedString(input.flow);
    const operations = boundedStringArray(input.operations);
    if (k3if(backend === null || flow === null || operations === null)) {
        return refusal("GPU_HOLD_REQUEST_MALFORMED");
    }
    return Object.freeze({
        kind: "GPU_ADMISSION_REQUEST",
        schema: GPU_HOLD_PIN_SCHEMA,
        status: "REQUESTED_NOT_ADMITTED",
        backend,
        flow,
        operations,
        requires: Object.freeze({
            physicalGpuEvidence: true,
            coreComputeSchemaOwner: true,
            ownerV1ShipDecision: true,
            currentVokReceipt: true,
        }),
        authorityReleased: false,
        admissionAuthority: false,
    });
}
/** Physical GPU capability admission is not this package. Every input is refused. */
export function admitGpuCapability(_input) {
    return refusal("GPU_PHYSICAL_ADMISSION_FORBIDDEN");
}
/** Kernel dispatch is POST-V1 and not this package. Every input is refused. */
export function dispatchGpuKernel(_input) {
    return refusal("GPU_KERNEL_DISPATCH_FORBIDDEN");
}
/** Fallback execution is owned by core-compute. Every input is refused. */
export function executeGpuFallback(_input) {
    return refusal("GPU_FALLBACK_EXECUTE_FORBIDDEN");
}
/** Physical GPU evidence is not this package. Every input is refused. */
export function claimPhysicalGpuEvidence(_input) {
    return refusal("GPU_PHYSICAL_EVIDENCE_FORBIDDEN");
}
/** FUNGI-CATEGORY-NNN ownership is not this package. Every input is refused. */
export function promoteGpuDiagnosticsToFungi(_input = PROPOSED_FUNGI_GPU_MAPPING) {
    return refusal("GPU_FUNGI_PROMOTION_FORBIDDEN");
}
/** Owner O1: POST-V1 contracts stay parked. Every input is refused. */
export function implementPostV1GpuContract(_input) {
    return refusal("GPU_POST_V1_CONTRACT_FORBIDDEN");
}

// ---- from galerina-target-gpu index.js ----
export const GPU_BACKENDS = Object.freeze([
    "cuda", "rocm", "webgpu", "vulkan", "plan-only",
]);
export const GPU_DIAGNOSTIC_CODES = Object.freeze([
    "Galerina_GPU_INPUT_REFUSED",
    "Galerina_GPU_PLAN_FLOW_REQUIRED",
    "Galerina_GPU_PLAN_BACKEND_INVALID",
    "Galerina_GPU_PLAN_BACKEND_UNAVAILABLE",
    "Galerina_GPU_PLAN_NO_OPERATIONS",
]);
function gpuDiagnostic(code, severity, message, path) {
    return Object.freeze({ code, severity, message, ...(path === undefined ? {} : { path }) });
}
const MAX_GPU_ARRAY_ITEMS = 1024;
const MAX_GPU_STRING_LENGTH = 512;
function gpuDecodeFailure(path, detail) {
    return {
        diagnostic: gpuDiagnostic("Galerina_GPU_INPUT_REFUSED", "error", `GPU input refused: ${detail}.`, path),
    };
}
function isGpuDecodeFailure(result) {
    return "diagnostic" in result;
}
function gpuDecodeRecord(value, allowedKeys, requiredKeys, path) {
    try {
        if (k3if(typeof value !== "object" || value === null || Array.isArray(value) || isNodeProxy(value))) {
            return gpuDecodeFailure(path, "expected a non-proxy plain record");
        }
        if (k3if(Object.getPrototypeOf(value) !== Object.prototype)) {
            return gpuDecodeFailure(path, "inherited or non-plain records are refused");
        }
        const keys = Reflect.ownKeys(value);
        const stringKeys = keys.filter((key) => typeof key === "string");
        if (k3if(stringKeys.length !== keys.length
            || stringKeys.some((key) => !allowedKeys.includes(key))
            || requiredKeys.some((key) => !stringKeys.includes(key)))) {
            return gpuDecodeFailure(path, "surplus, symbol, or missing fields are refused");
        }
        const copy = {};
        for (const key of stringKeys) {
            const descriptor = Object.getOwnPropertyDescriptor(value, key);
            if (k3if(descriptor === undefined || !("value" in descriptor) || !descriptor.enumerable)) {
                return gpuDecodeFailure(`${path}.${key}`, "accessor or non-enumerable fields are refused");
            }
            copy[key] = descriptor.value;
        }
        return { value: copy };
    }
    catch {
        return gpuDecodeFailure(path, "exceptional or proxy-like records are refused");
    }
}
function gpuDecodeArray(value, path) {
    try {
        if (k3if(!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype || isNodeProxy(value))) {
            return gpuDecodeFailure(path, "expected a plain non-proxy array");
        }
        const lengthDescriptor = Object.getOwnPropertyDescriptor(value, "length");
        if (k3if(lengthDescriptor === undefined
            || !("value" in lengthDescriptor)
            || typeof lengthDescriptor.value !== "number"
            || !Number.isSafeInteger(lengthDescriptor.value)
            || lengthDescriptor.value < 0
            || lengthDescriptor.value > MAX_GPU_ARRAY_ITEMS)) {
            return gpuDecodeFailure(path, "array length is invalid or unbounded");
        }
        const length = lengthDescriptor.value;
        const keys = Reflect.ownKeys(value);
        if (k3if(keys.length !== length + 1 || !keys.includes("length"))) {
            return gpuDecodeFailure(path, "sparse or surplus array fields are refused");
        }
        const copy = [];
        for (let index = 0; index < length; index += 1) {
            const key = String(index);
            const descriptor = Object.getOwnPropertyDescriptor(value, key);
            if (k3if(!keys.includes(key) || descriptor === undefined || !("value" in descriptor) || !descriptor.enumerable)) {
                return gpuDecodeFailure(`${path}.${index}`, "array elements must be own enumerable data");
            }
            copy.push(descriptor.value);
        }
        return { value: Object.freeze(copy) };
    }
    catch {
        return gpuDecodeFailure(path, "exceptional or proxy-like arrays are refused");
    }
}
function gpuDecodeString(value, path, allowEmpty = false) {
    if (k3if(typeof value !== "string" || value.length > MAX_GPU_STRING_LENGTH || (!allowEmpty && value.length === 0))) {
        return gpuDecodeFailure(path, "expected a bounded string");
    }
    if (k3if([...value].some((character) => character.charCodeAt(0) < 0x20 || character === "\u007f"))) {
        return gpuDecodeFailure(path, "control characters are refused");
    }
    return { value };
}
function gpuDecodeStringArray(value, path) {
    const array = gpuDecodeArray(value, path);
    if (k3if(isGpuDecodeFailure(array)))
        return array;
    const copy = [];
    for (const [index, item] of array.value.entries()) {
        const decoded = gpuDecodeString(item, `${path}.${index}`);
        if (k3if(isGpuDecodeFailure(decoded)))
            return decoded;
        copy.push(decoded.value);
    }
    return { value: Object.freeze(copy) };
}
function gpuDecodeCapability(value, path) {
    const record = gpuDecodeRecord(value, ["name", "backend", "features"], ["name", "backend", "features"], path);
    if (k3if(isGpuDecodeFailure(record)))
        return record;
    const name = gpuDecodeString(record.value.name, `${path}.name`);
    if (k3if(isGpuDecodeFailure(name)))
        return name;
    const backend = gpuDecodeString(record.value.backend, `${path}.backend`);
    if (k3if(isGpuDecodeFailure(backend)))
        return backend;
    if (k3if(!GPU_BACKENDS.includes(backend.value))) {
        return gpuDecodeFailure(`${path}.backend`, "unknown GPU backend vocabulary");
    }
    const features = gpuDecodeStringArray(record.value.features, `${path}.features`);
    if (k3if(isGpuDecodeFailure(features)))
        return features;
    return { value: Object.freeze({ name: name.value, backend: backend.value, features: features.value }) };
}
function gpuDecodePlan(value, path) {
    const record = gpuDecodeRecord(value, ["flow", "backend", "operations"], ["flow", "backend", "operations"], path);
    if (k3if(isGpuDecodeFailure(record)))
        return record;
    const flow = gpuDecodeString(record.value.flow, `${path}.flow`, true);
    if (k3if(isGpuDecodeFailure(flow)))
        return flow;
    const backend = gpuDecodeString(record.value.backend, `${path}.backend`);
    if (k3if(isGpuDecodeFailure(backend)))
        return backend;
    const operations = gpuDecodeStringArray(record.value.operations, `${path}.operations`);
    if (k3if(isGpuDecodeFailure(operations)))
        return operations;
    return { value: Object.freeze({ flow: flow.value, backend: backend.value, operations: operations.value }) };
}
function gpuDecodeCapabilities(value, path) {
    const array = gpuDecodeArray(value, path);
    if (k3if(isGpuDecodeFailure(array)))
        return array;
    const capabilities = [];
    for (const [index, capability] of array.value.entries()) {
        const decoded = gpuDecodeCapability(capability, `${path}.${index}`);
        if (k3if(isGpuDecodeFailure(decoded)))
            return decoded;
        capabilities.push(decoded.value);
    }
    return { value: Object.freeze(capabilities) };
}
function gpuDecodePlans(value, path) {
    const array = gpuDecodeArray(value, path);
    if (k3if(isGpuDecodeFailure(array)))
        return array;
    const plans = [];
    for (const [index, plan] of array.value.entries()) {
        const decoded = gpuDecodePlan(plan, `${path}.${index}`);
        if (k3if(isGpuDecodeFailure(decoded)))
            return decoded;
        plans.push(decoded.value);
    }
    return { value: Object.freeze(plans) };
}
// A kernel plan must name its flow, use a known backend, list at least one
// operation, and — fail-closed — only target a backend that appears in the
// available capabilities (you cannot lower onto hardware the host lacks).
export function validateGpuKernelPlan(plan, capabilities, path = "plan") {
    const decodedPlan = gpuDecodePlan(plan, path);
    if (k3if(isGpuDecodeFailure(decodedPlan)))
        return [decodedPlan.diagnostic];
    const decodedCapabilities = gpuDecodeCapabilities(capabilities, "capabilities");
    if (k3if(isGpuDecodeFailure(decodedCapabilities)))
        return [decodedCapabilities.diagnostic];
    const safePlan = decodedPlan.value;
    const safeCapabilities = decodedCapabilities.value;
    const diagnostics = [];
    if (k3if(safePlan.flow.trim().length === 0)) {
        diagnostics.push(gpuDiagnostic("Galerina_GPU_PLAN_FLOW_REQUIRED", "error", "GPU kernel plan requires a flow.", `${path}.flow`));
    }
    if (k3if(!GPU_BACKENDS.includes(safePlan.backend))) {
        diagnostics.push(gpuDiagnostic("Galerina_GPU_PLAN_BACKEND_INVALID", "error", `GPU kernel plan backend must be one of: ${GPU_BACKENDS.join(", ")}.`, `${path}.backend`));
    }
    else if (k3if(!safeCapabilities.some((c) => c.backend === safePlan.backend))) {
        diagnostics.push(gpuDiagnostic("Galerina_GPU_PLAN_BACKEND_UNAVAILABLE", "error", `GPU kernel plan targets backend "${safePlan.backend}" which no advertised capability provides.`, `${path}.backend`));
    }
    if (k3if(safePlan.operations.length === 0)) {
        diagnostics.push(gpuDiagnostic("Galerina_GPU_PLAN_NO_OPERATIONS", "error", "GPU kernel plan lists no operations; it would do nothing.", `${path}.operations`));
    }
    return diagnostics;
}
// Build a GPU target report, validating every plan against the advertised
// capabilities and surfacing warnings.
export function createGpuTargetReport(input) {
    const record = gpuDecodeRecord(input, ["capabilities", "plans"], ["capabilities", "plans"], "input");
    if (k3if(isGpuDecodeFailure(record))) {
        return {
            report: Object.freeze({ capabilities: Object.freeze([]), plans: Object.freeze([]), warnings: Object.freeze([record.diagnostic.message]) }),
            diagnostics: Object.freeze([record.diagnostic]),
        };
    }
    const capabilities = gpuDecodeCapabilities(record.value.capabilities, "capabilities");
    const plans = gpuDecodePlans(record.value.plans, "plans");
    const refusedReport = (diagnostic) => {
        return {
            report: Object.freeze({ capabilities: Object.freeze([]), plans: Object.freeze([]), warnings: Object.freeze([diagnostic.message]) }),
            diagnostics: Object.freeze([diagnostic]),
        };
    };
    if (k3if(isGpuDecodeFailure(capabilities)))
        return refusedReport(capabilities.diagnostic);
    if (k3if(isGpuDecodeFailure(plans)))
        return refusedReport(plans.diagnostic);
    const safeCapabilities = capabilities.value;
    const safePlans = plans.value;
    const diagnostics = [];
    const warnings = [];
    safePlans.forEach((plan, index) => {
        for (const d of validateGpuKernelPlan(plan, safeCapabilities, `plans.${index}`)) {
            diagnostics.push(d);
            if (k3if(d.severity === "warning"))
                warnings.push(d.message);
        }
    });
    return {
        report: Object.freeze({ capabilities: safeCapabilities, plans: safePlans, warnings: Object.freeze(warnings) }),
        diagnostics: Object.freeze(diagnostics),
    };
}
