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
    ["compiler_diagnostics_policy", "compiler_effect_policy", "compiler_fixpoint_policy", "compiler_gir_lowering", "compiler_gir_policy", "compiler_governance_policy", "compiler_i32_range", "compiler_k3_verdict", "compiler_lexer_scan", "compiler_lexer_vocab", "compiler_parser_policy", "compiler_pipeline_policy", "compiler_syntax_safety", "compiler_type_policy", "compiler_value_state"],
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


test("Slice 1 lexer: compiler_lexer_vocab K3 limits, operators, symbols, and keyword tables", () => {
  const v = coreCompiler.wasmModules.lexerVocab;
  assert.equal(v.fileSizeLimitK3(0), 1);
  assert.equal(v.fileSizeLimitK3(10485760), 1);
  assert.equal(v.fileSizeLimitK3(10485761), -1);
  assert.equal(v.fileSizeLimitK3(-1), 0);

  assert.equal(v.lineLengthLimitK3(10000), 1);
  assert.equal(v.lineLengthLimitK3(10001), -1);
  assert.equal(v.lineLengthLimitK3(-1), 0);

  assert.equal(v.tokenBudgetK3(999999), 1);
  assert.equal(v.tokenBudgetK3(1000000), -1);
  assert.equal(v.tokenBudgetK3(-1), 0);

  assert.equal(v.tokenLengthLimitK3(10000), 1);
  assert.equal(v.tokenLengthLimitK3(10001), -1);
  assert.equal(v.tokenLengthLimitK3(-1), 0);

  assert.equal(v.diagnosticBudgetAction(0), 1);
  assert.equal(v.diagnosticBudgetAction(99), 1);
  assert.equal(v.diagnosticBudgetAction(100), 2);
  assert.equal(v.diagnosticBudgetAction(101), 0);
  assert.equal(v.diagnosticBudgetAction(-1), -1);

  assert.equal(v.genericDepthLimitK3(8), 1);
  assert.equal(v.genericDepthLimitK3(9), -1);
  assert.equal(v.genericDepthLimitK3(-1), 0);

  assert.equal(v.classifyTwoCharOp(45, 62), 1); // ->
  assert.equal(v.classifyTwoCharOp(61, 62), 2); // =>
  assert.equal(v.classifyTwoCharOp(46, 46), 9); // ..
  assert.equal(v.classifyTwoCharOp(43, 43), 0); // ++

  assert.equal(v.isBitwiseDisallowed(94), 1);  // ^
  assert.equal(v.isBitwiseDisallowed(126), 1); // ~
  assert.equal(v.isBitwiseDisallowed(43), 0);

  assert.equal(coreCompiler.V1_ACTIVE_KEYWORDS.size, 80);
  assert.equal(coreCompiler.V1_FUTURE_RESERVED.size, 15);
  assert.equal(coreCompiler.V1_DEPRECATED_RESERVED.size, 5);
  assert.equal(coreCompiler.V1_ACTIVE_KEYWORDS.has("flow"), true);
  assert.equal(coreCompiler.V1_FUTURE_RESERVED.has("async"), true);
  assert.equal(coreCompiler.V1_DEPRECATED_RESERVED.has("hot_reload"), true);
});

test("Slice 1 lexer: end-to-end lexing, flat-token-stream, and scratch-memory zero scrubbing", () => {
  const src = "\uFEFF@version 1\n;; gov\n/// doc\n//fungi: USES a\n/* block\nline */\npure flow f(x: Int) -> Int { let y = 0x1A + 1e-6; return y }\n";
  const res = coreCompiler.lex(src, "sample.fungi");
  assert.equal(res.diagnostics.length, 0);
  assert.equal(res.tokens[res.tokens.length - 1].kind, "eof");
  assert.equal(res.tokens.some((t) => t.kind === "govComment"), true);
  assert.equal(res.tokens.some((t) => t.kind === "docComment"), true);
  assert.equal(res.tokens.some((t) => t.kind === "genComment"), true);
  assert.equal(res.tokens.some((t) => t.kind === "comment"), true);

  const flat = coreCompiler.toFlatTokenStream(res.tokens, src.slice(1));
  assert.equal(coreCompiler.TOKEN_STRIDE, 4);
  assert.equal(flat.count, res.tokens.length);
  assert.equal(coreCompiler.tokenStreamKind(flat, 0), res.tokens[0].kindId);
  assert.equal(coreCompiler.tokenStreamStart(flat, 0), res.tokens[0].start);
  assert.equal(coreCompiler.tokenStreamEnd(flat, 0), res.tokens[0].end);
  assert.equal(coreCompiler.tokenStreamValue(flat, 0), "@");

  // Large >65536-unit scan to exercise two-level windowing + linear-memory growth
  const largeSrc = "// " + "a".repeat(80000) + "\nflow big() -> Int { return 1 }\n";
  const largeRes = coreCompiler.lex(largeSrc, "large.fungi");
  assert.equal(largeRes.tokens.some((t) => t.kind === "keyword" && t.value === "flow"), true);

  // Verify scratch memory is completely zero-scrubbed after lex() and admitSourceInput()
  coreCompiler.admitSourceInput("@version 1\nflow ok() -> Int { return 1 }\n");
  const scanMem = new Uint8Array(coreCompiler.wasmModules.lexerScan.memory.buffer);
  const vocabMem = new Uint8Array(coreCompiler.wasmModules.lexerVocab.memory.buffer);
  for (let i = 0; i < scanMem.length; i++) {
    assert.equal(scanMem[i], 0, "lexerScan linear memory must be zero-scrubbed at byte " + i);
  }
  for (let i = 0; i < vocabMem.length; i++) {
    assert.equal(vocabMem[i], 0, "lexerVocab linear memory must be zero-scrubbed at byte " + i);
  }
});

test("Slice 1 host hygiene: zero JS regexes, zero new Set/Map, and zero packages-ts imports in host/*.mjs", () => {
  const hostDir = path.join(PKG_ROOT, "host");
  const files = fs.readdirSync(hostDir).filter((f) => f.endsWith(".mjs"));
  for (const f of files) {
    const text = fs.readFileSync(path.join(hostDir, f), "utf8");
    assert.equal(text.includes("packages-ts"), false, f + " must not reference packages-ts");
    assert.equal(text.includes("new RegExp"), false, f + " must not use new RegExp");
    if (f !== "disposition.mjs") {
      assert.equal(text.includes("new Set("), false, f + " must not use new Set");
      assert.equal(text.includes("new Map("), false, f + " must not use new Map");
    }
    // Check for regex literals: strip line comments and verify no /.test( or /.exec( or .replace(/
    const noComments = text.split("\n").filter((l) => !l.trimStart().startsWith("//")).join("\n");
    assert.equal(noComments.includes("/.test("), false, f + " must not use regex literal .test()");
    assert.equal(noComments.includes("/.exec("), false, f + " must not use regex literal .exec()");
    assert.equal(noComments.includes(".replace(/"), false, f + " must not use regex literal .replace()");
  }
});


