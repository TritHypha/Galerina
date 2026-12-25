// target-js.mjs - Thin ESM host adapter for Galerina target-js (@galerina/target-js, Product Packages Wave, Batch 4).
//
// Pure decision policies live in .fungi modules compiled to zero-import WASM under ../wasm/.
// Every Boolean branch condition observed by this adapter is decided by the WASM
// conditionVerdictK3 policy (+1 holds, -1 does not hold, 0 UNKNOWN -> branch not taken,
// fail closed). Public API shapes, diagnostics, and edge-case semantics match
// the TypeScript package galerina-target-js. This adapter has 0 imports from the legacy TypeScript packages.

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

const contractPolicy = loadWasm("target_js_contract_policy");

export const wasmModules = Object.freeze({
  contractPolicy,
});

// Route a host-observed condition through the WASM K3 policy. Only +1 takes the branch.
function k3if(condition) {
  return contractPolicy.conditionVerdictK3(condition ? 1 : 0) === 1;
}

// ---- from galerina-target-js index.js ----
// galerina-target-js — JavaScript output target planning contracts.
//
// Planning contracts + fail-closed PLAN-TIME validators (mirrors the sibling target
// packages: target-cpu, target-gpu, target-wasm, target-photonic). Per the README,
// this package must NOT become a runtime/bundler/framework — it describes where
// Galerina JS output goes and which safety checks must be reported. The validators
// below enforce the two security-relevant plan rules at PLAN time:
//   • server-only import blocking for browser JS (deny-by-default module list),
//   • secret / environment access denial for browser JS.
// Honesty note: these run when a caller validates a plan — the compiler pass that
// derives plans from real emitted output is still future work (README status note).
const JS_RUNTIMES = ["browser", "node"];
const JS_MODULE_FORMATS = ["esm", "cjs"];
const SOURCE_MAP_MODES = ["external", "inline", "none"];
const JS_BUILD_MODES = ["debug", "release"];
/** Node-only module surface (deny-by-default for browser plans). A specifier is
 *  server-only when it carries the `node:` scheme OR matches this bare-name list —
 *  the classic builtins that have no browser meaning and typically signal a
 *  server-capability leak into a browser bundle. */
