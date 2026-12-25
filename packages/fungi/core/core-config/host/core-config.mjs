// core-config.mjs — zero-trust ESM host adapter for Galerina Core Config.
//
// Zero imports from packages-ts/. All governance-mode, OS/HW security-posture,
// import-admission, force-HTTPS egress, HOLD-row refusal, build-flag/build-gate,
// environment-mode, secret-source/category, runtime handoff, production strictness,
// manifest boundary, startup validation, and byte/token validators execute inside
// the 8 compiled zero-import .wasm modules built from packages/fungi/core/core-config/src/*.fungi.

import { isProxy as isNodeProxy } from "node:util/types";
import {
  wasm,
  b,
  isSafeI32,
  isSafeI64,
  isEnvVarName,
  isControlFreeString,
  isDetailString,
  isSuggestionId,
  isRelativePath,
  isPinnedSemver,
  isLoPackageGraphAlias,
  scanBuildFlag,
  plainRecord,
  plainArray,
  exactKeys,
  isRecord,
} from "./_k3.mjs";

export { wasm };

// ── Constants & Schema Identifiers ───────────────────────────────────────────

export const GOVERNANCE_MODES = ["full", "auto", "lean"];
export const DEFAULT_GOVERNANCE_MODE = "full";

export const SECURITY_POSTURES = ["off", "auto", "on"];
export const DEFAULT_SECURITY_POSTURE = "auto";
export const ALLOW_PLAINTEXT_EGRESS_ENV = "GALERINA_ALLOW_PLAINTEXT_EGRESS";
export const ALLOW_LOCALHOST_ENV = "GALERINA_ALLOW_LOCALHOST";
export const EGRESS_ALLOWED_HOSTS_ENV = "GALERINA_EGRESS_ALLOWED_HOSTS";

export const CORE_CONFIG_HOLD_PIN_SCHEMA = "galerina.core-config.hold-pin.v1";
export const CORE_CONFIG_HOLD_TOPICS = Object.freeze([
  "internal-dir-split",
  "secret-source-file-store",
  "underscore-categories",
]);

export const GALERINA_ENVIRONMENT_MODES = ["development", "test", "staging", "production"];
export const SECRET_CONFIG_SOURCE_KINDS = ["env", "vault", "kms", "runtime"];
export const SECRET_REPORT_MODE = "redacted-only";

export const STARTUP_REPORT_SCHEMA = "galerina.startup-report.v1";
export const APP_TEST_REPORT_SCHEMA = "galerina.app-test-report.v1";
export const APP_AI_SUGGESTIONS_SCHEMA = "galerina.app-ai-suggestions.v1";
export const ENVIRONMENT_CONFIG_SCHEMA = "galerina.config.environment.v2";

export const FUNGI_VAULT_001 = "FUNGI-VAULT-001";
export const FUNGI_VAULT_002 = "FUNGI-VAULT-002";
export const FUNGI_VAULT_003 = "FUNGI-VAULT-003";
export const FUNGI_VAULT_004 = "FUNGI-VAULT-004";
export const FUNGI_VAULT_005 = "FUNGI-VAULT-005";

export const FUNGI_CONFIG_028 = "FUNGI-CONFIG-028";
export const FUNGI_CONFIG_029 = "FUNGI-CONFIG-029";
export const FUNGI_CONFIG_030 = "FUNGI-CONFIG-030";

export const DEFAULT_HOST_PACKAGE_MANIFEST_BOUNDARY_POLICY = {
  manifestPath: "package.json",
  forbiddenLoKeys: [
    "Galerina",
    "loPackages",
    "loDependencies",
    "loProfiles",
    "loTargets",
    "packageLo",
    "package-Galerina",
    "loLock",
    "Galerina.lock",
    "productionPackageOverrides",
  ],
  dependencyFields: [
    "dependencies",
    "devDependencies",
    "optionalDependencies",
    "peerDependencies",
  ],
};

export const DEFAULT_PRODUCTION_STRICTNESS_POLICY = {
  requireStrictProject: true,
  allowDefaultedSecrets: false,
  allowMissingRequiredVariables: false,
  requireRuntimeHandoffValidation: true,
  disabledPackagePatterns: [
    "packages-ts/galerina-tools-benchmark",
    "packages-ts/galerina-devtools-",
  ],
  allowProductionPackageOverrides: true,
  maxWarnings: 0,
};

export const DEFAULT_SECRET_REDACTION_POLICY = {
  placeholder: "[REDACTED]",
  includeNameInReports: true,
  includeSourceKindInReports: true,
};

const ENVIRONMENT_VARIABLE_SCOPES = ["build", "deployment", "runtime", "test"];
const ENV_SCOPE_TO_CODE = { build: 0, deployment: 1, runtime: 2, test: 3 };

const GOV_TO_CODE = { full: 0, auto: 1, lean: 2 };
const CODE_TO_GOV = ["full", "auto", "lean"];

const POSTURE_TO_CODE = { off: 0, auto: 1, on: 2 };
const ENV_TO_CODE = { development: 0, test: 1, staging: 2, production: 3, unknown: 4 };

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

const HTTP_METHOD_TO_CODE = {
  GET: 0, HEAD: 1, POST: 2, PUT: 3, PATCH: 4, DELETE: 5, OPTIONS: 6,
};

const SUGGESTION_SEVERITY_TO_CODE = { info: 0, warning: 1, error: 2 };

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

// ── Diagnostics helper ───────────────────────────────────────────────────────

export function createConfigDiagnostic(code, name, severity, message, path, suggestedFix) {
  return {
    code,
    name,
    severity,
    message,
    ...(path === undefined ? {} : { path }),
    ...(suggestedFix === undefined ? {} : { suggestedFix }),
  };
}

// ── Governance mode (governance_policy.wasm) ─────────────────────────────────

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

// ── Environment mode, default policy, secret kinds/categories (environment_policy.wasm) ─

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

// ── Config parsing, strictness, handoff, manifest boundary (config_runtime_policy.wasm) ─

export function resolveEnvironmentMode(value, fallback = "development") {
  const isStr = typeof value === "string";
  const modeCode = isStr && Object.prototype.hasOwnProperty.call(ENV_TO_CODE, value) && value !== "unknown" ? ENV_TO_CODE[value] : -1;
  const outcome = wasm.runtimePolicy.resolveEnvModeOutcome(b(isStr), modeCode);
  if (outcome === 1) {
    return { mode: value, diagnostics: [] };
  }
  if (outcome === -1) {
    return {
      mode: fallback,
      diagnostics: [
        createConfigDiagnostic(
          "FUNGI-CONFIG-001",
          "INVALID_ENVIRONMENT_MODE",
          "error",
          `Unsupported environment mode "${value}".`,
          "environment.mode",
          `Use one of: ${GALERINA_ENVIRONMENT_MODES.join(", ")}.`,
        ),
      ],
    };
  }
  return {
    mode: fallback,
    diagnostics: [
      createConfigDiagnostic(
        "FUNGI-CONFIG-002",
        "MISSING_ENVIRONMENT_MODE",
        "warning",
        `Environment mode was not set; using "${fallback}".`,
        "environment.mode",
      ),
    ],
  };
}

