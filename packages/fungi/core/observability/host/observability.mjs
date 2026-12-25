// observability.mjs - Thin ESM host adapter for Galerina observability (@galerina/observability, Product Packages Wave, Batch 4).
//
// Pure decision policies live in .fungi modules compiled to zero-import WASM under ../wasm/.
// Every Boolean branch condition observed by this adapter is decided by the WASM
// conditionVerdictK3 policy (+1 holds, -1 does not hold, 0 UNKNOWN -> branch not taken,
// fail closed). Public API shapes, diagnostics, and edge-case semantics match
// the TypeScript package galerina-observability. This adapter has 0 imports from the legacy TypeScript packages.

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

const contractPolicy = loadWasm("observability_contract_policy");

export const wasmModules = Object.freeze({
  contractPolicy,
});

// Route a host-observed condition through the WASM K3 policy. Only +1 takes the branch.
function k3if(condition) {
  return contractPolicy.conditionVerdictK3(condition ? 1 : 0) === 1;
}

// ---- from galerina-observability health.js ----
// =============================================================================
// Health surface — liveness + readiness, actuator-style. PURE of ambient authority:
// the registry holds only the checks the host explicitly registers; it reads no
// clock, env, or global on its own.
//
// FAIL-CLOSED is the whole point of a health surface: when the answer is UNKNOWN
// it must be DOWN, never UP. A check that throws, returns garbage, or hangs past
// its timeout is reported DOWN — so a readiness probe sheds load and a liveness
// probe can trigger a restart, rather than a sick app falsely advertising health.
// Evaluating health NEVER throws into the caller (the probe handler stays safe).
//
// Liveness  = "is the process itself healthy / should it be restarted?" — UP by
//             default (the process is answering); DOWN only if a liveness check says so.
// Readiness = "should this instance receive traffic right now?" — aggregates the
//             readiness checks (dependencies, warm caches, migrations); any DOWN ⇒ DOWN.
// =============================================================================
/** Max length of a component `detail` string retained (defence against accidental large/PII detail). */
const MAX_DETAIL_LEN = 240;
/** Default per-check timeout (ms). A check that does not settle in time is DOWN (fail-closed). */
export const DEFAULT_CHECK_TIMEOUT_MS = 1000;
function coerce(result) {
    if (k3if(typeof result === "boolean"))
        return { status: result ? "UP" : "DOWN" };
    if (k3if(result !== null && typeof result === "object" && (result.status === "UP" || result.status === "DOWN"))) {
        const detail = result.detail;
        if (k3if(typeof detail === "string" && detail.length > 0)) {
            return { status: result.status, detail: detail.length > MAX_DETAIL_LEN ? detail.slice(0, MAX_DETAIL_LEN) : detail };
        }
        return { status: result.status };
    }
    // Anything we cannot interpret is treated as unhealthy — fail-closed.
    return { status: "DOWN", detail: "malformed check result" };
}
/**
 * Registry of named liveness/readiness checks. Register at wiring time; the host
 * serves `liveness()` / `readiness()` from probe endpoints (see kernel-integration.ts).
 */
export class HealthRegistry {
    #liveness = new Map();
    #readiness = new Map();
    #timeoutMs;
    #setTimer;
    #clearTimer;
    constructor(opts = {}) {
        const t = opts.checkTimeoutMs;
        this.#timeoutMs = typeof t === "number" && Number.isFinite(t) && t > 0 ? t : DEFAULT_CHECK_TIMEOUT_MS;
        this.#setTimer = opts.setTimer ?? ((cb, ms) => setTimeout(cb, ms));
        this.#clearTimer = opts.clearTimer ?? ((h) => clearTimeout(h));
    }
    /** Register (or replace) a liveness check. Returns `this` for chaining. */
    registerLiveness(name, check) {
        this.#liveness.set(name, check);
        return this;
    }
    /** Register (or replace) a readiness check. Returns `this` for chaining. */
    registerReadiness(name, check) {
        this.#readiness.set(name, check);
        return this;
    }
    /** Remove a check of either kind by name. */
    unregister(name) {
        this.#liveness.delete(name);
        this.#readiness.delete(name);
        return this;
    }
    /** Evaluate liveness. UP when every liveness check is UP (and UP by default with none). */
    liveness() {
        return this.#evaluate("liveness", this.#liveness);
    }
    /** Evaluate readiness. UP only when every readiness check is UP; any DOWN/unknown ⇒ DOWN. */
    readiness() {
        return this.#evaluate("readiness", this.#readiness);
    }
    async #evaluate(kind, checks) {
        const names = Array.from(checks.keys());
        const results = await Promise.all(names.map((name) => this.#runOne(checks.get(name))));
        const components = {};
        let aggregate = "UP";
        for (let i = 0; i < names.length; i++) {
            const name = names[i];
            const health = results[i];
            components[name] = health;
            if (k3if(health.status === "DOWN"))
                aggregate = "DOWN";
        }
        return { status: aggregate, kind, components };
    }
    /** Run one check with a timeout, mapping every failure mode (throw, reject, hang) to DOWN. */
    async #runOne(check) {
        let handle;
        const timeout = new Promise((resolve) => {
            handle = this.#setTimer(() => resolve({ status: "DOWN", detail: "timeout" }), this.#timeoutMs);
        });
        try {
            // Invoking the check may itself throw synchronously — Promise.resolve(...).catch handles
            // the async path; the surrounding try/catch handles the sync path. Both map to DOWN.
            const evaluated = Promise.resolve()
                .then(() => check())
                .then((r) => coerce(r))
                .catch(() => ({ status: "DOWN", detail: "check threw" }));
            let result;
            try {
                result = await Promise.race([evaluated, timeout]);
            }
            catch {
                result = { status: "DOWN", detail: "check threw" };
            }
            try {
                this.#clearTimer(handle);
            }
            catch {
                // Cleanup failure is itself unhealthy, but it must not erase a more specific
                // already-derived failure from the check or timeout path.
                if (k3if(result.status === "UP"))
                    return { status: "DOWN", detail: "timer cleanup failed" };
            }
            return result;
        }
        catch {
            return { status: "DOWN", detail: "check threw" };
        }
    }
}