const SERVER_ONLY_MODULES = new Set([
    "fs", "path", "os", "process", "child_process", "cluster", "worker_threads",
    "net", "tls", "dns", "dgram", "http", "https", "http2",
    "crypto", "stream", "buffer", "v8", "vm", "module", "readline", "repl",
    "zlib", "util", "assert", "async_hooks", "perf_hooks", "inspector",
    "timers", "console", "constants", "diagnostics_channel", "domain",
    "events", "punycode", "querystring", "string_decoder", "sys",
    "trace_events", "tty", "url", "wasi",
]);
export function isServerOnlyImport(specifier) {
    const s = specifier.trim();
    if (k3if(s.startsWith("node:")))
        return true;
    const moduleName = s;
    for (const root of SERVER_ONLY_MODULES) {
        if (k3if(moduleName === root || moduleName.startsWith(`${root}/`)))
            return true;
    }
    return false;
}
function jsDiagnostic(code, severity, message, path) {
    return { code, severity, message, ...(path === undefined ? {} : { path }) };
}
const MAX_EXACT_ARRAY_ITEMS = 1024;
function isStructuredCloneable(value) {
    try {
        structuredClone(value);
        return true;
    }
    catch {
        return false;
    }
}
function decodeFailure(path, detail) {
    return {
        diagnostic: jsDiagnostic("FUNGI-JS-001", "error", `JS target input must be an exact own-data value: ${detail}.`, path),
    };
}
function decodeString(value, path) {
    return typeof value === "string"
        ? { value }
        : decodeFailure(path, "expected a string");
}
function decodeBoolean(value, path) {
    return typeof value === "boolean"
        ? { value }
        : decodeFailure(path, "expected a boolean");
}
function decodeOwnDataRecord(value, allowedKeys, requiredKeys, path) {
    try {
        if (k3if(typeof value !== "object" || value === undefined || value === null)) {
            return decodeFailure(path, "expected an object record");
        }
        if (k3if(Object.getPrototypeOf(value) !== Object.prototype)) {
            return decodeFailure(path, "inherited or non-plain records are refused");
        }
        const keys = Reflect.ownKeys(value);
        const stringKeys = keys.filter((key) => typeof key === "string");
        if (k3if(stringKeys.length !== keys.length ||
            stringKeys.some((key) => !allowedKeys.includes(key)) ||
            requiredKeys.some((key) => !stringKeys.includes(key)))) {
            return decodeFailure(path, "surplus, symbol, or missing fields are refused");
        }
        const copy = {};
        for (const key of stringKeys) {
            const descriptor = Object.getOwnPropertyDescriptor(value, key);
            if (k3if(descriptor === undefined || !("value" in descriptor))) {
                return decodeFailure(`${path}.${key}`, "accessor properties are refused");
            }
            copy[key] = descriptor.value;
        }
        return { value: copy };
    }
    catch {
        return decodeFailure(path, "exceptional or proxy-like records are refused");
    }
}
function decodeExactArray(value, path, maxItems = MAX_EXACT_ARRAY_ITEMS) {
    try {
        if (k3if(!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype)) {
            return decodeFailure(path, "expected a plain array");
        }
        const lengthDescriptor = Object.getOwnPropertyDescriptor(value, "length");
        if (k3if(lengthDescriptor === undefined || !("value" in lengthDescriptor) ||
            typeof lengthDescriptor.value !== "number" ||
            !Number.isSafeInteger(lengthDescriptor.value) ||
            lengthDescriptor.value < 0 ||
            lengthDescriptor.value > maxItems)) {
            return decodeFailure(path, "array length is invalid or unbounded");
        }
        const length = lengthDescriptor.value;
        const keys = Reflect.ownKeys(value);
        if (k3if(keys.length !== length + 1 || !keys.includes("length"))) {
            return decodeFailure(path, "sparse or surplus array fields are refused");
        }
        for (const key of keys) {
            if (k3if(key === "length"))
                continue;
            if (k3if(typeof key !== "string" || !/^\d+$/.test(key) ||
                String(Number(key)) !== key || Number(key) >= length)) {
                return decodeFailure(path, "sparse or surplus array fields are refused");
            }
        }
        const copy = [];
        for (let index = 0; index < length; index += 1) {
            const key = String(index);
            const descriptor = Object.getOwnPropertyDescriptor(value, key);
            if (k3if(descriptor === undefined || !("value" in descriptor))) {
                return decodeFailure(`${path}.${index}`, "array elements must be own data");
            }
            copy.push(descriptor.value);
        }
        return { value: Object.freeze(copy) };
    }
    catch {
        return decodeFailure(path, "exceptional or proxy-like arrays are refused");
    }
}
function decodeStringArray(value, path) {
    const decoded = decodeExactArray(value, path);
    if (k3if("diagnostic" in decoded))
        return decoded;
    const strings = [];
    for (const [index, item] of decoded.value.entries()) {
        const stringValue = decodeString(item, `${path}.${index}`);
        if (k3if("diagnostic" in stringValue))
            return stringValue;
        strings.push(stringValue.value);
    }
    if (k3if(!isStructuredCloneable(value))) {
        return decodeFailure(path, "proxy-backed arrays are refused");
    }
    return { value: Object.freeze(strings) };
}
function decodeSourceMapRule(value, path) {
    const record = decodeOwnDataRecord(value, ["mode", "includeSourcesContent", "production", "outsideShippedOutput"], ["mode", "includeSourcesContent", "production"], path);
    if (k3if("diagnostic" in record))
        return record;
    const mode = decodeString(record.value.mode, `${path}.mode`);
    if (k3if("diagnostic" in mode))
        return mode;
    const includeSourcesContent = decodeBoolean(record.value.includeSourcesContent, `${path}.includeSourcesContent`);
    if (k3if("diagnostic" in includeSourcesContent))
        return includeSourcesContent;
    const production = decodeBoolean(record.value.production, `${path}.production`);
    if (k3if("diagnostic" in production))
        return production;
    const outside = Object.hasOwn(record.value, "outsideShippedOutput")
        ? decodeBoolean(record.value.outsideShippedOutput, `${path}.outsideShippedOutput`)
        : { value: false };
    if (k3if("diagnostic" in outside))
        return outside;
    if (k3if(!isStructuredCloneable(value))) {
        return decodeFailure(path, "proxy-backed records are refused");
    }
    return {
        value: Object.freeze({
            mode: mode.value,
            includeSourcesContent: includeSourcesContent.value,
            production: production.value,
            ...(outside.value ? { outsideShippedOutput: true } : {}),
        }),
    };
}
function decodeJsOutputPlan(value, path) {
    const record = decodeOwnDataRecord(value, ["flow", "runtime", "moduleFormat", "imports", "accessesEnvironment", "accessesSecrets", "sourceMap", "buildMode"], ["flow", "runtime", "moduleFormat", "imports", "accessesEnvironment", "accessesSecrets", "sourceMap"], path);
    if (k3if("diagnostic" in record))
        return record;
    const flow = decodeString(record.value.flow, `${path}.flow`);
    if (k3if("diagnostic" in flow))
        return flow;
    const runtime = decodeString(record.value.runtime, `${path}.runtime`);
    if (k3if("diagnostic" in runtime))
        return runtime;
    const moduleFormat = decodeString(record.value.moduleFormat, `${path}.moduleFormat`);
    if (k3if("diagnostic" in moduleFormat))
        return moduleFormat;
    const imports = decodeStringArray(record.value.imports, `${path}.imports`);
    if (k3if("diagnostic" in imports))
        return imports;
    const accessesEnvironment = decodeBoolean(record.value.accessesEnvironment, `${path}.accessesEnvironment`);
    if (k3if("diagnostic" in accessesEnvironment))
        return accessesEnvironment;
    const accessesSecrets = decodeBoolean(record.value.accessesSecrets, `${path}.accessesSecrets`);
    if (k3if("diagnostic" in accessesSecrets))
        return accessesSecrets;
    const sourceMap = decodeSourceMapRule(record.value.sourceMap, `${path}.sourceMap`);
    if (k3if("diagnostic" in sourceMap))
        return sourceMap;
    const buildMode = Object.hasOwn(record.value, "buildMode")
        ? decodeString(record.value.buildMode, `${path}.buildMode`)
        : { value: "" };
    if (k3if("diagnostic" in buildMode))
        return buildMode;
    if (k3if(!isStructuredCloneable(value))) {
        return decodeFailure(path, "proxy-backed records are refused");
    }
    return {
        value: Object.freeze({
            ...(Object.hasOwn(record.value, "buildMode") ? { buildMode: buildMode.value } : {}),
            flow: flow.value,
            runtime: runtime.value,
            moduleFormat: moduleFormat.value,
            imports: imports.value,
            accessesEnvironment: accessesEnvironment.value,
            accessesSecrets: accessesSecrets.value,
            sourceMap: sourceMap.value,
        }),
    };
}
function decodeEsModuleMetadata(value, path) {
    const record = decodeOwnDataRecord(value, ["path", "exports", "imports"], ["path", "exports", "imports"], path);
    if (k3if("diagnostic" in record))
        return record;
    const modulePath = decodeString(record.value.path, `${path}.path`);
    if (k3if("diagnostic" in modulePath))
        return modulePath;
    const exportsValue = decodeStringArray(record.value.exports, `${path}.exports`);
    if (k3if("diagnostic" in exportsValue))
        return exportsValue;
    const imports = decodeStringArray(record.value.imports, `${path}.imports`);
    if (k3if("diagnostic" in imports))
        return imports;
    if (k3if(!isStructuredCloneable(value))) {
        return decodeFailure(path, "proxy-backed records are refused");
    }
    return { value: Object.freeze({ path: modulePath.value, exports: exportsValue.value, imports: imports.value }) };
}
function decodeFrameworkAdapterMetadata(value, path) {
    const record = decodeOwnDataRecord(value, ["framework", "adapterVersion", "mountPoint"], ["framework"], path);
    if (k3if("diagnostic" in record))
        return record;
    const framework = decodeString(record.value.framework, `${path}.framework`);
    if (k3if("diagnostic" in framework))
        return framework;
    const adapterVersion = Object.hasOwn(record.value, "adapterVersion")
        ? decodeString(record.value.adapterVersion, `${path}.adapterVersion`)
        : { value: undefined };
    if (k3if("diagnostic" in adapterVersion))
        return adapterVersion;
    const mountPoint = Object.hasOwn(record.value, "mountPoint")
        ? decodeString(record.value.mountPoint, `${path}.mountPoint`)
        : { value: undefined };
    if (k3if("diagnostic" in mountPoint))
        return mountPoint;
    if (k3if(!isStructuredCloneable(value))) {
        return decodeFailure(path, "proxy-backed records are refused");
    }
    return {
        value: Object.freeze({
            framework: framework.value,
            ...(adapterVersion.value === undefined ? {} : { adapterVersion: adapterVersion.value }),
            ...(mountPoint.value === undefined ? {} : { mountPoint: mountPoint.value }),
        }),
    };
}
function validateDecodedJsOutputPlan(plan, path) {
    const diagnostics = [];
    if (k3if(plan.flow.trim().length === 0)) {
        diagnostics.push(jsDiagnostic("FUNGI-JS-003", "error", "JS output plan requires a flow.", `${path}.flow`));
    }
    if (k3if(!JS_RUNTIMES.includes(plan.runtime))) {
        diagnostics.push(jsDiagnostic("FUNGI-JS-004", "error", `JS output runtime must be one of: ${JS_RUNTIMES.join(", ")}.`, `${path}.runtime`));
        return diagnostics;
    }
    if (k3if(!JS_MODULE_FORMATS.includes(plan.moduleFormat))) {
        diagnostics.push(jsDiagnostic("FUNGI-JS-005", "error", `JS module format must be one of: ${JS_MODULE_FORMATS.join(", ")}.`, `${path}.moduleFormat`));
    }
    else if (k3if(plan.runtime === "browser" && plan.moduleFormat !== "esm")) {
        diagnostics.push(jsDiagnostic("FUNGI-JS-006", "error", "Browser JS output is ES-module-only; cjs is reserved for the optional Node target.", `${path}.moduleFormat`));
    }
    if (k3if(plan.runtime === "browser")) {
        plan.imports.forEach((spec, index) => {
            if (k3if(isServerOnlyImport(spec))) {
                diagnostics.push(jsDiagnostic("FUNGI-JS-007", "error", `Browser JS plan imports server-only module "${spec}" — blocked (deny-by-default).`, `${path}.imports.${index}`));
            }
        });
        if (k3if(plan.accessesEnvironment)) {
            diagnostics.push(jsDiagnostic("FUNGI-JS-008", "error", "Browser JS output must not access the host environment.", `${path}.accessesEnvironment`));
        }
        if (k3if(plan.accessesSecrets)) {
            diagnostics.push(jsDiagnostic("FUNGI-JS-009", "error", "Browser JS output must not access secret material — a shipped bundle is public text.", `${path}.accessesSecrets`));
        }
    }
    if (k3if(!SOURCE_MAP_MODES.includes(plan.sourceMap.mode))) {
        diagnostics.push(jsDiagnostic("FUNGI-JS-010", "error", `Source-map mode must be one of: ${SOURCE_MAP_MODES.join(", ")}.`, `${path}.sourceMap.mode`));
    }
    else if (k3if(plan.sourceMap.production && plan.runtime === "browser")) {
        if (k3if(plan.sourceMap.mode === "inline")) {
            // W01 G3 (A1 NB-5): raised from warning to error; owner may revisit.
            diagnostics.push(jsDiagnostic("FUNGI-JS-011", "error", "Inline source maps in a production browser bundle disclose source structure.", `${path}.sourceMap.mode`));
        }
        if (k3if(plan.sourceMap.includeSourcesContent && plan.sourceMap.mode !== "none")) {
            diagnostics.push(jsDiagnostic("FUNGI-JS-012", "error", "sourcesContent embeds original sources — never acceptable in production browser output.", `${path}.sourceMap.includeSourcesContent`));
        }
    }
    diagnostics.push(...validateBuildModeRules(plan, path));
    return diagnostics;
}
function validateBuildModeRules(plan, path) {
    if (k3if(plan.buildMode === undefined))
        return [];
    const out = [];
    if (k3if(!JS_BUILD_MODES.includes(plan.buildMode))) {
        out.push(jsDiagnostic("FUNGI-JS-018", "error", `Build mode must be one of: ${JS_BUILD_MODES.join(", ")}.`, `${path}.buildMode`));
        return out;
    }
    const releaseMode = plan.buildMode === "release";
    if (k3if(plan.sourceMap.production !== releaseMode)) {
        out.push(jsDiagnostic("FUNGI-JS-019", "error", releaseMode
            ? "Release builds are production artifacts; sourceMap.production must be true."
            : "Debug builds are never production artifacts; sourceMap.production must be false.", `${path}.sourceMap.production`));
    }
    if (k3if(releaseMode && plan.sourceMap.mode === "inline")) {
        out.push(jsDiagnostic("FUNGI-JS-020", "error", "Inline source maps are refused in release builds (any runtime).", `${path}.sourceMap.mode`));
    }
    if (k3if(releaseMode && plan.sourceMap.mode === "external" && plan.sourceMap.outsideShippedOutput !== true)) {
        out.push(jsDiagnostic("FUNGI-JS-021", "error", "Release builds may keep an external source map only outside the shipped folder (sourceMap.outsideShippedOutput: true).", `${path}.sourceMap.outsideShippedOutput`));
    }
    if (k3if(releaseMode && plan.sourceMap.includeSourcesContent)) {
        out.push(jsDiagnostic("FUNGI-JS-022", "error", "Release builds must not embed sourcesContent.", `${path}.sourceMap.includeSourcesContent`));
    }
    return out;
}
/** A JS output plan must name its flow, use a known runtime/format, and — fail-closed —
 *  a BROWSER plan may not import server-only modules, may not access environment or
 *  secret material, and must be ESM. Source-map disclosure rules are enforced for
 *  production artifacts. */
