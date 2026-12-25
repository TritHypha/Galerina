import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { buildAll } from "../wasm/build-wasm.mjs";
import * as fungi from "../host/index.mjs";
import * as legacy from "../../../../../archive-ts-packages/galerina-governance-telemetry/dist/index.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WASM_DIR = path.resolve(HERE, "..", "wasm");
const HOST_DIR = path.resolve(HERE, "..", "host");
const LEGACY_TESTS = path.resolve(HERE, "..", "..", "..", "..", "..", "archive-ts-packages", "galerina-governance-telemetry", "tests");

const LEGACY_TEST_FILES = [
  "build-snapshot.test.mjs",
  "exposition.test.mjs",
  "server.test.mjs",
];

test("governance-telemetry WASM manifest matches compiled .fungi sources byte-for-byte", async () => {
  const manifest = await buildAll({ write: false });
  assert.equal(manifest.schema, "galerina.governance-telemetry.wasm-manifest.v1");
  assert.deepEqual(Object.keys(manifest.modules).sort(), ["governance_telemetry_bounds_policy", "governance_telemetry_contract_policy", "governance_telemetry_policy", "governance_telemetry_token_validators"]);
  for (const name of Object.keys(manifest.modules)) {
    const mod = new WebAssembly.Module(fs.readFileSync(path.join(WASM_DIR, name + ".wasm")));
    assert.equal(WebAssembly.Module.imports(mod).length, 0, name + " must have 0 imports");
  }
});

test("governance-telemetry WASM K3 fail-closed verdicts", () => {
  for (const mod of Object.values(fungi.wasmModules)) {
    assert.equal(mod.isBinaryFlag(0), 1);
    assert.equal(mod.isBinaryFlag(1), 1);
    for (const bad of [-1, 2, 7, 2147483647, -2147483648]) {
      assert.equal(mod.isBinaryFlag(bad), 0);
    }
    assert.equal(mod.conditionVerdictK3(1), 1);
    assert.equal(mod.conditionVerdictK3(0), -1);
    for (const bad of [-1, 2, 9, -2147483648]) {
      assert.equal(mod.conditionVerdictK3(bad), 0);
    }
  }
  const admit = fungi.wasmModules.contractPolicy.governancetelemetryContractAdmissionK3;
  assert.equal(admit(0), 1);
  assert.equal(admit(1), -1);
  assert.equal(admit(5), -1);
  assert.equal(admit(-1), 0);
  assert.equal(admit(-2147483648), 0);
});

function normalize(v, seen = new Map()) {
  if (typeof v === "function") return { __fn: v.name };
  if (v === null || typeof v !== "object") {
    if (typeof v === "number" && Number.isNaN(v)) return { __nan: true };
    if (typeof v === "bigint") return { __bigint: v.toString() };
    if (v === undefined) return { __undefined: true };
    return v;
  }
  if (seen.has(v)) return seen.get(v);
  if (!Array.isArray(v) && typeof v.generatedAt === "string" && /^\d{4}-\d{2}-\d{2}T/.test(v.generatedAt) && Math.abs(Date.parse(v.generatedAt) - Date.now()) < 60000) {
    // generatedAt defaults to the wall clock; when it is the current wall clock, compare validity rather than the instant.
    v = { ...v, generatedAt: "<valid-timestamp>" };
  }
  if (v instanceof Uint8Array) return { __bytes: Array.from(v) };
  const out = Array.isArray(v) ? [] : {};
  seen.set(v, out);
  for (const k of Object.keys(v)) out[k] = normalize(v[k], seen);
  if (!Array.isArray(v)) out.__frozen = Object.isFrozen(v);
  return out;
}

function outcome(fn, args) {
  try {
    return { ok: true, value: normalize(fn(...structuredClone(args))) };
  } catch (e) {
    return { ok: false, name: e && e.name, message: e && e.message };
  }
}

// Deterministic probe corpus: primitives, hostile shapes, and nested records.
const PROBES = [
  undefined, null, true, false, 0, 1, -1, 1.5, "", " ", "public", "secret", "tainted", "clean",
  [], [""], {}, { kind: "null" }, { kind: "object", fields: [] },
  { maxDocumentBytes: 1, maxBufferBytes: 1, maxConcurrentStreams: 1 },
  { entries: [] }, { entries: [], generatedAt: "2026-01-01T00:00:00.000Z" },
];

test("differential parity: governance-telemetry export surface covers every legacy runtime export", () => {
  const missing = Object.keys(legacy).filter((k) => !(k in fungi));
  assert.deepEqual(missing, []);
  for (const k of Object.keys(legacy)) {
    if (typeof legacy[k] !== "function") {
      assert.deepEqual(normalize(fungi[k]), normalize(legacy[k]), "constant " + k);
    }
  }
});

