import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { createPrivateKey, createPublicKey, generateKeyPairSync, randomBytes, sign } from "node:crypto";
import { pathToFileURL } from "node:url";
import { installSignedRevocations } from "../../../../../tests/support/signed-revocations.mjs";
import { installMemorySigner, developmentReceipt } from "../../../../../tests/support/memory-signer.mjs";
import { signRegistryObject } from "../../../../../governance/revocation-registry.mjs";
import { freshRevocations } from "../../../../../tests/support/fresh-revocations.mjs";
import {
  loadPolicy, loadGovernanceRevocations, checkBridgePublicKey,
  assertSigningKeyBinding, assertManifestSigner, manifestAdmissionVerdict,
} from "../host/index.mjs";
import {
  startProgramCertificateServer, delegatedGovernanceRoot, verifyDelegatedManifest, recordProgramDelegation,
} from "../host/program-signing.mjs";
import {
  createCertificateServiceManager, startCertificateService, PURPOSES,
} from "../../certificate-service/host/index.mjs";
import { initializeProtectedDirectory } from "../../certificate-service/host/storage.mjs";
import { saveCertificateConnection } from "../../certificate-service/host/client.mjs";
import { testStorageFactory } from "../../../../../tests/support/protected-certificate-storage.mjs";

const certificateFixtures = new Map();
import {
  createProgramCertificateAuthority, draftProgramCertificatePolicy,
  programCertificatePolicyPreimage, PROGRAM_POLICY_FILE, keyIdOf, publicText,
} from "../../generic-hardware-evidence/host/certificates.mjs";
import { buildGovernanceRevocation } from "../wasm/build-wasm.mjs";

const REPO = path.resolve(import.meta.dirname, "../../../../..");
const CLI = path.join(REPO, "galerina.mjs");
const SOURCE = "@version 1\npure flow answer() -> Int {\n  return 42\n}\n";
const pem = {
  publicKeyEncoding: { type: "spki", format: "pem" },
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
};

function temp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "galerina-governance-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
function key(dir) {
  const pair = generateKeyPairSync("ed25519", pem);
  const id = randomBytes(8).toString("hex");
  fs.mkdirSync(path.join(dir, "governance"), { recursive: true });
  fs.writeFileSync(path.join(dir, "governance", "signing-key-" + id + ".pub.pem"), pair.publicKey);
  return { ...pair, id, b64: Buffer.from(pair.privateKey).toString("base64") };
}
function cli(cwd, args, env = {}) {
  const childEnv = { ...process.env };
  for (const n of Object.keys(childEnv)) {
    if (n.startsWith("GALERINA_SIGNING_") || ["GALERINA_PROFILE", "GALERINA_MANIFEST_PROFILE", "NODE_OPTIONS", "NODE_PATH"].includes(n)) delete childEnv[n];
  }
  const certificateFixture = certificateFixtures.get(cwd);
  const preload = certificateFixture
    ? ["--experimental-test-module-mocks", "--import", pathToFileURL(path.join(REPO, "tests/support/protected-certificate-preload.mjs")).href]
    : args[0] === "run"
      ? ["--experimental-test-module-mocks", "--import", pathToFileURL(path.join(REPO, "tests/support/hardware-cli-preload.mjs")).href]
      : [];
  for (const n of ["GALERINA_CERTIFICATE_SERVICE_DIR", "GALERINA_CERTIFICATE_CALLER_DIR", "GALERINA_CERTIFICATE_CALLER", "GALERINA_TEST_CERTIFICATES"]) {
    delete childEnv[n];
  }
  if (certificateFixture) {
    fs.writeFileSync(certificateFixture, JSON.stringify({
      ...JSON.parse(fs.readFileSync(certificateFixture, "utf8")), syntheticSupervisor: args[0] === "run",
    }), { mode: 0o600 });
    childEnv.GALERINA_TEST_CERTIFICATES = certificateFixture;
  }
  const selectedEnv = { ...childEnv, GALERINA_PROFILE: "dev", ...env };
  if (selectedEnv.GALERINA_PROFILE === undefined) delete selectedEnv.GALERINA_PROFILE;
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [...preload, CLI, ...args], {
      cwd, env: selectedEnv, stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "", stderr = "";
    child.stdout.on("data", d => stdout += d);
    child.stderr.on("data", d => stderr += d);
    const timer = setTimeout(() => child.kill(), 120000);
    child.on("error", e => { clearTimeout(timer); reject(e); });
    child.on("close", status => { clearTimeout(timer); resolve({ status, stdout, stderr, text: stdout + stderr }); });
  });
}
function ok(r) { assert.equal(r.status, 0, r.text); }
function refused(r, pattern) {
  assert.notEqual(r.status, 0, r.text);
  assert.notEqual(r.status, null, r.text);
  if (pattern) assert.match(r.text, pattern);
}
function restoreIsolatedFixture(dir, restore) {
  // Revocations are permanent. Prove that removing one is refused, then start a
  // separate scenario inside this disposable test directory.
  restore();
  assert.throws(() => loadGovernanceRevocations(dir), /FUNGI-REVOCATION-REMOVED/);
  fs.rmSync(path.join(dir, "governance", "revocations-checkpoint.json"));
  fs.rmSync(path.join(dir, "governance", "revocations-checkpoint.json.initialized"));
  loadGovernanceRevocations(dir);
}

function damage(dir, fixture, kind) {
  if (kind === "missing") fs.rmSync(fixture.registryPath);
  else if (kind === "unsigned") fs.writeFileSync(fixture.registryPath, JSON.stringify({ schemaVersion: 1, appendOnly: true, revoked: [] }));
  else if (kind === "invalid") {
    const d = JSON.parse(fs.readFileSync(fixture.registryPath, "utf8"));
    d.revoked = [{ keyId: "0123456789abcdef" }];
    fs.writeFileSync(fixture.registryPath, JSON.stringify(d));
  } else if (kind === "unpinned") fs.rmSync(path.join(dir, "governance/trust-anchor.json"));
  else throw new Error("unknown damage");
}

test("policy builds reproducibly and admits only complete K3 inputs", async () => {
  const built = await buildGovernanceRevocation();
  assert.equal(built.imports, 0);
  const p = loadPolicy();
  const values = [-2147483648, -1, 0, 1, 2, 7, 2147483647];
  for (const a of values) for (const b of values) for (const c of values) {
    const rev = p.governanceRevocationK3(a, b, c);
    assert.equal(rev === 1, a === 1 && b === 1 && c === 0);
    if (a === 1 && c === 1) assert.equal(rev, -1);
    assert.ok([-1, 0, 1].includes(rev));
    const life = p.governanceLifecycleK3(a, b, c);
    assert.equal(life === 1, a === 1 && b === 0 && (c === 1 || c === 2));
    if (a === 1 && b === 1) assert.equal(life, -1);
    assert.ok([-1, 0, 1].includes(life));
    const auth = p.governanceAuthorityK3(a, b, c);
    assert.equal(auth === 1, c === 0 && ((a === 0 && (b === 1 || b === 2)) || (a === 1 && b === 1)));
    assert.ok([-1, 0, 1].includes(auth));
  }
  for (const a of [0, 1, 2]) for (const b of [0, 1, 2]) for (const c of [0, 1, 2]) for (const d of [0, 1, 2]) {
    assert.equal(manifestAdmissionVerdict(a, b, c, d) === 1, a === 1 && b === 1 && c === 1 && d === 1);
  }
});

