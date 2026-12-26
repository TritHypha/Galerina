import {openSync, readSync, closeSync} from "node:fs";
import {createHash} from "node:crypto";
import {K3_ACL_CALLER_PINS} from "./k3-acl-caller.mjs";
import {
  evaluateFreshMemoryAclAuthority,
  isFreshMemoryAclAdmission,
  recordFreshMemoryAclEffect,
  verifyFreshCustodyWasm,
} from "./k3-acl-final-authority.mjs";

const WASM_SIZE = 2845;
const WASM_SHA256 = "c4f587897fed1b2c776c0d48167ab0a337f10291e79fbd916891a2bbd0a1efb5";

function loadPhase3Gate() {
  let fd;
  try {
    fd = openSync(new URL("../wasm/phase3_custody_gates.wasm", import.meta.url), "r");
    const buffer = Buffer.alloc(WASM_SIZE + 1);
    let count = 0;
    while (count < buffer.length) {
      const n = readSync(fd, buffer, count, buffer.length - count, null);
      if (n === 0) break;
      count += n;
    }
    closeSync(fd);
    fd = undefined;
    const bytes = buffer.subarray(0, count);
    if (count !== WASM_SIZE) return false;
    if (createHash("sha256").update(bytes).digest("hex") !== WASM_SHA256) return false;
    if (!WebAssembly.validate(bytes)) return false;
    const mod = new WebAssembly.Module(bytes);
    if (WebAssembly.Module.imports(mod).length !== 0) return false;
    return new WebAssembly.Instance(mod).exports;
  } catch {
    if (fd !== undefined) {
      try { closeSync(fd); } catch { return false; }
    }
    return false;
  }
}

const gate = loadPhase3Gate();

export const PHASE3_CUSTODY_WASM_PIN = Object.freeze({
  bytes: WASM_SIZE,
  sha256: WASM_SHA256,
  imports: 0,
  loaded: gate !== false,
});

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

function toIntOrZero(v) {
  if (typeof v !== "number" || !Number.isInteger(v)) return 0;
  return v;
}

function k3Flag(v) {
  if (v === 1 || v === -1 || v === 0) return v;
  if (v === true) return 1;
  if (v === false) return -1;
  return 0;
}

function binaryFlag(v) {
  if (v === 1 || v === true) return 1;
  if (v === 0 || v === false) return 0;
  return -2;
}

// ============================================================================
// Domain 0: K3 Primitives (RD-0664)
// ============================================================================

export function k3Not(a) {
  if (!gate) return 0;
  return gate.k3Not(toIntOrZero(a));
}

export function k3And(a, b) {
  if (!gate) return 0;
  return gate.k3And(toIntOrZero(a), toIntOrZero(b));
}

export function k3Or(a, b) {
  if (!gate) return 0;
  return gate.k3Or(toIntOrZero(a), toIntOrZero(b));
}

export function k3ComposeGate(a, b) {
  if (!gate) return 0;
  return gate.k3ComposeGate(toIntOrZero(a), toIntOrZero(b));
}

export function k3RequirePositiveExit(verdict) {
  if (!gate) return 0;
  return gate.k3RequirePositiveExit(toIntOrZero(verdict));
}

// ============================================================================
// Domain 1: RD-1413 Protected Input Custody Gate
// ============================================================================

export function evaluateProtectedInputRD1413(input) {
  const scratch = input && input.scratchBuffer ? input.scratchBuffer : null;
  try {
    if (!gate || !input || typeof input !== "object") {
      return Object.freeze({verdict: 0, admitted: false, reason: "MISSING_EVIDENCE"});
    }
    const verdict = gate.rd1413ProtectedInputGateK3(
      k3Flag(input.providerVerified),
      k3Flag(input.operationMatch),
      binaryFlag(input.cachedAuth),
      k3Flag(input.permissionCurrent),
      k3Flag(input.ownerAllocIdPresent),
      k3Flag(input.evidenceFresh),
    );
    const exitVerdict = gate.k3RequirePositiveExit(verdict);
    return Object.freeze({
      verdict: exitVerdict,
      admitted: exitVerdict === 1,
      reason: exitVerdict === 1 ? "ADMITTED" : (exitVerdict === -1 ? "DENIED" : "UNKNOWN_WITHHELD"),
    });
  } finally {
    scrubBytes(scratch);
  }
}

