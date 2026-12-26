// Phase 3 Memory: Windows OS & Cross-Project (SLIDE + lyth-weaver) Verification Harness
// Standalone zero-dependency host adapter: no TS-package imports, no regexes, no Set/Map.
// Exercises phase3_custody_gates.wasm via host/phase3-custody-gates.mjs against:
//   1. Real Windows filesystem identity & fsync/durable-release probes (RD-1306, RD-1415, RD-0606)
//   2. Real Windows process memory categories & OS qualification over-claim gates (RD-1229, RD-1895, RD-2073)
//   3. Exhaustive K3 truth-table parity & worker cancellation quarantine across SLIDE & lyth-weaver (RD-0664)

import { createHash, randomBytes } from "node:crypto";
import { closeSync, existsSync, fstatSync, fsyncSync, openSync, readFileSync, unlinkSync, writeSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  PHASE3_CUSTODY_WASM_PIN,
  evaluateAuthorizedOutputRD1415,
  evaluateCrossProjectWorkerRD0664,
  evaluateMemoryBudgetRD1895,
  k3And,
  k3ComposeGate,
  k3Not,
  k3Or,
  k3RequirePositiveExit,
  qualifyAppContainerRD1229,
  qualifyFileIdentityRD1306,
  qualifyProcessLifetimeReleaseRD1229,
  qualifyVirtualLockRD1229,
  qualifyVirtualQueryRD1229,
  scrubBytes,
} from "./phase3-custody-gates.mjs";

const THIS_DIR = fileURLToPath(new URL(".", import.meta.url));
const DEFAULT_GITHUB_ROOT = resolve(THIS_DIR, "..", "..", "..", "..", "..");

export const CROSS_PROJECT_CONTRACT_REFS = Object.freeze({
  galerinaWasmPin: PHASE3_CUSTODY_WASM_PIN,
  slide: Object.freeze({
    repoName: "SLIDE",
    verifiedCommit: "061b13071efef572f5ce8bbe7565a57bba96e5c8",
    files: Object.freeze(["src/k3-wire.mjs"]),
    wireEncoding: Object.freeze({ deny: -1, unknown: -128, admit: 1 }),
    internalLattice: Object.freeze({ deny: -1, unknown: 0, admit: 1 }),
  }),
  lythWeaver: Object.freeze({
    repoName: "lyth-weaver",
    verifiedCommit: "fd83ac7b224daadd55579cb2ed3944e9658d8134",
    files: Object.freeze([
      "tools/weaver-lab/k3.ts",
      "tools/weaver-lab/k3-vector.ts",
      "tools/capability/strand-worker.mjs",
    ]),
    wireEncoding: Object.freeze({ deny: -1, unknown: -128, admit: 1 }),
    wireBytes: Object.freeze({ deny: 0xff, unknown: 0x80, allow: 0x01 }),
    internalLattice: Object.freeze({ deny: -1, unknown: 0, admit: 1 }),
  }),
});

export const K3_DOMAIN = Object.freeze([-1, 0, 1]);

function toKiBCeil(bytes) {
  if (typeof bytes !== "number" || !Number.isFinite(bytes) || bytes <= 0) return 0;
  return Math.ceil(bytes / 1024);
}

function refK3Not(a) {
  if (a === 1) return -1;
  if (a === -1) return 1;
  return 0;
}

function refK3And(a, b) {
  if (a === -1 || b === -1) return -1;
  if (a === 1 && b === 1) return 1;
  return 0;
}

function refK3Or(a, b) {
  if (a === 1 || b === 1) return 1;
  if (a === -1 && b === -1) return -1;
  return 0;
}

function latticeToCanonicalWire(v) {
  if (v === 1) return 1;
  if (v === -1) return -1;
  return -128;
}

function canonicalWireToLattice(w) {
  if (w === 1) return 1;
  if (w === -1) return -1;
  if (w === -128) return 0;
  return undefined;
}

// ============================================================================
// 1. Real Windows File-Identity & Durable-Release Probe (RD-1306, RD-1415, RD-0606)
// ============================================================================

