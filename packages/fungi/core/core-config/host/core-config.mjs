// core-config.mjs — thin ESM host adapter for Galerina Core Config.
//
// All governance-mode, OS/HW security-posture, import-admission, force-HTTPS egress,
// HOLD-row refusal, build-flag/build-gate, environment-mode, secret-source/category,
// and Config Vault K3 verdicts execute inside the compiled zero-import .wasm modules
// built from packages/fungi/core/core-config/src/*.fungi.

import { readFileSync } from "node:fs";
import * as legacyConfig from "../../../../../packages-ts/galerina-core-config/dist/index.js";

function loadWasm(name) {
  const bytes = readFileSync(new URL(`../wasm/${name}.wasm`, import.meta.url));
  const mod = new WebAssembly.Module(bytes);
  if (WebAssembly.Module.imports(mod).length !== 0) {
    throw new Error(`core-config: ${name}.wasm must have zero imports`);
  }
  return new WebAssembly.Instance(mod).exports;
}

export const wasm = Object.freeze({
  governance: loadWasm("governance_policy"),
  posture: loadWasm("posture_policy"),
  holdPin: loadWasm("config_hold_pin"),
  startup: loadWasm("startup_policy"),
  environment: loadWasm("environment_policy"),
});

const b = (cond) => (cond ? 1 : 0);

// ── Governance mode (governance_policy.wasm) ─────────────────────────────────

export const GOVERNANCE_MODES = ["full", "auto", "lean"];
export const DEFAULT_GOVERNANCE_MODE = "full";

const GOV_TO_CODE = { full: 0, auto: 1, lean: 2 };
const CODE_TO_GOV = ["full", "auto", "lean"];

export function isGovernanceMode(value) {
  const code = typeof value === "string" && Object.prototype.hasOwnProperty.call(GOV_TO_CODE, value) ? GOV_TO_CODE[value] : -1;
  return wasm.governance.isGovernanceModeCode(code) === 1;
}

export function resolveProjectGovernance(requested) {
  const isMissing = requested === undefined || requested === null;
  const rawCode =
    !isMissing && typeof requested === "string" && Object.prototype.hasOwnProperty.call(GOV_TO_CODE, requested)
      ? GOV_TO_CODE[requested]
      : -1;
  const modeCode = wasm.governance.resolveGovernanceModeCode(b(isMissing), rawCode);
  const mode = CODE_TO_GOV[modeCode] ?? DEFAULT_GOVERNANCE_MODE;
  const defaulted = wasm.governance.governanceDefaulted(b(isMissing), rawCode) === 1;
  const invalid = wasm.governance.governanceInvalid(b(isMissing), rawCode) === 1;

  let rationale;
  if (isMissing) {
    rationale = "governance not set; defaulting to 'full' (every gate runs).";
  } else if (!invalid) {
    rationale =
      mode === "full"
        ? "governance 'full' — every gate, audit, capability check, and hard floor runs."
        : mode === "auto"
          ? "governance 'auto' — compiler right-sizes each flow to full or lean (never partial)."
          : "governance 'lean' — flows proved EffectFree ∧ taint-clean skip runtime governance.";
  } else {
    rationale = `invalid governance "${String(requested)}" — forcing 'full' (fail-closed).`;
  }

  return { requested, mode, defaulted, invalid, rationale };
}

// ── Security posture, import profile, force-HTTPS egress (posture_policy.wasm) ─

export const SECURITY_POSTURES = ["off", "auto", "on"];
export const DEFAULT_SECURITY_POSTURE = "auto";
export const ALLOW_PLAINTEXT_EGRESS_ENV = "GALERINA_ALLOW_PLAINTEXT_EGRESS";
export const ALLOW_LOCALHOST_ENV = "GALERINA_ALLOW_LOCALHOST";
export const EGRESS_ALLOWED_HOSTS_ENV = "GALERINA_EGRESS_ALLOWED_HOSTS";

const POSTURE_TO_CODE = { off: 0, auto: 1, on: 2 };
const ENV_TO_CODE = { development: 0, test: 1, staging: 2, production: 3, unknown: 4 };

const CONTROLS_ON = {
  distrustHostTime: true,
  requireAttestation: true,
  distrustHostEntropy: true,
  sealEgress: true,
  zeroizeAfterUse: true,
};

const CONTROLS_OFF = {
  distrustHostTime: false,
  requireAttestation: false,
  distrustHostEntropy: false,
  sealEgress: false,
  zeroizeAfterUse: false,
};

