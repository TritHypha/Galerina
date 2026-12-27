// Slice 86: Zero-trust content-addressed incremental compilation and selective
// test rerun verifier (Blood Recommendation #4 under Kleene K3).
// Pinned zero-import WASM policy; 0 JS regexes; 0 Set/Map; no cached authorization.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isProxy } from "node:util/types";

export const INCREMENTAL_COMPILE_WASM_PIN = Object.freeze({
  bytes: 887,
  sha256: "32ac62846852452d6a9f79b7214c3f805a37c4a4079bcb1342ef4afebfb10f4c",
  imports: 0,
});

const PINS = Object.freeze({
  "src/incremental_compile.fungi": "2914bb720aa9e60d09b0a6a66c238e281bed3228758a04db26656f2ac631eb32",
  "wasm/incremental_compile.wat": "3e59eaa941abf28330d8cba88d422e5f1e4f9b263946982e6835b294f349a5e1",
  "wasm/incremental_compile.wasm": INCREMENTAL_COMPILE_WASM_PIN.sha256,
});

export const INCREMENTAL_CACHE_SCHEMA = "galerina.incremental-compile.v1";

export const INCREMENTAL_TARGET_CODE = Object.freeze({
  UNKNOWN: 0,
  WASM_STANDALONE: 1,
  CRANELIFT_AOT: 2,
  GIR: 3,
  SLIDE: 4,
  LYTH_WEAVER: 5,
  INTERPRETER: 6,
  CHECK_ONLY: 7,
});

const TARGET_BY_NAME = Object.create(null);
TARGET_BY_NAME["wasm-standalone"] = INCREMENTAL_TARGET_CODE.WASM_STANDALONE;
TARGET_BY_NAME["cranelift-aot"] = INCREMENTAL_TARGET_CODE.CRANELIFT_AOT;
TARGET_BY_NAME.gir = INCREMENTAL_TARGET_CODE.GIR;
TARGET_BY_NAME.slide = INCREMENTAL_TARGET_CODE.SLIDE;
TARGET_BY_NAME["lyth-weaver"] = INCREMENTAL_TARGET_CODE.LYTH_WEAVER;
TARGET_BY_NAME.interpreter = INCREMENTAL_TARGET_CODE.INTERPRETER;
TARGET_BY_NAME["check-only"] = INCREMENTAL_TARGET_CODE.CHECK_ONLY;
export const INCREMENTAL_TARGET_BY_NAME = Object.freeze(TARGET_BY_NAME);

export const INCREMENTAL_DEFAULT_LIMITS = Object.freeze({
  maxEntries: 64,
  maxEntryBytes: 4 * 1024 * 1024,
  maxTotalBytes: 32 * 1024 * 1024,
});

const FORBIDDEN_AUTH_KEY_MAP = Object.create(null);
FORBIDDEN_AUTH_KEY_MAP.authorized = "auth";
FORBIDDEN_AUTH_KEY_MAP.authorization = "auth";
FORBIDDEN_AUTH_KEY_MAP.authDecision = "auth";
FORBIDDEN_AUTH_KEY_MAP.cachedAuth = "auth";
FORBIDDEN_AUTH_KEY_MAP.cachedAuthorization = "auth";
FORBIDDEN_AUTH_KEY_MAP.allowToken = "auth";
FORBIDDEN_AUTH_KEY_MAP.verdictToken = "auth";
FORBIDDEN_AUTH_KEY_MAP.verifiedUnit = "verifiedUnit";
FORBIDDEN_AUTH_KEY_MAP.verified_unit = "verifiedUnit";
FORBIDDEN_AUTH_KEY_MAP.hmac = "verifiedUnit";
FORBIDDEN_AUTH_KEY_MAP.tokenHmac = "verifiedUnit";
FORBIDDEN_AUTH_KEY_MAP.capabilityGrants = "grant";
FORBIDDEN_AUTH_KEY_MAP.grants = "grant";
FORBIDDEN_AUTH_KEY_MAP.permissionToken = "grant";
FORBIDDEN_AUTH_KEY_MAP.permissions = "grant";

const ALLOWED_ENTRY_KEY_MAP = Object.create(null);
ALLOWED_ENTRY_KEY_MAP.schema = true;
ALLOWED_ENTRY_KEY_MAP.cacheKey = true;
ALLOWED_ENTRY_KEY_MAP.target = true;
ALLOWED_ENTRY_KEY_MAP.sourceHash = true;
ALLOWED_ENTRY_KEY_MAP.girHash = true;
ALLOWED_ENTRY_KEY_MAP.wasmHash = true;
ALLOWED_ENTRY_KEY_MAP.wasmImports = true;
ALLOWED_ENTRY_KEY_MAP.artifactDigest = true;
ALLOWED_ENTRY_KEY_MAP.gir = true;
ALLOWED_ENTRY_KEY_MAP.wasm = true;

const REQUIRED_EXPORTS = Object.freeze([
  "incExitK3",
  "incAndK3",
  "incTargetKindK3",
  "incKeyCanonicalK3",
  "incNoCachedAuthK3",
  "incArtifactIntegrityK3",
  "incSecurityRecheckK3",
  "incStoreBoundK3",
  "incReuseGateK3",
  "incSelectiveTestK3",
  "incOutputBindingK3",
]);

function sha256Hex(bytesOrString) {
  return crypto.createHash("sha256").update(bytesOrString).digest("hex");
}

function isLowerHex64(value) {
  if (typeof value !== "string" || value.length !== 64) {
    return false;
  }
  for (let i = 0; i < 64; i++) {
    const c = value.charCodeAt(i);
    const isDigit = c >= 48 && c <= 57;
    const isLowerHex = c >= 97 && c <= 102;
    if (!isDigit && !isLowerHex) {
      return false;
    }
  }
  return true;
}

function normalizeSha256Hex(value) {
  if (typeof value !== "string") {
    return null;
  }
  const stripped = value.startsWith("sha256:") ? value.slice(7) : value;
  return isLowerHex64(stripped) ? stripped : null;
}

function timingSafeEqualHex(a, b) {
  const ha = normalizeSha256Hex(a);
  const hb = normalizeSha256Hex(b);
  if (ha === null || hb === null) {
    return false;
  }
  const ba = Buffer.from(ha, "hex");
  const bb = Buffer.from(hb, "hex");
  if (ba.length !== 32 || bb.length !== 32) {
    return false;
  }
  return crypto.timingSafeEqual(ba, bb);
}

function frameField(tag, text) {
  const s = String(text);
  const byteLen = Buffer.byteLength(s, "utf8");
  return tag + ":" + String(byteLen) + ":" + s + "\n";
}

