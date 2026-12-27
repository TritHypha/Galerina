import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { generateKeyPairSync, sign } from "node:crypto";
import { spawnSync } from "node:child_process";
import {
  assertRegistryTrustworthy, loadTrustedRevocationSnapshot, signRegistryObject,
  revocationSigningBytes, verifyRegistryObject,
} from "../../../../../governance/revocation-registry.mjs";
import {
  assertRevocationFreshness, loadFreshnessPolicy, readRevocationCheckpoint,
  MAX_REVOCATION_VALIDITY_MS,
} from "../host/index.mjs";
import {
  draftRevocationList, attachRevocationSignature, verifyPreparedRevocationList,
} from "../host/issue.mjs";
import { buildRevocationFreshness } from "../wasm/build-wasm.mjs";

const REPO = path.resolve(import.meta.dirname, "../../../../..");
const CLI = path.join(REPO, "packages/fungi/core/revocation-freshness/host/issue.mjs");
const A = "aaaaaaaaaaaaaaaa";
const B = "bbbbbbbbbbbbbbbb";
const ROOT_ID = "1111111111111111";
const DAY = 86400000;
const pem = {
  publicKeyEncoding: { type: "spki", format: "pem" },
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
};

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "galerina-freshness-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const gov = path.join(dir, "governance");
  const out = path.join(dir, "prepared");
  fs.mkdirSync(gov);
  fs.mkdirSync(out);
  const key = generateKeyPairSync("ed25519", pem);
  fs.writeFileSync(path.join(gov, "trust-anchor.json"), JSON.stringify({ schemaVersion: 1, registrySigningRootKeyId: ROOT_ID }));
  fs.writeFileSync(path.join(gov, "signing-key-" + ROOT_ID + ".pub.pem"), key.publicKey);
  const registry = path.join(gov, "revocations.json");
  const checkpoint = path.join(gov, "revocations-checkpoint.json");
  const now = Date.now();
  const body = (changes = {}) => ({
    schemaVersion: 2, appendOnly: true, note: "preserve this note",
    issuedAt: new Date(now - 10000).toISOString(),
    expiresAt: new Date(now + DAY).toISOString(),
    sequence: 1,
    revoked: [{ keyId: A, reason: "original", advisory: "security/revocations/example.md" }],
    ...changes,
  });
  const signed = (changes = {}) => signRegistryObject(body(changes), key.privateKey, ROOT_ID);
  const put = data => fs.writeFileSync(registry, JSON.stringify(data, null, 2) + "\n");
  const state = () => fs.existsSync(checkpoint) ? fs.readFileSync(checkpoint, "utf8") : null;
  const both = pattern => {
    assert.throws(() => loadTrustedRevocationSnapshot(dir), pattern);
    assert.throws(() => assertRegistryTrustworthy(dir), pattern);
  };
  return { dir, gov, out, key, registry, checkpoint, now, body, signed, put, state, both };
}

test("freshness policy builds reproducibly with zero imports and pinned artifacts", async () => {
  const built = await buildRevocationFreshness();
  assert.equal(built.imports, 0);
  assert.deepEqual(built.exports, ["revocationFreshnessK3", "revocationSequenceK3", "revocationDelegationK3", "revocationCheckpointK3"]);
  assert.equal(typeof loadFreshnessPolicy().revocationFreshnessK3, "function");
});

test("K3 policy admits only complete valid freshness and sequence inputs", () => {
  const p = loadFreshnessPolicy();
  const values = [-2147483648, -1, 0, 1, 2, 7, 2147483647];
  for (const a of values) for (const b of values) for (const c of values) {
    for (const d of [-1, 0, 1]) for (const e of [-1, 0, 1]) {
      const fresh = p.revocationFreshnessK3(a, b, c, d, e);
      const seq = p.revocationSequenceK3(a, b, c, d, e);
      assert.ok([-1, 0, 1].includes(fresh));
      assert.ok([-1, 0, 1].includes(seq));
      assert.equal(fresh === 1, a === 2 && b === 1 && c === 1 && d === 1 && e === 1);
      const expected = d === 1 && e === 1 && (a === 0 || (a === 1 && (b === 1 || (b === 0 && c === 1))));
      assert.equal(seq === 1, expected);
    }
  }
  assert.equal(p.revocationFreshnessK3(1, 1, 1, 1, 1), -1);
  assert.equal(p.revocationFreshnessK3(2, 1, 7, 1, 1), 0);
  assert.equal(p.revocationSequenceK3(1, -1, 1, 1, 1), -1);
  assert.equal(p.revocationSequenceK3(1, 0, 0, 1, 1), -1);
});

