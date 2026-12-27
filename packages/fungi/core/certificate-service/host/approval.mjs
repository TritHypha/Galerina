// One offline root approval covering separate issuer delegations.
// The signed manifest contains digests; each installed delegation must match one.
import { createHash, verify } from "node:crypto";

export const BUNDLE_ALGORITHM = "Ed25519+ML-DSA-65-bundle";
export const APPROVAL_SCHEMA = "galerina.certificate-service-approval/v1";
const plain = v => v !== null && typeof v === "object" && !Array.isArray(v);
const fail = message => { throw new Error("combined certificate approval: " + message); };

export function approvalCanonical(v) {
  if (Array.isArray(v)) return "[" + v.map(approvalCanonical).join(",") + "]";
  if (plain(v)) return "{" + Object.keys(v).sort().map(k => JSON.stringify(k) + ":" + approvalCanonical(v[k])).join(",") + "}";
  if (v === undefined) fail("undefined value");
  return JSON.stringify(v);
}
const digest = v => createHash("sha256").update(approvalCanonical(v)).digest("hex");

function exact(v, keys) {
  if (!plain(v) || Object.keys(v).sort().join(",") !== [...keys].sort().join(",")) fail("malformed object");
}

export function delegationPurpose(d) {
  if (!plain(d)) fail("malformed delegation");
  if (d.schema === "galerina-certificate-policy/v1" &&
      Array.isArray(d.roles) && d.roles.length === 1 && d.roles[0] === "hardware-sensor-certificates.issue") {
    return "hardware-sensor-certificates.issue";
  }
  if (d.schema === "galerina-program-certificate-policy/v1" &&
      Array.isArray(d.roles) && d.roles.length === 1 && d.roles[0] === "program-certificates.issue") {
    return "program-certificates.issue";
  }
  if (d.schema === "galerina.revocation-renewal-delegation/v1" && d.purpose === "revocation-list.renew") {
    return "revocation-list.renew";
  }
  fail("unsupported delegation purpose");
}

const PURPOSES = ["hardware-sensor-certificates.issue", "program-certificates.issue", "revocation-list.renew"];

function validateManifest(m) {
  exact(m, ["schema", "rootKeyId", "delegations"]);
  if (m.schema !== APPROVAL_SCHEMA || typeof m.rootKeyId !== "string" || !/^[0-9a-f]{16}$/.test(m.rootKeyId)) {
    fail("malformed manifest");
  }
  if (!Array.isArray(m.delegations) || m.delegations.length < 1 || m.delegations.length > 3) fail("invalid delegation count");
  const purposes = new Set(), ids = new Set();
  for (const e of m.delegations) {
    exact(e, ["purpose", "digest", "issuerKeyId"]);
    if (!PURPOSES.includes(e.purpose) || purposes.has(e.purpose)) fail("invalid or duplicate purpose");
    if (typeof e.digest !== "string" || !/^[0-9a-f]{64}$/.test(e.digest)) fail("invalid delegation digest");
    if (typeof e.issuerKeyId !== "string" || !/^[0-9a-f]{16}$/.test(e.issuerKeyId) ||
        ids.has(e.issuerKeyId) || e.issuerKeyId === m.rootKeyId) fail("issuer keys must be separate");
    purposes.add(e.purpose);
    ids.add(e.issuerKeyId);
  }
  return m;
}

export function approvalManifest(delegations) {
  if (!Array.isArray(delegations) || delegations.length < 1 || delegations.length > 3) fail("invalid delegation count");
  const rootKeyId = delegations[0]?.rootKeyId;
  const entries = delegations.map(d => {
    if (!plain(d) || Object.hasOwn(d, "rootSignature")) fail("expected unsigned delegations");
    if (d.rootKeyId !== rootKeyId) fail("delegations name different roots");
    return { purpose: delegationPurpose(d), digest: digest(d), issuerKeyId: d.issuer?.keyId };
  });
  return validateManifest({ schema: APPROVAL_SCHEMA, rootKeyId, delegations: entries });
}

export function approvalBytes(manifest) {
  validateManifest(manifest);
  return Buffer.concat([
    Buffer.from("galerina.certificate-service-approval.sig.v1\0", "utf8"),
    Buffer.from(approvalCanonical(manifest), "utf8"),
  ]);
}

function decode(v) {
  if (typeof v !== "string" || v.length === 0 || v.length > 8192) fail("invalid signature encoding");
  const b = Buffer.from(v, "base64");
  if (b.toString("base64") !== v) fail("invalid signature encoding");
  return b;
}

export function verifyBundledDelegation(body, sig, root) {
  try {
    exact(sig, ["algorithm", "keyId", "ed25519Signature", "mlDsa65Signature", "approval"]);
    if (sig.algorithm !== BUNDLE_ALGORITHM || sig.keyId !== root.id || body.rootKeyId !== root.id) return false;
    const m = validateManifest(sig.approval);
    if (m.rootKeyId !== root.id) return false;
    const purpose = delegationPurpose(body);
    const entry = m.delegations.find(e => e.purpose === purpose);
    if (!entry || entry.digest !== digest(body) || entry.issuerKeyId !== body.issuer?.keyId) return false;
    const bytes = approvalBytes(m);
    const ed = decode(sig.ed25519Signature);
    return ed.length === 64 && verify(null, bytes, root.ed, ed) === true &&
      verify(null, bytes, root.ml, decode(sig.mlDsa65Signature)) === true;
  } catch { return false; }
}