test("Slice 2 K3 verdicts: wire constants/codecs and Gate V3 verdict algebra", () => {
  assert.equal(coreCompiler.K3_WIRE_ADMIT, 1);
  assert.equal(coreCompiler.K3_WIRE_DENY, -1);
  assert.equal(coreCompiler.K3_WIRE_UNKNOWN, -128);
  assert.equal(coreCompiler.K3_BYTE_ADMIT, 0x01);
  assert.equal(coreCompiler.K3_BYTE_DENY, 0xff);
  assert.equal(coreCompiler.K3_BYTE_UNKNOWN, 0x80);

  // Wire codec fail-closed checks
  assert.equal(coreCompiler.k3ByteIsValid(0x01), true);
  assert.equal(coreCompiler.k3ByteIsValid(0xff), true);
  assert.equal(coreCompiler.k3ByteIsValid(0x80), true);
  assert.equal(coreCompiler.k3ByteIsValid(0x00), false);
  assert.equal(coreCompiler.k3ByteIsValid(0x42), false);
  assert.equal(coreCompiler.k3ByteToWire(0x01), 1);
  assert.equal(coreCompiler.k3ByteToWire(0xff), -1);
  assert.equal(coreCompiler.k3ByteToWire(0x80), -128);
  assert.equal(coreCompiler.k3ByteToWire(0x00), -128);
  assert.equal(coreCompiler.k3WireToByte(1), 0x01);
  assert.equal(coreCompiler.k3WireToByte(-1), 0xff);
  assert.equal(coreCompiler.k3WireToByte(-128), 0x80);
  assert.equal(coreCompiler.k3WireToByte(99), 0x80);
  assert.equal(coreCompiler.k3WireToK3(1), 1);
  assert.equal(coreCompiler.k3WireToK3(-1), -1);
  assert.equal(coreCompiler.k3WireToK3(-128), 0);

  // Full 3x3 vAnd truth table + empty fold + boundary collapse
  assert.equal(coreCompiler.vAnd("allow", "allow"), "allow");
  assert.equal(coreCompiler.vAnd("allow", "indeterminate"), "indeterminate");
  assert.equal(coreCompiler.vAnd("indeterminate", "allow"), "indeterminate");
  assert.equal(coreCompiler.vAnd("deny", "allow"), "deny");
  assert.equal(coreCompiler.vAnd("allow", "deny"), "deny");
  assert.equal(coreCompiler.vAnd("indeterminate", "deny"), "deny");
  assert.equal(coreCompiler.vAnd("bogus", "allow"), "deny");

  assert.equal(coreCompiler.foldVerdicts([]), "indeterminate");
  assert.equal(coreCompiler.foldVerdicts(["allow", "allow"]), "allow");
  assert.equal(coreCompiler.foldVerdicts(["allow", "indeterminate", "allow"]), "indeterminate");
  assert.equal(coreCompiler.foldVerdicts(["allow", "deny", "indeterminate"]), "deny");
  assert.equal(coreCompiler.foldVerdicts(["allow", "invalid"]), "deny");

  assert.equal(coreCompiler.verdictRankToK3("allow"), 1);
  assert.equal(coreCompiler.verdictRankToK3("indeterminate"), 0);
  assert.equal(coreCompiler.verdictRankToK3("deny"), -1);
  assert.equal(coreCompiler.verdictBoundaryCollapseK3("allow"), 1);
  assert.equal(coreCompiler.verdictBoundaryCollapseK3("indeterminate"), -1);
  assert.equal(coreCompiler.verdictBoundaryCollapseK3("deny"), -1);
  assert.equal(coreCompiler.verdictBoundaryCollapseK3("unknown"), 0);
});

test("Slice 2 effect policy: capability ontology, V_DPM bitmasks, admission, monotonicity, and effect-mask lattice", () => {
  assert.equal(coreCompiler.capabilityToBitmask("network.outbound"), 1);
  assert.equal(coreCompiler.capabilityToBitmask("storage.write"), 2);
  assert.equal(coreCompiler.capabilityToBitmask("audit.write"), 8);
  assert.equal(coreCompiler.capabilityToBitmask("payment.charge"), 1 << 20);
  assert.equal(coreCompiler.capabilityToBitmask("phi.write"), 1 << 23);
  assert.equal(coreCompiler.capabilityToBitmask("database.read"), 0);
  assert.equal(coreCompiler.capabilityToBitmask("ledger.mutate"), 0);
  assert.equal(coreCompiler.resolveCompositeBitmask("ledger.mutate"), 10);
  assert.equal(coreCompiler.resolveCompositeBitmask("unknown.cap"), 0);

  assert.equal(coreCompiler.normalizeCapability("db.read"), "database.read");
  assert.equal(coreCompiler.normalizeCapability("db.write"), "database.write");
  assert.equal(coreCompiler.normalizeCapability("filesystem.read"), "storage.read");
  assert.equal(coreCompiler.normalizeCapability("filesystem.write"), "storage.write");
  assert.equal(coreCompiler.normalizeCapability("time.read"), "clock.read");
  assert.equal(coreCompiler.normalizeCapability("network.outbound"), "network.outbound");
  assert.equal(coreCompiler.normalizeCapability(null), "");

  assert.equal(coreCompiler.isAdmissibleCapability("network.outbound"), true);
  assert.equal(coreCompiler.isAdmissibleCapability("db.write"), true);
  assert.equal(coreCompiler.isAdmissibleCapability("memory.alloc"), true);
  assert.equal(coreCompiler.isAdmissibleCapability("network.*"), false);
  assert.equal(coreCompiler.isAdmissibleCapability("evil.cap"), false);

  assert.equal(coreCompiler.isKnownEmergencySignal("invariant_failure"), true);
  assert.equal(coreCompiler.isKnownEmergencySignal("not_a_signal"), false);
  assert.equal(coreCompiler.normaliseFloor("execution"), "floor_1");
  assert.equal(coreCompiler.normaliseFloor("proof_zone"), "floor_3");
  assert.equal(coreCompiler.normaliseFloor("attestation"), "floor_4");
  assert.equal(coreCompiler.normaliseFloor("floor_2"), "floor_2");
  assert.equal(coreCompiler.normaliseFloor("custom"), "custom");

  assert.deepEqual(
    coreCompiler.validateTransitionMonotonicity({
      signal: "invariant_failure",
      deny: ["network.outbound", "ledger.mutate", "database.read"],
      quarantine: true,
      emergency: true,
    }),
    [],
  );
  const monoErrs = coreCompiler.validateTransitionMonotonicity({
    signal: "capability_denied",
    deny: ["network.outbound", "bogus.cap"],
    quarantine: false,
    emergency: true,
  });
  assert.equal(monoErrs.length, 1);
  assert.ok(monoErrs[0].includes("bogus.cap"));

  // Effect-mask lattice K3 checks
  assert.equal(coreCompiler.effectMaskSubsetK3(0, 0), 1);
  assert.equal(coreCompiler.effectMaskSubsetK3(10, 15), 1);
  assert.equal(coreCompiler.effectMaskSubsetK3(1 << 23, (1 << 23) | 1), 1);
  assert.equal(coreCompiler.effectMaskSubsetK3(1 << 23, 15), -1);
  assert.equal(coreCompiler.effectMaskSubsetK3(-1, 15), 0);
  assert.equal(coreCompiler.effectMaskMonotoneClearK3(15, 10), 1);
  assert.equal(coreCompiler.effectMaskMonotoneClearK3(10, 15), -1);
  assert.equal(coreCompiler.effectMaskMonotoneClearK3(-1, 0), 0);
});