test("validity includes issuance time and excludes expiry, with no future clock skew", t => {
  const f = fixture(t);
  const data = f.signed();
  const start = Date.parse(data.issuedAt), end = Date.parse(data.expiresAt);
  assert.throws(() => assertRevocationFreshness(data, start - 1), /FUTURE/);
  assert.doesNotThrow(() => assertRevocationFreshness(data, start));
  assert.doesNotThrow(() => assertRevocationFreshness(data, end - 1));
  assert.throws(() => assertRevocationFreshness(data, end), /EXPIRED/);
  assert.doesNotThrow(() => assertRevocationFreshness(f.body({ expiresAt: new Date(start + MAX_REVOCATION_VALIDITY_MS).toISOString() }), start));
  assert.throws(() => assertRevocationFreshness(f.body({ expiresAt: new Date(start + MAX_REVOCATION_VALIDITY_MS + 1).toISOString() }), start), /VALIDITY/);
  assert.throws(() => assertRevocationFreshness(f.body({ expiresAt: data.issuedAt }), start), /EXPIRED/);
  assert.throws(() => assertRevocationFreshness(f.body({ expiresAt: new Date(start - 1).toISOString() }), start - 2), /FUTURE/);
  assert.throws(() => assertRevocationFreshness(f.body({ expiresAt: new Date(start - 1).toISOString() }), start), /EXPIRED/);
  assert.throws(() => assertRevocationFreshness(data, Number.NaN), /current time/);
});

test("both verifiers refuse expired and future-dated signed lists without recording them", t => {
  const f = fixture(t);
  f.put(f.signed({ issuedAt: new Date(f.now - 2000).toISOString(), expiresAt: new Date(f.now - 1000).toISOString() }));
  f.both(/EXPIRED/);
  assert.equal(f.state(), null);
  f.put(f.signed({ issuedAt: new Date(f.now + 60000).toISOString() }));
  f.both(/FUTURE/);
  assert.equal(f.state(), null);
});

test("signed legacy lists are refused before and after migration", t => {
  const f = fixture(t);
  const legacy = signRegistryObject({ schemaVersion: 1, appendOnly: true, revoked: [{ keyId: A }] }, f.key.privateKey, ROOT_ID);
  assert.equal(verifyRegistryObject(legacy, f.key.publicKey).valid, true);
  f.put(legacy);
  f.both(/v2 snapshot/);
  assert.equal(f.state(), null);
  f.put(f.signed());
  assert.equal(loadTrustedRevocationSnapshot(f.dir).sequence, 1);
  const before = f.state();
  f.put(legacy);
  f.both(/v2 snapshot/);
  f.put(f.signed({ schemaVersion: 3, sequence: 2 }));
  f.both(/v2 snapshot/);
  assert.equal(f.state(), before);
});

test("malformed or missing signed metadata is refused", t => {
  const f = fixture(t);
  for (const field of ["issuedAt", "expiresAt", "sequence"]) {
    const b = f.body();
    delete b[field];
    f.put(signRegistryObject(b, f.key.privateKey, ROOT_ID));
    f.both(/revocation registry/);
  }
  for (const changes of [
    { sequence: 0 }, { sequence: -1 }, { sequence: 1.5 }, { sequence: "1" },
    { sequence: Number.MAX_SAFE_INTEGER + 1 },
    { issuedAt: "2026-01-01" }, { issuedAt: "2026-02-30T00:00:00.000Z" },
    { expiresAt: null }, { appendOnly: false }, { extra: true },
  ]) {
    f.put(f.signed(changes));
    f.both(/revocation registry/);
  }
  assert.equal(f.state(), null);
});

test("issuance time, expiry, and sequence are covered by the root signature", t => {
  const f = fixture(t);
  const original = f.signed();
  for (const changes of [
    { issuedAt: new Date(f.now - 9000).toISOString() },
    { expiresAt: new Date(f.now + 2 * DAY).toISOString() },
    { sequence: 2 },
  ]) {
    f.put({ ...original, ...changes });
    f.both(/signature INVALID/);
  }
  const rogue = generateKeyPairSync("ed25519", pem);
  f.put(signRegistryObject(f.body(), rogue.privateKey, ROOT_ID));
  f.both(/signature INVALID/);
  assert.equal(f.state(), null);
});

