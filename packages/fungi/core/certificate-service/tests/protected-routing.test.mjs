import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import net from "node:net";
import { spawn } from "node:child_process";
import { generateKeyPairSync, randomBytes, sign } from "node:crypto";
import { pathToFileURL } from "node:url";
import { signRegistryObject, loadTrustedRevocationSnapshot } from "../../../../../governance/revocation-registry.mjs";
import { testStorageFactory } from "../../../../../tests/support/protected-certificate-storage.mjs";
import {
  approvalDraftBytes, attachApproval, createCallerKey, createCertificateServiceManager,
  PURPOSES, requestCertificateService, startCertificateService,
} from "../host/index.mjs";
import { initializeProtectedDirectory } from "../host/storage.mjs";
import {
  resolveCertificateConnection, saveCertificateConnection, requestProtectedCertificate,
  initializeDefaultCertificateService, prepareDefaultCertificateCallers,
} from "../host/client.mjs";
import { loadCertificateServicePolicy } from "../host/policy.mjs";
import {
  createCertificateAuthority, createProgramCertificateAuthority, generateSensorKey, keyIdOf, publicText,
  programManifestDigest,
} from "../../generic-hardware-evidence/host/certificates.mjs";
import { createSensorService } from "../../generic-hardware-evidence/host/service.mjs";
import {
  programServiceEndpoint, startProgramCertificateServer,
} from "../../governance-revocation/host/program-signing.mjs";

const REPO = path.resolve(import.meta.dirname, "../../../../..");
const PRELOAD = path.join(REPO, "tests/support/protected-certificate-preload.mjs");
const SERVICE_CLI = path.join(REPO, "packages/fungi/core/certificate-service/host/cli.mjs");

