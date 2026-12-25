// Host adapter for @galerina/registry (Product Batch 8).
import { policy, wasmModules, k3if } from "./_k3.mjs";

export { wasmModules, policy, k3if };

export function evaluateRegistryAdmission(evidence = {}) {
  const hasHybridSignature = evidence.hasHybridSignature === true ? 1 : evidence.hasHybridSignature === false ? 0 : -1;
  const generationMatches = evidence.generationMatches === true ? 1 : evidence.generationMatches === false ? 0 : -1;
  const delegationSerialValid = evidence.delegationSerialValid === true ? 1 : evidence.delegationSerialValid === false ? 0 : -1;
  const candidatePromoted = evidence.candidatePromoted === true ? 1 : evidence.candidatePromoted === false ? 0 : -1;
  const verdict = policy.registryAdmissionK3(
    hasHybridSignature,
    generationMatches,
    delegationSerialValid,
    candidatePromoted,
  );
  return Object.freeze({
    verdict,
    admitted: verdict === 1,
    status: verdict === 1 ? "ADMITTED" : (verdict === 0 ? "UNKNOWN" : "DENIED"),
  });
}

export function evaluateDelegationSerial(serial, minSerial, revoked = false) {
  const revokedFlag = revoked === true ? 1 : revoked === false ? 0 : -1;
  const verdict = policy.registryDelegationSerialK3(Number(serial) | 0, Number(minSerial) | 0, revokedFlag);
  return Object.freeze({ verdict, valid: verdict === 1 });
}

export function verifyGenerationManifest(generation) {
  if (!generation || typeof generation !== "object" || Array.isArray(generation)) {
    return Object.freeze({ ok: false, verdict: -1, reason: "generation must be an object" });
  }
  const hasSchema = typeof generation.schema === "string" && generation.schema.length > 0;
  const serialOk = typeof generation.delegationSerial === "number"
    && policy.registryDelegationSerialK3(generation.delegationSerial, 1, 0) === 1;
  const hasKey = typeof generation.operationalKeyId === "string" && generation.operationalKeyId.length > 0;
  const hasIndexEntries = generation.index && typeof generation.index === "object" && Array.isArray(generation.index.entries);
  const hasSig = Boolean(generation.index?.signature && typeof generation.index.signature.algorithm === "string");
  const verdict = policy.conditionVerdictK3(hasSchema && serialOk && hasKey && hasIndexEntries && hasSig ? 1 : 0);
  return Object.freeze({
    ok: verdict === 1,
    verdict,
    reason: verdict === 1 ? null : "incomplete generation manifest",
  });
}

export function classifyCandidateEntry(candidateYamlText, admittedDigests = new Set()) {
  if (typeof candidateYamlText !== "string" || candidateYamlText.trim().length === 0) {
    return Object.freeze({ status: "DENIED", verdict: -1, packageName: null });
  }
  const nameMatch = /^name:\s*["']?([^"'\r\n]+)["']?/m.exec(candidateYamlText);
  const digestMatch = /sha256:[0-9a-f]{64}/i.exec(candidateYamlText);
  const packageName = nameMatch ? nameMatch[1].trim() : null;
  const digest = digestMatch ? digestMatch[0] : null;
  const promoted = Boolean(digest && admittedDigests.has(digest));
  const verdict = policy.registryAdmissionK3(promoted ? 1 : 0, promoted ? 1 : 0, promoted ? 1 : 0, promoted ? 1 : 0);
  return Object.freeze({
    packageName,
    digest,
    verdict,
    status: verdict === 1 ? "ADMITTED" : "CANDIDATE_ONLY",
  });
}
