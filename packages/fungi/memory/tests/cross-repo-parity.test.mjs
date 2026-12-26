import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { compile } from "../../core/tensor-plugin/wasm/build.mjs";
import {
  CROSS_REPO_PARITY_REFS,
  CROSS_REPO_PARITY_WASM_PIN,
  CROSS_REPO_PARITY_WASM_URL,
  I64_MIN,
  evaluateInt64CarrierGate,
  evaluateInt64CheckedArithmeticGate,
  evaluateInt64NarrowToI32Gate,
  evaluateInt64V2cV2fRouteParityGate,
  evaluateM01ToM20InvariantParityGate,
  evaluateM03GenerationParityGate,
  evaluateM05SecretCustodyParityGate,
  evaluateM08HandleRetentionParityGate,
  evaluateParitySuiteAdmissionGate,
  loadPinnedCrossRepoParityWasm,
  parityK3And,
  parityK3DomainOk,
  parityK3Or,
  parityK3WireDecodeGate,
  parityK3WireValid,
  verifyM01ToM20CrossRepoParity,
  verifySlideInt64V2cV2fParity,
} from "../host/cross-repo-parity.mjs";

test("pinned zero-import cross_repo_parity_gate.wasm loads and rejects tampering", () => {
  const exportsObj = loadPinnedCrossRepoParityWasm();
  assert.ok(exportsObj && typeof exportsObj.int64V2cV2fRouteParityGate === "function");

  // Negative controls: wrong size, wrong SHA-256, missing file
  assert.equal(
    loadPinnedCrossRepoParityWasm(CROSS_REPO_PARITY_WASM_URL, CROSS_REPO_PARITY_WASM_PIN.size + 1, CROSS_REPO_PARITY_WASM_PIN.sha256),
    false,
  );
  assert.equal(
    loadPinnedCrossRepoParityWasm(CROSS_REPO_PARITY_WASM_URL, CROSS_REPO_PARITY_WASM_PIN.size, "0".repeat(64)),
    false,
  );
  assert.equal(
    loadPinnedCrossRepoParityWasm(new URL("../wasm/nonexistent_parity_gate.wasm", import.meta.url)),
    false,
  );
});

test("K3 lattice and wire sentinel codec enforce DENY > UNKNOWN > ALLOW and refuse bare 0 on wire", () => {
  const domain = [-1, 0, 1];
  for (const v of domain) {
    assert.equal(parityK3DomainOk(v), 1);
  }
  for (const bad of [-128, -2, 2, 99]) {
    assert.equal(parityK3DomainOk(bad), 0);
    assert.equal(parityK3And(bad, -1), 0);
    assert.equal(parityK3Or(bad, 1), 0);
  }

  for (const a of domain) {
    for (const b of domain) {
      const expAnd = a === -1 || b === -1 ? -1 : a === 1 && b === 1 ? 1 : 0;
      const expOr = a === 1 || b === 1 ? 1 : a === -1 && b === -1 ? -1 : 0;
      assert.equal(parityK3And(a, b), expAnd);
      assert.equal(parityK3Or(a, b), expOr);
    }
  }

  // Canonical wire sentinels: -1 (DENY), -128 (UNKNOWN), +1 (ALLOW)
  assert.equal(parityK3WireValid(-1), 1);
  assert.equal(parityK3WireValid(-128), 1);
  assert.equal(parityK3WireValid(1), 1);
  assert.equal(parityK3WireValid(0), 0);
  assert.equal(parityK3WireValid(42), 0);

  assert.equal(parityK3WireDecodeGate(-1), -1);
  assert.equal(parityK3WireDecodeGate(-128), 0);
  assert.equal(parityK3WireDecodeGate(1), 1);
  assert.equal(parityK3WireDecodeGate(0), -1); // bare 0 explicitly refused on wire
  assert.equal(parityK3WireDecodeGate(42), 0); // unrecognized wire preserved as UNKNOWN
});