export function defineProductionStrictnessPolicy(policy = {}) {
  return {
    requireStrictProject: policy.requireStrictProject ?? DEFAULT_PRODUCTION_STRICTNESS_POLICY.requireStrictProject,
    allowDefaultedSecrets: policy.allowDefaultedSecrets ?? DEFAULT_PRODUCTION_STRICTNESS_POLICY.allowDefaultedSecrets,
    allowMissingRequiredVariables: policy.allowMissingRequiredVariables ?? DEFAULT_PRODUCTION_STRICTNESS_POLICY.allowMissingRequiredVariables,
    requireRuntimeHandoffValidation: policy.requireRuntimeHandoffValidation ?? DEFAULT_PRODUCTION_STRICTNESS_POLICY.requireRuntimeHandoffValidation,
    disabledPackagePatterns: policy.disabledPackagePatterns ?? DEFAULT_PRODUCTION_STRICTNESS_POLICY.disabledPackagePatterns,
    allowProductionPackageOverrides: policy.allowProductionPackageOverrides ?? DEFAULT_PRODUCTION_STRICTNESS_POLICY.allowProductionPackageOverrides,
    maxWarnings: policy.maxWarnings ?? DEFAULT_PRODUCTION_STRICTNESS_POLICY.maxWarnings,
    ...(policy.requireStartupValidation === undefined ? {} : { requireStartupValidation: policy.requireStartupValidation }),
  };
}

function readRequiredString(input, key, diagnostics, pathPrefix) {
  const value = input[key];
  if (typeof value === "string" && value.trim().length > 0) {
    return value;
  }
  diagnostics.push(
    createConfigDiagnostic(
      "FUNGI-CONFIG-021",
      "REQUIRED_STRING_MISSING",
      "error",
      `Required string "${key}" is missing.`,
      pathPrefix === undefined ? key : `${pathPrefix}.${key}`,
    ),
  );
  return undefined;
}

function readOptionalString(input, key) {
  const value = input[key];
  return typeof value === "string" && value.trim().length > 0 ? value : undefined;
}

function readOptionalBoolean(input, key) {
  const value = input[key];
  return typeof value === "boolean" ? value : undefined;
}

function readStringArray(input, key, diagnostics) {
  const value = input[key];
  if (value === undefined) return [];
  if (!Array.isArray(value)) {
    diagnostics.push(
      createConfigDiagnostic("FUNGI-CONFIG-022", "STRING_ARRAY_INVALID", "error", `"${key}" must be an array of strings.`, key),
    );
    return [];
  }
  const strings = value.filter((item) => typeof item === "string");
  if (strings.length !== value.length) {
    diagnostics.push(
      createConfigDiagnostic("FUNGI-CONFIG-023", "STRING_ARRAY_ITEM_INVALID", "error", `"${key}" contains a non-string value.`, key),
    );
  }
  return strings;
}

function readPackageReferences(input, key, diagnostics) {
  const value = input[key];
  if (value === undefined) return [];
  if (!Array.isArray(value)) {
    diagnostics.push(
      createConfigDiagnostic("FUNGI-CONFIG-024", "PACKAGE_REFERENCES_INVALID", "error", `"${key}" must be an array of package references.`, key),
    );
    return [];
  }
  const references = [];
  value.forEach((item, index) => {
    if (typeof item === "string") {
      references.push({ path: item });
      return;
    }
    if (isRecord(item)) {
      const p = readRequiredString(item, "path", diagnostics, `${key}.${index}`);
      const role = readOptionalString(item, "role");
      if (p !== undefined) {
        references.push({ path: p, ...(role === undefined ? {} : { role }) });
      }
      return;
    }
    diagnostics.push(
      createConfigDiagnostic("FUNGI-CONFIG-025", "PACKAGE_REFERENCE_INVALID", "error", "Package reference must be a string or object.", `${key}.${index}`),
    );
  });
  return references;
}

function readStringMap(input, key, diagnostics) {
  const value = input[key];
  if (value === undefined) return undefined;
  if (!isRecord(value)) {
    diagnostics.push(
      createConfigDiagnostic("FUNGI-CONFIG-026", "STRING_MAP_INVALID", "error", `"${key}" must be an object whose values are strings.`, key),
    );
    return undefined;
  }
  const entries = {};
  for (const [entryKey, entryValue] of Object.entries(value)) {
    if (typeof entryValue === "string") {
      entries[entryKey] = entryValue;
      continue;
    }
    diagnostics.push(
      createConfigDiagnostic("FUNGI-CONFIG-027", "STRING_MAP_VALUE_INVALID", "error", `"${key}.${entryKey}" must be a string.`, `${key}.${entryKey}`),
    );
  }
  return entries;
}

function readProductionPackageOverrides(input, path, diagnostics) {
  if (input === undefined) return [];
  if (!isRecord(input)) {
    diagnostics.push(
      createConfigDiagnostic("FUNGI-CONFIG-014", "PRODUCTION_POLICY_INVALID", "error", "Production package policy must be an object.", "production"),
    );
    return [];
  }
  const overrides = input["packageOverrides"];
  if (overrides === undefined) return [];
  if (!Array.isArray(overrides)) {
    diagnostics.push(
      createConfigDiagnostic("FUNGI-CONFIG-015", "PRODUCTION_PACKAGE_OVERRIDES_INVALID", "error", "Production package overrides must be an array.", path),
    );
    return [];
  }
  const parsedOverrides = [];
  overrides.forEach((override, index) => {
    const overridePath = `${path}.${index}`;
    if (!isRecord(override)) {
      diagnostics.push(
        createConfigDiagnostic("FUNGI-CONFIG-016", "PRODUCTION_PACKAGE_OVERRIDE_INVALID", "error", "Production package override must be an object.", overridePath),
      );
      return;
    }
    const packagePath = readRequiredString(override, "path", diagnostics, overridePath);
    const reason = readRequiredString(override, "reason", diagnostics, overridePath);
    const expires = readOptionalString(override, "expires");
    if (packagePath !== undefined && reason !== undefined) {
      parsedOverrides.push({ path: packagePath, reason, ...(expires === undefined ? {} : { expires }) });
    }
  });
  return parsedOverrides;
}

export function parseProjectConfig(input) {
  const diagnostics = [];
  if (!isRecord(input)) {
    return {
      diagnostics: [
        createConfigDiagnostic("FUNGI-CONFIG-003", "PROJECT_NOT_OBJECT", "error", "Project config must be an object.", "project"),
      ],
    };
  }
  const name = readRequiredString(input, "name", diagnostics);
  const version = readRequiredString(input, "version", diagnostics);
  const root = readOptionalString(input, "root") ?? ".";
  const entryFiles = readStringArray(input, "entryFiles", diagnostics);
  const packages = readPackageReferences(input, "packages", diagnostics);
  const strict = readOptionalBoolean(input, "strict") ?? true;
  const governanceResolved = resolveProjectGovernance(input["governance"]);
  if (governanceResolved.invalid) {
    diagnostics.push(
      createConfigDiagnostic(
        "FUNGI-CONFIG-GOV-003",
        "INVALID_GOVERNANCE_MODE",
        "error",
        `Unsupported governance mode "${String(governanceResolved.requested)}" — forcing 'full' (fail-closed).`,
        "project.governance",
        `Use one of: ${GOVERNANCE_MODES.join(", ")}.`,
      ),
    );
  }
  const targets = readStringArray(input, "targets", diagnostics);
  const defaultPackage = readOptionalString(input, "defaultPackage");
  const productionPackageOverrides = readProductionPackageOverrides(input["production"], "production.packageOverrides", diagnostics);
  const docs = readStringMap(input, "docs", diagnostics);
  const tools = readStringMap(input, "tools", diagnostics);

  if (name === undefined || version === undefined) {
    return { diagnostics };
  }
  const project = {
    name,
    version,
    root,
    entryFiles,
    packages,
    strict,
    governance: governanceResolved.mode,
    targets,
    productionPackageOverrides,
    ...(defaultPackage === undefined ? {} : { defaultPackage }),
    ...(docs === undefined ? {} : { docs }),
    ...(tools === undefined ? {} : { tools }),
  };
  return { project, diagnostics };
}

