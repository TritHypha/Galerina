import test, { beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { fileURLToPath } from "node:url";
import { loadPolicy } from "../host/policy.mjs";
import { buildGenericHardwareEvidence } from "../wasm/build-wasm.mjs";
import {
  createLinuxAdapter, createSysfsReader, createHwinfoAdapter, createOsInventoryAdapter,
  discoverHardware, discoverHardwareAsync, parseHwinfoSnapshot, UNKNOWN,
} from "../host/adapters.mjs";
import {
  createCertificateAuthority, draftCertificatePolicy, policyPreimage, publicText, keyIdOf,
  generateSensorKey, signHardwareEvidence, DELEGATION_FILE, MAX_CERTIFICATE_MS,
} from "../host/certificates.mjs";
import { createSensorService } from "../host/service.mjs";
import * as production from "../host/index.mjs";
import { createSupervisorProvider } from "../host/supervisor-provider.mjs";
import { signRegistryObject } from "../../../../../governance/revocation-registry.mjs";
import { freshRevocations } from "../../../../../tests/support/fresh-revocations.mjs";
import { runPassiveMutations, formatPassiveReport } from "../../mutation-testing/host/passive-runner.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repository = path.resolve(root, "../../../..");
const catalogue = JSON.parse(fs.readFileSync(path.join(root, "src", "generic_hardware_evidence.fungi.mutations.json"), "utf8"));
const sha256 = b => createHash("sha256").update(b).digest("hex");
let base, services;
beforeEach(() => {
  base = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "galerina-generic-hardware-")));
  services = [];
});
afterEach(() => {
  for (const s of services) s.close();
  fs.rmSync(base, { recursive: true, force: true });
});
function put(dir, name, value) {
  const file = path.join(dir, ...name.split("/"));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, typeof value === "string" ? value : JSON.stringify(value, null, 2) + "\n");
  return file;
}
function system(model = "Intel Core i9-9900K", arch = "x64") {
  let tick = 0;
  return {
    cpus() { tick++; return [{ model, times: { user: tick * 10, idle: tick * 90 } }]; },
    arch: () => arch,
    platform: () => "linux",
  };
}
function linuxFixture(model, arch) {
  const sys = path.join(base, "sys");
  const files = {
    "class/hwmon/hwmon0/name": arch === "arm64" ? "cpu_thermal" : "coretemp",
    "class/hwmon/hwmon0/temp1_input": "50000",
    "class/hwmon/hwmon0/temp1_crit": "100000",
    "class/hwmon/hwmon0/power1_input": "30000000",
    "class/hwmon/hwmon0/power1_cap": "95000000",
    "devices/system/cpu/cpu0/cpufreq/scaling_cur_freq": "3000000",
    "devices/system/cpu/cpu0/thermal_throttle/core_throttle_count": "0",
    "class/drm/card0/device/vendor": "0x1002",
    "class/drm/card0/device/device": "0x73bf",
    "class/drm/card0/device/gpu_busy_percent": "20",
    "class/drm/card0/device/hwmon/hwmon1/name": "amdgpu",
    "class/drm/card0/device/hwmon/hwmon1/temp1_input": "55000",
    "class/drm/card0/device/hwmon/hwmon1/temp1_crit": "100000",
    "class/drm/card0/device/hwmon/hwmon1/temp1_alarm": "0",
    "class/drm/card0/device/hwmon/hwmon1/power1_average": "60000000",
    "class/drm/card0/device/hwmon/hwmon1/power1_cap": "160000000",
    "class/drm/card0/device/hwmon/hwmon1/freq1_input": "1500000000",
    "class/drm/card1/device/vendor": "0x10de",
    "class/drm/card1/device/device": "0x2684",
  };
  for (const [k, v] of Object.entries(files)) put(sys, k, v);
  let clock = 0;
  const adapter = createLinuxAdapter({ reader: createSysfsReader(sys), system: system(model, arch),
    wait: async () => { clock += 25; }, now: () => clock });
  return { sys, adapter };
}