function canonicalStringify(value, depth = 0) {
  if (depth > 48) {
    throw new Error("canonical depth exceeded");
  }
  if (value === null || value === undefined) {
    return "null";
  }
  if (isProxy(value)) {
    throw new Error("proxy rejected");
  }
  const t = typeof value;
  if (t === "boolean") {
    return value ? "true" : "false";
  }
  if (t === "bigint") {
    return JSON.stringify("bigint:" + value.toString());
  }
  if (t === "number") {
    if (!Number.isFinite(value)) {
      throw new Error("non-finite number rejected");
    }
    return String(value);
  }
  if (t === "string") {
    return JSON.stringify(value);
  }
  if (value instanceof Uint8Array || Buffer.isBuffer(value)) {
    return JSON.stringify("bytes:" + Buffer.from(value).toString("base64"));
  }
  if (Array.isArray(value)) {
    const parts = [];
    for (let i = 0; i < value.length; i++) {
      parts.push(canonicalStringify(value[i], depth + 1));
    }
    return "[" + parts.join(",") + "]";
  }
  if (t === "object") {
    if (typeof value.toJSON === "function") {
      return canonicalStringify(value.toJSON(), depth + 1);
    }
    const keys = Object.keys(value).sort();
    const parts = [];
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      if (value[k] === undefined || typeof value[k] === "function") {
        continue;
      }
      parts.push(JSON.stringify(k) + ":" + canonicalStringify(value[k], depth + 1));
    }
    return "{" + parts.join(",") + "}";
  }
  throw new Error("unsupported canonical value");
}

function diag(code, message, file = "input.fungi") {
  return Object.freeze({
    code,
    severity: "error",
    message,
    file,
  });
}

// --- Pinned zero-import WASM loader (no cached authorization) ---

let wasmInstance = null;

function loadPinnedWasm() {
  if (wasmInstance !== null) {
    return wasmInstance;
  }
  const root = new URL("../", import.meta.url);
  const pinNames = Object.keys(PINS);
  let wasmBytes = null;
  for (let i = 0; i < pinNames.length; i++) {
    const rel = pinNames[i];
    const bytes = fs.readFileSync(new URL(rel, root));
    const digest = sha256Hex(bytes);
    if (digest !== PINS[rel]) {
      throw new Error("incremental-compile artifact pin mismatch: " + rel);
    }
    if (rel === "wasm/incremental_compile.wasm") {
      wasmBytes = bytes;
    }
  }
  if (wasmBytes === null || wasmBytes.length !== INCREMENTAL_COMPILE_WASM_PIN.bytes) {
    throw new Error("incremental-compile wasm byte length mismatch");
  }
  if (!WebAssembly.validate(wasmBytes)) {
    throw new Error("incremental-compile wasm failed WebAssembly.validate");
  }
  const mod = new WebAssembly.Module(wasmBytes);
  if (WebAssembly.Module.imports(mod).length !== 0) {
    throw new Error("incremental-compile wasm must have zero imports");
  }
  const inst = new WebAssembly.Instance(mod, {});
  for (let i = 0; i < REQUIRED_EXPORTS.length; i++) {
    const name = REQUIRED_EXPORTS[i];
    if (typeof inst.exports[name] !== "function") {
      throw new Error("incremental-compile wasm missing export: " + name);
    }
  }
  wasmInstance = inst;
  return inst;
}

export function getIncrementalCompileWasmExports() {
  return loadPinnedWasm().exports;
}

export function incExitK3(verdict) {
  return loadPinnedWasm().exports.incExitK3(verdict | 0);
}

export function incAndK3(left, right) {
  return loadPinnedWasm().exports.incAndK3(left | 0, right | 0);
}

export function incTargetKindK3(targetCode) {
  return loadPinnedWasm().exports.incTargetKindK3(targetCode | 0);
}

export function incKeyCanonicalK3(
  domainValidK3,
  sourceHashValidK3,
  depsCanonicalK3,
  compilerDigestValidK3,
  policyDigestValidK3,
  targetCode,
) {
  return loadPinnedWasm().exports.incKeyCanonicalK3(
    domainValidK3 | 0,
    sourceHashValidK3 | 0,
    depsCanonicalK3 | 0,
    compilerDigestValidK3 | 0,
    policyDigestValidK3 | 0,
    targetCode | 0,
  );
}

export function incNoCachedAuthK3(hasCachedAuth, hasStoredVerifiedUnit, hasStoredGrant) {
  return loadPinnedWasm().exports.incNoCachedAuthK3(
    hasCachedAuth | 0,
    hasStoredVerifiedUnit | 0,
    hasStoredGrant | 0,
  );
}

export function incArtifactIntegrityK3(
  keyMatchK3,
  girHashMatchK3,
  wasmHashMatchK3,
  artifactDigestMatchK3,
  zeroImportK3,
) {
  return loadPinnedWasm().exports.incArtifactIntegrityK3(
    keyMatchK3 | 0,
    girHashMatchK3 | 0,
    wasmHashMatchK3 | 0,
    artifactDigestMatchK3 | 0,
    zeroImportK3 | 0,
  );
}

export function incSecurityRecheckK3(
  currentPolicyCheckK3,
  girInvariantsK3,
  postOptK3,
  freshVerifiedUnitK3,
) {
  return loadPinnedWasm().exports.incSecurityRecheckK3(
    currentPolicyCheckK3 | 0,
    girInvariantsK3 | 0,
    postOptK3 | 0,
    freshVerifiedUnitK3 | 0,
  );
}

export function incStoreBoundK3(
  entryBytes,
  maxEntryBytes,
  totalBytes,
  maxTotalBytes,
  outsideCheckoutK3,
) {
  return loadPinnedWasm().exports.incStoreBoundK3(
    entryBytes | 0,
    maxEntryBytes | 0,
    totalBytes | 0,
    maxTotalBytes | 0,
    outsideCheckoutK3 | 0,
  );
}

export function incReuseGateK3(keyK3, noAuthK3, integrityK3, securityK3, storeK3) {
  return loadPinnedWasm().exports.incReuseGateK3(
    keyK3 | 0,
    noAuthK3 | 0,
    integrityK3 | 0,
    securityK3 | 0,
    storeK3 | 0,
  );
}

export function incSelectiveTestK3(
  definedFlowCount,
  changedFlowCount,
  impactedTestCount,
  cleanParityK3,
) {
  return loadPinnedWasm().exports.incSelectiveTestK3(
    definedFlowCount | 0,
    changedFlowCount | 0,
    impactedTestCount | 0,
    cleanParityK3 | 0,
  );
}

export function incOutputBindingK3(
  expectedGirMatchK3,
  expectedWasmMatchK3,
  closedSchemaK3,
  wasmInputKeyK3,
) {
  return loadPinnedWasm().exports.incOutputBindingK3(
    expectedGirMatchK3 | 0,
    expectedWasmMatchK3 | 0,
    closedSchemaK3 | 0,
    wasmInputKeyK3 | 0,
  );
}

export function resolveIncrementalTargetCode(targetName) {
  if (typeof targetName !== "string" || targetName.length === 0) {
    return INCREMENTAL_TARGET_CODE.UNKNOWN;
  }
  const code = TARGET_BY_NAME[targetName];
  return typeof code === "number" ? code : -1;
}

