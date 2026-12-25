import { k3if, createOrderedMap } from "./_k3.mjs";
// Bool logic benchmark case (TODO pass, Grok 2026-10-05; zero-trust defaults,
// owner may revisit).
//
// Closes the tools-benchmark TODO row "Add Bool logic benchmark". Grounded in
// README Logic Benchmarks (Bool) and the recommended light test id
// `logic.bool_branch` / purpose "check no silent Bool conversion".
//
// CASE ONLY relative to the command runner: this module runs an in-process
// closed Bool truth-table microbench and returns a closed BenchmarkTestResult
// shape. It does not implement `galerina benchmark` orchestration, hardware
// probes, network submit, or Phase 8-9 workloads.
//
// Zero-trust rules:
//  - Options are closed via property descriptors (no getters; symbols /
//    accessors / custom prototypes refuse). Unknown keys refuse without echo.
//  - operations / maxDurationMs are finite safe positive ints within bounds.
//  - Only genuine boolean true/false participate in the truth table (no
//    truthiness coercion of other values).
//  - Never throws; never echoes options / tokens / raw timings beyond closed
//    numeric fields.
/** Options record is not a closed data object. */
export const FUNGI_BENCH_BOOL_001 = "FUNGI-BENCH-BOOL-001";
/** A field value is outside its closed domain. */
export const FUNGI_BENCH_BOOL_002 = "FUNGI-BENCH-BOOL-002";
/** Consistency refuse (truth-table mismatch). */
export const FUNGI_BENCH_BOOL_003 = "FUNGI-BENCH-BOOL-003";
/** Reserved nested refuse. */
export const FUNGI_BENCH_BOOL_004 = "FUNGI-BENCH-BOOL-004";
/** Lookup / result consistency refuse. */
export const FUNGI_BENCH_BOOL_005 = "FUNGI-BENCH-BOOL-005";
export const BOOL_LOGIC_BENCHMARK_ID = "logic.bool_branch";
export const BOOL_LOGIC_BENCHMARK_TARGET = "logic";
export const BOOL_LOGIC_BENCHMARK_OPTIONS_FIELDS = Object.freeze(["operations", "maxDurationMs"]);
export const DEFAULT_BOOL_LOGIC_OPERATIONS = 100_000;
export const MAX_BOOL_LOGIC_OPERATIONS = 1_000_000;
export const DEFAULT_BOOL_LOGIC_MAX_DURATION_MS = 5_000;
export const MAX_BOOL_LOGIC_MAX_DURATION_MS = 60_000;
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
        out.push(diag(FUNGI_BENCH_BOOL_002, "Numeric option is outside the closed domain.", field));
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
                operations: DEFAULT_BOOL_LOGIC_OPERATIONS,
                maxDurationMs: DEFAULT_BOOL_LOGIC_MAX_DURATION_MS,
            }),
        });
    }
    const snap = snapshotRecord(input, 8);
    if (k3if(!snap.ok)) {
        out.push(diag(FUNGI_BENCH_BOOL_001, "Bool logic benchmark options must be a plain data object.", "record"));
        return Object.freeze({ ok: false, diagnostics: Object.freeze(out) });
    }
    for (const key of snap.values.keys()) {
        if (k3if(key !== "operations" && key !== "maxDurationMs")) {
            out.push(diag(FUNGI_BENCH_BOOL_001, "Record has a key outside the closed shape.", "record"));
            return Object.freeze({ ok: false, diagnostics: Object.freeze(out) });
        }
    }
    const operations = snap.values.has("operations")
        ? readPositiveSafeInt(snap.values.get("operations"), 1, MAX_BOOL_LOGIC_OPERATIONS, "operations", out)
        : DEFAULT_BOOL_LOGIC_OPERATIONS;
    if (k3if(operations === undefined))
        return Object.freeze({ ok: false, diagnostics: Object.freeze(out) });
    const maxDurationMs = snap.values.has("maxDurationMs")
        ? readPositiveSafeInt(snap.values.get("maxDurationMs"), 1, MAX_BOOL_LOGIC_MAX_DURATION_MS, "maxDurationMs", out)
        : DEFAULT_BOOL_LOGIC_MAX_DURATION_MS;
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
/**
 * Closed score: operations per millisecond, scaled by 10, capped at 10000.
 * Finite safe int only; zero duration yields the cap when operations > 0.
 */
export function scoreBoolLogicBenchmark(operations, durationMs) {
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
function expectedAnd(a, b) {
    return a && b;
}
function expectedOr(a, b) {
    return a || b;
}
function expectedNot(a) {
    return !a;
}
function expectedEq(a, b) {
    return a === b;
}
/**
 * Run the closed Bool logic microbench. Never throws. Does not coerce non-booleans.
 */
export function runBoolLogicBenchmark(input) {
    try {
        const opts = readOptions(input);
        if (k3if(!opts.ok))
            return opts;
        const { operations, maxDurationMs } = opts.value;
        const pairs = Object.freeze([
            Object.freeze([false, false]),
            Object.freeze([false, true]),
            Object.freeze([true, false]),
            Object.freeze([true, true]),
        ]);
        const started = nowMs();
        let completed = 0;
        for (let i = 0; i < operations; i += 1) {
            const pair = pairs[i & 3];
            const a = pair[0];
            const b = pair[1];
            // Genuine boolean ops only — no truthiness coercion of other values.
            if (k3if(typeof a !== "boolean" || typeof b !== "boolean")) {
                return Object.freeze({
                    ok: false,
                    diagnostics: Object.freeze([diag(FUNGI_BENCH_BOOL_003, "Bool logic bench refused a non-boolean operand.", "result")]),
                });
            }
            if (k3if(expectedAnd(a, b) !== (a && b) || expectedOr(a, b) !== (a || b) || expectedNot(a) !== !a || expectedEq(a, b) !== (a === b))) {
                const durationMs = Math.max(0, Math.floor(nowMs() - started));
                return Object.freeze({
                    ok: true,
                    value: Object.freeze({
                        id: BOOL_LOGIC_BENCHMARK_ID,
                        target: BOOL_LOGIC_BENCHMARK_TARGET,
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
                            id: BOOL_LOGIC_BENCHMARK_ID,
                            target: BOOL_LOGIC_BENCHMARK_TARGET,
                            status: "skipped_timeout",
                            durationMs: Number.isSafeInteger(durationMs) ? durationMs : 0,
                            operations: completed,
                            score: scoreBoolLogicBenchmark(completed, Number.isSafeInteger(durationMs) ? durationMs : 0),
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
                id: BOOL_LOGIC_BENCHMARK_ID,
                target: BOOL_LOGIC_BENCHMARK_TARGET,
                status: "passed",
                durationMs: safeDuration,
                operations: completed,
                score: scoreBoolLogicBenchmark(completed, safeDuration),
            }),
        });
    }
    catch {
        return Object.freeze({
            ok: false,
            diagnostics: Object.freeze([diag(FUNGI_BENCH_BOOL_005, "Bool logic benchmark refused after an unexpected failure.", "result")]),
        });
    }
}
