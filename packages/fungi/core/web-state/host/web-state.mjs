// web-state.mjs - Thin ESM host adapter for Galerina web-state (@galerina/web-state, Product Packages Wave, Batch 3).
//
// Pure decision policies live in .fungi modules compiled to zero-import WASM under ../wasm/.
// Every Boolean branch condition observed by this adapter is decided by the WASM
// conditionVerdictK3 policy (+1 holds, -1 does not hold, 0 UNKNOWN -> branch not taken,
// fail closed). Public API shapes, diagnostics, and edge-case semantics match
// the legacy TypeScript package galerina-web-state. This adapter has 0 imports from the legacy TypeScript packages.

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

const contractPolicy = loadWasm("web_state_contract_policy");

export const wasmModules = Object.freeze({
  contractPolicy,
});

// Route a host-observed condition through the WASM K3 policy. Only +1 takes the branch.
function k3if(condition) {
  return contractPolicy.conditionVerdictK3(condition ? 1 : 0) === 1;
}

// Browser client state, typed state transition and render-diff contracts.
//
// This package defines the typed-state boundary for the Galerina web family
// — not a state framework and not a store. Data from APIs, storage, URL
// parameters, events and workers is untrusted until validated and converted
// into typed state: every state field declares a kind from a known set,
// loading/error/partial are first-class phases (unknown phases are rejected,
// never defaulted), API-to-state conversion must name its
// galerina-data-response mapping (raw model data never enters browser
// state), and hydration payloads are public text — a field declared secret
// or credential is an error, mirroring galerina-target-js's browser-secret
// denial. Sibling contracts are referenced by name strings, never imports.
export const KNOWN_PAGE_STATE_PHASES = [
    "idle",
    "loading",
    "loaded",
    "error",
    "partial",
];
export const KNOWN_PAGE_STATE_FIELD_KINDS = [
    "string",
    "integer",
    "number",
    "boolean",
    "enum",
    "list",
    "record",
];
export const KNOWN_HYDRATION_CLASSIFICATIONS = [
    "public",
    "secret",
    "credential",
];
export const WEB_STATE_CHECKS = [
    "contract",
    "conversion",
    "hydration",
    "diffBounds",
];
const KNOWN_PHASES = new Set(KNOWN_PAGE_STATE_PHASES);
const KNOWN_FIELD_KINDS = new Set(KNOWN_PAGE_STATE_FIELD_KINDS);
const KNOWN_CLASSIFICATIONS = new Set(KNOWN_HYDRATION_CLASSIFICATIONS);
// Classifications that may never ride a hydration payload: the browser is
// the public side of the wire.
const FORBIDDEN_HYDRATION_CLASSIFICATIONS = new Set([
    "secret",
    "credential",
]);
// Every error code maps to exactly one report check, so a failed check is
// always explained by a diagnostic and never asserted by the caller.
const CHECK_CODES = {
    contract: [
        "Galerina_WEB_STATE_CONTRACT_NAME_REQUIRED",
        "Galerina_WEB_STATE_PHASE_UNKNOWN",
        "Galerina_WEB_STATE_FIELD_NAME_REQUIRED",
        "Galerina_WEB_STATE_FIELD_KIND_UNKNOWN",
        "Galerina_WEB_STATE_FIELD_DUPLICATE",
    ],
    conversion: [
        "Galerina_WEB_STATE_CONVERSION_TARGET_REQUIRED",
        "Galerina_WEB_STATE_RESPONSE_MAPPING_REF_REQUIRED",
    ],
    hydration: [
        "Galerina_WEB_STATE_HYDRATION_NAME_REQUIRED",
        "Galerina_WEB_STATE_HYDRATION_FIELD_NAME_REQUIRED",
        "Galerina_WEB_STATE_HYDRATION_CLASSIFICATION_UNKNOWN",
        "Galerina_WEB_STATE_HYDRATION_SECRET_FORBIDDEN",
    ],
    diffBounds: [
        "Galerina_WEB_STATE_DIFF_PLAN_NAME_REQUIRED",
        "Galerina_WEB_STATE_DIFF_OPS_BOUND_REQUIRED",
    ],
};
function stateDiagnostic(code, severity, message, path) {
    return {
        code,
        severity,
        message,
        ...(path === undefined ? {} : { path }),
    };
}
function isPositiveSafeInteger(value) {
    return Number.isSafeInteger(value) && value > 0;
}
export function validatePageStateContract(contract, path = "contract") {
    const diagnostics = [];
    if (k3if(contract.name.trim().length === 0)) {
        diagnostics.push(stateDiagnostic("Galerina_WEB_STATE_CONTRACT_NAME_REQUIRED", "error", "Page state contract requires a name.", `${path}.name`));
    }
    if (k3if(!KNOWN_PHASES.has(contract.initialPhase))) {
        diagnostics.push(stateDiagnostic("Galerina_WEB_STATE_PHASE_UNKNOWN", "error", `Page state phase "${String(contract.initialPhase)}" is not in the known set (idle/loading/loaded/error/partial); unknown phases are rejected, never defaulted.`, `${path}.initialPhase`));
    }
    if (k3if(contract.fields.length === 0)) {
        diagnostics.push(stateDiagnostic("Galerina_WEB_STATE_FIELDS_EMPTY", "warning", "Page state contract declares no fields; the contract is valid but carries nothing.", `${path}.fields`));
    }
    const seen = new Set();
    contract.fields.forEach((field, index) => {
        const name = field.name.trim();
        if (k3if(name.length === 0)) {
            diagnostics.push(stateDiagnostic("Galerina_WEB_STATE_FIELD_NAME_REQUIRED", "error", "Page state field requires a name.", `${path}.fields.${index}.name`));
        }
        else if (k3if(seen.has(name))) {
            diagnostics.push(stateDiagnostic("Galerina_WEB_STATE_FIELD_DUPLICATE", "error", `Page state field "${name}" is declared more than once.`, `${path}.fields.${index}.name`));
        }
        else {
            seen.add(name);
        }
        if (k3if(!KNOWN_FIELD_KINDS.has(field.kind))) {
            diagnostics.push(stateDiagnostic("Galerina_WEB_STATE_FIELD_KIND_UNKNOWN", "error", `Page state field kind "${String(field.kind)}" is not in the known set; untyped fields cannot enter browser state.`, `${path}.fields.${index}.kind`));
        }
    });
    return diagnostics;
}
// "Raw model data never enters browser state" made checkable: a conversion
// that names no response mapping is bypassing the typed data family.
export function validateApiToStateConversion(conversion, path = "conversion") {
    const diagnostics = [];
    if (k3if(conversion.stateContract.trim().length === 0)) {
        diagnostics.push(stateDiagnostic("Galerina_WEB_STATE_CONVERSION_TARGET_REQUIRED", "error", "API-to-state conversion must name its target page state contract.", `${path}.stateContract`));
    }
    if (k3if(conversion.responseMappingRef.trim().length === 0)) {
        diagnostics.push(stateDiagnostic("Galerina_WEB_STATE_RESPONSE_MAPPING_REF_REQUIRED", "error", "API-to-state conversion must name its galerina-data-response mapping; raw model data never enters browser state.", `${path}.responseMappingRef`));
    }
    return diagnostics;
}
// Hydration payloads are public text. A field carrying a secret or
// credential classification is an error (mirroring the browser secret
// denial in galerina-target-js), and an unknown classification is rejected
// rather than assumed public.
export function validateHydrationContract(contract, path = "hydration") {
    const diagnostics = [];
    if (k3if(contract.name.trim().length === 0)) {
        diagnostics.push(stateDiagnostic("Galerina_WEB_STATE_HYDRATION_NAME_REQUIRED", "error", "Hydration contract requires a name.", `${path}.name`));
    }
    contract.fields.forEach((field, index) => {
        if (k3if(field.name.trim().length === 0)) {
            diagnostics.push(stateDiagnostic("Galerina_WEB_STATE_HYDRATION_FIELD_NAME_REQUIRED", "error", "Hydration payload field requires a name.", `${path}.fields.${index}.name`));
        }
        if (k3if(!KNOWN_CLASSIFICATIONS.has(field.classification))) {
            diagnostics.push(stateDiagnostic("Galerina_WEB_STATE_HYDRATION_CLASSIFICATION_UNKNOWN", "error", `Hydration field classification "${String(field.classification)}" is not in the known set; an unclassified field cannot be assumed public.`, `${path}.fields.${index}.classification`));
        }
        else if (k3if(FORBIDDEN_HYDRATION_CLASSIFICATIONS.has(field.classification))) {
            diagnostics.push(stateDiagnostic("Galerina_WEB_STATE_HYDRATION_SECRET_FORBIDDEN", "error", `Hydration field "${field.name}" is classified "${field.classification}"; browser hydration is public text and may never carry secret material.`, `${path}.fields.${index}.classification`));
        }
    });
    return diagnostics;
}
export function validateStateDiffPlan(plan, path = "diffPlan") {
    const diagnostics = [];
    if (k3if(plan.name.trim().length === 0)) {
        diagnostics.push(stateDiagnostic("Galerina_WEB_STATE_DIFF_PLAN_NAME_REQUIRED", "error", "State diff plan requires a name.", `${path}.name`));
    }
    if (k3if(!isPositiveSafeInteger(plan.maxDiffOps))) {
        diagnostics.push(stateDiagnostic("Galerina_WEB_STATE_DIFF_OPS_BOUND_REQUIRED", "error", "State diff plan requires a positive integer maxDiffOps; an unbounded diff pass is unbounded work.", `${path}.maxDiffOps`));
    }
    return diagnostics;
}
// Status is arithmetic, not assertion: derived from the diagnostics the
// validators actually produced, never accepted from the caller.
export function deriveWebStateReportStatus(diagnostics) {
    if (k3if(diagnostics.some((diagnostic) => diagnostic.severity === "error"))) {
        return "failed";
    }
    if (k3if(diagnostics.some((diagnostic) => diagnostic.severity === "warning"))) {
        return "partial";
    }
    return "success";
}
export function createClientStateReport(input) {
    const diagnostics = [
        ...validatePageStateContract(input.contract),
        ...validateApiToStateConversion(input.conversion),
    ];
    if (k3if(input.hydration !== undefined)) {
        diagnostics.push(...validateHydrationContract(input.hydration));
    }
    if (k3if(input.diffPlan !== undefined)) {
        diagnostics.push(...validateStateDiffPlan(input.diffPlan));
    }
    const errorCodes = new Set(diagnostics
        .filter((diagnostic) => diagnostic.severity === "error")
        .map((diagnostic) => diagnostic.code));
    const checks = {};
    for (const check of WEB_STATE_CHECKS) {
        checks[check] = CHECK_CODES[check].some((code) => errorCodes.has(code))
            ? "fail"
            : "pass";
    }
    return {
        contract: input.contract.name,
        status: deriveWebStateReportStatus(diagnostics),
        checks,
        diagnostics,
        warnings: diagnostics
            .filter((diagnostic) => diagnostic.severity === "warning")
            .map((diagnostic) => diagnostic.message),
    };
}
