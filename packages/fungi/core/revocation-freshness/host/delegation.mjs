// Root-authorized delegation for revocation-list renewal only.
// This module reads public trust material and never reads private keys.
import fs from "node:fs";
import path from "node:path";
import { createHash, createPublicKey, verify } from "node:crypto";
import { BUNDLE_ALGORITHM, verifyBundledDelegation } from "../../certificate-service/host/approval.mjs";

export const RENEWAL_DELEGATION_FILE = "governance/revocation-renewal-delegation.json";
export const RENEWAL_DENIALS_FILE = "governance/revocation-renewal-denials.json";
export const RENEWAL_PURPOSE = "revocation-list.renew";
export const DELEGATION_SCHEMA = "galerina.revocation-renewal-delegation/v1";
export const DENIALS_SCHEMA = "galerina.revocation-renewal-denials/v1";
export const MAX_RENEWAL_DELEGATION_DAYS = 90;
const DAY = 86400000;
const ID = /^[0-9a-f]{16}$/;

export const plain = v => v !== null && typeof v === "object" && !Array.isArray(v);
const fail = message => { throw new Error("revocation registry " + message); };

export function canonicalRenewal(v) {
  if (Array.isArray(v)) return "[" + v.map(canonicalRenewal).join(",") + "]";
  if (plain(v)) return "{" + Object.keys(v).sort().map(k => JSON.stringify(k) + ":" + canonicalRenewal(v[k])).join(",") + "}";
  if (v === undefined) fail("contains an undefined value");
  return JSON.stringify(v);
}
export const renewalHash = v => createHash("sha256").update(canonicalRenewal(v)).digest("hex");

function domain(name, body) {
  return Buffer.concat([Buffer.from(name + "\0", "utf8"), Buffer.from(canonicalRenewal(body), "utf8")]);
}
export function renewalDelegationBytes(d) {
  const { rootSignature, ...body } = d;
  return domain("galerina.revocation-renewal-delegation.sig.v1", body);
}
export function renewalDenialsBytes(d) {
  const { rootSignature, ...body } = d;
  return domain("galerina.revocation-renewal-denials.sig.v1", body);
}
export function delegatedRevocationBytes(d) {
  const { signature, ...body } = d;
  return domain("galerina.delegated-revocation-list.sig.v1", body);
}

function exact(v, keys, optional = []) {
  if (!plain(v)) fail("contains a malformed renewal object");
  for (const k of keys) if (!Object.hasOwn(v, k)) fail("is missing renewal field: " + k);
  for (const k of Object.keys(v)) if (!keys.includes(k) && !optional.includes(k)) fail("contains an unknown renewal field: " + k);
}
function instant(v) {
  if (typeof v !== "string") fail("has a missing or invalid signed time");
  const n = Date.parse(v);
  if (!Number.isFinite(n) || new Date(n).toISOString() !== v) fail("has a missing or invalid signed time");
  return n;
}
function decode(v, max = 8192) {
  if (typeof v !== "string" || v.length === 0 || v.length > max) fail("contains invalid renewal encoding");
  const b = Buffer.from(v, "base64");
  if (b.toString("base64") !== v) fail("contains invalid renewal encoding");
  return b;
}
export function renewalPublicKey(encoded) {
  const key = createPublicKey({ key: decode(encoded, 256), format: "der", type: "spki" });
  if (key.asymmetricKeyType !== "ed25519") fail("renewal issuer is not Ed25519");
  return key;
}
export function renewalKeyText(key) {
  return key.export({ type: "spki", format: "der" }).toString("base64");
}
export function renewalKeyId(key) {
  return createHash("sha256").update(key.export({ type: "spki", format: "der" })).digest("hex").slice(0, 16);
}

export function readPublicJson(root, relative, optional = false) {
  const parts = relative.split("/");
  let file = path.resolve(root);
  for (let i = 0; i < parts.length; i++) {
    file = path.join(file, parts[i]);
    let st;
    try { st = fs.lstatSync(file); }
    catch (e) {
      if (optional && e.code === "ENOENT") return undefined;
      throw e;
    }
    if (st.isSymbolicLink()) fail("contains a linked trust path: " + relative);
    if (i < parts.length - 1) {
      if (!st.isDirectory()) fail("contains an invalid trust directory");
    } else if (!st.isFile() || st.size > 4 * 1024 * 1024) {
      fail("contains an invalid trust file: " + relative);
    }
  }
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(fs.readFileSync(file)));
}

function publicBytes(root, relative) {
  const file = path.join(root, relative);
  const st = fs.lstatSync(file);
  if (!st.isFile() || st.isSymbolicLink() || st.size > 65536) fail("contains an invalid public key file");
  return fs.readFileSync(file);
}