function fixture(t, { native = false, automatic = false } = {}) {
  const base = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "gcs-")));
  const cleanups = [];
  const previous = process.env.GALERINA_REVOCATION_CHECKPOINT_DIR;
  delete process.env.GALERINA_REVOCATION_CHECKPOINT_DIR;
  t.after(async () => {
    const errors = [];
    for (const c of cleanups.reverse()) {
      try { await c(); } catch (e) { errors.push(e); }
    }
    if (previous === undefined) delete process.env.GALERINA_REVOCATION_CHECKPOINT_DIR;
    else process.env.GALERINA_REVOCATION_CHECKPOINT_DIR = previous;
    fs.rmSync(base, { recursive: true, force: true });
    if (errors.length) throw errors[0];
  });
  const root = path.join(base, "p");
  const home = path.join(base, "h");
  const defaultDirectory = path.join(home, ".galerina-cs");
  const directory = automatic ? path.join(defaultDirectory, "s") : path.join(base, "s");
  const callerDirectory = automatic ? path.join(defaultDirectory, "c") : path.join(base, "c");
  fs.mkdirSync(path.join(root, "governance"), { recursive: true });
  fs.mkdirSync(home);
  const rootKey = generateKeyPairSync("ed25519");
  const ml = generateKeyPairSync("ml-dsa-65");
  const rootId = keyIdOf(rootKey.publicKey);
  fs.writeFileSync(path.join(root, "governance/trust-anchor.json"),
    JSON.stringify({ schemaVersion: 1, registrySigningRootKeyId: rootId }));
  fs.writeFileSync(path.join(root, "governance", "signing-key-" + rootId + ".pub.pem"),
    rootKey.publicKey.export({ type: "spki", format: "pem" }));
  fs.writeFileSync(path.join(root, "governance", "signing-key-" + rootId + ".mldsa.pub.b64"),
    Buffer.from(ml.publicKey.export({ format: "jwk" }).pub, "base64url").toString("base64"));
  fs.writeFileSync(path.join(root, "governance/revocations.json"), JSON.stringify(signRegistryObject({
    schemaVersion: 1, appendOnly: true, revoked: [],
  }, rootKey.privateKey.export({ type: "pkcs8", format: "pem" }), rootId)));
  fs.writeFileSync(path.join(root, "answer.fungi"), "@version 1\npure flow answer() -> Int {\n  return 42\n}\n");
  if (automatic) initializeDefaultCertificateService(root, defaultDirectory);
  else {
    initializeProtectedDirectory(directory, root);
    initializeProtectedDirectory(callerDirectory, root);
  }

  const useNative = native && (process.platform === "win32" ||
    (process.platform === "linux" && typeof process.env.DBUS_SESSION_BUS_ADDRESS === "string"));
  const testStorageKey = randomBytes(32).toString("hex");
  const storageFor = testStorageFactory(testStorageKey);
  const storage = useNative ? undefined : storageFor({ directory });
  if (useNative && process.platform === "linux") {
    cleanups.push(async () => {
      const { removeLinuxTestEntry } = await import("./linux-test-cleanup.mjs");
      for (const name of Object.keys(PURPOSES)) {
        await removeLinuxTestEntry(directory, "issuer-" + name);
        await removeLinuxTestEntry(callerDirectory, "caller-" + name);
      }
      if (automatic) {
        for (const name of ["program", "hardware"]) {
          await removeLinuxTestEntry(callerDirectory, "caller-local-" + name);
        }
      }
    });
  }
  const options = storage ? { root, directory, storage } : { root, directory };
  const manager = createCertificateServiceManager(options);
  const config = path.join(base, "fixture.json");
  fs.writeFileSync(config, JSON.stringify({
    home, hardwareRoot: root, ...(useNative ? {} : { testStorageKey }),
  }), { mode: 0o600 });

  const env = extra => {
    const out = { ...process.env };
    for (const n of Object.keys(out)) {
      if (n.startsWith("GALERINA_")) delete out[n];
    }
    delete out.NODE_OPTIONS;
    delete out.NODE_PATH;
    const result = { ...out, GALERINA_PROFILE: "production", GALERINA_TEST_CERTIFICATES: config, ...extra };
    if (result.GALERINA_PROFILE === undefined) delete result.GALERINA_PROFILE;
    return result;
  };
  const run = (script, args, extra = {}) => new Promise((resolve, reject) => {
    const child = spawn(process.execPath,
      ["--experimental-test-module-mocks", "--import", pathToFileURL(PRELOAD).href, script, ...args],
      { cwd: root, env: env(extra), stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    let stdout = "", stderr = "";
    child.stdout.on("data", d => stdout += d);
    child.stderr.on("data", d => stderr += d);
    const timer = setTimeout(() => child.kill(), 120000);
    child.on("error", e => { clearTimeout(timer); reject(e); });
    child.on("close", status => { clearTimeout(timer); resolve({ status, stdout, stderr, text: stdout + stderr }); });
  });
  const cli = (args, extra) => run(path.join(REPO, "galerina.mjs"), args, extra);
  const connections = Object.fromEntries(Object.keys(PURPOSES).map(name =>
    [name, { directory, callerDirectory, caller: automatic && name !== "revocation" ? "local-" + name : name }]));
  return { base, root, home, directory, callerDirectory, rootKey, ml, manager, options, automatic, defaultDirectory,
    useNative, storageFor, cleanups, run, cli, env, connections };
}

const ok = r => assert.equal(r.status, 0, r.text);
const refused = (r, pattern) => {
  assert.notEqual(r.status, 0, r.text);
  assert.notEqual(r.status, null, r.text);
  if (pattern) assert.match(r.text, pattern);
};

async function provision(f) {
  f.keys = await f.manager.provision();
  for (const name of (f.automatic ? ["revocation"] : Object.keys(PURPOSES))) {
    let publicKey;
    if (f.useNative) {
      publicKey = (await createCallerKey({ directory: f.callerDirectory, caller: name })).publicKey;
    } else {
      const pair = generateKeyPairSync("ed25519");
      const secret = pair.privateKey.export({ type: "pkcs8", format: "der" });
      try { await f.storageFor({ directory: f.callerDirectory }).create("caller-" + name, secret); }
      finally { secret.fill(0); }
      publicKey = publicText(pair.publicKey);
    }
    await f.manager.registerCaller({ id: name, publicKey, purposes: [PURPOSES[name]] });
  }
}

function approve(f) {
  const draft = f.manager.draftApproval({ audience: "production", days: 30 });
  const bytes = approvalDraftBytes(draft);
  const attached = attachApproval(f.root, draft,
    sign(null, bytes, f.rootKey.privateKey), sign(null, bytes, f.ml.privateKey));
  for (const item of Object.values(attached)) {
    const file = path.join(f.root, item.destination);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(item.document, null, 2) + "\n");
  }
  return attached;
}