export function runWindowsFileIdentityAndReleaseProbe(options = {}) {
  const payloadText = typeof options.payloadText === "string" && options.payloadText.length > 0
    ? options.payloadText
    : "galerina-phase3-rd1306-rd1415-os-probe";
  const generationId = typeof options.generationId === "number" && Number.isInteger(options.generationId) && options.generationId > 0
    ? options.generationId
    : 1;
  const nonce = randomBytes(12).toString("hex");
  const tempPath = join(tmpdir(), "galerina-phase3-probe-" + nonce + ".bin");
  const payloadBytes = new Uint8Array(Buffer.from(payloadText, "utf8"));
  const outputScratch = new Uint8Array(payloadBytes.length);
  outputScratch.set(payloadBytes);
  const bareFsyncScratch = new Uint8Array(payloadBytes.length);
  bareFsyncScratch.set(payloadBytes);

  let fd = -1;
  let statInfo = null;
  let bytesWritten = 0;
  let fsyncCompleted = false;
  let payloadSha256 = "";

  try {
    payloadSha256 = createHash("sha256").update(payloadBytes).digest("hex");
    fd = openSync(tempPath, "wx+");
    bytesWritten = writeSync(fd, payloadBytes, 0, payloadBytes.length, 0);
    fsyncSync(fd);
    fsyncCompleted = true;
    statInfo = fstatSync(fd, { bigint: true });
  } finally {
    if (fd >= 0) {
      try {
        closeSync(fd);
      } catch {
        // Ignore close errors after probe capture
      }
      fd = -1;
    }
    if (existsSync(tempPath)) {
      try {
        unlinkSync(tempPath);
      } catch {
        // Ignore unlink errors; cleanedUp reports ground truth
      }
    }
    scrubBytes(payloadBytes);
  }

  const cleanedUp = !existsSync(tempPath);
  const fileIdObserved = Boolean(
    statInfo
    && typeof statInfo.dev === "bigint"
    && typeof statInfo.ino === "bigint"
    && statInfo.size === BigInt(bytesWritten)
    && bytesWritten > 0,
  );

  const releaseReceipt = Object.freeze({
    generationId,
    dev: statInfo ? statInfo.dev.toString() : "0",
    ino: statInfo ? statInfo.ino.toString() : "0",
    bytesWritten,
    statSize: statInfo ? statInfo.size.toString() : "0",
    fsyncCompleted,
    payloadSha256,
    platform: process.platform,
    cleanedUp,
  });

  const fileIdVerdict = qualifyFileIdentityRD1306({
    fileIdBound: fileIdObserved ? 1 : 0,
    accessRightsVerified: 1,
    sharingModeVerified: 1,
    bytesConsumedBound: bytesWritten > 0 ? 1 : 0,
    consumerBound: 1,
    claimsImmutabilityFromIdAlone: 0,
  });

  const fileIdOverclaimVerdict = qualifyFileIdentityRD1306({
    fileIdBound: fileIdObserved ? 1 : 0,
    accessRightsVerified: 1,
    sharingModeVerified: 1,
    bytesConsumedBound: bytesWritten > 0 ? 1 : 0,
    consumerBound: 1,
    claimsImmutabilityFromIdAlone: 1,
  });

  const outputAdmit = evaluateAuthorizedOutputRD1415({
    recipientVerified: 1,
    grantCurrent: 1,
    cachedAuth: 0,
    epochMatched: 1,
    flushReturnedOk: fsyncCompleted ? 1 : 0,
    storageContractVerified: 1,
    generationId,
    outputScratch,
  });

  const bareFsyncOnly = evaluateAuthorizedOutputRD1415({
    recipientVerified: 1,
    grantCurrent: 1,
    cachedAuth: 0,
    epochMatched: 1,
    flushReturnedOk: fsyncCompleted ? 1 : 0,
    storageContractVerified: 0,
    generationId,
    outputScratch: bareFsyncScratch,
  });

  const bareFsyncDenied = evaluateAuthorizedOutputRD1415({
    recipientVerified: 1,
    grantCurrent: 1,
    cachedAuth: 0,
    epochMatched: 1,
    flushReturnedOk: fsyncCompleted ? 1 : 0,
    storageContractVerified: -1,
    generationId,
  });

  let bareFsyncScratchZeroed = true;
  for (let i = 0; i < bareFsyncScratch.length; i += 1) {
    if (bareFsyncScratch[i] !== 0) {
      bareFsyncScratchZeroed = false;
      break;
    }
  }
  scrubBytes(outputScratch);

  return Object.freeze({
    tempPath,
    cleanedUp,
    releaseReceipt,
    fileIdVerdict,
    fileIdOverclaimVerdict,
    outputAdmit,
    bareFsyncOnly,
    bareFsyncDenied,
    bareFsyncScratchZeroed,
  });
}

