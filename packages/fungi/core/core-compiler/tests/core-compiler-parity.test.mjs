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
    ["compiler_diagnostics_policy", "compiler_driver_policy", "compiler_effect_policy", "compiler_fixpoint_policy", "compiler_gir_lowering", "compiler_gir_policy", "compiler_gir_v2_policy", "compiler_governance_policy", "compiler_i32_range", "compiler_interpreter_ops", "compiler_k3_verdict", "compiler_lexer_scan", "compiler_lexer_vocab", "compiler_parser_policy", "compiler_pipeline_policy", "compiler_runtime_policy", "compiler_self_hosted_fixpoint", "compiler_syntax_safety", "compiler_termination_branch_policy", "compiler_type_policy",
    "compiler_v2_aot_policy", "compiler_v2_lowering_policy", "compiler_v2_memory_link_policy", "compiler_v2_pq_thermal_policy", "compiler_value_state", "compiler_wasm_encode", "compiler_wat_policy"],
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
  const emitted = coreCompiler.emitVerifiedUnoptimizedGIR(parsed.ast, parsed.flows, [{ flowName: "embed", observedEffects: [] }]);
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

test("Stage 2 Slice 6: compiler_wat_policy WASM + wat-policy.mjs type mapping, ops, stack-type, arena, and lowered-exit K3", () => {
  const wp = coreCompiler.wasmModules.watPolicy;

  // galerinaTypeToWAT & BK-2 fail-closed
  assert.equal(coreCompiler.galerinaTypeToWAT("Int"), "i32");
  assert.equal(coreCompiler.galerinaTypeToWAT("Bool"), "i32");
  assert.equal(coreCompiler.galerinaTypeToWAT("Decimal"), "i32");
  assert.equal(coreCompiler.galerinaTypeToWAT("Int64"), "i64");
  assert.equal(coreCompiler.galerinaTypeToWAT("UInt64"), "i64");
  assert.equal(coreCompiler.galerinaTypeToWAT("Float"), "f64");
  assert.equal(coreCompiler.galerinaTypeToWAT("Float64"), "f64");
  assert.equal(coreCompiler.galerinaTypeToWAT("Double"), "f64");
  assert.equal(coreCompiler.galerinaTypeToWAT("Float32"), "f64");
  assert.equal(coreCompiler.galerinaTypeToWAT("Float16"), "f64");
  assert.equal(coreCompiler.galerinaTypeToWAT("MyRecord"), "i32");
  assert.throws(() => coreCompiler.galerinaTypeToWAT(""), /BK-2/);
  assert.throws(() => coreCompiler.galerinaTypeToWAT("   "), /BK-2/);
  assert.throws(() => coreCompiler.galerinaTypeToWAT("123Bad"), /BK-2/);

  // Type families & record field admission
  assert.equal(coreCompiler.is64BitWatType("Int64"), true);
  assert.equal(coreCompiler.is64BitWatType("UInt64"), true);
  assert.equal(coreCompiler.is64BitWatType("Int"), false);
  assert.equal(coreCompiler.isMoneyWatType("Money"), true);
  assert.equal(coreCompiler.isMoneyWatType("Money<GBP>"), true);
  assert.equal(coreCompiler.isMoneyWatType("MoneyBag"), false);
  assert.equal(coreCompiler.isWATRecordFieldTypeSupported("Int"), true);
  assert.equal(coreCompiler.isWATRecordFieldTypeSupported("Float32"), true);
  assert.equal(coreCompiler.isWATRecordFieldTypeSupported("Float16"), false);

  // Binary operator lowering across i32 / f64 / i64 / u64 families
  assert.equal(coreCompiler.binaryOpToWatInstruction("+", 0), "call $fungi_checked_add_i32");
  assert.equal(coreCompiler.binaryOpToWatInstruction("/", 0), "i32.div_s");
  assert.equal(coreCompiler.binaryOpToWatInstruction("+", 1), "f64.add");
  assert.equal(coreCompiler.binaryOpToWatInstruction("%", 1), undefined);
  assert.equal(coreCompiler.binaryOpToWatInstruction("<", 2), "i64.lt_s");
  assert.equal(coreCompiler.binaryOpToWatInstruction("<", 3), "i64.lt_u");
  assert.equal(coreCompiler.binaryOpToWatInstruction("&&", 0), undefined);

  // Zero-regex watStackType
  assert.equal(coreCompiler.watStackType("(call $fungi_checked_add_i64 (local.get $a) (local.get $b))"), "i64");
  assert.equal(coreCompiler.watStackType("(call $fungi_checked_mul_u64 (local.get $a) (local.get $b))"), "i64");
  assert.equal(coreCompiler.watStackType("(call $fungi_slice_read_i64 (i32.const 0))"), "i64");
  assert.equal(coreCompiler.watStackType("(call $fungi_assert_finite_f64 (f64.const 1))"), "f64");
  assert.equal(coreCompiler.watStackType("(call $fungi_round_f32 (f64.const 1.5))"), "f64");
  assert.equal(coreCompiler.watStackType("(call $fungi_round_f16 (f64.const 1.5))"), "f64");
  assert.equal(coreCompiler.watStackType("(f64.promote_f32 (f32.const 1))"), "f64");
  assert.equal(coreCompiler.watStackType("(call $host___option_value_f64_v2 (i32.const 1))"), "f64");
  assert.equal(coreCompiler.watStackType("(call $host___unwrap_or_f64_v2 (i32.const 1) (f64.const 0))"), "f64");
  assert.equal(coreCompiler.watStackType("  (f64.add (f64.const 1) (f64.const 2))"), "f64");
  assert.equal(coreCompiler.watStackType("(f64.lt (f64.const 1) (f64.const 2))"), "i32");
  assert.equal(coreCompiler.watStackType("(f32.load (i32.const 0))"), "f32");
  assert.equal(coreCompiler.watStackType("(i64.const 42)"), "i64");
  assert.equal(coreCompiler.watStackType("(i64.eq (i64.const 1) (i64.const 1))"), "i32");
  assert.equal(coreCompiler.watStackType("(local.get $x)"), "i32");

  // Trap reasons & narrow rounding
  assert.equal(coreCompiler.decodeI32TrapReason(0), "none");
  assert.equal(coreCompiler.decodeI32TrapReason(1), "i32_add_overflow");
  assert.equal(coreCompiler.decodeI32TrapReason(4), "i32_neg_overflow");
  assert.equal(coreCompiler.decodeI32TrapReason(99), "unknown_trap_99");
  assert.equal(coreCompiler.emitNarrowRound(16, "(f64.const 1)"), "(call $fungi_round_f16 (f64.const 1))");
  assert.equal(coreCompiler.emitNarrowRound(32, "(f64.const 1)"), "(call $fungi_round_f32 (f64.const 1))");
  assert.throws(() => coreCompiler.emitNarrowRound(64, "(f64.const 1)"), RangeError);

  // Synthetic param collision & lowered-exit K3 gate
  assert.equal(coreCompiler.isSyntheticParamName("p0"), true);
  assert.equal(coreCompiler.isSyntheticParamName("p12"), true);
  assert.equal(coreCompiler.isSyntheticParamName("pos"), false);
  assert.equal(coreCompiler.isSyntheticParamName("p"), false);

  assert.equal(coreCompiler.verifyLoweredExitK3({
    hasSingleExitBlock: true, hasReturnOrBr: true, hasParamCollision: false, hasUnadmittedWhere: false, schemaVerdictK3: 1,
  }), 1);
  assert.equal(coreCompiler.verifyLoweredExitK3({
    hasSingleExitBlock: true, hasReturnOrBr: true, hasParamCollision: true, hasUnadmittedWhere: false, schemaVerdictK3: 1,
  }), -1);
  assert.equal(coreCompiler.verifyLoweredExitK3({
    hasSingleExitBlock: true, hasReturnOrBr: true, hasParamCollision: false, hasUnadmittedWhere: true, schemaVerdictK3: 1,
  }), -1);
  assert.equal(coreCompiler.verifyLoweredExitK3({
    hasSingleExitBlock: true, hasReturnOrBr: true, hasParamCollision: false, hasUnadmittedWhere: false, schemaVerdictK3: 0,
  }), 0);
  assert.equal(wp.verifyLoweredExitK3(2, 1, 0, 0, 1), 0);

  // Arena pages, offset alignment, and string interning (null-prototype)
  assert.equal(coreCompiler.deriveArenaPages(1), 16);
  assert.equal(coreCompiler.deriveArenaPages(0.05), 2);
  assert.equal(coreCompiler.deriveArenaPages(500), 2048);
  assert.equal(coreCompiler.checkAlignedArenaOffsetK3(65536), 1);
  assert.equal(coreCompiler.checkAlignedArenaOffsetK3(65538), -1);
  assert.equal(coreCompiler.checkAlignedArenaOffsetK3(4), -1);

  coreCompiler.resetStringTable();
  assert.equal(coreCompiler.internString(""), 0);
  assert.equal(coreCompiler.internString("constructor"), 1);
  assert.equal(coreCompiler.internString("__proto__"), 2);
  assert.equal(coreCompiler.internString("constructor"), 1);
  assert.equal(coreCompiler.getInternedStrings().length, 3);
  coreCompiler.resetStringTable();

  // Linear memory zero-scrubbing
  const mem = new Uint8Array(wp.memory.buffer);
  for (let i = 0; i < mem.length; i++) {
    assert.equal(mem[i], 0, "watPolicy linear memory must be zero-scrubbed at byte " + i);
  }
});

test("Stage 2 Slice 6: compiler_wasm_encode WASM + wasm-encode.mjs LEB128, binary structure, zero-import check, and assembleWAT", async () => {
  const we = coreCompiler.wasmModules.wasmEncode;

  // Value type bytes & section/export K3 validation
  assert.equal(coreCompiler.watTypeToByteStrict("i32"), 0x7f);
  assert.equal(coreCompiler.watTypeToByteStrict("i64"), 0x7e);
  assert.equal(coreCompiler.watTypeToByteStrict("f32"), 0x7d);
  assert.equal(coreCompiler.watTypeToByteStrict("f64"), 0x7c);
  assert.equal(coreCompiler.watTypeToByteStrict("externref"), 0x6f);
  assert.equal(coreCompiler.watTypeToByteStrict("funcref"), 0x70);
  assert.equal(coreCompiler.watTypeToByteStrict("v128"), -1);
  assert.equal(coreCompiler.wasmSectionIdValidK3(0), 1);
  assert.equal(coreCompiler.wasmSectionIdValidK3(12), 1);
  assert.equal(coreCompiler.wasmSectionIdValidK3(13), -1);
  assert.equal(coreCompiler.wasmExportKindValidK3(0), 1);
  assert.equal(coreCompiler.wasmExportKindValidK3(4), -1);

  // Unsigned LEB128 boundaries
  assert.deepEqual(coreCompiler.encodeUleb128(0), [0x00]);
  assert.deepEqual(coreCompiler.encodeUleb128(127), [0x7f]);
  assert.deepEqual(coreCompiler.encodeUleb128(128), [0x80, 0x01]);
  assert.deepEqual(coreCompiler.encodeUleb128(2048), [0x80, 0x10]);
  assert.deepEqual(coreCompiler.encodeUleb128(16384), [0x80, 0x80, 0x01]);
  assert.deepEqual(coreCompiler.encodeUleb128(2147483647), [0xff, 0xff, 0xff, 0xff, 0x07]);
  assert.throws(() => coreCompiler.encodeUleb128(-1), RangeError);

  // Signed LEB128 boundaries (including INT32_MIN and INT32_MAX)
  assert.deepEqual(coreCompiler.encodeSleb128(0), [0x00]);
  assert.deepEqual(coreCompiler.encodeSleb128(63), [0x3f]);
  assert.deepEqual(coreCompiler.encodeSleb128(64), [0xc0, 0x00]);
  assert.deepEqual(coreCompiler.encodeSleb128(-1), [0x7f]);
  assert.deepEqual(coreCompiler.encodeSleb128(-64), [0x40]);
  assert.deepEqual(coreCompiler.encodeSleb128(-65), [0xbf, 0x7f]);
  assert.deepEqual(coreCompiler.encodeSleb128(-2147483648), [0x80, 0x80, 0x80, 0x80, 0x78]);
  assert.deepEqual(coreCompiler.encodeSleb128(2147483647), [0xff, 0xff, 0xff, 0xff, 0x07]);

  // Structural & zero-import validation across all 17 core-compiler WASM modules
  const manifest = JSON.parse(fs.readFileSync(path.join(PKG_ROOT, "wasm", "build-manifest.json"), "utf8"));
  for (const name of Object.keys(manifest.modules)) {
    const bin = new Uint8Array(fs.readFileSync(path.join(PKG_ROOT, "wasm", name + ".wasm")));
    assert.equal(coreCompiler.validateWasmHeaderK3(bin), 1, name + " header invalid");
    assert.equal(coreCompiler.validateWasmBinaryStructureK3(bin), 1, name + " structure invalid");
    assert.equal(coreCompiler.countWasmImports(bin), 0, name + " must report 0 imports");
  }

  // Malformed binary rejection (bad magic, truncated section, out-of-order section)
  assert.equal(coreCompiler.validateWasmBinaryStructureK3(new Uint8Array([0, 97, 115, 109, 1, 0, 0])), -1);
  assert.equal(coreCompiler.validateWasmBinaryStructureK3(new Uint8Array([0, 97, 115, 109, 2, 0, 0, 0])), -1);
  assert.equal(coreCompiler.validateWasmBinaryStructureK3(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 0])), -1);
  assert.equal(coreCompiler.validateWasmBinaryStructureK3(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 3, 0, 1, 0])), -1);
  // Valid binary with 1 import in section 2
  const withImport = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 2, 2, 1, 0]);
  assert.equal(coreCompiler.validateWasmBinaryStructureK3(withImport), 1);
  assert.equal(coreCompiler.countWasmImports(withImport), 1);

  // Zero-regex comment stripping, A2 callee check, loop-fuel injection, encodeMinimalWASM & assembleWAT
  const watWithCommentCall = "(module ;; (call $ghost)\n (; (call $ghost2) ;)\n  (func $f (result i32)\n    (i32.const 0)\n  )\n  (export \"f\" (func $f))\n)";
  assert.deepEqual(coreCompiler.findUndefinedCallees(watWithCommentCall), []);
  const watWithDangling = "(module (func $f (result i32) (call $missing)))";
  assert.deepEqual(coreCompiler.findUndefinedCallees(watWithDangling), ["missing"]);

  const badAsm = await coreCompiler.assembleWAT(watWithDangling);
  assert.equal(badAsm.valid, false);
  assert.ok(badAsm.diagnostics[0].message.includes("$missing"));

  const minBin = coreCompiler.encodeMinimalWASM("(module\n  (func $id (param $p0 i32) (result i32)\n    (local.get $p0)\n  )\n)");
  assert.equal(WebAssembly.validate(minBin), true);
  assert.equal(coreCompiler.validateWasmBinaryStructureK3(minBin), 1);
  assert.equal(coreCompiler.countWasmImports(minBin), 0);

  const fueled = coreCompiler.injectLoopFuel("(module (func $f (result i32) (loop $L (br $L)) (i32.const 0)))", 100);
  assert.ok(fueled.includes("$__fungi_fuel"));
  assert.ok(fueled.includes("(i32.const 100)"));

  const goodAsm = await coreCompiler.assembleWAT(watWithCommentCall);
  assert.equal(goodAsm.valid, true);
  assert.equal(WebAssembly.validate(goodAsm.wasm), true);
  assert.equal(coreCompiler.validateWasmBinaryStructureK3(goodAsm.wasm), 1);
  assert.equal(coreCompiler.countWasmImports(goodAsm.wasm), 0);

  // Host hygiene: 0 JS regexes, 0 new Set/Map, 0 packages-ts imports in Slice 6 host modules
  for (const rel of ["host/wat-policy.mjs", "host/wasm-encode.mjs"]) {
    const src = fs.readFileSync(path.join(PKG_ROOT, rel), "utf8");
    assert.equal(src.includes("new Set("), false, rel + " must not use new Set");
    assert.equal(src.includes("new Map("), false, rel + " must not use new Map");
    assert.equal(src.includes("new RegExp("), false, rel + " must not use RegExp");
    assert.equal(src.includes("packages-ts"), false, rel + " must not import packages-ts");
  }

  // Linear memory zero-scrubbing
  const mem = new Uint8Array(we.memory.buffer);
  for (let i = 0; i < mem.length; i++) {
    assert.equal(mem[i], 0, "wasmEncode linear memory must be zero-scrubbed at byte " + i);
  }
});