test("differential parity: governance-telemetry exported functions agree with packages-ts dist on probe inputs", () => {
  let compared = 0;
  for (const k of Object.keys(legacy)) {
    if (typeof legacy[k] !== "function") continue;
    assert.equal(typeof fungi[k], "function", k + " exported by host");
    // startExporter binds a listening socket; it is compared by the dedicated differential test below.
    if (k === "startExporter") continue;
    for (const a of PROBES) {
      assert.deepEqual(outcome(fungi[k], [a]), outcome(legacy[k], [a]), k + " " + String(a));
      for (const b of PROBES) {
        assert.deepEqual(outcome(fungi[k], [a, b]), outcome(legacy[k], [a, b]), k + " " + String(a) + "," + String(b));
        compared += 1;
      }
      compared += 1;
    }
  }
  assert.equal(compared > 0, true);
});

async function settle(fn, args) {
  try {
    return { ok: true, value: await fn(...args) };
  } catch (e) {
    return { ok: false, name: e && e.name, message: e && e.message };
  }
}

async function exercise(start, port) {
  const handle = await start(port);
  try {
    const out = { port: handle.port, keys: Object.keys(handle).sort(), closeType: typeof handle.close, responses: [] };
    const base = "http://127.0.0.1:" + port;
    for (const [p, method] of [["/metrics", "GET"], ["/metrics?x=1", "GET"], ["/healthz", "GET"], ["/readyz", "GET"], ["/secret", "GET"], ["/metrics", "POST"], ["/healthz", "DELETE"]]) {
      // connection: close keeps undici from pooling a keep-alive socket to a server that is about to be closed.
      const res = await fetch(base + p, { method, headers: { connection: "close" } });
      out.responses.push({ p, method, status: res.status, type: res.headers.get("content-type"), body: await res.text() });
    }
    return out;
  } finally {
    await handle.close();
  }
}

test("differential parity: governance-telemetry startExporter agrees with packages-ts dist", async () => {
  assert.equal(typeof fungi.startExporter, "function");
  assert.equal(typeof legacy.startExporter, "function");
  for (const bad of [undefined, null]) {
    const a = await settle(fungi.startExporter, [bad]);
    const b = await settle(legacy.startExporter, [bad]);
    assert.deepEqual(a, b, "startExporter " + String(bad));
    assert.equal(a.ok, false);
  }
  const snapshot = () => ({ governanceFlags: { RequiresAudit: true }, auditEvents: { Success: 7 } });
  const cases = [
    { snapshot },
    { snapshot, ready: () => true },
    { snapshot, ready: () => false },
    { snapshot: () => ({}) },
    { snapshot: () => { throw new Error("snapshot failed"); } },
  ];
  for (const opts of cases) {
    const i = cases.indexOf(opts);
    // Distinct ports per implementation so no pooled socket is ever reused across the two servers.
    const a = await exercise((port) => fungi.startExporter({ ...opts, port }), 39400 + i);
    const b = await exercise((port) => legacy.startExporter({ ...opts, port }), 39420 + i);
    assert.equal(a.port, 39400 + i);
    assert.equal(b.port, 39420 + i);
    delete a.port;
    delete b.port;
    assert.deepEqual(a, b);
  }
});

test("host adapter has 0 imports from packages-ts", () => {
  for (const f of fs.readdirSync(HOST_DIR)) {
    const text = fs.readFileSync(path.join(HOST_DIR, f), "utf8");
    for (const line of text.split("\n")) {
      if (/^\s*import\b/.test(line) || /\bfrom\s+["']/.test(line) || /\bimport\s*\(/.test(line)) {
        assert.equal(line.includes("packages-ts"), false, f + ": " + line);
      }
    }
    assert.equal(/packages-ts/.test(text), false, f + " mentions packages-ts");
  }
});

test("differential parity: legacy governance-telemetry test suite passes unchanged against the fungi host", () => {
  const loader = pathToFileURL(path.join(HERE, "redirect-loader.mjs")).href;
  const files = LEGACY_TEST_FILES.map((f) => path.join(LEGACY_TESTS, f));
  for (const f of files) assert.equal(fs.existsSync(f), true, f);
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const run = spawnSync(process.execPath, ["--loader", loader, "--test", "--test-reporter=tap", ...files], {
    encoding: "utf8",
    env: { ...env, FUNGI_PARITY_PKG: "governance-telemetry", FUNGI_PARITY_HOST: path.join(HOST_DIR, "index.mjs"), NODE_OPTIONS: "" },
  });
  const out = (run.stdout ?? "") + (run.stderr ?? "");
  const fail = /^# fail (\d+)$/m.exec(out);
  const pass = /^# pass (\d+)$/m.exec(out);
  assert.notEqual(fail, null, out.slice(-3000));
  assert.equal(Number(fail[1]), 0, out.slice(-4000));
  assert.equal(run.status, 0, out.slice(-4000));
  assert.equal(Number(pass[1]) > 0, true, out.slice(-3000));
});