// --- Tracked dependency reads (including negative / absent reads) ---

export function canonicalizeTrackedReads(dependencies, { requirePreSorted = false, file = "input.fungi" } = {}) {
  if (dependencies === undefined || dependencies === null) {
    return Object.freeze({
      ok: true,
      verdict: 1,
      reads: Object.freeze([]),
      diagnostics: Object.freeze([]),
    });
  }
  if (!Array.isArray(dependencies) || isProxy(dependencies)) {
    return Object.freeze({
      ok: false,
      verdict: -1,
      reads: Object.freeze([]),
      diagnostics: Object.freeze([diag("FUNGI-INC-001", "Tracked dependency reads must be a plain array.", file)]),
    });
  }

  const seenById = Object.create(null);
  const normalized = [];
  let prevId = null;

  for (let i = 0; i < dependencies.length; i++) {
    const item = dependencies[i];
    if (item === null || typeof item !== "object" || Array.isArray(item) || isProxy(item)) {
      return Object.freeze({
        ok: false,
        verdict: -1,
        reads: Object.freeze([]),
        diagnostics: Object.freeze([diag("FUNGI-INC-001", "Malformed tracked dependency read entry.", file)]),
      });
    }
    const id = item.id;
    const kind = item.kind;
    if (typeof id !== "string" || id.length === 0 || id.length > 512) {
      return Object.freeze({
        ok: false,
        verdict: -1,
        reads: Object.freeze([]),
        diagnostics: Object.freeze([diag("FUNGI-INC-001", "Tracked dependency read requires a non-empty bounded id.", file)]),
      });
    }
    if (kind !== "present" && kind !== "absent") {
      return Object.freeze({
        ok: false,
        verdict: -1,
        reads: Object.freeze([]),
        diagnostics: Object.freeze([diag("FUNGI-INC-001", "Tracked dependency read kind must be present or absent.", file)]),
      });
    }
    if (seenById[id] !== undefined) {
      return Object.freeze({
        ok: false,
        verdict: -1,
        reads: Object.freeze([]),
        diagnostics: Object.freeze([diag("FUNGI-INC-001", "Duplicate or contradictory tracked dependency read for id: " + id, file)]),
      });
    }
    if (requirePreSorted && prevId !== null && !(prevId < id)) {
      return Object.freeze({
        ok: false,
        verdict: -1,
        reads: Object.freeze([]),
        diagnostics: Object.freeze([diag("FUNGI-INC-001", "Tracked dependency reads must be strictly ascending by id.", file)]),
      });
    }
    prevId = id;

    if (kind === "present") {
      const digest = normalizeSha256Hex(item.digest);
      if (digest === null) {
        return Object.freeze({
          ok: false,
          verdict: -1,
          reads: Object.freeze([]),
          diagnostics: Object.freeze([diag("FUNGI-INC-001", "Present dependency read requires a full 64-hex SHA-256 digest: " + id, file)]),
        });
      }
      seenById[id] = "present";
      normalized.push(Object.freeze({ kind: "present", id, digest }));
    } else {
      if (item.digest !== undefined && item.digest !== null) {
        return Object.freeze({
          ok: false,
          verdict: -1,
          reads: Object.freeze([]),
          diagnostics: Object.freeze([diag("FUNGI-INC-001", "Absent dependency read must not carry a digest: " + id, file)]),
        });
      }
      seenById[id] = "absent";
      normalized.push(Object.freeze({ kind: "absent", id }));
    }
  }

  normalized.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return Object.freeze({
    ok: true,
    verdict: 1,
    reads: Object.freeze(normalized),
    diagnostics: Object.freeze([]),
  });
}

// --- Digests & canonical content-addressed cache key ---

function compilerPackageRoot(file) {
  const normalized = file.split(path.sep).join("/");
  const markers = ["/packages/fungi/core/", "/packages/fungi/memory/"];
  for (let i = 0; i < markers.length; i++) {
    const at = normalized.lastIndexOf(markers[i]);
    if (at >= 0) {
      const start = at + markers[i].length;
      const end = normalized.indexOf("/", start);
      if (end > start) return normalized.slice(0, end).split("/").join(path.sep);
    }
  }
  return null;
}

function compilerModuleReferences(text) {
  const refs = [];
  const lines = text.split("\n");
  let inBlockComment = false;
  for (let n = 0; n < lines.length; n++) {
    const line = lines[n].trim();
    if (inBlockComment) {
      if (line.includes("*/")) inBlockComment = false;
      continue;
    }
    if (line.startsWith("/*")) {
      if (!line.includes("*/")) inBlockComment = true;
      continue;
    }
    if (line.startsWith("//")) continue;
    let i = 0;
    while (i < line.length) {
      const q = line[i];
      if (q !== '"' && q !== "'") {
        i += 1;
        continue;
      }
      let j = i + 1;
      while (j < line.length && line[j] !== q) {
        if (line[j] === "\\") j += 1;
        j += 1;
      }
      if (j >= line.length) break;
      const value = line.slice(i + 1, j);
      if (value.startsWith("./") || value.startsWith("../")) {
        const before = line.slice(0, i).trimEnd();
        const staticStart = line.startsWith("import ") || line.startsWith("export ") ||
          line.startsWith("}") || line.startsWith("from ");
        if ((staticStart && (before.endsWith(" from") || before === "import" || before === "from")) ||
            before.endsWith("import(") || before.endsWith("require(") || before.endsWith("new URL(")) {
          refs.push(value);
        }
      }
      i = j + 1;
    }
  }
  return refs;
}

function forbiddenCompilerFile(name) {
  const lower = name.toLowerCase();
  return lower.startsWith(".") || lower.endsWith(".pem") || lower.endsWith(".key") ||
    lower.endsWith(".p12") || lower.endsWith(".pfx") || lower.includes("wallet") || lower.includes("cookie");
}

