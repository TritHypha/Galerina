import assert from "node:assert/strict";
import test from "node:test";
import { buildAll } from "../wasm/build-wasm.mjs";
import * as fungi from "../host/index.mjs";
import { callByteValidator } from "../host/_k3.mjs";
import * as oracle from "../../../../../packages-ts/galerina-core-config/dist/index.js";

test("WASM build-manifest byte identity holds for all 8 zero-import modules", async () => {
  const manifest = await buildAll({ write: false });
  assert.equal(manifest.schema, "galerina.core-config.wasm-manifest.v1");
  assert.deepEqual(Object.keys(manifest.modules).sort(), [
    "config_hold_pin",
    "config_runtime_policy",
    "config_token_validators",
    "environment_policy",
    "governance_policy",
    "posture_policy",
    "startup_policy",
    "startup_validation_policy",
  ]);
  assert.equal(Object.keys(manifest.artifacts).length, 24);
});

test("Public export surface matches @galerina/core-config 100% (65 exports + wasm)", () => {
  const tsKeys = Object.keys(oracle).sort();
  const fgKeys = Object.keys(fungi).filter((k) => k !== "wasm").sort();
  assert.deepEqual(fgKeys, tsKeys);
  assert.equal(tsKeys.length, 65);
});

test("K3 verdicts fail closed on +1 ALLOW, -1 DENY, and 0 UNKNOWN across all 8 modules", () => {
  const { governance, posture, holdPin, startup, environment, tokenValidators, runtimePolicy, startupValidation } = fungi.wasm;

  assert.equal(governance.governanceVerdictK3(0, 0), 1);
  assert.equal(governance.governanceVerdictK3(0, 9), -1);
  assert.equal(governance.governanceVerdictK3(2, 0), 0);

  assert.equal(posture.postureVerdictK3(0, 2), 1);
  assert.equal(posture.postureVerdictK3(0, 9), -1);
  assert.equal(posture.postureVerdictK3(2, 0), 0);

  assert.equal(holdPin.holdRequestVerdictK3(0, 1, 1), 1);
  assert.equal(holdPin.holdRequestVerdictK3(1, 1, 1), -1);
  assert.equal(holdPin.holdRequestVerdictK3(2, 1, 1), 0);

  assert.equal(startup.buildGateVerdictK3(1, 1, 0, 1, 1, 1, 0), 1);
  assert.equal(startup.buildGateVerdictK3(1, 1, 1, 0, 0, 1, 0), -1);
  assert.equal(startup.buildGateVerdictK3(2, 1, 0, 0, 0, 1, 0), 0);

  assert.equal(environment.environmentModeVerdictK3(3), 1);
  assert.equal(environment.environmentModeVerdictK3(-1), 0);
  assert.equal(environment.environmentModeVerdictK3(99), 0);

  assert.equal(environment.secretSourceKindVerdictK3(0), 1);
  assert.equal(environment.secretSourceKindVerdictK3(4), -1);
  assert.equal(environment.secretSourceKindVerdictK3(99), 0);

  assert.equal(environment.secretCategoryVerdictK3(0), 1);
  assert.equal(environment.secretCategoryVerdictK3(-1), 0);
  assert.equal(environment.secretCategoryVerdictK3(99), 0);

  // config_runtime_policy
  assert.equal(runtimePolicy.isEnvVarScopeCodeK3(0), 1);
  assert.equal(runtimePolicy.isEnvVarScopeCodeK3(3), 1);
  assert.equal(runtimePolicy.isEnvVarScopeCodeK3(-1), -1);
  assert.equal(runtimePolicy.isEnvVarScopeCodeK3(-2), 0);
  assert.equal(runtimePolicy.resolveEnvModeOutcome(1, 3), 1);
  assert.equal(runtimePolicy.resolveEnvModeOutcome(1, -1), -1);
  assert.equal(runtimePolicy.resolveEnvModeOutcome(0, -1), 0);
  assert.equal(runtimePolicy.missingEnvVarSeverityCode(1, 0), 2);
  assert.equal(runtimePolicy.missingEnvVarSeverityCode(1, 1), 1);
  assert.equal(runtimePolicy.missingEnvVarSeverityCode(0, 0), 1);
  assert.equal(runtimePolicy.missingEnvVarSeverityCode(9, 0), 0);
  assert.equal(runtimePolicy.productionStrictProjectVerdictK3(1, 1, 0), -1);
  assert.equal(runtimePolicy.productionStrictProjectVerdictK3(1, 1, 1), 1);
  assert.equal(runtimePolicy.productionStrictProjectVerdictK3(9, 1, 1), 0);
  assert.equal(runtimePolicy.productionSecretPresetVerdictK3(1, 0, 1), -1);
  assert.equal(runtimePolicy.productionSecretPresetVerdictK3(1, 0, 0), 1);
  assert.equal(runtimePolicy.productionSecretPresetVerdictK3(9, 0, 0), 0);
  assert.equal(runtimePolicy.productionPackageOverrideCode(1, 1, 0, 1), 1);
  assert.equal(runtimePolicy.productionPackageOverrideCode(1, 1, 1, 0), 2);
  assert.equal(runtimePolicy.productionPackageOverrideCode(1, 1, 1, 1), 0);
  assert.equal(runtimePolicy.productionPackageOverrideCode(9, 1, 1, 1), -1);
  assert.equal(runtimePolicy.handoffRequiresEnvValidationVerdictK3(1, 1, 0), -1);
  assert.equal(runtimePolicy.handoffRequiresEnvValidationVerdictK3(1, 1, 1), 1);
  assert.equal(runtimePolicy.handoffRequiresStartupVerdictK3(1, 1, 0), -1);
  assert.equal(runtimePolicy.handoffRequiresStartupVerdictK3(1, 1, 1), 1);
  assert.equal(runtimePolicy.handoffCanRunVerdictK3(1, 0, 0, 0), 1);
  assert.equal(runtimePolicy.handoffCanRunVerdictK3(1, 0, 1, 0), -1);
  assert.equal(runtimePolicy.handoffCanRunVerdictK3(1, 1, 0, 0), -1);
  assert.equal(runtimePolicy.handoffCanRunVerdictK3(1, 0, -1, 0), 0);
  assert.equal(runtimePolicy.manifestBoundaryObjectVerdictK3(1), 1);
  assert.equal(runtimePolicy.manifestBoundaryObjectVerdictK3(0), -1);
  assert.equal(runtimePolicy.manifestBoundaryObjectVerdictK3(9), 0);
  assert.equal(runtimePolicy.envV2SchemaVerdictK3(0, 0), 1);
  assert.equal(runtimePolicy.envV2SchemaVerdictK3(1, 1), 1);
  assert.equal(runtimePolicy.envV2SchemaVerdictK3(1, 0), -1);
  assert.equal(runtimePolicy.envV2SchemaVerdictK3(9, 0), 0);

  // startup_validation_policy
  assert.equal(startupValidation.isValidPortK3(1), 1);
  assert.equal(startupValidation.isValidPortK3(65535), 1);
  assert.equal(startupValidation.isValidPortK3(0), -1);
  assert.equal(startupValidation.isValidPortK3(65536), -1);
  assert.equal(startupValidation.isValidReplayWindowK3(1), 1);
  assert.equal(startupValidation.isValidReplayWindowK3(86400), 1);
  assert.equal(startupValidation.isValidReplayWindowK3(0), -1);
  assert.equal(startupValidation.isValidReplayWindowK3(86401), -1);
  assert.equal(startupValidation.isValidCountI64K3(0n), 1);
  assert.equal(startupValidation.isValidCountI64K3(-1n), -1);
  assert.equal(startupValidation.testReportTotalsMatchK3(5n, 5n, 0n, 0n, 1n, 1n), 1);
  assert.equal(startupValidation.testReportTotalsMatchK3(5n, 4n, 0n, 0n, 1n, 1n), -1);
  assert.equal(startupValidation.testReportTotalsMatchK3(-1n, 0n, 0n, 0n, 0n, 0n), 0);
  assert.equal(startupValidation.isHttpMethodCodeK3(0), 1);
  assert.equal(startupValidation.isHttpMethodCodeK3(6), 1);
  assert.equal(startupValidation.isHttpMethodCodeK3(-1), -1);
  assert.equal(startupValidation.isHttpMethodCodeK3(-2), 0);
  assert.equal(startupValidation.isSuggestionSeverityCodeK3(0), 1);
  assert.equal(startupValidation.isSuggestionSeverityCodeK3(2), 1);
  assert.equal(startupValidation.isSuggestionSeverityCodeK3(-1), -1);
  assert.equal(startupValidation.isSuggestionSeverityCodeK3(-2), 0);
  assert.equal(startupValidation.startupCheckPassedK3(1, 0, 0), 1);
  assert.equal(startupValidation.startupCheckPassedK3(1, 1, 0), -1);
  assert.equal(startupValidation.startupCheckPassedK3(0, 1, 0), 1);
  assert.equal(startupValidation.startupCheckPassedK3(0, 1, 1), -1);
  assert.equal(startupValidation.startupCheckPassedK3(9, 0, 0), 0);
  assert.equal(startupValidation.webhookGuardVerdictK3(1, 1, 1, 1), 1);
  assert.equal(startupValidation.webhookGuardVerdictK3(0, 1, 1, 1), -1);
  assert.equal(startupValidation.webhookGuardVerdictK3(9, 1, 1, 1), 0);
  assert.equal(startupValidation.buildFlagEffective(1, 0, 0), 0);
  assert.equal(startupValidation.buildFlagEffective(1, 0, 1), 1);
  assert.equal(startupValidation.buildFlagEffective(0, 0, 0), 1);
  assert.equal(startupValidation.buildFlagEffective(9, 0, 0), -1);
  assert.equal(startupValidation.boundedArrayLenK3(10, 64), 1);
  assert.equal(startupValidation.boundedArrayLenK3(65, 64), -1);
  assert.equal(startupValidation.boundedArrayLenK3(-1, 64), 0);

  // config_token_validators + scratch memory scrubbing
  assert.equal(callByteValidator(tokenValidators, "isEnvVarNameK3", "API_KEY_1"), 1);
  assert.equal(callByteValidator(tokenValidators, "isEnvVarNameK3", "bad_var"), -1);
  assert.equal(callByteValidator(tokenValidators, "isPinnedSemverK3", "1.2.3-rc.1+build.9"), 1);
  assert.equal(callByteValidator(tokenValidators, "isPinnedSemverK3", "^1.2.3"), -1);
  assert.equal(callByteValidator(tokenValidators, "isRelativePathK3", "src/app.fungi"), 1);
  assert.equal(callByteValidator(tokenValidators, "isRelativePathK3", "../etc/passwd"), -1);
  assert.equal(callByteValidator(tokenValidators, "isLoPackageGraphAliasK3", "Galerina.lock"), 1);
  assert.equal(callByteValidator(tokenValidators, "isLoPackageGraphAliasK3", "lodash"), -1);
  assert.equal(callByteValidator(tokenValidators, "isSuggestionIdK3", "fix-01"), 1);
  assert.equal(callByteValidator(tokenValidators, "isSuggestionIdK3", "Fix_01"), -1);

  const memHead = new Uint8Array(tokenValidators.memory.buffer, 0, 64);
  assert.ok(memHead.every((byte) => byte === 0), "WASM scratch memory must be zero-scrubbed after every validator call");
});

