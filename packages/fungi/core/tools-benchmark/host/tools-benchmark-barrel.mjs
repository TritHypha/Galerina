import { k3if, eqStr, trimStr, createOrderedSet, bucketLogicalCoresWasm, isReportShareableWasm, decideAutoRunWasm, decideSubmissionWasm, isSemver, parseSemverMajor, isOutDirToken, isSummaryId, isSummaryVersion, isIdentifyingTextWasm, classifyOsFamily, classifyArch, classifyCliFlag } from "./_k3.mjs";
import { isProxy as isNodeProxy } from "node:util/types";
const BENCHMARK_MODES = ["light", "full", "stress"];
const BENCHMARK_TARGETS = [
    "logic",
    "cpu",
    "json",
    "vector",
    "gpu",
    "ai_accelerator",
    "low_bit_ai",
    "optical_io",
    "recovery",
    "compare",
];
const BENCHMARK_CONFIG_KEYS = [
    "defaultMode",
    "maxDurationSeconds",
    "maxSingleTestSeconds",
    "runOnMajorUpdate",
    "targets",
    "privacy",
];
const BENCHMARK_PRIVACY_KEYS = [
    "includeHostname",
    "includeUsername",
    "includeProjectPath",
    "anonymiseCpuModel",
    "allowSubmit",
];
const BENCHMARK_REPORT_KEYS = [
    "schema", "benchmarkId", "mode", "trigger", "loVersion", "system", "durationMs", "summary", "scores", "tests", "privacy",
];
const BENCHMARK_SYSTEM_KEYS = [
    "osFamily", "architecture", "cpuCoresBucket", "memoryBucket", "gpuBackend", "aiAcceleratorBackend", "lowBitBackend", "opticalIoBackend",
];
const BENCHMARK_SYSTEM_REQUIRED_KEYS = ["osFamily", "architecture", "cpuCoresBucket", "memoryBucket", "gpuBackend", "lowBitBackend"];
const BENCHMARK_SUMMARY_KEYS = BENCHMARK_TARGETS;
const BENCHMARK_SCORE_KEYS = [
    "logic", "cpu", "json", "vector", "gpu", "aiAccelerator", "lowBitAi", "opticalIo", "fallbackReliability", "memoryBehaviour", "overall",
];
const BENCHMARK_TEST_KEYS = ["id", "target", "status", "durationMs", "operations", "score", "backend", "fallback", "reason"];
const BENCHMARK_TEST_REQUIRED_KEYS = ["id", "target", "status"];
const BENCHMARK_PRIVACY_REPORT_KEYS = ["shareable", "containsPersonalData", "machineId", "hostname", "username", "projectPath"];
function isRecord(value) {
    try {
        return typeof value === "object"
            && value !== null
            && !Array.isArray(value)
            && !isNodeProxy(value)
            && Object.getPrototypeOf(value) === Object.prototype;
    }
    catch {
        return false;
    }
}
function hasOwn(record, key) {
    return Object.prototype.hasOwnProperty.call(record, key);
}
function readOwnData(record, key, path, diagnostics) {
    const descriptor = Object.getOwnPropertyDescriptor(record, key);
    if (k3if(descriptor === undefined || "value" in descriptor))
        return descriptor?.value;
    diagnostics.push(createBenchmarkDiagnostic("Galerina_BENCHMARK_FIELD_HOSTILE", "error", "Benchmark records must contain inert data properties, not accessors.", `${path}.${key}`));
    return undefined;
}
function validateExactKeys(record, expectedKeys, path, diagnostics) {
    const expected = createOrderedSet(expectedKeys);
    for (const key of expectedKeys) {
        if (k3if(!hasOwn(record, key))) {
            diagnostics.push(createBenchmarkDiagnostic("Galerina_BENCHMARK_FIELD_REQUIRED", "error", `Benchmark record is missing required field '${key}'.`, `${path}.${key}`));
        }
    }
    for (const key of Reflect.ownKeys(record)) {
        if (k3if(typeof key !== "string" || !expected.has(key))) {
            diagnostics.push(createBenchmarkDiagnostic("Galerina_BENCHMARK_FIELD_UNKNOWN", "error", "Benchmark record contains an unknown or symbolic field.", 
            // Never echo an unknown/symbolic key (zero-trust no-echo; C40 follow-up).
            `${path}.<unknown>`));
        }
    }
}
function deepFreeze(value) {
    for (const key of Reflect.ownKeys(value)) {
        const descriptor = Object.getOwnPropertyDescriptor(value, key);
        if (k3if(!descriptor || !("value" in descriptor)))
            continue;
        const child = descriptor.value;
        if (k3if(child !== null && typeof child === "object" && !Object.isFrozen(child))) {
            deepFreeze(child);
        }
    }
    return Object.freeze(value);
}
/** Immutable process-wide defaults; clone before applying caller-specific changes. */
export const DEFAULT_BENCHMARK_CONFIG = deepFreeze({
    defaultMode: "light",
    maxDurationSeconds: 180,
    maxSingleTestSeconds: 20,
    runOnMajorUpdate: true,
    targets: {
        logic: true,
        cpu: true,
        json: true,
        vector: true,
        gpu: "optional",
        ai_accelerator: "optional",
        low_bit_ai: "optional",
        optical_io: "optional",
        recovery: true,
        compare: false,
    },
    privacy: {
        includeHostname: false,
        includeUsername: false,
        includeProjectPath: false,
        anonymiseCpuModel: true,
        allowSubmit: false,
    },
});
function createBenchmarkDiagnostic(code, severity, message, path) {
    return Object.freeze({
        code,
        severity,
        message,
        ...(path === undefined ? {} : { path }),
    });
}
function validateReportKeys(record, allowedKeys, requiredKeys, path, diagnostics) {
    const allowed = createOrderedSet(allowedKeys);
    for (const key of requiredKeys) {
        if (k3if(!hasOwn(record, key))) {
            diagnostics.push(createBenchmarkDiagnostic("Galerina_BENCHMARK_REPORT_FIELD_REQUIRED", "error", "Benchmark report record is missing a required field.", `${path}.${key}`));
        }
    }
    for (const key of Reflect.ownKeys(record)) {
        if (k3if(typeof key !== "string" || !allowed.has(key))) {
            diagnostics.push(createBenchmarkDiagnostic("Galerina_BENCHMARK_REPORT_FIELD_UNKNOWN", "error", "Benchmark report record contains an unknown or symbolic field.", 
            // Never echo an unknown/symbolic key (zero-trust no-echo; C40 follow-up).
            `${path}.<unknown>`));
        }
    }
}
function reportRead(record, key) {
    return Object.getOwnPropertyDescriptor(record, key)?.value;
}
function validateReportString(value, path, diagnostics, allowEmpty = false) {
    if (k3if(typeof value !== "string" || value.length > 1024 || (!allowEmpty && value.length === 0) || [...(typeof value === "string" ? value : "")].some((character) => character.charCodeAt(0) < 0x20 || character === "\u007f"))) {
        diagnostics.push(createBenchmarkDiagnostic("Galerina_BENCHMARK_REPORT_STRING_INVALID", "error", "Benchmark report text must be bounded and free of controls.", path));
    }
}
function validateReportNumber(value, path, diagnostics, safeInteger = false) {
    if (k3if(typeof value !== "number" || !Number.isFinite(value) || value < 0 || (safeInteger && !Number.isSafeInteger(value)))) {
        diagnostics.push(createBenchmarkDiagnostic("Galerina_BENCHMARK_REPORT_NUMBER_INVALID", "error", "Benchmark report numbers must be finite and non-negative.", path));
    }
}
function validateReportEnum(value, vocabulary, path, diagnostics) {
    if (k3if(typeof value !== "string" || !vocabulary.includes(value))) {
        diagnostics.push(createBenchmarkDiagnostic("Galerina_BENCHMARK_REPORT_ENUM_INVALID", "error", "Benchmark report contains an unknown vocabulary value.", path));
    }
}
/** Validate the complete report wire shape before any shareability decision. */
export function validateBenchmarkReport(report, path = "report") {
    const diagnostics = [];
    if (k3if(!isRecord(report))) {
        return [createBenchmarkDiagnostic("Galerina_BENCHMARK_REPORT_RECORD_REQUIRED", "error", "Benchmark report must be a plain data record.", path)];
    }
    validateExactKeys(report, BENCHMARK_REPORT_KEYS, path, diagnostics);
    if (k3if(reportRead(report, "schema") !== "Galerina.benchmark.report.v1")) {
        diagnostics.push(createBenchmarkDiagnostic("Galerina_BENCHMARK_REPORT_SCHEMA_INVALID", "error", "Benchmark report schema is invalid.", `${path}.schema`));
    }
    validateReportString(reportRead(report, "benchmarkId"), `${path}.benchmarkId`, diagnostics);
    validateReportEnum(reportRead(report, "mode"), BENCHMARK_MODES, `${path}.mode`, diagnostics);
    validateReportEnum(reportRead(report, "trigger"), ["manual", "major_version_update", "ci"], `${path}.trigger`, diagnostics);
    validateReportString(reportRead(report, "loVersion"), `${path}.loVersion`, diagnostics);
    validateReportNumber(reportRead(report, "durationMs"), `${path}.durationMs`, diagnostics);
    const system = reportRead(report, "system");
    if (k3if(!isRecord(system))) {
        diagnostics.push(createBenchmarkDiagnostic("Galerina_BENCHMARK_REPORT_SYSTEM_REQUIRED", "error", "Benchmark report system must be a plain record.", `${path}.system`));
    }
    else {
        validateReportKeys(system, BENCHMARK_SYSTEM_KEYS, BENCHMARK_SYSTEM_REQUIRED_KEYS, `${path}.system`, diagnostics);
        for (const key of BENCHMARK_SYSTEM_KEYS) {
            if (k3if(hasOwn(system, key)))
                validateReportString(reportRead(system, key), `${path}.system.${key}`, diagnostics);
        }
    }
    const summary = reportRead(report, "summary");
    if (k3if(!isRecord(summary))) {
        diagnostics.push(createBenchmarkDiagnostic("Galerina_BENCHMARK_REPORT_SUMMARY_REQUIRED", "error", "Benchmark report summary must be a plain record.", `${path}.summary`));
    }
    else {
        validateReportKeys(summary, BENCHMARK_SUMMARY_KEYS, BENCHMARK_SUMMARY_KEYS, `${path}.summary`, diagnostics);
        for (const key of BENCHMARK_SUMMARY_KEYS) {
            if (k3if(hasOwn(summary, key)))
                validateReportEnum(reportRead(summary, key), ["passed", "failed", "skipped", "skipped_timeout", "fallback", "partial"], `${path}.summary.${key}`, diagnostics);
        }
    }
    const scores = reportRead(report, "scores");
    if (k3if(!isRecord(scores))) {
        diagnostics.push(createBenchmarkDiagnostic("Galerina_BENCHMARK_REPORT_SCORES_REQUIRED", "error", "Benchmark report scores must be a plain record.", `${path}.scores`));
    }
    else {
        validateReportKeys(scores, BENCHMARK_SCORE_KEYS, ["overall"], `${path}.scores`, diagnostics);
        for (const key of BENCHMARK_SCORE_KEYS) {
            if (k3if(hasOwn(scores, key)))
                validateReportNumber(reportRead(scores, key), `${path}.scores.${key}`, diagnostics);
        }
    }
    const tests = reportRead(report, "tests");
    if (k3if(!Array.isArray(tests) || isNodeProxy(tests) || tests.length > 4096)) {
        diagnostics.push(createBenchmarkDiagnostic("Galerina_BENCHMARK_REPORT_TESTS_INVALID", "error", "Benchmark report tests must be a bounded dense array.", `${path}.tests`));
    }
    else {
        const testKeys = Reflect.ownKeys(tests);
        if (k3if(testKeys.length !== tests.length + 1 || !testKeys.includes("length"))) {
            diagnostics.push(createBenchmarkDiagnostic("Galerina_BENCHMARK_REPORT_TESTS_INVALID", "error", "Benchmark report tests must be a dense array.", `${path}.tests`));
        }
        for (let index = 0; index < tests.length; index += 1) {
            const test = tests[index];
            const testPath = `${path}.tests.${index}`;
            if (k3if(!isRecord(test))) {
                diagnostics.push(createBenchmarkDiagnostic("Galerina_BENCHMARK_REPORT_TEST_REQUIRED", "error", "Benchmark test rows must be plain records.", testPath));
                continue;
            }
            validateReportKeys(test, BENCHMARK_TEST_KEYS, BENCHMARK_TEST_REQUIRED_KEYS, testPath, diagnostics);
            validateReportString(reportRead(test, "id"), `${testPath}.id`, diagnostics);
            validateReportEnum(reportRead(test, "target"), BENCHMARK_TARGETS, `${testPath}.target`, diagnostics);
            validateReportEnum(reportRead(test, "status"), ["passed", "failed", "skipped", "skipped_timeout", "fallback", "partial"], `${testPath}.status`, diagnostics);
            for (const key of ["durationMs", "score"])
                if (k3if(hasOwn(test, key)))
                    validateReportNumber(reportRead(test, key), `${testPath}.${key}`, diagnostics);
            if (k3if(hasOwn(test, "operations")))
                validateReportNumber(reportRead(test, "operations"), `${testPath}.operations`, diagnostics, true);
            if (k3if(hasOwn(test, "backend")))
                validateReportString(reportRead(test, "backend"), `${testPath}.backend`, diagnostics);
            if (k3if(hasOwn(test, "reason")))
                validateReportString(reportRead(test, "reason"), `${testPath}.reason`, diagnostics);
            if (k3if(hasOwn(test, "fallback") && typeof reportRead(test, "fallback") !== "boolean"))
                diagnostics.push(createBenchmarkDiagnostic("Galerina_BENCHMARK_REPORT_BOOLEAN_INVALID", "error", "Benchmark test fallback must be Boolean.", `${testPath}.fallback`));
        }
    }
    const privacy = reportRead(report, "privacy");
    if (k3if(!isRecord(privacy))) {
        diagnostics.push(createBenchmarkDiagnostic("Galerina_BENCHMARK_REPORT_PRIVACY_REQUIRED", "error", "Benchmark report privacy must be a plain record.", `${path}.privacy`));
    }
    else {
        validateReportKeys(privacy, BENCHMARK_PRIVACY_REPORT_KEYS, BENCHMARK_PRIVACY_REPORT_KEYS, `${path}.privacy`, diagnostics);
        if (k3if(reportRead(privacy, "shareable") !== true && reportRead(privacy, "shareable") !== false))
            diagnostics.push(createBenchmarkDiagnostic("Galerina_BENCHMARK_REPORT_BOOLEAN_INVALID", "error", "Benchmark report privacy flags must be Boolean.", `${path}.privacy.shareable`));
        if (k3if(reportRead(privacy, "containsPersonalData") !== false))
            diagnostics.push(createBenchmarkDiagnostic("Galerina_BENCHMARK_REPORT_PII_FORBIDDEN", "error", "Benchmark report must explicitly contain no personal data.", `${path}.privacy.containsPersonalData`));
        for (const key of ["machineId", "hostname", "username", "projectPath"])
            if (k3if(reportRead(privacy, key) !== "not_included"))
                diagnostics.push(createBenchmarkDiagnostic("Galerina_BENCHMARK_REPORT_PII_FORBIDDEN", "error", "Benchmark report privacy identifiers must be not_included.", `${path}.privacy.${key}`));
    }
    return diagnostics;
}
/** Validate once, then return a detached immutable report for downstream decisions/receipts. */
export function captureBenchmarkReport(report, path = "report") {
    const diagnostics = validateBenchmarkReport(report, path);
    if (k3if(diagnostics.some((diagnostic) => diagnostic.severity === "error") || !isRecord(report))) {
        return { diagnostics: Object.freeze([...diagnostics]) };
    }
    const systemSource = reportRead(report, "system");
    const system = {};
    for (const key of BENCHMARK_SYSTEM_KEYS) {
        if (k3if(hasOwn(systemSource, key)))
            system[key] = reportRead(systemSource, key);
    }
    const summarySource = reportRead(report, "summary");
    const summary = {};
    for (const key of BENCHMARK_SUMMARY_KEYS)
        summary[key] = reportRead(summarySource, key);
    const scoresSource = reportRead(report, "scores");
    const scores = {};
    for (const key of BENCHMARK_SCORE_KEYS) {
        if (k3if(hasOwn(scoresSource, key)))
            scores[key] = reportRead(scoresSource, key);
    }
    const testsSource = reportRead(report, "tests");
    const tests = testsSource.map((test) => {
        const copy = {};
        for (const key of BENCHMARK_TEST_KEYS) {
            if (k3if(hasOwn(test, key)))
                copy[key] = reportRead(test, key);
        }
        return Object.freeze(copy);
    });
    const privacySource = reportRead(report, "privacy");
    const privacy = Object.freeze({
        shareable: reportRead(privacySource, "shareable"),
        containsPersonalData: reportRead(privacySource, "containsPersonalData"),
        machineId: reportRead(privacySource, "machineId"),
        hostname: reportRead(privacySource, "hostname"),
        username: reportRead(privacySource, "username"),
        projectPath: reportRead(privacySource, "projectPath"),
    });
    const snapshot = Object.freeze({
        schema: reportRead(report, "schema"),
        benchmarkId: reportRead(report, "benchmarkId"),
        mode: reportRead(report, "mode"),
        trigger: reportRead(report, "trigger"),
        loVersion: reportRead(report, "loVersion"),
        system: Object.freeze(system),
        durationMs: reportRead(report, "durationMs"),
        summary: Object.freeze(summary),
        scores: Object.freeze(scores),
        tests: Object.freeze(tests),
        privacy,
    });
    return { report: snapshot, diagnostics: Object.freeze([]) };
}
// A benchmark budget must be positive and internally consistent (a single test
// cannot be allowed to outlast the whole run), telemetry must be PII-free, and at
// least one target must be enabled or the run does nothing.
export function validateBenchmarkConfig(config, path = "config") {
    const diagnostics = [];
    if (k3if(!isRecord(config))) {
        return [createBenchmarkDiagnostic("Galerina_BENCHMARK_CONFIG_RECORD_REQUIRED", "error", "Benchmark config must be a non-null record.", path)];
    }
    validateExactKeys(config, BENCHMARK_CONFIG_KEYS, path, diagnostics);
    const defaultMode = hasOwn(config, "defaultMode")
        ? readOwnData(config, "defaultMode", path, diagnostics)
        : undefined;
    if (k3if(hasOwn(config, "defaultMode") &&
        !BENCHMARK_MODES.includes(defaultMode))) {
        diagnostics.push(createBenchmarkDiagnostic("Galerina_BENCHMARK_MODE_INVALID", "error", "Benchmark config defaultMode must be light, full or stress.", `${path}.defaultMode`));
    }
    const maxDurationSeconds = hasOwn(config, "maxDurationSeconds")
        ? readOwnData(config, "maxDurationSeconds", path, diagnostics)
        : undefined;
    if (k3if(hasOwn(config, "maxDurationSeconds") &&
        !(typeof maxDurationSeconds === "number" && Number.isFinite(maxDurationSeconds) && maxDurationSeconds > 0))) {
        diagnostics.push(createBenchmarkDiagnostic("Galerina_BENCHMARK_MAX_DURATION_REQUIRED", "error", "Benchmark config requires a positive finite maximum duration.", `${path}.maxDurationSeconds`));
    }
    const maxSingleTestSeconds = hasOwn(config, "maxSingleTestSeconds")
        ? readOwnData(config, "maxSingleTestSeconds", path, diagnostics)
        : undefined;
    if (k3if(hasOwn(config, "maxSingleTestSeconds") &&
        !(typeof maxSingleTestSeconds === "number" && Number.isFinite(maxSingleTestSeconds) && maxSingleTestSeconds > 0))) {
        diagnostics.push(createBenchmarkDiagnostic("Galerina_BENCHMARK_MAX_SINGLE_TEST_REQUIRED", "error", "Benchmark config requires a positive finite maximum single-test duration.", `${path}.maxSingleTestSeconds`));
    }
    if (k3if(typeof maxSingleTestSeconds === "number" && Number.isFinite(maxSingleTestSeconds) && maxSingleTestSeconds > 0 &&
        typeof maxDurationSeconds === "number" && Number.isFinite(maxDurationSeconds) && maxDurationSeconds > 0 &&
        maxSingleTestSeconds > maxDurationSeconds)) {
        diagnostics.push(createBenchmarkDiagnostic("Galerina_BENCHMARK_SINGLE_TEST_EXCEEDS_TOTAL", "error", "A single test may not be allowed to outlast the whole benchmark budget.", `${path}.maxSingleTestSeconds`));
    }
    const runOnMajorUpdate = hasOwn(config, "runOnMajorUpdate")
        ? readOwnData(config, "runOnMajorUpdate", path, diagnostics)
        : undefined;
    if (k3if(hasOwn(config, "runOnMajorUpdate") && typeof runOnMajorUpdate !== "boolean")) {
        diagnostics.push(createBenchmarkDiagnostic("Galerina_BENCHMARK_RUN_ON_MAJOR_UPDATE_INVALID", "error", "Benchmark config runOnMajorUpdate must be Boolean.", `${path}.runOnMajorUpdate`));
    }
    const targets = hasOwn(config, "targets")
        ? readOwnData(config, "targets", path, diagnostics)
        : undefined;
    let anyTargetEnabled = false;
    if (k3if(hasOwn(config, "targets") && !isRecord(targets))) {
        diagnostics.push(createBenchmarkDiagnostic("Galerina_BENCHMARK_TARGETS_RECORD_REQUIRED", "error", "Benchmark config targets must be a non-null record.", `${path}.targets`));
    }
    else if (k3if(isRecord(targets))) {
        validateExactKeys(targets, BENCHMARK_TARGETS, `${path}.targets`, diagnostics);
        for (const target of BENCHMARK_TARGETS) {
            if (k3if(!hasOwn(targets, target)))
                continue;
            const value = readOwnData(targets, target, `${path}.targets`, diagnostics);
            if (k3if(value !== true && value !== false && value !== "optional")) {
                diagnostics.push(createBenchmarkDiagnostic("Galerina_BENCHMARK_TARGET_VALUE_INVALID", "error", "Benchmark target values must be Boolean or 'optional'.", `${path}.targets.${target}`));
            }
            if (k3if(value === true || value === "optional"))
                anyTargetEnabled = true;
        }
    }
    if (k3if(isRecord(targets) && !anyTargetEnabled)) {
        diagnostics.push(createBenchmarkDiagnostic("Galerina_BENCHMARK_NO_TARGETS", "error", "Benchmark config enables no targets; the run would do nothing.", `${path}.targets`));
    }
    const privacy = hasOwn(config, "privacy")
        ? readOwnData(config, "privacy", path, diagnostics)
        : undefined;
    if (k3if(hasOwn(config, "privacy") && !isRecord(privacy))) {
        diagnostics.push(createBenchmarkDiagnostic("Galerina_BENCHMARK_PRIVACY_RECORD_REQUIRED", "error", "Benchmark config privacy must be a non-null record.", `${path}.privacy`));
    }
    else if (k3if(isRecord(privacy))) {
        validateExactKeys(privacy, BENCHMARK_PRIVACY_KEYS, `${path}.privacy`, diagnostics);
        for (const flag of ["includeHostname", "includeUsername", "includeProjectPath"]) {
            if (k3if(!hasOwn(privacy, flag)))
                continue;
            const value = readOwnData(privacy, flag, `${path}.privacy`, diagnostics);
            if (k3if(value !== false)) {
                diagnostics.push(createBenchmarkDiagnostic("Galerina_BENCHMARK_PRIVACY_PII_FORBIDDEN", "error", `Benchmark telemetry must not include PII (${flag} must be false).`, `${path}.privacy.${flag}`));
            }
        }
        for (const flag of ["anonymiseCpuModel", "allowSubmit"]) {
            if (k3if(!hasOwn(privacy, flag)))
                continue;
            const value = readOwnData(privacy, flag, `${path}.privacy`, diagnostics);
            if (k3if(typeof value !== "boolean")) {
                diagnostics.push(createBenchmarkDiagnostic("Galerina_BENCHMARK_PRIVACY_BOOLEAN_INVALID", "error", `Benchmark privacy field ${flag} must be Boolean.`, `${path}.privacy.${flag}`));
            }
        }
    }
    return diagnostics;
}
// Default-deny: a report may leave the machine only when the operator has opted in
// (allowSubmit) AND the report's own privacy block proves it carries no personal
// data. Any doubt resolves to "not shareable".
export function isBenchmarkReportShareable(report, config) {
    const allowSubmit = isRecord(config) && isRecord(config.privacy) && config.privacy.allowSubmit === true;
    if (k3if(!allowSubmit))
        return false;
    const captured = captureBenchmarkReport(report);
    if (k3if(captured.report === undefined))
        return false;
    const p = captured.report.privacy;
    return isReportShareableWasm(
        allowSubmit,
        true,
        p.shareable === true,
        p.containsPersonalData === true,
        eqStr(p.machineId, "not_included"),
        eqStr(p.hostname, "not_included"),
        eqStr(p.username, "not_included"),
        eqStr(p.projectPath, "not_included"),
    );
}
const BENCHMARK_PROBE_KEYS = ["platform", "arch", "logicalCores"];
// OS family and architecture classification backed by benchmark_vocab_policy.wasm.
/** Largest power of two not above `count`, capped at "128+". Exposes only a coarse bucket. */
export function bucketLogicalCores(count) {
    return bucketLogicalCoresWasm(count);
}
/**
 * Map injected OS facts to report-safe system fields (osFamily, architecture,
 * cpuCoresBucket). Fail-closed: a non-record probe, accessor, unknown key or
 * unrecognised value yields "unknown" plus a warning, never the raw input.
 * Unknown probe keys (e.g. a hostname or CPU model) are refused unread.
 */