async function legacyTrap(f) {
  let connections = 0;
  const sockets = new Set();
  const server = net.createServer(socket => {
    connections++;
    sockets.add(socket);
    socket.on("error", () => {});
    socket.destroy();
  });
  const endpoint = programServiceEndpoint(f.root);
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(endpoint, resolve);
  });
  let closed = false;
  const close = async () => {
    if (closed) return;
    closed = true;
    for (const s of sockets) s.destroy();
    await new Promise(resolve => server.close(resolve));
  };
  f.cleanups.push(close);
  return { count: () => connections, close };
}

function hardwareChild(f) {
  const child = spawn(process.execPath, [
    "--experimental-test-module-mocks", "--import", pathToFileURL(PRELOAD).href,
    path.join(REPO, "tests/support/protected-hardware-child.mjs"),
  ], { cwd: f.root, env: f.env({}), stdio: ["ignore", "pipe", "pipe", "ipc"], windowsHide: true });
  let log = "";
  child.stdout.on("data", d => log += d);
  child.stderr.on("data", d => log += d);
  const exited = new Promise(resolve => child.once("close", resolve));
  f.cleanups.push(async () => {
    if (child.exitCode === null && child.signalCode === null) child.kill();
    await exited;
  });
  return message => new Promise((resolve, reject) => {
    const timer = setTimeout(() => done(new Error("hardware test child timed out: " + log)), 120000);
    const onExit = () => done(new Error("hardware test child exited: " + log));
    const onMessage = m => done(m.error ? new Error(m.error) : undefined, m.result);
    function done(error, value) {
      clearTimeout(timer);
      child.off("message", onMessage);
      child.off("close", onExit);
      if (error) reject(error); else resolve(value);
    }
    child.on("message", onMessage);
    child.once("close", onExit);
    child.send(message);
  });
}

async function startDefaultServiceProcess(f) {
  const child = spawn(process.execPath,
    ["--experimental-test-module-mocks", "--import", pathToFileURL(PRELOAD).href,
      SERVICE_CLI, "serve", "--root", f.root],
    { cwd: f.root, env: f.env({}), stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
  let log = "";
  const exited = new Promise(resolve => child.once("close", resolve));
  const stop = async () => {
    if (child.exitCode === null && child.signalCode === null) child.kill();
    await exited;
  };
  f.cleanups.push(stop);
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("default service did not start: " + log)), 120000);
    child.stdout.on("data", d => log += d);
    child.stderr.on("data", d => {
      log += d;
      if (log.includes("Galerina certificate service is listening.")) {
        clearTimeout(timer);
        resolve();
      }
    });
    child.once("error", e => { clearTimeout(timer); reject(e); });
    child.once("close", () => {
      clearTimeout(timer);
      reject(new Error("default service exited: " + log));
    });
  });
  return { close: stop };
}

