import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import net from "node:net";
import { generateKeyPairSync, sign, createPrivateKey, createPublicKey } from "node:crypto";
import {
  assertRegistryTrustworthy, loadTrustedRevocationSnapshot, signRegistryObject,
} from "../../../../../governance/revocation-registry.mjs";
import {
  createCertificateAuthority, createProgramCertificateAuthority, keyIdOf, publicText,
  programManifestDigest,
} from "../../generic-hardware-evidence/host/certificates.mjs";
import {
  approvalDraftBytes, attachApproval, callerRequestBytes, createCertificateServiceManager,
  PURPOSES, requestCertificateService, startCertificateService,
} from "../host/index.mjs";
import { createProtectedStorage, initializeProtectedDirectory } from "../host/storage.mjs";
import { loadCertificateServicePolicy } from "../host/policy.mjs";
import { connectSecretBus } from "../host/dbus.mjs";
import { draftRenewalDenial, attachRenewalAuthorization, renewalAuthorizationBytes } from "../../revocation-freshness/host/renewal.mjs";

const ROOT = "1111111111111111";

function memoryStorage() {
  const entries = new Map();
  return {
    entries,
    loads: 0,
    async exists(name) { return entries.has(name); },
    async create(name, secret) {
      if (entries.has(name)) throw new Error("entry already exists");
      entries.set(name, Buffer.from(secret));
    },
    async load(name) {
      this.loads += 1;
      if (!entries.has(name)) throw new Error("protected key is missing");
      return Buffer.from(entries.get(name));
    },
  };
}

function fixture(t) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "gcs-"));
  const previous = process.env.GALERINA_REVOCATION_CHECKPOINT_DIR;
  delete process.env.GALERINA_REVOCATION_CHECKPOINT_DIR;
  const cleanups = [];
  t.after(async () => {
    for (const c of cleanups.reverse()) await c();
    if (previous === undefined) delete process.env.GALERINA_REVOCATION_CHECKPOINT_DIR;
    else process.env.GALERINA_REVOCATION_CHECKPOINT_DIR = previous;
    fs.rmSync(base, { recursive: true, force: true });
  });
  const root = path.join(base, "p");
  const gov = path.join(root, "governance");
  fs.mkdirSync(gov, { recursive: true });
  const rootKey = generateKeyPairSync("ed25519");
  const ml = generateKeyPairSync("ml-dsa-65");
  fs.writeFileSync(path.join(gov, "trust-anchor.json"), JSON.stringify({ schemaVersion: 1, registrySigningRootKeyId: ROOT }));
  fs.writeFileSync(path.join(gov, "signing-key-" + ROOT + ".pub.pem"), rootKey.publicKey.export({ type: "spki", format: "pem" }));
  fs.writeFileSync(path.join(gov, "signing-key-" + ROOT + ".mldsa.pub.b64"),
    Buffer.from(ml.publicKey.export({ format: "jwk" }).pub, "base64url").toString("base64"));
  const legacy = signRegistryObject({
    schemaVersion: 1, appendOnly: true, revoked: [{ keyId: "aaaaaaaaaaaaaaaa", reason: "original" }],
  }, rootKey.privateKey.export({ type: "pkcs8", format: "pem" }), ROOT);
  fs.writeFileSync(path.join(gov, "revocations.json"), JSON.stringify(legacy, null, 2) + "\n");
  const directory = path.join(base, "s");
  initializeProtectedDirectory(directory, root);
  const storage = memoryStorage();
  const manager = createCertificateServiceManager({ root, directory, storage });
  return { base, root, gov, rootKey, ml, directory, storage, manager, cleanups };
}

async function setup(t, { approve = true } = {}) {
  const f = fixture(t);
  f.keys = await f.manager.provision();
  f.callers = {};
  for (const name of Object.keys(PURPOSES)) {
    const pair = generateKeyPairSync("ed25519");
    await f.manager.registerCaller({ id: name, publicKey: publicText(pair.publicKey), purposes: [PURPOSES[name]] });
    f.callers[name] = pair;
  }
  f.draft = f.manager.draftApproval({ audience: "development", days: 30 });
  const bytes = approvalDraftBytes(f.draft);
  f.attached = attachApproval(f.root, f.draft, sign(null, bytes, f.rootKey.privateKey), sign(null, bytes, f.ml.privateKey));
  f.install = name => {
    const item = f.attached[name];
    const file = path.join(f.root, item.destination);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(item.document, null, 2) + "\n");
  };
  if (approve) for (const name of Object.keys(PURPOSES)) f.install(name);
  let n = 0;
  f.call = (caller, purpose, payload, key = f.callers[caller]?.privateKey) => {
    const challenge = (++n).toString(16).padStart(64, "0");
    const request = { caller, purpose: PURPOSES[purpose] ?? purpose, payload };
    request.signature = sign(null, callerRequestBytes(challenge, f.manager.binding, request), key).toString("base64");
    return f.manager.handle(challenge, request);
  };
  f.bootstrap = async () => {
    const result = await f.call("revocation", "revocation", {});
    fs.writeFileSync(path.join(f.gov, "revocations.json"), JSON.stringify(result.revocations, null, 2) + "\n");
    return result.revocations;
  };
  return f;
}

