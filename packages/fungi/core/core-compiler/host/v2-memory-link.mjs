// v2-memory-link.mjs - Slice V2-3 host adapter for Region / CapPtr / SecretBuf
// typed memory handles, checked bounds & Wasmtime-aligned ResourceLimiter growth,
// owner-issued allocation identity, temporal revocation, RD-1414 consumer-copy
// quarantine, M05 SecretBuf zero-scrub release, and gir.link.* multi-module linking.
// Zero legacy TS imports, zero JS regexes, zero Set/Map.
import crypto from "node:crypto";
import { CONVENTION, METHOD_TIER, resolveMethodK3, verifyPostLinkCallAbiK3 } from "../../method-call-abi/host/index.mjs";
export { CONVENTION, METHOD_TIER, resolveMethodK3, verifyPostLinkCallAbiK3 };
import { v2MemoryLinkPolicy } from "./_k3.mjs";

export const HANDLE_KIND = Object.freeze({
  REGION: 1,
  CAP_PTR: 2,
  SECRET_BUF: 3,
});

export const MEM_PERM = Object.freeze({
  READ: 1,
  WRITE: 2,
  TRANSFER: 4,
  SCRUB_ON_DROP: 8,
});

export const OWNERSHIP_STATE = Object.freeze({
  OWNED: 1,
  BORROWED: 2,
  MOVED: 3,
  COPIED: 4,
  QUARANTINED: 5,
  RELEASED: 6,
});

export const OWNERSHIP_OP = Object.freeze({
  READ: 1,
  WRITE: 2,
  BORROW: 3,
  MOVE: 4,
  COPY: 5,
  RELEASE: 6,
});

export const LINK_TABLE_SCHEMA = "fungi.gir.v2.link-table";
export const WASM_PAGE_BYTES = 65536;
export const MAX_SAFE_MEM_INT = 1073741823;

const GEN_LO_MASK = 0x7fffffffn;
const GEN_HI_SHIFT = 31n;
const GEN_MAX_62 = (1n << 62n) - 1n;

function isSha256Hex(value) {
  if (typeof value !== "string" || value.length !== 64) return false;
  for (let i = 0; i < 64; i++) {
    const c = value.charCodeAt(i);
    const isDigit = c >= 48 && c <= 57;
    const isLowerHex = c >= 97 && c <= 102;
    if (!isDigit && !isLowerHex) return false;
  }
  return true;
}

function toSafeMemInt(v) {
  if (typeof v === "bigint") {
    if (v < 0n || v > BigInt(MAX_SAFE_MEM_INT)) return -1;
    return Number(v);
  }
  if (typeof v !== "number" || !Number.isInteger(v)) return -1;
  if (v < 0 || v > MAX_SAFE_MEM_INT) return -1;
  return v;
}

function splitGeneration64(gen) {
  let g;
  if (typeof gen === "bigint") {
    g = gen;
  } else if (typeof gen === "number" && Number.isInteger(gen)) {
    g = BigInt(gen);
  } else {
    return null;
  }
  if (g < 0n || g > GEN_MAX_62) return null;
  const lo = Number(g & GEN_LO_MASK);
  const hi = Number((g >> GEN_HI_SHIFT) & GEN_LO_MASK);
  return { lo, hi };
}

function k3Flag(v, defaultVal) {
  if (v === undefined) return defaultVal;
  if (v === true) return 1;
  if (v === false) return 0;
  if (typeof v === "number" && Number.isInteger(v)) return v;
  return -2;
}

export function computeOwnerAllocationToken({ ownerId, regionId, generation, extent }) {
  const payload = JSON.stringify({
    schema: "galerina.v2.owner-alloc-token",
    ownerId: String(ownerId ?? ""),
    regionId: String(regionId ?? ""),
    generation: String(generation ?? ""),
    extent: String(extent ?? ""),
  });
  return crypto.createHash("sha256").update(payload, "utf8").digest("hex");
}

export function computeSecretScrubReceipt({ regionId, generation, byteLen, zeroDigest }) {
  const payload = JSON.stringify({
    schema: "galerina.v2.secret-scrub-receipt",
    regionId: String(regionId ?? ""),
    generation: String(generation ?? ""),
    byteLen: String(byteLen ?? ""),
    zeroDigest: String(zeroDigest ?? ""),
  });
  return crypto.createHash("sha256").update(payload, "utf8").digest("hex");
}

