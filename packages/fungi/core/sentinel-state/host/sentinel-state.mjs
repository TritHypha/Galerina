// sentinel-state.mjs — thin ESM host adapter for Galerina Sentinel State (LSS).
//
// All serializer key-custody/integrity, atomic-writer naming/containment/file-safety,
// and cold-boot checkpoint/restore/rollback-floor verdicts execute inside the compiled
// zero-import .wasm modules built from packages/fungi/core/sentinel-state/src/*.fungi.
// This host adapter owns only the bounded host floor: HMAC-SHA256 crypto, fs I/O,
// JSON serialization/parsing, and JS Error instantiation.

import { createHmac, timingSafeEqual } from "node:crypto";
import {
  closeSync,
  constants,
  fstatSync,
  fsyncSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  readSync,
  renameSync,
  unlinkSync,
  writeSync,
} from "node:fs";
import { basename, join, relative, resolve, sep } from "node:path";

function loadWasm(name) {
  const bytes = readFileSync(new URL(`../wasm/${name}.wasm`, import.meta.url));
  const mod = new WebAssembly.Module(bytes);
  if (WebAssembly.Module.imports(mod).length !== 0) {
    throw new Error(`sentinel-state: ${name}.wasm must have zero imports`);
  }
  return new WebAssembly.Instance(mod).exports;
}

export const wasm = Object.freeze({
  traps: loadWasm("sentinel_state_traps"),
  serializer: loadWasm("serializer_policy"),
  writer: loadWasm("atomic_writer_policy"),
  coldBoot: loadWasm("cold_boot_policy"),
});

export class SecurityTrap extends Error {
  constructor(code, message) {
    super(message);
    this.name = "SecurityTrap";
    this.code = code;
    Object.setPrototypeOf(this, SecurityTrap.prototype);
  }
}

export class HardenedBorderViolation extends Error {
  constructor(code, message) {
    super(message);
    this.name = "HardenedBorderViolation";
    this.code = code;
    Object.setPrototypeOf(this, HardenedBorderViolation.prototype);
  }
}

const b = (cond) => (cond ? 1 : 0);

const TRAP_CODE_STRINGS = Object.freeze({
  1: "LSS-KEY-001",
  2: "LSS-KEY-002",
  3: "LSS-KEY-003",
  4: "LSS-SNAPSHOT-001",
  5: "LSS-INTEGRITY-001",
  6: "LSS-NAME-001",
  7: "LSS-FIFO-001",
  8: "LSS-LINK-001",
  9: "LSS-READ-001",
  10: "LSS-READ-002",
  11: "LSS-RESTORE-AUTHORITY-001",
  12: "LSS-ROLLBACK-001",
  13: "LSS-NOSNAP-001",
});

function raiseTrap(code, message) {
  const tag = TRAP_CODE_STRINGS[code] ?? "LSS-INTEGRITY-001";
  const family = wasm.traps.trapFamily(code);
  if (family === 2) {
    throw new HardenedBorderViolation(tag, message);
  }
  throw new SecurityTrap(tag, message);
}

const SNAPSHOT_VERSION = "2.0";
const LOCAL_KEY_ID = "local-development-epoch-1";
const SNAPSHOT_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const MAX_SNAPSHOT_BYTES = 1_048_576;

export const RESTORE_VERDICT_PACKAGE_IDENTITY = "@galerina/core-sentinel-state";
export const RESTORE_VERDICT_EXPORT_NAME = "restoreVerdict";
export const ROLLBACK_FLOOR_NAME = "rollback-floor";

export function createWasmRestoreVerdictAuthority() {
  return Object.freeze({
    packageIdentity: RESTORE_VERDICT_PACKAGE_IDENTITY,
    exportName: RESTORE_VERDICT_EXPORT_NAME,
    restoreVerdict(snapshotPresent, integrityOk) {
      return wasm.coldBoot.restoreVerdict(b(Boolean(snapshotPresent)), b(Boolean(integrityOk)));
    },
  });
}

function xorFold32(bytes) {
  let acc = 0;
  for (let i = 0; i < bytes.length; i++) {
    const lane = (i & 3) << 3;
    acc ^= bytes[i] << lane;
  }
  return acc >>> 0;
}

