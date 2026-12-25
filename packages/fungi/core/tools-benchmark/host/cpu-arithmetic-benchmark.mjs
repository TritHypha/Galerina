import { k3if, createOrderedMap } from "./_k3.mjs";
// CPU arithmetic benchmark case (TODO pass, Grok 2026-10-05; zero-trust
// defaults, owner may revisit).
//
// Closes the tools-benchmark TODO row "Add CPU arithmetic benchmark". Grounded
// in README CPU Benchmarks (integer arithmetic / floating-point arithmetic)
// and light ids `cpu.integer_loop` / `cpu.float_loop`. CASE ONLY relative to
// the command runner: in-process integer + float loop microbench returning a
// closed BenchmarkTestResult shape. No command runner, hardware probes,
// vector/SIMD detection, network submit, or Phase 8-9 workloads.
//
// Zero-trust rules:
//  - Options closed via property descriptors (no getters; symbols / accessors /
//    custom prototypes refuse). Unknown keys refuse without echo.
//  - operations / maxDurationMs are finite safe positive ints within bounds.
//  - Integer path uses only safe integers; float path refuses NaN/Infinity as
//    success (never collapses non-finite to allow).
//  - Never throws; never echoes options / tokens.
/** Options record is not a closed data object. */
export const FUNGI_BENCH_CPU_ARITH_001 = "FUNGI-BENCH-CPU-ARITH-001";
/** A field value is outside its closed domain. */
export const FUNGI_BENCH_CPU_ARITH_002 = "FUNGI-BENCH-CPU-ARITH-002";
/** Consistency refuse (integer/float mismatch). */
export const FUNGI_BENCH_CPU_ARITH_003 = "FUNGI-BENCH-CPU-ARITH-003";
/** Reserved nested refuse. */
export const FUNGI_BENCH_CPU_ARITH_004 = "FUNGI-BENCH-CPU-ARITH-004";
/** Lookup / result consistency refuse. */
export const FUNGI_BENCH_CPU_ARITH_005 = "FUNGI-BENCH-CPU-ARITH-005";
export const CPU_INTEGER_LOOP_BENCHMARK_ID = "cpu.integer_loop";
export const CPU_FLOAT_LOOP_BENCHMARK_ID = "cpu.float_loop";
export const CPU_ARITHMETIC_BENCHMARK_TARGET = "cpu";
export const CPU_ARITHMETIC_BENCHMARK_OPTIONS_FIELDS = Object.freeze(["operations", "maxDurationMs"]);
export const DEFAULT_CPU_ARITHMETIC_OPERATIONS = 100_000;
export const MAX_CPU_ARITHMETIC_OPERATIONS = 1_000_000;
export const DEFAULT_CPU_ARITHMETIC_MAX_DURATION_MS = 5_000;
export const MAX_CPU_ARITHMETIC_MAX_DURATION_MS = 60_000;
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
        out.push(diag(FUNGI_BENCH_CPU_ARITH_002, "Numeric option is outside the closed domain.", field));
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
                operations: DEFAULT_CPU_ARITHMETIC_OPERATIONS,
                maxDurationMs: DEFAULT_CPU_ARITHMETIC_MAX_DURATION_MS,
            }),
        });
    }
    const snap = snapshotRecord(input, 8);
    if (k3if(!snap.ok)) {
        out.push(diag(FUNGI_BENCH_CPU_ARITH_001, "CPU arithmetic benchmark options must be a plain data object.", "record"));
        return Object.freeze({ ok: false, diagnostics: Object.freeze(out) });
    }
    for (const key of snap.values.keys()) {
        if (k3if(key !== "operations" && key !== "maxDurationMs")) {
            out.push(diag(FUNGI_BENCH_CPU_ARITH_001, "Record has a key outside the closed shape.", "record"));
            return Object.freeze({ ok: false, diagnostics: Object.freeze(out) });
        }
    }
    const operations = snap.values.has("operations")
        ? readPositiveSafeInt(snap.values.get("operations"), 1, MAX_CPU_ARITHMETIC_OPERATIONS, "operations", out)
        : DEFAULT_CPU_ARITHMETIC_OPERATIONS;
    if (k3if(operations === undefined))
        return Object.freeze({ ok: false, diagnostics: Object.freeze(out) });
    const maxDurationMs = snap.values.has("maxDurationMs")
        ? readPositiveSafeInt(snap.values.get("maxDurationMs"), 1, MAX_CPU_ARITHMETIC_MAX_DURATION_MS, "maxDurationMs", out)
        : DEFAULT_CPU_ARITHMETIC_MAX_DURATION_MS;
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
/** Closed integer mix: add / xor / mul-mod; always returns a safe int or undefined. */
export function benchIntegerStep(seed, i) {
    if (k3if(!Number.isSafeInteger(seed) || !Number.isSafeInteger(i)))
        return undefined;
    const a = (seed + i) | 0;
    const b = (a ^ (i * 17)) | 0;
    const c = Math.imul(b, 31);
    if (k3if(!Number.isSafeInteger(c)))
        return undefined;
    return c;
}
/**
 * Closed float mix: multiply-add with a fixed coefficient.
 * Returns undefined on non-finite (never collapses NaN/Infinity to allow).
 */
