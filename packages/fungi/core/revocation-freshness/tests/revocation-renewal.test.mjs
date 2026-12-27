import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { generateKeyPairSync, sign } from "node:crypto";
import { spawnSync } from "node:child_process";
import {
  assertRegistryTrustworthy, initializeRevocationCheckpoint, loadTrustedRevocationSnapshot,
  signRegistryObject, revocationSigningBytes,
} from "../../../../../governance/revocation-registry.mjs";
import {
  loadFreshnessPolicy, readRevocationCheckpoint, revocationDigest,
} from "../host/index.mjs";
import {
  RENEWAL_DELEGATION_FILE, RENEWAL_DENIALS_FILE, delegatedRevocationBytes,
} from "../host/delegation.mjs";
import {
  attachRenewalAuthorization, attachRootRecovery, draftRenewalDelegation,
  draftRenewalDenial, draftRootRecovery, renewalAuthorizationBytes, renewDelegatedRevocations,
} from "../host/renewal.mjs";
import { draftRevocationList } from "../host/issue.mjs";

const REPO = path.resolve(import.meta.dirname, "../../../../..");
const DAY = 86400000;
const A = "aaaaaaaaaaaaaaaa";
const B = "bbbbbbbbbbbbbbbb";
const ROOT = "1111111111111111";

function fixture(t) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "galerina-renewal-"));
  const previousEnv = process.env.GALERINA_REVOCATION_CHECKPOINT_DIR;
  delete process.env.GALERINA_REVOCATION_CHECKPOINT_DIR;
  t.after(() => {
    if (previousEnv === undefined) delete process.env.GALERINA_REVOCATION_CHECKPOINT_DIR;
    else process.env.GALERINA_REVOCATION_CHECKPOINT_DIR = previousEnv;
    fs.rmSync(base, { recursive: true, force: true });
  });
  const dir = path.join(base, "project");
  const gov = path.join(dir, "governance");
  const out = path.join(base, "out");
  const external = path.join(base, "checkpoints");
  fs.mkdirSync(gov, { recursive: true });
  fs.mkdirSync(out);
  fs.mkdirSync(external, { mode: 0o700 });
  const root = generateKeyPairSync("ed25519");
  const ml = generateKeyPairSync("ml-dsa-65");
  const issuer = generateKeyPairSync("ed25519");
  fs.writeFileSync(path.join(gov, "trust-anchor.json"), JSON.stringify({ schemaVersion: 1, registrySigningRootKeyId: ROOT }));
  fs.writeFileSync(path.join(gov, "signing-key-" + ROOT + ".pub.pem"), root.publicKey.export({ type: "spki", format: "pem" }));
  fs.writeFileSync(path.join(gov, "signing-key-" + ROOT + ".mldsa.pub.b64"),
    Buffer.from(ml.publicKey.export({ format: "jwk" }).pub, "base64url").toString("base64"));
  const registry = path.join(gov, "revocations.json");
  const put = data => fs.writeFileSync(registry, JSON.stringify(data, null, 2) + "\n");
  const legacy = signRegistryObject({
    schemaVersion: 1, appendOnly: true, note: "original note",
    revoked: [{ keyId: A, reason: "original" }],
  }, root.privateKey.export({ type: "pkcs8", format: "pem" }), ROOT);
  put(legacy);

  const approve = draft => {
    const bytes = renewalAuthorizationBytes(draft);
    return attachRenewalAuthorization(dir, draft,
      sign(null, bytes, root.privateKey), sign(null, bytes, ml.privateKey));
  };
  const installDelegation = options => {
    const d = approve(draftRenewalDelegation(dir, issuer.publicKey, options));
    fs.writeFileSync(path.join(dir, RENEWAL_DELEGATION_FILE), JSON.stringify(d));
    return d;
  };
  const resign = (data, changes = {}, key = issuer.privateKey) => {
    const { signature, ...body } = data;
    const next = { ...body, ...changes };
    return {
      ...next,
      signature: {
        keyId: signature.keyId, algorithm: "ed25519",
        value: sign(null, delegatedRevocationBytes(next), key).toString("base64"),
      },
    };
  };
  const rootList = (data, changes = {}) => {
    const { signature, renewalDelegation, ...body } = data;
    return signRegistryObject({ ...body, ...changes },
      root.privateKey.export({ type: "pkcs8", format: "pem" }), ROOT);
  };
  const deny = ids => {
    const d = approve(draftRenewalDenial(dir, ids));
    fs.writeFileSync(path.join(dir, RENEWAL_DENIALS_FILE), JSON.stringify(d));
    return d;
  };
  return { base, dir, gov, out, external, root, ml, issuer, registry, put, legacy,
    approve, installDelegation, resign, rootList, deny };
}