test("Slice 2 governance policy: governance-mode ladder, governance-diff, security-policy, and scratch zero-scrubbing", () => {
  const mDefault = coreCompiler.resolveGovernanceMode({ effectFree: true, taintClean: true });
  assert.equal(mDefault.tier, "full");
  assert.equal(mDefault.effectiveMode, "full");

  const mAutoLean = coreCompiler.resolveGovernanceMode({ projectDefault: "auto", effectFree: true, taintClean: true });
  assert.equal(mAutoLean.tier, "lean");
  assert.equal(mAutoLean.optDownRejected, false);

  const mOptDown = coreCompiler.resolveGovernanceMode({ projectDefault: "full", flowRequest: "lean", effectFree: true, taintClean: true });
  assert.equal(mOptDown.tier, "full");
  assert.equal(mOptDown.optDownRejected, true);
  assert.equal(mOptDown.diagnostics.length, 1);
  assert.ok(mOptDown.diagnostics[0].startsWith("FUNGI-CONFIG-GOV-001"));

  const mLeanOverride = coreCompiler.resolveGovernanceMode({ projectDefault: "lean", flowRequest: "lean", effectFree: false, taintClean: true });
  assert.equal(mLeanOverride.tier, "full");
  assert.equal(mLeanOverride.diagnostics.length, 1);
  assert.ok(mLeanOverride.diagnostics[0].startsWith("FUNGI-CONFIG-GOV-002"));

  // Governance diff
  const d = coreCompiler.diffGovernance(
    [{ name: "a", qualifier: "pure", declaredEffects: [] }],
    [
      { name: "a", qualifier: "secure", declaredEffects: ["database.write"] },
      { name: "b", qualifier: "pure", declaredEffects: [] },
    ],
  );
  assert.equal(d.schemaVersion, "fungi.govdiff.v1");
  assert.equal(d.widensAuthority, true);
  assert.equal(d.changeClass, "expansion");
  assert.equal(d.added.length, 1);
  assert.equal(d.changed.length, 1);
  const rendered = coreCompiler.renderGovernanceDiff(d);
  assert.ok(rendered.includes("EXPANSION"));
  assert.ok(rendered.includes("+database.write"));

  // Security policy
  const pol = coreCompiler.parseNetworkDestinationPolicy([
    { value: "decl:allow host api.stripe.com" },
    { value: "decl:deny wildcard" },
    { value: "decl:deny private_ranges" },
  ]);
  assert.deepEqual(pol.allowedHosts, ["api.stripe.com"]);
  assert.equal(pol.denyWildcard, true);
  assert.equal(pol.denyPrivateRanges, true);
  assert.equal(coreCompiler.isHostAllowed("api.stripe.com", pol), true);
  assert.equal(coreCompiler.isHostAllowed("evil.com", pol), false);
  assert.equal(coreCompiler.isHostAllowed("any.com", { allowedHosts: [], denyWildcard: true, denyPrivateRanges: false }), false);
  assert.equal(coreCompiler.isHostAllowed("any.com", { allowedHosts: [], denyWildcard: false, denyPrivateRanges: false }), true);

  // Verify Slice 2 linear-memory scratch buffers are completely zero-scrubbed after all calls
  for (const modName of ["k3Verdict", "effectPolicy", "governancePolicy"]) {
    const mem = new Uint8Array(coreCompiler.wasmModules[modName].memory.buffer);
    for (let i = 0; i < mem.length; i++) {
      assert.equal(mem[i], 0, modName + " linear memory must be zero-scrubbed at byte " + i);
    }
  }
});

