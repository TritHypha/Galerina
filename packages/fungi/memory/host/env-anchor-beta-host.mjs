// ENV-ANCHOR-BETA host shim (RD-1413 critical path; gcw-k3u109, 2026-10-26). NON_AUTHORIZING until merged.
// Beta secrets (Phillip 2026-10-25 14:06 GMT): ONE plain deployment .env, read ONCE at startup, exposed only
// through the SecretsProvider port shape (has / use / revocationEpoch). .env.spore is post-beta.
// This file only turns bytes into Int facts and holds the decoded values. Every admit/refuse decision is the
// return code of the native flows envFileAdmit, envKeyAdmit, envAadAdmit and envSecretAccess, taken from ONE
// pinned WebAssembly build of packages/fungi/memory/src/{c-boundary,release-commit-point,secrets-provider-port,
// env-anchor-beta}.fungi (host/env-anchor-beta.wasm), sha256-verified and instantiated with no imports.
// Zero-trust choices (rejected options in ENVANCHOR-redtest-plan-469e6f49-20261025.md, k3u108/k3u109 addenda):
//  - no ambient environment source and no command-line source: argv arrives as data and any manifest name in it
//    refuses 182 before the file is touched (rejected: fall back to the ambient environment for a missing key).
//  - the manifest is exactly { name, hexBytes } per entry; any other field (a default) refuses 111.
//  - the worse of the caller's typed mode and this shim's descriptor check wins; a non-regular file or a link refuses.
//  - undeclared key NAMES are never echoed (a mistyped line could put a value in the name position).
//  - errors carry { code, key, rule } only, never a value, a prefix or a line; the file buffer is zeroed.
//  - a fault (probe true OR probe throws) latches for the process lifetime and advances the epoch once.
//  - any return code outside the closed set refuses 111 (rejected: trust the asset's range).
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { close, constants, fstat, open, read, readFileSync } from "node:fs";
import { isUtf8 } from "node:buffer";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const ENV_ANCHOR_BETA_WASM_SHA256 = "f87b2ad4924db3bddee0c7b6f2ccd7ccbafd68e4d81e0cf226638f7197d5b1c4";
const ASSET = join(dirname(fileURLToPath(import.meta.url)), "env-anchor-beta.wasm");
const FLOWS = Object.freeze(["envFileAdmit", "envKeyAdmit", "envAadAdmit", "envSecretAccess"]);
const ENV_MODE_SHA256 = "71b92b6e6f9b509c840d64b8d68ee5b91a97ce5ed2ea354b14847fbffc2c6b7a";
const ENV_MODE_ASSET = join(dirname(fileURLToPath(import.meta.url)), "..", "wasm", "env_mode.wasm");
function loadEnvMode() {
  try {
    const bytes = new Uint8Array(readFileSync(ENV_MODE_ASSET));
    if (bytes.length !== 313) return false;
    if (createHash("sha256").update(bytes).digest("hex") !== ENV_MODE_SHA256) return false;
    if (!WebAssembly.validate(bytes)) return false;
    const module = new WebAssembly.Module(bytes);
    if (WebAssembly.Module.imports(module).length !== 0) return false;
    return new WebAssembly.Instance(module).exports;
  } catch {
    return false;
  }
}
const envModeGate = loadEnvMode();
const HEX_DIGEST_SHA256 = "7af8e7c849c5a19a6222aaf8614326581c235800f7c17e350a289a6229140c18";
const HEX_DIGEST_ASSET = join(dirname(fileURLToPath(import.meta.url)), "..", "wasm", "hex_digest.wasm");
const ENV_LINE_SHA256 = "b94d87ae8820a64a2e370050306830952b34e9524890414336f7a6b7ffc0afa0";
const ENV_LINE_ASSET = join(dirname(fileURLToPath(import.meta.url)), "..", "wasm", "env_line_classifier.wasm");
function loadPinnedWasm(assetPath, expectedSize, expectedSha) {
  try {
    const bytes = new Uint8Array(readFileSync(assetPath));
    if (bytes.length !== expectedSize) return false;
    if (createHash("sha256").update(bytes).digest("hex") !== expectedSha) return false;
    if (!WebAssembly.validate(bytes)) return false;
    const module = new WebAssembly.Module(bytes);
    if (WebAssembly.Module.imports(module).length !== 0) return false;
    return new WebAssembly.Instance(module).exports;
  } catch {
    return false;
  }
}
const hexDigestGate = loadPinnedWasm(HEX_DIGEST_ASSET, 1172, HEX_DIGEST_SHA256);
const envLineGate = loadPinnedWasm(ENV_LINE_ASSET, 1430, ENV_LINE_SHA256);
function isValidManifestName(name) {
  if (!envLineGate || typeof name !== "string") return false;
  const buf = Buffer.from(name, "utf8");
  if (buf.length < 1 || buf.length > 64) return false;
  const mem = new Uint8Array(envLineGate.memory.buffer);
  mem.set(buf, 0);
  const ok = envLineGate.isValidManifestNameK3(0, buf.length) === 1;
  mem.fill(0, 0, buf.length);
  return ok;
}
function classifyEnvLineRaw(raw) {
  if (!envLineGate || typeof raw !== "string") return { kind: -1 };
  const buf = Buffer.from(raw, "utf8");
  if (buf.length > FILE_CAP) {
    buf.fill(0);
    return { kind: -1 };
  }
  const mem = new Uint8Array(envLineGate.memory.buffer);
  try {
    mem.set(buf, 0);
    const kind = envLineGate.classifyEnvLine(0, buf.length);
    if (kind !== 2) return { kind };
    const eqIdx = envLineGate.envLineEqIndex(0, buf.length);
    if (eqIdx < 1) return { kind: -1 };
    const effLen = buf.length > 0 && buf[buf.length - 1] === 13 ? buf.length - 1 : buf.length;
    return {
      kind: 2,
      key: buf.subarray(0, eqIdx).toString("utf8"),
      value: buf.subarray(eqIdx + 1, effLen).toString("utf8"),
    };
  } finally {
    mem.fill(0, 0, buf.length);
    buf.fill(0);
  }
}
function isValidHexSecret(val, expectedBytes) {
  if (!hexDigestGate || typeof val !== "string") return false;
  const buf = Buffer.from(val, "utf8");
  const mem = new Uint8Array(hexDigestGate.memory.buffer);
  if (buf.length > mem.length) {
    buf.fill(0);
    return false;
  }
  try {
    mem.set(buf, 0);
    return hexDigestGate.isHexBytesK3(0, buf.length, expectedBytes) === 1;
  } finally {
    mem.fill(0, 0, buf.length);
    buf.fill(0);
  }
}
function eqSha256Hex(a, b) {
  if (!hexDigestGate || typeof a !== "string" || typeof b !== "string") return -1;
  const ab = Buffer.from(a, "utf8");
  const bb = Buffer.from(b, "utf8");
  if (ab.length > 128 || bb.length > 128) return -1;
  const mem = new Uint8Array(hexDigestGate.memory.buffer);
  mem.set(ab, 0);
  mem.set(bb, 128);
  const verdict = hexDigestGate.eqSha256HexK3(0, ab.length, 128, bb.length);
  mem.fill(0, 0, ab.length);
  mem.fill(0, 128, 128 + bb.length);
  return verdict;
}
const RULES = Object.freeze({
  100: "admit", 110: "foreign_raw", 111: "unlisted", 112: "undeclared", 119: "provider_absent",
  175: "missing", 176: "empty", 177: "malformed", 178: "duplicate", 179: "unknown_key",
  180: "mode_open", 181: "mode_unknown", 182: "argv_source", 183: "aad_mismatch", 184: "provider_faulted",
});
const FILE_CAP = 65536;
const AUDIT_CAP = 1024;
// Key-name and .env line grammar are enforced in pinned zero-import env_line_classifier.wasm.
const OPTION_KEYS = Object.freeze(["argv", "envPath", "faultProbe", "manifest", "modeClass"]);