export function validateHandleDescriptorK3(desc) {
  if (!desc || typeof desc !== "object") return -1;
  const kind = typeof desc.handleKind === "number" && Number.isInteger(desc.handleKind) ? desc.handleKind : -1;
  const permMask = typeof desc.permMask === "number" && Number.isInteger(desc.permMask) ? desc.permMask : -1;
  const hasOwner = typeof desc.ownerId === "string" && desc.ownerId.length > 0 ? 1 : (desc.hasOwner === undefined ? 0 : k3Flag(desc.hasOwner, 0));
  const isAmbient = desc.isAmbient === undefined ? 0 : k3Flag(desc.isAmbient, 1);
  return v2MemoryLinkPolicy.validateHandleDescriptorK3(kind, permMask, hasOwner, isAmbient);
}

export function checkPermissionSubsetK3(requestedPerm, grantedPerm) {
  if (!Number.isInteger(requestedPerm) || !Number.isInteger(grantedPerm)) return -1;
  return v2MemoryLinkPolicy.checkPermissionSubsetK3(requestedPerm, grantedPerm);
}

export function checkedMemoryAccessK3(req) {
  if (!req || typeof req !== "object") return -1;
  const handleVerified = k3Flag(req.handleVerified, 0);
  const extentKnown = k3Flag(req.extentKnown, 0);
  if (handleVerified !== 1) {
    return v2MemoryLinkPolicy.checkedMemoryAccessK3(0, 0, 1, 1, 1, extentKnown, handleVerified);
  }
  if (extentKnown !== 1) {
    return v2MemoryLinkPolicy.checkedMemoryAccessK3(0, 0, 1, 1, 1, extentKnown, handleVerified);
  }
  const base = toSafeMemInt(req.base);
  const offset = toSafeMemInt(req.offset);
  const accessLen = toSafeMemInt(req.accessLen);
  const align = typeof req.align === "number" && Number.isInteger(req.align) ? req.align : -1;
  const regionExtent = toSafeMemInt(req.regionExtent);
  if (base < 0 || offset < 0 || accessLen < 1 || regionExtent < 1) return -1;
  return v2MemoryLinkPolicy.checkedMemoryAccessK3(
    base,
    offset,
    accessLen,
    align,
    regionExtent,
    extentKnown,
    handleVerified,
  );
}

export function checkResourceLimiterGrowthK3(req) {
  if (!req || typeof req !== "object") return -1;
  const limitKnown = k3Flag(req.limitKnown, 0);
  if (limitKnown !== 1) {
    return v2MemoryLinkPolicy.checkResourceLimiterGrowthK3(0, 0, 0, 0, 0, limitKnown);
  }
  const currentBytes = toSafeMemInt(req.currentBytes);
  const desiredBytes = toSafeMemInt(req.desiredBytes);
  const perMemLimit = toSafeMemInt(req.perMemLimit);
  const aggregateCurrent = toSafeMemInt(req.aggregateCurrent);
  const aggregateLimit = toSafeMemInt(req.aggregateLimit);
  if (currentBytes < 0 || desiredBytes < 0 || perMemLimit < 0 || aggregateCurrent < 0 || aggregateLimit < 0) {
    return -1;
  }
  return v2MemoryLinkPolicy.checkResourceLimiterGrowthK3(
    currentBytes,
    desiredBytes,
    perMemLimit,
    aggregateCurrent,
    aggregateLimit,
    limitKnown,
  );
}

export function verifyOwnerAllocationK3(req) {
  if (!req || typeof req !== "object") return -1;
  const callerSelfAccountedOnly = req.callerSelfAccountedOnly === undefined ? 0 : k3Flag(req.callerSelfAccountedOnly, 1);
  const capSplit = splitGeneration64(req.capGeneration);
  const regSplit = splitGeneration64(req.regionGeneration);
  if (!capSplit || !regSplit) return -1;

  let ownerMatches = 0;
  if (typeof req.capOwnerId === "string" && typeof req.regionOwnerId === "string") {
    ownerMatches = req.capOwnerId.length > 0 && req.capOwnerId === req.regionOwnerId ? 1 : -1;
  } else if (req.ownerMatches !== undefined) {
    ownerMatches = k3Flag(req.ownerMatches, 0);
  }

  let tokenValid = 0;
  if (typeof req.expectedToken === "string" && typeof req.ownerIssuedToken === "string") {
    if (!isSha256Hex(req.expectedToken) || !isSha256Hex(req.ownerIssuedToken)) {
      tokenValid = -1;
    } else {
      tokenValid = req.ownerIssuedToken === req.expectedToken ? 1 : -1;
    }
  } else if (req.ownerIssuedTokenValid !== undefined) {
    tokenValid = k3Flag(req.ownerIssuedTokenValid, 0);
  }

  return v2MemoryLinkPolicy.verifyOwnerAllocationK3(
    tokenValid,
    callerSelfAccountedOnly,
    ownerMatches,
    capSplit.lo,
    capSplit.hi,
    regSplit.lo,
    regSplit.hi,
  );
}