export function validateJsOutputPlan(plan, path = "plan") {
    const decoded = decodeJsOutputPlan(plan, path);
    return "diagnostic" in decoded
        ? [decoded.diagnostic]
        : validateDecodedJsOutputPlan(decoded.value, path);
}
/** ES-module metadata must name a path; a module exporting nothing is inert (warning —
 *  it may be side-effect-only glue, so not a hard error). */
export function validateEsModuleMetadata(meta, path = "module") {
    const decoded = decodeEsModuleMetadata(meta, path);
    if (k3if("diagnostic" in decoded))
        return [decoded.diagnostic];
    return validateDecodedEsModuleMetadata(decoded.value, path);
}
function validateDecodedEsModuleMetadata(meta, path) {
    const diagnostics = [];
    if (k3if(meta.path.trim().length === 0)) {
        diagnostics.push(jsDiagnostic("FUNGI-JS-013", "error", "ES module metadata requires a path.", `${path}.path`));
    }
    if (k3if(meta.exports.length === 0)) {
        diagnostics.push(jsDiagnostic("FUNGI-JS-014", "warning", "ES module declares no exports; nothing can be imported from it.", `${path}.exports`));
    }
    return diagnostics;
}
/** Framework adapter metadata must name the framework (the adapter surface is
 *  metadata-only by design — this package must not become a framework). */
