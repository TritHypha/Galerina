// governance-telemetry.mjs - ESM host adapter for Galerina governance-telemetry (@galerina/governance-telemetry).
//
// Pure decisions live in zero-import .fungi WASM modules under ../wasm/:
//   governance_telemetry_token_validators - safe egress label charset/length, effect-family
//                                           separator search, label escape bytes, route literals
//   governance_telemetry_bounds_policy    - presence, zero length, governanceFlagsMask bit decode
//   governance_telemetry_policy           - snapshot/exposition inclusion, label drop, exporter routes,
//                                           /readyz status
//   governance_telemetry_contract_policy  - contract admission K3 (kept for compatibility)
// The zero-import loader and scratch helpers come from @galerina/core-helpers via ./_k3.mjs.
// Legacy regexes (SAFE_LABEL test, effect family search, label escape replace) are decided in WASM
// through Symbol.search / Symbol.replace hooks that keep the native receiver paths and TypeError text.
// Public API shapes, diagnostics, and edge-case semantics match
// archive-ts-packages/galerina-governance-telemetry. 0 imports from the legacy TypeScript packages, 0 JS regexes,
// 0 JS Sets, 0 JS Maps.

import {
  wasm,
  b,
  safeLabelTextK3,
  familyCutByteOffset,
  utf16IndexForByteOffset,
  dropLabelEscapeChars,
  literalK3,
} from "./_k3.mjs";

const bp = wasm.boundsPolicy;
const gp = wasm.policy;

export const wasmModules = Object.freeze({
  tokenValidators: wasm.tokenValidators,
  boundsPolicy: bp,
  policy: gp,
  contractPolicy: wasm.contractPolicy,
});

const LITERAL = Object.freeze({
  metrics: 1,
  healthz: 2,
  readyz: 3,
  get: 4,
});

// K3 branch: only +1 takes the legacy branch; -1 and UNKNOWN (0) do not (fail closed).
function yes(verdict) {
  return verdict === 1;
}

// ---- from galerina-governance-telemetry exposition.js ----
/** GovernanceFlags bit->label vocabulary - the ONLY flag labels emitted (RuntimeManifest mask). */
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
/** AuditEvent status union - the ONLY status labels emitted. */
export const AUDIT_STATUSES = ["Success", "Denied", "Failed", "Unsafe", "Warning"];
/** ExecutionTier label values - the ONLY tier labels emitted. */
export const EXECUTION_TIERS = ["cache", "bytecode", "sync", "egraph", "tree"];

// ---- Egress fence ----
/** A label value is emitted ONLY if it is a short, safe token; otherwise the series is dropped. */
// Legacy: SAFE_LABEL.test(value) - RegExp.prototype.test applies ToString to its argument.
export function isSafeLabel(value) {
    const text = "" + value;
    return yes(safeLabelTextK3(text));
}

// Symbol.search hook standing in for /[.(]/: receives the RequireObjectCoercible'd receiver,
// applies ToString exactly as RegExp.prototype[Symbol.search] does, and finds the cut in WASM.
const FAMILY_SEPARATOR_SEARCH = Object.freeze({
    [Symbol.search](receiver) {
        const text = "" + receiver;
        const byteOffset = familyCutByteOffset(text);
        if (byteOffset < 0) return -1;
        return utf16IndexForByteOffset(text, byteOffset);
    },
});

/** Reduce an effect to its FAMILY - the namespace before the first '.' or '('. */
export function effectFamily(effect) {
    const cut = effect.search(FAMILY_SEPARATOR_SEARCH);
    return (cut === -1 ? effect : effect.slice(0, cut)).trim();
}

/** Finite, emittable number? (drops NaN/Infinity and non-numbers). */
function isFiniteNum(n) {
    return typeof n === "number" && Number.isFinite(n);
}
function finiteInclude(n) {
    return yes(gp.finiteIncludeK3(b(isFiniteNum(n))));
}
function finiteSkip(n) {
    return yes(gp.finiteSkipK3(b(isFiniteNum(n))));
}

// Symbol.replace hook standing in for /["\\\n]/g: String.prototype.replace passes the
// RequireObjectCoercible'd receiver; ToString then the WASM-classified drop.
const LABEL_ESCAPE_REPLACE = Object.freeze({
    [Symbol.replace](receiver) {
        const text = "" + receiver;
        return dropLabelEscapeChars(text);
    },
});