test("Slice 3 parser policy: K3 ceilings, @version header gate, Pratt precedence, NodeFlags, generic arity, and parseProgram parity", () => {
  const pp = coreCompiler.wasmModules.parserPolicy;
  assert.equal(coreCompiler.FUNGI_MIN_SUPPORTED_VERSION, 1);
  assert.equal(coreCompiler.FUNGI_CURRENT_VERSION, 1);
  assert.equal(coreCompiler.MAX_RECORD_FIELDS, 64);
  assert.equal(coreCompiler.MAX_REQUIREMENT_CONSTRAINTS, 64);

  // K3 ceiling gates
  assert.equal(pp.parseExprDepthGateK3(0), 1);
  assert.equal(pp.parseExprDepthGateK3(256), 1);
  assert.equal(pp.parseExprDepthGateK3(257), -1);
  assert.equal(pp.parseExprDepthGateK3(-1), 0);

  assert.equal(pp.recordFieldCountGateK3(64), 1);
  assert.equal(pp.recordFieldCountGateK3(65), -1);
  assert.equal(pp.recordFieldCountGateK3(-1), 0);

  assert.equal(pp.requirementConstraintCountGateK3(64), 1);
  assert.equal(pp.requirementConstraintCountGateK3(65), -1);
  assert.equal(pp.requirementMinimumGateK3(1), 1);
  assert.equal(pp.requirementMinimumGateK3(0), -1);
  assert.equal(pp.requirementMinimumGateK3(-1), 0);

  assert.equal(pp.requireArmsExhaustiveGateK3(1, 1, 0, 0, 0), 1);
  assert.equal(pp.requireArmsExhaustiveGateK3(1, 0, 0, 0, 0), -1);
  assert.equal(pp.requireArmsExhaustiveGateK3(1, 1, 1, 0, 0), -1);
  assert.equal(pp.requireArmsExhaustiveGateK3(1, 1, 0, 0, 1), -1);

  assert.equal(pp.typeRefTokenLengthGateK3(8192), 1);
  assert.equal(pp.typeRefTokenLengthGateK3(8193), -1);
  assert.equal(pp.typeRefDepthGateK3(64), 1);
  assert.equal(pp.typeRefDepthGateK3(65), -1);

  // NodeFlags bitmask algebra
  assert.equal(pp.nodeFlagsCompute(1, 1, 1, 1, 1, 1, 1, 1), 255);
  assert.equal(pp.nodeFlagsCompute(0, 0, 0, 0, 0, 0, 0, 0), 0);
  assert.equal(
    pp.nodeFlagsCompute(1, 0, 0, 1, 1, 1, 0, 1),
    coreCompiler.NodeFlags.HasContract |
      coreCompiler.NodeFlags.TensorCandidate |
      coreCompiler.NodeFlags.ReadonlyInputs |
      coreCompiler.NodeFlags.IsPure |
      coreCompiler.NodeFlags.HasPrivacy,
  );

  // Builtin generic argument kinds
  assert.equal(coreCompiler.genericArgumentKind("Brand", 0), "type");
  assert.equal(coreCompiler.genericArgumentKind("Brand", 1), "tag");
  assert.equal(coreCompiler.genericArgumentKind("Brand", 2), undefined);
  assert.equal(coreCompiler.genericArgumentKind("Tensor", 1), "shape");
  assert.equal(coreCompiler.genericArgumentKind("Matrix", 2), "dim");
  assert.equal(coreCompiler.genericArgumentKind("Money", 0), "tag");
  assert.equal(coreCompiler.genericArgumentKind("Embedding", 0), "dim");
  assert.equal(coreCompiler.genericArgumentKind("Option", 0), "type");
  assert.equal(coreCompiler.genericArgumentKind("Option", 1), undefined);
  assert.equal(coreCompiler.genericArgumentKind("CustomType", 0), "type");
  assert.equal(coreCompiler.genericArgumentKind("CustomType", -1), undefined);

  // @version header + parseProgram end-to-end
  const ok = coreCompiler.parseProgram(
    "@version 1\npure flow add(readonly a: Int, readonly b: Int) -> Int\ncontract {\n  intent { \"add\" }\n  effects {}\n}\n{\n  return a + b * 2\n}\n",
    "slice3.fungi",
    { requireVersionHeader: true },
  );
  assert.equal(ok.diagnostics.length, 0);
  assert.deepEqual(ok.versionHeader, { present: true, value: 1 });
  assert.equal(ok.flows.length, 1);
  assert.equal(ok.flows[0].name, "add");

  const badVer = coreCompiler.parseProgram("@version 2\npure flow f() -> Int { return 1 }\n", "bad.fungi", { requireVersionHeader: true });
  assert.equal(badVer.diagnostics.some((d) => d.code === "FUNGI-SYNTAX-014"), true);

  const missingVer = coreCompiler.parseProgram("pure flow f() -> Int { return 1 }\n", "missing.fungi", { requireVersionHeader: true });
  assert.equal(missingVer.diagnostics.some((d) => d.code === "FUNGI-SYNTAX-015"), true);

  const deepHostile = coreCompiler.parseProgram(
    "@version 1\npure flow f() -> Int { return " + "(".repeat(300) + "1" + ")".repeat(300) + " }\n",
    "deep.fungi",
  );
  assert.equal(deepHostile.diagnostics.some((d) => d.code === "FUNGI-PARSE-DEPTH-001"), true);
});

test("Slice 3 syntax safety: K3 gates, Tri/Bool/Decision enforcement, content blocks, secrets/dynamic code, and scratch zero-scrubbing", () => {
  const ss = coreCompiler.wasmModules.syntaxSafety;

  // K3 policy gates
  assert.equal(ss.triBranchConditionGateK3(2), -1);
  assert.equal(ss.triBranchConditionGateK3(1), 1);
  assert.equal(ss.implicitCoreConversionGateK3(2, 1), -1);
  assert.equal(ss.implicitCoreConversionGateK3(2, 3), -1);
  assert.equal(ss.implicitCoreConversionGateK3(3, 2), -1);
  assert.equal(ss.implicitCoreConversionGateK3(1, 1), 1);
  assert.equal(ss.implicitCoreConversionGateK3(0, 1), 0);

  assert.equal(ss.triMatchExhaustiveGateK3(7), 1);
  assert.equal(ss.triMatchExhaustiveGateK3(3), -1);
  assert.equal(ss.triMatchExhaustiveGateK3(8), 0);

  assert.equal(ss.mutInPureFlowGateK3(3), -1);
  assert.equal(ss.mutInPureFlowGateK3(1), 1);
  assert.equal(ss.rawPointerInScopeGateK3(6), 1);
  assert.equal(ss.rawPointerInScopeGateK3(8), 1);
  assert.equal(ss.rawPointerInScopeGateK3(1), -1);

  // Full validateCoreSyntaxSafety end-to-end checks
  const bad = coreCompiler.validateCoreSyntaxSafety({
    file: "unsafe.fungi",
    text: [
      "pure flow f(constructor: Tri) {",
      "  mut x = 1",
      "  if constructor {",
      "  }",
      "  let b: Bool = constructor",
      "  eval(\"1\")",
      "  api_key = \"sk-live-secret-999\"",
      "  let p = *ptr",
      "}",
      "var badVar = 1",
      "const badConst = 2",
      "unsafe block m1 {",
      "}",
      "xml <<XML",
      "<a/>",
      "XML",
    ].join("\n"),
  });
  assert.equal(bad.ok, false);
  const codes = bad.diagnostics.map((d) => d.code);
  for (const expected of [
    "FUNGI-BINDING-004",
    "FUNGI-SAFETY-001",
    "FUNGI-SAFETY-002",
    "FUNGI-SAFETY-005",
    "FUNGI-SAFETY-004",
    "FUNGI-RAWPTR-001",
    "FUNGI-SYNTAX-001",
    "FUNGI-SYNTAX-002",
    "FUNGI-MEMORY-008",
    "FUNGI-BLOCK-001",
  ]) {
    assert.ok(codes.includes(expected), "Expected diagnostic " + expected + " in " + JSON.stringify(codes));
  }

  // Verify Slice 3 linear-memory scratch buffers are completely zero-scrubbed after all calls
  for (const modName of ["parserPolicy", "syntaxSafety"]) {
    const mem = new Uint8Array(coreCompiler.wasmModules[modName].memory.buffer);
    for (let i = 0; i < mem.length; i++) {
      assert.equal(mem[i], 0, modName + " linear memory must be zero-scrubbed at byte " + i);
    }
  }
});