test("host requires a pinned signed snapshot and refuses unknown or revoked keys", t => {
  const dir = temp(t);
  assert.throws(() => loadGovernanceRevocations(dir));
  const a = key(dir), b = key(dir);
  const f = installSignedRevocations(dir);
  let g = loadGovernanceRevocations(dir);
  assert.equal(g.signerKeyId, f.rootId);
  assert.equal(g.isRevoked(a.id), false);
  assert.equal(g.assertAllowed(a.id), undefined);
  for (const bad of [undefined, null, "", "xyz", "ABCDEF0123456789", 1]) {
    assert.equal(g.verdict(bad), 0);
    assert.throws(() => g.isRevoked(bad), /unknown/);
    assert.throws(() => g.assertAllowed(bad), /unknown/);
  }
  for (const kind of ["missing", "unsigned", "invalid", "unpinned"]) {
    const fresh = installSignedRevocations(dir);
    damage(dir, fresh, kind);
    assert.throws(() => loadGovernanceRevocations(dir), kind);
  }
  const fresh = installSignedRevocations(dir, [a.id]);
  g = loadGovernanceRevocations(dir);
  assert.equal(g.isRevoked(a.id), true);
  assert.throws(() => g.assertAllowed(a.id), /REVOKED/);
  assert.equal(g.isRevoked(b.id), false);
  fresh.write([fresh.rootId]);
  assert.throws(() => loadGovernanceRevocations(dir), /REVOKED/);
});

test("lifecycle admission requires a completed permitted assessment", t => {
  const dir = temp(t);
  installSignedRevocations(dir);
  const g = loadGovernanceRevocations(dir);
  assert.equal(g.lifecycleVerdict({ fatal: false, action: "ok" }), 1);
  assert.equal(g.lifecycleVerdict({ fatal: false, action: "ephemeral" }), 1);
  assert.notEqual(g.lifecycleVerdict({ fatal: false, action: "auto-provision" }), 1);
  assert.equal(g.lifecycleVerdict({ fatal: true, action: "ephemeral" }), -1);
  assert.equal(g.lifecycleVerdict({ fatal: true, action: "ok" }), -1);
  for (const bad of [undefined, null, "ok", {}, { action: "ok" }, { fatal: false }, { fatal: false, action: "fail-closed" }, { fatal: "false", action: "ok" }]) {
    assert.notEqual(g.lifecycleVerdict(bad), 1);
  }
});

test("bridge and signing keys are bound to registered identities and revoked aliases", t => {
  const dir = temp(t);
  const a = key(dir), b = key(dir);
  const f = installSignedRevocations(dir);
  assert.equal(checkBridgePublicKey(dir, a.publicKey).keyId, a.id);
  assert.equal(checkBridgePublicKey(dir, a.publicKey, a.id).keyId, a.id);
  assert.throws(() => checkBridgePublicKey(dir, a.publicKey, b.id), /does not match/);
  assert.throws(() => checkBridgePublicKey(dir, a.publicKey, "bad"), /does not match/);
  assert.throws(() => checkBridgePublicKey(dir, a.privateKey), /public key/);
  const unknown = generateKeyPairSync("ed25519", pem);
  assert.throws(() => checkBridgePublicKey(dir, unknown.publicKey), /no unique/);
  assertSigningKeyBinding(dir, a.id, a.b64);
  assert.throws(() => assertSigningKeyBinding(dir, a.id, b.b64), /does not match/);
  assert.equal(assertManifestSigner(dir, a.id), a.id);

  const alias = "1111111111111111";
  const aliasPath = path.join(dir, "governance", "signing-key-" + alias + ".pub.pem");
  fs.writeFileSync(aliasPath, a.publicKey);
  assert.throws(() => checkBridgePublicKey(dir, a.publicKey), /no unique/);
  f.write([alias]);
  assert.throws(() => checkBridgePublicKey(dir, a.publicKey, a.id), /REVOKED/);
  assert.throws(() => assertSigningKeyBinding(dir, a.id, a.b64), /REVOKED/);
  assert.throws(() => assertManifestSigner(dir, a.id), /REVOKED/);
  fs.writeFileSync(aliasPath, "invalid");
  assert.throws(() => checkBridgePublicKey(dir, b.publicKey), /revoked public key/);
  fs.rmSync(aliasPath);
  assert.throws(() => checkBridgePublicKey(dir, b.publicKey), /revoked public key/);
  assert.throws(() => assertManifestSigner(dir, b.id));
});