// ============================================================================
// Domain 2: RD-1414 Independent Consumer-Owned Copy Ledger & Quarantine
// ============================================================================

const QUARANTINE_REASONS = Object.freeze([
  "CLEAN_RELEASE",
  "BORROWERS_ACTIVE",
  "UNACCOUNTED_COPIES_QUARANTINED",
  "UNRELEASED_COPIES_QUARANTINED",
  "UNSCRUBBED_COPIES_QUARANTINED",
  "LEDGER_INCONSISTENT_DENY",
]);

export function createConsumerCopyLedgerRD1414() {
  const originals = Object.create(null);
  const copies = Object.create(null);

  function registerOriginal(allocId, ownerId) {
    if (typeof allocId !== "string" || allocId.length === 0) return Object.freeze({verdict: -1, ok: false});
    if (typeof ownerId !== "string" || ownerId.length === 0) return Object.freeze({verdict: -1, ok: false});
    if (Object.prototype.hasOwnProperty.call(originals, allocId)) return Object.freeze({verdict: -1, ok: false});
    originals[allocId] = {
      allocId,
      ownerId,
      activeBorrowers: 0,
      copyIds: [],
      unaccountedIds: [],
      released: false,
    };
    return Object.freeze({verdict: 1, ok: true});
  }

  function addBorrower(allocId) {
    if (!Object.prototype.hasOwnProperty.call(originals, allocId)) return -1;
    originals[allocId].activeBorrowers += 1;
    return 1;
  }

  function drainBorrower(allocId) {
    if (!Object.prototype.hasOwnProperty.call(originals, allocId)) return -1;
    if (originals[allocId].activeBorrowers <= 0) return -1;
    originals[allocId].activeBorrowers -= 1;
    return 1;
  }

  function registerConsumerCopy(allocId, copyId, consumerId, payloadBuffer) {
    if (!Object.prototype.hasOwnProperty.call(originals, allocId)) return Object.freeze({verdict: -1, ok: false});
    if (typeof copyId !== "string" || copyId.length === 0) return Object.freeze({verdict: -1, ok: false});
    if (typeof consumerId !== "string" || consumerId.length === 0) return Object.freeze({verdict: -1, ok: false});
    if (Object.prototype.hasOwnProperty.call(copies, copyId)) return Object.freeze({verdict: -1, ok: false});
    copies[copyId] = {
      copyId,
      allocId,
      consumerId,
      accounted: 1,
      released: 0,
      scrubbed: 0,
      state: "ACTIVE",
      payloadBuffer: payloadBuffer || null,
    };
    originals[allocId].copyIds.push(copyId);
    return Object.freeze({verdict: 1, ok: true});
  }

  function recordUnaccountedCopy(allocId, copyId) {
    if (!Object.prototype.hasOwnProperty.call(originals, allocId)) return Object.freeze({verdict: -1, ok: false});
    if (typeof copyId !== "string" || copyId.length === 0) return Object.freeze({verdict: -1, ok: false});
    originals[allocId].unaccountedIds.push(copyId);
    copies[copyId] = {
      copyId,
      allocId,
      consumerId: "UNKNOWN",
      accounted: 0,
      released: 0,
      scrubbed: 0,
      state: "UNACCOUNTED",
      payloadBuffer: null,
    };
    return Object.freeze({verdict: 0, ok: true});
  }

  function releaseConsumerCopy(copyId, releaseReceiptVerified, scrubReceiptVerified) {
    if (!Object.prototype.hasOwnProperty.call(copies, copyId)) return Object.freeze({verdict: -1, ok: false});
    const entry = copies[copyId];
    try {
      if (releaseReceiptVerified === 1) {
        entry.released = 1;
      }
      if (releaseReceiptVerified === 1 && scrubReceiptVerified === 1) {
        entry.scrubbed = 1;
        entry.state = "RELEASED_AND_SCRUBBED";
        return Object.freeze({verdict: 1, ok: true, state: entry.state});
      }
      return Object.freeze({verdict: 0, ok: false, state: entry.state});
    } finally {
      if (scrubReceiptVerified === 1) {
        scrubBytes(entry.payloadBuffer);
      }
    }
  }

  function releaseOriginal(allocId) {
    if (!gate) {
      return Object.freeze({verdict: 0, released: false, reasonCode: 5, reason: "WASM_UNAVAILABLE", quarantinedCopyIds: Object.freeze([])});
    }
    if (!Object.prototype.hasOwnProperty.call(originals, allocId)) {
      return Object.freeze({verdict: -1, released: false, reasonCode: 5, reason: "UNKNOWN_ALLOCATION", quarantinedCopyIds: Object.freeze([])});
    }
    const orig = originals[allocId];
    let verifiedReleased = 0;
    let verifiedScrubbed = 0;
    for (let i = 0; i < orig.copyIds.length; i += 1) {
      const c = copies[orig.copyIds[i]];
      if (c && c.released === 1) verifiedReleased += 1;
      if (c && c.released === 1 && c.scrubbed === 1) verifiedScrubbed += 1;
    }
    const totalCopies = orig.copyIds.length;
    const unaccounted = orig.unaccountedIds.length;

    const verdict = gate.rd1414CopyLedgerReleaseGateK3(
      1,
      orig.activeBorrowers,
      totalCopies,
      verifiedReleased,
      verifiedScrubbed,
      unaccounted,
    );
    const reasonCode = gate.rd1414CopyQuarantineReason(
      orig.activeBorrowers,
      totalCopies,
      verifiedReleased,
      verifiedScrubbed,
      unaccounted,
    );
    const quarantined = [];
    const allIds = orig.copyIds.concat(orig.unaccountedIds);
    for (let i = 0; i < allIds.length; i += 1) {
      const c = copies[allIds[i]];
      if (!c) continue;
      const nextState = gate.rd1414CopyStateOnOrigRelease(c.accounted, c.released, c.scrubbed);
      if (nextState === 2) {
        c.state = "QUARANTINED";
        quarantined.push(c.copyId);
      } else {
        c.state = "RELEASED_AND_SCRUBBED";
      }
    }
    if (verdict === 1) {
      orig.released = true;
    }
    return Object.freeze({
      verdict,
      released: verdict === 1,
      reasonCode,
      reason: QUARANTINE_REASONS[reasonCode] || "LEDGER_INCONSISTENT_DENY",
      quarantinedCopyIds: Object.freeze(quarantined),
    });
  }

  function getCopyState(copyId) {
    if (!Object.prototype.hasOwnProperty.call(copies, copyId)) return "MISSING";
    return copies[copyId].state;
  }

  return Object.freeze({
    registerOriginal,
    addBorrower,
    drainBorrower,
    registerConsumerCopy,
    recordUnaccountedCopy,
    releaseConsumerCopy,
    releaseOriginal,
    getCopyState,
  });
}

