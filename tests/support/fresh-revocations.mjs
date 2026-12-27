// Test-only version 2 revocation-list bodies. Contains no keys.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export function freshRevocations(dir, ids = [], overrides = {}) {
  let sequence = 0;
  for (const name of ["revocations.json", "revocations-checkpoint.json"]) {
    try {
      const data = JSON.parse(fs.readFileSync(path.join(dir, "governance", name), "utf8"));
      if (Number.isSafeInteger(data.sequence) && data.sequence > sequence) sequence = data.sequence;
    } catch {
      // Tests may deliberately leave a missing or damaged registry.
    }
  }
  const now = Date.now();
  return {
    schemaVersion: 2,
    appendOnly: true,
    issuedAt: new Date(now - 1000).toISOString(),
    expiresAt: new Date(now + 24 * 60 * 60 * 1000).toISOString(),
    sequence: sequence + 1,
    revoked: ids.map(keyId => ({ keyId })),
    ...overrides,
  };
}

// Start an independent scenario in a disposable test directory.
export function resetTestRevocationCheckpoint(dir) {
  const root = path.resolve(dir);
  const rel = path.relative(path.resolve(os.tmpdir()), root);
  if (!rel || rel.startsWith("..") || path.isAbsolute(rel)) {
    throw new Error("revocation checkpoint reset requires a temporary directory");
  }
  fs.rmSync(path.join(root, "governance", "revocations-checkpoint.json"), { force: true });
  fs.rmSync(path.join(root, "governance", "revocations-checkpoint.json.initialized"), { force: true });
}