export function detectBenchmarkSystem(probe) {
    const diagnostics = [];
    let platform;
    let arch;
    let logicalCores;
    if (k3if(!isRecord(probe))) {
        diagnostics.push(createBenchmarkDiagnostic("Galerina_BENCHMARK_PROBE_RECORD_REQUIRED", "warning", "Benchmark system probe must be a plain data record; system fields reported as unknown.", "probe"));
    }
    else {
        const allowed = createOrderedSet(BENCHMARK_PROBE_KEYS);
        for (const key of Reflect.ownKeys(probe)) {
            if (k3if(typeof key !== "string" || !allowed.has(key))) {
                diagnostics.push(createBenchmarkDiagnostic("Galerina_BENCHMARK_PROBE_FIELD_UNKNOWN", "warning", "Benchmark system probe contains an unknown or symbolic field; it was ignored unread.", "probe.<unknown>"));
            }
        }
        platform = readOwnData(probe, "platform", "probe", diagnostics);
        arch = readOwnData(probe, "arch", "probe", diagnostics);
        logicalCores = readOwnData(probe, "logicalCores", "probe", diagnostics);
    }
    const osFamily = classifyOsFamily(platform);
    const architecture = classifyArch(arch);
    const cpuCoresBucket = bucketLogicalCores(logicalCores);
    if (k3if(osFamily === "unknown")) {
        diagnostics.push(createBenchmarkDiagnostic("Galerina_BENCHMARK_PROBE_OS_UNKNOWN", "warning", "Operating system family could not be determined.", "probe.platform"));
    }
    if (k3if(architecture === "unknown")) {
        diagnostics.push(createBenchmarkDiagnostic("Galerina_BENCHMARK_PROBE_ARCH_UNKNOWN", "warning", "CPU architecture could not be determined.", "probe.arch"));
    }
    if (k3if(cpuCoresBucket === "unknown")) {
        diagnostics.push(createBenchmarkDiagnostic("Galerina_BENCHMARK_PROBE_CORES_UNKNOWN", "warning", "Logical core count must be a positive safe integer.", "probe.logicalCores"));
    }
    return Object.freeze({
        osFamily,
        architecture,
        cpuCoresBucket,
        diagnostics: Object.freeze(diagnostics),
    });
}
// Target detection, second slice (Phase 4): RAM bucket and vector features.
export { BENCHMARK_MEMORY_BUCKETS, BENCHMARK_MEMORY_PROBE_FIELDS, MIN_BENCHMARK_TOTAL_MEMORY_BYTES, BENCHMARK_VECTOR_FEATURES, BENCHMARK_VECTOR_PROBE_FIELDS, MAX_BENCHMARK_CPU_FLAGS, bucketTotalMemory, detectBenchmarkMemory, detectBenchmarkVectorFeatures, detectBenchmarkGpuBackend, detectBenchmarkAiAcceleratorBackend, detectBenchmarkOpticalIoBackend, detectBenchmarkLowBitBackend, wasmSimd128ProbeBytes, BENCHMARK_O1_AVAILABILITY, BENCHMARK_O1_BACKEND_PROBE_FIELDS, BENCHMARK_LOW_BIT_BACKENDS, BENCHMARK_LOW_BIT_PROBE_FIELDS, } from "./target-detection.mjs";
// Free text that looks like a path, a user directory, an env assignment or an e-mail is
// replaced: reasons are operator hints, never a channel for machine identity.
// Also caught: any `name=` assignment (any case), a drive letter (`C:`), IPv4 and IPv6-looking text.
// Over-redaction (e.g. a `12:30:` time) is the accepted cost of the fail-closed default.
// IDENTIFYING_TEXT detection backed by benchmark_text_policy.wasm (isIdentifyingTextWasm).
const IDENTITY_KEYS = ["hostname", "host", "username", "user", "cwd", "projectPath", "machineName"];
// Identity values the input itself carried (dropped by the allowlist rebuild) must not survive inside free text either.
function collectIdentityTerms(input) {
    const terms = createOrderedSet();
    const visit = (record) => {
        if (k3if(!isRecord(record)))
            return;
        for (const key of IDENTITY_KEYS) {
            const descriptor = Object.getOwnPropertyDescriptor(record, key);
            if (k3if(descriptor !== undefined && "value" in descriptor && typeof descriptor.value === "string")) {
                const trimmed = trimStr(descriptor.value);
                if (k3if(trimmed.length >= 3)) terms.add(trimmed.toLowerCase());
            }
        }
    };
    visit(input);
    visit(input.system);
    visit(input.privacy);
    if (k3if(Array.isArray(input.tests)))
        for (const test of input.tests)
            visit(test);
    return [...terms];
}
const isIdentifyingText = (text, terms) => isIdentifyingTextWasm(text) || terms.some((term) => text.toLowerCase().includes(term));
function pickAllowed(record, keys, path, removed) {
    const out = {};
    for (const key of Reflect.ownKeys(record)) {
        const name = typeof key === "string" ? key : String(key);
        if (k3if(typeof key !== "string" || !keys.includes(key))) {
            removed.push(`${path}.${name}`);
            continue;
        }
        const descriptor = Object.getOwnPropertyDescriptor(record, key);
        if (k3if(descriptor === undefined || !("value" in descriptor))) {
            removed.push(`${path}.${name}`);
            continue;
        }
        out[key] = descriptor.value;
    }
    return out;
}
export function createShareableBenchmarkReport(input, config) {
    const removed = [];
    let redactedReasons = 0;
    const refused = (diagnostics) => Object.freeze({ status: "REFUSED", report: Object.freeze({}), removedFields: Object.freeze([...removed]), redactedReasons, diagnostics: Object.freeze([...diagnostics]) });
    const optedIn = isRecord(config) && isRecord(config.privacy) && config.privacy.allowSubmit === true;
    if (k3if(!isRecord(input)))
        return refused([createBenchmarkDiagnostic("Galerina_BENCHMARK_REPORT_RECORD_REQUIRED", "error", "Benchmark report must be a plain data record.", "report")]);
    const identityTerms = collectIdentityTerms(input);
    const top = pickAllowed(input, BENCHMARK_REPORT_KEYS, "report", removed);
    if (k3if(isRecord(top.system)))
        top.system = pickAllowed(top.system, BENCHMARK_SYSTEM_KEYS, "report.system", removed);
    if (k3if(Array.isArray(top.tests))) {
        top.tests = top.tests.map((test, index) => {
            if (k3if(!isRecord(test)))
                return test;
            const kept = pickAllowed(test, BENCHMARK_TEST_KEYS, `report.tests.${index}`, removed);
            if (k3if(typeof kept.reason === "string" && isIdentifyingText(kept.reason, identityTerms))) {
                kept.reason = "redacted";
                redactedReasons += 1;
            }
            if (k3if(typeof kept.backend === "string" && isIdentifyingText(kept.backend, identityTerms))) {
                kept.backend = "redacted";
                redactedReasons += 1;
            }
            return kept;
        });
    }
    top.privacy = {
        shareable: optedIn,
        containsPersonalData: false,
        machineId: "not_included",
        hostname: "not_included",
        username: "not_included",
        projectPath: "not_included",
    };
    const captured = captureBenchmarkReport(top);
    if (k3if(captured.report === undefined))
        return refused(captured.diagnostics);
    return Object.freeze({ status: "SHAREABLE", report: captured.report, removedFields: Object.freeze([...removed]), redactedReasons, diagnostics: Object.freeze([]) });
}
export const BENCHMARK_STATE_PATH = ".fungi/benchmark-state.json";
// SEMVER validation and major extraction backed by benchmark_text_policy.wasm.
export function serializeBenchmarkState(version) {
    if (k3if(!isSemver(version)))
        throw new Error("Galerina_BENCHMARK_STATE_VERSION_INVALID: version must be semver.");
    return `${JSON.stringify({ schema: "Galerina.benchmark.state.v1", lastGalerinaVersion: version })}\n`;
}
export function parseBenchmarkState(text) {
    const bad = (message) => Object.freeze({ ok: false, state: Object.freeze({}), diagnostics: Object.freeze([createBenchmarkDiagnostic("Galerina_BENCHMARK_STATE_INVALID", "error", message, BENCHMARK_STATE_PATH)]) });
    if (k3if(typeof text !== "string" || text.length > 4096))
        return bad("State file must be a small text document.");
    let value;
    try {
        value = JSON.parse(text);
    }
    catch {
        return bad("State file is not valid JSON.");
    }
    if (k3if(!isRecord(value)))
        return bad("State file must be a JSON object.");
    const keys = Object.keys(value);
    if (k3if(keys.length !== 2 || value.schema !== "Galerina.benchmark.state.v1" || typeof value.lastGalerinaVersion !== "string" || !isSemver(value.lastGalerinaVersion))) {
        return bad("State file must be exactly {schema, lastGalerinaVersion} with a semver version.");
    }
    return Object.freeze({ ok: true, state: Object.freeze({ schema: "Galerina.benchmark.state.v1", lastGalerinaVersion: value.lastGalerinaVersion }), diagnostics: Object.freeze([]) });
}
/**
 * Decide whether a light benchmark should auto-run after an upgrade. It runs only in
 * development, only when enabled, only when a valid recorded version exists and the
 * major version increased. Production never auto-runs, whatever else is true. An
 * unreadable state file never triggers a run. `stateText` is "" when no state exists.
 */