// ============================================================================
// Domain 3: RD-1415 & RD-0606 Authorized Output & Durable Release Receipts
// ============================================================================

export function evaluateAuthorizedOutputRD1415(input) {
  const outputScratch = input && input.outputScratch ? input.outputScratch : null;
  let verdict = 0;
  try {
    if (!gate || !input || typeof input !== "object") {
      return Object.freeze({verdict: 0, admitted: false, reason: "MISSING_EVIDENCE"});
    }
    const genId = typeof input.generationId === "number" && Number.isInteger(input.generationId)
      ? input.generationId
      : 0;
    verdict = gate.rd1415AuthorizedOutputGateK3(
      k3Flag(input.recipientVerified),
      k3Flag(input.grantCurrent),
      binaryFlag(input.cachedAuth),
      k3Flag(input.epochMatched),
      k3Flag(input.flushReturnedOk),
      k3Flag(input.storageContractVerified),
      genId,
    );
    const exitVerdict = gate.k3RequirePositiveExit(verdict);
    return Object.freeze({
      verdict: exitVerdict,
      admitted: exitVerdict === 1,
      reason: exitVerdict === 1 ? "OUTPUT_AUTHORIZED" : (exitVerdict === -1 ? "OUTPUT_DENIED" : "OUTPUT_WITHHELD_UNKNOWN"),
    });
  } finally {
    if (verdict !== 1) {
      scrubBytes(outputScratch);
    }
  }
}

