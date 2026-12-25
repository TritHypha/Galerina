// web-render.mjs - Thin ESM host adapter for Galerina web-render (@galerina/web-render, Product Packages Wave, Batch 3).
//
// Pure decision policies live in .fungi modules compiled to zero-import WASM under ../wasm/.
// Every Boolean branch condition observed by this adapter is decided by the WASM
// conditionVerdictK3 policy (+1 holds, -1 does not hold, 0 UNKNOWN -> branch not taken,
// fail closed). Public API shapes, diagnostics, and edge-case semantics match
// the legacy TypeScript package galerina-web-render. This adapter has 0 imports from the legacy TypeScript packages.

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

const contractPolicy = loadWasm("web_render_contract_policy");

export const wasmModules = Object.freeze({
  contractPolicy,
});

// Route a host-observed condition through the WASM K3 policy. Only +1 takes the branch.
function k3if(condition) {
  return contractPolicy.conditionVerdictK3(condition ? 1 : 0) === 1;
}

// Typed browser rendering pipeline contracts.
//
// This package defines the render gate for the Galerina web family — not a
// browser engine, layout engine, CSS framework or app framework. The core
// rule is the renderable-content union itself: text (always escaped) and
// SafeHtml that names its sanitize policy are the only members. A raw-HTML
// member does not exist, so unescaped markup is unrepresentable in the type
// and rejected at runtime when smuggled in by an untyped caller. Render work
// is bounded (patch ops, batch items, batch delay) and the DOM update report
// derives its status and checks from validation — never from caller
// assertion. Sibling contracts (web-state, data-html) are referenced by
// name strings, never imports.
export const KNOWN_RENDERABLE_CONTENT_KINDS = [
    "text",
    "safe_html",
];
export const WEB_RENDER_CHECKS = [
    "target",
    "contentGate",
    "plan",
    "bounds",
    "counts",
];
const KNOWN_CONTENT_KINDS = new Set(KNOWN_RENDERABLE_CONTENT_KINDS);
// Every error code maps to exactly one report check, so a failed check is
// always explained by a diagnostic and never asserted by the caller.
const CHECK_CODES = {
    target: ["Galerina_WEB_RENDER_TARGET_REQUIRED"],
    contentGate: [
        "Galerina_WEB_RENDER_CONTENT_KIND_UNKNOWN",
        "Galerina_WEB_RENDER_SANITIZE_POLICY_REF_REQUIRED",
    ],
    plan: [
        "Galerina_WEB_RENDER_PLAN_NAME_REQUIRED",
        "Galerina_WEB_RENDER_STATE_CONTRACT_REF_REQUIRED",
    ],
    bounds: [
        "Galerina_WEB_RENDER_PATCH_OPS_BOUND_REQUIRED",
        "Galerina_WEB_RENDER_BATCH_ITEMS_BOUND_REQUIRED",
        "Galerina_WEB_RENDER_BATCH_DELAY_BOUND_REQUIRED",
    ],
    counts: ["Galerina_WEB_RENDER_UPDATE_COUNT_INVALID"],
};
function renderDiagnostic(code, severity, message, path) {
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
function isNonNegativeSafeInteger(value) {
    return Number.isSafeInteger(value) && value >= 0;
}
// The SafeHtml render gate. Fail-closed: any content whose kind is not in
// the known set — including a smuggled { kind: "raw_html" } — is rejected;
// nothing renders unescaped by default.
export function validateRenderableContent(content, path = "content") {
    const diagnostics = [];
    const kind = content.kind;
    if (k3if(!KNOWN_CONTENT_KINDS.has(kind))) {
        diagnostics.push(renderDiagnostic("Galerina_WEB_RENDER_CONTENT_KIND_UNKNOWN", "error", `Renderable content kind "${String(kind)}" is not renderable; only "text" (always escaped) and "safe_html" exist — raw HTML is unrepresentable and denied.`, `${path}.kind`));
        return diagnostics;
    }
    if (k3if(content.kind === "safe_html" && content.sanitizePolicyRef.trim().length === 0)) {
        diagnostics.push(renderDiagnostic("Galerina_WEB_RENDER_SANITIZE_POLICY_REF_REQUIRED", "error", "SafeHtml content must name the sanitize policy that produced it; unsanitised HTML may not pass the render gate.", `${path}.sanitizePolicyRef`));
    }
    return diagnostics;
}
// A content list that renders nothing is valid but almost never intended, so
// it warns — mirroring the empty-allowlist discipline in galerina-data-html.
export function validateRenderableContentList(content, path = "content") {
    const diagnostics = [];
    if (k3if(content.length === 0)) {
        diagnostics.push(renderDiagnostic("Galerina_WEB_RENDER_CONTENT_EMPTY", "warning", "Render content list is empty; the plan is valid but renders nothing.", path));
    }
    content.forEach((item, index) => {
        diagnostics.push(...validateRenderableContent(item, `${path}.${index}`));
    });
    return diagnostics;
}
export function validateStateDiffRenderPlan(plan, path = "plan") {
    const diagnostics = [];
    if (k3if(plan.name.trim().length === 0)) {
        diagnostics.push(renderDiagnostic("Galerina_WEB_RENDER_PLAN_NAME_REQUIRED", "error", "State-diff render plan requires a name.", `${path}.name`));
    }
    if (k3if(plan.stateContractRef.trim().length === 0)) {
        diagnostics.push(renderDiagnostic("Galerina_WEB_RENDER_STATE_CONTRACT_REF_REQUIRED", "error", "State-diff render plan must name its galerina-web-state contract; state controls rendering.", `${path}.stateContractRef`));
    }
    if (k3if(!isPositiveSafeInteger(plan.maxPatchOps))) {
        diagnostics.push(renderDiagnostic("Galerina_WEB_RENDER_PATCH_OPS_BOUND_REQUIRED", "error", "State-diff render plan requires a positive integer maxPatchOps; an unbounded patch pass is unbounded work.", `${path}.maxPatchOps`));
    }
    return diagnostics;
}
export function validateStreamingBatchRenderPlan(plan, path = "streaming") {
    const diagnostics = [];
    if (k3if(plan.name.trim().length === 0)) {
        diagnostics.push(renderDiagnostic("Galerina_WEB_RENDER_PLAN_NAME_REQUIRED", "error", "Streaming batch render plan requires a name.", `${path}.name`));
    }
    if (k3if(!isPositiveSafeInteger(plan.maxBatchItems))) {
        diagnostics.push(renderDiagnostic("Galerina_WEB_RENDER_BATCH_ITEMS_BOUND_REQUIRED", "error", "Streaming batch render plan requires a positive integer maxBatchItems.", `${path}.maxBatchItems`));
    }
    if (k3if(!isPositiveSafeInteger(plan.maxBatchDelayMs))) {
        diagnostics.push(renderDiagnostic("Galerina_WEB_RENDER_BATCH_DELAY_BOUND_REQUIRED", "error", "Streaming batch render plan requires a positive integer maxBatchDelayMs.", `${path}.maxBatchDelayMs`));
    }
    return diagnostics;
}
// Status is arithmetic, not assertion: derived from the diagnostics the
// validators actually produced, never accepted from the caller.
export function deriveWebRenderReportStatus(diagnostics) {
    if (k3if(diagnostics.some((diagnostic) => diagnostic.severity === "error"))) {
        return "failed";
    }
    if (k3if(diagnostics.some((diagnostic) => diagnostic.severity === "warning"))) {
        return "partial";
    }
    return "success";
}
export function createDomUpdateReport(input) {
    const diagnostics = [];
    if (k3if(input.target.trim().length === 0)) {
        diagnostics.push(renderDiagnostic("Galerina_WEB_RENDER_TARGET_REQUIRED", "error", "DOM update report requires a render target.", "target"));
    }
    diagnostics.push(...validateStateDiffRenderPlan(input.plan));
    diagnostics.push(...validateRenderableContentList(input.content));
    if (k3if(input.streaming !== undefined)) {
        diagnostics.push(...validateStreamingBatchRenderPlan(input.streaming));
    }
    for (const [name, value] of [
        ["nodesCreated", input.counts.nodesCreated],
        ["nodesUpdated", input.counts.nodesUpdated],
        ["nodesRemoved", input.counts.nodesRemoved],
    ]) {
        if (k3if(!isNonNegativeSafeInteger(value))) {
            diagnostics.push(renderDiagnostic("Galerina_WEB_RENDER_UPDATE_COUNT_INVALID", "error", `DOM update count ${name} must be a non-negative integer.`, `counts.${name}`));
        }
    }
    const errorCodes = new Set(diagnostics
        .filter((diagnostic) => diagnostic.severity === "error")
        .map((diagnostic) => diagnostic.code));
    const checks = {};
    for (const check of WEB_RENDER_CHECKS) {
        checks[check] = CHECK_CODES[check].some((code) => errorCodes.has(code))
            ? "fail"
            : "pass";
    }
    return {
        target: input.target,
        status: deriveWebRenderReportStatus(diagnostics),
        counts: input.counts,
        checks,
        diagnostics,
        warnings: diagnostics
            .filter((diagnostic) => diagnostic.severity === "warning")
            .map((diagnostic) => diagnostic.message),
    };
}
