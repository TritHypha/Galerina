// Shared certificate service for passive hardware evidence.
// Trust starts only at the existing pinned governance root. Generating a key
// or placing a public key in governance/ never grants authority.
import fs from "node:fs";
import path from "node:path";
import { createHash, createPublicKey, generateKeyPairSync, randomBytes, sign, verify } from "node:crypto";
import { loadTrustedRevocationSnapshot } from "../../../../../governance/revocation-registry.mjs";
import {
  rotationLifetimeVerdict, rotationWindowVerdict,
  REGISTRY_ROTATION_HARD_MAX_DELEGATION_LIFETIME_SECONDS,
} from "../../framework-app-kernel/host/registry-rotation-policy.mjs";
import { loadPolicy } from "./policy.mjs";

export const POLICY_SCHEMA = "galerina-certificate-policy/v1";
export const CERTIFICATE_SCHEMA = "galerina-sensor-certificate/v1";
export const EVIDENCE_SCHEMA = "galerina-signed-hardware-evidence/v2";
export const ISSUER_ROLE = "hardware-sensor-certificates.issue";
export const SENSOR_SCOPE = "hardware-evidence.sign";
export const MAX_CERTIFICATE_MS = 5 * 60 * 1000;
export const DELEGATION_FILE = "packages/fungi/core/generic-hardware-evidence/certificate-policy.json";

export function canonical(value) {
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  if (value !== null && typeof value === "object") {
    return "{" + Object.keys(value).sort().map(k => JSON.stringify(k) + ":" + canonical(value[k])).join(",") + "}";
  }
  if (value === undefined || (typeof value === "number" && !Number.isFinite(value))) throw new Error("noncanonical value");
  return JSON.stringify(value);
}
const sha = b => createHash("sha256").update(b).digest("hex");
const domain = (name, body) => Buffer.from(name + "\0" + canonical(body), "utf8");
export const policyPreimage = body => domain("galerina.certificate-policy.sig.v1", body);
const certPreimage = body => domain("galerina.sensor-certificate.sig.v1", body);
const evidencePreimage = body => domain("galerina.hardware-evidence.sig.v2", body);

function exact(obj, keys) {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) throw new Error("malformed object");
  const actual = Object.keys(obj).sort(), expected = [...keys].sort();
  if (actual.length !== expected.length || actual.some((k, i) => k !== expected[i])) throw new Error("unexpected object fields");
}
function b64(value, max = 8192) {
  if (typeof value !== "string" || value.length === 0 || value.length > max) throw new Error("invalid base64");
  const b = Buffer.from(value, "base64");
  if (b.toString("base64") !== value) throw new Error("invalid base64");
  return b;
}
function edPublic(encoded) {
  const key = createPublicKey({ key: b64(encoded, 256), format: "der", type: "spki" });
  if (key.asymmetricKeyType !== "ed25519") throw new Error("expected Ed25519 public key");
  return key;
}
export function publicText(key) { return key.export({ type: "spki", format: "der" }).toString("base64"); }
export function keyIdOf(key) {
  const k = typeof key === "string" ? edPublic(key) : key;
  return sha(k.export({ type: "spki", format: "der" })).slice(0, 16);
}
function bounded(root, relative, max = 65536) {
  const file = path.join(root, relative);
  const parts = relative.split("/");
  for (let i = 1; i < parts.length; i++) {
    const dir = fs.lstatSync(path.join(root, ...parts.slice(0, i)));
    if (!dir.isDirectory() || dir.isSymbolicLink()) throw new Error("invalid trust directory");
  }
  const st = fs.lstatSync(file);
  if (!st.isFile() || st.isSymbolicLink() || st.size < 1 || st.size > max) throw new Error("invalid trust file");
  const data = fs.readFileSync(file);
  if (data.length !== st.size) throw new Error("trust file changed");
  return data;
}
function jsonFile(root, relative) {
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bounded(root, relative)));
}
function instant(v) {
  if (typeof v !== "string") throw new Error("invalid time");
  const n = Date.parse(v);
  if (!Number.isFinite(n) || new Date(n).toISOString() !== v) throw new Error("invalid time");
  return n;
}
function signed(key, message, signature, algorithm = null) {
  try { return verify(algorithm, message, key, b64(signature)) === true; }
  catch { return false; }
}
class Denied extends Error {}
function deny(message) { throw new Denied(message); }

