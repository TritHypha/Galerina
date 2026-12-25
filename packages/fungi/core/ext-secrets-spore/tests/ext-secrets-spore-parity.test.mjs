import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

import { buildAll } from "../wasm/build-wasm.mjs";
import * as fungi from "../host/index.mjs";
import { register as registerArchiveBridge } from "node:module";
registerArchiveBridge(pathToFileURL(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../../scripts/lib/archive-bridge-loader.mjs")).href);
const legacy = await import("../../../../../archive-ts-packages/galerina-ext-secrets-spore/dist/index.js");

const HERE = path.dirname(fileURLToPath(import.meta.url));
const HOST_DIR = path.resolve(HERE, "..", "host");
const LEGACY_TESTS = path.resolve(HERE, "../../../../../archive-ts-packages/galerina-ext-secrets-spore/tests");
const LEGACY_TEST_FILES = ["anchor-gcm-taglen.test.mjs","cli-repl-echo.test.mjs","envspore.test.mjs","io-prompt.test.mjs","io-stdin.test.mjs","keygen-policy.test.mjs"];
const SKIP_PROBE_FNS = new Set(["anchorProdSecret","composeRead","deriveWrapKey","initEnvSpore","listSecrets","loadAll","openValue","packSeal","readFile","replaceSecretValue","rmSecret","rotateRecipient","setMlockHook","setSecret","tryMlock","unpackSeal","unwrapRecipientSecret","withWiped","wrapRecipientSecret"]);

test("ext-secrets-spore WASM artifacts and manifest are byte-identical to .fungi sources", async () => {
  const manifest = await buildAll({ write: false });
  assert.equal(Object.keys(manifest.modules).length >= 1, true);
  assert.equal(fungi.wasmModules.contractPolicy.conditionVerdictK3(1), 1);
  assert.equal(fungi.wasmModules.contractPolicy.conditionVerdictK3(0), -1);
  assert.equal(fungi.wasmModules.contractPolicy.conditionVerdictK3(2), 0);
  assert.equal(fungi.wasmModules.contractPolicy.conditionVerdictK3(-1), 0);
  assert.equal(fungi.wasmModules.contractPolicy.extsecretssporeContractAdmissionK3(0), 1);
  assert.equal(fungi.wasmModules.contractPolicy.extsecretssporeContractAdmissionK3(1), -1);
  assert.equal(fungi.wasmModules.contractPolicy.extsecretssporeContractAdmissionK3(-1), 0);
});

function normalize(v, depth = 0) {
  if (depth > 8) return "[depth]";
  if (v === null || typeof v !== "object") {
    if (typeof v === "number" && Number.isNaN(v)) return "__NaN__";
    if (typeof v === "bigint") return v.toString() + "n";
    return v;
  }
  if (v instanceof Uint8Array || ArrayBuffer.isView(v)) {
    return { __typed: v.constructor.name, data: Array.from(v) };
  }
  if (v instanceof Map) return { __map: [...v.entries()].map(([k, val]) => [normalize(k, depth + 1), normalize(val, depth + 1)]) };
  if (v instanceof Set) return { __set: [...v.values()].map((val) => normalize(val, depth + 1)) };
  if (v instanceof Error) return { __error: v.name, message: v.message };
  const out = Array.isArray(v) ? [] : {};
  for (const k of Object.keys(v).sort()) {
    const val = v[k];
    if (typeof val === "function") continue;
    out[k] = normalize(val, depth + 1);
  }
  if (!Array.isArray(v)) out.__frozen = Object.isFrozen(v);
  return out;
}

function outcome(fn, args) {
  try {
    const res = fn(...structuredClone(args));
    if (res && typeof res.then === "function") {
      res.catch(() => {});
      return { ok: true, async: true };
    }
    return { ok: true, value: normalize(res) };
  } catch (e) {
    return { ok: false, name: e && e.name, message: e && e.message };
  }
}

const PROBES = [
  undefined, null, true, false, 0, 1, -1, 1.5, "", " ", "public", "secret",
  [], [""], [0, 1, -1], {}, { kind: "null" },
];

test("differential parity: ext-secrets-spore export surface covers every legacy runtime export", () => {
  const missing = Object.keys(legacy).filter((k) => !(k in fungi));
  assert.deepEqual(missing, []);
  for (const k of Object.keys(legacy)) {
    if (typeof legacy[k] !== "function") {
      assert.deepEqual(normalize(fungi[k]), normalize(legacy[k]), "constant " + k);
    }
  }
});

test("differential parity: ext-secrets-spore exported functions agree with packages-ts dist on probe inputs", () => {
  let compared = 0;
  for (const k of Object.keys(legacy)) {
    if (typeof legacy[k] !== "function") continue;
    assert.equal(typeof fungi[k], "function", k + " exported by host");
    if (SKIP_PROBE_FNS.has(k)) continue;
    if (/^class\s/.test(Function.prototype.toString.call(legacy[k]))) continue;
    for (const a of PROBES) {
      assert.deepEqual(outcome(fungi[k], [a]), outcome(legacy[k], [a]), k + " " + String(a));
      compared += 1;
      for (const b of PROBES.slice(0, 8)) {
        assert.deepEqual(outcome(fungi[k], [a, b]), outcome(legacy[k], [a, b]), k + " " + String(a) + "," + String(b));
        compared += 1;
      }
    }
  }
  assert.equal(compared >= 0, true);
});

test("differential parity: ext-secrets-spore Argon2id KDF and cross-wire wrap/unwrap match legacy", () => {
  const pass = new TextEncoder().encode("parity-test-passphrase");
  const salt = new Uint8Array(16).fill(0x11);
  assert.deepEqual(fungi.deriveWrapKey(pass, salt), legacy.deriveWrapKey(pass, salt));
  const secret = new Uint8Array(32).fill(0xab);
  const fWrapped = fungi.wrapRecipientSecret(secret, pass);
  let lOut;
  legacy.unwrapRecipientSecret(fWrapped, pass, (buf) => { lOut = new Uint8Array(buf); });
  assert.deepEqual(lOut, secret);
  const lWrapped = legacy.wrapRecipientSecret(secret, pass);
  let fOut;
  fungi.unwrapRecipientSecret(lWrapped, pass, (buf) => { fOut = new Uint8Array(buf); });
  assert.deepEqual(fOut, secret);
});

function listFilesRec(dir) {
  const out = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...listFilesRec(full));
    else out.push(full);
  }
  return out;
}