// Hash the compiler's actual module graph and the policy artifacts of every
// package in that graph. Read fresh for each call; never relies on timestamps.
export function computeCurrentCompilerDigest(entryUrl = new URL("../../core-compiler/host/pipeline.mjs", import.meta.url)) {
  const repoRoot = path.resolve(fileURLToPath(new URL("../../../../../", import.meta.url)));
  const start = path.resolve(typeof entryUrl === "string" ? entryUrl : fileURLToPath(entryUrl));
  const queue = [start];
  const seen = Object.create(null);
  const records = Object.create(null);
  const packages = [];

  function idOf(file) {
    const rel = path.relative(repoRoot, file);
    if (rel === "" || rel.startsWith(".." + path.sep) || rel === ".." || path.isAbsolute(rel)) {
      throw new Error("FUNGI-INC-001: compiler file is outside the compiler root");
    }
    return rel.split(path.sep).join("/");
  }

  function record(file) {
    const id = idOf(file);
    if (records[id] !== undefined) return;
    let st;
    try {
      st = fs.lstatSync(file);
    } catch (error) {
      if (error && (error.code === "ENOENT" || error.code === "ENOTDIR")) {
        records[id] = "absent";
        return;
      }
      throw error;
    }
    if (st.isSymbolicLink() || !st.isFile()) {
      throw new Error("FUNGI-INC-001: compiler file is not a regular file");
    }
    records[id] = sha256Hex(fs.readFileSync(file));
  }

  function walk(dir, depth) {
    if (depth > 16) throw new Error("FUNGI-INC-001: compiler artifact depth exceeded");
    let st;
    try { st = fs.lstatSync(dir); }
    catch (error) {
      if (error && error.code === "ENOENT") return;
      throw error;
    }
    if (st.isSymbolicLink()) throw new Error("FUNGI-INC-001: compiler artifact link refused");
    if (st.isFile()) {
      record(dir);
      return;
    }
    if (!st.isDirectory()) throw new Error("FUNGI-INC-001: compiler artifact is not a regular file");
    const names = fs.readdirSync(dir).sort();
    for (let i = 0; i < names.length; i++) {
      const name = names[i];
      if (forbiddenCompilerFile(name)) continue;
      const full = path.join(dir, name);
      const child = fs.lstatSync(full);
      if (child.isDirectory()) walk(full, depth + 1);
      else if (name.endsWith(".wasm") || name.endsWith(".fungi") || name.endsWith(".mjs") ||
               name.endsWith(".js") || name.endsWith(".json")) walk(full, depth + 1);
    }
  }

  for (let q = 0; q < queue.length; q++) {
    const file = queue[q];
    if (seen[file]) continue;
    seen[file] = true;
    if (q > 4096) throw new Error("FUNGI-INC-001: compiler module graph exceeds limit");
    record(file);
    const id = idOf(file);
    if (records[id] === "absent") throw new Error("FUNGI-INC-001: compiler module is missing");
    const pkg = compilerPackageRoot(file);
    if (pkg !== null && !packages.includes(pkg)) packages.push(pkg);
    const text = fs.readFileSync(file, "utf8");
    const refs = compilerModuleReferences(text);
    for (let i = 0; i < refs.length; i++) {
      const ref = refs[i];
      const target = path.resolve(path.dirname(file), ref);
      if (forbiddenCompilerFile(path.basename(target))) continue;
      if (ref.endsWith(".mjs") || ref.endsWith(".js") || ref.endsWith(".cjs")) {
        idOf(target);
        if (!seen[target]) queue.push(target);
      } else if (ref.endsWith(".wasm") || ref.endsWith(".json") || ref.endsWith(".fungi")) {
        record(target);
      }
    }
  }

  for (let i = 0; i < packages.length; i++) {
    walk(path.join(packages[i], "src"), 0);
    walk(path.join(packages[i], "wasm"), 0);
    const manifest = path.join(packages[i], "package.json");
    if (fs.existsSync(manifest)) record(manifest);
  }

  const hash = crypto.createHash("sha256");
  hash.update(frameField("domain", "galerina.compiler-current.v2"));
  hash.update(frameField("runtime", process.version + ":" + process.platform + ":" + process.arch));
  const ids = Object.keys(records).sort();
  for (let i = 0; i < ids.length; i++) {
    hash.update(frameField("file", ids[i]));
    hash.update(frameField("digest", records[ids[i]]));
  }
  return hash.digest("hex");
}

export function computeCompilerDigest(extraPins = {}) {
  const parts = [
    frameField("schema", INCREMENTAL_CACHE_SCHEMA),
    frameField("compiler.graph", computeCurrentCompilerDigest()),
    frameField("pin.incremental_compile.wasm", INCREMENTAL_COMPILE_WASM_PIN.sha256),
    frameField("pin.incremental_compile.src", PINS["src/incremental_compile.fungi"]),
  ];
  if (extraPins !== null && typeof extraPins === "object" && !Array.isArray(extraPins) && !isProxy(extraPins)) {
    const keys = Object.keys(extraPins).sort();
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      const v = extraPins[k];
      if (typeof v === "string" && v.length > 0) {
        parts.push(frameField("pin." + k, v));
      }
    }
  }
  return sha256Hex(parts.join(""));
}

export function computePolicyDigest(policy = {}) {
  if (policy === null || typeof policy !== "object" || Array.isArray(policy) || isProxy(policy)) {
    return null;
  }
  try {
    const encoded = canonicalStringify(policy);
    return sha256Hex(frameField("domain", "galerina.policy.v1") + frameField("policy", encoded));
  } catch {
    return null;
  }
}

export function computeArtifactDigest({ cacheKey, target, girHash, wasmHash }) {
  const ck = normalizeSha256Hex(cacheKey);
  const gh = normalizeSha256Hex(girHash);
  const wh = wasmHash === null || wasmHash === undefined ? "none" : normalizeSha256Hex(wasmHash);
  if (ck === null || gh === null || wh === null || typeof target !== "string" || target.length === 0) {
    return null;
  }
  const framed =
    frameField("domain", "galerina.artifact.v1") +
    frameField("cacheKey", ck) +
    frameField("target", target) +
    frameField("girHash", gh) +
    frameField("wasmHash", wh);
  return sha256Hex(framed);
}