test("Slice 7: compiler_runtime_policy.wasm & host/runtime-policy.mjs parity, fail-closed K3, and zero-scrubbing", async () => {
  const rp = coreCompiler.wasmModules.runtimePolicy;
  assert.ok(rp, "runtimePolicy WASM module must be loaded");

  // Limit grammar recognition (all 9 recognized kinds + negative typos)
  const validDecls = [
    "max request size 5 MB",
    "max batch size 100",
    "max memory 256 MB",
    "max prompt 4096 chars",
    "max results 50",
    "max query length 500 characters",
    "max amount 99.50",
    "concurrent_tasks 16",
    "concurrent tasks 8",
    "rate 60 per minute per actor",
    "rate 100 per sec per ip",
    "rate 1000 per day per global",
    "rate 10 per hour",
  ];
  for (const d of validDecls) {
    assert.equal(coreCompiler.isRecognizedLimitDecl(d), true, "should recognize: " + d);
  }
  for (const bad of ["", "max_request_size 5 MB", "max bogus 10", "rate 10 per fortnight", "concurrent_tasks abc"]) {
    assert.equal(coreCompiler.isRecognizedLimitDecl(bad), false, "should reject: " + bad);
  }

  // Parse limit config + threshold checks
  const contractNode = {
    kind: "contractDecl",
    children: [
      {
        kind: "contractSetDecl",
        value: "limits:block",
        children: [
          { kind: "identifier", value: "decl:max request size 2 KB" },
          { kind: "identifier", value: "decl:max batch size 10" },
          { kind: "identifier", value: "decl:max results 5" },
          { kind: "identifier", value: "decl:max query length 20 chars" },
          { kind: "identifier", value: "decl:max amount 100.5" },
          { kind: "identifier", value: "decl:concurrent_tasks 3" },
          { kind: "identifier", value: "decl:rate 10 per minute per ip" },
        ],
      },
      {
        kind: "contractSetDecl",
        value: "retries:block",
        children: [
          { kind: "identifier", value: "decl:database . read attempts 3 strategy exponential_backoff delay 10 ms" },
          { kind: "identifier", value: "decl:network.outbound attempts 99 strategy linear delay 5 ms" },
        ],
      },
      {
        kind: "contractSetDecl",
        value: "timeouts:block",
        children: [
          { kind: "identifier", value: "decl:deadline 5 seconds" },
          { kind: "identifier", value: "decl:database.read timeout 250 ms" },
        ],
      },
    ],
  };

  const compiled = coreCompiler.compileContract(contractNode);
  assert.equal(compiled.limitConfig.maxRequestSizeBytes, 2048);
  assert.equal(compiled.limitConfig.maxBatchSize, 10);
  assert.equal(compiled.limitConfig.maxResults, 5);
  assert.equal(compiled.limitConfig.maxQueryLengthChars, 20);
  assert.equal(compiled.limitConfig.maxAmount, 100.5);
  assert.equal(compiled.limitConfig.maxConcurrentTasks, 3);
  assert.deepEqual(compiled.limitConfig.rate, { count: 10, periodMs: 60000, scope: "ip" });

  // Retry bounds fail-closed (attempts 99 rejected; database.read accepted)
  assert.equal(coreCompiler.MAX_RETRY_ATTEMPTS, 8);
  assert.equal(coreCompiler.MAX_RETRY_DELAY_MS, 30000);
  assert.deepEqual(compiled.retryPolicy.policies.get("database.read"), {
    maxAttempts: 3,
    strategy: "exponential_backoff",
    delayMs: 10,
  });
  assert.equal(compiled.retryPolicy.policies.get("network.outbound"), undefined);
  assert.equal(rp.computeRetryDelayMs(3, 10000, 4), 30000);

  // Timeout config
  assert.equal(compiled.timeoutConfig.deadlineMs, 5000);
  assert.equal(compiled.timeoutConfig.perOperationMs.get("database.read"), 250);

  // Contract enforcer + report
  const enforcer = coreCompiler.createContractEnforcer(contractNode, "orderFlow", { compiled });
  enforcer.checkRequestSize(2048);
  assert.throws(() => enforcer.checkRequestSize(2049), RangeError);
  assert.throws(() => enforcer.checkBatchSize(11), RangeError);
  assert.throws(() => enforcer.checkResultCount(6), RangeError);
  assert.throws(() => enforcer.checkQueryLength(21), RangeError);
  assert.throws(() => enforcer.checkAmount(101), RangeError);
  assert.throws(() => enforcer.checkConcurrentTasks(4), RangeError);
  assert.throws(() => enforcer.checkRate(11), RangeError);
  enforcer.recordRetry("database.read", 2, 3);
  const formatted = coreCompiler.formatEnforcementRecord(enforcer.enforcementRecord);
  assert.ok(formatted.includes("flow: orderFlow"));
  assert.ok(formatted.includes("request_size: actual=2049 exceeded limit=2048"));

  // Runtime manifest fail-closed K3
  assert.equal(coreCompiler.verifyRuntimeManifestHash({ verified: true, governanceFlagsMask: 1, flow: "f", allowedEffects: ["database.read"] }, "h"), true);
  assert.equal(coreCompiler.verifyRuntimeManifestHash({ verified: false, governanceFlagsMask: 1, flow: "f", allowedEffects: ["database.read"] }, "h"), false);
  assert.equal(coreCompiler.verifyRuntimeManifestHash({ verified: true, governanceFlagsMask: 0, flow: "f", allowedEffects: ["database.read"] }, "h"), false);
  assert.equal(coreCompiler.verifyRuntimeManifestHash({ verified: true, governanceFlagsMask: 1, flow: "  ", allowedEffects: ["database.read"] }, "h"), false);
  assert.equal(coreCompiler.verifyRuntimeManifestHash({ verified: true, governanceFlagsMask: 1, flow: "f", allowedEffects: [] }, "h"), false);

  // Governed memory fail-closed K3 + prototype-key safety
  const mem = coreCompiler.createGovernedMemory();
  const tag = mem.register("ownerFlow", "protected", "Email");
  assert.equal(mem.canAccess(tag.id, "ownerFlow"), true);
  assert.equal(mem.canAccess(tag.id, "otherFlow"), false);
  assert.equal(mem.canAccess(tag.id, ""), false);
  assert.equal(mem.canAccess("gv-999", "ownerFlow"), false);
  assert.equal(mem.canAccess("__proto__", "ownerFlow"), false);
  assert.equal(mem.canAccess("constructor", "ownerFlow"), false);

  // Capability host: declared/granted/deadline/NET-001/NET-002/RUNTIME-006
  const expiredEnforcer = coreCompiler.createContractEnforcer(undefined, "expiredFlow", { deadlineMs: Date.now() - 1000 });
  const capHost = coreCompiler.createCapabilityHost({
    declaredEffects: { has: (e) => e === "network.outbound" || e === "database.read" },
    grantedEffects: { has: (e) => e === "network.outbound" },
    enforcer: coreCompiler.createContractEnforcer(undefined, "netFlow"),
    networkPolicy: coreCompiler.parseNetworkDestinationPolicy([
      { value: "decl:allow host api.example.com" },
      { value: "decl:deny private_ranges" },
    ]),
    networkCallLimit: 1,
  });
  const ctx = coreCompiler.createContext("netFlow");
  assert.equal(capHost.check({ capabilityId: "c1", effect: "email.send", args: [], context: ctx }).allowed, false);
  assert.equal(capHost.check({ capabilityId: "c2", effect: "database.read", args: [], context: ctx }).allowed, false);
  assert.equal(capHost.check({ capabilityId: "c3", effect: "network.outbound", args: [{ __tag: "string", value: "https://evil.test/x" }], context: ctx }).reason.includes("FUNGI-NET-001"), true);
  const ssrfHost = coreCompiler.createCapabilityHost({
    declaredEffects: { has: (e) => e === "network.outbound" },
    enforcer: coreCompiler.createContractEnforcer(undefined, "ssrfFlow"),
  });
  for (const url of ["http://localhost/a", "http://10.0.0.1/a", "http://172.16.0.1/a", "http://172.31.255.1/a", "http://192.168.1.1/a", "http://127.0.0.1/a", "http://169.254.169.254/a"]) {
    const r = ssrfHost.check({ capabilityId: "s", effect: "network.outbound", args: [{ __tag: "string", value: url }], context: ctx });
    assert.equal(r.allowed, false, "SSRF must deny: " + url);
    assert.ok(r.reason.includes("FUNGI-NET-002"), "must cite FUNGI-NET-002: " + url);
  }
  const expHost = coreCompiler.createCapabilityHost({
    declaredEffects: { has: (e) => e === "network.outbound" },
    enforcer: expiredEnforcer,
  });
  assert.equal(expHost.check({ capabilityId: "e", effect: "network.outbound", args: [], context: ctx }).reason, "Flow deadline exceeded");

  // Call counter gate (FUNGI-RUNTIME-006)
  const r1 = await capHost.execute({ capabilityId: "n1", effect: "network.outbound", args: [{ __tag: "string", value: "https://api.example.com/v1" }], context: ctx }, async () => coreCompiler.FUNGI_VOID);
  assert.equal(r1.value.__tag, "void");
  const r2 = await capHost.execute({ capabilityId: "n2", effect: "network.outbound", args: [{ __tag: "string", value: "https://api.example.com/v2" }], context: ctx }, async () => coreCompiler.FUNGI_VOID);
  assert.equal(r2.value.__tag, "err");
  assert.ok(r2.value.error.value.includes("FUNGI-RUNTIME-006"));

  // Root capability authority separation
  const rootProv = coreCompiler.createRootCapabilityProvider();
  const compHost = rootProv.createCompilerHost(coreCompiler.COMPILER_MINIMUM_CAPABILITIES);
  assert.equal(compHost.check("storage.read"), true);
  assert.equal(compHost.check("network.outbound"), false);
  assert.throws(() => compHost.use("network.outbound", "x"));
  compHost.use("storage.read", "a.fungi");
  assert.equal(rootProv.getAuditLog().length, 1);

  // Gate-v3 budget ceiling & runtime mode K3
  assert.equal(coreCompiler.checkGateV3BudgetCeiling(10, 10), true);
  assert.equal(coreCompiler.checkGateV3BudgetCeiling(11, 10), false);
  assert.equal(coreCompiler.runtimeModeValidK3("production"), 1);
  assert.equal(coreCompiler.runtimeModeValidK3("bogus"), -1);

  // Host hygiene + zero-scrubbing
  const src = fs.readFileSync(path.join(PKG_ROOT, "host/runtime-policy.mjs"), "utf8");
  assert.equal(src.includes("new Set("), false, "host/runtime-policy.mjs must not use new Set");
  assert.equal(src.includes("new Map("), false, "host/runtime-policy.mjs must not use new Map");
  assert.equal(src.includes("new RegExp("), false, "host/runtime-policy.mjs must not use RegExp");
  assert.equal(src.includes("packages-ts"), false, "host/runtime-policy.mjs must not import packages-ts");
  const rpMem = new Uint8Array(rp.memory.buffer);
  for (let i = 0; i < rpMem.length; i++) {
    assert.equal(rpMem[i], 0, "runtimePolicy linear memory must be zero-scrubbed at byte " + i);
  }
});

test("Slice 7: compiler_interpreter_ops.wasm & host/interpreter-ops.mjs parity, bytecode VM, and zero-scrubbing", () => {
  const io = coreCompiler.wasmModules.interpreterOps;
  assert.ok(io, "interpreterOps WASM module must be loaded");

  // Dispatch tag & key parity
  const tagMap = [
    ["int", 1], ["float", 2], ["string", 3], ["bool", 4], ["int64", 5],
    ["uint64", 6], ["decimal", 7], ["char", 8], ["record", 9], ["list", 10],
    ["verdict", 0], ["unknown", 0],
  ];
  for (const [tag, expected] of tagMap) {
    assert.equal(coreCompiler.dispatchTagId(tag), expected, "tag: " + tag);
  }
  assert.equal(coreCompiler.dispatchKey("int", "+", "int"), (1 << 8) | (1 << 4) | 1);
  assert.equal(coreCompiler.dispatchKey("decimal", "==", "decimal"), (7 << 8) | (10 << 4) | 7);
  assert.equal(coreCompiler.dispatchKey("record", "!=", "record"), (9 << 8) | (11 << 4) | 9);
  assert.equal(coreCompiler.dispatchKey("bool", "and", "bool"), (4 << 8) | (12 << 4) | 4);
  assert.equal(coreCompiler.dispatchKey("bool", "or", "bool"), (4 << 8) | (13 << 4) | 4);

  // 31-bit tagged int boxing parity
  assert.equal(coreCompiler.MAX_TAGGED, 1073741823);
  assert.equal(coreCompiler.MIN_TAGGED, -1073741824);
  for (const n of [coreCompiler.MIN_TAGGED, -100, -1, 0, 1, 42, coreCompiler.MAX_TAGGED]) {
    assert.equal(coreCompiler.fitsTagged(n), true, "fitsTagged: " + n);
    const t = coreCompiler.tagInt(n);
    assert.equal(coreCompiler.isTagged(t), true, "isTagged: " + n);
    assert.equal(coreCompiler.untag(t), n, "untag roundtrip: " + n);
  }
  assert.equal(coreCompiler.fitsTagged(coreCompiler.MAX_TAGGED + 1), false);
  assert.equal(coreCompiler.fitsTagged(coreCompiler.MIN_TAGGED - 1), false);
  assert.equal(coreCompiler.fitsTagged(1.5), false);
  assert.equal(coreCompiler.isTagged(2), false);

  // Bytecode VM: compile & run pure flow, checked i32 trap, K3 logic, liveness trap, corrupt opcode trap
  const parsed = coreCompiler.parseProgram(
    "@version 1\npure flow sumTo(n: Int) -> Int contract { intent { \"sum\" } effects {} } { mut i: Int = 0\n mut acc: Int = 0\n while i < n { i = i + 1\n acc = acc + i }\n return acc }",
    "sum.fungi",
    { requireVersionHeader: true },
  );
  const prog = coreCompiler.compileToBytecode(parsed.ast, "sumTo");
  assert.ok(prog !== null, "sumTo must compile to bytecode");
  assert.equal(coreCompiler.runBytecode(prog, [10]), 55);
  assert.equal(coreCompiler.tryRunBytecode(parsed.ast, parsed.flows, "sumTo", [100]), 5050);

  // Liveness trap
  assert.throws(() => coreCompiler.runBytecode(prog, [1000], 50), /maximum iteration count/);
  // Corrupt opcode fail-closed trap
  assert.throws(() => coreCompiler.runBytecode({ code: Int32Array.from([77]), localCount: 0, paramNames: [], flowName: "bad" }, []), /Unknown bytecode opcode 77/);
  // K3 AND/OR algebra: AND(-1, 1) = -1, OR(-1, 0) = 0
  assert.equal(coreCompiler.runBytecode({ code: Int32Array.from([coreCompiler.Op.LOAD_CONST, -1, coreCompiler.Op.LOAD_CONST, 1, coreCompiler.Op.AND, coreCompiler.Op.RETURN]), localCount: 0, paramNames: [], flowName: "k3and" }, []), -1);
  assert.equal(coreCompiler.runBytecode({ code: Int32Array.from([coreCompiler.Op.LOAD_CONST, -1, coreCompiler.Op.LOAD_CONST, 0, coreCompiler.Op.OR, coreCompiler.Op.RETURN]), localCount: 0, paramNames: [], flowName: "k3or" }, []), 0);
  // Strict-trapping i32 overflow in bytecode VM
  assert.throws(() => coreCompiler.runBytecode({ code: Int32Array.from([coreCompiler.Op.LOAD_CONST, 2147483647, coreCompiler.Op.LOAD_CONST, 1, coreCompiler.Op.ADD, coreCompiler.Op.RETURN]), localCount: 0, paramNames: [], flowName: "ovf" }, []), /IntegerOverflow/);

  // Register VM opcodes
  for (const op of ["LOAD_CONST", "LOAD_LOCAL", "STORE_LOCAL", "CALL", "RETURN", "ADD", "SUB", "MUL", "DIV", "MOD", "EQ", "NEQ", "LT", "LTE", "GT", "GTE", "JUMP", "JUMP_IF_FALSE", "CAPABILITY_CALL", "AUDIT_WRITE", "UNREACHABLE"]) {
    assert.equal(coreCompiler.isValidRegisterOpcode(op), true, "valid register op: " + op);
  }
  assert.equal(coreCompiler.isValidRegisterOpcode("INVALID_OP"), false);

  coreCompiler.clearBytecodeCache();

  // Host hygiene + zero-scrubbing
  const src = fs.readFileSync(path.join(PKG_ROOT, "host/interpreter-ops.mjs"), "utf8");
  assert.equal(src.includes("new Set("), false, "host/interpreter-ops.mjs must not use new Set");
  assert.equal(src.includes("new Map("), false, "host/interpreter-ops.mjs must not use new Map");
  assert.equal(src.includes("new RegExp("), false, "host/interpreter-ops.mjs must not use RegExp");
  assert.equal(src.includes("packages-ts"), false, "host/interpreter-ops.mjs must not import packages-ts");
  const ioMem = new Uint8Array(io.memory.buffer);
  for (let i = 0; i < ioMem.length; i++) {
    assert.equal(ioMem[i], 0, "interpreterOps linear memory must be zero-scrubbed at byte " + i);
  }
});

