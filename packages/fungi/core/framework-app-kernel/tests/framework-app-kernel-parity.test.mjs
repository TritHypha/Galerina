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
