import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {endianness} from "node:os";
import {parseLinuxPageSize, parseLinuxLockedLimit, observeMemoryPlatform} from "../../host/platform-observation.mjs";
import {buildBudget} from "../../wasm/budget.mjs";

function aux(width, pairs) {
  const bytes = Buffer.alloc(width * 2 * pairs.length);
  for (const [i, pair] of pairs.entries()) {
    for (const [j, value] of pair.entries()) {
      const at = (i * 2 + j) * width;
      if (width === 8) bytes.writeBigUInt64LE(BigInt(value), at);
      else bytes.writeUInt32LE(value, at);
    }
  }
  return bytes;
}

test("Linux auxiliary vector requires one bounded page size and a terminal entry", () => {
  for (const width of [4, 8]) {
    assert.equal(parseLinuxPageSize(aux(width, [[3, 9], [6, 4096], [0, 0]]), width), 4096);
    for (const pairs of [
      [[6, 4096]], [[6, 4096], [6, 4096], [0, 0]],
      [[6, 4095], [0, 0]], [[6, 0], [0, 0]], [[6, 4096], [0, 1]],
      [[6, 4096], [0, 0], [1, 2]], [[0, 0]]
    ]) assert.equal(parseLinuxPageSize(aux(width, pairs), width), 0);
    assert.equal(parseLinuxPageSize(Buffer.alloc(3), width), 0);
  }
});

test("locked-memory limits retain unlimited and reject malformed evidence", () => {
  assert.deepEqual(parseLinuxLockedLimit("Max locked memory 65536 65536 bytes\n"),
    {ok: true, kind: "BOUNDED", bytes: 65536});
  assert.deepEqual(parseLinuxLockedLimit("Max locked memory unlimited unlimited bytes\n"),
    {ok: true, kind: "UNLIMITED"});
  for (const text of ["", "Max locked memory -1 2 bytes",
    "Max locked memory 3 4 pages", "Max locked memory 99999999999999999999 4 bytes",
    "Max locked memory unlimited 4 bytes", "Max locked memory 5 4 bytes",
    "Max locked memory 1 2 bytes\nMax locked memory 1 2 bytes"]) {
    assert.equal(parseLinuxLockedLimit(text).ok, false);
  }
});

test("platform observations never issue authority", () => {
  const result = observeMemoryPlatform();
  assert.equal(result.exit, -1);
  assert.equal(result.evidence, 0);
  assert.ok(["PLATFORM_UNKNOWN", "ISOLATION_UNPROVEN"].includes(result.reason));
  if (process.platform !== "linux") assert.equal(result.reason, "PLATFORM_UNKNOWN");
});

test("Linux observations agree with independently read kernel values", {
  skip: process.platform !== "linux" || endianness() !== "LE" || !["x64", "arm64", "ia32", "arm"].includes(process.arch)
}, () => {
  const width = ["x64", "arm64"].includes(process.arch) ? 8 : 4;
  const auxv = readFileSync("/proc/self/auxv");
  const entries = [];
  for (let offset = 0; offset + 2 * width <= auxv.length; offset += 2 * width) {
    const read = at => width === 8 ? auxv.readBigUInt64LE(at) : BigInt(auxv.readUInt32LE(at));
    const tag = read(offset);
    entries.push([tag, read(offset + width)]);
    if (tag === 0n) break;
  }
  const pages = entries.filter(([tag]) => tag === 6n);
  assert.equal(pages.length, 1);
  const limitLine = readFileSync("/proc/self/limits", "ascii").split("\n")
    .find(line => line.startsWith("Max locked memory"));
  assert.ok(limitLine);
  const fields = limitLine.slice("Max locked memory".length).trim().split(/\s+/);
  assert.equal(fields[2], "bytes");
  const observed = observeMemoryPlatform();
  assert.equal(observed.page, Number(pages[0][1]));
  assert.deepEqual(observed.locked, fields[0] === "unlimited"
    ? {ok: true, kind: "UNLIMITED"}
    : {ok: true, kind: "BOUNDED", bytes: Number(fields[0])});
  assert.equal(observed.evidence, 0);
  assert.equal(observed.exit, -1);
});

test("the linked Fungi profile refuses an unproved isolation observation", async () => {
  const bytes = await buildBudget();
  assert.deepEqual(bytes, readFileSync(new URL("../../wasm/owner_budget.wasm", import.meta.url)));
  const gate = new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports;
  const observed = observeMemoryPlatform();
  // The synthetic numeric values are a positive control, never a measurement.
  assert.equal(gate.ownerProfileK3(4096, 67108864, 67108864, 0, 2, 1), 1);
  assert.equal(gate.ownerProfileK3(4096, 67108864, 67108864, 0, 2, observed.evidence), 0);
  assert.equal(gate.ownerDebitK3(1, 4096, 0, 67108864, 0, 2, observed.evidence, 1), 0);
});