const subject = () => publicText(generateKeyPairSync("ed25519").publicKey);

test("one combined root approval enables three separate issuers", async t => {
  const f = await setup(t);
  assert.equal(new Set(Object.values(f.keys).map(k => k.keyId)).size, 3);
  assert.throws(() => assertRegistryTrustworthy(f.root), /v2 snapshot/);

  const first = await f.bootstrap();
  assert.equal(first.signature.keyId, f.keys.revocation.keyId);
  assert.equal(loadTrustedRevocationSnapshot(f.root).isRevoked("aaaaaaaaaaaaaaaa"), true);

  const manifest = { name: "test-program", version: "1" };
  const program = await f.call("program", "program", {
    publicKey: subject(), manifestDigest: programManifestDigest(manifest),
  });
  assert.equal(createProgramCertificateAuthority({ root: f.root }).verify(program.certificate, manifest).audience, "development");

  const hardware = await f.call("hardware", "hardware", {
    publicKey: subject(), device: { id: "cpu-test", kind: "cpu" },
  });
  assert.equal(createCertificateAuthority({ root: f.root }).verifyCertificate(hardware.certificate,
    { deviceId: "cpu-test", kind: "cpu" }), 1);

  const text = JSON.stringify([first, program, hardware, f.manager.publicKeys()]);
  assert.equal(text.includes("PRIVATE KEY"), false);
});

test("provisioning never overwrites existing issuer keys", async t => {
  const f = fixture(t);
  await f.manager.provision();
  const before = new Map([...f.storage.entries].map(([k, v]) => [k, Buffer.from(v)]));
  await assert.rejects(() => f.manager.provision(), /refusing to overwrite/);
  await assert.rejects(() => f.manager.provision("program"), /refusing to overwrite/);
  for (const [k, v] of before) assert.deepEqual(f.storage.entries.get(k), v);
  assert.throws(() => initializeProtectedDirectory(f.directory, f.root), /already exists/);
  assert.throws(() => initializeProtectedDirectory(path.join(f.root, "state"), f.root), /separate from the project/);
});

test("requests without a valid root delegation are refused before loading a key", async t => {
  const f = await setup(t, { approve: false });
  await assert.rejects(() => f.call("revocation", "revocation", {}), /delegation is missing/);
  await assert.rejects(() => f.call("program", "program", { publicKey: subject(), manifestDigest: "0".repeat(64) }), /delegation is missing/);
  await assert.rejects(() => f.call("hardware", "hardware", { publicKey: subject(), device: { id: "x", kind: "cpu" } }), /delegation is missing/);
  assert.equal(f.storage.loads, 0);

  const bytes = approvalDraftBytes(f.draft);
  assert.throws(() => attachApproval(f.root, f.draft,
    sign(null, bytes, f.callers.program.privateKey), sign(null, bytes, f.ml.privateKey)), /not signed by the pinned root/);
  assert.throws(() => attachApproval(f.root, f.draft,
    sign(null, bytes, f.rootKey.privateKey), Buffer.alloc(10)), /not signed by the pinned root/);

  f.install("revocation");
  const file = path.join(f.root, f.attached.revocation.destination);
  const changed = JSON.parse(fs.readFileSync(file, "utf8"));
  changed.maxListDays = 6;
  fs.writeFileSync(file, JSON.stringify(changed));
  await assert.rejects(() => f.call("revocation", "revocation", {}), /not signed by the pinned root/);
  assert.equal(f.storage.loads, 0);
});

test("callers are authenticated and restricted to their permitted purpose", async t => {
  const f = await setup(t);
  await f.bootstrap();
  const loads = f.storage.loads;
  await assert.rejects(() => f.call("program", "revocation", {}), /not permitted/);
  await assert.rejects(() => f.call("hardware", "program", { publicKey: subject(), manifestDigest: "0".repeat(64) }), /not permitted/);
  await assert.rejects(() => f.call("revocation", "hardware", { publicKey: subject(), device: { id: "x", kind: "cpu" } }), /not permitted/);
  await assert.rejects(() => f.call("program", "program", { publicKey: subject(), manifestDigest: "0".repeat(64) },
    f.callers.hardware.privateKey), /authentication failed/);
  await assert.rejects(() => f.manager.handle("0".repeat(64), {
    caller: "unknown", purpose: PURPOSES.program, payload: {}, signature: "",
  }), /authentication failed/);
  await assert.rejects(() => f.call("program", "program", {
    publicKey: subject(), manifestDigest: "0".repeat(64), root: f.base,
  }), /unknown field/);
  await f.manager.disableCaller("program");
  await assert.rejects(() => f.call("program", "program", {
    publicKey: subject(), manifestDigest: "0".repeat(64),
  }), /authentication failed/);
  assert.equal(f.storage.loads, loads);
});

