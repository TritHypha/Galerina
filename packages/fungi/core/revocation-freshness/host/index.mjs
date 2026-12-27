// Host adapter for signed revocation-list freshness and rollback protection.
// The checkpoint contains only public registry data and grants no authority.
import fs from "node:fs";
import path from "node:path";
import { createHash, randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import { loadRenewalDelegation, loadRenewalDenials, renewalHash } from "./delegation.mjs";

const PINS = Object.freeze({
  "src/revocation_freshness.fungi": "fa0fd1047039a6f947df18c294f61f8888e15447621fe95c618eb1e08b2034bb",
  "wasm/revocation_freshness.wat": "06828eb7d86c3387b321c01e01fd3cae5b11638602b8a18326891c0b2c260537",
  "wasm/revocation_freshness.wasm": "3c8afe5505afaf49b028e75ba21ee03dff13e60602e3373e3b318abb139c1d17",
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
  const allowed = new Set(["schemaVersion", "appendOnly", "note", "issuedAt", "expiresAt", "sequence", "revoked", "signature", "renewalDelegation"]);
  for (const k of Object.keys(data)) {
    if (!allowed.has(k)) fail("contains an unknown field: " + k);
  }
  if (data.appendOnly !== true) fail("is not a pinned, signed, append-only v2 snapshot");
  if (Object.hasOwn(data, "renewalDelegation") &&
      (typeof data.renewalDelegation !== "string" || !/^[0-9a-f]{64}$/.test(data.renewalDelegation))) {
    fail("has an invalid renewal delegation reference");
  }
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

const IMAGE_CHECKPOINT_CONFIG = new URL("../checkpoint-location.json", import.meta.url);

function present(file) {
  try { fs.lstatSync(file); return true; }
  catch (e) { if (e.code === "ENOENT") return false; throw e; }
}

function within(parent, child) {
  const rel = path.relative(parent, child);
  return rel === "" || (!rel.startsWith(".." + path.sep) && rel !== ".." && !path.isAbsolute(rel));
}

function protectedStat(file, directory) {
  let st;
  try { st = fs.lstatSync(file); }
  catch (e) {
    if (e.code === "ENOENT") fail("protected checkpoint storage is missing (FUNGI-REVOCATION-CHECKPOINT)");
    throw e;
  }
  if (st.isSymbolicLink() || (directory ? !st.isDirectory() : !st.isFile())) {
    fail("protected checkpoint storage has an invalid file type (FUNGI-REVOCATION-CHECKPOINT)");
  }
  if (process.platform !== "win32") {
    const uid = process.getuid();
    if (st.uid !== uid || (st.mode & 0o077) !== 0) {
      fail("protected checkpoint storage must be owned by the current user and inaccessible to other users (FUNGI-REVOCATION-CHECKPOINT)");
    }
  }
  return st;
}

export function revocationCheckpointLocation(rootDir) {
  const governance = fs.realpathSync(path.join(rootDir, "governance"));
  let configured;
  const imageConfig = fileURLToPath(IMAGE_CHECKPOINT_CONFIG);
  if (present(imageConfig)) {
    const st = fs.lstatSync(imageConfig);
    if (!st.isFile() || st.isSymbolicLink()) fail("checkpoint location configuration is invalid");
    const c = JSON.parse(fs.readFileSync(imageConfig, "utf8"));
    if (!plain(c) || Object.keys(c).length !== 1 || typeof c.directory !== "string") {
      fail("checkpoint location configuration is invalid");
    }
    configured = c.directory;
  }
  const env = process.env.GALERINA_REVOCATION_CHECKPOINT_DIR;
  if (env !== undefined) {
    if (env.length === 0) fail("checkpoint directory configuration is empty");
    if (configured !== undefined && env !== configured) fail("checkpoint directory configuration conflicts with the image");
    configured = env;
  }
  if (configured === undefined) {
    return { file: path.join(governance, REVOCATION_CHECKPOINT), external: false };
  }
  if (!path.isAbsolute(configured)) fail("checkpoint directory must be an absolute path");
  protectedStat(configured, true);
  const directory = fs.realpathSync(configured);
  const root = fs.realpathSync(rootDir);
  if (within(governance, directory) || within(root, directory)) {
    fail("protected checkpoint directory must be outside the project and its governance directory");
  }
  return { file: path.join(directory, REVOCATION_CHECKPOINT), external: true };
}

function checkpointPath(rootDir) {
  return revocationCheckpointLocation(rootDir).file;
}

function markerPath(file) {
  return file + ".initialized";
}

function checkCheckpointPresence(location, initializing = false) {
  const exists = present(location.file);
  const marker = markerPath(location.file);
  const marked = present(marker);
  if (marked) {
    const st = fs.lstatSync(marker);
    if (!st.isFile() || st.isSymbolicLink()) fail("checkpoint initialization marker is invalid");
  }
  if (location.external && exists) protectedStat(location.file, false);
  const required = marked || (location.external && !initializing);
  const verdict = loadFreshnessPolicy().revocationCheckpointK3(exists ? 1 : 0, required ? 1 : 0);
  if (verdict !== 1) fail("checkpoint is missing; refusing to reset rollback protection (FUNGI-REVOCATION-CHECKPOINT)");
}

function writeMarker(file) {
  const marker = markerPath(file);
  if (present(marker)) return;
  const fd = fs.openSync(marker, "wx", 0o600);
  try {
    fs.writeFileSync(fd, "galerina.revocation-checkpoint.initialized/v1\n");
    fs.fsyncSync(fd);
  } finally { fs.closeSync(fd); }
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
  if (c.deniedIssuers !== undefined &&
      (!Array.isArray(c.deniedIssuers) || c.deniedIssuers.some(id => typeof id !== "string" || !/^[0-9a-f]{16}$/.test(id)))) {
    fail("checkpoint is unreadable or malformed");
  }
  if (c.renewalIssuers !== undefined &&
      (!Array.isArray(c.renewalIssuers) || c.renewalIssuers.some(id => typeof id !== "string" || !/^[0-9a-f]{16}$/.test(id)))) {
    fail("checkpoint is unreadable or malformed");
  }
  if (c.delegation !== undefined &&
      (!plain(c.delegation) || !Number.isSafeInteger(c.delegation.serial) || c.delegation.serial < 1 ||
       typeof c.delegation.digest !== "string" || !/^[0-9a-f]{64}$/.test(c.delegation.digest))) {
    fail("checkpoint is unreadable or malformed");
  }
  if (c.denials !== undefined &&
      (!plain(c.denials) || !Number.isSafeInteger(c.denials.serial) || c.denials.serial < 1 ||
       typeof c.denials.digest !== "string" || !/^[0-9a-f]{64}$/.test(c.denials.digest))) {
    fail("checkpoint is unreadable or malformed");
  }
  return c;
}

export function readRevocationCheckpoint(rootDir) {
  const location = revocationCheckpointLocation(rootDir);
  checkCheckpointPresence(location);
  return readCheckpoint(location.file);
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

function atomicWrite(file, value) {
  const temp = file + "." + randomBytes(8).toString("hex") + ".tmp";
  try {
    const out = fs.openSync(temp, "wx", 0o600);
    try {
      fs.writeFileSync(out, JSON.stringify(value, null, 2) + "\n");
      fs.fsyncSync(out);
    } finally { fs.closeSync(out); }
    fs.renameSync(temp, file);
  } finally {
    fs.rmSync(temp, { force: true });
  }
}

function renewalState(rootDir, previous, data) {
  const denied = new Set(previous?.deniedIssuers ?? []);
  const issuers = new Set(previous?.renewalIssuers ?? []);
  let delegation = previous?.delegation;
  let denialsState = previous?.denials;

  const notice = loadRenewalDenials(rootDir);
  if (notice !== undefined) {
    const digest = renewalHash(notice);
    if (denialsState !== undefined) {
      if (notice.serial < denialsState.serial ||
          (notice.serial === denialsState.serial && digest !== denialsState.digest)) {
        fail("renewal denial notice was rolled back or conflicts (FUNGI-REVOCATION-ROLLBACK)");
      }
    }
    for (const e of notice.denied) denied.add(e.keyId);
    denialsState = { serial: notice.serial, digest };
  } else if (denialsState !== undefined) {
    fail("recorded renewal denial notice is missing (FUNGI-REVOCATION-ISSUER)");
  }

  if (data.renewalDelegation !== undefined) {
    const loaded = loadRenewalDelegation(rootDir);
    if (!loaded || loaded.digest !== data.renewalDelegation) fail("renewal delegation is missing or changed");
    const d = loaded.delegation;
    if (delegation !== undefined) {
      if (d.serial < delegation.serial || (d.serial === delegation.serial && loaded.digest !== delegation.digest)) {
        fail("renewal delegation was rolled back or conflicts (FUNGI-REVOCATION-ROLLBACK)");
      }
    }
    delegation = { serial: d.serial, digest: loaded.digest };
    issuers.add(d.issuer.keyId);
  } else {
    // A root-signed list may revoke a renewal issuer. Record that issuer even
    // when this verifier has not yet seen one of its delegated lists.
    try {
      const loaded = loadRenewalDelegation(rootDir);
      if (loaded) {
        const d = loaded.delegation;
        if (delegation === undefined || d.serial > delegation.serial) {
          delegation = { serial: d.serial, digest: loaded.digest };
        }
        issuers.add(d.issuer.keyId);
      }
    } catch {
      // Root authority does not depend on a delegated issuer or its delegation.
      // Previously recorded issuer identities remain in the checkpoint.
    }
  }

  for (const e of data.revoked) {
    if (issuers.has(e.keyId)) denied.add(e.keyId);
  }
  return {
    ...(delegation !== undefined ? { delegation } : {}),
    ...(denialsState !== undefined ? { denials: denialsState } : {}),
    ...(issuers.size ? { renewalIssuers: [...issuers].sort() } : {}),
    ...(denied.size ? { deniedIssuers: [...denied].sort() } : {}),
  };
}

function record(rootDir, data, initializing) {
  assertRevocationFreshness(data);
  const location = revocationCheckpointLocation(rootDir);
  const file = location.file;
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
  try {
    assertRevocationFreshness(data);
    checkCheckpointPresence(location, initializing);
    let previous = readCheckpoint(file);
    if (initializing) {
      if (!location.external) fail("explicit checkpoint initialization requires an external checkpoint directory");
      if (previous !== undefined) fail("checkpoint is already initialized");
      const local = path.join(fs.realpathSync(path.join(rootDir, "governance")), REVOCATION_CHECKPOINT);
      const localLocation = { file: local, external: false };
      checkCheckpointPresence(localLocation);
      previous = readCheckpoint(local);
    }

    const state = renewalState(rootDir, previous, data);

    // Persist authenticated root denials even when they cause this list to be refused.
    if (previous !== undefined && !initializing) {
      const denied = new Set(state.deniedIssuers ?? []);
      if (data.renewalDelegation !== undefined && denied.has(data.signature.keyId)) {
        const persisted = {
          ...previous,
          ...(state.denials !== undefined ? { denials: state.denials } : {}),
          deniedIssuers: [...new Set([
            ...(previous.deniedIssuers ?? []),
            ...(loadRenewalDenials(rootDir)?.denied ?? []).map(e => e.keyId),
          ])].sort(),
        };
        if (stable(persisted) !== stable(previous)) atomicWrite(file, persisted);
        writeMarker(file);
        fail("renewal issuer is REVOKED (FUNGI-REVOCATION-ISSUER)");
      }
    }

    compare(previous, data);
    if (data.renewalDelegation !== undefined && (state.deniedIssuers ?? []).includes(data.signature.keyId)) {
      fail("renewal issuer is REVOKED (FUNGI-REVOCATION-ISSUER)");
    }
    const next = {
      schema: FORMAT,
      sequence: data.sequence,
      issuedAt: data.issuedAt,
      digest: revocationDigest(data),
      signerKeyId: data.signature.keyId,
      revoked: data.revoked,
      ...state,
    };
    if (initializing || previous === undefined || stable(previous) !== stable(next)) atomicWrite(file, next);
    writeMarker(file);
  } finally {
    fs.closeSync(fd);
    fs.unlinkSync(lock);
  }
}

export function checkAndRecordRevocationCheckpoint(rootDir, data) {
  return record(rootDir, data, false);
}

export function initializeExternalRevocationCheckpoint(rootDir, data) {
  return record(rootDir, data, true);
}

// Record an independent root denial even if the currently installed delegated
// list is consequently refused. This function never creates a checkpoint.
export function recordRenewalDenials(rootDir) {
  const notice = loadRenewalDenials(rootDir);
  if (notice === undefined) return;
  const location = revocationCheckpointLocation(rootDir);
  const file = location.file;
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
  try {
    checkCheckpointPresence(location);
    const previous = readCheckpoint(file);
    if (previous === undefined) return;
    const digest = renewalHash(notice);
    if (previous.denials !== undefined &&
        (notice.serial < previous.denials.serial ||
         (notice.serial === previous.denials.serial && digest !== previous.denials.digest))) {
      fail("renewal denial notice was rolled back or conflicts (FUNGI-REVOCATION-ROLLBACK)");
    }
    const next = {
      ...previous,
      denials: { serial: notice.serial, digest },
      deniedIssuers: [...new Set([...(previous.deniedIssuers ?? []), ...notice.denied.map(e => e.keyId)])].sort(),
    };
    if (stable(previous) !== stable(next)) atomicWrite(file, next);
    writeMarker(file);
  } finally {
    fs.closeSync(fd);
    fs.unlinkSync(lock);
  }
}
