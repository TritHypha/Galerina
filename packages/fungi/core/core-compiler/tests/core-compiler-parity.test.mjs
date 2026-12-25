import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as coreCompiler from "../host/index.mjs";
import { buildAll } from "../wasm/build-wasm.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PKG_ROOT = path.resolve(HERE, "..");
const REPO_ROOT = path.resolve(PKG_ROOT, "..", "..", "..", "..");

function sha256(buf) {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

test("zero-import WASM binaries and SHA-256 build-manifest match build-wasm.mjs exactly", async () => {
  const manifest = await buildAll({ write: false });
  assert.equal(manifest.schema, "galerina.core-compiler.wasm-manifest.v1");
  assert.deepEqual(
    Object.keys(manifest.modules).sort(),
    ["compiler_diagnostics_policy", "compiler_fixpoint_policy", "compiler_pipeline_policy"],
  );

  for (const [relPath, meta] of Object.entries(manifest.artifacts)) {
    const absPath = path.join(PKG_ROOT, relPath);
    const buf = fs.readFileSync(absPath);
    assert.equal(buf.length, meta.bytes, relPath + " byte length mismatch");
    assert.equal(sha256(buf), meta.sha256, relPath + " sha256 mismatch");
    if (relPath.endsWith(".wasm")) {
      const mod = new WebAssembly.Module(buf);
      assert.equal(WebAssembly.Module.imports(mod).length, 0, relPath + " must have 0 imports");
    }
  }
});

test("K3 truth tables: compiler_pipeline_policy fails closed on out-of-domain inputs", () => {
  const p = coreCompiler.wasmModules.pipeline;
  assert.equal(p.conditionVerdictK3(1), 1);
  assert.equal(p.conditionVerdictK3(0), -1);
  assert.equal(p.conditionVerdictK3(2), 0);

  assert.equal(p.sourceAdmissionK3(1, 128, 1024), 1);
  assert.equal(p.sourceAdmissionK3(0, 128, 1024), -1);
  assert.equal(p.sourceAdmissionK3(1, 0, 1024), -1);
  assert.equal(p.sourceAdmissionK3(1, 2048, 1024), -1);
  assert.equal(p.sourceAdmissionK3(2, 128, 1024), 0);
  assert.equal(p.sourceAdmissionK3(1, -1, 1024), 0);
  assert.equal(p.sourceAdmissionK3(1, 10, 0), 0);

  assert.equal(p.stageSequenceOrderK3(1, 2), 1);
  assert.equal(p.stageSequenceOrderK3(3, 3), -1);
  assert.equal(p.stageSequenceOrderK3(5, 4), -1);
  assert.equal(p.stageSequenceOrderK3(0, 2), 0);
  assert.equal(p.stageSequenceOrderK3(1, 10), 0);

  assert.equal(p.pipelineAdmissionK3(1, 1, 1, 1, 1), 1);
  assert.equal(p.pipelineAdmissionK3(0, 1, 1, 1, 1), -1);
  assert.equal(p.pipelineAdmissionK3(1, 1, 1, 1, 0), -1);
  assert.equal(p.pipelineAdmissionK3(1, 2, 1, 1, 1), 0);

  assert.equal(p.backendTargetGateK3(1, 1), 1);
  assert.equal(p.backendTargetGateK3(2, 1), 1);
  assert.equal(p.backendTargetGateK3(3, 1), -1);
  assert.equal(p.backendTargetGateK3(4, 1), -1);
  assert.equal(p.backendTargetGateK3(3, 0), 1);
  assert.equal(p.backendTargetGateK3(5, 1), 0);

  assert.equal(p.zeroImportWasmGateK3(1, 0, 6), 1);
  assert.equal(p.zeroImportWasmGateK3(1, 1, 6), -1);
  assert.equal(p.zeroImportWasmGateK3(1, 0, 0), -1);
  assert.equal(p.zeroImportWasmGateK3(0, 0, 6), -1);
  assert.equal(p.zeroImportWasmGateK3(1, -1, 6), 0);

  assert.equal(p.strictCompilerFlagsK3(1, 1, 1, 1), 1);
  assert.equal(p.strictCompilerFlagsK3(1, 0, 1, 1), -1);
  assert.equal(p.strictCompilerFlagsK3(1, 1, 2, 1), 0);
});

test("K3 truth tables: compiler_diagnostics_policy fails closed on errors and warnings", () => {
  const d = coreCompiler.wasmModules.diagnostics;
  assert.equal(d.diagnosticSeverityClassK3(1), 1);
  assert.equal(d.diagnosticSeverityClassK3(2), 0);
  assert.equal(d.diagnosticSeverityClassK3(3), -1);
  assert.equal(d.diagnosticSeverityClassK3(9), 0);

  assert.equal(d.compilationDiagnosticVerdictK3(0, 0, 1), 1);
  assert.equal(d.compilationDiagnosticVerdictK3(0, 1, 1), -1);
  assert.equal(d.compilationDiagnosticVerdictK3(0, 1, 0), 1);
  assert.equal(d.compilationDiagnosticVerdictK3(1, 0, 0), -1);
  assert.equal(d.compilationDiagnosticVerdictK3(-1, 0, 1), 0);

  assert.equal(d.overflowGateK3(0, 0, 1), 1);
  assert.equal(d.overflowGateK3(0, 1, 1), -1);
  assert.equal(d.overflowGateK3(0, 1, 0), 1);
  assert.equal(d.overflowGateK3(1, 0, 0), -1);
  assert.equal(d.overflowGateK3(0, -1, 1), 0);

  assert.equal(d.pureFlowEffectGateK3(1, 0, 0), 1);
  assert.equal(d.pureFlowEffectGateK3(0, 0, 0), -1);
  assert.equal(d.pureFlowEffectGateK3(1, 1, 0), -1);
  assert.equal(d.pureFlowEffectGateK3(1, 0, 1), -1);
  assert.equal(d.pureFlowEffectGateK3(2, 0, 0), 0);

  assert.equal(d.governanceGateK3(0, 0, 1), 1);
  assert.equal(d.governanceGateK3(0, 1, 1), -1);
  assert.equal(d.governanceGateK3(0, 1, 0), 1);
  assert.equal(d.governanceGateK3(1, 0, 0), -1);
  assert.equal(d.governanceGateK3(0, 0, 2), 0);
});

test("K3 truth tables: compiler_fixpoint_policy enforces RD-0528 & Stage 0 Decision 2", () => {
  const f = coreCompiler.wasmModules.fixpoint;
  assert.equal(f.rd0528Tier1AuthorityGateK3(7, 7, 1, 1, 1), 1);
  assert.equal(f.rd0528Tier1AuthorityGateK3(6, 7, 1, 1, 1), -1);
  assert.equal(f.rd0528Tier1AuthorityGateK3(7, 7, 0, 1, 1), -1);
  assert.equal(f.rd0528Tier1AuthorityGateK3(8, 7, 1, 1, 1), 0);

  assert.equal(f.rd0528Tier2RetirementGateK3(1, 1, 1, 1), 1);
  assert.equal(f.rd0528Tier2RetirementGateK3(1, 0, 1, 0), -1);
  assert.equal(f.rd0528Tier2RetirementGateK3(1, 0, 1, 2), 0);

  assert.equal(f.boundedTcbFloorDispositionK3(1, 0), -1);
  assert.equal(f.boundedTcbFloorDispositionK3(1, 1), 1);
  assert.equal(f.boundedTcbFloorDispositionK3(0, 0), 1);
  assert.equal(f.boundedTcbFloorDispositionK3(2, 0), 0);

  assert.equal(f.fileDispositionGateK3(1, 0, 0, 0, 0, 0), -1);
  assert.equal(f.fileDispositionGateK3(1, 0, 0, 0, 1, 0), 1);
  assert.equal(f.fileDispositionGateK3(0, 1, 0, 0, 0, 0), -1);
  assert.equal(f.fileDispositionGateK3(0, 1, 0, 0, 0, 1), 1);
  assert.equal(f.fileDispositionGateK3(0, 0, 1, 0, 0, 0), -1);
  assert.equal(f.fileDispositionGateK3(0, 0, 0, 1, 0, 0), -1);
  assert.equal(f.fileDispositionGateK3(0, 0, 0, 0, 0, 0), 1);

  assert.equal(f.packageArchiveEligibilityK3(0, 0, 0, 0, 1), 1);
  assert.equal(f.packageArchiveEligibilityK3(1, 0, 0, 0, 1), -1);
  assert.equal(f.packageArchiveEligibilityK3(0, 1, 0, 0, 1), -1);
  assert.equal(f.packageArchiveEligibilityK3(0, 0, 1, 0, 1), -1);
  assert.equal(f.packageArchiveEligibilityK3(0, 0, 0, 1, 1), -1);
  assert.equal(f.packageArchiveEligibilityK3(0, 0, 0, 0, 0), -1);
});

test("differential parity: host adapter policies match RD-0528 and compiler expectations", () => {
  assert.equal(coreCompiler.admitSourceInput('@version 1\npure flow f() -> Int { return 1 }').ok, true);
  assert.equal(coreCompiler.admitSourceInput("pure flow f() -> Int { return 1 }").ok, false);
  assert.equal(coreCompiler.gateBackendTarget("wasm-standalone", { strictProduction: true }).ok, true);
  assert.equal(coreCompiler.gateBackendTarget("interpreter", { strictProduction: true }).ok, false);
  assert.equal(coreCompiler.evaluateDiagnostics([{ severity: "info" }]).ok, true);
  assert.equal(coreCompiler.evaluateDiagnostics([{ severity: "warning" }], { strictWarningsAsErrors: true }).ok, false);
  assert.equal(coreCompiler.evaluateDiagnostics([{ severity: "error" }]).ok, false);

  const rd = coreCompiler.evaluateRd0528Retirement({
    stagesCheckClean: 7,
    totalCanonicalStages: 7,
    r3ParityHolds: true,
    mutationKillHolds: true,
    functionalOracleHolds: true,
    bootstrapSeedReady: false,
    bakeWindowComplete: false,
  });
  assert.equal(rd.tier1Authoritative, true);
  assert.equal(rd.tier2Retirable, false);
});

test("compiler-disposition.json deterministically covers all 153 compiler-core and 26 bounded-TCB floor files", () => {
  const verified = coreCompiler.writeOrVerifyDisposition({ write: false, repoRoot: REPO_ROOT });
  const retirement = JSON.parse(
    fs.readFileSync(path.join(REPO_ROOT, "build", "retirement", "retirement.json"), "utf8"),
  );

  assert.equal(verified.counts.compilerCoreFiles, 153);
  assert.equal(verified.counts.compilerCoreFiles, retirement.totals.compilerCore);
  assert.equal(verified.counts.compilerTwinnedFiles, 8);
  assert.equal(verified.counts.boundedTcbFloorFiles, 26);
  assert.equal(verified.counts.boundedTcbFloorFiles, retirement.totals.floor);
  assert.equal(verified.counts.boundedTcbTwinnedFiles, 1);
  assert.equal(verified.rd0528.canonicalAuthoritativeStages, 7);
  assert.equal(verified.rd0528.tier1AuthorityVerdict, 1);
  assert.equal(verified.rd0528.tier2FullRetirementVerdict, -1);

  assert.ok(verified.compilerCoreFiles.every((f) => f.disposition === "MUST_STAY_COMPILER_BOOTSTRAP" && f.verdict === -1));
  assert.ok(verified.boundedTcbFloorFiles.every((f) => f.disposition === "MUST_STAY_BOUNDED_TCB_FLOOR" && f.verdict === -1));
  assert.equal(verified.counts.mustStayPackages + verified.counts.archivablePackages, verified.counts.totalLegacyPackages);
  assert.equal(verified.counts.mustStayPackages, 12);
  assert.equal(verified.counts.archivablePackages, 89);
});

test("zero legacy packages-ts/ imports or references inside host/*.mjs", () => {
  const hostDir = path.join(PKG_ROOT, "host");
  const forbidden = ["packages", "ts/"].join("-");
  for (const name of fs.readdirSync(hostDir)) {
    if (!name.endsWith(".mjs")) continue;
    const text = fs.readFileSync(path.join(hostDir, name), "utf8");
    assert.equal(text.includes(forbidden), false, "host/" + name + " must not reference " + forbidden);
  }
});

test("freshness-audit parity: Audit #07 narrowing, linear must-close, custody binding, standalone serve, and route size limits", () => {
  const d = coreCompiler.wasmModules.diagnostics;
  const p = coreCompiler.wasmModules.pipeline;

  // typeMismatchSiteK3
  for (const s of [1, 2, 3]) {
    assert.equal(d.typeMismatchSiteK3(s, 0), 1);
    assert.equal(d.typeMismatchSiteK3(s, 1), -1);
  }
  assert.equal(d.typeMismatchSiteK3(0, 0), 0);
  assert.equal(d.typeMismatchSiteK3(4, 1), 0);
  assert.equal(d.typeMismatchSiteK3(1, 2), 0);

  // linearTypeCloseGateK3
  assert.equal(d.linearTypeCloseGateK3(0, 0, 0, 0), 1);
  assert.equal(d.linearTypeCloseGateK3(1, 1, 1, 0), 1);
  assert.equal(d.linearTypeCloseGateK3(1, 0, 1, 0), -1);
  assert.equal(d.linearTypeCloseGateK3(1, 1, 0, 0), -1);
  assert.equal(d.linearTypeCloseGateK3(1, 1, 1, 1), -1);
  assert.equal(d.linearTypeCloseGateK3(2, 1, 1, 0), 0);

  // proofObligationCustodyGateK3
  assert.equal(d.proofObligationCustodyGateK3(1, 1, 0), 1);
  assert.equal(d.proofObligationCustodyGateK3(0, 1, 0), -1);
  assert.equal(d.proofObligationCustodyGateK3(1, 0, 0), -1);
  assert.equal(d.proofObligationCustodyGateK3(1, 1, 1), -1);
  assert.equal(d.proofObligationCustodyGateK3(1, 2, 0), 0);

  // standaloneServeHandlerGateK3
  assert.equal(p.standaloneServeHandlerGateK3(0, 0, 1), 1);
  assert.equal(p.standaloneServeHandlerGateK3(1, 0, 1), -1);
  assert.equal(p.standaloneServeHandlerGateK3(0, 1, 1), -1);
  assert.equal(p.standaloneServeHandlerGateK3(0, 0, 0), -1);
  assert.equal(p.standaloneServeHandlerGateK3(0, 2, 1), 0);

  // routeRequestSizeLimitK3
  assert.equal(p.routeRequestSizeLimitK3(1, 1024, 65536), 1);
  assert.equal(p.routeRequestSizeLimitK3(1, 65536, 65536), 1);
  assert.equal(p.routeRequestSizeLimitK3(1, 65537, 65536), -1);
  assert.equal(p.routeRequestSizeLimitK3(1, 0, 65536), -1);
  assert.equal(p.routeRequestSizeLimitK3(0, 1024, 65536), -1);
  assert.equal(p.routeRequestSizeLimitK3(1, -1, 65536), 0);
  assert.equal(p.routeRequestSizeLimitK3(1, 1024, 0), 0);
});