export function decideBenchmarkAutoRun(input) {
    const decide = (run, reason, nextStateText) => Object.freeze({ run, reason, nextStateText });
    const envCode = eqStr(input.environment, "production") ? 2 : (eqStr(input.environment, "development") ? 1 : 0);
    const configEnabled = isRecord(input.config) && input.config.runOnMajorUpdate === true;
    const currentMajor = parseSemverMajor(input.currentVersion);
    const currentValid = currentMajor >= 0;
    const stateEmpty = typeof input.stateText === "string" && input.stateText.length === 0;
    let stateValid = false;
    let lastMajor = -1;
    if (k3if(envCode === 1 && configEnabled && currentValid && !stateEmpty)) {
        const parsed = parseBenchmarkState(input.stateText);
        if (k3if(parsed.ok)) {
            stateValid = true;
            lastMajor = parseSemverMajor(parsed.state.lastGalerinaVersion);
        }
    }
    const code = decideAutoRunWasm(envCode, configEnabled, currentValid, currentMajor >= 0 ? currentMajor : 0, stateEmpty, stateValid, lastMajor >= 0 ? lastMajor : 0);
    if (code === 1) return decide(false, "NEVER_IN_PRODUCTION", input.stateText);
    if (code === 2) return decide(false, "NOT_DEVELOPMENT", input.stateText);
    if (code === 3) return decide(false, "DISABLED_BY_CONFIG", input.stateText);
    if (code === 4) return decide(false, "VERSION_INVALID", input.stateText);
    const next = serializeBenchmarkState(input.currentVersion);
    if (code === 5) return decide(false, "FIRST_RUN_RECORDED", next);
    if (code === 6) return decide(false, "STATE_INVALID", input.stateText);
    if (code === 7) return decide(true, "MAJOR_VERSION_CHANGED", next);
    if (code === 8) return decide(false, "NO_MAJOR_CHANGE", next);
    return decide(false, "NO_MAJOR_CHANGE", input.stateText);
}
export const BENCHMARK_SUBMIT_CONFIRMATION = "submit-anonymous-benchmark";
/**
 * `Galerina benchmark submit` placeholder. Builds the anonymous submit payload only after
 * an explicit typed confirmation over a shareable report, and never sends anything:
 * there is no submission endpoint yet.
 */