test("one root approval bootstraps delegated renewal from a legacy list", t => {
  const f = fixture(t);
  const anchor = fs.readFileSync(path.join(f.gov, "trust-anchor.json"));
  assert.throws(() => loadTrustedRevocationSnapshot(f.dir), /v2 snapshot/);
  assert.throws(() => renewDelegatedRevocations(f.dir, f.issuer.privateKey), /delegation is missing/);

  const d = f.installDelegation();
  assert.equal(d.purpose, "revocation-list.renew");
  assert.deepEqual(d.baseline.revoked, f.legacy.revoked);
  assert.equal(readRevocationCheckpoint(f.dir), undefined);
  // The legacy list itself remains refused even after delegation.
  assert.throws(() => loadTrustedRevocationSnapshot(f.dir), /v2 snapshot/);

  const first = renewDelegatedRevocations(f.dir, f.issuer.privateKey, { revoke: [B], reason: "compromised" });
  f.put(first);
  const snapshot = loadTrustedRevocationSnapshot(f.dir);
  assert.equal(snapshot.sequence, 1);
  assert.equal(snapshot.delegated, true);
  assert.equal(snapshot.signerKeyId, d.issuer.keyId);
  assert.equal(snapshot.rootKeyId, ROOT);
  assert.equal(snapshot.isRevoked(A), true);
  assert.equal(snapshot.isRevoked(B), true);
  assert.equal(assertRegistryTrustworthy(f.dir).delegated, true);

  const later = Date.now() + 8 * DAY;
  const second = renewDelegatedRevocations(f.dir, f.issuer.privateKey, { now: later });
  assert.equal(second.sequence, 2);
  assert.deepEqual(second.revoked, first.revoked);
  assert.deepEqual(fs.readFileSync(path.join(f.gov, "trust-anchor.json")), anchor);
});

test("delegated lists cannot remove revocations, alter other fields, or exceed delegation", t => {
  const f = fixture(t);
  const d = f.installDelegation({ days: 3, listDays: 7 });
  const first = renewDelegatedRevocations(f.dir, f.issuer.privateKey);
  assert.equal(first.expiresAt, d.expiresAt);
  f.put(first);
  loadTrustedRevocationSnapshot(f.dir);
  const checkpoint = fs.readFileSync(path.join(f.gov, "revocations-checkpoint.json"), "utf8");

  const cases = [
    [{ sequence: 2, revoked: [] }, /DELEGATION|REMOVED/],
    [{ sequence: 2, revoked: [{ keyId: A, reason: "changed" }] }, /DELEGATION|REMOVED/],
    [{ sequence: 2, expiresAt: new Date(Date.parse(d.expiresAt) + 1).toISOString() }, /DELEGATION/],
    [{ sequence: 2, note: "changed" }, /DELEGATION/],
    [{ sequence: 2, trustAnchor: B }, /unknown field/],
    [{ sequence: 2, renewalDelegation: "0".repeat(64) }, /DELEGATION/],
  ];
  for (const [changes, pattern] of cases) {
    f.put(f.resign(first, changes));
    assert.throws(() => loadTrustedRevocationSnapshot(f.dir), pattern);
    assert.throws(() => assertRegistryTrustworthy(f.dir), pattern);
  }
  f.put(first);
  assert.throws(() => renewDelegatedRevocations(f.dir, f.issuer.privateKey, { revoke: [ROOT] }), /root is revoked/);
  assert.throws(() => renewDelegatedRevocations(f.dir, f.issuer.privateKey, { now: Date.parse(d.expiresAt) }), /not active/);
  assert.equal(fs.readFileSync(path.join(f.gov, "revocations-checkpoint.json"), "utf8"), checkpoint);
});