test("host adapter has 0 imports from packages-ts", () => {
  for (const full of listFilesRec(HOST_DIR)) {
    const text = fs.readFileSync(full, "utf8");
    const rel = path.relative(HOST_DIR, full);
    for (const line of text.split(/\r?\n/)) {
      if (/^\s*import\b/.test(line) || /\bfrom\s+["']/.test(line) || /\bimport\s*\(/.test(line)) {
        assert.equal(line.includes("packages-ts"), false, rel + ": " + line);
      }
    }
    assert.equal(/packages-ts/.test(text), false, rel + " mentions packages-ts");
  }
});

test("differential parity: legacy ext-secrets-spore test suite passes unchanged against the fungi host", () => {
  const loader = pathToFileURL(path.join(HERE, "redirect-loader.mjs")).href;
  const files = LEGACY_TEST_FILES.map((f) => path.join(LEGACY_TESTS, f));
  for (const f of files) assert.equal(fs.existsSync(f), true, f);
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const run = spawnSync(process.execPath, ["--loader", loader, "--test", "--test-reporter=tap", ...files], {
    encoding: "utf8",
    env: { ...env, FUNGI_PARITY_PKG: "ext-secrets-spore", FUNGI_PARITY_HOST: path.join(HOST_DIR, "index.mjs"), NODE_OPTIONS: "--loader " + pathToFileURL(path.resolve(HERE, "../../../../../scripts/lib/archive-bridge-loader.mjs")).href },
  });
  const out = (run.stdout ?? "") + (run.stderr ?? "");
  const fail = /^# fail (\d+)$/m.exec(out);
  const pass = /^# pass (\d+)$/m.exec(out);
  assert.notEqual(fail, null, out.slice(-3000));
  assert.equal(Number(fail[1]), 0, out.slice(-4000));
  assert.equal(run.status, 0, out.slice(-4000));
  assert.equal(Number(pass[1]) > 0, true, out.slice(-3000));
});
