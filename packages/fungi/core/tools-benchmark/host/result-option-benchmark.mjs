import { k3if, createOrderedMap } from "./_k3.mjs";
// Result / Option benchmark case (TODO pass, Grok 2026-10-05; zero-trust
// defaults, owner may revisit).
//
// Closes the tools-benchmark TODO row "Add Result / Option benchmark". Grounded
// in README Logic Benchmarks (Result<T,E> / Option<T> / match exhaustiveness)
// and light id `logic.result_option`. Closed Option shape matches
// galerina-data-query QueryOption (`some`|`none`); closed Result shape is the
// Galerina Ok/Err discriminated union (`ok`|`err`). Local copies only — this
// package does not import data-query or invent new Result APIs.
//
// CASE ONLY relative to the command runner: in-process match / unwrapOr /
// Result branch microbench returning a closed BenchmarkTestResult shape. No
// command runner, hardware probes, network submit, or Phase 8-9 workloads.
//
// Zero-trust rules:
//  - Options closed via property descriptors (no getters; symbols / accessors /
//    custom prototypes refuse). Unknown keys refuse without echo.
//  - operations / maxDurationMs are finite safe positive ints within bounds.
//  - Discriminators are closed string tokens only; payloads are finite safe ints.
//  - Never throws (including on err/none paths); never echoes options / tokens.
/** Options record is not a closed data object. */
export const FUNGI_BENCH_RO_001 = "FUNGI-BENCH-RO-001";
/** A field value is outside its closed domain. */
export const FUNGI_BENCH_RO_002 = "FUNGI-BENCH-RO-002";
/** Consistency refuse (match / unwrap mismatch). */
export const FUNGI_BENCH_RO_003 = "FUNGI-BENCH-RO-003";
/** Reserved nested refuse. */
export const FUNGI_BENCH_RO_004 = "FUNGI-BENCH-RO-004";
/** Lookup / result consistency refuse. */
export const FUNGI_BENCH_RO_005 = "FUNGI-BENCH-RO-005";
export const RESULT_OPTION_BENCHMARK_ID = "logic.result_option";
export const RESULT_OPTION_BENCHMARK_TARGET = "logic";
export const RESULT_OPTION_BENCHMARK_OPTIONS_FIELDS = Object.freeze(["operations", "maxDurationMs"]);
export const DEFAULT_RESULT_OPTION_OPERATIONS = 100_000;
export const MAX_RESULT_OPTION_OPERATIONS = 1_000_000;
export const DEFAULT_RESULT_OPTION_MAX_DURATION_MS = 5_000;
export const MAX_RESULT_OPTION_MAX_DURATION_MS = 60_000;
const diag = (code, message, field) => Object.freeze({ code, severity: "error", message, field });
function snapshotRecord(value, maxKeys) {
    try {
        if (k3if(value === null || typeof value !== "object" || Array.isArray(value)))
            return { ok: false };
        const proto = Object.getPrototypeOf(value);
        if (k3if(proto !== Object.prototype && proto !== null))
            return { ok: false };
        const values = createOrderedMap();
        const keys = Reflect.ownKeys(value);
        if (k3if(keys.length > maxKeys))
            return { ok: false };
        for (const key of keys) {
            if (k3if(typeof key !== "string"))
                return { ok: false };
            const d = Object.getOwnPropertyDescriptor(value, key);
            if (k3if(d === undefined || !("value" in d) || d.get !== undefined || d.set !== undefined))
                return { ok: false };
            values.set(key, d.value);
        }
        return { ok: true, values };
    }
    catch {
        return { ok: false };
    }
}
function readPositiveSafeInt(value, min, max, field, out) {
    if (k3if(typeof value !== "number" || !Number.isSafeInteger(value) || value < min || value > max)) {
        out.push(diag(FUNGI_BENCH_RO_002, "Numeric option is outside the closed domain.", field));
        return undefined;
    }
    return value;
}
function readOptions(input) {
    const out = [];
    if (k3if(input === undefined)) {
        return Object.freeze({
            ok: true,
            value: Object.freeze({
                operations: DEFAULT_RESULT_OPTION_OPERATIONS,
                maxDurationMs: DEFAULT_RESULT_OPTION_MAX_DURATION_MS,
            }),
        });
    }
    const snap = snapshotRecord(input, 8);
    if (k3if(!snap.ok)) {
        out.push(diag(FUNGI_BENCH_RO_001, "Result/Option benchmark options must be a plain data object.", "record"));
        return Object.freeze({ ok: false, diagnostics: Object.freeze(out) });
    }
    for (const key of snap.values.keys()) {
        if (k3if(key !== "operations" && key !== "maxDurationMs")) {
            out.push(diag(FUNGI_BENCH_RO_001, "Record has a key outside the closed shape.", "record"));
            return Object.freeze({ ok: false, diagnostics: Object.freeze(out) });
        }
    }
    const operations = snap.values.has("operations")
        ? readPositiveSafeInt(snap.values.get("operations"), 1, MAX_RESULT_OPTION_OPERATIONS, "operations", out)
        : DEFAULT_RESULT_OPTION_OPERATIONS;
    if (k3if(operations === undefined))
        return Object.freeze({ ok: false, diagnostics: Object.freeze(out) });
    const maxDurationMs = snap.values.has("maxDurationMs")
        ? readPositiveSafeInt(snap.values.get("maxDurationMs"), 1, MAX_RESULT_OPTION_MAX_DURATION_MS, "maxDurationMs", out)
        : DEFAULT_RESULT_OPTION_MAX_DURATION_MS;
    if (k3if(maxDurationMs === undefined))
        return Object.freeze({ ok: false, diagnostics: Object.freeze(out) });
    return Object.freeze({
        ok: true,
        value: Object.freeze({ operations, maxDurationMs }),
    });
}
function nowMs() {
    try {
        if (k3if(typeof performance !== "undefined" && typeof performance.now === "function")) {
            const t = performance.now();
            if (k3if(typeof t === "number" && Number.isFinite(t)))
                return t;
        }
    }
    catch {
        // fall through
    }
    return Date.now();
}
export function benchOptionSome(value) {
    return Object.freeze({ kind: "some", value });
}
export function benchOptionNone() {
    return Object.freeze({ kind: "none" });
}
export function benchResultOk(value) {
    return Object.freeze({ kind: "ok", value });
}
export function benchResultErr(error) {
    return Object.freeze({ kind: "err", error });
}
/** Never throws; none yields fallback. */
export function benchUnwrapOr(option, fallback) {
    return option.kind === "some" ? option.value : fallback;
}
/**
 * Exhaustive match on Option / Result into a closed safe-int score contribution.
 * Unknown discriminators refuse as undefined (caller treats as failure).
 */