export function renewalRoot(root) {
  const anchor = readPublicJson(root, "governance/trust-anchor.json");
  const id = anchor?.registrySigningRootKeyId;
  if (typeof id !== "string" || !ID.test(id)) fail("requires a pinned root for delegated renewal");
  const ed = createPublicKey(publicBytes(root, "governance/signing-key-" + id + ".pub.pem"));
  if (ed.asymmetricKeyType !== "ed25519") fail("pinned root is not Ed25519");
  const raw = decode(publicBytes(root, "governance/signing-key-" + id + ".mldsa.pub.b64").toString("utf8").trim());
  if (raw.length !== 1952) fail("pinned root ML-DSA public key is invalid");
  const ml = createPublicKey({ key: { kty: "AKP", alg: "ML-DSA-65", pub: raw.toString("base64url") }, format: "jwk" });
  return { id, ed, ml };
}

function check(key, message, signature) {
  try { return verify(null, message, key, decode(signature)) === true; }
  catch { return false; }
}

function verifyRoot(root, object, bytes) {
  const pin = renewalRoot(root);
  const sig = object.rootSignature;
  if (object.schema === DELEGATION_SCHEMA && plain(sig) && sig.algorithm === BUNDLE_ALGORITHM) {
    const { rootSignature, ...body } = object;
    if (!verifyBundledDelegation(body, sig, pin)) fail("renewal authorization is not signed by the pinned root");
    return pin;
  }
  exact(sig, ["algorithm", "keyId", "ed25519Signature", "mlDsa65Signature"]);
  if (object.rootKeyId !== pin.id || sig.keyId !== pin.id || sig.algorithm !== "Ed25519+ML-DSA-65" ||
      !check(pin.ed, bytes, sig.ed25519Signature) || !check(pin.ml, bytes, sig.mlDsa65Signature)) {
    fail("renewal authorization is not signed by the pinned root");
  }
  return pin;
}

function entries(v) {
  if (!Array.isArray(v)) fail("contains a malformed revoked array");
  const seen = new Set();
  for (const e of v) {
    if (!plain(e) || typeof e.keyId !== "string" || !ID.test(e.keyId) || seen.has(e.keyId)) {
      fail("contains a malformed or duplicate keyId");
    }
    seen.add(e.keyId);
  }
  return v;
}

export function validateRenewalDelegation(d) {
  exact(d, ["schema", "purpose", "serial", "rootKeyId", "issuer", "issuedAt", "expiresAt", "maxListDays", "baseline"], ["rootSignature"]);
  if (d.schema !== DELEGATION_SCHEMA || d.purpose !== RENEWAL_PURPOSE) fail("renewal delegation has the wrong purpose");
  if (!Number.isSafeInteger(d.serial) || d.serial < 1) fail("renewal delegation has an invalid serial");
  exact(d.issuer, ["keyId", "publicKey"]);
  const issuer = renewalPublicKey(d.issuer.publicKey);
  if (d.issuer.keyId !== renewalKeyId(issuer)) fail("renewal issuer identity mismatch");
  const start = instant(d.issuedAt), end = instant(d.expiresAt);
  if (end <= start || end - start > MAX_RENEWAL_DELEGATION_DAYS * DAY) fail("renewal delegation has an invalid lifetime");
  if (!Number.isInteger(d.maxListDays) || d.maxListDays < 1 || d.maxListDays > 30) fail("renewal delegation has an invalid list lifetime");
  exact(d.baseline, ["sequence", "digest", "revoked"], ["note"]);
  if (!Number.isSafeInteger(d.baseline.sequence) || d.baseline.sequence < 0 ||
      typeof d.baseline.digest !== "string" || !/^[0-9a-f]{64}$/.test(d.baseline.digest)) {
    fail("renewal delegation has an invalid baseline");
  }
  entries(d.baseline.revoked);
  if (d.baseline.revoked.some(e => e.keyId === d.rootKeyId || e.keyId === d.issuer.keyId)) {
    fail("renewal delegation names a revoked root or issuer");
  }
  return { issuer, start, end };
}

function collectStrings(v, out) {
  if (typeof v === "string") out.add(v);
  else if (Array.isArray(v)) for (const x of v) collectStrings(x, out);
  else if (plain(v)) for (const x of Object.values(v)) collectStrings(x, out);
}