export class EnvAnchorRefused extends Error {
  get exit() { return -1; }
  get evidence() { return this.code === 181 ? 0 : -1; }
  constructor(code, key, rule) {
    super("EnvAnchorRefused " + String(code) + " " + String(rule));
    this.code = code;
    this.key = key;
    this.rule = rule;
    Object.freeze(this);
  }
}
EnvAnchorRefused.prototype.name = "EnvAnchorRefused";

function refuse(code, key) {
  const c = Object.prototype.hasOwnProperty.call(RULES, code) && code !== 100 ? code : 111;
  throw new EnvAnchorRefused(c, typeof key === "string" ? key : "", RULES[c]);
}

function native() {
  const bytes = new Uint8Array(readFileSync(ASSET));
  if (eqSha256Hex(createHash("sha256").update(bytes).digest("hex"), ENV_ANCHOR_BETA_WASM_SHA256) !== 1) {
    refuse(111, "");
  }
  const mod = new WebAssembly.Module(bytes);
  if (WebAssembly.Module.imports(mod).length !== 0) {
    refuse(111, "");
  }
  const x = new WebAssembly.Instance(mod, {}).exports;
  for (const f of FLOWS) {
    if (typeof x[f] !== "function") {
      refuse(111, "");
    }
  }
  return Object.freeze({ envFileAdmit: x.envFileAdmit, envKeyAdmit: x.envKeyAdmit, envAadAdmit: x.envAadAdmit, envSecretAccess: x.envSecretAccess });
}

