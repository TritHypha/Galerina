import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import net from "node:net";
import { spawn, spawnSync } from "node:child_process";
import { generateKeyPairSync, randomBytes, sign } from "node:crypto";
import { pathToFileURL } from "node:url";
import { signRegistryObject, loadTrustedRevocationSnapshot } from "../../../../../governance/revocation-registry.mjs";
import { testStorageFactory } from "../../../../../tests/support/protected-certificate-storage.mjs";
import {
  approvalDraftBytes, certificateServiceEndpoint, createCertificateServiceManager, probeCertificateService, PURPOSES,
} from "../host/index.mjs";
import { prepareCertificateSetup, activateCertificateSetup } from "../host/setup.mjs";
import { loadCertificateServicePolicy } from "../host/policy.mjs";
import { keyIdOf } from "../../generic-hardware-evidence/host/certificates.mjs";

const REPO = path.resolve(import.meta.dirname, "../../../../..");
const PRELOAD = path.join(REPO, "tests/support/protected-certificate-preload.mjs");
const SERVICE_CLI = path.join(REPO, "packages/fungi/core/certificate-service/host/cli.mjs");
const OFFLINE = path.join(REPO, "packages/fungi/core/certificate-service/host/offline-sign.mjs");
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const readJson = file => JSON.parse(fs.readFileSync(file, "utf8"));
const writeJson = (file, value) => fs.writeFileSync(file, JSON.stringify(value, null, 2) + "\n");
const alive = pid => {
  try { process.kill(pid, 0); return true; }
  catch (e) { return e.code === "EPERM"; }
};