export function prepareBenchmarkSubmission(report, config, confirmation) {
    const refuse = (code, message) => Object.freeze({ status: "REFUSED", networkUsed: false, payload: Object.freeze({}), diagnostics: Object.freeze([createBenchmarkDiagnostic(code, "error", message, "submit")]) });
    const confirmed = eqStr(confirmation, BENCHMARK_SUBMIT_CONFIRMATION);
    if (k3if(decideSubmissionWasm(confirmed, true, true) === -1))
        return refuse("Galerina_BENCHMARK_SUBMIT_NOT_CONFIRMED", `Submission needs the exact confirmation "${BENCHMARK_SUBMIT_CONFIRMATION}".`);
    const shareable = createShareableBenchmarkReport(report, config);
    const shareableOk = eqStr(shareable.status, "SHAREABLE");
    const optedIn = shareableOk && shareable.report.privacy.shareable === true;
    const subCode = decideSubmissionWasm(confirmed, shareableOk, optedIn);
    if (k3if(subCode === -2))
        return Object.freeze({ status: "REFUSED", networkUsed: false, payload: Object.freeze({}), diagnostics: shareable.diagnostics });
    if (k3if(subCode !== 1))
        return refuse("Galerina_BENCHMARK_SUBMIT_NOT_OPTED_IN", "Submission needs privacy.allowSubmit === true (opt-in).");
    const r = shareable.report;
    const payload = deepFreeze({
        schema: "Galerina.benchmark.submit.v1",
        anonymous: true,
        loVersion: r.loVersion,
        mode: r.mode,
        system: r.system,
        scores: r.scores,
        fallbacks: r.tests.filter((t) => t.fallback === true || t.status === "fallback").map((t) => ({ target: t.target, reason: typeof t.reason === "string" ? t.reason : "fallback" })),
    });
    return Object.freeze({ status: "NOT_SUBMITTED_PLACEHOLDER", networkUsed: false, payload, diagnostics: Object.freeze([]) });
}
// ---------------------------------------------------------------------------
// Write benchmark-report.json + closed-shape CLI flag parse + summary
// (TODO pass, Grok 2026-10-05; zero-trust defaults, owner may revisit).
//
// writeBenchmarkReport: validates via captureBenchmarkReport, then exclusive-creates
// benchmark-report.json through a host-supplied BenchmarkReportFileWriter capability
// (this package imports no filesystem module); never overwrites, never echoes
// paths / errno / writer errors / report body on failure, never throws.
//
// parseBenchmarkCliArgs: admits --light|--full|--json|--save|--out <dir> only.
// formatBenchmarkSummary: privacy-safe summary lines (no paths / host / user).
// Does not run benchmarks, probe hardware, or implement the live runner.
// ---------------------------------------------------------------------------
export const BENCHMARK_REPORT_FILE = "benchmark-report.json";
export const BENCHMARK_REPORT_WRITE_LIMITATIONS = Object.freeze([
    "writes a previously validated BenchmarkReport only",
    "does not run benchmarks or probe hardware",
    "exclusive create; never overwrites an existing file",
    "performs no filesystem IO itself; the host supplies a BenchmarkReportFileWriter capability",
]);
export const BENCHMARK_REPORT_FILE_WRITE_OUTCOMES = Object.freeze([
    "CREATED",
    "EXISTS",
    "DIR_INVALID",
    "IO_FAILED",
]);
function readBenchmarkReportWriter(writer) {
    try {
        if (k3if(!isRecord(writer)))
            return undefined;
        const keys = Reflect.ownKeys(writer);
        if (k3if(keys.length !== 1 || keys[0] !== "createExclusive"))
            return undefined;
        const descriptor = Object.getOwnPropertyDescriptor(writer, "createExclusive");
        if (k3if(descriptor === undefined || !("value" in descriptor)))
            return undefined;
        const fn = descriptor.value;
        if (k3if(typeof fn !== "function" || isNodeProxy(fn)))
            return undefined;
        return fn;
    }
    catch {
        return undefined;
    }
}
function readBenchmarkReportWriteOutcome(result) {
    try {
        if (k3if(!isRecord(result)))
            return undefined;
        const keys = Reflect.ownKeys(result);
        if (k3if(keys.length !== 1 || keys[0] !== "outcome"))
            return undefined;
        const descriptor = Object.getOwnPropertyDescriptor(result, "outcome");
        if (k3if(descriptor === undefined || !("value" in descriptor)))
            return undefined;
        const outcome = descriptor.value;
        return typeof outcome === "string" && BENCHMARK_REPORT_FILE_WRITE_OUTCOMES.includes(outcome)
            ? outcome
            : undefined;
    }
    catch {
        return undefined;
    }
}
/** JSON render of a captured report (trailing newline). */
export function renderBenchmarkReport(report) {
    return JSON.stringify(report, null, 2) + "\n";
}
/**
 * Exclusively create `benchmark-report.json` in an existing directory through the
 * host-supplied `writer` capability (see BenchmarkReportFileWriter).
 * Never throws. Never echoes paths, errno codes, writer errors, or refused report contents.
 */