export function isSecurityPosture(v) {
  const code = typeof v === "string" && Object.prototype.hasOwnProperty.call(POSTURE_TO_CODE, v) ? POSTURE_TO_CODE[v] : -1;
  return wasm.posture.isPostureCode(code) === 1;
}

export function resolvePosture(requested, env = "unknown") {
  const isMissing = requested === undefined;
  const reqCode =
    !isMissing && typeof requested === "string" && Object.prototype.hasOwnProperty.call(POSTURE_TO_CODE, requested)
      ? POSTURE_TO_CODE[requested]
      : -1;
  const envCode = typeof env === "string" && Object.prototype.hasOwnProperty.call(ENV_TO_CODE, env) ? ENV_TO_CODE[env] : 4;

  const verdict = wasm.posture.postureVerdictK3(b(isMissing), reqCode);
  const effOn = wasm.posture.resolvePostureEffective(b(isMissing), reqCode, envCode) === 1;
  const failSecure = wasm.posture.postureFailSecure(b(isMissing), reqCode, envCode) === 1;

  if (verdict === -1) {
    return {
      requested: "on",
      effective: "on",
      env,
      failSecure: true,
      controls: CONTROLS_ON,
      rationale: `Invalid posture "${String(requested)}" — defaulting to 'on' (fail-secure).`,
    };
  }

  const req = isMissing ? DEFAULT_SECURITY_POSTURE : requested;
  if (req === "on") {
    return {
      requested: req,
      effective: "on",
      env,
      failSecure: false,
      controls: CONTROLS_ON,
      rationale: "Posture 'on' — full hostile-host controls engaged.",
    };
  }
  if (req === "off") {
    return {
      requested: req,
      effective: "off",
      env,
      failSecure: false,
      controls: CONTROLS_OFF,
      rationale: "Posture 'off' — host trusted (dev/test only; not for production).",
    };
  }
  return {
    requested: req,
    effective: effOn ? "on" : "off",
    env,
    failSecure,
    controls: effOn ? CONTROLS_ON : CONTROLS_OFF,
    rationale: effOn
      ? `Posture 'auto' resolved to 'on' (fail-secure) for ${env === "unknown" ? "unknown env" : env}.`
      : `Posture 'auto' relaxed to 'off' in ${env}.`,
  };
}

export function deriveImportProfile(resolved) {
  const requireSignature = wasm.posture.importRequireSignature(b(resolved.effective === "on")) === 1;
  return {
    requireSignature,
    allowFilePath: !requireSignature,
    posture: resolved.effective,
    rationale: requireSignature
      ? `Posture '${resolved.effective}': imports must be signed (signed-hash admission for prod/mesh).`
      : "Posture 'off': file-path / unsigned imports permitted (dev/test only).",
  };
}

export function parseAllowedHosts(raw) {
  if (!raw) return [];
  return [...new Set(raw.split(/[,\s]+/).map((h) => h.trim().toLowerCase()).filter((h) => h.length > 0))];
}

export function resolveEgressTls(input = {}) {
  const { allowPlaintextEnv, nodeEnv, profile, allowLocalhostEnv, allowedHostsEnv } = input;
  const allowPlaintext = allowPlaintextEnv === "true" || allowPlaintextEnv === "1";
  const isProd = profile === "production" || nodeEnv === "production";
  const isDev = profile === "development" || nodeEnv === "development";
  const explicitLocalhost = allowLocalhostEnv === "true" || allowLocalhostEnv === "1";

  const requireTls = wasm.posture.egressRequireTls(b(allowPlaintext)) === 1;
  const allowLoopback = wasm.posture.egressAllowLoopback(b(isProd), b(isDev), b(explicitLocalhost)) === 1;
  const allowedHosts = parseAllowedHosts(allowedHostsEnv);
  const loopNote = allowLoopback ? " Loopback (localhost) permitted for local development." : "";
  const hostNote = allowedHosts.length ? ` Allow-listed egress hosts: ${allowedHosts.join(", ")}.` : "";

  return requireTls
    ? {
        requireTls: true,
        allowedPorts: [443],
        relaxed: false,
        allowLoopback,
        allowedHosts,
        rationale: `Force-HTTPS (default): plaintext public egress denied; effective port locked to 443.${loopNote}${hostNote}`,
      }
    : {
        requireTls: false,
        allowedPorts: [],
        relaxed: true,
        allowLoopback,
        allowedHosts,
        rationale: `Force-HTTPS relaxed by ${ALLOW_PLAINTEXT_EGRESS_ENV} — plaintext egress permitted (operator override; not for production).${loopNote}${hostNote}`,
      };
}