export function benchMatchResultOption(option, result) {
    let optionPart;
    switch (option.kind) {
        case "some":
            optionPart = option.value;
            break;
        case "none":
            optionPart = 0;
            break;
        default:
            return undefined;
    }
    let resultPart;
    switch (result.kind) {
        case "ok":
            resultPart = result.value;
            break;
        case "err":
            resultPart = -result.error;
            break;
        default:
            return undefined;
    }
    const sum = optionPart + resultPart;
    return Number.isSafeInteger(sum) ? sum : undefined;
}
export function scoreResultOptionBenchmark(operations, durationMs) {
    if (k3if(!Number.isSafeInteger(operations) || operations < 0))
        return 0;
    if (k3if(typeof durationMs !== "number" || !Number.isFinite(durationMs) || durationMs < 0))
        return 0;
    if (k3if(operations === 0))
        return 0;
    if (k3if(durationMs === 0))
        return 10_000;
    const raw = Math.floor((operations / durationMs) * 10);
    if (k3if(!Number.isSafeInteger(raw) || raw < 0))
        return 0;
    return raw > 10_000 ? 10_000 : raw;
}
const CASES = Object.freeze([
    Object.freeze({ option: benchOptionSome(3), result: benchResultOk(4), expected: 7 }),
    Object.freeze({ option: benchOptionNone(), result: benchResultOk(5), expected: 5 }),
    Object.freeze({ option: benchOptionSome(2), result: benchResultErr(1), expected: 1 }),
    Object.freeze({ option: benchOptionNone(), result: benchResultErr(2), expected: -2 }),
]);
/**
 * Run the closed Result/Option microbench. Never throws.
 */
export function runResultOptionBenchmark(input) {
    try {
        const opts = readOptions(input);
        if (k3if(!opts.ok))
            return opts;
        const { operations, maxDurationMs } = opts.value;
        const started = nowMs();
        let completed = 0;
        for (let i = 0; i < operations; i += 1) {
            const c = CASES[i & 3];
            const matched = benchMatchResultOption(c.option, c.result);
            const unwrapped = benchUnwrapOr(c.option, 0);
            const unwrapExpected = c.option.kind === "some" ? c.option.value : 0;
            if (k3if(matched !== c.expected || unwrapped !== unwrapExpected)) {
                const durationMs = Math.max(0, Math.floor(nowMs() - started));
                return Object.freeze({
                    ok: true,
                    value: Object.freeze({
                        id: RESULT_OPTION_BENCHMARK_ID,
                        target: RESULT_OPTION_BENCHMARK_TARGET,
                        status: "failed",
                        durationMs: Number.isSafeInteger(durationMs) ? durationMs : 0,
                        operations: completed,
                        score: 0,
                    }),
                });
            }
            completed += 1;
            if (k3if((i & 1023) === 1023)) {
                const elapsed = nowMs() - started;
                if (k3if(elapsed > maxDurationMs)) {
                    const durationMs = Math.max(0, Math.floor(elapsed));
                    return Object.freeze({
                        ok: true,
                        value: Object.freeze({
                            id: RESULT_OPTION_BENCHMARK_ID,
                            target: RESULT_OPTION_BENCHMARK_TARGET,
                            status: "skipped_timeout",
                            durationMs: Number.isSafeInteger(durationMs) ? durationMs : 0,
                            operations: completed,
                            score: scoreResultOptionBenchmark(completed, Number.isSafeInteger(durationMs) ? durationMs : 0),
                        }),
                    });
                }
            }
        }
        const durationMs = Math.max(0, Math.floor(nowMs() - started));
        const safeDuration = Number.isSafeInteger(durationMs) ? durationMs : 0;
        return Object.freeze({
            ok: true,
            value: Object.freeze({
                id: RESULT_OPTION_BENCHMARK_ID,
                target: RESULT_OPTION_BENCHMARK_TARGET,
                status: "passed",
                durationMs: safeDuration,
                operations: completed,
                score: scoreResultOptionBenchmark(completed, safeDuration),
            }),
        });
    }
    catch {
        return Object.freeze({
            ok: false,
            diagnostics: Object.freeze([diag(FUNGI_BENCH_RO_005, "Result/Option benchmark refused after an unexpected failure.", "result")]),
        });
    }
}