export function defineEnvironmentVariableReference(name, options = {}) {
  return {
    kind: "env",
    name,
    required: options.required ?? true,
    secret: options.secret ?? false,
    scope: options.scope ?? "runtime",
    ...(options.defaultValue === undefined ? {} : { defaultValue: options.defaultValue }),
    ...(options.description === undefined ? {} : { description: options.description }),
  };
}

function checkedEnvironmentVariableReference(reference, path, diagnostics) {
  if (!isEnvVarName(reference.name)) {
    diagnostics.push(
      createConfigDiagnostic(
        "FUNGI-CONFIG-020",
        "ENVIRONMENT_REFERENCE_NAME_INVALID",
        "error",
        `Environment variable "${reference.name}" must be uppercase snake case.`,
        `${path}.name`,
      ),
    );
    return undefined;
  }
  return reference;
}

function parseEnvironmentVariableReference(input, path, forceSecret, diagnostics) {
  if (typeof input === "string") {
    return checkedEnvironmentVariableReference(
      defineEnvironmentVariableReference(input, { secret: forceSecret }),
      path,
      diagnostics,
    );
  }
  if (!isRecord(input)) {
    diagnostics.push(
      createConfigDiagnostic("FUNGI-CONFIG-018", "ENVIRONMENT_REFERENCE_INVALID", "error", "Environment variable reference must be a string or object.", path),
    );
    return undefined;
  }
  const name = readRequiredString(input, "name", diagnostics, path);
  if (name === undefined) return undefined;

  const scopeInput = input["scope"];
  const scopeCode = typeof scopeInput === "string" && Object.prototype.hasOwnProperty.call(ENV_SCOPE_TO_CODE, scopeInput) ? ENV_SCOPE_TO_CODE[scopeInput] : -1;
  const scope = wasm.runtimePolicy.isEnvVarScopeCodeK3(scopeCode) === 1 ? scopeInput : "runtime";

  if (scopeInput !== undefined && scopeInput !== scope) {
    diagnostics.push(
      createConfigDiagnostic(
        "FUNGI-CONFIG-019",
        "ENVIRONMENT_REFERENCE_SCOPE_INVALID",
        "error",
        `Unsupported environment variable scope "${String(scopeInput)}".`,
        `${path}.scope`,
        `Use one of: ${ENVIRONMENT_VARIABLE_SCOPES.join(", ")}.`,
      ),
    );
  }

  const defaultValue = readOptionalString(input, "defaultValue");
  const description = readOptionalString(input, "description");
  return checkedEnvironmentVariableReference(
    defineEnvironmentVariableReference(name, {
      required: readOptionalBoolean(input, "required") ?? true,
      secret: forceSecret || (readOptionalBoolean(input, "secret") ?? false),
      scope,
      ...(defaultValue === undefined ? {} : { defaultValue }),
      ...(description === undefined ? {} : { description }),
    }),
    path,
    diagnostics,
  );
}

function readEnvironmentVariableReferences(input, path, forceSecret, diagnostics) {
  if (input === undefined) return [];
  if (!Array.isArray(input)) {
    diagnostics.push(
      createConfigDiagnostic("FUNGI-CONFIG-017", "ENVIRONMENT_REFERENCES_NOT_ARRAY", "error", "Environment variable references must be an array.", path),
    );
    return [];
  }
  const references = [];
  input.forEach((value, index) => {
    const reference = parseEnvironmentVariableReference(value, `${path}.${index}`, forceSecret, diagnostics);
    if (reference !== undefined) references.push(reference);
  });
  return references;
}

export function parseEnvironmentConfig(input) {
  const diagnostics = [];
  if (!isRecord(input)) {
    const modeResult = resolveEnvironmentMode(input);
    return {
      environment: { mode: modeResult.mode, variables: [], secrets: [] },
      diagnostics: modeResult.diagnostics,
    };
  }
  const modeResult = resolveEnvironmentMode(input["mode"]);
  diagnostics.push(...modeResult.diagnostics);
  const variableRefs = readEnvironmentVariableReferences(input["variables"], "environment.variables", false, diagnostics);
  const secretRefs = readEnvironmentVariableReferences(input["secrets"], "environment.secrets", true, diagnostics);
  return {
    environment: { mode: modeResult.mode, variables: variableRefs, secrets: secretRefs },
    diagnostics,
  };
}

export function validateRuntimeEnvironment(environment, availableEnvironment, policy = DEFAULT_PRODUCTION_STRICTNESS_POLICY) {
  const diagnostics = [];
  const isProd = environment.mode === "production";
  const references = [...environment.variables, ...environment.secrets];
  for (const reference of references) {
    const value = availableEnvironment[reference.name];
    if (reference.required && (value === undefined || value === "")) {
      const sevCode = wasm.runtimePolicy.missingEnvVarSeverityCode(b(isProd), b(policy.allowMissingRequiredVariables));
      const severity = sevCode === 2 ? "error" : "warning";
      diagnostics.push(
        createConfigDiagnostic(
          "FUNGI-CONFIG-004",
          "REQUIRED_ENVIRONMENT_VARIABLE_MISSING",
          severity,
          `Required environment variable "${reference.name}" is missing.`,
          `environment.${reference.secret ? "secrets" : "variables"}.${reference.name}`,
        ),
      );
    }
  }
  return diagnostics;
}

function validateProductionStrictness(project, environment, policy) {
  const isProd = environment.mode === "production";
  if (!isProd) return [];

  const diagnostics = [];
  if (wasm.runtimePolicy.productionStrictProjectVerdictK3(b(isProd), b(policy.requireStrictProject), b(project.strict)) !== 1) {
    diagnostics.push(
      createConfigDiagnostic("FUNGI-CONFIG-010", "PRODUCTION_REQUIRES_STRICT_PROJECT", "error", "Production mode requires strict project configuration.", "project.strict"),
    );
  }

  for (const secret of environment.secrets) {
    if (wasm.runtimePolicy.productionSecretPresetVerdictK3(b(isProd), b(policy.allowDefaultedSecrets), b(secret.defaultValue !== undefined)) !== 1) {
      diagnostics.push(
        createConfigDiagnostic(
          "FUNGI-CONFIG-011",
          "SECRET_DEFAULT_NOT_ALLOWED",
          "error",
          `Secret environment variable "${secret.name}" must not define a default value.`,
          `environment.secrets.${secret.name}`,
        ),
      );
    }
  }

  const overridePaths = new Set(project.productionPackageOverrides.map((override) => override.path));
  for (const packageRef of project.packages) {
    const matchedPattern = policy.disabledPackagePatterns.find((pattern) => packageRef.path.includes(pattern));
    const code = wasm.runtimePolicy.productionPackageOverrideCode(
      b(isProd),
      b(matchedPattern !== undefined),
      b(overridePaths.has(packageRef.path)),
      b(policy.allowProductionPackageOverrides),
    );
    if (code === 1) {
      diagnostics.push(
        createConfigDiagnostic(
          "FUNGI-CONFIG-012",
          "PRODUCTION_PACKAGE_DISABLED",
          "error",
          `Production mode disables package "${packageRef.path}" by default.`,
          "project.packages",
          "Remove this package from the production profile or add an explicit production.packageOverrides entry with a reason.",
        ),
      );
    } else if (code === 2) {
      diagnostics.push(
        createConfigDiagnostic(
          "FUNGI-CONFIG-013",
          "PRODUCTION_PACKAGE_OVERRIDE_NOT_ALLOWED",
          "error",
          `Production package override is not allowed for "${packageRef.path}".`,
          "project.production.packageOverrides",
        ),
      );
    }
  }
  return diagnostics;
}

