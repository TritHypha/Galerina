// Host adapter for @galerina/devtools-wasmtime-oracle (Product Batch 8).
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { policy, wasmModules, k3if } from "./_k3.mjs";

export { wasmModules, policy, k3if };

export const ORACLE_METADATA = Object.freeze({
  schemaVersion: 1,
  productionAuthority: false,
  runtimeAuthority: false,
  memoryAuthority: false,
  purpose: Object.freeze([
    "differential-execution",
    "fuel-exhaustion",
    "memory-reset",
    "attestation-refusal",
  ]),
});

export function wasmHashHex(wasmBytes) {
  return crypto.createHash("sha256").update(wasmBytes).digest("hex");
}

export function validateOracleAuthority(meta = ORACLE_METADATA) {
  const verdict = policy.oracleAuthorityBoundaryK3(
    meta?.productionAuthority ? 1 : 0,
    meta?.runtimeAuthority ? 1 : 0,
    meta?.memoryAuthority ? 1 : 0,
  );
  return Object.freeze({ ok: verdict === 1, verdict });
}

export function verifyAdmission(wasmBytes, attestation, admissionPolicy = {}) {
  const hash = wasmHashHex(wasmBytes);
  const requireCertified = Boolean(admissionPolicy.requireCertifiedProfile ?? admissionPolicy.require_certified_profile);
  const requireSigned = Boolean(admissionPolicy.requireSigned ?? admissionPolicy.require_signed) || requireCertified;
  const allowedHashes = Array.isArray(admissionPolicy.allowedHashes ?? admissionPolicy.allowed_hashes)
    ? (admissionPolicy.allowedHashes ?? admissionPolicy.allowed_hashes)
    : [];

  const hasAttestation = attestation && typeof attestation === "object" ? 1 : 0;
  const hashMatch = hasAttestation === 1 && attestation.sha256 === hash ? 1 : 0;
  const profileOk = hasAttestation === 1 && (!requireCertified || attestation.profile === "certified") ? 1 : 0;
  const pinnedOk = allowedHashes.length === 0 || allowedHashes.includes(hash) ? 1 : 0;

  let sigOk = requireSigned ? 0 : 1;
  if (requireSigned && hasAttestation === 1) {
    const pubKey = admissionPolicy.publicKey ?? admissionPolicy.public_key ?? null;
    const sig = attestation.signature ?? null;
    if (pubKey && sig) {
      try {
        const sigBuf = Buffer.isBuffer(sig) ? sig : (typeof sig === "string" ? Buffer.from(sig, "base64") : Buffer.from(sig));
        const keyObj = typeof pubKey === "string" || Buffer.isBuffer(pubKey)
          ? crypto.createPublicKey(pubKey)
          : pubKey;
        sigOk = crypto.verify(null, Buffer.from(hash, "utf8"), keyObj, sigBuf) ? 1 : 0;
      } catch {
        sigOk = 0;
      }
    }
  }

  const verdict = policy.oracleAdmissionK3(hasAttestation, hashMatch, profileOk, pinnedOk, sigOk);
  let reason = null;
  if (verdict !== 1) {
    if (hasAttestation === 0) reason = "no attestation provided";
    else if (hashMatch === 0) reason = "attestation hash mismatch";
    else if (profileOk === 0) reason = "certified profile required";
    else if (pinnedOk === 0) reason = "binary hash not pinned: " + hash;
    else reason = "missing or invalid signature";
  }
  return Object.freeze({ ok: verdict === 1, verdict, reason, hash });
}

export function loadFixtureSummary(fixturesDir) {
  const matrixPath = path.join(fixturesDir, "matrix.json");
  const attPath = path.join(fixturesDir, "attestation.json");
  const corpusPath = path.join(fixturesDir, "corpus", "corpus-differential.json");
  return Object.freeze({
    hasMatrix: fs.existsSync(matrixPath),
    hasAttestation: fs.existsSync(attPath),
    hasCorpus: fs.existsSync(corpusPath),
    attestation: fs.existsSync(attPath) ? JSON.parse(fs.readFileSync(attPath, "utf8")) : null,
  });
}