// ── HOLD-pin (config_hold_pin.wasm) ──────────────────────────────────────────

export const CORE_CONFIG_HOLD_PIN_SCHEMA = "galerina.core-config.hold-pin.v1";
export const CORE_CONFIG_HOLD_TOPICS = Object.freeze([
  "internal-dir-split",
  "secret-source-file-store",
  "underscore-categories",
]);

const HOLD_REFUSAL_CODES = Object.freeze({
  1: "CONFIG_INTERNAL_DIR_SPLIT_FORBIDDEN",
  2: "CONFIG_UNADMITTED_SECRET_SOURCE_FORBIDDEN",
  3: "CONFIG_UNDERSCORE_CATEGORY_FORBIDDEN",
  4: "CONFIG_HOLD_REQUEST_AUTHORITY_FIELD_PRESENT",
  5: "CONFIG_HOLD_REQUEST_MALFORMED",
});

const HOLD_AUTHORITY_KEYS = new Set([
  "lease", "vokLease", "vokDecision", "decision", "grant", "receipt", "admission",
  "admissionToken", "capabilityToken", "executor", "dispatch", "allow", "authority",
  "kernel", "secretStore", "runtimeInjected", "plaintext",
]);

const HOLD_TOPIC_SET = new Set(CORE_CONFIG_HOLD_TOPICS);