test("#06 Int64 carrier, narrowing, arithmetic, and V2-C/V2-F route gates fail closed and preserve UNKNOWN", () => {
  // Carrier gate
  assert.equal(
    evaluateInt64CarrierGate({ isSigned64: 1, isUnsigned64: 0, isBigIntCarrier: 1, isNumberCarrier: 0, inRange: 1, evidenceComplete: 1 }),
    1,
  );
  assert.equal(
    evaluateInt64CarrierGate({ isSigned64: 1, isUnsigned64: 0, isBigIntCarrier: 0, isNumberCarrier: 1, inRange: 1, evidenceComplete: 1 }),
    -1,
  );
  assert.equal(
    evaluateInt64CarrierGate({ isSigned64: 1, isUnsigned64: 1, isBigIntCarrier: 1, isNumberCarrier: 0, inRange: 1, evidenceComplete: 1 }),
    -1,
  );
  assert.equal(
    evaluateInt64CarrierGate({ isSigned64: 0, isUnsigned64: 0, isBigIntCarrier: 1, isNumberCarrier: 0, inRange: 1, evidenceComplete: 1 }),
    0,
  );
  assert.equal(
    evaluateInt64CarrierGate({ isSigned64: 1, isUnsigned64: 0, isBigIntCarrier: 1, isNumberCarrier: 0, inRange: 1, evidenceComplete: 0 }),
    0,
  );

  // Narrowing gate (silent truncation explicitly refused)
  assert.equal(evaluateInt64NarrowToI32Gate({ inI32Range: 1, silentTruncationAttempted: 0, evidenceComplete: 1 }), 1);
  assert.equal(evaluateInt64NarrowToI32Gate({ inI32Range: 1, silentTruncationAttempted: 1, evidenceComplete: 1 }), -1);
  assert.equal(evaluateInt64NarrowToI32Gate({ inI32Range: -1, silentTruncationAttempted: 0, evidenceComplete: 1 }), -1);
  assert.equal(evaluateInt64NarrowToI32Gate({ inI32Range: 0, silentTruncationAttempted: 0, evidenceComplete: 1 }), 0);

  // Checked arithmetic gate
  assert.equal(
    evaluateInt64CheckedArithmeticGate({ opClass: 1, divByZero: 0, shiftOutOfRange: 0, overflow: 0, underflow: 0, silentWrapAttempted: 0, evidenceComplete: 1 }),
    1,
  );
  assert.equal(
    evaluateInt64CheckedArithmeticGate({ opClass: 1, divByZero: 0, shiftOutOfRange: 0, overflow: 1, underflow: 0, silentWrapAttempted: 0, evidenceComplete: 1 }),
    -1,
  );
  assert.equal(
    evaluateInt64CheckedArithmeticGate({ opClass: 2, divByZero: 0, shiftOutOfRange: 0, overflow: 0, underflow: 0, silentWrapAttempted: 1, evidenceComplete: 1 }),
    -1,
  );
  assert.equal(
    evaluateInt64CheckedArithmeticGate({ opClass: 3, divByZero: 0, shiftOutOfRange: 1, overflow: 0, underflow: 0, silentWrapAttempted: 0, evidenceComplete: 1 }),
    -1,
  );
  assert.equal(
    evaluateInt64CheckedArithmeticGate({ opClass: 9, divByZero: 0, shiftOutOfRange: 0, overflow: 0, underflow: 0, silentWrapAttempted: 0, evidenceComplete: 1 }),
    0,
  );

  // Route parity gate
  assert.equal(
    evaluateInt64V2cV2fRouteParityGate({ v2cVerdict: 1, v2fVerdict: 1, galerinaVerdict: 1, valueMatch: 1, failureIdMatch: 1, zeroImportWasmVerified: 1, evidenceComplete: 1 }),
    1,
  );
  assert.equal(
    evaluateInt64V2cV2fRouteParityGate({ v2cVerdict: 1, v2fVerdict: -1, galerinaVerdict: 1, valueMatch: 1, failureIdMatch: 1, zeroImportWasmVerified: 1, evidenceComplete: 1 }),
    -1,
  );
  assert.equal(
    evaluateInt64V2cV2fRouteParityGate({ v2cVerdict: 1, v2fVerdict: 1, galerinaVerdict: -1, valueMatch: 1, failureIdMatch: 1, zeroImportWasmVerified: 1, evidenceComplete: 1 }),
    -1,
  );
  assert.equal(
    evaluateInt64V2cV2fRouteParityGate({ v2cVerdict: 1, v2fVerdict: 1, galerinaVerdict: 1, valueMatch: -1, failureIdMatch: 1, zeroImportWasmVerified: 1, evidenceComplete: 1 }),
    -1,
  );
  assert.equal(
    evaluateInt64V2cV2fRouteParityGate({ v2cVerdict: -1, v2fVerdict: -1, galerinaVerdict: -1, valueMatch: 1, failureIdMatch: -1, zeroImportWasmVerified: 1, evidenceComplete: 1 }),
    -1,
  );
  assert.equal(
    evaluateInt64V2cV2fRouteParityGate({ v2cVerdict: 1, v2fVerdict: 1, galerinaVerdict: 1, valueMatch: 1, failureIdMatch: 1, zeroImportWasmVerified: -1, evidenceComplete: 1 }),
    -1,
  );
  assert.equal(
    evaluateInt64V2cV2fRouteParityGate({ v2cVerdict: 0, v2fVerdict: 0, galerinaVerdict: 0, valueMatch: 1, failureIdMatch: 1, zeroImportWasmVerified: 1, evidenceComplete: 1 }),
    0,
  );
});

