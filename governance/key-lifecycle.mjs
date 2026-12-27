/**
 * governance/key-lifecycle.mjs — signing-key assessment without persistent
 * development private keys.
 *
 * Builds use the delegated certificate service by default. This assessment only
 * considers credentials explicitly supplied to the process. It never creates,
 * reads, or overwrites a key file.
 */
import { statSync } from "node:fs";
import { join } from "node:path";
import { loadGovernanceRevocations } from "../packages/fungi/core/governance-revocation/host/index.mjs";

const DEFAULT_STALE_DAYS = 90;

export const KEY_DIAGNOSTICS = {
  "FUNGI-KEY-001": "No signing key found",
  "FUNGI-KEY-002": "Signing key is stale (past rotation age)",
  "FUNGI-KEY-004": "Signing key is revoked",
  "FUNGI-KEY-005": "Private-key file permissions too open",
  "FUNGI-KEY-010": "Revocation registry is untrusted",
};

function diag(code, severity, message, fix) {
  return { code, severity, message, fix };
}

function keyAgeDays(rootDir, keyId, createdAt) {
  let ms = null;
  if (createdAt) {
    const t = Date.parse(createdAt);
    if (!Number.isNaN(t)) ms = Date.now() - t;
  }
  if (ms === null && keyId) {
    const pub = join(rootDir, "governance", "signing-key-" + keyId + ".pub.pem");
    try { ms = statSync(pub).mtimeMs; }
    catch (e) { if (e.code !== "ENOENT") throw e; }
  }
  return ms === null ? null : Math.floor(ms / 86_400_000);
}

/**
 * @returns {{ keyId:string|null, diagnostics:Array, fatal:boolean, action:"ok"|"ephemeral"|"fail-closed", ageDays?:number }}
 */
export function assessSigningKey({ rootDir = ".", profile = "production", staleDays = DEFAULT_STALE_DAYS, credentials = process.env } = {}) {
  const diagnostics = [];
  let revocations;
  try {
    revocations = loadGovernanceRevocations(rootDir);
  } catch (e) {
    diagnostics.push(diag("FUNGI-KEY-010", "error",
      "Revocation registry is untrusted: " + e.message,
      "Do NOT proceed — a tampered registry could hide a revoked key. Restore governance/revocations.json from a trusted source."));
    return { keyId: null, diagnostics, fatal: true, action: "fail-closed" };
  }

  const env = credentials ?? {};
  const keyId = env.GALERINA_SIGNING_KEY_ID || null;
  if (!keyId) {
    if (env.GALERINA_SIGNING_PRIVATE_KEY_B64 || env.GALERINA_SIGNING_MLDSA_PRIVATE_KEY_B64) {
      diagnostics.push(diag("FUNGI-KEY-001", "error", "Incomplete signing credentials.", "Supply a complete root-authorized signing key, or use the delegated certificate service."));
      return { keyId: null, diagnostics, fatal: true, action: "fail-closed" };
    }
    if (profile !== "dev") {
      diagnostics.push(diag("FUNGI-KEY-001", "error",
        "No delegated certificate service or root-authorized signing key is available.",
        "Install a root-signed program certificate delegation and start the delegated certificate service."));
      return { keyId: null, diagnostics, fatal: true, action: "fail-closed" };
    }
    diagnostics.push(diag("FUNGI-KEY-001", "notice",
      "Using an in-memory development key for this build only.",
      "Use the delegated certificate service for artifacts that must be trusted later."));
    return { keyId: null, diagnostics, fatal: false, action: "ephemeral" };
  }

  const revocation = revocations.verdict(keyId);
  if (revocation !== 1 && revocation !== -1) {
    diagnostics.push(diag("FUNGI-KEY-010", "error",
      "Revocation status is unknown for the signing key.",
      "Do NOT proceed — restore a valid signing key identifier."));
    return { keyId, diagnostics, fatal: true, action: "fail-closed" };
  }
  if (revocation === -1) {
    diagnostics.push(diag("FUNGI-KEY-004", "error",
      "Signing key " + keyId + " is REVOKED — refusing to use it.",
      "Use the delegated certificate service. The revoked key must never sign again."));
    return { keyId, diagnostics, fatal: true, action: "fail-closed" };
  }

  const ageDays = keyAgeDays(rootDir, keyId, env.GALERINA_SIGNING_KEY_CREATED);
  if (ageDays !== null && ageDays > staleDays) {
    diagnostics.push(diag("FUNGI-KEY-002", "warning",
      "Signing key " + keyId + " is STALE (" + ageDays + " days old; rotate after " + staleDays + ").",
      "Rotate the key through the offline root process and revoke the old key."));
  }
  return { keyId, diagnostics, fatal: false, action: "ok", ageDays };
}

/** Persistent plaintext development-key provisioning has been removed. */
export function provisionDevKey() {
  throw new Error("FUNGI-KEY-001: persistent development-key provisioning is disabled; use the delegated certificate service or an explicit development profile with in-memory keys");
}

export function formatDiagnostics(diagnostics) {
  return diagnostics.map((d) => {
    const icon = d.severity === "error" ? "❌" : d.severity === "warning" ? "⚠️ " : "ℹ️ ";
    return icon + " " + d.code + " (" + d.severity + "): " + d.message + String.fromCharCode(10) + "   → " + d.fix;
  }).join(String.fromCharCode(10));
}