export function computeIncrementalCacheKey({
  domainVersion = INCREMENTAL_CACHE_SCHEMA,
  sourceHash,
  dependencies = [],
  compilerDigest,
  policyDigest,
  target,
  wasmInputHash = null,
  requirePreSortedDeps = false,
  file = "input.fungi",
} = {}) {
  const diagnostics = [];
  const domainValidK3 = domainVersion === INCREMENTAL_CACHE_SCHEMA ? 1 : -1;
  if (domainValidK3 !== 1) {
    diagnostics.push(diag("FUNGI-INC-001", "Unsupported incremental cache domain version.", file));
  }

  const normSource = normalizeSha256Hex(sourceHash);
  const sourceHashValidK3 = normSource !== null ? 1 : -1;
  if (sourceHashValidK3 !== 1) {
    diagnostics.push(diag("FUNGI-INC-001", "Incremental cache key requires a full 64-hex SHA-256 sourceHash.", file));
  }

  const depsRes = canonicalizeTrackedReads(dependencies, { requirePreSorted: requirePreSortedDeps, file });
  const depsCanonicalK3 = depsRes.verdict;
  if (!depsRes.ok) {
    diagnostics.push(...depsRes.diagnostics);
  }

  const normCompiler = normalizeSha256Hex(compilerDigest);
  const compilerDigestValidK3 = normCompiler !== null ? 1 : -1;
  if (compilerDigestValidK3 !== 1) {
    diagnostics.push(diag("FUNGI-INC-001", "Incremental cache key requires a full 64-hex SHA-256 compilerDigest.", file));
  }

  const normPolicy = normalizeSha256Hex(policyDigest);
  const policyDigestValidK3 = normPolicy !== null ? 1 : -1;
  if (policyDigestValidK3 !== 1) {
    diagnostics.push(diag("FUNGI-INC-001", "Incremental cache key requires a full 64-hex SHA-256 policyDigest.", file));
  }

  const targetCode = resolveIncrementalTargetCode(target);
  const targetK3 = incTargetKindK3(targetCode);
  if (targetK3 !== 1) {
    diagnostics.push(diag("FUNGI-INC-001", "Incremental cache key requires an allowlisted backend target.", file));
  }

  let normWasmInput = "none";
  let wasmInputKeyK3 = 1;
  if (wasmInputHash !== null && wasmInputHash !== undefined) {
    const parsedWasmInput = normalizeSha256Hex(wasmInputHash);
    if (parsedWasmInput === null) {
      wasmInputKeyK3 = -1;
      diagnostics.push(diag("FUNGI-INC-001", "Incremental cache key requires a full 64-hex SHA-256 wasmInputHash when supplied.", file));
    } else {
      normWasmInput = parsedWasmInput;
    }
  }

  const baseVerdict = incKeyCanonicalK3(
    domainValidK3,
    sourceHashValidK3,
    depsCanonicalK3,
    compilerDigestValidK3,
    policyDigestValidK3,
    targetCode,
  );
  const verdict = incAndK3(baseVerdict, wasmInputKeyK3);
  const exit = incExitK3(verdict);
  if (exit !== 1) {
    return Object.freeze({
      ok: false,
      verdict,
      exit,
      cacheKey: null,
      targetCode,
      wasmInputKeyK3,
      canonicalReads: depsRes.reads,
      diagnostics: Object.freeze(diagnostics),
    });
  }

  const parts = [
    frameField("domain", domainVersion),
    frameField("target", target),
    frameField("source", normSource),
    frameField("compiler", normCompiler),
    frameField("policy", normPolicy),
    frameField("wasmInput", normWasmInput),
    frameField("deps.count", String(depsRes.reads.length)),
  ];
  for (let i = 0; i < depsRes.reads.length; i++) {
    const r = depsRes.reads[i];
    if (r.kind === "present") {
      parts.push(frameField("dep.present.id", r.id));
      parts.push(frameField("dep.present.digest", r.digest));
    } else {
      parts.push(frameField("dep.absent.id", r.id));
    }
  }

  const cacheKey = sha256Hex(parts.join(""));
  return Object.freeze({
    ok: true,
    verdict: 1,
    exit: 1,
    cacheKey,
    targetCode,
    wasmInputKeyK3,
    canonicalReads: depsRes.reads,
    diagnostics: Object.freeze([]),
  });
}

// --- Zero-trust cached authorization scanner ---

export function inspectNoCachedAuth(entry, file = "input.fungi") {
  let hasCachedAuth = 0;
  let hasStoredVerifiedUnit = 0;
  let hasStoredGrant = 0;
  const foundKeys = [];

  function scan(val, depth) {
    if (depth > 32) {
      hasCachedAuth = 1;
      foundKeys.push("depth_overflow");
      return;
    }
    if (val === null || val === undefined || typeof val !== "object") {
      return;
    }
    if (isProxy(val)) {
      hasCachedAuth = 1;
      foundKeys.push("proxy");
      return;
    }
    if (val instanceof Uint8Array || Buffer.isBuffer(val)) {
      return;
    }
    if (Array.isArray(val)) {
      for (let i = 0; i < val.length; i++) {
        scan(val[i], depth + 1);
      }
      return;
    }
    const keys = Object.keys(val);
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      const cls = FORBIDDEN_AUTH_KEY_MAP[k];
      if (cls !== undefined) {
        foundKeys.push(k);
        if (cls === "auth") hasCachedAuth = 1;
        else if (cls === "verifiedUnit") hasStoredVerifiedUnit = 1;
        else if (cls === "grant") hasStoredGrant = 1;
      }
      scan(val[k], depth + 1);
    }
  }

  if (entry === null || typeof entry !== "object" || Array.isArray(entry) || isProxy(entry)) {
    hasCachedAuth = 1;
    foundKeys.push("invalid_entry");
  } else {
    scan(entry, 0);
  }

  const verdict = incNoCachedAuthK3(hasCachedAuth, hasStoredVerifiedUnit, hasStoredGrant);
  const diagnostics = verdict === 1
    ? []
    : [diag("FUNGI-INC-002", "Incremental cache entry refused: cached authorization or VerifiedUnit fields are forbidden (" + foundKeys.join(", ") + ").", file)];

  return Object.freeze({
    ok: verdict === 1,
    verdict,
    hasCachedAuth,
    hasStoredVerifiedUnit,
    hasStoredGrant,
    foundKeys: Object.freeze(foundKeys),
    diagnostics: Object.freeze(diagnostics),
  });
}

export function inspectEntryClosedSchema(entry, file = "input.fungi") {
  if (entry === null || typeof entry !== "object" || Array.isArray(entry) || isProxy(entry)) {
    return Object.freeze({
      ok: false,
      verdict: -1,
      unknownKeys: Object.freeze(["invalid_entry"]),
      diagnostics: Object.freeze([diag("FUNGI-INC-002", "Incremental cache entry refused: malformed entry object.", file)]),
    });
  }
  const unknownKeys = [];
  const keys = Object.keys(entry);
  for (let i = 0; i < keys.length; i++) {
    if (ALLOWED_ENTRY_KEY_MAP[keys[i]] !== true) {
      unknownKeys.push(keys[i]);
    }
  }
  if (unknownKeys.length > 0) {
    return Object.freeze({
      ok: false,
      verdict: -1,
      unknownKeys: Object.freeze(unknownKeys),
      diagnostics: Object.freeze([diag("FUNGI-INC-002", "Incremental cache entry refused: unknown top-level schema fields (" + unknownKeys.join(", ") + ").", file)]),
    });
  }
  return Object.freeze({
    ok: true,
    verdict: 1,
    unknownKeys: Object.freeze([]),
    diagnostics: Object.freeze([]),
  });
}

// --- Outside-checkout path verifier ---

export function isCachePathOutsideCheckout(cacheDir) {
  if (typeof cacheDir !== "string" || cacheDir.length === 0) {
    return -1;
  }
  if (cacheDir.includes("\0") || cacheDir.includes("..")) {
    return -1;
  }
  const resolved = path.resolve(cacheDir);
  let cur = resolved;
  for (let i = 0; i < 64; i++) {
    try {
      if (fs.existsSync(path.join(cur, ".git"))) {
        return -1;
      }
    } catch {
      return -1;
    }
    const parent = path.dirname(cur);
    if (parent === cur) {
      break;
    }
    cur = parent;
  }
  return 1;
}

// --- Entry size estimator ---

export function estimateEntryBytes(entry) {
  try {
    return Buffer.byteLength(canonicalStringify(entry), "utf8");
  } catch {
    return -1;
  }
}