test("Slice 8: compiler_driver_policy.wasm & host/pipeline.mjs K3 truth tables, Stage-B hashing, and scratch zero-scrubbing", async () => {
  const dp = coreCompiler.wasmModules.driverPolicy;

  // Stage bitmask & all-7-stages mask
  assert.equal(coreCompiler.driverStageBitmask(1), 1);
  assert.equal(coreCompiler.driverStageBitmask(7), 64);
  assert.equal(coreCompiler.driverStageBitmask(0), 0);
  assert.equal(coreCompiler.driverStageBitmask(8), 0);
  assert.equal(coreCompiler.driverAllSevenStagesMaskK3(127), 1);
  assert.equal(coreCompiler.driverAllSevenStagesMaskK3(63), -1);
  assert.equal(coreCompiler.driverAllSevenStagesMaskK3(-1), 0);
  assert.equal(coreCompiler.driverAllSevenStagesMaskK3(128), 0);

  // Monotone stage ordering
  assert.equal(coreCompiler.driverStageOrderGateK3(1, 0, 1), 1);
  assert.equal(coreCompiler.driverStageOrderGateK3(2, 1, 1), 1);
  assert.equal(coreCompiler.driverStageOrderGateK3(3, 1, 1), -1);
  assert.equal(coreCompiler.driverStageOrderGateK3(2, 1, -1), -1);
  assert.equal(coreCompiler.driverStageOrderGateK3(0, 0, 1), 0);

  // 9-stage pipeline verdict
  assert.equal(
    coreCompiler.driverPipelineVerdictK3({
      lexOk: true, parseOk: true, syntaxOk: true, typeOk: true,
      rangeOk: true, effectOk: true, govOk: true, girOk: true, wasmOk: true,
    }),
    1,
  );
  assert.equal(
    coreCompiler.driverPipelineVerdictK3({
      lexOk: true, parseOk: true, syntaxOk: true, typeOk: true,
      rangeOk: true, effectOk: true, govOk: true, girOk: false, wasmOk: true,
    }),
    -1,
  );
  assert.equal(coreCompiler.driverPipelineVerdictK3(null), 0);

  // Target emission gate
  assert.equal(coreCompiler.driverTargetEmissionGateK3("wasm-standalone", 1, true, true), 1);
  assert.equal(coreCompiler.driverTargetEmissionGateK3("wasm-standalone", 1, false, true), -1);
  assert.equal(coreCompiler.driverTargetEmissionGateK3("gir", 1, false, false), 1);
  assert.equal(coreCompiler.driverTargetEmissionGateK3("gir", -1, true, true), -1);
  assert.equal(coreCompiler.driverTargetEmissionGateK3("unknown-target", 1, true, true), 0);

  // Corpus & hygiene gates
  assert.equal(coreCompiler.driverCorpusGateK3(100, 100, 0, 0), 1);
  assert.equal(coreCompiler.driverCorpusGateK3(100, 99, 1, 0), -1);
  assert.equal(coreCompiler.driverCorpusGateK3(100, 100, 0, 1), -1);
  assert.equal(coreCompiler.driverCorpusGateK3(100, 60, 50, 0), 0);
  assert.equal(coreCompiler.driverZeroTsImportGateK3(22, 0, 0, 0), 1);
  assert.equal(coreCompiler.driverZeroTsImportGateK3(22, 1, 0, 0), -1);
  assert.equal(coreCompiler.driverZeroTsImportGateK3(-1, 0, 0, 0), 0);

  // Hash match + linear-memory zero-scrubbing
  const h1 = coreCompiler.canonicalHash({ a: 1, b: 2 });
  const h2 = coreCompiler.canonicalHash({ b: 2, a: 1 });
  assert.equal(h1, h2);
  assert.equal(coreCompiler.driverHashMatchK3(h1, h2), 1);
  assert.equal(coreCompiler.driverHashMatchK3(h1, "0".repeat(64)), -1);
  assert.equal(coreCompiler.driverHashMatchK3("", h2), 0);
  const memAfter = new Uint8Array(dp.memory.buffer).subarray(0, 256);
  assert.ok(memAfter.every((byte) => byte === 0), "driverPolicy linear memory must be zero-scrubbed");

  // Stage-B parity atom hashing
  const atoms = [
    { stage: "type", code: "FUNGI-TYPE-008" },
    { stage: "type", code: "FUNGI-TYPE-001" },
    { stage: "type", code: "FUNGI-TYPE-001" },
  ];
  const uniq = coreCompiler.uniqueStageBAtoms(atoms);
  assert.equal(uniq.length, 2);
  assert.equal(coreCompiler.verifyStageBAtomOrderingK3(uniq), 1);
  assert.equal(coreCompiler.filterStageBTypeSubset(uniq).length, 2);
  assert.equal(coreCompiler.hashStageBParity(uniq).length, 64);

  // End-to-end compileSource / checkSource
  const sampleSrc = "@version 1\npure flow addOne(x: Int) -> Int\ncontract {\n  intent { \"Add one.\" }\n  effects {}\n}\n{\n  if x > 1000 { return 0 }\n  if x < -1000 { return 0 }\n  return x + 1\n}\n";
  const r = await coreCompiler.compileSource(sampleSrc, {
    file: "sample.fungi",
    requireVersionHeader: true,
    strictUnknownAsError: true,
    target: "gir",
  });
  assert.equal(r.ok, true);
  assert.equal(r.stageMask, 127);
  assert.equal(r.allSevenMaskK3, 1);
  assert.equal(r.flowCount, 1);
  const chk = await coreCompiler.checkSource(sampleSrc, {
    file: "sample.fungi",
    requireVersionHeader: true,
    strictUnknownAsError: true,
  });
  assert.equal(chk.ok, true);
  assert.equal(chk.girHash, r.girHash);
});

test("Slice 8: compiler_self_hosted_fixpoint.wasm, 7-stage self-hosted convergence, 23-WASM self-compile, RD-0528 gate, and host hygiene", async () => {
  const fpMod = coreCompiler.wasmModules.selfHostedFixpoint;

  // K3 truth tables
  assert.equal(coreCompiler.fixpointStageCodeK3(1), 1);
  assert.equal(coreCompiler.fixpointStageCodeK3(7), 1);
  assert.equal(coreCompiler.fixpointStageCodeK3(0), -1);
  assert.equal(coreCompiler.fixpointStageCodeK3(8), -1);
  assert.equal(coreCompiler.fixpointHashConvergenceK3(7, 7, true, true), 1);
  assert.equal(coreCompiler.fixpointHashConvergenceK3(7, 6, true, true), -1);
  assert.equal(coreCompiler.fixpointHashConvergenceK3(7, 8, true, true), 0);
  assert.equal(coreCompiler.fixpointSelfCompileRoundK3(1, true, true, true, true), 1);
  assert.equal(coreCompiler.fixpointSelfCompileRoundK3(1, true, true, false, true), -1);
  assert.equal(coreCompiler.fixpointSelfCompileRoundK3(0, true, true, true, true), 0);
  assert.equal(coreCompiler.fixpointMutationKillK3(10, 10, 0), 1);
  assert.equal(coreCompiler.fixpointMutationKillK3(10, 9, 1), -1);
  assert.equal(coreCompiler.fixpointFunctionalOracleK3(50, 50, 0), 1);
  assert.equal(coreCompiler.fixpointFunctionalOracleK3(50, 49, 1), -1);

  // Byte identity + linear-memory zero-scrubbing
  const bufA = Buffer.from("galerina-fixpoint-artifact-v1", "utf8");
  const bufB = Buffer.from("galerina-fixpoint-artifact-v1", "utf8");
  const bufC = Buffer.from("galerina-fixpoint-artifact-v2", "utf8");
  assert.equal(coreCompiler.fixpointByteIdentityK3(bufA, bufB), 1);
  assert.equal(coreCompiler.fixpointByteIdentityK3(bufA, bufC), -1);
  const fpMemAfter = new Uint8Array(fpMod.memory.buffer).subarray(0, 256);
  assert.ok(fpMemAfter.every((byte) => byte === 0), "selfHostedFixpoint linear memory must be zero-scrubbed");

  // Live 7-stage self-hosted fixpoint convergence
  const selfHostedDir = path.join(REPO_ROOT, "packages-ts", "galerina-core-compiler", "src", "self-hosted");
  const fp = await coreCompiler.runSevenStageSelfHostedFixpoint({ selfHostedDir });
  assert.equal(fp.converged, true);
  assert.equal(fp.verdict, 1);
  assert.equal(fp.stageCount, 7);
  assert.equal(fp.matchingStageCount, 7);
  assert.equal(fp.bundleHash.startsWith("sha256:") && fp.bundleHash.length, 71);

  // Live 21-module core-compiler WASM self-compile fixpoint
  const sc = await coreCompiler.runSelfCompileWasmFixpoint({ coreCompilerDir: PKG_ROOT });
  assert.equal(sc.converged, true);
  assert.equal(sc.moduleCount, 31);

  // RD-0528 Tier 1 / Tier 2 & Stage 0 Decision 2 gate
  const rdCurrent = coreCompiler.evaluateRd0528Gate({
    fixpointReport: fp,
    r3ParityOk: true,
    mutationKillReport: { total: 7, killed: 7, survived: 0 },
    functionalOracleReport: { total: 115, passed: 115, failed: 0 },
    selfCompileOk: sc.converged,
    bootstrapSeedReady: false,
    bakeWindowComplete: false,
    slideReplacementAdmitted: false,
  });
  assert.equal(rdCurrent.tier1Authoritative, true);
  assert.equal(rdCurrent.tier1Verdict, 1);
  assert.equal(rdCurrent.tier2Retirable, false);
  assert.equal(rdCurrent.tier2Verdict, -1);
  assert.equal(rdCurrent.legacyCompilerMustStay, true);

  const rdFuture = coreCompiler.evaluateRd0528Gate({
    fixpointReport: fp,
    r3ParityOk: true,
    mutationKillReport: { total: 7, killed: 7, survived: 0 },
    functionalOracleReport: { total: 115, passed: 115, failed: 0 },
    selfCompileOk: sc.converged,
    bootstrapSeedReady: true,
    bakeWindowComplete: true,
    slideReplacementAdmitted: true,
  });
  assert.equal(rdFuture.tier1Authoritative, true);
  assert.equal(rdFuture.tier2Retirable, true);
  assert.equal(rdFuture.dispositionVerdict, 1);
  assert.equal(rdFuture.legacyCompilerMustStay, false);

  // Zero-TS-import & host hygiene across ALL host/*.mjs
  const hygiene = coreCompiler.auditHostHygiene(path.join(PKG_ROOT, "host"));
  assert.equal(hygiene.ok, true);
  assert.equal(hygiene.verdict, 1);
  assert.equal(hygiene.tsImportCount, 0);
  assert.equal(hygiene.regexCount, 0);
  assert.equal(hygiene.setMapCount, 0);
  assert.equal(hygiene.wasmModuleCount, 27);
});

