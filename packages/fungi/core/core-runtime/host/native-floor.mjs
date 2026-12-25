// native-floor.mjs — zero-legacy host adapter for bounded native-floor contracts.

import { b, callRawByteValidator, isSafeI32, wasm } from "./_k3.mjs";

const refuse = (code, message, path) => ({
  code,
  severity: "error",
  message,
  path,
});
const verdictOf = (diagnostics) => ({
  allowed: diagnostics.length === 0,
  diagnostics,
});
const addDiagnostic = (diagnostics, diagnostic) => {
  diagnostics[diagnostics.length] = diagnostic;
};

export const VM_RESOURCE_KINDS = Object.freeze([
  "function",
  "memory",
  "table",
  "component-instance",
  "component-resource",
]);

export const MAX_RESOURCES_PER_LEASE = 16;
export const VEO_RETURN_U64_PROFILE = 1;
export const VEO_OBJECT_BYTES = 16;

const CLAIM_TO_CODE = {
  "forged-handle": 0,
  "cross-table-handle": 1,
  "resource-as-machine-code": 2,
  "writable-and-executable": 3,
  "logical-wipe-verified": 4,
  "physical-media-wipe": 5,
};

export function admitVmResourceTransfer(request) {
  const d = [];
  let kindValid = false;
  let hasPointer = false;
  let hasPath = false;
  let hasMachineBytes = false;
  let countProvided = false;
  let countVal = 0;
  try {
    kindValid = typeof request.kind === "string" && VM_RESOURCE_KINDS.includes(request.kind);
    if (!kindValid) {
      addDiagnostic(d, refuse("Galerina_RUNTIME_RESOURCE_KIND", "VM resource kind must be one closed kind.", "kind"));
    }
    hasPointer = request.pointer !== undefined;
    if (hasPointer) {
      addDiagnostic(d, refuse("Galerina_RUNTIME_RESOURCE_POINTER", "Opaque transfer refuses native pointers.", "pointer"));
    }
    hasPath = request.path !== undefined;
    if (hasPath) {
      addDiagnostic(d, refuse("Galerina_RUNTIME_RESOURCE_PATH", "Opaque transfer refuses pathnames.", "path"));
    }
    hasMachineBytes = request.machineBytes !== undefined;
    if (hasMachineBytes) {
      addDiagnostic(d, refuse("Galerina_RUNTIME_RESOURCE_NOT_CODE", "Resource identity is never machine code.", "machineBytes"));
    }
    if (request.count !== undefined) {
      countProvided = true;
      const count = request.count;
      const ok = isSafeI32(count) && count >= 1 && count <= MAX_RESOURCES_PER_LEASE;
      countVal = ok ? count : 0;
      if (!ok) {
        addDiagnostic(d, refuse("Galerina_RUNTIME_RESOURCE_BUDGET", "At most 16 opaque resources may ride one lease.", "count"));
      }
    }
  } catch {
    return {
      allowed: false,
      diagnostics: [refuse("Galerina_RUNTIME_ADMISSION_INPUT", "Admission input access failed; refusing the request.", "$input")],
    };
  }
  const k3 = wasm.nativeFloor.vmResourceTransferVerdictK3(
    b(kindValid),
    b(hasPointer),
    b(hasPath),
    b(hasMachineBytes),
    b(countProvided),
    countVal,
  );
  if (k3 !== 1 && d.length === 0) {
    addDiagnostic(d, refuse("Galerina_RUNTIME_ADMISSION_INPUT", "VM resource transfer refused by K3 policy.", "$input"));
  }
  return verdictOf(d);
}