const START = Date.parse("2026-12-27T00:00:00.000Z");
function trustFixture() {
  const dir = path.join(base, "trust");
  fs.mkdirSync(path.join(dir, "governance"), { recursive: true });
  const ed = generateKeyPairSync("ed25519");
  const ml = generateKeyPairSync("ml-dsa-65");
  const issuer = generateKeyPairSync("ed25519");
  const registry = generateKeyPairSync("ed25519");
  const rootId = keyIdOf(ed.publicKey);
  put(dir, "governance/trust-anchor.json", { schemaVersion: 1, registrySigningRootKeyId: rootId });
  for (const [id, key] of [[rootId, ed], [keyIdOf(registry.publicKey), registry]]) {
    put(dir, "governance/signing-key-" + id + ".pub.pem", key.publicKey.export({ type: "spki", format: "pem" }));
  }
  put(dir, "governance/signing-key-" + rootId + ".mldsa.pub.b64",
    Buffer.from(ml.publicKey.export({ format: "jwk" }).pub, "base64url").toString("base64"));
  let time = START;
  let revoked = [];
  function writeRevocations() {
    const data = freshRevocations(dir, revoked);
    put(dir, "governance/revocations.json", signRegistryObject(data,
      ed.privateKey.export({ type: "pkcs8", format: "pem" }), rootId));
  }
  writeRevocations();
  function policy(changes = {}, signer = { ed, ml }) {
    const draft = { ...draftCertificatePolicy({ rootKeyId: rootId, issuerPublicKey: issuer.publicKey,
      issuedAt: new Date(START).toISOString() }), ...changes };
    const message = policyPreimage(draft);
    return { ...draft, rootSignature: { algorithm: "Ed25519+ML-DSA-65", keyId: rootId,
      ed25519Signature: sign(null, message, signer.ed.privateKey).toString("base64"),
      mlDsa65Signature: sign(null, message, signer.ml.privateKey).toString("base64") } };
  }
  const save = p => put(dir, DELEGATION_FILE, p);
  save(policy());
  const now = () => time;
  const authority = createCertificateAuthority({ root: dir, now });
  return { dir, ed, ml, issuer, registry, rootId, authority, now, policy, save,
    advance(ms) { time += ms; },
    revoke(id) { revoked = [...revoked, id]; writeRevocations(); } };
}

const cpu = Object.freeze({ id: "test:cpu:0", kind: "cpu", vendor: "arm", model: "ARM Cortex", arch: "arm64", adapter: "test" });
const gpu = Object.freeze({ id: "test:gpu:0", kind: "gpu", vendor: "amd", model: "AMD Radeon", arch: "arm64", adapter: "test" });
function sample(d, changes = {}) {
  return { schema: "galerina-hardware-evidence/v2", deviceId: d.id, kind: d.kind, vendor: d.vendor,
    model: d.model, arch: d.arch, tempC: 50, limitC: 100, powerW: 30, ratedW: 160,
    clockMHz: 2000, utilPct: 20, throttle: 0, ageMs: 0, ...changes };
}
function hardwareFixture() {
  const state = { changes: {}, error: false, hook: undefined };
  return { state, hardware: {
    devices: [cpu, gpu], errors: [],
    async read(id) {
      if (state.error) throw new Error("sensor unavailable");
      if (state.hook) await state.hook();
      const d = [cpu, gpu].find(x => x.id === id);
      return sample(d, state.changes[id] ?? {});
    },
  } };
}
function serviceFixture(options = {}) {
  const t = trustFixture();
  const h = hardwareFixture();
  const issuer = t.authority.openIssuer(t.issuer.privateKey);
  let mono = 0;
  const service = createSensorService({ hardware: h.hardware, authority: t.authority,
    issuer: options.noIssuer ? undefined : issuer, now: t.now, monotonic: () => mono,
    timeoutMs: options.timeoutMs ?? 1000 });
  services.push(service);
  return { t, h, issuer, service, advanceMono(ms) { mono += ms; } };
}

test("WASM is deterministic, valid, pinned and has zero imports", async () => {
  const a = await buildGenericHardwareEvidence();
  const b = await buildGenericHardwareEvidence();
  assert.deepEqual(a, b);
  const bytes = fs.readFileSync(path.join(root, "wasm", "generic_hardware_evidence.wasm"));
  assert.equal(WebAssembly.validate(bytes), true);
  assert.equal(WebAssembly.Module.imports(new WebAssembly.Module(bytes)).length, 0);
  assert.equal(sha256(bytes), a.artifacts["wasm/generic_hardware_evidence.wasm"].sha256);
  assert.equal(typeof loadPolicy().genericDeviceAdmissionK3, "function");
});

test("generic policy agrees with boundary and trust reference cases", () => {
  const p = loadPolicy();
  assert.ok(catalogue.targets[0].tests.length <= 256);
  for (const c of catalogue.targets[0].tests) assert.equal(p[c.flow](...c.args), c.expected, JSON.stringify(c));
});