// Read only public governance material. The root is selected exclusively by
// the existing trust-anchor pin.
export function loadGovernanceTrust(root) {
  const revocations = loadTrustedRevocationSnapshot(root);
  const anchor = jsonFile(root, "governance/trust-anchor.json");
  const rootId = anchor.registrySigningRootKeyId;
  if (anchor.schemaVersion !== 1 || typeof rootId !== "string" || !/^[0-9a-f]{16}$/.test(rootId)) {
    throw new Error("invalid governance trust anchor");
  }
  if (revocations.signerKeyId !== rootId || revocations.isRevoked(rootId)) deny("governance root is revoked or mismatched");
  const gov = path.join(root, "governance");
  const ed = createPublicKey(bounded(root, "governance/signing-key-" + rootId + ".pub.pem"));
  if (ed.asymmetricKeyType !== "ed25519") throw new Error("invalid root key");
  const rawMl = b64(bounded(root, "governance/signing-key-" + rootId + ".mldsa.pub.b64").toString("utf8").trim());
  if (rawMl.length !== 1952) throw new Error("invalid root ML-DSA key");
  const ml = createPublicKey({ key: { kty: "AKP", alg: "ML-DSA-65", pub: rawMl.toString("base64url") }, format: "jwk" });

  // Existing governance keys belong to the root, registry, or other purposes.
  // A certificate issuer and its sensors must use separate keys.
  const reservedIds = new Set();
  const reservedFingerprints = new Set([keyIdOf(ed)]);
  for (const name of fs.readdirSync(gov)) {
    const m = /^signing-key-([0-9a-f]{16})\.pub\.pem$/.exec(name);
    if (m) {
      reservedIds.add(m[1]);
      const key = createPublicKey(bounded(root, "governance/" + name));
      reservedFingerprints.add(keyIdOf(key));
    }
    const d = /^registry-delegation-([0-9a-f]{16})-v[1-9][0-9]*\.json$/.exec(name);
    if (d) reservedIds.add(d[1]);
  }
  return { rootId, ed, ml, revocations, reservedIds, reservedFingerprints };
}

function checkPolicy(policy, trust, now) {
  exact(policy, ["schema", "serial", "rootKeyId", "issuedAt", "notBefore", "notAfter", "issuer", "roles", "maxCertificateMs", "rootSignature"]);
  if (policy.schema !== POLICY_SCHEMA) deny("unsupported certificate policy");
  if (!Number.isSafeInteger(policy.serial) || policy.serial < 1) deny("invalid certificate policy serial");
  if (policy.rootKeyId !== trust.rootId) deny("certificate policy root mismatch");
  if (!Array.isArray(policy.roles) || policy.roles.length !== 1 || policy.roles[0] !== ISSUER_ROLE) deny("certificate policy role mismatch");
  exact(policy.issuer, ["keyId", "publicKey"]);
  const issuer = edPublic(policy.issuer.publicKey);
  const issuerId = keyIdOf(issuer);
  if (policy.issuer.keyId !== issuerId) deny("issuer identity mismatch");
  if (trust.reservedIds.has(issuerId) || trust.reservedFingerprints.has(issuerId)) deny("certificate issuer must be separate from existing governance keys");
  if (trust.revocations.isRevoked(issuerId)) deny("certificate issuer is revoked");
  const issued = instant(policy.issuedAt), start = instant(policy.notBefore), end = instant(policy.notAfter);
  if (rotationLifetimeVerdict(end - start, REGISTRY_ROTATION_HARD_MAX_DELEGATION_LIFETIME_SECONDS * 1000) !== "ok" ||
      end <= start || issued > start) deny("invalid certificate policy lifetime");
  if (now < start || now >= end) deny("certificate policy is not active");
  if (!Number.isSafeInteger(policy.maxCertificateMs) || policy.maxCertificateMs < 1 || policy.maxCertificateMs > MAX_CERTIFICATE_MS) {
    deny("invalid certificate lifetime limit");
  }
  const { rootSignature: sig, ...body } = policy;
  exact(sig, ["algorithm", "keyId", "ed25519Signature", "mlDsa65Signature"]);
  if (sig.algorithm !== "Ed25519+ML-DSA-65" || sig.keyId !== trust.rootId) deny("certificate policy signature mismatch");
  const message = policyPreimage(body);
  if (!signed(trust.ed, message, sig.ed25519Signature) || !signed(trust.ml, message, sig.mlDsa65Signature)) {
    deny("certificate policy is not signed by the pinned root");
  }
  return { issuer, issuerId, start, end, digest: sha(canonical(policy)) };
}