test("CLI run builds automatically, and run and verify refuse untrusted manifests in every profile", async t => {
  const dir = temp(t);
  fs.writeFileSync(path.join(dir, "answer.fungi"), SOURCE);
  const f = installSignedRevocations(dir);
  const run = ["run", "answer.fungi", "--invoke", "answer"];
  const first = await cli(dir, run);
  ok(first);
  assert.equal(first.stdout.trim().split(/\r?\n/).at(-1), "42");
  assert.match(first.stderr, /automatically/);
  assert.equal(fs.existsSync(path.join(dir, ".env.galerina-signing")), false);
  assert.deepEqual(fs.readdirSync(path.join(dir, "governance")).filter(n => n.endsWith(".pub.pem")),
    ["signing-key-" + f.rootId + ".pub.pem"]);
  const ephemeral = JSON.parse(fs.readFileSync(path.join(dir, "build/answer.lmanifest.json"), "utf8"));
  assert.equal(ephemeral.governanceSignature.ephemeralDevelopment, "isolated-run");

  // The remaining checks exercise an explicitly built development artifact.
  const built = await cli(dir, ["build", "answer.fungi"]);
  ok(built);
  const receipt = developmentReceipt(built);
  const manifestPath = path.join(dir, "build/answer.lmanifest");
  const jsonPath = manifestPath + ".json";
  const original = fs.readFileSync(manifestPath);
  const originalJson = fs.readFileSync(jsonPath);
  const manifest = JSON.parse(originalJson);
  const signer = manifest.governanceSignature.keyId;
  refused(await cli(dir, ["verify", "answer.fungi"]), /FUNGI-MANIFEST-EPHEMERAL/);
  ok(await cli(dir, ["verify", "answer.fungi", "--dev-receipt", receipt]));

  // A development key is never production authority.
  refused(await cli(dir, run, { GALERINA_PROFILE: "production" }), /DEVELOPMENT-KEY/);
  refused(await cli(dir, ["verify", "answer.fungi"], { GALERINA_PROFILE: "production" }), /DEVELOPMENT-KEY/);
  refused(await cli(dir, ["verify", "answer.fungi", "--dev-receipt", receipt], { GALERINA_PROFILE: "production" }), /DEVELOPMENT-KEY/);
  refused(await cli(dir, ["build", "answer.fungi"], { GALERINA_PROFILE: "production" }), /FUNGI-KEY-001/);
  const unauthorized = await installMemorySigner(dir, { pin: false });
  refused(await cli(dir, ["build", "answer.fungi"], { ...unauthorized.env, GALERINA_PROFILE: "production" }), /DEVELOPMENT-KEY/);
  refused(await cli(dir, ["build", "answer.fungi"], { ...unauthorized.env, GALERINA_PROFILE: "dev" }), /DEVELOPMENT-KEY/);

  const { decodeCBOR, encodeCBOR } = await import(pathToFileURL(path.join(REPO, "packages-ts/galerina-core-compiler/dist/manifest-generator.js")).href);
  for (const profile of ["dev", "production"]) {
    for (const kind of ["missing", "unsigned", "invalid", "unpinned", "revoked"]) {
      let current;
      let buildEnv = { GALERINA_PROFILE: profile };
      if (kind === "revoked") {
        // Use an authorized supplied signer and revoke both it and the previous artifact signer.
        current = await installMemorySigner(dir);
        current.write([signer, current.keyId]);
        buildEnv = { ...buildEnv, ...current.env };
      } else {
        current = installSignedRevocations(dir);
        damage(dir, current, kind);
      }
      const receiptArgs = profile === "dev" ? ["--dev-receipt", receipt] : [];
      refused(await cli(dir, [...run, ...receiptArgs], { GALERINA_PROFILE: profile }));
      const v = await cli(dir, ["verify", "answer.fungi", ...receiptArgs], { GALERINA_PROFILE: profile });
      refused(v);
      assert.doesNotMatch(v.stdout, /manifest verified/);
      refused(await cli(dir, ["build", "answer.fungi"], buildEnv), /FUNGI-KEY-/);
    }
  }
  installSignedRevocations(dir);

  // Static checks do not execute code and do not require revocation state.
  fs.rmSync(path.join(dir, "governance/revocations.json"));
  ok(await cli(dir, ["check", "answer.fungi", "--strict-types", "--strict-governance"]));
  installSignedRevocations(dir);

  const decoded = decodeCBOR(new Uint8Array(original)).value;
  const unsigned = { ...decoded, governanceSignature: "placeholder" };
  fs.writeFileSync(manifestPath, Buffer.from(encodeCBOR(unsigned)));
  fs.writeFileSync(jsonPath, JSON.stringify(unsigned));
  refused(await cli(dir, run), /FUNGI-MANIFEST-UNSIGNED/);
  const v = await cli(dir, ["verify", "answer.fungi"]);
  refused(v, /FUNGI-MANIFEST-UNSIGNED/);
  assert.doesNotMatch(v.stdout, /manifest verified/);

  fs.writeFileSync(manifestPath, Buffer.from([0xff]));
  refused(await cli(dir, run), /FUNGI-MANIFEST-INVALID/);
  fs.writeFileSync(manifestPath, original);
  fs.writeFileSync(jsonPath, originalJson);

  fs.rmSync(manifestPath);
  fs.rmSync(path.join(dir, "governance/revocations.json"));
  refused(await cli(dir, run), /revocation/);
  assert.equal(fs.existsSync(manifestPath), false);
});

test("unexpected key-lifecycle errors stop the build", async t => {
  const dir = temp(t);
  fs.writeFileSync(path.join(dir, "answer.fungi"), SOURCE);
  const fixture = await installMemorySigner(dir);
  // A directory where the public key should be causes an unexpected read error.
  const pub = path.join(dir, "governance", "signing-key-" + fixture.keyId + ".pub.pem");
  fs.rmSync(pub);
  fs.mkdirSync(pub);
  const env = { ...fixture.env };
  delete env.GALERINA_SIGNING_KEY_CREATED;
  const r = await cli(dir, ["build", "answer.fungi"], env);
  refused(r, /FUNGI-KEY-010/);
  assert.doesNotMatch(r.text, /proceeding with existing env key/);
  assert.doesNotMatch(r.text, /Development verification receipt/);
});

test("bridge-attest always checks revocation, including when key ID is omitted", async t => {
  const dir = temp(t);
  const a = key(dir);
  const f = installSignedRevocations(dir);
  fs.writeFileSync(path.join(dir, "manifest.json"), JSON.stringify({
    bridgeId: "bridge-test", packageName: "bridge-test", packageHash: "0".repeat(64),
    sourceEngine: "microsoft/BitNet", precision: "ternary", layoutVersion: "i2s-v1",
    hardwareIdentity: "test-backend", determinismMode: "exact", certificationProfile: "certified",
  }));
  fs.writeFileSync(path.join(dir, "test-private.pem"), a.privateKey);
  const pub = path.join("governance", "signing-key-" + a.id + ".pub.pem");
  const signed = await cli(dir, ["bridge-attest", "sign", "manifest.json", "test-private.pem"]);
  ok(signed);
  fs.writeFileSync(path.join(dir, "attestation.json"), signed.stdout);
  ok(await cli(dir, ["bridge-attest", "verify", "attestation.json", pub]));
  ok(await cli(dir, ["bridge-attest", "verify", "attestation.json", pub, "--keyid", a.id]));
  refused(await cli(dir, ["bridge-attest", "verify", "attestation.json", pub, "--keyid", a.id, "--keyid", a.id]), /duplicate/);
  f.write([a.id]);
  refused(await cli(dir, ["bridge-attest", "verify", "attestation.json", pub]), /REVOKED/);
  refused(await cli(dir, ["bridge-attest", "sign", "manifest.json", "test-private.pem"]), /REVOKED/);
  for (const kind of ["missing", "unsigned", "invalid"]) {
    const current = installSignedRevocations(dir);
    damage(dir, current, kind);
    refused(await cli(dir, ["bridge-attest", "verify", "attestation.json", pub]), /refusing/);
  }
});