export function ownershipTransitionK3(req) {
  if (!req || typeof req !== "object") return -1;
  const state = Number.isInteger(req.state) ? req.state : -1;
  const op = Number.isInteger(req.op) ? req.op : -1;
  const activeBorrowers = Number.isInteger(req.activeBorrowers) ? req.activeBorrowers : -1;
  const unaccountedCopies = Number.isInteger(req.unaccountedCopies) ? req.unaccountedCopies : -1;
  let genMatches = 0;
  if (req.capGeneration !== undefined && req.currentRegionGeneration !== undefined) {
    const capS = splitGeneration64(req.capGeneration);
    const regS = splitGeneration64(req.currentRegionGeneration);
    if (!capS || !regS) return -1;
    genMatches = capS.lo === regS.lo && capS.hi === regS.hi ? 1 : -1;
  } else if (req.genMatches !== undefined) {
    genMatches = k3Flag(req.genMatches, 0);
  }
  return v2MemoryLinkPolicy.ownershipTransitionK3(
    state,
    op,
    activeBorrowers,
    unaccountedCopies,
    genMatches,
  );
}

export function releaseRegionWithCopyQuarantine(region, copies) {
  if (!region || typeof region !== "object") {
    return Object.freeze({ verdict: -1, regionState: OWNERSHIP_STATE.QUARANTINED, copies: Object.freeze([]) });
  }
  const copyList = Array.isArray(copies) ? copies : [];
  let unaccounted = 0;
  let unverified = 0;
  const nextCopies = [];
  for (let i = 0; i < copyList.length; i++) {
    const c = copyList[i] || {};
    const accounted = c.accounted === true ? 1 : 0;
    const verified = c.verified === true ? 1 : 0;
    if (accounted !== 1) unaccounted += 1;
    else if (verified !== 1) unverified += 1;
    const nextState = v2MemoryLinkPolicy.nextCopyStateOnRelease(accounted, verified);
    nextCopies.push(Object.freeze({
      copyId: String(c.copyId ?? ("copy_" + i)),
      consumerId: String(c.consumerId ?? ""),
      accounted: accounted === 1,
      verified: verified === 1,
      state: nextState,
    }));
  }

  const transVerdict = ownershipTransitionK3({
    state: region.state,
    op: OWNERSHIP_OP.RELEASE,
    activeBorrowers: region.activeBorrowers ?? 0,
    unaccountedCopies: unaccounted,
    capGeneration: region.capGeneration ?? region.generation,
    currentRegionGeneration: region.generation,
  });
  const copyVerdict = v2MemoryLinkPolicy.consumerCopyQuarantineGateK3(1, unaccounted, unverified);
  const verdict = v2MemoryLinkPolicy.combineMemoryLinkVerdictsK3(transVerdict, copyVerdict);
  const regionState = verdict === 1 ? OWNERSHIP_STATE.RELEASED : OWNERSHIP_STATE.QUARANTINED;

  return Object.freeze({
    verdict,
    regionState,
    unaccountedCopies: unaccounted,
    unverifiedCopies: unverified,
    copies: Object.freeze(nextCopies),
  });
}

export function verifySecretBufReleaseK3(req) {
  if (!req || typeof req !== "object") return -1;
  const virtualLockOnly = req.virtualLockOnly === undefined ? 0 : k3Flag(req.virtualLockOnly, 1);
  const scrubDominatesAllExits = k3Flag(req.scrubDominatesAllExits, 0);
  const nonCtEscapeDetected = req.nonCtEscapeDetected === undefined ? 0 : k3Flag(req.nonCtEscapeDetected, 1);

  let scrubVerified = 0;
  if (typeof req.expectedReceipt === "string" && typeof req.scrubReceipt === "string") {
    if (!isSha256Hex(req.expectedReceipt) || !isSha256Hex(req.scrubReceipt)) {
      scrubVerified = -1;
    } else {
      scrubVerified = req.scrubReceipt === req.expectedReceipt ? 1 : -1;
    }
  } else if (req.scrubVerified !== undefined) {
    scrubVerified = k3Flag(req.scrubVerified, 0);
  }

  return v2MemoryLinkPolicy.secretBufReleaseGateK3(
    scrubVerified,
    virtualLockOnly,
    scrubDominatesAllExits,
    nonCtEscapeDetected,
  );
}

