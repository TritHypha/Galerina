// target-cpu.mjs - Thin ESM host adapter for Galerina target-cpu (@galerina/target-cpu, Product Packages Wave, Batch 4).
//
// Pure decision policies live in .fungi modules compiled to zero-import WASM under ../wasm/.
// Every Boolean branch condition observed by this adapter is decided by the WASM
// conditionVerdictK3 policy (+1 holds, -1 does not hold, 0 UNKNOWN -> branch not taken,
// fail closed). Public API shapes, diagnostics, and edge-case semantics match
// the TypeScript package galerina-target-cpu. This adapter has 0 imports from the legacy TypeScript packages.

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

const contractPolicy = loadWasm("target_cpu_contract_policy");

export const wasmModules = Object.freeze({
  contractPolicy,
});

// Route a host-observed condition through the WASM K3 policy. Only +1 takes the branch.
function k3if(condition) {
  return contractPolicy.conditionVerdictK3(condition ? 1 : 0) === 1;
}

// ---- from galerina-target-cpu index.js ----
const CPU_ARCHITECTURES = ["x86_64", "arm64", "wasm32", "unknown"];
const CPU_SIMD_FEATURES = ["sse4_2", "avx2", "avx512", "neon", "dotprod", "sve"];
const CPU_WORKLOADS = ["scalar", "vector", "matrix", "low-bit-ai", "io-bound"];
const CPU_PROBE_SOURCES = ["runtime", "config", "report", "manual"];
const MAX_CPU_ARRAY_ITEMS = 1024;
function cpuIsStructuredCloneable(value) {
    try {
        structuredClone(value);
        return true;
    }
    catch {
        return false;
    }
}
function cpuDecodeFailure(path, detail) {
    return {
        diagnostic: {
            code: "FUNGI-CPU-001",
            severity: "error",
            message: `CPU target input must be an exact own-data value: ${detail}.`,
            path,
        },
    };
}
function cpuDecodeString(value, path) {
    return typeof value === "string" ? { value } : cpuDecodeFailure(path, "expected a string");
}
function cpuDecodeBoolean(value, path) {
    return typeof value === "boolean" ? { value } : cpuDecodeFailure(path, "expected a boolean");
}
function cpuDecodeNumber(value, path) {
    return typeof value === "number" && Number.isFinite(value) &&
        Number.isSafeInteger(value) && !Object.is(value, -0)
        ? { value }
        : cpuDecodeFailure(path, "expected a finite safe integer");
}
function cpuDecodeRecord(value, allowedKeys, requiredKeys, path) {
    try {
        if (k3if(typeof value !== "object" || value === undefined || value === null)) {
            return cpuDecodeFailure(path, "expected an object record");
        }
        if (k3if(Object.getPrototypeOf(value) !== Object.prototype)) {
            return cpuDecodeFailure(path, "inherited or non-plain records are refused");
        }
        const keys = Reflect.ownKeys(value);
        const stringKeys = keys.filter((key) => typeof key === "string");
        if (k3if(stringKeys.length !== keys.length ||
            stringKeys.some((key) => !allowedKeys.includes(key)) ||
            requiredKeys.some((key) => !stringKeys.includes(key)))) {
            return cpuDecodeFailure(path, "surplus, symbol, or missing fields are refused");
        }
        const copy = {};
        for (const key of stringKeys) {
            const descriptor = Object.getOwnPropertyDescriptor(value, key);
            if (k3if(descriptor === undefined || !("value" in descriptor))) {
                return cpuDecodeFailure(`${path}.${key}`, "accessor properties are refused");
            }
            copy[key] = descriptor.value;
        }
        return { value: copy };
    }
    catch {
        return cpuDecodeFailure(path, "exceptional or proxy-like records are refused");
    }
}
function cpuDecodeArray(value, path) {
    try {
        if (k3if(!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype)) {
            return cpuDecodeFailure(path, "expected a plain array");
        }
        const lengthDescriptor = Object.getOwnPropertyDescriptor(value, "length");
        if (k3if(lengthDescriptor === undefined || !("value" in lengthDescriptor) ||
            typeof lengthDescriptor.value !== "number" ||
            !Number.isSafeInteger(lengthDescriptor.value) ||
            lengthDescriptor.value < 0 || lengthDescriptor.value > MAX_CPU_ARRAY_ITEMS)) {
            return cpuDecodeFailure(path, "array length is invalid or unbounded");
        }
        const length = lengthDescriptor.value;
        const keys = Reflect.ownKeys(value);
        if (k3if(keys.length !== length + 1 || !keys.includes("length"))) {
            return cpuDecodeFailure(path, "sparse or surplus array fields are refused");
        }
        for (const key of keys) {
            if (k3if(key === "length"))
                continue;
            if (k3if(typeof key !== "string" || !/^\d+$/.test(key) ||
                String(Number(key)) !== key || Number(key) >= length)) {
                return cpuDecodeFailure(path, "sparse or surplus array fields are refused");
            }
        }
        const copy = [];
        for (let index = 0; index < length; index += 1) {
            const descriptor = Object.getOwnPropertyDescriptor(value, String(index));
            if (k3if(descriptor === undefined || !("value" in descriptor))) {
                return cpuDecodeFailure(`${path}.${index}`, "array elements must be own data");
            }
            copy.push(descriptor.value);
        }
        return { value: Object.freeze(copy) };
    }
    catch {
        return cpuDecodeFailure(path, "exceptional or proxy-like arrays are refused");
    }
}
function cpuDecodeStringArray(value, path) {
    const decoded = cpuDecodeArray(value, path);
    if (k3if("diagnostic" in decoded))
        return decoded;
    const copy = [];
    for (const [index, item] of decoded.value.entries()) {
        const stringValue = cpuDecodeString(item, `${path}.${index}`);
        if (k3if("diagnostic" in stringValue))
            return stringValue;
        copy.push(stringValue.value);
    }
    if (k3if(!cpuIsStructuredCloneable(value))) {
        return cpuDecodeFailure(path, "proxy-backed arrays are refused");
    }
    return { value: Object.freeze(copy) };
}
function cpuDecodeFeatures(value, path) {
    const decoded = cpuDecodeStringArray(value, path);
    if (k3if("diagnostic" in decoded))
        return decoded;
    if (k3if(decoded.value.some((feature) => !CPU_SIMD_FEATURES.includes(feature)))) {
        return cpuDecodeFailure(path, "unknown SIMD vocabulary");
    }
    return { value: decoded.value };
}
function cpuDecodeCapability(value, path) {
    const record = cpuDecodeRecord(value, ["architecture", "logicalCores", "simd", "memoryBytes", "supportsNativeBinary", "supportsLowBitKernels"], ["architecture", "logicalCores", "simd", "supportsNativeBinary", "supportsLowBitKernels"], path);
    if (k3if("diagnostic" in record))
        return record;
    const architecture = cpuDecodeString(record.value.architecture, `${path}.architecture`);
    if (k3if("diagnostic" in architecture))
        return architecture;
    const logicalCores = cpuDecodeNumber(record.value.logicalCores, `${path}.logicalCores`);
    if (k3if("diagnostic" in logicalCores))
        return logicalCores;
    const simd = cpuDecodeFeatures(record.value.simd, `${path}.simd`);
    if (k3if("diagnostic" in simd))
        return simd;
    const supportsNativeBinary = cpuDecodeBoolean(record.value.supportsNativeBinary, `${path}.supportsNativeBinary`);
    if (k3if("diagnostic" in supportsNativeBinary))
        return supportsNativeBinary;
    const supportsLowBitKernels = cpuDecodeBoolean(record.value.supportsLowBitKernels, `${path}.supportsLowBitKernels`);
    if (k3if("diagnostic" in supportsLowBitKernels))
        return supportsLowBitKernels;
    const memoryBytes = record.value.memoryBytes === undefined
        ? { value: undefined }
        : cpuDecodeNumber(record.value.memoryBytes, `${path}.memoryBytes`);
    if (k3if("diagnostic" in memoryBytes))
        return memoryBytes;
    if (k3if(!cpuIsStructuredCloneable(value))) {
        return cpuDecodeFailure(path, "proxy-backed records are refused");
    }
    return {
        value: Object.freeze({
            architecture: architecture.value,
            logicalCores: logicalCores.value,
            simd: simd.value,
            ...(memoryBytes.value === undefined ? {} : { memoryBytes: memoryBytes.value }),
            supportsNativeBinary: supportsNativeBinary.value,
            supportsLowBitKernels: supportsLowBitKernels.value,
        }),
    };
}
function cpuDecodeThreading(value, path) {
    const record = cpuDecodeRecord(value, ["maxThreads", "pinThreads", "allowBackgroundThreads"], ["maxThreads", "pinThreads", "allowBackgroundThreads"], path);
    if (k3if("diagnostic" in record))
        return record;
    const maxThreads = cpuDecodeNumber(record.value.maxThreads, `${path}.maxThreads`);
    if (k3if("diagnostic" in maxThreads))
        return maxThreads;
    const pinThreads = cpuDecodeBoolean(record.value.pinThreads, `${path}.pinThreads`);
    if (k3if("diagnostic" in pinThreads))
        return pinThreads;
    const allowBackgroundThreads = cpuDecodeBoolean(record.value.allowBackgroundThreads, `${path}.allowBackgroundThreads`);
    if (k3if("diagnostic" in allowBackgroundThreads))
        return allowBackgroundThreads;
    if (k3if(!cpuIsStructuredCloneable(value))) {
        return cpuDecodeFailure(path, "proxy-backed records are refused");
    }
    return {
        value: Object.freeze({
            maxThreads: maxThreads.value,
            pinThreads: pinThreads.value,
            allowBackgroundThreads: allowBackgroundThreads.value,
        }),
    };
}
function cpuDecodePlan(value, path) {
    const record = cpuDecodeRecord(value, ["workload", "requiredFeatures", "threading", "memoryLimitBytes", "fallbackOf"], ["workload", "requiredFeatures", "threading"], path);
    if (k3if("diagnostic" in record))
        return record;
    const workload = cpuDecodeString(record.value.workload, `${path}.workload`);
    if (k3if("diagnostic" in workload))
        return workload;
    const requiredFeatures = cpuDecodeFeatures(record.value.requiredFeatures, `${path}.requiredFeatures`);
    if (k3if("diagnostic" in requiredFeatures))
        return requiredFeatures;
    const threading = cpuDecodeThreading(record.value.threading, `${path}.threading`);
    if (k3if("diagnostic" in threading))
        return threading;
    const memoryLimitBytes = record.value.memoryLimitBytes === undefined
        ? { value: undefined }
        : cpuDecodeNumber(record.value.memoryLimitBytes, `${path}.memoryLimitBytes`);
    if (k3if("diagnostic" in memoryLimitBytes))
        return memoryLimitBytes;
    const fallbackOf = record.value.fallbackOf === undefined
        ? { value: undefined }
        : cpuDecodeString(record.value.fallbackOf, `${path}.fallbackOf`);
    if (k3if("diagnostic" in fallbackOf))
        return fallbackOf;
    if (k3if(!cpuIsStructuredCloneable(value))) {
        return cpuDecodeFailure(path, "proxy-backed records are refused");
    }
    return {
        value: Object.freeze({
            workload: workload.value,
            requiredFeatures: requiredFeatures.value,
            threading: threading.value,
            ...(memoryLimitBytes.value === undefined ? {} : { memoryLimitBytes: memoryLimitBytes.value }),
            ...(fallbackOf.value === undefined ? {} : { fallbackOf: fallbackOf.value }),
        }),
    };
}
function validateCpuCapability(capability) {
    const diagnostics = [];
    if (k3if(!CPU_ARCHITECTURES.includes(capability.architecture))) {
        diagnostics.push({
            code: "FUNGI-CPU-001",
            severity: "error",
            message: "CPU capability architecture is outside the closed vocabulary.",
            path: "capability.architecture",
        });
    }
    if (k3if(capability.logicalCores <= 0)) {
        diagnostics.push({
            code: "FUNGI-CPU-002",
            severity: "error",
            message: "CPU capability requires at least one logical core.",
            path: "capability.logicalCores",
        });
    }
    if (k3if(capability.memoryBytes !== undefined && capability.memoryBytes <= 0)) {
        diagnostics.push({
            code: "FUNGI-CPU-003",
            severity: "error",
            message: "CPU memory bytes must be positive when declared.",
            path: "capability.memoryBytes",
        });
    }
    return diagnostics;
}
function validateCpuPlan(plan, path) {
    const diagnostics = [];
    if (k3if(!CPU_WORKLOADS.includes(plan.workload))) {
        diagnostics.push({
            code: "FUNGI-CPU-001",
            severity: "error",
            message: "CPU plan workload is outside the closed vocabulary.",
            path: `${path}.workload`,
        });
    }
    if (k3if(plan.threading.maxThreads <= 0)) {
        diagnostics.push({
            code: "FUNGI-CPU-001",
            severity: "error",
            message: "CPU threading maxThreads must be positive.",
            path: `${path}.threading.maxThreads`,
        });
    }
    if (k3if(plan.memoryLimitBytes !== undefined && plan.memoryLimitBytes <= 0)) {
        diagnostics.push({
            code: "FUNGI-CPU-001",
            severity: "error",
            message: "CPU memory limits must be positive when declared.",
            path: `${path}.memoryLimitBytes`,
        });
    }
    return diagnostics;
}
function freezeCpuDiagnostics(diagnostics) {
    return Object.freeze(diagnostics.map((diagnostic) => Object.freeze({ ...diagnostic })));
}
export function supportsCpuFeatures(capability, requiredFeatures) {
    const decodedCapability = cpuDecodeCapability(capability, "capability");
    if (k3if("diagnostic" in decodedCapability || validateCpuCapability(decodedCapability.value).length > 0)) {
        return false;
    }
    const available = cpuDecodeFeatures(decodedCapability.value.simd, "capability.simd");
    const required = cpuDecodeFeatures(requiredFeatures, "requiredFeatures");
    if (k3if("diagnostic" in available || "diagnostic" in required))
        return false;
    return required.value.every((feature) => available.value.includes(feature));
}
export function canUseLowBitCpuPath(capability) {
    const decodedCapability = cpuDecodeCapability(capability, "capability");
    if (k3if("diagnostic" in decodedCapability || validateCpuCapability(decodedCapability.value).length > 0)) {
        return false;
    }
    const admittedCapability = decodedCapability.value;
    if (k3if(!admittedCapability.supportsLowBitKernels)) {
        return false;
    }
    if (k3if(admittedCapability.architecture === "x86_64")) {
        return admittedCapability.simd.includes("avx2");
    }
    if (k3if(admittedCapability.architecture === "arm64")) {
        return admittedCapability.simd.includes("neon");
    }
    return false;
}
export function validateCpuFeatureProbe(probe) {
    const record = cpuDecodeRecord(probe, ["source", "capability", "checkedAt"], ["source", "capability"], "probe");
    if (k3if("diagnostic" in record))
        return [record.diagnostic];
    const source = cpuDecodeString(record.value.source, "probe.source");
    if (k3if("diagnostic" in source || !CPU_PROBE_SOURCES.includes(source.value))) {
        return ["diagnostic" in source ? source.diagnostic : {
                code: "FUNGI-CPU-001",
                severity: "error",
                message: "CPU probe source is outside the closed vocabulary.",
                path: "probe.source",
            }];
    }
    const capability = cpuDecodeCapability(record.value.capability, "probe.capability");
    if (k3if("diagnostic" in capability))
        return [capability.diagnostic];
    if (k3if(Object.hasOwn(record.value, "checkedAt") && record.value.checkedAt !== undefined)) {
        const checkedAt = cpuDecodeString(record.value.checkedAt, "probe.checkedAt");
        if (k3if("diagnostic" in checkedAt))
            return [checkedAt.diagnostic];
    }
    if (k3if(!cpuIsStructuredCloneable(probe))) {
        const probeFailure = cpuDecodeFailure("probe", "proxy-backed records are refused");
        if (k3if("diagnostic" in probeFailure))
            return [probeFailure.diagnostic];
    }
    return freezeCpuDiagnostics(validateCpuCapability(capability.value));
}
export function selectCpuTargetPlan(capability, plans) {
    const diagnostics = [];
    const decodedCapability = cpuDecodeCapability(capability, "capability");
    const decodedPlans = cpuDecodeArray(plans, "plans");
    let admittedCapability;
    const admittedPlans = [];
    if (k3if("diagnostic" in decodedCapability)) {
        diagnostics.push(decodedCapability.diagnostic);
    }
    else {
        const capabilityDiagnostics = validateCpuCapability(decodedCapability.value);
        diagnostics.push(...capabilityDiagnostics);
        if (k3if(capabilityDiagnostics.every((diagnostic) => diagnostic.severity !== "error"))) {
            admittedCapability = decodedCapability.value;
        }
    }
    if (k3if("diagnostic" in decodedPlans)) {
        diagnostics.push(decodedPlans.diagnostic);
    }
    else {
        for (const [index, value] of decodedPlans.value.entries()) {
            const decodedPlan = cpuDecodePlan(value, `plans.${index}`);
            if (k3if("diagnostic" in decodedPlan)) {
                diagnostics.push(decodedPlan.diagnostic);
                continue;
            }
            const planDiagnostics = validateCpuPlan(decodedPlan.value, `plans.${index}`);
            diagnostics.push(...planDiagnostics);
            if (k3if(planDiagnostics.every((diagnostic) => diagnostic.severity !== "error"))) {
                admittedPlans.push(decodedPlan.value);
            }
        }
        if (k3if(!cpuIsStructuredCloneable(plans))) {
            admittedPlans.length = 0;
            const plansFailure = cpuDecodeFailure("plans", "proxy-backed arrays are refused");
            if (k3if("diagnostic" in plansFailure))
                diagnostics.push(plansFailure.diagnostic);
        }
    }
    if (k3if(admittedCapability !== undefined &&
        diagnostics.every((diagnostic) => diagnostic.severity !== "error"))) {
        for (const plan of admittedPlans) {
            const featureSupported = supportsCpuFeatures(admittedCapability, plan.requiredFeatures);
            const memorySupported = plan.memoryLimitBytes === undefined ||
                (admittedCapability.memoryBytes !== undefined &&
                    plan.memoryLimitBytes <= admittedCapability.memoryBytes);
            const lowBitSupported = plan.workload !== "low-bit-ai" || canUseLowBitCpuPath(admittedCapability);
            if (k3if(featureSupported && memorySupported && lowBitSupported)) {
                return Object.freeze({
                    capability: admittedCapability,
                    plans: Object.freeze(admittedPlans),
                    selectedPlan: plan,
                    fallbackUsed: plan.fallbackOf !== undefined,
                    diagnostics: freezeCpuDiagnostics(diagnostics),
                    warnings: Object.freeze([]),
                });
            }
        }
    }
    if (k3if(diagnostics.every((diagnostic) => diagnostic.code !== "FUNGI-CPU-004"))) {
        diagnostics.push({
            code: "FUNGI-CPU-004",
            severity: "error",
            message: "No CPU target plan is compatible with the reported capability.",
            path: "plans",
        });
    }
    return Object.freeze({
        capability: admittedCapability,
        plans: Object.freeze(admittedPlans),
        fallbackUsed: true,
        diagnostics: freezeCpuDiagnostics(diagnostics),
        warnings: Object.freeze(["CPU fallback could not be satisfied."]),
    });
}
