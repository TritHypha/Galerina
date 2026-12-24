import test from "node:test";
import assert from "node:assert/strict";
import { buildAll } from "../wasm/build-wasm.mjs";
import * as fungi from "../host/index.mjs";
import * as oracle from "../../../../../packages-ts/galerina-core-config/dist/index.js";

test("WASM build-manifest byte identity holds", async () => {
  const manifest = await buildAll({ write: false });
  assert.deepEqual(Object.keys(manifest.modules), [
    "governance_policy",
    "posture_policy",
    "config_hold_pin",
    "startup_policy",
    "environment_policy",
  ]);
});

test("K3 verdicts fail closed on +1 ALLOW, -1 DENY, and 0 UNKNOWN", () => {
  const { governance, posture, holdPin, startup, environment } = fungi.wasm;

  // governance_policy
  assert.equal(governance.governanceVerdictK3(1, -1), 1);
  assert.equal(governance.governanceVerdictK3(0, 0), 1);
  assert.equal(governance.governanceVerdictK3(0, 2), 1);
  assert.equal(governance.governanceVerdictK3(0, 9), -1);
  assert.equal(governance.governanceVerdictK3(2, 0), 0);

  // posture_policy
  assert.equal(posture.postureVerdictK3(1, -1), 1);
  assert.equal(posture.postureVerdictK3(0, 1), 1);
  assert.equal(posture.postureVerdictK3(0, 9), -1);
  assert.equal(posture.postureVerdictK3(2, 0), 0);
  assert.equal(posture.egressTlsVerdictK3(0), 1);
  assert.equal(posture.egressTlsVerdictK3(1), -1);
  assert.equal(posture.egressTlsVerdictK3(2), 0);

  // config_hold_pin
  assert.equal(holdPin.holdRequestVerdictK3(0, 1, 1), 1);
  assert.equal(holdPin.holdRequestVerdictK3(1, 1, 1), -1);
  assert.equal(holdPin.holdRequestVerdictK3(0, 0, 1), -1);
  assert.equal(holdPin.holdRequestVerdictK3(2, 1, 1), 0);
  for (let a = 1; a <= 3; a++) assert.equal(holdPin.forbiddenActionVerdictK3(a), -1);
  assert.equal(holdPin.forbiddenActionVerdictK3(0), 0);
  assert.equal(holdPin.forbiddenActionVerdictK3(4), 0);

  // startup_policy
  assert.equal(startup.buildFlagsVerdictK3(1), 1);
  assert.equal(startup.buildFlagsVerdictK3(0), -1);
  assert.equal(startup.buildFlagsVerdictK3(2), 0);
  assert.equal(startup.buildGateVerdictK3(1, 1, 0, 1, 1, 1, 0), 1);
  assert.equal(startup.buildGateVerdictK3(1, 1, 1, 0, 1, 1, 0), -1);
  assert.equal(startup.buildGateVerdictK3(1, 0, 0, 1, 0, 1, 0), -1);
  assert.equal(startup.buildGateVerdictK3(1, 0, 0, 1, 1, 1, 1), -1);
  assert.equal(startup.buildGateVerdictK3(2, 0, 0, 0, 0, 0, 0), 0);

  // environment_policy
  for (let m = 0; m <= 3; m++) assert.equal(environment.environmentModeVerdictK3(m), 1);
  assert.equal(environment.environmentModeVerdictK3(-1), 0);
  assert.equal(environment.environmentModeVerdictK3(4), 0);
  for (let k = 0; k <= 3; k++) assert.equal(environment.secretSourceKindVerdictK3(k), 1);
  for (let k = 4; k <= 6; k++) assert.equal(environment.secretSourceKindVerdictK3(k), -1);
  assert.equal(environment.secretSourceKindVerdictK3(7), 0);
  for (let c = 0; c <= 8; c++) assert.equal(environment.secretCategoryVerdictK3(c), 1);
  assert.equal(environment.secretCategoryVerdictK3(-1), 0);
  assert.equal(environment.secretCategoryVerdictK3(9), 0);
  assert.equal(environment.vaultDiagnosticVerdictK3(0), 1);
  for (let v = 1; v <= 5; v++) assert.equal(environment.vaultDiagnosticVerdictK3(v), -1);
  assert.equal(environment.vaultDiagnosticVerdictK3(6), 0);
  assert.equal(environment.vaultLookupVerdictK3(0, 1, 1, 1), 1);
  assert.equal(environment.vaultLookupVerdictK3(1, 1, 1, 1), -1);
  assert.equal(environment.vaultLookupVerdictK3(2, 1, 1, 1), 0);
});