function isPlainDataObject(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function hasAuthorityField(value, depth) {
  if (depth > 8 || value === null || typeof value !== "object") return false;
  for (const key of Reflect.ownKeys(value)) {
    if (typeof key === "string" && HOLD_AUTHORITY_KEYS.has(key)) return true;
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (descriptor === undefined || !("value" in descriptor)) return true;
    if (hasAuthorityField(descriptor.value, depth + 1)) return true;
  }
  return false;
}

function holdRefusalFromCode(codeNum) {
  return Object.freeze({
    kind: "REFUSED",
    code: HOLD_REFUSAL_CODES[codeNum] ?? "CONFIG_HOLD_REQUEST_MALFORMED",
    authorityReleased: false,
    admissionAuthority: false,
  });
}

export function prepareCoreConfigHoldRequest(input) {
  const hasAuth = hasAuthorityField(input, 0);
  const plainObj = !hasAuth && isPlainDataObject(input);
  const topicValid = plainObj && typeof input.topic === "string" && HOLD_TOPIC_SET.has(input.topic);
  const code = wasm.holdPin.holdRequestCode(b(hasAuth), b(plainObj), b(topicValid));
  if (code !== 0) {
    return holdRefusalFromCode(code);
  }
  return Object.freeze({
    kind: "CORE_CONFIG_HOLD_REQUEST",
    schema: CORE_CONFIG_HOLD_PIN_SCHEMA,
    status: "REQUESTED_NOT_ADMITTED",
    topic: input.topic,
    requires: Object.freeze({
      ownerDecision: true,
      rd1285SplitReceipt: true,
    }),
    authorityReleased: false,
    admissionAuthority: false,
  });
}

export function splitInternalConfigDirs(_input) {
  return holdRefusalFromCode(wasm.holdPin.forbiddenActionCode(1));
}

export function admitFileSecretStoreRuntimeInjected(_input) {
  return holdRefusalFromCode(wasm.holdPin.forbiddenActionCode(2));
}

export function admitUnderscoreSecretCategories(_input) {
  return holdRefusalFromCode(wasm.holdPin.forbiddenActionCode(3));
}

// ── Build flags & build gate (startup_policy.wasm) ───────────────────────────

export function resolveBuildFlags(argv) {
  const res = legacyConfig.resolveBuildFlags(argv);
  const strict = wasm.startup.buildFlagsStrict(b(res.ok), b(Array.isArray(argv) && argv.includes("--strict"))) === 1;
  return Object.freeze({
    ok: res.ok,
    flags: Object.freeze({
      ...res.flags,
      strict,
    }),
    diagnostics: res.diagnostics,
  });
}

export function evaluateBuildGate(input) {
  const res = legacyConfig.evaluateBuildGate(input);
  const warningCountValid = typeof input.warningCount === "number" && Number.isSafeInteger(input.warningCount) && input.warningCount >= 0;
  const hasWarnings = warningCountValid && input.warningCount > 0;
  const reportRes = input.flags.withTests ? legacyConfig.validateAppTestReport(input.testReport) : { ok: true, report: undefined };
  const testReportOk = reportRes.ok && reportRes.report !== undefined;
  const hasFailedTests = testReportOk && reportRes.report.failed > 0;
  const verdict = wasm.startup.buildGateVerdictK3(
    b(warningCountValid),
    b(input.flags.failOnWarning),
    b(hasWarnings),
    b(input.flags.withTests),
    b(testReportOk),
    b(input.flags.failOnTestFailure),
    b(hasFailedTests),
  );
  return Object.freeze({
    pass: verdict === 1,
    reasons: res.reasons,
  });
}

// ── Environment mode, default policy, secret kinds/categories (environment_policy.wasm) ─

export const GALERINA_ENVIRONMENT_MODES = ["development", "test", "staging", "production"];
export const SECRET_CONFIG_SOURCE_KINDS = ["env", "vault", "kms", "runtime"];
export const SECRET_REPORT_MODE = "redacted-only";

const SECRET_SOURCE_TO_CODE = {
  env: 0, vault: 1, kms: 2, runtime: 3,
  file: 4, secretStore: 5, runtimeInjected: 6,
};

const SECRET_CATEGORY_TO_CODE = {
  "api-key": 0,
  "signing-key": 1,
  password: 2,
  token: 3,
  certificate: 4,
  "database-credential": 5,
  "webhook-secret": 6,
  "oauth-secret": 7,
  generic: 8,
};

export function isEnvironmentMode(value) {
  const code = typeof value === "string" && Object.prototype.hasOwnProperty.call(ENV_TO_CODE, value) && value !== "unknown" ? ENV_TO_CODE[value] : -1;
  return wasm.environment.environmentModeVerdictK3(code) === 1;
}

export function defaultEnvironmentPolicy(mode) {
  const code = typeof mode === "string" && Object.prototype.hasOwnProperty.call(ENV_TO_CODE, mode) && mode !== "unknown" ? ENV_TO_CODE[mode] : -1;
  return {
    allowDotEnvFiles: wasm.environment.allowDotEnvFiles(code) === 1,
    allowUnsafeOverrides: wasm.environment.allowUnsafeOverrides(code) === 1,
    secretReportMode: SECRET_REPORT_MODE,
  };
}

export function isSecretConfigSourceKind(value) {
  const code = typeof value === "string" && Object.prototype.hasOwnProperty.call(SECRET_SOURCE_TO_CODE, value) ? SECRET_SOURCE_TO_CODE[value] : -1;
  return wasm.environment.secretSourceKindVerdictK3(code) === 1;
}

export function isSecretCategory(value) {
  const code = typeof value === "string" && Object.prototype.hasOwnProperty.call(SECRET_CATEGORY_TO_CODE, value) ? SECRET_CATEGORY_TO_CODE[value] : -1;
  return wasm.environment.secretCategoryVerdictK3(code) === 1;
}

// Re-export remaining config parsers, loaders, schema constants, and diagnostics
export const {
  STARTUP_REPORT_SCHEMA,
  APP_TEST_REPORT_SCHEMA,
  APP_AI_SUGGESTIONS_SCHEMA,
  DEFAULT_HOST_PACKAGE_MANIFEST_BOUNDARY_POLICY,
  DEFAULT_PRODUCTION_STRICTNESS_POLICY,
  DEFAULT_SECRET_REDACTION_POLICY,
  ENVIRONMENT_CONFIG_SCHEMA,
  FUNGI_VAULT_001,
  FUNGI_VAULT_002,
  FUNGI_VAULT_003,
  FUNGI_VAULT_004,
  FUNGI_VAULT_005,
  FUNGI_CONFIG_028,
  FUNGI_CONFIG_029,
  FUNGI_CONFIG_030,
  createConfigDiagnostic,
  resolveEnvironmentMode,
  defineProductionStrictnessPolicy,
  parseProjectConfig,
  defineEnvironmentVariableReference,
  parseEnvironmentConfig,
  validateRuntimeEnvironment,
  createRuntimeConfigHandoff,
  loadConfigFromObjects,
  validateHostPackageManifestBoundary,
  getVaultEntry,
  vaultDiagnosticSecretInVault,
  vaultDiagnosticKeyInvalid,
  vaultDiagnosticTypeMismatch,
  vaultDiagnosticKeyMissing,
  vaultDiagnosticMutationDenied,
  loadEnvironmentConfig,
  validateStartup,
  validateAppTestReport,
  validateAppAiSuggestions,
  renderAppAiSuggestionsMarkdown,
} = legacyConfig;