async function delegated(t, audience = "production") {
  const dir = temp(t);
  const gov = path.join(dir, "governance");
  fs.mkdirSync(gov);
  const root = generateKeyPairSync("ed25519");
  const ml = generateKeyPairSync("ml-dsa-65");
  const rootId = keyIdOf(root.publicKey);
  const rootPem = root.privateKey.export({ type: "pkcs8", format: "pem" });
  fs.writeFileSync(path.join(gov, "trust-anchor.json"), JSON.stringify({ schemaVersion: 1, registrySigningRootKeyId: rootId }));
  fs.writeFileSync(path.join(gov, "signing-key-" + rootId + ".pub.pem"), root.publicKey.export({ type: "spki", format: "pem" }));
  fs.writeFileSync(path.join(gov, "signing-key-" + rootId + ".mldsa.pub.b64"),
    Buffer.from(ml.publicKey.export({ format: "jwk" }).pub, "base64url").toString("base64"));
  const revoke = (ids = []) => fs.writeFileSync(path.join(gov, "revocations.json"),
    JSON.stringify(signRegistryObject(freshRevocations(dir, ids), rootPem, rootId)));
  revoke();
  const base = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "gcs-")));
  t.after(() => {
    certificateFixtures.delete(dir);
    fs.rmSync(base, { recursive: true, force: true });
  });
  const home = path.join(base, "h");
  fs.mkdirSync(home);
  const directory = path.join(base, "s");
  const callerDirectory = path.join(base, "c");
  initializeProtectedDirectory(directory, dir);
  initializeProtectedDirectory(callerDirectory, dir);
  const testStorageKey = randomBytes(32).toString("hex");
  const storageFor = testStorageFactory(testStorageKey);
  const storage = storageFor({ directory });
  const manager = createCertificateServiceManager({ root: dir, directory, storage });
  const provisioned = await manager.provision("program");
  const issuerSecret = await storage.load("issuer-program");
  let issuer;
  try {
    issuer = {
      publicKey: createPublicKey({ key: Buffer.from(provisioned.program.publicKey, "base64"), format: "der", type: "spki" }),
      privateKey: createPrivateKey({ key: issuerSecret, format: "der", type: "pkcs8" }),
    };
  } finally { issuerSecret.fill(0); }
  const caller = generateKeyPairSync("ed25519");
  const callerSecret = caller.privateKey.export({ type: "pkcs8", format: "der" });
  try { await storageFor({ directory: callerDirectory }).create("caller-developer", callerSecret); }
  finally { callerSecret.fill(0); }
  await manager.registerCaller({ id: "developer", publicKey: publicText(caller.publicKey), purposes: [PURPOSES.program] });
  await saveCertificateConnection("program", { directory, callerDirectory, caller: "developer" }, path.join(home, ".galerina-cs"), dir);
  const fixtureFile = path.join(base, "fixture.json");
  fs.writeFileSync(fixtureFile, JSON.stringify({ home, testStorageKey }), { mode: 0o600 });
  certificateFixtures.set(dir, fixtureFile);
  const draft = draftProgramCertificatePolicy({
    rootKeyId: rootId, issuerPublicKey: issuer.publicKey, audience,
    issuedAt: new Date(Date.now() - 1000).toISOString(),
  });
  const message = programCertificatePolicyPreimage(draft);
  const policy = { ...draft, rootSignature: {
    algorithm: "Ed25519+ML-DSA-65", keyId: rootId,
    ed25519Signature: sign(null, message, root.privateKey).toString("base64"),
    mlDsa65Signature: sign(null, message, ml.privateKey).toString("base64"),
  } };
  const save = p => fs.writeFileSync(path.join(dir, PROGRAM_POLICY_FILE), JSON.stringify(p));
  save(policy);
  const server = await startCertificateService({ root: dir, directory, storage });
  recordProgramDelegation(dir);
  let closed = false;
  const close = async () => {
    if (closed) return;
    closed = true;
    await server.close();
  };
  t.after(close);
  fs.writeFileSync(path.join(dir, "answer.fungi"), SOURCE);
  return { dir, root, rootId, issuer, ml, policy, save, revoke, close };
}

test("delegated service automatically builds and signs production programs without developer keys", async t => {
  const d = await delegated(t, "production");
  const env = { GALERINA_PROFILE: "production" };
  const run = ["run", "answer.fungi", "--invoke", "answer"];
  const r = await cli(d.dir, run, env);
  ok(r);
  assert.equal(r.stdout.trim().split(/\r?\n/).at(-1), "42");
  assert.equal(fs.existsSync(path.join(d.dir, ".env.galerina-signing")), false);
  const file = path.join(d.dir, "build/answer.lmanifest");
  const { decodeCBOR, encodeCBOR, manifestSigningInput } = await import(pathToFileURL(path.join(REPO, "packages-ts/galerina-core-compiler/dist/manifest-generator.js")).href);
  const manifest = decodeCBOR(new Uint8Array(fs.readFileSync(file))).value;
  assert.equal(manifest.governanceSignature.certificate.body.scope, "program-manifest.sign");
  ok(await cli(d.dir, ["verify", "answer.fungi"], env));

  const tampered = structuredClone(manifest);
  tampered.flowCount = (tampered.flowCount ?? 0) + 1;
  fs.writeFileSync(file, Buffer.from(encodeCBOR(tampered)));
  refused(await cli(d.dir, run, env));
  refused(await cli(d.dir, ["verify", "answer.fungi"], env));

  const stripped = structuredClone(manifest);
  delete stripped.governanceSignature.certificate;
  fs.writeFileSync(file, Buffer.from(encodeCBOR(stripped)));
  refused(await cli(d.dir, run, env));
  fs.writeFileSync(file, Buffer.from(encodeCBOR(manifest)));

  // Editing source directly rebuilds and re-signs through the same delegated service.
  fs.writeFileSync(path.join(d.dir, "answer.fungi"), SOURCE.replace("42", "43"));
  refused(await cli(d.dir, [...run, "--signed-artifact"], env), /FUNGI-MANIFEST-TAMPER/);
  assert.deepEqual(decodeCBOR(new Uint8Array(fs.readFileSync(file))).value, manifest);
  const edited = await cli(d.dir, run, env);
  ok(edited);
  assert.equal(edited.stdout.trim().split(/\r?\n/).at(-1), "43");
  const renewed = decodeCBOR(new Uint8Array(fs.readFileSync(file))).value;
  assert.equal(renewed.governanceSignature.certificate.body.scope, "program-manifest.sign");
  assert.notEqual(renewed.sourceHash, manifest.sourceHash);
  fs.writeFileSync(path.join(d.dir, "answer.fungi"), SOURCE);
  fs.writeFileSync(file, Buffer.from(encodeCBOR(manifest)));
  fs.writeFileSync(file + ".json", JSON.stringify(manifest, null, 2));

  const revokedIds = [];
  for (const id of [manifest.governanceSignature.keyId, keyIdOf(d.issuer.publicKey)]) {
    revokedIds.push(id);
    d.revoke([...revokedIds]);
    refused(await cli(d.dir, run, env), /REVOKED/i);
    refused(await cli(d.dir, ["verify", "answer.fungi"], env), /REVOKED/i);
  }
  restoreIsolatedFixture(d.dir, () => d.revoke());

  const authority = createProgramCertificateAuthority({ root: d.dir, now: () => Date.now() + 25 * 60 * 60 * 1000 });
  assert.equal(authority.expired(manifest.governanceSignature.certificate, manifest), true);
  assert.throws(() => authority.verify(manifest.governanceSignature.certificate, manifest), /expired/);

  const wrong = structuredClone(d.policy);
  wrong.roles = ["hardware-sensor-certificates.issue"];
  d.save(wrong);
  refused(await cli(d.dir, ["verify", "answer.fungi"], env));
  const unsigned = structuredClone(d.policy);
  delete unsigned.rootSignature;
  d.save(unsigned);
  refused(await cli(d.dir, ["build", "answer.fungi"], env), /delegated program signing failed/);
  d.save(d.policy);

  refused(await cli(d.dir, ["build", "answer.fungi"], { ...env, GALERINA_MANIFEST_PROFILE: "certified" }), /PQ-REQUIRED/);
  await d.close();
  refused(await cli(d.dir, ["build", "answer.fungi"], env), /delegated program signing failed/);
  assert.equal(fs.existsSync(path.join(d.dir, ".env.galerina-signing")), false);
  assert.equal(delegatedGovernanceRoot(d.dir), d.dir);
  assert.equal(verifyDelegatedManifest(d.dir, manifest, { production: true, signingInput: manifestSigningInput }), manifest.governanceSignature.keyId);
});