// Every input is a bounded Int tagged class 0; anything else is passed through so the native flow refuses it.
function decide(flow, args) {
  if (!args.every(a => Number.isSafeInteger(a) && a >= -2147483648 && a <= 2147483647)) return 111;
  const v = native()[flow](...args);
  return Object.prototype.hasOwnProperty.call(RULES, v) ? v : 111;
}

function checkOptions(opts) {
  if (opts === null || typeof opts !== "object" || Array.isArray(opts)) refuse(111, "");
  const keys = Object.keys(opts).sort();
  if (keys.length !== OPTION_KEYS.length || keys.some((k, i) => k !== OPTION_KEYS[i])) refuse(111, "");
  if (typeof opts.envPath !== "string" || opts.envPath.length === 0) refuse(111, "");
  if (!Array.isArray(opts.argv) || opts.argv.some((a) => typeof a !== "string")) refuse(111, "");
  if (![0, 1, 2].includes(opts.modeClass)) return refuse(111, "");
  if (typeof opts.faultProbe !== "function") refuse(111, "");
  const m = opts.manifest;
  if (!Array.isArray(m) || m.length === 0 || m.length > 256) refuse(111, "");
  const names = new Set();
  const out = [];
  for (const e of m) {
    if (e === null || typeof e !== "object") refuse(111, "");
    const ek = Object.keys(e).sort();
    if (ek.length !== 2 || ek[0] !== "hexBytes" || ek[1] !== "name") refuse(111, "");
    if (typeof e.name !== "string" || isValidManifestName(e.name) !== true || names.has(e.name)) refuse(111, "");
    if (!Number.isSafeInteger(e.hexBytes) || e.hexBytes < 1 || e.hexBytes > 4096) refuse(111, "");
    names.add(e.name);
    out.push(Object.freeze({ name: e.name, hexBytes: e.hexBytes }));
  }
  return Object.freeze(out);
}

// 0 owner-only, 1 excessive access, 2 UNKNOWN. Never infer a Windows
// security descriptor from the emulated POSIX permission bits.
function ownMode(st) {
  if (!envModeGate) return 2;
  const isLinux = process.platform === "linux" ? 1 : 0;
  const hasEuid = typeof process.geteuid === "function" ? 1 : 0;
  const isFile = st.isFile() ? 1 : 0;
  const nlinkOne = st.nlink === 1 ? 1 : 0;
  const uidSafe = Number.isSafeInteger(st.uid) ? 1 : 0;
  const modeSafe = Number.isSafeInteger(st.mode) ? 1 : 0;
  const uidMatches = hasEuid === 1 && st.uid === process.geteuid() ? 1 : 0;
  const groupOtherClear = modeSafe === 1 && (st.mode & 0o077) === 0 ? 1 : 0;
  return envModeGate.envOwnModeClass(isLinux, hasEuid, isFile, nlinkOne, uidSafe, modeSafe, uidMatches, groupOtherClear);
}

