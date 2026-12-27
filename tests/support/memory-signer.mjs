// Test-only signing fixture. Private keys remain in the test process memory
// and are passed to child processes through their environment.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createPrivateKey, createPublicKey, generateKeyPairSync, randomBytes } from "node:crypto";
import { signRegistryObject } from "../../governance/revocation-registry.mjs";
import { freshRevocations, resetTestRevocationCheckpoint } from "./fresh-revocations.mjs";

export async function installMemorySigner(dir, { hybrid = false, pin = true } = {}) {
  const root = path.resolve(dir);
  const rel = path.relative(path.resolve(os.tmpdir()), root);
  if (!rel || rel.startsWith("..") || path.isAbsolute(rel)) {
    throw new Error("memory signing fixture requires a temporary directory");
  }
  const governance = path.join(root, "governance");
  fs.mkdirSync(governance, { recursive: true });
  const keyId = randomBytes(8).toString("hex");
  let privatePem, publicPem;
  const env = {
    GALERINA_SIGNING_KEY_ID: keyId,
    GALERINA_SIGNING_KEY_CREATED: new Date().toISOString(),
  };
  if (hybrid) {
    const cc = await import("../../packages-ts/galerina-core-compiler/dist/index.js");
    const kp = await cc.generateHybridGovernanceKeyPair(keyId);
    publicPem = createPublicKey({ key: Buffer.from(kp.publicKey), format: "der", type: "spki" }).export({ type: "spki", format: "pem" });
    privatePem = createPrivateKey({ key: Buffer.from(kp.privateKey), format: "der", type: "pkcs8" }).export({ type: "pkcs8", format: "pem" });
    fs.writeFileSync(path.join(governance, "signing-key-" + keyId + ".mldsa.pub.b64"), Buffer.from(kp.mlDsaPublicKey).toString("base64"));
    env.GALERINA_SIGNING_ALGORITHM = kp.algorithm;
    env.GALERINA_SIGNING_MLDSA_PRIVATE_KEY_B64 = Buffer.from(kp.mlDsaPrivateKey).toString("base64");
  } else {
    const pair = generateKeyPairSync("ed25519", {
      publicKeyEncoding: { type: "spki", format: "pem" },
      privateKeyEncoding: { type: "pkcs8", format: "pem" },
    });
    privatePem = pair.privateKey;
    publicPem = pair.publicKey;
  }
  fs.writeFileSync(path.join(governance, "signing-key-" + keyId + ".pub.pem"), publicPem);
  env.GALERINA_SIGNING_PRIVATE_KEY_B64 = Buffer.from(privatePem).toString("base64");
  const registryPath = path.join(governance, "revocations.json");
  const write = (ids = []) => {
    fs.writeFileSync(registryPath, JSON.stringify(signRegistryObject(
      freshRevocations(root, ids),
      privatePem, keyId), null, 2));
  };
  const pinRoot = () => {
    resetTestRevocationCheckpoint(root);
    fs.writeFileSync(path.join(governance, "trust-anchor.json"),
      JSON.stringify({ schemaVersion: 1, registrySigningRootKeyId: keyId }));
    write([]);
  };
  if (pin) pinRoot();
  return { keyId, privatePem, env, registryPath, write, pinRoot };
}

export function developmentReceipt(result) {
  const text = String(result.stdout ?? "");
  const prefix = "Development verification receipt (public): ";
  const line = text.split(String.fromCharCode(10)).map(l => l.trim()).find(l => l.startsWith(prefix));
  if (!line) throw new Error("build did not print a development verification receipt: " + text + String(result.stderr ?? ""));
  return line.slice(prefix.length).trim();
}
