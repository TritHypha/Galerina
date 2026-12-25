// web-components.mjs - Thin ESM host adapter for Galerina web-components (@galerina/web-components, Product Packages Wave, Batch 3).
//
// Pure decision policies live in .fungi modules compiled to zero-import WASM under ../wasm/.
// Every Boolean branch condition observed by this adapter is decided by the WASM
// conditionVerdictK3 policy (+1 holds, -1 does not hold, 0 UNKNOWN -> branch not taken,
// fail closed). Public API shapes, diagnostics, and edge-case semantics match
// the legacy TypeScript package galerina-web-components. This adapter has 0 imports from the legacy TypeScript packages.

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

const contractPolicy = loadWasm("web_components_contract_policy");

export const wasmModules = Object.freeze({
  contractPolicy,
});

// Route a host-observed condition through the WASM K3 policy. Only +1 takes the branch.
function k3if(condition) {
  return contractPolicy.conditionVerdictK3(condition ? 1 : 0) === 1;
}

// Browser component boundary contracts.
//
// This package keeps component inputs, effects and HTML output safe — it is
// not a design system, component library or page builder. Props are typed
// (kinds from a known set, duplicates rejected). Child content follows the
// same renderable-content discipline as galerina-web-render, re-declared
// here by name because sibling packages are never imported: text (always
// escaped) or safe_html naming its sanitize policy — a raw member does not
// exist. Slots are deny-by-default: only allowlisted named slots accept
// content. Effects come from a browser-safe known set (render, state_read,
// state_write, event_emit); anything else — network, storage — is an error,
// because components are pure surface and side effects live in governed
// flows. Interactive components (those that emit events) must name an
// accessibility contract: a11y is not optional.
export const KNOWN_COMPONENT_PROP_KINDS = [
    "string",
    "integer",
    "number",
    "boolean",
    "enum",
    "list",
    "record",
];
export const KNOWN_COMPONENT_CHILD_KINDS = [
    "text",
    "safe_html",
];
export const KNOWN_COMPONENT_EFFECTS = [
    "render",
    "state_read",
    "state_write",
    "event_emit",
];
export const WEB_COMPONENTS_CHECKS = [
    "component",
    "props",
    "childSafety",
    "slots",
    "effects",
    "accessibility",
];
const KNOWN_PROP_KINDS = new Set(KNOWN_COMPONENT_PROP_KINDS);
const KNOWN_CHILD_KINDS = new Set(KNOWN_COMPONENT_CHILD_KINDS);
const KNOWN_EFFECTS = new Set(KNOWN_COMPONENT_EFFECTS);
// Every error code maps to exactly one report check, so a failed check is
// always explained by a diagnostic and never asserted by the caller.
const CHECK_CODES = {
    component: ["Galerina_WEB_COMPONENTS_COMPONENT_NAME_REQUIRED"],
    props: [
        "Galerina_WEB_COMPONENTS_PROP_NAME_REQUIRED",
        "Galerina_WEB_COMPONENTS_PROP_KIND_UNKNOWN",
        "Galerina_WEB_COMPONENTS_PROP_DUPLICATE",
    ],
    childSafety: [
        "Galerina_WEB_COMPONENTS_CHILD_KIND_UNKNOWN",
        "Galerina_WEB_COMPONENTS_SANITIZE_POLICY_REF_REQUIRED",
    ],
    slots: [
        "Galerina_WEB_COMPONENTS_SLOT_NAME_REQUIRED",
        "Galerina_WEB_COMPONENTS_SLOT_UNKNOWN",
    ],
    effects: ["Galerina_WEB_COMPONENTS_EFFECT_FORBIDDEN"],
    accessibility: ["Galerina_WEB_COMPONENTS_ACCESSIBILITY_REF_REQUIRED"],
};
function componentsDiagnostic(code, severity, message, path) {
    return {
        code,
        severity,
        message,
        ...(path === undefined ? {} : { path }),
    };
}
export function validateComponentProps(props, path = "props") {
    const diagnostics = [];
    const seen = new Set();
    props.forEach((prop, index) => {
        const name = prop.name.trim();
        if (k3if(name.length === 0)) {
            diagnostics.push(componentsDiagnostic("Galerina_WEB_COMPONENTS_PROP_NAME_REQUIRED", "error", "Component prop requires a name.", `${path}.${index}.name`));
        }
        else if (k3if(seen.has(name))) {
            diagnostics.push(componentsDiagnostic("Galerina_WEB_COMPONENTS_PROP_DUPLICATE", "error", `Component prop "${name}" is declared more than once.`, `${path}.${index}.name`));
        }
        else {
            seen.add(name);
        }
        if (k3if(!KNOWN_PROP_KINDS.has(prop.kind))) {
            diagnostics.push(componentsDiagnostic("Galerina_WEB_COMPONENTS_PROP_KIND_UNKNOWN", "error", `Component prop kind "${String(prop.kind)}" is not in the known set; untyped props may not cross the component boundary.`, `${path}.${index}.kind`));
        }
    });
    return diagnostics;
}
// The safe-child gate: same union discipline as the web-render content
// gate. Fail-closed — a child whose kind is not in the known set (including
// a smuggled raw member) is rejected.
export function validateComponentChildContent(content, path = "content") {
    const diagnostics = [];
    const kind = content.kind;
    if (k3if(!KNOWN_CHILD_KINDS.has(kind))) {
        diagnostics.push(componentsDiagnostic("Galerina_WEB_COMPONENTS_CHILD_KIND_UNKNOWN", "error", `Component child kind "${String(kind)}" is not renderable; only "text" (always escaped) and "safe_html" exist — raw HTML children are unrepresentable and denied.`, `${path}.kind`));
        return diagnostics;
    }
    if (k3if(content.kind === "safe_html" && content.sanitizePolicyRef.trim().length === 0)) {
        diagnostics.push(componentsDiagnostic("Galerina_WEB_COMPONENTS_SANITIZE_POLICY_REF_REQUIRED", "error", "SafeHtml component children must name the sanitize policy that produced them.", `${path}.sanitizePolicyRef`));
    }
    return diagnostics;
}
export function validateComponentContract(contract, path = "component") {
    const diagnostics = [];
    if (k3if(contract.name.trim().length === 0)) {
        diagnostics.push(componentsDiagnostic("Galerina_WEB_COMPONENTS_COMPONENT_NAME_REQUIRED", "error", "Component contract requires a name.", `${path}.name`));
    }
    diagnostics.push(...validateComponentProps(contract.props, `${path}.props`));
    // Slot policy, deny-by-default. An empty allowlist is valid — the
    // component simply renders no slotted content — but it is warned so
    // nobody ships it by accident.
    const allowedSlots = new Set();
    if (k3if(contract.slotAllowlist.length === 0)) {
        diagnostics.push(componentsDiagnostic("Galerina_WEB_COMPONENTS_SLOT_ALLOWLIST_EMPTY", "warning", "Component slot allowlist is empty; the contract is valid but renders no slotted content.", `${path}.slotAllowlist`));
    }
    contract.slotAllowlist.forEach((slot, index) => {
        const name = slot.trim();
        if (k3if(name.length === 0)) {
            diagnostics.push(componentsDiagnostic("Galerina_WEB_COMPONENTS_SLOT_NAME_REQUIRED", "error", "Slot allowlist entries must be non-empty slot names.", `${path}.slotAllowlist.${index}`));
            return;
        }
        allowedSlots.add(name);
    });
    contract.slotted.forEach((slotContent, index) => {
        if (k3if(!allowedSlots.has(slotContent.slot.trim()))) {
            diagnostics.push(componentsDiagnostic("Galerina_WEB_COMPONENTS_SLOT_UNKNOWN", "error", `Slot "${String(slotContent.slot)}" is not in the component's slot allowlist; only named allowlisted slots accept content.`, `${path}.slotted.${index}.slot`));
        }
        diagnostics.push(...validateComponentChildContent(slotContent.content, `${path}.slotted.${index}.content`));
    });
    contract.effects.forEach((effect, index) => {
        if (k3if(!KNOWN_EFFECTS.has(effect))) {
            diagnostics.push(componentsDiagnostic("Galerina_WEB_COMPONENTS_EFFECT_FORBIDDEN", "error", `Component effect "${String(effect)}" is not browser-safe surface work (render/state_read/state_write/event_emit); network, storage and other side effects live in governed flows, not components.`, `${path}.effects.${index}`));
        }
    });
    // Interactive components must name their accessibility contract.
    const interactive = contract.effects.includes("event_emit");
    const accessibilityRef = contract.accessibilityRef ?? "";
    if (k3if(interactive && accessibilityRef.trim().length === 0)) {
        diagnostics.push(componentsDiagnostic("Galerina_WEB_COMPONENTS_ACCESSIBILITY_REF_REQUIRED", "error", "Interactive components (declaring event_emit) must name an accessibility contract; a11y is not optional.", `${path}.accessibilityRef`));
    }
    return diagnostics;
}
// Status is arithmetic, not assertion: derived from the diagnostics the
// validators actually produced, never accepted from the caller.
export function deriveWebComponentsReportStatus(diagnostics) {
    if (k3if(diagnostics.some((diagnostic) => diagnostic.severity === "error"))) {
        return "failed";
    }
    if (k3if(diagnostics.some((diagnostic) => diagnostic.severity === "warning"))) {
        return "partial";
    }
    return "success";
}
export function createComponentReport(input) {
    const diagnostics = [...validateComponentContract(input.component)];
    const errorCodes = new Set(diagnostics
        .filter((diagnostic) => diagnostic.severity === "error")
        .map((diagnostic) => diagnostic.code));
    const checks = {};
    for (const check of WEB_COMPONENTS_CHECKS) {
        checks[check] = CHECK_CODES[check].some((code) => errorCodes.has(code))
            ? "fail"
            : "pass";
    }
    return {
        component: input.component.name,
        status: deriveWebComponentsReportStatus(diagnostics),
        checks,
        diagnostics,
        warnings: diagnostics
            .filter((diagnostic) => diagnostic.severity === "warning")
            .map((diagnostic) => diagnostic.message),
    };
}