// Bind the metadata and one bounded read to the same non-following descriptor.
// On timeout withhold immediately. Late callbacks close and discard their data.
function readOwnFile(path, caller) {
  const unavailable = Object.freeze({ mode: 2 });
  if (process.platform !== "linux" || typeof process.geteuid !== "function" ||
      typeof constants.O_NOFOLLOW !== "number" || path.includes("\u0000")) return unavailable;
  return new Promise(resolve => {
    let expired = false;
    const timer = setTimeout(() => {
      expired = true;
      return resolve(unavailable);
    }, 2000);
    const finish = result => {
      clearTimeout(timer);
      if (expired) {
        result.buf?.fill(0);
        return resolve(unavailable);
      }
      return resolve(result);
    };
    return open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK, (error, fd) => {
      if (error) return finish(unavailable);
      const release = result => close(fd, fault => {
        if (!fault) return finish(result);
        result.buf?.fill(0);
        return finish(unavailable);
      });
      if (expired) return release(unavailable);
      return fstat(fd, (failure, st) => {
        if (failure || expired) return release(unavailable);
        const mode = worseMode(caller, ownMode(st));
        if (mode !== 0) return release({ mode });
        if (!Number.isSafeInteger(st.size) || st.size < 0 || st.size > FILE_CAP) return release({ mode, malformed: true });
        const bytes = Buffer.alloc(st.size + 1);
        return read(fd, bytes, 0, bytes.length, 0, (fault, count) => {
          if (fault || expired || count !== st.size) {
            bytes.fill(0);
            return release(unavailable);
          }
          return fstat(fd, (changed, after) => {
            if (changed || expired || ownMode(after) !== 0 || after.size !== st.size ||
                after.ctimeMs !== st.ctimeMs || after.mtimeMs !== st.mtimeMs) {
              bytes.fill(0);
              return release(unavailable);
            }
            return release({ mode, buf: bytes.subarray(0, count) });
          });
        });
      });
    });
  });
}

function worseMode(caller, own) {
  if (!envModeGate) return 2;
  if (!Number.isSafeInteger(caller) || caller < -2147483648 || caller > 2147483647) return caller;
  if (!Number.isSafeInteger(own) || own < -2147483648 || own > 2147483647) return 2;
  return envModeGate.envWorseModeClass(caller, own);
}

export async function loadEnvAnchorBeta(opts) {
  const manifest = checkOptions(opts);
  native();
  const declared = new Set(manifest.map((e) => e.name));
  // Command-line source first: any declared name in argv refuses 182 before the file is examined.
  const fromArgv = opts.argv.some((a) => manifest.some((e) => a.includes(e.name))) ? 1 : 0;
  if (fromArgv === 1) {
    refuse(decide("envFileAdmit", [0, 1, 0, opts.modeClass, 0, 0]), "");
  }
  const caller = opts.modeClass;
  const probe = opts.faultProbe;
  const file = await readOwnFile(opts.envPath, caller);
  const mode = worseMode(caller, file.mode);
  if (mode !== 0) return refuse(decide("envFileAdmit", [0, 0, 0, mode, 0, 0]), "");
  if (file.malformed) return refuse(111, "");
  const { buf } = file;
  if (!isUtf8(buf)) {
    buf.fill(0);
    return refuse(111, "");
  }
  const text = buf.toString("utf8");
  buf.fill(0);
  const occ = new Map();
  let unknownCount = 0;
  for (const raw of text.split("\n")) {
    const parsedLine = classifyEnvLineRaw(raw);
    if (parsedLine.kind === 0 || parsedLine.kind === 1) continue;
    if (parsedLine.kind !== 2) return refuse(111, "");
    if (!declared.has(parsedLine.key)) {
      unknownCount = unknownCount + 1;
      continue;
    }
    const list = occ.get(parsedLine.key) || [];
    list.push(parsedLine.value);
    occ.set(parsedLine.key, list);
  }
  const fileVerdict = decide("envFileAdmit", [0, 0, 0, 0, 0, unknownCount]);
  if (fileVerdict !== 100) {
    refuse(fileVerdict, "");
  }
  const values = new Map();
  for (const e of manifest) {
    const list = occ.get(e.name) || [];
    const v = list.length === 1 ? list[0] : "";
    const empty = list.length === 1 && v.length === 0 ? 1 : 0;
    const formatOk = list.length === 1 && isValidHexSecret(v, e.hexBytes) ? 1 : 0;
    const verdict = decide("envKeyAdmit", [0, list.length, 0, empty, 0, formatOk]);
    if (verdict !== 100) {
      for (const b of values.values()) b.fill(0);
      refuse(verdict, e.name);
    }
    values.set(e.name, Uint8Array.from(Buffer.from(v, "hex")));
  }
  occ.clear();
  return buildProvider(values, probe);
}

// AEAD additional data must bind purpose AND root (EA-R10). The wrap path calls this before sealing.
export function admitAad(purposeMatch, rootMatch) {
  const verdict = decide("envAadAdmit", [0, purposeMatch, 0, rootMatch]);
  if (verdict !== 100) refuse(verdict, "");
  return true;
}