test("combined approval enables authenticated CLI and hardware signing and revocation refuses both", async t => {
  const f = fixture(t, { native: true, automatic: true });
  await provision(f);
  assert.equal(new Set(Object.values(f.keys).map(k => k.keyId)).size, 3);
  const service = await startDefaultServiceProcess(f);
  let stopped = false;
  const stop = async () => { if (!stopped) { stopped = true; await service.close(); } };
  f.cleanups.push(stop);
  const trap = await legacyTrap(f);

  assert.equal(fs.existsSync(path.join(f.defaultDirectory, "connections.json")), false);
  const automaticCallers = f.manager.callers().filter(c => c.id.startsWith("local-"));
  assert.deepEqual(automaticCallers.map(c => [c.id, c.purposes, c.enabled]).sort(), [
    ["local-hardware", [PURPOSES.hardware], true],
    ["local-program", [PURPOSES.program], true],
  ]);

  const request = (purpose, payload, connection = f.connections[purpose]) =>
    requestProtectedCertificate({ root: f.root, purpose, payload, connection });

  // Native caller storage is read directly by the parent. On Linux without a
  // secret store, use the test storage through the child process instead.
  const call = async (purpose, payload) => {
    if (f.useNative) return request(purpose, payload);
    const payloadFile = path.join(f.base, "payload.json");
    const out = path.join(f.base, "response-" + randomBytes(8).toString("hex") + ".json");
    fs.writeFileSync(payloadFile, JSON.stringify(payload));
    const r = await f.run(SERVICE_CLI, ["request", "--root", f.root, "--state", f.directory,
      "--caller-state", f.callerDirectory, "--caller", purpose, "--purpose", purpose,
      "--payload", payloadFile, "--out", out]);
    if (r.status !== 0) throw new Error(r.text);
    return JSON.parse(fs.readFileSync(out, "utf8"));
  };

  refused(await f.cli(["build", "answer.fungi"]));
  await assert.rejects(() => call("revocation", {}), /delegation is missing/);

  const attached = approve(f);
  for (const name of Object.keys(PURPOSES)) {
    assert.equal(attached[name].document.rootSignature.algorithm, "Ed25519+ML-DSA-65-bundle");
  }
  const installList = list => fs.writeFileSync(path.join(f.root, "governance/revocations.json"),
    JSON.stringify(list, null, 2) + "\n");
  installList((await call("revocation", {})).revocations);

  // Disabling an automatically created caller must refuse signing, without
  // recreating that caller or using another service.
  await f.manager.disableCaller("local-program");
  refused(await f.cli(["build", "answer.fungi"]), /authentication failed/);
  await assertUnsigned(f);
  await prepareDefaultCertificateCallers({
    root: f.root, configDirectory: f.defaultDirectory,
    ...(f.useNative ? {} : {
      storage: f.options.storage, callerStorage: f.storageFor({ directory: f.callerDirectory }),
    }),
  });
  assert.equal(f.manager.callers().find(c => c.id === "local-program").enabled, false);

  // Re-enable only this isolated fixture to continue the successful flow.
  const callersFile = path.join(f.directory, "callers.json");
  const callerData = JSON.parse(fs.readFileSync(callersFile, "utf8"));
  callerData.callers.find(c => c.id === "local-program").enabled = true;
  fs.writeFileSync(callersFile, JSON.stringify(callerData), { mode: 0o600 });

  ok(await f.cli(["build", "answer.fungi"]));
  ok(await f.cli(["verify", "answer.fungi"]));
  const { decodeCBOR } = await import(pathToFileURL(path.join(REPO,
    "packages-ts/galerina-core-compiler/dist/manifest-generator.js")).href);
  const manifestFile = path.join(f.root, "build/answer.lmanifest");
  const signed = fs.readFileSync(manifestFile);
  const manifest = decodeCBOR(new Uint8Array(signed)).value;
  assert.equal(manifest.governanceSignature.certificate.body.issuerKeyId, f.keys.program.keyId);
  assert.equal(createProgramCertificateAuthority({ root: f.root })
    .verify(manifest.governanceSignature.certificate, manifest).audience, "production");

  const hardware = hardwareChild(f);
  const first = await hardware("live");
  assert.equal(first.verdict, 1, JSON.stringify(first));
  assert.equal(first.devices.length, 2);

  const payload = { publicKey: publicText(generateKeyPairSync("ed25519").publicKey),
    manifestDigest: programManifestDigest({ name: "unauthorized" }) };
  const impostor = generateKeyPairSync("ed25519");
  await assert.rejects(() => requestCertificateService({
    root: f.root, directory: f.directory, caller: "local-program", callerPrivateKey: impostor.privateKey,
    purpose: "program", payload,
  }), /authentication failed/);
  await assert.rejects(() => requestCertificateService({
    root: f.root, directory: f.directory, caller: "local-hardware", callerPrivateKey: impostor.privateKey,
    purpose: "hardware", payload: {},
  }), /authentication failed/);

  // A registered hardware caller cannot request a program certificate.
  const cross = path.join(f.base, "cross.json");
  fs.writeFileSync(cross, JSON.stringify(payload));
  refused(await f.run(SERVICE_CLI, ["request", "--root", f.root, "--state", f.directory,
    "--caller-state", f.callerDirectory, "--caller", "local-hardware", "--purpose", "program",
    "--payload", cross, "--out", path.join(f.base, "cross-out.json")]), /not permitted/);

  // Revoke the issued program certificate and both signing issuers through the
  // delegated revocation service.
  const revoked = [manifest.governanceSignature.keyId, f.keys.program.keyId, f.keys.hardware.keyId];
  const list = (await call("revocation", { revoke: revoked, reason: "isolated end-to-end test" })).revocations;
  installList(list);
  const snapshot = loadTrustedRevocationSnapshot(f.root);
  for (const id of revoked) assert.equal(snapshot.isRevoked(id), true);

  refused(await f.cli(["verify", "answer.fungi"]), /REVOKED/i);
  refused(await f.cli(["build", "answer.fungi"]), /REVOKED/i);
  assert.deepEqual(fs.readFileSync(manifestFile), signed);
  const after = await hardware("read");
  assert.notEqual(after.verdict, 1, JSON.stringify(after));
  assert.ok(after.devices.every(d => d.verdict !== 1), JSON.stringify(after));
  const restarted = await hardware("restart");
  assert.notEqual(restarted.verdict, 1, JSON.stringify(restarted));
  await assert.rejects(() => call("hardware", {
    publicKey: publicText(generateSensorKey().publicKey), device: { id: "test:cpu:0", kind: "cpu" },
  }), /revoked/i);

  await stop();
  refused(await f.cli(["build", "answer.fungi"]));
  assert.equal(trap.count(), 0);
  assert.equal(fs.existsSync(path.join(f.root, ".env.galerina-signing")), false);
});