// --- Master artifact reuse verifier ---

export function verifyIncrementalArtifactReuse(entry, expected = {}, options = {}) {
  const file = options.file ?? "input.fungi";
  const diagnostics = [];

  const keyK3 = expected.keyVerdictK3 !== undefined
    ? expected.keyVerdictK3
    : (normalizeSha256Hex(expected.cacheKey) !== null && incTargetKindK3(resolveIncrementalTargetCode(expected.target)) === 1 ? 1 : -1);
  if (keyK3 !== 1) {
    diagnostics.push(diag("FUNGI-INC-001", "Incremental artifact reuse refused: canonical cache key did not verify +1.", file));
  }

  const noAuth = inspectNoCachedAuth(entry, file);
  const noAuthK3 = noAuth.verdict;
  if (!noAuth.ok) {
    diagnostics.push(...noAuth.diagnostics);
  }

  const closedSchema = inspectEntryClosedSchema(entry, file);
  const closedSchemaK3 = closedSchema.verdict;
  if (!closedSchema.ok) {
    diagnostics.push(...closedSchema.diagnostics);
  }

  let keyMatchK3 = -1;
  let girHashMatchK3 = -1;
  let wasmHashMatchK3 = -1;
  let artifactDigestMatchK3 = -1;
  let zeroImportK3 = -1;
  let recomputedGirHash = null;
  let recomputedWasmHash = null;
  let hasWasm = false;

  if (entry !== null && typeof entry === "object" && !Array.isArray(entry) && !isProxy(entry)) {
    keyMatchK3 = timingSafeEqualHex(entry.cacheKey, expected.cacheKey) ? 1 : -1;
    if (keyMatchK3 !== 1) {
      diagnostics.push(diag("FUNGI-INC-003", "Cached artifact cacheKey does not match current canonical key.", file));
    }

    if (entry.schema !== INCREMENTAL_CACHE_SCHEMA) {
      keyMatchK3 = -1;
      diagnostics.push(diag("FUNGI-INC-003", "Cached artifact schema mismatch.", file));
    }

    if (typeof options.computeGirHash === "function" && entry.gir !== undefined && entry.gir !== null) {
      try {
        recomputedGirHash = options.computeGirHash(entry.gir);
        girHashMatchK3 = timingSafeEqualHex(recomputedGirHash, entry.girHash) ? 1 : -1;
      } catch {
        recomputedGirHash = null;
        girHashMatchK3 = -1;
      }
    } else if (expected.expectedGirHash !== undefined) {
      girHashMatchK3 = timingSafeEqualHex(entry.girHash, expected.expectedGirHash) ? 1 : -1;
      if (girHashMatchK3 === 1) recomputedGirHash = entry.girHash;
    } else {
      girHashMatchK3 = 0;
    }
    if (girHashMatchK3 !== 1) {
      diagnostics.push(diag("FUNGI-INC-003", "Cached GIR hash failed independent recomputation.", file));
    }

    hasWasm = entry.wasm !== null && entry.wasm !== undefined;
    if (hasWasm) {
      const wasmBytes = entry.wasm instanceof Uint8Array
        ? Buffer.from(entry.wasm)
        : (typeof entry.wasm === "string" ? Buffer.from(entry.wasm, "base64") : null);
      if (wasmBytes !== null && wasmBytes.length > 0) {
        recomputedWasmHash = sha256Hex(wasmBytes);
        wasmHashMatchK3 = timingSafeEqualHex(recomputedWasmHash, entry.wasmHash) ? 1 : -1;
        let validWasm = WebAssembly.validate(wasmBytes);
        let imports = -1;
        if (validWasm) {
          try {
            imports = WebAssembly.Module.imports(new WebAssembly.Module(wasmBytes)).length;
          } catch {
            validWasm = false;
            imports = -1;
          }
        }
        if (typeof options.validateWasm === "function") {
          const hostWasmOk = options.validateWasm(wasmBytes) === true;
          validWasm = validWasm && hostWasmOk;
        }
        zeroImportK3 = validWasm && imports === 0 ? 1 : -1;
      } else {
        wasmHashMatchK3 = -1;
        zeroImportK3 = -1;
      }
    } else if (expected.requireWasm === true) {
      wasmHashMatchK3 = -1;
      zeroImportK3 = -1;
    } else {
      wasmHashMatchK3 = entry.wasmHash === null || entry.wasmHash === undefined ? 1 : -1;
      zeroImportK3 = 1;
    }

    if (wasmHashMatchK3 !== 1) {
      diagnostics.push(diag("FUNGI-INC-003", "Cached WASM hash failed independent recomputation.", file));
    }
    if (zeroImportK3 !== 1) {
      diagnostics.push(diag("FUNGI-INC-003", "Cached WASM binary failed validation or zero-import check.", file));
    }

    const expectedArtifactDigest = computeArtifactDigest({
      cacheKey: entry.cacheKey,
      target: expected.target,
      girHash: entry.girHash,
      wasmHash: hasWasm ? entry.wasmHash : null,
    });
    artifactDigestMatchK3 = expectedArtifactDigest !== null && timingSafeEqualHex(entry.artifactDigest, expectedArtifactDigest) ? 1 : -1;
    if (artifactDigestMatchK3 !== 1) {
      diagnostics.push(diag("FUNGI-INC-003", "Cached artifactDigest failed cryptographic envelope verification.", file));
    }
  } else {
    diagnostics.push(diag("FUNGI-INC-003", "Cached artifact entry is missing or malformed.", file));
  }

  let expectedGirMatchK3 = 0;
  if (expected.expectedGirHash === undefined || expected.expectedGirHash === null) {
    expectedGirMatchK3 = 0;
  } else if (recomputedGirHash !== null) {
    expectedGirMatchK3 = timingSafeEqualHex(recomputedGirHash, expected.expectedGirHash) ? 1 : -1;
  } else {
    expectedGirMatchK3 = -1;
  }
  if (expectedGirMatchK3 !== 1) {
    diagnostics.push(diag("FUNGI-INC-003", "Cached GIR failed binding to current compilation output.", file));
  }

  let expectedWasmMatchK3 = 0;
  if (hasWasm || expected.requireWasm === true) {
    if (expected.expectedWasmHash === undefined || expected.expectedWasmHash === null) {
      expectedWasmMatchK3 = 0;
    } else if (recomputedWasmHash !== null) {
      expectedWasmMatchK3 = timingSafeEqualHex(recomputedWasmHash, expected.expectedWasmHash) ? 1 : -1;
    } else {
      expectedWasmMatchK3 = -1;
    }
  } else {
    expectedWasmMatchK3 = (expected.expectedWasmHash === null || expected.expectedWasmHash === undefined) ? 1 : -1;
  }
  if (expectedWasmMatchK3 !== 1) {
    diagnostics.push(diag("FUNGI-INC-003", "Cached WASM failed binding to current compilation output.", file));
  }

  const wasmInputKeyK3 = typeof expected.wasmInputKeyK3 === "number" ? expected.wasmInputKeyK3 : 1;
  const outputBindingK3 = incOutputBindingK3(
    expectedGirMatchK3,
    expectedWasmMatchK3,
    closedSchemaK3,
    wasmInputKeyK3,
  );

  const rawIntegrityK3 = incArtifactIntegrityK3(
    keyMatchK3,
    girHashMatchK3,
    wasmHashMatchK3,
    artifactDigestMatchK3,
    zeroImportK3,
  );
  const integrityK3 = incAndK3(rawIntegrityK3, outputBindingK3);

  const currentPolicyCheckK3 = typeof expected.currentPolicyCheckK3 === "number" ? expected.currentPolicyCheckK3 : 0;
  const girInvariantsK3 = typeof expected.girInvariantsK3 === "number" ? expected.girInvariantsK3 : 0;
  const postOptK3 = typeof expected.postOptK3 === "number" ? expected.postOptK3 : 0;
  const freshVerifiedUnitK3 = typeof expected.freshVerifiedUnitK3 === "number" ? expected.freshVerifiedUnitK3 : 0;

  const securityK3 = incSecurityRecheckK3(
    currentPolicyCheckK3,
    girInvariantsK3,
    postOptK3,
    freshVerifiedUnitK3,
  );
  if (securityK3 !== 1) {
    diagnostics.push(diag("FUNGI-INC-004", "Reused artifact refused: current security checks, GIR invariants, post-opt validation, or fresh VerifiedUnit minting did not verify +1.", file));
  }

  const maxEntryBytes = typeof options.maxEntryBytes === "number" ? options.maxEntryBytes : INCREMENTAL_DEFAULT_LIMITS.maxEntryBytes;
  const maxTotalBytes = typeof options.maxTotalBytes === "number" ? options.maxTotalBytes : INCREMENTAL_DEFAULT_LIMITS.maxTotalBytes;
  const entryBytes = typeof options.entryBytes === "number" ? options.entryBytes : estimateEntryBytes(entry);
  const totalBytes = typeof options.totalBytes === "number" ? options.totalBytes : Math.max(0, entryBytes);
  const outsideCheckoutK3 = typeof options.outsideCheckoutK3 === "number" ? options.outsideCheckoutK3 : 1;

  const storeK3 = incStoreBoundK3(entryBytes, maxEntryBytes, totalBytes, maxTotalBytes, outsideCheckoutK3);
  if (storeK3 !== 1) {
    diagnostics.push(diag("FUNGI-INC-005", "Incremental cache storage bounds or outside-checkout invariant violated.", file));
  }

  const verdict = incReuseGateK3(keyK3, noAuthK3, integrityK3, securityK3, storeK3);
  const exit = incExitK3(verdict);

  return Object.freeze({
    ok: exit === 1,
    verdict,
    exit,
    keyK3,
    noAuthK3,
    integrityK3,
    outputBindingK3,
    securityK3,
    storeK3,
    diagnostics: Object.freeze(diagnostics),
  });
}