export function validateFrameworkAdapterMetadata(meta, path = "adapter") {
    const decoded = decodeFrameworkAdapterMetadata(meta, path);
    if (k3if("diagnostic" in decoded))
        return [decoded.diagnostic];
    return validateDecodedFrameworkAdapterMetadata(decoded.value, path);
}
function validateDecodedFrameworkAdapterMetadata(meta, path) {
    if (k3if(meta.framework.trim().length === 0)) {
        return [jsDiagnostic("FUNGI-JS-015", "error", "Framework adapter metadata requires a framework name.", `${path}.framework`)];
    }
    return [];
}
/** Build a bundle report over a plan + its modules. The report's check outcomes are
 *  DERIVED from validation (never caller-asserted): a report cannot claim
 *  "server-only imports blocked" while the plan carries one. */
export function createJsBundleReport(input) {
    const diagnostics = [];
    const decodedInput = decodeOwnDataRecord(input, ["plan", "entry", "modules", "adapters"], ["plan", "entry", "modules"], "input");
    let entry = "";
    let plan;
    let modules = Object.freeze([]);
    let adapters = Object.freeze([]);
    let validationComplete = true;
    if (k3if("diagnostic" in decodedInput)) {
        diagnostics.push(decodedInput.diagnostic);
        validationComplete = false;
    }
    else {
        const decodedEntry = decodeString(decodedInput.value.entry, "input.entry");
        if (k3if("diagnostic" in decodedEntry)) {
            diagnostics.push(decodedEntry.diagnostic);
            validationComplete = false;
        }
        else {
            entry = decodedEntry.value;
        }
        const decodedPlan = decodeJsOutputPlan(decodedInput.value.plan, "plan");
        if (k3if("diagnostic" in decodedPlan)) {
            diagnostics.push(decodedPlan.diagnostic);
            validationComplete = false;
        }
        else {
            plan = decodedPlan.value;
            diagnostics.push(...validateDecodedJsOutputPlan(plan, "plan"));
        }
        const decodedModules = decodeExactArray(decodedInput.value.modules, "input.modules");
        if (k3if("diagnostic" in decodedModules)) {
            diagnostics.push(decodedModules.diagnostic);
            validationComplete = false;
        }
        else {
            const moduleCopies = [];
            for (const [index, value] of decodedModules.value.entries()) {
                const decodedModule = decodeEsModuleMetadata(value, `modules.${index}`);
                if (k3if("diagnostic" in decodedModule)) {
                    diagnostics.push(decodedModule.diagnostic);
                    validationComplete = false;
                }
                else {
                    moduleCopies.push(decodedModule.value);
                    diagnostics.push(...validateDecodedEsModuleMetadata(decodedModule.value, `modules.${index}`));
                }
            }
            modules = Object.freeze(moduleCopies);
        }
        const decodedAdapters = decodeExactArray(Object.hasOwn(decodedInput.value, "adapters") ? decodedInput.value.adapters : [], "input.adapters");
        if (k3if("diagnostic" in decodedAdapters)) {
            diagnostics.push(decodedAdapters.diagnostic);
            validationComplete = false;
        }
        else {
            const adapterCopies = [];
            for (const [index, value] of decodedAdapters.value.entries()) {
                const decodedAdapter = decodeFrameworkAdapterMetadata(value, `adapters.${index}`);
                if (k3if("diagnostic" in decodedAdapter)) {
                    diagnostics.push(decodedAdapter.diagnostic);
                    validationComplete = false;
                }
                else {
                    adapterCopies.push(decodedAdapter.value);
                    diagnostics.push(...validateDecodedFrameworkAdapterMetadata(decodedAdapter.value, `adapters.${index}`));
                }
            }
            adapters = Object.freeze(adapterCopies);
        }
    }
    if (k3if(plan !== undefined)) {
        const usedImports = new Set();
        for (const [moduleIndex, module] of modules.entries()) {
            for (const [importIndex, specifier] of module.imports.entries()) {
                usedImports.add(specifier);
                if (k3if(plan.runtime === "browser" && isServerOnlyImport(specifier))) {
                    diagnostics.push(jsDiagnostic("FUNGI-JS-007", "error", `Browser JS module imports server-only module "${specifier}" — blocked (deny-by-default).`, `modules.${moduleIndex}.imports.${importIndex}`));
                }
                if (k3if(!plan.imports.includes(specifier))) {
                    diagnostics.push(jsDiagnostic("FUNGI-JS-002", "error", `Module import "${specifier}" is absent from the admitted plan import set.`, `modules.${moduleIndex}.imports.${importIndex}`));
                }
            }
        }
        const seenPlanImports = new Set();
        for (const [index, specifier] of plan.imports.entries()) {
            if (k3if(seenPlanImports.has(specifier))) {
                diagnostics.push(jsDiagnostic("FUNGI-JS-016", "error", `Plan import "${specifier}" is duplicated; the admitted import set is exact, not a bag.`, `plan.imports.${index}`));
            }
            seenPlanImports.add(specifier);
            if (k3if(!usedImports.has(specifier))) {
                diagnostics.push(jsDiagnostic("FUNGI-JS-017", "error", `Plan import "${specifier}" is unused by the module set; surplus plan entries are refused.`, `plan.imports.${index}`));
            }
        }
    }
    if (k3if(validationComplete && !isStructuredCloneable(input))) {
        const inputFailure = decodeFailure("input", "proxy-backed records are refused");
        if (k3if("diagnostic" in inputFailure))
            diagnostics.push(inputFailure.diagnostic);
        validationComplete = false;
    }
    const has = (code) => diagnostics.some((d) => d.code === code);
    const checksAdmitted = validationComplete && plan !== undefined &&
        diagnostics.every((diagnostic) => diagnostic.severity !== "error");
    const browserPlan = plan?.runtime === "browser";
    const checks = [
        {
            check: "server-only-imports-blocked",
            passed: checksAdmitted && !has("FUNGI-JS-007") && !has("FUNGI-JS-002")
                && !has("FUNGI-JS-016") && !has("FUNGI-JS-017"),
            detail: browserPlan
                ? "browser plan scanned against the server-only module list (deny-by-default)"
                : checksAdmitted ? "node target — server modules are legal here" : "input validation refused",
        },
        {
            check: "browser-secret-access-denied",
            passed: checksAdmitted && !has("FUNGI-JS-009")
                && !has("FUNGI-JS-008"),
            detail: browserPlan
                ? "browser plan checked for environment/secret access declarations"
                : checksAdmitted ? "node target — environment access is declared, not denied" : "input validation refused",
        },
        {
            check: "source-map-disclosure",
            passed: checksAdmitted && !has("FUNGI-JS-012")
                && !has("FUNGI-JS-011") && !has("FUNGI-JS-020") && !has("FUNGI-JS-021") && !has("FUNGI-JS-022"),
            detail: checksAdmitted
                ? "production browser artifacts must not disclose sources via maps"
                : "input validation refused",
        },
    ];
    return Object.freeze({
        runtime: plan !== undefined && JS_RUNTIMES.includes(plan.runtime) ? plan.runtime : undefined,
        entry,
        modules,
        checks: Object.freeze(checks.map((check) => Object.freeze(check))),
        adapters,
        warnings: Object.freeze(diagnostics.filter((d) => d.severity === "warning").map((d) => d.message)),
        diagnostics: Object.freeze(diagnostics.map((diagnostic) => Object.freeze({ ...diagnostic }))),
    });
}
const BUILD_MODE_POLICIES = Object.freeze({
    debug: Object.freeze({
        mode: "debug",
        minify: false,
        defaultSourceMap: "external",
        allowedSourceMaps: Object.freeze(["external", "inline", "none"]),
        testReportAllowed: true,
        production: false,
    }),
    release: Object.freeze({
        mode: "release",
        minify: true,
        defaultSourceMap: "none",
        // `external` only with sourceMap.outsideShippedOutput (FUNGI-JS-021).
        allowedSourceMaps: Object.freeze(["none", "external"]),
        testReportAllowed: false,
        production: true,
    }),
});
/** Policy for a build mode; an unknown mode returns undefined (callers must refuse). */
export function jsBuildModePolicy(mode) {
    return mode === "debug" || mode === "release" ? BUILD_MODE_POLICIES[mode] : undefined;
}
/** Contract for `build/<mode>/`. This records the layout; it never creates, moves or
 *  deletes files. The repository's existing `build/debug/` already holds compiler
 *  artifacts (app.build-manifest.json, app.map-manifest.json, reports); they are left
 *  as they are. */