test("Differential parity: governance, posture, import profile, egress TLS, HOLD-pin, environment modes & secrets", () => {
  for (const v of [undefined, null, "full", "auto", "lean", "bogus", 42]) {
    assert.equal(fungi.isGovernanceMode(v), oracle.isGovernanceMode(v));
    assert.deepEqual(fungi.resolveProjectGovernance(v), oracle.resolveProjectGovernance(v));
  }

  for (const v of [undefined, "off", "auto", "on", "invalid", 7]) {
    assert.equal(fungi.isSecurityPosture(v), oracle.isSecurityPosture(v));
    for (const env of ["development", "test", "staging", "production", "unknown"]) {
      const f = fungi.resolvePosture(v, env);
      const o = oracle.resolvePosture(v, env);
      assert.deepEqual(f, o);
      assert.deepEqual(fungi.deriveImportProfile(f), oracle.deriveImportProfile(o));
    }
  }

  const tlsCases = [
    {},
    { allowPlaintextEnv: "1" },
    { allowPlaintextEnv: "true", nodeEnv: "production", allowLocalhostEnv: "1" },
    { nodeEnv: "development", allowedHostsEnv: "api.example.com,  CDN.Example.COM " },
    { profile: "production", allowLocalhostEnv: "true" },
  ];
  for (const c of tlsCases) {
    assert.deepEqual(fungi.resolveEgressTls(c), oracle.resolveEgressTls(c));
  }

  for (const input of [
    { topic: "internal-dir-split" },
    { topic: "secret-source-file-store" },
    { topic: "underscore-categories" },
    { topic: "internal-dir-split", lease: "x" },
    { topic: "unknown" },
    null,
  ]) {
    assert.deepEqual(fungi.prepareCoreConfigHoldRequest(input), oracle.prepareCoreConfigHoldRequest(input));
  }
  assert.deepEqual(fungi.splitInternalConfigDirs({}), oracle.splitInternalConfigDirs({}));
  assert.deepEqual(fungi.admitFileSecretStoreRuntimeInjected({}), oracle.admitFileSecretStoreRuntimeInjected({}));
  assert.deepEqual(fungi.admitUnderscoreSecretCategories({}), oracle.admitUnderscoreSecretCategories({}));

  for (const m of ["development", "test", "staging", "production", "bogus"]) {
    assert.equal(fungi.isEnvironmentMode(m), oracle.isEnvironmentMode(m));
    assert.deepEqual(fungi.resolveEnvironmentMode(m), oracle.resolveEnvironmentMode(m));
  }
  assert.deepEqual(fungi.resolveEnvironmentMode(undefined, "staging"), oracle.resolveEnvironmentMode(undefined, "staging"));
  for (const m of fungi.GALERINA_ENVIRONMENT_MODES) {
    assert.deepEqual(fungi.defaultEnvironmentPolicy(m), oracle.defaultEnvironmentPolicy(m));
  }
  for (const s of ["env", "vault", "kms", "runtime", "file", "secretStore", "runtimeInjected", "other"]) {
    assert.equal(fungi.isSecretConfigSourceKind(s), oracle.isSecretConfigSourceKind(s));
  }
  for (const c of ["api-key", "signing-key", "password", "token", "certificate", "database-credential", "webhook-secret", "oauth-secret", "generic", "api_key"]) {
    assert.equal(fungi.isSecretCategory(c), oracle.isSecretCategory(c));
  }
});

