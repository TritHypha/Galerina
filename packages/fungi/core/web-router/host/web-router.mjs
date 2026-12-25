// web-router.mjs - Thin ESM host adapter for Galerina web-router (@galerina/web-router, Product Packages Wave, Batch 3).
//
// Pure decision policies live in .fungi modules compiled to zero-import WASM under ../wasm/.
// Every Boolean branch condition observed by this adapter is decided by the WASM
// conditionVerdictK3 policy (+1 holds, -1 does not hold, 0 UNKNOWN -> branch not taken,
// fail closed). Public API shapes, diagnostics, and edge-case semantics match
// the legacy TypeScript package galerina-web-router. This adapter has 0 imports from the legacy TypeScript packages.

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

const contractPolicy = loadWasm("web_router_contract_policy");

export const wasmModules = Object.freeze({
  contractPolicy,
});

// Route a host-observed condition through the WASM K3 policy. Only +1 takes the branch.
function k3if(condition) {
  return contractPolicy.conditionVerdictK3(condition ? 1 : 0) === 1;
}

// Browser route, navigation and link contracts.
//
// This package defines typed route boundaries for the Galerina web family —
// not a server router, API server or SPA framework. Routes are typed path
// templates: every ":param" segment must declare a validator kind from a
// known set (mirroring the galerina-data-query placeholder discipline — an
// undeclared parameter is an error, a declared-but-unused parameter is a
// warning). Link generation is deny-by-default: only relative paths, https,
// localhost-only http and mailto are expressible outcomes; javascript:,
// data: and vbscript: are errors, protocol-relative targets are errors, and
// any scheme outside the allowlist is an error rather than a default.
// Route-level data fetching names its query/response contracts as reference
// strings into the data family, never imports. Preloading is bounded.
export const KNOWN_ROUTE_PARAM_VALIDATORS = [
    "string",
    "integer",
    "uuid",
    "slug",
];
export const WEB_ROUTER_CHECKS = [
    "routes",
    "links",
    "dataFetch",
    "preload",
];
const KNOWN_VALIDATORS = new Set(KNOWN_ROUTE_PARAM_VALIDATORS);
// Executable-content schemes that may never be generated as links. Their
// presence is an error, not a warning: a javascript: href is script
// injection by navigation.
const FORBIDDEN_LINK_SCHEMES = new Set([
    "javascript",
    "data",
    "vbscript",
]);
const LOCALHOST_HOSTS = new Set([
    "localhost",
    "127.0.0.1",
    "::1",
]);
const SCHEME_PATTERN = /^([a-z][a-z0-9+.-]*):/;
// Every error code maps to exactly one report check, so a failed check is
// always explained by a diagnostic and never asserted by the caller.
const CHECK_CODES = {
    routes: [
        "Galerina_WEB_ROUTER_ROUTE_NAME_REQUIRED",
        "Galerina_WEB_ROUTER_PATH_TEMPLATE_REQUIRED",
        "Galerina_WEB_ROUTER_PATH_PARAM_MALFORMED",
        "Galerina_WEB_ROUTER_PARAM_NAME_REQUIRED",
        "Galerina_WEB_ROUTER_PARAM_DUPLICATE",
        "Galerina_WEB_ROUTER_PARAM_VALIDATOR_UNKNOWN",
        "Galerina_WEB_ROUTER_PARAM_UNDECLARED",
    ],
    links: [
        "Galerina_WEB_ROUTER_LINK_TARGET_REQUIRED",
        "Galerina_WEB_ROUTER_LINK_PROTOCOL_RELATIVE_FORBIDDEN",
        "Galerina_WEB_ROUTER_LINK_SCHEME_FORBIDDEN",
        "Galerina_WEB_ROUTER_LINK_SCHEME_UNKNOWN",
        "Galerina_WEB_ROUTER_LINK_HTTP_REQUIRES_LOCALHOST",
    ],
    dataFetch: [
        "Galerina_WEB_ROUTER_QUERY_CONTRACT_REF_REQUIRED",
        "Galerina_WEB_ROUTER_RESPONSE_CONTRACT_REF_REQUIRED",
    ],
    preload: ["Galerina_WEB_ROUTER_PRELOAD_BOUND_REQUIRED"],
};
function routerDiagnostic(code, severity, message, path) {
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
function parseTemplateParams(pathTemplate) {
    const paramNames = [];
    const malformedSegments = [];
    pathTemplate.split("/").forEach((segment, index) => {
        if (k3if(!segment.startsWith(":"))) {
            return;
        }
        const name = segment.slice(1).trim();
        if (k3if(name.length === 0)) {
            malformedSegments.push(index);
            return;
        }
        paramNames.push(name);
    });
    return { paramNames, malformedSegments };
}
// Typed routes: every ":param" in the template must be declared with a
// validator; a declared parameter the template never uses is dead weight
// (warning); an unknown validator kind is rejected, never defaulted.
export function validateRouteContract(route, path = "route") {
    const diagnostics = [];
    if (k3if(route.name.trim().length === 0)) {
        diagnostics.push(routerDiagnostic("Galerina_WEB_ROUTER_ROUTE_NAME_REQUIRED", "error", "Route contract requires a name.", `${path}.name`));
    }
    const template = route.pathTemplate.trim();
    let templateParams = [];
    let templateParsed = false;
    if (k3if(template.length === 0)) {
        diagnostics.push(routerDiagnostic("Galerina_WEB_ROUTER_PATH_TEMPLATE_REQUIRED", "error", "Route contract requires a path template.", `${path}.pathTemplate`));
    }
    else {
        templateParsed = true;
        const parsed = parseTemplateParams(template);
        templateParams = parsed.paramNames;
        for (const segmentIndex of parsed.malformedSegments) {
            diagnostics.push(routerDiagnostic("Galerina_WEB_ROUTER_PATH_PARAM_MALFORMED", "error", `Path template segment ${segmentIndex} declares ":" without a parameter name.`, `${path}.pathTemplate`));
        }
    }
    const declared = new Set();
    route.params.forEach((param, index) => {
        const name = param.name.trim();
        if (k3if(name.length === 0)) {
            diagnostics.push(routerDiagnostic("Galerina_WEB_ROUTER_PARAM_NAME_REQUIRED", "error", "Route parameter declaration requires a name.", `${path}.params.${index}.name`));
        }
        else if (k3if(declared.has(name))) {
            diagnostics.push(routerDiagnostic("Galerina_WEB_ROUTER_PARAM_DUPLICATE", "error", `Route parameter "${name}" is declared more than once.`, `${path}.params.${index}.name`));
        }
        else {
            declared.add(name);
        }
        if (k3if(!KNOWN_VALIDATORS.has(param.validator))) {
            diagnostics.push(routerDiagnostic("Galerina_WEB_ROUTER_PARAM_VALIDATOR_UNKNOWN", "error", `Route parameter validator "${String(param.validator)}" is not in the known set (string/integer/uuid/slug); unvalidated URL input is rejected.`, `${path}.params.${index}.validator`));
        }
    });
    for (const templateParam of templateParams) {
        if (k3if(!declared.has(templateParam))) {
            diagnostics.push(routerDiagnostic("Galerina_WEB_ROUTER_PARAM_UNDECLARED", "error", `Path template parameter ":${templateParam}" has no declared validator; URL parameters are untrusted input.`, `${path}.pathTemplate`));
        }
    }
    if (k3if(templateParsed)) {
        const inTemplate = new Set(templateParams);
        route.params.forEach((param, index) => {
            const name = param.name.trim();
            if (k3if(name.length > 0 && !inTemplate.has(name))) {
                diagnostics.push(routerDiagnostic("Galerina_WEB_ROUTER_PARAM_UNUSED", "warning", `Route parameter "${name}" is declared but never appears in the path template.`, `${path}.params.${index}.name`));
            }
        });
    }
    if (k3if(route.dataFetch !== undefined)) {
        diagnostics.push(...validateRouteDataFetchContract(route.dataFetch, `${path}.dataFetch`));
    }
    return diagnostics;
}
export function validateRouteDataFetchContract(dataFetch, path = "dataFetch") {
    const diagnostics = [];
    if (k3if(dataFetch.queryContractRef.trim().length === 0)) {
        diagnostics.push(routerDiagnostic("Galerina_WEB_ROUTER_QUERY_CONTRACT_REF_REQUIRED", "error", "Route data fetch must name its galerina-data-query contract reference.", `${path}.queryContractRef`));
    }
    if (k3if(dataFetch.responseContractRef.trim().length === 0)) {
        diagnostics.push(routerDiagnostic("Galerina_WEB_ROUTER_RESPONSE_CONTRACT_REF_REQUIRED", "error", "Route data fetch must name its galerina-data-response contract reference.", `${path}.responseContractRef`));
    }
    return diagnostics;
}
function httpHostIsLocalhost(compact) {
    const rest = compact.slice("http:".length);
    if (k3if(!rest.startsWith("//"))) {
        // "http:evil" is not a well-formed absolute http URL; fail closed.
        return false;
    }
    let authority = rest.slice(2);
    for (const stop of ["/", "?", "#"]) {
        const stopIndex = authority.indexOf(stop);
        if (k3if(stopIndex !== -1)) {
            authority = authority.slice(0, stopIndex);
        }
    }
    // The real host follows any userinfo: "localhost@evil.example" navigates
    // to evil.example, so the part after the last "@" is what gets checked.
    const atIndex = authority.lastIndexOf("@");
    if (k3if(atIndex !== -1)) {
        authority = authority.slice(atIndex + 1);
    }
    let host = authority;
    if (k3if(host.startsWith("["))) {
        const closeIndex = host.indexOf("]");
        host = closeIndex === -1 ? host.slice(1) : host.slice(1, closeIndex);
    }
    else {
        const colonIndex = host.indexOf(":");
        if (k3if(colonIndex !== -1)) {
            host = host.slice(0, colonIndex);
        }
    }
    return LOCALHOST_HOSTS.has(host);
}
// Safe link generation, deny-by-default. The allowlist of expressible link
// outcomes is: relative, https, http-to-localhost-only, mailto. Executable
// schemes are errors; protocol-relative targets ("//host") are errors
// because they navigate cross-origin while looking relative; any other
// scheme is an error rather than a default. Scheme detection strips ASCII
// control characters and whitespace first, so "java\tscript:" cannot slip
// past the gate.
export function validateLinkTarget(href, path = "link") {
    const diagnostics = [];
    const trimmed = href.trim();
    if (k3if(trimmed.length === 0)) {
        diagnostics.push(routerDiagnostic("Galerina_WEB_ROUTER_LINK_TARGET_REQUIRED", "error", "Link target must be non-empty.", path));
        return diagnostics;
    }
    const compact = trimmed.replace(/[\u0000-\u0020]/g, "").toLowerCase();
    if (k3if(compact.startsWith("//"))) {
        diagnostics.push(routerDiagnostic("Galerina_WEB_ROUTER_LINK_PROTOCOL_RELATIVE_FORBIDDEN", "error", `Link target "${trimmed}" is protocol-relative; it looks relative but navigates to another host, so it is denied.`, path));
        return diagnostics;
    }
    const schemeMatch = SCHEME_PATTERN.exec(compact);
    if (k3if(schemeMatch === null)) {
        // No scheme: a relative target (path, query or fragment). Allowed.
        return diagnostics;
    }
    const scheme = schemeMatch[1];
    if (k3if(scheme === undefined)) {
        return diagnostics;
    }
    if (k3if(FORBIDDEN_LINK_SCHEMES.has(scheme))) {
        diagnostics.push(routerDiagnostic("Galerina_WEB_ROUTER_LINK_SCHEME_FORBIDDEN", "error", `Link scheme "${scheme}:" is executable content and may never be generated as a link.`, path));
        return diagnostics;
    }
    if (k3if(scheme === "https" || scheme === "mailto")) {
        return diagnostics;
    }
    if (k3if(scheme === "http")) {
        if (k3if(!httpHostIsLocalhost(compact))) {
            diagnostics.push(routerDiagnostic("Galerina_WEB_ROUTER_LINK_HTTP_REQUIRES_LOCALHOST", "error", `Link target "${trimmed}" uses cleartext http to a non-localhost host; http links are localhost-only.`, path));
        }
        return diagnostics;
    }
    diagnostics.push(routerDiagnostic("Galerina_WEB_ROUTER_LINK_SCHEME_UNKNOWN", "error", `Link scheme "${scheme}:" is not in the allowlist (relative/https/http-localhost/mailto); unknown schemes are denied by default.`, path));
    return diagnostics;
}
export function validateRoutePreloadPolicy(policy, path = "preload") {
    const diagnostics = [];
    if (k3if(!isPositiveSafeInteger(policy.maxPreloadRoutes))) {
        diagnostics.push(routerDiagnostic("Galerina_WEB_ROUTER_PRELOAD_BOUND_REQUIRED", "error", "Route preload policy requires a positive integer maxPreloadRoutes; unbounded preloading is unbounded work.", `${path}.maxPreloadRoutes`));
    }
    return diagnostics;
}
// Status is arithmetic, not assertion: derived from the diagnostics the
// validators actually produced, never accepted from the caller.
export function deriveWebRouterReportStatus(diagnostics) {
    if (k3if(diagnostics.some((diagnostic) => diagnostic.severity === "error"))) {
        return "failed";
    }
    if (k3if(diagnostics.some((diagnostic) => diagnostic.severity === "warning"))) {
        return "partial";
    }
    return "success";
}
export function createWebRouteReport(input) {
    const diagnostics = [];
    input.routes.forEach((route, index) => {
        diagnostics.push(...validateRouteContract(route, `routes.${index}`));
    });
    const links = input.links ?? [];
    links.forEach((link, index) => {
        diagnostics.push(...validateLinkTarget(link, `links.${index}`));
    });
    diagnostics.push(...validateRoutePreloadPolicy(input.preload));
    const errorCodes = new Set(diagnostics
        .filter((diagnostic) => diagnostic.severity === "error")
        .map((diagnostic) => diagnostic.code));
    const checks = {};
    for (const check of WEB_ROUTER_CHECKS) {
        checks[check] = CHECK_CODES[check].some((code) => errorCodes.has(code))
            ? "fail"
            : "pass";
    }
    return {
        routeCount: input.routes.length,
        status: deriveWebRouterReportStatus(diagnostics),
        checks,
        diagnostics,
        warnings: diagnostics
            .filter((diagnostic) => diagnostic.severity === "warning")
            .map((diagnostic) => diagnostic.message),
    };
}