test("Slice V2-1: compiler_gir_v2_policy.wasm dual schema gate, 7 GIR v2 node families, budget K3, lossless v1->v2->v1 round-trip, canonical hash, and 23-file host hygiene", async () => {
  const v2Mod = coreCompiler.wasmModules.girV2Policy;
  assert.ok(v2Mod, "girV2Policy WASM module must be loaded");
  assert.equal(coreCompiler.GIR_V2_SCHEMA_VERSION, "fungi.gir.v2");
  assert.deepEqual(coreCompiler.SUPPORTED_GIR_SCHEMA_VERSIONS, ["fungi.gir.v1", "fungi.gir.v2"]);

  // 1. Dual v1/v2 version gate (BK-4/A4)
  assert.equal(coreCompiler.validateGirV2SchemaVersionK3("fungi.gir.v1"), 1);
  assert.equal(coreCompiler.validateGirV2SchemaVersionK3("fungi.gir.v2"), 1);
  assert.equal(coreCompiler.validateGirV2StrictSchemaVersionK3("fungi.gir.v2"), 1);
  assert.equal(coreCompiler.validateGirV2StrictSchemaVersionK3("fungi.gir.v1"), -1);
  assert.equal(coreCompiler.validateGirV2SchemaVersionK3("fungi.gir.v3"), -1);
  assert.equal(coreCompiler.validateGirV2SchemaVersionK3("fungi.gir.v0"), -1);
  assert.equal(coreCompiler.validateGirV2SchemaVersionK3(""), 0);
  assert.equal(coreCompiler.validateGirV2SchemaVersionK3(undefined), 0);
  assert.equal(coreCompiler.validateGirV2SchemaVersionK3(null), 0);
  assert.equal(coreCompiler.validateGirV2SchemaVersionK3("__proto__"), -1);
  assert.equal(coreCompiler.validateGirV2SchemaVersionK3("constructor"), -1);
  assert.equal(coreCompiler.validateGirV2SchemaVersionK3("toString"), -1);
  assert.equal(coreCompiler.validateGirV2SchemaVersionK3("x".repeat(200)), -1);

  assert.equal(coreCompiler.classifyGirSchemaVersion("fungi.gir.v1"), "v1");
  assert.equal(coreCompiler.classifyGirSchemaVersion("fungi.gir.v2"), "v2");
  assert.equal(coreCompiler.classifyGirSchemaVersion(""), "absent");
  assert.equal(coreCompiler.classifyGirSchemaVersion(undefined), "absent");
  assert.equal(coreCompiler.classifyGirSchemaVersion("fungi.gir.v9"), "unsupported");

  assert.doesNotThrow(() => coreCompiler.assertGirV2OrV1SchemaVersion("fungi.gir.v1"));
  assert.doesNotThrow(() => coreCompiler.assertGirV2OrV1SchemaVersion("fungi.gir.v2"));
  assert.throws(() => coreCompiler.assertGirV2OrV1SchemaVersion("fungi.gir.v3"), /fail-closed/);
  assert.throws(() => coreCompiler.assertGirV2OrV1SchemaVersion(undefined), /MISSING/);

  // 2. All 7 GIR v2 node families: opcode classification & K3 invariant validation
  const opcodeSamples = [
    ["gir.region.enter", 1, "region_cap"],
    ["gir.cap.alloc", 1, "region_cap"],
    ["gir.scrub", 1, "region_cap"],
    ["gir.k3.gate", 2, "k3_control"],
    ["gir.select.pure", 2, "k3_control"],
    ["gir.match.bytes", 2, "k3_control"],
    ["gir.loop.bounded", 2, "k3_control"],
    ["gir.exit", 2, "k3_control"],
    ["gir.i32.proven_add", 3, "refined_arith_bitops"],
    ["gir.i64.extend_i32_s", 3, "refined_arith_bitops"],
    ["gir.bit32.and", 3, "refined_arith_bitops"],
    ["gir.capmask.has", 3, "refined_arith_bitops"],
    ["gir.codec.leb128", 3, "refined_arith_bitops"],
    ["gir.slice.equals", 3, "refined_arith_bitops"],
    ["gir.ct.eq", 4, "ct_pq"],
    ["gir.slice.ct_eq", 4, "ct_pq"],
    ["gir.array.fixed_load", 4, "ct_pq"],
    ["gir.port.call", 4, "ct_pq"],
    ["gir.budget.fuel_tick", 5, "budget_hw"],
    ["gir.budget.thermal_check", 5, "budget_hw"],
    ["gir.simd.v128.add", 6, "simd_hw"],
    ["gir.simd.v256.add", 6, "simd_hw"],
    ["gir.hw.sha256_round", 6, "simd_hw"],
    ["gir.link.import_pure", 7, "link_table"],
    ["gir.link.digest_pin", 7, "link_table"],
  ];
  for (const [op, expectedId, expectedName] of opcodeSamples) {
    const cls = coreCompiler.classifyGirV2OpcodeFamily(op);
    assert.ok(cls, "opcode should classify: " + op);
    assert.equal(cls.id, expectedId, "family id for " + op);
    assert.equal(cls.name, expectedName, "family name for " + op);
  }
  assert.equal(coreCompiler.classifyGirV2OpcodeFamily("gir.unknown.op"), null);
  assert.equal(coreCompiler.classifyGirV2OpcodeFamily("__proto__"), null);

  assert.equal(coreCompiler.validateGirV2NodeFamilyK3({ opcode: "gir.scrub", hasRequiredProof: 1, hasScrubOnAllExits: 1 }), 1);
  assert.equal(coreCompiler.validateGirV2NodeFamilyK3({ opcode: "gir.scrub", hasRequiredProof: 1, hasScrubOnAllExits: 0 }), 0);
  assert.equal(coreCompiler.validateGirV2NodeFamilyK3({ opcode: "gir.scrub", hasRequiredProof: 1, hasScrubOnAllExits: -1 }), -1);
  assert.equal(coreCompiler.validateGirV2NodeFamilyK3({ family: "k3_control", hasRequiredProof: 1 }), 1);
  assert.equal(coreCompiler.validateGirV2NodeFamilyK3({ family: "refined_arith_bitops", hasRequiredProof: 1 }), 1);
  assert.equal(coreCompiler.validateGirV2NodeFamilyK3({ family: "ct_pq", isPureOnly: 1, hasRequiredProof: 1 }), 1);
  assert.equal(coreCompiler.validateGirV2NodeFamilyK3({ family: "ct_pq", isPureOnly: 0, hasRequiredProof: 1 }), -1);
  assert.equal(coreCompiler.validateGirV2NodeFamilyK3({ family: "budget_hw", hasValidBudget: 1 }), 1);
  assert.equal(coreCompiler.validateGirV2NodeFamilyK3({ family: "simd_hw", isPureOnly: 1, hasRequiredProof: 1 }), 1);
  assert.equal(coreCompiler.validateGirV2NodeFamilyK3({ family: "simd_hw", isPureOnly: 0, hasRequiredProof: 1 }), -1);
  assert.equal(coreCompiler.validateGirV2NodeFamilyK3({ family: "link_table", isPureOnly: 1, isAcyclicLink: 1 }), 1);
  assert.equal(coreCompiler.validateGirV2NodeFamilyK3({ family: "link_table", isPureOnly: 1, isAcyclicLink: -1 }), -1);
  assert.equal(coreCompiler.validateGirV2NodeFamilyK3({ family: "__proto__", hasRequiredProof: 1 }), -1);
  assert.equal(coreCompiler.validateGirV2NodeFamilyK3({ family: "constructor", hasRequiredProof: 1 }), -1);

  // 3. Hardware/thermal/fuel budget envelope K3 validation
  assert.equal(coreCompiler.validateBudgetEnvelopeK3(coreCompiler.DEFAULT_GIR_V2_BUDGET_ENVELOPE), 1);
  assert.equal(coreCompiler.validateBudgetEnvelopeK3({
    fuel: 50000,
    mem_bytes: 1048576,
    temp_resume_c: 60,
    temp_pause_c: 72,
    temp_hard_stop_c: 85,
    cpu_cap_pct: 80,
    telemetry_max_age_ms: 2000,
  }), 1);
  assert.equal(coreCompiler.validateBudgetEnvelopeK3(null), 0);
  assert.equal(coreCompiler.validateBudgetEnvelopeK3(undefined), 0);
  // Inverted thermal thresholds
  assert.equal(coreCompiler.validateBudgetEnvelopeK3({ ...coreCompiler.DEFAULT_GIR_V2_BUDGET_ENVELOPE, tempResumeC: 80, tempPauseC: 75, tempHardStopC: 85 }), -1);
  assert.equal(coreCompiler.validateBudgetEnvelopeK3({ ...coreCompiler.DEFAULT_GIR_V2_BUDGET_ENVELOPE, tempResumeC: 65, tempPauseC: 85, tempHardStopC: 85 }), -1);
  // Out-of-range cpuCapPct & negative fuel
  assert.equal(coreCompiler.validateBudgetEnvelopeK3({ ...coreCompiler.DEFAULT_GIR_V2_BUDGET_ENVELOPE, cpuCapPct: 0 }), -1);
  assert.equal(coreCompiler.validateBudgetEnvelopeK3({ ...coreCompiler.DEFAULT_GIR_V2_BUDGET_ENVELOPE, cpuCapPct: 101 }), -1);
  assert.equal(coreCompiler.validateBudgetEnvelopeK3({ ...coreCompiler.DEFAULT_GIR_V2_BUDGET_ENVELOPE, fuel: -5 }), -1);
  assert.equal(coreCompiler.validateBudgetEnvelopeK3({ ...coreCompiler.DEFAULT_GIR_V2_BUDGET_ENVELOPE, fuel: 0 }), -1);

  // 4. Lossless upgradeGirV1ToV2 -> downgradeGirV2ToV1 round-trip preserving exact computeGIRHash
  const sampleSrc = "@version 1\npure flow addOne(x: Int) -> Int contract { effects {} } { if x < 0 { return 0 } if x > 1000 { return 1000 } return x + 1 }\n";
  const pipeRes = await coreCompiler.runCompilerPipeline(sampleSrc, {
    file: "v2_sample.fungi",
    requireVersionHeader: true,
    strictUnknownAsError: true,
    target: "gir",
  });
  assert.equal(pipeRes.ok, true);
  const v1Gir = pipeRes.gir;
  const v1Hash = coreCompiler.computeGIRHash(v1Gir);

  const v2Gir = coreCompiler.upgradeGirV1ToV2(v1Gir);
  assert.equal(v2Gir.schemaVersion, "fungi.gir.v2");
  assert.equal(v2Gir.upgradedFrom, "fungi.gir.v1");
  assert.equal(v2Gir.sourceV1Hash, v1Hash);
  assert.equal(coreCompiler.validateGirV2ProgramInvariantsK3(v2Gir), 1);

  const roundTrippedV1 = coreCompiler.downgradeGirV2ToV1(v2Gir);
  assert.equal(roundTrippedV1.schemaVersion, "fungi.gir.v1");
  assert.equal(coreCompiler.computeGIRHash(roundTrippedV1), v1Hash);

  // 5. Deterministic computeGIRV2Hash across key-order permutations
  const h1 = coreCompiler.computeGIRV2Hash(v2Gir);
  const permutedV2 = {
    budgetEnvelope: {
      telemetryMaxAgeMs: v2Gir.budgetEnvelope.telemetryMaxAgeMs,
      cpuCapPct: v2Gir.budgetEnvelope.cpuCapPct,
      tempHardStopC: v2Gir.budgetEnvelope.tempHardStopC,
      tempPauseC: v2Gir.budgetEnvelope.tempPauseC,
      tempResumeC: v2Gir.budgetEnvelope.tempResumeC,
      memBytes: v2Gir.budgetEnvelope.memBytes,
      fuel: v2Gir.budgetEnvelope.fuel,
      isDefault: true,
    },
    linkTable: [],
    regions: [],
    entryPoints: v2Gir.entryPoints,
    flows: v2Gir.flows,
    sourceV1Hash: v2Gir.sourceV1Hash,
    upgradedFrom: v2Gir.upgradedFrom,
    schemaVersion: v2Gir.schemaVersion,
    generatedAt: "2099-01-01T00:00:00.000Z",
  };
  const h2 = coreCompiler.computeGIRV2Hash(permutedV2);
  assert.equal(h1, h2);
  assert.equal(h1.startsWith("sha256:") && h1.length, 71);

  // 6. Fail-closed downgradeGirV2ToV1 when v2-only regions/budgets/linkTable/opcodes exist
  const withRegion = { ...v2Gir, regions: [{ id: "r0", secret: true }] };
  assert.equal(coreCompiler.validateDowngradeEligibilityK3(withRegion), -1);
  assert.throws(() => coreCompiler.downgradeGirV2ToV1(withRegion), /K3 verdict -1/);

  const withLink = { ...v2Gir, linkTable: [{ name: "helper", digest: "sha256:abc" }] };
  assert.equal(coreCompiler.validateDowngradeEligibilityK3(withLink), -1);
  assert.throws(() => coreCompiler.downgradeGirV2ToV1(withLink), /K3 verdict -1/);

  const withCustomBudget = { ...v2Gir, budgetEnvelope: { ...coreCompiler.DEFAULT_GIR_V2_BUDGET_ENVELOPE, cpuCapPct: 50, isDefault: false } };
  assert.equal(coreCompiler.validateDowngradeEligibilityK3(withCustomBudget), -1);
  assert.throws(() => coreCompiler.downgradeGirV2ToV1(withCustomBudget), /K3 verdict -1/);

  const withV2Node = { ...v2Gir, v2Nodes: [{ opcode: "gir.scrub", hasRequiredProof: 1, hasScrubOnAllExits: 1 }] };
  assert.equal(coreCompiler.validateGirV2ProgramInvariantsK3(withV2Node), 1);
  assert.equal(coreCompiler.validateDowngradeEligibilityK3(withV2Node), -1);
  assert.throws(() => coreCompiler.downgradeGirV2ToV1(withV2Node), /K3 verdict -1/);

  // 7. Linear-memory zero-scrubbing & 23-file host hygiene audit
  const v2MemAfter = new Uint8Array(v2Mod.memory.buffer).subarray(0, 256);
  assert.ok(v2MemAfter.every((byte) => byte === 0), "girV2Policy linear memory must be zero-scrubbed");

  const hygiene = coreCompiler.auditHostHygiene(path.join(PKG_ROOT, "host"));
  assert.equal(hygiene.ok, true);
  assert.equal(hygiene.hostModuleCount, 32);
  assert.equal(hygiene.wasmModuleCount, 27);
  assert.equal(hygiene.tsImportCount, 0);
  assert.equal(hygiene.regexCount, 0);
  assert.equal(hygiene.setMapCount, 0);
});

test("Slice V2-2: compiler_v2_lowering_policy.wasm FUNGI-INT-OVF-002 v2 narrowing, certificates, hygienic locals, BitOps32, Slice.equals, and structured else { continue }", async () => {
  // 1. Zero-import WASM module & export surface check
  const wasmBytes = fs.readFileSync(path.join(PKG_ROOT, "wasm", "compiler_v2_lowering_policy.wasm"));
  const mod = new WebAssembly.Module(wasmBytes);
  assert.equal(WebAssembly.Module.imports(mod).length, 0);
  const v2Low = coreCompiler.wasmModules.v2LoweringPolicy;
  assert.equal(typeof v2Low.narrowRelBoundVerdictK3, "function");
  assert.equal(typeof v2Low.narrowCompoundGateK3, "function");
  assert.equal(typeof v2Low.loopAccumulatorGateK3, "function");
  assert.equal(typeof v2Low.certificateElideGateK3, "function");
  assert.equal(typeof v2Low.hygienicSlotCollisionGateK3, "function");
  assert.equal(typeof v2Low.bitops32LoweringGateK3, "function");
  assert.equal(typeof v2Low.sliceEqualsBytesK3, "function");
  assert.equal(typeof v2Low.structuredLoopContinueGateK3, "function");

  // 2. FUNGI-INT-OVF-002 v2: path-sensitive relational, &&, || (De Morgan), and loop accumulators
  const env0 = {
    x: { lo: -100n, hi: 1000n },
    lim: { lo: 0n, hi: 256n },
    dot: { lo: 0n, hi: 500n },
    len: { lo: 1n, hi: 128n },
  };
  // x >= 0 && x <= lim
  const conjTrue = coreCompiler.narrowByConditionV2(env0, {
    kind: "and",
    left: { kind: "rel", left: "x", op: ">=", right: 0n },
    right: { kind: "rel", left: "x", op: "<=", right: "lim" },
  }, true);
  assert.equal(conjTrue.verdict, 1);
  assert.equal(conjTrue.env.x.lo, 0n);
  assert.equal(conjTrue.env.x.hi, 256n);

  // Linear offset relational bound: dot < len - 1
  const relOffset = coreCompiler.narrowByConditionV2(env0, {
    kind: "rel",
    left: "dot",
    op: "<",
    right: "len",
    offset: -1n,
  }, true);
  assert.equal(relOffset.verdict, 1);
  assert.equal(relOffset.env.dot.hi, 126n);

  // De Morgan false branch of (x < 0 || x >= 100) => (x >= 0 && x < 100)
  const disjFalse = coreCompiler.narrowByConditionV2(env0, {
    kind: "or",
    left: { kind: "rel", left: "x", op: "<", right: 0n },
    right: { kind: "rel", left: "x", op: ">=", right: 100n },
  }, false);
  assert.equal(disjFalse.verdict, 1);
  assert.equal(disjFalse.env.x.lo, 0n);
  assert.equal(disjFalse.env.x.hi, 99n);

  // Bounded loop-accumulator inductive proof (eliminates stickyDiffFlag / addPos friction)
  const accOk = coreCompiler.proveLoopAccumulatorV2({
    accLo: 0n,
    accHi: 0n,
    maxIters: 32768n,
    deltaLo: 0n,
    deltaHi: 1n,
  });
  assert.equal(accOk.verdict, 1);
  assert.equal(accOk.minAcc, 0n);
  assert.equal(accOk.maxAcc, 32768n);

  // Advisory interval certificate v2 (galerina.k3.interval-certificate.v2)
  assert.equal(coreCompiler.solverClaimAloneK3(1), 0);
  const validCert = {
    schema: coreCompiler.INTERVAL_CERTIFICATE_V2_SCHEMA,
    obligation: "slice_v2_2.loop_acc.diffCount",
    lo: 0n,
    hi: 32768n,
    boundLo: 0n,
    boundHi: 65536n,
    claimed: 1,
    digest: "",
  };
  validCert.digest = coreCompiler.computeIntervalCertificateV2Digest(validCert);
  const certRes = coreCompiler.verifyIntervalCertificateV2(validCert);
  assert.equal(certRes.verdict, 1);
  assert.equal(certRes.bindingValid, true);
  assert.equal(certRes.recheckValid, true);

  // 3. Hygienic local lowering ($u_<name> vs $param_<idx>_<name>, no $pN collisions)
  assert.equal(coreCompiler.isLegacySyntheticParamNameWasm("p0"), true);
  assert.equal(coreCompiler.isLegacySyntheticParamNameWasm("$p3"), true);
  assert.equal(coreCompiler.isLegacySyntheticParamNameWasm("$u_p0"), false);
  const localSlot = coreCompiler.mangleHygienicLocal("p0");
  const scopedSlot = coreCompiler.mangleHygienicLocal("p0", "s1");
  const paramSlot = coreCompiler.mangleHygienicParam(0, "p0");
  assert.equal(localSlot, "$u_p0");
  assert.equal(scopedSlot, "$u_s1_p0");
  assert.equal(paramSlot, "$param_0_p0");
  assert.equal(coreCompiler.validateHygienicSlotsK3([paramSlot, localSlot, scopedSlot]), 1);

  // 4. BitOps32 (WebAssembly Core Spec 0x71..0x78) & Slice.equals constant-scan equality
  assert.equal(coreCompiler.bitops32OpcodeByte("and32"), 0x71);
  assert.equal(coreCompiler.bitops32OpcodeByte("or32"), 0x72);
  assert.equal(coreCompiler.bitops32OpcodeByte("xor32"), 0x73);
  assert.equal(coreCompiler.bitops32OpcodeByte("shl32"), 0x74);
  assert.equal(coreCompiler.bitops32OpcodeByte("shrS32"), 0x75);
  assert.equal(coreCompiler.bitops32OpcodeByte("shrU32"), 0x76);
  assert.equal(coreCompiler.bitops32OpcodeByte("rotl32"), 0x77);
  assert.equal(coreCompiler.bitops32OpcodeByte("rotr32"), 0x78);

  assert.equal(coreCompiler.evalBitOps32("and32", 0xF0F0, 0x0FF0).value, 0x00F0);
  assert.equal(coreCompiler.evalBitOps32("or32", 0xF000, 0x000F).value, 0xF00F);
  assert.equal(coreCompiler.evalBitOps32("xor32", 0xAAAA, 0xFFFF).value, 0x5555);
  assert.equal(coreCompiler.evalBitOps32("shl32", 1, 5).value, 32);
  assert.equal(coreCompiler.evalBitOps32("shrS32", -16, 2).value, -4);
  assert.equal(coreCompiler.evalBitOps32("shrU32", -16, 2).value, 1073741820);
  assert.equal(coreCompiler.evalBitOps32("rotl32", 1, 31).value, -2147483648);
  assert.equal(coreCompiler.evalBitOps32("rotr32", 1, 1).value, -2147483648);
  // Explicitly masked shift count (> 31) is admitted with mod-32 semantics
  assert.equal(coreCompiler.evalBitOps32("shl32", 1, 35, { isExplicitlyMasked: true }).value, 8);

  // Slice.equals constant-footprint byte equality in zero-import WASM
  const encUtf8 = new TextEncoder();
  assert.equal(coreCompiler.sliceEqualsBytesK3(new Uint8Array(0), new Uint8Array(0)), 1);
  assert.equal(coreCompiler.sliceEqualsBytesK3(encUtf8.encode("fungi.gir.v2"), encUtf8.encode("fungi.gir.v2")), 1);
  assert.equal(coreCompiler.sliceEqualsBytesK3(encUtf8.encode("fungi.gir.v2"), encUtf8.encode("fungi.gir.v1")), -1);
  assert.equal(coreCompiler.sliceEqualsBytesK3(encUtf8.encode("abc"), encUtf8.encode("abcd")), -1);

  // 5. Structured loop continuation (else { continue }) with explicit K3 exit preservation
  const loopSpec = {
    inBoundedWhile: true,
    hasProvenBound: true,
    thenArmKind: coreCompiler.STRUCTURED_ARM_KIND.RETURN,
    elseArmKind: coreCompiler.STRUCTURED_ARM_KIND.CONTINUE,
    hasBreak: false,
    hasElseIf: false,
    hasTryCatch: false,
    hasNullOrNaN: false,
    loopLabel: "scan",
  };
  assert.equal(coreCompiler.validateStructuredLoopContinueK3(loopSpec), 1);
  const lowered = coreCompiler.lowerStructuredWhileContinueWat(loopSpec);
  assert.equal(lowered.verdict, 1);
  assert.ok(lowered.wat.includes("(loop $loop_scan"));
  assert.ok(lowered.wat.includes("(else (br $loop_scan))"));

  // 6. Linear-memory zero-scrubbing & 24-file host hygiene audit
  const memAfter = new Uint8Array(v2Low.memory.buffer).subarray(0, 256);
  assert.ok(memAfter.every((byte) => byte === 0), "v2LoweringPolicy linear memory must be zero-scrubbed");

  const hygiene = coreCompiler.auditHostHygiene(path.join(PKG_ROOT, "host"));
  assert.equal(hygiene.ok, true);
  assert.equal(hygiene.hostModuleCount, 32);
  assert.equal(hygiene.wasmModuleCount, 27);
  assert.equal(hygiene.tsImportCount, 0);
  assert.equal(hygiene.regexCount, 0);
  assert.equal(hygiene.setMapCount, 0);
});