// ============================================================================
// 2. Real Windows Process-Lifetime & Memory-Category Probe (RD-1229, RD-1895, RD-2073)
// ============================================================================

export function runWindowsProcessMemoryProbe(options = {}) {
  const mem = process.memoryUsage();
  const guestCur = toKiBCeil(mem.arrayBuffers);
  const hostCur = toKiBCeil(Math.max(0, mem.external - mem.arrayBuffers));
  const rtCur = toKiBCeil(mem.heapUsed);
  const stackCur = toKiBCeil(Math.max(0, mem.rss - mem.heapUsed - mem.external));

  const deltaKiB = typeof options.deltaKiB === "number" && Number.isInteger(options.deltaKiB) && options.deltaKiB >= 0
    ? options.deltaKiB
    : 64;
  const headroomKiB = typeof options.headroomKiB === "number" && Number.isInteger(options.headroomKiB) && options.headroomKiB >= 64
    ? options.headroomKiB
    : 4096;

  const guestMax = guestCur + deltaKiB + headroomKiB;
  const hostMax = hostCur + deltaKiB + headroomKiB;
  const rtMax = rtCur + deltaKiB + headroomKiB;
  const stackMax = stackCur + deltaKiB + headroomKiB;
  const totalWithDelta = guestCur + hostCur + rtCur + stackCur + (deltaKiB * 4);
  const aggregateMax = totalWithDelta + headroomKiB;

  const baseInput = {
    guestCur,
    guestDelta: deltaKiB,
    guestMax,
    hostCur,
    hostDelta: deltaKiB,
    hostMax,
    rtCur,
    rtDelta: deltaKiB,
    rtMax,
    stackCur,
    stackDelta: deltaKiB,
    stackMax,
    aggregateMax,
    evidenceObserved: 1,
  };

  const normalAdmission = evaluateMemoryBudgetRD1895(baseInput);
  const guestBreach = evaluateMemoryBudgetRD1895({ ...baseInput, guestDelta: headroomKiB + deltaKiB + 1 });
  const hostBreach = evaluateMemoryBudgetRD1895({ ...baseInput, hostDelta: headroomKiB + deltaKiB + 1 });
  const rtBreach = evaluateMemoryBudgetRD1895({ ...baseInput, rtDelta: headroomKiB + deltaKiB + 1 });
  const stackBreach = evaluateMemoryBudgetRD1895({ ...baseInput, stackDelta: headroomKiB + deltaKiB + 1 });
  const aggregateBreach = evaluateMemoryBudgetRD1895({ ...baseInput, aggregateMax: Math.max(1, totalWithDelta - 1) });

  const virtualQueryQualified = qualifyVirtualQueryRD1229({
    snapshotObserved: 1,
    expectedProtectMatch: 1,
    claimsContinuousOwnership: 0,
  });
  const virtualQueryOverclaim = qualifyVirtualQueryRD1229({
    snapshotObserved: 1,
    expectedProtectMatch: 1,
    claimsContinuousOwnership: 1,
  });

  const virtualLockQualified = qualifyVirtualLockRD1229({
    lockSucceeded: 1,
    withinWorkingSetBound: 1,
    claimsErasure: 0,
    claimsCopyAccounting: 0,
  });
  const virtualLockOverclaimErasure = qualifyVirtualLockRD1229({
    lockSucceeded: 1,
    withinWorkingSetBound: 1,
    claimsErasure: 1,
    claimsCopyAccounting: 0,
  });
  const virtualLockOverclaimCopy = qualifyVirtualLockRD1229({
    lockSucceeded: 1,
    withinWorkingSetBound: 1,
    claimsErasure: 0,
    claimsCopyAccounting: 1,
  });

  const appContainerSkipped = qualifyAppContainerRD1229({
    profileQualified: 1,
    platformTestSkipped: 1,
    capabilitySidVerified: 1,
  });
  const appContainerUnverified = qualifyAppContainerRD1229({
    profileQualified: 0,
    platformTestSkipped: 0,
    capabilitySidVerified: 1,
  });
  const appContainerDenied = qualifyAppContainerRD1229({
    profileQualified: -1,
    platformTestSkipped: 0,
    capabilitySidVerified: 1,
  });

  const processLifetimeUnconfirmed = qualifyProcessLifetimeReleaseRD1229({
    processExitObserved: 1,
    terminationReceiptVerified: 0,
    exitCodeRecorded: 1,
    handlesClosed: 1,
  });
  const processLifetimeConfirmed = qualifyProcessLifetimeReleaseRD1229({
    processExitObserved: 1,
    terminationReceiptVerified: 1,
    exitCodeRecorded: 1,
    handlesClosed: 1,
  });

  return Object.freeze({
    platform: process.platform,
    pid: process.pid,
    observedKiB: Object.freeze({ guestCur, hostCur, rtCur, stackCur, totalWithDelta }),
    budgets: Object.freeze({
      normalAdmission,
      guestBreach,
      hostBreach,
      rtBreach,
      stackBreach,
      aggregateBreach,
    }),
    osQualification: Object.freeze({
      virtualQueryQualified,
      virtualQueryOverclaim,
      virtualLockQualified,
      virtualLockOverclaimErasure,
      virtualLockOverclaimCopy,
      appContainerSkipped,
      appContainerUnverified,
      appContainerDenied,
      processLifetimeUnconfirmed,
      processLifetimeConfirmed,
    }),
  });
}