export function createRuntimeConfigHandoff(project, environment, options = {}) {
  const productionPolicy = defineProductionStrictnessPolicy(options.productionPolicy);
  const diagnostics = [...(options.diagnostics ?? [])];
  const isProd = environment.mode === "production";

  diagnostics.push(...validateProductionStrictness(project, environment, productionPolicy));
  const activeProductionPackageOverrides = isProd ? project.productionPackageOverrides : [];

  if (
    wasm.runtimePolicy.handoffRequiresEnvValidationVerdictK3(
      b(isProd),
      b(productionPolicy.requireRuntimeHandoffValidation),
      b(options.availableEnvironment !== undefined),
    ) !== 1
  ) {
    diagnostics.push(
      createConfigDiagnostic(
        "FUNGI-CONFIG-005",
        "PRODUCTION_REQUIRES_ENVIRONMENT_VALIDATION",
        "error",
        "Production config handoff requires environment variable presence validation.",
        "environment",
      ),
    );
  }

  if (options.availableEnvironment !== undefined) {
    diagnostics.push(...validateRuntimeEnvironment(environment, options.availableEnvironment, productionPolicy));
  }

  let startup;
  if (options.startupManifest !== undefined) {
    startup = validateStartup(options.startupManifest, options.availableEnvironment ?? {}, productionPolicy);
    if (!startup.pass) {
      const failed = startup.checks.filter((c) => !c.passed).map((c) => c.id);
      diagnostics.push(
        createConfigDiagnostic(
          "FUNGI-CONFIG-039",
          "STARTUP_VALIDATION_FAILED",
          "error",
          `Startup validation failed before main(): ${failed.join(", ")}.`,
          "startup",
        ),
      );
    }
  } else if (
    wasm.runtimePolicy.handoffRequiresStartupVerdictK3(
      b(isProd),
      b(productionPolicy.requireStartupValidation === true),
      0,
    ) !== 1
  ) {
    diagnostics.push(
      createConfigDiagnostic(
        "FUNGI-CONFIG-043",
        "STARTUP_VALIDATION_REQUIRED",
        "error",
        "Production policy requires a startup manifest to be validated before main().",
        "startup",
      ),
    );
  }

  const warningCount = diagnostics.filter((d) => d.severity === "warning").length;
  const hasError = diagnostics.some((d) => d.severity === "error");
  const canRun =
    isSafeI32(warningCount) &&
    isSafeI32(productionPolicy.maxWarnings) &&
    wasm.runtimePolicy.handoffCanRunVerdictK3(b(isProd), b(hasError), warningCount, productionPolicy.maxWarnings) === 1;

  return {
    project,
    environment,
    productionPolicy,
    activeProductionPackageOverrides,
    diagnostics,
    canRun,
    generatedAt: options.generatedAt ?? new Date().toISOString(),
    ...(startup === undefined ? {} : { startup }),
  };
}

export function loadConfigFromObjects(input) {
  const projectResult = parseProjectConfig(input.project);
  const environmentResult = parseEnvironmentConfig(input.environment);
  const diagnostics = [...projectResult.diagnostics, ...environmentResult.diagnostics];
  const productionPolicy = defineProductionStrictnessPolicy(input.productionPolicy);

  if (projectResult.project === undefined || environmentResult.environment === undefined) {
    return { productionPolicy, diagnostics };
  }

  const runtime = createRuntimeConfigHandoff(projectResult.project, environmentResult.environment, {
    diagnostics,
    productionPolicy,
    ...(input.availableEnvironment === undefined ? {} : { availableEnvironment: input.availableEnvironment }),
    ...(input.generatedAt === undefined ? {} : { generatedAt: input.generatedAt }),
  });

  return {
    project: projectResult.project,
    environment: environmentResult.environment,
    productionPolicy,
    runtime,
    diagnostics: runtime.diagnostics,
  };
}

export function validateHostPackageManifestBoundary(input, policy = DEFAULT_HOST_PACKAGE_MANIFEST_BOUNDARY_POLICY) {
  if (wasm.runtimePolicy.manifestBoundaryObjectVerdictK3(b(isRecord(input))) !== 1) {
    return [
      createConfigDiagnostic(
        "FUNGI-CONFIG-006",
        "HOST_PACKAGE_MANIFEST_NOT_OBJECT",
        "error",
        "Host package manifest must be an object.",
        policy.manifestPath,
      ),
    ];
  }

  const diagnostics = [];
  for (const key of policy.forbiddenLoKeys) {
    if (Object.hasOwn(input, key)) {
      diagnostics.push(
        createConfigDiagnostic(
          "FUNGI-CONFIG-007",
          "GALERINA_KEY_IN_HOST_MANIFEST",
          "error",
          `Host package manifest must not define Galerina package graph key "${key}". Use package-galerina.json and Galerina.lock.json for Galerina packages.`,
          `${policy.manifestPath}.${key}`,
        ),
      );
    }
  }

  for (const field of policy.dependencyFields) {
    const dependencies = input[field];
    if (dependencies === undefined) continue;
    if (wasm.runtimePolicy.manifestBoundaryObjectVerdictK3(b(isRecord(dependencies))) !== 1) {
      diagnostics.push(
        createConfigDiagnostic(
          "FUNGI-CONFIG-008",
          "HOST_DEPENDENCIES_NOT_OBJECT",
          "error",
          `Host package manifest field "${field}" must be an object.`,
          `${policy.manifestPath}.${field}`,
        ),
      );
      continue;
    }
    for (const packageName of Object.keys(dependencies)) {
      if (isLoPackageGraphAlias(packageName)) {
        diagnostics.push(
          createConfigDiagnostic(
            "FUNGI-CONFIG-009",
            "GALERINA_ALIAS_IN_HOST_DEPENDENCIES",
            "error",
            `Host package dependency "${packageName}" looks like a Galerina package graph alias. Use package-galerina.json for Galerina package resolution.`,
            `${policy.manifestPath}.${field}.${packageName}`,
          ),
        );
      }
    }
  }

  return diagnostics;
}

// ── Config Vault & Diagnostics ───────────────────────────────────────────────

export function getVaultEntry(vault, key) {
  return vault[key]?.value;
}

