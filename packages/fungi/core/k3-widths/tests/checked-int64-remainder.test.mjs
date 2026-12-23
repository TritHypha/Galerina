import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {resolve} from "node:path";
import {fileURLToPath, pathToFileURL} from "node:url";
import {spawnSync} from "node:child_process";
import {compile} from "../../tensor-plugin/wasm/build.mjs";
import * as compiler from "../../../../../packages-ts/galerina-core-compiler/dist/index.js";

const root = fileURLToPath(new URL("../../../../../", import.meta.url));
const slide = process.env.SLIDE_ROOT || resolve(root, "..", "SLIDE");
const source = fileURLToPath(new URL("../src/checked-int64-remainder.fungi", import.meta.url));
const compilerCheck = spawnSync(process.execPath,
  ["galerina.mjs", "check", source, "--strict-types", "--strict-governance"],
  {cwd: root, encoding: "utf8", timeout: 30000});
assert.equal(compilerCheck.status, 0, compilerCheck.stdout + compilerCheck.stderr);
const compiled = await compile(readFileSync(source, "utf8"), "checked-int64-remainder.fungi");
const admission = compiled.exports.signedRemainder64Admission;
const parsed = compiler.parseProgram(readFileSync(source, "utf8"), "checked-int64-remainder.fungi");
assert.deepEqual(parsed.diagnostics, []);
const layout = compiler.buildWATRecordLayouts(parsed.ast).get("CheckedRemainder64");
assert.deepEqual(layout.fields.map(({name, watType, offset}) => [name, watType, offset]),
  [["evidence", "i32", 0], ["value", "i64", 8]]);
function checkedRemainder(left, right) {
  const pointer = compiled.exports.signedRemainder64(left, right);
  const memory = new DataView(compiled.exports.memory.buffer);
  assert.ok(Number.isInteger(pointer) && pointer >= 0 && pointer + layout.size <= memory.byteLength);
  const evidence = memory.getInt32(pointer, true);
  if (evidence !== 1) return {evidence};
  return {evidence, value: memory.getBigInt64(pointer + 8, true)};
}
const {executeV2CInt64, SLIDE_INT64_FAILURE} = await import(
  pathToFileURL(resolve(slide, "src/v2c-int64-executor.mjs")).href);
const {prepareV2FWasmInt64Adapter, executeV2FWasmInt64Adapter} = await import(
  pathToFileURL(resolve(slide, "src/v2f-wasm-int64-adapter.mjs")).href);
const prepared = prepareV2FWasmInt64Adapter();
assert.equal(prepared.verdict, 1);

test("checked signed remainder admission agrees with both SLIDE profiles", () => {
  const min = -(1n << 63n), max = (1n << 63n) - 1n;
  const values = [min, min + 1n, -17n, -2n, -1n, 0n, 1n, 2n, 17n, max];
  for (const left of values) for (const right of values) {
    const denied = right === 0n || (left === min && right === -1n);
    const gate = admission(left, right);
    assert.equal(gate, denied ? -1 : 1);
    const checked = checkedRemainder(left, right);
    assert.equal(checked.evidence, gate);
    if (denied) assert.equal(Object.hasOwn(checked, "value"), false);
    if (!denied) assert.equal(checked.value, left % right);
    const request = {type: "Int64", op: "REM", left, right};
    for (const result of [executeV2CInt64(request), executeV2FWasmInt64Adapter(prepared.artifact, request)]) {
      assert.equal(result.authorityReleased, false);
      if (denied) {
        assert.equal(result.status, "FAILED");
        assert.equal(result.failureId, right === 0n ? SLIDE_INT64_FAILURE.DIV_ZERO : SLIDE_INT64_FAILURE.OVERFLOW);
        assert.equal(result.valueBytes.length, 0);
      } else {
        assert.equal(result.status, "SUCCEEDED");
        assert.equal(result.value, checked.value);
      }
    }
  }
});
