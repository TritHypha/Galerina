import test from "node:test";
import assert from "node:assert/strict";
import * as compiler from "../dist/index.js";
import { strictExitPolicy, inspectExits, inspectLowering } from "../../../galerina.mjs";

async function compileStandalone(source, filename = "slice_test.fungi") {
  const parsed = compiler.parseProgram(source, filename, { requireVersionHeader: true });
  assert.deepEqual(parsed.diagnostics, []);
  const tc = compiler.checkTypes(parsed.ast);
  assert.deepEqual(tc.diagnostics.filter((d) => d.severity === "error"), []);
  const ovf = compiler.checkI32OverflowRanges(parsed.ast, { strictUnknownAsError: true });
  assert.deepEqual(ovf.diagnostics, []);
  const fx = compiler.checkEffects(parsed.flows, parsed.ast, "production", true);
  for (const row of fx) {
    assert.equal(row.qualifier, "pure");
    assert.deepEqual(row.observedEffects, []);
  }
  const gov = compiler.verifyGovernance(parsed.ast, parsed.flows, fx, "production", filename);
  assert.deepEqual(gov.diagnostics.filter((d) => d.severity === "error" || d.severity === "warning"), []);

  const policy = await strictExitPolicy(compiler);
  assert.equal(policy.ok, true);
  assert.deepEqual(inspectExits(parsed.ast, compiler.lex(source, filename).tokens, policy.rules), []);

  const { gir } = compiler.emitGIR(parsed.ast, parsed.flows, fx);
  const watMod = compiler.buildWATModuleFromGIR(gir, undefined, "wasm-standalone", parsed.ast, true);
  const lowered = inspectLowering(parsed.ast, watMod.functions, policy.rules, compiler.getInternedStrings(), compiler.buildWATRecordLayouts(parsed.ast));
  assert.deepEqual(lowered, { issues: [], withheld: [] });

  const wat = compiler.renderWAT(watMod);
  const asm = await compiler.assembleWAT(wat);
  assert.equal(asm.valid, true, JSON.stringify(asm.diagnostics));
  const wasm = Buffer.from(asm.wasm);
  const mod = new WebAssembly.Module(wasm);
  assert.deepEqual(WebAssembly.Module.imports(mod), []);
  return { wat, wasm, exports: new WebAssembly.Instance(mod).exports };
}