export function vaultDiagnosticSecretInVault(key) {
  return createConfigDiagnostic(
    FUNGI_VAULT_001,
    "SECRET_IN_VAULT",
    "error",
    `Config vault key "${key}" contains a secret-like value. Use a secret {} reference instead.`,
    key,
    `secret ${key.toUpperCase().replace(/\./g, "_")} { from vault "vault://..." }`,
  );
}

export function vaultDiagnosticKeyInvalid(key) {
  return createConfigDiagnostic(
    FUNGI_VAULT_002,
    "VAULT_KEY_INVALID",
    "error",
    `Config vault key "${key}" does not match the required segment.segment dot-path format.`,
    key,
    'Keys must match the pattern: segment.segment (e.g. "app.name", "limits.maxUploadMb").',
  );
}

export function vaultDiagnosticTypeMismatch(key, declared, actual) {
  return createConfigDiagnostic(
    FUNGI_VAULT_003,
    "VAULT_TYPE_MISMATCH",
    "error",
    `Config vault key "${key}" declares type "${declared}" but value is "${actual}".`,
    key,
  );
}

export function vaultDiagnosticKeyMissing(key) {
  return createConfigDiagnostic(
    FUNGI_VAULT_004,
    "VAULT_KEY_MISSING",
    "error",
    `Required vault key "${key}" is not present in the vault global block.`,
    key,
  );
}

export function vaultDiagnosticMutationDenied(key) {
  return createConfigDiagnostic(
    FUNGI_VAULT_005,
    "VAULT_MUTATION_DENIED",
    "error",
    `Config vault key "${key}" cannot be written at runtime. The config vault is read-only after boot.`,
    key,
  );
}

// ── EnvironmentConfigV2 Loader & Secret Redaction ────────────────────────────

const CONFIG_SECRET_REDACTION_MARKER = "[REDACTED]";

function secretReference(name, present, mode) {
  return {
    id: `env:${name}`,
    name,
    present,
    redacted: true,
    source: { kind: "env", variableName: name },
    category: "generic",
    requiredIn: [mode],
    allowedSinks: [],
    deniedSinks: [],
    redaction: "full",
  };
}

function readOwnEnvironmentString(availableEnvironment, name) {
  if (typeof availableEnvironment !== "object" || availableEnvironment === null || isNodeProxy(availableEnvironment)) {
    return undefined;
  }
  try {
    const descriptor = Object.getOwnPropertyDescriptor(availableEnvironment, name);
    if (descriptor === undefined || !("value" in descriptor) || typeof descriptor.value !== "string") {
      return undefined;
    }
    return descriptor.value;
  } catch {
    return undefined;
  }
}

function collectAvailableEnvironmentStrings(availableEnvironment) {
  if (typeof availableEnvironment !== "object" || availableEnvironment === null || isNodeProxy(availableEnvironment)) {
    return [];
  }
  let names;
  try {
    names = Object.getOwnPropertyNames(availableEnvironment);
  } catch {
    return [];
  }
  const values = [];
  for (const name of names) {
    const value = readOwnEnvironmentString(availableEnvironment, name);
    if (value !== undefined && value.length > 0) values.push(value);
  }
  return values;
}

function redactConfigText(text, values) {
  const orderedValues = [...new Set(values)]
    .filter((value) => value.length > 0)
    .sort((left, right) => right.length - left.length);
  if (orderedValues.length === 0) return text;
  let redacted = "";
  let index = 0;
  while (index < text.length) {
    const matchedValue = orderedValues.find((value) => text.startsWith(value, index));
    if (matchedValue === undefined) {
      redacted += text.slice(index, index + 1);
      index += 1;
      continue;
    }
    redacted += CONFIG_SECRET_REDACTION_MARKER;
    index += matchedValue.length;
  }
  return redacted;
}

function redactConfigDiagnostic(diagnostic, values) {
  const message = redactConfigText(diagnostic.message, values);
  const path = diagnostic.path === undefined ? undefined : redactConfigText(diagnostic.path, values);
  const suggestedFix = diagnostic.suggestedFix === undefined ? undefined : redactConfigText(diagnostic.suggestedFix, values);
  if (message === diagnostic.message && path === diagnostic.path && suggestedFix === diagnostic.suggestedFix) {
    return diagnostic;
  }
  return {
    ...diagnostic,
    message,
    ...(path === undefined ? {} : { path }),
    ...(suggestedFix === undefined ? {} : { suggestedFix }),
  };
}

export async function loadEnvironmentConfig(input) {
  const diagnostics = [];
  const schemaVerdict = wasm.runtimePolicy.envV2SchemaVerdictK3(
    b(input.schemaVersion !== undefined),
    b(input.schemaVersion === ENVIRONMENT_CONFIG_SCHEMA),
  );
  if (schemaVerdict !== 1) {
    diagnostics.push(
      createConfigDiagnostic(
        FUNGI_CONFIG_030,
        "LEGACY_ENVIRONMENT_SCHEMA",
        "error",
        `Environment config schema must be ${ENVIRONMENT_CONFIG_SCHEMA}.`,
        "schemaVersion",
        `Set schemaVersion to ${ENVIRONMENT_CONFIG_SCHEMA}.`,
      ),
    );
  }

  const modeResult = resolveEnvironmentMode(input.mode);
  diagnostics.push(...modeResult.diagnostics);
  const mode = modeResult.mode;
  const policy = {
    ...defaultEnvironmentPolicy(mode),
    ...(input.policy ?? {}),
    secretReportMode: SECRET_REPORT_MODE,
  };

  const variables = [];
  for (const name of input.variableNames) {
    if (!isEnvVarName(name)) {
      diagnostics.push(
        createConfigDiagnostic(FUNGI_CONFIG_028, "REQUIRED_ENVIRONMENT_VARIABLE_MISSING", "error", "Public environment variable names must be uppercase identifiers.", "variables"),
      );
      continue;
    }
    variables.push(name);
    const value = readOwnEnvironmentString(input.availableEnvironment, name);
    if (value === undefined || value === "") {
      diagnostics.push(
        createConfigDiagnostic(FUNGI_CONFIG_028, "REQUIRED_ENVIRONMENT_VARIABLE_MISSING", "error", `Required environment variable "${name}" is missing.`, `variables.${name}`),
      );
    }
  }

  const secrets = [];
  for (const name of input.secretNames) {
    if (!isEnvVarName(name)) {
      diagnostics.push(
        createConfigDiagnostic(FUNGI_CONFIG_029, "REQUIRED_SECRET_MISSING", "error", "Secret names must be uppercase identifiers.", "secrets"),
      );
      continue;
    }
    const value = readOwnEnvironmentString(input.availableEnvironment, name);
    const present = value !== undefined && value.length > 0;
    secrets.push(secretReference(name, present, mode));
    if (!present) {
      diagnostics.push(
        createConfigDiagnostic(FUNGI_CONFIG_029, "REQUIRED_SECRET_MISSING", "error", `Required secret "${name}" is missing.`, `secrets.${name}`),
      );
    }
  }

  const config = {
    schemaVersion: ENVIRONMENT_CONFIG_SCHEMA,
    mode,
    variables,
    secrets,
    policy,
  };

  const availableEnvironmentStrings = collectAvailableEnvironmentStrings(input.availableEnvironment);
  const safeDiagnostics = diagnostics.map((d) => redactConfigDiagnostic(d, availableEnvironmentStrings));
  return {
    config,
    diagnostics: Object.freeze(safeDiagnostics),
  };
}