for (const [model, arch, vendor] of [
  ["Intel Core i9-9900K", "x64", "intel"],
  ["AMD Ryzen 7 7800X3D", "x64", "amd"],
  ["ARM Cortex-A76", "arm64", "arm"],
  ["Unrecognized processor", "riscv64", "unknown"],
]) {
  test("Linux discovers and reads " + model + " and multiple GPU vendors", async () => {
    const { adapter } = linuxFixture(model, arch);
    const h = discoverHardware({ platform: "linux", linux: adapter, system: system(model, arch) });
    assert.deepEqual(h.devices.map(d => [d.kind, d.vendor]), [["cpu", vendor], ["gpu", "amd"], ["gpu", "nvidia"]]);
    const c = await h.read("linux:cpu:0");
    assert.equal(c.schema, "galerina-hardware-evidence/v2");
    assert.deepEqual([c.tempC, c.limitC, c.powerW, c.ratedW, c.clockMHz, c.utilPct, c.throttle],
      [50, 100, 30, 95, 3000, 10, 0]);
    const g = await h.read("linux:gpu:card0");
    assert.deepEqual([g.tempC, g.powerW, g.clockMHz, g.utilPct, g.throttle], [55, 60, 1500, 20, 0]);
    const missing = await h.read("linux:gpu:card1");
    assert.equal(missing.tempC, UNKNOWN);
    assert.equal(missing.throttle, UNKNOWN);
    const p = loadPolicy();
    assert.equal(p.genericDeviceAdmissionK3(1, 1, c.tempC, c.limitC, c.powerW, c.ratedW, c.clockMHz, c.utilPct, c.throttle, c.ageMs), 1);
    assert.equal(p.genericDeviceAdmissionK3(2, 1, missing.tempC, missing.limitC, missing.powerW, missing.ratedW,
      missing.clockMHz, missing.utilPct, missing.throttle, missing.ageMs), 0);
  });
}

test("Linux faults, throttling and unavailable counters remain unsafe or unknown", async () => {
  const { sys, adapter } = linuxFixture("AMD Ryzen", "x64");
  const [c] = adapter.discover();
  put(sys, "class/hwmon/hwmon0/temp1_fault", "1");
  assert.equal((await adapter.read(c)).tempC, UNKNOWN);
  fs.unlinkSync(path.join(sys, "class/hwmon/hwmon0/temp1_fault"));
  fs.rmSync(path.join(sys, "devices/system/cpu/cpu0/thermal_throttle"), { recursive: true });
  assert.equal((await adapter.read(c)).throttle, UNKNOWN);
  let n = 0;
  const changing = createLinuxAdapter({ reader: createSysfsReader(sys), system: system(),
    wait: async () => { put(sys, "devices/system/cpu/cpu0/thermal_throttle/core_throttle_count", String(++n)); },
    now: (() => { let x = 0; return () => x += 10; })() });
  put(sys, "devices/system/cpu/cpu0/thermal_throttle/core_throttle_count", "0");
  assert.equal((await changing.read(c)).throttle, 1);
  put(base, "outside", "private fixture");
  assert.equal(createSysfsReader(sys).text("../outside"), undefined);
  assert.deepEqual(createSysfsReader(sys).list(".."), []);
});

function hwinfo(now = START) {
  const sensors = [
    { id: 1, name: "CPU [#0]: AMD Ryzen 9", rows: [
      [1, "CPU (Tctl/Tdie)", "C", 51.2], [5, "CPU Package Power", "W", 35],
      [5, "CPU Power Limit", "W", 120], [6, "Core 0 Clock", "MHz", 3200],
      [7, "Total CPU Usage", "%", 15], [8, "Core Thermal Throttling", "", 0]] },
    { id: 2, name: "GPU [#0]: NVIDIA GeForce RTX 4090", rows: [
      [1, "GPU Temperature", "C", 52], [5, "GPU Power", "W", 70],
      [5, "GPU Power Limit", "W", 200], [6, "GPU Clock", "MHz", 1800],
      [7, "GPU Core Load", "%", 10], [8, "Performance Limit - Power", "", 0]] },
  ];
  const ss = 264, rs = 316, so = 44, ro = so + ss * sensors.length;
  const count = sensors.reduce((n, s) => n + s.rows.length, 0);
  const b = Buffer.alloc(ro + rs * count);
  b.writeUInt32LE(0x53695748, 0); b.writeUInt32LE(2, 4);
  b.writeBigInt64LE(BigInt(Math.floor(now / 1000)), 12);
  [so, ss, sensors.length, ro, rs, count].forEach((v, i) => b.writeUInt32LE(v, 20 + i * 4));
  let j = 0;
  sensors.forEach((s, i) => {
    const at = so + i * ss;
    b.writeUInt32LE(s.id, at); b.write(s.name, at + 8, "latin1");
    for (const [type, label, unit, value] of s.rows) {
      const r = ro + rs * j++;
      b.writeUInt32LE(type, r); b.writeUInt32LE(i, r + 4);
      b.write(label, r + 12, "latin1"); b.write(unit, r + 268, "latin1"); b.writeDoubleLE(value, r + 284);
    }
  });
  return b;
}