test("delegation requires both root signatures and a separate renewal purpose", t => {
  const f = fixture(t);
  const draft = draftRenewalDelegation(f.dir, f.issuer.publicKey);
  const bytes = renewalAuthorizationBytes(draft);
  const ed = sign(null, bytes, f.root.privateKey);
  const ml = sign(null, bytes, f.ml.privateKey);
  assert.throws(() => attachRenewalAuthorization(f.dir, draft, ed, Buffer.alloc(10)), /ML-DSA/);
  assert.throws(() => attachRenewalAuthorization(f.dir, draft, sign(null, bytes, f.issuer.privateKey), ml), /Ed25519/);

  const installed = f.approve(draft);
  const firstPath = path.join(f.dir, RENEWAL_DELEGATION_FILE);
  fs.writeFileSync(firstPath, JSON.stringify({ ...installed, purpose: "program-certificates.issue" }));
  assert.throws(() => renewDelegatedRevocations(f.dir, f.issuer.privateKey), /wrong purpose/);

  fs.writeFileSync(firstPath, JSON.stringify({ ...installed, expiresAt: new Date(Date.parse(installed.expiresAt) - DAY).toISOString() }));
  assert.throws(() => renewDelegatedRevocations(f.dir, f.issuer.privateKey), /not signed by the pinned root/);
  fs.rmSync(firstPath);

  assert.throws(() => draftRenewalDelegation(f.dir, f.root.publicKey), /renewal issuer must be separate from (the root|existing governance keys)/);
  for (const relative of [
    "governance/program-certificate-policy.json",
    "packages/fungi/core/generic-hardware-evidence/certificate-policy.json",
    "governance/registry-delegation-2222222222222222-v1.json",
  ]) {
    const file = path.join(f.dir, relative);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify({
      issuer: { publicKey: f.issuer.publicKey.export({ type: "spki", format: "der" }).toString("base64") },
    }));
    assert.throws(() => draftRenewalDelegation(f.dir, f.issuer.publicKey), /separate/);
    fs.rmSync(file);
  }

  f.installDelegation();
  const first = renewDelegatedRevocations(f.dir, f.issuer.privateKey);
  const { signature, ...body } = first;
  // A signature in the ordinary root-list encoding is not a delegated signature.
  f.put({ ...body, signature: {
    ...signature,
    value: sign(null, revocationSigningBytes(body), f.issuer.privateKey).toString("base64"),
  } });
  assert.throws(() => loadTrustedRevocationSnapshot(f.dir), /DELEGATION/);
});

test("root independently revokes the renewal issuer and recovers without that issuer", t => {
  const f = fixture(t);
  const d = f.installDelegation();
  const first = renewDelegatedRevocations(f.dir, f.issuer.privateKey, { revoke: [B] });
  f.put(first);
  loadTrustedRevocationSnapshot(f.dir);

  f.deny([d.issuer.keyId]);
  assert.throws(() => loadTrustedRevocationSnapshot(f.dir), /REVOKED/);
  assert.throws(() => assertRegistryTrustworthy(f.dir), /REVOKED/);
  assert.ok(readRevocationCheckpoint(f.dir).deniedIssuers.includes(d.issuer.keyId));
  assert.throws(() => renewDelegatedRevocations(f.dir, f.issuer.privateKey), /REVOKED/);

  const denialPath = path.join(f.dir, RENEWAL_DENIALS_FILE);
  const savedDenial = fs.readFileSync(denialPath);
  fs.rmSync(denialPath);
  assert.throws(() => loadTrustedRevocationSnapshot(f.dir), /denial notice is missing/);
  fs.writeFileSync(denialPath, savedDenial);

  // Recovery also works if the compromised issuer's current list is damaged.
  fs.writeFileSync(f.registry, JSON.stringify({ schemaVersion: 2, revoked: [] }));
  const recovery = draftRootRecovery(f.dir);
  assert.deepEqual(recovery.revoked.map(e => e.keyId).sort(), [A, B, d.issuer.keyId].sort());
  const signed = attachRootRecovery(f.dir, recovery, sign(null, revocationSigningBytes(recovery), f.root.privateKey));
  f.put(signed);
  const snapshot = loadTrustedRevocationSnapshot(f.dir);
  assert.equal(snapshot.signerKeyId, ROOT);
  assert.equal(snapshot.isRevoked(d.issuer.keyId), true);
  assert.equal(snapshot.isRevoked(B), true);

  assert.throws(() => draftRenewalDelegation(f.dir, f.issuer.publicKey), /REVOKED/);
  f.put(first);
  assert.throws(() => loadTrustedRevocationSnapshot(f.dir), /REVOKED/);
});

