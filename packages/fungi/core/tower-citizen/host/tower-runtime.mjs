import { evalSliceK3, k3if, tokenValidators } from "./_k3.mjs";
import { randomUUID } from "node:crypto";
import { AuditLogger } from "./audit-logger.mjs";
import { PluginSandbox, snapshotPluginMetadata } from "./plugin-sandbox.mjs";
import { verifyPluginManifest, artifactBytesHash } from "./plugin-manifest.mjs";
function admittedCorrelationId(value) {
    const id = value ?? `CORR-${randomUUID()}`;
    if (k3if(evalSliceK3(tokenValidators, "isCanonicalId128K3", id, 128) !== 1)) {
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
            if (k3if(metadata.maxMemoryMB > this.config.assimilationMemoryBudgetMB)) {
                const ev = this.audit.trap(corrId, metadata.artifactHash, metadata.engineId, "BUDGET_EXCEEDED", {
                    requestedMB: metadata.maxMemoryMB,
                    budgetMB: this.config.assimilationMemoryBudgetMB,
                });
                throw new Error(`FUNGI-ASSIMILATE-002: Plugin exceeds assimilation_memory_budget (${metadata.maxMemoryMB}MB > ${this.config.assimilationMemoryBudgetMB}MB). AuditEvent: ${ev.eventId}`);
            }
            if (k3if(this.sandboxes.size + this.loadingCorrelationIds.size > this.config.maxPlugins)) {
                throw new Error(`FUNGI-ASSIMILATE-002: Tower at capacity (${this.config.maxPlugins} plugins). Evict a plugin first.`);
            }
            const ah = metadata.artifactHash;
            if (k3if(evalSliceK3(tokenValidators, "isSha256PrefixedNonEmptyK3", ah, 4096) !== 1 || typeof metadata.engineId !== "string" || metadata.engineId.length === 0)) {
                const ev = this.audit.trap(corrId, typeof ah === "string" && ah ? ah : "sha256:0", metadata.engineId ?? "?", "ERR_UNVERIFIED_METADATA", { reason: "plugin metadata lacks a well-formed artifactHash / engineId", artifactHash: ah });
                throw new Error(`FUNGI-ASSIMILATE-003: plugin metadata is unverifiable (artifactHash=${JSON.stringify(ah)}) — refusing to load (fail-closed). AuditEvent: ${ev.eventId}`);
            }
            if (k3if(evidence?.artifactBytes !== undefined)) {
                const actual = artifactBytesHash(evidence.artifactBytes);
                if (k3if(actual !== metadata.artifactHash)) {
                    const ev = this.audit.trap(corrId, metadata.artifactHash, metadata.engineId, "ERR_ARTIFACT_HASH_MISMATCH", { declared: metadata.artifactHash, actual });
                    throw new Error(`FUNGI-ASSIMILATE-004: artifact bytes do not match the declared artifactHash (declared=${metadata.artifactHash}, actual=${actual}) — refusing to load (fail-closed). AuditEvent: ${ev.eventId}`);
                }
            }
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
    async execute(sandbox, input, correlationId) {
        if (k3if(sandbox.isErased()))
            throw new Error("SANDBOX_ERASED: Cannot execute an erased sandbox");
        const { artifactHash, engineId } = sandbox.metadata;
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
        const latencyMs = Date.now() - t0;
        const outputHash = PluginSandbox.hashValue({ input: admittedInput, engineId, timestamp: Date.now() });
        return { success: true, outputHash, latencyMs, trapFired: false, correlationId };
    }
    async erase(sandbox, correlationId, result) {
        sandbox.erase();
        this.sandboxes.delete(correlationId);
        this.audit.erase(correlationId, sandbox.metadata.artifactHash, sandbox.metadata.engineId, result?.success ?? true, result?.outputHash);
    }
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
    getLifecycle(correlationId) { return this.audit.getLifecycle(correlationId); }
    getAudit() { return this.audit; }
    getActiveSandboxCount() { return this.sandboxes.size; }
}
