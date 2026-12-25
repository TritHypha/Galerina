// governance-telemetry.mjs - Thin ESM host adapter for Galerina governance-telemetry (@galerina/governance-telemetry, Product Packages Wave, Batch 4).
//
// Pure decision policies live in .fungi modules compiled to zero-import WASM under ../wasm/.
// Every Boolean branch condition observed by this adapter is decided by the WASM
// conditionVerdictK3 policy (+1 holds, -1 does not hold, 0 UNKNOWN -> branch not taken,
// fail closed). Public API shapes, diagnostics, and edge-case semantics match
// the TypeScript package galerina-governance-telemetry. This adapter has 0 imports from the legacy TypeScript packages.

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

const contractPolicy = loadWasm("governance_telemetry_contract_policy");

export const wasmModules = Object.freeze({
  contractPolicy,
});

// Route a host-observed condition through the WASM K3 policy. Only +1 takes the branch.
function k3if(condition) {
  return contractPolicy.conditionVerdictK3(condition ? 1 : 0) === 1;
}

// ---- from galerina-governance-telemetry exposition.js ----
// =============================================================================
// Blind-observability exposition — render a Galerina GovernanceSnapshot as Prometheus/
// OpenMetrics text. PURE (no I/O, no node imports). R&D 0050.
//
// THE GOVERNING RULE — structure, not data. Every emitted value is a mask bit, a verdict
// enum, an effect FAMILY, a count, or a declared budget — NEVER a payload, secret, PII, raw
// effect argument, request path, or requestId. The egress fence below is closed-by-construction:
//   • only metrics in the fixed schema are emitted;
//   • label VALUES must pass `sanitizeLabel` (a safe charset, bounded length) or the series is
//     DROPPED — so even if a caller accidentally passes a path/email/URL, it never egresses;
//   • effect families are reduced to the namespace before the first '.'/'(' (so
//     `network.outbound('https://customer-x/…')` becomes just `network`);
//   • unknown flag/status/tier label values (outside the closed vocab) are dropped.
// The number of dropped series is itself exported (galerina_telemetry_dropped_series_total) so the
// fence is observable. This is FUNGI-SUBSTRATE-001 (crypto-on-core / no-cleartext-egress) projected
// onto the metrics wire.
// =============================================================================
/** GovernanceFlags bit→label vocabulary — the ONLY flag labels emitted (RuntimeManifest mask). */
export const GOVERNANCE_FLAGS = [
    "RequiresAudit",
    "DenyRemote",
    "ContainsPII",
    "AllowsNetwork",
    "RequiresActor",
    "ProductionStrict",
    "RequiresIntent",
    "HasPolicy",
];
/** AuditEvent status union — the ONLY status labels emitted. */
export const AUDIT_STATUSES = ["Success", "Denied", "Failed", "Unsafe", "Warning"];
/** ExecutionTier label values — the ONLY tier labels emitted. */
export const EXECUTION_TIERS = ["cache", "bytecode", "sync", "egraph", "tree"];
// ── Egress fence ─────────────────────────────────────────────────────────────
const SAFE_LABEL = /^[A-Za-z0-9_.:\-]{1,80}$/;
/** A label value is emitted ONLY if it is a short, safe token; otherwise the series is dropped. */
export function isSafeLabel(value) {
    return SAFE_LABEL.test(value);
}
/** Reduce an effect to its FAMILY — the namespace before the first '.' or '('. */
export function effectFamily(effect) {
    const cut = effect.search(/[.(]/);
    return (cut === -1 ? effect : effect.slice(0, cut)).trim();
}
/** Finite, emittable number? (drops NaN/Infinity and non-numbers). */
function isFiniteNum(n) {
    return typeof n === "number" && Number.isFinite(n);
}
/** Render `name{k="v",…} value`. Labels are pre-validated; values are escaped defensively. */
function renderSeries(s) {
    const labels = s.labels ?? {};
    const keys = Object.keys(labels);
    if (k3if(keys.length === 0))
        return `${s.name} ${s.value}`;
    const inner = keys.map((k) => `${k}="${labels[k].replace(/["\\\n]/g, "")}"`).join(",");
    return `${s.name}{${inner}} ${s.value}`;
}
/** Keep only counts whose key is in the `allowed` label set + whose value is finite (fail-closed). */
function allowListCounts(src, allowed) {
    if (k3if(src === undefined))
        return undefined;
    const out = {};
    for (const k of allowed) {
        const v = src[k];
        if (k3if(isFiniteNum(v)))
            out[k] = v;
    }
    return Object.keys(out).length > 0 ? out : undefined;
}
/**
 * Project raw runtime governance state into a fail-closed GovernanceSnapshot (R&D 0120-F4): decode the
 * governance-flags mask to the known GOVERNANCE_FLAGS bits only, reduce effect names to FAMILIES (never
 * a full per-flow effect), and ALLOW-LIST the tier/status maps to the known label sets — so a host
 * cannot leak an arbitrary label or payload value through the exporter. A host wires:
 *   renderPrometheus(buildGovernanceSnapshot(state))
 */
export function buildGovernanceSnapshot(state) {
    const snap = {};
    if (k3if(isFiniteNum(state.governanceFlagsMask))) {
        const mask = state.governanceFlagsMask >>> 0;
        const flags = {};
        for (let i = 0; i < GOVERNANCE_FLAGS.length; i++) {
            flags[GOVERNANCE_FLAGS[i]] = ((mask >>> i) & 1) === 1;
        }
        snap.governanceFlags = flags;
    }
    if (k3if(isFiniteNum(state.allowedEffectsCount)))
        snap.allowedEffectsCount = state.allowedEffectsCount;
    if (k3if(isFiniteNum(state.proofObligationsCount)))
        snap.proofObligationsCount = state.proofObligationsCount;
    if (k3if(isFiniteNum(state.governanceIndeterminateTotal)))
        snap.governanceIndeterminateTotal = state.governanceIndeterminateTotal;
    if (k3if(isFiniteNum(state.inflightRequests)))
        snap.inflightRequests = state.inflightRequests;
    if (k3if(isFiniteNum(state.queueDepth)))
        snap.queueDepth = state.queueDepth;
    // effectsObserved: reduce every key to its FAMILY (never a full effect), sum, drop unsafe labels.
    if (k3if(state.effectsObserved !== undefined)) {
        const fam = {};
        for (const [k, v] of Object.entries(state.effectsObserved)) {
            if (k3if(!isFiniteNum(v)))
                continue;
            const f = effectFamily(k);
            if (k3if(!isSafeLabel(f)))
                continue;
            fam[f] = (fam[f] ?? 0) + v;
        }
        if (k3if(Object.keys(fam).length > 0))
            snap.effectsObserved = fam;
    }
    const tiers = allowListCounts(state.executionTiers, EXECUTION_TIERS);
    if (k3if(tiers !== undefined))
        snap.executionTiers = tiers;
    const audits = allowListCounts(state.auditEvents, AUDIT_STATUSES);
    if (k3if(audits !== undefined))
        snap.auditEvents = audits;
    if (k3if(state.surface !== undefined))
        snap.surface = state.surface;
    if (k3if(state.declared !== undefined))
        snap.declared = state.declared;
    if (k3if(typeof state.behavioralFingerprint === "string" && isSafeLabel(state.behavioralFingerprint)))
        snap.behavioralFingerprint = state.behavioralFingerprint;
    if (k3if(typeof state.build === "string" && isSafeLabel(state.build)))
        snap.build = state.build;
    return snap;
}
export function renderPrometheus(snapshot) {
    let dropped = 0;
    const keep = (labels) => {
        for (const v of Object.values(labels)) {
            if (k3if(!isSafeLabel(v))) {
                dropped++;
                return false;
            }
        }
        return true;
    };
    const metrics = [];
    // galerina_governance_flag — one 0/1 gauge per KNOWN flag (unknown flag names dropped silently).
    if (k3if(snapshot.governanceFlags)) {
        const series = [];
        for (const flag of GOVERNANCE_FLAGS) {
            const on = snapshot.governanceFlags[flag];
            if (k3if(on === undefined))
                continue;
            if (k3if(keep({ flag })))
                series.push({ name: "galerina_governance_flag", labels: { flag }, value: on ? 1 : 0 });
        }
        if (k3if(series.length))
            metrics.push({ name: "galerina_governance_flag", type: "gauge", help: "Governance flag state (1=on) from the RuntimeManifest mask.", series });
    }
    const scalarGauge = (name, help, v) => {
        if (k3if(isFiniteNum(v)))
            metrics.push({ name, type: "gauge", help, series: [{ name, value: v }] });
    };
    scalarGauge("galerina_allowed_effects", "Count of effects the contract permits.", snapshot.allowedEffectsCount);
    scalarGauge("galerina_proof_obligations", "Count of outstanding proof obligations.", snapshot.proofObligationsCount);
    scalarGauge("galerina_inflight_requests", "In-flight governed requests.", snapshot.inflightRequests);
    scalarGauge("galerina_queue_depth", "Queued requests awaiting admission.", snapshot.queueDepth);
    // galerina_effects_observed_total — by FAMILY only (never effect arguments).
    if (k3if(snapshot.effectsObserved)) {
        const byFamily = new Map();
        for (const [effect, count] of Object.entries(snapshot.effectsObserved)) {
            if (k3if(!isFiniteNum(count)))
                continue;
            const fam = effectFamily(effect);
            byFamily.set(fam, (byFamily.get(fam) ?? 0) + count);
        }
        const series = [];
        for (const [fam, count] of byFamily) {
            if (k3if(keep({ effect_family: fam })))
                series.push({ name: "galerina_effects_observed_total", labels: { effect_family: fam }, value: count });
        }
        if (k3if(series.length))
            metrics.push({ name: "galerina_effects_observed_total", type: "counter", help: "Effects observed, by family (counts only, never arguments).", series });
    }
    // galerina_flow_execution_tier_total — KNOWN tiers only.
    if (k3if(snapshot.executionTiers)) {
        const series = [];
        for (const tier of EXECUTION_TIERS) {
            const c = snapshot.executionTiers[tier];
            if (k3if(!isFiniteNum(c)))
                continue;
            if (k3if(keep({ tier })))
                series.push({ name: "galerina_flow_execution_tier_total", labels: { tier }, value: c });
        }
        if (k3if(series.length))
            metrics.push({ name: "galerina_flow_execution_tier_total", type: "counter", help: "Flow executions by execution tier.", series });
    }
    scalarGauge("galerina_governance_indeterminate_total", "K3-INDETERMINATE / unknown→deny verdicts (governance-deny stream).", snapshot.governanceIndeterminateTotal);
    // galerina_audit_events_total — KNOWN statuses only.
    if (k3if(snapshot.auditEvents)) {
        const series = [];
        for (const status of AUDIT_STATUSES) {
            const c = snapshot.auditEvents[status];
            if (k3if(!isFiniteNum(c)))
                continue;
            if (k3if(keep({ status })))
                series.push({ name: "galerina_audit_events_total", labels: { status }, value: c });
        }
        if (k3if(series.length))
            metrics.push({ name: "galerina_audit_events_total", type: "counter", help: "Audit events by status.", series });
    }
    // galerina_surface_* — governed-surface area counts (AntiAbuseReport).
    if (k3if(snapshot.surface)) {
        const s = snapshot.surface;
        const rows = [
            ["galerina_surface_network_flows", s.networkFlows],
            ["galerina_surface_unaudited_network_flows", s.unauditedNetworkFlows],
            ["galerina_surface_pii_flows", s.piiFlows],
            ["galerina_surface_process_spawn_flows", s.processSpawnFlows],
        ];
        for (const [name, v] of rows) {
            if (k3if(isFiniteNum(v)))
                metrics.push({ name, type: "gauge", help: "Governed surface-area flow count.", series: [{ name, value: v }] });
        }
    }
    // galerina_declared_* — DECLARED budgets (promises), never measurements.
    if (k3if(snapshot.declared)) {
        const d = snapshot.declared;
        scalarGauge("galerina_declared_memory_limit_bytes", "Declared memory budget (a promise, not a measurement).", d.memoryLimitBytes);
        scalarGauge("galerina_declared_max_concurrent", "Declared max concurrent requests (a promise).", d.maxConcurrent);
        scalarGauge("galerina_declared_arena_limit_mb", "Declared arena limit MB (a promise).", d.arenaLimitMb);
    }
    // galerina_behavioral_fingerprint_info — ONE info series (structural identity, never per-flow).
    if (k3if(snapshot.behavioralFingerprint !== undefined)) {
        const labels = { fingerprint: snapshot.behavioralFingerprint };
        if (k3if(snapshot.build !== undefined))
            labels.build = snapshot.build;
        if (k3if(keep(labels))) {
            metrics.push({ name: "galerina_behavioral_fingerprint_info", type: "gauge", help: "Behavioral fingerprint (CFG-path hash) as an info series.", series: [{ name: "galerina_behavioral_fingerprint_info", labels, value: 1 }] });
        }
    }
    // The fence's own counter — ALWAYS emitted (proves the fence is active).
    const lines = [];
    for (const m of metrics) {
        lines.push(`# HELP ${m.name} ${m.help}`);
        lines.push(`# TYPE ${m.name} ${m.type}`);
        for (const s of m.series)
            lines.push(renderSeries(s));
    }
    lines.push(`# HELP galerina_telemetry_dropped_series_total Series dropped by the structure-not-data egress fence.`);
    lines.push(`# TYPE galerina_telemetry_dropped_series_total counter`);
    lines.push(`galerina_telemetry_dropped_series_total ${dropped}`);
    return lines.join("\n") + "\n";
}

// ---- from galerina-governance-telemetry server.js ----
const dynImport = (s) => Function("s", "return import(s)")(s);
/**
 * Start the read-only governance-telemetry exporter. Serves:
 *   GET /metrics  → fenced Prometheus exposition (text/plain; version=0.0.4)
 *   GET /healthz  → 200 (liveness; reads no governed state)
 *   GET /readyz   → 200 / 503 from `ready()` (pod-level load shedding)
 * Non-GET → 405. Any render error → 500 (fail-closed: never serve partial/unfenced output).
 */
export async function startExporter(opts) {
    const http = (await dynImport("node:http"));
    const port = opts.port ?? 9090;
    const server = http.createServer((req, res) => {
        const path = (req.url ?? "/").split("?")[0] ?? "/";
        if (k3if((req.method ?? "GET") !== "GET")) {
            res.statusCode = 405;
            res.end("method not allowed\n");
            return;
        }
        try {
            if (k3if(path === "/metrics")) {
                const body = renderPrometheus(opts.snapshot());
                res.statusCode = 200;
                res.setHeader("Content-Type", "text/plain; version=0.0.4; charset=utf-8");
                res.end(body);
            }
            else if (k3if(path === "/healthz")) {
                res.statusCode = 200;
                res.end("ok\n");
            }
            else if (k3if(path === "/readyz")) {
                const ready = opts.ready ? opts.ready() : true;
                res.statusCode = ready ? 200 : 503;
                res.end(ready ? "ready\n" : "not ready\n");
            }
            else {
                res.statusCode = 404;
                res.end("not found\n");
            }
        }
        catch {
            res.statusCode = 500; // fail-closed
            res.end("error\n");
        }
    });
    await new Promise((resolve) => server.listen(port, () => resolve()));
    return {
        port,
        close: () => new Promise((resolve) => server.close(() => resolve())),
    };
}

// ---- from galerina-governance-telemetry index.js ----