test("HWiNFO snapshots normalize different CPU and GPU models and reject stale or malformed data", async () => {
  let now = START;
  const b = hwinfo();
  const adapter = createHwinfoAdapter({ snapshot: () => b, system: system("AMD Ryzen 9", "x64"), now: () => now });
  const h = discoverHardware({ platform: "win32", hwinfo: adapter });
  assert.deepEqual(h.devices.map(d => [d.kind, d.vendor]), [["cpu", "amd"], ["gpu", "nvidia"]]);
  const c = await h.read(h.devices[0].id);
  assert.deepEqual([c.tempC, c.powerW, c.ratedW, c.clockMHz, c.utilPct, c.throttle], [52, 35, 120, 3200, 15, 0]);
  assert.equal((await h.read(h.devices[1].id)).tempC, 52);
  now += 4000;
  await assert.rejects(h.read(h.devices[0].id), /stale/);
  assert.throws(() => parseHwinfoSnapshot(b.subarray(0, 50), START), /invalid/);
  const bad = Buffer.from(b); bad.writeUInt32LE(0, 0);
  assert.throws(() => parseHwinfoSnapshot(bad, START), /unsupported/);
  const wrongUnit = Buffer.from(b);
  wrongUnit.write("F", 44 + 264 * 2 + 268, "latin1");
  const other = createHwinfoAdapter({ snapshot: () => wrongUnit, system: system(), now: () => START });
  assert.equal((await other.read(other.discover()[0])).tempC, UNKNOWN);
});

test("unsupported platforms report inventory with unknown measurements", async () => {
  const sys = system("Apple M2", "arm64");
  const h = discoverHardware({ platform: "darwin", system: sys });
  assert.equal(h.devices.length, 1);
  assert.equal(h.devices[0].vendor, "apple");
  assert.equal((await h.read(h.devices[0].id)).tempC, UNKNOWN);
  const win = discoverHardware({ platform: "win32", system: sys, hwinfo: createHwinfoAdapter({}) });
  assert.equal(win.devices[0].adapter, "os-inventory");
  assert.equal(win.errors.length, 1);
  assert.equal(createOsInventoryAdapter({ system: { ...sys, cpus: () => [] } }).discover().length, 0);
});

test("delegated issuer automatically certifies in-memory sensor keys for CPU and GPU", async () => {
  const { t, service, issuer } = serviceFixture();
  assert.equal(t.authority.status().verdict, 1);
  assert.equal((await service.read("cpu")).verdict, 1);
  assert.equal((await service.read("gpu")).verdict, 1);
  assert.equal((await service.read("combined")).verdict, 1);
  const key = generateSensorKey();
  const cert = issuer.issue(key.publicKey, cpu);
  assert.equal(cert.body.notAfter - cert.body.notBefore, MAX_CERTIFICATE_MS);
  assert.equal(cert.body.scope, "hardware-evidence.sign");
  assert.equal(t.authority.verifyCertificate(cert, { deviceId: cpu.id, kind: "cpu" }), 1);
  assert.equal(t.authority.verifyCertificate(cert, { deviceId: gpu.id, kind: "gpu" }), -1);
  const files = [];
  const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const f = path.join(d, e.name); if (e.isDirectory()) walk(f); else files.push(f);
  } };
  walk(base);
  for (const f of files) assert.equal(fs.readFileSync(f, "utf8").includes("PRIVATE KEY"), false, f);
  t.advance(MAX_CERTIFICATE_MS);
  assert.equal(t.authority.verifyCertificate(cert, { deviceId: cpu.id, kind: "cpu" }), -1);
  assert.equal((await service.read("cpu")).verdict, 1, "expired sensor certificate renews automatically");
  service.close();
  assert.equal((await service.read("cpu")).verdict, 0);
});

test("missing delegation and automatically generated keys do not grant trust", async () => {
  const { t, service } = serviceFixture({ noIssuer: true });
  const r = await service.read("cpu");
  assert.equal(r.verdict, 0);
  assert.equal(r.devices[0].observedVerdict, 1);
  fs.unlinkSync(path.join(t.dir, DELEGATION_FILE));
  assert.equal(t.authority.status().verdict, 0);
  assert.throws(() => t.authority.openIssuer(t.issuer.privateKey));
  const rogue = generateSensorKey();
  put(t.dir, "governance/signing-key-" + keyIdOf(rogue.publicKey) + ".pub.pem",
    rogue.publicKey.export({ type: "spki", format: "pem" }));
  assert.notEqual(t.authority.status().verdict, 1);
});

test("both root signatures, dedicated issuer and exact role are required", () => {
  const t = trustFixture();
  const check = p => { t.save(p); return createCertificateAuthority({ root: t.dir, now: t.now }).status().verdict; };
  for (const field of ["ed25519Signature", "mlDsa65Signature"]) {
    const p = t.policy();
    const sig = Buffer.from(p.rootSignature[field], "base64"); sig[0] ^= 1;
    p.rootSignature[field] = sig.toString("base64");
    assert.equal(check(p), -1, field);
  }
  const rogue = { ed: generateKeyPairSync("ed25519"), ml: generateKeyPairSync("ml-dsa-65") };
  assert.equal(check(t.policy({}, rogue)), -1);
  assert.equal(check(t.policy({ roles: ["package-manifest.sign"] })), -1);
  assert.equal(check(t.policy({ roles: ["hardware-sensor-certificates.issue", "registry-index.sign"] })), -1);
  assert.equal(check(t.policy({ maxCertificateMs: MAX_CERTIFICATE_MS + 1 })), -1);
  assert.equal(check(t.policy({ notAfter: new Date(START + 91 * 86400000).toISOString() })), -1);
  assert.equal(check(t.policy({ schema: "galerina-registry-rotation-policy/v1" })), -1);
  for (const key of [t.registry, t.ed]) {
    assert.equal(check(t.policy({ issuer: { keyId: keyIdOf(key.publicKey), publicKey: publicText(key.publicKey) } })), -1);
  }
  const existing = JSON.parse(fs.readFileSync(path.join(repository, "governance", "registry-delegation-f3172a48372bfb23-v2.json"), "utf8"));
  assert.notEqual(check(existing), 1);
  t.save(t.policy());
  assert.throws(() => t.authority.openIssuer(rogue.ed.privateKey), /custody/);
  assert.equal(t.authority.status().verdict, 1);
  t.save(t.policy({ serial: 2 }));
  assert.equal(t.authority.status().verdict, 1);
  t.save(t.policy({ serial: 1 }));
  assert.equal(t.authority.status().verdict, -1);
  t.save(t.policy({ serial: 2, maxCertificateMs: 1000 }));
  assert.equal(t.authority.status().verdict, -1);
});

