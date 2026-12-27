// Phase 3 Memory (Slice 102): Verified Cranelift Native AOT -> Single Shared Rust MemoryOwner Bridge.
// Connects verified Cranelift native AOT execution (CapPtr/SecretBuf operations) to the single
// Rust MemoryOwner with owner-issued OS-CSPRNG session nonces, authenticated Ed25519 grants
// bound to the compiled Cranelift native module SHA-256, and verified erasure on every exit.
// Zero JS regexes. Zero Set/Map. Zero legacy-TS imports. Keeps WASM hybrid + SLIDE/VOK working.

import {
  compileVerifiedGirV2ToNative,
  executeVerifiedNativeFlow,
} from "../../core/native-aot-backend/host/index.mjs";
import { SMH_SCHEMA_VERSION } from "./secure-memory-handles.mjs";

export const NATIVE_AOT_MEMORY_BRIDGE_SCHEMA = "galerina.native-aot-memory-bridge.v1";

/**
 * Compile and execute a verified Cranelift native AOT flow, then open a session on the single
 * shared Rust MemoryOwner bound to the owner-generated OS-CSPRNG sessionNonce.
 * Guarantees M05 verified erasure via session.close() on normal exit, refused op, and thrown error.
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
    });
  }

  const nativeProgramDigest = compiled.codeSha256;

  // Step 2: Open session on the single shared Rust MemoryOwner (owner generates OS-CSPRNG nonce)
  const session = await owner.openSession({ backend: "rust-owner" });
  let sessionCleanup = null;
  let operationOutcome = null;
  let operationError = null;

  try {
    operationOutcome = await authorizeAndOperate({
      session,
      sessionNonce: session.sessionNonce,
      nativeProgramDigest,
      nativeRun,
    });
  } catch (err) {
    operationError = err;
  } finally {
    // Step 3: Mandatory verified erasure on EVERY exit (normal, refused, or exception)
    sessionCleanup = await session.close();
  }

  if (operationError !== null) {
    return Object.freeze({
      schema: NATIVE_AOT_MEMORY_BRIDGE_SCHEMA,
      memorySchema: SMH_SCHEMA_VERSION,
      backend: "rust-owner",
      singleOwner: "rust-owner",
      k3: -1,
      reason: "MEMORY_SESSION_ABORTED_AND_ERASED",
      errorMessage: String(operationError.message ?? operationError),
      nativeProgramDigest,
      sessionNonce: session.sessionNonce,
      memorySessionOpened: true,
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
    sessionNonce: session.sessionNonce,
    memorySessionOpened: true,
    nativeRun,
    operationOutcome,
    sessionCleanup,
    liveRuntimeAuthorityGranted: false,
  });
}
