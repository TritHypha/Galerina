import {openSync, readSync, closeSync} from "node:fs";
import {createHash} from "node:crypto";

const K3_ACL_WASM_URL = new URL("../../core/k3-acl/wasm/k3_acl.wasm", import.meta.url);
const K3_ACL_WASM_SIZE = 433;
const K3_ACL_WASM_SHA256 = "cb322966caa3dd5718af64548ee5d294f9d6d7f566f2cd680382bfad063d3778";

const CALLER_GATE_WASM_URL = new URL("../wasm/k3_acl_caller_gate.wasm", import.meta.url);
const CALLER_GATE_WASM_SIZE = 691;
const CALLER_GATE_WASM_SHA256 = "89f0ce3d286c8b865b1dac7d8d3337c789690ef32b3e0b924455643f883f7289";

export function scrubBytes(buf) {
  if (!buf) return;
  if (buf instanceof Uint8Array) {
    buf.fill(0);
    return;
  }
  if (buf instanceof ArrayBuffer) {
    new Uint8Array(buf).fill(0);
    return;
  }
  if (ArrayBuffer.isView(buf)) {
    new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength).fill(0);
  }
}

function scrubWasmMemory(exportsObj) {
  if (!exportsObj || !exportsObj.memory || !(exportsObj.memory instanceof WebAssembly.Memory)) {
    return;
  }
  new Uint8Array(exportsObj.memory.buffer).fill(0);
}

export function loadPinnedZeroImportWasm(url, expectedSize, expectedSha256) {
  let fd;
  let buffer;
  try {
    if (typeof expectedSize !== "number" || !Number.isInteger(expectedSize) || expectedSize <= 0) {
      return false;
    }
    if (typeof expectedSha256 !== "string" || expectedSha256.length !== 64) {
      return false;
    }
    fd = openSync(url, "r");
    buffer = Buffer.alloc(expectedSize + 1);
    let count = 0;
    while (count < buffer.length) {
      const n = readSync(fd, buffer, count, buffer.length - count, null);
      if (n === 0) break;
      count += n;
    }
    closeSync(fd);
    fd = undefined;
    if (count !== expectedSize) return false;
    const bytes = buffer.subarray(0, count);
    if (createHash("sha256").update(bytes).digest("hex") !== expectedSha256) return false;
    if (!WebAssembly.validate(bytes)) return false;
    const mod = new WebAssembly.Module(bytes);
    if (WebAssembly.Module.imports(mod).length !== 0) return false;
    return new WebAssembly.Instance(mod).exports;
  } catch {
    if (fd !== undefined) {
      try { closeSync(fd); } catch { return false; }
    }
    return false;
  } finally {
    scrubBytes(buffer);
  }
}

const defaultK3AclGate = loadPinnedZeroImportWasm(
  K3_ACL_WASM_URL,
  K3_ACL_WASM_SIZE,
  K3_ACL_WASM_SHA256,
);

const defaultCallerGate = loadPinnedZeroImportWasm(
  CALLER_GATE_WASM_URL,
  CALLER_GATE_WASM_SIZE,
  CALLER_GATE_WASM_SHA256,
);

export const K3_ACL_CALLER_PINS = Object.freeze({
  k3Acl: Object.freeze({
    bytes: K3_ACL_WASM_SIZE,
    sha256: K3_ACL_WASM_SHA256,
    imports: 0,
    loaded: defaultK3AclGate !== false,
  }),
  callerGate: Object.freeze({
    bytes: CALLER_GATE_WASM_SIZE,
    sha256: CALLER_GATE_WASM_SHA256,
    imports: 0,
    loaded: defaultCallerGate !== false,
  }),
});

const REASON_NAMES = Object.freeze({
  1: "ADMITTED",
  2: "CACHED_AUTH_DENY",
  3: "ACL_UNAVAILABLE_UNKNOWN",
  4: "ACL_ABSENT_GRANT_DENY",
  5: "ACL_AMBIGUOUS_GRANT_UNKNOWN",
  6: "EFFECT_AUTH_DENY",
  7: "EFFECT_AUTH_UNKNOWN",
  8: "MEMORY_CUSTODY_DENY",
  9: "MEMORY_CUSTODY_UNKNOWN",
});

function isNonEmptyString(v) {
  return typeof v === "string" && v.length > 0;
}

function toStrictInt(v, fallback) {
  if (typeof v !== "number" || !Number.isInteger(v) || Object.is(v, -0)) {
    return fallback;
  }
  if (v < -2147483648 || v > 2147483647) {
    return fallback;
  }
  return v;
}

function toCachedAuthFlag(v) {
  if (v === 0 || v === false || v === undefined) return 0;
  return 1;
}

function resolveGrantFromEntries(entries, principal, resource, action) {
  if (!Array.isArray(entries)) {
    return {ok: false, grant: 0};
  }
  let hasAllow = false;
  let hasUnknown = false;
  let hasDeny = false;
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    if (!entry || typeof entry !== "object") {
      return {ok: false, grant: 0};
    }
    if (!isNonEmptyString(entry.principal) || !isNonEmptyString(entry.resource) || !isNonEmptyString(entry.action)) {
      return {ok: false, grant: 0};
    }
    const eff = toStrictInt(entry.effect, 99);
    if (eff !== -1 && eff !== 0 && eff !== 1) {
      return {ok: false, grant: 0};
    }
    if (entry.principal === principal && entry.resource === resource && entry.action === action) {
      if (eff === -1) hasDeny = true;
      else if (eff === 0) hasUnknown = true;
      else if (eff === 1) hasAllow = true;
    }
  }
  if (hasDeny) return {ok: true, grant: -1};
  if (hasUnknown) return {ok: true, grant: 0};
  if (hasAllow) return {ok: true, grant: 1};
  // Verified readable, complete, intact ACL with no matching grant -> explicit absent-grant DENY (-1).
  return {ok: true, grant: -1};
}