test("Slice V2-2 mutation tests: dropping/bypassing K3 exits, bounds, overflow, taint, hygiene, or certificate checks fails closed", async () => {
  const validLoop = {
    inBoundedWhile: true,
    hasProvenBound: true,
    thenArmKind: coreCompiler.STRUCTURED_ARM_KIND.RETURN,
    elseArmKind: coreCompiler.STRUCTURED_ARM_KIND.CONTINUE,
    hasBreak: false,
    hasElseIf: false,
    hasTryCatch: false,
    hasNullOrNaN: false,
  };

  // Mutation A: dropped/bypassed K3 exit or forbidden control flow -> must fail closed (-1 or 0)
  assert.equal(coreCompiler.validateStructuredLoopContinueK3({ ...validLoop, elseArmKind: coreCompiler.STRUCTURED_ARM_KIND.FALLTHROUGH }), -1);
  assert.equal(coreCompiler.validateStructuredLoopContinueK3({ ...validLoop, thenArmKind: coreCompiler.STRUCTURED_ARM_KIND.FALLTHROUGH }), -1);
  assert.equal(coreCompiler.validateStructuredLoopContinueK3({ ...validLoop, inBoundedWhile: false }), -1);
  assert.equal(coreCompiler.validateStructuredLoopContinueK3({ ...validLoop, hasBreak: true }), -1);
  assert.equal(coreCompiler.validateStructuredLoopContinueK3({ ...validLoop, hasElseIf: true }), -1);
  assert.equal(coreCompiler.validateStructuredLoopContinueK3({ ...validLoop, hasTryCatch: true }), -1);
  assert.equal(coreCompiler.validateStructuredLoopContinueK3({ ...validLoop, hasNullOrNaN: true }), -1);
  assert.equal(coreCompiler.validateStructuredLoopContinueK3({ ...validLoop, hasProvenBound: false }), 0);

  // Mutation B: bypassed Slice.equals bounds or trust checks -> must fail closed (-1 or 0)
  assert.equal(coreCompiler.sliceEqualsContractGateK3(-1, 4, 32768, 1, 1), -1);
  assert.equal(coreCompiler.sliceEqualsContractGateK3(32769, 32769, 32768, 1, 1), -1);
  assert.equal(coreCompiler.sliceEqualsBytesK3(new Uint8Array([1, 2]), new Uint8Array([1, 2]), { trustAK3: 0 }), 0);
  assert.equal(coreCompiler.sliceEqualsBytesK3(new Uint8Array([1, 2]), new Uint8Array([1, 2]), { trustBK3: -1 }), -1);
  // Single-byte mutations at first, middle, and last positions
  const baseBytes = new Uint8Array([10, 20, 30, 40, 50]);
  for (const pos of [0, 2, 4]) {
    const mutated = new Uint8Array(baseBytes);
    mutated[pos] = mutated[pos] ^ 1;
    assert.equal(coreCompiler.sliceEqualsBytesK3(baseBytes, mutated), -1);
  }

  // Mutation C: bypassed overflow, shift-count, or secret-taint checks -> must fail closed (-1 or 0)
  assert.equal(coreCompiler.proveLoopAccumulatorV2({ accLo: 2147483640n, accHi: 2147483640n, maxIters: 8n, deltaLo: 0n, deltaHi: 1n }).verdict, -1);
  assert.equal(coreCompiler.proveLoopAccumulatorV2({ accLo: -2147483640n, accHi: -2147483640n, maxIters: 9n, deltaLo: -1n, deltaHi: 0n }).verdict, -1);
  assert.equal(coreCompiler.proveLoopAccumulatorV2({ accLo: 0n, accHi: 0n, maxIters: undefined, deltaLo: 0n, deltaHi: 1n }).verdict, 0);
  assert.equal(coreCompiler.evalBitOps32("shl32", 1, 32).verdict, -1);
  assert.equal(coreCompiler.evalBitOps32("shl32", 1, -1).verdict, -1);
  assert.equal(coreCompiler.evalBitOps32("xor32", 1, 2, { secretTaintK3: 1, isAuditedCryptoModule: false }).verdict, -1);
  assert.equal(coreCompiler.evalBitOps32("xor32", 1, 2, { secretTaintK3: 0, isAuditedCryptoModule: false }).verdict, 0);
  assert.equal(coreCompiler.evalBitOps32("xor32", 1, 2, { secretTaintK3: 1, isAuditedCryptoModule: true }).verdict, 1);

  // Mutation D: bypassed interval-certificate v2 checks -> must fail closed (-1 or 0)
  const goodCert = {
    schema: coreCompiler.INTERVAL_CERTIFICATE_V2_SCHEMA,
    obligation: "mutation.check",
    lo: 0n,
    hi: 100n,
    boundLo: 0n,
    boundHi: 1000n,
    claimed: 1,
    digest: "",
  };
  goodCert.digest = coreCompiler.computeIntervalCertificateV2Digest(goodCert);
  assert.equal(coreCompiler.verifyIntervalCertificateV2(goodCert).verdict, 1);

  // D1: tampered digest
  const badDigestCert = { ...goodCert, digest: goodCert.digest.slice(0, -1) + (goodCert.digest.endsWith("0") ? "1" : "0") };
  assert.equal(coreCompiler.verifyIntervalCertificateV2(badDigestCert).verdict, 0);
  // D2: overflowed hi with recomputed digest (independent BigInt re-check must catch!)
  const ovfCert = { ...goodCert, hi: 2147483648n, boundHi: 2147483648n };
  ovfCert.digest = coreCompiler.computeIntervalCertificateV2Digest(ovfCert);
  assert.equal(coreCompiler.verifyIntervalCertificateV2(ovfCert).verdict, 0);
  // D3: refused --unproved bypass (unprovedFlag = 1 or 0)
  assert.equal(coreCompiler.verifyIntervalCertificateV2(goodCert, { unprovedFlag: 1 }).verdict, 0);
  assert.equal(coreCompiler.verifyIntervalCertificateV2(goodCert, { unprovedFlag: 0 }).verdict, 0);
  // D4: skipped re-check
  assert.equal(coreCompiler.verifyIntervalCertificateV2(goodCert, { skipRecheck: true }).verdict, 0);
  // D5: out-of-domain K3 token (2 or wire -128) returns UNKNOWN (0)
  assert.equal(coreCompiler.verifyIntervalCertificateV2(goodCert, { trustedVerdict: 2 }).verdict, 0);
  assert.equal(coreCompiler.verifyIntervalCertificateV2(goodCert, { trustedVerdict: -128 }).verdict, 0);
  // D6: trusted deny (-1) returns DENY (-1)
  assert.equal(coreCompiler.verifyIntervalCertificateV2(goodCert, { trustedVerdict: -1 }).verdict, -1);

  // Mutation E: hygienic slot collision -> must fail closed (-1)
  assert.equal(coreCompiler.validateHygienicSlotsK3(["$param_0_x", "$p0"]), -1);
  assert.equal(coreCompiler.validateHygienicSlotsK3(["$param_0_x", "$u_x", "$u_x"]), -1);
});

test("Slice V2-3: compiler_v2_memory_link_policy.wasm Region/CapPtr/SecretBuf handles, checked bounds, ResourceLimiter, temporal revocation, RD-1414 copy quarantine, M05 scrub, and gir.link.* DAG", async () => {
  const wasmBytes = fs.readFileSync(path.join(PKG_ROOT, "wasm", "compiler_v2_memory_link_policy.wasm"));
  const wasmMod = new WebAssembly.Module(wasmBytes);
  assert.equal(WebAssembly.Module.imports(wasmMod).length, 0);

  // 1. Handle descriptors & permission bitmask subset (RD-1410, RD-1524)
  assert.equal(coreCompiler.validateHandleDescriptorK3({
    handleKind: coreCompiler.HANDLE_KIND.REGION,
    permMask: coreCompiler.MEM_PERM.READ | coreCompiler.MEM_PERM.WRITE,
    ownerId: "owner-galerina-1",
    isAmbient: false,
  }), 1);
  assert.equal(coreCompiler.validateHandleDescriptorK3({
    handleKind: coreCompiler.HANDLE_KIND.CAP_PTR,
    permMask: coreCompiler.MEM_PERM.READ | coreCompiler.MEM_PERM.TRANSFER,
    ownerId: "owner-galerina-1",
    isAmbient: false,
  }), 1);
  assert.equal(coreCompiler.validateHandleDescriptorK3({
    handleKind: coreCompiler.HANDLE_KIND.SECRET_BUF,
    permMask: coreCompiler.MEM_PERM.READ | coreCompiler.MEM_PERM.WRITE | coreCompiler.MEM_PERM.SCRUB_ON_DROP,
    ownerId: "owner-galerina-1",
    isAmbient: false,
  }), 1);
  // SecretBuf without SCRUB_ON_DROP bit is denied (-1)
  assert.equal(coreCompiler.validateHandleDescriptorK3({
    handleKind: coreCompiler.HANDLE_KIND.SECRET_BUF,
    permMask: coreCompiler.MEM_PERM.READ | coreCompiler.MEM_PERM.WRITE,
    ownerId: "owner-galerina-1",
    isAmbient: false,
  }), -1);
  // Ambient / unowned / out-of-domain masks denied (-1)
  assert.equal(coreCompiler.validateHandleDescriptorK3({ handleKind: 1, permMask: 3, ownerId: "o", isAmbient: true }), -1);
  assert.equal(coreCompiler.validateHandleDescriptorK3({ handleKind: 1, permMask: 3, ownerId: "", isAmbient: false }), -1);
  assert.equal(coreCompiler.validateHandleDescriptorK3({ handleKind: 1, permMask: 0, ownerId: "o", isAmbient: false }), -1);
  assert.equal(coreCompiler.validateHandleDescriptorK3({ handleKind: 1, permMask: 16, ownerId: "o", isAmbient: false }), -1);
  assert.equal(coreCompiler.checkPermissionSubsetK3(coreCompiler.MEM_PERM.READ, coreCompiler.MEM_PERM.READ | coreCompiler.MEM_PERM.WRITE), 1);
  assert.equal(coreCompiler.checkPermissionSubsetK3(coreCompiler.MEM_PERM.WRITE, coreCompiler.MEM_PERM.READ), -1);

  // 2. Checked memory offset/length/alignment arithmetic (fail-closed)
  assert.equal(coreCompiler.checkedMemoryAccessK3({
    base: 64, offset: 32, accessLen: 16, align: 16, regionExtent: 128, extentKnown: true, handleVerified: true,
  }), 1);
  assert.equal(coreCompiler.checkedMemoryAccessK3({
    base: 64, offset: 32, accessLen: 33, align: 16, regionExtent: 128, extentKnown: true, handleVerified: true,
  }), -1); // OOB
  assert.equal(coreCompiler.checkedMemoryAccessK3({
    base: 64, offset: 4, accessLen: 8, align: 8, regionExtent: 128, extentKnown: true, handleVerified: true,
  }), -1); // misaligned (68 % 8 != 0)
  assert.equal(coreCompiler.checkedMemoryAccessK3({
    base: 1073741820, offset: 16, accessLen: 8, align: 4, regionExtent: 1073741823, extentKnown: true, handleVerified: true,
  }), -1); // overflow-safe OOB
  assert.equal(coreCompiler.checkedMemoryAccessK3({
    base: 0, offset: 0, accessLen: 8, align: 8, regionExtent: 128, extentKnown: false, handleVerified: true,
  }), 0); // UNKNOWN extent -> 0
  assert.equal(coreCompiler.checkedMemoryAccessK3({
    base: 0, offset: 0, accessLen: 8, align: 8, regionExtent: 128, extentKnown: true, handleVerified: false,
  }), 0); // unverified handle -> 0

  // 3. Wasmtime-aligned multi-memory ResourceLimiter growth gate
  const page = coreCompiler.WASM_PAGE_BYTES;
  assert.equal(coreCompiler.checkResourceLimiterGrowthK3({
    currentBytes: page, desiredBytes: 2 * page, perMemLimit: 4 * page,
    aggregateCurrent: 2 * page, aggregateLimit: 4 * page, limitKnown: true,
  }), 1);
  // Exceeds aggregate ceiling even though per-memory ceiling would allow it
  assert.equal(coreCompiler.checkResourceLimiterGrowthK3({
    currentBytes: page, desiredBytes: 3 * page, perMemLimit: 4 * page,
    aggregateCurrent: 3 * page, aggregateLimit: 4 * page, limitKnown: true,
  }), -1);
  // Unbounded (limitKnown: false) -> UNKNOWN (0)
  assert.equal(coreCompiler.checkResourceLimiterGrowthK3({
    currentBytes: page, desiredBytes: 2 * page, perMemLimit: 4 * page,
    aggregateCurrent: page, aggregateLimit: 4 * page, limitKnown: false,
  }), 0);

  // 4. Owner-issued allocation identity & 64-bit generation gate
  const gen = (5n << 31n) + 42n;
  const tok = coreCompiler.computeOwnerAllocationToken({
    ownerId: "galerina-mem-owner", regionId: "reg-01", generation: gen, extent: 4096,
  });
  assert.equal(coreCompiler.verifyOwnerAllocationK3({
    ownerIssuedToken: tok,
    expectedToken: tok,
    callerSelfAccountedOnly: false,
    capOwnerId: "galerina-mem-owner",
    regionOwnerId: "galerina-mem-owner",
    capGeneration: gen,
    regionGeneration: gen,
  }), 1);

  // 5. Ownership transfer state machine & RD-1414 consumer-copy quarantine
  assert.equal(coreCompiler.ownershipTransitionK3({
    state: coreCompiler.OWNERSHIP_STATE.OWNED,
    op: coreCompiler.OWNERSHIP_OP.MOVE,
    activeBorrowers: 0,
    unaccountedCopies: 0,
    capGeneration: gen,
    currentRegionGeneration: gen,
  }), 1);
  const cleanRel = coreCompiler.releaseRegionWithCopyQuarantine(
    { state: coreCompiler.OWNERSHIP_STATE.COPIED, activeBorrowers: 0, generation: gen },
    [{ copyId: "c1", consumerId: "slide-worker", accounted: true, verified: true }],
  );
  assert.equal(cleanRel.verdict, 1);
  assert.equal(cleanRel.regionState, coreCompiler.OWNERSHIP_STATE.RELEASED);
  assert.equal(cleanRel.copies[0].state, coreCompiler.OWNERSHIP_STATE.RELEASED);

  // Unaccounted consumer copy -> quarantined & fail-closed (-1)
  const qRel = coreCompiler.releaseRegionWithCopyQuarantine(
    { state: coreCompiler.OWNERSHIP_STATE.COPIED, activeBorrowers: 0, generation: gen },
    [
      { copyId: "c1", consumerId: "slide-worker", accounted: true, verified: true },
      { copyId: "c2", consumerId: "lyth-worker", accounted: false, verified: false },
    ],
  );
  assert.equal(qRel.verdict, -1);
  assert.equal(qRel.regionState, coreCompiler.OWNERSHIP_STATE.QUARANTINED);
  assert.equal(qRel.copies[0].state, coreCompiler.OWNERSHIP_STATE.RELEASED);
  assert.equal(qRel.copies[1].state, coreCompiler.OWNERSHIP_STATE.QUARANTINED);

  // 6. Mandatory SecretBuf zero-scrub release gate (M05)
  const zeroDigest = crypto.createHash("sha256").update(Buffer.alloc(32, 0)).digest("hex");
  const receipt = coreCompiler.computeSecretScrubReceipt({
    regionId: "sec-01", generation: gen, byteLen: 32, zeroDigest,
  });
  assert.equal(coreCompiler.verifySecretBufReleaseK3({
    scrubReceipt: receipt,
    expectedReceipt: receipt,
    virtualLockOnly: false,
    scrubDominatesAllExits: true,
    nonCtEscapeDetected: false,
  }), 1);

  // 7. Multi-module linking policy & canonical key-order-independent digest (gir.link.*)
  const hA = crypto.createHash("sha256").update("modA").digest("hex");
  const hB = crypto.createHash("sha256").update("modB").digest("hex");
  const lt1 = {
    schema: coreCompiler.LINK_TABLE_SCHEMA,
    entries: [
      { module: "core.helpers", exportName: "k3And", tier: "core-helpers", wasmSha256: hA, ambientImports: [], dependsOn: [] },
      { module: "fungi.mem", exportName: "checkedAccess", tier: "fungi-helpers", wasmSha256: hB, ambientImports: [], dependsOn: ["core.helpers"] },
    ],
  };
  const lt2 = {
    schema: coreCompiler.LINK_TABLE_SCHEMA,
    entries: [
      { dependsOn: ["core.helpers"], ambientImports: [], wasmSha256: hB, tier: "fungi-helpers", exportName: "checkedAccess", module: "fungi.mem" },
      { dependsOn: [], ambientImports: [], wasmSha256: hA, tier: "core-helpers", exportName: "k3And", module: "core.helpers" },
    ],
  };
  const lr1 = coreCompiler.validateLinkTable(lt1, { expectedHashes: { "core.helpers": hA, "fungi.mem": hB } });
  const lr2 = coreCompiler.validateLinkTable(lt2, { expectedHashes: { "core.helpers": hA, "fungi.mem": hB } });
  assert.equal(lr1.verdict, 1);
  assert.equal(lr1.dagVerdict, 1);
  assert.equal(lr1.digest, lr2.digest);

  // 8. Host hygiene audit (25 host files, 24 zero-import WASM modules)
  const hygiene = coreCompiler.auditHostHygiene(path.join(PKG_ROOT, "host"));
  assert.equal(hygiene.verdict, 1);
  assert.equal(hygiene.hostModuleCount, 32);
  assert.equal(hygiene.wasmModuleCount, 27);
  assert.equal(hygiene.tsImportCount, 0);
  assert.equal(hygiene.regexCount, 0);
  assert.equal(hygiene.setMapCount, 0);
});

