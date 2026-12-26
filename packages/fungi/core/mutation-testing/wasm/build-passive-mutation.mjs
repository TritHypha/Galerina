// Build the passive mutation verdict gate. Default mode verifies without writing.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

export const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");

function clean(label, diagnostics) {
  if (!Array.isArray(diagnostics)) throw new Error(label + ": missing diagnostics");
  const bad = diagnostics.filter(d => d.severity === "error" || d.severity === "warning");
  if (bad.length) throw new Error(label + ": " + JSON.stringify(bad, (_, v) => typeof v === "bigint" ? String(v) : v));
}

export async function compilePure(source, filename = "case.fungi") {
  const compiler = await import("../../../../../packages-ts/galerina-core-compiler/dist/index.js");
  const parsed = compiler.parseProgram(source, filename, { requireVersionHeader: true });
  clean("parse", parsed.diagnostics);
  clean("types", compiler.checkTypes(parsed.ast).diagnostics);
  clean("overflow", compiler.checkI32OverflowRanges(parsed.ast, { strictUnknownAsError: true }).diagnostics);
  const effects = compiler.checkEffects(parsed.flows, parsed.ast, "production", true);
  for (const row of effects) {
    clean("effects", row.diagnostics);
    if (row.qualifier !== "pure" || (row.observedEffects ?? []).length !== 0) {
      throw new Error("only pure flows are supported");
    }
  }
  clean("governance", compiler.verifyGovernance(parsed.ast, parsed.flows, effects, "production", filename).diagnostics);
  const { gir } = compiler.emitGIR(parsed.ast, parsed.flows, effects);
  const wat = compiler.renderWAT(compiler.buildWATModuleFromGIR(gir, undefined, "wasm-standalone", parsed.ast, true));
  const assembled = await compiler.assembleWAT(wat);
  if (!assembled.valid || (assembled.diagnostics ?? []).length) throw new Error("WASM assembly failed");
  const wasm = Buffer.from(assembled.wasm);
  const module = new WebAssembly.Module(wasm);
  if (WebAssembly.Module.imports(module).length !== 0) throw new Error("WASM imports are forbidden");
  return { wat: Buffer.from(wat.replaceAll("\r\n", "\n")), wasm, module, flows: parsed.flows };
}

const file = name => new URL("../" + name, import.meta.url);

export async function buildPassiveGate({ write = false } = {}) {
  const source = readFileSync(file("src/passive-mutation-gate.fungi"));
  const text = new TextDecoder("utf-8", { fatal: true }).decode(source);
  if (text.includes("\r") || source.subarray(0, 3).equals(Buffer.from([0xef, 0xbb, 0xbf]))) {
    throw new Error("gate source must be UTF-8 without BOM and use LF");
  }
  const first = await compilePure(source.toString("utf8"), "passive-mutation-gate.fungi");
  const second = await compilePure(source.toString("utf8"), "passive-mutation-gate.fungi");
  assert.deepEqual(first.wasm, second.wasm);
  assert.deepEqual(first.wat, second.wat);
  const pin = bytes => ({ bytes: bytes.length, sha256: sha256(bytes) });
  const manifest = {
    schema: "galerina.passive-mutation-gate.v1",
    imports: WebAssembly.Module.imports(first.module).length,
    exports: WebAssembly.Module.exports(first.module).filter(e => e.kind === "function").map(e => e.name),
    artifacts: {
      "src/passive-mutation-gate.fungi": pin(source),
      "wasm/passive_mutation_gate.wat": pin(first.wat),
      "wasm/passive_mutation_gate.wasm": pin(first.wasm),
    },
  };
  const outputs = [
    ["wasm/passive_mutation_gate.wat", first.wat],
    ["wasm/passive_mutation_gate.wasm", first.wasm],
    ["wasm/passive-mutation-gate-manifest.json", Buffer.from(JSON.stringify(manifest, null, 2) + "\n")],
  ];
  for (const [name, bytes] of outputs) {
    if (write) writeFileSync(file(name), bytes);
    else assert.deepEqual(readFileSync(file(name)), bytes, name + " differs");
  }
  return manifest;
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  if (args.length > 1 || (args.length === 1 && args[0] !== "--write")) throw new Error("usage: build-passive-mutation.mjs [--write]");
  console.log(JSON.stringify(await buildPassiveGate({ write: args[0] === "--write" })));
}
