import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {compile, sha} from "../../tensor-plugin/wasm/build.mjs";

const read = name => readFileSync(new URL("../src/" + name, import.meta.url), "utf8").replaceAll("\r\n", "\n");

export function gatedSource() {
  const entry = read("gated-derived.fungi");
  const imports = ['import "./k3_derived_ops.fungi"', 'import "./checked-wire.fungi"'];
  assert.deepEqual(entry.split("\n").filter(line => line.startsWith("import ")), imports);
  let source = entry;
  for (const [index, name] of ["k3_derived_ops.fungi", "checked-wire.fungi"].entries()) {
    const dependency = read(name);
    assert.ok(dependency.startsWith("@version 1\n"));
    source = source.replace(imports[index], () => dependency.slice("@version 1\n".length));
  }
  return source;
}

export async function buildGatedDerived() {
  return (await compile(gatedSource(), "gated-derived.fungi")).wasm;
}

if (import.meta.main) {
  const bytes = await buildGatedDerived();
  assert.deepEqual(bytes, readFileSync(new URL("./gated-derived.wasm", import.meta.url)));
  console.log("gated-derived", bytes.length, sha(bytes));
}
