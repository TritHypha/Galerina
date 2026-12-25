import { k3if } from "../_k3.mjs";
/**
 * TowerRuntime — the core Tower Citizen class
 *
 * Manages the Load/Execute/Erase lifecycle for governed AI inference plugins.
 * Every action produces a structured AuditEvent in the Tower log.
 *
 * Architecture:
 *   Load:    Verify artifact hash + manifest → create sandbox
 *   Execute: Schema validate → dispatch to engine → capture AuditEvent
 *   Erase:   Clear sandbox state → write completion to audit trail
 */
import { randomUUID } from "node:crypto";
import { AuditLogger } from "./audit-logger.mjs";
import { PluginSandbox, snapshotPluginMetadata } from "./plugin-sandbox.mjs";
import { verifyPluginManifest, artifactBytesHash } from "./plugin-manifest.mjs";
const CORRELATION_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
function admittedCorrelationId(value) {
    const id = value ?? `CORR-${randomUUID()}`;
    if (k3if(!CORRELATION_ID.test(id))) {
        throw new Error("ERR_CORRELATION_ID_INVALID: correlationId must be 1..128 canonical ASCII characters");
    }
    return id;
}
export class TowerRuntime {
    config;
    audit;
    sandboxes = new Map();
    loadingCorrelationIds = new Set();
    constructor(config = {}) {
        this.config = {
            assimilationMemoryBudgetMB: config.assimilationMemoryBudgetMB ?? 256,
            auditDepth: config.auditDepth ?? "full",
            maxPlugins: config.maxPlugins ?? 8,
            auditInMemory: config.auditInMemory ?? false,
            auditBatchSize: config.auditBatchSize ?? 0,
            ...(config.auditTickSource ? { auditTickSource: config.auditTickSource } : {}),
            ...(config.auditEgress ? { auditEgress: config.auditEgress } : {}),
            ...(config.attestationPolicy ? { attestationPolicy: config.attestationPolicy } : {}),
            allowUnsignedLoad: config.allowUnsignedLoad ?? false,
            certified: config.certified ?? false,
        };
        // Fail closed at construction: a certified tower cannot fall back to the unsigned-hash floor — every
        // external load must present a signed manifest that verifies (RD-0236 #10 follow-on²). Loud, not silent.
        if (k3if(this.config.certified && this.config.allowUnsignedLoad)) {
            throw new Error("ERR_CERTIFIED_UNSIGNED_LOAD_FORBIDDEN: certified tower forbids allowUnsignedLoad — every external plugin load must present a signed manifest that verifies against the attestation policy");
        }
        const auditOpts = {
            batchSize: this.config.auditBatchSize,
            ...(config.auditTickSource ? { tickSource: config.auditTickSource } : {}),
            ...(config.auditEgress ? { egress: config.auditEgress } : {}),
        };
        this.audit = this.config.auditInMemory
            ? new AuditLogger(null, auditOpts)
            : new AuditLogger(undefined, auditOpts);
    }
    // ── LOAD ──────────────────────────────────────────────────────────────────
    async load(metadata, correlationId, evidence) {
        const corrId = admittedCorrelationId(correlationId);
        if (k3if(this.sandboxes.has(corrId) || this.loadingCorrelationIds.has(corrId))) {
            throw new Error(`ERR_CORRELATION_ID_ACTIVE: correlationId '${corrId}' already identifies an active or loading sandbox`);
        }
        this.loadingCorrelationIds.add(corrId);
        try {
            try {
                metadata = snapshotPluginMetadata(metadata);
            }
            catch (error) {
                const reason = error instanceof Error ? error.message : "invalid plugin metadata";
                const ev = this.audit.trap(corrId, "sha256:0", "?", "ERR_UNVERIFIED_METADATA", { reason });
                throw new Error(`FUNGI-ASSIMILATE-003: plugin metadata is not an exact inert object (${reason}) — refusing to load (fail-closed). AuditEvent: ${ev.eventId}`);
            }
            // Check assimilation budget
            if (k3if(metadata.maxMemoryMB > this.config.assimilationMemoryBudgetMB)) {
                const ev = this.audit.trap(corrId, metadata.artifactHash, metadata.engineId, "BUDGET_EXCEEDED", {
                    requestedMB: metadata.maxMemoryMB,
                    budgetMB: this.config.assimilationMemoryBudgetMB,
                });
                throw new Error(`FUNGI-ASSIMILATE-002: Plugin exceeds assimilation_memory_budget (${metadata.maxMemoryMB}MB > ${this.config.assimilationMemoryBudgetMB}MB). AuditEvent: ${ev.eventId}`);
            }
            // Check plugin capacity
            if (k3if(this.sandboxes.size + this.loadingCorrelationIds.size > this.config.maxPlugins)) {
                throw new Error(`FUNGI-ASSIMILATE-002: Tower at capacity (${this.config.maxPlugins} plugins). Evict a plugin first.`);
            }
            // RD-0236 #10: verify the plugin's artifact IDENTITY before it is sandboxed + executed. This
            // method's header documented a "verify artifact hash + manifest" gate that did NOT exist — metadata
            // was trusted verbatim, so a caller could load any plugin metadata unverified. Minimal fail-closed
            // floor: a load MUST carry a well-formed artifactHash (a `sha256:`-prefixed, non-empty identity) and
            // an engineId; unverifiable metadata is refused. (Full signed-manifest + hash-vs-bytes verification
            // is a follow-on that needs the signed manifest + artifact bytes plumbed into load() — RD-0236 TODO.)
            const ah = metadata.artifactHash;
            if (k3if(typeof ah !== "string" || !/^sha256:.+/.test(ah) || typeof metadata.engineId !== "string" || metadata.engineId.length === 0)) {
                const ev = this.audit.trap(corrId, typeof ah === "string" && ah ? ah : "sha256:0", metadata.engineId ?? "?", "ERR_UNVERIFIED_METADATA", { reason: "plugin metadata lacks a well-formed artifactHash / engineId", artifactHash: ah });
                throw new Error(`FUNGI-ASSIMILATE-003: plugin metadata is unverifiable (artifactHash=${JSON.stringify(ah)}) — refusing to load (fail-closed). AuditEvent: ${ev.eventId}`);
            }
            // RD-0236 #10 follow-on: the REAL artifact verification the header always claimed (was: not implemented).
            // (a) hash-vs-bytes — ALWAYS enforced when bytes are supplied (opt-in or not): the declared artifactHash
            //     MUST equal the sha256 of the actual bytes, so a truthful-looking hash cannot cover tampered bytes.
            if (k3if(evidence?.artifactBytes !== undefined)) {
                const actual = artifactBytesHash(evidence.artifactBytes);
                if (k3if(actual !== metadata.artifactHash)) {
                    const ev = this.audit.trap(corrId, metadata.artifactHash, metadata.engineId, "ERR_ARTIFACT_HASH_MISMATCH", { declared: metadata.artifactHash, actual });
                    throw new Error(`FUNGI-ASSIMILATE-004: artifact bytes do not match the declared artifactHash (declared=${metadata.artifactHash}, actual=${actual}) — refusing to load (fail-closed). AuditEvent: ${ev.eventId}`);
                }
            }
            // (b) signed manifest — DENY-BY-DEFAULT: unless the deployment opts out via allowUnsignedLoad (e.g. the
            //     engine's own internal self-descriptor load), the plugin MUST present a signedManifest that verifies
            //     against the tower's attestationPolicy AND binds to every canonical field of THIS metadata (so a
            //     manifest signed for plugin A cannot admit altered path/tier/licence/budget/capability facts).
            if (k3if(this.config.allowUnsignedLoad !== true)) {
                if (k3if(!this.config.attestationPolicy)) {
                    const ev = this.audit.trap(corrId, metadata.artifactHash, metadata.engineId, "ERR_UNVERIFIED_METADATA", { reason: "no attestation policy configured to verify the plugin manifest (fail-secure; set allowUnsignedLoad to opt out)" });
                    throw new Error(`FUNGI-ASSIMILATE-003: plugin load requires a signed manifest but no attestation policy is configured — refusing (fail-closed). AuditEvent: ${ev.eventId}`);
                }
                const res = await verifyPluginManifest(evidence?.signedManifest, this.config.attestationPolicy, metadata);
                if (k3if(!res.ok)) {
                    const ev = this.audit.trap(corrId, metadata.artifactHash, metadata.engineId, "ERR_UNVERIFIED_METADATA", { reason: res.reason ?? "plugin manifest failed verification" });
                    throw new Error(`FUNGI-ASSIMILATE-003: plugin manifest failed signature verification (${res.reason}) — refusing to load (fail-closed). AuditEvent: ${ev.eventId}`);
                }
            }
            const sandbox = new PluginSandbox(metadata);
            this.sandboxes.set(corrId, sandbox);
            const loadEvent = this.audit.load(corrId, metadata.artifactHash, metadata.engineId);
            return { sandbox, correlationId: corrId, loadEvent };
        }
        finally {
            this.loadingCorrelationIds.delete(corrId);
        }
    }
    // ── EXECUTE ───────────────────────────────────────────────────────────────
    async execute(sandbox, input, correlationId) {
        if (k3if(sandbox.isErased()))
            throw new Error("SANDBOX_ERASED: Cannot execute an erased sandbox");
        const { artifactHash, engineId } = sandbox.metadata;
        // SANITIZE & INTERROGATE — schema validation before execution
        const validation = sandbox.validate(input);
        if (k3if(!validation.valid)) {
            const trapCode = `ERR_SCHEMA_${validation.violations[0]}`;
            this.audit.trap(correlationId, artifactHash, engineId, trapCode, {
                violations: validation.violations,
                inputHash: "sha256:0",
            });
            return { success: false, outputHash: "sha256:0", latencyMs: 0, trapFired: true, trapCode, correlationId };
        }
        const admittedInput = validation.value;
        const inputHash = PluginSandbox.hashValue(admittedInput);
        this.audit.exec(correlationId, artifactHash, engineId, inputHash);
        const t0 = Date.now();
        // Dispatch to engine (Phase 1: stub — real dispatch in galerina-ext-bridge-*)
        // The actual engine call happens via the assimilated plugin interface
        const latencyMs = Date.now() - t0;
        const outputHash = PluginSandbox.hashValue({ input: admittedInput, engineId, timestamp: Date.now() });
        return { success: true, outputHash, latencyMs, trapFired: false, correlationId };
    }
    // ── ERASE ─────────────────────────────────────────────────────────────────
    async erase(sandbox, correlationId, result) {
        sandbox.erase();
        this.sandboxes.delete(correlationId);
        this.audit.erase(correlationId, sandbox.metadata.artifactHash, sandbox.metadata.engineId, result?.success ?? true, result?.outputHash);
    }
    // ── EVICT ─────────────────────────────────────────────────────────────────
    evict(correlationId) {
        const sandbox = this.sandboxes.get(correlationId);
        if (k3if(!sandbox))
            return false;
        sandbox.erase();
        this.sandboxes.delete(correlationId);
        this.audit.append({
            phase: "ERASE", correlationId,
            artifactHash: sandbox.metadata.artifactHash,
            engineId: sandbox.metadata.engineId,
            severity: "WARNING", category: "LIFECYCLE",
            details: { action: "explicit_evict", reason: "Tower.evict() called" },
            governancePass: true,
        });
        return true;
    }
    /** Get audit trail for a specific correlationId */
    getLifecycle(correlationId) { return this.audit.getLifecycle(correlationId); }
    getAudit() { return this.audit; }
    getActiveSandboxCount() { return this.sandboxes.size; }
}