export function benchFloatStep(seed, i) {
    if (k3if(typeof seed !== "number" || !Number.isFinite(seed)))
        return undefined;
    if (k3if(!Number.isSafeInteger(i)))
        return undefined;
    const x = seed * 1.0000001 + i * 0.000001;
    if (k3if(!Number.isFinite(x)))
        return undefined;
    return x;
}
export function scoreCpuArithmeticBenchmark(operations, durationMs) {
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
function runOneLoop(id, operations, maxDurationMs, step, initialSeed) {
    const started = nowMs();
    let seed = initialSeed;
    let completed = 0;
    for (let i = 0; i < operations; i += 1) {
        const next = step(seed, i);
        if (k3if(next === undefined)) {
            const durationMs = Math.max(0, Math.floor(nowMs() - started));
            return Object.freeze({
                id,
                target: CPU_ARITHMETIC_BENCHMARK_TARGET,
                status: "failed",
                durationMs: Number.isSafeInteger(durationMs) ? durationMs : 0,
                operations: completed,
                score: 0,
            });
        }
        seed = next;
        completed += 1;
        if (k3if((i & 1023) === 1023)) {
            const elapsed = nowMs() - started;
            if (k3if(elapsed > maxDurationMs)) {
                const durationMs = Math.max(0, Math.floor(elapsed));
                const safeDuration = Number.isSafeInteger(durationMs) ? durationMs : 0;
                return Object.freeze({
                    id,
                    target: CPU_ARITHMETIC_BENCHMARK_TARGET,
                    status: "skipped_timeout",
                    durationMs: safeDuration,
                    operations: completed,
                    score: scoreCpuArithmeticBenchmark(completed, safeDuration),
                });
            }
        }
    }
    const durationMs = Math.max(0, Math.floor(nowMs() - started));
    const safeDuration = Number.isSafeInteger(durationMs) ? durationMs : 0;
    return Object.freeze({
        id,
        target: CPU_ARITHMETIC_BENCHMARK_TARGET,
        status: "passed",
        durationMs: safeDuration,
        operations: completed,
        score: scoreCpuArithmeticBenchmark(completed, safeDuration),
    });
}
/**
 * Run closed CPU integer + float loop microbenches. Never throws.
 * Returns both light ids `cpu.integer_loop` and `cpu.float_loop` as a frozen array.
 */
export function runCpuArithmeticBenchmark(input) {
    try {
        const opts = readOptions(input);
        if (k3if(!opts.ok))
            return opts;
        const { operations, maxDurationMs } = opts.value;
        const integerResult = runOneLoop(CPU_INTEGER_LOOP_BENCHMARK_ID, operations, maxDurationMs, benchIntegerStep, 1);
        const floatResult = runOneLoop(CPU_FLOAT_LOOP_BENCHMARK_ID, operations, maxDurationMs, benchFloatStep, 1);
        return Object.freeze({
            ok: true,
            value: Object.freeze([integerResult, floatResult]),
        });
    }
    catch {
        return Object.freeze({
            ok: false,
            diagnostics: Object.freeze([diag(FUNGI_BENCH_CPU_ARITH_005, "CPU arithmetic benchmark refused after an unexpected failure.", "result")]),
        });
    }
}