/** Render `name{k="v",...} value`. Labels are pre-validated; values are escaped defensively. */
function renderSeries(s) {
    const labels = s.labels ?? {};
    const keys = Object.keys(labels);
    const safeLen = Number.isSafeInteger(keys.length);
    if (yes(gp.seriesWithoutLabelsK3(bp.zeroLengthK3(b(safeLen), safeLen ? BigInt(keys.length) : 0n, b(keys.length === 0)))))
        return `${s.name} ${s.value}`;
    const inner = keys.map((k) => `${k}="${labels[k].replace(LABEL_ESCAPE_REPLACE)}"`).join(",");
    return `${s.name}{${inner}} ${s.value}`;
}

/** Keep only counts whose key is in the `allowed` label set + whose value is finite (fail-closed). */
function allowListCounts(src, allowed) {
    if (yes(bp.conditionVerdictK3(b(src === undefined))))
        return undefined;
    const out = {};
    for (const k of allowed) {
        const v = src[k];
        if (finiteInclude(v))
            out[k] = v;
    }
    return Object.keys(out).length > 0 ? out : undefined;
}

/**
 * Project raw runtime governance state into a fail-closed GovernanceSnapshot (R&D 0120-F4).
 */
export function buildGovernanceSnapshot(state) {
    const snap = {};
    if (finiteInclude(state.governanceFlagsMask)) {
        const mask = state.governanceFlagsMask >>> 0;
        const flags = {};
        for (let i = 0; i < GOVERNANCE_FLAGS.length; i++) {
            flags[GOVERNANCE_FLAGS[i]] = bp.governanceFlagBit(BigInt(mask), i) === 1;
        }
        snap.governanceFlags = flags;
    }
    if (finiteInclude(state.allowedEffectsCount))
        snap.allowedEffectsCount = state.allowedEffectsCount;
    if (finiteInclude(state.proofObligationsCount))
        snap.proofObligationsCount = state.proofObligationsCount;
    if (finiteInclude(state.governanceIndeterminateTotal))
        snap.governanceIndeterminateTotal = state.governanceIndeterminateTotal;
    if (finiteInclude(state.inflightRequests))
        snap.inflightRequests = state.inflightRequests;
    if (finiteInclude(state.queueDepth))
        snap.queueDepth = state.queueDepth;
    // effectsObserved: reduce every key to its FAMILY (never a full effect), sum, drop unsafe labels.
    if (yes(gp.presentK3(b(state.effectsObserved === undefined)))) {
        const fam = {};
        for (const [k, v] of Object.entries(state.effectsObserved)) {
            if (finiteSkip(v))
                continue;
            const f = effectFamily(k);
            if (yes(gp.unsafeLabelSkipK3(safeLabelTextK3("" + f))))
                continue;
            fam[f] = (fam[f] ?? 0) + v;
        }
        if (yes(gp.truthyK3(b(Object.keys(fam).length > 0))))
            snap.effectsObserved = fam;
    }
    const tiers = allowListCounts(state.executionTiers, EXECUTION_TIERS);
    if (yes(gp.presentK3(b(tiers === undefined))))
        snap.executionTiers = tiers;
    const audits = allowListCounts(state.auditEvents, AUDIT_STATUSES);
    if (yes(gp.presentK3(b(audits === undefined))))
        snap.auditEvents = audits;
    if (yes(gp.presentK3(b(state.surface === undefined))))
        snap.surface = state.surface;
    if (yes(gp.presentK3(b(state.declared === undefined))))
        snap.declared = state.declared;
    if (yes(gp.stringSafeLabelK3(b(typeof state.behavioralFingerprint === "string"), typeof state.behavioralFingerprint === "string" ? safeLabelTextK3(state.behavioralFingerprint) : -1)))
        snap.behavioralFingerprint = state.behavioralFingerprint;
    if (yes(gp.stringSafeLabelK3(b(typeof state.build === "string"), typeof state.build === "string" ? safeLabelTextK3(state.build) : -1)))
        snap.build = state.build;
    return snap;
}