test("Differential parity: project/environment config, handoff, manifest boundary, vault, loadEnvironmentConfig", async () => {
  const projectInputs = [
    null,
    {},
    {
      name: "demo",
      version: "1.0.0",
      root: ".",
      entryFiles: ["src/main.fungi", 123],
      packages: ["packages-ts/galerina-devtools-ui", { path: "packages-ts/galerina-core-config", role: "core" }, 99],
      strict: false,
      governance: "invalid-gov",
      targets: ["wasm"],
      defaultPackage: "core",
      production: {
        packageOverrides: [{ path: "packages-ts/galerina-devtools-ui", reason: "audit", expires: "2027-01-01" }, "bad"],
      },
      docs: { readme: "README.md", bad: 42 },
      tools: "not-a-map",
    },
  ];
  const normalizeMojibake = (res) => ({
    ...res,
    diagnostics: res.diagnostics.map((d) => ({ ...d, message: d.message.replace(/\u00e2[\u0080\u20ac][\u0094\u201d]/g, "\u2014") })),
  });
  for (const p of projectInputs) {
    assert.deepEqual(fungi.parseProjectConfig(p), normalizeMojibake(oracle.parseProjectConfig(p)));
  }

  const envInputs = [
    "production",
    "bad-mode",
    undefined,
    {
      mode: "production",
      variables: ["APP_PORT", "bad_var", { name: "LOG_LEVEL", scope: "invalid-scope", required: false }, 42],
      secrets: [{ name: "API_SECRET", defaultValue: "hardcoded", required: true }],
    },
  ];
  for (const e of envInputs) {
    assert.deepEqual(fungi.parseEnvironmentConfig(e), oracle.parseEnvironmentConfig(e));
  }

  const loadCases = [
    {
      project: {
        name: "prod-app",
        version: "2.0.0",
        strict: false,
        packages: ["packages-ts/galerina-tools-benchmark", "packages-ts/galerina-devtools-x"],
        production: { packageOverrides: [{ path: "packages-ts/galerina-devtools-x", reason: "temp" }] },
      },
      environment: {
        mode: "production",
        variables: ["APP_PORT"],
        secrets: [{ name: "DB_PASS", defaultValue: "oops" }],
      },
      productionPolicy: { allowProductionPackageOverrides: false, requireStartupValidation: true },
      generatedAt: "2026-12-25T16:00:00.000Z",
    },
    {
      project: { name: "ok-app", version: "1.0.0", strict: true },
      environment: { mode: "production", variables: ["APP_PORT"], secrets: ["DB_PASS"] },
      availableEnvironment: { APP_PORT: "8080", DB_PASS: "s3cr3t" },
      generatedAt: "2026-12-25T16:00:00.000Z",
    },
  ];
  for (const lc of loadCases) {
    assert.deepEqual(fungi.loadConfigFromObjects(lc), oracle.loadConfigFromObjects(lc));
  }

  // Host package manifest boundary
  const manifests = [
    null,
    { name: "ok", dependencies: { lodash: "4.17.21" } },
    {
      Galerina: {},
      dependencies: { "Galerina.lock": "1.0.0", "package-galerina": "1.0.0", safe: "1.0.0" },
      devDependencies: "not-an-object",
    },
  ];
  for (const m of manifests) {
    assert.deepEqual(fungi.validateHostPackageManifestBoundary(m), oracle.validateHostPackageManifestBoundary(m));
  }

  // Vault helpers & diagnostics
  const vault = { "app.name": { key: "app.name", value: "galerina", type: "string" } };
  assert.equal(fungi.getVaultEntry(vault, "app.name"), oracle.getVaultEntry(vault, "app.name"));
  assert.equal(fungi.getVaultEntry(vault, "missing"), oracle.getVaultEntry(vault, "missing"));
  assert.deepEqual(fungi.vaultDiagnosticSecretInVault("db.password"), oracle.vaultDiagnosticSecretInVault("db.password"));
  assert.deepEqual(fungi.vaultDiagnosticKeyInvalid("badKey"), oracle.vaultDiagnosticKeyInvalid("badKey"));
  assert.deepEqual(fungi.vaultDiagnosticTypeMismatch("app.port", "number", "string"), oracle.vaultDiagnosticTypeMismatch("app.port", "number", "string"));
  assert.deepEqual(fungi.vaultDiagnosticKeyMissing("app.name"), oracle.vaultDiagnosticKeyMissing("app.name"));
  assert.deepEqual(fungi.vaultDiagnosticMutationDenied("app.name"), oracle.vaultDiagnosticMutationDenied("app.name"));

  // loadEnvironmentConfig & secret redaction
  const v2Cases = [
    {
      mode: "production",
      schemaVersion: "legacy.v1",
      variableNames: ["PUBLIC_URL", "bad_var", "MISSING_VAR"],
      secretNames: ["API_TOKEN", "bad_secret", "MISSING_SECRET"],
      availableEnvironment: { PUBLIC_URL: "https://example.com", API_TOKEN: "TOPSECRET_VALUE_999" },
    },
    {
      mode: "TOPSECRET_VALUE_999",
      schemaVersion: fungi.ENVIRONMENT_CONFIG_SCHEMA,
      variableNames: ["PUBLIC_URL"],
      secretNames: ["API_TOKEN"],
      availableEnvironment: { PUBLIC_URL: "https://example.com", API_TOKEN: "TOPSECRET_VALUE_999" },
    },
  ];
  for (const c of v2Cases) {
    const fRes = await fungi.loadEnvironmentConfig(c);
    const oRes = await oracle.loadEnvironmentConfig(c);
    assert.deepEqual(fRes, oRes);
    assert.equal(JSON.stringify(fRes).includes("TOPSECRET_VALUE_999"), false);
  }
});