test("Slice 4 i32-range: checked arithmetic, K3 interval overflow checker, fix-edit gate, and scratch zero-scrubbing", () => {
  const ir = coreCompiler.wasmModules.i32Range;

  assert.equal(coreCompiler.I32_MIN, -2147483648);
  assert.equal(coreCompiler.I32_MAX, 2147483647);
  assert.equal(coreCompiler.i32AddChecked(coreCompiler.I32_MAX, 0), coreCompiler.I32_MAX);
  assert.equal(coreCompiler.i32AddChecked(coreCompiler.I32_MAX, 1), "IntegerOverflow");
  assert.equal(coreCompiler.i32AddChecked(coreCompiler.I32_MIN, -1), "IntegerOverflow");
  assert.equal(coreCompiler.i32SubChecked(coreCompiler.I32_MIN, 1), "IntegerOverflow");
  assert.equal(coreCompiler.i32SubChecked(coreCompiler.I32_MAX, -1), "IntegerOverflow");
  assert.equal(coreCompiler.i32MulChecked(46340, 46340), 2147395600);
  assert.equal(coreCompiler.i32MulChecked(46341, 46341), "IntegerOverflow");
  assert.equal(coreCompiler.i32MulChecked(coreCompiler.I32_MIN, -1), "IntegerOverflow");
  assert.equal(coreCompiler.i32DivChecked(coreCompiler.I32_MIN, -1), "IntegerOverflow");
  assert.equal(coreCompiler.i32DivChecked(10, 0), "DivisionByZero");
  assert.ok(Object.is(coreCompiler.i32DivChecked(-1, 2), 0));
  assert.equal(coreCompiler.i32ModChecked(10, 0), "DivisionByZero");
  assert.ok(Object.is(coreCompiler.i32ModChecked(coreCompiler.I32_MIN, -1), 0));
  assert.equal(coreCompiler.i32NegChecked(coreCompiler.I32_MIN), "IntegerOverflow");
  assert.equal(coreCompiler.i32AbsChecked(coreCompiler.I32_MIN), "IntegerOverflow");
  assert.equal(coreCompiler.i32FromIntegralChecked(Number.NaN), "IntegerOverflow");
  assert.equal(coreCompiler.i32FromIntegralChecked(2147483648), "IntegerOverflow");
  assert.equal(coreCompiler.i32FromIntegralChecked(-42), -42);
  assert.equal(coreCompiler.isI32Trap("IntegerOverflow"), true);
  assert.equal(coreCompiler.isI32Trap(42), false);

  assert.equal(coreCompiler.isInt32TypeName("Int"), true);
  assert.equal(coreCompiler.isInt32TypeName("Int32"), true);
  assert.equal(coreCompiler.isInt32TypeName("Int64"), false);
  assert.equal(coreCompiler.isInt32TypeName("__proto__"), false);

  // K3 interval checker end-to-end using Slice 3 WASM-backed parser
  const safeProg = coreCompiler.parseProgram(
    "@version 1\npure flow safeAdd(a: Int, b: Int) -> Int contract { effects {} } { if a < 0 { return 0 } if a > 1000 { return 0 } if b < 0 { return 0 } if b > 1000 { return 0 } return a + b }\n",
    "safe.fungi",
  );
  const safeRes = coreCompiler.checkI32OverflowRanges(safeProg.ast, { strictUnknownAsError: true });
  assert.equal(safeRes.diagnostics.length, 0);
  assert.equal(safeRes.analysisCoverage, "COMPLETE");

  const denyProg = coreCompiler.parseProgram(
    "@version 1\npure flow defOvf() -> Int contract { effects {} } { let x: Int = 2147483647 return x + 1 }\n",
    "deny.fungi",
  );
  const denyRes = coreCompiler.checkI32OverflowRanges(denyProg.ast);
  assert.equal(denyRes.definiteOverflowCount, 1);
  assert.equal(denyRes.diagnostics[0].code, coreCompiler.FUNGI_INT_OVF_DEFINITE);
  assert.equal(denyRes.diagnostics[0].severity, "error");
  assert.equal(denyRes.diagnostics[0].verdict, "DENY");

  const unkProg = coreCompiler.parseProgram(
    "@version 1\npure flow unkAdd(a: Int, b: Int) -> Int contract { effects {} } { return a + b }\n",
    "unk.fungi",
  );
  const unkWarn = coreCompiler.checkI32OverflowRanges(unkProg.ast);
  assert.equal(unkWarn.unprovenOverflowCount, 1);
  assert.equal(unkWarn.diagnostics[0].severity, "warning");
  const unkStrict = coreCompiler.checkI32OverflowRanges(unkProg.ast, { strictUnknownAsError: true });
  assert.equal(unkStrict.diagnostics[0].severity, "error");

  // Re-check-gated proposal applier & owner-approval skip
  const fixRes = coreCompiler.proposeOverflowAutoFix("let x = 1\n", denyRes.diagnostics, 1, () => 0);
  assert.equal(fixRes.skippedOwnerApprovalCount, 1);
  assert.equal(fixRes.outcome.accepted, false);

  assert.equal(ir.analysisCoverageK3(-1), -1);
  assert.equal(ir.repairProposalRequiresOwnerApproval(99), -1);

  const mem = new Uint8Array(ir.memory.buffer);
  for (let i = 0; i < mem.length; i++) {
    assert.equal(mem[i], 0, "i32Range linear memory must be zero-scrubbed at byte " + i);
  }
});