test("evidence rejects tampering, wrong challenges, wrong devices and revoked certificates", () => {
  const t = trustFixture();
  const issuer = t.authority.openIssuer(t.issuer.privateKey);
  const key = generateSensorKey();
  const cert = issuer.issue(key.publicKey, cpu);
  const nonce = "ab".repeat(32);
  const expected = { deviceId: cpu.id, kind: cpu.kind, nonce };
  const e = signHardwareEvidence(sample(cpu), nonce, key.privateKey, cert);
  assert.equal(t.authority.verifyEvidence(e, expected).verdict, 1);
  assert.equal(t.authority.verifyEvidence(e, { ...expected, nonce: "cd".repeat(32) }).verdict, -1);
  const changed = structuredClone(e); changed.body.reading.tempC = 20;
  assert.equal(t.authority.verifyEvidence(changed, expected).verdict, -1);
  const other = generateSensorKey();
  assert.equal(t.authority.verifyEvidence(signHardwareEvidence(sample(cpu), nonce, other.privateKey, cert), expected).verdict, -1);
  assert.equal(t.authority.verifyEvidence(signHardwareEvidence(sample(gpu), nonce, key.privateKey, cert), expected).verdict, -1);
  const forged = structuredClone(e); forged.certificate.body.notAfter += 1000;
  assert.equal(t.authority.verifyEvidence(forged, expected).verdict, -1);
  assert.throws(() => issuer.issue(t.registry.publicKey, cpu), /not eligible/);
  assert.throws(() => issuer.issue(t.issuer.publicKey, cpu), /not eligible/);
  issuer.revoke(cert.body.serial);
  assert.equal(t.authority.verifyEvidence(e, expected).verdict, -1);
});

for (const who of ["root", "issuer", "sensor"]) {
  test("signed governance revocation of " + who + " blocks evidence", () => {
    const t = trustFixture();
    const issuer = t.authority.openIssuer(t.issuer.privateKey);
    const key = generateSensorKey();
    const cert = issuer.issue(key.publicKey, cpu);
    const nonce = "12".repeat(32);
    const e = signHardwareEvidence(sample(cpu), nonce, key.privateKey, cert);
    const expected = { deviceId: cpu.id, kind: "cpu", nonce };
    assert.equal(t.authority.verifyEvidence(e, expected).verdict, 1);
    t.revoke(who === "root" ? t.rootId : who === "issuer" ? keyIdOf(t.issuer.publicKey) : keyIdOf(key.publicKey));
    assert.notEqual(t.authority.verifyEvidence(e, expected).verdict, 1);
    t.advance(MAX_CERTIFICATE_MS);
    assert.equal(t.authority.canRenew(cert), false);
  });
}

test("missing, unsigned or tampered revocation lists and missing trust anchor fail closed", async () => {
  const { t, service } = serviceFixture();
  const file = path.join(t.dir, "governance", "revocations.json");
  const original = fs.readFileSync(file, "utf8");
  const unsigned = JSON.parse(original); delete unsigned.signature;
  fs.writeFileSync(file, JSON.stringify(unsigned));
  assert.notEqual((await service.read("cpu")).verdict, 1);
  const tampered = JSON.parse(original); tampered.note = "changed";
  fs.writeFileSync(file, JSON.stringify(tampered));
  assert.notEqual((await service.read("cpu")).verdict, 1);
  fs.unlinkSync(file);
  assert.notEqual((await service.read("cpu")).verdict, 1);
  fs.writeFileSync(file, original);
  fs.unlinkSync(path.join(t.dir, "governance", "trust-anchor.json"));
  assert.notEqual((await service.read("cpu")).verdict, 1);
});

