import assert from "node:assert/strict";
import { test } from "node:test";
import { reference, verifyResult } from "../cpu.mjs";

for (const [dtype, ArrayType] of [["i8", Int32Array], ["f16", Float32Array]]) {
  test(`scalar ${dtype} uses row-major matrices and widened outputs`, () => {
    const a = new ArrayType([1, -2, 3, 4, 5, -6]);
    const job = { dtype, m: 2, n: 3, k: 1, scale: 1, a, b: new ArrayType() };
    const b = new ArrayType([7, 8, 9, -10, -11, 12]);
    const cases = [
      [{ op: "matmul", n: 2, k: 3, b }, [-44, 64, 139, -90]],
      [{ op: "add", b }, [8, 6, 12, -6, -6, 6]],
      [{ op: "scale", scale: -3 }, [-3, 6, -9, -12, -15, 18]],
      [{ op: "relu" }, [1, 0, 3, 4, 5, 0]],
      [{ op: "reduce" }, [2, 3]],
    ];
    for (const [params, values] of cases) {
      const input = { ...job, ...params };
      const result = reference(input);
      const expected = new ArrayType(values);
      assert.deepEqual(result, expected, params.op);
      assert.notEqual(result.buffer, a.buffer);
      assert.notEqual(result.buffer, b.buffer);
      assert.deepEqual(verifyResult(input, expected, result), { checked: values.length, maxAbsError: 0 });
      result[result.length - 1] += dtype === "i8" ? 1 : 2 ** -16;
      assert.throws(() => verifyResult(input, expected, result), /parity/);
    }
    assert.deepEqual(a, new ArrayType([1, -2, 3, 4, 5, -6]));
    assert.deepEqual(b, new ArrayType([7, 8, 9, -10, -11, 12]));
  });
}

test("maximum-width i8 dot product fits i32 and stays exact", () => {
  const a = new Int32Array(256).fill(-128);
  const job = { op: "matmul", dtype: "i8", m: 1, n: 1, k: 256, scale: 1, a, b: a.slice() };
  assert.deepEqual(reference(job), Int32Array.of(4194304));
});

test("f16 products widen to f32 and accumulation rounds after each term", () => {
  const job = { op: "matmul", dtype: "f16", m: 1, n: 1, k: 3, scale: 1,
    a: Float32Array.of(4096, 1, -4096), b: Float32Array.of(4096, 1, 4096) };
  // 2^24 + 1 rounds to 2^24. Accumulating in double would leave 1.
  assert.deepEqual(reference(job), Float32Array.of(0));
  const row = { ...job, k: 1, n: 3, b: new Float32Array(), a: Float32Array.of(32768, 2 ** -10, -32768) };
  assert.deepEqual(reference({ ...row, op: "reduce" }), Float32Array.of(0));
  assert.deepEqual(reference({ ...row, op: "scale", scale: 2 }), Float32Array.of(65536, 2 ** -9, -65536));
});

test("softmax is stable on extreme logits and normalizes each row", () => {
  const job = { op: "softmax", dtype: "f16", m: 2, n: 3, k: 1, scale: 1, b: new Float32Array(),
    a: Float32Array.of(1000, 1001, 1002, -65504, -65504, -65504) };
  const result = reference(job);
  const expected = Float32Array.of(0.09003057, 0.24472847, 0.66524096, 1 / 3, 1 / 3, 1 / 3);
  for (let i = 0; i < result.length; i++) assert.ok(Math.abs(result[i] - expected[i]) < 1e-7);
  assert.throws(() => reference({ ...job, dtype: "i8" }), /softmax/);
});

test("parity requires the declared output shape, typed storage and finite values on both sides", () => {
  const job = { op: "reduce", dtype: "f16", m: 2, n: 3, k: 1 };
  const expected = Float32Array.of(1, 2);
  const disguised = Float32Array.of(1, 2, 3);
  Object.defineProperties(disguised, { length: { value: 2 }, byteLength: { value: 8 } });
  for (const bad of [[1, 2], Int32Array.of(1, 2), Float32Array.of(1), disguised, Float32Array.of(1, 2, 3),
    ...[NaN, Infinity, -Infinity].map(x => Float32Array.of(1, x))]) {
    assert.throws(() => verifyResult(job, expected, bad));
    assert.throws(() => verifyResult(job, bad, expected));
    assert.throws(() => verifyResult(job, bad, bad));
  }
});

test("the CPU twin rejects invalid op, dtype, dimensions and operand lengths", () => {
  const job = { op: "relu", dtype: "i8", m: 1, n: 1, k: 1, scale: 1, a: Int32Array.of(1), b: new Int32Array() };
  for (const bad of [{ op: "unknown" }, { dtype: "u8" }, { m: 0 }, { n: 257 }, { n: 1.5 }, { k: 2 }]) {
    assert.throws(() => reference({ ...job, ...bad }), /unsupported|dimensions/);
  }
  assert.throws(() => reference({ ...job, op: "add" }), /storage/);
  assert.throws(() => reference({ ...job, a: new Int32Array(2) }), /storage/);
});

test("softmax checks each probability, tolerance and row sum independently", () => {
  const job = { op: "softmax", dtype: "f16", m: 1, n: 2, k: 1 };
  const half = Float32Array.of(0.5, 0.5);
  const epsilon = 2 ** -17;
  assert.deepEqual(verifyResult(job, half, Float32Array.of(0.5 + epsilon, 0.5 - epsilon)),
    { checked: 2, maxAbsError: epsilon });
  assert.throws(() => verifyResult(job, half, Float32Array.of(0.50002, 0.49998)), /parity/);
  assert.throws(() => verifyResult(job, Float32Array.of(0, 1), Float32Array.of(-epsilon, 1)), /probability/);
  assert.throws(() => verifyResult(job, Float32Array.of(0, 1), Float32Array.of(0, 1 + epsilon)), /probability/);
  assert.throws(() => verifyResult(job, Float32Array.of(-epsilon, 1), Float32Array.of(0, 1)), /probability/);
  const rows = Float32Array.of(0.500012, 0.500012, 0.499988, 0.499988);
  assert.throws(() => verifyResult({ ...job, m: 2 }, Float32Array.of(...half, ...half), rows), /row sum/);
  assert.throws(() => verifyResult({ ...job, m: 2 }, rows, Float32Array.of(...half, ...half)), /row sum/);
});
