import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as L from "../../../../../packages-ts/galerina-core-compiler/dist/index.js";
import {
  MANIFEST_SNAPSHOT,
  SCHEMA_VERSION,
  TOKEN_KIND,
  callPolicy,
  canonicalJson,
  deriveFungiSchemaForSource,
  listTrackedDtsFiles,
  loadPinnedZeroImportWasm,
  sha256Hex,
  verifyPinnedWasmBytes,
  verifySchemaManifest,
} from "../host/fungi-schemas.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PKG_ROOT = path.resolve(HERE, "..");
const REPO_ROOT = path.resolve(PKG_ROOT, "../../../..");
const SCHEMAS_DIR = path.join(PKG_ROOT, "schemas");
const POLICY_SRC_PATH = path.join(PKG_ROOT, "src/schema_policy.fungi");

async function compileMutantWasm(mutatedSource, label) {
  const parsed = L.parseProgram(mutatedSource, label + ".fungi", { requireVersionHeader: true });
  const parseBad = (parsed.diagnostics ?? []).filter((d) => d.severity === "error");
  if (parseBad.length > 0) {
    throw new Error("mutant parse failed (" + label + "): " + JSON.stringify(parseBad));
  }
  const tc = L.checkTypes(parsed.ast);
  const tcBad = (tc.diagnostics ?? []).filter((d) => d.severity === "error");
  if (tcBad.length > 0) {
    throw new Error("mutant typecheck failed (" + label + "): " + JSON.stringify(tcBad));
  }
  const fx = L.checkEffects(parsed.flows, parsed.ast, "production", true);
  const { gir } = L.emitGIR(parsed.ast, parsed.flows, fx);
  const watMod = L.buildWATModuleFromGIR(gir, undefined, "wasm-standalone", parsed.ast, true);
  const wat = L.renderWAT(watMod);
  const asm = await L.assembleWAT(wat);
  if (!asm.valid) {
    throw new Error("mutant WAT failed (" + label + "): " + JSON.stringify(asm.diagnostics));
  }
  const bytes = Buffer.from(asm.wasm);
  const mod = new WebAssembly.Module(bytes);
  assert.equal(WebAssembly.Module.imports(mod).length, 0, label + " mutant must compile with 0 imports");
  return new WebAssembly.Instance(mod).exports;
}

test("1. Zero-import WASM manifest pin and 11 policy exports are verified", () => {
  const entry = MANIFEST_SNAPSHOT.modules.schema_policy;
  assert.ok(entry, "schema_policy entry must exist in build-manifest.json");
  assert.equal(entry.importCount, 0);
  const wasmBytes = fs.readFileSync(path.join(PKG_ROOT, entry.wasm));
  assert.equal(sha256Hex(wasmBytes), entry.wasmSha256);
  const mod = new WebAssembly.Module(wasmBytes);
  assert.equal(WebAssembly.Module.imports(mod).length, 0);
  assert.equal(entry.exports.length, 11);
  assert.equal(verifyPinnedWasmBytes("schema_policy").ok, true);
});

test("2. Host modules satisfy zero-trust hygiene (no packages-ts, no regexes, no Set/Map, finally scrub)", () => {
  for (const rel of ["host/_k3.mjs", "host/fungi-schemas.mjs"]) {
    const src = fs.readFileSync(path.join(PKG_ROOT, rel), "utf8");
    assert.equal(src.includes("packages-ts"), false, rel + " must not reference packages-ts");
    assert.equal(src.includes("new Set("), false, rel + " must not use new Set");
    assert.equal(src.includes("new Map("), false, rel + " must not use new Map");
    assert.equal(src.includes("new RegExp"), false, rel + " must not use RegExp");
  }
  const k3Src = fs.readFileSync(path.join(PKG_ROOT, "host/_k3.mjs"), "utf8");
  assert.equal(k3Src.includes("finally"), true, "_k3.mjs must scrub linear memory in finally");
  assert.equal(k3Src.includes("scrubInstanceMemory"), true, "_k3.mjs must call scrubInstanceMemory");
});