function isWeakKey(key) {
  if (!key || key.length < 32) return true;
  for (const byte of key) if (byte !== 0) return false;
  return true;
}

function validHandle(value) {
  return (
    value !== null &&
    typeof value === "object" &&
    Number.isSafeInteger(value.epochId) &&
    value.epochId >= 1 &&
    typeof value.keyId === "string" &&
    value.keyId.length >= 1 &&
    value.keyId.length <= 128 &&
    !/[\0\r\n|]/.test(value.keyId) &&
    value.key instanceof Uint8Array
  );
}

function fixedProvider(key) {
  const fixed = Uint8Array.from(key);
  return Object.freeze({
    active: () => ({
      epochId: 1,
      keyId: LOCAL_KEY_ID,
      key: fixed,
    }),
    resolve: (epochId, keyId) => (epochId === 1 && keyId === LOCAL_KEY_ID ? fixed : null),
  });
}

export class StateSerializer {
  #keyProvider;

  constructor(opts) {
    const hasHmacKey = opts?.hmacKey !== undefined;
    const hasProvider = opts?.keyProvider !== undefined;

    let provider = null;
    if (hasProvider && !hasHmacKey) {
      provider = opts.keyProvider;
    } else if (hasHmacKey && !hasProvider) {
      provider = opts.hmacKey instanceof Uint8Array ? fixedProvider(opts.hmacKey) : null;
    }

    const providerShapeOk =
      provider !== null &&
      typeof provider === "object" &&
      typeof provider.active === "function" &&
      typeof provider.resolve === "function";

    let active = null;
    if (providerShapeOk) {
      try {
        active = provider.active();
      } catch {
        active = null;
      }
    }

    const activeValid = validHandle(active);
    const activeKeyStrong = activeValid && !isWeakKey(active.key);

    const trap = wasm.serializer.constructorTrapCode(
      b(hasHmacKey),
      b(hasProvider),
      b(providerShapeOk),
      b(activeValid),
      b(activeKeyStrong),
    );
    if (trap !== 0) {
      raiseTrap(trap, "StateSerializer constructor key authority refused");
    }

    this.#keyProvider = provider;
  }

