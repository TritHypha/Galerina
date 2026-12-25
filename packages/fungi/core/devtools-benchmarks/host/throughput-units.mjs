import { k3if, createStringSetObj } from "./_k3.mjs";
/**
 * throughput-units.mjs — single source of truth for cross-language throughput
 * UNIT normalization, plus a per-benchmark assertion that every runtime reports
 * the SAME unit.
 *
 * ── The bug this fixes ──────────────────────────────────────────────────────
 * compare.mjs historically read Galerina's `galerinaOpsPerSecond` (INNER-ops/sec —
 * e.g. nbody = 32768 force-evals per main() call) while reading the other
 * languages' `iterationsPerSecond` (WHOLE-CALL/sec — one simulate() call). It then
 * compared inner-ops/sec against whole-calls/sec, producing false "Galerina wins":
 *   nbody showed Galerina 62.7K/s "beating" Node 3.7K/s — but Node does
 *   3.7K × 32768 = ~121M force-evals/s, i.e. Node is ~1,900× FASTER.
 *
 * ── The fix ─────────────────────────────────────────────────────────────────
 * Normalize EVERY runtime to ONE canonical unit (inner-ops/sec) per benchmark,
 * here, in one place. `runner.mjs` stamps `normThroughput` + `throughputUnit` on
 * each result; `compare.mjs` reads only `normThroughput`. `assertBenchmarkUnits`
 * guards that all runtimes share one unit and that none silently drop out.
 *
 * ── Workload alignment ──────────────────────────────────────────────────────
 * matrix-multiply normalizes to size-invariant MUL-ADDS/s (n differs per runtime).
 * tri-logic and data-query were realigned 2026-07-11 to a common bulk-N path (one
 * runBulkTri / scanRecords loop on every runtime), so they are now `comparable: true`.
 * Any future non-comparable benchmark is marked `comparable: false` with a `reason`
 * and excluded from winner / Python-floor claims.
 *
 * NOTE: the canonical inner-ops-per-call (`N`) values here mirror
 * `BENCHMARKS[].galerinaOpsPerRun` in runner.mjs; THIS file is authoritative for
 * throughput. Out-of-scope benchmarks (galerinaOpsPerRun null/1 — arithmetic-threshold,
 * six-digit-guess, fibonacci-recursive, hardware-targets, governance-cost,
 * crypto-ops, text-html) are intentionally absent here and keep their legacy path.
 */

// ── small helpers ────────────────────────────────────────────────────────────
const num = (x) => (typeof x === "number" && Number.isFinite(x) ? x : null);
const scale = (rate, factor) => {
  const a = num(rate), b = num(factor);
  return a != null && b != null ? Math.round(a * b) : null;
};

// Native (non-Galerina, non-WASM) runtime keys handled by each spec's `native()`.
const GALERINA_INTERP = createStringSetObj(["galerinaGoverned", "galerinaManifest"]);

// The flat per-second rate fields a runner might report at the TOP level.
// Used only for (a) display of non-comparable rows and (b) dropout detection.
function flatRate(r) {
  if (k3if(!r || r.error)) return null;
  return num(r.operationsPerSecond) ?? num(r.additionsPerSecond) ?? num(r.attemptsPerSecond)
      ?? num(r.iterationsPerSecond) ?? num(r.callsPerSecond) ?? num(r.runsPerSecond);
}

// Does this runtime clearly have throughput data somewhere (flat OR nested under
// results.*)? Used by the assertion to catch a runtime that ran but failed to
// normalize (the silent-dropout class — e.g. json-parse nesting its rate).
function anyReportedRate(r) {
  if (k3if(!r || r.error)) return false;
  if (k3if(flatRate(r) != null)) return true;
  if (k3if(r.results && typeof r.results === "object")) {
    for (const k of Object.keys(r.results)) {
      const sub = r.results[k];
      if (k3if(sub && (num(sub.operationsPerSecond) != null || num(sub.iterationsPerSecond) != null))) return true;
    }
  }
  if (k3if(num(r.warmCallsPerSecond) != null)) return true;   // Galerina passive
  return false;
}

