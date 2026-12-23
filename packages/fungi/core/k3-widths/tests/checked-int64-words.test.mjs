import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {resolve} from "node:path";
import {fileURLToPath, pathToFileURL} from "node:url";
import {spawnSync} from "node:child_process";
import {compile} from "../../tensor-plugin/wasm/build.mjs";

const root = fileURLToPath(new URL("../../../../../", import.meta.url));
const slide = process.env.SLIDE_ROOT || resolve(root, "..", "SLIDE");
const source = fileURLToPath(new URL("../src/checked-int64-words.fungi", import.meta.url));
const check = spawnSync(process.execPath,
  ["galerina.mjs", "check", source, "--strict-types", "--strict-governance"],
  {cwd: root, encoding: "utf8", timeout: 30000});
assert.equal(check.status, 0, check.stdout + check.stderr);
const {exports: wasm} = await compile(readFileSync(source, "utf8"), "checked-int64-words.fungi");
const {executeV2CInt64} = await import(pathToFileURL(resolve(slide, "src/v2c-int64-executor.mjs")).href);
const {prepareV2FWasmInt64Adapter, executeV2FWasmInt64Adapter} = await import(
  pathToFileURL(resolve(slide, "src/v2f-wasm-int64-adapter.mjs")).href);
const prepared = prepareV2FWasmInt64Adapter();
assert.equal(prepared.verdict, 1);

function split(value) {
  const ptr = wasm.splitSignedWords64(value);
  const memory = new DataView(wasm.memory.buffer);
  assert.ok(Number.isInteger(ptr) && ptr >= 0 && ptr + 16 <= memory.byteLength);
  return [memory.getBigInt64(ptr, true), memory.getBigInt64(ptr + 8, true)];
}
function join(high, low) {
  const ptr = wasm.joinSignedWords64(high, low);
  const memory = new DataView(wasm.memory.buffer);
  assert.ok(Number.isInteger(ptr) && ptr >= 0 && ptr + 16 <= memory.byteLength);
  const evidence = memory.getInt32(ptr, true);
  if (evidence !== 1) return {evidence};
  return {evidence, value: memory.getBigInt64(ptr + 8, true)};
}

test("signed word joins match exact BigInt and both SLIDE profiles", () => {
  const words = [-2147483648n, -2147483647n, -1n, 0n, 1n, 2147483646n, 2147483647n];
  for (const high of words) for (const low of words) {
    const joined = join(high, low);
    const expected = (high << 32n) | BigInt.asUintN(32, low);
    assert.deepEqual(joined, {evidence: 1, value: expected});
    const request = {type: "Int64", op: "ADD", left: joined.value, right: 0n};
    for (const result of [executeV2CInt64(request), executeV2FWasmInt64Adapter(prepared.artifact, request)]) {
      assert.equal(result.status, "SUCCEEDED");
      assert.equal(result.value, expected);
      assert.equal(result.authorityReleased, false);
    }
  }
});

test("each signed word rejects values outside its 32-bit lane", () => {
  for (const bad of [-(1n << 63n), -2147483649n, 2147483648n, (1n << 63n) - 1n]) {
    assert.deepEqual(join(bad, 0n), {evidence: -1});
    assert.deepEqual(join(0n, bad), {evidence: -1});
  }
});

test("splitting and joining preserves signed 64-bit values in both directions", () => {
  const samples = [-(1n << 63n), -(1n << 63n) + 1n, -4294967297n, -4294967296n,
    -2147483649n, -2147483648n, -1n, 0n, 1n, 2147483647n, 2147483648n,
    4294967295n, 4294967296n, (1n << 63n) - 1n];
  let state = 0x123456789abcdef0n;
  for (let i = 0; i < 1000; i++) {
    state = BigInt.asUintN(64, state * 6364136223846793005n + 1442695040888963407n);
    samples.push(BigInt.asIntN(64, state));
  }
  for (const value of samples) {
    const [high, low] = split(value);
    assert.equal(high, BigInt.asIntN(32, value >> 32n));
    assert.equal(low, BigInt.asIntN(32, value));
    assert.deepEqual(join(high, low), {evidence: 1, value});
  }
});
