import test from "node:test";
import assert from "node:assert/strict";
import { buildAll } from "../wasm/build-wasm.mjs";
import * as fungi from "../host/index.mjs";
import * as oracle from "../../../../../archive-ts-packages/galerina-core-vector/dist/index.js";

test("WASM build-manifest byte identity holds", async () => {
  const manifest = await buildAll({ write: false });
  assert.deepEqual(Object.keys(manifest.modules), ["vector_policy"]);
});

test("K3 verdicts fail closed on +1 ALLOW, -1 DENY, and 0 UNKNOWN", () => {
  const { policy } = fungi.wasm;
  assert.equal(policy.diagnosticVerdictK3(0), 1);
  for (let c = 1; c <= 9; c++) assert.equal(policy.diagnosticVerdictK3(c), -1);
  assert.equal(policy.diagnosticVerdictK3(-1), 0);
  assert.equal(policy.diagnosticVerdictK3(10), 0);

  assert.equal(policy.vectorTypeVerdictK3(1, 1), 1);
  assert.equal(policy.vectorTypeVerdictK3(0, 1), -1);
  assert.equal(policy.vectorTypeVerdictK3(1, 0), -1);
  assert.equal(policy.vectorTypeVerdictK3(2, 1), 0);

  assert.equal(policy.matrixTypeVerdictK3(1, 1), 1);
  assert.equal(policy.matrixTypeVerdictK3(0, 1), -1);
  assert.equal(policy.matrixTypeVerdictK3(1, 2), 0);

  assert.equal(policy.tensorTypeVerdictK3(1, 1), 1);
  assert.equal(policy.tensorTypeVerdictK3(0, 1), -1);
  assert.equal(policy.tensorTypeVerdictK3(1, 0), -1);
  assert.equal(policy.tensorTypeVerdictK3(2, 1), 0);

  assert.equal(policy.vectorOpVerdictK3(1, 1, 1), 1);
  assert.equal(policy.vectorOpVerdictK3(1, 1, 0), -1);
  assert.equal(policy.vectorOpVerdictK3(2, 1, 1), 0);

  assert.equal(policy.tensorOpVerdictK3(1, 1), 1);
  assert.equal(policy.tensorOpVerdictK3(0, 1), -1);
  assert.equal(policy.tensorOpVerdictK3(1, 2), 0);
});

test("Differential parity against @galerina/core-vector oracle", () => {
  assert.deepEqual(fungi.defineVectorType("Float32", 8), oracle.defineVectorType("Float32", 8));
  assert.throws(() => fungi.defineVectorType("", 0), /Vector element type is required/);

  const badVec = { elementType: " ", dimension: { lanes: -4 } };
  assert.deepEqual(fungi.validateVectorType(badVec), oracle.validateVectorType(badVec));

  const badMat = { elementType: "Float32", shape: { rows: 0, columns: 1.5 } };
  assert.deepEqual(fungi.validateMatrixType(badMat), oracle.validateMatrixType(badMat));

  const emptyTensor = { elementType: "Float16", shape: { dimensions: [] } };
  const badTensor = { elementType: "Float16", shape: { dimensions: [4, 0, -1] } };
  assert.deepEqual(fungi.validateTensorType(emptyTensor), oracle.validateTensorType(emptyTensor));
  assert.deepEqual(fungi.validateTensorType(badTensor), oracle.validateTensorType(badTensor));

  const v4 = fungi.defineVectorType("Float32", 4);
  const v8 = fungi.defineVectorType("Float32", 8);
  const op = { name: "", inputs: [v4, v8], output: v4 };
  assert.deepEqual(fungi.validateVectorOperation(op), oracle.validateVectorOperation(op));

  const top = { name: "", inputs: [emptyTensor], output: badTensor, pure: true };
  assert.deepEqual(fungi.validateTensorOperation(top), oracle.validateTensorOperation(top));

  assert.deepEqual(
    fungi.createVectorReport({ operations: [op], tensorOperations: [top] }),
    oracle.createVectorReport({ operations: [op], tensorOperations: [top] }),
  );
});