// SameValueZero key lookup (Map.prototype.get/set semantics) over an ordered pair list.
function sameValueZero(x, y) {
    if (x === y) return true;
    return x !== x && y !== y;
}
function pairIndex(pairs, key) {
    for (let i = 0; i < pairs.length; i++) {
        if (sameValueZero(pairs[i][0], key)) return i;
    }
    return -1;
}

export function renderPrometheus(snapshot) {
    let dropped = 0;
    const keep = (labels) => {
        let wasDropped = false;
        for (const v of Object.values(labels)) {
            if (yes(gp.labelDropK3(isSafeLabel(v) ? 1 : -1))) {
                dropped++;
                wasDropped = true;
                return false;
            }
        }
        return yes(gp.labelsKeptK3(b(wasDropped)));
    };
    const metrics = [];
    // galerina_governance_flag - one 0/1 gauge per KNOWN flag (unknown flag names dropped silently).
    if (yes(gp.truthyK3(b(snapshot.governanceFlags)))) {
        const series = [];
        for (const flag of GOVERNANCE_FLAGS) {
            const on = snapshot.governanceFlags[flag];
            if (yes(gp.conditionVerdictK3(b(on === undefined))))
                continue;
            if (keep({ flag }))
                series.push({ name: "galerina_governance_flag", labels: { flag }, value: gp.flagGaugeValue(b(on)) });
        }
        if (yes(gp.truthyK3(b(series.length))))
            metrics.push({ name: "galerina_governance_flag", type: "gauge", help: "Governance flag state (1=on) from the RuntimeManifest mask.", series });
    }
    const scalarGauge = (name, help, v) => {
        if (finiteInclude(v))
            metrics.push({ name, type: "gauge", help, series: [{ name, value: v }] });
    };
    scalarGauge("galerina_allowed_effects", "Count of effects the contract permits.", snapshot.allowedEffectsCount);
    scalarGauge("galerina_proof_obligations", "Count of outstanding proof obligations.", snapshot.proofObligationsCount);
    scalarGauge("galerina_inflight_requests", "In-flight governed requests.", snapshot.inflightRequests);
    scalarGauge("galerina_queue_depth", "Queued requests awaiting admission.", snapshot.queueDepth);
    // galerina_effects_observed_total - by FAMILY only (never effect arguments).
    if (yes(gp.truthyK3(b(snapshot.effectsObserved)))) {
        const byFamily = [];
        for (const [effect, count] of Object.entries(snapshot.effectsObserved)) {
            if (finiteSkip(count))
                continue;
            const fam = effectFamily(effect);
            const at = pairIndex(byFamily, fam);
            if (at === -1) {
                byFamily.push([fam, count]);
            } else {
                byFamily[at][1] = byFamily[at][1] + count;
            }
        }
        const series = [];
        for (const [fam, count] of byFamily) {
            if (keep({ effect_family: fam }))
                series.push({ name: "galerina_effects_observed_total", labels: { effect_family: fam }, value: count });
        }
        if (yes(gp.truthyK3(b(series.length))))
            metrics.push({ name: "galerina_effects_observed_total", type: "counter", help: "Effects observed, by family (counts only, never arguments).", series });
    }
    // galerina_flow_execution_tier_total - KNOWN tiers only.
    if (yes(gp.truthyK3(b(snapshot.executionTiers)))) {
        const series = [];
        for (const tier of EXECUTION_TIERS) {
            const c = snapshot.executionTiers[tier];
            if (finiteSkip(c))
                continue;
            if (keep({ tier }))
                series.push({ name: "galerina_flow_execution_tier_total", labels: { tier }, value: c });
        }
        if (yes(gp.truthyK3(b(series.length))))
            metrics.push({ name: "galerina_flow_execution_tier_total", type: "counter", help: "Flow executions by execution tier.", series });
    }
    scalarGauge("galerina_governance_indeterminate_total", "K3-INDETERMINATE / unknown→deny verdicts (governance-deny stream).", snapshot.governanceIndeterminateTotal);
    // galerina_audit_events_total - KNOWN statuses only.
    if (yes(gp.truthyK3(b(snapshot.auditEvents)))) {
        const series = [];
        for (const status of AUDIT_STATUSES) {
            const c = snapshot.auditEvents[status];
            if (finiteSkip(c))
                continue;
            if (keep({ status }))
                series.push({ name: "galerina_audit_events_total", labels: { status }, value: c });
        }
        if (yes(gp.truthyK3(b(series.length))))
            metrics.push({ name: "galerina_audit_events_total", type: "counter", help: "Audit events by status.", series });
    }
    // galerina_surface_* - governed-surface area counts (AntiAbuseReport).
    if (yes(gp.truthyK3(b(snapshot.surface)))) {
        const s = snapshot.surface;
        const rows = [
            ["galerina_surface_network_flows", s.networkFlows],
            ["galerina_surface_unaudited_network_flows", s.unauditedNetworkFlows],
            ["galerina_surface_pii_flows", s.piiFlows],
            ["galerina_surface_process_spawn_flows", s.processSpawnFlows],
        ];
        for (const [name, v] of rows) {
            if (finiteInclude(v))
                metrics.push({ name, type: "gauge", help: "Governed surface-area flow count.", series: [{ name, value: v }] });
        }
    }
    // galerina_declared_* - DECLARED budgets (promises), never measurements.
    if (yes(gp.truthyK3(b(snapshot.declared)))) {
        const d = snapshot.declared;
        scalarGauge("galerina_declared_memory_limit_bytes", "Declared memory budget (a promise, not a measurement).", d.memoryLimitBytes);
        scalarGauge("galerina_declared_max_concurrent", "Declared max concurrent requests (a promise).", d.maxConcurrent);
        scalarGauge("galerina_declared_arena_limit_mb", "Declared arena limit MB (a promise).", d.arenaLimitMb);
    }
    // galerina_behavioral_fingerprint_info - ONE info series (structural identity, never per-flow).
    if (yes(gp.presentK3(b(snapshot.behavioralFingerprint === undefined)))) {
        const labels = { fingerprint: snapshot.behavioralFingerprint };
        if (yes(gp.presentK3(b(snapshot.build === undefined))))
            labels.build = snapshot.build;
        if (keep(labels)) {
            metrics.push({ name: "galerina_behavioral_fingerprint_info", type: "gauge", help: "Behavioral fingerprint (CFG-path hash) as an info series.", series: [{ name: "galerina_behavioral_fingerprint_info", labels, value: 1 }] });
        }
    }
    // The fence's own counter - ALWAYS emitted (proves the fence is active).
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
 *   GET /metrics  -> fenced Prometheus exposition (text/plain; version=0.0.4)
 *   GET /healthz  -> 200 (liveness; reads no governed state)
 *   GET /readyz   -> 200 / 503 from `ready()` (pod-level load shedding)
 * Non-GET -> 405. Any render error -> 500 (fail-closed: never serve partial/unfenced output).
 */
export async function startExporter(opts) {
    const http = (await dynImport("node:http"));
    const port = opts.port ?? 9090;
    const server = http.createServer((req, res) => {
        const path = (req.url ?? "/").split("?")[0] ?? "/";
        const route = gp.exporterRouteCode(
            literalK3(req.method ?? "GET", LITERAL.get),
            literalK3(path, LITERAL.metrics),
            literalK3(path, LITERAL.healthz),
            literalK3(path, LITERAL.readyz),
        );
        if (route === 1) {
            res.statusCode = 405;
            res.end("method not allowed\n");
            return;
        }
        try {
            if (route === 2) {
                const body = renderPrometheus(opts.snapshot());
                res.statusCode = 200;
                res.setHeader("Content-Type", "text/plain; version=0.0.4; charset=utf-8");
                res.end(body);
            }
            else if (route === 3) {
                res.statusCode = 200;
                res.end("ok\n");
            }
            else if (route === 4) {
                const provided = b(opts.ready);
                const ready = opts.ready ? opts.ready() : true;
                const status = gp.readinessStatusCode(provided, provided === 1 ? b(ready) : 1);
                res.statusCode = status === 200 || status === 503 ? status : 500;
                const bodyCode = gp.readinessBodyCode(status);
                res.end(bodyCode === 1 ? "ready\n" : bodyCode === 0 ? "not ready\n" : "error\n");
            }
            else if (route === 5) {
                res.statusCode = 404;
                res.end("not found\n");
            }
            else {
                res.statusCode = 500; // UNKNOWN route fails closed
                res.end("error\n");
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