// ── Startup Validation, Build Flags, Test Report, AI Suggestions ─────────────

const MAX_TEXT = 2000;
const MAX_TITLE = 200;
const MAX_SUGGESTIONS = 200;
const MAX_REPLAY_WINDOW_SECONDS = 86_400;

const CHECK_ORDER = [
  "required-env",
  "required-secrets",
  "api-methods",
  "inbound-ports",
  "route-handlers",
  "webhook-guards",
  "package-registry",
];

const KNOWN_BUILD_FLAGS = new Set(["--with-tests", "--security", "--strict", "--fail-on-warning"]);

const SECRET_LIKE = /(?:-----BEGIN [A-Z ]*PRIVATE KEY-----|\bAKIA[0-9A-Z]{16}\b|\bgh[pousr]_[A-Za-z0-9]{20,}|\bsk_(?:live|test)_[A-Za-z0-9]{10,}|\b(?:password|secret|token)\s*[:=]\s*\S{6,})/i;

function diag(code, name, severity, message, path) {
  return Object.freeze(createConfigDiagnostic(code, name, severity, message, path));
}

function makeStartupCheck(id, diagnostics, strictMissing = false) {
  const errorCount = diagnostics.filter((d) => d.severity === "error").length;
  const passed =
    isSafeI32(diagnostics.length) &&
    isSafeI32(errorCount) &&
    wasm.startupValidation.startupCheckPassedK3(b(strictMissing), diagnostics.length, errorCount) === 1;
  return Object.freeze({
    id,
    passed,
    diagnostics: Object.freeze([...diagnostics]),
  });
}

function isCountValid(v) {
  return isSafeI64(v) && wasm.startupValidation.isValidCountI64K3(BigInt(v)) === 1;
}

function stringList(value) {
  const list = plainArray(value);
  if (list === undefined || !list.every((item) => isControlFreeString(item, 256))) return undefined;
  return list;
}

function portList(value) {
  const list = plainArray(value);
  if (list === undefined) return undefined;
  return list.every((p) => isSafeI32(p) && wasm.startupValidation.isValidPortK3(p) === 1) ? list : undefined;
}

function recordList(value, keys, checkFn) {
  const list = plainArray(value);
  if (list === undefined) return undefined;
  const out = [];
  for (const item of list) {
    const r = plainRecord(item);
    if (r === undefined || !exactKeys(r, keys) || !checkFn(r)) return undefined;
    out.push(Object.freeze({ ...r }));
  }
  return Object.freeze(out);
}

function envRefs(value, secret) {
  const list = plainArray(value);
  if (list === undefined) return undefined;
  const out = [];
  for (const item of list) {
    const r = plainRecord(item);
    if (
      r === undefined ||
      !exactKeys(r, ["name", "required"]) ||
      !isControlFreeString(r["name"], 256) ||
      !isEnvVarName(r["name"]) ||
      typeof r["required"] !== "boolean"
    ) {
      return undefined;
    }
    out.push(
      Object.freeze({
        kind: "env",
        name: r["name"],
        required: r["required"],
        secret,
        scope: "runtime",
      }),
    );
  }
  return Object.freeze(out);
}

function decodeStartupManifest(value) {
  try {
    const r = plainRecord(value);
    const keys = ["environment", "apiMethods", "routes", "listenPorts", "inboundPorts", "webhooks", "packages", "registry"];
    if (r === undefined || !exactKeys(r, keys)) return undefined;
    const env = plainRecord(r["environment"]);
    if (env === undefined || !exactKeys(env, ["mode", "variables", "secrets"])) return undefined;
    const mode = env["mode"];
    if (!isEnvironmentMode(mode)) return undefined;
    const variables = envRefs(env["variables"], false);
    const secrets = envRefs(env["secrets"], true);
    const apiMethods = stringList(r["apiMethods"]);
    const routes = recordList(
      r["routes"],
      ["method", "path", "handler"],
      (x) => isControlFreeString(x["method"], 16) && isControlFreeString(x["path"], 1024) && isControlFreeString(x["handler"], 256),
    );
    const listenPorts = portList(r["listenPorts"]);
    const inboundPorts = portList(r["inboundPorts"]);
    const webhooks = recordList(
      r["webhooks"],
      ["route", "hmac", "replayWindowSeconds", "idempotencyKey"],
      (x) =>
        isControlFreeString(x["route"], 1024) &&
        typeof x["hmac"] === "boolean" &&
        typeof x["replayWindowSeconds"] === "number" &&
        isControlFreeString(x["idempotencyKey"], 256),
    );
    const packages = recordList(
      r["packages"],
      ["name", "version"],
      (x) => isControlFreeString(x["name"], 214) && isControlFreeString(x["version"], 64),
    );
    const registry = recordList(
      r["registry"],
      ["name", "versions"],
      (x) => isControlFreeString(x["name"], 214) && stringList(x["versions"]) !== undefined,
    );
    if (
      variables === undefined ||
      secrets === undefined ||
      apiMethods === undefined ||
      routes === undefined ||
      listenPorts === undefined ||
      inboundPorts === undefined ||
      webhooks === undefined ||
      packages === undefined ||
      registry === undefined
    ) {
      return undefined;
    }
    return Object.freeze({
      environment: Object.freeze({ mode, variables, secrets }),
      apiMethods,
      routes,
      listenPorts,
      inboundPorts,
      webhooks,
      packages,
      registry,
    });
  } catch {
    return undefined;
  }
}

