/**
 * Zero-touch key lifecycle — fail-safes, warning codes, and remediation.
 * A developer never handles keys; the assessor stays silent when healthy and surfaces a
 * coded diagnostic only when action is needed (stale=warn, revoked/tampered=fail-closed).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { assessSigningKey, provisionDevKey } from "../../governance/key-lifecycle.mjs";
import { installSignedRevocations } from "../support/signed-revocations.mjs";

function freshRoot() {
  const d = mkdtempSync(join(tmpdir(), "fungi-key-"));
  mkdirSync(join(d, "governance"), { recursive: true });
  installSignedRevocations(d, ["aaaaaaaaaaaaaaaa"]);
  return d;
}
function writeEnv(d, vars) {
  writeFileSync(
    join(d, ".env.galerina-signing"),
    Object.entries(vars).map(([k, v]) => `${k}=${v}`).join("\n") + "\n",
    { mode: 0o600 }
  );
}
function writePub(d, keyId) {
  writeFileSync(join(d, "governance", `signing-key-${keyId}.pub.pem`),
    "-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEA\n-----END PUBLIC KEY-----\n");
}
const has = (r, code, sev) => r.diagnostics.some((x) => x.code === code && (!sev || x.severity === sev));

test("no key + dev → auto-provision (FUNGI-KEY-001 notice, not fatal)", () => {
  const r = assessSigningKey({ rootDir: freshRoot(), profile: "dev" });
  assert.equal(r.action, "auto-provision");
  assert.equal(r.fatal, false);
  assert.ok(has(r, "FUNGI-KEY-001", "notice"));
});

test("no key + production → fail-closed (FUNGI-KEY-001 error)", () => {
  const r = assessSigningKey({ rootDir: freshRoot(), profile: "production" });
  assert.equal(r.fatal, true);
  assert.equal(r.action, "fail-closed");
  assert.ok(has(r, "FUNGI-KEY-001", "error"));
});

test("revoked key → fail-closed (FUNGI-KEY-004), every diagnostic carries remediation", () => {
  const d = freshRoot();
  writeEnv(d, { GALERINA_SIGNING_KEY_ID: "aaaaaaaaaaaaaaaa", GALERINA_SIGNING_PRIVATE_KEY_B64: "x" });
  writePub(d, "aaaaaaaaaaaaaaaa");
  const r = assessSigningKey({ rootDir: d });
  assert.equal(r.fatal, true);
  assert.ok(has(r, "FUNGI-KEY-004"));
  assert.ok(r.diagnostics.every((x) => typeof x.fix === "string" && x.fix.length > 0));
});

test("fresh valid key → ok, silent (no diagnostics)", () => {
  const d = freshRoot();
  writeEnv(d, {
    GALERINA_SIGNING_KEY_ID: "bbbbbbbbbbbbbbbb",
    GALERINA_SIGNING_KEY_CREATED: new Date().toISOString(),
    GALERINA_SIGNING_PRIVATE_KEY_B64: "x",
  });
  writePub(d, "bbbbbbbbbbbbbbbb");
  const r = assessSigningKey({ rootDir: d });
  assert.equal(r.action, "ok");
  assert.equal(r.fatal, false);
  assert.equal(r.diagnostics.length, 0);
});

test("stale key → warning (FUNGI-KEY-002), NOT fatal (still usable while rotating)", () => {
  const d = freshRoot();
  const old = new Date(Date.now() - 200 * 86_400_000).toISOString();
  writeEnv(d, {
    GALERINA_SIGNING_KEY_ID: "cccccccccccccccc",
    GALERINA_SIGNING_KEY_CREATED: old,
    GALERINA_SIGNING_PRIVATE_KEY_B64: "x",
  });
  writePub(d, "cccccccccccccccc");
  const r = assessSigningKey({ rootDir: d, staleDays: 90 });
  assert.equal(r.fatal, false);
  assert.ok(has(r, "FUNGI-KEY-002", "warning"));
});

test("provisionDevKey is zero-touch: creates a key the assessor then accepts", () => {
  const d = freshRoot();
  const keyId = provisionDevKey(d);
  assert.ok(existsSync(join(d, ".env.galerina-signing")));
  assert.ok(existsSync(join(d, "governance", `signing-key-${keyId}.pub.pem`)));
  const r = assessSigningKey({ rootDir: d });
  assert.equal(r.action, "ok");
  assert.equal(r.keyId, keyId);
  assert.equal(r.diagnostics.length, 0);
});

test("missing or unsigned revocation registry fails closed before auto-provisioning", () => {
  for (const profile of ["dev", "production"]) {
    const d = freshRoot();
    writeFileSync(join(d, "governance", "revocations.json"),
      JSON.stringify({ schemaVersion: 1, appendOnly: true, revoked: [] }));
    const unsigned = assessSigningKey({ rootDir: d, profile });
    assert.equal(unsigned.fatal, true);
    assert.equal(unsigned.action, "fail-closed");
    assert.ok(has(unsigned, "FUNGI-KEY-010", "error"));
    rmSync(join(d, "governance", "revocations.json"));
    const missing = assessSigningKey({ rootDir: d, profile });
    assert.equal(missing.fatal, true);
    assert.equal(missing.action, "fail-closed");
  }
});

test("key lifecycle without an explicit development profile never auto-provisions", () => {
  for (const profile of [undefined, "", "production", "unknown"]) {
    const r = assessSigningKey({ rootDir: freshRoot(), profile });
    assert.equal(r.action, "fail-closed");
    assert.equal(r.fatal, true);
  }
});