test("persistent checkpoint refuses rollback, equivocation, and removal of revocations", t => {
  const f = fixture(t);
  const first = f.signed();
  f.put(first);
  loadTrustedRevocationSnapshot(f.dir);
  const initial = f.state();
  assert.equal(assertRegistryTrustworthy(f.dir).valid, true);
  assert.equal(f.state(), initial);

  const second = f.signed({ sequence: 3, revoked: [...first.revoked, { keyId: B }] });
  f.put(second);
  const snapshot = loadTrustedRevocationSnapshot(f.dir);
  assert.equal(snapshot.sequence, 3);
  assert.equal(snapshot.isRevoked(B), true);
  const before = f.state();

  f.put(first);
  f.both(/ROLLBACK/);
  f.put(f.signed({ sequence: 3, revoked: second.revoked, note: "conflicting" }));
  f.both(/CONFLICT/);
  f.put(f.signed({ sequence: 4, revoked: [first.revoked[0]] }));
  f.both(/REMOVED/);
  f.put(f.signed({ sequence: 4, revoked: [{ ...first.revoked[0], reason: "changed" }, { keyId: B }] }));
  f.both(/REMOVED/);
  f.put(f.signed({ sequence: 4, revoked: second.revoked, issuedAt: new Date(f.now - 20000).toISOString() }));
  f.both(/ROLLBACK/);
  assert.equal(f.state(), before);

  f.put(second);
  const child = spawnSync(process.execPath, ["--input-type=module", "-e",
    "import {pathToFileURL} from 'node:url'; const m=await import(pathToFileURL(process.argv[1]).href); console.log(m.loadTrustedRevocationSnapshot(process.argv[2]).sequence);",
    path.join(REPO, "governance/revocation-registry.mjs"), f.dir], { encoding: "utf8" });
  assert.equal(child.status, 0, child.stderr);
  assert.equal(child.stdout.trim(), "3");
  assert.equal(readRevocationCheckpoint(f.dir).sequence, 3);
});

test("damaged checkpoint refuses verification and is not overwritten", t => {
  const f = fixture(t);
  f.put(f.signed());
  fs.writeFileSync(f.checkpoint, "{ damaged");
  f.both(/checkpoint is unreadable or malformed/);
  assert.equal(f.state(), "{ damaged");
  assert.equal(fs.existsSync(f.checkpoint + ".lock"), false);
});

test("an admitted snapshot stops working when it expires or the clock moves backwards", t => {
  const f = fixture(t);
  const data = f.signed();
  f.put(data);
  const snapshot = loadTrustedRevocationSnapshot(f.dir);
  assert.equal(snapshot.isRevoked(A), true);
  const real = Date.now;
  try {
    Date.now = () => Date.parse(data.expiresAt);
    assert.throws(() => snapshot.isRevoked(A), /validity period/);
    Date.now = () => Date.parse(data.issuedAt) - 1;
    assert.throws(() => snapshot.isRevoked(A), /validity period/);
  } finally {
    Date.now = real;
  }
});