// --- Bounded Incremental Cache Store (in-memory or outside-checkout disk) ---

export function createIncrementalCacheStore({
  maxEntries = INCREMENTAL_DEFAULT_LIMITS.maxEntries,
  maxEntryBytes = INCREMENTAL_DEFAULT_LIMITS.maxEntryBytes,
  maxTotalBytes = INCREMENTAL_DEFAULT_LIMITS.maxTotalBytes,
  cacheDir = null,
} = {}) {
  if (!Number.isInteger(maxEntries) || maxEntries <= 0) {
    throw new Error("FUNGI-INC-005: maxEntries must be a positive integer");
  }
  if (!Number.isInteger(maxEntryBytes) || maxEntryBytes <= 0) {
    throw new Error("FUNGI-INC-005: maxEntryBytes must be a positive integer");
  }
  if (!Number.isInteger(maxTotalBytes) || maxTotalBytes <= 0 || maxTotalBytes < maxEntryBytes) {
    throw new Error("FUNGI-INC-005: maxTotalBytes must be >= maxEntryBytes");
  }

  let outsideCheckoutK3 = 1;
  let resolvedDir = null;
  if (cacheDir !== null) {
    outsideCheckoutK3 = isCachePathOutsideCheckout(cacheDir);
    if (outsideCheckoutK3 !== 1) {
      throw new Error("FUNGI-INC-005: incremental disk cache must live outside any Git checkout");
    }
    resolvedDir = path.resolve(cacheDir);
    fs.mkdirSync(resolvedDir, { recursive: true });
  }

  const entriesByKey = Object.create(null);
  const order = [];
  let totalBytes = 0;
  let hits = 0;
  let misses = 0;
  let refusals = 0;
  let evictions = 0;

  function removeKey(key) {
    const rec = entriesByKey[key];
    if (rec === undefined) {
      return;
    }
    totalBytes -= rec.bytes;
    delete entriesByKey[key];
    const idx = order.indexOf(key);
    if (idx !== -1) {
      order.splice(idx, 1);
    }
    if (resolvedDir !== null) {
      const p = path.join(resolvedDir, key + ".json");
      try {
        if (fs.existsSync(p)) {
          fs.unlinkSync(p);
        }
      } catch {
        // best-effort eviction
      }
    }
  }

  function cloneEntry(raw) {
    const cloned = JSON.parse(JSON.stringify(raw, (_k, v) => (typeof v === "bigint" ? { __fungi_bigint: v.toString() } : v)), (_k, v) => (v && typeof v === "object" && typeof v.__fungi_bigint === "string" && Object.keys(v).length === 1 ? BigInt(v.__fungi_bigint) : v));
    if (typeof cloned.wasm === "string") {
      cloned.wasm = new Uint8Array(Buffer.from(cloned.wasm, "base64"));
    }
    return cloned;
  }

  function serializeEntry(entry) {
    const wire = {
      schema: INCREMENTAL_CACHE_SCHEMA,
      cacheKey: entry.cacheKey,
      target: entry.target,
      sourceHash: entry.sourceHash,
      girHash: entry.girHash,
      wasmHash: entry.wasmHash ?? null,
      wasmImports: entry.wasmImports ?? 0,
      artifactDigest: entry.artifactDigest,
      gir: entry.gir,
      wasm: entry.wasm instanceof Uint8Array || Buffer.isBuffer(entry.wasm)
        ? Buffer.from(entry.wasm).toString("base64")
        : (typeof entry.wasm === "string" ? entry.wasm : null),
    };
    return wire;
  }

  return Object.freeze({
    schema: INCREMENTAL_CACHE_SCHEMA,
    outsideCheckoutK3,
    limits: Object.freeze({ maxEntries, maxEntryBytes, maxTotalBytes }),

    put(entry) {
      const noAuth = inspectNoCachedAuth(entry);
      if (!noAuth.ok) {
        refusals += 1;
        return Object.freeze({ ok: false, verdict: -1, diagnostics: noAuth.diagnostics });
      }
      const closedSchema = inspectEntryClosedSchema(entry);
      if (!closedSchema.ok) {
        refusals += 1;
        return Object.freeze({ ok: false, verdict: -1, diagnostics: closedSchema.diagnostics });
      }
      const key = normalizeSha256Hex(entry.cacheKey);
      if (key === null) {
        refusals += 1;
        return Object.freeze({
          ok: false,
          verdict: -1,
          diagnostics: Object.freeze([diag("FUNGI-INC-001", "Cannot store entry with invalid cacheKey.")]),
        });
      }
      const wire = serializeEntry(entry);
      const bytes = estimateEntryBytes(wire);
      const boundK3 = incStoreBoundK3(bytes, maxEntryBytes, bytes, maxTotalBytes, outsideCheckoutK3);
      if (boundK3 !== 1) {
        refusals += 1;
        return Object.freeze({
          ok: false,
          verdict: -1,
          diagnostics: Object.freeze([diag("FUNGI-INC-005", "Cache entry exceeds size bounds or outside-checkout policy.")]),
        });
      }

      if (entriesByKey[key] !== undefined) {
        removeKey(key);
      }
      while (order.length >= maxEntries || totalBytes + bytes > maxTotalBytes) {
        if (order.length === 0) {
          break;
        }
        removeKey(order[0]);
        evictions += 1;
      }

      entriesByKey[key] = { wire, bytes };
      order.push(key);
      totalBytes += bytes;

      if (resolvedDir !== null) {
        const p = path.join(resolvedDir, key + ".json");
        const tmp = p + "." + String(process.pid) + "." + crypto.randomBytes(6).toString("hex") + ".tmp";
        fs.writeFileSync(tmp, JSON.stringify(wire, (_k, v) => (typeof v === "bigint" ? { __fungi_bigint: v.toString() } : v)) + "\n", "utf8");
        fs.renameSync(tmp, p);
      }

      return Object.freeze({ ok: true, verdict: 1, bytes, diagnostics: Object.freeze([]) });
    },

    get(cacheKey) {
      const key = normalizeSha256Hex(cacheKey);
      if (key === null) {
        misses += 1;
        return null;
      }
      const rec = entriesByKey[key];
      if (rec !== undefined) {
        return cloneEntry(rec.wire);
      }
      if (resolvedDir !== null) {
        const p = path.join(resolvedDir, key + ".json");
        if (fs.existsSync(p)) {
          try {
            const raw = JSON.parse(fs.readFileSync(p, "utf8"));
            return cloneEntry(raw);
          } catch {
            refusals += 1;
            return null;
          }
        }
      }
      misses += 1;
      return null;
    },

    recordHit() {
      hits += 1;
    },

    recordMiss() {
      misses += 1;
    },

    recordRefusal() {
      refusals += 1;
    },

    stats() {
      return Object.freeze({
        entries: order.length,
        totalBytes,
        maxEntries,
        maxEntryBytes,
        maxTotalBytes,
        outsideCheckoutK3,
        hits,
        misses,
        refusals,
        evictions,
      });
    },

    clear() {
      while (order.length > 0) {
        removeKey(order[0]);
      }
      totalBytes = 0;
    },
  });
}