test("3. 100% live tracked .d.ts inventory is covered with deterministic re-derivation parity", () => {
  const tracked = listTrackedDtsFiles(REPO_ROOT);
  assert.equal(tracked.length, 27, "expected 27 live tracked .d.ts files in Galerina");

  const report = verifySchemaManifest(REPO_ROOT, SCHEMAS_DIR);
  assert.equal(report.ok, true);
  assert.equal(report.trackedCount, tracked.length);
  assert.equal(report.coveredCount, tracked.length);
  assert.equal(report.uncoveredCount, 0);
  assert.equal(report.driftedCount, 0);
  assert.equal(report.extraCount, 0);
  assert.equal(report.coverageK3, 1);
  assert.equal(report.integrityVerdictK3, 1);
  assert.equal(report.surfaceVerdictK3, 1);
  assert.equal(report.retirementReadinessK3, 1);
  assert.equal(report.deletionAuthorizationK3, 0, "deletion must remain UNKNOWN (0) without explicit owner approval");

  // Re-derivation determinism check across every tracked .d.ts file
  for (let i = 0; i < tracked.length; i++) {
    const rel = tracked[i];
    const src = fs.readFileSync(path.join(REPO_ROOT, rel), "utf8");
    const first = deriveFungiSchemaForSource(rel, src);
    const second = deriveFungiSchemaForSource(rel, src);
    assert.equal(canonicalJson(first), canonicalJson(second), "non-deterministic derivation for " + rel);
    assert.equal(first.schemaSha256, second.schemaSha256);
    assert.equal(first.fileVerdictK3, 1, "derived schema verdict must be +1 for " + rel);
  }

  // Verify legacy any escape hatches in node-http-shim.d.ts and node-module-shim.d.ts are honestly audited and eliminated in derived schemas
  for (const legacyPath of [
    "packages-ts/galerina-core-compiler/src/node-http-shim.d.ts",
    "packages-ts/galerina-core-compiler/src/node-module-shim.d.ts",
  ]) {
    const src = fs.readFileSync(path.join(REPO_ROOT, legacyPath), "utf8");
    const derived = deriveFungiSchemaForSource(legacyPath, src);
    assert.ok(derived.sourceAudit.anyCount > 0, legacyPath + " source audit must detect legacy any");
    assert.equal(derived.sourceAudit.sourceSurfaceVerdictK3, -1, legacyPath + " raw .d.ts surface must score -1");
    assert.equal(derived.derivedSurface.anyCount, 0, legacyPath + " derived schema must have 0 any");
    assert.equal(derived.derivedSurface.derivedSurfaceVerdictK3, 1, legacyPath + " derived schema must score +1");
  }
});