test("combined approval cannot be moved to another purpose or used for a denial", async t => {
  const f = await setup(t);
  await f.bootstrap();
  const hardwareFile = path.join(f.root, f.attached.hardware.destination);
  const hardware = JSON.parse(fs.readFileSync(hardwareFile, "utf8"));
  hardware.rootSignature = f.attached.program.document.rootSignature;
  hardware.serial = 2;
  fs.writeFileSync(hardwareFile, JSON.stringify(hardware));
  await assert.rejects(() => f.call("hardware", "hardware", {
    publicKey: subject(), device: { id: "x", kind: "cpu" },
  }), /not signed by the pinned root/);

  const denial = draftRenewalDenial(f.root, [f.keys.revocation.keyId]);
  fs.writeFileSync(path.join(f.gov, "revocation-renewal-denials.json"),
    JSON.stringify({ ...denial, rootSignature: f.attached.revocation.document.rootSignature }));
  await assert.rejects(() => f.call("revocation", "revocation", {}), /not signed by the pinned root|missing renewal field|unknown renewal field/);
});

test("root denial stops the renewal issuer and expired delegations are refused", async t => {
  const f = await setup(t);
  await f.bootstrap();
  const denial = draftRenewalDenial(f.root, [f.keys.revocation.keyId]);
  const bytes = renewalAuthorizationBytes(denial);
  const signed = attachRenewalAuthorization(f.root, denial,
    sign(null, bytes, f.rootKey.privateKey), sign(null, bytes, f.ml.privateKey));
  fs.writeFileSync(path.join(f.gov, "revocation-renewal-denials.json"), JSON.stringify(signed));
  await assert.rejects(() => f.call("revocation", "revocation", { revoke: ["bbbbbbbbbbbbbbbb"] }), /REVOKED/);

  const original = Date.now;
  try {
    const later = original() + 31 * 86400000;
    Date.now = () => later;
    await assert.rejects(() => f.call("program", "program", {
      publicKey: subject(), manifestDigest: "0".repeat(64),
    }), /delegation refused/);
  } finally { Date.now = original; }
});

test("service refuses delegation rollback and conflicting pending renewals", async t => {
  const f = await setup(t);
  await f.bootstrap();
  const a = await f.call("revocation", "revocation", { revoke: ["bbbbbbbbbbbbbbbb"] });
  const again = await f.call("revocation", "revocation", { revoke: ["bbbbbbbbbbbbbbbb"] });
  assert.deepEqual(again, a);
  await assert.rejects(() => f.call("revocation", "revocation", { revoke: ["cccccccccccccccc"] }), /awaiting installation/);

  const next = f.manager.draftApproval({ days: 20 });
  const bytes = approvalDraftBytes(next);
  const attached = attachApproval(f.root, next, sign(null, bytes, f.rootKey.privateKey), sign(null, bytes, f.ml.privateKey));
  const file = path.join(f.root, attached.program.destination);
  fs.writeFileSync(file, JSON.stringify(attached.program.document));
  await f.call("program", "program", { publicKey: subject(), manifestDigest: "0".repeat(64) });
  f.install("program");
  await assert.rejects(() => f.call("program", "program", {
    publicKey: subject(), manifestDigest: "0".repeat(64),
  }), /policy/);
  fs.rmSync(path.join(f.directory, "delegation-state.json"));
  await assert.rejects(() => f.call("program", "program", {
    publicKey: subject(), manifestDigest: "0".repeat(64),
  }), /delegation state is missing/);
});