test("Slice V2-3 mutation tests: dropping/bypassing generation, owner token, bounds, borrower drain, copy quarantine, scrub receipt, hash pin, or DAG acyclicity fails closed", async () => {
  const gen = (7n << 31n) + 99n;
  const tok = coreCompiler.computeOwnerAllocationToken({
    ownerId: "owner-1", regionId: "reg-1", generation: gen, extent: 1024,
  });

  // M1: Stale generation/epoch claim -> DENY (-1)
  assert.equal(coreCompiler.verifyOwnerAllocationK3({
    ownerIssuedToken: tok, expectedToken: tok, callerSelfAccountedOnly: false,
    capOwnerId: "owner-1", regionOwnerId: "owner-1", capGeneration: gen - 1n, regionGeneration: gen,
  }), -1);
  assert.equal(coreCompiler.ownershipTransitionK3({
    state: coreCompiler.OWNERSHIP_STATE.OWNED, op: coreCompiler.OWNERSHIP_OP.READ,
    activeBorrowers: 0, unaccountedCopies: 0, capGeneration: gen - 1n, currentRegionGeneration: gen,
  }), -1);

  // M2: Caller-supplied self-accounting alone / missing or forged owner token -> fail closed (-1 / 0)
  assert.equal(coreCompiler.verifyOwnerAllocationK3({
    ownerIssuedToken: tok, expectedToken: tok, callerSelfAccountedOnly: true,
    capOwnerId: "owner-1", regionOwnerId: "owner-1", capGeneration: gen, regionGeneration: gen,
  }), -1);
  assert.equal(coreCompiler.verifyOwnerAllocationK3({
    ownerIssuedTokenValid: 0, callerSelfAccountedOnly: false,
    capOwnerId: "owner-1", regionOwnerId: "owner-1", capGeneration: gen, regionGeneration: gen,
  }), 0);
  assert.equal(coreCompiler.verifyOwnerAllocationK3({
    ownerIssuedToken: "0".repeat(64), expectedToken: tok, callerSelfAccountedOnly: false,
    capOwnerId: "owner-1", regionOwnerId: "owner-1", capGeneration: gen, regionGeneration: gen,
  }), -1);

  // M3: Bounds & alignment bypasses -> DENY (-1)
  assert.equal(coreCompiler.checkedMemoryAccessK3({
    base: 1000, offset: 16, accessLen: 16, align: 8, regionExtent: 1024, extentKnown: true, handleVerified: true,
  }), -1);
  assert.equal(coreCompiler.checkedMemoryAccessK3({
    base: 0, offset: 3, accessLen: 4, align: 4, regionExtent: 1024, extentKnown: true, handleVerified: true,
  }), -1);
  assert.equal(coreCompiler.checkedMemoryAccessK3({
    base: 0, offset: 0, accessLen: 4, align: 3, regionExtent: 1024, extentKnown: true, handleVerified: true,
  }), -1); // non-power-of-two alignment

  // M4: Release / write / move while borrowers active (borrower drain not satisfied) -> DENY (-1)
  assert.equal(coreCompiler.ownershipTransitionK3({
    state: coreCompiler.OWNERSHIP_STATE.OWNED, op: coreCompiler.OWNERSHIP_OP.RELEASE,
    activeBorrowers: 1, unaccountedCopies: 0, capGeneration: gen, currentRegionGeneration: gen,
  }), -1);
  assert.equal(coreCompiler.ownershipTransitionK3({
    state: coreCompiler.OWNERSHIP_STATE.OWNED, op: coreCompiler.OWNERSHIP_OP.WRITE,
    activeBorrowers: 1, unaccountedCopies: 0, capGeneration: gen, currentRegionGeneration: gen,
  }), -1);
  assert.equal(coreCompiler.ownershipTransitionK3({
    state: coreCompiler.OWNERSHIP_STATE.MOVED, op: coreCompiler.OWNERSHIP_OP.READ,
    activeBorrowers: 0, unaccountedCopies: 0, capGeneration: gen, currentRegionGeneration: gen,
  }), -1); // use-after-move

  // M5: Consumer-copy quarantine (RD-1414) — unverified copy -> UNKNOWN (0) & QUARANTINED; unaccounted -> DENY (-1) & QUARANTINED
  const unvRel = coreCompiler.releaseRegionWithCopyQuarantine(
    { state: coreCompiler.OWNERSHIP_STATE.COPIED, activeBorrowers: 0, generation: gen },
    [{ copyId: "c-unv", consumerId: "slide", accounted: true, verified: false }],
  );
  assert.equal(unvRel.verdict, 0);
  assert.equal(unvRel.regionState, coreCompiler.OWNERSHIP_STATE.QUARANTINED);
  assert.equal(unvRel.copies[0].state, coreCompiler.OWNERSHIP_STATE.QUARANTINED);

  // M6: SecretBuf release without verified scrub receipt, VirtualLock-only, non-dominating scrub, or non-CT escape -> fail closed
  const zeroDigest = crypto.createHash("sha256").update(Buffer.alloc(16, 0)).digest("hex");
  const goodRec = coreCompiler.computeSecretScrubReceipt({ regionId: "s1", generation: gen, byteLen: 16, zeroDigest });
  assert.equal(coreCompiler.verifySecretBufReleaseK3({
    scrubVerified: 0, virtualLockOnly: false, scrubDominatesAllExits: true, nonCtEscapeDetected: false,
  }), 0); // missing proof -> 0
  assert.equal(coreCompiler.verifySecretBufReleaseK3({
    scrubReceipt: "f".repeat(64), expectedReceipt: goodRec, virtualLockOnly: false, scrubDominatesAllExits: true, nonCtEscapeDetected: false,
  }), -1); // forged receipt -> -1
  assert.equal(coreCompiler.verifySecretBufReleaseK3({
    scrubReceipt: goodRec, expectedReceipt: goodRec, virtualLockOnly: true, scrubDominatesAllExits: true, nonCtEscapeDetected: false,
  }), -1); // VirtualLock alone -> -1
  assert.equal(coreCompiler.verifySecretBufReleaseK3({
    scrubReceipt: goodRec, expectedReceipt: goodRec, virtualLockOnly: false, scrubDominatesAllExits: false, nonCtEscapeDetected: false,
  }), 0); // non-dominating CFG scrub -> 0
  assert.equal(coreCompiler.verifySecretBufReleaseK3({
    scrubReceipt: goodRec, expectedReceipt: goodRec, virtualLockOnly: false, scrubDominatesAllExits: true, nonCtEscapeDetected: true,
  }), -1); // non-CT escape -> -1

  // M7: Link-table ABI/WASM hash pinning, ambient imports, TCB cross-tier violation, and DAG cycles
  const h1 = crypto.createHash("sha256").update("m1").digest("hex");
  const h2 = crypto.createHash("sha256").update("m2").digest("hex");
  // Missing hash -> UNKNOWN (0)
  assert.equal(coreCompiler.validateLinkTable({
    schema: coreCompiler.LINK_TABLE_SCHEMA,
    entries: [{ module: "m1", exportName: "f", tier: "core-helpers", wasmSha256: "", ambientImports: [], dependsOn: [] }],
  }).verdict, 0);
  // Mismatched hash -> DENY (-1)
  assert.equal(coreCompiler.validateLinkTable({
    schema: coreCompiler.LINK_TABLE_SCHEMA,
    entries: [{ module: "m1", exportName: "f", tier: "core-helpers", wasmSha256: h2, ambientImports: [], dependsOn: [] }],
  }, { expectedHashes: { m1: h1 } }).verdict, -1);
  // Ambient import -> DENY (-1)
  assert.equal(coreCompiler.validateLinkTable({
    schema: coreCompiler.LINK_TABLE_SCHEMA,
    entries: [{ module: "m1", exportName: "f", tier: "core-helpers", wasmSha256: h1, ambientImports: ["env.clock"], dependsOn: [] }],
  }).verdict, -1);
  // Cross-tier TCB violation (core-helpers depending on fungi-helpers) -> DENY (-1)
  assert.equal(coreCompiler.validateLinkTable({
    schema: coreCompiler.LINK_TABLE_SCHEMA,
    entries: [
      { module: "fh", exportName: "helper", tier: "fungi-helpers", wasmSha256: h1, ambientImports: [], dependsOn: [] },
      { module: "ch", exportName: "core", tier: "core-helpers", wasmSha256: h2, ambientImports: [], dependsOn: ["fh"] },
    ],
  }).verdict, -1);
  // Self-loop -> DENY (-1)
  const selfLoop = coreCompiler.validateLinkTable({
    schema: coreCompiler.LINK_TABLE_SCHEMA,
    entries: [{ module: "m1", exportName: "f", tier: "core-helpers", wasmSha256: h1, ambientImports: [], dependsOn: ["m1"] }],
  });
  assert.equal(selfLoop.verdict, -1);
  assert.equal(selfLoop.hasSelfLoop, true);
  // Multi-hop cycle (a -> b -> c -> a) -> DENY (-1)
  const cycleRes = coreCompiler.validateLinkTable({
    schema: coreCompiler.LINK_TABLE_SCHEMA,
    entries: [
      { module: "a", exportName: "fa", tier: "fungi-helpers", wasmSha256: h1, ambientImports: [], dependsOn: ["c"] },
      { module: "b", exportName: "fb", tier: "fungi-helpers", wasmSha256: h1, ambientImports: [], dependsOn: ["a"] },
      { module: "c", exportName: "fc", tier: "fungi-helpers", wasmSha256: h1, ambientImports: [], dependsOn: ["b"] },
    ],
  });
  assert.equal(cycleRes.verdict, -1);
  assert.equal(cycleRes.dagVerdict, -1);
  assert.equal(cycleRes.hasCycle, true);
});