export function admitVeoReturnU64Profile(input) {
  const d = [];
  let profile = 0;
  let importCount = 1;
  let relocCount = 1;
  let constructorCount = 1;
  let pathPresent = true;
  let magicValid = false;
  let identityComplete = false;
  try {
    profile = isSafeI32(input.profile) ? input.profile : 0;
    if (input.profile !== VEO_RETURN_U64_PROFILE) {
      addDiagnostic(d, refuse("Galerina_RUNTIME_VEO_PROFILE", "Only the return-u64 VEO profile is admitted on this floor.", "profile"));
    }
    importCount = input.importCount === 0 ? 0 : 1;
    if (input.importCount !== 0) {
      addDiagnostic(d, refuse("Galerina_RUNTIME_VEO_IMPORTS", "Imports belong to the general linker HOLD.", "importCount"));
    }
    relocCount = input.relocCount === 0 ? 0 : 1;
    if (input.relocCount !== 0) {
      addDiagnostic(d, refuse("Galerina_RUNTIME_VEO_RELOCS", "Relocations belong to the general linker HOLD.", "relocCount"));
    }
    constructorCount = input.constructorCount === 0 ? 0 : 1;
    if (input.constructorCount !== 0) {
      addDiagnostic(d, refuse("Galerina_RUNTIME_VEO_CONSTRUCTORS", "Constructors belong to the general linker HOLD.", "constructorCount"));
    }
    pathPresent = input.pathPresent !== false;
    if (pathPresent) {
      addDiagnostic(d, refuse("Galerina_RUNTIME_VEO_PATH", "VEO admission refuses pathnames.", "pathPresent"));
    }
    const objectBytes = input.objectBytes;
    if (!(objectBytes instanceof Uint8Array) || objectBytes.length !== VEO_OBJECT_BYTES) {
      addDiagnostic(d, refuse("Galerina_RUNTIME_VEO_OBJECT", "Bounded object is exactly 16 GVEO bytes.", "objectBytes"));
    } else {
      magicValid = callRawByteValidator(wasm.tokenValidators, "isGveoHeaderK3", objectBytes) === 1;
      if (!magicValid) {
        addDiagnostic(d, refuse("Galerina_RUNTIME_VEO_OBJECT", "Object must be GVEO v1 return-u64.", "objectBytes"));
      }
    }
    identityComplete = input.identityComplete === true;
    if (!identityComplete) {
      addDiagnostic(d, refuse("Galerina_RUNTIME_VEO_IDENTITY", "Complete RD-0656 action identity is required.", "identityComplete"));
    }
  } catch {
    return {
      allowed: false,
      diagnostics: [refuse("Galerina_RUNTIME_ADMISSION_INPUT", "Admission input access failed; refusing the request.", "$input")],
    };
  }
  const k3 = wasm.nativeFloor.veoReturnU64VerdictK3(
    profile,
    importCount,
    relocCount,
    constructorCount,
    b(pathPresent),
    b(magicValid),
    b(identityComplete),
  );
  if (k3 !== 1 && d.length === 0) {
    addDiagnostic(d, refuse("Galerina_RUNTIME_ADMISSION_INPUT", "VEO admission refused by K3 policy.", "$input"));
  }
  return verdictOf(d);
}

export function admitGeneralVeoLinker() {
  const k3 = wasm.nativeFloor.generalVeoLinkerVerdictK3();
  if (k3 === 1) {
    return verdictOf([]);
  }
  return verdictOf([
    refuse(
      "Galerina_RUNTIME_VEO_GENERAL_LINKER",
      "The general RD-0656 object/linker profile is unavailable.",
      "profile",
    ),
  ]);
}

export function admitIsolationClaim(claim) {
  const code = Object.prototype.hasOwnProperty.call(CLAIM_TO_CODE, claim) ? CLAIM_TO_CODE[claim] : -1;
  const k3 = wasm.nativeFloor.isolationClaimVerdictK3(code);
  if (k3 === 1) {
    return verdictOf([]);
  }
  if (claim === "physical-media-wipe") {
    return verdictOf([
      refuse(
        "Galerina_RUNTIME_MEMORY_PHYSICAL_ERASURE",
        "Physical media erasure is unproven from this userspace floor.",
        "claim",
      ),
    ]);
  }
  if (claim === "resource-as-machine-code") {
    return verdictOf([
      refuse("Galerina_RUNTIME_RESOURCE_NOT_CODE", "Resource identity is never machine code.", "claim"),
    ]);
  }
  if (claim === "writable-and-executable") {
    return verdictOf([
      refuse("Galerina_RUNTIME_MEMORY_WX", "Writable-and-executable mappings are refused.", "claim"),
    ]);
  }
  return verdictOf([
    refuse("Galerina_RUNTIME_RESOURCE_HANDLE", "Hostile or foreign handles are refused.", "claim"),
  ]);
}

export function claimPhysicalErasure() {
  return admitIsolationClaim("physical-media-wipe");
}