test("unsafe, missing and stale readings block and require cooling before release", async () => {
  const { h, service, advanceMono } = serviceFixture();
  assert.equal((await service.read("gpu")).verdict, 1);
  h.state.changes[gpu.id] = { tempC: 70 };
  assert.equal((await service.read("gpu")).verdict, -1);
  h.state.changes[gpu.id] = { tempC: 65 };
  assert.equal((await service.read("gpu")).verdict, 0);
  h.state.changes[gpu.id] = { tempC: 62 };
  assert.equal((await service.read("gpu")).verdict, 1);
  h.state.changes[cpu.id] = { powerW: UNKNOWN };
  assert.equal((await service.read("cpu")).verdict, 0);
  h.state.changes[cpu.id] = { ageMs: 1001 };
  assert.equal((await service.read("cpu")).verdict, -1);
  h.state.changes[cpu.id] = {};
  h.state.hook = async () => { advanceMono(1001); };
  assert.equal((await service.read("cpu")).verdict, -1);
  h.state.hook = undefined;
  h.state.changes[cpu.id] = { model: "different device" };
  assert.equal((await service.read("cpu")).verdict, -1);
  h.state.changes[cpu.id] = {};
  h.state.error = true;
  assert.equal((await service.read("cpu")).verdict, 0);
  h.state.error = false;
  assert.equal((await service.read("cpu")).verdict, 1);
});

test("revocation during sampling and sensor timeouts withhold admission", async () => {
  const { t, h, service } = serviceFixture({ timeoutMs: 20 });
  h.state.hook = async () => { t.revoke(keyIdOf(t.issuer.publicKey)); };
  assert.notEqual((await service.read("cpu")).verdict, 1);
  h.state.hook = () => new Promise(() => {});
  const r = await service.read("cpu");
  assert.equal(r.verdict, 0);
  assert.match(r.devices[0].reason, /timed out/);
  assert.equal((await service.read("cpu")).verdict, 0);
});

test("production accepts no caller trust and rejects isolated test certificates", () => {
  const t = trustFixture();
  assert.throws(() => production.startHardwareEvidenceService({ root: t.dir }), /no overrides/);
  assert.throws(() => production.discoverProductionHardware({}), /no overrides/);
  assert.deepEqual(Object.keys(production).sort(),
    ["certificateStatus", "discoverProductionHardware", "startHardwareEvidenceService", "startLiveHardwareEvidenceService"]);
  const actual = createCertificateAuthority({ root: repository });
  const issuer = t.authority.openIssuer(t.issuer.privateKey);
  const key = generateSensorKey();
  const cert = issuer.issue(key.publicKey, cpu);
  assert.notEqual(actual.verifyCertificate(cert, { deviceId: cpu.id, kind: "cpu" }), 1);
  if (!fs.existsSync(path.join(repository, DELEGATION_FILE))) {
    assert.notEqual(production.certificateStatus().verdict, 1);
  }
  const service = production.startHardwareEvidenceService();
  services.push(service);
  assert.ok(service.devices.some(d => d.kind === "cpu"));
});

test("production service withholds admission without protected issuer custody", async () => {
  const service = production.startHardwareEvidenceService();
  services.push(service);
  assert.notEqual((await service.read("cpu")).verdict, 1);
});

function windowsSnapshot(sensors, now = START) {
  const ss = 392, rs = 460, so = 48, ro = so + ss * sensors.length;
  const count = sensors.reduce((n, s) => n + s.rows.length, 0);
  const b = Buffer.alloc(ro + rs * count);
  b.write("HWiS", 0, "ascii"); b.writeUInt32LE(2, 4);
  b.writeBigInt64LE(BigInt(Math.floor(now / 1000)), 12);
  [so, ss, sensors.length, ro, rs, count].forEach((v, i) => b.writeUInt32LE(v, 20 + i * 4));
  let j = 0;
  sensors.forEach((s, i) => {
    const at = so + i * ss;
    b.writeUInt32LE(s.id ?? i + 1, at);
    b.write(s.name, at + 8, "latin1");
    for (const [type, label, unit, value] of s.rows) {
      const r = ro + rs * j++;
      b.writeUInt32LE(type, r); b.writeUInt32LE(i, r + 4);
      b.write(label, r + 12, "latin1"); b.write(unit, r + 268, "latin1"); b.writeDoubleLE(value, r + 284);
    }
  });
  return b;
}

function windowsDevices(cpuName = "Qualcomm Snapdragon X") {
  return [
    { name: "CPU [#0]: " + cpuName, rows: [
      [6, "Core 0 Clock", "MHz", 3000], [7, "Total CPU Usage", "%", 15]] },
    { name: "CPU [#0]: " + cpuName + ": DTS", rows: [
      [1, "CPU Package", "C", 55], [1, "Core Max", "C", 57], [8, "Core Thermal Throttling", "", 0]] },
    { name: "CPU [#0]: " + cpuName + ": Enhanced", rows: [
      [1, "CPU Package", "C", 54], [5, "CPU Package Power", "W", 30], [5, "PL1 Power Limit (Static)", "W", 95]] },
    { name: "dGPU [#0]: NVIDIA GeForce RTX 4090", rows: [
      [1, "GPU Temperature", "C", 50], [5, "GPU Power", "W", 60],
      [5, "GPU Power Limit (rated)", "W", 200], [5, "GPU Power Limit (max)", "W", 240],
      [6, "GPU Clock", "MHz", 1500], [7, "GPU Core Load", "%", 10], [8, "Performance Limit - Thermal", "", 0]] },
    { name: "iGPU [#1]: Qualcomm Adreno", rows: [
      [1, "GPU Temperature", "C", 45]] },
  ];
}

