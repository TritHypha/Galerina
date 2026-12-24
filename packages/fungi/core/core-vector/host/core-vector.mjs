// core-vector.mjs — thin ESM host adapter for Galerina Core Vector.
//
// All Vector, Matrix, Tensor type & operation validation decisions execute inside
// the compiled zero-import vector_policy.wasm module.

import { readFileSync } from "node:fs";

function loadWasm(name) {
  const bytes = readFileSync(new URL(`../wasm/${name}.wasm`, import.meta.url));
  const mod = new WebAssembly.Module(bytes);
  if (WebAssembly.Module.imports(mod).length !== 0) {
    throw new Error(`core-vector: ${name}.wasm must have zero imports`);
  }
  return new WebAssembly.Instance(mod).exports;
}

export const wasm = Object.freeze({
  policy: loadWasm("vector_policy"),
});

const b = (cond) => (cond ? 1 : 0);

function isPositiveSafeInteger(value) {
  return Number.isSafeInteger(value) && value > 0;
}

function createVectorDiagnostic(code, severity, message, path) {
  return {
    code,
    severity,
    message,
    ...(path === undefined ? {} : { path }),
  };
}

export function defineVectorType(elementType, lanes) {
  const vector = { elementType, dimension: { lanes } };
  const diagnostics = validateVectorType(vector);
  if (diagnostics.some((diagnostic) => diagnostic.severity === "error")) {
    throw new Error(diagnostics.map((diagnostic) => diagnostic.message).join(" "));
  }
  return vector;
}

export function validateVectorType(vector, path = "vector") {
  const diagnostics = [];
  if (wasm.policy.vectorElementTypeCode(b(vector.elementType.trim().length > 0)) === 1) {
    diagnostics.push(createVectorDiagnostic(
      "Galerina_VECTOR_ELEMENT_TYPE_REQUIRED",
      "error",
      "Vector element type is required.",
      `${path}.elementType`,
    ));
  }
  if (wasm.policy.vectorLanesCode(b(isPositiveSafeInteger(vector.dimension.lanes))) === 2) {
    diagnostics.push(createVectorDiagnostic(
      "Galerina_VECTOR_LANES_INVALID",
      "error",
      "Vector lane count must be a positive safe integer.",
      `${path}.dimension.lanes`,
    ));
  }
  return diagnostics;
}

export function validateMatrixType(matrix, path = "matrix") {
  const diagnostics = [];
  if (wasm.policy.matrixRowsCode(b(isPositiveSafeInteger(matrix.shape.rows))) === 3) {
    diagnostics.push(createVectorDiagnostic(
      "Galerina_MATRIX_ROWS_INVALID",
      "error",
      "Matrix rows must be a positive safe integer.",
      `${path}.shape.rows`,
    ));
  }
  if (wasm.policy.matrixColumnsCode(b(isPositiveSafeInteger(matrix.shape.columns))) === 4) {
    diagnostics.push(createVectorDiagnostic(
      "Galerina_MATRIX_COLUMNS_INVALID",
      "error",
      "Matrix columns must be a positive safe integer.",
      `${path}.shape.columns`,
    ));
  }
  return diagnostics;
}

export function validateTensorType(tensor, path = "tensor") {
  if (wasm.policy.tensorDimensionsPresenceCode(b(tensor.shape.dimensions.length > 0)) === 5) {
    return [
      createVectorDiagnostic(
        "Galerina_TENSOR_DIMENSIONS_REQUIRED",
        "error",
        "Tensor shape requires at least one dimension.",
        `${path}.shape.dimensions`,
      ),
    ];
  }
  return tensor.shape.dimensions.flatMap((dimension, index) =>
    wasm.policy.tensorDimensionCode(b(isPositiveSafeInteger(dimension))) === 0
      ? []
      : [
          createVectorDiagnostic(
            "Galerina_TENSOR_DIMENSION_INVALID",
            "error",
            "Tensor dimensions must be positive safe integers.",
            `${path}.shape.dimensions.${index}`,
          ),
        ],
  );
}

export function validateVectorOperation(operation) {
  const diagnostics = [];
  if (wasm.policy.vectorOpNameCode(b(operation.name.trim().length > 0)) === 7) {
    diagnostics.push(createVectorDiagnostic(
      "Galerina_VECTOR_OPERATION_NAME_REQUIRED",
      "error",
      "Vector operation requires a name.",
      "operation.name",
    ));
  }
  operation.inputs.forEach((input, index) => {
    diagnostics.push(...validateVectorType(input, `operation.inputs.${index}`));
  });
  diagnostics.push(...validateVectorType(operation.output, "operation.output"));

  const allMatch = operation.inputs.every(
    (input) =>
      input.dimension.lanes === operation.output.dimension.lanes &&
      input.elementType === operation.output.elementType,
  );
  if (wasm.policy.vectorOpShapeMismatchCode(b(allMatch)) === 8) {
    diagnostics.push(createVectorDiagnostic(
      "Galerina_VECTOR_OPERATION_SHAPE_MISMATCH",
      "error",
      "Vector operation inputs must match the output element type and lane count.",
      "operation.inputs",
    ));
  }
  return diagnostics;
}

export function validateTensorOperation(operation) {
  const diagnostics = [];
  if (wasm.policy.tensorOpNameCode(b(operation.name.trim().length > 0)) === 9) {
    diagnostics.push(createVectorDiagnostic(
      "Galerina_TENSOR_OPERATION_NAME_REQUIRED",
      "error",
      "Tensor operation requires a name.",
      "operation.name",
    ));
  }
  operation.inputs.forEach((input, index) => {
    diagnostics.push(...validateTensorType(input, `operation.inputs.${index}`));
  });
  diagnostics.push(...validateTensorType(operation.output, "operation.output"));
  return diagnostics;
}

export function createVectorReport(input = {}) {
  const operations = input.operations ?? [];
  const tensorOperations = input.tensorOperations ?? [];
  const diagnostics = [
    ...operations.flatMap((operation) => validateVectorOperation(operation)),
    ...tensorOperations.flatMap((operation) => validateTensorOperation(operation)),
  ];
  return {
    operations,
    tensorOperations,
    diagnostics,
    warnings: diagnostics
      .filter((diagnostic) => diagnostic.severity === "warning")
      .map((diagnostic) => diagnostic.message),
  };
}