test("Differential parity against @galerina/core-config oracle", () => {
  // Governance
  for (const val of [undefined, null, "full", "auto", "lean", "bogus", 42]) {
    assert.equal(fungi.isGovernanceMode(val), oracle.isGovernanceMode(val));
    assert.deepEqual(fungi.resolveProjectGovernance(val), oracle.resolveProjectGovernance(val));
  }

  // Posture + import profile
  for (const req of [undefined, "off", "auto", "on", "bogus"]) {
    for (const env of ["development", "test", "staging", "production", "unknown"]) {
      const f = fungi.resolvePosture(req, env);
      const o = oracle.resolvePosture(req, env);
      assert.deepEqual(f, o);
      assert.deepEqual(fungi.deriveImportProfile(f), oracle.deriveImportProfile(o));
    }
  }

  // Egress TLS
  const egressCases = [
    {},
    { allowPlaintextEnv: "true" },
    { allowPlaintextEnv: "1", nodeEnv: "development", allowedHostsEnv: "Proxy.Internal, 10.0.0.5" },
    { nodeEnv: "production", allowLocalhostEnv: "true" },
    { profile: "development" },
    { allowLocalhostEnv: "1" },
  ];
  for (const c of egressCases) {
    assert.deepEqual(fungi.resolveEgressTls(c), oracle.resolveEgressTls(c));
  }

  // Hold-pin
  for (const topic of fungi.CORE_CONFIG_HOLD_TOPICS) {
    assert.deepEqual(fungi.prepareCoreConfigHoldRequest({ topic }), oracle.prepareCoreConfigHoldRequest({ topic }));
  }
  assert.deepEqual(
    fungi.prepareCoreConfigHoldRequest({ topic: "internal-dir-split", secretStore: true }),
    oracle.prepareCoreConfigHoldRequest({ topic: "internal-dir-split", secretStore: true }),
  );
  assert.deepEqual(fungi.prepareCoreConfigHoldRequest({ topic: "nope" }), oracle.prepareCoreConfigHoldRequest({ topic: "nope" }));
  assert.deepEqual(fungi.splitInternalConfigDirs({}), oracle.splitInternalConfigDirs({}));
  assert.deepEqual(fungi.admitFileSecretStoreRuntimeInjected({}), oracle.admitFileSecretStoreRuntimeInjected({}));
  assert.deepEqual(fungi.admitUnderscoreSecretCategories({}), oracle.admitUnderscoreSecretCategories({}));

  // Build flags + build gate
  for (const argv of [[], ["--strict"], ["--with-tests", "--fail-on-warning"], ["--bogus"]]) {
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
  const strictFlags = fungi.resolveBuildFlags(["--strict"]).flags;
  assert.deepEqual(
    fungi.evaluateBuildGate({ flags: strictFlags, warningCount: 0, testReport: goodReport }),
    oracle.evaluateBuildGate({ flags: strictFlags, warningCount: 0, testReport: goodReport }),
  );
  assert.deepEqual(
    fungi.evaluateBuildGate({ flags: strictFlags, warningCount: 0, testReport: badReport }),
    oracle.evaluateBuildGate({ flags: strictFlags, warningCount: 0, testReport: badReport }),
  );

  // Environment modes, default policies, secret source kinds, secret categories
  for (const m of ["development", "test", "staging", "production", "bogus"]) {
    assert.equal(fungi.isEnvironmentMode(m), oracle.isEnvironmentMode(m));
  }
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