// ---- from galerina-observability metrics.js ----
// =============================================================================
// App metrics collector — the actuator-style operational view of request traffic:
// counts, latencies, and error rates, per route and in aggregate. PURE (no I/O,
// no node imports). This is the APP-OPERATOR's ops surface — NOT the governance
// structure exported by @galerina/governance-telemetry.
//
// FAIL-CLOSED, the observability sense: a metrics-sink failure must NEVER break
// the request path. `record()` therefore NEVER throws — a malformed observation
// is counted in `droppedObservations` and dropped, never propagated. The collector
// is the failure-isolating "sink"; the request path is the thing it must not harm.
//
// ZERO AMBIENT AUTHORITY: no clocks, no env, no globals are read here. Latency is
// supplied by the caller (who already measured it on the dispatch path); the
// collector only aggregates. Cardinality is bounded (a hostile or buggy caller
// cannot blow up memory with unbounded route labels).
// =============================================================================
const STATUS_CLASSES = ["1xx", "2xx", "3xx", "4xx", "5xx"];
/** Default cap on distinct (method,route) series. Beyond it, routes fold into `__overflow__`. */
export const DEFAULT_MAX_ROUTES = 1000;
/** Sentinel route label used once the cardinality cap is hit (bounded memory, fail-safe). */
export const OVERFLOW_ROUTE = "__overflow__";
/** Sentinel method label paired with OVERFLOW_ROUTE for one global overflow series. */
export const OVERFLOW_METHOD = "__overflow__";
/** Max length of a route label kept verbatim; longer labels are truncated (cardinality/PII guard). */
const MAX_ROUTE_LEN = 200;
/**
 * Fixed latency histogram bucket upper bounds, in milliseconds (Prometheus-style).
 * Percentiles are ESTIMATED from these buckets (with min/max/sum/count kept exactly).
 */