test("development delegation cannot authorize production", async t => {
  const d = await delegated(t, "development");
  ok(await cli(d.dir, ["build", "answer.fungi"]));
  ok(await cli(d.dir, ["verify", "answer.fungi"]));
  refused(await cli(d.dir, ["verify", "answer.fungi"], { GALERINA_PROFILE: "production" }), /development program certificate/);
  refused(await cli(d.dir, ["run", "answer.fungi", "--invoke", "answer"], { GALERINA_PROFILE: "production" }), /development program certificate/);
  refused(await cli(d.dir, ["build", "answer.fungi"], { GALERINA_PROFILE: "production" }), /development program certificate/);

  const authority = createProgramCertificateAuthority({ root: d.dir });
  assert.throws(() => authority.openIssuer(generateKeyPairSync("ed25519").privateKey), /custody/);
  const issuer = authority.openIssuer(d.issuer.privateKey);
  assert.throws(() => issuer.issue(publicText(d.root.publicKey), "0".repeat(64)), /not eligible/);
  assert.throws(() => issuer.issue(publicText(generateKeyPairSync("ed25519").publicKey), "bad"), /invalid manifest digest/);
});

test("isolated development runs use fresh in-memory keys and rebuild edited source", async t => {
  const dir = temp(t);
  fs.writeFileSync(path.join(dir, "answer.fungi"), SOURCE);
  const f = installSignedRevocations(dir);
  const run = ["run", "answer.fungi", "--invoke", "answer"];
  const file = path.join(dir, "build/answer.lmanifest");
  const { decodeCBOR, encodeCBOR } = await import(pathToFileURL(path.join(REPO, "packages-ts/galerina-core-compiler/dist/manifest-generator.js")).href);
  const read = () => decodeCBOR(new Uint8Array(fs.readFileSync(file))).value;

  refused(await cli(dir, [...run, "--signed-artifact"]), /FUNGI-MANIFEST-MISSING/);
  assert.equal(fs.existsSync(file), false);
  refused(await cli(dir, run, { GALERINA_PROFILE: "production" }), /DEVELOPMENT-KEY/);
  assert.equal(fs.existsSync(file), false);

  ok(await cli(dir, run));
  const first = read();
  ok(await cli(dir, run));
  const second = read();
  assert.notEqual(first.governanceSignature.keyId, second.governanceSignature.keyId);

  fs.writeFileSync(path.join(dir, "answer.fungi"), SOURCE.replace("42", "44"));
  refused(await cli(dir, [...run, "--signed-artifact"]), /FUNGI-MANIFEST-TAMPER/);
  const edited = await cli(dir, run);
  ok(edited);
  assert.equal(edited.stdout.trim().split(/\r?\n/).at(-1), "44");

  const current = read();
  for (const profile of ["production", "prod"]) {
    refused(await cli(dir, run, { GALERINA_PROFILE: profile }), /DEVELOPMENT-KEY/);
    refused(await cli(dir, ["verify", "answer.fungi"], { GALERINA_PROFILE: profile }), /DEVELOPMENT-KEY/);
  }
  refused(await cli(dir, [...run, "--signed-artifact"]), /ephemeral development signature/);
  refused(await cli(dir, ["verify", "answer.fungi"]), /FUNGI-MANIFEST-EPHEMERAL/);

  f.write([current.governanceSignature.keyId]);
  refused(await cli(dir, run), /REVOKED/);
  restoreIsolatedFixture(dir, () => f.write([]));

  const tampered = structuredClone(current);
  tampered.flowCount = (tampered.flowCount ?? 0) + 1;
  fs.writeFileSync(file, Buffer.from(encodeCBOR(tampered)));
  const before = fs.readFileSync(file);
  refused(await cli(dir, run), /TAMPER/);
  assert.deepEqual(fs.readFileSync(file), before);

  assert.equal(fs.existsSync(path.join(dir, ".env.galerina-signing")), false);
  assert.deepEqual(fs.readdirSync(path.join(dir, "governance")).sort(),
    ["revocations-checkpoint.json", "revocations-checkpoint.json.initialized", "revocations.json", "signing-key-" + f.rootId + ".pub.pem", "trust-anchor.json"].sort());
});

test("invalid, expired, or revoked delegation never falls back to development signing", async t => {
  const d = await delegated(t, "development");
  const run = ["run", "answer.fungi", "--invoke", "answer"];
  const file = path.join(d.dir, "build/answer.lmanifest");
  const noFallback = () => {
    assert.equal(fs.existsSync(path.join(d.dir, ".env.galerina-signing")), false);
    assert.deepEqual(fs.readdirSync(path.join(d.dir, "governance")).filter(n => n.endsWith(".pub.pem")),
      ["signing-key-" + d.rootId + ".pub.pem"]);
  };

  const invalid = structuredClone(d.policy);
  delete invalid.rootSignature;
  d.save(invalid);
  refused(await cli(d.dir, run), /delegation refused/);
  assert.equal(fs.existsSync(file), false);
  noFallback();

  // A correctly signed but expired policy is refused as well.
  const { draftProgramCertificatePolicy: draftPolicy, programCertificatePolicyPreimage: preimage } =
    await import("../../generic-hardware-evidence/host/certificates.mjs");
  const old = draftPolicy({
    rootKeyId: d.rootId, issuerPublicKey: d.issuer.publicKey, audience: "development",
    issuedAt: new Date(Date.now() - 40 * 24 * 60 * 60 * 1000).toISOString(),
  });
  const message = preimage(old);
  d.save({ ...old, rootSignature: {
    algorithm: "Ed25519+ML-DSA-65", keyId: d.rootId,
    ed25519Signature: sign(null, message, d.root.privateKey).toString("base64"),
    mlDsa65Signature: sign(null, message, d.ml.privateKey).toString("base64"),
  } });
  refused(await cli(d.dir, run), /not active/);
  assert.equal(fs.existsSync(file), false);
  noFallback();

  d.save(d.policy);
  ok(await cli(d.dir, run));
  const signed = fs.readFileSync(file);
  fs.writeFileSync(path.join(d.dir, "answer.fungi"), SOURCE.replace("42", "45"));

  d.revoke([keyIdOf(d.issuer.publicKey)]);
  refused(await cli(d.dir, run), /REVOKED/i);
  assert.deepEqual(fs.readFileSync(file), signed);
  noFallback();
  restoreIsolatedFixture(d.dir, () => d.revoke());

  fs.rmSync(path.join(d.dir, PROGRAM_POLICY_FILE));
  refused(await cli(d.dir, run), /previous program delegation is missing/);
  assert.deepEqual(fs.readFileSync(file), signed);
  noFallback();

  d.save(d.policy);
  await d.close();
  refused(await cli(d.dir, run), /delegated program signing failed/);
  noFallback();
});


