// Host adapter for signed revocation-list freshness and rollback protection.
// The checkpoint contains only public registry data and grants no authority.
import fs from "node:fs";
import path from "node:path";
import { createHash, randomBytes } from "node:crypto";

const PINS = Object.freeze({
  "src/revocation_freshness.fungi": "46b6b17aa33776784c3b861bd7436a2732c146966f3e6bef6fed45955e832b42",
  "wasm/revocation_freshness.wat": "b387e326c5ed1099afb0c3ebcd3c7c3a66be3085b2885b1e995d976aa6a2d3b1",
  "wasm/revocation_freshness.wasm": "adffb71492af97b31689e792f449d87000f4c832e4c6472ac51deb9f2d4e9b82",
});

export const REVOCATION_CHECKPOINT = "revocations-checkpoint.json";
export const MAX_REVOCATION_VALIDITY_MS = 30 * 24 * 60 * 60 * 1000;
const FORMAT = "galerina.revocation-checkpoint/v1";

export function loadFreshnessPolicy() {
  let wasm;
  for (const [name, pin] of Object.entries(PINS)) {
    const file = new URL("../" + name, import.meta.url);
    const st = fs.lstatSync(file);
    if (!st.isFile() || st.isSymbolicLink()) throw new Error("revocation freshness policy artifact type");
    const bytes = fs.readFileSync(file);
    if (createHash("sha256").update(bytes).digest("hex") !== pin) throw new Error("revocation freshness policy pin mismatch");
    if (name.endsWith(".wasm")) wasm = bytes;
  }
  if (!wasm) throw new Error("revocation freshness policy is missing");
  const module = new WebAssembly.Module(wasm);
  if (WebAssembly.Module.imports(module).length !== 0) throw new Error("revocation freshness policy imports are forbidden");
  return new WebAssembly.Instance(module, {}).exports;
}

const plain = v => v !== null && typeof v === "object" && !Array.isArray(v);
const fail = message => { throw new Error("revocation registry " + message); };

export function revocationInstant(value) {
  if (typeof value !== "string") fail("has a missing or invalid signed time");
  const n = Date.parse(value);
  if (!Number.isFinite(n) || new Date(n).toISOString() !== value) fail("has a missing or invalid signed time");
  return n;
}

export function revocationEntries(data) {
  if (!plain(data) || !Array.isArray(data.revoked)) fail("contains a malformed revoked array");
  const seen = new Set();
  for (const entry of data.revoked) {
    if (!plain(entry) || typeof entry.keyId !== "string" || !/^[0-9a-f]{16}$/.test(entry.keyId) || seen.has(entry.keyId)) {
      throw new Error("revocation registry contains a malformed or duplicate keyId");
    }
    seen.add(entry.keyId);
  }
  return data.revoked;
}

function stable(v) {
  if (Array.isArray(v)) return "[" + v.map(stable).join(",") + "]";
  if (plain(v)) return "{" + Object.keys(v).sort().map(k => JSON.stringify(k) + ":" + stable(v[k])).join(",") + "}";
  return JSON.stringify(v);
}

export function preservesRevocations(previous, next) {
  const entries = new Map(revocationEntries(next).map(e => [e.keyId, stable(e)]));
  return revocationEntries(previous).every(e => entries.get(e.keyId) === stable(e));
}

export function revocationDigest(data) {
  const { signature, ...body } = data;
  return createHash("sha256").update(stable({ body, signerKeyId: signature?.keyId })).digest("hex");
}

export function assertRevocationFormat(data) {
  if (!plain(data) || data.schemaVersion !== 2) {
    fail("is not a pinned, signed, append-only v2 snapshot; legacy and unknown formats are refused (FUNGI-REVOCATION-FORMAT)");
  }
  const allowed = new Set(["schemaVersion", "appendOnly", "note", "issuedAt", "expiresAt", "sequence", "revoked", "signature"]);
  for (const k of Object.keys(data)) {
    if (!allowed.has(k)) fail("contains an unknown field: " + k);
  }
  if (data.appendOnly !== true) fail("is not a pinned, signed, append-only v2 snapshot");
  if (!Number.isSafeInteger(data.sequence) || data.sequence < 1) fail("has a missing or invalid signed sequence");
  revocationEntries(data);
  return { issued: revocationInstant(data.issuedAt), expires: revocationInstant(data.expiresAt) };
}