export function assertSeparateRenewalIssuer(root, d) {
  const issuer = renewalPublicKey(d.issuer.publicKey);
  const id = renewalKeyId(issuer);
  const text = renewalKeyText(issuer);
  const raw = issuer.export({ type: "spki", format: "der" }).subarray(-32);
  const fingerprints = new Set([id, text, createHash("sha256").update(raw).digest("hex"),
    createHash("sha256").update(issuer.export({ type: "spki", format: "der" })).digest("hex"),
    issuer.export({ type: "spki", format: "pem" }).toString()]);
  if (id === d.rootKeyId) fail("renewal issuer must be separate from the root");
  const gov = path.join(root, "governance");
  for (const name of fs.readdirSync(gov)) {
    const m = /^signing-key-([0-9a-f]{16})\.pub\.pem$/.exec(name);
    if (m) {
      const key = createPublicKey(publicBytes(root, "governance/" + name));
      if (m[1] === id || renewalKeyId(key) === id || renewalKeyText(key) === text) {
        fail("renewal issuer must be separate from existing governance keys");
      }
    }
    if (/^registry-delegation-.*\.json$/.test(name)) {
      const other = readPublicJson(root, "governance/" + name);
      const strings = new Set();
      collectStrings(other, strings);
      if (name.includes(id) || [...fingerprints].some(x => strings.has(x))) {
        fail("renewal issuer must be separate from package and registry issuers");
      }
    }
  }
  for (const relative of [
    "governance/program-certificate-policy.json",
    "packages/fungi/core/generic-hardware-evidence/certificate-policy.json",
  ]) {
    const other = readPublicJson(root, relative, true);
    if (other !== undefined) {
      const strings = new Set();
      // A combined approval lists the identifiers of all separate issuers.
      // Those identifiers describe the approval, not the issuer of this policy.
      if (plain(other) && plain(other.rootSignature) && other.rootSignature.algorithm === BUNDLE_ALGORITHM) {
        const { approval, ...signature } = other.rootSignature;
        collectStrings({ ...other, rootSignature: signature }, strings);
      } else collectStrings(other, strings);
      if ([...fingerprints].some(x => strings.has(x))) {
        fail("renewal issuer must be separate from program and hardware certificate issuers");
      }
    }
  }
}

export function loadRenewalDelegation(root) {
  const d = readPublicJson(root, RENEWAL_DELEGATION_FILE, true);
  if (d === undefined) return undefined;
  const info = validateRenewalDelegation(d);
  verifyRoot(root, d, renewalDelegationBytes(d));
  assertSeparateRenewalIssuer(root, d);
  return { delegation: d, digest: renewalHash(d), ...info };
}

export function validateRenewalDenials(d) {
  exact(d, ["schema", "rootKeyId", "serial", "denied"], ["rootSignature"]);
  if (d.schema !== DENIALS_SCHEMA || !Number.isSafeInteger(d.serial) || d.serial < 1) fail("renewal denial notice is malformed");
  entries(d.denied);
  return d;
}

export function loadRenewalDenials(root) {
  const d = readPublicJson(root, RENEWAL_DENIALS_FILE, true);
  if (d === undefined) return undefined;
  validateRenewalDenials(d);
  verifyRoot(root, d, renewalDenialsBytes(d));
  return d;
}

export function verifyDelegatedRevocation(root, data, now = Date.now(), { allowExpired = false } = {}) {
  const loaded = loadRenewalDelegation(root);
  if (!loaded) fail("renewal delegation is missing (FUNGI-REVOCATION-DELEGATION)");
  const { delegation: d, digest, issuer, start, end } = loaded;
  const sig = data?.signature;
  exact(sig, ["keyId", "algorithm", "value"]);
  if (data.renewalDelegation !== digest || sig.keyId !== d.issuer.keyId || sig.algorithm !== "ed25519" ||
      !check(issuer, delegatedRevocationBytes(data), sig.value)) {
    fail("delegated revocation list signature or delegation is invalid (FUNGI-REVOCATION-DELEGATION)");
  }
  const denials = loadRenewalDenials(root);
  const revoked = new Set(entries(data.revoked).map(e => e.keyId));
  if (revoked.has(d.issuer.keyId) || denials?.denied.some(e => e.keyId === d.issuer.keyId)) {
    fail("renewal issuer is REVOKED (FUNGI-REVOCATION-ISSUER)");
  }
  if (revoked.has(d.rootKeyId)) fail("revocation list revokes the pinned root");
  const issued = instant(data.issuedAt), expires = instant(data.expiresAt);
  const next = new Map(data.revoked.map(e => [e.keyId, canonicalRenewal(e)]));
  const preserved = d.baseline.revoked.every(e => next.get(e.keyId) === canonicalRenewal(e)) &&
    Object.hasOwn(data, "note") === Object.hasOwn(d.baseline, "note") &&
    canonicalRenewal(Object.hasOwn(data, "note") ? data.note : "") ===
      canonicalRenewal(Object.hasOwn(d.baseline, "note") ? d.baseline.note : "");
  const within = issued >= start && expires <= end && expires > issued &&
    expires - issued <= d.maxListDays * DAY &&
    Number.isSafeInteger(data.sequence) && data.sequence > d.baseline.sequence;
  const active = allowExpired ? issued <= now : now >= start && now < end;
  return {
    rootId: d.rootKeyId, issuerId: d.issuer.keyId, delegation: d, digest,
    flags: [1, d.purpose === RENEWAL_PURPOSE ? 1 : 0, 1, active ? 1 : 0, within ? 1 : 0, preserved ? 1 : 0],
  };
}