// EA-R10 AEAD binding (gcw-k3u110). AAD = tag 0x00 u32be(len purpose) purpose u32be(len root) root: length-prefixed
// so no two (purpose, root) pairs share an AAD. AES-256-GCM, fresh random 12-byte nonce per seal, 16-byte tag pinned.
// Key 32 bytes, nonce 12, tag 16, purpose/root in a closed lower-case alphabet; anything else refuses 111.
// A GCM failure on open (other purpose, other root, any touched byte) is mapped by the native envAadAdmit flow (183).
const AAD_TAG = "galerina.env-anchor-beta.aad.v1";
const BIND_RE = /^[a-z0-9][a-z0-9._:-]{0,127}$/;

function bytesOf(x, n) {
  if (!(x instanceof Uint8Array) || (n !== undefined && x.length !== n)) refuse(111, "");
  return x;
}

function bindingOf(v) {
  if (typeof v !== "string" || BIND_RE.test(v) !== true) refuse(111, "");
  return Buffer.from(v, "utf8");
}

function u32(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  return b;
}

export function boundAad(purpose, rootId) {
  const p = bindingOf(purpose);
  const r = bindingOf(rootId);
  return new Uint8Array(Buffer.concat([Buffer.from(AAD_TAG, "utf8"), Buffer.from([0]), u32(p.length), p, u32(r.length), r]));
}

export function sealBound(key, purpose, rootId, plaintext) {
  bytesOf(key, 32);
  bytesOf(plaintext);
  const aad = boundAad(purpose, rootId);
  admitAad(1, 1);
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key, iv, { authTagLength: 16 });
  c.setAAD(aad);
  const ct = Buffer.concat([c.update(plaintext), c.final()]);
  return Object.freeze({ iv: new Uint8Array(iv), ct: new Uint8Array(ct), tag: new Uint8Array(c.getAuthTag()) });
}

export function openBound(key, purpose, rootId, sealed) {
  bytesOf(key, 32);
  if (sealed === null || typeof sealed !== "object" || Array.isArray(sealed)) refuse(111, "");
  const ks = Object.keys(sealed).sort();
  if (ks.length !== 3 || ks[0] !== "ct" || ks[1] !== "iv" || ks[2] !== "tag") refuse(111, "");
  bytesOf(sealed.iv, 12);
  bytesOf(sealed.tag, 16);
  bytesOf(sealed.ct);
  const aad = boundAad(purpose, rootId);
  let out = null;
  try {
    const d = createDecipheriv("aes-256-gcm", key, sealed.iv, { authTagLength: 16 });
    d.setAAD(aad);
    d.setAuthTag(sealed.tag);
    out = Buffer.concat([d.update(sealed.ct), d.final()]);
  } catch {
    out = null;
  }
  const ok = out === null ? 0 : 1;
  try {
    admitAad(ok, ok);
  } catch (e) {
    if (out !== null) out.fill(0);
    throw e;
  }
  const view = new Uint8Array(out);
  out.fill(0);
  return view;
}

function buildProvider(values, faultProbe) {
  let latched = false;
  let present = true;
  let epoch = 0;
  const audit = [];
  let dropped = 0;
  function note(ev) {
    if (audit.length < AUDIT_CAP) audit.push(Object.freeze(ev));
    else dropped = dropped + 1;
  }
  function probe() {
    let f = true;
    try {
      f = faultProbe() !== false;
    } catch {
      f = true;
    }
    if (f && !latched) {
      latched = true;
      epoch = epoch + 1;
      for (const b of values.values()) b.fill(0);
      note({ event: "fault_latched", epoch });
    }
  }
  function verdict(name) {
    probe();
    const declared = typeof name === "string" && values.has(name) ? 1 : 0;
    return decide("envSecretAccess", [0, latched ? 1 : 0, 0, declared, 0, present ? 1 : 0]);
  }
  note({ event: "boot_admit", keys: values.size, epoch });
  const provider = Object.freeze({
    has(name) {
      return verdict(name) === 100;
    },
    use(name, fn) {
      const v = verdict(name);
      note({ event: "use", verdict: v });
      if (v !== 100 || typeof fn !== "function") return;
      const view = Uint8Array.from(values.get(name));
      try {
        fn(view);
      } finally {
        view.fill(0);
      }
    },
    revocationEpoch() {
      probe();
      return epoch;
    },
    dispose() {
      if (present) {
        present = false;
        epoch = epoch + 1;
        for (const b of values.values()) b.fill(0);
        note({ event: "disposed", epoch });
      }
    },
  });
  return Object.freeze({
    provider,
    auditEvents() {
      return Object.freeze(audit.slice().concat(dropped > 0 ? [Object.freeze({ event: "audit_dropped", count: dropped })] : []));
    },
  });
}