test("live read-only #06 SLIDE Int64 V2-C/V2-F route parity matches Galerina with 0 mismatches", async () => {
  const report = await verifySlideInt64V2cV2fParity();
  assert.equal(report.wasmPinVerified, true);
  assert.equal(report.slidePresent, true);
  assert.equal(report.slideHead, CROSS_REPO_PARITY_REFS.slide.expectedCommit);
  assert.equal(report.slideHeadMatchesExpected, true);
  assert.equal(report.checkedVectors, 29);
  assert.equal(report.mismatches, 0);
  assert.equal(report.verdict, 1);

  // Also cross-verify Galerina's checked-int64-remainder.fungi agrees on I64_MIN % -1 refusal (-1)
  const remSrc = readFileSync(new URL("../../core/k3-widths/src/checked-int64-remainder.fungi", import.meta.url), "utf8");
  const { exports: remWasm } = await compile(remSrc, "checked-int64-remainder.fungi");
  assert.equal(remWasm.signedRemainder64Admission(I64_MIN, -1n), -1);
  const remVec = report.vectors.find((v) => v.label === "v2_i64_rem_min_neg1_overflow");
  assert.ok(remVec);
  assert.equal(remVec.v2cVerdict, -1);
  assert.equal(remVec.v2fVerdict, -1);
  assert.equal(remVec.galerinaVerdict, -1);
  assert.equal(remVec.matched, true);
});

test("live read-only M01-M20 cross-repo parity (Galerina <-> SLIDE <-> lyth-weaver) passes with 0 mismatches", async () => {
  const report = await verifyM01ToM20CrossRepoParity();
  assert.equal(report.wasmPinVerified, true);
  assert.equal(report.slidePresent, true);
  assert.equal(report.lythPresent, true);
  assert.equal(report.slideHead, CROSS_REPO_PARITY_REFS.slide.expectedCommit);
  assert.equal(report.lythHead, CROSS_REPO_PARITY_REFS.lythWeaver.expectedCommit);
  assert.equal(report.slideHeadMatchesExpected, true);
  assert.equal(report.lythHeadMatchesExpected, true);
  assert.equal(report.k3WireChecked, 4);
  assert.equal(report.mInvariantsChecked, 20);
  assert.equal(report.mDefinedCount, 4);
  assert.equal(report.mHonestUnknownCount, 16);
  assert.equal(report.behaviouralClosure, 1);
  assert.ok(report.liveCrossRepositoryChecks > 0);
  assert.equal(report.fullLifecycleParity, 0);
  for (const row of report.invariants) {
    assert.equal(row.localBehaviour, 1, row.code);
    assert.ok(row.localChecks > 0, row.code);
  }
  assert.equal(report.mismatches, 0);
  assert.equal(report.verdict, 1);

  // Negative controls for M03, M05, M08, and M01-M20 contradictions
  assert.equal(
    evaluateM03GenerationParityGate({ galerinaGen: 2, slideGen: 3, lythGen: 2, maxGen: 1024, ownerIssued: 1, evidenceComplete: 1 }),
    -1,
  );
  assert.equal(
    evaluateM03GenerationParityGate({ galerinaGen: 2147483647, slideGen: 2147483647, lythGen: 2147483647, maxGen: 2147483647, ownerIssued: 1, evidenceComplete: 1 }),
    -1,
  );
  assert.equal(
    evaluateM05SecretCustodyParityGate({ tracked: 0, copyBytes: 1, maxCopyBytes: 4096, consumerBounded: 1, evidenceComplete: 1 }),
    -1,
  );
  assert.equal(
    evaluateM08HandleRetentionParityGate({ retainedHandles: 1, maxRetainedHandles: 2, retainedBytes: 1024, maxRetainedBytes: 4096, quarantineCharged: -1, evidenceComplete: 1 }),
    -1,
  );
  assert.equal(
    evaluateM01ToM20InvariantParityGate({ invariantId: 3, galerinaVerdict: 1, slideVerdict: -1, lythVerdict: 1, predicateDefined: 1, evidenceComplete: 1 }),
    -1,
  );
  assert.equal(
    evaluateM01ToM20InvariantParityGate({ invariantId: 0, galerinaVerdict: 1, slideVerdict: 1, lythVerdict: 1, predicateDefined: 1, evidenceComplete: 1 }),
    -1,
  );
  assert.equal(
    evaluateM01ToM20InvariantParityGate({ invariantId: 21, galerinaVerdict: 1, slideVerdict: 1, lythVerdict: 1, predicateDefined: 1, evidenceComplete: 1 }),
    -1,
  );
  assert.equal(
    evaluateParitySuiteAdmissionGate({ allVectorsMatched: 1, slideRepoPresent: 1, lythRepoPresent: 1, wasmPinVerified: 0, upstreamDriftDetected: 0, evidenceComplete: 1 }),
    -1,
  );
});

