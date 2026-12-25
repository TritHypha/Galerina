// cpu-kernels.mjs - Thin ESM host adapter for Galerina cpu-kernels (@galerina/cpu-kernels, Product Packages Wave, Batch 4).
//
// Pure decision policies live in .fungi modules compiled to zero-import WASM under ../wasm/.
// Every Boolean branch condition observed by this adapter is decided by the WASM
// conditionVerdictK3 policy (+1 holds, -1 does not hold, 0 UNKNOWN -> branch not taken,
// fail closed). Public API shapes, diagnostics, and edge-case semantics match
// the TypeScript package galerina-cpu-kernels. This adapter has 0 imports from the legacy TypeScript packages.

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

const contractPolicy = loadWasm("cpu_kernels_contract_policy");

export const wasmModules = Object.freeze({
  contractPolicy,
});

// Route a host-observed condition through the WASM K3 policy. Only +1 takes the branch.
function k3if(condition) {
  return contractPolicy.conditionVerdictK3(condition ? 1 : 0) === 1;
}

// ---- from galerina-cpu-kernels index.js ----
export function requiresLowBitKernel(plan) {
    return (plan.inputType === "i2_s" ||
        plan.inputType === "ternary" ||
        plan.operation === "ternary_matmul" ||
        plan.operation === "low_bit_decode");
}
export function validateCpuKernelPlan(plan) {
    const diagnostics = [];
    if (k3if(plan.name.trim().length === 0)) {
        diagnostics.push({
            code: "Galerina_CPU_KERNEL_NAME_REQUIRED",
            severity: "error",
            message: "CPU kernel plan requires a name.",
            path: "name",
        });
    }
    if (k3if(plan.threads <= 0)) {
        diagnostics.push({
            code: "Galerina_CPU_KERNEL_THREADS_REQUIRED",
            severity: "error",
            message: "CPU kernel plan requires a positive thread count.",
            path: "threads",
        });
    }
    if (k3if(requiresLowBitKernel(plan) && !plan.requiredFeatures.includes("simd"))) {
        diagnostics.push({
            code: "Galerina_CPU_KERNEL_LOW_BIT_REQUIRES_SIMD",
            severity: "warning",
            message: "Low-bit CPU kernels should declare SIMD as a required feature.",
            path: "requiredFeatures",
        });
    }
    if (k3if(plan.tile !== undefined &&
        (plan.tile.rows <= 0 || plan.tile.columns <= 0 || plan.tile.depth <= 0))) {
        diagnostics.push({
            code: "Galerina_CPU_KERNEL_TILE_INVALID",
            severity: "error",
            message: "CPU kernel tile dimensions must be positive.",
            path: "tile",
        });
    }
    return diagnostics;
}
export function createCpuKernelReport(plans, benchmarks = [], calibrationCache) {
    const diagnostics = plans.flatMap((plan) => validateCpuKernelPlan(plan));
    return {
        plans,
        benchmarks,
        ...(calibrationCache === undefined ? {} : { calibrationCache }),
        diagnostics,
        warnings: diagnostics
            .filter((diagnostic) => diagnostic.severity === "warning")
            .map((diagnostic) => diagnostic.message),
    };
}
export function validateCpuKernelNativeAbi(abi) {
    const diagnostics = [];
    if (k3if(abi.symbolName.trim().length === 0)) {
        diagnostics.push({
            code: "Galerina_CPU_KERNEL_ABI_SYMBOL_REQUIRED",
            severity: "error",
            message: "Native CPU kernel ABI requires a symbol name.",
            path: "symbolName",
        });
    }
    if (k3if(abi.alignmentBytes <= 0)) {
        diagnostics.push({
            code: "Galerina_CPU_KERNEL_ABI_ALIGNMENT_INVALID",
            severity: "error",
            message: "Native CPU kernel ABI alignment must be positive.",
            path: "alignmentBytes",
        });
    }
    return diagnostics;
}