// The factory binds one trust root. Production uses only the fixed wrapper in
// host/index.mjs; tests supply an isolated directory with ephemeral public keys.
export function createCertificateAuthority({ root, now = () => Date.now() }) {
  const revokedCertificates = new Set();
  let highestSerial = 0;
  let highestDigest;

  function current() {
    const trust = loadGovernanceTrust(root);
    const policy = jsonFile(root, DELEGATION_FILE);
    const at = now();
    if (!Number.isSafeInteger(at)) throw new Error("invalid clock");
    const checked = checkPolicy(policy, trust, at);
    if (policy.serial < highestSerial || (policy.serial === highestSerial && checked.digest !== highestDigest)) {
      deny("certificate policy rollback");
    }
    highestSerial = policy.serial;
    highestDigest = checked.digest;
    return { trust, policy, checked, at };
  }

  function verifyCertificate(certificate, expected, state = current()) {
    const p = loadPolicy();
    let rootVerified = 1, issuerVerified = 0, revoked = 0, scopeMatch = 0, active = 0, lifetimeOk = 0;
    try {
      exact(certificate, ["body", "signature"]);
      const c = certificate.body;
      exact(c, ["schema", "serial", "issuerKeyId", "policyDigest", "subjectKeyId", "publicKey", "scope", "deviceId", "kind", "notBefore", "notAfter"]);
      const subject = edPublic(c.publicKey);
      const id = keyIdOf(subject);
      issuerVerified = signed(state.checked.issuer, certPreimage(c), certificate.signature) ? 1 : -1;
      revoked = revokedCertificates.has(c.serial) || state.trust.revocations.isRevoked(id) ||
        state.trust.revocations.isRevoked(c.issuerKeyId) ? 1 : 0;
      scopeMatch = c.schema === CERTIFICATE_SCHEMA && c.scope === SENSOR_SCOPE &&
        c.issuerKeyId === state.checked.issuerId && c.policyDigest === state.checked.digest &&
        c.subjectKeyId === id && id !== state.checked.issuerId &&
        !state.trust.reservedIds.has(id) && !state.trust.reservedFingerprints.has(id) &&
        c.deviceId === expected.deviceId && c.kind === expected.kind ? 1 : -1;
      active = Number.isSafeInteger(c.notBefore) && Number.isSafeInteger(c.notAfter) &&
        state.at >= c.notBefore && state.at < c.notAfter ? 1 : -1;
      lifetimeOk = Number.isSafeInteger(c.notBefore) && Number.isSafeInteger(c.notAfter) &&
        c.notAfter > c.notBefore &&
        rotationLifetimeVerdict(c.notAfter - c.notBefore, state.policy.maxCertificateMs) === "ok" &&
        rotationWindowVerdict(c.notBefore < state.checked.start, c.notAfter > state.checked.end, false, false) === "ok" ? 1 : -1;
      const verdict = p.genericCertificateK3(rootVerified, issuerVerified, revoked, scopeMatch, active, lifetimeOk);
      return { verdict, subject: verdict === 1 ? subject : undefined };
    } catch {
      return { verdict: -1, subject: undefined };
    }
  }

  return Object.freeze({
    status() {
      try { const s = current(); return Object.freeze({ verdict: 1, issuerKeyId: s.checked.issuerId, serial: s.policy.serial }); }
      catch (e) { return Object.freeze({ verdict: e instanceof Denied ? -1 : 0, reason: String(e?.message || e) }); }
    },
    // The issuer key is supplied by protected custody. This service never
    // creates or distributes an issuer key.
    openIssuer(issuerPrivateKey) {
      const state = current();
      const pub = createPublicKey(issuerPrivateKey);
      if (keyIdOf(pub) !== state.checked.issuerId) deny("issuer custody does not match the delegated key");
      return Object.freeze({
        issue(publicKey, device) {
          const s = current();
          if (keyIdOf(createPublicKey(issuerPrivateKey)) !== s.checked.issuerId) deny("issuer custody changed");
          const encoded = publicText(publicKey);
          const id = keyIdOf(encoded);
          if (s.trust.reservedIds.has(id) || s.trust.reservedFingerprints.has(id) ||
              id === s.checked.issuerId || s.trust.revocations.isRevoked(id)) deny("sensor key is not eligible");
          if (!device || typeof device.id !== "string" || !device.id || device.id.length > 160 ||
              !["cpu", "gpu"].includes(device.kind)) deny("invalid certificate device");
          const body = {
            schema: CERTIFICATE_SCHEMA, serial: randomBytes(16).toString("hex"),
            issuerKeyId: s.checked.issuerId, policyDigest: s.checked.digest,
            subjectKeyId: id, publicKey: encoded, scope: SENSOR_SCOPE,
            deviceId: device.id, kind: device.kind,
            notBefore: s.at, notAfter: Math.min(s.at + s.policy.maxCertificateMs, s.checked.end),
          };
          const certificate = { body, signature: sign(null, certPreimage(body), issuerPrivateKey).toString("base64") };
          if (verifyCertificate(certificate, { deviceId: device.id, kind: device.kind }, s).verdict !== 1) {
            deny("issued certificate failed verification");
          }
          return structuredClone(certificate);
        },
        revoke(serial) {
          if (typeof serial !== "string" || !/^[0-9a-f]{32}$/.test(serial)) throw new Error("invalid certificate serial");
          revokedCertificates.add(serial);
        },
      });
    },
    canRenew(certificate) {
      try {
        const state = current();
        const c = certificate.body;
        return state.at >= c.notAfter && !revokedCertificates.has(c.serial) &&
          !state.trust.revocations.isRevoked(c.subjectKeyId) &&
          c.policyDigest === state.checked.digest;
      } catch { return false; }
    },
    verifyCertificate(certificate, expected) {
      try { return verifyCertificate(certificate, expected).verdict; }
      catch (e) { return e instanceof Denied ? -1 : 0; }
    },
    verifyEvidence(envelope, expected) {
      try {
        const state = current();
        exact(envelope, ["body", "signature", "certificate"]);
        const cert = verifyCertificate(envelope.certificate, expected, state);
        if (cert.verdict !== 1) return { verdict: cert.verdict, reason: "certificate refused" };
        const b = envelope.body;
        exact(b, ["schema", "nonce", "reading"]);
        if (b.schema !== EVIDENCE_SCHEMA || typeof expected.nonce !== "string" ||
            !/^[0-9a-f]{64}$/.test(expected.nonce) || b.nonce !== expected.nonce) {
          return { verdict: -1, reason: "evidence challenge mismatch" };
        }
        if (!signed(cert.subject, evidencePreimage(b), envelope.signature)) {
          return { verdict: -1, reason: "evidence signature mismatch" };
        }
        const r = b.reading;
        exact(r, ["schema", "deviceId", "kind", "vendor", "model", "arch", "tempC", "limitC", "powerW", "ratedW", "clockMHz", "utilPct", "throttle", "ageMs"]);
        if (r.schema !== "galerina-hardware-evidence/v2" || r.deviceId !== expected.deviceId || r.kind !== expected.kind) {
          return { verdict: -1, reason: "evidence device mismatch" };
        }
        for (const f of ["tempC", "limitC", "powerW", "ratedW", "clockMHz", "utilPct", "throttle", "ageMs"]) {
          if (!Number.isSafeInteger(r[f]) || r[f] < -128 || r[f] > 2147483647) return { verdict: 0, reason: "invalid evidence measurement" };
        }
        return { verdict: 1, reading: Object.freeze({ ...r }) };
      } catch (e) {
        return { verdict: e instanceof Denied ? -1 : 0, reason: String(e?.message || e) };
      }
    },
  });
}