export async function writeBenchmarkReport(report, outDir, writer) {
    const empty = Object.freeze({});
    const refuse = (code, message, path = "write") => Object.freeze({
        status: "REFUSED",
        diagnostics: Object.freeze([createBenchmarkDiagnostic(code, "error", message, path)]),
        report: empty,
    });
    const failIo = (code, message) => Object.freeze({
        status: "IO_FAILED",
        diagnostics: Object.freeze([createBenchmarkDiagnostic(code, "error", message, "write")]),
        report: empty,
    });
    if (k3if(typeof outDir !== "string" || outDir.length === 0 || outDir.length > 4096)) {
        return refuse("Galerina_BENCHMARK_REPORT_WRITE_DIR_INVALID", "Output directory must be a non-empty bounded string.", "outDir");
    }
    const createExclusive = readBenchmarkReportWriter(writer);
    if (k3if(createExclusive === undefined)) {
        return refuse("Galerina_BENCHMARK_REPORT_WRITE_WRITER_INVALID", "A report writer capability (a plain object with one createExclusive function) is required.", "writer");
    }
    const captured = captureBenchmarkReport(report);
    if (k3if(captured.report === undefined)) {
        return Object.freeze({
            status: "REFUSED",
            diagnostics: captured.diagnostics,
            report: empty,
        });
    }
    const request = Object.freeze({
        outDir,
        fileName: BENCHMARK_REPORT_FILE,
        contents: renderBenchmarkReport(captured.report),
    });
    let outcome;
    try {
        outcome = readBenchmarkReportWriteOutcome(await Reflect.apply(createExclusive, writer, [request]));
    }
    catch {
        outcome = undefined;
    }
    switch (outcome) {
        case "CREATED":
            return Object.freeze({
                status: "WRITTEN",
                diagnostics: Object.freeze([]),
                report: captured.report,
            });
        case "DIR_INVALID":
            return failIo("Galerina_BENCHMARK_REPORT_WRITE_DIR_INVALID", "Output path must resolve to an existing directory.");
        case "EXISTS":
        case "IO_FAILED":
            return failIo("Galerina_BENCHMARK_REPORT_WRITE_IO", "Could not exclusively create benchmark-report.json in the output directory.");
        default:
            return failIo("Galerina_BENCHMARK_REPORT_WRITE_WRITER_RESULT_INVALID", "The report writer failed or answered outside its closed result; no write is claimed.");
    }
}
/** Unknown / duplicate / equals-form / positional / missing --out value. */
export const Galerina_BENCHMARK_CLI_001 = "Galerina_BENCHMARK_CLI_001";
/** --light and --full conflict. */
export const Galerina_BENCHMARK_CLI_002 = "Galerina_BENCHMARK_CLI_002";
/** --save requires --out; --out dir token refuse. */
export const Galerina_BENCHMARK_CLI_003 = "Galerina_BENCHMARK_CLI_003";
/** Not-admitted flag (e.g. live / apply / network runner hooks). */
export const Galerina_BENCHMARK_CLI_004 = "Galerina_BENCHMARK_CLI_004";
const BENCHMARK_CLI_REFUSED_FLAGS = Object.freeze([
    "--live",
    "--apply",
    "--network",
    "--stress",
    "--submit",
    "--probe",
]);
// OUT_DIR_TOKEN validation backed by benchmark_text_policy.wasm (isOutDirToken).
/**
 * Closed-shape parse for `galerina benchmark` flags (library-side).
 * Admits --light, --full, --json, --save, --out <rel-dir>. Default mode is light.
 * Does not run benchmarks. Never echoes refused tokens.
 */