// ============================================================================
// 3. Cross-Project Read-Only Inspection & K3 Truth-Table Parity (RD-0664)
// ============================================================================

export async function inspectCrossProjectReposReadOnly(options = {}) {
  const slideRoot = typeof options.slideRoot === "string"
    ? options.slideRoot
    : join(DEFAULT_GITHUB_ROOT, "SLIDE");
  const lythRoot = typeof options.lythRoot === "string"
    ? options.lythRoot
    : join(DEFAULT_GITHUB_ROOT, "lyth-weaver");

  const slideK3Path = join(slideRoot, "src", "k3-wire.mjs");
  const lythK3Path = join(lythRoot, "tools", "weaver-lab", "k3.ts");
  const lythWorkerPath = join(lythRoot, "tools", "capability", "strand-worker.mjs");

  let slidePresent = false;
  let slideModule = null;
  let slideConstantsValid = false;
  if (existsSync(slideK3Path)) {
    slidePresent = true;
    slideModule = await import(pathToFileURL(slideK3Path).href);
    slideConstantsValid = Boolean(
      slideModule
      && slideModule.K3_DENY === -1
      && slideModule.K3_UNKNOWN === -128
      && slideModule.K3_ADMIT === 1
      && typeof slideModule.k3LatticeNot === "function"
      && typeof slideModule.k3FoldAdmission === "function"
      && typeof slideModule.k3FoldJoin === "function"
      && typeof slideModule.k3WireAnd === "function"
      && typeof slideModule.k3WireOr === "function"
      && typeof slideModule.k3WireNot === "function"
      && typeof slideModule.k3WireAnd3 === "function",
    );
  }

  let lythPresent = false;
  let lythConstantsValid = false;
  let lythWorkerContractValid = false;
  if (existsSync(lythK3Path) && existsSync(lythWorkerPath)) {
    lythPresent = true;
    const k3Source = readFileSync(lythK3Path, "utf8");
    const workerSource = readFileSync(lythWorkerPath, "utf8");
    lythConstantsValid = (
      k3Source.includes("export const K3_ALLOW = 1 as const;")
      && k3Source.includes("export const K3_DENY = -1 as const;")
      && k3Source.includes("export const K3_UNKNOWN = -128 as const;")
      && k3Source.includes("export const K3_BYTE_ALLOW = 0x01;")
      && k3Source.includes("export const K3_BYTE_DENY = 0xff;")
      && k3Source.includes("export const K3_BYTE_UNKNOWN = 0x80;")
      && k3Source.includes("export function toSlideInternalArg(")
    );
    lythWorkerContractValid = (
      workerSource.includes("workerData.reply = 'CONSUMED'")
      && workerSource.includes("Object.freeze(token)")
      && workerSource.includes("checkStrandReceipt(")
    );
  }

  return Object.freeze({
    slide: Object.freeze({
      present: slidePresent,
      path: slideK3Path,
      constantsValid: slideConstantsValid,
      module: slideModule,
    }),
    lythWeaver: Object.freeze({
      present: lythPresent,
      k3Path: lythK3Path,
      workerPath: lythWorkerPath,
      constantsValid: lythConstantsValid,
      workerContractValid: lythWorkerContractValid,
    }),
  });
}

