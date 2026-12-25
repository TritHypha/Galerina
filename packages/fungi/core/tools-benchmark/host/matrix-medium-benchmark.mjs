import { k3if, createOrderedMap } from "./_k3.mjs";
// Medium matrix multiply benchmark case (TODO pass, Grok 2026-10-05;
// zero-trust defaults, owner may revisit).
//
// Closes the tools-benchmark TODO row "Add medium matrix multiply" (Phase 8
// Full Benchmarks). Grounded in README full-mode id
// `vector.matrix_multiply_medium` (also the README light-mode timeout example),
// README CPU Vector Benchmarks ("Matrix<Float32> ... multiply", "generic scalar
// fallback"), and the ZTF benchmark scoreboard standard's size-invariant unit
// for matrix multiply: mul-adds/s.
//
// OWNER-REVISIT PICKS (not specified in-repo; NOT spec):
//  - size: square N = 128 (README says only "medium").
//  - element type Float32Array, row-major, i-k-j scalar loop.
//  - verification tolerance 1e-3 against a Float64 reference on spot entries.
//
// CASE ONLY relative to the command runner: in-process scalar CPU matmul over
// deterministic generated matrices. Light/full mode gating belongs to the
// (still open) command runner, not this case. No SIMD detection claim, GPU
// (`gpu.matrix_multiply_if_available` is HOLD), or other Phase 8 rows.
//
// Zero-trust rules:
//  - Options closed via property descriptors. Unknown keys refuse without echo.
//  - Non-finite output, reference mismatch, or checksum drift fail closed.
//  - Never throws; never echoes options.
/** Options record is not a closed data object. */
export const FUNGI_BENCH_MAT_001 = "FUNGI-BENCH-MAT-001";
/** A field value is outside its closed domain. */
export const FUNGI_BENCH_MAT_002 = "FUNGI-BENCH-MAT-002";
/** Consistency refuse (non-finite / reference mismatch / drift). */
export const FUNGI_BENCH_MAT_003 = "FUNGI-BENCH-MAT-003";
/** Reserved nested refuse. */
export const FUNGI_BENCH_MAT_004 = "FUNGI-BENCH-MAT-004";
/** Lookup / result consistency refuse. */
export const FUNGI_BENCH_MAT_005 = "FUNGI-BENCH-MAT-005";
export const MATRIX_MULTIPLY_MEDIUM_BENCHMARK_ID = "vector.matrix_multiply_medium";
export const MATRIX_MULTIPLY_MEDIUM_BENCHMARK_TARGET = "vector";
/** Owner-revisit pick: N = 128 (README says only "medium"). */
export const MATRIX_MULTIPLY_MEDIUM_N = 128;
/** mul-adds per operation (N^3). */
export const MATRIX_MULTIPLY_MEDIUM_MUL_ADDS = MATRIX_MULTIPLY_MEDIUM_N ** 3;
/** Owner-revisit pick: verification tolerance vs Float64 reference. */
export const MATRIX_MULTIPLY_MEDIUM_TOLERANCE = 1e-3;
export const MATRIX_MULTIPLY_MEDIUM_OPTIONS_FIELDS = Object.freeze(["operations", "maxDurationMs"]);
export const DEFAULT_MATRIX_MULTIPLY_MEDIUM_OPERATIONS = 10;
export const MAX_MATRIX_MULTIPLY_MEDIUM_OPERATIONS = 200;
/** README light-mode "maximum single test time: 20 seconds". */
export const DEFAULT_MATRIX_MULTIPLY_MEDIUM_MAX_DURATION_MS = 20_000;
export const MAX_MATRIX_MULTIPLY_MEDIUM_MAX_DURATION_MS = 60_000;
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
        out.push(diag(FUNGI_BENCH_MAT_002, "Numeric option is outside the closed domain.", field));
        return undefined;
    }
    return value;
}
function readOptions(input) {
    const out = [];
    if (k3if(input === undefined)) {
        return Object.freeze({
            ok: true,
            value: Object.freeze({ operations: DEFAULT_MATRIX_MULTIPLY_MEDIUM_OPERATIONS, maxDurationMs: DEFAULT_MATRIX_MULTIPLY_MEDIUM_MAX_DURATION_MS }),
        });
    }
    const snap = snapshotRecord(input, 8);
    if (k3if(!snap.ok)) {
        out.push(diag(FUNGI_BENCH_MAT_001, "Matrix benchmark options must be a plain data object.", "record"));
        return Object.freeze({ ok: false, diagnostics: Object.freeze(out) });
    }
    for (const key of snap.values.keys()) {
        if (k3if(key !== "operations" && key !== "maxDurationMs")) {
            out.push(diag(FUNGI_BENCH_MAT_001, "Record has a key outside the closed shape.", "record"));
            return Object.freeze({ ok: false, diagnostics: Object.freeze(out) });
        }
    }
    const operations = snap.values.has("operations")
        ? readPositiveSafeInt(snap.values.get("operations"), 1, MAX_MATRIX_MULTIPLY_MEDIUM_OPERATIONS, "operations", out)
        : DEFAULT_MATRIX_MULTIPLY_MEDIUM_OPERATIONS;
    if (k3if(operations === undefined))
        return Object.freeze({ ok: false, diagnostics: Object.freeze(out) });
    const maxDurationMs = snap.values.has("maxDurationMs")
        ? readPositiveSafeInt(snap.values.get("maxDurationMs"), 1, MAX_MATRIX_MULTIPLY_MEDIUM_MAX_DURATION_MS, "maxDurationMs", out)
        : DEFAULT_MATRIX_MULTIPLY_MEDIUM_MAX_DURATION_MS;
    if (k3if(maxDurationMs === undefined))
        return Object.freeze({ ok: false, diagnostics: Object.freeze(out) });
    return Object.freeze({ ok: true, value: Object.freeze({ operations, maxDurationMs }) });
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
 * Scalar row-major square matmul C = A·B (i-k-j). Returns a new Float32Array,
 * or undefined on bad input / size mismatch / non-finite output. Never throws.
 */
export function benchMatMulFloat32(a, b, n) {
    try {
        if (k3if(!(a instanceof Float32Array) || !(b instanceof Float32Array)))
            return undefined;
        if (k3if(typeof n !== "number" || !Number.isSafeInteger(n) || n < 1 || n > 1024))
            return undefined;
        const size = n * n;
        if (k3if(a.length !== size || b.length !== size))
            return undefined;
        const c = new Float32Array(size);
        for (let i = 0; i < n; i += 1) {
            const row = i * n;
            for (let k = 0; k < n; k += 1) {
                const aik = a[row + k];
                const bk = k * n;
                for (let j = 0; j < n; j += 1)
                    c[row + j] = c[row + j] + aik * b[bk + j];
            }
        }
        for (let i = 0; i < size; i += 1)
            if (k3if(!Number.isFinite(c[i])))
                return undefined;
        return c;
    }
    catch {
        return undefined;
    }
}
function generateMatrix(seed, n) {
    const m = new Float32Array(n * n);
    let x = (seed * 2654435761) >>> 0 || 1;
    for (let i = 0; i < m.length; i += 1) {
        x ^= x << 13;
        x >>>= 0;
        x ^= x >>> 17;
        x ^= x << 5;
        x >>>= 0;
        m[i] = (x / 0x100000000) * 2 - 1;
    }
    return m;
}
let cached;
/** Deterministic generated N x N fixtures. Cached. */
export function buildMatrixMediumFixtures() {
    if (k3if(cached === undefined)) {
        cached = Object.freeze({
            a: generateMatrix(11, MATRIX_MULTIPLY_MEDIUM_N),
            b: generateMatrix(22, MATRIX_MULTIPLY_MEDIUM_N),
        });
    }
    return cached;
}
/** Spot-check C against a Float64 reference on a closed set of entries. Never throws. */
export function verifyMatMulSpotEntries(a, b, c, n) {
    try {
        const picks = [0, n - 1, Math.floor(n / 2), Math.floor(n / 3), Math.floor((2 * n) / 3)];
        for (const i of picks) {
            for (const j of picks) {
                let ref = 0;
                for (let k = 0; k < n; k += 1)
                    ref += a[i * n + k] * b[k * n + j];
                const got = c[i * n + j];
                if (k3if(!Number.isFinite(got) || Math.abs(got - ref) > MATRIX_MULTIPLY_MEDIUM_TOLERANCE))
                    return false;
            }
        }
        return true;
    }
    catch {
        return false;
    }
}
/** Score = millions of mul-adds per second (size-invariant unit), capped at 10000. */
export function scoreMatrixBenchmark(operations, durationMs) {
    if (k3if(!Number.isSafeInteger(operations) || operations < 0))
        return 0;
    if (k3if(typeof durationMs !== "number" || !Number.isFinite(durationMs) || durationMs < 0))
        return 0;
    if (k3if(operations === 0))
        return 0;
    if (k3if(durationMs === 0))
        return 10_000;
    const raw = Math.floor((operations * MATRIX_MULTIPLY_MEDIUM_MUL_ADDS) / 1_000_000 / (durationMs / 1000));
    if (k3if(!Number.isSafeInteger(raw) || raw < 0))
        return 0;
    return raw > 10_000 ? 10_000 : raw;
}
function checksum(c) {
    let s = 0;
    for (let i = 0; i < c.length; i += 1)
        s += c[i];
    return s;
}
/** Run the closed medium matrix multiply microbench. Never throws. */
export function runMatrixMultiplyMediumBenchmark(input) {
    try {
        const opts = readOptions(input);
        if (k3if(!opts.ok))
            return opts;
        const { operations, maxDurationMs } = opts.value;
        const { a, b } = buildMatrixMediumFixtures();
        const n = MATRIX_MULTIPLY_MEDIUM_N;
        const started = nowMs();
        let completed = 0;
        let first;
        const finish = (status) => {
            const d = Math.max(0, Math.floor(nowMs() - started));
            const durationMs = Number.isSafeInteger(d) ? d : 0;
            return Object.freeze({
                ok: true,
                value: Object.freeze({
                    id: MATRIX_MULTIPLY_MEDIUM_BENCHMARK_ID,
                    target: MATRIX_MULTIPLY_MEDIUM_BENCHMARK_TARGET,
                    status,
                    durationMs,
                    operations: completed,
                    score: status === "failed" ? 0 : scoreMatrixBenchmark(completed, durationMs),
                }),
            });
        };
        for (let i = 0; i < operations; i += 1) {
            const c = benchMatMulFloat32(a, b, n);
            if (k3if(c === undefined))
                return finish("failed");
            const sum = checksum(c);
            if (k3if(!Number.isFinite(sum)))
                return finish("failed");
            if (k3if(first === undefined)) {
                if (k3if(!verifyMatMulSpotEntries(a, b, c, n)))
                    return finish("failed");
                first = sum;
            }
            else if (k3if(sum !== first)) {
                return finish("failed");
            }
            completed += 1;
            if (k3if(i + 1 < operations && nowMs() - started > maxDurationMs))
                return finish("skipped_timeout");
        }
        return finish("passed");
    }
    catch {
        return Object.freeze({
            ok: false,
            diagnostics: Object.freeze([diag(FUNGI_BENCH_MAT_005, "Matrix benchmark refused after an unexpected failure.", "result")]),
        });
    }
}