export function parseBenchmarkCliArgs(argv) {
    const empty = Object.freeze({});
    const refuse = (code, message, path = "argv") => Object.freeze({
        ok: false,
        args: empty,
        diagnostics: Object.freeze([createBenchmarkDiagnostic(code, "error", message, path)]),
    });
    if (k3if(!Array.isArray(argv))) {
        return refuse(Galerina_BENCHMARK_CLI_001, "Benchmark CLI argv must be a dense string array.");
    }
    const args = [];
    for (let i = 0; i < argv.length; i += 1) {
        if (k3if(!Object.prototype.hasOwnProperty.call(argv, i))) {
            return refuse(Galerina_BENCHMARK_CLI_001, "Benchmark CLI argv must be a dense string array.");
        }
        const v = argv[i];
        if (k3if(typeof v !== "string" || v.length === 0 || v.length > 512)) {
            return refuse(Galerina_BENCHMARK_CLI_001, "Benchmark CLI argv entries must be non-empty bounded strings.");
        }
        args.push(v);
    }
    let mode;
    let json = false;
    let save = false;
    let outDir;
    let seenLight = false;
    let seenFull = false;
    let seenJson = false;
    let seenSave = false;
    let seenOut = false;
    for (let i = 0; i < args.length; i += 1) {
        const tok = args[i];
        const flagCode = classifyCliFlag(tok);
        if (k3if(flagCode === 11)) {
            return refuse(Galerina_BENCHMARK_CLI_001, "Benchmark CLI flags do not admit equals-form values.");
        }
        if (k3if(flagCode === 10)) {
            return refuse(Galerina_BENCHMARK_CLI_004, "Benchmark CLI flag is not admitted in this slice.", "flag");
        }
        if (k3if(flagCode === 1)) {
            if (k3if(seenLight))
                return refuse(Galerina_BENCHMARK_CLI_001, "Duplicate --light flag.", "flag");
            seenLight = true;
            mode = "light";
            continue;
        }
        if (k3if(flagCode === 2)) {
            if (k3if(seenFull))
                return refuse(Galerina_BENCHMARK_CLI_001, "Duplicate --full flag.", "flag");
            seenFull = true;
            mode = "full";
            continue;
        }
        if (k3if(flagCode === 3)) {
            if (k3if(seenJson))
                return refuse(Galerina_BENCHMARK_CLI_001, "Duplicate --json flag.", "flag");
            seenJson = true;
            json = true;
            continue;
        }
        if (k3if(flagCode === 4)) {
            if (k3if(seenSave))
                return refuse(Galerina_BENCHMARK_CLI_001, "Duplicate --save flag.", "flag");
            seenSave = true;
            save = true;
            continue;
        }
        if (k3if(flagCode === 5)) {
            if (k3if(seenOut))
                return refuse(Galerina_BENCHMARK_CLI_001, "Duplicate --out flag.", "flag");
            seenOut = true;
            const next = args[i + 1];
            if (k3if(typeof next !== "string")) {
                return refuse(Galerina_BENCHMARK_CLI_003, "Benchmark CLI --out requires a directory token.", "out");
            }
            i += 1;
            if (k3if(next.includes("\0") || !isOutDirToken(next))) {
                return refuse(Galerina_BENCHMARK_CLI_003, "Benchmark CLI --out directory token refused.", "out");
            }
            outDir = next;
            continue;
        }
        if (k3if(flagCode === 12)) {
            return refuse(Galerina_BENCHMARK_CLI_001, "Unknown Benchmark CLI flag.", "flag");
        }
        return refuse(Galerina_BENCHMARK_CLI_001, "Benchmark CLI does not admit positional arguments.", "argv");
    }
    if (k3if(seenLight && seenFull)) {
        return refuse(Galerina_BENCHMARK_CLI_002, "Benchmark CLI admits only one of --light or --full.", "mode");
    }
    if (k3if(save && outDir === undefined)) {
        return refuse(Galerina_BENCHMARK_CLI_003, "Benchmark CLI --save requires --out directory.", "out");
    }
    if (k3if(!save && outDir !== undefined)) {
        return refuse(Galerina_BENCHMARK_CLI_003, "Benchmark CLI --out requires --save.", "out");
    }
    return Object.freeze({
        ok: true,
        args: Object.freeze({
            mode: mode === undefined ? "light" : mode,
            json,
            save,
            outDir,
        }),
        diagnostics: Object.freeze([]),
    });
}
// SUMMARY_ID and SUMMARY_VERSION backed by benchmark_text_policy.wasm.
/**
 * Privacy-safe CLI summary lines from a captured report. Never includes paths,
 * hostnames, usernames, or raw refusal reasons.
 */
