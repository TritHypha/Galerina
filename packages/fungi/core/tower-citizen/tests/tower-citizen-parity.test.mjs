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
const LEGACY_TESTS = path.resolve(HERE, "../../../../../packages-ts/galerina-tower-citizen/tests");
const LEGACY_TEST_FILES = ["ai-governance.test.mjs","audit-ledger-corrupt.test.mjs","brain-brawn.test.mjs","bridge-attestation-hybrid.test.mjs","bridge-attestation.test.mjs","bridge.test.mjs","capability-gate.test.mjs","certified-profile.test.mjs","compiled-policy.test.mjs","consensus-confidence.test.mjs","data-plane-border.test.mjs","deadzone-dispatcher.test.mjs","dispatch-failsafe.test.mjs","epistemic-type-state.test.mjs","flight-boot.test.mjs","full-sentinel-flight.test.mjs","gate-cache.test.mjs","governance-algebra-binding.test.mjs","governance-hardening.test.mjs","hardening-trit-conformance.test.mjs","hybrid-engine.test.mjs","k3u2-epistemic-sticky-refute.test.mjs","key-rotation.test.mjs","lease.test.mjs","load-graph-bounds.test.mjs","partial-return.test.mjs","photonic-admission.test.mjs","photonic-certified-admission.test.mjs","photonic-dispatch.test.mjs","plan-memoization.test.mjs","precision-tolerance.test.mjs","quorum.test.mjs","rd-1295-governance-isolation.test.mjs","rd-1295-products.test.mjs","rd0236-runtime-hardening.test.mjs","rd1295-hold-pin.test.mjs","registry-key-rotation.test.mjs","registry-public-verifier.test.mjs","scratch-sweep-ownpid.test.mjs","sentinel-egress-time.test.mjs","sentinel-integration.test.mjs","snapshot-key-provider.test.mjs","substrate-erasure.test.mjs","substrate-model.test.mjs","substrate-snapshot.test.mjs","ternary-ops.test.mjs","test-prerequisite-builds.test.mjs","three-valued-governance.test.mjs","tower-citizen.test.mjs","tpl-bitnet-fidelity.test.mjs","tpl-simulator.test.mjs","transport-fsm.test.mjs","trap-fixed-fields.test.mjs","vand-tensor.test.mjs","verdict-mint.test.mjs"];

test("tower-citizen WASM artifacts and manifest are byte-identical to .fungi sources", async () => {
  const manifest = await buildAll({ write: false });
  assert.equal(Object.keys(manifest.modules).length >= 1, true);
  assert.equal(fungi.wasmModules.policy.conditionVerdictK3(1), 1);
  assert.equal(fungi.wasmModules.policy.conditionVerdictK3(0), -1);
  assert.equal(fungi.wasmModules.policy.conditionVerdictK3(2), 0);
  assert.equal(fungi.wasmModules.policy.conditionVerdictK3(-1), 0);

  assert.equal(fungi.wasmModules.policy.towerQuorumAdmissionK3(2, 0, 2), 1);
  assert.equal(fungi.wasmModules.policy.towerQuorumAdmissionK3(2, 1, 2), -1);
  assert.equal(fungi.wasmModules.policy.towerQuorumAdmissionK3(1, 0, 2), 0);
  assert.equal(fungi.wasmModules.policy.towerQuorumAdmissionK3(-1, 0, 2), 0);
  assert.equal(fungi.wasmModules.policy.towerLeaseActiveK3(10, 20, 0), 1);
  assert.equal(fungi.wasmModules.policy.towerLeaseActiveK3(20, 20, 0), -1);
  assert.equal(fungi.wasmModules.policy.towerLeaseActiveK3(10, 20, 1), -1);
  assert.equal(fungi.wasmModules.policy.towerLeaseActiveK3(10, 20, 2), 0);

});

test("auth K3_UNKNOWN sentinel is unified by identity onto tower-citizen", async () => {
  const auth = await import("../../auth/host/index.mjs");
  assert.strictEqual(auth.K3_UNKNOWN, fungi.K3_UNKNOWN);
  assert.equal(Object.isFrozen(fungi.K3_UNKNOWN), true);
  assert.equal(fungi.K3_UNKNOWN.kind, "K3_UNKNOWN");
});