  #macInput(version, keyEpoch, keyId, logicalTick, xorChecksum, payloadJson) {
    return `${version}|${keyEpoch}|${keyId}|${logicalTick}|${xorChecksum}|${payloadJson}`;
  }

  #computeHmac(key, version, keyEpoch, keyId, logicalTick, xorChecksum, payloadJson) {
    return createHmac("sha256", key)
      .update(this.#macInput(version, keyEpoch, keyId, logicalTick, xorChecksum, payloadJson), "utf8")
      .digest("hex");
  }

  serialize(payload, logicalTick) {
    const tickValid = Number.isSafeInteger(logicalTick) && logicalTick >= 0;
    let active = null;
    if (tickValid) {
      try {
        active = this.#keyProvider.active();
      } catch {
        active = null;
      }
    }
    const activeValid = validHandle(active);
    const activeKeyStrong = activeValid && !isWeakKey(active.key);

    let payloadJson;
    if (tickValid && activeValid && activeKeyStrong) {
      payloadJson = JSON.stringify(payload);
    }
    const payloadSerializable = typeof payloadJson === "string";

    const trap = wasm.serializer.serializeTrapCode(
      b(tickValid),
      b(activeValid),
      b(activeKeyStrong),
      b(payloadSerializable),
    );
    if (trap !== 0) {
      raiseTrap(trap, "StateSerializer.serialize refused");
    }

    const xorChecksum = xorFold32(Buffer.from(payloadJson, "utf8"));
    const hmac = this.#computeHmac(
      active.key,
      SNAPSHOT_VERSION,
      active.epochId,
      active.keyId,
      logicalTick,
      xorChecksum,
      payloadJson,
    );
    return {
      version: SNAPSHOT_VERSION,
      keyEpoch: active.epochId,
      keyId: active.keyId,
      logicalTick,
      payloadJson,
      xorChecksum,
      hmac,
    };
  }

  #ownSnapshot(snap) {
    if (typeof snap !== "object" || snap === null) return null;
    const { version, keyEpoch, keyId, logicalTick, payloadJson, xorChecksum, hmac } = snap;
    if (
      version !== SNAPSHOT_VERSION ||
      !Number.isSafeInteger(keyEpoch) ||
      keyEpoch < 1 ||
      typeof keyId !== "string" ||
      keyId.length < 1 ||
      keyId.length > 128 ||
      /[\0\r\n|]/.test(keyId) ||
      !Number.isSafeInteger(logicalTick) ||
      logicalTick < 0 ||
      typeof payloadJson !== "string" ||
      !Number.isSafeInteger(xorChecksum) ||
      xorChecksum < 0 ||
      xorChecksum > 0xffff_ffff ||
      typeof hmac !== "string" ||
      !/^[0-9a-f]{64}$/.test(hmac)
    ) {
      return null;
    }
    return { version, keyEpoch, keyId, logicalTick, payloadJson, xorChecksum, hmac };
  }

  verify(snap) {
    const owned = this.#ownSnapshot(snap);
    const shapeOk = owned !== null;
    let checksumMatch = false;
    let keyResolved = false;
    let keyStrong = false;
    let macComputed = false;
    let macMatch = false;

    if (shapeOk) {
      const expectedChecksum = xorFold32(Buffer.from(owned.payloadJson, "utf8"));
      checksumMatch = expectedChecksum === owned.xorChecksum;
      if (checksumMatch) {
        let key = null;
        try {
          key = this.#keyProvider.resolve(owned.keyEpoch, owned.keyId);
        } catch {
          key = null;
        }
        keyResolved = key instanceof Uint8Array;
        keyStrong = keyResolved && !isWeakKey(key);
        if (keyStrong) {
          try {
            const expectedHmac = this.#computeHmac(
              key,
              owned.version,
              owned.keyEpoch,
              owned.keyId,
              owned.logicalTick,
              owned.xorChecksum,
              owned.payloadJson,
            );
            macComputed = true;
            const expected = Buffer.from(expectedHmac, "hex");
            const actual = Buffer.from(owned.hmac, "hex");
            macMatch = expected.length === actual.length && timingSafeEqual(expected, actual);
          } catch {
            macComputed = false;
          }
        }
      }
    }

    return (
      wasm.serializer.verifyVerdictK3(
        b(shapeOk),
        b(checksumMatch),
        b(keyResolved),
        b(keyStrong),
        b(macComputed),
        b(macMatch),
      ) === 1
    );
  }

  deserialize(snap) {
    const owned = this.#ownSnapshot(snap);
    const shapeOk = owned !== null;
    const verifyOk = shapeOk && this.verify(owned);
    const trap = wasm.serializer.deserializeTrapCode(b(shapeOk), b(verifyOk));
    if (trap !== 0) {
      raiseTrap(trap, "snapshot integrity check failed — checksum, epoch authority, or HMAC mismatch");
    }
    return JSON.parse(owned.payloadJson);
  }
}

function admitSnapshotName(name) {
  const isStr = typeof name === "string";
  const regexOk = isStr && SNAPSHOT_NAME.test(name);
  const hasDotDot = isStr && name.includes("..");
  const trap = wasm.writer.snapshotNameTrapCode(b(isStr), b(regexOk), b(hasDotDot));
  if (trap !== 0) {
    raiseTrap(trap, `snapshot name '${name}' is not an admitted filename`);
  }
  return name;
}

export function refuseSnapshotSpecialFile(st, name) {
  const isFifo = typeof st.isFIFO === "function" && st.isFIFO() === true;
  const isSymlink = Boolean(st.isSymbolicLink());
  const trap = wasm.writer.specialFileTrapCode(b(isFifo), b(isSymlink));
  if (trap !== 0) {
    raiseTrap(trap, `snapshot "${name}" special file refused`);
  }
}

function openFlags(write) {
  const base = write ? constants.O_WRONLY : constants.O_RDONLY;
  const nonblock = typeof constants.O_NONBLOCK === "number" ? constants.O_NONBLOCK : 0;
  return base | nonblock;
}

function openSnapshotFd(filePath, write, name) {
  try {
    return openSync(filePath, openFlags(write));
  } catch (err) {
    const code = err?.code;
    if (code === "ENXIO" || code === "EAGAIN" || code === "EWOULDBLOCK") {
      raiseTrap(7, `snapshot "${name}" is a FIFO and is refused`);
    }
    throw err;
  }
}