// ============================================================================
// Domain 4: RD-1229 & RD-1306 Explicit Windows OS Qualification Gates
// ============================================================================

export function qualifyVirtualQueryRD1229(input) {
  if (!gate || !input || typeof input !== "object") return 0;
  return gate.rd1229VirtualQueryGateK3(
    k3Flag(input.snapshotObserved),
    k3Flag(input.expectedProtectMatch),
    binaryFlag(input.claimsContinuousOwnership),
  );
}

export function qualifyVirtualLockRD1229(input) {
  if (!gate || !input || typeof input !== "object") return 0;
  return gate.rd1229VirtualLockGateK3(
    k3Flag(input.lockSucceeded),
    k3Flag(input.withinWorkingSetBound),
    binaryFlag(input.claimsErasure),
    binaryFlag(input.claimsCopyAccounting),
  );
}

export function qualifyAppContainerRD1229(input) {
  if (!gate || !input || typeof input !== "object") return 0;
  return gate.rd1229AppContainerGateK3(
    k3Flag(input.profileQualified),
    binaryFlag(input.platformTestSkipped),
    k3Flag(input.capabilitySidVerified),
  );
}

export function qualifyFileIdentityRD1306(input) {
  if (!gate || !input || typeof input !== "object") return 0;
  return gate.rd1306FileIdentityGateK3(
    k3Flag(input.fileIdBound),
    k3Flag(input.accessRightsVerified),
    k3Flag(input.sharingModeVerified),
    k3Flag(input.bytesConsumedBound),
    k3Flag(input.consumerBound),
    binaryFlag(input.claimsImmutabilityFromIdAlone),
  );
}

export function qualifyProcessLifetimeReleaseRD1229(input) {
  if (!gate || !input || typeof input !== "object") return 0;
  return gate.rd1229ProcessLifetimeReleaseGateK3(
    k3Flag(input.processExitObserved),
    k3Flag(input.terminationReceiptVerified),
    k3Flag(input.exitCodeRecorded),
    k3Flag(input.handlesClosed),
  );
}

// ============================================================================
// Domain 5: RD-1895 & RD-2073 Separate Guest vs Host Memory Accounting
// ============================================================================

export function evaluateCategoryGrowthRD1895(currentUsage, delta, categoryCeiling) {
  if (!gate) return 0;
  return gate.rd1895CategoryGrowthGateK3(
    toIntOrZero(currentUsage),
    toIntOrZero(delta),
    toIntOrZero(categoryCeiling),
  );
}

export function evaluateMemoryBudgetRD1895(input) {
  if (!gate || !input || typeof input !== "object") {
    return Object.freeze({verdict: 0, admitted: false});
  }
  const verdict = gate.rd1895FourCategoryBudgetGateK3(
    toIntOrZero(input.guestCur),
    toIntOrZero(input.guestDelta),
    toIntOrZero(input.guestMax),
    toIntOrZero(input.hostCur),
    toIntOrZero(input.hostDelta),
    toIntOrZero(input.hostMax),
    toIntOrZero(input.rtCur),
    toIntOrZero(input.rtDelta),
    toIntOrZero(input.rtMax),
    toIntOrZero(input.stackCur),
    toIntOrZero(input.stackDelta),
    toIntOrZero(input.stackMax),
    toIntOrZero(input.aggregateMax),
    k3Flag(input.evidenceObserved),
  );
  return Object.freeze({verdict, admitted: verdict === 1});
}