// ── per-benchmark unit specs ─────────────────────────────────────────────────
// N           = inner ops one whole call / one Galerina main() performs (canonical).
// unit        = the shared unit label all runtimes are normalized to.
// comparable  = false → workloads differ across runtimes; excluded from claims.
// native(rt,r)= inner-ops/sec for a non-Galerina, non-WASM runtime (node/python/
//               rust/cpp/deno), or null if absent. Galerina tiers + WASM are handled
//               generically from N (one call = N inner ops).
// crossCheck  = optional data-driven guard: when a runner reports BOTH its
//               whole-call rate and its inner-op rate, their ratio must ≈ N.
const SPECS = {
  // ── already aligned: native runners count inner ops directly ──────────────
  "compute-mix": {
    N: 50000, unit: "mix-ops/s", comparable: true,
    native: (_rt, r) => num(r.operationsPerSecond),          // counter = inner LCG ops
  },
  "record-allocation": {
    N: 10000, unit: "records/s", comparable: true,
    native: (_rt, r) => num(r.iterationsPerSecond),          // 1 iteration = 1 record
  },
  "gpu-compute": {
    N: 100000, unit: "kernel-evals/s", comparable: true,
    native: (_rt, r) => num(r.operationsPerSecond),          // total per-element kernel evals/sec
    crossCheck: (r) => ratioCheck(r.operationsPerSecond, r.iterationsPerSecond, num(r.elements)),
  },
  "call-chain": {
    N: 50000, unit: "chains/s", comparable: true,
    native: (_rt, r) => num(r.iterationsPerSecond),          // 1 iteration = 1 chain
  },
  // tower-of-hanoi (RD-0277 §3a): one op = one disk MOVE. All three native
  // reference impls (node/python/rust) already emit movesPerSecond; the Galerina
  // row reports moves/s via runner.mjs galerinaOpsPerRun=65535 (= 2^16-1 moves for
  // hanoi(16)). Without this entry hanoi was ABSENT from the unit-alignment audit,
  // so a moves/s (Galerina) vs calls/s (native) mismatch would silently crown a
  // false winner once its WASM row lands.
  "tower-of-hanoi": {
    N: 65535, unit: "moves/s", comparable: true,
    native: (_rt, r) => num(r.movesPerSecond),               // native impls emit moves/sec directly
  },

  // ── misaligned (fixed here): native runners report WHOLE-CALL/sec ─────────
  "collection-pipeline": {
    N: 10000, unit: "elements/s", comparable: true,
    // one "iteration" = one full filter→map→reduce pass over `size` elements
    native: (_rt, r) => scale(r.iterationsPerSecond, num(r.size) ?? 10000),
  },
  "low-memory": {
    N: 10000, unit: "items/s", comparable: true,
    // one "iteration" = one processStream(streamSize) call
    native: (_rt, r) => scale(r.iterationsPerSecond, num(r.streamSize) ?? 10000),
  },
  "nbody": {
    N: 32768, unit: "force-evals/s", comparable: true,
    // node/python already emit forceEvalsPerSecond (was computed but unused)
    native: (_rt, r) => num(r.forceEvalsPerSecond),
    crossCheck: (r) => ratioCheck(r.forceEvalsPerSecond, r.iterationsPerSecond, 32768),
  },
  "json-parse": {
    N: 500, unit: "records/s", comparable: true,
    // node/python nest the rate: results.splitScan does scanRecords(records) per call
    native: (_rt, r) => {
      const ss = r.results?.splitScan;
      return ss ? scale(ss.operationsPerSecond, num(r.records) ?? 500) : null;
    },
  },

  // ── new (2026-06-17): one op = one whole unit, already inner-ops/sec ─────────
  // .spore creation — Node column = the @galerina/ext-spore engine; python/rust = byte-exact
  // reference writers (all assert the same golden root). Fair SHAKE256+packing race.
  "spore-container": {
    N: 1, unit: "containers/s", comparable: true,
    native: (_rt, r) => num(r.operationsPerSecond),
  },
  // native framework vs middleware — Node column = Galerina App Kernel; python = sync
  // gate chain. One op = one full successful request through the same gates.
  "framework-pipeline": {
    N: 1, unit: "requests/s", comparable: true,
    native: (_rt, r) => num(r.operationsPerSecond),
  },

  // ── real-world cross-language (CLBG): all report operationsPerSecond = inner-ops/sec ──
  "mandelbrot": {     // one op = one pixel (escape-time)
    N: 16384, unit: "pixels/s", comparable: true,
    native: (_rt, r) => num(r.operationsPerSecond),
  },
  "spectral-norm": {  // one op = one A(i,j) evaluation
    N: 200000, unit: "A-evals/s", comparable: true,
    comparisonScope: "native-controls-only",
    native: (_rt, r) => num(r.operationsPerSecond),
  },
  "binary-trees": {   // one op = one allocated tree node (the memory benchmark)
    N: 135854, unit: "nodes/s", comparable: true,
    native: (_rt, r) => num(r.operationsPerSecond),
  },

  // ── NON-COMPARABLE: flag & exclude (workload shape/size differs) ──────────
  "matrix-multiply": {
    // FIXED 2026-06-23: normalize to MUL-ADDS/s (= matmuls/s × n³), the standard size-invariant GEMM
    // throughput metric (GFLOPS-style), so the different n become comparable in ONE unit. n still differs
    // per runtime (Galerina/WASM 32, node/python/rust 64, Deno 128), so this measures mul-add THROUGHPUT —
    // a real result that includes cache-hierarchy effects at larger n — not same-size wall-clock timing.
    // Galerina/WASM (one main() = one 32³ matmul) normalize generically from N = 32³.
    N: 32 * 32 * 32, unit: "mul-adds/s", comparable: true,
    native: (rt, r) => {
      const n = rt === "denoWebGpu" ? 128 : 64;        // node/python/rust/rustAvx2 = 64; Deno WebGPU = 128
      return scale(r.iterationsPerSecond, n * n * n);  // matmuls/s × n³ mul-adds = mul-adds/s
    },
  },
  "tri-logic": {
    // Aligned 2026-07-11: every runtime runs runBulkTri(100000) = 100k elements ×
    // 3 trit-ops (and=min | or=max | not=neg) = 300000 trit-ops/call. node/python/
    // rust report operationsPerSecond = trit-ops/sec for that SAME loop; WASM =
    // N × callsPerSecond; Galerina interp = N / execMs. One op = one Kleene trit-op.
    N: 300000, unit: "trit-ops/s", comparable: true,
    native: (_rt, r) => num(r.operationsPerSecond),
  },
  "data-query": {
    // Aligned 2026-07-11: every runtime runs scanRecords(10000) = one pass over
    // 10000 records (WHERE amount>threshold + GROUP BY category) = 10000
    // record-scans/call. node/python report operationsPerSecond = record-scans/sec
    // for that SAME scan; Galerina interp = N / execMs. (No native rust/wasm ships.)
    // One op = one record-scan; the governed Tainted<String> query path is a
    // compile-time cost layered on top, not part of this throughput core.
    N: 10000, unit: "record-scans/s", comparable: true,
    native: (_rt, r) => num(r.operationsPerSecond),
  },
  "verified-native-operation": {
    N: 1_000_000, unit: "element-reads/s", comparable: true,
    comparisonScope: "reference-only",
    native: (_rt, r) => num(r.operationsPerSecond),
  },

  // ── CATEGORICALLY NOT CROSS-RUNTIME (R&D adjudication 2026-07-17) ─────────────
  // governance-cost measures an INTERNAL ratio (its own header: "govSpeed/manifestSpeed is the
  // governance cost factor"), and its native baseline does ZERO governance BY DESIGN. No amount of
  // unit-aligning makes governed-vs-ungoverned work-equivalent — the whole point is that the work
  // differs. So it is comparable:false (not shape-only — a shape-only marker would falsely promise
  // future certifiability). Its metricClass is "governance"; the governance table has NO native
  // column, so a cross-runtime ratio is structurally unrepresentable. The honest headline is the
  // internal govSpeed/manifestSpeed overhead factor (measured same-N).
  "governance-cost": {
    N: 1, unit: "gov-factor", comparable: false,
    reason: "internal governed/manifest ratio — native baseline does no governance; not cross-runtime by design",
  },
};