function writeAll(fd, bytes) {
  let offset = 0;
  while (offset < bytes.length) {
    const written = writeSync(fd, bytes, offset, bytes.length - offset);
    if (!Number.isSafeInteger(written) || written <= 0) {
      throw new Error(`snapshot write made no progress at byte ${offset} of ${bytes.length}`);
    }
    offset += written;
  }
}

function fsyncDirectory(dir) {
  if (process.platform === "win32") return;
  const dfd = openSync(dir, constants.O_RDONLY);
  try {
    fsyncSync(dfd);
  } catch (err) {
    const code = err?.code;
    if (code !== "EINVAL" && code !== "ENOTSUP") throw err;
  } finally {
    closeSync(dfd);
  }
}

function assertContained(root, candidate) {
  const resolvedRoot = resolve(root);
  const resolved = resolve(candidate);
  const basenameMatch = basename(resolved) === basename(candidate);
  const rel = relative(resolvedRoot, resolved);
  const escapesRoot = rel.startsWith("..") || rel.split(sep).includes("..");
  const trap = wasm.writer.containmentTrapCode(b(basenameMatch), b(escapesRoot));
  if (trap !== 0) {
    raiseTrap(trap, "snapshot path escapes the storage directory");
  }
  return resolved;
}

export class AtomicWriter {
  #dir;

  constructor(dir) {
    this.#dir = dir;
    mkdirSync(dir, { recursive: true });
  }

  #live(name) {
    return assertContained(this.#dir, join(this.#dir, `${admitSnapshotName(name)}.snap`));
  }

  livePath(name) {
    return this.#live(name);
  }

  #temp(name) {
    return assertContained(this.#dir, join(this.#dir, `${admitSnapshotName(name)}.tmp`));
  }

  write(name, snap) {
    const tmp = this.#temp(name);
    const live = this.#live(name);
    const payload = JSON.stringify(snap);
    const sizeTrap = wasm.writer.writeSizeTrapCode(
      b(Buffer.byteLength(payload, "utf8") <= MAX_SNAPSHOT_BYTES),
    );
    if (sizeTrap !== 0) {
      raiseTrap(sizeTrap, `snapshot "${name}" exceeds the admitted size ceiling`);
    }
    this.#refuseLink(tmp, name);
    this.#refuseLink(live, name);
    try {
      unlinkSync(tmp);
    } catch (err) {
      if (err?.code !== "ENOENT") throw err;
    }
    const fd = openSync(tmp, constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY, 0o600);
    try {
      writeAll(fd, Buffer.from(payload, "utf8"));
      fsyncSync(fd);
    } catch (err) {
      closeSync(fd);
      try {
        unlinkSync(tmp);
      } catch {
        /* best-effort */
      }
      throw err;
    }
    closeSync(fd);
    this.#refuseLink(live, name);
    renameSync(tmp, live);
    fsyncDirectory(this.#dir);
  }

  read(name) {
    const live = this.#live(name);
    let raw;
    try {
      const st = lstatSync(live);
      refuseSnapshotSpecialFile(st, name);
      const preTrap = wasm.writer.readGateTrapCode(
        b(st.isFile()),
        b(st.size <= MAX_SNAPSHOT_BYTES),
        1,
      );
      if (preTrap !== 0) {
        raiseTrap(preTrap, `snapshot "${name}" failed read preconditions`);
      }
      const fd = openSnapshotFd(live, false, name);
      try {
        const opened = fstatSync(fd);
        refuseSnapshotSpecialFile(opened, name);
        const postTrap = wasm.writer.readGateTrapCode(
          b(opened.isFile()),
          b(opened.size <= MAX_SNAPSHOT_BYTES),
          b(opened.ino === st.ino && opened.dev === st.dev && opened.size === st.size),
        );
        if (postTrap !== 0) {
          raiseTrap(postTrap, `snapshot "${name}" failed opened-fd read preconditions`);
        }
        const buf = Buffer.alloc(opened.size);
        const n = readSync(fd, buf, 0, opened.size, 0);
        raw = buf.subarray(0, n).toString("utf8");
      } finally {
        closeSync(fd);
      }
    } catch (err) {
      if (err?.code === "ENOENT") return null;
      throw err;
    }
    try {
      return JSON.parse(raw);
    } catch {
      raiseTrap(9, `snapshot "${name}" is malformed JSON — on-disk corruption`);
    }
  }

  scrub(name) {
    this.#zeroUnlinkIfPresent(this.#temp(name), name);
    this.#zeroUnlinkIfPresent(this.#live(name), name);
  }

  #zeroUnlinkIfPresent(filePath, name) {
    let st;
    try {
      st = lstatSync(filePath);
    } catch (err) {
      if (err?.code === "ENOENT") return;
      throw err;
    }
    refuseSnapshotSpecialFile(st, name);
    const preTrap = wasm.writer.scrubGateTrapCode(
      b(st.isFile()),
      b(st.size <= MAX_SNAPSHOT_BYTES),
      1,
    );
    if (preTrap !== 0) {
      raiseTrap(preTrap, `snapshot "${name}" failed scrub preconditions`);
    }
    const fd = openSnapshotFd(filePath, true, name);
    try {
      const opened = fstatSync(fd);
      refuseSnapshotSpecialFile(opened, name);
      const openTrap = wasm.writer.scrubGateTrapCode(
        b(opened.isFile()),
        b(opened.size <= MAX_SNAPSHOT_BYTES),
        b(opened.ino === st.ino && opened.dev === st.dev && opened.size === st.size),
      );
      if (openTrap !== 0) {
        raiseTrap(openTrap, `snapshot "${name}" identity changed before scrub`);
      }
      writeSync(fd, Buffer.alloc(opened.size, 0));
    } finally {
      closeSync(fd);
    }
    const after = lstatSync(filePath);
    const unlinkTrap = wasm.writer.scrubGateTrapCode(
      1,
      1,
      b(after.ino === st.ino && after.dev === st.dev),
    );
    if (unlinkTrap !== 0) {
      raiseTrap(unlinkTrap, `snapshot "${name}" identity changed before unlink`);
    }
    unlinkSync(filePath);
  }

