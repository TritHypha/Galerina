// core-runtime.mjs — zero-legacy ESM host adapter for Galerina Core Runtime.
//
// All pure runtime policy, token/path/header/constant-time validation, fallback/budget,
// governed execution, structured-await reducer, receipt, and isolated-host K3 verdicts
// execute inside the compiled zero-import .wasm modules built from
// packages/fungi/core/core-runtime/src/*.fungi.

import { b, isPositiveInt, wasm } from "./_k3.mjs";

export { wasm } from "./_k3.mjs";
export * from "./hold-pin.mjs";
export * from "./native-floor.mjs";
export * from "./runtime-contracts.mjs";
export * from "./governed-plan.mjs";
export * from "./structured-await.mjs";
export * from "./isolated-host.mjs";

export const DEFAULT_RUNTIME_EFFECT_POLICY = {
  allowedEffects: ["clock", "random"],
  denyProcessEffects: true,
  requireExplicitNetworkPermission: true,
};

function createRuntimeDiagnostic(code, severity, message, path) {
  return {
    code,
    severity,
    message,
    ...(path === undefined ? {} : { path }),
  };
}

export function validateRuntimeContext(context) {
  const diagnostics = [];
  const projectRootNonEmpty = context.projectRoot.trim().length > 0;
  const timeoutProvided = context.timeoutMs !== undefined;
  const timeoutPositiveSafeInt = !timeoutProvided || isPositiveInt(context.timeoutMs);

  if (!projectRootNonEmpty) {
    diagnostics.push(createRuntimeDiagnostic(
      "Galerina_RUNTIME_PROJECT_ROOT_REQUIRED",
      "error",
      "Runtime context requires a project root.",
      "projectRoot",
    ));
  }
  if (timeoutProvided && !timeoutPositiveSafeInt) {
    diagnostics.push(createRuntimeDiagnostic(
      "Galerina_RUNTIME_TIMEOUT_INVALID",
      "error",
      "Runtime timeout must be a positive safe integer (milliseconds) when declared.",
      "timeoutMs",
    ));
  }
  const warn = wasm.context.contextProductionWarning(
    b(context.environment === "production"),
    b(context.mode === "checked"),
  );
  if (warn === 1) {
    diagnostics.push(createRuntimeDiagnostic(
      "Galerina_RUNTIME_PRODUCTION_CHECKED_MODE",
      "warning",
      "Production checked mode should be explicitly justified.",
      "mode",
    ));
  }
  const k3 = wasm.context.contextValidationVerdictK3(
    b(projectRootNonEmpty),
    b(timeoutProvided),
    b(timeoutPositiveSafeInt),
  );
  if (k3 !== 1 && diagnostics.filter((d) => d.severity === "error").length === 0) {
    diagnostics.push(createRuntimeDiagnostic(
      "Galerina_RUNTIME_PROJECT_ROOT_REQUIRED",
      "error",
      "Runtime context refused by K3 policy.",
      "context",
    ));
  }
  return diagnostics;
}

export function createRuntimeContext(input) {
  const diagnostics = validateRuntimeContext(input);
  const errors = diagnostics.filter((diagnostic) => diagnostic.severity === "error");
  if (errors.length > 0) {
    throw new Error(errors.map((diagnostic) => diagnostic.message).join(" "));
  }
  return input;
}

export function okRuntimeResult(value) {
  return { ok: true, value };
}

export function errorRuntimeResult(error) {
  return { ok: false, error };
}

const EFFECT_KIND_TO_CODE = {
  clock: 0,
  random: 0,
  environment: 0,
  memory: 0,
  filesystem: 1,
  fs: 1,
  network: 2,
  process: 3,
};

export function decideRuntimeEffect(effect, policy = DEFAULT_RUNTIME_EFFECT_POLICY) {
  const effectCode = Object.prototype.hasOwnProperty.call(EFFECT_KIND_TO_CODE, effect.kind)
    ? EFFECT_KIND_TO_CODE[effect.kind]
    : -1;
  const inAllowed = policy.allowedEffects.includes(effect.kind);
  const k3 = wasm.context.effectDecisionVerdictK3(
    effectCode,
    b(policy.denyProcessEffects),
    b(policy.requireExplicitNetworkPermission),
    b(inAllowed),
  );

  if (policy.denyProcessEffects && effect.kind === "process") {
    return {
      effect,
      allowed: false,
      reason: "Process effects are denied by runtime policy.",
    };
  }
  if (
    policy.requireExplicitNetworkPermission &&
    effect.kind === "network" &&
    !policy.allowedEffects.includes("network")
  ) {
    return {
      effect,
      allowed: false,
      reason: "Network effects require explicit runtime permission.",
    };
  }
  const allowed = k3 === 1 && inAllowed;
  return {
    effect,
    allowed,
    reason: allowed
      ? "Runtime effect is explicitly allowed."
      : "Runtime effect is not listed in the allow policy.",
  };
}