test("missing, partial, conflicting and unavailable protected connections never contact the old service", async t => {
  const f = fixture(t);
  await provision(f);
  approve(f);
  const service = await startCertificateService(f.options);
  let stopped = false;
  const stop = async () => { if (!stopped) { stopped = true; await service.close(); } };
  f.cleanups.push(stop);
  const renewal = await f.run(SERVICE_CLI, ["request", "--root", f.root, "--state", f.directory,
    "--caller-state", f.callerDirectory, "--caller", "revocation", "--purpose", "revocation",
    "--payload", writePayload(f), "--out", path.join(f.base, "renewal.json")]);
  ok(renewal);
  fs.writeFileSync(path.join(f.root, "governance/revocations.json"),
    JSON.stringify(JSON.parse(fs.readFileSync(path.join(f.base, "renewal.json"), "utf8")).revocations));
  const trap = await legacyTrap(f);
  const manifest = path.join(f.root, "build/answer.lmanifest");

  refused(await f.cli(["build", "answer.fungi"]), /default authenticated service is unavailable for program/);
  refused(await f.cli(["build", "answer.fungi"], {
    GALERINA_CERTIFICATE_SERVICE_DIR: f.directory,
  }), /configuration is incomplete/);

  const explicit = {
    GALERINA_CERTIFICATE_SERVICE_DIR: f.directory,
    GALERINA_CERTIFICATE_CALLER_DIR: f.callerDirectory,
    GALERINA_CERTIFICATE_CALLER: "program",
  };
  ok(await f.cli(["build", "answer.fungi"], explicit));
  fs.rmSync(manifest);
  fs.rmSync(manifest + ".json");

  const configDirectory = path.join(f.home, ".galerina-cs");
  await saveCertificateConnection("program", f.connections.program, configDirectory, f.root);
  refused(await f.cli(["build", "answer.fungi"], {
    ...explicit, GALERINA_CERTIFICATE_CALLER: "hardware",
  }), /conflicts with the saved connection/);

  await stop();
  const unavailable = await f.cli(["build", "answer.fungi"]);
  refused(unavailable, /delegated program signing failed/);
  refused(await f.cli(["build", "answer.fungi"], explicit), /delegated program signing failed/);
  await assertUnsigned(f, unavailable.text);

  fs.writeFileSync(path.join(configDirectory, "connections.json"), "{", { mode: 0o600 });
  refused(await f.cli(["build", "answer.fungi"], explicit), /delegated program signing failed/);
  await assertUnsigned(f);

  await assert.rejects(() => startProgramCertificateServer({ root: f.root }), /disabled/);
  const legacy = await f.run(path.join(REPO, "packages/fungi/core/governance-revocation/host/program-signing.mjs"), ["serve"]);
  refused(legacy, /unauthenticated program certificate service is disabled/);
  assert.match(legacy.text, /certificate-service/);
  assert.equal(trap.count(), 0);
});

