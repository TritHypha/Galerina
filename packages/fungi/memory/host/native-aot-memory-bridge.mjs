// Phase 3 Memory (Slices 102-103): Verified Cranelift Native AOT -> Single Shared Rust MemoryOwner Bridge.
// Connects verified Cranelift native AOT execution (CapPtr/SecretBuf operations) to the single
// Rust MemoryOwner with owner-issued OS-CSPRNG session nonces, authenticated Ed25519 grants
// strictly bound to the exact compiled Cranelift x86-64 codeSha256, fail-closed K3 aggregation
// across every executed memory operation, and verified M05 erasure on every exit.
// Zero JS regexes. Zero Set/Map. Zero legacy-TS imports. Keeps WASM hybrid + SLIDE/VOK working.

import {
  compileVerifiedGirV2ToNative,
  executeVerifiedNativeFlow,
} from "../../core/native-aot-backend/host/index.mjs";
import {
  SMH_SCHEMA_VERSION,
  loadSecureMemoryHandlesPolicy,
} from "./secure-memory-handles.mjs";

export const NATIVE_AOT_MEMORY_BRIDGE_SCHEMA = "galerina.native-aot-memory-bridge.v1";

/**
 * Compile and execute a verified Cranelift native AOT flow, verify that the single shared Rust
 * MemoryOwner and every grant/revocation are bound to the exact compiled codeSha256, run the
 * session, and return k3: +1 ONLY if:
 *   1. Cranelift compile & supervised native execution both return verdict === 1;
 *   2. compiled.codeSha256 === nativeRun.codeSha256 === owner.programDigest;
 *   3. authorizeAndOperate completes without throwing and executes >= 1 memory operation;
 *   4. EVERY executed memory operation returns k3 === 1 (K3 conjunction via .fungi policy);
 *   5. session.close() returns k3 === 1 AND erase_verified === true.
 */