test("root-signed list revokes a renewal issuer and prevents delegation rollback", t => {
  const f = fixture(t);
  const d = f.installDelegation();
  const first = renewDelegatedRevocations(f.dir, f.issuer.privateKey);
  f.put(first);
  loadTrustedRevocationSnapshot(f.dir);

  const draft = draftRevocationList(f.dir, { revoke: [d.issuer.keyId] });
  assert.equal(Object.hasOwn(draft, "renewalDelegation"), false);
  f.put(signRegistryObject(draft, f.root.privateKey.export({ type: "pkcs8", format: "pem" }), ROOT));
  assert.equal(loadTrustedRevocationSnapshot(f.dir).isRevoked(d.issuer.keyId), true);
  assert.ok(readRevocationCheckpoint(f.dir).deniedIssuers.includes(d.issuer.keyId));

  f.put(first);
  assert.throws(() => loadTrustedRevocationSnapshot(f.dir), /REVOKED|ROLLBACK/);
});

test("replacement delegation supersedes the previous issuer", t => {
  const f = fixture(t);
  const firstDelegation = f.installDelegation();
  const first = renewDelegatedRevocations(f.dir, f.issuer.privateKey);
  f.put(first);
  loadTrustedRevocationSnapshot(f.dir);

  const nextIssuer = generateKeyPairSync("ed25519");
  const next = f.approve(draftRenewalDelegation(f.dir, nextIssuer.publicKey));
  assert.equal(next.serial, 2);
  fs.writeFileSync(path.join(f.dir, RENEWAL_DELEGATION_FILE), JSON.stringify(next));
  assert.throws(() => loadTrustedRevocationSnapshot(f.dir), /DELEGATION/);

  const second = renewDelegatedRevocations(f.dir, nextIssuer.privateKey);
  f.put(second);
  assert.equal(loadTrustedRevocationSnapshot(f.dir).signerKeyId, next.issuer.keyId);

  fs.writeFileSync(path.join(f.dir, RENEWAL_DELEGATION_FILE), JSON.stringify(firstDelegation));
  f.put(first);
  assert.throws(() => loadTrustedRevocationSnapshot(f.dir), /ROLLBACK/);
});

test("external protected checkpoint requires initialization and refuses unexpected loss", t => {
  const f = fixture(t);
  f.installDelegation();
  const first = renewDelegatedRevocations(f.dir, f.issuer.privateKey);
  f.put(first);

  process.env.GALERINA_REVOCATION_CHECKPOINT_DIR = f.external;
  assert.throws(() => loadTrustedRevocationSnapshot(f.dir), /checkpoint is missing/);
  assert.equal(fs.existsSync(path.join(f.external, "revocations-checkpoint.json")), false);

  initializeRevocationCheckpoint(f.dir);
  assert.throws(() => initializeRevocationCheckpoint(f.dir), /already initialized/);
  assert.equal(loadTrustedRevocationSnapshot(f.dir).sequence, 1);
  assert.equal(fs.existsSync(path.join(f.gov, "revocations-checkpoint.json")), false);

  const second = renewDelegatedRevocations(f.dir, f.issuer.privateKey, { revoke: [B] });
  f.put(second);
  assert.equal(loadTrustedRevocationSnapshot(f.dir).sequence, 2);
  f.put(first);
  assert.throws(() => loadTrustedRevocationSnapshot(f.dir), /ROLLBACK/);
  f.put(second);

  const file = path.join(f.external, "revocations-checkpoint.json");
  const saved = fs.readFileSync(file);
  fs.rmSync(file);
  assert.throws(() => loadTrustedRevocationSnapshot(f.dir), /checkpoint is missing/);
  assert.throws(() => initializeRevocationCheckpoint(f.dir), /checkpoint is missing/);
  fs.rmSync(file + ".initialized");
  assert.throws(() => loadTrustedRevocationSnapshot(f.dir), /checkpoint is missing/);
  fs.writeFileSync(file, saved, { mode: 0o600 });

  if (process.platform !== "win32") {
    fs.chmodSync(f.external, 0o755);
    assert.throws(() => loadTrustedRevocationSnapshot(f.dir), /protected checkpoint storage/);
    fs.chmodSync(f.external, 0o700);
  }
  process.env.GALERINA_REVOCATION_CHECKPOINT_DIR = f.gov;
  assert.throws(() => loadTrustedRevocationSnapshot(f.dir), /outside|protected checkpoint/);
  process.env.GALERINA_REVOCATION_CHECKPOINT_DIR = path.join(f.base, "absent");
  assert.throws(() => loadTrustedRevocationSnapshot(f.dir), /checkpoint storage is missing/);
});