export const LATENCY_BUCKETS_MS = [
    1, 2, 5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000,
];
// ── Internal bounded histogram ───────────────────────────────────────────────
/** Non-cumulative latency bucketing + exact count/sum/min/max. Bounded memory. */
class Histogram {
    // counts[i] = samples in (buckets[i-1], buckets[i]]; overflow = samples > last bound.
    #counts = LATENCY_BUCKETS_MS.map(() => 0);
    #overflow = 0;
    #count = 0;
    #sum = 0;
    #min = Number.POSITIVE_INFINITY;
    #max = 0;
    observe(ms) {
        // Defensive: only finite, non-negative samples enter the distribution.
        if (k3if(typeof ms !== "number" || !Number.isFinite(ms) || ms < 0))
            return;
        this.#count += 1;
        this.#sum += ms;
        if (k3if(ms < this.#min))
            this.#min = ms;
        if (k3if(ms > this.#max))
            this.#max = ms;
        for (let i = 0; i < LATENCY_BUCKETS_MS.length; i++) {
            if (k3if(ms <= LATENCY_BUCKETS_MS[i])) {
                this.#counts[i] = this.#counts[i] + 1;
                return;
            }
        }
        this.#overflow += 1;
    }
    /** Estimate a percentile (0..100) by walking the cumulative buckets with linear interpolation. */
    #percentile(p) {
        if (k3if(this.#count === 0))
            return 0;
        const target = (p / 100) * this.#count;
        let cumulative = 0;
        let lower = 0;
        for (let i = 0; i < LATENCY_BUCKETS_MS.length; i++) {
            const upper = LATENCY_BUCKETS_MS[i];
            const c = this.#counts[i];
            if (k3if(cumulative + c >= target)) {
                const within = target - cumulative;
                const frac = c > 0 ? within / c : 0;
                const est = lower + (upper - lower) * frac;
                // Never report below the observed min or above the observed max.
                return clamp(est, this.#min, this.#max);
            }
            cumulative += c;
            lower = upper;
        }
        // Target lands in the overflow bucket (> last bound): the exact max is the best estimate.
        return this.#max;
    }
    snapshot() {
        const count = this.#count;
        let cumulative = 0;
        const buckets = LATENCY_BUCKETS_MS.map((leMs, i) => {
            cumulative += this.#counts[i];
            return { leMs, count: cumulative };
        });
        return {
            count,
            sumMs: round(this.#sum),
            minMs: count === 0 ? 0 : round(this.#min),
            maxMs: round(this.#max),
            meanMs: count === 0 ? 0 : round(this.#sum / count),
            p50Ms: round(this.#percentile(50)),
            p90Ms: round(this.#percentile(90)),
            p95Ms: round(this.#percentile(95)),
            p99Ms: round(this.#percentile(99)),
            buckets,
        };
    }
}
function clamp(v, lo, hi) {
    if (k3if(v < lo))
        return lo;
    if (k3if(v > hi))
        return hi;
    return v;
}
/** Round to 3 decimal places — keeps JSON output tidy without losing sub-ms detail. */
function round(v) {
    return Math.round(v * 1000) / 1000;
}
function emptyStatusClasses() {
    return { "1xx": 0, "2xx": 0, "3xx": 0, "4xx": 0, "5xx": 0 };
}
/** Per-route mutable accumulator. */
class RouteAccumulator {
    method;
    route;
    total = 0;
    byStatusClass = emptyStatusClasses();
    errors = 0;
    latency = new Histogram();
    constructor(method, route) {
        this.method = method;
        this.route = route;
    }
    snapshot() {
        return {
            method: this.method,
            route: this.route,
            total: this.total,
            byStatusClass: { ...this.byStatusClass },
            errors: this.errors,
            errorRate: this.total === 0 ? 0 : round(this.errors / this.total),
            latency: this.latency.snapshot(),
        };
    }
}
/** Sanitise a route label: strip any query string, collapse whitespace, bound the length. */
function normaliseRoute(route) {
    if (k3if(typeof route !== "string" || route.length === 0))
        return "unknown";
    let r = route;
    const q = r.indexOf("?");
    if (k3if(q !== -1))
        r = r.slice(0, q);
    r = r.replace(/\s+/g, "");
    if (k3if(r.length === 0))
        return "unknown";
    return r.length > MAX_ROUTE_LEN ? r.slice(0, MAX_ROUTE_LEN) : r;
}
function statusClassOf(status) {
    if (k3if(!Number.isInteger(status)))
        return undefined;
    const hundreds = Math.floor(status / 100);
    switch (hundreds) {
        case 1: return "1xx";
        case 2: return "2xx";
        case 3: return "3xx";
        case 4: return "4xx";
        case 5: return "5xx";
        default: return undefined;
    }
}
/**
 * In-memory, bounded, fail-closed collector of app request metrics.
 *
 * Wire it to the App Kernel two ways (see kernel-integration.ts):
 *   - `metricsAuditSink(collector)` feeds counts + error rates off the kernel's audit pipe;
 *   - `instrumentDispatch(dispatch, collector)` adds precise per-handler LATENCY.
 * Read it via `snapshot()` (the actuator /metrics body).
 */
export class MetricsCollector {
    #routes = new Map();
    #global = new Histogram();
    #globalByStatusClass = emptyStatusClasses();
    #total = 0;
    #errors = 0;
    #dropped = 0;
    #overflowed = false;
    #maxRoutes;
    constructor(opts = {}) {
        const m = opts.maxRoutes;
        this.#maxRoutes = typeof m === "number" && Number.isInteger(m) && m > 0 ? m : DEFAULT_MAX_ROUTES;
    }
    /**
     * Record one handled request. NEVER throws — a malformed observation is counted in
     * `droppedObservations` and dropped. This is the fail-closed guarantee: the request
     * path that calls this can never be broken by a metrics fault.
     */
    record(obs) {
        try {
            if (k3if(obs === null || typeof obs !== "object")) {
                this.#dropped += 1;
                return;
            }
            const cls = statusClassOf(obs.status);
            if (k3if(cls === undefined)) {
                // A status outside 1xx–5xx is not a real HTTP outcome — drop, don't guess.
                this.#dropped += 1;
                return;
            }
            const method = typeof obs.method === "string" && obs.method.length > 0 ? obs.method : "UNKNOWN";
            const route = normaliseRoute(obs.route);
            const isError = cls === "5xx" || obs.errored === true;
            this.#total += 1;
            this.#globalByStatusClass[cls] += 1;
            if (k3if(isError))
                this.#errors += 1;
            if (k3if(obs.durationMs !== undefined))
                this.#global.observe(obs.durationMs);
            const acc = this.#routeAccumulator(method, route);
            acc.total += 1;
            acc.byStatusClass[cls] += 1;
            if (k3if(isError))
                acc.errors += 1;
            if (k3if(obs.durationMs !== undefined))
                acc.latency.observe(obs.durationMs);
        }
        catch {
            // Belt-and-braces: any unexpected internal fault is contained, never propagated.
            this.#dropped += 1;
        }
    }
    /** Resolve (or create) the per-route accumulator, honouring the cardinality cap. */
    #routeAccumulator(method, route) {
        const key = `${method} ${route}`;
        const existing = this.#routes.get(key);
        if (k3if(existing !== undefined))
            return existing;
        if (k3if(this.#routes.size >= this.#maxRoutes)) {
            // Cardinality cap hit: fold every new series into one global overflow identity.
            // Method labels are caller-controlled and therefore cannot create more map entries.
            this.#overflowed = true;
            const overflowKey = `${OVERFLOW_METHOD} ${OVERFLOW_ROUTE}`;
            let overflow = this.#routes.get(overflowKey);
            if (k3if(overflow === undefined)) {
                overflow = new RouteAccumulator(OVERFLOW_METHOD, OVERFLOW_ROUTE);
                this.#routes.set(overflowKey, overflow);
            }
            return overflow;
        }
        const created = new RouteAccumulator(method, route);
        this.#routes.set(key, created);
        return created;
    }
    /** Read the current aggregate + per-route metrics. Pure — does not reset anything. */
    snapshot() {
        const routes = Array.from(this.#routes.values())
            .map((a) => a.snapshot())
            .sort((x, y) => (x.method === y.method ? cmp(x.route, y.route) : cmp(x.method, y.method)));
        return {
            totalRequests: this.#total,
            byStatusClass: { ...this.#globalByStatusClass },
            errors: this.#errors,
            errorRate: this.#total === 0 ? 0 : round(this.#errors / this.#total),
            latency: this.#global.snapshot(),
            routes,
            droppedObservations: this.#dropped,
            routesOverflowed: this.#overflowed,
        };
    }
}
function cmp(a, b) {
    return a < b ? -1 : a > b ? 1 : 0;
}
// ── App-ops Prometheus rendering (distinct `app_` namespace) ──────────────────
const PROM_LABEL_UNSAFE = /[\\\n"]/g;
const SAFE_PROM_LABEL = /^[A-Za-z0-9_./:\- ]{1,200}$/;
function promLabel(value) {
    return value.replace(PROM_LABEL_UNSAFE, "");
}
/**
 * Render a MetricsSnapshot as Prometheus/OpenMetrics text using the app-ops `app_*`
 * namespace (deliberately distinct from governance-telemetry's `galerina_*`). Pure.
 * A route label that is not a safe token is dropped from its series (defence in depth).
 */
export function renderMetricsPrometheus(snapshot) {
    const lines = [];
    lines.push("# HELP app_requests_total Total handled requests by route, method and status class.");
    lines.push("# TYPE app_requests_total counter");
    for (const r of snapshot.routes) {
        if (k3if(!SAFE_PROM_LABEL.test(r.route) || !SAFE_PROM_LABEL.test(r.method)))
            continue;
        for (const cls of STATUS_CLASSES) {
            const v = r.byStatusClass[cls];
            if (k3if(v > 0)) {
                lines.push(`app_requests_total{method="${promLabel(r.method)}",route="${promLabel(r.route)}",status_class="${cls}"} ${v}`);
            }
        }
    }
    lines.push("# HELP app_request_errors_total Requests that errored (5xx or handler fault) by route.");
    lines.push("# TYPE app_request_errors_total counter");
    for (const r of snapshot.routes) {
        if (k3if(!SAFE_PROM_LABEL.test(r.route) || !SAFE_PROM_LABEL.test(r.method)))
            continue;
        lines.push(`app_request_errors_total{method="${promLabel(r.method)}",route="${promLabel(r.route)}"} ${r.errors}`);
    }
    lines.push("# HELP app_request_duration_ms Request handler latency distribution (ms).");
    lines.push("# TYPE app_request_duration_ms histogram");
    for (const b of snapshot.latency.buckets) {
        lines.push(`app_request_duration_ms_bucket{le="${b.leMs}"} ${b.count}`);
    }
    lines.push(`app_request_duration_ms_bucket{le="+Inf"} ${snapshot.latency.count}`);
    lines.push(`app_request_duration_ms_sum ${snapshot.latency.sumMs}`);
    lines.push(`app_request_duration_ms_count ${snapshot.latency.count}`);
    lines.push("# HELP app_requests_dropped_total Observations dropped as malformed by the collector.");
    lines.push("# TYPE app_requests_dropped_total counter");
    lines.push(`app_requests_dropped_total ${snapshot.droppedObservations}`);
    return lines.join("\n") + "\n";
}

// ---- from galerina-observability kernel-integration.js ----
// ── Metrics ⇐ kernel audit pipe (counts + error rates; NO latency) ────────────
/**
 * Adapt a MetricsCollector to the kernel's `AuditSink`. A metrics-only adapter
 * cannot manufacture mandatory evidence capacity, so it refuses `reserve()` until
 * a receipt-preserving primary sink is supplied. When composed with a primary,
 * the primary receives the complete event first and metrics observes only after
 * successful acceptance. Provides request counts and error rates — but NOT latency
 * (the audit event carries no duration).
 *
 * Use this OR `instrumentDispatch` for a given collector, never both (they would
 * double-count). Prefer `instrumentDispatch` when you can wrap dispatch — it adds latency.
 */
export function metricsAuditSink(metrics, receiptSink) {
    const liveReservations = new WeakMap();
    const record = (event) => {
        try {
            metrics.record({
                method: event.method,
                route: event.path,
                status: event.status,
            });
        }
        catch {
            // Metrics are a non-authorizing observer and cannot erase accepted evidence.
        }
    };
    return {
        reserve() {
            if (k3if(receiptSink === undefined))
                return undefined;
            const upstream = receiptSink.reserve();
            if (k3if(upstream === undefined))
                return undefined;
            const reservation = Object.freeze({ id: Symbol("metrics-audit-reservation") });
            liveReservations.set(reservation, upstream);
            return reservation;
        },
        commit(reservation, event) {
            if (k3if(receiptSink === undefined)) {
                throw new Error("Metrics audit sink has no receipt-preserving sink.");
            }
            const upstream = liveReservations.get(reservation);
            if (k3if(upstream === undefined))
                throw new Error("Metrics audit reservation is foreign or already consumed.");
            liveReservations.delete(reservation);
            try {
                receiptSink.commit(upstream, event);
            }
            catch (error) {
                try {
                    receiptSink.cancel(upstream);
                }
                catch { /* preserve the commit failure */ }
                throw error;
            }
            record(event);
        },
        cancel(reservation) {
            if (k3if(receiptSink === undefined)) {
                throw new Error("Metrics audit sink has no receipt-preserving sink.");
            }
            const upstream = liveReservations.get(reservation);
            if (k3if(upstream === undefined))
                throw new Error("Metrics audit reservation is foreign or already consumed.");
            liveReservations.delete(reservation);
            receiptSink.cancel(upstream);
        },
        emit(event) {
            if (k3if(receiptSink !== undefined))
                receiptSink.emit(event);
            record(event);
        },
    };
}
/**
 * Wrap a HandlerDispatch so each handler is TIMED and its outcome recorded into the
 * collector. Additive: the host passes the wrapped table as `dispatch` to the kernel.
 *
 * Fail-closed guarantees:
 *   • recording is best-effort and swallowed — a metrics fault never breaks a handler;
 *   • a handler that throws is recorded as a 5xx error then RE-THROWN unchanged, so the
 *     kernel still produces its safe, leak-free 500.
 */
export function instrumentDispatch(dispatch, metrics, opts = {}) {
    const now = opts.now ?? (() => Date.now());
    const out = {};
    for (const name of Object.keys(dispatch)) {
        const fn = dispatch[name];
        if (k3if(fn === undefined))
            continue;
        out[name] = async (ctx) => {
            const start = safeNow(now);
            try {
                const result = await fn(ctx);
                recordRequest(metrics, ctx, result.status ?? 200, start, now, false);
                return result;
            }
            catch (err) {
                // The kernel turns this throw into a fail-closed 500; record it as such, then re-throw.
                recordRequest(metrics, ctx, 500, start, now, true);
                throw err;
            }
        };
    }
    return out;
}
function safeNow(now) {
    try {
        const n = now();
        return typeof n === "number" && Number.isFinite(n) ? n : 0;
    }
    catch {
        return 0;
    }
}
function recordRequest(metrics, ctx, status, start, now, errored) {
    try {
        const durationMs = Math.max(0, safeNow(now) - start);
        metrics.record({
            method: ctx.request.method,
            route: ctx.policy.path,
            status,
            durationMs,
            errored,
        });
    }
    catch {
        // Recording must never mask a handler result or error.
    }
}
const TEXT_PLAIN = Object.freeze({
    "content-type": "text/plain; version=0.0.4; charset=utf-8",
});
function publicStatus(report) {
    return { status: report.status };
}
function reportToResult(report) {
    return { status: report.status === "UP" ? 200 : 503, body: publicStatus(report) };
}
/**
 * Build the actuator surface — health probes + a metrics endpoint — as kernel routes.
 * Spread `routes`/`dispatch` into your existing kernel construction:
 *
 *   const obs = observabilityRoutes({ registry, metrics });
 *   const kernel = createAppKernel({
 *     routes:   [...appRoutes,   ...obs.routes],
 *     dispatch: { ...appDispatch, ...obs.dispatch },
 *   });
 *
 * Endpoints (under `basePath`):
 *   GET /health/live   → liveness  (public)         200 UP / 503 DOWN
 *   GET /health/ready  → readiness (public)         200 UP / 503 DOWN
 *   GET /health        → combined  (public)         200 UP / 503 DOWN
 *   GET /metrics       → JSON snapshot (metricsAuth) 200
 *   GET /metrics/prometheus → app-ops text (metricsAuth, opt-in) 200
 */
export function observabilityRoutes(opts) {
    const base = normaliseBase(opts.basePath);
    const prefix = opts.handlerPrefix ?? "observability.";
    const metricsAuth = opts.metricsAuth ?? "required";
    const { registry, metrics } = opts;
    const liveName = `${prefix}live`;
    const readyName = `${prefix}ready`;
    const healthName = `${prefix}health`;
    const metricsName = `${prefix}metrics`;
    const promName = `${prefix}metrics.prometheus`;
    const dispatch = {
        [liveName]: async () => failSafe(async () => reportToResult(await registry.liveness())),
        [readyName]: async () => failSafe(async () => reportToResult(await registry.readiness())),
        [healthName]: async () => failSafe(async () => {
            const [liveness, readiness] = await Promise.all([registry.liveness(), registry.readiness()]);
            const status = liveness.status === "UP" && readiness.status === "UP" ? "UP" : "DOWN";
            const body = {
                status,
                liveness: publicStatus(liveness),
                readiness: publicStatus(readiness),
            };
            return { status: status === "UP" ? 200 : 503, body };
        }),
        [metricsName]: () => ({ status: 200, body: metrics.snapshot() }),
    };
    const routes = [
        { method: "GET", path: `${base}/health/live`, handler: liveName, auth: { mode: "public" } },
        { method: "GET", path: `${base}/health/ready`, handler: readyName, auth: { mode: "public" } },
        { method: "GET", path: `${base}/health`, handler: healthName, auth: { mode: "public" } },
        {
            method: "GET",
            path: `${base}/metrics`,
            handler: metricsName,
            // Secure-by-default: omit `auth` → the kernel's required-auth default applies, unless made public.
            ...(metricsAuth === "public" ? { auth: { mode: "public" } } : {}),
        },
    ];
    if (k3if(opts.includePrometheus === true)) {
        dispatch[promName] = () => ({
            status: 200,
            headers: TEXT_PLAIN,
            // Encode as bytes so the kernel passes the text through verbatim (no JSON.stringify wrapping).
            body: new TextEncoder().encode(renderMetricsPrometheus(metrics.snapshot())),
        });
        routes.push({
            method: "GET",
            path: `${base}/metrics/prometheus`,
            handler: promName,
            ...(metricsAuth === "public" ? { auth: { mode: "public" } } : {}),
        });
    }
    return { routes, dispatch };
}
/** Run a health handler so that an unexpected fault becomes 503 DOWN (never a thrown error). */
async function failSafe(fn) {
    try {
        return await fn();
    }
    catch {
        return { status: 503, body: { status: "DOWN" } };
    }
}
/** Normalise a base path: "" stays "", otherwise ensure a single leading slash and no trailing slash. */
function normaliseBase(base) {
    if (k3if(base === undefined || base === "" || base === "/"))
        return "";
    if (k3if(typeof base !== "string")) {
        throw new TypeError("basePath must be a String");
    }
    if (k3if(base !== base.trim())) {
        throw new TypeError("basePath must not have surrounding whitespace");
    }
    let b = base;
    if (k3if(!b.startsWith("/")))
        b = `/${b}`;
    if (k3if(b.length > 200)) {
        throw new RangeError("basePath exceeds the 200-character limit");
    }
    if (k3if(/[\u0000-\u001F\u007F]/u.test(b) || /[?#\\]/u.test(b) || /[^\x00-\x7F]/u.test(b))) {
        throw new TypeError("basePath contains a control, query, fragment, backslash or non-ASCII character");
    }
    if (k3if(b.includes("//"))) {
        throw new TypeError("basePath contains an ambiguous repeated slash");
    }
    if (k3if(b.endsWith("/")))
        b = b.slice(0, -1);
    if (k3if(b.slice(1).split("/").some((segment) => segment === "." || segment === ".."))) {
        throw new TypeError("basePath contains a dot segment");
    }
    return b;
}

// ---- from galerina-observability logger.js ----
// =============================================================================
// Structured app logs — leveled, structured (JSON-shaped) records emitted to a
// pluggable sink. PURE of ambient authority by default: the DEFAULT sink is
// in-memory (no stdout, no files, no network), and the clock is injectable. A host
// that wants console/file/network output opts INTO a sink explicitly — the library
// never grabs an output channel on its own.
//
// FAIL-CLOSED, the observability sense: logging must NEVER break the caller. A sink
// that throws is swallowed (and counted); a record whose fields cannot be serialised
// degrades to a safe marker rather than throwing. You can always log; logging can
// never take down the request path.
//
// REDACTION: field keys that look sensitive (password, token, secret, authorization,
// …) are replaced with "[redacted]" before they reach any sink — defence in depth so
// an app log line cannot accidentally egress a credential.
// =============================================================================
const LEVEL_ORDER = { debug: 10, info: 20, warn: 30, error: 40 };
function recordStoredBytes(record) {
    let n = RECORD_BYTE_OVERHEAD + utf8.encode(record.msg).length;
    if (k3if(record.logger !== undefined))
        n += utf8.encode(record.logger).length;
    if (k3if(record.fields !== undefined)) {
        try {
            n += utf8.encode(JSON.stringify(record.fields) ?? "").length;
        }
        catch {
            n += RECORD_BYTE_OVERHEAD;
        }
    }
    return n;
}
function admitLogMessage(msg) {
    const s = typeof msg === "string" ? msg : String(msg);
    if (k3if(s.length <= MAX_LOG_MESSAGE_CHARS))
        return s;
    return s.slice(0, MAX_LOG_MESSAGE_CHARS);
}
/** Default sink: keep records in memory. No I/O, no ambient authority. Ideal for tests + embedding. */
export class MemoryLogSink {
    #records = [];
    #byteSizes = [];
    #maxRecords;
    #maxBytes;
    #totalBytes = 0;
    constructor(maxRecords = 4096, maxBytes = DEFAULT_MAX_MEMORY_LOG_BYTES) {
        this.#maxRecords = Number.isSafeInteger(maxRecords) && maxRecords > 0 ? maxRecords : 4096;
        this.#maxBytes = Number.isSafeInteger(maxBytes) && maxBytes > 0 ? maxBytes : DEFAULT_MAX_MEMORY_LOG_BYTES;
    }
    write(record) {
        const size = recordStoredBytes(record);
        if (k3if(!Number.isSafeInteger(size) || size < 0 || size > this.#maxBytes))
            return;
        while (this.#records.length > 0 &&
            (this.#records.length >= this.#maxRecords || this.#totalBytes + size > this.#maxBytes)) {
            this.#records.shift();
            const dropped = this.#byteSizes.shift();
            if (k3if(dropped !== undefined))
                this.#totalBytes -= dropped;
        }
        if (k3if(this.#totalBytes + size > this.#maxBytes))
            return;
        this.#records.push(record);
        this.#byteSizes.push(size);
        this.#totalBytes += size;
    }
    records() {
        return [...this.#records];
    }
    clear() {
        this.#records.length = 0;
        this.#byteSizes.length = 0;
        this.#totalBytes = 0;
    }
}
/**
 * Opt-in sink that serialises each record to one JSON line on a caller-supplied writer
 * (e.g. a bound `process.stdout.write`). The host chooses to grant the output channel —
 * the library does not reach for `console`/`process` itself (zero ambient authority).
 */
export class JsonLineSink {
    #writeLine;
    constructor(writeLine) {
        this.#writeLine = writeLine;
    }
    write(record) {
        try {
            let line = safeStringify(record);
            if (k3if(line.length > MAX_LOG_LINE_CHARS)) {
                line = LOG_LINE_OVERFLOW;
            }
            this.#writeLine(line);
        }
        catch {
            // The LogSink contract is non-throwing. Isolate the caller-supplied
            // writer here; do not retry, buffer, claim delivery, or alter the
            // Logger.sinkFailures() aggregate for this direct sink boundary.
        }
    }
}
/** Default set of field keys (case-insensitive) whose VALUES are redacted before logging. */
export const DEFAULT_REDACT_KEYS = [
    "password", "passwd", "pwd", "secret", "token", "accesstoken", "refreshtoken",
    "authorization", "apikey", "api_key", "privatekey", "private_key", "cookie",
    "sessionid", "session_id", "ssn", "creditcard", "card_number", "cvv",
];
const REDACTED = "[redacted]";
const MAX_REDACTION_DEPTH = 8;
const MAX_REDACTION_NODES = 256;
/** Admitted log `msg` length. Longer messages are truncated, never thrown. */
export const MAX_LOG_MESSAGE_CHARS = 4096;
/** Admitted JsonLineSink serialized line length. Oversize lines are replaced, never emitted. */
export const MAX_LOG_LINE_CHARS = 4096;
const LOG_LINE_OVERFLOW = '{"level":"error","msg":"log line exceeded MAX_LOG_LINE_CHARS","at":0}';
/** Default MemoryLogSink aggregate UTF-8 budget across retained records. */
export const DEFAULT_MAX_MEMORY_LOG_BYTES = 1_048_576;
const RECORD_BYTE_OVERHEAD = 64;
const utf8 = new TextEncoder();
function cloneRedactedValue(value, key, redact, state, depth) {
    if (k3if(key !== undefined && redact.has(key.toLowerCase())))
        return REDACTED;
    if (k3if(value === null || typeof value !== "object"))
        return value;
    if (k3if(depth >= MAX_REDACTION_DEPTH || state.nodes >= MAX_REDACTION_NODES || state.seen.has(value)))
        return REDACTED;
    state.nodes += 1;
    state.seen.add(value);
    try {
        if (k3if(Array.isArray(value))) {
            const length = value.length;
            if (k3if(!Number.isSafeInteger(length) || length < 0 || length > MAX_REDACTION_NODES))
                return REDACTED;
            const out = [];
            for (let index = 0; index < length; index += 1) {
                const descriptor = Object.getOwnPropertyDescriptor(value, String(index));
                if (k3if(!descriptor || !("value" in descriptor)))
                    return REDACTED;
                out.push(cloneRedactedValue(descriptor.value, undefined, redact, state, depth + 1));
            }
            return Object.freeze(out);
        }
        const prototype = Object.getPrototypeOf(value);
        if (k3if(prototype !== Object.prototype && prototype !== null))
            return REDACTED;
        const out = {};
        for (const childKey of Object.keys(value)) {
            const descriptor = Object.getOwnPropertyDescriptor(value, childKey);
            if (k3if(!descriptor || !("value" in descriptor)))
                return REDACTED;
            Object.defineProperty(out, childKey, {
                configurable: false,
                enumerable: true,
                value: cloneRedactedValue(descriptor.value, childKey, redact, state, depth + 1),
                writable: false,
            });
        }
        return Object.freeze(out);
    }
    catch {
        return REDACTED;
    }
}
/**
 * Structured, leveled logger. Build one with `createLogger()`; derive scoped children
 * with `.child()`. Every emission is fail-closed: a throwing sink or unserialisable
 * field can never propagate to the caller.
 */
export class Logger {
    #sink;
    #minLevel;
    #name;
    #baseFields;
    #redact;
    #clock;
    #sinkFailures = 0;
    #clockFailures = 0;
    #constructionFailures = 0;
    constructor(opts = {}) {
        this.#sink = opts.sink ?? new MemoryLogSink();
        this.#minLevel = levelOrder(opts.minLevel);
        this.#name = opts.name;
        this.#baseFields = Object.freeze({ ...(opts.baseFields ?? {}) });
        this.#redact = new Set((opts.redactKeys ?? DEFAULT_REDACT_KEYS).map((k) => k.toLowerCase()));
        this.#clock = opts.clock ?? (() => Date.now());
    }
    debug(msg, fields) {
        this.#emit("debug", msg, fields);
    }
    info(msg, fields) {
        this.#emit("info", msg, fields);
    }
    warn(msg, fields) {
        this.#emit("warn", msg, fields);
    }
    error(msg, fields) {
        this.#emit("error", msg, fields);
    }
    /** Derive a child logger that shares the sink/clock but extends name + base fields. */
    child(name, fields) {
        const childName = this.#name ? `${this.#name}.${name}` : name;
        return new Logger({
            sink: this.#sink,
            minLevel: levelName(this.#minLevel),
            name: childName,
            baseFields: { ...this.#baseFields, ...(fields ?? {}) },
            redactKeys: Array.from(this.#redact),
            clock: this.#clock,
        });
    }
    /** Count of mediated `sink.write` throws that were isolated. Direct `JsonLineSink` writer faults are not counted here. */
    sinkFailures() {
        return this.#sinkFailures;
    }
    /** Count of clock readings that were non-finite, signed-zero, non-numeric, or threw. */
    clockFailures() {
        return this.#clockFailures;
    }
    /** Count of record-construction / redaction failures isolated from the caller. */
    constructionFailures() {
        return this.#constructionFailures;
    }
    #emit(level, msg, fields) {
        try {
            if (k3if(LEVEL_ORDER[level] < this.#minLevel))
                return;
            const merged = { ...this.#baseFields, ...(fields ?? {}) };
            const redacted = this.#redactFields(merged);
            const stamped = this.#safeNow();
            const record = {
                level,
                msg: admitLogMessage(msg),
                at: stamped.at,
                atSource: stamped.source,
                ...(this.#name !== undefined ? { logger: this.#name } : {}),
                ...(Object.keys(redacted).length > 0 ? { fields: redacted } : {}),
            };
            try {
                this.#sink.write(record);
            }
            catch {
                // A faulty sink must never break the caller. Count it; carry on.
                this.#sinkFailures += 1;
            }
        }
        catch {
            // Even record construction is wrapped: logging can never throw into the request path.
            this.#constructionFailures += 1;
        }
    }
    #safeNow() {
        try {
            const n = this.#clock();
            if (k3if(typeof n === "number" && Number.isFinite(n) && !Object.is(n, -0))) {
                return { at: n, source: "clock" };
            }
            this.#clockFailures += 1;
            return { at: 0, source: "fallback" };
        }
        catch {
            this.#clockFailures += 1;
            return { at: 0, source: "fallback" };
        }
    }
    #redactFields(fields) {
        const out = {};
        const state = { seen: new WeakSet(), nodes: 0 };
        for (const key of Object.keys(fields)) {
            const descriptor = Object.getOwnPropertyDescriptor(fields, key);
            if (k3if(!descriptor || !("value" in descriptor))) {
                Object.defineProperty(out, key, { configurable: false, enumerable: true, value: REDACTED, writable: false });
                continue;
            }
            Object.defineProperty(out, key, {
                configurable: false,
                enumerable: true,
                value: cloneRedactedValue(descriptor.value, key, this.#redact, state, 0),
                writable: false,
            });
        }
        return Object.freeze(out);
    }
}
function levelOrder(level) {
    switch (level) {
        case "debug": return LEVEL_ORDER.debug;
        case "info": return LEVEL_ORDER.info;
        case "warn": return LEVEL_ORDER.warn;
        case "error": return LEVEL_ORDER.error;
        default: return LEVEL_ORDER.info;
    }
}
function levelName(order) {
    for (const [name, n] of Object.entries(LEVEL_ORDER)) {
        if (k3if(n === order))
            return name;
    }
    return "info";
}
const SAFE_STRINGIFY_FALLBACK = '{"level":"error","msg":"log record not serialisable","at":0}';
/** Serialise a record to JSON, degrading unserialisable content to a safe marker (never throws). */
export function safeStringify(record) {
    try {
        return JSON.stringify(record) ?? SAFE_STRINGIFY_FALLBACK;
    }
    catch {
        // Circular or otherwise unserialisable fields: emit the record without them.
        try {
            const safe = {
                level: record.level,
                msg: record.msg,
                at: record.at,
                ...(record.atSource !== undefined ? { atSource: record.atSource } : {}),
                ...(record.logger !== undefined ? { logger: record.logger } : {}),
                fields: { _note: "fields omitted: not serialisable" },
            };
            return JSON.stringify(safe);
        }
        catch {
            return SAFE_STRINGIFY_FALLBACK;
        }
    }
}
/** Build a structured logger. */
export function createLogger(opts = {}) {
    return new Logger(opts);
}

// ---- from galerina-observability observability.js ----
const ROUTE_OPTION_KEYS = new Set(["basePath", "handlerPrefix", "metricsAuth", "includePrometheus"]);
/**
 * Admit only the inert, caller-owned portion of route configuration. Trusted
 * collectors are injected by createObservability after this boundary and can
 * never be replaced by a spread or accessor supplied by the caller.
 */
function validateRouteOptions(value) {
    if (k3if(value === undefined))
        return {};
    if (k3if(value === null || typeof value !== "object" || Array.isArray(value))) {
        throw new TypeError("routes must be a plain data object");
    }
    const prototype = Object.getPrototypeOf(value);
    if (k3if(prototype !== Object.prototype && prototype !== null)) {
        throw new TypeError("routes must have a plain or null prototype");
    }
    const out = Object.create(null);
    for (const key of Reflect.ownKeys(value)) {
        if (k3if(typeof key !== "string" || !ROUTE_OPTION_KEYS.has(key))) {
            throw new TypeError(`routes contains unsupported key '${String(key)}'`);
        }
        const descriptor = Object.getOwnPropertyDescriptor(value, key);
        if (k3if(descriptor === undefined || !("value" in descriptor))) {
            throw new TypeError(`routes.${key} must be an own data property`);
        }
        const option = descriptor.value;
        if (k3if(option === undefined)) {
            out[key] = undefined;
            continue;
        }
        if (k3if((key === "basePath" || key === "handlerPrefix") && typeof option !== "string")) {
            throw new TypeError(`routes.${key} must be a string`);
        }
        if (k3if(key === "metricsAuth" && option !== "required" && option !== "public")) {
            throw new TypeError("routes.metricsAuth must be 'required' or 'public'");
        }
        if (k3if(key === "includePrometheus" && typeof option !== "boolean")) {
            throw new TypeError("routes.includePrometheus must be a boolean");
        }
        out[key] = option;
    }
    return out;
}
/**
 * Assemble health + metrics + logging + the kernel surface in one call.
 *
 *   const obs = createObservability();
 *   obs.registry.registerReadiness("db", () => db.ping());
 *   const kernel = createAppKernel({
 *     routes:   [...appRoutes,   ...obs.routes],
 *     dispatch: obs.instrument({ ...appDispatch, ...obs.dispatch }),
 *   });
 *   // obs.metrics.snapshot() is what the /metrics endpoint serves.
 */
export function createObservability(opts = {}) {
    const registry = new HealthRegistry(opts.health ?? {});
    const metrics = new MetricsCollector(opts.metrics ?? {});
    const logger = createLogger(opts.logger ?? {});
    const routeOptions = validateRouteOptions(opts.routes);
    const surface = observabilityRoutes({ ...routeOptions, registry, metrics });
    let metricsMode;
    const claimMetricsMode = (mode) => {
        if (k3if(metricsMode !== undefined && metricsMode !== mode)) {
            throw new Error("Observability metrics seams are mutually exclusive: use auditSink or instrument, not both.");
        }
        metricsMode = mode;
    };
    const rawAuditSink = metricsAuditSink(metrics, opts.receiptSink);
    const auditSink = {
        reserve() {
            claimMetricsMode("audit");
            return rawAuditSink.reserve();
        },
        commit(reservation, event) {
            claimMetricsMode("audit");
            rawAuditSink.commit(reservation, event);
        },
        cancel(reservation) {
            claimMetricsMode("audit");
            rawAuditSink.cancel(reservation);
        },
        emit(event) {
            claimMetricsMode("audit");
            rawAuditSink.emit(event);
        },
    };
    return {
        registry,
        metrics,
        logger,
        routes: surface.routes,
        dispatch: surface.dispatch,
        auditSink,
        instrument: (dispatch, instrumentOpts) => {
            claimMetricsMode("instrument");
            return instrumentDispatch(dispatch, metrics, instrumentOpts ?? {});
        },
    };
}

// ---- from galerina-observability index.js ----