test("Slice 4 type-policy: TypeId resolution, qualifiers, EffectFlags BK-1 fail-closed, tensor & assignment checks, and scratch zero-scrubbing", () => {
  const tp = coreCompiler.wasmModules.typePolicy;

  for (const [name, id] of Object.entries(coreCompiler.TypeId)) {
    assert.equal(coreCompiler.resolveTypeId(name), id, "resolveTypeId(" + name + ")");
  }
  assert.equal(coreCompiler.resolveTypeId("protected String"), coreCompiler.TypeId.String);
  assert.equal(coreCompiler.resolveTypeId("redacted Array<Int>"), coreCompiler.TypeId.Array);
  assert.equal(coreCompiler.resolveTypeId("Tensor<Float32, [768]>"), coreCompiler.TypeId.Tensor);
  assert.equal(coreCompiler.resolveTypeId("__proto__"), coreCompiler.TypeId.Unknown);
  assert.equal(coreCompiler.resolveTypeId("constructor"), coreCompiler.TypeId.Unknown);

  assert.equal(coreCompiler.classifyGovernanceQualifier("protected Email"), "protected");
  assert.equal(coreCompiler.classifyGovernanceQualifier("redacted String"), "redacted");
  assert.equal(coreCompiler.classifyGovernanceQualifier("String"), undefined);

  const knownMask = coreCompiler.effectsToFlags(["database.read", "audit.write", "secret.read"]);
  assert.equal(coreCompiler.effectsSubset(coreCompiler.EffectFlags.DatabaseRead, knownMask), true);
  assert.equal(coreCompiler.effectsSubset(coreCompiler.EffectFlags.SecretAccess, knownMask), true);
  assert.equal(coreCompiler.effectsSubset(coreCompiler.EffectFlags.NetworkOutbound, knownMask), false);
  // BK-1 fail-closed sentinel for unmapped effect
  const unmappedMask = coreCompiler.effectsToFlags(["custom.unmapped.effect"]);
  assert.equal((unmappedMask & coreCompiler.EffectFlags.UnmappedEffect) !== 0, true);
  assert.equal(coreCompiler.effectsSubset(unmappedMask, knownMask), false);

  const t1 = coreCompiler.parseTensorType("Tensor<Float32, [Batch, 768]>");
  assert.deepEqual(t1, { elementType: "Float32", dimensions: ["dynamic", 768], valid: true });
  assert.equal(coreCompiler.tensorElementTypesCompatible("Float32", "Float32"), true);
  assert.equal(coreCompiler.tensorElementTypesCompatible("Float32", "Int8"), false);
  assert.equal(coreCompiler.tensorDimensionCountsCompatible([768], ["dynamic", 768]), false);
  assert.equal(coreCompiler.tensorDimensionCountsCompatible([768], [768]), true);

  assert.equal(coreCompiler.isAssignmentCompatible("Float64", "Int"), true);
  assert.equal(coreCompiler.isAssignmentCompatible("String", "Int"), false);
  assert.equal(coreCompiler.isAssignmentCompatible('Authority<"a">', 'Authority<"b">'), false);
  assert.equal(coreCompiler.isAssignmentCompatible('Authority<"a">', 'Authority<"a">'), true);
  assert.equal(coreCompiler.isAssignmentCompatible("Email", "protected Email"), true);

  const mem = new Uint8Array(tp.memory.buffer);
  for (let i = 0; i < mem.length; i++) {
    assert.equal(mem[i], 0, "typePolicy linear memory must be zero-scrubbed at byte " + i);
  }
});

test("Slice 4 value-state: sink matcher, PassportStage affine typestate, ValueStateFlags lattice, and scratch zero-scrubbing", () => {
  const vs = coreCompiler.wasmModules.valueState;

  // Exact + case-insensitive VD-1 sinks
  assert.equal(coreCompiler.getSinkRequirement("AuditLog.write")?.requiredState, "redacted");
  assert.equal(coreCompiler.getSinkRequirement("Shell.exec")?.requiredState, "validated");
  assert.equal(coreCompiler.getSinkRequirement("Database.write")?.match, "exact");
  // Pattern sinks (zero JS regexes)
  assert.equal(coreCompiler.getSinkRequirement("CustomerDB.insert")?.match, "pattern");
  assert.equal(coreCompiler.getSinkRequirement("database.selectAll")?.requiredState, "validated");
  assert.equal(coreCompiler.getSinkRequirement("https.post")?.requiredState, "validated");
  assert.equal(coreCompiler.getSinkRequirement("EmailService.sendReceipt")?.requiredState, "validated");
  assert.equal(coreCompiler.getSinkRequirement("StripePayment.charge")?.requiredState, "validated");
  assert.equal(coreCompiler.getSinkRequirement("Payment.charge"), undefined);
  assert.equal(coreCompiler.getSinkRequirement("classifierModel.classifyWithKey")?.requiredState, "validated");
  assert.equal(coreCompiler.getSinkRequirement("fs.writeFileSync")?.requiredState, "safe");
  assert.equal(coreCompiler.getSinkRequirement("File.writeText")?.requiredState, "safe");
  assert.equal(coreCompiler.getSinkRequirement("audit.log")?.requiredState, "redacted");
  assert.equal(coreCompiler.getSinkRequirement("SomethingRandom.noop"), undefined);
  assert.equal(coreCompiler.getSinkRequirement("__proto__"), undefined);

  // PassportStage affine typestate
  assert.equal(coreCompiler.classifyPassportGateStage("verify.token"), coreCompiler.PassportStage.Verified);
  assert.equal(coreCompiler.classifyPassportGateStage("Authorize"), coreCompiler.PassportStage.Authorized);
  assert.equal(coreCompiler.classifyPassportGateStage("seal.record"), coreCompiler.PassportStage.Sealed);
  assert.equal(coreCompiler.requiredPassportStage("response.body"), coreCompiler.PassportStage.Authorized);
  assert.equal(coreCompiler.requiredPassportStage("AuditLog.write"), coreCompiler.PassportStage.Sealed);
  assert.equal(coreCompiler.passportTransitionK3(0, 1, false), 1);
  assert.equal(coreCompiler.passportTransitionK3(0, 2, false), -1); // stage skip denied
  assert.equal(coreCompiler.passportTransitionK3(0, 1, true), -1);  // consume-once denied
  assert.equal(coreCompiler.passportSinkCheckK3(2, 2, false), 1);
  assert.equal(coreCompiler.passportSinkCheckK3(1, 2, false), -1);
  assert.equal(coreCompiler.passportSinkCheckK3(3, 2, true), -1);

  // ValueStateFlags lattice
  const F = coreCompiler.ValueStateFlags;
  assert.equal(coreCompiler.mergeValueStateFlags(F.Unsafe, F.Safe), F.Unsafe | F.Safe);
  assert.equal(coreCompiler.isUnsafeUngatedK3(F.Unsafe), -1);
  assert.equal(coreCompiler.isUnsafeUngatedK3(F.Unsafe | F.Safe), 1);
  assert.equal(coreCompiler.satisfiesSinkStateK3(F.Validated, "validated"), 1);
  assert.equal(coreCompiler.satisfiesSinkStateK3(F.Safe, "validated"), -1);
  assert.equal(coreCompiler.satisfiesSinkStateK3(F.Protected, "redacted"), -1);
  assert.equal(coreCompiler.satisfiesSinkStateK3(F.Protected | F.Redacted, "redacted"), 1);
  assert.equal(coreCompiler.satisfiesSinkStateK3(F.Secret, "redacted"), -1);
  assert.equal(coreCompiler.affineSecretLeaseVerdictK3(), -1);
  assert.equal(coreCompiler.declassifierShadowVerdictK3(true, false), -1);
  assert.equal(coreCompiler.declassifierShadowVerdictK3(false, false), 1);

  const mem = new Uint8Array(vs.memory.buffer);
  for (let i = 0; i < mem.length; i++) {
    assert.equal(mem[i], 0, "valueState linear memory must be zero-scrubbed at byte " + i);
  }
});