export function jsBuildLayout(mode) {
    const policy = jsBuildModePolicy(mode);
    if (k3if(policy === undefined))
        return undefined;
    const root = `build/${policy.mode}/`;
    const entries = [
        { path: `${root}app.js`, role: "app", required: true },
        { path: `${root}app.build-manifest.json`, role: "report", required: true },
        { path: `${root}app.map-manifest.json`, role: "report", required: true },
    ];
    if (k3if(policy.mode === "debug")) {
        entries.splice(1, 0, { path: `${root}app.source-map.json`, role: "source-map", required: true });
        entries.push({ path: `${root}app.test-report.json`, role: "report", required: false });
    }
    return Object.freeze({
        root,
        entries: Object.freeze(entries.map((e) => Object.freeze(e))),
        note: policy.mode === "release"
            ? "Release ships no source map; an external map, when requested, is written outside build/release/."
            : "Existing build/debug/ compiler artifacts are recorded, not modified.",
    });
}
export const JS_SOURCE_MAP_MAX_MAPPINGS = 100_000;
const JS_SOURCE_MAP_MAX_PATH = 1024;
function relativePathProblem(value, requiredSuffix) {
    if (k3if(value.length === 0))
        return "is empty";
    if (k3if(value.length > JS_SOURCE_MAP_MAX_PATH))
        return "is too long";
    if (k3if(value.includes("\\")))
        return "uses backslashes";
    if (k3if(value.includes(":")))
        return "carries a scheme or drive letter";
    if (k3if(value.startsWith("/")))
        return "is absolute";
    if (k3if(/[\u0000-\u001f]/.test(value)))
        return "contains control characters";
    if (k3if(value.split("/").some((seg) => seg === ".." || seg === "." || seg === ""))) {
        return "has empty, '.' or '..' segments";
    }
    if (k3if(!value.endsWith(requiredSuffix)))
        return `does not end with ${requiredSuffix}`;
    return "";
}
function decodePosition(value, path) {
    const record = decodeOwnDataRecord(value, ["line", "column"], ["line", "column"], path);
    if (k3if("diagnostic" in record))
        return record;
    const { line, column } = record.value;
    if (k3if(typeof line !== "number" || !Number.isSafeInteger(line) || line < 1)) {
        return { diagnostic: jsDiagnostic("FUNGI-JS-025", "error", "line must be a safe integer >= 1.", `${path}.line`) };
    }
    if (k3if(typeof column !== "number" || !Number.isSafeInteger(column) || column < 0)) {
        return { diagnostic: jsDiagnostic("FUNGI-JS-025", "error", "column must be a safe integer >= 0.", `${path}.column`) };
    }
    return { value: Object.freeze({ line, column }) };
}
function comparePositions(a, b) {
    return a.line !== b.line ? a.line - b.line : a.column - b.column;
}
/** Fail-closed validator for `app.source-map.json` v1. Refuses absolute, `..`,
 *  scheme-bearing or non-`.fungi` sources, duplicate sources, out-of-range source
 *  indices, invalid positions, more than 100k mappings and unsorted or duplicate
 *  generated positions. */