export async function executeCraneliftNativeMemorySession({
  owner,
  girV2,
  ast,
  flowName,
  verifiedUnit,
  vectors,
  thermalReading = undefined,
  sensorPublicKey = undefined,
  secretParamsByFlow = undefined,
  authorizeAndOperate,
}) {
  if (!owner || typeof owner.openSession !== "function") {
    throw new Error("NAMB_SHARED_OWNER_REQUIRED");
  }
  if (typeof authorizeAndOperate !== "function") {
    throw new Error("NAMB_AUTHORIZE_CALLBACK_REQUIRED");
  }

  const policy = loadSecureMemoryHandlesPolicy();
  const ex = policy.exports;

  // Step 1: Compile verified GIR v2 unit with Cranelift native AOT and execute with supervision
  const compiled = compileVerifiedGirV2ToNative({
    girV2,
    ast,
    flowName,
    verifiedUnit,
    secretParamsByFlow,
  });
  if (!compiled || compiled.ok !== true || compiled.verdict !== 1) {
    return Object.freeze({
      schema: NATIVE_AOT_MEMORY_BRIDGE_SCHEMA,
      memorySchema: SMH_SCHEMA_VERSION,
      k3: compiled?.verdict ?? -1,
      reason: "CRANELIFT_AOT_COMPILE_REFUSED",
      memorySessionOpened: false,
      sessionCleanup: null,
      liveRuntimeAuthorityGranted: false,
    });
  }

  const nativeRun = executeVerifiedNativeFlow({
    girV2,
    ast,
    flowName,
    verifiedUnit,
    vectors,
    thermalReading,
    sensorPublicKey,
    secretParamsByFlow,
  });
  if (!nativeRun || nativeRun.ok !== true || nativeRun.verdict !== 1) {
    return Object.freeze({
      schema: NATIVE_AOT_MEMORY_BRIDGE_SCHEMA,
      memorySchema: SMH_SCHEMA_VERSION,
      k3: nativeRun?.verdict ?? -1,
      reason: "CRANELIFT_AOT_EXECUTION_REFUSED",
      memorySessionOpened: false,
      sessionCleanup: null,
      liveRuntimeAuthorityGranted: false,
    });
  }

  const nativeProgramDigest = compiled.codeSha256;
  if (
    typeof nativeProgramDigest !== "string" ||
    nativeProgramDigest.length !== 64 ||
    nativeRun.codeSha256 !== nativeProgramDigest
  ) {
    return Object.freeze({
      schema: NATIVE_AOT_MEMORY_BRIDGE_SCHEMA,
      memorySchema: SMH_SCHEMA_VERSION,
      k3: -1,
      reason: "NATIVE_PROGRAM_DIGEST_DRIFT",
      memorySessionOpened: false,
      sessionCleanup: null,
      liveRuntimeAuthorityGranted: false,
    });
  }

  // Step 2: Enforce that the single shared Rust MemoryOwner is bound to this exact compiled program
  if (owner.programDigest !== nativeProgramDigest) {
    return Object.freeze({
      schema: NATIVE_AOT_MEMORY_BRIDGE_SCHEMA,
      memorySchema: SMH_SCHEMA_VERSION,
      k3: -1,
      reason: "OWNER_PROGRAM_DIGEST_MISMATCH",
      nativeProgramDigest,
      ownerProgramDigest: owner.programDigest ?? null,
      memorySessionOpened: false,
      sessionCleanup: null,
      liveRuntimeAuthorityGranted: false,
    });
  }

  // Step 3: Open session on the single shared Rust MemoryOwner (owner generates OS-CSPRNG nonce)
  const rawSession = await owner.openSession({ backend: "rust-owner" });
  const executedOps = [];
  let opsK3 = 1;
  let firstFailureReason = null;

  const trackedSession = Object.freeze({
    schema: rawSession.schema,
    backend: rawSession.backend,
    singleOwner: rawSession.singleOwner,
    sessionNonce: rawSession.sessionNonce,
    policySha256: rawSession.policySha256,
    liveRuntimeAuthorityGranted: false,
    async exec(cmd) {
      if (cmd && cmd.op === "revoke_sync") {
        if (!cmd.revocation || cmd.revocation.programDigest !== nativeProgramDigest) {
          const denied = Object.freeze({
            schema: SMH_SCHEMA_VERSION,
            k3: -1,
            reason: "REVOCATION_PROGRAM_DIGEST_MISMATCH",
            rust_executed: false,
          });
          executedOps.push(denied);
          opsK3 = ex.smhK3And(opsK3, -1);
          if (firstFailureReason === null) firstFailureReason = denied.reason;
          return denied;
        }
      } else if (cmd && (cmd.op === "alloc" || cmd.op === "write" || cmd.op === "read" || cmd.op === "free")) {
        if (!cmd.grant || cmd.grant.programDigest !== nativeProgramDigest) {
          const denied = Object.freeze({
            schema: SMH_SCHEMA_VERSION,
            k3: -1,
            reason: "GRANT_PROGRAM_DIGEST_MISMATCH",
            rust_executed: false,
          });
          executedOps.push(denied);
          opsK3 = ex.smhK3And(opsK3, -1);
          if (firstFailureReason === null) firstFailureReason = denied.reason;
          return denied;
        }
      }
      const res = await rawSession.exec(cmd);
      const resK3 = res && (res.k3 === -1 || res.k3 === 0 || res.k3 === 1) ? res.k3 : -1;
      executedOps.push(res);
      opsK3 = ex.smhK3And(opsK3, resK3);
      if (resK3 !== 1 && firstFailureReason === null) {
        firstFailureReason = (res && res.reason) ? String(res.reason) : "MEMORY_OP_REFUSED";
      }
      return res;
    },
    close() {
      return rawSession.close();
    },
  });

  let sessionCleanup = null;
  let operationOutcome = null;
  let operationError = null;

  try {
    operationOutcome = await authorizeAndOperate({
      session: trackedSession,
      sessionNonce: rawSession.sessionNonce,
      nativeProgramDigest,
      nativeRun,
    });
  } catch (err) {
    operationError = err;
  } finally {
    // Step 4: Mandatory verified erasure on EVERY exit (normal, refused, or exception)
    sessionCleanup = await rawSession.close();
  }

  const eraseVerified =
    sessionCleanup !== null &&
    sessionCleanup.k3 === 1 &&
    sessionCleanup.erase_verified === true;

  if (operationError !== null) {
    return Object.freeze({
      schema: NATIVE_AOT_MEMORY_BRIDGE_SCHEMA,
      memorySchema: SMH_SCHEMA_VERSION,
      backend: "rust-owner",
      singleOwner: "rust-owner",
      k3: -1,
      reason: eraseVerified ? "MEMORY_SESSION_ABORTED_AND_ERASED" : "MEMORY_SESSION_ABORTED_ERASURE_UNVERIFIED",
      errorMessage: String(operationError.message ?? operationError),
      nativeProgramDigest,
      sessionNonce: rawSession.sessionNonce,
      memorySessionOpened: true,
      executedOpCount: executedOps.length,
      sessionCleanup,
      liveRuntimeAuthorityGranted: false,
    });
  }

  if (!eraseVerified) {
    return Object.freeze({
      schema: NATIVE_AOT_MEMORY_BRIDGE_SCHEMA,
      memorySchema: SMH_SCHEMA_VERSION,
      backend: "rust-owner",
      singleOwner: "rust-owner",
      k3: -1,
      reason: "SESSION_ERASURE_NOT_VERIFIED",
      nativeProgramDigest,
      sessionNonce: rawSession.sessionNonce,
      memorySessionOpened: true,
      executedOpCount: executedOps.length,
      nativeRun,
      operationOutcome,
      sessionCleanup,
      liveRuntimeAuthorityGranted: false,
    });
  }

  if (executedOps.length === 0) {
    return Object.freeze({
      schema: NATIVE_AOT_MEMORY_BRIDGE_SCHEMA,
      memorySchema: SMH_SCHEMA_VERSION,
      backend: "rust-owner",
      singleOwner: "rust-owner",
      k3: 0,
      reason: "NO_MEMORY_OPS_EXECUTED",
      nativeProgramDigest,
      sessionNonce: rawSession.sessionNonce,
      memorySessionOpened: true,
      executedOpCount: 0,
      nativeRun,
      operationOutcome,
      sessionCleanup,
      liveRuntimeAuthorityGranted: false,
    });
  }

  if (opsK3 !== 1) {
    return Object.freeze({
      schema: NATIVE_AOT_MEMORY_BRIDGE_SCHEMA,
      memorySchema: SMH_SCHEMA_VERSION,
      backend: "rust-owner",
      singleOwner: "rust-owner",
      k3: opsK3,
      reason: firstFailureReason ?? "MEMORY_OP_REFUSED",
      nativeProgramDigest,
      sessionNonce: rawSession.sessionNonce,
      memorySessionOpened: true,
      executedOpCount: executedOps.length,
      nativeRun,
      operationOutcome,
      sessionCleanup,
      liveRuntimeAuthorityGranted: false,
    });
  }

  return Object.freeze({
    schema: NATIVE_AOT_MEMORY_BRIDGE_SCHEMA,
    memorySchema: SMH_SCHEMA_VERSION,
    backend: "rust-owner",
    singleOwner: "rust-owner",
    k3: 1,
    reason: "CRANELIFT_NATIVE_MEMORY_SESSION_OK",
    nativeProgramDigest,
    sessionNonce: rawSession.sessionNonce,
    memorySessionOpened: true,
    executedOpCount: executedOps.length,
    nativeRun,
    operationOutcome,
    sessionCleanup,
    liveRuntimeAuthorityGranted: false,
  });
}