export function validateStartup(manifest, availableEnvironment, policy) {
  const m = decodeStartupManifest(manifest);
  if (m === undefined) {
    const d = diag(
      "FUNGI-CONFIG-031",
      "STARTUP_MANIFEST_INVALID",
      "error",
      "Startup manifest is malformed, has surplus or missing sections, or exceeds caps; startup refused.",
      "startup",
    );
    const checks = Object.freeze([makeStartupCheck("manifest-shape", [d])]);
    return Object.freeze({ schema: STARTUP_REPORT_SCHEMA, mode: "production", pass: false, checks, diagnostics: Object.freeze([d]) });
  }

  const env = m.environment;
  const envOnly = { mode: env.mode, variables: env.variables, secrets: [] };
  const secretsOnly = { mode: env.mode, variables: [], secrets: env.secrets };
  const safeEnv = Object.create(null);
  for (const ref of [...env.variables, ...env.secrets]) {
    const v = Object.hasOwn(availableEnvironment, ref.name) ? availableEnvironment[ref.name] : undefined;
    safeEnv[ref.name] = typeof v === "string" && v.length > 0 ? "set" : "";
  }

  const byId = new Map();
  byId.set("required-env", makeStartupCheck("required-env", validateRuntimeEnvironment(envOnly, safeEnv, policy), true));
  byId.set("required-secrets", makeStartupCheck("required-secrets", validateRuntimeEnvironment(secretsOnly, safeEnv, policy), true));

  const isHttpMethod = (method) => {
    const code = Object.prototype.hasOwnProperty.call(HTTP_METHOD_TO_CODE, method) ? HTTP_METHOD_TO_CODE[method] : -1;
    return wasm.startupValidation.isHttpMethodCodeK3(code) === 1;
  };

  const methods = [];
  const allowed = new Set(m.apiMethods);
  m.apiMethods.forEach((method, i) => {
    if (!isHttpMethod(method)) {
      methods.push(diag("FUNGI-CONFIG-032", "API_METHOD_NOT_ALLOWED", "error", `security.api_methods entry "${method}" is not an HTTP method.`, `startup.apiMethods.${i}`));
    }
  });
  const used = new Set();
  m.routes.forEach((route, i) => {
    used.add(route.method);
    if (!allowed.has(route.method)) {
      methods.push(diag("FUNGI-CONFIG-032", "API_METHOD_NOT_ALLOWED", "error", `Route ${route.method} ${route.path} uses a method outside security.api_methods.`, `startup.routes.${i}.method`));
    }
  });
  m.apiMethods.forEach((method, i) => {
    if (isHttpMethod(method) && !used.has(method)) {
      methods.push(diag("FUNGI-CONFIG-033", "API_METHOD_UNUSED", "warning", `security.api_methods allows ${method} but no route uses it.`, `startup.apiMethods.${i}`));
    }
  });
  byId.set("api-methods", makeStartupCheck("api-methods", methods));

  const inbound = new Set(m.inboundPorts);
  const ports = [];
  m.listenPorts.forEach((port, i) => {
    if (!inbound.has(port)) {
      ports.push(diag("FUNGI-CONFIG-034", "LISTEN_PORT_NOT_DECLARED", "error", `server.listen() port ${port} is not a declared inbound port.`, `startup.listenPorts.${i}`));
    }
  });
  byId.set("inbound-ports", makeStartupCheck("inbound-ports", ports));

  const handlers = [];
  const seenRoutes = new Set();
  m.routes.forEach((route, i) => {
    if (route.handler.trim().length === 0) {
      handlers.push(diag("FUNGI-CONFIG-035", "ROUTE_HANDLER_INVALID", "error", `Route ${route.method} ${route.path} has no handler.`, `startup.routes.${i}.handler`));
    }
    const key = `${route.method} ${route.path}`;
    if (seenRoutes.has(key)) {
      handlers.push(diag("FUNGI-CONFIG-035", "ROUTE_HANDLER_INVALID", "error", `Route ${key} is declared more than once.`, `startup.routes.${i}`));
    }
    seenRoutes.add(key);
  });
  byId.set("route-handlers", makeStartupCheck("route-handlers", handlers));

  const hooks = [];
  const postPaths = new Set(m.routes.filter((r) => r.method === "POST").map((r) => r.path));
  m.webhooks.forEach((hook, i) => {
    const at = `startup.webhooks.${i}`;
    const replayValid = isSafeI32(hook.replayWindowSeconds) && wasm.startupValidation.isValidReplayWindowK3(hook.replayWindowSeconds) === 1;
    const hasIdempotencyKey = hook.idempotencyKey.trim().length > 0;
    const hasPostRoute = postPaths.has(hook.route);
    if (wasm.startupValidation.webhookGuardVerdictK3(b(hook.hmac), b(replayValid), b(hasIdempotencyKey), b(hasPostRoute)) !== 1) {
      if (!hook.hmac) hooks.push(diag("FUNGI-CONFIG-036", "WEBHOOK_GUARD_MISSING", "error", `Webhook ${hook.route} does not require an HMAC signature.`, `${at}.hmac`));
      if (!replayValid) {
        hooks.push(diag("FUNGI-CONFIG-036", "WEBHOOK_GUARD_MISSING", "error", `Webhook ${hook.route} needs a replay window of 1-${MAX_REPLAY_WINDOW_SECONDS} seconds.`, `${at}.replayWindowSeconds`));
      }
      if (!hasIdempotencyKey) hooks.push(diag("FUNGI-CONFIG-036", "WEBHOOK_GUARD_MISSING", "error", `Webhook ${hook.route} does not declare an idempotency key.`, `${at}.idempotencyKey`));
      if (!hasPostRoute) hooks.push(diag("FUNGI-CONFIG-036", "WEBHOOK_GUARD_MISSING", "error", `Webhook ${hook.route} has no matching POST route.`, `${at}.route`));
    }
  });
  byId.set("webhook-guards", makeStartupCheck("webhook-guards", hooks));

  const pkgs = [];
  const registry = new Map();
  for (const entry of m.registry) registry.set(entry.name, new Set(entry.versions));
  m.packages.forEach((pkg, i) => {
    const at = `startup.packages.${i}`;
    if (!isPinnedSemver(pkg.version)) {
      pkgs.push(diag("FUNGI-CONFIG-037", "PACKAGE_VERSION_NOT_PINNED", "error", `Package ${pkg.name} must pin an exact version.`, `${at}.version`));
      return;
    }
    if (registry.get(pkg.name)?.has(pkg.version) !== true) {
      pkgs.push(diag("FUNGI-CONFIG-038", "PACKAGE_NOT_IN_REGISTRY", "error", `Package ${pkg.name}@${pkg.version} is not in the package registry.`, at));
    }
  });
  byId.set("package-registry", makeStartupCheck("package-registry", pkgs));

  const checks = Object.freeze(
    CHECK_ORDER.map(
      (id) => byId.get(id) ?? makeStartupCheck(id, [diag("FUNGI-CONFIG-031", "STARTUP_MANIFEST_INVALID", "error", "Startup check did not run.", "startup")]),
    ),
  );
  const diagnostics = Object.freeze(checks.flatMap((c) => c.diagnostics));
  return Object.freeze({
    schema: STARTUP_REPORT_SCHEMA,
    mode: env.mode,
    pass: checks.every((c) => c.passed),
    checks,
    diagnostics,
  });
}

export function resolveBuildFlags(argv) {
  const diagnostics = [];
  const list = plainArray(argv, 64);
  const seen = new Set();
  if (list === undefined) {
    diagnostics.push(diag("FUNGI-CONFIG-040", "BUILD_FLAG_UNKNOWN", "error", "Build flags must be a plain array of at most 64 strings.", "argv"));
  } else {
    list.forEach((arg, i) => {
      if (typeof arg !== "string" || !KNOWN_BUILD_FLAGS.has(arg)) {
        const scanned = scanBuildFlag(arg);
        const shown = !scanned.matched ? "(argument withheld)" : scanned.hasEquals ? `${scanned.name}=(value withheld)` : scanned.name;
        diagnostics.push(diag("FUNGI-CONFIG-040", "BUILD_FLAG_UNKNOWN", "error", `Unknown build flag ${shown}.`, `argv.${i}`));
      } else {
        seen.add(arg);
      }
    });
  }

  const ok = wasm.startup.buildFlagsVerdictK3(b(diagnostics.length === 0)) === 1;
  const hasStrict = seen.has("--strict");
  const strict = wasm.startup.buildFlagsStrict(b(ok), b(hasStrict)) === 1;
  const flags = Object.freeze({
    withTests: wasm.startupValidation.buildFlagEffective(b(ok), b(hasStrict), b(seen.has("--with-tests"))) === 1,
    security: wasm.startupValidation.buildFlagEffective(b(ok), b(hasStrict), b(seen.has("--security"))) === 1,
    strict,
    failOnWarning: wasm.startupValidation.buildFlagEffective(b(ok), b(hasStrict), b(seen.has("--fail-on-warning"))) === 1,
    failOnTestFailure: true,
  });
  return Object.freeze({ ok, flags, diagnostics: Object.freeze(diagnostics) });
}