export function assertRevocationFreshness(data, now = Date.now()) {
  const { issued, expires } = assertRevocationFormat(data);
  if (!Number.isFinite(now)) fail("cannot determine the current time");
  const policy = loadFreshnessPolicy();
  const started = issued <= now ? 1 : 0;
  const unexpired = now < expires ? 1 : 0;
  const bounded = expires > issued && expires - issued <= MAX_REVOCATION_VALIDITY_MS ? 1 : 0;
  const verdict = policy.revocationFreshnessK3(data.schemaVersion, 1, started, unexpired, bounded);
  if (verdict !== 1) {
    if (!started) fail("is future-dated (FUNGI-REVOCATION-FUTURE)");
    if (!unexpired) fail("is expired (FUNGI-REVOCATION-EXPIRED)");
    fail("has an invalid validity period (FUNGI-REVOCATION-VALIDITY)");
  }
}

function checkpointPath(rootDir) {
  return path.join(fs.realpathSync(path.join(rootDir, "governance")), REVOCATION_CHECKPOINT);
}

function readCheckpoint(file) {
  let st;
  try { st = fs.lstatSync(file); }
  catch (e) {
    if (e.code === "ENOENT") return undefined;
    throw e;
  }
  if (!st.isFile() || st.isSymbolicLink() || st.size > 4 * 1024 * 1024) fail("checkpoint has an invalid file type or size");
  let c;
  try { c = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(fs.readFileSync(file))); }
  catch { fail("checkpoint is unreadable or malformed"); }
  if (!plain(c) || c.schema !== FORMAT || !Number.isSafeInteger(c.sequence) || c.sequence < 1 ||
      typeof c.digest !== "string" || !/^[0-9a-f]{64}$/.test(c.digest) || typeof c.signerKeyId !== "string") {
    fail("checkpoint is unreadable or malformed");
  }
  revocationInstant(c.issuedAt);
  revocationEntries(c);
  return c;
}

export function readRevocationCheckpoint(rootDir) {
  return readCheckpoint(checkpointPath(rootDir));
}

function compare(previous, data) {
  const policy = loadFreshnessPolicy();
  if (previous === undefined) {
    if (policy.revocationSequenceK3(0, 0, 1, 1, 1) !== 1) fail("checkpoint policy refused the first snapshot");
    return;
  }
  const order = data.sequence < previous.sequence ? -1 : data.sequence > previous.sequence ? 1 : 0;
  const identical = revocationDigest(data) === previous.digest ? 1 : 0;
  const preserved = preservesRevocations(previous, data) ? 1 : 0;
  const chronological = revocationInstant(data.issuedAt) >= revocationInstant(previous.issuedAt) ? 1 : 0;
  const verdict = policy.revocationSequenceK3(1, order, identical, preserved, chronological);
  if (verdict !== 1) {
    if (order === -1) fail("was rolled back to an earlier sequence (FUNGI-REVOCATION-ROLLBACK)");
    if (order === 0 && !identical) fail("conflicts with a different list at the same sequence (FUNGI-REVOCATION-CONFLICT)");
    if (!preserved) fail("removed or changed an earlier revocation (FUNGI-REVOCATION-REMOVED)");
    fail("issuance time moved backwards (FUNGI-REVOCATION-ROLLBACK)");
  }
}

const pause = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

export function checkAndRecordRevocationCheckpoint(rootDir, data) {
  assertRevocationFreshness(data);
  const file = checkpointPath(rootDir);
  const lock = file + ".lock";
  let fd;
  const deadline = Date.now() + 3000;
  while (fd === undefined) {
    try { fd = fs.openSync(lock, "wx", 0o600); }
    catch (e) {
      if (e.code !== "EEXIST" && !(process.platform === "win32" && e.code === "EPERM")) throw e;
      if (Date.now() >= deadline) fail("checkpoint is locked; refusing to continue");
      pause(10);
    }
  }
  let temp;
  try {
    assertRevocationFreshness(data);
    const previous = readCheckpoint(file);
    compare(previous, data);
    if (previous !== undefined && previous.sequence === data.sequence) return;
    const next = {
      schema: FORMAT,
      sequence: data.sequence,
      issuedAt: data.issuedAt,
      digest: revocationDigest(data),
      signerKeyId: data.signature.keyId,
      revoked: data.revoked,
    };
    temp = file + "." + randomBytes(8).toString("hex") + ".tmp";
    const out = fs.openSync(temp, "wx", 0o600);
    try {
      fs.writeFileSync(out, JSON.stringify(next, null, 2) + "\n");
      fs.fsyncSync(out);
    } finally { fs.closeSync(out); }
    fs.renameSync(temp, file);
    temp = undefined;
  } finally {
    if (temp !== undefined) fs.rmSync(temp, { force: true });
    fs.closeSync(fd);
    fs.unlinkSync(lock);
  }
}
