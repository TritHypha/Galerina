// Deterministic build and verification of the immutable binding integrity policy.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { compilePure } from "../../mutation-testing/wasm/build-passive-mutation.mjs";

const file = name => new URL("../" + name, import.meta.url);
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const pin = bytes => ({ bytes: bytes.length, sha256: sha256(bytes) });

export async function buildImmutableBindingIntegrity({ write = false } = {}) {
  const source = readFileSync(file("src/immutable_binding_integrity.fungi"));
  const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(source);
  if (text.includes("\r") || text.charCodeAt(0) === 0xfeff) throw new Error("source must be UTF-8 without BOM and use LF");
  const first = await compilePure(text, "immutable_binding_integrity.fungi");
  const second = await compilePure(text, "immutable_binding_integrity.fungi");
  assert.deepEqual(first.wasm, second.wasm);
  assert.deepEqual(first.wat, second.wat);
  assert.equal(WebAssembly.validate(first.wasm), true);
  const manifest = {
    schema: "galerina.immutable-binding-integrity.v1",
    imports: WebAssembly.Module.imports(first.module).length,
    exports: WebAssembly.Module.exports(first.module).filter(e => e.kind === "function").map(e => e.name),
    artifacts: {
      "src/immutable_binding_integrity.fungi": pin(source),
      "wasm/immutable_binding_integrity.wat": pin(first.wat),
      "wasm/immutable_binding_integrity.wasm": pin(first.wasm),
    },
  };
  const outputs = [
    ["wasm/immutable_binding_integrity.wat", first.wat],
    ["wasm/immutable_binding_integrity.wasm", first.wasm],
    ["wasm/build-manifest.json", Buffer.from(JSON.stringify(manifest, null, 2) + "\n")],
  ];
  for (const [name, bytes] of outputs) {
    if (write) writeFileSync(file(name), bytes);
    else assert.deepEqual(readFileSync(file(name)), bytes, name + " differs");
  }
  return manifest;
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  if (args.length > 1 || (args.length === 1 && args[0] !== "--write")) throw new Error("usage: build-wasm.mjs [--write]");
  console.log(JSON.stringify(await buildImmutableBindingIntegrity({ write: args[0] === "--write" })));
}