test("4. Negative controls: missing coverage, drifted schema hash, and extra orphan schema fail closed (-1)", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "fungi-schemas-neg-"));
  try {
    // Copy schemas/ to temp dir
    const files = fs.readdirSync(SCHEMAS_DIR);
    for (let i = 0; i < files.length; i++) {
      fs.copyFileSync(path.join(SCHEMAS_DIR, files[i]), path.join(tmpDir, files[i]));
    }
    assert.equal(verifySchemaManifest(REPO_ROOT, tmpDir).ok, true);

    // 4a. Missing schema file -> uncoveredCount = 1 -> coverageK3 = -1, retirementReadinessK3 = -1
    const firstSchema = files.find((f) => f.endsWith(".schema.json"));
    const firstSchemaPath = path.join(tmpDir, firstSchema);
    const savedBytes = fs.readFileSync(firstSchemaPath);
    fs.unlinkSync(firstSchemaPath);
    const missingReport = verifySchemaManifest(REPO_ROOT, tmpDir);
    assert.equal(missingReport.ok, false);
    assert.equal(missingReport.uncoveredCount, 1);
    assert.equal(missingReport.coverageK3, -1);
    assert.equal(missingReport.retirementReadinessK3, -1);

    // 4b. Drifted schema file -> driftedCount = 1 -> coverageK3 = -1, retirementReadinessK3 = -1
    fs.writeFileSync(firstSchemaPath, Buffer.concat([savedBytes, Buffer.from(" ", "utf8")]));
    const driftedReport = verifySchemaManifest(REPO_ROOT, tmpDir);
    assert.equal(driftedReport.ok, false);
    assert.equal(driftedReport.driftedCount, 1);
    assert.equal(driftedReport.coverageK3, -1);
    assert.equal(driftedReport.retirementReadinessK3, -1);

    // Restore file, then inject an extra orphan manifest entry
    fs.writeFileSync(firstSchemaPath, savedBytes);
    const manifestPath = path.join(tmpDir, "schema-manifest.json");
    const manifestObj = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    manifestObj.entries.push({
      ...manifestObj.entries[0],
      sourcePath: "packages-ts/nonexistent/orphan.d.ts",
    });
    fs.writeFileSync(manifestPath, canonicalJson(manifestObj), "utf8");
    const orphanReport = verifySchemaManifest(REPO_ROOT, tmpDir);
    assert.equal(orphanReport.ok, false);
    assert.equal(orphanReport.extraCount, 1);
    assert.equal(orphanReport.coverageK3, -1);
    assert.equal(orphanReport.retirementReadinessK3, -1);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("5. Negative controls: escape hatches rejected (-1), unmapped external type preserves UNKNOWN (0), tampered WASM pin fails closed", () => {
  // Type token classifier
  assert.equal(callPolicy("typeTokenClassK3", TOKEN_KIND.PRIMITIVE_SAFE, 0), 1);
  assert.equal(callPolicy("typeTokenClassK3", TOKEN_KIND.STRUCTURAL_SAFE, 0), 1);
  assert.equal(callPolicy("typeTokenClassK3", TOKEN_KIND.K3_UNKNOWN_EXPLICIT, 0), 1);
  assert.equal(callPolicy("typeTokenClassK3", TOKEN_KIND.ANY_ESCAPE_HATCH, 0), -1);
  assert.equal(callPolicy("typeTokenClassK3", TOKEN_KIND.NULL_OR_UNDEFINED, 0), -1);
  assert.equal(callPolicy("typeTokenClassK3", TOKEN_KIND.NULL_OR_UNDEFINED, 1), 1);
  assert.equal(callPolicy("typeTokenClassK3", TOKEN_KIND.NAN_ESCAPE_HATCH, 0), -1);
  assert.equal(callPolicy("typeTokenClassK3", TOKEN_KIND.AMBIENT_GLOBAL_OR_SIDE_EFFECT, 0), -1);
  assert.equal(callPolicy("typeTokenClassK3", TOKEN_KIND.UNMAPPED_EXTERNAL_TYPE, 0), 0);
  assert.equal(callPolicy("typeTokenClassK3", 99, 0), -1);
  assert.equal(callPolicy("typeTokenClassK3", TOKEN_KIND.NULL_OR_UNDEFINED, 2), -1);

  // Synthetic .d.ts with any preserved -> -1
  const anySchema = deriveFungiSchemaForSource("synthetic/any.d.ts", "export function bad(x: any): void;", {
    preserveSourceAny: true,
  });
  assert.equal(anySchema.derivedSurface.derivedSurfaceVerdictK3, -1);
  assert.equal(anySchema.fileVerdictK3, -1);

  // Synthetic .d.ts with unmapped null -> -1
  const nullSchema = deriveFungiSchemaForSource("synthetic/null.d.ts", "export function bad(x: string | null): void;", {
    unmappedNullUndefined: true,
  });
  assert.equal(nullSchema.derivedSurface.derivedSurfaceVerdictK3, -1);
  assert.equal(nullSchema.fileVerdictK3, -1);

  // Synthetic .d.ts with NaN -> -1
  const nanSchema = deriveFungiSchemaForSource("synthetic/nan.d.ts", "export const BAD: typeof NaN;");
  assert.equal(nanSchema.derivedSurface.nanCount, 1);
  assert.equal(nanSchema.derivedSurface.derivedSurfaceVerdictK3, -1);
  assert.equal(nanSchema.fileVerdictK3, -1);

  // Synthetic .d.ts with declare global -> -1
  const globalSchema = deriveFungiSchemaForSource("synthetic/global.d.ts", "declare global { interface Foo { x: number; } }");
  assert.equal(globalSchema.derivedSurface.ambientGlobalOrSideEffectCount, 1);
  assert.equal(globalSchema.derivedSurface.derivedSurfaceVerdictK3, -1);
  assert.equal(globalSchema.fileVerdictK3, -1);

  // Synthetic .d.ts with side-effect import -> -1
  const sideEffectSchema = deriveFungiSchemaForSource("synthetic/side.d.ts", 'import "side-effect-pkg"; export const X: number;');
  assert.equal(sideEffectSchema.derivedSurface.ambientGlobalOrSideEffectCount, 1);
  assert.equal(sideEffectSchema.derivedSurface.derivedSurfaceVerdictK3, -1);

  // Synthetic .d.ts with unmapped external type -> preserves 0 (UNKNOWN)
  const extSchema = deriveFungiSchemaForSource("synthetic/ext.d.ts", "export function handle(x: UnmappedVendorHandle): void;");
  assert.deepEqual(extSchema.derivedSurface.unmappedExternalTypes, ["UnmappedVendorHandle"]);
  assert.equal(extSchema.derivedSurface.derivedSurfaceVerdictK3, 0);
  assert.equal(extSchema.fileVerdictK3, 0);
  assert.equal(callPolicy("retirementReadinessK3", 1, 1, 0, 1), 0);
  assert.equal(callPolicy("retirementReadinessK3", -1, 1, 0, 1), -1);

  // Tampered WASM pin fails closed
  const tamperedManifest = {
    modules: {
      schema_policy: {
        wasmSha256: "0".repeat(64),
      },
    },
  };
  const pinCheck = verifyPinnedWasmBytes("schema_policy", tamperedManifest);
  assert.equal(pinCheck.ok, false);
  assert.equal(pinCheck.reason, "wasm-sha256-pin-mismatch");
  assert.throws(() => loadPinnedZeroImportWasm("schema_policy", tamperedManifest), /wasm-sha256-pin-mismatch/);

  // Deletion authorization requires both readiness (+1) and explicitOwnerApproval (1)
  assert.equal(callPolicy("deletionAuthorizationK3", 1, 0), 0);
  assert.equal(callPolicy("deletionAuthorizationK3", 1, 1), 1);
  assert.equal(callPolicy("deletionAuthorizationK3", 0, 1), 0);
  assert.equal(callPolicy("deletionAuthorizationK3", -1, 1), -1);
  assert.equal(callPolicy("deletionAuthorizationK3", 1, 2), -1);
  assert.equal(callPolicy("schemaIntegrityK3", SCHEMA_VERSION, 1, 1, 1, 1, 0), -1);
});

test("6. Live-compiled WASM fail-closed mutation suite kills 12/12 guard-bypass mutants", async () => {
  const baselineSrc = fs.readFileSync(POLICY_SRC_PATH, "utf8").replaceAll("\r\n", "\n");
  const base = await compileMutantWasm(baselineSrc, "baseline");

  const mutants = [
    {
      id: "M01_k3And_unknown_over_deny",
      find: "  if a == -1 { return -1 }\n  if b == -1 { return -1 }\n  if a == 0 { return 0 }",
      replace: "  if a == 0 { return 0 }\n  if a == -1 { return -1 }\n  if b == -1 { return -1 }",
      witness: (w) => w.k3And(0, -1),
      expectedBase: -1,
    },
    {
      id: "M02_k3And_drop_domain_guard",
      find: "  if isK3Code(a) == 0 { return -1 }",
      replace: "  if isK3Code(a) == 9 { return -1 }",
      witness: (w) => w.k3And(2, 1),
      expectedBase: -1,
    },
    {
      id: "M03_token_allow_any",
      find: "    4 => return -1",
      replace: "    4 => return 1",
      witness: (w) => w.typeTokenClassK3(TOKEN_KIND.ANY_ESCAPE_HATCH, 0),
      expectedBase: -1,
    },
    {
      id: "M04_token_allow_unmapped_null",
      find: "      if hasK3UnknownMapping == 1 { return 1 }\n      return -1",
      replace: "      if hasK3UnknownMapping == 1 { return 1 }\n      return 1",
      witness: (w) => w.typeTokenClassK3(TOKEN_KIND.NULL_OR_UNDEFINED, 0),
      expectedBase: -1,
    },
    {
      id: "M05_token_allow_nan",
      find: "    6 => return -1",
      replace: "    6 => return 1",
      witness: (w) => w.typeTokenClassK3(TOKEN_KIND.NAN_ESCAPE_HATCH, 0),
      expectedBase: -1,
    },
    {
      id: "M06_token_erase_unknown_external",
      find: "    8 => return 0",
      replace: "    8 => return 1",
      witness: (w) => w.typeTokenClassK3(TOKEN_KIND.UNMAPPED_EXTERNAL_TYPE, 0),
      expectedBase: 0,
    },
    {
      id: "M07_surface_drop_any_guard",
      find: "  if anyCount > 0 { return -1 }",
      replace: "  if anyCount > 9999 { return -1 }",
      witness: (w) => w.typeSurfaceAdmissionK3(1, 0, 0, 0, 0),
      expectedBase: -1,
    },
    {
      id: "M08_surface_drop_null_guard",
      find: "  if unmappedNullUndefinedCount > 0 { return -1 }",
      replace: "  if unmappedNullUndefinedCount > 9999 { return -1 }",
      witness: (w) => w.typeSurfaceAdmissionK3(0, 1, 0, 0, 0),
      expectedBase: -1,
    },
    {
      id: "M09_surface_erase_unknown_external",
      find: "  if unmappedExternalTypeCount > 0 { return 0 }",
      replace: "  if unmappedExternalTypeCount > 0 { return 1 }",
      witness: (w) => w.typeSurfaceAdmissionK3(0, 0, 0, 0, 1),
      expectedBase: 0,
    },
    {
      id: "M10_integrity_drop_wasm_pin_guard",
      find: "  if wasmPinValid != 1 { return -1 }\n  return 1",
      replace: "  if wasmPinValid == 9 { return -1 }\n  return 1",
      witness: (w) => w.schemaIntegrityK3(1, 1, 3, 1, 1, 0),
      expectedBase: -1,
    },
    {
      id: "M11_coverage_drop_drifted_guard",
      find: "  if driftedCount > 0 { return -1 }",
      replace: "  if driftedCount > 9999 { return -1 }",
      witness: (w) => w.inventoryCoverageK3(27, 27, 0, 1, 0),
      expectedBase: -1,
    },
    {
      id: "M12_deletion_bypass_owner_approval",
      find: "  if explicitOwnerApproval == 1 { return 1 }\n  return 0",
      replace: "  if explicitOwnerApproval == 1 { return 1 }\n  return 1",
      witness: (w) => w.deletionAuthorizationK3(1, 0),
      expectedBase: 0,
    },
  ];

  let killed = 0;
  for (let i = 0; i < mutants.length; i++) {
    const m = mutants[i];
    assert.equal(baselineSrc.includes(m.find), true, m.id + " target pattern must exist in schema_policy.fungi");
    const mutatedSrc = baselineSrc.replace(m.find, m.replace);
    assert.notEqual(mutatedSrc, baselineSrc, m.id + " mutation must change source");

    const baseOut = m.witness(base);
    assert.equal(baseOut, m.expectedBase, m.id + " baseline witness mismatch");

    const mutWasm = await compileMutantWasm(mutatedSrc, m.id);
    const mutOut = m.witness(mutWasm);
    assert.notEqual(mutOut, baseOut, m.id + " mutant SURVIVED (must diverge from baseline)");
    killed += 1;
  }

  assert.equal(killed, mutants.length, "all 12/12 live-compiled WASM mutants must be killed");
});
