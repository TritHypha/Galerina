// Build from the local Galerina compiler. Default mode never writes or repins.
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import {verifier} from "./exact.mjs";
import * as compiler from "../../../../../packages-ts/galerina-core-compiler/dist/index.js";

const file = name => new URL("../" + name, import.meta.url);
export const sha = b => createHash("sha256").update(b).digest("hex");

function clean(label, diagnostics) {
  const bad = diagnostics.filter(d => d.severity === "error" || d.severity === "warning");
  if (bad.length) throw new Error(label + " " + JSON.stringify(bad));
}

export async function compile(source, filename = "tensor.fungi") {
  const p = compiler.parseProgram(source, filename, {requireVersionHeader:true});
  clean("parse", p.diagnostics);
  clean("type", compiler.checkTypes(p.ast).diagnostics);
  clean("overflow", compiler.checkI32OverflowRanges(p.ast, {strictUnknownAsError:true}).diagnostics);
  const fx = compiler.checkEffects(p.flows, p.ast, "production", true);
  for (const row of fx) {
    clean("effects", row.diagnostics);
    assert.equal(row.qualifier, "pure");
    assert.deepEqual(row.observedEffects, []);
  }
  clean("governance", compiler.verifyGovernance(p.ast, p.flows, fx, "production", filename).diagnostics);
  const {gir} = compiler.emitGIR(p.ast, p.flows, fx);
  const wat = compiler.renderWAT(compiler.buildWATModuleFromGIR(gir, undefined, "wasm-standalone", p.ast, true));
  const asm = await compiler.assembleWAT(wat);
  assert.ok(asm.valid && !asm.diagnostics.length, JSON.stringify(asm.diagnostics));
  const wasm = Buffer.from(asm.wasm);
  const mod = new WebAssembly.Module(wasm);
  assert.deepEqual(WebAssembly.Module.imports(mod), []);
  return {wat:Buffer.from(wat), wasm, exports:new WebAssembly.Instance(mod).exports};
}

async function build(write) {
  const manifest = {version:1, strictUnknownAsError:true, profile:"production", target:"wasm-standalone", modules:{}, artifacts:{}};
  for (const [name, filename] of [
    ["tensor","src/tensor.fungi"], ["matmul","examples/matmul.fungi"], ["matrix","src/matrix.fungi"],
    ["gpu_governance","../gpu-governance/gpu_governance.fungi"],
    ["memory_envelope","../memory-envelope/src/memory_envelope.fungi"]
  ]) {
    const source = readFileSync(file(filename));
    const result = await compile(source.toString("utf8"), name + ".fungi");
    manifest.modules[name] = Object.keys(result.exports).filter(k => typeof result.exports[k] === "function");
    for (const [path, bytes] of [[filename, source],["wasm/"+name+".wat", result.wat],["wasm/"+name+".wasm", result.wasm]]) {
      manifest.artifacts[path] = {bytes:bytes.length, sha256:sha(bytes)};
      if (write && path !== filename) writeFileSync(file(path), bytes);
      assert.ok(readFileSync(file(path)).equals(bytes), path + " differs");
    }
  }
  const simd = await compiler.assembleWAT(verifier);
  assert.ok(simd.valid && !simd.diagnostics.length,JSON.stringify(simd.diagnostics));
  const binary = Buffer.from(simd.wasm);
  assert.deepEqual(WebAssembly.Module.imports(new WebAssembly.Module(binary)), []);
  for (const [path,bytes] of [["wasm/exact.wat",Buffer.from(verifier)],["wasm/exact.wasm",binary]]) {
    manifest.artifacts[path] = {bytes:bytes.length, sha256:sha(bytes)};
    if (write) writeFileSync(file(path),bytes);
    assert.ok(readFileSync(file(path)).equals(bytes),path+" differs");
  }
  const json = JSON.stringify(manifest, null, 2) + "\n";
  if (write) writeFileSync(file("manifest.json"), json);
  assert.equal(readFileSync(file("manifest.json"), "utf8"), json);
  console.log("Rebuilt pure modules. Byte identity verified.", Object.keys(manifest.modules));
}
if (import.meta.main) {
  const args = process.argv.slice(2);
  assert.ok(!args.length || (args.length === 1 && args[0] === "--write"));
  await build(args.length === 1);
}
