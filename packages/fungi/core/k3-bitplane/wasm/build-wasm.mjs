// Deterministic build and verification of the K3 bitplane policy.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { compilePure } from "../../mutation-testing/wasm/build-passive-mutation.mjs";

const file = name => new URL("../" + name, import.meta.url);
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const pin = bytes => ({ bytes: bytes.length, sha256: sha256(bytes) });

export async function buildK3Bitplane({ write = false } = {}) {
  const source = readFileSync(file("src/k3_bitplane.fungi"));
  const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(source);
  if (text.includes("\r") || text.charCodeAt(0) === 0xfeff) throw new Error("source must be UTF-8 without BOM and use LF");
  const first = await compilePure(text, "k3_bitplane.fungi");
  const second = await compilePure(text, "k3_bitplane.fungi");
  assert.deepEqual(first.wasm, second.wasm);
  assert.deepEqual(first.wat, second.wat);
  assert.equal(WebAssembly.validate(first.wasm), true);
  const manifest = {
    schema: "galerina.k3-bitplane.v1",
    imports: WebAssembly.Module.imports(first.module).length,
    exports: WebAssembly.Module.exports(first.module).filter(e => e.kind === "function").map(e => e.name),
    artifacts: {
      "src/k3_bitplane.fungi": pin(source),
      "wasm/k3_bitplane.wat": pin(first.wat),
      "wasm/k3_bitplane.wasm": pin(first.wasm),
    },
  };
  const outputs = [
    ["wasm/k3_bitplane.wat", first.wat],
    ["wasm/k3_bitplane.wasm", first.wasm],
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
  console.log(JSON.stringify(await buildK3Bitplane({ write: args[0] === "--write" })));
}
