// Host adapter for the pinned governance revocation policy.
// Every profile uses the same strict, signed revocation snapshot.
import fs from "node:fs";
import path from "node:path";
import { createHash, createPublicKey, createPrivateKey } from "node:crypto";
import { loadTrustedRevocationSnapshot } from "../../../../../governance/revocation-registry.mjs";

const PINS = Object.freeze({
  "src/governance_revocation.fungi": "ead8cffb96fb920e280ed7cc674a4c4d0f8252e0b4995b56d88c9b84cf949b26",
  "wasm/governance_revocation.wat": "3d7a74f8a14f5a374eb4060c715d34e3c89cf747204c0c50404c4ad50ac160c1",
  "wasm/governance_revocation.wasm": "652d75f7a30a3c6cbdab1237888cc093523add717a816d7a47db5495c871ef7c",
});

export function loadPolicy() {
  let wasm;
  for (const [name, pin] of Object.entries(PINS)) {
    const file = new URL("../" + name, import.meta.url);
    const st = fs.lstatSync(file);
    if (!st.isFile() || st.isSymbolicLink()) throw new Error("governance revocation policy artifact type");
    const bytes = fs.readFileSync(file);
    if (createHash("sha256").update(bytes).digest("hex") !== pin) throw new Error("governance revocation policy pin mismatch");
    if (name.endsWith(".wasm")) wasm = bytes;
  }
  if (!wasm) throw new Error("governance revocation policy is missing");
  const module = new WebAssembly.Module(wasm);
  if (WebAssembly.Module.imports(module).length !== 0) throw new Error("governance revocation policy imports are forbidden");
  return new WebAssembly.Instance(module, {}).exports;
}

const validId = keyId => typeof keyId === "string" && /^[0-9a-f]{16}$/.test(keyId);

export function loadGovernanceRevocations(rootDir = ".") {
  const policy = loadPolicy();
  const snapshot = loadTrustedRevocationSnapshot(rootDir);
  const verdict = keyId => {
    const identity = validId(keyId) ? 1 : 0;
    const revoked = identity === 1 ? snapshot.isRevoked(keyId) : undefined;
    return policy.governanceRevocationK3(1, identity, revoked === true ? 1 : revoked === false ? 0 : -1);
  };
  return Object.freeze({
    signerKeyId: snapshot.signerKeyId,
    keyIds: snapshot.keyIds,
    verdict,
    // Compatibility callback: unknown identity or revocation state throws.
    isRevoked(keyId) {
      const v = verdict(keyId);
      if (v === 1) return false;
      if (v === -1) return true;
      throw new Error("revocation status is unknown for the signing key");
    },
    assertAllowed(keyId) {
      const v = verdict(keyId);
      if (v === -1) throw new Error("signing key is REVOKED");
      if (v !== 1) throw new Error("revocation status is unknown for the signing key");
    },
    lifecycleVerdict(assessment) {
      if (!assessment || typeof assessment !== "object") return 0;
      const fatal = assessment.fatal === true ? 1 : assessment.fatal === false ? 0 : -1;
      const action = assessment.action === "ok" ? 1 : assessment.action === "auto-provision" ? 2 : 0;
      return policy.governanceLifecycleK3(1, fatal, action);
    },
  });
}

function publicDer(pem) {
  if (typeof pem !== "string" || !pem.includes("-----BEGIN PUBLIC KEY-----") || pem.includes("PRIVATE KEY")) {
    throw new Error("a public key is required");
  }
  const key = createPublicKey(pem);
  if (key.asymmetricKeyType !== "ed25519") throw new Error("an Ed25519 public key is required");
  return key.export({ type: "spki", format: "der" });
}

function registeredDer(rootDir, keyId) {
  const file = path.join(rootDir, "governance", "signing-key-" + keyId + ".pub.pem");
  const st = fs.lstatSync(file);
  if (!st.isFile() || st.isSymbolicLink() || st.size > 16384) throw new Error("invalid registered public key");
  return publicDer(fs.readFileSync(file, "utf8"));
}

// Bind a bridge public key to registered governance identities. The presence
// of a public file does not establish trust; the caller still supplies the
// pinned verification key. Every matching identity is checked for revocation.
export function checkBridgePublicKey(rootDir, publicKeyPem, requestedKeyId) {
  const gate = loadGovernanceRevocations(rootDir);
  const der = publicDer(publicKeyPem);
  const dir = path.join(rootDir, "governance");
  const matches = [];
  for (const name of fs.readdirSync(dir)) {
    const m = /^signing-key-([0-9a-f]{16})\.pub\.pem$/.exec(name);
    if (!m) continue;
    let registered;
    try { registered = registeredDer(rootDir, m[1]); }
    catch {
      // An unreadable revoked key could conceal an alias of this public key.
      if (gate.keyIds.includes(m[1])) throw new Error("revoked public key cannot be read");
      continue;
    }
    if (registered.equals(der)) matches.push(m[1]);
  }
  for (const revoked of gate.keyIds) {
    if (!fs.existsSync(path.join(dir, "signing-key-" + revoked + ".pub.pem"))) {
      throw new Error("revoked public key cannot be read");
    }
  }
  for (const id of matches) {
    if (gate.verdict(id) === -1) throw new Error("signing key is REVOKED");
  }
  let keyId = requestedKeyId;
  if (keyId !== undefined) {
    if (!validId(keyId) || !matches.includes(keyId)) {
      throw new Error("bridge key ID does not match the registered public key");
    }
  } else {
    if (matches.length !== 1) throw new Error("bridge public key has no unique registered key ID");
    keyId = matches[0];
  }
  gate.assertAllowed(keyId);
  return Object.freeze({ keyId, gate });
}

export function publicKeyFromPrivatePem(privateKeyPem) {
  return createPublicKey(createPrivateKey(privateKeyPem)).export({ type: "spki", format: "pem" }).toString();
}

// Check the actual signing key against the public key named by its ID.
export function assertSigningKeyBinding(rootDir, keyId, privateKeyB64) {
  const gate = loadGovernanceRevocations(rootDir);
  gate.assertAllowed(keyId);
  const pem = Buffer.from(privateKeyB64, "base64").toString("utf8");
  const derived = publicDer(publicKeyFromPrivatePem(pem));
  if (!derived.equals(registeredDer(rootDir, keyId))) {
    throw new Error("signing key does not match the registered public key");
  }
  for (const revoked of gate.keyIds) {
    if (registeredDer(rootDir, revoked).equals(derived)) throw new Error("signing key is REVOKED");
  }
}

// Manifest admission policy. verified === 1 is required before success.
export function manifestAdmissionVerdict(present, signed, trusted, verified) {
  return loadPolicy().governanceManifestK3(present, signed, trusted, verified);
}

// Bind a manifest signer to its registered public key and refuse every revoked
// alias of that same public key.
export function assertManifestSigner(rootDir, keyId) {
  const gate = loadGovernanceRevocations(rootDir);
  gate.assertAllowed(keyId);
  const der = registeredDer(rootDir, keyId);
  for (const revoked of gate.keyIds) {
    if (registeredDer(rootDir, revoked).equals(der)) throw new Error("signing key is REVOKED");
  }
  return keyId;
}