test("Slice 5 gir-policy & IR validation: BK-4/A4 schemaVersion gate, flow posture, emitExpr/emitGIR/computeGIRHash, fault-handler coercion, and scratch zero-scrubbing", () => {
  const gp = coreCompiler.wasmModules.girPolicy;

  // BK-4/A4 fail-closed schemaVersion gate
  assert.equal(coreCompiler.validateGirSchemaVersionK3("fungi.gir.v1"), 1);
  assert.equal(coreCompiler.validateGirSchemaVersionK3("fungi.gir.v2"), -1);
  assert.equal(coreCompiler.validateGirSchemaVersionK3("unknown"), -1);
  assert.equal(coreCompiler.validateGirSchemaVersionK3(""), 0);
  assert.equal(coreCompiler.validateGirSchemaVersionK3(undefined), 0);
  assert.doesNotThrow(() => coreCompiler.assertGirSchemaVersion("fungi.gir.v1", "test"));
  assert.throws(() => coreCompiler.assertGirSchemaVersion("fungi.gir.v2", "test"), /unsupported GIR schemaVersion/);
  assert.throws(() => coreCompiler.assertGirSchemaVersion(undefined, "test"), /MISSING GIR schemaVersion/);

  // Lowering schema versions
  assert.equal(coreCompiler.classifyLoweringSchemaVersion("fungi.gir.v1"), 1);
  assert.equal(coreCompiler.classifyLoweringSchemaVersion("fungi.lowering.v1"), 2);
  assert.equal(coreCompiler.classifyLoweringSchemaVersion("fungi.mono.v1"), 3);
  assert.equal(coreCompiler.classifyLoweringSchemaVersion("fungi.fusion.v1"), 4);
  assert.equal(coreCompiler.classifyLoweringSchemaVersion("fungi.wat.v1"), 5);
  assert.equal(coreCompiler.classifyLoweringSchemaVersion("fungi.gir.v2"), 0);

  // K3 effect envelope & G6 proof verdicts
  assert.equal(coreCompiler.girEffectEnvelopeK3(2, 0), 1);
  assert.equal(coreCompiler.girEffectEnvelopeK3(2, 1), -1);
  assert.equal(coreCompiler.girEffectEnvelopeK3(-1, 0), 0);
  assert.equal(coreCompiler.girEffectEnvelopeK3(1, 2), 0);
  assert.equal(coreCompiler.girProofVerdictK3(false, 0), 0);
  assert.equal(coreCompiler.girProofVerdictK3(true, 0), 1);
  assert.equal(coreCompiler.girProofVerdictK3(true, 2), -1);

  // WAT import string validation
  assert.equal(coreCompiler.validateWasmImportStringK3("env:db_read"), 1);
  assert.equal(coreCompiler.validateWasmImportStringK3("no_colon"), -1);
  assert.equal(coreCompiler.validateWasmImportStringK3(""), 0);
  assert.equal(coreCompiler.wasmImportStringToWATImport("env:db_read", "database.read").kind, "found");
  assert.equal(coreCompiler.wasmImportStringToWATImport("no_colon", "database.read").kind, "none");

  // Flow posture decoding & contradiction refusal
  assert.deepEqual(coreCompiler.decodeFlowDecl({ kind: "governedFlowDecl", value: "governed:floor_2:ns:sub:flow" }), { name: "ns:sub:flow", floor: "floor_2" });
  assert.equal(coreCompiler.decodeFlowPosture({ kind: "governedFlowDecl", value: "governed:floor_2:f", flags: coreCompiler.NodeFlags.IsSecure }), "secure");
  assert.equal(coreCompiler.decodeFlowPosture({ kind: "governedFlowDecl", value: "governed:floor_2:f", flags: 0 }), "guarded");
  assert.ok("error" in coreCompiler.decodeFlowPosture({ kind: "governedFlowDecl", value: "governed:floor_9:f", flags: coreCompiler.NodeFlags.IsSecure }));
  assert.ok("error" in coreCompiler.decodeFlowPosture({ kind: "pureFlowDecl", value: "f", flags: coreCompiler.NodeFlags.IsSecure }));

  // EFFECT_TO_CAPABILITY & prototype-pollution safety
  assert.equal(coreCompiler.EFFECT_TO_CAPABILITY.get("database.read"), "host.database.read");
  assert.equal(coreCompiler.EFFECT_TO_CAPABILITY.get("storage.write"), "host.filesystem.write");
  assert.equal(coreCompiler.EFFECT_TO_CAPABILITY.get("__proto__"), undefined);
  assert.equal(coreCompiler.EFFECT_TO_CAPABILITY.has("constructor"), false);

  // emitExpr & emitGIR & computeGIRHash & validateGirProgramInvariantsK3
  const rec = coreCompiler.emitExpr({
    kind: "callExpr",
    value: "#record",
    children: [{ kind: "identifier", value: "x", children: [{ kind: "numberLiteral", value: "42" }] }],
  });
  assert.equal(rec.kind, "recordLiteral");
  assert.equal(rec.fields[0].name, "x");
  assert.equal(rec.fields[0].value.kind, "numberLiteral");

  const src = [
    "@version 1",
    "pure flow embed(v: Tensor<Float32, [768]>) -> Int",
    "contract {",
    '  intent { "embed vector" }',
    "  effects {}",
    "}",
    "{",
    "  return 1",
    "}",
  ].join("\n");
  const parsed = coreCompiler.parseProgram(src, "embed.fungi", { requireVersionHeader: true });
  const emitted = coreCompiler.emitGIR(parsed.ast, parsed.flows, [{ flowName: "embed", observedEffects: [] }]);
  assert.equal(emitted.gir.schemaVersion, "fungi.gir.v1");
  assert.equal(coreCompiler.validateGirProgramInvariantsK3(emitted.gir), 1);
  assert.equal(coreCompiler.validateGirProgramInvariantsK3({ ...emitted.gir, schemaVersion: "fungi.gir.v2" }), -1);
  assert.equal(coreCompiler.validateGirProgramInvariantsK3({ ...emitted.gir, schemaVersion: undefined }), 0);
  assert.equal(emitted.gir.flows.length, 1);
  assert.equal(emitted.gir.flows[0].tensors[0].photonic_compatible, true);
  assert.deepEqual(emitted.gir.flows[0].target_affinity.suggested, ["photonic"]);
  assert.equal(emitted.gir.flows[0].typedArrayLoweringPlan.entries[0].jsTypedArray, "Float32Array");
  const h1 = coreCompiler.computeGIRHash(emitted.gir);
  const h2 = coreCompiler.computeGIRHash({ ...emitted.gir, generatedAt: "2099-01-01T00:00:00.000Z" });
  assert.equal(h1.startsWith("sha256:"), true);
  assert.equal(h1, h2);

  // Linear memory zero-scrubbing
  const mem = new Uint8Array(gp.memory.buffer);
  for (let i = 0; i < mem.length; i++) {
    assert.equal(mem[i], 0, "girPolicy linear memory must be zero-scrubbed at byte " + i);
  }
});