export function createRuntimeReport(input) {
  const diagnostics = [
    ...validateRuntimeContext(input.context),
    ...(input.diagnostics ?? []),
  ];
  return {
    mode: input.context.mode,
    durationMs: input.durationMs,
    diagnostics,
    warnings: diagnostics
      .filter((diagnostic) => diagnostic.severity === "warning")
      .map((diagnostic) => diagnostic.message),
    effects: input.effects ?? [],
    cancelled: input.cancelled ?? false,
    timedOut: input.timedOut ?? false,
  };
}

// ── Border-safe governed-runtime SEAM ───────────────────────────────────────
export const GOVERNED_RUNTIME_SEAM_VERSION = "galerina.runtime.seam.v1";

export const DENY_ALL_RUNTIME_EXECUTOR = {
  seamVersion: GOVERNED_RUNTIME_SEAM_VERSION,
  admitAndExecute: () => ({
    outcome: "deny",
    reason:
      "no governed-runtime executor is wired — deny-by-default (the border-safe runtime seam is unplugged).",
  }),
};

export function bindGovernedRuntime(provider) {
  const providerPresent = provider !== undefined && typeof provider === "object" && provider !== null;
  if (!providerPresent) return DENY_ALL_RUNTIME_EXECUTOR;
  let hasAdmitFn = false;
  let versionMatches = false;
  try {
    hasAdmitFn = typeof provider.admitAndExecute === "function";
    versionMatches = provider.seamVersion === GOVERNED_RUNTIME_SEAM_VERSION;
  } catch {
    return DENY_ALL_RUNTIME_EXECUTOR;
  }
  if (wasm.lifecycle.governedSeamBindVerdictK3(1, b(hasAdmitFn), b(versionMatches)) !== 1) {
    return DENY_ALL_RUNTIME_EXECUTOR;
  }
  return provider;
}

function denyVerdict(reason) {
  return { outcome: "deny", reason };
}

const ignoreSettlement = () => {};

function consumeAsyncRejection(value) {
  try {
    Promise.prototype.then.call(value, ignoreSettlement, ignoreSettlement);
  } catch {
    // Not a native promise.
  }
}

