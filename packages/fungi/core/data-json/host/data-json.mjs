// data-json.mjs - Thin ESM host adapter for Galerina data-json (@galerina/data-json).
//
// Pure contract, token, and bound policies live in zero-import .fungi WASM modules
// under ../wasm/. Zero imports from packages-ts/.

import {
  wasm,
  b,
  isSafeI64,
  toI64,
  callByteValidator,
  isNonBlankWasmK3,
} from "./_k3.mjs";

export const wasmModules = Object.freeze({
  tokenValidators: wasm.tokenValidators,
  contractPolicy: wasm.contractPolicy,
  jsonValuePolicy: wasm.jsonValuePolicy,
});

function jsonDiagnostic(code, severity, message, path) {
  return {
    code,
    severity,
    message,
    ...(path === undefined ? {} : { path }),
  };
}

function isPositiveSafeInteger(value) {
  return wasm.contractPolicy.isPositiveI64K3(b(isSafeI64(value)), toI64(value)) === 1;
}

function isNonNegativeSafeInteger(value) {
  return wasm.contractPolicy.isNonNegativeI64K3(b(isSafeI64(value)), toI64(value)) === 1;
}

function isBlankString(value) {
  if (typeof value !== "string") {
    // Match native TypeError on non-string inputs for strict differential parity.
    value.trim();
  }
  return isNonBlankWasmK3(value) !== 1;
}

function isKnownDecodeMode(mode) {
  if (typeof mode !== "string") return false;
  return callByteValidator(wasm.tokenValidators, "isKnownDecodeModeK3", mode) === 1;
}

function isKnownSchemaKind(kind) {
  if (typeof kind !== "string") return false;
  return callByteValidator(wasm.tokenValidators, "isKnownSchemaKindK3", kind) === 1;
}

function isValidJsonPointer(pointer) {
  if (typeof pointer !== "string") {
    pointer.startsWith("/");
  }
  const head = pointer.length > 64 ? pointer.slice(0, 1) : pointer;
  return callByteValidator(wasm.tokenValidators, "isValidJsonPointerK3", head) === 1;
}

// Every bound a decode must satisfy. Unbounded parse = unsafe, so absent or
// non-positive limits are errors (never defaulted upward).
export function validateJsonMemoryPolicy(policy, path = "memory") {
  const diagnostics = [];
  const depthValid = b(isPositiveSafeInteger(policy.maxDepth));
  const docBytesValid = b(isPositiveSafeInteger(policy.maxDocumentBytes));
  const strBytesPresent = b(policy.maxStringBytes !== undefined);
  const strBytesValid = strBytesPresent === 1 ? b(isPositiveSafeInteger(policy.maxStringBytes)) : 1;
  const mask = wasm.contractPolicy.memoryPolicyErrorMask(
    depthValid,
    docBytesValid,
    strBytesPresent,
    strBytesValid,
  );
  if (mask < 0 || (mask & 1) !== 0) {
    diagnostics.push(
      jsonDiagnostic(
        "Galerina_DATA_JSON_DEPTH_LIMIT_REQUIRED",
        "error",
        "JSON memory policy requires a positive integer maxDepth; unbounded nesting is unsafe.",
        `${path}.maxDepth`,
      ),
    );
  }
  if (mask < 0 || (mask & 2) !== 0) {
    diagnostics.push(
      jsonDiagnostic(
        "Galerina_DATA_JSON_DOCUMENT_LIMIT_REQUIRED",
        "error",
        "JSON memory policy requires a positive integer maxDocumentBytes; unbounded documents are unsafe.",
        `${path}.maxDocumentBytes`,
      ),
    );
  }
  if (mask < 0 || (mask & 4) !== 0) {
    diagnostics.push(
      jsonDiagnostic(
        "Galerina_DATA_JSON_STRING_LIMIT_INVALID",
        "error",
        "JSON memory policy maxStringBytes, when set, must be a positive integer.",
        `${path}.maxStringBytes`,
      ),
    );
  }
  return diagnostics;
}