// --- Selective test rerun planner (Blood #4) ---

export function planSelectiveTestRerun({
  previousFlows = [],
  currentFlows = [],
  testReachability = [],
  cleanParityK3 = 0,
  file = "input.fungi",
} = {}) {
  if (!Array.isArray(previousFlows) || !Array.isArray(currentFlows) || !Array.isArray(testReachability)) {
    return Object.freeze({
      ok: false,
      verdict: -1,
      changedFlows: Object.freeze([]),
      impactedTests: Object.freeze([]),
      skippedTests: Object.freeze([]),
      diagnostics: Object.freeze([diag("FUNGI-INC-001", "Selective test rerun inputs must be arrays.", file)]),
    });
  }

  const prevHashByName = Object.create(null);
  for (let i = 0; i < previousFlows.length; i++) {
    const f = previousFlows[i];
    if (f && typeof f.name === "string" && f.name.length > 0) {
      prevHashByName[f.name] = sha256Hex(canonicalStringify(f));
    }
  }

  const curHashByName = Object.create(null);
  const definedNames = [];
  for (let i = 0; i < currentFlows.length; i++) {
    const f = currentFlows[i];
    if (f && typeof f.name === "string" && f.name.length > 0) {
      curHashByName[f.name] = sha256Hex(canonicalStringify(f));
      definedNames.push(f.name);
    }
  }

  const changedMap = Object.create(null);
  const changedFlows = [];
  for (let i = 0; i < definedNames.length; i++) {
    const name = definedNames[i];
    if (prevHashByName[name] !== curHashByName[name]) {
      changedMap[name] = true;
      changedFlows.push(name);
    }
  }
  const prevNames = Object.keys(prevHashByName);
  let removedChanged = 0;
  for (let i = 0; i < prevNames.length; i++) {
    const name = prevNames[i];
    if (curHashByName[name] === undefined) {
      changedMap[name] = true;
      changedFlows.push(name);
      removedChanged += 1;
    }
  }
  changedFlows.sort();

  const impactedTests = [];
  const skippedTests = [];
  for (let i = 0; i < testReachability.length; i++) {
    const t = testReachability[i];
    if (!t || typeof t.test !== "string" || !Array.isArray(t.reaches)) {
      return Object.freeze({
        ok: false,
        verdict: -1,
        changedFlows: Object.freeze(changedFlows),
        impactedTests: Object.freeze([]),
        skippedTests: Object.freeze([]),
        diagnostics: Object.freeze([diag("FUNGI-INC-001", "Malformed testReachability entry.", file)]),
      });
    }
    let hit = false;
    for (let j = 0; j < t.reaches.length; j++) {
      if (changedMap[t.reaches[j]] === true) {
        hit = true;
        break;
      }
    }
    if (hit) {
      impactedTests.push(t.test);
    } else {
      skippedTests.push(t.test);
    }
  }
  impactedTests.sort();
  skippedTests.sort();

  const totalDefined = definedNames.length + removedChanged;
  const parityK3 = typeof cleanParityK3 === "number" && Number.isInteger(cleanParityK3) ? cleanParityK3 : -1;
  const verdict = incSelectiveTestK3(totalDefined, changedFlows.length, impactedTests.length, parityK3);
  const exit = incExitK3(verdict);

  return Object.freeze({
    ok: exit === 1,
    verdict,
    exit,
    changedFlows: Object.freeze(changedFlows),
    impactedTests: Object.freeze(impactedTests),
    skippedTests: Object.freeze(skippedTests),
    diagnostics: exit === 1
      ? Object.freeze([])
      : Object.freeze([diag("FUNGI-INC-004", "Selective test rerun plan refused due to invalid counts or failed warm-vs-clean parity.", file)]),
  });
}