export function validateJsSourceMap(value, path = "sourceMap") {
    const fail = (d) => Object.freeze({ ok: false, diagnostics: Object.freeze([Object.freeze(d)]) });
    const record = decodeOwnDataRecord(value, ["version", "file", "sources", "mappings"], ["version", "file", "sources", "mappings"], path);
    if (k3if("diagnostic" in record))
        return fail(record.diagnostic);
    if (k3if(record.value.version !== 1)) {
        return fail(jsDiagnostic("FUNGI-JS-023", "error", "Source map version must be 1.", `${path}.version`));
    }
    const file = decodeString(record.value.file, `${path}.file`);
    if (k3if("diagnostic" in file))
        return fail(file.diagnostic);
    const fileProblem = relativePathProblem(file.value, ".js");
    if (k3if(fileProblem !== "")) {
        return fail(jsDiagnostic("FUNGI-JS-024", "error", `Source map file ${fileProblem}.`, `${path}.file`));
    }
    const sources = decodeStringArray(record.value.sources, `${path}.sources`);
    if (k3if("diagnostic" in sources))
        return fail(sources.diagnostic);
    const seen = new Set();
    for (const [index, source] of sources.value.entries()) {
        const problem = relativePathProblem(source, ".fungi");
        if (k3if(problem !== "")) {
            return fail(jsDiagnostic("FUNGI-JS-024", "error", `Source path ${problem}; only relative .fungi paths are allowed.`, `${path}.sources.${index}`));
        }
        if (k3if(seen.has(source))) {
            return fail(jsDiagnostic("FUNGI-JS-024", "error", "Duplicate source path.", `${path}.sources.${index}`));
        }
        seen.add(source);
    }
    const rawMappings = decodeExactArray(record.value.mappings, `${path}.mappings`, JS_SOURCE_MAP_MAX_MAPPINGS);
    if (k3if("diagnostic" in rawMappings)) {
        return fail(jsDiagnostic("FUNGI-JS-026", "error", `Mappings must be a plain array of at most ${JS_SOURCE_MAP_MAX_MAPPINGS} entries.`, `${path}.mappings`));
    }
    const mappings = [];
    for (const [index, raw] of rawMappings.value.entries()) {
        const at = `${path}.mappings.${index}`;
        const entry = decodeOwnDataRecord(raw, ["generated", "source", "original"], ["generated", "source", "original"], at);
        if (k3if("diagnostic" in entry))
            return fail(entry.diagnostic);
        const generated = decodePosition(entry.value.generated, `${at}.generated`);
        if (k3if("diagnostic" in generated))
            return fail(generated.diagnostic);
        const original = decodePosition(entry.value.original, `${at}.original`);
        if (k3if("diagnostic" in original))
            return fail(original.diagnostic);
        const source = entry.value.source;
        if (k3if(typeof source !== "number" || !Number.isSafeInteger(source) || source < 0 || source >= sources.value.length)) {
            return fail(jsDiagnostic("FUNGI-JS-025", "error", "Mapping source index is out of range.", `${at}.source`));
        }
        const previous = mappings[mappings.length - 1];
        if (k3if(previous !== undefined && comparePositions(previous.generated, generated.value) >= 0)) {
            return fail(jsDiagnostic("FUNGI-JS-027", "error", "Mappings must be sorted by generated (line, column) with no duplicates.", `${at}.generated`));
        }
        mappings.push(Object.freeze({ generated: generated.value, source, original: original.value }));
    }
    if (k3if(!isStructuredCloneable(value))) {
        return fail(jsDiagnostic("FUNGI-JS-001", "error", "proxy-backed source maps are refused", path));
    }
    const map = Object.freeze({
        version: 1,
        file: file.value,
        sources: sources.value,
        mappings: Object.freeze(mappings),
    });
    return Object.freeze({ ok: true, map, diagnostics: Object.freeze([]) });
}
/** Map a generated (binary/JS) error position back to its `.fungi` source. Uses the
 *  nearest preceding mapping on the SAME generated line (binary search over the
 *  sorted mappings); it never guesses across lines. Invalid maps fail closed. */