test("Slice V2-4: compiler_v2_pq_thermal_policy.wasm PQ constant-time, FIPS 203-205, fixed arrays, thermal hysteresis, Lyth-Weaver work admission, and Wasmtime fuel/epoch budgets", () => {
  const wasmBytes = fs.readFileSync(path.join(PKG_ROOT, "wasm", "compiler_v2_pq_thermal_policy.wasm"));
  const wasmMod = new WebAssembly.Module(wasmBytes);
  assert.equal(WebAssembly.Module.imports(wasmMod).length, 0);

  // 1. Constant-time & secret-taint isolation gates (gir.ct.*, gir.slice.ct_eq)
  assert.equal(coreCompiler.ctSecretTaintGateK3({
    secretBranch: false, secretIndex: false, secretVarTimeOp: false, secretEarlyExit: false,
  }), 1);
  assert.equal(coreCompiler.ctSelectGateK3({
    condMask: 0, operandSecretTaint: true, hasBranchlessLowering: true,
  }), 1);
  assert.equal(coreCompiler.ctSelectGateK3({
    condMask: 1, operandSecretTaint: true, hasBranchlessLowering: true,
  }), 1);
  assert.equal(coreCompiler.ctSliceCompareContractGateK3({
    lenA: 32, lenB: 32, maxFootprint: 4096, secretTainted: true, usesCtKernel: true, scrubOnExit: true,
  }), 1);

  const keyA = Uint8Array.from([0xde, 0xad, 0xbe, 0xef, 0x11, 0x22, 0x33, 0x44]);
  const keyB = Uint8Array.from([0xde, 0xad, 0xbe, 0xef, 0x11, 0x22, 0x33, 0x44]);
  const keyDiffFirst = Uint8Array.from([0xdf, 0xad, 0xbe, 0xef, 0x11, 0x22, 0x33, 0x44]);
  const keyDiffLast = Uint8Array.from([0xde, 0xad, 0xbe, 0xef, 0x11, 0x22, 0x33, 0x45]);
  assert.equal(coreCompiler.ctSliceEqualsBytesK3(keyA, keyB), 1);
  assert.equal(coreCompiler.ctSliceEqualsBytesK3(keyA, keyDiffFirst), -1);
  assert.equal(coreCompiler.ctSliceEqualsBytesK3(keyA, keyDiffLast), -1);
  assert.equal(coreCompiler.ctSliceEqualsBytesK3(keyA, keyA.slice(0, 7)), -1);
  assert.equal(coreCompiler.ctSliceEqualsBytesK3(new Uint8Array(0), new Uint8Array(0)), 1);
  assert.equal(coreCompiler.ctSliceEqualsBytesK3("not-bytes", keyB), 0);

  // Verify linear memory zero-scrubbing after CT slice compare
  const pqMem = new Uint8Array(coreCompiler.wasmModules.v2PqThermalPolicy.memory.buffer);
  let nonZeroBytes = 0;
  for (let i = 0; i < 128; i++) {
    if (pqMem[i] !== 0) nonZeroBytes++;
  }
  assert.equal(nonZeroBytes, 0);

  // 2. All 9 NIST FIPS 203 / 204 / 205 parameter sets (exact byte sizes)
  for (const [name, spec] of Object.entries(coreCompiler.PQ_PARAM_SETS)) {
    assert.equal(coreCompiler.validatePqParamSetK3(spec), 1, name + " must admit");
  }
  assert.equal(coreCompiler.validatePqParamSetK3({
    algFamily: "ML-KEM", paramSetId: 768, pkBytes: 1184, skBytes: 2400, ctOrSigBytes: 1088,
  }), 1);
  assert.equal(coreCompiler.validatePqParamSetK3({
    algFamily: "ML-DSA", paramSetId: 65, pkBytes: 1952, skBytes: 4032, ctOrSigBytes: 3309,
  }), 1);
  assert.equal(coreCompiler.validatePqParamSetK3({
    algFamily: "SLH-DSA", paramSetId: 128, pkBytes: 32, skBytes: 64, ctOrSigBytes: 7856,
  }), 1);

  // 3. Fixed-array contracts (Bytes<N>, Int32[N], zero dynamic heap allocation)
  assert.equal(coreCompiler.validateFixedArrayContractK3({
    elemSizeBytes: 1, fixedLen: 1184, maxTotalBytes: 4096, dynamicHeapAlloc: false, indexVerified: true,
  }), 1);
  assert.equal(coreCompiler.validateFixedArrayContractK3({
    elemSizeBytes: 4, fixedLen: 256, maxTotalBytes: 1024, dynamicHeapAlloc: false, indexVerified: true,
  }), 1);

  // 4. Thermal hysteresis & telemetry validity (RD-0513, RD-0711: 70C resume, 75C pause, 90C hard-stop)
  assert.equal(coreCompiler.validateThermalThresholdsK3(), 1);
  assert.equal(coreCompiler.thermalTelemetryValidityK3({
    sensorPresent: true, tempTenthsC: 650, sensorAgeMs: 250, maxSensorAgeMs: 5000, sensorDeltaTenthsC: 15, maxDeltaTenthsC: 50,
  }), 1);

  const cool = coreCompiler.evaluateThermalPolicy({ tempTenthsC: 650, wasPaused: false, sensorAgeMs: 200 });
  assert.equal(cool.verdict, 1);
  assert.equal(cool.admit, true);

  const paused = coreCompiler.evaluateThermalPolicy({ tempTenthsC: 750, wasPaused: false, sensorAgeMs: 200 });
  assert.equal(paused.verdict, 0);
  assert.equal(paused.shouldPause, true);

  const hystHold = coreCompiler.evaluateThermalPolicy({ tempTenthsC: 725, wasPaused: true, sensorAgeMs: 200 });
  assert.equal(hystHold.verdict, 0);
  assert.equal(hystHold.shouldPause, true);

  const hystNotPaused = coreCompiler.evaluateThermalPolicy({ tempTenthsC: 725, wasPaused: false, sensorAgeMs: 200 });
  assert.equal(hystNotPaused.verdict, 1);

  const resumed = coreCompiler.evaluateThermalPolicy({ tempTenthsC: 700, wasPaused: true, sensorAgeMs: 200 });
  assert.equal(resumed.verdict, 1);
  assert.equal(resumed.admit, true);

  const hardStop = coreCompiler.evaluateThermalPolicy({ tempTenthsC: 900, wasPaused: false, sensorAgeMs: 200 });
  assert.equal(hardStop.verdict, -1);
  assert.equal(hardStop.shouldHardStop, true);

  // 5. Lyth-Weaver CPU/GPU work admission
  assert.equal(coreCompiler.hardwareWorkAdmissionGateK3({
    totalLogicalThreads: 16, requestedThreads: 15, minFreeThreads: 1, gpuPowerLimitW: 300, requestedGpuPowerW: 250, modifiesHardwareSettings: false,
  }), 1);

  // 6. Wasmtime fuel & epoch interruption budgets
  assert.equal(coreCompiler.wasmtimeBudgetEnvelopeGateK3({
    consumeFuelEnabled: true, maxFuel: 1000000, fuelConsumed: 250000,
    epochInterruptionEnabled: true, epochDeadlineTicks: 100, elapsedEpochTicks: 10, loweredDeadlineInFlight: false,
  }), 1);
  assert.equal(coreCompiler.wasmtimeFuelExhaustionExitK3({ fuelRemaining: 500, epochRemaining: 10 }), 1);
  assert.equal(coreCompiler.wasmtimeFuelExhaustionExitK3({ fuelRemaining: 0, epochRemaining: 10 }), 0);
  assert.equal(coreCompiler.wasmtimeFuelExhaustionExitK3({ fuelRemaining: 500, epochRemaining: 0 }), 0);

  // 7. Combined K3 conjunction & 25-module host hygiene audit
  assert.equal(coreCompiler.combinePqThermalVerdictsK3({ ctV: 1, pqV: 1, thermalV: 1, hwV: 1, budgetV: 1 }), 1);
  assert.equal(coreCompiler.combinePqThermalVerdictsK3({ ctV: 1, pqV: 1, thermalV: 0, hwV: 1, budgetV: 1 }), 0);
  assert.equal(coreCompiler.combinePqThermalVerdictsK3({ ctV: 1, pqV: -1, thermalV: 0, hwV: 1, budgetV: 1 }), -1);

  const hygiene = coreCompiler.auditHostHygiene(path.join(PKG_ROOT, "host"));
  assert.equal(hygiene.ok, true);
  assert.equal(hygiene.verdict, 1);
  assert.equal(hygiene.hostModuleCount, 32);
  assert.equal(hygiene.wasmModuleCount, 27);
  assert.equal(hygiene.tsImportCount, 0);
  assert.equal(hygiene.regexCount, 0);
  assert.equal(hygiene.setMapCount, 0);
});

test("Slice V2-4 mutation suite: bypassing CT taint, PQ params, fixed-array, thermal hysteresis, telemetry, CPU/GPU, or Wasmtime fuel/epoch gates fails closed", () => {
  // M1: Secret-dependent branch, secret-indexed lookup, variable-time op, early-exit compare, and non-canonical ctSelect -> DENY (-1)
  assert.equal(coreCompiler.ctSecretTaintGateK3({ secretBranch: true }), -1);
  assert.equal(coreCompiler.ctSecretTaintGateK3({ secretIndex: true }), -1);
  assert.equal(coreCompiler.ctSecretTaintGateK3({ secretVarTimeOp: true }), -1);
  assert.equal(coreCompiler.ctSecretTaintGateK3({ secretEarlyExit: true }), -1);
  assert.equal(coreCompiler.ctSecretTaintGateK3({ secretBranch: 2 }), 0); // out-of-domain -> UNKNOWN (0)
  assert.equal(coreCompiler.ctSelectGateK3({ condMask: 2, operandSecretTaint: true, hasBranchlessLowering: true }), -1);
  assert.equal(coreCompiler.ctSelectGateK3({ condMask: 1, operandSecretTaint: true, hasBranchlessLowering: false }), -1);

  // M2: Non-CT compare on secret slice or missing scrub -> DENY (-1)
  assert.equal(coreCompiler.ctSliceCompareContractGateK3({
    lenA: 32, lenB: 32, maxFootprint: 4096, secretTainted: true, usesCtKernel: false, scrubOnExit: true,
  }), -1);
  assert.equal(coreCompiler.ctSliceCompareContractGateK3({
    lenA: 32, lenB: 32, maxFootprint: 4096, secretTainted: true, usesCtKernel: true, scrubOnExit: false,
  }), -1);
  assert.equal(coreCompiler.ctSliceCompareContractGateK3({
    lenA: 32769, lenB: 32769, maxFootprint: 32768, secretTainted: false, usesCtKernel: true, scrubOnExit: true,
  }), -1);

  // M3: Invalid / drifted NIST FIPS 203-205 PQ parameter sets -> fail closed
  assert.equal(coreCompiler.validatePqParamSetK3({
    algFamily: 4, paramSetId: 768, pkBytes: 1184, skBytes: 2400, ctOrSigBytes: 1088,
  }), 0); // unknown family -> 0
  assert.equal(coreCompiler.validatePqParamSetK3({
    algFamily: "ML-KEM", paramSetId: 256, pkBytes: 800, skBytes: 1632, ctOrSigBytes: 768,
  }), -1); // unsupported parameter set
  assert.equal(coreCompiler.validatePqParamSetK3({
    algFamily: "ML-KEM", paramSetId: 768, pkBytes: 1185, skBytes: 2400, ctOrSigBytes: 1088,
  }), -1); // pk drift
  assert.equal(coreCompiler.validatePqParamSetK3({
    algFamily: "ML-DSA", paramSetId: 65, pkBytes: 1952, skBytes: 4032, ctOrSigBytes: 3308,
  }), -1); // sig drift
  assert.equal(coreCompiler.validatePqParamSetK3({
    algFamily: "SLH-DSA", paramSetId: 128, pkBytes: 32, skBytes: 63, ctOrSigBytes: 7856,
  }), -1); // sk drift

  // M4: Fixed-array dynamic heap alloc, zero length, overrun, unverified index -> fail closed
  assert.equal(coreCompiler.validateFixedArrayContractK3({
    elemSizeBytes: 1, fixedLen: 1184, maxTotalBytes: 4096, dynamicHeapAlloc: true, indexVerified: true,
  }), -1);
  assert.equal(coreCompiler.validateFixedArrayContractK3({
    elemSizeBytes: 4, fixedLen: 0, maxTotalBytes: 4096, dynamicHeapAlloc: false, indexVerified: true,
  }), -1);
  assert.equal(coreCompiler.validateFixedArrayContractK3({
    elemSizeBytes: 4, fixedLen: 2048, maxTotalBytes: 4096, dynamicHeapAlloc: false, indexVerified: true,
  }), -1);
  assert.equal(coreCompiler.validateFixedArrayContractK3({
    elemSizeBytes: 4, fixedLen: 256, maxTotalBytes: 4096, dynamicHeapAlloc: false, indexVerified: false,
  }), 0);

  // M5: Thermal threshold cap & ordering bypasses -> DENY (-1)
  assert.equal(coreCompiler.validateThermalThresholdsK3({ resumeTenthsC: 700, pauseTenthsC: 750, hardStopTenthsC: 910 }), -1);
  assert.equal(coreCompiler.validateThermalThresholdsK3({ resumeTenthsC: 700, pauseTenthsC: 760, hardStopTenthsC: 900 }), -1);
  assert.equal(coreCompiler.validateThermalThresholdsK3({ resumeTenthsC: 710, pauseTenthsC: 750, hardStopTenthsC: 900 }), -1);
  assert.equal(coreCompiler.validateThermalThresholdsK3({ resumeTenthsC: 750, pauseTenthsC: 750, hardStopTenthsC: 900 }), -1);
  assert.equal(coreCompiler.validateThermalThresholdsK3({ resumeTenthsC: 700, pauseTenthsC: 900, hardStopTenthsC: 900 }), -1);

  // M6: Missing, stale, out-of-range, or inconsistent thermal sensors -> never +1
  assert.equal(coreCompiler.evaluateThermalPolicy({ sensorPresent: false, tempTenthsC: 500 }).verdict, 0);
  assert.equal(coreCompiler.evaluateThermalPolicy({ sensorPresent: true, tempTenthsC: 500, sensorAgeMs: 5001, maxSensorAgeMs: 5000 }).verdict, 0);
  assert.equal(coreCompiler.evaluateThermalPolicy({ sensorPresent: true, tempTenthsC: -10 }).verdict, -1);
  assert.equal(coreCompiler.evaluateThermalPolicy({ sensorPresent: true, tempTenthsC: 1600 }).verdict, -1);
  assert.equal(coreCompiler.evaluateThermalPolicy({ sensorPresent: true, tempTenthsC: 600, sensorAgeMs: -1 }).verdict, -1);
  assert.equal(coreCompiler.evaluateThermalPolicy({ sensorPresent: true, tempTenthsC: 600, sensorDeltaTenthsC: 51, maxDeltaTenthsC: 50 }).verdict, -1);

  // M7: CPU free-thread reservation, GPU power ceiling, and hardware-modification bypasses -> DENY (-1)
  assert.equal(coreCompiler.hardwareWorkAdmissionGateK3({
    totalLogicalThreads: 16, requestedThreads: 15, minFreeThreads: 1, gpuPowerLimitW: 300, requestedGpuPowerW: 250, modifiesHardwareSettings: true,
  }), -1);
  assert.equal(coreCompiler.hardwareWorkAdmissionGateK3({
    totalLogicalThreads: 16, requestedThreads: 16, minFreeThreads: 0, gpuPowerLimitW: 300, requestedGpuPowerW: 250, modifiesHardwareSettings: false,
  }), -1);
  assert.equal(coreCompiler.hardwareWorkAdmissionGateK3({
    totalLogicalThreads: 16, requestedThreads: 16, minFreeThreads: 1, gpuPowerLimitW: 300, requestedGpuPowerW: 250, modifiesHardwareSettings: false,
  }), -1);
  assert.equal(coreCompiler.hardwareWorkAdmissionGateK3({
    totalLogicalThreads: 1, requestedThreads: 1, minFreeThreads: 1, gpuPowerLimitW: 0, requestedGpuPowerW: 0, modifiesHardwareSettings: false,
  }), -1);
  assert.equal(coreCompiler.hardwareWorkAdmissionGateK3({
    totalLogicalThreads: 16, requestedThreads: 8, minFreeThreads: 1, gpuPowerLimitW: 300, requestedGpuPowerW: 301, modifiesHardwareSettings: false,
  }), -1);

  // M8: Wasmtime fuel & epoch budget bypasses & in-flight deadline lowering -> fail closed
  assert.equal(coreCompiler.wasmtimeBudgetEnvelopeGateK3({
    consumeFuelEnabled: false, maxFuel: 1000, fuelConsumed: 10, epochInterruptionEnabled: true, epochDeadlineTicks: 10, elapsedEpochTicks: 1,
  }), 0);
  assert.equal(coreCompiler.wasmtimeBudgetEnvelopeGateK3({
    consumeFuelEnabled: true, maxFuel: 1000, fuelConsumed: 10, epochInterruptionEnabled: false, epochDeadlineTicks: 10, elapsedEpochTicks: 1,
  }), 0);
  assert.equal(coreCompiler.wasmtimeBudgetEnvelopeGateK3({
    consumeFuelEnabled: true, maxFuel: 0, fuelConsumed: 0, epochInterruptionEnabled: true, epochDeadlineTicks: 10, elapsedEpochTicks: 1,
  }), 0);
  assert.equal(coreCompiler.wasmtimeBudgetEnvelopeGateK3({
    consumeFuelEnabled: true, maxFuel: 1000, fuelConsumed: 10, epochInterruptionEnabled: true, epochDeadlineTicks: 0, elapsedEpochTicks: 0,
  }), 0);
  assert.equal(coreCompiler.wasmtimeBudgetEnvelopeGateK3({
    consumeFuelEnabled: true, maxFuel: 1000, fuelConsumed: 1001, epochInterruptionEnabled: true, epochDeadlineTicks: 10, elapsedEpochTicks: 1,
  }), -1);
  assert.equal(coreCompiler.wasmtimeBudgetEnvelopeGateK3({
    consumeFuelEnabled: true, maxFuel: 1000, fuelConsumed: 10, epochInterruptionEnabled: true, epochDeadlineTicks: 10, elapsedEpochTicks: 11,
  }), -1);
  assert.equal(coreCompiler.wasmtimeBudgetEnvelopeGateK3({
    consumeFuelEnabled: true, maxFuel: 1000, fuelConsumed: 10, epochInterruptionEnabled: true, epochDeadlineTicks: 10, elapsedEpochTicks: 1, loweredDeadlineInFlight: true,
  }), -1);
  assert.equal(coreCompiler.wasmtimeFuelExhaustionExitK3({ fuelRemaining: -1, epochRemaining: 1 }), -1);
  assert.equal(coreCompiler.wasmtimeFuelExhaustionExitK3({ fuelRemaining: 1, epochRemaining: -1 }), -1);
});