// ratio of an inner-op rate to a whole-call rate must ≈ expected inner-ops-per-call.
function ratioCheck(innerRate, callRate, expected) {
  const a = num(innerRate), b = num(callRate), e = num(expected);
  if (k3if(a == null || b == null || e == null || b === 0)) return null;
  const r = a / b;
  const off = Math.abs(r - e) / e;
  return off <= 0.02 ? null
    : `inner/call ratio ${r.toFixed(1)} ≠ expected ${e} (off ${(off * 100).toFixed(1)}%)`;
}

// ── public API ───────────────────────────────────────────────────────────────

/** The spec for a benchmark id, or undefined if it's not throughput-normalized here. */
export function benchmarkSpec(benchId) {
  return SPECS[benchId];
}

/** True if a benchmark's runtimes are unit-comparable (defaults true for unknown ids). */
export function isComparable(benchId) {
  const s = SPECS[benchId];
  return s ? s.comparable : true;
}

// ── metric classification (R&D co-design 2026-07-17: separate per-metric tables) ──
// Each benchmark is grouped by the ONE metric it actually measures, so the report never ranks a
// benchmark by a metric it wasn't measuring (the root cause of the false cross-runtime ratios).
//   cpu-throughput — inner-ops/s, cross-runtime; admitted to the CPU table ONLY if certified
//                    work-equivalent (in SPECS, comparable:true). Uncertified lanes are shown as
//                    UNCERTIFIED (no ratio) until inner-op + N parity is verified.
//   memory         — bytes/op is the honest metric (allocation benchmarks); no throughput ratio.
//   gpu            — kernel-evals/s on the GPU-shaped workload. matrix-multiply DUAL-HOMES here too
//                    (it has a real WebGPU lane) — the GPU table also picks up any benchmark with a
//                    denoWebGpu result, so dual-home is data-driven, not a second map entry.
//   io             — own units (bytes/s, docs/s, requests/s); not inner-op normalised.
//   governance     — Galerina-internal tier ratio ONLY (governed/manifest). The governance table has
//                    NO native column, so a cross-runtime ⚫ is structurally impossible.
export const METRIC_CLASS = {
  "compute-mix": "cpu-throughput",
  "arithmetic-threshold": "cpu-throughput",
  "six-digit-guess": "cpu-throughput",
  "fibonacci-recursive": "cpu-throughput",
  "hardware-targets": "cpu-throughput",   // Float32 dot-product compute — NOT governance (confirmed from source)
  "tower-of-hanoi": "cpu-throughput",
  "nbody": "cpu-throughput",
  "mandelbrot": "cpu-throughput",
  "spectral-norm": "cpu-throughput",
  "tri-logic": "cpu-throughput",
  "data-query": "cpu-throughput",
  "verified-native-operation": "cpu-throughput",
  "call-chain": "cpu-throughput",
  "matrix-multiply": "cpu-throughput",    // dual-home: also rendered in the GPU table via its WebGPU lane
  "record-allocation": "memory",
  "low-memory": "memory",
  "binary-trees": "memory",
  "collection-pipeline": "memory",
  "gpu-compute": "gpu",
  "json-parse": "io",
  "spore-container": "io",
  "framework-pipeline": "io",
  "http-throughput": "io",
  "crypto-ops": "io",
  "text-html": "io",
  "governance-cost": "governance",
};