const ASYNC_CALLABLE_TAGS = ["[object AsyncFunction]", "[object AsyncGeneratorFunction]"];
const ASYNC_SOURCE_PREFIX = /^\s*async[\s*(]/;

function isRefusedCapability(fn) {
  if (typeof fn !== "function") return true;
  try {
    if (ASYNC_CALLABLE_TAGS.includes(Object.prototype.toString.call(fn))) return true;
    return ASYNC_SOURCE_PREFIX.test(Function.prototype.toString.call(fn));
  } catch {
    return true;
  }
}

export function createGovernedRuntimeExecutor(deps = {}) {
  const evaluate = (request) => {
    if (request.seamVersion !== GOVERNED_RUNTIME_SEAM_VERSION) {
      return denyVerdict(
        `request seam version '${request.seamVersion}' does not match '${GOVERNED_RUNTIME_SEAM_VERSION}'.`,
      );
    }
    const { artifactSource, admissionVerifier, lowLevel, hashArtifact } = deps;
    if (
      artifactSource === undefined ||
      admissionVerifier === undefined ||
      lowLevel === undefined ||
      hashArtifact === undefined
    ) {
      return denyVerdict(
        "governed executor is under-wired — a required capability (artifact source, admission verifier, hash, or low-level executor) is unplugged; deny-by-default.",
      );
    }
    if (
      artifactSource.seamVersion !== GOVERNED_RUNTIME_SEAM_VERSION ||
      admissionVerifier.seamVersion !== GOVERNED_RUNTIME_SEAM_VERSION ||
      lowLevel.seamVersion !== GOVERNED_RUNTIME_SEAM_VERSION
    ) {
      return denyVerdict("a wired capability pins a different seam version — refused (fail-closed).");
    }
    let artifactBytesFor;
    let verifyAttestation;
    let admitInstantiation;
    let instantiateAndCall;
    let capabilitiesRefused;
    try {
      artifactBytesFor = artifactSource.artifactBytesFor;
      verifyAttestation = admissionVerifier.verifyAttestation;
      admitInstantiation = lowLevel.admitInstantiation;
      instantiateAndCall = lowLevel.instantiateAndCall;
      capabilitiesRefused =
        isRefusedCapability(artifactBytesFor) ||
        isRefusedCapability(verifyAttestation) ||
        isRefusedCapability(admitInstantiation) ||
        isRefusedCapability(instantiateAndCall) ||
        isRefusedCapability(hashArtifact);
    } catch {
      return denyVerdict("a wired capability could not be read — refused before any VM instance is created (fail-closed).");
    }
    if (capabilitiesRefused || wasm.lifecycle.governedExecutorStepVerdictK3(1, 1, 1, 1) !== 1) {
      return denyVerdict(
        "a wired capability is async or not callable — refused before any VM instance is created (fail-closed).",
      );
    }
    let bytes;
    try {
      bytes = artifactBytesFor.call(artifactSource, request.artifactSha256);
    } catch {
      return denyVerdict("artifact source failed while resolving the pinned artifact — deny (fail-closed).");
    }
    if (bytes === undefined) {
      return denyVerdict(`no artifact registered for sha256 '${request.artifactSha256}'.`);
    }
    if (!(bytes instanceof Uint8Array)) {
      consumeAsyncRejection(bytes);
      return denyVerdict("artifact source returned something other than bytes — deny (fail-closed).");
    }
    const ownedBytes = Uint8Array.from(bytes);
    let computed;
    try {
      computed = hashArtifact(ownedBytes);
    } catch {
      return denyVerdict("artifact hash capability failed — deny (fail-closed).");
    }
    if (typeof computed !== "string" || computed !== request.artifactSha256) {
      consumeAsyncRejection(computed);
      return denyVerdict(
        `artifact integrity check FAILED — source returned bytes hashing to '${computed}', not the pinned '${request.artifactSha256}'.`,
      );
    }
    if (typeof request.attestation !== "string" || request.attestation === "") {
      return denyVerdict("request carries no signed admission attestation — deny (a bare 'admitted' claim is not accepted).");
    }
    let attested;
    try {
      attested = verifyAttestation.call(admissionVerifier, { attestation: request.attestation, artifactSha256: computed, exportName: request.exportName, artifactBytes: ownedBytes });
    } catch {
      attested = false;
    }
    if (attested !== true) {
      consumeAsyncRejection(attested);
      return denyVerdict(
        `admission attestation did not verify for artifact '${computed}' / export '${request.exportName}'.`,
      );
    }
    const lowLevelInput = { artifactBytes: ownedBytes, exportName: request.exportName, args: request.args };
    let instantiationAdmitted;
    try {
      instantiationAdmitted = admitInstantiation.call(lowLevel, {
        artifactBytes: Uint8Array.from(ownedBytes),
        exportName: request.exportName,
        args: Array.from(request.args),
      });
    } catch {
      return denyVerdict("low-level admit step failed — deny before any VM instance is created (fail-closed).");
    }
    if (instantiationAdmitted !== true) {
      consumeAsyncRejection(instantiationAdmitted);
      return denyVerdict(
        "low-level executor did not synchronously admit instantiation (exact true required) — deny before any VM instance is created.",
      );
    }
    if (wasm.context.governedExecutorGateVerdictK3(1, 1, 1) !== 1) {
      return denyVerdict("governed executor K3 gate refused execution (fail-closed).");
    }
    let executed;
    try {
      executed = instantiateAndCall.call(lowLevel, lowLevelInput);
    } catch {
      return denyVerdict("low-level execution failed — deny (fail-closed).");
    }
    if (typeof executed !== "object" || executed === null || executed.ok !== true) {
      consumeAsyncRejection(executed);
      const reason = typeof executed === "object" && executed !== null && typeof executed.reason === "string"
        ? executed.reason
        : "the low-level executor did not return an exact { ok: true } result";
      return denyVerdict(`low-level execution denied: ${reason}`);
    }
    return { outcome: "admit", result: executed.result };
  };
  return {
    seamVersion: GOVERNED_RUNTIME_SEAM_VERSION,
    admitAndExecute(request) {
      try {
        return evaluate(request);
      } catch {
        return denyVerdict("governed executor could not evaluate the request or a wired provider — deny (fail-closed).");
      }
    },
  };
}
