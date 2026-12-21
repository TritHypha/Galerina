import { isFloat32Array, isInt32Array } from "node:util/types";

const operations = ["matmul", "add", "scale", "relu", "softmax", "reduce"];
const typedArray = Object.getPrototypeOf(Float32Array.prototype);
const byteLength = Object.getOwnPropertyDescriptor(typedArray, "byteLength").get;

function outputLength({ op, dtype, m, n, k }) {
  if (!operations.includes(op) || (dtype !== "f16" && dtype !== "i8")) throw new TypeError("unsupported op or dtype");
  if (op === "softmax" && dtype !== "f16") throw new TypeError("softmax requires f16");
  const limit = op === "matmul" ? 512 : 256;
  if (![m, n, k].every(d => Number.isInteger(d) && d >= 1 && d <= limit) || (op !== "matmul" && k !== 1)) {
    throw new RangeError("invalid tensor dimensions");
  }
  return op === "reduce" ? m : m * n;
}

function checkStorage(value, dtype, count) {
  const matches = dtype === "f16" ? isFloat32Array : isInt32Array;
  if (!matches(value) || byteLength.call(value) !== 4 * count) throw new TypeError("wrong tensor storage or length");
}

// Internal CPU twin. The host owns and validates the widened half/i8 values before entry.
export function reference(job) {
  const { op, dtype, m, n, k, scale, a, b } = job;
  const length = outputLength(job);
  checkStorage(a, dtype, op === "matmul" ? m * k : m * n);
  checkStorage(b, dtype, op === "matmul" ? k * n : op === "add" ? m * n : 0);
  const float = dtype === "f16";
  const out = float ? new Float32Array(length) : new Int32Array(length);
  if (op === "matmul") {
    // Half products fit exactly in f32. The maximum i8 dot magnitude is 512 * 128^2.
    for (let row = 0; row < m; row++) {
      for (let col = 0; col < n; col++) {
        let sum = 0;
        for (let t = 0; t < k; t++) {
          sum += a[row * k + t] * b[t * n + col];
          if (float) sum = Math.fround(sum);
        }
        out[row * n + col] = sum;
      }
    }
  } else if (op === "reduce") {
    for (let row = 0; row < m; row++) {
      let sum = 0;
      for (let col = 0; col < n; col++) {
        sum += a[row * n + col];
        if (float) sum = Math.fround(sum);
      }
      out[row] = sum;
    }
  } else if (op === "softmax") {
    for (let start = 0; start < length; start += n) {
      let max = a[start];
      for (let i = start + 1; i < start + n; i++) max = Math.max(max, a[i]);
      let sum = 0;
      for (let i = start; i < start + n; i++) {
        out[i] = Math.exp(Math.fround(a[i] - max));
        sum = Math.fround(sum + out[i]);
      }
      for (let i = start; i < start + n; i++) out[i] /= sum;
    }
  } else {
    for (let i = 0; i < length; i++) {
      out[i] = op === "add" ? a[i] + b[i] : op === "scale" ? a[i] * scale : Math.max(a[i], 0);
    }
  }
  return out;
}

export function verifyResult(job, expected, actual) {
  const checked = outputLength(job);
  checkStorage(expected, job.dtype, checked);
  checkStorage(actual, job.dtype, checked);
  const softmax = job.op === "softmax";
  let maxAbsError = 0;
  let expectedSum = 0;
  let actualSum = 0;
  for (let i = 0; i < checked; i++) {
    const x = expected[i];
    const y = actual[i];
    if (!Number.isFinite(x) || !Number.isFinite(y)) throw new RangeError("non-finite tensor result");
    if (softmax) {
      if (x < 0 || x > 1 || y < 0 || y > 1) throw new RangeError("invalid softmax probability");
      expectedSum += x;
      actualSum += y;
      if ((i + 1) % job.n === 0) {
        if (Math.abs(expectedSum - 1) > 2e-5 || Math.abs(actualSum - 1) > 2e-5) {
          throw new RangeError("invalid softmax row sum");
        }
        expectedSum = 0;
        actualSum = 0;
      }
    }
    const error = Math.abs(x - y);
    const tolerance = softmax ? 1e-5 + 1e-5 * Math.abs(x) : 0;
    if (error > tolerance) throw new RangeError(`tensor parity failure at output ${i}`);
    maxAbsError = Math.max(maxAbsError, error);
  }
  return { checked, maxAbsError };
}