export function validateJsonDecodePlan(plan) {
  const diagnostics = [];
  if (isBlankString(plan.name)) {
    diagnostics.push(
      jsonDiagnostic(
        "Galerina_DATA_JSON_PLAN_NAME_REQUIRED",
        "error",
        "JSON decode plan requires a name.",
        "name",
      ),
    );
  }
  if (!isKnownDecodeMode(plan.mode)) {
    diagnostics.push(
      jsonDiagnostic(
        "Galerina_DATA_JSON_DECODE_MODE_UNKNOWN",
        "error",
        `JSON decode mode "${String(plan.mode)}" is not a known mode.`,
        "mode",
      ),
    );
  }
  diagnostics.push(...validateJsonMemoryPolicy(plan.memory));
  return diagnostics;
}

export function validateJsonSchemaContract(schema) {
  const diagnostics = [];
  if (isBlankString(schema.name)) {
    diagnostics.push(
      jsonDiagnostic(
        "Galerina_DATA_JSON_SCHEMA_NAME_REQUIRED",
        "error",
        "JSON schema contract requires a name.",
        "name",
      ),
    );
  }
  if (!isKnownSchemaKind(schema.root)) {
    diagnostics.push(
      jsonDiagnostic(
        "Galerina_DATA_JSON_SCHEMA_KIND_UNKNOWN",
        "error",
        `JSON schema root kind "${String(schema.root)}" is not a known kind.`,
        "root",
      ),
    );
  }
  const seenFieldNames = new Set();
  schema.fields.forEach((field, index) => {
    const nameBlank = isBlankString(field.name);
    const mask = wasm.contractPolicy.schemaFieldErrorMask(
      b(!nameBlank),
      b(!nameBlank && seenFieldNames.has(field.name)),
      b(!nameBlank && isKnownSchemaKind(field.kind)),
    );
    if (mask < 0 || (mask & 1) !== 0) {
      diagnostics.push(
        jsonDiagnostic(
          "Galerina_DATA_JSON_SCHEMA_FIELD_NAME_REQUIRED",
          "error",
          "JSON schema field requires a name.",
          `fields.${index}.name`,
        ),
      );
      return;
    }
    if ((mask & 2) !== 0) {
      diagnostics.push(
        jsonDiagnostic(
          "Galerina_DATA_JSON_SCHEMA_FIELD_DUPLICATE",
          "error",
          `JSON schema field "${field.name}" is declared more than once.`,
          `fields.${index}.name`,
        ),
      );
    }
    seenFieldNames.add(field.name);
    if ((mask & 4) !== 0) {
      diagnostics.push(
        jsonDiagnostic(
          "Galerina_DATA_JSON_SCHEMA_KIND_UNKNOWN",
          "error",
          `JSON schema field kind "${String(field.kind)}" is not a known kind.`,
          `fields.${index}.kind`,
        ),
      );
    }
  });
  return diagnostics;
}

export function validateJsonExtractionPlan(plan) {
  const diagnostics = [];
  if (isBlankString(plan.source)) {
    diagnostics.push(
      jsonDiagnostic(
        "Galerina_DATA_JSON_EXTRACTION_SOURCE_REQUIRED",
        "error",
        "JSON extraction plan requires a source.",
        "source",
      ),
    );
  }
  if (!isPositiveSafeInteger(plan.pointers.length)) {
    diagnostics.push(
      jsonDiagnostic(
        "Galerina_DATA_JSON_EXTRACTION_POINTERS_REQUIRED",
        "error",
        "JSON extraction plan requires at least one JSON Pointer; partial extraction cannot be empty.",
        "pointers",
      ),
    );
  }
  plan.pointers.forEach((pointer, index) => {
    if (!isValidJsonPointer(pointer)) {
      diagnostics.push(
        jsonDiagnostic(
          "Galerina_DATA_JSON_POINTER_INVALID",
          "error",
          `JSON Pointer "${pointer}" must start with "/" and must not select the whole document.`,
          `pointers.${index}`,
        ),
      );
    }
  });
  return diagnostics;
}

