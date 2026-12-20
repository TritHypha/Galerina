import assert from "node:assert/strict";
import { describe, it } from "node:test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as L from "../../../../../packages-ts/galerina-core-compiler/dist/index.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(HERE, "..", "..", "src");

async function compileExitBeforeBegin(sourceOverride) {
  const cbSrc = fs.readFileSync(path.join(SRC, "c-boundary.fungi"), "utf8");
  const cleanupSrc = fs.readFileSync(path.join(SRC, "cleanup-evidence.fungi"), "utf8");
  const e2eSrc = sourceOverride ?? fs.readFileSync(path.join(SRC, "auth-verify-e2e.fungi"), "utf8");
  const start = e2eSrc.indexOf("pure flow listedOutcome");
  const end = e2eSrc.indexOf("pure flow exitAfterBegin");
  assert.ok(start !== -1 && end !== -1, "expected listedOutcome..exitBeforeBegin slice");
  const stripHdr = (x) => x.replace(/^@versions+d+s*/m, "").replace(/^imports+.*$/gm, "");
  const combined = "@version 1\n" + stripHdr(cbSrc) + "\n" + stripHdr(cleanupSrc) + "\n" + e2eSrc.slice(start, end);
  const p = L.parseProgram(combined.trimStart(), "m01-combined.fungi");
  const fx = L.checkEffects(p.flows, p.ast);
  const { gir } = L.emitGIR(p.ast, p.flows, fx);
  const wat = L.renderWAT(L.buildWATModuleFromGIR(gir, undefined, "wasm-standalone", p.ast, true));
  const asm = await L.assembleWAT(wat);
  assert.ok(asm.valid && asm.diagnostics.length === 0, "WAT assembly failed: " + JSON.stringify(asm.diagnostics));
  const { instance } = await WebAssembly.instantiate(asm.wasm, {});
  return instance.exports;
}

describe("Audit M01: auth-verify-e2e exitBeforeBegin cleanup fail-closed", () => {
  it("passes valid explicit wipe (action 1 -> 118) and preserves stage packed code", async () => {
    const ex = await compileExitBeforeBegin();
    const out = ex.exitBeforeBegin(1, 7, 7, 1, 1, 9, 9, 0, 1, 100);
    assert.equal(out, 100);
  });

  it("NEGATIVE: unrecognized action 4 (returns 111) or free-only action 0 (returns 117) MUST fail closed with 111", async () => {
    const orig = fs.readFileSync(path.join(SRC, "auth-verify-e2e.fungi"), "utf8");
    assert.ok(orig.includes("let freed: Int = freeStep(0, 1)"), "expected fixed freeStep(0, 1)");
    assert.ok(orig.includes("if freed != 118"), "expected fail-closed != 118 check");
    const exMut4 = await compileExitBeforeBegin(orig.replace("freeStep(0, 1)", "freeStep(0, 4)"));
    assert.equal(exMut4.exitBeforeBegin(1, 7, 7, 1, 1, 9, 9, 0, 1, 100), 111);
    const exMut0 = await compileExitBeforeBegin(orig.replace("freeStep(0, 1)", "freeStep(0, 0)"));
    assert.equal(exMut0.exitBeforeBegin(1, 7, 7, 1, 1, 9, 9, 0, 1, 100), 111);
  });
});