async function liveFixture(model = "Qualcomm Snapdragon X", arch = "arm64") {
  const t = trustFixture();
  const state = { sensors: windowsDevices(model), now: START, mode: "ok" };
  const adapter = createHwinfoAdapter({
    system: system(model, arch), now: () => state.now,
    snapshot: async () => {
      if (state.mode === "stopped") throw new Error("HWiNFO shared memory is unavailable");
      const b = windowsSnapshot(state.sensors, START);
      if (state.mode === "partial") return b.subarray(0, b.length - 10);
      return b;
    },
  });
  const hardware = await discoverHardwareAsync({ platform: "win32", hwinfo: adapter, system: system(model, arch) });
  const service = createSensorService({ hardware, authority: t.authority,
    issuer: t.authority.openIssuer(t.issuer.privateKey), now: t.now });
  services.push(service);
  return { state, hardware, service, t };
}

for (const [model, arch, vendor] of [
  ["Intel Core i9-9900K", "x64", "intel"],
  ["AMD Ryzen 9 7950X", "x64", "amd"],
  ["Qualcomm Snapdragon X", "arm64", "qualcomm"],
]) {
  test("asynchronous Windows discovery combines HWiNFO groups for " + model, async () => {
    const { hardware, service } = await liveFixture(model, arch);
    assert.deepEqual(hardware.devices.map(d => [d.kind, d.vendor]),
      [["cpu", vendor], ["gpu", "nvidia"], ["gpu", "qualcomm"]]);
    const c = await service.read("cpu");
    assert.equal(c.verdict, 1, JSON.stringify(c));
    assert.deepEqual([c.devices[0].reading.tempC, c.devices[0].reading.powerW,
      c.devices[0].reading.ratedW, c.devices[0].reading.clockMHz], [57, 30, 95, 3000]);
    const g = await hardware.read(hardware.devices[1].id);
    assert.equal(g.ratedW, 200);
    assert.equal((await service.read("gpu")).verdict, 0, "integrated GPU has missing measurements");
  });
}

for (const mode of ["stopped", "stale", "partial", "duplicate device", "duplicate reading", "missing sensor", "removed group"]) {
  test("Windows HWiNFO " + mode + " returns unknown and withholds admission", async () => {
    const { state, hardware, service, t } = await liveFixture();
    assert.equal((await service.read("cpu")).verdict, 1);
    if (mode === "stopped" || mode === "partial") state.mode = mode;
    if (mode === "stale") state.now = START + 1001;
    if (mode === "duplicate device") {
      state.sensors.push({ ...structuredClone(state.sensors[1]), id: 99 });
    }
    if (mode === "duplicate reading") state.sensors[1].rows.push([1, "CPU Package", "C", 40]);
    if (mode === "missing sensor") {
      state.sensors[1].rows = state.sensors[1].rows.filter(r => r[0] !== 1);
      state.sensors[2].rows = state.sensors[2].rows.filter(r => r[0] !== 1);
    }
    if (mode === "removed group") state.sensors.splice(2, 1);
    const result = await service.read("cpu");
    assert.equal(result.verdict, 0, JSON.stringify(result));
    if (mode === "missing sensor") assert.equal((await hardware.read(hardware.devices[0].id)).tempC, UNKNOWN);
    assert.equal(t.authority.status().verdict, 1);
  });
}

test("Windows discovery falls back to unknown inventory when HWiNFO is stopped", async () => {
  const adapter = createHwinfoAdapter({ snapshot: async () => { throw new Error("HWiNFO stopped"); } });
  const h = await discoverHardwareAsync({ platform: "win32", hwinfo: adapter });
  assert.equal(h.devices.length, 1);
  assert.equal(h.devices[0].adapter, "os-inventory");
  assert.equal(h.errors.length, 1);
  assert.equal((await h.read(h.devices[0].id)).tempC, UNKNOWN);
  const dead = windowsSnapshot(windowsDevices());
  dead.write("DEAD", 0, "ascii");
  assert.throws(() => parseHwinfoSnapshot(dead, START), /inactive/);
  const old = windowsSnapshot(windowsDevices());
  old.writeUInt32LE(0x48576953, 0);
  assert.throws(() => parseHwinfoSnapshot(old, START), /unsupported/);
  const overlap = windowsSnapshot(windowsDevices());
  overlap.writeUInt32LE(overlap.readUInt32LE(20), 32);
  assert.throws(() => parseHwinfoSnapshot(overlap, START), /overlapping/);
});

