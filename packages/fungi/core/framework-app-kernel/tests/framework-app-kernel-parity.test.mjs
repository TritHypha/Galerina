import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

import { buildAll } from "../wasm/build-wasm.mjs";
import * as fungi from "../host/index.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const HOST_DIR = path.resolve(HERE, "..", "host");
const LEGACY_TESTS = path.resolve(HERE, "../../../../../packages-ts/galerina-framework-app-kernel/tests");
const LEGACY_TEST_FILES = ["admission-vocabulary-drift.test.mjs","api-server-handoff-contract.test.mjs","app-frame-hardening.test.mjs","app-kernel-hold-pin.test.mjs","audit-async.test.mjs","auth-provider-boundary.test.mjs","core-runtime-handoff-contract.test.mjs","fuse-compose.test.mjs","fuse-loader.test.mjs","handler-reference-bound.test.mjs","handler-reference-check-bypass.test.mjs","handler-reference-check.test.mjs","host-floor.test.mjs","idempotency-replay-policy.test.mjs","kernel.test.mjs","posture-resolution.test.mjs","production-boot-composition-candidate.test.mjs","production-posture-refusal.test.mjs","production-slide-restore-admission.test.mjs","queue-job-contract.test.mjs","rate-limit-workload-policy.test.mjs","rd0361-real-ts-frozen.test.mjs","rd1413-release-commit-point.test.mjs","rd1413-revocation-before-delivery.test.mjs","rd1413-route-dispatcher-strict-cli.test.mjs","rd1414-hostile-intrinsics.test.mjs","rd1414-sync-deadline.test.mjs","rd1415-ack-after-publication-audit.test.mjs","rd1415-ack-throw-fail-closed.test.mjs","rd1415-epoch-required.test.mjs","rd1415-hostile-proxy-dispatch.test.mjs","rd1415-op-bound-ack.test.mjs","rd1415-staging-refusal-after-consume.test.mjs","registry-activation-simulator.test.mjs","registry-authority.test.mjs","registry-bounded-read.test.mjs","registry-durability-admission.test.mjs","registry-durability-artifact.test.mjs","registry-durability-evidence.test.mjs","registry-durability-production-admission.test.mjs","registry-generation.test.mjs","registry-index-fuse-e2e.test.mjs","registry-index-hybrid.test.mjs","registry-index.test.mjs","registry-package-manifest.test.mjs","relaxation-report.test.mjs","request-validation-policy.test.mjs","route-defaults.test.mjs","route-pattern-container.test.mjs","route-pattern-issuance.test.mjs","route-pattern.test.mjs","runtime-audit-report-format.test.mjs","scope-role-policy.test.mjs","secret-arena-provider.test.mjs","secret-gate.test.mjs","security-closure.test.mjs","structured-await-policy.test.mjs","tower-subpath-imports.test.mjs","typed-api-boundary.test.mjs"];

test("framework-app-kernel WASM artifacts and manifest are byte-identical to .fungi sources", async () => {
  const manifest = await buildAll({ write: false });
  assert.equal(Object.keys(manifest.modules).length >= 1, true);
  assert.equal(fungi.wasmModules.policy.conditionVerdictK3(1), 1);
  assert.equal(fungi.wasmModules.policy.conditionVerdictK3(0), -1);
  assert.equal(fungi.wasmModules.policy.conditionVerdictK3(2), 0);
  assert.equal(fungi.wasmModules.policy.conditionVerdictK3(-1), 0);

  assert.equal(fungi.wasmModules.policy.kernelGateAdmissionK3(1, 1, 0), 1);
  assert.equal(fungi.wasmModules.policy.kernelGateAdmissionK3(-1, 1, 0), -1);
  assert.equal(fungi.wasmModules.policy.kernelGateAdmissionK3(0, 1, 0), 0);
  assert.equal(fungi.wasmModules.policy.kernelGateAdmissionK3(1, 0, 0), -1);
  assert.equal(fungi.wasmModules.policy.kernelGateAdmissionK3(1, 1, 1), -1);
  assert.equal(fungi.wasmModules.policy.kernelGateAdmissionK3(1, 2, 0), 0);
  assert.equal(fungi.wasmModules.policy.kernelSecretGateK3(0, 0, 0), 1);
  assert.equal(fungi.wasmModules.policy.kernelSecretGateK3(1, 0, 1), -1);
  assert.equal(fungi.wasmModules.policy.kernelSecretGateK3(1, 1, 1), 1);
  assert.equal(fungi.wasmModules.policy.kernelSecretGateK3(1, 1, 0), -1);
  assert.equal(fungi.wasmModules.policy.kernelSecretGateK3(2, 1, 1), 0);

});