export function signHardwareEvidence(reading, nonce, privateKey, certificate) {
  if (typeof nonce !== "string" || !/^[0-9a-f]{64}$/.test(nonce)) throw new Error("invalid challenge");
  const body = { schema: EVIDENCE_SCHEMA, nonce, reading: { ...reading } };
  return { body, signature: sign(null, evidencePreimage(body), privateKey).toString("base64"), certificate: structuredClone(certificate) };
}

export function generateSensorKey() {
  return generateKeyPairSync("ed25519");
}

// Prepare an unsigned request for the offline root owner. This grants no trust.
export function draftCertificatePolicy({ rootKeyId, issuerPublicKey, serial = 1, issuedAt, lifetimeDays = 30 }) {
  if (typeof rootKeyId !== "string" || !/^[0-9a-f]{16}$/.test(rootKeyId)) throw new Error("invalid root key id");
  if (!Number.isSafeInteger(serial) || serial < 1) throw new Error("invalid serial");
  if (!Number.isSafeInteger(lifetimeDays) || lifetimeDays < 1 || lifetimeDays > 90) throw new Error("invalid lifetime");
  const start = instant(issuedAt);
  const publicKey = publicText(issuerPublicKey);
  const keyId = keyIdOf(publicKey);
  return {
    schema: POLICY_SCHEMA, serial, rootKeyId, issuedAt, notBefore: issuedAt,
    notAfter: new Date(start + lifetimeDays * 86400000).toISOString(),
    issuer: { keyId, publicKey }, roles: [ISSUER_ROLE], maxCertificateMs: MAX_CERTIFICATE_MS,
  };
}