test("Slice V2-5: compiler_v2_aot_policy.wasm Cranelift Native AOT contract, Verus-verified Rust trampoline gate & WASM-vs-Native equivalence / provenance", async () => {
  // 1. Zero-import WASM module & export surface check
  const wasmBytes = fs.readFileSync(path.join(PKG_ROOT, "wasm", "compiler_v2_aot_policy.wasm"));
  const mod = new WebAssembly.Module(wasmBytes);
  assert.equal(WebAssembly.Module.imports(mod).length, 0);
  const v2Aot = coreCompiler.wasmModules.v2AotPolicy;
  assert.equal(typeof v2Aot.aotDigestEqualsBytesK3, "function");
  assert.equal(typeof v2Aot.validateTargetProfileK3, "function");
  assert.equal(typeof v2Aot.craneliftOptLevelGateK3, "function");
  assert.equal(typeof v2Aot.craneliftCodegenSafetyGateK3, "function");
  assert.equal(typeof v2Aot.clifLoweringPlanGateK3, "function");
  assert.equal(typeof v2Aot.marshalK3ExitCodeK3, "function");
  assert.equal(typeof v2Aot.verusTrampolineGateK3, "function");
  assert.equal(typeof v2Aot.provenanceAttestationGateK3, "function");
  assert.equal(typeof v2Aot.differentialEquivalenceGateK3, "function");
  assert.equal(typeof v2Aot.combineAotAdmissionVerdictsK3, "function");

  // 2. Allowlisted (TargetIsa, CallConv) profiles
  assert.equal(coreCompiler.validateTargetProfileK3({ targetTriple: "x86_64-pc-windows-msvc", callConv: "windows_fastcall" }), 1);
  assert.equal(coreCompiler.validateTargetProfileK3({ targetTriple: "x86_64-unknown-linux-gnu", callConv: "system_v" }), 1);
  assert.equal(coreCompiler.validateTargetProfileK3({ targetTriple: "aarch64-unknown-linux-gnu", callConv: "system_v" }), 1);

  // 3. Cranelift codegen safety flags (guard pages on/off + explicit bounds checks + all 3 opt levels)
  for (const optLevel of ["none", "speed", "speed_and_size"]) {
    assert.equal(coreCompiler.craneliftCodegenSafetyGateK3({
      enableProbestack: true,
      deterministicCodegen: true,
      nanCanonicalization: true,
      guardPagesEnabled: true,
      explicitBoundsChecks: false,
      optLevel,
    }), 1);
    assert.equal(coreCompiler.craneliftCodegenSafetyGateK3({
      enableProbestack: true,
      deterministicCodegen: true,
      nanCanonicalization: true,
      guardPagesEnabled: false,
      explicitBoundsChecks: true,
      optLevel,
    }), 1);
  }

  // 4. Deterministic CLIF lowering plan canonical JSON + SHA-256 digest (Slice 87: requires bound girV2 + VerifiedUnit)
  const aotSampleSrc = [
    "@version 1",
    "pure flow a_fn(x: Int) -> Int contract { intent { \"a\" } effects {} } { return x }",
    "pure flow z_fn(x: Int, y: Int) -> Int contract { intent { \"z\" } effects {} } { return x + y }",
  ].join("\n");
  const aotParsed = coreCompiler.parseProgram(aotSampleSrc, "aot-sample.fungi", { requireVersionHeader: true });
  const aotEmitted = coreCompiler.emitVerifiedUnoptimizedGIR(aotParsed.ast, aotParsed.flows, []);
  const aotGirV2 = coreCompiler.upgradeGirV1ToV2(aotEmitted.gir);
  const aotPostOpt = coreCompiler.validatePostOptGirV2Rewrite(aotGirV2, aotGirV2, [{ kind: "identity" }], {
    backendTarget: "cranelift-aot",
    reverifyGirV2: coreCompiler.validateGirV2ProgramInvariantsK3,
  });
  assert.equal(aotPostOpt.ok, true);
  const girHash = aotPostOpt.afterHash;
  const planA = coreCompiler.buildClifLoweringPlan({
    targetTriple: "x86_64-pc-windows-msvc",
    callConv: "windows_fastcall",
    optLevel: "speed",
    girV2: aotGirV2,
    girV2Hash: girHash,
    verifiedUnit: aotPostOpt.verifiedUnit,
    functions: [{ name: "z_fn", params: 2, results: 1 }, { name: "a_fn", params: 1, results: 1 }],
  });
  const planB = coreCompiler.buildClifLoweringPlan({
    targetTriple: "x86_64-pc-windows-msvc",
    callConv: "windows_fastcall",
    optLevel: "speed",
    girV2: aotGirV2,
    girV2Hash: girHash,
    verifiedUnit: aotPostOpt.verifiedUnit,
    functions: [{ name: "a_fn", params: 1, results: 1 }, { name: "z_fn", params: 2, results: 1 }],
  });
  assert.equal(coreCompiler.buildClifLoweringPlan({
    targetTriple: "x86_64-pc-windows-msvc",
    callConv: "windows_fastcall",
    optLevel: "speed",
    girV2Hash: girHash,
    functions: [{ name: "a_fn", params: 1, results: 1 }],
  }).admit, false);
  assert.equal(planA.verdict, 1);
  assert.equal(planA.admit, true);
  assert.equal(planA.digest.startsWith("sha256:") && planA.digest.length, 71);
  assert.equal(planA.canonicalJson, planB.canonicalJson);
  assert.equal(planA.digest, planB.digest);

  // 5. Verus-verified Rust trampoline & exact K3 exit-code marshaling
  const abiHash = sha256(Buffer.from("verus-trampoline-abi-v1"));
  assert.equal(coreCompiler.marshalK3ExitCodeK3(1), 1);
  assert.equal(coreCompiler.marshalK3ExitCodeK3(0), 0);
  assert.equal(coreCompiler.marshalK3ExitCodeK3(-1), -1);
  assert.equal(coreCompiler.verusTrampolineGateK3({
    verusVerified: true,
    verusErrors: 0,
    unverifiedUnsafeCount: 0,
    noUnwindAcrossFfi: true,
    abiHash: "sha256:" + abiHash.toUpperCase(),
    expectedAbiHash: abiHash,
    stackLimitBytes: 524288,
    maxStackLimitBytes: 1048576,
    heapLimitBytes: 16777216,
    maxHeapLimitBytes: 67108864,
  }), 1);

  // 6. Source-to-machine SLSA provenance attestation (RD-0782 / RD-1300)
  const hSource = sha256(Buffer.from("compiler_v2_aot_policy.fungi"));
  const hGir = aotPostOpt.afterHash.slice(7);
  const hWasm = sha256(wasmBytes);
  const hNative = sha256(Buffer.from("native-aot-object-x86_64"));
  const hFixpoint = sha256(Buffer.from("compiler-fixpoint-bundle-26"));
  const provInput = {
    sourceSha256: "sha256:" + hSource,
    expectedSourceSha256: hSource,
    girV2Hash: "sha256:" + hGir,
    expectedGirV2Hash: hGir,
    wasmSha256: hWasm,
    expectedWasmSha256: "sha256:" + hWasm,
    nativeObjSha256: hNative,
    expectedNativeObjSha256: hNative,
    fixpointBundleHash: hFixpoint,
    expectedFixpointBundleHash: hFixpoint,
  };
  assert.equal(coreCompiler.provenanceAttestationGateK3(provInput), 1);
  const provA = coreCompiler.buildSlsaAotProvenance(provInput);
  const provB = coreCompiler.buildSlsaAotProvenance(provInput);
  assert.equal(provA.verdict, 1);
  assert.equal(provA.admit, true);
  assert.equal(provA.digest.startsWith("sha256:") && provA.digest.length, 71);
  assert.equal(provA.digest, provB.digest);

  // 7. Differential WASM-vs-Native equivalence & composite admission
  assert.equal(coreCompiler.differentialEquivalenceGateK3({
    vectorCount: 256,
    mismatchCount: 0,
    k3DivergenceCount: 0,
    trapDivergenceCount: 0,
  }), 1);

  const composite = coreCompiler.evaluateNativeAotAdmission({
    target: { targetTriple: "x86_64-pc-windows-msvc", callConv: "windows_fastcall" },
    codegen: { enableProbestack: true, deterministicCodegen: true, nanCanonicalization: true, guardPagesEnabled: false, explicitBoundsChecks: true, optLevel: "speed" },
    trampoline: { verusVerified: true, verusErrors: 0, unverifiedUnsafeCount: 0, noUnwindAcrossFfi: true, abiHash, expectedAbiHash: abiHash },
    provenance: provInput,
    differential: { vectorCount: 256, mismatchCount: 0, k3DivergenceCount: 0, trapDivergenceCount: 0 },
    girV2: aotGirV2,
    verifiedUnit: aotPostOpt.verifiedUnit,
  });
  assert.equal(coreCompiler.evaluateNativeAotAdmission({
    target: { targetTriple: "x86_64-pc-windows-msvc", callConv: "windows_fastcall" },
    codegen: { enableProbestack: true, deterministicCodegen: true, nanCanonicalization: true, guardPagesEnabled: false, explicitBoundsChecks: true, optLevel: "speed" },
    trampoline: { verusVerified: true, verusErrors: 0, unverifiedUnsafeCount: 0, noUnwindAcrossFfi: true, abiHash, expectedAbiHash: abiHash },
    provenance: provInput,
    differential: { vectorCount: 256, mismatchCount: 0, k3DivergenceCount: 0, trapDivergenceCount: 0 },
  }).admit, false);
  assert.equal(composite.verdict, 1);
  assert.equal(composite.admit, true);

  // 8. Linear-memory zero-scrubbing & host hygiene audit (27 host files, 26 zero-import WASM modules)
  const memAfter = new Uint8Array(v2Aot.memory.buffer).subarray(0, 256);
  assert.ok(memAfter.every((byte) => byte === 0), "v2AotPolicy linear memory must be zero-scrubbed");

  const hygiene = coreCompiler.auditHostHygiene(path.join(PKG_ROOT, "host"));
  assert.equal(hygiene.ok, true);
  assert.equal(hygiene.hostModuleCount, 32);
  assert.equal(hygiene.wasmModuleCount, 27);
  assert.equal(hygiene.tsImportCount, 0);
  assert.equal(hygiene.regexCount, 0);
  assert.equal(hygiene.setMapCount, 0);
});

test("Slice V2-5 mutation tests: bypassing Cranelift target/codegen, Verus trampoline, K3 marshaling, SLSA provenance, or differential parity fails closed", () => {
  const h1 = sha256(Buffer.from("h1"));
  const h2 = sha256(Buffer.from("h2"));
  const h3 = sha256(Buffer.from("h3"));
  const h4 = sha256(Buffer.from("h4"));
  const h5 = sha256(Buffer.from("h5"));
  const hTampered = (h1[0] === "0" ? "1" : "0") + h1.slice(1);

  // M1: Target triple & calling convention bypasses (including non-ABI-stable fast/cold)
  assert.equal(coreCompiler.validateTargetProfileK3({ targetTriple: "", callConv: "windows_fastcall" }), 0);
  assert.equal(coreCompiler.validateTargetProfileK3({ targetTriple: "x86_64-pc-windows-msvc", callConv: "" }), 0);
  assert.equal(coreCompiler.validateTargetProfileK3({ targetTriple: "wasm32-unknown-unknown", callConv: "system_v" }), -1);
  assert.equal(coreCompiler.validateTargetProfileK3({ targetTriple: "x86_64-pc-windows-msvc", callConv: "system_v" }), -1);
  assert.equal(coreCompiler.validateTargetProfileK3({ targetTriple: "x86_64-unknown-linux-gnu", callConv: "windows_fastcall" }), -1);
  assert.equal(coreCompiler.validateTargetProfileK3({ targetTriple: "aarch64-unknown-linux-gnu", callConv: "windows_fastcall" }), -1);
  assert.equal(coreCompiler.validateTargetProfileK3({ targetTriple: "x86_64-pc-windows-msvc", callConv: "fast" }), -1);
  assert.equal(coreCompiler.validateTargetProfileK3({ targetTriple: "x86_64-unknown-linux-gnu", callConv: "cold" }), -1);

  // M2: Cranelift codegen safety flag bypasses
  assert.equal(coreCompiler.craneliftCodegenSafetyGateK3({ enableProbestack: false }), -1);
  assert.equal(coreCompiler.craneliftCodegenSafetyGateK3({ deterministicCodegen: false }), -1);
  assert.equal(coreCompiler.craneliftCodegenSafetyGateK3({ nanCanonicalization: false }), -1);
  assert.equal(coreCompiler.craneliftCodegenSafetyGateK3({ guardPagesEnabled: false, explicitBoundsChecks: false }), -1);
  assert.equal(coreCompiler.craneliftCodegenSafetyGateK3({ optLevel: "unsafe" }), -1);
  assert.equal(coreCompiler.craneliftCodegenSafetyGateK3({ optLevel: "" }), 0);
  assert.equal(coreCompiler.craneliftCodegenSafetyGateK3({ enableProbestack: 2 }), 0);

  // M3: CLIF lowering plan bypasses
  assert.equal(coreCompiler.buildClifLoweringPlan({
    targetTriple: "x86_64-pc-windows-msvc", callConv: "windows_fastcall", functions: ["f0"], hasUnloweredOpcode: true,
  }).verdict, -1);
  assert.equal(coreCompiler.buildClifLoweringPlan({
    targetTriple: "x86_64-pc-windows-msvc", callConv: "windows_fastcall", functions: [],
  }).verdict, 0);
  assert.equal(coreCompiler.buildClifLoweringPlan({
    targetTriple: "x86_64-pc-windows-msvc", callConv: "windows_fastcall", functions: ["f0"], girV2Valid: -1,
  }).verdict, -1);

  // M4: Verus trampoline proof, unsafe escape, FFI unwind, ABI pin, and stack/heap bound bypasses
  const baseTrampoline = {
    verusVerified: true, verusErrors: 0, unverifiedUnsafeCount: 0, noUnwindAcrossFfi: true,
    abiHash: h1, expectedAbiHash: h1,
    stackLimitBytes: 524288, maxStackLimitBytes: 1048576,
    heapLimitBytes: 16777216, maxHeapLimitBytes: 67108864,
  };
  assert.equal(coreCompiler.verusTrampolineGateK3({ ...baseTrampoline, verusVerified: false }), -1);
  assert.equal(coreCompiler.verusTrampolineGateK3({ ...baseTrampoline, verusErrors: 1 }), -1);
  assert.equal(coreCompiler.verusTrampolineGateK3({ ...baseTrampoline, unverifiedUnsafeCount: 1 }), -1);
  assert.equal(coreCompiler.verusTrampolineGateK3({ ...baseTrampoline, noUnwindAcrossFfi: false }), -1);
  assert.equal(coreCompiler.verusTrampolineGateK3({ ...baseTrampoline, abiHash: hTampered }), -1);
  assert.equal(coreCompiler.verusTrampolineGateK3({ ...baseTrampoline, abiHash: "" }), 0);
  assert.equal(coreCompiler.verusTrampolineGateK3({ ...baseTrampoline, stackLimitBytes: 1048577 }), -1);
  assert.equal(coreCompiler.verusTrampolineGateK3({ ...baseTrampoline, heapLimitBytes: 67108865 }), -1);
  assert.equal(coreCompiler.verusTrampolineGateK3({ ...baseTrampoline, stackLimitBytes: 0 }), 0);

  // M5: Out-of-domain FFI K3 exit-code marshaling -> fail-closed (-1)
  for (const bad of [2, -2, 42, -999, 255, NaN, null, undefined, "1"]) {
    assert.equal(coreCompiler.marshalK3ExitCodeK3(bad), -1);
  }

  // M6: SLSA provenance hash binding bypasses (missing -> 0, mismatch/malformed -> -1)
  const baseProv = {
    sourceSha256: h1, expectedSourceSha256: h1,
    girV2Hash: h2, expectedGirV2Hash: h2,
    wasmSha256: h3, expectedWasmSha256: h3,
    nativeObjSha256: h4, expectedNativeObjSha256: h4,
    fixpointBundleHash: h5, expectedFixpointBundleHash: h5,
  };
  for (const key of ["sourceSha256", "girV2Hash", "wasmSha256", "nativeObjSha256", "fixpointBundleHash"]) {
    assert.equal(coreCompiler.provenanceAttestationGateK3({ ...baseProv, [key]: "" }), 0, key + " missing must yield 0");
    assert.equal(coreCompiler.provenanceAttestationGateK3({ ...baseProv, [key]: hTampered === baseProv[key] ? h2 : hTampered }), -1, key + " mismatch must yield -1");
    assert.equal(coreCompiler.provenanceAttestationGateK3({ ...baseProv, [key]: "not-a-valid-sha256" }), -1, key + " malformed must yield -1");
  }

  // M7: Differential WASM-vs-Native equivalence bypasses
  assert.equal(coreCompiler.differentialEquivalenceGateK3({ vectorCount: 0, mismatchCount: 0, k3DivergenceCount: 0, trapDivergenceCount: 0 }), 0);
  assert.equal(coreCompiler.differentialEquivalenceGateK3({ vectorCount: 10, mismatchCount: 1, k3DivergenceCount: 0, trapDivergenceCount: 0 }), -1);
  assert.equal(coreCompiler.differentialEquivalenceGateK3({ vectorCount: 10, mismatchCount: 0, k3DivergenceCount: 1, trapDivergenceCount: 0 }), -1);
  assert.equal(coreCompiler.differentialEquivalenceGateK3({ vectorCount: 10, mismatchCount: 0, k3DivergenceCount: 0, trapDivergenceCount: 1 }), -1);
  assert.equal(coreCompiler.differentialEquivalenceGateK3({ vectorCount: -1, mismatchCount: 0, k3DivergenceCount: 0, trapDivergenceCount: 0 }), 0);

  // M8: Composite AOT admission conjunction
  assert.equal(coreCompiler.combineAotAdmissionVerdictsK3({ targetV: 1, codegenV: 1, trampolineV: 1, provenanceV: 1, diffParityV: 0 }), 0);
  assert.equal(coreCompiler.combineAotAdmissionVerdictsK3({ targetV: 1, codegenV: 1, trampolineV: -1, provenanceV: 1, diffParityV: 1 }), -1);
  assert.equal(coreCompiler.combineAotAdmissionVerdictsK3({ targetV: 0, codegenV: 1, trampolineV: -1, provenanceV: 1, diffParityV: 1 }), -1);
});