test("Slice 5 gir-lowering: Phase 21 lowering plans, 64-bit numeric lowering, and scratch zero-scrubbing", () => {
  const gl = coreCompiler.wasmModules.girLowering;

  // Phase 21A TypedArray lowering
  assert.equal(coreCompiler.ELEMENT_TYPE_TO_TYPED_ARRAY.get("Float32"), "Float32Array");
  assert.equal(coreCompiler.ELEMENT_TYPE_TO_TYPED_ARRAY.get("Int32"), "Int32Array");
  assert.equal(coreCompiler.ELEMENT_TYPE_TO_TYPED_ARRAY.get("__proto__"), undefined);
  const taPlan = coreCompiler.buildTypedArrayLoweringPlan({
    tensors: [
      { name: "a", elementType: "Float32", shape: "[768]" },
      { name: "b", elementType: "String", shape: "[4]" },
      { name: "c", elementType: "Int8", shape: "[16]" },
    ],
  });
  assert.equal(taPlan.schemaVersion, "fungi.lowering.v1");
  assert.equal(taPlan.entries.length, 2);
  assert.equal(taPlan.entries[0].jsTypedArray, "Float32Array");
  assert.equal(taPlan.entries[1].jsTypedArray, "Int8Array");

  // Phase 21A erasure & 21B monomorphisation
  assert.equal(coreCompiler.PRODUCTION_ERASURE.intentStrings, true);
  assert.equal(coreCompiler.DEV_ERASURE.intentStrings, false);
  const mono = coreCompiler.buildMonomorphisationPlan([
    { name: "id", qualifier: "generic" },
    { name: "add", qualifier: "pure" },
  ]);
  assert.equal(mono.schemaVersion, "fungi.mono.v1");
  assert.equal(mono.candidates.length, 1);
  assert.equal(mono.candidates[0].flowName, "id");

  // Phase 21C kernel fusion
  const fusion = coreCompiler.buildKernelFusionPlan([{ name: "embed" }], ["Tensor.add", "Tensor.relu", "Tensor.matmul", "Tensor.mul"]);
  assert.equal(fusion.schemaVersion, "fungi.fusion.v1");
  assert.equal(fusion.flowName, "embed");
  assert.equal(fusion.groups.length, 1);
  assert.equal(fusion.groups[0].fusedName, "fused_add_relu");

  // Phase 21D lazy iterator chain
  const chainOk = coreCompiler.buildLazyIteratorChain("xs", [
    { op: "filter", lambda: "x > 0", pure: true },
    { op: "map", lambda: "x * 2", pure: true },
  ]);
  assert.equal(chainOk.fusable, true);
  assert.equal(chainOk.estimatedAllocations, 0);
  const chainAlloc = coreCompiler.buildLazyIteratorChain("xs", [
    { op: "filter", lambda: "x > 0", pure: true },
    { op: "collect", lambda: "", pure: true },
  ]);
  assert.equal(chainAlloc.fusable, false);
  assert.equal(chainAlloc.estimatedAllocations, 1);

  // Numeric lowering (zero JS regexes)
  assert.equal(coreCompiler.numericBaseType("protected Int64"), "Int64");
  assert.equal(coreCompiler.numericBaseType("  redacted Tensor<Int64, [4]> "), "Tensor");
  assert.equal(coreCompiler.numericBaseType("unsafe safe Decimal"), "Decimal");
  assert.equal(coreCompiler.numericBaseType("123bad"), "");
  assert.equal(coreCompiler.parseI64Literal("-9223372036854775808"), coreCompiler.I64_MIN);
  assert.equal(coreCompiler.parseI64Literal("9223372036854775807"), coreCompiler.I64_MAX);
  assert.equal(coreCompiler.parseI64Literal("9223372036854775808"), "OutOfRange");
  assert.equal(coreCompiler.parseI64Literal("0x1_00"), 256n);
  assert.equal(coreCompiler.parseI64Literal("0b1010_0101"), 165n);
  assert.equal(coreCompiler.parseI64Literal("1.5"), "NotIntegral");
  assert.equal(coreCompiler.parseI64Literal("1e5"), "NotIntegral");
  assert.equal(coreCompiler.parseI64Literal("42abc"), "NotIntegral");
  assert.equal(coreCompiler.parseU64Literal("18446744073709551615"), coreCompiler.U64_MAX);
  assert.equal(coreCompiler.parseU64Literal("-1"), "OutOfRange");
  assert.equal(coreCompiler.parseU64Literal("-0"), 0n);
  assert.equal(coreCompiler.isI64LiteralError("OutOfRange"), true);
  assert.equal(coreCompiler.isI64LiteralError(42n), false);

  // Linear memory zero-scrubbing
  const mem = new Uint8Array(gl.memory.buffer);
  for (let i = 0; i < mem.length; i++) {
    assert.equal(mem[i], 0, "girLowering linear memory must be zero-scrubbed at byte " + i);
  }
});
