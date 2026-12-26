import assert from "node:assert/strict";
import {readFileSync, writeFileSync} from "node:fs";
import {compile, sha} from "../../core/tensor-plugin/wasm/build.mjs";

const NAME = "allocation-lifecycle-gate";
const files = {
  source: new URL("../src/" + NAME + ".fungi", import.meta.url),
  wat: new URL("./allocation_lifecycle_gate.wat", import.meta.url),
  wasm: new URL("./allocation_lifecycle_gate.wasm", import.meta.url),
  manifest: new URL("./allocation-lifecycle-gate-manifest.json", import.meta.url),
};

export async function buildAllocationLifecycleGate({write = false} = {}) {
  const source = readFileSync(files.source);
  const text = source.toString("utf8");
  assert.equal(Buffer.from(text, "utf8").equals(source), true);
  assert.equal(text.includes("\r"), false);
  assert.notEqual(source[0] === 0xef && source[1] === 0xbb && source[2] === 0xbf, true);
  const first = await compile(text, NAME + ".fungi");
  const second = await compile(text, NAME + ".fungi");
  assert.deepEqual(first.wasm, second.wasm);
  assert.deepEqual(first.wat, second.wat);
  const imports = WebAssembly.Module.imports(new WebAssembly.Module(first.wasm)).length;
  assert.equal(imports, 0);
  const pin = bytes => ({bytes: bytes.length, sha256: sha(bytes)});
  const manifest = {
    schema: "galerina.memory.allocation-lifecycle-gate.v1",
    rd: "TODO-3-4",
    imports,
    exports: Object.keys(first.exports).filter(k => typeof first.exports[k] === "function"),
    artifacts: {
      ["src/" + NAME + ".fungi"]: pin(source),
      "wasm/allocation_lifecycle_gate.wat": pin(first.wat),
      "wasm/allocation_lifecycle_gate.wasm": pin(first.wasm),
    },
  };
  const outputs = [
    [files.wat, first.wat],
    [files.wasm, first.wasm],
    [files.manifest, Buffer.from(JSON.stringify(manifest, null, 2) + "\n", "utf8")],
  ];
  for (const [url, bytes] of outputs) {
    if (write) writeFileSync(url, bytes);
    else assert.deepEqual(readFileSync(url), bytes);
  }
  return {manifest, wasm: first.wasm};
}

if (import.meta.main) {
  const {manifest} = await buildAllocationLifecycleGate({write: process.argv.includes("--write")});
  console.log(JSON.stringify(manifest));
}