export async function verifyCrossProjectK3Parity(options = {}) {
  const repos = await inspectCrossProjectReposReadOnly(options);
  const slideMod = repos.slide.constantsValid ? repos.slide.module : null;

  const mismatchList = [];
  let unaryVectors = 0;
  let binaryVectors = 0;
  let ternaryVectors = 0;
  let totalChecks = 0;

  // 3 unary vectors
  for (let i = 0; i < K3_DOMAIN.length; i += 1) {
    const a = K3_DOMAIN[i];
    unaryVectors += 1;
    const expected = refK3Not(a);
    const actual = k3Not(a);
    totalChecks += 1;
    if (actual !== expected) {
      mismatchList.push("k3Not(" + a + "): expected " + expected + ", got " + actual);
    }
    if (slideMod) {
      const slideLat = slideMod.k3LatticeNot(a);
      const slideWire = canonicalWireToLattice(slideMod.k3WireNot(latticeToCanonicalWire(a)));
      totalChecks += 2;
      if (slideLat !== actual || slideWire !== actual) {
        mismatchList.push("SLIDE k3Not(" + a + ") drift: wasm=" + actual + ", slideLat=" + slideLat + ", slideWire=" + slideWire);
      }
    }
    const exitNorm = k3RequirePositiveExit(actual);
    totalChecks += 1;
    if (exitNorm !== actual) {
      mismatchList.push("k3RequirePositiveExit(" + actual + ") mismatch: got " + exitNorm);
    }
  }

  // 9 binary vectors across k3And, k3Or, k3ComposeGate
  for (let i = 0; i < K3_DOMAIN.length; i += 1) {
    const a = K3_DOMAIN[i];
    for (let j = 0; j < K3_DOMAIN.length; j += 1) {
      const b = K3_DOMAIN[j];
      binaryVectors += 1;

      const expAnd = refK3And(a, b);
      const actAnd = k3And(a, b);
      const actCompose = k3ComposeGate(a, b);
      const expOr = refK3Or(a, b);
      const actOr = k3Or(a, b);
      totalChecks += 3;

      if (actAnd !== expAnd) {
        mismatchList.push("k3And(" + a + "," + b + "): expected " + expAnd + ", got " + actAnd);
      }
      if (actCompose !== expAnd) {
        mismatchList.push("k3ComposeGate(" + a + "," + b + "): expected " + expAnd + ", got " + actCompose);
      }
      if (actOr !== expOr) {
        mismatchList.push("k3Or(" + a + "," + b + "): expected " + expOr + ", got " + actOr);
      }

      if (slideMod) {
        const wa = latticeToCanonicalWire(a);
        const wb = latticeToCanonicalWire(b);
        const slideAnd = slideMod.k3FoldAdmission([a, b]);
        const slideWireAnd = canonicalWireToLattice(slideMod.k3WireAnd(wa, wb));
        const slideOr = slideMod.k3FoldJoin([a, b]);
        const slideWireOr = canonicalWireToLattice(slideMod.k3WireOr(wa, wb));
        totalChecks += 4;
        if (slideAnd !== actAnd || slideWireAnd !== actAnd) {
          mismatchList.push("SLIDE k3And(" + a + "," + b + ") drift: wasm=" + actAnd + ", slide=" + slideAnd + ", wire=" + slideWireAnd);
        }
        if (slideOr !== actOr || slideWireOr !== actOr) {
          mismatchList.push("SLIDE k3Or(" + a + "," + b + ") drift: wasm=" + actOr + ", slide=" + slideOr + ", wire=" + slideWireOr);
        }
      }
    }
  }

  // 27 ternary compositions
  for (let i = 0; i < K3_DOMAIN.length; i += 1) {
    const a = K3_DOMAIN[i];
    for (let j = 0; j < K3_DOMAIN.length; j += 1) {
      const b = K3_DOMAIN[j];
      for (let k = 0; k < K3_DOMAIN.length; k += 1) {
        const c = K3_DOMAIN[k];
        ternaryVectors += 1;

        const exp3 = refK3And(refK3And(a, b), c);
        const actLeft = k3And(k3And(a, b), c);
        const actRight = k3And(a, k3And(b, c));
        const actCompose3 = k3ComposeGate(k3ComposeGate(a, b), c);
        totalChecks += 3;

        if (actLeft !== exp3 || actRight !== exp3 || actCompose3 !== exp3) {
          mismatchList.push("ternary(" + a + "," + b + "," + c + ") mismatch: exp=" + exp3 + " left=" + actLeft + " right=" + actRight + " compose=" + actCompose3);
        }

        if (slideMod) {
          const slideWire3 = canonicalWireToLattice(
            slideMod.k3WireAnd3(
              latticeToCanonicalWire(a),
              latticeToCanonicalWire(b),
              latticeToCanonicalWire(c),
            ),
          );
          totalChecks += 1;
          if (slideWire3 !== exp3) {
            mismatchList.push("SLIDE k3WireAnd3(" + a + "," + b + "," + c + ") drift: wasm=" + exp3 + ", slide=" + slideWire3);
          }
        }
      }
    }
  }

  // Cross-project owner identity & worker cancellation quarantine scenarios (RD-0664)
  const workerActive = evaluateCrossProjectWorkerRD0664({
    ownerIdMatches: 1,
    repoContractValid: 1,
    reservationActive: 1,
    cancelRequested: 0,
    cancelReceiptVerified: 0,
    memoryStillCharged: 1,
  });
  const workerReleased = evaluateCrossProjectWorkerRD0664({
    ownerIdMatches: 1,
    repoContractValid: 1,
    reservationActive: 1,
    cancelRequested: 1,
    cancelReceiptVerified: 1,
    memoryStillCharged: 0,
  });
  const workerUncertainQuarantined = evaluateCrossProjectWorkerRD0664({
    ownerIdMatches: 1,
    repoContractValid: 1,
    reservationActive: 1,
    cancelRequested: 1,
    cancelReceiptVerified: 0,
    memoryStillCharged: 1,
  });
  const workerOwnerMismatch = evaluateCrossProjectWorkerRD0664({
    ownerIdMatches: -1,
    repoContractValid: 1,
    reservationActive: 1,
    cancelRequested: 0,
    cancelReceiptVerified: 0,
    memoryStillCharged: 1,
  });
  const workerPrematureUncharge = evaluateCrossProjectWorkerRD0664({
    ownerIdMatches: 1,
    repoContractValid: 1,
    reservationActive: 1,
    cancelRequested: 1,
    cancelReceiptVerified: 0,
    memoryStillCharged: 0,
  });

  return Object.freeze({
    vectorCounts: Object.freeze({
      unary: unaryVectors,
      binary: binaryVectors,
      ternary: ternaryVectors,
      totalVectors: unaryVectors + binaryVectors + ternaryVectors,
    }),
    totalChecks,
    mismatches: mismatchList.length,
    mismatchList: Object.freeze(mismatchList),
    liveRepos: Object.freeze({
      slidePresent: repos.slide.present,
      slideConstantsValid: repos.slide.constantsValid,
      lythPresent: repos.lythWeaver.present,
      lythConstantsValid: repos.lythWeaver.constantsValid,
      lythWorkerContractValid: repos.lythWeaver.workerContractValid,
    }),
    workerScenarios: Object.freeze({
      workerActive,
      workerReleased,
      workerUncertainQuarantined,
      workerOwnerMismatch,
      workerPrematureUncharge,
    }),
  });
}
