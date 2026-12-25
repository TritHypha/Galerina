// seam-adapters.mjs — injectable border-safe seam providers for core-runtime-wasm.
// Wire attestation parsing, model-A binding, and low-level instantiation pre-checks execute
// inside zero-import .wasm modules (seam_admission_policy, wasm_token_validators, wasm_abi_and_grant_policy).

import { wasm, b, callByteValidator, callTwoStringEqualK3 } from "./_k3.mjs";
import { wasmHash, verifyWasm, invokeAdmittedExport, createHostRuntime } from "./wasm-runtime.mjs";

const RUNTIME_SEAM_VERSION = "galerina.runtime.seam.v1";

export const hashArtifact = wasmHash;

export function serializeAttestation(attestation) {
  return JSON.stringify(attestation);
}

export function parseAttestation(wire) {
  if (typeof wire !== "string" || wire.length === 0) return null;
  let raw;
  try {
    raw = JSON.parse(wire);
  } catch {
    return null;
  }
  const isObj = typeof raw === "object" && raw !== null;
  const shaOk = isObj
    && typeof raw.sha256 === "string"
    && callByteValidator(wasm.tokenValidators, "isSha256HexK3", raw.sha256) === 1;
  const profCode = isObj && typeof raw.profile === "string"
    ? callByteValidator(wasm.tokenValidators, "runnerProfileCode", raw.profile)
    : -1;
  const profOk = profCode === 1 || profCode === 2;
  const sigOk = isObj && (raw.signature === undefined || typeof raw.signature === "string");
  if (wasm.seamAdmission.attestationWireVerdictK3(b(isObj), b(shaOk), b(profOk), b(sigOk)) !== 1) {
    return null;
  }
  return raw.signature === undefined
    ? { sha256: raw.sha256, profile: raw.profile }
    : { sha256: raw.sha256, signature: raw.signature, profile: raw.profile };
}

function moduleDefinesExport(bytes, exportName) {
  try {
    const mod = new WebAssembly.Module(bytes);
    return WebAssembly.Module.exports(mod).some((e) => e.name === exportName && e.kind === "function");
  } catch {
    return false;
  }
}

export function createWasmAdmissionVerifier(policy) {
  return {
    seamVersion: RUNTIME_SEAM_VERSION,
    verifyAttestation({ attestation, artifactSha256, exportName, artifactBytes }) {
      const parsed = parseAttestation(attestation);
      const parsedOk = parsed !== null;
      const attHashMatchesBound = parsedOk
        && typeof artifactSha256 === "string"
        && callTwoStringEqualK3(wasm.tokenValidators, parsed.sha256, artifactSha256) === 1;
      const verdict = parsedOk && attHashMatchesBound
        ? verifyWasm(artifactBytes, parsed, policy)
        : { ok: false, hash: "" };
      const verdictHashMatchesBound = verdict.ok
        && typeof artifactSha256 === "string"
        && callTwoStringEqualK3(wasm.tokenValidators, verdict.hash, artifactSha256) === 1;
      const exportIsFunction = verdictHashMatchesBound && moduleDefinesExport(artifactBytes, exportName);
      return wasm.abiGrant.seamVerifyBindingVerdictK3(
        b(parsedOk),
        b(attHashMatchesBound),
        b(verdict.ok),
        b(verdictHashMatchesBound),
        b(exportIsFunction),
      ) === 1;
    },
  };
}

export function createLowLevelWasmExecutor() {
  return {
    seamVersion: RUNTIME_SEAM_VERSION,
    admitInstantiation({ artifactBytes, exportName, args }) {
      try {
        const allArgsFinite = Array.isArray(args) && args.every((a) => typeof a === "number" && Number.isFinite(a));
        if (!allArgsFinite) return false;
        const mod = new WebAssembly.Module(artifactBytes);
        const exportIsFunction = WebAssembly.Module.exports(mod).some(
          (e) => e.name === exportName && e.kind === "function",
        );
        const closedImports = createHostRuntime().imports;
        const allImportsAllowed = WebAssembly.Module.imports(mod).every((imp) => {
          const nsExists = Object.prototype.hasOwnProperty.call(closedImports, imp.module);
          const space = nsExists ? closedImports[imp.module] : undefined;
          const fnExists = typeof space === "object"
            && space !== null
            && Object.prototype.hasOwnProperty.call(space, imp.name)
            && typeof space[imp.name] === "function";
          return wasm.abiGrant.admitImportEntryVerdictK3(
            0,
            b(imp.kind === "function"),
            b(nsExists),
            b(fnExists),
          ) === 1 && imp.kind === "function";
        });
        return wasm.abiGrant.lowLevelAdmitVerdictK3(
          b(allArgsFinite),
          1,
          b(exportIsFunction),
          b(allImportsAllowed),
        ) === 1;
      } catch {
        return false;
      }
    },
    instantiateAndCall({ artifactBytes, exportName, args }) {
      for (const a of args) {
        if (typeof a !== "number" || !Number.isFinite(a)) {
          return {
            ok: false,
            reason: `argument marshalling refused: non-numeric arg (${String(a)}) — numeric-fold ABI only`,
          };
        }
      }
      const host = createHostRuntime();
      let instance;
      try {
        const mod = new WebAssembly.Module(artifactBytes);
        instance = new WebAssembly.Instance(mod, host.imports);
      } catch (err) {
        const reason = err instanceof WebAssembly.LinkError
          ? `disallowed host import (module requires a capability outside the closed host set): ${err.message}`
          : `instantiation failed: ${err instanceof Error ? err.message : String(err)}`;
        return { ok: false, reason };
      }
      const mem = instance.exports["memory"];
      if (mem instanceof WebAssembly.Memory) host.bindMemory(mem);
      return invokeAdmittedExport(instance, exportName, args);
    },
  };
}

export function createBorderSafeRuntimeDeps(opts) {
  return {
    admissionVerifier: createWasmAdmissionVerifier(opts.policy),
    lowLevel: createLowLevelWasmExecutor(),
    hashArtifact,
  };
}
