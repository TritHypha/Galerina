import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync, readFileSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {spawnSync} from "node:child_process";

test("derived Fungi gates agree with an independent VOK-based verifier", {
  skip: process.platform === "win32" ? "VOK custodian currently requires Linux; run in WSL" : false
}, () => {
  const lib = fileURLToPath(new URL("../../../../../packages-ts/galerina-core-runtime/native/vok-authority/src/lib.rs", import.meta.url));
  const probe = fileURLToPath(new URL("../verification/vok-derived.rs", import.meta.url));
  const dir = mkdtempSync(join(tmpdir(), "galerina-vok-derived-"));
  const rlib = join(dir, "libgalerina_vok_authority.rlib");
  const exe = join(dir, process.platform === "win32" ? "probe.exe" : "probe");
  const run = (command, args) => {
    const result = spawnSync(command, args, {encoding: "utf8", timeout: 120000});
    assert.equal(result.status, 0, result.stderr || String(result.error));
    return result.stdout;
  };
  try {
    run("rustc", ["--edition=2021", "--crate-type=rlib", "--crate-name", "galerina_vok_authority", lib, "-o", rlib]);
    run("rustc", ["--edition=2021", probe, "--extern", `galerina_vok_authority=${rlib}`, "-o", exe]);
    const rows = run(exe, []).trim().split(/\r?\n/).map(row => row.split(" ").map(Number));
    assert.equal(rows.length, 18);
    const fixture = JSON.parse(readFileSync(new URL("../verification/derived-cases-v1.json", import.meta.url), "utf8"));
    assert.equal(fixture.schema, "galerina.derived-k3-verification.v1");
    assert.deepEqual(rows, fixture.rows);
    const bytes = readFileSync(new URL("../wasm/gated-derived.wasm", import.meta.url));
    const gate = new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports;
    const trit = v => v === -128 ? 0 : v;
    const wire = v => v === 0 ? -128 : v;
    for (const [a, b, complete, xor, xnor, implies] of rows) {
      for (const [fn, expected] of [[gate.k3XorRequiringEvidence, xor],
        [gate.k3XnorRequiringEvidence, xnor], [gate.k3ImpliesRequiringEvidence, implies]]) {
        assert.equal(wire(fn(trit(a), trit(b), complete)), expected, `${a},${b},${complete}`);
      }
    }
  } finally {
    rmSync(dir, {recursive: true, force: true});
  }
});