  #refuseLink(filePath, name) {
    try {
      const st = lstatSync(filePath);
      refuseSnapshotSpecialFile(st, name);
    } catch (err) {
      if (err?.code === "ENOENT") return;
      throw err;
    }
  }
}

export class ColdBootOrchestrator {
  #serializer;
  #writer;
  #restoreAuthority;
  #minLogicalTick;

  constructor(serializer, writer, restoreAuthority, minLogicalTick = 0) {
    const authorityOk =
      restoreAuthority !== null &&
      typeof restoreAuthority === "object" &&
      restoreAuthority.packageIdentity === RESTORE_VERDICT_PACKAGE_IDENTITY &&
      restoreAuthority.exportName === RESTORE_VERDICT_EXPORT_NAME &&
      typeof restoreAuthority.restoreVerdict === "function";
    const minTickValid = Number.isSafeInteger(minLogicalTick) && minLogicalTick >= 0;

    const trap = wasm.coldBoot.orchestratorConfigTrapCode(b(authorityOk), b(minTickValid));
    if (trap !== 0) {
      raiseTrap(trap, "cold-boot restore authority or rollback floor refused");
    }

    this.#serializer = serializer;
    this.#writer = writer;
    this.#restoreAuthority = restoreAuthority;
    this.#minLogicalTick = minLogicalTick;
  }

  checkpoint(name, payload, logicalTick) {
    const isReservedName = name === ROLLBACK_FLOOR_NAME;
    const tickGeFloor = Number.isSafeInteger(logicalTick) && logicalTick >= this.#minLogicalTick;
    const trap = wasm.coldBoot.checkpointTrapCode(b(isReservedName), b(tickGeFloor));
    if (trap !== 0) {
      raiseTrap(trap, "checkpoint refused by rollback floor policy");
    }
    this.#persistRollbackFloor(logicalTick);
    const snap = this.#serializer.serialize(payload, logicalTick);
    this.#writer.write(name, snap);
    this.#minLogicalTick = logicalTick;
    return snap;
  }