test("Slice.readI32, Slice.readI64, and Slice.inBoundsK3 enforce fail-closed zero-trust bounds", async () => {
  const source = `@version 1
pure flow checkBounds(base: Int, len: Int, idx: Int, width: Int) -> Int
contract { intent { "Check bounded slice alignment and memory limits." } effects {} }
{
  return Slice.inBoundsK3(base, len, idx, width)
}

pure flow boundedAccum(acc: Int, v: Int) -> Int
contract { intent { "Accumulate one bounded i32 element or return sentinel on out-of-range input." } effects {} }
{
  if acc < -1000000000 { return -2000000000 }
  if acc > 1000000000 { return -2000000000 }
  if v < -1000000 { return -2000000000 }
  if v > 1000000 { return -2000000000 }
  return acc + v
}

pure flow sumI32(base: Int, len: Int) -> Int
contract { intent { "Sum a bounded i32 slice with explicit exits." } effects {} }
{
  if len < 0 { return -1 }
  if len > 1000 { return -1 }
  if len == 0 { return 0 }
  if Slice.inBoundsK3(base, len, 0, 4) != 1 { return -1 }
  mut i: Int = 0
  mut acc: Int = 0
  while i < len {
    acc = boundedAccum(acc, Slice.readI32(base, len, i))
    i = i + 1
  }
  if acc == -2000000000 { return -1 }
  return acc
}

pure flow diffI64(base: Int, len: Int, a: Int, b: Int) -> Int64
contract { intent { "Read two i64 elements and subtract with checked i64 arithmetic." } effects {} }
{
  if Slice.inBoundsK3(base, len, a, 8) != 1 { return 0 }
  if Slice.inBoundsK3(base, len, b, 8) != 1 { return 0 }
  return Slice.readI64(base, len, b) - Slice.readI64(base, len, a)
}

pure flow rawReadI32(base: Int, len: Int, idx: Int) -> Int
contract { intent { "Direct bounded read to verify WASM trap on invalid bounds." } effects {} }
{
  return Slice.readI32(base, len, idx)
}

pure flow rawReadI64(base: Int, len: Int, idx: Int) -> Int64
contract { intent { "Direct bounded i64 read to verify WASM trap on invalid bounds." } effects {} }
{
  return Slice.readI64(base, len, idx)
}
`;

  const { exports } = await compileStandalone(source);
  const memBytes = exports.memory.buffer.byteLength;
  const i32View = new Int32Array(exports.memory.buffer);
  const i64View = new BigInt64Array(exports.memory.buffer);

  // Write i32 slice at byte offset 1024 (index 256 in Int32Array)
  i32View[256] = 10;
  i32View[257] = 20;
  i32View[258] = -5;
  assert.equal(exports.sumI32(1024, 3), 25);
  assert.equal(exports.sumI32(1024, 0), 0);
  assert.equal(exports.sumI32(1025, 3), -1); // misaligned
  assert.equal(exports.sumI32(-4, 3), -1);   // negative base

  // Write i64 slice at byte offset 2048 (index 256 in BigInt64Array)
  i64View[256] = 1000000000000n;
  i64View[257] = 1000000004096n;
  assert.equal(exports.diffI64(2048, 2, 0, 1), 4096n);

  // K3 bounds checks
  assert.equal(exports.checkBounds(1024, 3, 0, 4), 1);
  assert.equal(exports.checkBounds(1024, 3, 2, 4), 1);
  assert.equal(exports.checkBounds(1024, 3, 3, 4), -1);  // idx == len
  assert.equal(exports.checkBounds(1024, 3, -1, 4), -1); // negative idx
  assert.equal(exports.checkBounds(1026, 3, 0, 4), -1);  // misaligned i32
  assert.equal(exports.checkBounds(1028, 3, 0, 8), -1);  // misaligned i64
  assert.equal(exports.checkBounds(memBytes - 4, 2, 0, 4), -1); // extends past memory.size
  assert.equal(exports.checkBounds(1024, 3, 0, 2), 0);   // unsupported elem width -> UNKNOWN (0)
  assert.equal(exports.checkBounds(1024, 3, 0, 16), 0);  // unsupported elem width -> UNKNOWN (0)

  // Defense-in-depth WASM traps on raw reads
  for (const args of [
    [-4, 3, 0],
    [1025, 3, 0],
    [1024, -1, 0],
    [1024, 3, -1],
    [1024, 3, 3],
    [memBytes - 4, 2, 0],
  ]) {
    assert.throws(() => exports.rawReadI32(...args), WebAssembly.RuntimeError);
  }
  for (const args of [
    [-8, 2, 0],
    [2052, 2, 0], // 4-byte aligned, NOT 8-byte aligned
    [2048, 2, 2],
    [memBytes - 8, 2, 0],
  ]) {
    assert.throws(() => exports.rawReadI64(...args), WebAssembly.RuntimeError);
  }
});

test("Slice rejects lexical shadowing, wrong arity, and wrong argument types", () => {
  const shadowed = `@version 1
pure flow bad(Slice: Int) -> Int {
  return Slice.readI32(0, 1, 0)
}
`;
  const p1 = compiler.parseProgram(shadowed, "shadow.fungi", { requireVersionHeader: true });
  const tc1 = compiler.checkTypes(p1.ast);
  assert.ok(tc1.diagnostics.some((d) => d.code === "FUNGI-TYPE-005" && d.message.includes("shadowed")));

  const wrongArity = `@version 1
pure flow bad(base: Int, len: Int) -> Int {
  return Slice.readI32(base, len)
}
`;
  const p2 = compiler.parseProgram(wrongArity, "arity.fungi", { requireVersionHeader: true });
  const tc2 = compiler.checkTypes(p2.ast);
  assert.ok(tc2.diagnostics.some((d) => d.code === "FUNGI-TYPE-007"));

  const wrongArgType = `@version 1
pure flow bad(base: Bool, len: Int, idx: Int) -> Int {
  return Slice.readI32(base, len, idx)
}
`;
  const p3 = compiler.parseProgram(wrongArgType, "argtype.fungi", { requireVersionHeader: true });
  const tc3 = compiler.checkTypes(p3.ast);
  assert.ok(tc3.diagnostics.some((d) => d.code === "FUNGI-TYPE-005"));
});