test("graceful fallback preserves UNKNOWN (0) when sibling repos are absent", async () => {
  const missingRoot = join("Z:\\nonexistent-host-path-cross-repo-parity", "missing");
  const int64Fallback = await verifySlideInt64V2cV2fParity({ slideRoot: missingRoot });
  assert.equal(int64Fallback.slidePresent, false);
  assert.equal(int64Fallback.verdict, 0);
  assert.equal(int64Fallback.mismatches, 0);

  const mFallback = await verifyM01ToM20CrossRepoParity({ slideRoot: missingRoot, lythRoot: missingRoot });
  assert.equal(mFallback.slidePresent, false);
  assert.equal(mFallback.lythPresent, false);
  assert.equal(mFallback.verdict, 0);
  assert.equal(mFallback.mismatches, 0);
});

test("live-compiled WASM mutation suite kills 11/11 guard-bypass mutants", async () => {
  const baseSrc = readFileSync(new URL("../src/cross-repo-parity-gate.fungi", import.meta.url), "utf8");

  const mutants = [
    {
      name: "M01_bypass_wire_zero_refusal",
      find: "if wire == 0 { return -1 }",
      replace: "if wire == 0 { return 1 }",
      probe: (w) => assert.equal(parityK3WireDecodeGate(0, w), -1),
    },
    {
      name: "M02_bypass_number_carrier_refusal",
      find: "if isNumberCarrier == 1 { return -1 }",
      replace: "if isNumberCarrier == 1 { return 1 }",
      probe: (w) =>
        assert.equal(
          evaluateInt64CarrierGate({ isSigned64: 1, isUnsigned64: 0, isBigIntCarrier: 0, isNumberCarrier: 1, inRange: 1, evidenceComplete: 1 }, w),
          -1,
        ),
    },
    {
      name: "M03_bypass_silent_truncation_refusal",
      find: "if silentTruncationAttempted == 1 { return -1 }",
      replace: "if silentTruncationAttempted == 1 { return 1 }",
      probe: (w) =>
        assert.equal(
          evaluateInt64NarrowToI32Gate({ inI32Range: 1, silentTruncationAttempted: 1, evidenceComplete: 1 }, w),
          -1,
        ),
    },
    {
      name: "M04_bypass_checked_overflow_refusal",
      find: "if overflow == 1 { return -1 }",
      replace: "if overflow == 1 { return 1 }",
      probe: (w) =>
        assert.equal(
          evaluateInt64CheckedArithmeticGate({ opClass: 1, divByZero: 0, shiftOutOfRange: 0, overflow: 1, underflow: 0, silentWrapAttempted: 0, evidenceComplete: 1 }, w),
          -1,
        ),
    },
    {
      name: "M05_bypass_v2c_v2f_divergence_refusal",
      find: "if v2cVerdict != v2fVerdict { return -1 }",
      replace: "if v2cVerdict != v2fVerdict { return 1 }",
      probe: (w) =>
        assert.equal(
          evaluateInt64V2cV2fRouteParityGate({ v2cVerdict: 1, v2fVerdict: -1, galerinaVerdict: 1, valueMatch: 1, failureIdMatch: 1, zeroImportWasmVerified: 1, evidenceComplete: 1 }, w),
          -1,
        ),
    },
    {
      name: "M06_bypass_zero_import_wasm_refusal",
      find: "if zeroImportWasmVerified == -1 { return -1 }",
      replace: "if zeroImportWasmVerified == -1 { return 1 }",
      probe: (w) =>
        assert.equal(
          evaluateInt64V2cV2fRouteParityGate({ v2cVerdict: 1, v2fVerdict: 1, galerinaVerdict: 1, valueMatch: 1, failureIdMatch: 1, zeroImportWasmVerified: -1, evidenceComplete: 1 }, w),
          -1,
        ),
    },
    {
      name: "M07_bypass_m03_generation_mismatch_refusal",
      find: "if galerinaGen != slideGen { return -1 }",
      replace: "if galerinaGen != slideGen { return 1 }",
      probe: (w) =>
        assert.equal(
          evaluateM03GenerationParityGate({ galerinaGen: 2, slideGen: 3, lythGen: 2, maxGen: 1024, ownerIssued: 1, evidenceComplete: 1 }, w),
          -1,
        ),
    },
    {
      name: "M08_bypass_m05_untracked_copy_refusal",
      find: "if tracked == 0 && copyBytes > 0 { return -1 }",
      replace: "if tracked == 0 && copyBytes > 0 { return 1 }",
      probe: (w) =>
        assert.equal(
          evaluateM05SecretCustodyParityGate({ tracked: 0, copyBytes: 64, maxCopyBytes: 4096, consumerBounded: 1, evidenceComplete: 1 }, w),
          -1,
        ),
    },
    {
      name: "M09_bypass_m08_quarantine_uncharge_refusal",
      find: "if quarantineCharged == -1 { return -1 }",
      replace: "if quarantineCharged == -1 { return 1 }",
      probe: (w) =>
        assert.equal(
          evaluateM08HandleRetentionParityGate({ retainedHandles: 1, maxRetainedHandles: 2, retainedBytes: 1024, maxRetainedBytes: 4096, quarantineCharged: -1, evidenceComplete: 1 }, w),
          -1,
        ),
    },
    {
      name: "M10_bypass_m01_m20_contradiction_refusal",
      find: "if galerinaVerdict == 1 && slideVerdict == -1 { return -1 }",
      replace: "if galerinaVerdict == 1 && slideVerdict == -1 { return 1 }",
      probe: (w) =>
        assert.equal(
          evaluateM01ToM20InvariantParityGate({ invariantId: 3, galerinaVerdict: 1, slideVerdict: -1, lythVerdict: 1, predicateDefined: 1, evidenceComplete: 1 }, w),
          -1,
        ),
    },
    {
      name: "M11_bypass_wasm_pin_refusal",
      find: "if wasmPinVerified != 1 { return -1 }",
      replace: "if wasmPinVerified != 1 { return 1 }",
      probe: (w) =>
        assert.equal(
          evaluateParitySuiteAdmissionGate({ allVectorsMatched: 1, slideRepoPresent: 1, lythRepoPresent: 1, wasmPinVerified: 0, upstreamDriftDetected: 0, evidenceComplete: 1 }, w),
          -1,
        ),
    },
  ];

  let killed = 0;
  for (const m of mutants) {
    assert.ok(baseSrc.includes(m.find), "Mutant target missing: " + m.name);
    const mutatedSrc = baseSrc.replace(m.find, m.replace);
    const { exports: mutatedExports } = await compile(mutatedSrc, m.name + ".fungi");
    let failedAsExpected = false;
    try {
      m.probe(mutatedExports);
    } catch {
      failedAsExpected = true;
    }
    assert.equal(failedAsExpected, true, "Mutant survived: " + m.name);
    killed += 1;
  }
  assert.equal(killed, mutants.length);
});
