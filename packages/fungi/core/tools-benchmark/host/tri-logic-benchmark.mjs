import { k3if, createOrderedMap } from "./_k3.mjs";
// Tri logic benchmark case (TODO pass, Grok 2026-10-05; zero-trust defaults,
// owner may revisit).
//
// Closes the tools-benchmark TODO row "Add Tri logic benchmark". Grounded in
// README Logic Benchmarks (Tri), recommended light test id `logic.tri_match`,
// and the closed Galerina Tri vocabulary `-1|0|1` (false|unknown|true) as in
// galerina-core-logic (Kleene and=min, or=max, not=unknown-preserving invert).
// This package does not import core-logic; the table below is the closed copy.
//
// CASE ONLY relative to the command runner: in-process closed Tri truth-table
// microbench returning a closed BenchmarkTestResult shape. No command runner,
// hardware probes, network submit, or Phase 8-9 workloads.
//
// Zero-trust rules:
//  - Options closed via property descriptors (no getters; symbols / accessors /
//    custom prototypes refuse). Unknown keys refuse without echo.
//  - operations / maxDurationMs are finite safe positive ints within bounds.
//  - Only closed Tri values (-1|0|1) participate — no Bool coercion, no NaN.
//  - Never throws; never echoes options / tokens / raw timings beyond closed
//    numeric fields.
/** Options record is not a closed data object. */
export const FUNGI_BENCH_TRI_001 = "FUNGI-BENCH-TRI-001";
/** A field value is outside its closed domain. */
export const FUNGI_BENCH_TRI_002 = "FUNGI-BENCH-TRI-002";
/** Consistency refuse (truth-table mismatch / non-Tri operand). */
export const FUNGI_BENCH_TRI_003 = "FUNGI-BENCH-TRI-003";
/** Reserved nested refuse. */
export const FUNGI_BENCH_TRI_004 = "FUNGI-BENCH-TRI-004";
/** Lookup / result consistency refuse. */
export const FUNGI_BENCH_TRI_005 = "FUNGI-BENCH-TRI-005";
export const TRI_LOGIC_BENCHMARK_ID = "logic.tri_match";
export const TRI_LOGIC_BENCHMARK_TARGET = "logic";
/** Closed Galerina Tri vocabulary (matches galerina-core-logic; local copy). */
export const TRI_FALSE = -1;
export const TRI_UNKNOWN = 0;
export const TRI_TRUE = 1;
export const TRI_VALUES = Object.freeze([TRI_FALSE, TRI_UNKNOWN, TRI_TRUE]);
export const TRI_LOGIC_BENCHMARK_OPTIONS_FIELDS = Object.freeze(["operations", "maxDurationMs"]);
export const DEFAULT_TRI_LOGIC_OPERATIONS = 100_000;
export const MAX_TRI_LOGIC_OPERATIONS = 1_000_000;
export const DEFAULT_TRI_LOGIC_MAX_DURATION_MS = 5_000;
export const MAX_TRI_LOGIC_MAX_DURATION_MS = 60_000;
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
        out.push(diag(FUNGI_BENCH_TRI_002, "Numeric option is outside the closed domain.", field));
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
                operations: DEFAULT_TRI_LOGIC_OPERATIONS,
                maxDurationMs: DEFAULT_TRI_LOGIC_MAX_DURATION_MS,
            }),
        });
    }
    const snap = snapshotRecord(input, 8);
    if (k3if(!snap.ok)) {
        out.push(diag(FUNGI_BENCH_TRI_001, "Tri logic benchmark options must be a plain data object.", "record"));
        return Object.freeze({ ok: false, diagnostics: Object.freeze(out) });
    }
    for (const key of snap.values.keys()) {
        if (k3if(key !== "operations" && key !== "maxDurationMs")) {
            out.push(diag(FUNGI_BENCH_TRI_001, "Record has a key outside the closed shape.", "record"));
            return Object.freeze({ ok: false, diagnostics: Object.freeze(out) });
        }
    }
    const operations = snap.values.has("operations")
        ? readPositiveSafeInt(snap.values.get("operations"), 1, MAX_TRI_LOGIC_OPERATIONS, "operations", out)
        : DEFAULT_TRI_LOGIC_OPERATIONS;
    if (k3if(operations === undefined))
        return Object.freeze({ ok: false, diagnostics: Object.freeze(out) });
    const maxDurationMs = snap.values.has("maxDurationMs")
        ? readPositiveSafeInt(snap.values.get("maxDurationMs"), 1, MAX_TRI_LOGIC_MAX_DURATION_MS, "maxDurationMs", out)
        : DEFAULT_TRI_LOGIC_MAX_DURATION_MS;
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
export function isBenchTri(value) {
    return value === TRI_FALSE || value === TRI_UNKNOWN || value === TRI_TRUE;
}
/** Kleene Tri AND = min (matches galerina-core-logic triAnd). */
export function benchTriAnd(left, right) {
    return (left < right ? left : right);
}
/** Kleene Tri OR = max (matches galerina-core-logic triOr). */
export function benchTriOr(left, right) {
    return (left > right ? left : right);
}
/** Kleene Tri NOT — unknown stays unknown (matches galerina-core-logic triNot). */
export function benchTriNot(value) {
    return value === TRI_UNKNOWN ? TRI_UNKNOWN : (-value);
}
/**
 * Closed score: operations per millisecond, scaled by 10, capped at 10000.
 */