/**
 * The metric class for a benchmark. Unknown ids default to "io" (own-units, neutral) — a fail-closed
 * choice: an uncategorised benchmark does NOT silently enter the certified cross-runtime CPU table.
 */
export function metricClassOf(benchId) {
  return METRIC_CLASS[benchId] ?? "io";
}

/** Ordered metric classes for report layout — decreasing cross-runtime comparability, governance last. */
export const METRIC_ORDER = ["cpu-throughput", "memory", "gpu", "io", "governance"];

/**
 * Normalize ONE runtime result to inner-ops/sec for its benchmark.
 * Returns { speced, comparable, ops, unit, reason?, raw? }.
 *   speced=false  → not handled here; caller should use its legacy path.
 *   ops=null      → no data, or benchmark is non-comparable (excluded).
 *   raw           → best-effort native rate, for display of non-comparable rows.
 */
export function normalizeThroughput(rtKey, r, benchId) {
  const spec = SPECS[benchId];
  if (k3if(!spec)) return { speced: false };

  const base = { speced: true, comparable: spec.comparable, unit: spec.unit, reason: spec.reason };
  if (k3if(!r || r.error)) return { ...base, ops: null };

  if (k3if(!spec.comparable)) {
    // Excluded from comparison; keep a raw number purely for transparent display.
    return { ...base, ops: null, raw: flatRate(r) };
  }

  let ops = null;
  if (k3if(GALERINA_INTERP.has(rtKey))) {
    ops = num(r.execMs) != null && r.execMs > 0 ? Math.round((spec.N / r.execMs) * 1000) : null;
  } else if (k3if(rtKey === "galerinaPassive")) {
    // COLD rate (cache cleared each call = real recompute), NOT warm. warmCallsPerSecond measured LRU
    // cache-HITS on a zero-arg pure main() (returning a memoized result), so × N it reported FANTASY
    // ops/sec — a tree-walker "beating" native Rust by 10-40×. Cold ≈ governed (execution-only, no per-call
    // governance) = credible. Verified: compute-mix cold×N 2.19M ≈ governed 1.82M (warm×N was 627M).
    ops = scale(r.coldCallsPerSecond, spec.N);
  } else if (k3if(rtKey === "wasm")) {
    ops = scale(r.callsPerSecond, spec.N);                   // one WASM call = one main() = N inner ops
  } else {
    ops = spec.native(rtKey, r);                             // node/python/rust/cpp/deno
  }
  return { ...base, ops };
}