export function validateJsonRedactionPolicy(policy, path = "redaction") {
  const diagnostics = [];
  if (isBlankString(policy.name)) {
    diagnostics.push(
      jsonDiagnostic(
        "Galerina_DATA_JSON_REDACTION_NAME_REQUIRED",
        "error",
        "JSON redaction policy requires a name.",
        `${path}.name`,
      ),
    );
  }
  const warnVerdict = wasm.contractPolicy.redactionEmptyFieldsWarningK3(
    b(Boolean(policy.containsPersonalData)),
    toI64(policy.redactFields.length),
  );
  if (warnVerdict === 1) {
    diagnostics.push(
      jsonDiagnostic(
        "Galerina_DATA_JSON_REDACTION_FIELDS_EMPTY",
        "warning",
        "JSON redaction policy claims personal data but lists no fields to redact.",
        `${path}.redactFields`,
      ),
    );
  }
  policy.redactFields.forEach((field, index) => {
    if (isBlankString(field)) {
      diagnostics.push(
        jsonDiagnostic(
          "Galerina_DATA_JSON_REDACTION_FIELD_NAME_REQUIRED",
          "error",
          "JSON redaction field names must be non-empty.",
          `${path}.redactFields.${index}`,
        ),
      );
    }
  });
  return diagnostics;
}

export function createJsonArchiveReport(input) {
  const diagnostics = [];
  if (isBlankString(input.archive)) {
    diagnostics.push(
      jsonDiagnostic(
        "Galerina_DATA_JSON_ARCHIVE_NAME_REQUIRED",
        "error",
        "JSON archive report requires an archive name.",
        "archive",
      ),
    );
  }
  diagnostics.push(...validateJsonDecodePlan(input.plan));
  const redactionVerdict = wasm.contractPolicy.archiveRedactionDeclaredK3(
    b(input.redaction !== undefined),
  );
  if (redactionVerdict !== 1) {
    diagnostics.push(
      jsonDiagnostic(
        "Galerina_DATA_JSON_ARCHIVE_REDACTION_UNDECLARED",
        "warning",
        "JSON archive declares no redaction policy; confirm the data is safe to archive unredacted.",
        "redaction",
      ),
    );
  } else {
    diagnostics.push(...validateJsonRedactionPolicy(input.redaction));
  }
  if (!isNonNegativeSafeInteger(input.documentCount)) {
    diagnostics.push(
      jsonDiagnostic(
        "Galerina_DATA_JSON_COUNT_INVALID",
        "error",
        "JSON archive documentCount must be a non-negative integer.",
        "documentCount",
      ),
    );
  }
  if (!isNonNegativeSafeInteger(input.redactedFieldCount)) {
    diagnostics.push(
      jsonDiagnostic(
        "Galerina_DATA_JSON_COUNT_INVALID",
        "error",
        "JSON archive redactedFieldCount must be a non-negative integer.",
        "redactedFieldCount",
      ),
    );
  }
  return {
    archive: input.archive,
    mode: input.plan.mode,
    documentCount: input.documentCount,
    redactedFieldCount: input.redactedFieldCount,
    redactionDeclared: redactionVerdict === 1,
    diagnostics,
    warnings: diagnostics
      .filter((diagnostic) => diagnostic.severity === "warning")
      .map((diagnostic) => diagnostic.message),
  };
}

export {
  JSON_VALUE_SCHEMA,
  FUNGI_JSON_INVALID_TOKEN,
  FUNGI_JSON_BOUND,
  FUNGI_JSON_DUPLICATE_KEY,
  FUNGI_JSON_NUMBER_NOT_INT,
  FUNGI_JSON_ENCODE_REFUSED,
  FUNGI_JSON_MEMORY_POLICY,
  FUNGI_JSON_TRAILING,
  Json,
  encodeJsonValue,
  joinJsonTaint,
  parseJsonValue,
} from "./json-value.mjs";