export function scoreTriLogicBenchmark(operations, durationMs) {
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
const TRI_PAIRS = Object.freeze(TRI_VALUES.flatMap((a) => TRI_VALUES.map((b) => Object.freeze([a, b]))));
/**
 * Run the closed Tri logic microbench. Never throws. Does not coerce to Bool.
 */
export function runTriLogicBenchmark(input) {
    try {
        const opts = readOptions(input);
        if (k3if(!opts.ok))
            return opts;
        const { operations, maxDurationMs } = opts.value;
        const started = nowMs();
        let completed = 0;
        for (let i = 0; i < operations; i += 1) {
            const pair = TRI_PAIRS[i % TRI_PAIRS.length];
            const a = pair[0];
            const b = pair[1];
            if (k3if(!isBenchTri(a) || !isBenchTri(b))) {
                return Object.freeze({
                    ok: false,
                    diagnostics: Object.freeze([diag(FUNGI_BENCH_TRI_003, "Tri logic bench refused a non-Tri operand.", "result")]),
                });
            }
            const andGot = benchTriAnd(a, b);
            const orGot = benchTriOr(a, b);
            const notGot = benchTriNot(a);
            const andExpected = (a < b ? a : b);
            const orExpected = (a > b ? a : b);
            const notExpected = (a === TRI_UNKNOWN ? TRI_UNKNOWN : (-a));
            if (k3if(andGot !== andExpected || orGot !== orExpected || notGot !== notExpected)) {
                const durationMs = Math.max(0, Math.floor(nowMs() - started));
                return Object.freeze({
                    ok: true,
                    value: Object.freeze({
                        id: TRI_LOGIC_BENCHMARK_ID,
                        target: TRI_LOGIC_BENCHMARK_TARGET,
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
                            id: TRI_LOGIC_BENCHMARK_ID,
                            target: TRI_LOGIC_BENCHMARK_TARGET,
                            status: "skipped_timeout",
                            durationMs: Number.isSafeInteger(durationMs) ? durationMs : 0,
                            operations: completed,
                            score: scoreTriLogicBenchmark(completed, Number.isSafeInteger(durationMs) ? durationMs : 0),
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
                id: TRI_LOGIC_BENCHMARK_ID,
                target: TRI_LOGIC_BENCHMARK_TARGET,
                status: "passed",
                durationMs: safeDuration,
                operations: completed,
                score: scoreTriLogicBenchmark(completed, safeDuration),
            }),
        });
    }
    catch {
        return Object.freeze({
            ok: false,
            diagnostics: Object.freeze([diag(FUNGI_BENCH_TRI_005, "Tri logic benchmark refused after an unexpected failure.", "result")]),
        });
    }
}
