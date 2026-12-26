// build-branch-exit.mjs - Compile a branch-exit candidate with the strict compiler.
// Candidate Result flows may use only the two Result constructor imports.
// The verification policy itself remains a zero-import module built by build-wasm.mjs.
import * as L from "../../../../../packages-ts/galerina-core-compiler/dist/index.js";

function assertClean(label, diagnostics) {
  const bad = (diagnostics ?? []).filter((d) => d.severity === "error" || d.severity === "warning");
  if (bad.length > 0) {
    throw new Error(label + ": " + JSON.stringify(bad, (_, v) => typeof v === "bigint" ? v.toString() : v));
  }
}

export async function compileBranchCandidate(src) {
  const name = "branch-candidate";
  if (typeof src !== "string" || src.includes("\r") || src.charCodeAt(0) === 0xfeff) {
    throw new Error(name + ": source must be UTF-8 without BOM and with LF line endings");
  }
  const parsed = L.parseProgram(src, name + ".fungi", { requireVersionHeader: true });
  assertClean(name + " parse", parsed.diagnostics);
  assertClean(name + " types", L.checkTypes(parsed.ast).diagnostics);

  const ovf = L.checkI32OverflowRanges(parsed.ast, { strictUnknownAsError: true });
  if ((ovf.diagnostics ?? []).length > 0) throw new Error(name + " overflow");

  const fx = L.checkEffects(parsed.flows, parsed.ast, "production", true);
  for (const row of fx) {
    assertClean(name + " effects", row.diagnostics);
    if (row.qualifier !== "pure" || (row.observedEffects ?? []).length !== 0) {
      throw new Error(name + " non-pure flow");
    }
  }
  const gov = L.verifyGovernance(parsed.ast, parsed.flows, fx, "production", name + ".fungi");
  assertClean(name + " governance", gov.diagnostics);

  const { gir } = L.emitGIR(parsed.ast, parsed.flows, fx);
  const watMod = L.buildWATModuleFromGIR(gir, undefined, "wasm-standalone", parsed.ast, true);
  const wat = L.renderWAT(watMod);
  const asm = await L.assembleWAT(wat);
  if (!asm.valid || !asm.wasm || !Array.isArray(asm.diagnostics) || asm.diagnostics.length !== 0) {
    throw new Error(name + " assemble failed: " + (asm.error ?? "assembly diagnostics or missing binary"));
  }
  const wasm = Buffer.from(asm.wasm);
  const mod = new WebAssembly.Module(wasm);
  for (const imp of WebAssembly.Module.imports(mod)) {
    if (imp.module !== "host" || imp.kind !== "function" || !["__result_ok", "__result_err"].includes(imp.name)) {
      throw new Error(name + ".wasm has a forbidden import");
    }
  }
  return { wat: Buffer.from(wat, "utf8"), wasm };
}

// Assemble with the same full assembler used to compile the candidate.
// The host's minimal fallback encoder is not sufficient for this verification.
export async function assembleBranchWat(wat) {
  return L.assembleWAT(wat);
}