test("external initialization preserves an existing local checkpoint", t => {
  const f = fixture(t);
  f.installDelegation();
  const first = renewDelegatedRevocations(f.dir, f.issuer.privateKey);
  f.put(first);
  loadTrustedRevocationSnapshot(f.dir);
  const second = renewDelegatedRevocations(f.dir, f.issuer.privateKey, { revoke: [B] });
  f.put(second);
  loadTrustedRevocationSnapshot(f.dir);

  process.env.GALERINA_REVOCATION_CHECKPOINT_DIR = f.external;
  f.put(first);
  assert.throws(() => initializeRevocationCheckpoint(f.dir), /ROLLBACK/);
  f.put(second);
  initializeRevocationCheckpoint(f.dir);
  assert.equal(readRevocationCheckpoint(f.dir).digest, revocationDigest(second));
});

test("local checkpoint loss is refused instead of resetting rollback protection", t => {
  const f = fixture(t);
  f.installDelegation();
  f.put(renewDelegatedRevocations(f.dir, f.issuer.privateKey));
  loadTrustedRevocationSnapshot(f.dir);
  fs.rmSync(path.join(f.gov, "revocations-checkpoint.json"));
  assert.throws(() => loadTrustedRevocationSnapshot(f.dir), /checkpoint is missing/);
  assert.throws(() => assertRegistryTrustworthy(f.dir), /checkpoint is missing/);
});

test("renewal CLI reads the delegated key only from standard input and writes separate output", t => {
  const f = fixture(t);
  f.installDelegation();
  const cli = path.join(REPO, "packages/fungi/core/revocation-freshness/host/renewal.mjs");
  const out = path.join(f.out, "renewed.json");
  const input = f.issuer.privateKey.export({ type: "pkcs8", format: "pem" });
  const run = args => spawnSync(process.execPath, [cli, ...args], { encoding: "utf8", input });
  const r = run(["renew", "--root", f.dir, "--out", out, "--revoke", B]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const signed = JSON.parse(fs.readFileSync(out, "utf8"));
  assert.equal(signed.revoked.some(e => e.keyId === B), true);
  assert.deepEqual(JSON.parse(fs.readFileSync(f.registry, "utf8")), f.legacy);
  assert.notEqual(run(["renew", "--root", f.dir, "--out", f.registry]).status, 0);
  assert.notEqual(run(["renew", "--root", f.dir, "--out", out]).status, 0);
  assert.doesNotMatch(r.stdout + r.stderr, /PRIVATE KEY/);
});

test("delegation and checkpoint policies return closed K3 results", () => {
  const p = loadFreshnessPolicy();
  for (let i = 0; i < 6; i++) {
    for (const v of [-1, 0, 1, 2]) {
      const args = [1, 1, 1, 1, 1, 1];
      args[i] = v;
      const result = p.revocationDelegationK3(...args);
      assert.equal(result, v === 1 ? 1 : v === 0 ? -1 : 0);
    }
  }
  assert.equal(p.revocationCheckpointK3(1, 1), 1);
  assert.equal(p.revocationCheckpointK3(1, 0), 1);
  assert.equal(p.revocationCheckpointK3(0, 0), 1);
  assert.equal(p.revocationCheckpointK3(0, 1), -1);
  assert.equal(p.revocationCheckpointK3(2, 0), 0);
  assert.equal(p.revocationCheckpointK3(0, 2), 0);
});
