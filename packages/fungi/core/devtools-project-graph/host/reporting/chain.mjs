// =============================================================================
// fungi-graph — ExecutionProofChain
//
// Tamper-evident 5-hash chain for Galerina execution proofs.
// schemaVersion: "fungi.execution.proof.v1" (canonical from NOTES TO COVER / c)
// Uses Node.js crypto — no external dependency.
// =============================================================================
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
// ---------------------------------------------------------------------------
// Hash computation
// ---------------------------------------------------------------------------
function sha256File(filePath) {
    return readFile(filePath).then((buf) => createHash("sha256").update(buf).digest("hex"));
}
function sha256Buffer(buf) {
    return createHash("sha256")
        .update(typeof buf === "string" ? Buffer.from(buf, "utf8") : buf)
        .digest("hex");
}
/**
 * Build an ExecutionProofV1 by hashing five report files.
 * All five files must exist and be readable.
 */
export async function buildProofChain(inputs) {
    const [manifestSha256, auditSha256, evidenceSha256, denialSha256, artefactSha256] = await Promise.all([
        sha256File(inputs.manifestPath),
        sha256File(inputs.auditPath),
        sha256File(inputs.evidencePath),
        sha256File(inputs.denialPath),
        sha256File(inputs.artefactPath),
    ]);
    return {
        schemaVersion: "fungi.execution.proof.v1",
        proofId: randomUUID(),
        generatedAt: new Date().toISOString(),
        hashes: {
            manifestSha256,
            auditSha256,
            evidenceSha256,
            denialSha256,
            artefactSha256,
        },
    };
}
/**
 * Build an ExecutionProofV1 from in-memory buffers (useful for testing
 * or when files are not yet written to disk).
 */
export function buildProofChainFromBuffers(inputs) {
    return {
        schemaVersion: "fungi.execution.proof.v1",
        proofId: randomUUID(),
        generatedAt: new Date().toISOString(),
        hashes: {
            manifestSha256: sha256Buffer(inputs.manifest),
            auditSha256: sha256Buffer(inputs.audit),
            evidenceSha256: sha256Buffer(inputs.evidence),
            denialSha256: sha256Buffer(inputs.denial),
            artefactSha256: sha256Buffer(inputs.artefact),
        },
    };
}
// ---------------------------------------------------------------------------
// Upgrade path v1 → v2
// ---------------------------------------------------------------------------
/**
 * Upgrade an ExecutionProofV1 to ExecutionProofV2.
 * The original hashes are retained; each is also surfaced as a named section
 * so consumers can enumerate proof material without knowing the v1 field names.
 */
export function upgradeExecutionProofV1ToV2(proof) {
    return {
        schemaVersion: "fungi.execution.proof.v2",
        proofId: proof.proofId,
        generatedAt: proof.generatedAt,
        hashes: proof.hashes,
        sections: [
            { name: "manifest", algorithm: "sha256", hash: proof.hashes.manifestSha256, path: "build/reports/runtime-manifest.json" },
            { name: "audit", algorithm: "sha256", hash: proof.hashes.auditSha256, path: "build/reports/runtime-audit.jsonl" },
            { name: "evidence", algorithm: "sha256", hash: proof.hashes.evidenceSha256, path: "build/reports/evidence-report.json" },
            { name: "denial", algorithm: "sha256", hash: proof.hashes.denialSha256, path: "build/reports/denial-report.json" },
            { name: "artefact", algorithm: "sha256", hash: proof.hashes.artefactSha256, path: "build/reports/artefact.json" },
        ],
    };
}
/**
 * Validate that all five hashes are present and non-empty.
 */
export function validateProofChain(proof) {
    const { manifestSha256, auditSha256, evidenceSha256, denialSha256, artefactSha256 } = proof.hashes;
    return (manifestSha256.length > 0 &&
        auditSha256.length > 0 &&
        evidenceSha256.length > 0 &&
        denialSha256.length > 0 &&
        artefactSha256.length > 0);
}