test("supervisor provider forwards certified generic evidence and withholds failed evidence", async () => {
  const { state, service } = await liveFixture();
  let tick = 0;
  const provider = createSupervisorProvider(async () => service, "cpu", {
    cpus: () => { tick++; return [{ times: { user: tick * 10, idle: tick * 90 } }]; },
    wait: async () => {},
  });
  const good = await provider.read();
  assert.equal(good.ok, true);
  assert.equal(good.verdict, 1);
  assert.equal(good.cpu.utilPct, 15);
  assert.ok(Number.isFinite(good.at));
  state.mode = "stopped";
  const bad = await provider.read();
  assert.notEqual(bad.verdict, 1);
  state.mode = "ok";
  state.sensors[1].rows[0][3] = 90;
  assert.equal((await provider.read()).verdict, -1);
  await provider.close();
  assert.equal((await provider.read()).verdict, 0);
});

test("live production discovery accepts no overrides and remains untrusted", async () => {
  await assert.rejects(production.startLiveHardwareEvidenceService({}), /no overrides/);
  const service = await production.startLiveHardwareEvidenceService();
  services.push(service);
  assert.ok(service.devices.some(d => d.kind === "cpu"));
  const result = await service.read("cpu");
  assert.notEqual(result.verdict, 1);
  service.close();
  assert.equal((await service.read("cpu")).verdict, 0);
});

test("default execution supervisor uses generic evidence and withholds production without an issuer", async () => {
  const source = fs.readFileSync(new URL("../../compute-pacing/passive-supervisor.mjs", import.meta.url), "utf8");
  assert.doesNotMatch(source, /hardware-sensor-plugin|hasCertificatePolicy|certificate-policy\.json/);
  assert.match(source, /providers\.set\(kind, createSupervisorProvider\(\(\) => startLiveHardwareEvidenceService\(\), kind\)\)/);
  assert.notEqual(production.certificateStatus().verdict, 1);
  const supervisor = await import("../../compute-pacing/passive-supervisor.mjs");
  try {
    for (const kind of ["cpu", "gpu"]) {
      let called = false;
      await assert.rejects(supervisor.runPassiveSlice(kind, () => { called = true; }), /withheld/);
      await assert.rejects(supervisor.runPassiveSession(kind, () => { called = true; }), /withheld/);
      assert.equal(called, false);
    }
  } finally {
    await supervisor.closePassiveSupervisor();
  }
});

test("HWiNFO ambiguity present at discovery and inventory changes withhold evidence", async () => {
  const sensors = windowsDevices();
  sensors.push({ ...structuredClone(sensors[1]), id: 99 });
  const duplicate = createHwinfoAdapter({
    system: system("Qualcomm Snapdragon X", "arm64"), now: () => START,
    snapshot: async () => windowsSnapshot(sensors, START),
  });
  const devices = await duplicate.discoverAsync();
  const cpu = devices.find(d => d.kind === "cpu");
  await assert.rejects(duplicate.read(cpu), /duplicate or ambiguous/);

  const { state, hardware, service } = await liveFixture();
  state.sensors.splice(4, 1); // Remove an unrelated GPU; the CPU itself is unchanged.
  await assert.rejects(hardware.read(hardware.devices[0].id), /inventory changed/);
  assert.equal((await service.read("cpu")).verdict, 0);
});

test("supervisor provider denies high operating-system load and never starts after closing", async () => {
  const { service } = await liveFixture();
  let tick = 0, starts = 0;
  const cpus = () => { tick++; return [{ times: { user: tick * 80, idle: tick * 20 } }]; };
  const provider = createSupervisorProvider(async () => { starts++; return service; }, "cpu", {
    cpus, wait: async () => {},
  });
  const high = await provider.read();
  assert.equal(high.ok, true);
  assert.equal(high.verdict, -1);
  assert.equal(high.cpu.utilPct, 80);
  await provider.close();

  const closed = createSupervisorProvider(async () => { starts++; return service; }, "cpu", {
    cpus, wait: async () => {},
  });
  await closed.close();
  assert.deepEqual(await closed.read(), { ok: false, verdict: 0 });
  assert.equal(starts, 1);
});

test("passive mutation runner kills every targeted behavioural mutant", async () => {
  const r = await runPassiveMutations({
    root: path.join(root, "src"),
    configName: "generic_hardware_evidence.fungi.mutations.json",
  });
  assert.equal(r.verdict, 1, formatPassiveReport(r));
  assert.equal(r.behavioral.total, catalogue.targets[0].mutants.length);
  assert.equal(r.behavioral.killed, catalogue.targets[0].mutants.length);
  assert.equal(r.behavioral.survived, 0);
  assert.equal(r.behavioral.unresolved, 0);
  assert.equal(r.integrity.sourcesUnchanged, true);
  assert.equal(r.integrity.temporaryDirectoriesRemoved, true);
});