  restore(name) {
    if (name === ROLLBACK_FLOOR_NAME) {
      const trap = wasm.coldBoot.restoreGateTrapCode(1, 0, 0, 0, 0);
      raiseTrap(trap, `snapshot name "${ROLLBACK_FLOOR_NAME}" is reserved for the durable rollback floor`);
    }
    const snap = this.#writer.read(name);
    if (snap === null) {
      this.#requireRestoreVerdict(false, false);
      const trap = wasm.coldBoot.restoreGateTrapCode(0, 0, 0, 0, 0);
      raiseTrap(trap, `cold-boot restore requires a snapshot "${name}", but none exists`);
    }

    const integrityOk = this.#serializer.verify(snap);
    this.#requireRestoreVerdict(true, integrityOk);
    const floor = this.#durableRollbackFloor();
    const tickGeFloor = Number.isSafeInteger(snap.logicalTick) && snap.logicalTick >= floor;

    const gateTrap = wasm.coldBoot.restoreGateTrapCode(
      0,
      1,
      1,
      b(tickGeFloor),
      b(integrityOk),
    );
    if (gateTrap === 12) {
      raiseTrap(
        gateTrap,
        `snapshot logicalTick ${String(snap.logicalTick)} is below the rollback floor ${String(floor)}`,
      );
    }
    if (gateTrap === 5) {
      this.#serializer.deserialize(snap);
      raiseTrap(11, "cold-boot restore authority refused: serializer contradicted its integrity verdict");
    }
    if (gateTrap !== 0) {
      raiseTrap(gateTrap, "cold-boot restore gate refused");
    }

    const payload = this.#serializer.deserialize(snap);
    return { payload, logicalTick: snap.logicalTick };
  }

  #persistRollbackFloor(logicalTick) {
    const next = Math.max(this.#minLogicalTick, logicalTick, this.#readPersistedFloor() ?? 0);
    this.#writer.write(
      ROLLBACK_FLOOR_NAME,
      this.#serializer.serialize({ minLogicalTick: next }, next),
    );
    this.#minLogicalTick = next;
  }

  #readPersistedFloor() {
    const floorSnap = this.#writer.read(ROLLBACK_FLOOR_NAME);
    if (floorSnap === null) return null;
    const integrityOk = this.#serializer.verify(floorSnap);
    if (!integrityOk) {
      this.#serializer.deserialize(floorSnap);
      raiseTrap(12, "durable rollback floor failed integrity verification");
    }
    const tickValid = Number.isSafeInteger(floorSnap.logicalTick) && floorSnap.logicalTick >= 0;
    const payload = tickValid ? this.#serializer.deserialize(floorSnap) : null;
    const payloadBindsTick =
      tickValid &&
      payload !== null &&
      typeof payload === "object" &&
      !Array.isArray(payload) &&
      "minLogicalTick" in payload &&
      payload.minLogicalTick === floorSnap.logicalTick;

    const trap = wasm.coldBoot.persistedFloorTrapCode(
      b(integrityOk),
      b(tickValid),
      b(payloadBindsTick),
    );
    if (trap !== 0) {
      raiseTrap(trap, "durable rollback floor payload does not bind its tick");
    }
    return floorSnap.logicalTick;
  }

  #durableRollbackFloor() {
    const persisted = this.#readPersistedFloor();
    if (persisted === null) {
      const trap = wasm.coldBoot.restoreGateTrapCode(0, 1, 0, 0, 0);
      raiseTrap(trap, "durable rollback floor is missing");
    }
    return Math.max(this.#minLogicalTick, persisted);
  }

  #requireRestoreVerdict(snapshotPresent, integrityOk) {
    let verdict;
    let execOk = true;
    try {
      verdict = this.#restoreAuthority.restoreVerdict(snapshotPresent, integrityOk);
    } catch {
      execOk = false;
    }
    const verdictIsExact = execOk && (verdict === 1 || verdict === -1);
    const expected = wasm.coldBoot.restoreVerdict(b(snapshotPresent), b(integrityOk));
    const verdictMatchesExpected = verdictIsExact && verdict === expected;

    const trap = wasm.coldBoot.restoreAuthorityCheckTrapCode(
      b(execOk),
      b(verdictIsExact),
      b(verdictMatchesExpected),
    );
    if (trap !== 0) {
      raiseTrap(trap, "cold-boot restore authority refused");
    }
    return verdict;
  }

  scrub(name) {
    this.#writer.scrub(name);
  }
}