export function validateAppTestReport(value) {
  const bad = (why) =>
    Object.freeze({
      ok: false,
      diagnostics: Object.freeze([diag("FUNGI-CONFIG-041", "TEST_REPORT_INVALID", "error", `app.test-report.json refused: ${why}.`, "testReport")]),
    });
  try {
    const r = plainRecord(value);
    const shapeOk = r !== undefined && exactKeys(r, ["schema", "passed", "failed", "skipped", "durationMs", "suites"]);
    if (!shapeOk) return bad("shape");
    const schemaOk = r["schema"] === APP_TEST_REPORT_SCHEMA;
    if (!schemaOk) return bad("schema");
    if (!isCountValid(r["passed"]) || !isCountValid(r["failed"]) || !isCountValid(r["skipped"]) || !isCountValid(r["durationMs"])) {
      return bad("counts");
    }
    const suites = recordList(
      r["suites"],
      ["name", "passed", "failed", "skipped"],
      (s) => isControlFreeString(s["name"], 256) && isCountValid(s["passed"]) && isCountValid(s["failed"]) && isCountValid(s["skipped"]),
    );
    if (suites === undefined) return bad("suites");
    const sumPassed = suites.reduce((n, s) => n + BigInt(s.passed), 0n);
    const sumFailed = suites.reduce((n, s) => n + BigInt(s.failed), 0n);
    const sumSkipped = suites.reduce((n, s) => n + BigInt(s.skipped), 0n);
    const totalsOk =
      wasm.startupValidation.testReportTotalsMatchK3(
        sumPassed,
        BigInt(r["passed"]),
        sumFailed,
        BigInt(r["failed"]),
        sumSkipped,
        BigInt(r["skipped"]),
      ) === 1;
    if (!totalsOk) return bad("totals do not match suites");
    if (wasm.startup.appReportVerdictK3(b(shapeOk), b(schemaOk), b(totalsOk)) !== 1) return bad("verdict");
    const report = Object.freeze({
      schema: APP_TEST_REPORT_SCHEMA,
      passed: r["passed"],
      failed: r["failed"],
      skipped: r["skipped"],
      durationMs: r["durationMs"],
      suites,
    });
    return Object.freeze({ ok: true, report, diagnostics: Object.freeze([]) });
  } catch {
    return bad("exceptional input");
  }
}

export function evaluateBuildGate(input) {
  const reasons = [];
  const warningCountValid = isCountValid(input.warningCount);
  const hasWarnings = warningCountValid && input.warningCount > 0;
  if (!warningCountValid) {
    reasons.push("warning count is invalid");
  } else if (input.flags.failOnWarning && hasWarnings) {
    reasons.push(`fail_on_warning: ${input.warningCount} warning(s)`);
  }

  let testReportOk = false;
  let hasFailedTests = false;
  if (input.flags.withTests) {
    const t = validateAppTestReport(input.testReport);
    testReportOk = t.ok && t.report !== undefined;
    if (!testReportOk) {
      reasons.push("tests were requested but app.test-report.json is missing or invalid");
    } else if (input.flags.failOnTestFailure && t.report.failed > 0) {
      hasFailedTests = true;
      reasons.push(`fail_on_test_failure: ${t.report.failed} failed test(s)`);
    }
  }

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
    pass: verdict === 1 && reasons.length === 0,
    reasons: Object.freeze(reasons),
  });
}

export function validateAppAiSuggestions(value) {
  const bad = (why) =>
    Object.freeze({
      ok: false,
      diagnostics: Object.freeze([diag("FUNGI-CONFIG-042", "AI_SUGGESTIONS_INVALID", "error", `app.ai-suggestions.json refused: ${why}.`, "aiSuggestions")]),
    });
  try {
    const r = plainRecord(value);
    const shapeOk = r !== undefined && exactKeys(r, ["schema", "suggestions"]);
    const schemaOk = shapeOk && r["schema"] === APP_AI_SUGGESTIONS_SCHEMA;
    if (!shapeOk || !schemaOk) return bad("shape or schema");
    const list = plainArray(r["suggestions"], MAX_SUGGESTIONS);
    if (list === undefined) return bad(`suggestions must be a plain array of at most ${MAX_SUGGESTIONS}`);
    const out = [];
    const ids = new Set();
    for (const item of list) {
      const s = plainRecord(item);
      if (s === undefined) return bad("suggestion is not a plain record");
      const keys = Object.keys(s);
      const allowedKeys = ["id", "severity", "title", "detail", "path"];
      if (!keys.every((k) => allowedKeys.includes(k)) || !["id", "severity", "title", "detail"].every((k) => Object.hasOwn(s, k))) {
        return bad("suggestion fields");
      }
      if (!isControlFreeString(s["id"], 64) || !isSuggestionId(s["id"]) || ids.has(s["id"])) return bad("suggestion id");
      const sevCode =
        typeof s["severity"] === "string" && Object.prototype.hasOwnProperty.call(SUGGESTION_SEVERITY_TO_CODE, s["severity"])
          ? SUGGESTION_SEVERITY_TO_CODE[s["severity"]]
          : -1;
      if (wasm.startupValidation.isSuggestionSeverityCodeK3(sevCode) !== 1) return bad("severity");
      if (!isControlFreeString(s["title"], MAX_TITLE) || s["title"].trim() === "") return bad("title");
      if (!isDetailString(s["detail"], MAX_TEXT)) return bad("detail");
      if (Object.hasOwn(s, "path") && !isRelativePath(s["path"])) return bad("path must be relative");
      if (SECRET_LIKE.test(`${s["title"]}\n${s["detail"]}`)) return bad("secret-like content");
      ids.add(s["id"]);
      out.push(
        Object.freeze({
          id: s["id"],
          severity: s["severity"],
          title: s["title"],
          detail: s["detail"],
          ...(Object.hasOwn(s, "path") ? { path: s["path"] } : {}),
        }),
      );
    }
    if (wasm.startup.appReportVerdictK3(b(shapeOk), b(schemaOk), 1) !== 1) return bad("verdict");
    return Object.freeze({
      ok: true,
      suggestions: Object.freeze({ schema: APP_AI_SUGGESTIONS_SCHEMA, suggestions: Object.freeze(out) }),
      diagnostics: Object.freeze([]),
    });
  } catch {
    return bad("exceptional input");
  }
}

function mdEscape(text) {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/([\\`*_\[\]#|])/g, "\\$1");
}

export function renderAppAiSuggestionsMarkdown(value) {
  const v = validateAppAiSuggestions(value);
  if (!v.ok || v.suggestions === undefined) return Object.freeze({ ok: false, markdown: "" });
  const lines = ["# AI suggestions", "", `Schema: ${APP_AI_SUGGESTIONS_SCHEMA}`, ""];
  if (v.suggestions.suggestions.length === 0) lines.push("No suggestions.");
  for (const s of v.suggestions.suggestions) {
    lines.push(`## ${mdEscape(s.title)}`, "", `- id: ${s.id}`, `- severity: ${s.severity}`);
    if (s.path !== undefined) lines.push(`- path: ${mdEscape(s.path)}`);
    lines.push("", ...mdEscape(s.detail).split("\n").map((l) => (l.length ? `> ${l}` : ">")), "");
  }
  return Object.freeze({ ok: true, markdown: `${lines.join("\n").trimEnd()}\n` });
}