test("Differential parity: validateStartup, resolveBuildFlags, evaluateBuildGate, test report & AI suggestions", () => {
  const validManifest = {
    environment: {
      mode: "production",
      variables: [{ name: "APP_HOST", required: true }],
      secrets: [{ name: "HMAC_SECRET", required: true }],
    },
    apiMethods: ["GET", "POST"],
    routes: [
      { method: "GET", path: "/health", handler: "healthCheck" },
      { method: "POST", path: "/hooks/stripe", handler: "handleStripe" },
    ],
    listenPorts: [8080],
    inboundPorts: [8080, 8443],
    webhooks: [{ route: "/hooks/stripe", hmac: true, replayWindowSeconds: 300, idempotencyKey: "X-Idempotency-Key" }],
    packages: [{ name: "@galerina/core", version: "1.2.3-rc.1+build.4" }],
    registry: [{ name: "@galerina/core", versions: ["1.2.3-rc.1+build.4"] }],
  };
  const brokenManifest = {
    environment: {
      mode: "production",
      variables: [{ name: "APP_HOST", required: true }],
      secrets: [{ name: "HMAC_SECRET", required: true }],
    },
    apiMethods: ["GET", "BOGUS", "DELETE"],
    routes: [
      { method: "GET", path: "/health", handler: "   " },
      { method: "GET", path: "/health", handler: "dup" },
      { method: "PUT", path: "/x", handler: "x" },
    ],
    listenPorts: [9000],
    inboundPorts: [8080],
    webhooks: [{ route: "/hooks/missing", hmac: false, replayWindowSeconds: 999999, idempotencyKey: " " }],
    packages: [
      { name: "pkg-a", version: "^1.0.0" },
      { name: "pkg-b", version: "1.0.0" },
    ],
    registry: [{ name: "pkg-b", versions: ["2.0.0"] }],
  };

  for (const m of [null, {}, validManifest, brokenManifest]) {
    assert.deepEqual(
      fungi.validateStartup(m, { APP_HOST: "localhost", HMAC_SECRET: "super-secret-value" }),
      oracle.validateStartup(m, { APP_HOST: "localhost", HMAC_SECRET: "super-secret-value" }),
    );
    assert.deepEqual(fungi.validateStartup(m, {}), oracle.validateStartup(m, {}));
  }

  // Build flags & build gate
  for (const argv of [
    [],
    ["--with-tests"],
    ["--security", "--fail-on-warning"],
    ["--strict"],
    ["--bogus"],
    ["--token=supersecretvalue"],
    ["/secret/path/file.fungi"],
    "not-an-array",
  ]) {
    const f = fungi.resolveBuildFlags(argv);
    const o = oracle.resolveBuildFlags(argv);
    assert.deepEqual(f, o);
    assert.deepEqual(
      fungi.evaluateBuildGate({ flags: f.flags, warningCount: 1 }),
      oracle.evaluateBuildGate({ flags: o.flags, warningCount: 1 }),
    );
  }

  const goodReport = { schema: fungi.APP_TEST_REPORT_SCHEMA, passed: 5, failed: 0, skipped: 0, durationMs: 12, suites: [{ name: "s", passed: 5, failed: 0, skipped: 0 }] };
  const badReport = { schema: fungi.APP_TEST_REPORT_SCHEMA, passed: 4, failed: 1, skipped: 0, durationMs: 12, suites: [{ name: "s", passed: 4, failed: 1, skipped: 0 }] };
  const mismatchReport = { schema: fungi.APP_TEST_REPORT_SCHEMA, passed: 9, failed: 0, skipped: 0, durationMs: 12, suites: [{ name: "s", passed: 5, failed: 0, skipped: 0 }] };
  for (const rep of [null, goodReport, badReport, mismatchReport]) {
    assert.deepEqual(fungi.validateAppTestReport(rep), oracle.validateAppTestReport(rep));
  }

  const strictFlags = fungi.resolveBuildFlags(["--strict"]).flags;
  for (const rep of [undefined, goodReport, badReport]) {
    assert.deepEqual(
      fungi.evaluateBuildGate({ flags: strictFlags, warningCount: 0, testReport: rep }),
      oracle.evaluateBuildGate({ flags: strictFlags, warningCount: 0, testReport: rep }),
    );
  }

  // AI suggestions & markdown rendering
  const aiCases = [
    null,
    { schema: fungi.APP_AI_SUGGESTIONS_SCHEMA, suggestions: [] },
    {
      schema: fungi.APP_AI_SUGGESTIONS_SCHEMA,
      suggestions: [
        { id: "fix-1", severity: "warning", title: "Tighten <bounds> & [check]", detail: "Line 1\n\tLine 2", path: "src/main.fungi" },
      ],
    },
    {
      schema: fungi.APP_AI_SUGGESTIONS_SCHEMA,
      suggestions: [
        { id: "fix-1", severity: "error", title: "Bad path", detail: "Detail", path: "../escape.fungi" },
      ],
    },
    {
      schema: fungi.APP_AI_SUGGESTIONS_SCHEMA,
      suggestions: [
        { id: "fix-1", severity: "info", title: "Leak", detail: "password: supersecretvalue" },
      ],
    },
  ];
  for (const c of aiCases) {
    assert.deepEqual(fungi.validateAppAiSuggestions(c), oracle.validateAppAiSuggestions(c));
    assert.deepEqual(fungi.renderAppAiSuggestionsMarkdown(c), oracle.renderAppAiSuggestionsMarkdown(c));
  }
});