test("Slice.readU8, Slice.eqBytesK3, and Slice.inBoundsK3(width=1) enforce fail-closed zero-trust bounds", async () => {
  const source = `@version 1
pure flow checkByteBounds(base: Int, len: Int, idx: Int) -> Int
contract { intent { "Check 1-byte slice bounds." } effects {} }
{
  return Slice.inBoundsK3(base, len, idx, 1)
}

pure flow rawReadU8(base: Int, len: Int, idx: Int) -> Int
contract { intent { "Direct bounded u8 read to verify unsigned range and WASM traps." } effects {} }
{
  return Slice.readU8(base, len, idx)
}

pure flow eqBytes(aBase: Int, aLen: Int, bBase: Int, bLen: Int) -> Int
contract { intent { "Constant-time closed K3 byte-slice equality." } effects {} }
{
  return Slice.eqBytesK3(aBase, aLen, bBase, bLen)
}
`;

  const { exports } = await compileStandalone(source, "slice_u8_test.fungi");
  const memBytes = exports.memory.buffer.byteLength;
  const u8 = new Uint8Array(exports.memory.buffer);

  // Odd byte offset is valid for elemBytes == 1
  u8.set([0x00, 0x41, 0x7f, 0x80, 0xff], 1025);
  u8.set([0x00, 0x41, 0x7f, 0x80, 0xff], 2049);
  u8.set([0x00, 0x41, 0x7f, 0x80, 0xfe], 3073);

  assert.equal(exports.checkByteBounds(1025, 5, 0), 1);
  assert.equal(exports.checkByteBounds(1025, 5, 4), 1);
  assert.equal(exports.checkByteBounds(1025, 5, 5), -1);
  assert.equal(exports.checkByteBounds(memBytes - 1, 1, 0), 1);
  assert.equal(exports.checkByteBounds(memBytes - 1, 2, 0), -1);
  assert.equal(exports.checkByteBounds(-1, 5, 0), -1);

  assert.equal(exports.rawReadU8(1025, 5, 0), 0x00);
  assert.equal(exports.rawReadU8(1025, 5, 1), 0x41);
  assert.equal(exports.rawReadU8(1025, 5, 3), 0x80);
  assert.equal(exports.rawReadU8(1025, 5, 4), 0xff);

  for (const args of [
    [-1, 5, 0],
    [1025, -1, 0],
    [1025, 5, -1],
    [1025, 5, 5],
    [memBytes - 1, 2, 0],
  ]) {
    assert.throws(() => exports.rawReadU8(...args), WebAssembly.RuntimeError);
  }

  assert.equal(exports.eqBytes(1025, 5, 2049, 5), 1);
  assert.equal(exports.eqBytes(1025, 5, 1025, 5), 1);
  assert.equal(exports.eqBytes(1025, 0, 2049, 0), 1);
  assert.equal(exports.eqBytes(1025, 5, 3073, 5), -1);
  assert.equal(exports.eqBytes(1025, 5, 2049, 4), -1);
  assert.equal(exports.eqBytes(-1, 5, 2049, 5), -1);
  assert.equal(exports.eqBytes(1025, 5, memBytes - 2, 5), -1);
  assert.equal(exports.eqBytes(1025, -1, 2049, -1), -1);
});

test("Slice.readU8 and Slice.eqBytesK3 reject shadowing, wrong arity, and wrong types", () => {
  for (const src of [
    `@version 1
pure flow bad(Slice: Int) -> Int { return Slice.readU8(0, 1, 0) }
`,
    `@version 1
pure flow bad(Slice: Int) -> Int { return Slice.eqBytesK3(0, 1, 0, 1) }
`,
  ]) {
    const p = compiler.parseProgram(src, "shadow_u8.fungi", { requireVersionHeader: true });
    const tc = compiler.checkTypes(p.ast);
    assert.ok(tc.diagnostics.some((d) => d.code === "FUNGI-TYPE-005" && d.message.includes("shadowed")));
  }
  for (const src of [
    `@version 1
pure flow bad(b: Int, l: Int) -> Int { return Slice.readU8(b, l) }
`,
    `@version 1
pure flow bad(a: Int, al: Int, b: Int) -> Int { return Slice.eqBytesK3(a, al, b) }
`,
  ]) {
    const p = compiler.parseProgram(src, "arity_u8.fungi", { requireVersionHeader: true });
    const tc = compiler.checkTypes(p.ast);
    assert.ok(tc.diagnostics.some((d) => d.code === "FUNGI-TYPE-007"));
  }
  for (const src of [
    `@version 1
pure flow bad(b: Bool, l: Int, i: Int) -> Int { return Slice.readU8(b, l, i) }
`,
    `@version 1
pure flow bad(a: Int, al: Int, b: Bool, bl: Int) -> Int { return Slice.eqBytesK3(a, al, b, bl) }
`,
  ]) {
    const p = compiler.parseProgram(src, "type_u8.fungi", { requireVersionHeader: true });
    const tc = compiler.checkTypes(p.ast);
    assert.ok(tc.diagnostics.some((d) => d.code === "FUNGI-TYPE-005"));
  }
});