test("default, production, and unknown profiles require root-authorized signing", async t => {
  const run = ["run", "answer.fungi", "--invoke", "answer"];
  const strict = [undefined, "", "   ", "production", "prod", "unknown"];
  const relaxed = ["dev", "develop", "development", "test", "testing", "local"];

  const dir = temp(t);
  fs.writeFileSync(path.join(dir, "answer.fungi"), SOURCE);
  installSignedRevocations(dir);
  for (const profile of strict) {
    const env = { GALERINA_PROFILE: profile };
    refused(await cli(dir, run, env), /DEVELOPMENT-KEY/);
    refused(await cli(dir, ["build", "answer.fungi"], env), /FUNGI-KEY-/);
    assert.equal(fs.existsSync(path.join(dir, ".env.galerina-signing")), false, String(profile));
    fs.rmSync(path.join(dir, "build"), { recursive: true, force: true });
  }

  const built = await cli(dir, ["build", "answer.fungi"], { GALERINA_PROFILE: "test" });
  ok(built);
  const receipt = developmentReceipt(built);
  for (const profile of strict) {
    const env = { GALERINA_PROFILE: profile };
    refused(await cli(dir, ["verify", "answer.fungi"], env), /DEVELOPMENT-KEY/);
    refused(await cli(dir, run, env), /DEVELOPMENT-KEY/);
    refused(await cli(dir, ["run", "answer.fungi", "--signed-artifact", "--invoke", "answer"], env), /DEVELOPMENT-KEY/);
    refused(await cli(dir, ["verify", "answer.fungi", "--dev-receipt", receipt], env), /DEVELOPMENT-KEY/);
    refused(await cli(dir, ["run", "answer.fungi", "--dev-receipt", receipt, "--invoke", "answer"], env), /DEVELOPMENT-KEY/);
  }
  for (const profile of relaxed) {
    const env = { GALERINA_PROFILE: profile };
    ok(await cli(dir, ["verify", "answer.fungi", "--dev-receipt", receipt], env));
    ok(await cli(dir, ["run", "answer.fungi", "--signed-artifact", "--dev-receipt", receipt, "--invoke", "answer"], env));
  }

  const prod = await delegated(t, "production");
  for (const profile of [undefined, ""]) {
    const env = { GALERINA_PROFILE: profile };
    const r = await cli(prod.dir, run, env);
    ok(r);
    assert.equal(r.stdout.trim().split(String.fromCharCode(10)).at(-1).trim(), "42");
    ok(await cli(prod.dir, ["verify", "answer.fungi"], env));
  }

  const dev = await delegated(t, "development");
  ok(await cli(dev.dir, ["build", "answer.fungi"], { GALERINA_PROFILE: "dev" }));
  for (const profile of strict) {
    refused(await cli(dev.dir, run, { GALERINA_PROFILE: profile }), /development program certificate/);
    refused(await cli(dev.dir, ["verify", "answer.fungi"], { GALERINA_PROFILE: profile }), /development program certificate/);
  }
  ok(await cli(dev.dir, run, { GALERINA_PROFILE: "test" }));

  const bare = temp(t);
  fs.writeFileSync(path.join(bare, "answer.fungi"), SOURCE);
  ok(await cli(bare, ["check", "answer.fungi", "--strict-types", "--strict-governance"], { GALERINA_PROFILE: undefined }));
  ok(await cli(bare, ["check", "answer.fungi"], { GALERINA_PROFILE: "" }));
});

test("removing a delegation never enables a development fallback, even without previous artifacts", async t => {
  const run = ["run", "answer.fungi", "--invoke", "answer"];
  const marker = "governance/program-certificate-required.json";
  const d = await delegated(t, "development");
  assert.equal(fs.existsSync(path.join(d.dir, marker)), true);

  const old = temp(t);
  fs.writeFileSync(path.join(old, "answer.fungi"), SOURCE);
  installSignedRevocations(old);
  const oldBuild = await cli(old, ["build", "answer.fungi"]);
  ok(oldBuild);
  const oldReceipt = developmentReceipt(oldBuild);

  fs.rmSync(path.join(d.dir, PROGRAM_POLICY_FILE));
  for (const profile of ["dev", "test", undefined, "", "production"]) {
    const env = { GALERINA_PROFILE: profile };
    refused(await cli(d.dir, run, env), /DELEGATION/);
    refused(await cli(d.dir, ["build", "answer.fungi"], env), /DELEGATION/);
    assert.equal(fs.existsSync(path.join(d.dir, ".env.galerina-signing")), false);
  }

  fs.cpSync(path.join(old, "governance"), path.join(d.dir, "governance"), { recursive: true });
  fs.cpSync(path.join(old, "build"), path.join(d.dir, "build"), { recursive: true });
  refused(await cli(d.dir, ["verify", "answer.fungi", "--dev-receipt", oldReceipt]), /DELEGATION/);
  refused(await cli(d.dir, ["run", "answer.fungi", "--signed-artifact", "--dev-receipt", oldReceipt, "--invoke", "answer"]), /DELEGATION/);

  // Git independently records a delegation even before the service or CLI has used it.
  const gitDir = temp(t);
  fs.writeFileSync(path.join(gitDir, "answer.fungi"), SOURCE);
  installSignedRevocations(gitDir);
  const git = (...args) => {
    const r = spawnSync("git", ["-C", gitDir, ...args], { encoding: "utf8", windowsHide: true });
    assert.equal(r.status, 0, r.stderr);
  };
  const commit = message => git("-c", "user.name=Test", "-c", "user.email=test@example.invalid",
    "-c", "commit.gpgsign=false", "-c", "core.hooksPath=" + path.join(gitDir, "no-hooks"), "commit", "-q", "-m", message);
  git("init", "-q");
  fs.writeFileSync(path.join(gitDir, PROGRAM_POLICY_FILE), JSON.stringify(d.policy));
  git("add", "--", PROGRAM_POLICY_FILE);
  fs.rmSync(path.join(gitDir, PROGRAM_POLICY_FILE));
  assert.equal(fs.existsSync(path.join(gitDir, marker)), false);
  refused(await cli(gitDir, run), /DELEGATION/);
  refused(await cli(gitDir, ["build", "answer.fungi"]), /DELEGATION/);

  commit("policy");
  git("rm", "-q", "--cached", "--", PROGRAM_POLICY_FILE);
  refused(await cli(gitDir, run), /DELEGATION/);
  commit("remove policy");
  refused(await cli(gitDir, run), /DELEGATION/);
  assert.equal(fs.existsSync(path.join(gitDir, ".env.galerina-signing")), false);
});


function projectFiles(dir, base = dir) {
  const result = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) result.push(...projectFiles(p, base));
    else if (entry.isFile()) result.push(path.relative(base, p).split(path.sep).join("/"));
  }
  return result.sort();
}

function legacyAccessProbe(t) {
  const dir = temp(t);
  const probe = path.join(dir, "probe.cjs");
  const log = path.join(dir, "access.log");
  fs.writeFileSync(log, "");
  fs.writeFileSync(probe, [
    'const fs = require("node:fs");',
    'const path = require("node:path");',
    'const { syncBuiltinESMExports } = require("node:module");',
    'const log = process.env.GALERINA_TEST_LEGACY_LOG;',
    'const append = fs.appendFileSync;',
    'function wrap(target, name) {',
    '  const original = target[name];',
    '  if (typeof original !== "function") return;',
    '  target[name] = function (...args) {',
    '    for (const arg of args.slice(0, 2)) {',
    '      if ((typeof arg === "string" || arg instanceof URL || Buffer.isBuffer(arg)) &&',
    '          path.basename(String(arg)) === ".env.galerina-signing") append(log, name + "\\n");',
    '    }',
    '    return original.apply(this, args);',
    '  };',
    '}',
    'for (const name of ["readFileSync","readFile","openSync","open","writeFileSync","writeFile","appendFileSync","appendFile","existsSync","statSync","lstatSync","accessSync","access","createReadStream","createWriteStream","unlinkSync","rmSync","renameSync"]) wrap(fs, name);',
    'for (const name of ["readFile","open","writeFile","appendFile","stat","lstat","access","unlink","rm","rename"]) wrap(fs.promises, name);',
    'syncBuiltinESMExports();',
  ].join(String.fromCharCode(10)));
  return { probe, log };
}