test("differential parity: framework-app-kernel export surface covers legacy runtime exports", async () => {
  const legacy = await import("../../../../../packages-ts/galerina-framework-app-kernel/dist/index.js");
  const missing = Object.keys(legacy).filter((k) => !(k in fungi));
  assert.deepEqual(missing, []);
});

function listFilesRec(dir) {
  const out = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...listFilesRec(full));
    else out.push(full);
  }
  return out;
}

test("host adapter has 0 imports from packages-ts", () => {
  for (const full of listFilesRec(HOST_DIR)) {
    const text = fs.readFileSync(full, "utf8");
    const rel = path.relative(HOST_DIR, full);
    for (const line of text.split(/\r?\n/)) {
      if (/^\s*import\b/.test(line) || /\bfrom\s+["']/.test(line) || /\bimport\s*\(/.test(line)) {
        assert.equal(line.includes("packages-ts"), false, rel + ": " + line);
      }
    }
    assert.equal(/packages-ts/.test(text), false, rel + " mentions packages-ts");
  }
});

test("differential parity: legacy framework-app-kernel test suite passes unchanged against the fungi host", () => {
  const loader = pathToFileURL(path.join(HERE, "redirect-loader.mjs")).href;
  const files = LEGACY_TEST_FILES.map((f) => path.join(LEGACY_TESTS, f));
  for (const f of files) assert.equal(fs.existsSync(f), true, f);
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const run = spawnSync(process.execPath, ["--loader", loader, "--test", "--test-reporter=tap", ...files], {
    encoding: "utf8",
    cwd: path.resolve(LEGACY_TESTS, ".."),
    env: {
      ...env,
      FUNGI_PARITY_PKG: "framework-app-kernel",
      FUNGI_PARITY_HOST: path.join(HOST_DIR, "index.mjs"),
      NODE_OPTIONS: "",
    },
  });
  const out = (run.stdout ?? "") + (run.stderr ?? "");
  const fail = /^# fail (\d+)$/m.exec(out);
  const pass = /^# pass (\d+)$/m.exec(out);
  assert.notEqual(fail, null, out.slice(-3000));
  assert.equal(Number(fail[1]), 0, out.slice(-4000));
  assert.equal(run.status, 0, out.slice(-4000));
  assert.equal(Number(pass[1]) > 0, true, out.slice(-3000));
});

test("framework-app-kernel zero-import policy WASM modules K3 verdicts and scratch scrubbing", async () => {
  const { evalSliceK3 } = await import("../host/_k3.mjs");
  const { idempotencyPolicy, rateLimitPolicy, authBoundaryPolicy } = fungi.wasmModules;

  // Idempotency replay policy
  assert.equal(evalSliceK3(idempotencyPolicy, "isTypeNameK3", "OrderIdempotency", 64), 1);
  assert.equal(evalSliceK3(idempotencyPolicy, "isTypeNameK3", "lowercase", 64), -1);
  assert.equal(evalSliceK3(idempotencyPolicy, "isHttpHeaderTokenK3", "Idempotency-Key", 64), 1);
  assert.equal(evalSliceK3(idempotencyPolicy, "isHttpHeaderTokenK3", "Bad Header", 64), -1);
  assert.equal(idempotencyPolicy.ttlSecondsVerdictK3(1), 1);
  assert.equal(idempotencyPolicy.ttlSecondsVerdictK3(604800), 1);
  assert.equal(idempotencyPolicy.ttlSecondsVerdictK3(0), -1);
  assert.equal(idempotencyPolicy.ttlSecondsVerdictK3(604801), -1);
  assert.equal(idempotencyPolicy.maxKeyBytesVerdictK3(1024), 1);
  assert.equal(idempotencyPolicy.maxKeyBytesVerdictK3(1025), -1);
  assert.equal(idempotencyPolicy.duplicateModeVerdictK3(1), 1);
  assert.equal(idempotencyPolicy.duplicateModeVerdictK3(2), -1);
  assert.equal(idempotencyPolicy.duplicateModeVerdictK3(9), 0);
  // Scratch memory scrubbed to 0
  assert.equal(new Uint8Array(idempotencyPolicy.memory.buffer, 0, 32).every((b) => b === 0), true);

  // Rate-limit workload policy
  assert.equal(evalSliceK3(rateLimitPolicy, "isTypeNameK3", "ApiRateLimit", 64), 1);
  assert.equal(evalSliceK3(rateLimitPolicy, "isRuleIdK3", "per_user_burst", 64), 1);
  assert.equal(evalSliceK3(rateLimitPolicy, "isRuleIdK3", "BadUpper", 64), -1);
  assert.equal(rateLimitPolicy.windowMsVerdictK3(60000), 1);
  assert.equal(rateLimitPolicy.windowMsVerdictK3(86400001), -1);
  assert.equal(rateLimitPolicy.maxRequestsVerdictK3(1000000), 1);
  assert.equal(rateLimitPolicy.maxRequestsVerdictK3(0), -1);
  assert.equal(rateLimitPolicy.maxConcurrentVerdictK3(100000), 1);
  assert.equal(rateLimitPolicy.maxQueueDepthVerdictK3(1000000), 1);
  assert.equal(rateLimitPolicy.maxRequestDurationMsVerdictK3(3600000), 1);
  assert.equal(rateLimitPolicy.ruleCountVerdictK3(1), 1);
  assert.equal(rateLimitPolicy.ruleCountVerdictK3(0), -1);
  assert.equal(rateLimitPolicy.ruleCountVerdictK3(-1), 0);
  assert.equal(rateLimitPolicy.keyKindAdmittedK3(1, 0, 1, 1), 1);
  assert.equal(rateLimitPolicy.keyKindAdmittedK3(1, 0, 1, 2), -1);
  assert.equal(rateLimitPolicy.keyKindAdmittedK3(2, 0, 1, 1), 0);
  assert.equal(new Uint8Array(rateLimitPolicy.memory.buffer, 0, 32).every((b) => b === 0), true);

  // Auth provider boundary
  assert.equal(evalSliceK3(authBoundaryPolicy, "isTypeNameK3", "ApiAuthBoundary", 64), 1);
  assert.equal(evalSliceK3(authBoundaryPolicy, "isIdTokenK3", "_oidc_main", 64), 1);
  assert.equal(evalSliceK3(authBoundaryPolicy, "isHeaderTokenK3", "Authorization", 64), 1);
  assert.equal(evalSliceK3(authBoundaryPolicy, "isPrefixTokenK3", "Bearer", 32), 1);
  assert.equal(evalSliceK3(authBoundaryPolicy, "isIssuerAudienceTokenK3", "https://auth.example.com", 256), 1);
  assert.equal(authBoundaryPolicy.clockSkewVerdictK3(0), 1);
  assert.equal(authBoundaryPolicy.clockSkewVerdictK3(300), 1);
  assert.equal(authBoundaryPolicy.clockSkewVerdictK3(301), -1);
  // Valid jwt provider (kind=2, loc=1, headerLen=13, headerValid=1, prefixLen=6, issuerLen=10, audienceLen=5, algCount=1, reqPop=0, emitPrincipal=1, allowFallback=0)
  assert.equal(authBoundaryPolicy.providerCrossFieldVerdictK3(2, 1, 13, 1, 6, 10, 5, 1, 0, 1, 0), 1);
  // Refused fallback (-1), mTLS wrong location (-2), dpop missing PoP (-13), out-of-domain kind (0)
  assert.equal(authBoundaryPolicy.providerCrossFieldVerdictK3(2, 1, 13, 1, 6, 10, 5, 1, 0, 1, 1), -1);
  assert.equal(authBoundaryPolicy.providerCrossFieldVerdictK3(6, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0), -2);
  assert.equal(authBoundaryPolicy.providerCrossFieldVerdictK3(5, 1, 13, 1, 4, 10, 5, 1, 0, 1, 0), -13);
  assert.equal(authBoundaryPolicy.providerCrossFieldVerdictK3(99, 1, 13, 1, 6, 10, 5, 1, 0, 1, 0), 0);
  assert.equal(new Uint8Array(authBoundaryPolicy.memory.buffer, 0, 32).every((b) => b === 0), true);
});

test("framework-app-kernel remaining 9 zero-import policy WASM modules K3 verdicts and scratch scrubbing", async () => {
  const {
    requestValidationPolicy,
    scopeRolePolicy,
    structuredAwaitPolicy,
    queueJobContractPolicy,
    registryDurabilityAdmissionPolicy,
    routePolicy,
    typedApiBoundaryPolicy,
    runtimeAuditReportPolicy,
    registryTokenValidators,
    evalSliceK3,
  } = await import("../host/_k3.mjs");

  const assertZeroed = (mod) => {
    assert.equal(new Uint8Array(mod.memory.buffer, 0, 64).every((b) => b === 0), true);
  };

  // 1. Request validation policy
  assert.equal(evalSliceK3(requestValidationPolicy, "isTypeNameK3", "CreateOrderReq", 64), 1);
  assert.equal(evalSliceK3(requestValidationPolicy, "isTypeNameK3", "badLower", 64), -1);
  assert.equal(evalSliceK3(requestValidationPolicy, "isFieldTokenK3", "_order_id", 64), 1);
  assert.equal(evalSliceK3(requestValidationPolicy, "isFieldTokenK3", "9bad", 64), -1);
  assert.equal(evalSliceK3(requestValidationPolicy, "isContentTypeK3", "application/json", 128), 1);
  assert.equal(evalSliceK3(requestValidationPolicy, "isContentTypeK3", "application/json/extra", 128), -1);
  assert.equal(evalSliceK3(requestValidationPolicy, "isContentTypeK3", "/json", 128), -1);
  assert.equal(requestValidationPolicy.maxSizeBytesVerdictK3(67108864), 1);
  assert.equal(requestValidationPolicy.maxSizeBytesVerdictK3(67108865), -1);
  assert.equal(requestValidationPolicy.crossFieldVerdictK3(1, 2, 1, 1024), 1);
  assert.equal(requestValidationPolicy.crossFieldVerdictK3(1, 0, 1, 1024), -1);
  assert.equal(requestValidationPolicy.crossFieldVerdictK3(2, 0, 1, 0), -2);
  assert.equal(requestValidationPolicy.crossFieldVerdictK3(9, 1, 1, 1024), 0);
  assertZeroed(requestValidationPolicy);

  // 2. Scope role policy
  assert.equal(evalSliceK3(scopeRolePolicy, "isTypeNameK3", "OrdersScopePolicy", 64), 1);
  assert.equal(evalSliceK3(scopeRolePolicy, "isRoleIdK3", "order_writer", 64), 1);
  assert.equal(evalSliceK3(scopeRolePolicy, "isRoleIdK3", "BadRole", 64), -1);
  assert.equal(evalSliceK3(scopeRolePolicy, "isScopeTokenK3", "orders.read", 64), 1);
  assert.equal(evalSliceK3(scopeRolePolicy, "isScopeTokenK3", "any", 64), -1);
  assert.equal(evalSliceK3(scopeRolePolicy, "isScopeTokenK3", "all", 64), -1);
  assert.equal(evalSliceK3(scopeRolePolicy, "isScopeTokenK3", "orders.*", 64), -1);
  assert.equal(scopeRolePolicy.roleCountVerdictK3(64), 1);
  assert.equal(scopeRolePolicy.roleCountVerdictK3(65), -1);
  assert.equal(scopeRolePolicy.scopeCountVerdictK3(0, 1), -2);
  assert.equal(scopeRolePolicy.scopeCountVerdictK3(0, 0), 1);
  assert.equal(scopeRolePolicy.scopeCountVerdictK3(1, 9), 0);
  assertZeroed(scopeRolePolicy);

  // 3. Structured await policy
  assert.equal(evalSliceK3(structuredAwaitPolicy, "isTypeNameK3", "OrderAwaitPolicy", 64), 1);
  assert.equal(structuredAwaitPolicy.modeCountVerdictK3(2), 1);
  assert.equal(structuredAwaitPolicy.modeCountVerdictK3(0), -2);
  assert.equal(structuredAwaitPolicy.modeCountVerdictK3(5), -1);
  assert.equal(structuredAwaitPolicy.limitsCrossFieldVerdictK3(5000, 3000, 16, 1000), 1);
  assert.equal(structuredAwaitPolicy.limitsCrossFieldVerdictK3(3000, 5000, 16, 1000), -3);
  assert.equal(structuredAwaitPolicy.limitsCrossFieldVerdictK3(5000, 3000, 1025, 1000), -4);
  assert.equal(structuredAwaitPolicy.limitsCrossFieldVerdictK3(5000, 3000, 16, 1000001), -5);
  assertZeroed(structuredAwaitPolicy);

  // 4. Queue job contract
  assert.equal(evalSliceK3(queueJobContractPolicy, "isTypeNameK3", "OrderJobContract", 64), 1);
  assert.equal(evalSliceK3(queueJobContractPolicy, "isLowerTokenK3", "email-send_v1", 64), 1);
  assert.equal(evalSliceK3(queueJobContractPolicy, "isLowerTokenK3", "BadQueue", 64), -1);
  assert.equal(queueJobContractPolicy.retryCrossFieldVerdictK3(3, 1, 100, 5000), 1);
  assert.equal(queueJobContractPolicy.retryCrossFieldVerdictK3(3, 1, 5000, 100), -4);
  assert.equal(queueJobContractPolicy.retryCrossFieldVerdictK3(3, 2, 100, 500), -5);
  assert.equal(queueJobContractPolicy.retryCrossFieldVerdictK3(3, 2, 500, 500), 1);
  assert.equal(queueJobContractPolicy.retryCrossFieldVerdictK3(3, 9, 100, 500), 0);
  assertZeroed(queueJobContractPolicy);

  // 5. Registry durability admission
  const goodDigest = "sha256:" + "a".repeat(64);
  assert.equal(evalSliceK3(registryDurabilityAdmissionPolicy, "isSha256DigestK3", goodDigest, 71), 1);
  assert.equal(evalSliceK3(registryDurabilityAdmissionPolicy, "isSha256DigestK3", "sha256:short", 71), -1);
  assert.equal(evalSliceK3(registryDurabilityAdmissionPolicy, "adapterPlatformCodeK3", "galerina.registry.durability.windows.v1", 64), 1);
  assert.equal(evalSliceK3(registryDurabilityAdmissionPolicy, "adapterPlatformCodeK3", "galerina.registry.durability.linux.v2", 64), 2);
  assert.equal(evalSliceK3(registryDurabilityAdmissionPolicy, "adapterPlatformCodeK3", "galerina.registry.durability.macos.v10", 64), 3);
  assert.equal(evalSliceK3(registryDurabilityAdmissionPolicy, "adapterPlatformCodeK3", "galerina.registry.durability.linux.v0", 64), -1);
  assert.equal(evalSliceK3(registryDurabilityAdmissionPolicy, "isFilesystemTokenK3", "ext4", 32), 1);
  assert.equal(registryDurabilityAdmissionPolicy.hostStorageVerdictK3(1, 0, 0, 0, 0), 1);
  assert.equal(registryDurabilityAdmissionPolicy.hostStorageVerdictK3(1, 1, 0, 0, 0), -1);
  assert.equal(registryDurabilityAdmissionPolicy.hostStorageVerdictK3(9, 0, 0, 0, 0), 0);
  assert.equal(registryDurabilityAdmissionPolicy.hostAdapterMatchVerdictK3(1, 1, 1, 1, 1), 1);
  assert.equal(registryDurabilityAdmissionPolicy.hostAdapterMatchVerdictK3(1, 1, 2, 1, 1), -1);
  assert.equal(registryDurabilityAdmissionPolicy.hostAdapterMatchVerdictK3(1, 1, 1, 1, 9), 0);
  assertZeroed(registryDurabilityAdmissionPolicy);

  // 6. Route policy
  assert.equal(evalSliceK3(routePolicy, "isLiteralSegmentK3", "orders", 2048), 1);
  assert.equal(evalSliceK3(routePolicy, "isLiteralSegmentK3", "..", 2048), -1);
  assert.equal(evalSliceK3(routePolicy, "isParamNameK3", "order_id", 64), 1);
  assert.equal(evalSliceK3(routePolicy, "isParamValueK3", "abc%20def", 256), 1);
  assert.equal(evalSliceK3(routePolicy, "isParamValueK3", "abc%2fdef", 256), -1);
  assert.equal(evalSliceK3(routePolicy, "isParamValueK3", "abc%5Cdef", 256), -1);
  assert.equal(evalSliceK3(routePolicy, "isParamValueK3", "abc%2", 256), -1);
  assert.equal(evalSliceK3(routePolicy, "isHeaderTokenK3", "Idempotency-Key", 256), 1);
  assert.equal(evalSliceK3(routePolicy, "isRatePerMinuteK3", "60/minute", 32), 1);
  assert.equal(evalSliceK3(routePolicy, "isRatePerMinuteK3", "60/second", 32), -1);
  assertZeroed(routePolicy);

  // 7. Typed API boundary
  assert.equal(evalSliceK3(typedApiBoundaryPolicy, "isTypeNameK3", "OrdersApi", 64), 1);
  assert.equal(evalSliceK3(typedApiBoundaryPolicy, "isHandlerNameK3", "createOrder", 64), 1);
  assert.equal(evalSliceK3(typedApiBoundaryPolicy, "isPathTokenK3", "/v1/orders", 256), 1);
  assert.equal(evalSliceK3(typedApiBoundaryPolicy, "isPathTokenK3", "/v1//orders", 256), -1);
  assert.equal(evalSliceK3(typedApiBoundaryPolicy, "isPathTokenK3", "/v1/../orders", 256), -1);
  assert.equal(typedApiBoundaryPolicy.boundedIntVerdictK3(1024, 65536), 1);
  assert.equal(typedApiBoundaryPolicy.boundedIntVerdictK3(65537, 65536), -1);
  assert.equal(typedApiBoundaryPolicy.boundedIntVerdictK3(1, -1), 0);
  assertZeroed(typedApiBoundaryPolicy);

  // 8. Runtime audit report format
  assert.equal(evalSliceK3(runtimeAuditReportPolicy, "isTypeNameK3", "RuntimeAuditV1", 64), 1);
  assert.equal(runtimeAuditReportPolicy.maxEventsPerReportVerdictK3(100000), 1);
  assert.equal(runtimeAuditReportPolicy.maxEventsPerReportVerdictK3(100001), -1);
  assert.equal(runtimeAuditReportPolicy.reportKindCountVerdictK3(15), 1);
  assert.equal(runtimeAuditReportPolicy.reportKindCountVerdictK3(0), -2);
  assertZeroed(runtimeAuditReportPolicy);

  // 9. Registry token validators
  assert.equal(evalSliceK3(registryTokenValidators, "isSha256DigestK3", goodDigest, 71), 1);
  assert.equal(evalSliceK3(registryTokenValidators, "isHex64K3", "b".repeat(64), 64), 1);
  assert.equal(evalSliceK3(registryTokenValidators, "isHex40K3", "c".repeat(40), 40), 1);
  assert.equal(evalSliceK3(registryTokenValidators, "isHex16K3", "d".repeat(16), 16), 1);
  assert.equal(evalSliceK3(registryTokenValidators, "isReleaseOrKeyIdK3", "rel-2026.1", 128), 1);
  assert.equal(evalSliceK3(registryTokenValidators, "isSigningKeyIdK3", "k1", 128), 1);
  assert.equal(evalSliceK3(registryTokenValidators, "isBoundaryIdK3", "WIN_NTFS_V1", 64), 1);
  assert.equal(evalSliceK3(registryTokenValidators, "isSeedTokenK3", "req:123_abc", 128), 1);
  assert.equal(evalSliceK3(registryTokenValidators, "isCanonicalInstantK3", "2026-12-25T16:00:00.000Z", 24), 1);
  assert.equal(evalSliceK3(registryTokenValidators, "isCanonicalInstantK3", "2026-12-25T16:00:00Z", 24), -1);
  assert.equal(evalSliceK3(registryTokenValidators, "isCustodyRefK3", "custody://vault/key-1", 256), 1);
  assert.equal(evalSliceK3(registryTokenValidators, "isNoControlBytesK3", "clean-header-value", 256), 1);
  assert.equal(evalSliceK3(registryTokenValidators, "isNoControlBytesK3", "bad\nvalue", 256), -1);
  assertZeroed(registryTokenValidators);
});
