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
  assert.deepEqual(Object.keys(manifest.modules).sort(), ["auth_bearer_policy", "auth_k3_policy", "auth_token_validators"]);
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
    if (typeof mod.conditionVerdictK3 === "function") {
      assert.equal(mod.conditionVerdictK3(1), 1);
      assert.equal(mod.conditionVerdictK3(0), -1);
      for (const bad of [-1, 2, 9, -2147483648]) {
        assert.equal(mod.conditionVerdictK3(bad), 0);
      }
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

test("auth_token_validators direct K3 byte-slice validators and classifiers", () => {
  const tv = fungi.wasmModules.tokenValidators;
  const enc = new TextEncoder();
  const mem = new Uint8Array(tv.memory.buffer);
  const call1 = (fn, str, ...rest) => {
    const bytes = enc.encode(str);
    mem.set(bytes, 0);
    const out = tv[fn](0, bytes.length, ...rest);
    mem.fill(0, 0, bytes.length);
    return out;
  };
  const call2 = (fn, a, b) => {
    const ba = enc.encode(a);
    const bb = enc.encode(b);
    mem.set(ba, 0);
    mem.set(bb, ba.length);
    const out = tv[fn](0, ba.length, ba.length, bb.length);
    mem.fill(0, 0, ba.length + bb.length);
    return out;
  };

  assert.equal(call2("bytesEqualK3", "read:docs", "read:docs"), 1);
  assert.equal(call2("bytesEqualK3", "read:docs", "read:docS"), -1);
  assert.equal(tv.bytesEqualK3(0, -1, 0, 1), 0);

  assert.equal(call2("asciiCaseInsensitiveEqualK3", "Authorization", "authorization"), 1);
  assert.equal(call2("asciiCaseInsensitiveEqualK3", "AA:BB:cc", "aa:bb:CC"), 1);
  assert.equal(call2("asciiCaseInsensitiveEqualK3", "AA:BB", "aa:bc"), -1);
  assert.equal(tv.asciiCaseInsensitiveEqualK3(0, -1, 0, 1), 0);

  assert.equal(call1("isNonBlankTrimmedK3", "  \t\n "), -1);
  assert.equal(call1("isNonBlankTrimmedK3", "\u00A0\uFEFF"), -1);
  assert.equal(call1("isNonBlankTrimmedK3", "  tok "), 1);
  assert.equal(tv.isNonBlankTrimmedK3(0, -1), 0);

  assert.equal(call1("isStrictBase64UrlK3", "eyJhbGciOiJIUzI1NiJ9"), 1);
  assert.equal(call1("isStrictBase64UrlK3", "abc+def="), -1);
  assert.equal(tv.isStrictBase64UrlK3(0, -1), 0);

  assert.equal(call1("bearerSchemeTokenOffset", "Bearer abc.def.ghi"), 7);
  assert.equal(call1("bearerSchemeTokenOffset", "bEaReR\t  tok"), 9);
  assert.equal(call1("bearerSchemeTokenOffset", "Basic abc"), -1);
  assert.equal(call1("bearerSchemeTokenOffset", "Bearer   "), -1);

  assert.equal(call1("validateCompactJwsK3", "a.b.c"), 1);
  assert.equal(call1("validateCompactJwsK3", "a.b"), -1);
  assert.equal(call1("validateCompactJwsK3", "a.b.c.d"), -1);
  assert.equal(call1("compactJwsDotPos", "hdr.pay.sig", 1), 3);
  assert.equal(call1("compactJwsDotPos", "hdr.pay.sig", 2), 7);
  assert.equal(call1("compactJwsDotPos", "hdr.pay", 1), -1);

  assert.equal(call1("hasPemAsymmetricMarkerK3", "-----BEGIN PUBLIC KEY-----\nMIIB"), 1);
  assert.equal(call1("hasPemAsymmetricMarkerK3", "-----BEGIN RSA PUBLIC KEY-----\nMIIB"), 1);
  assert.equal(call1("hasPemAsymmetricMarkerK3", "-----BEGIN CERTIFICATE-----\nMIIB"), 1);
  assert.equal(call1("hasPemAsymmetricMarkerK3", "just-a-symmetric-secret-key-0123456789"), -1);

  assert.equal(call1("classifyJwtAlgCode", "HS256"), 1);
  assert.equal(call1("classifyJwtAlgCode", "HS384"), 2);
  assert.equal(call1("classifyJwtAlgCode", "HS512"), 3);
  assert.equal(call1("classifyJwtAlgCode", "RS256"), 11);
  assert.equal(call1("classifyJwtAlgCode", "RS384"), 12);
  assert.equal(call1("classifyJwtAlgCode", "RS512"), 13);
  assert.equal(call1("classifyJwtAlgCode", "EdDSA"), 21);
  assert.equal(call1("classifyJwtAlgCode", "none"), -2);
  assert.equal(call1("classifyJwtAlgCode", "ES256"), -1);

  assert.equal(call1("classifyAsymmetricKeyTypeCode", "rsa"), 1);
  assert.equal(call1("classifyAsymmetricKeyTypeCode", "rsa-pss"), 2);
  assert.equal(call1("classifyAsymmetricKeyTypeCode", "ed25519"), 3);
  assert.equal(call1("classifyAsymmetricKeyTypeCode", "ed448"), 4);
  assert.equal(call1("classifyAsymmetricKeyTypeCode", "ec"), -1);

  assert.equal(call1("classifyJwkKtyOctK3", "oct"), 1);
  assert.equal(call1("classifyJwkKtyOctK3", "RSA"), -1);
  assert.equal(call1("classifyCertChainOutcomeCode", "valid"), 1);
  assert.equal(call1("classifyCertChainOutcomeCode", "invalid"), -1);
  assert.equal(call1("classifyCertChainOutcomeCode", "incomplete"), 0);
  assert.equal(call1("classifyRevocationOutcomeCode", "good"), 1);
  assert.equal(call1("classifyRevocationOutcomeCode", "revoked"), -1);
  assert.equal(call1("classifyRevocationOutcomeCode", "unknown"), 0);
});

test("auth_bearer_policy direct K3 policy and Int64 temporal window verdicts", () => {
  const bp = fungi.wasmModules.bearerPolicy;
  assert.equal(bp.bearerConfigGuardK3(1, 1), 1);
  assert.equal(bp.bearerConfigGuardK3(1, 0), -1);
  assert.equal(bp.bearerConfigGuardK3(0, 1), -1);
  assert.equal(bp.bearerConfigGuardK3(2, 1), 0);

  assert.equal(bp.bearerAlgFamilyCode(1), 1);
  assert.equal(bp.bearerAlgFamilyCode(11), 2);
  assert.equal(bp.bearerAlgFamilyCode(21), 3);
  assert.equal(bp.bearerAlgFamilyCode(-1), -1);

  assert.equal(bp.bearerAlgAllowedK3(1, 1), 1);
  assert.equal(bp.bearerAlgAllowedK3(-2, 1), -1);
  assert.equal(bp.bearerAlgAllowedK3(1, 0), -1);
  assert.equal(bp.bearerAlgAllowedK3(-1, 1), -1);
  assert.equal(bp.bearerAlgAllowedK3(1, 9), 0);

  assert.equal(bp.bearerKeyTypeMatchK3(1, 0, 0, 0), 1);
  assert.equal(bp.bearerKeyTypeMatchK3(1, 1, 0, 0), -1);
  assert.equal(bp.bearerKeyTypeMatchK3(1, 0, 1, 0), -1);
  assert.equal(bp.bearerKeyTypeMatchK3(2, 0, 0, 1), 1);
  assert.equal(bp.bearerKeyTypeMatchK3(2, 0, 0, 3), -1);
  assert.equal(bp.bearerKeyTypeMatchK3(3, 0, 0, 3), 1);
  assert.equal(bp.bearerKeyTypeMatchK3(3, 0, 0, 1), -1);

  assert.equal(bp.bearerClockGuardK3(1, 1, 1, 1), 1);
  assert.equal(bp.bearerClockGuardK3(1, 0, 1, 1), -1);
  assert.equal(bp.bearerClockGuardK3(2, 1, 1, 1), 0);

  assert.equal(bp.bearerExpVerdictK3(1, 1, 1, 1, 1000n, 1100n, 0n, 0), 1);
  assert.equal(bp.bearerExpVerdictK3(1, 1, 1, 1, 1200n, 1100n, 0n, 0), -1);
  assert.equal(bp.bearerExpVerdictK3(1, 1, 1, 1, 1150n, 1100n, 60n, 0), 1);
  assert.equal(bp.bearerExpVerdictK3(0, 1, 0, 0, 0n, 0n, 0n, 0), -1);
  assert.equal(bp.bearerExpVerdictK3(0, 0, 0, 0, 0n, 0n, 0n, 0), 1);

  assert.equal(bp.bearerNbfVerdictK3(1, 1, 1, 1000n, 900n, 0n, 0), 1);
  assert.equal(bp.bearerNbfVerdictK3(1, 1, 1, 1000n, 1100n, 0n, 0), -1);
  assert.equal(bp.bearerNbfVerdictK3(1, 1, 1, 1000n, 1050n, 60n, 0), 1);

  assert.equal(bp.certValidityWindowState(1, 1, 1, 1000n, 500n, 1500n, 0), 1);
  assert.equal(bp.certValidityWindowState(1, 1, 1, 2000n, 500n, 1500n, 0), -1);
  assert.equal(bp.certValidityWindowState(0, 0, 0, 0n, 0n, 0n, 0), 0);

  assert.equal(bp.certRevocationFreshnessState(0, 1, 1, 1, 1, 1000n, 900n, 300n, 0), 1);
  assert.equal(bp.certRevocationFreshnessState(0, 1, 1, 1, 1, 1500n, 900n, 300n, 0), 0);
  assert.equal(bp.certRevocationFreshnessState(0, -1, 1, 1, 1, 1000n, 900n, 300n, 0), -1);
  assert.equal(bp.certRevocationFreshnessState(1, 1, 1, 1, 1, 1000n, 900n, 300n, 0), 0);
});

test("auth WASM scratch memory is scrubbed to zero after host calls", () => {
  const mem = new Uint8Array(fungi.wasmModules.tokenValidators.memory.buffer);
  fungi.headerPresenceVerdict({ Authorization: "Bearer secret-token-value" }, { allowHeaderPresenceFallback: true });
  fungi.scopeVerdict(["admin:write", "docs:read"], ["docs:read", "admin:write"]);
  fungi.channelIdentityVerdict({
    pinnedDigests: ["AA:BB:CC:DD"],
    presentedDigest: "aa:bb:cc:dd",
    chainOutcome: "valid",
    notBefore: 100,
    notAfter: 500,
    now: 250,
    revocation: "good",
    revocationProducedAt: 200,
    revocationFreshnessMs: 1000,
  });
  let nonZero = 0;
  for (let i = 0; i < 4096; i += 1) {
    if (mem[i] !== 0) nonZero += 1;
  }
  assert.equal(nonZero, 0, "first 4096 bytes of linear scratch memory must be zeroed");
});