// A refused build must not publish a signed or placeholder manifest.
async function assertUnsigned(f, message = "") {
  const file = path.join(f.root, "build/answer.lmanifest");
  assert.equal(fs.existsSync(file), false, message);
  assert.equal(fs.existsSync(file + ".json"), false, message);
  refused(await f.cli(["verify", "answer.fungi"]));
  refused(await f.cli(["run", "answer.fungi", "--invoke", "answer", "--signed-artifact"]));
}

function writePayload(f) {
  const file = path.join(f.base, "empty.json");
  fs.writeFileSync(file, "{}");
  return file;
}

test("hardware connections ignore environment overrides and refuse substituted certificates", async t => {
  const f = fixture(t);
  await provision(f);
  approve(f);
  const service = await startCertificateService(f.options);
  f.cleanups.push(() => service.close());
  const configDirectory = path.join(f.home, ".galerina-cs");
  const env = {
    GALERINA_CERTIFICATE_SERVICE_DIR: f.directory,
    GALERINA_CERTIFICATE_CALLER_DIR: f.callerDirectory,
    GALERINA_CERTIFICATE_CALLER: "hardware",
  };
  assert.throws(() => resolveCertificateConnection("hardware", { configDirectory, env }), /default authenticated service is unavailable/);
  await saveCertificateConnection("hardware", f.connections.hardware, configDirectory, f.root);
  assert.deepEqual(resolveCertificateConnection("hardware", { configDirectory, env }), f.connections.hardware);

  const renewal = await f.run(SERVICE_CLI, ["request", "--root", f.root, "--state", f.directory,
    "--caller-state", f.callerDirectory, "--caller", "revocation", "--purpose", "revocation",
    "--payload", writePayload(f), "--out", path.join(f.base, "renewal.json")]);
  ok(renewal);
  fs.writeFileSync(path.join(f.root, "governance/revocations.json"),
    JSON.stringify(JSON.parse(fs.readFileSync(path.join(f.base, "renewal.json"), "utf8")).revocations));

  const hardware = hardwareChild(f);
  const initial = await hardware("start");
  assert.equal(initial.verdict, 1, JSON.stringify(initial));

  // Simulate a protected-service response for a different sensor key.
  const authority = createCertificateAuthority({ root: f.root });
  const issuerSecret = await f.storageFor({ directory: f.directory }).load("issuer-hardware");
  const { createPrivateKey } = await import("node:crypto");
  let local;
  try { local = authority.openIssuer(createPrivateKey({ key: issuerSecret, format: "der", type: "pkcs8" })); }
  finally { issuerSecret.fill(0); }
  const device = { id: "test:cpu:0", kind: "cpu", vendor: "arm", model: "ARM Cortex", arch: "arm64" };
  let release;
  let reads = 0;
  const sensor = createSensorService({
    authority,
    hardware: { devices: [device], errors: [], async read() {
      reads++;
      return { schema: "galerina-hardware-evidence/v2", deviceId: device.id, kind: device.kind,
        vendor: device.vendor, model: device.model, arch: device.arch, tempC: 50, limitC: 100,
        powerW: 30, ratedW: 160, clockMHz: 2000, utilPct: 20, throttle: 0, ageMs: 0 };
    } },
    issuer: {
      asynchronous: true,
      issue() { return new Promise(resolve => { release = resolve; }); },
      revoke() {},
    },
  });
  f.cleanups.push(() => sensor.close());
  const pending = sensor.read("cpu");
  assert.equal(reads, 0);
  sensor.close();
  release(local.issue(generateSensorKey().publicKey, device));
  assert.notEqual((await pending).verdict, 1);
  assert.equal(reads, 0);

  const callerFile = path.join(f.callerDirectory, "caller-hardware.protected");
  const saved = fs.readFileSync(callerFile);
  fs.rmSync(callerFile);
  const missing = await hardware("restart");
  assert.notEqual(missing.verdict, 1);
  fs.writeFileSync(callerFile, saved, { mode: 0o600 });

  const restored = await hardware("read");
  assert.equal(restored.verdict, 1, JSON.stringify(restored));
});