function canonicalizeValue(val) {
  if (val === null || typeof val !== "object") return val;
  if (Array.isArray(val)) return val.map(canonicalizeValue);
  const keys = Object.keys(val).sort();
  const out = {};
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    out[k] = canonicalizeValue(val[k]);
  }
  return out;
}

export function computeCanonicalLinkTableDigest(linkTable) {
  const entries = Array.isArray(linkTable?.entries) ? linkTable.entries : [];
  const normalizedEntries = entries.map((e) => canonicalizeValue({
    module: String(e?.module ?? ""),
    exportName: String(e?.exportName ?? ""),
    tier: String(e?.tier ?? ""),
    abiSha256: String(e?.abiSha256 ?? ""),
    wasmSha256: String(e?.wasmSha256 ?? ""),
    ambientImports: Array.isArray(e?.ambientImports) ? e.ambientImports.slice().sort() : [],
    dependsOn: Array.isArray(e?.dependsOn) ? e.dependsOn.slice().sort() : [],
  }));
  normalizedEntries.sort((a, b) => {
    if (a.module !== b.module) return a.module < b.module ? -1 : 1;
    if (a.exportName !== b.exportName) return a.exportName < b.exportName ? -1 : 1;
    return 0;
  });
  const canonicalPayload = JSON.stringify({
    schema: String(linkTable?.schema ?? LINK_TABLE_SCHEMA),
    entries: normalizedEntries,
  });
  return crypto.createHash("sha256").update(canonicalPayload, "utf8").digest("hex");
}