async function probedCli(dir, args, env, probe) {
  const childEnv = { ...process.env };
  for (const n of Object.keys(childEnv)) {
    if (n.startsWith("GALERINA_SIGNING_") || ["GALERINA_PROFILE", "GALERINA_MANIFEST_PROFILE", "GALERINA_AUTOMATIC_RUN_SIGNING", "NODE_OPTIONS", "NODE_PATH"].includes(n)) delete childEnv[n];
  }
  const selected = { ...childEnv, ...env, GALERINA_TEST_LEGACY_LOG: probe.log };
  if (selected.GALERINA_PROFILE === undefined) delete selected.GALERINA_PROFILE;
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ["--require", probe.probe, CLI, ...args], {
      cwd: dir, env: selected, stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "", stderr = "";
    child.stdout.on("data", d => stdout += d);
    child.stderr.on("data", d => stderr += d);
    const timer = setTimeout(() => child.kill(), 120000);
    child.on("error", e => { clearTimeout(timer); reject(e); });
    child.on("close", status => { clearTimeout(timer); resolve({ status, stdout, stderr, text: stdout + stderr }); });
  });
}

test("explicit builds never create, read, or overwrite persistent development private keys", async t => {
  const dir = temp(t);
  fs.writeFileSync(path.join(dir, "answer.fungi"), SOURCE);
  installSignedRevocations(dir);
  const probe = legacyAccessProbe(t);
  const legacy = path.join(dir, ".env.galerina-signing");
  const strict = [undefined, "", "   ", "production", "prod", "unknown"];

  for (const profile of strict) {
    refused(await probedCli(dir, ["build", "answer.fungi"], { GALERINA_PROFILE: profile }, probe), /FUNGI-KEY-001/);
    assert.equal(fs.existsSync(legacy), false);
  }
  const first = await probedCli(dir, ["build", "answer.fungi"], { GALERINA_PROFILE: "dev" }, probe);
  ok(first);
  assert.equal(fs.existsSync(legacy), false);

  // A synthetic root-authorized credential stored only in the legacy fixture
  // must not be used for signing.
  const fixture = await installMemorySigner(dir);
  const sentinel = Object.entries(fixture.env).map(([k, v]) => k + "=" + v).join(String.fromCharCode(10));
  fs.writeFileSync(legacy, sentinel);
  for (const profile of strict) {
    refused(await probedCli(dir, ["build", "answer.fungi"], { GALERINA_PROFILE: profile }, probe), /FUNGI-KEY-001/);
    assert.equal(fs.readFileSync(legacy, "utf8"), sentinel);
  }
  for (const profile of ["dev", "test"]) {
    const built = await probedCli(dir, ["build", "answer.fungi"], { GALERINA_PROFILE: profile }, probe);
    ok(built);
    const manifest = JSON.parse(fs.readFileSync(path.join(dir, "build/answer.lmanifest.json"), "utf8"));
    assert.equal(manifest.governanceSignature.ephemeralDevelopment, "isolated-run");
    assert.notEqual(manifest.governanceSignature.keyId, fixture.keyId);
    assert.equal(fs.readFileSync(legacy, "utf8"), sentinel);
  }
  assert.equal(fs.readFileSync(probe.log, "utf8"), "");

  // The probe itself detects access, using only this temporary fixture.
  const control = spawnSync(process.execPath, ["--require", probe.probe, "-e",
    "require('node:fs').existsSync('.env.galerina-signing')"], {
    cwd: dir, encoding: "utf8", env: { ...process.env, GALERINA_TEST_LEGACY_LOG: probe.log },
  });
  assert.equal(control.status, 0, control.stderr);
  assert.match(fs.readFileSync(probe.log, "utf8"), /existsSync/);

  for (const env of [
    { GALERINA_SIGNING_KEY_ID: fixture.keyId },
    { GALERINA_SIGNING_PRIVATE_KEY_B64: fixture.env.GALERINA_SIGNING_PRIVATE_KEY_B64 },
  ]) {
    refused(await cli(dir, ["build", "answer.fungi"], env), /FUNGI-KEY-/);
    assert.doesNotMatch((await cli(dir, ["build", "answer.fungi"], env)).text, /Development verification receipt/);
  }
});