// ============================================================================
// Domain 6: RD-0664 Cross-Project Owner-Identity & Worker Cancellation Gate
// ============================================================================

const WORKER_STATES = Object.freeze({
  1: "ACTIVE",
  2: "RELEASED_CONFIRMED",
  3: "QUARANTINED_CHARGED",
  [-1]: "DENIED_VIOLATION",
});

export function evaluateCrossProjectWorkerRD0664(input) {
  if (!gate || !input || typeof input !== "object") {
    return Object.freeze({verdict: 0, state: "DENIED_VIOLATION", memoryMustRemainCharged: true});
  }
  const verdict = gate.rd0664CrossProjectWorkerGateK3(
    k3Flag(input.ownerIdMatches),
    k3Flag(input.repoContractValid),
    k3Flag(input.reservationActive),
    binaryFlag(input.cancelRequested),
    k3Flag(input.cancelReceiptVerified),
    binaryFlag(input.memoryStillCharged),
  );
  const stateCode = gate.rd0664WorkerCancelState(
    binaryFlag(input.cancelRequested),
    k3Flag(input.cancelReceiptVerified),
    binaryFlag(input.memoryStillCharged),
  );
  const state = WORKER_STATES[stateCode] || "DENIED_VIOLATION";
  return Object.freeze({
    verdict,
    state,
    memoryMustRemainCharged: state !== "RELEASED_CONFIRMED",
  });
}


// ============================================================================
// Domain 7: RD-3579 Real Memory Caller Wiring for k3-acl
// ============================================================================

export {K3_ACL_CALLER_PINS};

export function evaluateProtectedInputWithAclRD3579(input) {
  const scratch = input && input.scratchBuffer ? input.scratchBuffer : null;
  try {
    if (!gate || !input || typeof input !== "object") {
      return Object.freeze({
        verdict: 0,
        exit: 0,
        admitted: false,
        custodyVerdict: 0,
        entitlement: 0,
        permission: 0,
        aclSourceVerdict: 0,
        effectCount: 0,
        reasonCode: 3,
        reason: "ACL_UNAVAILABLE_UNKNOWN",
        custodyReason: "MISSING_EVIDENCE",
      });
    }
    const custody = evaluateProtectedInputRD1413({
      providerVerified: input.providerVerified,
      operationMatch: input.operationMatch,
      cachedAuth: input.cachedAuth,
      permissionCurrent: input.permissionCurrent,
      ownerAllocIdPresent: input.ownerAllocIdPresent,
      evidenceFresh: input.evidenceFresh,
    });
    const callback = input.executeEffect;
    let aclDecision = evaluateFreshMemoryAclAuthority({
      principal: input.principal,
      resource: input.resource,
      action: input.action,
      aclSource: input.aclSource,
      effectAuth: input.effectAuth,
      cachedAuth: input.cachedAuth,
      memoryCustodyVerdict: custody.verdict,
    }, () => verifyFreshCustodyWasm(new URL("../wasm/phase3_custody_gates.wasm", import.meta.url), WASM_SIZE, WASM_SHA256));
    if (isFreshMemoryAclAdmission(aclDecision)) {
      if (typeof callback === "function") {
        callback();
        aclDecision = recordFreshMemoryAclEffect(aclDecision);
      }
    }
    return Object.freeze({
      verdict: aclDecision.verdict,
      exit: aclDecision.exit,
      admitted: aclDecision.admitted,
      custodyVerdict: custody.verdict,
      entitlement: aclDecision.entitlement,
      permission: aclDecision.permission,
      aclSourceVerdict: aclDecision.aclSourceVerdict,
      effectCount: aclDecision.effectCount,
      reasonCode: aclDecision.reasonCode,
      reason: aclDecision.reason,
      custodyReason: custody.reason,
    });
  } finally {
    scrubBytes(scratch);
  }
}