export function validateLinkTable(linkTable, opts = {}) {
  if (!linkTable || typeof linkTable !== "object" || linkTable.schema !== LINK_TABLE_SCHEMA) {
    return Object.freeze({ verdict: -1, entryVerdicts: Object.freeze([]), dagVerdict: -1, digest: "" });
  }
  const entries = Array.isArray(linkTable.entries) ? linkTable.entries : null;
  if (!entries) {
    return Object.freeze({ verdict: -1, entryVerdicts: Object.freeze([]), dagVerdict: -1, digest: "" });
  }

  const expectedHashes = opts && typeof opts.expectedHashes === "object" && opts.expectedHashes !== null
    ? opts.expectedHashes
    : Object.create(null);

  const entryVerdicts = [];
  let combined = 1;

  // Build plain-object module DAG structures (zero Set/Map)
  const nodes = Object.create(null);
  const adj = Object.create(null);
  const indeg = Object.create(null);
  const moduleTier = Object.create(null);
  let hasSelfLoop = 0;

  for (let i = 0; i < entries.length; i++) {
    const e = entries[i] || {};
    const modName = typeof e.module === "string" ? e.module : "";
    const tier = typeof e.tier === "string" ? e.tier : "";
    if (modName.length > 0) {
      if (!(modName in nodes)) {
        nodes[modName] = true;
        adj[modName] = [];
        indeg[modName] = 0;
      }
      if (tier.length > 0) moduleTier[modName] = tier;
    }
  }

  // Second pass: edges, tier isolation, and entry gates
  let edgeCount = 0;
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i] || {};
    const modName = typeof e.module === "string" ? e.module : "";
    const expName = typeof e.exportName === "string" ? e.exportName : "";
    const tier = typeof e.tier === "string" ? e.tier : "";
    const ambientCount = Array.isArray(e.ambientImports)
      ? e.ambientImports.length
      : (Number.isInteger(e.ambientImportCount) ? e.ambientImportCount : 0);

    const hashStr = typeof e.wasmSha256 === "string" && e.wasmSha256.length > 0
      ? e.wasmSha256
      : (typeof e.abiSha256 === "string" ? e.abiSha256 : "");
    const hashPresent = hashStr.length > 0 ? 1 : 0;
    let hashMatches = 0;
    if (hashPresent === 1) {
      if (!isSha256Hex(hashStr)) {
        hashMatches = -1;
      } else if (modName in expectedHashes) {
        hashMatches = expectedHashes[modName] === hashStr ? 1 : -1;
      } else {
        hashMatches = 1;
      }
    }

    let crossTierViolation = 0;
    const deps = Array.isArray(e.dependsOn) ? e.dependsOn : [];
    const seenDep = Object.create(null);
    for (let j = 0; j < deps.length; j++) {
      const dep = typeof deps[j] === "string" ? deps[j] : "";
      if (dep.length === 0) continue;
      if (dep === modName) {
        hasSelfLoop = 1;
      }
      // Enforce core-helpers vs fungi-helpers TCB isolation: core-helpers cannot depend on fungi-helpers
      const depTier = moduleTier[dep] || "";
      if (tier === "core-helpers" && depTier === "fungi-helpers") {
        crossTierViolation = 1;
      }
      if (!(dep in nodes)) {
        nodes[dep] = true;
        adj[dep] = [];
        indeg[dep] = 0;
      }
      if (!(dep in seenDep) && modName.length > 0) {
        seenDep[dep] = true;
        adj[dep].push(modName);
        indeg[modName] = (indeg[modName] || 0) + 1;
        edgeCount += 1;
      }
    }

    const ev = v2MemoryLinkPolicy.validateLinkEntryK3(
      modName.length,
      expName.length,
      hashPresent,
      hashMatches,
      ambientCount,
      crossTierViolation,
    );
    entryVerdicts.push(ev);
    combined = v2MemoryLinkPolicy.combineMemoryLinkVerdictsK3(combined, ev);
  }

  // Kahn's topological sort using plain array queue
  const nodeNames = Object.keys(nodes);
  const queue = [];
  for (let i = 0; i < nodeNames.length; i++) {
    if (indeg[nodeNames[i]] === 0) queue.push(nodeNames[i]);
  }
  let head = 0;
  let visited = 0;
  while (head < queue.length) {
    const cur = queue[head];
    head += 1;
    visited += 1;
    const nexts = adj[cur] || [];
    for (let i = 0; i < nexts.length; i++) {
      const nxt = nexts[i];
      indeg[nxt] -= 1;
      if (indeg[nxt] === 0) queue.push(nxt);
    }
  }

  const hasCycle = visited !== nodeNames.length ? 1 : 0;
  const dagVerdict = v2MemoryLinkPolicy.validateLinkDagK3(
    nodeNames.length,
    edgeCount,
    visited,
    hasSelfLoop,
    hasCycle,
  );
  combined = v2MemoryLinkPolicy.combineMemoryLinkVerdictsK3(combined, dagVerdict);

  // Slice 84: Post-link call ABI verification (arity, read/write/move ownership convention, return type)
  const linkCalls = Array.isArray(linkTable.calls)
    ? linkTable.calls
    : (Array.isArray(opts.calls) ? opts.calls : null);
  const linkMethods = Array.isArray(linkTable.methodResolutions)
    ? linkTable.methodResolutions
    : (Array.isArray(opts.methodResolutions) ? opts.methodResolutions : []);
  let callAbiVerdict = 1;
  let callAbiFailures = Object.freeze([]);
  if (linkCalls !== null || linkMethods.length > 0) {
    const abiRes = verifyPostLinkCallAbiK3({
      callees: entries,
      calls: linkCalls || [],
      linkTableVerdict: combined,
      methodResolutions: linkMethods,
    });
    callAbiVerdict = abiRes.verdict;
    callAbiFailures = abiRes.failures;
    combined = v2MemoryLinkPolicy.combineMemoryLinkVerdictsK3(combined, callAbiVerdict);
  }

  const digest = computeCanonicalLinkTableDigest(linkTable);

  return Object.freeze({
    verdict: combined,
    entryVerdicts: Object.freeze(entryVerdicts),
    dagVerdict,
    callAbiVerdict,
    callAbiFailures,
    nodeCount: nodeNames.length,
    edgeCount,
    visitedCount: visited,
    hasSelfLoop: hasSelfLoop === 1,
    hasCycle: hasCycle === 1,
    digest,
  });
}

export function combineMemoryLinkVerdictsK3(a, b) {
  return v2MemoryLinkPolicy.combineMemoryLinkVerdictsK3(a | 0, b | 0);
}