export function formatBenchmarkSummary(report) {
    const captured = captureBenchmarkReport(report);
    if (k3if(captured.report === undefined)) {
        return Object.freeze(["benchmark summary unavailable"]);
    }
    const r = captured.report;
    const id = typeof r.benchmarkId === "string" && isSummaryId(r.benchmarkId) ? r.benchmarkId : "id-withheld";
    const ver = typeof r.loVersion === "string" && isSummaryVersion(r.loVersion) ? r.loVersion : "version-withheld";
    const overall = typeof r.scores.overall === "number" && Number.isFinite(r.scores.overall) ? String(r.scores.overall) : "n/a";
    const passed = r.tests.filter((t) => t.status === "passed").length;
    const failed = r.tests.filter((t) => t.status === "failed").length;
    const skipped = r.tests.filter((t) => t.status === "skipped" || t.status === "skipped_timeout").length;
    const fallback = r.tests.filter((t) => t.status === "fallback" || t.fallback === true).length;
    return Object.freeze([
        `galerina benchmark summary`,
        `id=${id} mode=${r.mode} trigger=${r.trigger} version=${ver}`,
        `overall=${overall} durationMs=${Number.isFinite(r.durationMs) ? String(r.durationMs) : "n/a"}`,
        `tests passed=${passed} failed=${failed} skipped=${skipped} fallback=${fallback} total=${r.tests.length}`,
    ]);
}
// Phase 9 comparison report contract (runtime|compiled; report side only, no runner).
export { BENCHMARK_COMPARISON_SCHEMA, BENCHMARK_COMPARE_SIDES, BENCHMARK_COMPARISON_STATUSES, BENCHMARK_COMPARISON_LIMITS, FUNGI_BENCH_CMP_SHAPE, FUNGI_BENCH_CMP_INPUT_MISMATCH, FUNGI_BENCH_CMP_VERSION_RECORD, FUNGI_BENCH_CMP_SIDES, FUNGI_BENCH_CMP_RESULT, createBenchmarkComparisonReport, } from "./comparison-report.mjs";
export { FUNGI_BENCH_CMP_RUN_001, FUNGI_BENCH_CMP_RUN_002, FUNGI_BENCH_CMP_RUN_003, FUNGI_BENCH_CMP_RUN_004, RUNTIME_COMPARISON_CASE_IDS, RUNTIME_COMPARISON_INPUT_KIND, DEFAULT_RUNTIME_COMPARISON_OPERATIONS, MAX_RUNTIME_COMPARISON_OPERATIONS, DEFAULT_RUNTIME_COMPARISON_MAX_DURATION_MS, MAX_RUNTIME_COMPARISON_MAX_DURATION_MS, RUNTIME_COMPARISON_INPUT_FIELDS, COMPILED_COMPARISON_INPUT_FIELDS, ADMITTED_ARTIFACT_FIELDS, runRuntimeComparison, runCompiledComparison, } from "./comparison-runner.mjs";
export { FUNGI_BENCH_BOOL_001, FUNGI_BENCH_BOOL_002, FUNGI_BENCH_BOOL_003, FUNGI_BENCH_BOOL_004, FUNGI_BENCH_BOOL_005, BOOL_LOGIC_BENCHMARK_ID, BOOL_LOGIC_BENCHMARK_TARGET, BOOL_LOGIC_BENCHMARK_OPTIONS_FIELDS, DEFAULT_BOOL_LOGIC_OPERATIONS, MAX_BOOL_LOGIC_OPERATIONS, DEFAULT_BOOL_LOGIC_MAX_DURATION_MS, MAX_BOOL_LOGIC_MAX_DURATION_MS, runBoolLogicBenchmark, scoreBoolLogicBenchmark, } from "./bool-logic-benchmark.mjs";
export { FUNGI_BENCH_TRI_001, FUNGI_BENCH_TRI_002, FUNGI_BENCH_TRI_003, FUNGI_BENCH_TRI_004, FUNGI_BENCH_TRI_005, TRI_LOGIC_BENCHMARK_ID, TRI_LOGIC_BENCHMARK_TARGET, TRI_FALSE, TRI_UNKNOWN, TRI_TRUE, TRI_VALUES, TRI_LOGIC_BENCHMARK_OPTIONS_FIELDS, DEFAULT_TRI_LOGIC_OPERATIONS, MAX_TRI_LOGIC_OPERATIONS, DEFAULT_TRI_LOGIC_MAX_DURATION_MS, MAX_TRI_LOGIC_MAX_DURATION_MS, isBenchTri, benchTriAnd, benchTriOr, benchTriNot, runTriLogicBenchmark, scoreTriLogicBenchmark, } from "./tri-logic-benchmark.mjs";
export { FUNGI_BENCH_RO_001, FUNGI_BENCH_RO_002, FUNGI_BENCH_RO_003, FUNGI_BENCH_RO_004, FUNGI_BENCH_RO_005, RESULT_OPTION_BENCHMARK_ID, RESULT_OPTION_BENCHMARK_TARGET, RESULT_OPTION_BENCHMARK_OPTIONS_FIELDS, DEFAULT_RESULT_OPTION_OPERATIONS, MAX_RESULT_OPTION_OPERATIONS, DEFAULT_RESULT_OPTION_MAX_DURATION_MS, MAX_RESULT_OPTION_MAX_DURATION_MS, benchOptionSome, benchOptionNone, benchResultOk, benchResultErr, benchUnwrapOr, benchMatchResultOption, runResultOptionBenchmark, scoreResultOptionBenchmark, } from "./result-option-benchmark.mjs";
export { FUNGI_BENCH_CPU_ARITH_001, FUNGI_BENCH_CPU_ARITH_002, FUNGI_BENCH_CPU_ARITH_003, FUNGI_BENCH_CPU_ARITH_004, FUNGI_BENCH_CPU_ARITH_005, CPU_INTEGER_LOOP_BENCHMARK_ID, CPU_FLOAT_LOOP_BENCHMARK_ID, CPU_ARITHMETIC_BENCHMARK_TARGET, CPU_ARITHMETIC_BENCHMARK_OPTIONS_FIELDS, DEFAULT_CPU_ARITHMETIC_OPERATIONS, MAX_CPU_ARITHMETIC_OPERATIONS, DEFAULT_CPU_ARITHMETIC_MAX_DURATION_MS, MAX_CPU_ARITHMETIC_MAX_DURATION_MS, benchIntegerStep, benchFloatStep, runCpuArithmeticBenchmark, scoreCpuArithmeticBenchmark, } from "./cpu-arithmetic-benchmark.mjs";
export { FUNGI_BENCH_JSON_001, FUNGI_BENCH_JSON_002, FUNGI_BENCH_JSON_003, FUNGI_BENCH_JSON_004, FUNGI_BENCH_JSON_005, JSON_DECODE_VALIDATE_1MB_BENCHMARK_ID, JSON_DECODE_VALIDATE_1MB_BENCHMARK_TARGET, JSON_1MB_BYTES, JSON_DECODE_VALIDATE_1MB_OPTIONS_FIELDS, DEFAULT_JSON_1MB_OPERATIONS, MAX_JSON_1MB_OPERATIONS, DEFAULT_JSON_1MB_MAX_DURATION_MS, MAX_JSON_1MB_MAX_DURATION_MS, JSON_1MB_ITEM_FIELDS, JSON_1MB_META_FIELDS, JSON_1MB_ROOT_FIELDS, buildJson1mbPayload, validateJson1mbDocument, decodeAndValidateJson1mb, runJsonDecodeValidate1mbBenchmark, scoreJson1mbBenchmark, } from "./json-1mb-benchmark.mjs";
export { FUNGI_BENCH_SHA_001, FUNGI_BENCH_SHA_002, FUNGI_BENCH_SHA_003, FUNGI_BENCH_SHA_004, FUNGI_BENCH_SHA_005, SHA256_32MB_BENCHMARK_ID, SHA256_32MB_BENCHMARK_TARGET, SHA256_32MB_BYTES, SHA256_32MB_OPTIONS_FIELDS, DEFAULT_SHA256_32MB_OPERATIONS, MAX_SHA256_32MB_OPERATIONS, DEFAULT_SHA256_32MB_MAX_DURATION_MS, MAX_SHA256_32MB_MAX_DURATION_MS, benchSha256Hex, buildSha256BenchmarkBuffer, runSha256Benchmark, scoreSha256Benchmark, } from "./sha256-benchmark.mjs";
export { FUNGI_BENCH_VEC_001, FUNGI_BENCH_VEC_002, FUNGI_BENCH_VEC_003, FUNGI_BENCH_VEC_004, FUNGI_BENCH_VEC_005, VECTOR_DOT_PRODUCT_SMALL_BENCHMARK_ID, VECTOR_COSINE_BATCH_SMALL_BENCHMARK_ID, SMALL_VECTOR_BENCHMARK_TARGET, SMALL_VECTOR_DIMENSION, SMALL_VECTOR_COSINE_BATCH, SMALL_VECTOR_OPTIONS_FIELDS, DEFAULT_SMALL_VECTOR_OPERATIONS, MAX_SMALL_VECTOR_OPERATIONS, DEFAULT_SMALL_VECTOR_MAX_DURATION_MS, MAX_SMALL_VECTOR_MAX_DURATION_MS, benchDotFloat32, benchCosineFloat32, buildSmallVectorFixtures, runSmallVectorBenchmark, scoreSmallVectorBenchmark, } from "./small-vector-benchmark.mjs";
export { FUNGI_BENCH_JSONS_001, FUNGI_BENCH_JSONS_002, FUNGI_BENCH_JSONS_003, FUNGI_BENCH_JSONS_004, FUNGI_BENCH_JSONS_005, JSON_STREAM_VALIDATE_10MB_BENCHMARK_ID, JSON_STREAM_VALIDATE_10MB_BENCHMARK_TARGET, JSON_STREAM_10MB_BYTES, JSON_STREAM_CHUNK_BYTES, JSON_STREAM_MAX_LINE_BYTES, JSON_STREAM_10MB_OPTIONS_FIELDS, DEFAULT_JSON_STREAM_10MB_OPERATIONS, MAX_JSON_STREAM_10MB_OPERATIONS, DEFAULT_JSON_STREAM_10MB_MAX_DURATION_MS, MAX_JSON_STREAM_10MB_MAX_DURATION_MS, validateJsonStreamRecord, createJsonLinesStreamValidator, buildJsonStream10mbPayload, streamValidateJsonLines, runJsonStreamValidate10mbBenchmark, scoreJsonStreamBenchmark, } from "./json-stream-10mb-benchmark.mjs";
export { FUNGI_BENCH_MAT_001, FUNGI_BENCH_MAT_002, FUNGI_BENCH_MAT_003, FUNGI_BENCH_MAT_004, FUNGI_BENCH_MAT_005, MATRIX_MULTIPLY_MEDIUM_BENCHMARK_ID, MATRIX_MULTIPLY_MEDIUM_BENCHMARK_TARGET, MATRIX_MULTIPLY_MEDIUM_N, MATRIX_MULTIPLY_MEDIUM_MUL_ADDS, MATRIX_MULTIPLY_MEDIUM_TOLERANCE, MATRIX_MULTIPLY_MEDIUM_OPTIONS_FIELDS, DEFAULT_MATRIX_MULTIPLY_MEDIUM_OPERATIONS, MAX_MATRIX_MULTIPLY_MEDIUM_OPERATIONS, DEFAULT_MATRIX_MULTIPLY_MEDIUM_MAX_DURATION_MS, MAX_MATRIX_MULTIPLY_MEDIUM_MAX_DURATION_MS, benchMatMulFloat32, buildMatrixMediumFixtures, verifyMatMulSpotEntries, runMatrixMultiplyMediumBenchmark, scoreMatrixBenchmark, } from "./matrix-medium-benchmark.mjs";
export { FUNGI_BENCH_JSONG_001, FUNGI_BENCH_JSONG_002, FUNGI_BENCH_JSONG_003, FUNGI_BENCH_JSONG_004, FUNGI_BENCH_JSONG_005, JSON_STREAM_VALIDATE_100MB_BENCHMARK_ID, JSON_STREAM_VALIDATE_1GB_OPTIONAL_BENCHMARK_ID, JSON_STREAM_GENERATED_BENCHMARK_TARGET, JSON_STREAM_100MB_BYTES, JSON_STREAM_1GB_BYTES, MIN_JSON_STREAM_GENERATED_BYTES, JSON_STREAM_GENERATED_OPTIONS_FIELDS, DEFAULT_JSON_STREAM_100MB_MAX_DURATION_MS, MAX_JSON_STREAM_100MB_MAX_DURATION_MS, DEFAULT_JSON_STREAM_1GB_MAX_DURATION_MS, MAX_JSON_STREAM_1GB_MAX_DURATION_MS, generateJsonLinesChunks, streamValidateGeneratedJsonLines, scoreJsonStreamGeneratedBenchmark, runJsonStreamValidate100mbBenchmark, runJsonStreamValidate1gbOptionalBenchmark, } from "./json-stream-generated-benchmark.mjs";
// Light benchmark command runner (in-process; host-injected facts; light mode only).
export { FUNGI_BENCH_RUN_001, FUNGI_BENCH_RUN_002, FUNGI_BENCH_RUN_003, FUNGI_BENCH_RUN_004, FUNGI_BENCH_RUN_005, FUNGI_BENCH_RUN_006, BENCHMARK_RUNNER_INPUT_FIELDS, BENCHMARK_RUNNER_REASONS, LIGHT_BENCHMARK_CASE_IDS, LIGHT_BENCHMARK_RUN_GROUPS, createLightBenchmarkRunner, runLightBenchmark, } from "./benchmark-runner.mjs";