function observeAclSource(aclSource, principal, resource, action) {
  const unavailable = Object.freeze({
    readable: 0,
    integrity: 0,
    complete: 0,
    current: 0,
    authoritative: 0,
    applicable: 0,
    rawGrant: 0,
  });
  if (typeof aclSource !== "function") return unavailable;
  if (!isNonEmptyString(principal) || !isNonEmptyString(resource) || !isNonEmptyString(action)) {
    return unavailable;
  }
  let raw;
  try {
    raw = aclSource(principal, resource, action);
  } catch {
    return unavailable;
  }
  if (!raw || typeof raw !== "object") return unavailable;

  const readable = toStrictInt(raw.readable, 0);
  let integrity = toStrictInt(raw.integrity, 0);
  const complete = toStrictInt(raw.complete, 0);
  const current = toStrictInt(raw.current, 0);
  const authoritative = toStrictInt(raw.authoritative, 0);
  const applicable = toStrictInt(raw.applicable, 0);

  let rawGrant = 0;
  if (Object.hasOwn(raw, "entries")) {
    const resolved = resolveGrantFromEntries(raw.entries, principal, resource, action);
    if (!resolved.ok) {
      integrity = 0;
      rawGrant = 0;
    } else {
      rawGrant = resolved.grant;
    }
  } else if (Object.hasOwn(raw, "grant")) {
    rawGrant = toStrictInt(raw.grant, 99);
  } else {
    return unavailable;
  }

  return Object.freeze({
    readable,
    integrity,
    complete,
    current,
    authoritative,
    applicable,
    rawGrant,
  });
}

export function createMemoryAclCaller(options) {
  const k3AclGate = options && Object.hasOwn(options, "k3AclGate") ? options.k3AclGate : defaultK3AclGate;
  const callerGate = options && Object.hasOwn(options, "callerGate") ? options.callerGate : defaultCallerGate;

  function evaluateMemoryAclAccess(request) {
    const scratch = request && request.scratchBuffer ? request.scratchBuffer : null;
    try {
      const custodyVerdict = request && typeof request === "object"
        ? toStrictInt(request.memoryCustodyVerdict, 0)
        : 0;

      if (!k3AclGate || !callerGate) {
        return Object.freeze({
          verdict: 0,
          exit: 0,
          admitted: false,
          entitlement: 0,
          permission: 0,
          aclSourceVerdict: 0,
          custodyVerdict,
          effectCount: 0,
          reasonCode: 0,
          reason: "WASM_UNVERIFIED_UNKNOWN",
        });
      }

      if (!request || typeof request !== "object") {
        return Object.freeze({
          verdict: 0,
          exit: 0,
          admitted: false,
          entitlement: 0,
          permission: 0,
          aclSourceVerdict: 0,
          custodyVerdict: 0,
          effectCount: 0,
          reasonCode: 3,
          reason: "ACL_UNAVAILABLE_UNKNOWN",
        });
      }

      const cachedAuthFlag = toCachedAuthFlag(request.cachedAuth);
      const effectAuth = toStrictInt(request.effectAuth, 0);
      const obs = observeAclSource(request.aclSource, request.principal, request.resource, request.action);

      const aclSourceVerdict = callerGate.k3CallerAclSourceVerdict(
        obs.readable,
        obs.integrity,
        obs.current,
        obs.authoritative,
        obs.applicable,
      );
      const usableEvidence = k3AclGate.k3AclEvidenceUsable(
        obs.complete,
        obs.current,
        obs.authoritative,
        obs.applicable,
      );
      const effectiveSourceOk = aclSourceVerdict === 1 && usableEvidence === 1 ? 1 : 0;

      const entitlement = callerGate.k3CallerEntitlementFromAcl(effectiveSourceOk, obs.rawGrant);

      const aclComplete = effectiveSourceOk === 1 ? obs.complete : 0;
      const permission = k3AclGate.k3AclEvaluate(
        obs.rawGrant,
        aclComplete,
        obs.current,
        obs.authoritative,
        obs.applicable,
        effectAuth,
      );

      const composed = callerGate.k3CallerComposeAuthorityK3(
        permission,
        custodyVerdict,
        cachedAuthFlag,
      );
      const exitVerdict = callerGate.k3CallerExitGate(composed);
      const reasonCode = callerGate.k3CallerReasonCode(
        effectiveSourceOk,
        entitlement,
        permission,
        custodyVerdict,
        cachedAuthFlag,
      );
      const reason = REASON_NAMES[reasonCode] || "ACL_UNAVAILABLE_UNKNOWN";

      const admitted = exitVerdict === 1 &&
        permission === 1 &&
        entitlement === 1 &&
        custodyVerdict === 1 &&
        cachedAuthFlag === 0;

      let effectCount = 0;
      if (admitted && typeof request.executeEffect === "function") {
        request.executeEffect();
        effectCount = 1;
      }

      return Object.freeze({
        verdict: exitVerdict,
        exit: exitVerdict,
        admitted,
        entitlement,
        permission,
        aclSourceVerdict: effectiveSourceOk,
        custodyVerdict,
        effectCount,
        reasonCode,
        reason,
      });
    } finally {
      scrubBytes(scratch);
      scrubWasmMemory(k3AclGate);
      scrubWasmMemory(callerGate);
    }
  }

  return Object.freeze({
    evaluateMemoryAclAccess,
  });
}

const defaultCaller = createMemoryAclCaller();

export function evaluateMemoryAclAccess(request) {
  return defaultCaller.evaluateMemoryAclAccess(request);
}