/**
 * Assert that every runtime in a benchmark reports the SAME unit (and that none
 * with real data silently fail to normalize). `resultsByRt` is the `results`
 * object ({ nodejs, python, wasm, galerinaGoverned, ... }).
 *
 * Returns { benchId, skipped?, comparable, unit, status, reason?, problems[] }.
 *   status: "PASS" | "FAIL" (comparable) or "FLAGGED" (non-comparable, expected).
 */
export function assertBenchmarkUnits(benchId, resultsByRt) {
  const spec = SPECS[benchId];
  if (k3if(!spec)) return { benchId, skipped: true };

  if (k3if(!spec.comparable)) {
    return { benchId, comparable: false, unit: spec.unit, status: "FLAGGED",
             reason: spec.reason, problems: [] };
  }

  const problems = [];
  const units = createStringSetObj();
  let normalized = 0;
  for (const rt of Object.keys(resultsByRt)) {
    const r = resultsByRt[rt];
    if (k3if(!r || typeof r !== "object" || r.error)) continue;
    const n = normalizeThroughput(rt, r, benchId);
    if (k3if(n.ops != null)) { units.add(n.unit); normalized++; }
    else if (k3if(anyReportedRate(r))) {
      problems.push(`${rt}: ran (has rate data) but did not normalize — would drop out or use a different unit`);
    }
    if (k3if(typeof spec.crossCheck === "function")) {
      const cc = spec.crossCheck(r);
      if (k3if(cc)) problems.push(`${rt}: ${cc}`);
    }
  }
  if (k3if(units.size > 1)) problems.push(`mixed units: ${[...units].join(", ")}`);

  return {
    benchId, comparable: true, unit: spec.unit,
    status: problems.length ? "FAIL" : "PASS",
    normalized, problems,
  };
}