test("public development receipt verifies only its exact build and contains no private key", async t => {
  const dir = temp(t);
  fs.writeFileSync(path.join(dir, "answer.fungi"), SOURCE);
  const f = installSignedRevocations(dir);
  const built = await cli(dir, ["build", "answer.fungi"]);
  ok(built);
  const receipt = developmentReceipt(built);
  const file = path.join(dir, "build/answer.lmanifest");
  const bytes = fs.readFileSync(file);
  const json = fs.readFileSync(file + ".json");
  const { decodeCBOR, encodeCBOR } = await import(pathToFileURL(path.join(REPO, "packages-ts/galerina-core-compiler/dist/manifest-generator.js")).href);
  const manifest = decodeCBOR(new Uint8Array(bytes)).value;
  const { createHash, createPublicKey } = await import("node:crypto");

  const parts = receipt.split(".");
  assert.equal(parts.length, 3);
  assert.equal(parts[0], "dev1");
  const publicDer = Buffer.from(parts[1], "base64url");
  assert.equal(publicDer.toString("base64"), manifest.governanceSignature.publicKey);
  assert.equal(createPublicKey({ key: publicDer, format: "der", type: "spki" }).type, "public");
  assert.equal(publicDer.length, 44);
  assert.equal(parts[2], createHash("sha256").update(bytes).digest("hex"));
  for (const name of projectFiles(dir)) {
    assert.doesNotMatch(fs.readFileSync(path.join(dir, name)).toString("latin1"), /PRIVATE KEY|GALERINA_SIGNING_PRIVATE_KEY/, name);
  }
  assert.doesNotMatch(built.text, /PRIVATE KEY|GALERINA_SIGNING_PRIVATE_KEY/);
  assert.deepEqual(fs.readdirSync(path.join(dir, "governance")).sort(),
    ["revocations-checkpoint.json", "revocations-checkpoint.json.initialized", "revocations.json", "signing-key-" + f.rootId + ".pub.pem", "trust-anchor.json"].sort());

  const verify = ["verify", "answer.fungi", "--dev-receipt", receipt];
  const run = ["run", "answer.fungi", "--dev-receipt", receipt, "--invoke", "answer"];
  ok(await cli(dir, verify));
  const executed = await cli(dir, run);
  ok(executed);
  assert.equal(executed.stdout.trim().split(String.fromCharCode(10)).at(-1).trim(), "42");
  assert.deepEqual(fs.readFileSync(file), bytes);

  const wrongHash = [parts[0], parts[1], "0".repeat(64)].join(".");
  refused(await cli(dir, ["verify", "answer.fungi", "--dev-receipt", wrongHash]), /TAMPER/);
  refused(await cli(dir, ["run", "answer.fungi", "--dev-receipt", wrongHash, "--invoke", "answer"]), /TAMPER/);
  for (const bad of [
    ["--dev-receipt"],
    ["--dev-receipt", "invalid"],
    ["--dev-receipt", receipt, "--dev-receipt", receipt],
    ["--dev-receipt=" + receipt],
  ]) {
    refused(await cli(dir, ["verify", "answer.fungi", ...bad]), /FUNGI-MANIFEST-EPHEMERAL/);
    refused(await cli(dir, ["run", "answer.fungi", ...bad, "--invoke", "answer"]), /FUNGI-MANIFEST-EPHEMERAL/);
  }

  const tampered = structuredClone(manifest);
  tampered.flowCount = (tampered.flowCount ?? 0) + 1;
  fs.writeFileSync(file, Buffer.from(encodeCBOR(tampered)));
  fs.writeFileSync(file + ".json", JSON.stringify(tampered));
  refused(await cli(dir, verify), /TAMPER/);
  refused(await cli(dir, run), /TAMPER/);

  // Even a receipt carrying the correct byte hash cannot replace signature verification.
  const program = await import("../host/program-signing.mjs");
  const forged = program.createDevelopmentReceipt(manifest.governanceSignature.publicKey, fs.readFileSync(file));
  refused(await cli(dir, ["verify", "answer.fungi", "--dev-receipt", forged]), /TAMPER/);
  refused(await cli(dir, ["run", "answer.fungi", "--dev-receipt", forged, "--invoke", "answer"]), /TAMPER/);

  fs.writeFileSync(file, bytes);
  fs.writeFileSync(file + ".json", json);
  f.write([manifest.governanceSignature.keyId]);
  refused(await cli(dir, verify), /REVOKED/);
  refused(await cli(dir, run), /REVOKED/);
  restoreIsolatedFixture(dir, () => f.write([]));

  fs.writeFileSync(path.join(dir, "answer.fungi"), SOURCE.replace("42", "43"));
  refused(await cli(dir, run), /TAMPER/);
  assert.deepEqual(fs.readFileSync(file), bytes);
  fs.writeFileSync(path.join(dir, "answer.fungi"), SOURCE);

  ok(await cli(dir, ["build", "answer.fungi"]));
  refused(await cli(dir, verify), /TAMPER/);
  refused(await cli(dir, run), /TAMPER/);

  const root = await installMemorySigner(dir);
  ok(await cli(dir, ["build", "answer.fungi"], root.env));
  refused(await cli(dir, verify), /TAMPER/);
  refused(await cli(dir, run), /TAMPER/);
});

test("delegated and development package builds emit canonical CBOR without persistent private keys", async t => {
  const { decodeCBOR, encodeCBOR } = await import(pathToFileURL(path.join(REPO, "packages-ts/galerina-core-compiler/dist/manifest-generator.js")).href);
  const d = await delegated(t, "production");
  const dev = temp(t);
  installSignedRevocations(dev);
  const cases = [
    { dir: d.dir, env: { GALERINA_PROFILE: undefined }, delegated: true },
    { dir: d.dir, env: { GALERINA_PROFILE: "dev" }, delegated: true },
    { dir: dev, env: { GALERINA_PROFILE: "dev" }, delegated: false },
  ];
  let index = 0;
  for (const c of cases) {
    for (const explicit of [false, true]) {
      const name = "pkg" + (index++);
      const pkg = path.join(c.dir, name);
      fs.mkdirSync(path.join(pkg, "src"), { recursive: true });
      const descriptor = { name, entry: "src/index.fungi" };
      if (explicit) Object.assign(descriptor, { provides: "example.answer", seam: "example.seam" });
      fs.writeFileSync(path.join(pkg, "package.fungi.json"), JSON.stringify(descriptor));
      fs.writeFileSync(path.join(pkg, "src/index.fungi"), SOURCE);
      const built = await cli(c.dir, ["build", "--package", pkg, "--no-refresh"], c.env);
      ok(built);
      const bytes = new Uint8Array(fs.readFileSync(path.join(pkg, "dist", name + ".lmanifest")));
      const manifest = decodeCBOR(bytes).value;
      assert.deepEqual(Buffer.from(encodeCBOR(manifest)), Buffer.from(bytes));
      assert.deepEqual(JSON.parse(fs.readFileSync(path.join(pkg, "dist", name + ".lmanifest.json"), "utf8")), manifest);
      if (explicit) {
        assert.equal(manifest.fuse.provides, "example.answer");
        assert.equal(manifest.fuse.seam, "example.seam");
      } else {
        assert.equal(Object.hasOwn(manifest.fuse, "provides"), false);
        assert.equal(Object.hasOwn(manifest.fuse, "seam"), false);
      }
      if (c.delegated) {
        assert.equal(manifest.governanceSignature.certificate.body.scope, "program-manifest.sign");
        assert.equal(manifest.governanceSignature.ephemeralDevelopment, undefined);
        assert.doesNotMatch(built.text, /Development verification receipt/);
        const { manifestSigningInput } = await import(pathToFileURL(path.join(REPO, "packages-ts/galerina-core-compiler/dist/manifest-generator.js")).href);
        assert.equal(verifyDelegatedManifest(c.dir, manifest, { production: true, signingInput: manifestSigningInput }),
          manifest.governanceSignature.keyId);
      } else {
        assert.equal(manifest.governanceSignature.ephemeralDevelopment, "isolated-run");
        assert.ok(developmentReceipt(built));
      }
      assert.equal(fs.existsSync(path.join(c.dir, ".env.galerina-signing")), false);
    }
  }
  await d.close();
  const fresh = path.join(d.dir, "freshpkg");
  fs.mkdirSync(path.join(fresh, "src"), { recursive: true });
  fs.writeFileSync(path.join(fresh, "package.fungi.json"), JSON.stringify({ name: "freshpkg", entry: "src/index.fungi" }));
  fs.writeFileSync(path.join(fresh, "src/index.fungi"), SOURCE);
  const unavailable = await cli(d.dir, ["build", "--package", fresh, "--no-refresh"], { GALERINA_PROFILE: "dev" });
  refused(unavailable, /delegated program signing failed/);
  assert.doesNotMatch(unavailable.text, /Development verification receipt/);
});

test("disabled unauthenticated program service directs users to the protected service", async () => {
  await assert.rejects(() => startProgramCertificateServer(), /disabled.*certificate-service.*cli.mjs serve/);
  const entry = path.join(REPO, "packages/fungi/core/governance-revocation/host/program-signing.mjs");
  const result = spawnSync(process.execPath, [entry, "serve"], { encoding: "utf8", input: "not a key", timeout: 30000 });
  assert.equal(result.status, 1, result.stdout + result.stderr);
  assert.match(result.stderr, /unauthenticated program certificate service is disabled/);
  assert.match(result.stderr, /certificate-service.*cli.mjs serve/);
});