test("differential parity: tower-citizen export surface covers legacy runtime exports", async () => {
  const legacy = await import("../../../../../packages-ts/galerina-tower-citizen/dist/index.js");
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

test("differential parity: legacy tower-citizen test suite passes unchanged against the fungi host", () => {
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
      FUNGI_PARITY_PKG: "tower-citizen",
      FUNGI_PARITY_HOST: path.join(HOST_DIR, "index.mjs"),
      NODE_OPTIONS: "",
      NODE_PATH: path.resolve(HERE, "../../../../../archive-ts-packages/galerina-ai/node_modules"),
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

test("direct K3 unit tests for all 7 new zero-import tower-citizen WASM modules + scratch scrubbing", async () => {
  const { evalSliceK3, evalBytesSliceK3 } = await import("../host/_k3.mjs");
  const {
    tritAlgebra,
    quorumLease,
    transportFsm,
    compiledPolicy,
    precisionRouting,
    substratePhotonic,
    tokenValidators,
  } = fungi.wasmModules;

  // 1. trit_governance_algebra
  assert.equal(tritAlgebra.isValidTritK3(-1), 1);
  assert.equal(tritAlgebra.isValidTritK3(0), 1);
  assert.equal(tritAlgebra.isValidTritK3(1), 1);
  assert.equal(tritAlgebra.isValidTritK3(2), -1);
  assert.equal(tritAlgebra.negTrit(-1), 1);
  assert.equal(tritAlgebra.minTrit(1, -1), -1);
  assert.equal(tritAlgebra.maxTrit(-1, 0), 0);
  assert.equal(tritAlgebra.consensusTrit3(1, 1, -1), 1);
  assert.equal(tritAlgebra.sumTrit(1, 1), -1);
  assert.equal(tritAlgebra.carryTrit(1, 1), 1);
  assert.equal(tritAlgebra.mulTrit(-1, -1), 1);
  assert.equal(tritAlgebra.verdictAnd(1, 2), 2);
  assert.equal(tritAlgebra.verdictOr(-1, 2), 2);
  assert.equal(tritAlgebra.verdictNot(2), 2);
  assert.equal(tritAlgebra.verdictAuthorizeK3(1), 1);
  assert.equal(tritAlgebra.verdictAuthorizeK3(0), -1);
  assert.equal(tritAlgebra.verdictAuthorizeK3(2), -1);
  assert.equal(tritAlgebra.boundaryDiagnosticPresentK3(2), 1);
  assert.equal(tritAlgebra.boundaryDiagnosticPresentK3(-1), -1);
  assert.equal(tritAlgebra.trustMeet(-1, 2), -1);
  assert.equal(tritAlgebra.trustMeet(1, 2), 2);
  assert.equal(tritAlgebra.trustMeet(1, 1), 1);
  assert.equal(tritAlgebra.dischargeTrustOutcome(-1, 1, 0), -1);
  assert.equal(tritAlgebra.dischargeTrustOutcome(2, 1, 0), 1);
  assert.equal(tritAlgebra.dischargeTrustOutcome(2, 0, 1), 2);
  assert.equal(tritAlgebra.aiProposalEffective(1, -1, 1, 1), -1);
  assert.equal(tritAlgebra.dataPlaneRowVerdict(1, 1, 0), 1);
  assert.equal(tritAlgebra.dataPlaneRowVerdict(0, 1, 0), 0);

  // 2. quorum_lease_policy (Int64 epoch timestamps > 2^31)
  assert.equal(quorumLease.quorumVerdictCode(0, 2, 2), 1);
  assert.equal(quorumLease.quorumVerdictCode(0, 1, 2), -1);
  assert.equal(quorumLease.quorumVerdictCode(1, 2, 2), 2);
  assert.equal(quorumLease.leaseVerdictInt64(1, 1766678400000n, 1766678500000n), 1);
  assert.equal(quorumLease.leaseVerdictInt64(1, 1766678500000n, 1766678500000n), -1);
  assert.equal(quorumLease.leaseVerdictInt64(0, 0n, 1n), 2);

  // 3. transport_fsm_policy
  assert.equal(transportFsm.permitDataK3(0), 1);
  assert.equal(transportFsm.permitDataK3(1), -1);
  assert.equal(transportFsm.permitDataK3(2), -1);
  assert.equal(transportFsm.fsmTimeoutExpiredK3(1, 1, 1766678500000n, 1766678400000n, 100000n), 1);
  assert.equal(transportFsm.fsmNextState(0, 1, 0, 0), 1);
  assert.equal(transportFsm.fsmNextState(1, 2, -1, 0), 2);
  assert.equal(transportFsm.fsmShouldEraseKeysK3(1, 2, 1), 1);
  assert.equal(transportFsm.fsmShouldEraseKeysK3(2, 2, 1), -1);

  // 4. compiled_policy_admission
  assert.equal(compiledPolicy.compilePolicyFlags(1, 1, 1, 1, 1), 31);
  assert.equal(compiledPolicy.compilePolicyFlags(2, 0, 0, 0, 0), 0);
  assert.equal(compiledPolicy.certifiedTrapCode(1, 0, 1, 1, 1), 1);
  assert.equal(compiledPolicy.certifiedTrapCode(1, 1, 1, 1, 1), 0);
  assert.equal(compiledPolicy.revoteNValidK3(3), 1);
  assert.equal(compiledPolicy.revoteNValidK3(2), -1);
  assert.equal(compiledPolicy.deadzoneActionCode(1, 3, 1), 4);
  assert.equal(compiledPolicy.deadzoneActionCode(1, 3, 0), 3);

  // 5. precision_routing_policy
  assert.equal(precisionRouting.routePrecisionCode(0, 0, 0, 0, 0), 4);
  assert.equal(precisionRouting.routePrecisionCode(4, 1, 1, 1, 1), 4);
  assert.equal(precisionRouting.routePrecisionCode(2, 0, 0, 0, 1), 1);
  assert.equal(precisionRouting.routePrecisionCode(6, 0, 0, 1, 0), 2);
  assert.equal(precisionRouting.schedulingStaticK3(1, 1), 1);
  assert.equal(precisionRouting.schedulingStaticK3(1, 0), -1);

  // 6. substrate_photonic_admission
  assert.equal(substratePhotonic.effectiveEraseModelCode(1, 1), 1);
  assert.equal(substratePhotonic.effectiveEraseModelCode(0, 1), 0);
  assert.equal(substratePhotonic.admitSubstrateWriteVerdictK3(0, 1, 0), -1);
  assert.equal(substratePhotonic.admitSubstrateWriteVerdictK3(0, 1, 1), 1);
  assert.equal(substratePhotonic.admitStorageSubstrateGateCode(1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1), 0);
  assert.equal(substratePhotonic.admitPhotonicConfigGateCode(1, 1, 1, 1, 1, 1, 1, 0, 1, 1, 0, 1, 1), 0);
  assert.equal(substratePhotonic.registryRotationTriggerVerdict(1, 100n, 10n, 90n, 0n, 100n), 1);
  assert.equal(substratePhotonic.registryRotationTriggerVerdict(1, 50n, 10n, 90n, 5n, 100n), 0);

  // 7. tower_token_validators + linear-memory scratch scrubbing
  const hex64 = "0123456789abcdef".repeat(4);
  assert.equal(evalSliceK3(tokenValidators, "isHexFixedLowerK3", hex64, 64, 64), 1);
  assert.equal(evalSliceK3(tokenValidators, "isHexFixedLowerK3", hex64.toUpperCase(), 64, 64), -1);
  assert.equal(evalSliceK3(tokenValidators, "isHexFixedLowerK3", "0123456789abcdef", 16, 16), 1);
  assert.equal(evalSliceK3(tokenValidators, "isNonZeroHexCommitK3", "0".repeat(32), 512), -1);
  assert.equal(evalSliceK3(tokenValidators, "isNonZeroHexCommitK3", "0".repeat(31) + "a", 512), 1);
  assert.equal(evalSliceK3(tokenValidators, "isCanonicalId128K3", "CORR-1234.ab:cd_ef", 128), 1);
  assert.equal(evalSliceK3(tokenValidators, "isCanonicalId128K3", "-bad-lead", 128), -1);
  assert.equal(evalSliceK3(tokenValidators, "isSha256TokenStrictK3", "sha256:abc_123.def-456", 512), 1);
  assert.equal(evalSliceK3(tokenValidators, "isSha256TokenStrictK3", "sha256:bad space", 512), -1);
  assert.equal(evalSliceK3(tokenValidators, "isSha256PrefixedNonEmptyK3", "sha256:anything", 4096), 1);
  assert.equal(evalSliceK3(tokenValidators, "isBase64SignatureK3", "QUJDRA==", 8192), 1);
  assert.equal(evalSliceK3(tokenValidators, "isBase64SignatureK3", "not-b64!", 8192), -1);

  const secretKey = new Uint8Array(32).fill(0x5a);
  const zeroKey = new Uint8Array(32);
  assert.equal(evalBytesSliceK3(tokenValidators, "isNonZeroKeyBytesK3", secretKey, 4096, 32), 1);
  assert.equal(evalBytesSliceK3(tokenValidators, "isNonZeroKeyBytesK3", zeroKey, 4096, 32), -1);

  // Confirm scratch memory is 100% zeroed after string & secret-key byte validations
  const scratch = new Uint8Array(tokenValidators.memory.buffer, 0, 128);
  assert.equal(scratch.every((b) => b === 0), true, "tokenValidators scratch memory must be scrubbed to zero");
});
