import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { spawnSync } from "node:child_process";
import { register } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { buildAll } from "../wasm/build-wasm.mjs";
import * as fungi from "../host/index.mjs";
import { register as registerArchiveBridge } from "node:module";
registerArchiveBridge(pathToFileURL(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../../scripts/lib/archive-bridge-loader.mjs")).href);
const legacy = await import("../../../../../archive-ts-packages/galerina-auth/dist/index.js");

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WASM_DIR = path.resolve(HERE, "..", "wasm");
const HOST_DIR = path.resolve(HERE, "..", "host");
const LEGACY_TESTS = path.resolve(HERE, "..", "..", "..", "..", "..", "archive-ts-packages", "galerina-auth", "tests");

const LEGACY_TEST_FILES = [
  "authorization.test.mjs",
  "bearer.test.mjs",
  "channel.test.mjs",
  "compose.test.mjs",
  "credential.test.mjs",
  "k3u2-auth-unknown.test.mjs",
  "kernel-integration.test.mjs",
];

test("auth WASM manifest matches compiled .fungi sources byte-for-byte", async () => {
  const manifest = await buildAll({ write: false });
  assert.equal(manifest.schema, "galerina.auth.wasm-manifest.v1");
  assert.deepEqual(Object.keys(manifest.modules).sort(), ["auth_k3_policy"]);
  for (const name of Object.keys(manifest.modules)) {
    const mod = new WebAssembly.Module(fs.readFileSync(path.join(WASM_DIR, name + ".wasm")));
    assert.equal(WebAssembly.Module.imports(mod).length, 0, name + " must have 0 imports");
  }
});

test("auth WASM K3 fail-closed verdicts", () => {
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
});

test("auth K3 algebra codes and cert-gate sub-verdict codes", () => {
  const k = fungi.wasmModules.k3Policy;
  assert.equal(k.isK3Code(-1), 1);
  assert.equal(k.isK3Code(2), 1);
  assert.equal(k.isK3Code(3), 0);
  assert.equal(k.k3AndCode(1, 1), 1);
  assert.equal(k.k3AndCode(1, 0), 0);
  assert.equal(k.k3AndCode(-1, 2), 2);
  assert.equal(k.k3AndCode(1, 2), 2);
  assert.equal(k.k3AndCode(7, 1), 3);
  assert.equal(k.k3OrCode(-1, 0), 0);
  assert.equal(k.k3OrCode(-1, 1), 1);
  assert.equal(k.k3OrCode(1, 2), 2);
  assert.equal(k.k3EmptyFoldCode(0), 2);
  assert.equal(k.k3EmptyFoldCode(3), 1);
  assert.equal(k.scopeVerdictCode(0, 0), 2);
  assert.equal(k.scopeVerdictCode(2, 1), -1);
  assert.equal(k.scopeVerdictCode(2, 0), 1);
  assert.equal(k.headerPresenceCode(0, 1), 2);
  assert.equal(k.headerPresenceCode(1, 1), 1);
  assert.equal(k.headerPresenceCode(1, 0), 2);
  assert.equal(k.k3AuthorizedCode(1), 1);
  assert.equal(k.k3AuthorizedCode(2), 0);
  assert.equal(k.k3AuthorizedCode(0), 0);
  assert.equal(k.k3BoundaryDiagnosticCode(2), 1);
  assert.equal(k.k3BoundaryDiagnosticCode(-1), 0);
  assert.equal(k.certPinMatchCode(0, 1, 0), 2);
  assert.equal(k.certPinMatchCode(1, 1, 1), 1);
  assert.equal(k.certPinMatchCode(1, 1, 0), -1);
  assert.equal(k.certChainCode(1), 1);
  assert.equal(k.certChainCode(-1), -1);
  assert.equal(k.certChainCode(0), 2);
  assert.equal(k.certNotExpiredCode(0), 2);
  assert.equal(k.certNotExpiredCode(-1), -1);
  assert.equal(k.certRevocationCode(0), 2);
  assert.equal(k.certRevocationCode(1), 1);
  assert.equal(k.certRevocationCode(-1), -1);
});

test("auth UNKNOWN sentinel is frozen, typed, non-numeric, and never authorizes", () => {
  assert.equal(Object.isFrozen(fungi.Verdict.UNKNOWN), true);
  assert.equal(Object.isFrozen(legacy.Verdict.UNKNOWN), true);
  assert.equal(fungi.Verdict.UNKNOWN.kind, legacy.Verdict.UNKNOWN.kind);
  assert.equal(String(fungi.Verdict.UNKNOWN), String(legacy.Verdict.UNKNOWN));
  assert.equal(fungi.Verdict.INDETERMINATE, fungi.Verdict.UNKNOWN);
  assert.notEqual(fungi.Verdict.UNKNOWN, 0);
  assert.equal(fungi.authorize(fungi.Verdict.UNKNOWN), false);
  assert.equal(fungi.authorize(fungi.Verdict.ALLOW), true);
  assert.equal(fungi.scopeVerdict([], ["x"]), fungi.Verdict.UNKNOWN);
  assert.equal(legacy.scopeVerdict([], ["x"]), legacy.Verdict.UNKNOWN);
});

function isUnknownSentinel(v) {
  return v !== null && typeof v === "object" && v.kind === "K3_UNKNOWN";
}

// Structural/semantic comparison: typed UNKNOWN sentinels compare by kind (each
// implementation owns its canonical sentinel object), functions compare by name,
// everything else compares with deepStrictEqual semantics.
function normalize(v, seen = new Map()) {
  if (isUnknownSentinel(v)) return { __k3: "K3_UNKNOWN", frozen: Object.isFrozen(v) };
  if (typeof v === "function") return { __fn: v.name };
  if (v === null || typeof v !== "object") return typeof v === "number" && Number.isNaN(v) ? { __nan: true } : v;
  if (seen.has(v)) return seen.get(v);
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

function differential(name, argSets) {
  test("differential parity: auth " + name, () => {
    assert.equal(typeof fungi[name], "function", name + " exported by host");
    assert.equal(typeof legacy[name], "function", name + " exported by legacy");
    for (const args of argSets) {
      assert.deepEqual(outcome(fungi[name], args), outcome(legacy[name], args), name + " " + JSON.stringify(args, (_, x) => typeof x === "bigint" ? String(x) : x));
    }
  });
}

export { differential, normalize, outcome };

test("differential parity: auth export surface covers every legacy runtime export", () => {
  const missing = Object.keys(legacy).filter((k) => !(k in fungi));
  assert.deepEqual(missing, []);
  for (const k of Object.keys(legacy)) {
    if (typeof legacy[k] !== "function") {
      assert.deepEqual(normalize(fungi[k]), normalize(legacy[k]), "constant " + k);
    }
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
  }
});

test("differential parity: legacy auth test suite passes unchanged against the fungi host", () => {
  const loader = pathToFileURL(path.join(HERE, "redirect-loader.mjs")).href;
  const files = LEGACY_TEST_FILES.map((f) => path.join(LEGACY_TESTS, f));
  for (const f of files) assert.equal(fs.existsSync(f), true, f);
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const run = spawnSync(process.execPath, ["--loader", loader, "--test", "--test-reporter=tap", ...files], {
    encoding: "utf8",
    env: { ...env, FUNGI_PARITY_PKG: "auth", FUNGI_PARITY_HOST: path.join(HOST_DIR, "index.mjs"), NODE_OPTIONS: "" },
  });
  const out = (run.stdout ?? "") + (run.stderr ?? "");
  const fail = /^# fail (\d+)$/m.exec(out);
  const pass = /^# pass (\d+)$/m.exec(out);
  assert.notEqual(fail, null, out.slice(-3000));
  assert.equal(Number(fail[1]), 0, out.slice(-4000));
  assert.equal(run.status, 0, out.slice(-4000));
  assert.equal(Number(pass[1]) > 0, true, out.slice(-3000));
});
