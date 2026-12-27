/**
 * Zero-touch key lifecycle — fail-safes, warning codes, and remediation.
 * A developer never handles keys; the assessor stays silent when healthy and surfaces a
 * coded diagnostic only when action is needed (stale=warn, revoked/tampered=fail-closed).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { assessSigningKey, provisionDevKey } from "../../governance/key-lifecycle.mjs";
import { installSignedRevocations } from "../support/signed-revocations.mjs";

const roots = [];
process.on("exit", () => { for (const d of roots) rmSync(d, { recursive: true, force: true }); });
function freshRoot() {
  const d = mkdtempSync(join(tmpdir(), "fungi-key-"));
  roots.push(d);
  mkdirSync(join(d, "governance"), { recursive: true });
  installSignedRevocations(d, ["aaaaaaaaaaaaaaaa"]);
  return d;
}
function writePub(d, keyId) {
  writeFileSync(join(d, "governance", `signing-key-${keyId}.pub.pem`),
    "-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEA\n-----END PUBLIC KEY-----\n");
}
const has = (r, code, sev) => r.diagnostics.some((x) => x.code === code && (!sev || x.severity === sev));

test("no key + dev → ephemeral in-memory signing (FUNGI-KEY-001 notice, not fatal)", () => {
  const r = assessSigningKey({ rootDir: freshRoot(), profile: "dev", credentials: {} });
  assert.equal(r.action, "ephemeral");
  assert.equal(r.fatal, false);
  assert.ok(has(r, "FUNGI-KEY-001", "notice"));
});

test("no key + production → fail-closed (FUNGI-KEY-001 error)", () => {
  const r = assessSigningKey({ rootDir: freshRoot(), profile: "production", credentials: {} });
  assert.equal(r.fatal, true);
  assert.equal(r.action, "fail-closed");
  assert.ok(has(r, "FUNGI-KEY-001", "error"));
});

test("revoked key → fail-closed (FUNGI-KEY-004), every diagnostic carries remediation", () => {
  const d = freshRoot();
  const credentials = { GALERINA_SIGNING_KEY_ID: "aaaaaaaaaaaaaaaa", GALERINA_SIGNING_PRIVATE_KEY_B64: "x" };
  writePub(d, "aaaaaaaaaaaaaaaa");
  const r = assessSigningKey({ rootDir: d, credentials });
  assert.equal(r.fatal, true);
  assert.ok(has(r, "FUNGI-KEY-004"));
  assert.ok(r.diagnostics.every((x) => typeof x.fix === "string" && x.fix.length > 0));
});

test("fresh valid key → ok, silent (no diagnostics)", () => {
  const d = freshRoot();
  const credentials = {
    GALERINA_SIGNING_KEY_ID: "bbbbbbbbbbbbbbbb",
    GALERINA_SIGNING_KEY_CREATED: new Date().toISOString(),
    GALERINA_SIGNING_PRIVATE_KEY_B64: "x",
  };
  writePub(d, "bbbbbbbbbbbbbbbb");
  const r = assessSigningKey({ rootDir: d, credentials });
  assert.equal(r.action, "ok");
  assert.equal(r.fatal, false);
  assert.equal(r.diagnostics.length, 0);
});

test("stale key → warning (FUNGI-KEY-002), NOT fatal (still usable while rotating)", () => {
  const d = freshRoot();
  const old = new Date(Date.now() - 200 * 86_400_000).toISOString();
  const credentials = {
    GALERINA_SIGNING_KEY_ID: "cccccccccccccccc",
    GALERINA_SIGNING_KEY_CREATED: old,
    GALERINA_SIGNING_PRIVATE_KEY_B64: "x",
  };
  writePub(d, "cccccccccccccccc");
  const r = assessSigningKey({ rootDir: d, staleDays: 90, credentials });
  assert.equal(r.fatal, false);
  assert.ok(has(r, "FUNGI-KEY-002", "warning"));
});

test("provisionDevKey refuses and lifecycle assessment ignores persistent key files", () => {
  const d = freshRoot();
  const legacy = join(d, ".env.galerina-signing");
  const before = readdirSync(join(d, "governance")).sort();
  assert.throws(() => provisionDevKey(d), /persistent development-key provisioning is disabled/);
  assert.equal(existsSync(legacy), false);
  assert.deepEqual(readdirSync(join(d, "governance")).sort(), before);

  // Synthetic fixture only: the assessor must neither read nor change it.
  const sentinel = "GALERINA_SIGNING_KEY_ID=bbbbbbbbbbbbbbbb" + String.fromCharCode(10);
  writeFileSync(legacy, sentinel);
  assert.equal(assessSigningKey({ rootDir: d, profile: "dev", credentials: {} }).action, "ephemeral");
  assert.equal(assessSigningKey({ rootDir: d, profile: "production", credentials: {} }).action, "fail-closed");
  assert.throws(() => provisionDevKey(d), /persistent development-key provisioning is disabled/);
  assert.equal(readFileSync(legacy, "utf8"), sentinel);

  for (const credentials of [
    { GALERINA_SIGNING_PRIVATE_KEY_B64: "x" },
    { GALERINA_SIGNING_MLDSA_PRIVATE_KEY_B64: "x" },
  ]) {
    const r = assessSigningKey({ rootDir: d, profile: "dev", credentials });
    assert.equal(r.action, "fail-closed");
    assert.equal(r.fatal, true);
  }
});

test("missing or unsigned revocation registry fails closed before auto-provisioning", () => {
  for (const profile of ["dev", "production"]) {
    const d = freshRoot();
    writeFileSync(join(d, "governance", "revocations.json"),
      JSON.stringify({ schemaVersion: 1, appendOnly: true, revoked: [] }));
    const unsigned = assessSigningKey({ rootDir: d, profile, credentials: {} });
    assert.equal(unsigned.fatal, true);
    assert.equal(unsigned.action, "fail-closed");
    assert.ok(has(unsigned, "FUNGI-KEY-010", "error"));
    rmSync(join(d, "governance", "revocations.json"));
    const missing = assessSigningKey({ rootDir: d, profile, credentials: {} });
    assert.equal(missing.fatal, true);
    assert.equal(missing.action, "fail-closed");
  }
});

test("key lifecycle without an explicit development profile never auto-provisions", () => {
  for (const profile of [undefined, "", "production", "unknown"]) {
    const r = assessSigningKey({ rootDir: freshRoot(), profile, credentials: {} });
    assert.equal(r.action, "fail-closed");
    assert.equal(r.fatal, true);
  }
});
