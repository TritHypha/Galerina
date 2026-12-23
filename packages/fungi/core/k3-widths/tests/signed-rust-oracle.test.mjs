import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync, readFileSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {spawnSync} from "node:child_process";
import {compile} from "../../tensor-plugin/wasm/build.mjs";

test("native signed widths match an independent Rust verification oracle", async () => {
  const source = readFileSync(new URL("../src/checked-signed.fungi", import.meta.url), "utf8");
  const {exports: gate} = await compile(source, "checked-signed.fungi");
  const probe = fileURLToPath(new URL("../verification/signed-width-oracle.rs", import.meta.url));
  const dir = mkdtempSync(join(tmpdir(), "galerina-width-oracle-"));
  const exe = join(dir, process.platform === "win32" ? "probe.exe" : "probe");
  const run = (command, args) => {
    const result = spawnSync(command, args, {encoding: "utf8", timeout: 60000, maxBuffer: 8 * 1024 * 1024});
    assert.equal(result.status, 0, result.stderr || String(result.error));
    return result.stdout;
  };
  try {
    run("rustc", ["--edition=2021", probe, "-o", exe]);
    const rows = run(exe, []).trim().split(/\r?\n/);
    assert.equal(rows.length, 8640);
    for (const row of rows) {
      const [width, value, wire, dst, low, high, store, neg] = row.split(" ").map(Number);
      assert.equal(gate[`widthStore${width}`](value, dst, low, high, wire), store, row);
      assert.equal(gate[`widthNegate${width}`](value, wire), neg, row);
    }
  } finally {
    rmSync(dir, {recursive: true, force: true});
  }
});
