// Test-only fixture. Creates an independent ephemeral revocation root inside a
// temporary directory. Production code never imports this module.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { generateKeyPairSync, randomBytes } from "node:crypto";
import { signRegistryObject } from "../../governance/revocation-registry.mjs";
import { freshRevocations, resetTestRevocationCheckpoint } from "./fresh-revocations.mjs";

export function installSignedRevocations(dir, revoked = []) {
  const root = path.resolve(dir);
  const temp = path.resolve(os.tmpdir());
  const rel = path.relative(temp, root);
  if (!rel || rel.startsWith("..") || path.isAbsolute(rel)) {
    throw new Error("signed revocation fixture requires a temporary directory");
  }
  const governance = path.join(root, "governance");
  fs.mkdirSync(governance, { recursive: true });
  const pair = generateKeyPairSync("ed25519", {
    publicKeyEncoding: { type: "spki", format: "pem" },
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
  });
  let rootId;
  do { rootId = randomBytes(8).toString("hex"); }
  while (fs.existsSync(path.join(governance, "signing-key-" + rootId + ".pub.pem")) || revoked.includes(rootId));
  fs.writeFileSync(path.join(governance, "signing-key-" + rootId + ".pub.pem"), pair.publicKey);
  fs.writeFileSync(path.join(governance, "trust-anchor.json"),
    JSON.stringify({ schemaVersion: 1, registrySigningRootKeyId: rootId }));
  // Installing a new independent test root starts a new fixture.
  resetTestRevocationCheckpoint(root);
  const registryPath = path.join(governance, "revocations.json");
  const write = (ids = []) => {
    const body = freshRevocations(root, ids);
    fs.writeFileSync(registryPath, JSON.stringify(signRegistryObject(body, pair.privateKey, rootId), null, 2));
  };
  write(revoked);
  return { rootId, registryPath, write };
}