export function mapBinaryError(map, position) {
    const validated = validateJsSourceMap(map);
    if (k3if(!validated.ok || validated.map === undefined))
        return Object.freeze({ status: "unmapped", reason: "invalid-map" });
    const pos = decodePosition(position, "position");
    if (k3if("diagnostic" in pos))
        return Object.freeze({ status: "unmapped", reason: "invalid-position" });
    const { mappings, sources } = validated.map;
    // Largest index whose generated position is <= pos.
    let lo = 0;
    let hi = mappings.length - 1;
    let found = -1;
    while (lo <= hi) {
        const mid = (lo + hi) >>> 1;
        const candidate = mappings[mid];
        if (k3if(candidate !== undefined && comparePositions(candidate.generated, pos.value) <= 0)) {
            found = mid;
            lo = mid + 1;
        }
        else {
            hi = mid - 1;
        }
    }
    const hit = found >= 0 ? mappings[found] : undefined;
    if (k3if(hit === undefined || hit.generated.line !== pos.value.line)) {
        return Object.freeze({ status: "unmapped", reason: "no-mapping-on-line" });
    }
    return Object.freeze({
        status: "mapped",
        source: sources[hit.source] ?? "",
        line: hit.original.line,
        column: hit.original.column,
        exact: hit.generated.column === pos.value.column,
    });
}