test("offline issuance CLI migrates a signed legacy list and preserves every revocation", t => {
  const f = fixture(t);
  const legacy = signRegistryObject({
    schemaVersion: 1, appendOnly: true, note: "legacy note",
    revoked: [{ keyId: A, algorithm: "ed25519", revokedAt: "2026-06-17", reason: "original" }],
  }, f.key.privateKey, ROOT_ID);
  f.put(legacy);
  const original = fs.readFileSync(f.registry);
  const run = args => spawnSync(process.execPath, [CLI, ...args], { cwd: f.dir, encoding: "utf8" });
  const ok = args => { const r = run(args); assert.equal(r.status, 0, r.stdout + r.stderr); return r; };
  const draft = path.join(f.out, "draft.json");
  const bytes = path.join(f.out, "bytes");
  const signature = path.join(f.out, "signature");
  const output = path.join(f.out, "signed.json");

  ok(["draft", "--root", f.dir, "--out", draft, "--days", "7", "--revoke", B, "--reason", "new compromise"]);
  const d = JSON.parse(fs.readFileSync(draft, "utf8"));
  assert.equal(d.schemaVersion, 2);
  assert.equal(d.sequence, 1);
  assert.equal(d.note, legacy.note);
  assert.deepEqual(d.revoked[0], legacy.revoked[0]);
  assert.equal(d.revoked[1].keyId, B);
  assert.equal(d.revoked[1].reason, "new compromise");
  ok(["signing-bytes", "--draft", draft, "--out", bytes]);
  assert.deepEqual(fs.readFileSync(bytes), revocationSigningBytes(d));
  fs.writeFileSync(signature, sign(null, fs.readFileSync(bytes), f.key.privateKey));
  ok(["attach", "--root", f.dir, "--draft", draft, "--signature", signature, "--out", output]);
  ok(["verify", "--root", f.dir, "--signed", output]);
  assert.deepEqual(fs.readFileSync(f.registry), original);
  assert.equal(f.state(), null);

  assert.notEqual(run(["draft", "--root", f.dir, "--out", draft]).status, 0);
  assert.notEqual(run(["attach", "--root", f.dir, "--draft", draft, "--signature", signature, "--out", f.registry]).status, 0);
  assert.deepEqual(fs.readFileSync(f.registry), original);

  // Only the disposable fixture installs the prepared list.
  fs.copyFileSync(output, f.registry);
  const snapshot = loadTrustedRevocationSnapshot(f.dir);
  assert.equal(snapshot.isRevoked(A), true);
  assert.equal(snapshot.isRevoked(B), true);

  const later = Date.now() + 8 * DAY;
  const renewal = draftRevocationList(f.dir, { now: later });
  assert.equal(renewal.sequence, 2);
  assert.deepEqual(renewal.revoked, d.revoked);
  const renewed = attachRevocationSignature(f.dir, renewal, sign(null, revocationSigningBytes(renewal), f.key.privateKey), later);
  assert.equal(verifyPreparedRevocationList(f.dir, renewed, later).sequence, 2);
});

test("offline issuance refuses unauthenticated sources, removal, invalid periods, and wrong signatures", t => {
  const f = fixture(t);
  f.put(f.signed());
  loadTrustedRevocationSnapshot(f.dir);
  const d = draftRevocationList(f.dir);
  const signDraft = value => sign(null, revocationSigningBytes(value), f.key.privateKey);
  for (const days of [0, 31, 1.5]) assert.throws(() => draftRevocationList(f.dir, { days }), /validity/);
  assert.throws(() => draftRevocationList(f.dir, { revoke: ["bad"] }), /invalid key id/);
  assert.throws(() => draftRevocationList(f.dir, { revoke: [ROOT_ID] }), /root is revoked/);
  const removed = { ...d, revoked: [] };
  assert.throws(() => attachRevocationSignature(f.dir, removed, signDraft(removed)), /removed or changed/);
  const same = { ...d, sequence: 1 };
  assert.throws(() => attachRevocationSignature(f.dir, same, signDraft(same)), /sequence/);
  const rogue = generateKeyPairSync("ed25519", pem);
  assert.throws(() => attachRevocationSignature(f.dir, d, sign(null, revocationSigningBytes(d), rogue.privateKey)), /does not match/);
  assert.throws(() => attachRevocationSignature(f.dir, d, Buffer.alloc(3)), /64-byte/);

  f.put(f.signed({ sequence: 1, note: "conflict" }));
  assert.throws(() => draftRevocationList(f.dir), /conflicts/);
  const legacy = signRegistryObject({ schemaVersion: 1, appendOnly: true, revoked: [] }, f.key.privateKey, ROOT_ID);
  f.put(legacy);
  assert.throws(() => draftRevocationList(f.dir), /legacy list/);
  f.put({ ...f.signed(), revoked: [] });
  assert.throws(() => draftRevocationList(f.dir), /not signed by the pinned root/);
});

test("disabled legacy signing command directs the maintainer to offline issuance", t => {
  const f = fixture(t);
  const env = { ...process.env, GALERINA_SIGNING_ENV: path.join(f.dir, "does-not-exist") };
  delete env.GALERINA_SIGNING_KEY_ID;
  delete env.GALERINA_SIGNING_PRIVATE_KEY_B64;
  const r = spawnSync(process.execPath, [path.join(REPO, "governance/sign-revocations.mjs")], {
    cwd: f.dir, env, encoding: "utf8",
  });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /packages\/fungi\/core\/revocation-freshness\/host\/issue\.mjs/);
  assert.match(r.stderr, /packages\/fungi\/core\/revocation-freshness\/README\.md/);
  for (const command of ["draft", "signing-bytes", "attach", "verify"]) assert.ok(r.stderr.includes("issue.mjs " + command));
  assert.equal(fs.existsSync(f.registry), false);
});