function fixture(t, { native = false } = {}) {
  const base = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "gcs-")));
  const previous = process.env.GALERINA_REVOCATION_CHECKPOINT_DIR;
  delete process.env.GALERINA_REVOCATION_CHECKPOINT_DIR;
  const root = path.join(base, "p");
  const home = path.join(base, "h");
  const defaultDirectory = path.join(home, ".galerina-cs");
  const directory = path.join(defaultDirectory, "s");
  const callerDirectory = path.join(defaultDirectory, "c");
  fs.mkdirSync(path.join(root, "governance"), { recursive: true });
  fs.mkdirSync(home);
  const rootKey = generateKeyPairSync("ed25519");
  const ml = generateKeyPairSync("ml-dsa-65");
  const rootId = keyIdOf(rootKey.publicKey);
  writeJson(path.join(root, "governance/trust-anchor.json"), { schemaVersion: 1, registrySigningRootKeyId: rootId });
  fs.writeFileSync(path.join(root, "governance", "signing-key-" + rootId + ".pub.pem"),
    rootKey.publicKey.export({ type: "spki", format: "pem" }));
  fs.writeFileSync(path.join(root, "governance", "signing-key-" + rootId + ".mldsa.pub.b64"),
    Buffer.from(ml.publicKey.export({ format: "jwk" }).pub, "base64url").toString("base64"));
  const initial = [{ keyId: "0123456789abcdef", revokedAt: "2026-01-01T00:00:00.000Z", reason: "existing revocation" }];
  const setRevocations = revoked => writeJson(path.join(root, "governance/revocations.json"), signRegistryObject({
    schemaVersion: 1, appendOnly: true, note: "isolated fixture", revoked,
  }, rootKey.privateKey.export({ type: "pkcs8", format: "pem" }), rootId));
  setRevocations(initial);
  fs.writeFileSync(path.join(root, "answer.fungi"), "@version 1\npure flow answer() -> Int {\n  return 42\n}\n");

  const useNative = native && process.platform === "win32";
  const testStorageKey = randomBytes(32).toString("hex");
  const storageFor = testStorageFactory(testStorageKey);
  const config = path.join(base, "fixture.json");
  writeJson(config, { home, hardwareRoot: root, ...(useNative ? {} : { testStorageKey }) });
  const env = () => {
    const out = { ...process.env };
    for (const n of Object.keys(out)) if (n.startsWith("GALERINA_")) delete out[n];
    delete out.NODE_OPTIONS;
    delete out.NODE_PATH;
    return { ...out, GALERINA_PROFILE: "production", GALERINA_TEST_CERTIFICATES: config };
  };
  const run = (script, args) => new Promise((resolve, reject) => {
    const child = spawn(process.execPath,
      ["--experimental-test-module-mocks", "--import", pathToFileURL(PRELOAD).href, script, ...args],
      { cwd: root, env: env(), stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    let stdout = "", stderr = "";
    child.stdout.on("data", d => stdout += d);
    child.stderr.on("data", d => stderr += d);
    const timer = setTimeout(() => child.kill(), 120000);
    child.on("error", e => { clearTimeout(timer); reject(e); });
    child.on("close", status => { clearTimeout(timer); resolve({ status, stdout, stderr, text: stdout + stderr }); });
  });
  const servicePid = () => {
    const file = path.join(directory, "service-run.lock");
    return fs.existsSync(file) ? readJson(file).pid : undefined;
  };
  const stopService = async () => {
    const pid = servicePid();
    if (pid !== undefined && alive(pid)) {
      process.kill(pid);
      for (let i = 0; i < 100 && alive(pid); i++) await sleep(50);
      assert.equal(alive(pid), false, "test service did not stop");
    }
  };
  t.after(async () => {
    try { await stopService(); }
    finally {
      if (previous === undefined) delete process.env.GALERINA_REVOCATION_CHECKPOINT_DIR;
      else process.env.GALERINA_REVOCATION_CHECKPOINT_DIR = previous;
      fs.rmSync(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });

  const lazy = dir => ({
    get directory() { return dir; },
    exists: (...a) => storageFor({ directory: dir }).exists(...a),
    create: (...a) => storageFor({ directory: dir }).create(...a),
    load: (...a) => storageFor({ directory: dir }).load(...a),
  });
  const options = (extra = {}) => ({
    root, configDirectory: defaultDirectory,
    storage: lazy(directory), callerStorage: lazy(callerDirectory), ...extra,
  });
  const requestFile = path.join(home, "galerina-approval-request.json");
  const approvalFile = path.join(home, "galerina-approval.json");
  const approve = () => {
    const request = readJson(requestFile);
    const bytes = approvalDraftBytes(request.draft);
    const approval = {
      schema: "galerina.certificate-service-signed-approval/v1",
      requestSha256: request.requestSha256,
      ed25519Signature: sign(null, bytes, rootKey.privateKey).toString("base64"),
      mlDsa65Signature: sign(null, bytes, ml.privateKey).toString("base64"),
    };
    writeJson(approvalFile, approval);
    return approval;
  };
  const activate = (extra = {}) => activateCertificateSetup(options({ approval: approvalFile, ...extra }));
  const prepare = (extra = {}) => prepareCertificateSetup(options({ out: requestFile, ...extra }));
  return {
    base, root, home, directory, callerDirectory, defaultDirectory, rootKey, rootId, ml,
    initial, setRevocations, run, servicePid, stopService, options, requestFile, approvalFile,
    approve, activate, prepare, env,
    service: args => run(SERVICE_CLI, args),
    cli: args => run(path.join(REPO, "galerina.mjs"), args),
  };
}

function tree(dir) {
  const out = {};
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) Object.assign(out, Object.fromEntries(
      Object.entries(tree(file)).map(([k, v]) => [entry.name + "/" + k, v])));
    else if (entry.isFile()) out[entry.name] = fs.readFileSync(file).toString("base64");
  }
  return out;
}
function keys(f) {
  const out = {};
  for (const [label, dir] of [["s", f.directory], ["c", f.callerDirectory]]) {
    if (!fs.existsSync(dir)) continue;
    for (const name of fs.readdirSync(dir)) {
      if (name.endsWith(".protected") || name.endsWith(".public.json")) {
        out[label + "/" + name] = fs.readFileSync(path.join(dir, name)).toString("base64");
      }
    }
  }
  return out;
}
const ok = r => { assert.equal(r.status, 0, r.text); return r; };
const refused = (r, pattern) => {
  assert.notEqual(r.status, 0, r.text);
  assert.notEqual(r.status, null, r.text);
  if (pattern) assert.match(r.text, pattern);
};

test("setup resumes interrupted preparation without replacing existing keys", async t => {
  const f = fixture(t);
  const before = tree(f.root);
  await assert.rejects(f.prepare({ checkpoint: name => {
    if (name === "issuer-hardware") throw new Error("interrupted setup");
  } }), /interrupted setup/);
  const first = keys(f);
  assert.equal(Object.keys(first).length, 2);

  // Simulate an interruption after storing a private key but before writing its public record.
  const publicFile = path.join(f.directory, "issuer-hardware.public.json");
  const publicBytes = fs.readFileSync(publicFile);
  fs.unlinkSync(publicFile);
  await assert.rejects(f.prepare({ checkpoint: name => {
    if (name === "draft-saved") throw new Error("interrupted export");
  } }), /interrupted export/);
  assert.deepEqual(fs.readFileSync(publicFile), publicBytes);
  assert.equal(fs.existsSync(f.requestFile), false);

  const prepared = await f.prepare();
  const saved = keys(f);
  assert.equal(saved["s/issuer-hardware.protected"], first["s/issuer-hardware.protected"]);
  assert.equal(Object.keys(saved).length, 8);
  const exported = fs.readFileSync(f.requestFile);
  const again = await f.prepare();
  assert.equal(again.requestSha256, prepared.requestSha256);
  assert.deepEqual(fs.readFileSync(f.requestFile), exported);
  assert.deepEqual(keys(f), saved);
  assert.deepEqual(tree(f.root), before);
  assert.equal(fs.existsSync(path.join(f.directory, "activation.json")), false);

  fs.unlinkSync(f.requestFile);
  await f.prepare();
  assert.deepEqual(fs.readFileSync(f.requestFile), exported);
  fs.writeFileSync(f.requestFile, "unrelated file");
  await assert.rejects(f.prepare(), /refusing to overwrite/);
  assert.equal(fs.readFileSync(f.requestFile, "utf8"), "unrelated file");
  fs.writeFileSync(f.requestFile, exported);

  const secret = path.join(f.directory, "issuer-program.protected");
  const secretBytes = fs.readFileSync(secret);
  fs.unlinkSync(secret);
  await assert.rejects(f.prepare(), /refusing to replace/);
  assert.equal(fs.existsSync(secret), false);
  fs.writeFileSync(secret, secretBytes, { mode: 0o600 });

  await assert.rejects(f.prepare({ audience: "development" }), /different audience/);
  assert.deepEqual(keys(f), saved);
});

test("setup reuses previously provisioned keys and recovers a dead setup lock", async t => {
  const f = fixture(t);
  const client = await import("../host/client.mjs");
  client.initializeDefaultCertificateService(f.root, f.defaultDirectory);
  const manager = createCertificateServiceManager({ root: f.root, directory: f.directory, storage: f.options().storage });
  const existing = await manager.provision("program");
  const before = keys(f);

  const dead = spawnSync(process.execPath, ["-e", ""], { windowsHide: true });
  const lock = path.join(f.directory, "setup.lock");
  fs.writeFileSync(lock, JSON.stringify({ pid: dead.pid, token: "test" }) + "\n", { mode: 0o600 });
  const prepared = await f.prepare();
  assert.equal(prepared.issuers.program, existing.program.keyId);
  for (const [name, value] of Object.entries(before)) assert.equal(keys(f)[name], value);

  fs.writeFileSync(lock, JSON.stringify({ pid: process.pid, token: "test" }) + "\n", { mode: 0o600 });
  await assert.rejects(f.prepare(), /another operation holds/);
  fs.unlinkSync(lock);
});

test("activation refuses invalid approvals without changing keys or governance", async t => {
  const f = fixture(t);
  await f.prepare();
  const valid = f.approve();
  const before = tree(f.root);
  const savedKeys = keys(f);
  const savedState = fs.readFileSync(path.join(f.directory, "setup.json"));
  const other = generateKeyPairSync("ed25519");
  const otherMl = generateKeyPairSync("ml-dsa-65");
  const bytes = approvalDraftBytes(readJson(f.requestFile).draft);
  const variants = [
    { ...valid, ed25519Signature: sign(null, bytes, other.privateKey).toString("base64") },
    { ...valid, mlDsa65Signature: sign(null, bytes, otherMl.privateKey).toString("base64") },
    { ...valid, ed25519Signature: "" },
    { ...valid, mlDsa65Signature: "invalid" },
    { ...valid, requestSha256: "0".repeat(64) },
    { ...valid, extra: true },
    { schema: valid.schema, requestSha256: valid.requestSha256, ed25519Signature: valid.ed25519Signature },
  ];
  for (const variant of variants) {
    writeJson(f.approvalFile, variant);
    await assert.rejects(f.activate());
    assert.deepEqual(tree(f.root), before);
    assert.deepEqual(keys(f), savedKeys);
    assert.deepEqual(fs.readFileSync(path.join(f.directory, "setup.json")), savedState);
    assert.equal(fs.existsSync(path.join(f.directory, "activation.json")), false);
  }
  writeJson(f.approvalFile, valid);

  // A conflicting installed delegation is never overwritten.
  const conflict = path.join(f.root, "governance/program-certificate-policy.json");
  writeJson(conflict, { existing: "different delegation" });
  const conflicted = tree(f.root);
  await assert.rejects(f.activate(), /refusing to overwrite/);
  assert.deepEqual(tree(f.root), conflicted);
  fs.unlinkSync(conflict);

  // Removing an existing revocation is refused even if the changed list is root-signed.
  const revocationFile = path.join(f.root, "governance/revocations.json");
  const original = fs.readFileSync(revocationFile);
  f.setRevocations([]);
  await assert.rejects(f.activate(), /removed or changed/);
  fs.writeFileSync(revocationFile, original);

  // An approval for a revoked issuer is refused before installation.
  const request = readJson(f.requestFile);
  f.setRevocations([...f.initial, {
    keyId: request.draft.delegations.hardware.issuer.keyId, revokedAt: new Date().toISOString(),
  }]);
  await assert.rejects(f.activate(), /REVOKED/);
  fs.writeFileSync(revocationFile, original);

  t.mock.timers.enable({ apis: ["Date"], now: Date.parse(request.draft.delegations.revocation.expiresAt) + 1000 });
  try { await assert.rejects(f.activate(), /not active/); }
  finally { t.mock.timers.reset(); }
  assert.deepEqual(tree(f.root), before);

  const added = { keyId: "fedcba9876543210", revokedAt: new Date().toISOString(), reason: "added after request" };
  f.setRevocations([...f.initial, added]);
  const result = await f.activate();
  assert.equal(result.status, "active");
  const list = readJson(revocationFile);
  assert.equal(list.schemaVersion, 2);
  assert.deepEqual(list.revoked, [...f.initial, added]);
  assert.equal(list.note, "isolated fixture");
  assert.equal(loadTrustedRevocationSnapshot(f.root).sequence, 1);
});

test("activation resumes after every interrupted installation stage", async t => {
  const f = fixture(t);
  await f.prepare();
  f.approve();
  const savedKeys = keys(f);
  const stages = [
    "approval-saved", "required-installed", "installed-revocation", "installed-hardware",
    "installed-program", "revocations-saved", "revocations-installed", "activation-recorded",
  ];
  for (const stage of stages) {
    await assert.rejects(f.activate({ checkpoint: name => {
      if (name === stage) throw new Error("interrupted: " + stage);
    } }), new RegExp("interrupted: " + stage));
    assert.equal(fs.existsSync(path.join(f.directory, "activation.json")), false);
  }
  const valid = fs.readFileSync(f.approvalFile);
  const partial = tree(f.root);
  const invalid = readJson(f.approvalFile);
  invalid.ed25519Signature = Buffer.alloc(64).toString("base64");
  writeJson(f.approvalFile, invalid);
  await assert.rejects(f.activate());
  assert.deepEqual(tree(f.root), partial);
  fs.writeFileSync(f.approvalFile, valid);

  // Resume from the previously verified approval when the returned file is no longer present.
  fs.unlinkSync(f.approvalFile);
  const state = readJson(path.join(f.directory, "setup.json"));
  await activateCertificateSetup(f.options({ approval: undefined }));
  // The custom output path has its own default return path.
  assert.equal(fs.existsSync(state.approvalFile), false);
  assert.equal(fs.existsSync(path.join(f.directory, "activation.json")), true);
  const completed = tree(f.root);
  assert.deepEqual(readJson(path.join(f.root, "governance/revocations.json")).revoked, f.initial);
  assert.deepEqual(keys(f), savedKeys);

  fs.writeFileSync(f.approvalFile, valid);
  assert.equal((await f.activate()).status, "active");
  assert.deepEqual(tree(f.root), completed);
  assert.equal((await f.prepare()).status, "active");
  assert.deepEqual(keys(f), savedKeys);

  const program = path.join(f.root, "governance/program-certificate-policy.json");
  fs.unlinkSync(program);
  await assert.rejects(f.activate(), /activated delegation is missing/);
  assert.equal(fs.existsSync(program), false);
});

test("offline signer displays the delegations, requires confirmation, and keeps root keys private", async t => {
  const f = fixture(t);
  await f.prepare();
  const offline = path.join(f.base, "offline");
  fs.mkdirSync(offline);
  const script = path.join(offline, "offline-sign.mjs");
  fs.copyFileSync(OFFLINE, script);
  const request = path.join(offline, "request.json");
  fs.copyFileSync(f.requestFile, request);
  const ed = f.rootKey.privateKey.export({ type: "pkcs8", format: "pem" });
  const ml = f.ml.privateKey.export({ type: "pkcs8", format: "pem" });
  const edFile = path.join(offline, "ed.pem"), mlFile = path.join(offline, "ml.pem");
  fs.writeFileSync(edFile, ed, { mode: 0o600 });
  fs.writeFileSync(mlFile, ml, { mode: 0o600 });
  const guard = path.join(offline, "no-network.mjs");
  fs.writeFileSync(guard, [
    'import net from "node:net";',
    'import tls from "node:tls";',
    'import dns from "node:dns";',
    'import dgram from "node:dgram";',
    'import http from "node:http";',
    'import https from "node:https";',
    'import { syncBuiltinESMExports } from "node:module";',
    'const deny = () => { process.stderr.write("NETWORK ATTEMPT\\n"); process.exit(97); };',
    'net.connect = deny; net.createConnection = deny; net.Socket.prototype.connect = deny;',
    'tls.connect = deny; dns.lookup = deny; dns.resolve = deny; dgram.createSocket = deny;',
    'http.request = deny; https.request = deny; globalThis.fetch = deny;',
    'syncBuiltinESMExports();',
  ].join("\n"));
  const out = path.join(offline, "approval.json");
  const run = (args, input = "") => {
    const r = spawnSync(process.execPath, ["--import", pathToFileURL(guard).href, script, ...args], {
      cwd: offline, input, encoding: "utf8", timeout: 30000, windowsHide: true,
    });
    const text = (r.stdout ?? "") + (r.stderr ?? "");
    assert.doesNotMatch(text, /NETWORK ATTEMPT|PRIVATE KEY/);
    for (const pem of [ed, ml]) {
      for (const line of pem.split("\n")) if (line.length > 20 && !line.startsWith("-----")) {
        assert.equal(text.includes(line), false);
      }
    }
    return { ...r, text };
  };
  const source = fs.readFileSync(OFFLINE, "utf8");
  const imports = [...source.matchAll(/^import .* from "([^"]+)";$/gm)].map(m => m[1]);
  assert.deepEqual(imports.sort(), ["node:crypto", "node:fs", "node:path", "node:readline", "node:url"]);

  const d = readJson(request).draft.delegations;
  const review = run(["review", request]);
  assert.equal(review.status, 0, review.text);
  for (const name of Object.keys(PURPOSES)) {
    assert.ok(review.stdout.includes(d[name].issuer.keyId));
    assert.ok(review.stdout.includes(PURPOSES[name]));
    assert.ok(review.stdout.includes(name === "revocation" ? d[name].expiresAt : d[name].notAfter));
  }
  for (const answer of ["", "no\n", "yes\n", "APPROVE\n"]) {
    const r = run(["sign", request, edFile, mlFile, out], answer);
    assert.notEqual(r.status, 0, r.text);
    assert.match(r.text, /not confirmed/);
    assert.equal(fs.existsSync(out), false);
  }
  const wrong = run(["sign", request, mlFile, edFile, out], "approve\n");
  assert.notEqual(wrong.status, 0);
  assert.equal(fs.existsSync(out), false);

  const tampered = readJson(request);
  tampered.draft.delegations.program.audience = "development";
  const tamperedFile = path.join(offline, "tampered.json");
  writeJson(tamperedFile, tampered);
  assert.notEqual(run(["sign", tamperedFile, edFile, mlFile, out], "approve\n").status, 0);
  assert.equal(fs.existsSync(out), false);

  const signed = run(["sign", request, edFile, mlFile, out], "approve\n");
  assert.equal(signed.status, 0, signed.text);
  assert.ok(signed.stderr.includes(d.program.issuer.keyId));
  const approval = fs.readFileSync(out, "utf8");
  assert.doesNotMatch(approval, /PRIVATE KEY/);
  assert.deepEqual(Object.keys(JSON.parse(approval)).sort(),
    ["ed25519Signature", "mlDsa65Signature", "requestSha256", "schema"]);
  assert.notEqual(run(["sign", request, edFile, mlFile, out], "approve\n").status, 0);
  assert.equal(fs.readFileSync(out, "utf8"), approval);
  assert.equal(fs.readFileSync(edFile, "utf8"), ed);
  assert.equal(fs.readFileSync(mlFile, "utf8"), ml);
  fs.copyFileSync(out, f.approvalFile);
  assert.equal((await f.activate()).status, "active");
});

test("two CLI commands activate the service and the CLI starts it automatically", async t => {
  const f = fixture(t, { native: true });
  const prepared = JSON.parse(ok(await f.service(["setup", "--root", f.root])).stdout);
  assert.equal(prepared.request, f.requestFile);
  assert.equal(prepared.returnApprovalTo, f.approvalFile);
  assert.equal(f.servicePid(), undefined);

  refused(await f.service(["activate", "--root", f.root]), /returned approval is missing/);
  refused(await f.cli(["build", "answer.fungi"]));
  assert.equal(f.servicePid(), undefined);

  const approval = f.approve();
  writeJson(f.approvalFile, { ...approval, mlDsa65Signature: Buffer.alloc(32).toString("base64") });
  refused(await f.service(["activate", "--root", f.root]));
  writeJson(f.approvalFile, approval);
  const activated = JSON.parse(ok(await f.service(["activate", "--root", f.root])).stdout);
  assert.equal(activated.status, "active");
  assert.equal(f.servicePid(), undefined, "activation itself does not start a service");

  const [first, second] = await Promise.all([
    f.cli(["build", "answer.fungi"]),
    f.cli(["build", "answer.fungi"]),
  ]);
  ok(first);
  ok(second);
  const pid = f.servicePid();
  assert.ok(Number.isSafeInteger(pid) && alive(pid));
  ok(await f.cli(["verify", "answer.fungi"]));
  ok(await f.cli(["build", "answer.fungi"]));
  assert.equal(f.servicePid(), pid);

  await f.stopService();
  assert.equal(await probeCertificateService(f.root, f.directory), "unavailable");
  ok(await f.cli(["build", "answer.fungi"]));
  const restarted = f.servicePid();
  assert.ok(Number.isSafeInteger(restarted) && restarted !== pid);

  // A disabled caller remains disabled and does not cause another service to start.
  const manager = createCertificateServiceManager({ root: f.root, directory: f.directory,
    storage: f.options().storage });
  await manager.disableCaller("local-program");
  refused(await f.cli(["build", "answer.fungi"]), /authentication failed/);
  assert.equal(f.servicePid(), restarted);
  await f.stopService();

  // An endpoint that answers with an invalid challenge is refused.
  const endpoint = certificateServiceEndpoint(f.directory);
  if (process.platform !== "win32" && fs.existsSync(endpoint)) fs.unlinkSync(endpoint);
  const impostor = net.createServer(socket => {
    socket.on("error", () => {});
    socket.end(JSON.stringify({ challenge: "bad", binding: "bad" }) + "\n");
  });
  await new Promise((resolve, reject) => {
    impostor.once("error", reject);
    impostor.listen(endpoint, resolve);
  });
  try {
    refused(await f.cli(["build", "answer.fungi"]), /invalid service challenge|malformed/);
  } finally {
    await new Promise(resolve => impostor.close(resolve));
  }

  // Removed authority prevents automatic startup.
  const activation = path.join(f.directory, "activation.json");
  const saved = fs.readFileSync(activation);
  const program = path.join(f.root, "governance/program-certificate-policy.json");
  const savedProgram = fs.readFileSync(program);
  fs.unlinkSync(program);
  const payload = path.join(f.base, "payload.json");
  writeJson(payload, { publicKey: "unused", device: { id: "test", kind: "cpu" } });
  refused(await f.service(["request", "--root", f.root,
    "--caller-state", f.callerDirectory, "--caller", "local-hardware", "--purpose", "hardware",
    "--payload", payload, "--out", path.join(f.base, "out.json")]));
  assert.equal(await probeCertificateService(f.root, f.directory), "unavailable");
  fs.writeFileSync(program, savedProgram);

  writeJson(activation, { invalid: true });
  refused(await f.cli(["build", "answer.fungi"]));
  assert.equal(await probeCertificateService(f.root, f.directory), "unavailable");
  fs.writeFileSync(activation, saved, { mode: 0o600 });
});

test("setup and automatic-start policies allow only fully verified operations", () => {
  const p = loadCertificateServicePolicy();
  for (const flow of ["certificateServiceActivateK3", "certificateServiceStartK3"]) {
    for (const a of [-1, 0, 1, 2]) for (const b of [-1, 0, 1, 2]) for (const c of [-1, 0, 1, 2]) {
      const values = [a, b, c];
      let expected = 1;
      for (const v of values) {
        if (v === 0) { expected = -1; break; }
        if (v !== 1) { expected = 0; break; }
      }
      assert.equal(p[flow](a, b, c), expected);
    }
  }
});