test("local transport authenticates each connection and rejects replayed requests", async t => {
  const f = await setup(t);
  const service = await startCertificateService({ root: f.root, directory: f.directory, storage: f.storage });
  f.cleanups.push(() => service.close());
  const result = await requestCertificateService({
    root: f.root, directory: f.directory, caller: "revocation",
    callerPrivateKey: f.callers.revocation.privateKey, purpose: "revocation", payload: {},
  });
  assert.equal(result.revocations.signature.keyId, f.keys.revocation.keyId);

  const request = { caller: "revocation", purpose: PURPOSES.revocation, payload: {} };
  request.signature = sign(null, callerRequestBytes("1".repeat(64), f.manager.binding, request),
    f.callers.revocation.privateKey).toString("base64");
  const response = await new Promise((resolve, reject) => {
    const socket = net.createConnection(service.endpoint);
    let buffer = "";
    let sent = false;
    socket.on("error", reject);
    socket.on("data", chunk => {
      buffer += chunk.toString("utf8");
      let end;
      while ((end = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, end);
        buffer = buffer.slice(end + 1);
        if (!sent) { sent = true; socket.write(JSON.stringify(request) + "\n"); }
        else { socket.end(); resolve(JSON.parse(line)); }
      }
    });
  });
  assert.equal(response.ok, false);
  assert.match(response.error, /authentication failed/);
});

test("stored key substitution and unprotected state are refused", async t => {
  const f = await setup(t);
  f.storage.entries.set("issuer-revocation", Buffer.from(f.storage.entries.get("issuer-program")));
  await assert.rejects(() => f.call("revocation", "revocation", {}), /does not match its public record/);
  if (process.platform !== "win32") {
    fs.chmodSync(f.directory, 0o755);
    try {
      assert.throws(() => createCertificateServiceManager({ root: f.root, directory: f.directory, storage: f.storage }),
        /inaccessible to other users/);
    } finally { fs.chmodSync(f.directory, 0o700); }
  }
  await assert.rejects(() => connectSecretBus("tcp:host=127.0.0.1,port=1"), /local Unix socket/);
});

test("operating-system protected storage creates and loads a disposable key without plaintext fallback", async t => {
  const f = fixture(t);
  const linuxAvailable = process.platform === "linux" && typeof process.env.DBUS_SESSION_BUS_ADDRESS === "string";
  if (process.platform !== "win32" && !linuxAvailable) {
    const store = createProtectedStorage({ directory: f.directory, root: f.root });
    await assert.rejects(() => store.create("issuer-program", Buffer.from("disposable")));
    assert.equal(fs.existsSync(path.join(f.directory, "issuer-program.protected")), false);
    return;
  }
  const store = createProtectedStorage({ directory: f.directory, root: f.root });
  const pair = generateKeyPairSync("ed25519");
  const secret = pair.privateKey.export({ type: "pkcs8", format: "der" });
  try {
    await store.create("issuer-program", secret);
    const loaded = await store.load("issuer-program");
    assert.deepEqual(loaded, secret);
    assert.equal(keyIdOf(createPublicKey(createPrivateKey({ key: loaded, format: "der", type: "pkcs8" }))), keyIdOf(pair.publicKey));
    loaded.fill(0);
    const file = path.join(f.directory, "issuer-program.protected");
    const saved = fs.readFileSync(file);
    assert.equal(saved.includes(secret), false);
    assert.equal(saved.toString("utf8").includes(secret.toString("base64")), false);
    await assert.rejects(() => store.create("issuer-program", Buffer.from("replacement")), /refusing to overwrite/);
    assert.deepEqual(fs.readFileSync(file), saved);
    if (process.platform === "win32") {
      fs.writeFileSync(path.join(f.directory, "issuer-hardware.protected"), saved);
      await assert.rejects(() => store.load("issuer-hardware"), /Windows DPAPI/);
      fs.writeFileSync(file, JSON.stringify({ schema: "galerina.protected-entry/v1", backend: "plaintext", data: secret.toString("base64") }));
      await assert.rejects(() => store.load("issuer-program"), /invalid Windows protected entry/);
      fs.writeFileSync(file, saved);
    }
  } finally {
    secret.fill(0);
    if (process.platform === "linux") {
      // The Linux integration run removes only this fixture's Secret Service entry.
      const { removeLinuxTestEntry } = await import("./linux-test-cleanup.mjs");
      await removeLinuxTestEntry(f.directory, "issuer-program");
    }
  }
});

test("certificate service policy returns closed K3 results", () => {
  const p = loadCertificateServicePolicy();
  assert.equal(p.certificateServiceRequestK3(1, 1, 1, 1, 1), 1);
  for (let i = 0; i < 5; i++) {
    for (const v of [-2147483648, -1, 0, 2, 7, 2147483647]) {
      const args = [1, 1, 1, 1, 1];
      args[i] = v;
      assert.equal(p.certificateServiceRequestK3(...args), v === 0 ? -1 : 0);
    }
  }
  assert.equal(p.certificateServiceCreateK3(1, 0), 1);
  assert.equal(p.certificateServiceCreateK3(1, 1), -1);
  assert.equal(p.certificateServiceCreateK3(0, 0), -1);
  assert.equal(p.certificateServiceLoadK3(1, 1, 1), 1);
  assert.equal(p.certificateServiceLoadK3(1, 0, 1), -1);
});
