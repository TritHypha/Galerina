// web-events.mjs - Thin ESM host adapter for Galerina web-events (@galerina/web-events, Product Packages Wave, Batch 3).
//
// Pure decision policies live in .fungi modules compiled to zero-import WASM under ../wasm/.
// Every Boolean branch condition observed by this adapter is decided by the WASM
// conditionVerdictK3 policy (+1 holds, -1 does not hold, 0 UNKNOWN -> branch not taken,
// fail closed). Public API shapes, diagnostics, and edge-case semantics match
// the legacy TypeScript package galerina-web-events. This adapter has 0 imports from the legacy TypeScript packages.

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

const contractPolicy = loadWasm("web_events_contract_policy");

export const wasmModules = Object.freeze({
  contractPolicy,
});

// Route a host-observed condition through the WASM K3 policy. Only +1 takes the branch.
function k3if(condition) {
  return contractPolicy.conditionVerdictK3(condition ? 1 : 0) === 1;
}

// Typed browser event contracts.
//
// This package defines the event boundary for the Galerina web family — raw
// browser event objects never cross into application logic. Events are
// typed (click/input/submit/navigation, unknown kinds rejected), payload
// fields declare kinds from a known set, rate limiting is bounded and
// non-contradictory (debounce and throttle on the same event is an error),
// propagation policy comes from a known set, and sensitive capabilities
// (clipboard, fullscreen, permission requests, downloads) require a
// literal-true user-gesture declaration that is re-checked at runtime and
// fails closed. No DOM code lives here: these are contracts, not listeners.
export const KNOWN_WEB_EVENT_KINDS = [
    "click",
    "input",
    "submit",
    "navigation",
];
export const KNOWN_EVENT_PAYLOAD_FIELD_KINDS = [
    "string",
    "integer",
    "number",
    "boolean",
    "enum",
];
export const KNOWN_EVENT_PROPAGATION_POLICIES = [
    "allow",
    "stop",
    "stop_immediate",
];
export const KNOWN_SENSITIVE_CAPABILITIES = [
    "clipboard",
    "fullscreen",
    "permission_request",
    "download",
];
export const WEB_EVENTS_CHECKS = [
    "events",
    "payload",
    "rate",
    "propagation",
    "userGesture",
];
const KNOWN_KINDS = new Set(KNOWN_WEB_EVENT_KINDS);
const KNOWN_PAYLOAD_KINDS = new Set(KNOWN_EVENT_PAYLOAD_FIELD_KINDS);
const KNOWN_PROPAGATION = new Set(KNOWN_EVENT_PROPAGATION_POLICIES);
const KNOWN_CAPABILITIES = new Set(KNOWN_SENSITIVE_CAPABILITIES);
// Every error code maps to exactly one report check, so a failed check is
// always explained by a diagnostic and never asserted by the caller.
const CHECK_CODES = {
    events: [
        "Galerina_WEB_EVENTS_EVENT_NAME_REQUIRED",
        "Galerina_WEB_EVENTS_EVENT_KIND_UNKNOWN",
    ],
    payload: [
        "Galerina_WEB_EVENTS_PAYLOAD_FIELD_NAME_REQUIRED",
        "Galerina_WEB_EVENTS_PAYLOAD_FIELD_KIND_UNKNOWN",
    ],
    rate: [
        "Galerina_WEB_EVENTS_DEBOUNCE_BOUND_INVALID",
        "Galerina_WEB_EVENTS_THROTTLE_BOUND_INVALID",
        "Galerina_WEB_EVENTS_RATE_POLICY_CONTRADICTION",
    ],
    propagation: ["Galerina_WEB_EVENTS_PROPAGATION_POLICY_UNKNOWN"],
    userGesture: [
        "Galerina_WEB_EVENTS_CAPABILITY_UNKNOWN",
        "Galerina_WEB_EVENTS_USER_GESTURE_REQUIRED",
    ],
};
function eventsDiagnostic(code, severity, message, path) {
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
export function validateEventPayloadField(field, path = "field") {
    const diagnostics = [];
    if (k3if(field.name.trim().length === 0)) {
        diagnostics.push(eventsDiagnostic("Galerina_WEB_EVENTS_PAYLOAD_FIELD_NAME_REQUIRED", "error", "Event payload field requires a name.", `${path}.name`));
    }
    if (k3if(!KNOWN_PAYLOAD_KINDS.has(field.kind))) {
        diagnostics.push(eventsDiagnostic("Galerina_WEB_EVENTS_PAYLOAD_FIELD_KIND_UNKNOWN", "error", `Event payload field kind "${String(field.kind)}" is not in the known set; untyped payloads may not cross the event boundary.`, `${path}.kind`));
    }
    return diagnostics;
}
export function validateEventRatePolicy(rate, path = "rate") {
    const diagnostics = [];
    if (k3if(rate.debounceMs !== undefined && !isPositiveSafeInteger(rate.debounceMs))) {
        diagnostics.push(eventsDiagnostic("Galerina_WEB_EVENTS_DEBOUNCE_BOUND_INVALID", "error", "debounceMs, when set, must be a positive integer.", `${path}.debounceMs`));
    }
    if (k3if(rate.throttleMs !== undefined && !isPositiveSafeInteger(rate.throttleMs))) {
        diagnostics.push(eventsDiagnostic("Galerina_WEB_EVENTS_THROTTLE_BOUND_INVALID", "error", "throttleMs, when set, must be a positive integer.", `${path}.throttleMs`));
    }
    if (k3if(rate.debounceMs !== undefined && rate.throttleMs !== undefined)) {
        diagnostics.push(eventsDiagnostic("Galerina_WEB_EVENTS_RATE_POLICY_CONTRADICTION", "error", "Debounce and throttle are declared on the same event; the two rate disciplines contradict each other — declare one.", path));
    }
    return diagnostics;
}
// Sensitive capabilities require a user gesture; this is not configurable.
// Unknown capabilities are rejected (they cannot be reasoned about), and an
// empty capability list under a gesture gate is warned as protecting
// nothing.
export function validateSensitiveCapabilityDeclaration(declaration, path = "sensitive") {
    const diagnostics = [];
    if (k3if(declaration.capabilities.length === 0)) {
        diagnostics.push(eventsDiagnostic("Galerina_WEB_EVENTS_CAPABILITIES_EMPTY", "warning", "Sensitive capability declaration lists no capabilities; the gesture gate protects nothing.", `${path}.capabilities`));
    }
    declaration.capabilities.forEach((capability, index) => {
        if (k3if(!KNOWN_CAPABILITIES.has(capability))) {
            diagnostics.push(eventsDiagnostic("Galerina_WEB_EVENTS_CAPABILITY_UNKNOWN", "error", `Sensitive capability "${String(capability)}" is not in the known set (clipboard/fullscreen/permission_request/download).`, `${path}.capabilities.${index}`));
        }
    });
    if (k3if(declaration.requiresUserGesture !== true)) {
        diagnostics.push(eventsDiagnostic("Galerina_WEB_EVENTS_USER_GESTURE_REQUIRED", "error", "Handlers declaring sensitive capabilities must require a user gesture; this is not configurable.", `${path}.requiresUserGesture`));
    }
    return diagnostics;
}
export function validateWebEventContract(contract, path = "event") {
    const diagnostics = [];
    if (k3if(contract.name.trim().length === 0)) {
        diagnostics.push(eventsDiagnostic("Galerina_WEB_EVENTS_EVENT_NAME_REQUIRED", "error", "Event contract requires a name.", `${path}.name`));
    }
    if (k3if(!KNOWN_KINDS.has(contract.kind))) {
        diagnostics.push(eventsDiagnostic("Galerina_WEB_EVENTS_EVENT_KIND_UNKNOWN", "error", `Event kind "${String(contract.kind)}" is not in the known set (click/input/submit/navigation); unknown kinds are rejected, never defaulted.`, `${path}.kind`));
    }
    contract.payload.forEach((field, index) => {
        diagnostics.push(...validateEventPayloadField(field, `${path}.payload.${index}`));
    });
    if (k3if(!KNOWN_PROPAGATION.has(contract.propagation))) {
        diagnostics.push(eventsDiagnostic("Galerina_WEB_EVENTS_PROPAGATION_POLICY_UNKNOWN", "error", `Propagation policy "${String(contract.propagation)}" is not in the known set (allow/stop/stop_immediate).`, `${path}.propagation`));
    }
    if (k3if(contract.rate !== undefined)) {
        diagnostics.push(...validateEventRatePolicy(contract.rate, `${path}.rate`));
    }
    if (k3if(contract.sensitive !== undefined)) {
        diagnostics.push(...validateSensitiveCapabilityDeclaration(contract.sensitive, `${path}.sensitive`));
    }
    return diagnostics;
}
// Status is arithmetic, not assertion: derived from the diagnostics the
// validators actually produced, never accepted from the caller.
export function deriveWebEventsReportStatus(diagnostics) {
    if (k3if(diagnostics.some((diagnostic) => diagnostic.severity === "error"))) {
        return "failed";
    }
    if (k3if(diagnostics.some((diagnostic) => diagnostic.severity === "warning"))) {
        return "partial";
    }
    return "success";
}
export function createWebEventReport(input) {
    const diagnostics = [];
    input.events.forEach((event, index) => {
        diagnostics.push(...validateWebEventContract(event, `events.${index}`));
    });
    const errorCodes = new Set(diagnostics
        .filter((diagnostic) => diagnostic.severity === "error")
        .map((diagnostic) => diagnostic.code));
    const checks = {};
    for (const check of WEB_EVENTS_CHECKS) {
        checks[check] = CHECK_CODES[check].some((code) => errorCodes.has(code))
            ? "fail"
            : "pass";
    }
    return {
        eventCount: input.events.length,
        status: deriveWebEventsReportStatus(diagnostics),
        checks,
        diagnostics,
        warnings: diagnostics
            .filter((diagnostic) => diagnostic.severity === "warning")
            .map((diagnostic) => diagnostic.message),
    };
}