test("routing policy allows only configured protected transport", () => {
  const p = loadCertificateServicePolicy();
  for (const configured of [-2147483648, -1, 0, 1, 2, 2147483647]) {
    for (const transport of [-2147483648, -1, 0, 1, 2, 2147483647]) {
      const expected = configured === 0 ? -1 : configured !== 1 ? 0 :
        transport === 0 ? -1 : transport !== 1 ? 0 : 1;
      assert.equal(p.certificateServiceRouteK3(configured, transport), expected);
    }
  }
});

test("placeholder signatures are refused by verification and execution in every profile", async t => {
  const f = fixture(t);
  await provision(f);
  approve(f);
  const service = await startCertificateService(f.options);
  f.cleanups.push(() => service.close());
  ok(await f.run(SERVICE_CLI, ["request", "--root", f.root, "--state", f.directory,
    "--caller-state", f.callerDirectory, "--caller", "revocation", "--purpose", "revocation",
    "--payload", writePayload(f), "--out", path.join(f.base, "renewal.json")]));
  fs.writeFileSync(path.join(f.root, "governance/revocations.json"),
    JSON.stringify(JSON.parse(fs.readFileSync(path.join(f.base, "renewal.json"), "utf8")).revocations));
  await saveCertificateConnection("program", f.connections.program, path.join(f.home, ".galerina-cs"), f.root);
  ok(await f.cli(["build", "answer.fungi"]));
  const { decodeCBOR, encodeCBOR } = await import(pathToFileURL(path.join(REPO,
    "packages-ts/galerina-core-compiler/dist/manifest-generator.js")).href);
  const file = path.join(f.root, "build/answer.lmanifest");
  const manifest = decodeCBOR(new Uint8Array(fs.readFileSync(file))).value;
  manifest.governanceSignature = {
    algorithm: "Ed25519+ML-DSA-65",
    ed25519: "placeholder:sha256:" + "0".repeat(64),
    mlDsa65: "placeholder:sha256:" + "0".repeat(64),
  };
  fs.writeFileSync(file, Buffer.from(encodeCBOR(manifest)));
  fs.writeFileSync(file + ".json", JSON.stringify(manifest, null, 2));
  for (const profile of [undefined, "", "production", "dev", "test", "unknown"]) {
    const env = { GALERINA_PROFILE: profile };
    refused(await f.cli(["verify", "answer.fungi"], env), /UNSIGNED|PQ-REQUIRED/);
    refused(await f.cli(["run", "answer.fungi", "--invoke", "answer", "--signed-artifact"], env));
  }
});

test("default and production builds without signing credentials emit no placeholder manifest", async t => {
  const f = fixture(t);
  for (const profile of [undefined, "", "production", "unknown"]) {
    refused(await f.cli(["build", "answer.fungi"], { GALERINA_PROFILE: profile }));
    assert.equal(fs.existsSync(path.join(f.root, "build/answer.lmanifest")), false);
    assert.equal(fs.existsSync(path.join(f.root, "build/answer.lmanifest.json")), false);
  }
});
