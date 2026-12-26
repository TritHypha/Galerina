// wat-policy.mjs - Zero-import .fungi/WASM-backed WAT emission policy, type mapping,
// operator lowering, trap-reason decoding, stack-type classification, arena sizing,
// record-layout admission, refusals, string interning, and lowered-exit K3 verification
// host adapter (Stage 2 Slice 6).
// Pure zero-trust host adapter: no regexes, no internal Set/Map, no legacy TS imports.
import { watPolicy, withStagedUtf16, mapSnapshot, setSnapshot, b } from "./_k3.mjs";
import { validateGirSchemaVersionK3 } from "./gir.mjs";
import { numericBaseType } from "./numeric-lowering.mjs";

export function found(value) {
  return { kind: "found", value };
}

export function none(reason) {
  return { kind: "none", reason };
}

export const DEFAULT_WASM_SIMD = Object.freeze({
  available: false,
  supportedOps: Object.freeze([]),
  laneWidth: 128,
});

export const WAT_SIMD_OPS = Object.freeze({
  f32x4_add: "f32x4.add",
  f32x4_mul: "f32x4.mul",
  v128_load: "v128.load",
  v128_store: "v128.store",
});

export const DEFAULT_WAT_MEMORY = Object.freeze({
  minPages: 2,
  maxPages: 2048,
});

export const WAT_HEAP_BASE = 65536;
export const WAT_REC_FIELD_SIZE = 4;

const WAT_VALTYPE_BY_CODE = Object.freeze(["", "i32", "i64", "f32", "f64", "externref", "funcref"]);

export function galerinaTypeToWAT(typeName) {
  if (typeof typeName !== "string" || typeName.trim() === "" || typeName.length > 256) {
    throw new Error(
      `galerinaTypeToWAT: refusing to lower malformed type name ${JSON.stringify(typeName)} to i32 — ` +
      `FAIL CLOSED (BK-2; a malformed type reached codegen — ensure type-checking ran before emit).`,
    );
  }
  const code = withStagedUtf16(watPolicy, typeName, (len) => watPolicy.galerinaTypeToWatCode(0, len));
  if (code < 1 || code >= WAT_VALTYPE_BY_CODE.length) {
    throw new Error(
      `galerinaTypeToWAT: refusing to lower malformed type name ${JSON.stringify(typeName)} to i32 — ` +
      `FAIL CLOSED (BK-2; a malformed type reached codegen — ensure type-checking ran before emit).`,
    );
  }
  return WAT_VALTYPE_BY_CODE[code];
}

export const BINARY_OP_TO_WAT = mapSnapshot([
  ["+", "call $fungi_checked_add_i32"],
  ["-", "call $fungi_checked_sub_i32"],
  ["*", "call $fungi_checked_mul_i32"],
  ["/", "i32.div_s"],
  ["%", "i32.rem_s"],
  ["<", "i32.lt_s"],
  [">", "i32.gt_s"],
  ["<=", "i32.le_s"],
  [">=", "i32.ge_s"],
  ["==", "i32.eq"],
  ["!=", "i32.ne"],
]);

export const FLOAT_WAT_TYPES = setSnapshot(["Float", "Float64", "Double", "Float32", "Float16"]);
export const FLOAT_OPTION_WAT_TYPES = setSnapshot(["Float", "Float64", "Double"]);
export const INT64_WAT_TYPES = setSnapshot(["Int64"]);
export const UINT64_WAT_TYPES = setSnapshot(["UInt64"]);

function frozenNullProto(entries) {
  const out = Object.create(null);
  for (const [k, v] of entries) out[k] = v;
  return Object.freeze(out);
}

export const FLOAT_ARITH_WAT = frozenNullProto([
  ["+", "f64.add"],
  ["-", "f64.sub"],
  ["*", "f64.mul"],
  ["/", "f64.div"],
]);

export const FLOAT_CMP_WAT = frozenNullProto([
  ["==", "f64.eq"],
  ["!=", "f64.ne"],
  ["<", "f64.lt"],
  [">", "f64.gt"],
  ["<=", "f64.le"],
  [">=", "f64.ge"],
]);

export const INT64_ARITH_WAT = frozenNullProto([
  ["+", "call $fungi_checked_add_i64"],
  ["-", "call $fungi_checked_sub_i64"],
  ["*", "call $fungi_checked_mul_i64"],
  ["/", "i64.div_s"],
  ["%", "i64.rem_s"],
]);

export const INT64_CMP_WAT = frozenNullProto([
  ["==", "i64.eq"],
  ["!=", "i64.ne"],
  ["<", "i64.lt_s"],
  [">", "i64.gt_s"],
  ["<=", "i64.le_s"],
  [">=", "i64.ge_s"],
]);

export const UINT64_ARITH_WAT = frozenNullProto([
  ["+", "call $fungi_checked_add_u64"],
  ["-", "call $fungi_checked_sub_u64"],
  ["*", "call $fungi_checked_mul_u64"],
  ["/", "i64.div_u"],
  ["%", "i64.rem_u"],
]);

export const UINT64_CMP_WAT = frozenNullProto([
  ["==", "i64.eq"],
  ["!=", "i64.ne"],
  ["<", "i64.lt_u"],
  [">", "i64.gt_u"],
  ["<=", "i64.le_u"],
  [">=", "i64.ge_u"],
]);

const WAT_OPCODE_BY_ID = Object.freeze([
  "",
  "call $fungi_checked_add_i32",
  "call $fungi_checked_sub_i32",
  "call $fungi_checked_mul_i32",
  "i32.div_s",
  "i32.rem_s",
  "i32.lt_s",
  "i32.gt_s",
  "i32.le_s",
  "i32.ge_s",
  "i32.eq",
  "i32.ne",
  "f64.add",
  "f64.sub",
  "f64.mul",
  "f64.div",
  "f64.eq",
  "f64.ne",
  "f64.lt",
  "f64.gt",
  "f64.le",
  "f64.ge",
  "call $fungi_checked_add_i64",
  "call $fungi_checked_sub_i64",
  "call $fungi_checked_mul_i64",
  "i64.div_s",
  "i64.rem_s",
  "i64.eq",
  "i64.ne",
  "i64.lt_s",
  "i64.gt_s",
  "i64.le_s",
  "i64.ge_s",
  "call $fungi_checked_add_u64",
  "call $fungi_checked_sub_u64",
  "call $fungi_checked_mul_u64",
  "i64.div_u",
  "i64.rem_u",
  "i64.lt_u",
  "i64.gt_u",
  "i64.le_u",
  "i64.ge_u",
]);

export function binaryOpToWatInstruction(op, family = 0) {
  if (typeof op !== "string" || op.length === 0 || op.length > 2) return undefined;
  const id = withStagedUtf16(watPolicy, op, (len) => watPolicy.binaryOpToWatOpcodeId(0, len, family));
  return id > 0 && id < WAT_OPCODE_BY_ID.length ? WAT_OPCODE_BY_ID[id] : undefined;
}

export function classifyWatTypeFamily(typeName) {
  if (typeof typeName !== "string" || typeName.length === 0 || typeName.length > 256) return 0;
  return withStagedUtf16(watPolicy, typeName, (len) => watPolicy.classifyWatTypeFamily(0, len));
}

export function is64BitWatType(base) {
  const flags = classifyWatTypeFamily(base);
  return (flags & 12) !== 0;
}

export function isMoneyWatType(t) {
  if (typeof t !== "string") return false;
  return (classifyWatTypeFamily(t) & 16) !== 0;
}

export function isWATRecordFieldTypeSupported(typeName) {
  if (typeof typeName !== "string") return false;
  const trimmed = typeName.trim();
  const base = numericBaseType(trimmed);
  if (base === "Float16") return false;
  if (base === "Float32") return true;
  if (trimmed.length === 0 || trimmed.length > 256) {
    galerinaTypeToWAT(trimmed);
  }
  const v = withStagedUtf16(watPolicy, trimmed, (len) => watPolicy.isRecordFieldTypeSupportedK3(0, len));
  if (v === -1) {
    galerinaTypeToWAT(trimmed);
    return false;
  }
  return v === 1;
}

export function watStackType(expr) {
  if (typeof expr !== "string" || expr.length === 0) return "i32";
  const prefix = expr.length > 256 ? expr.slice(0, 256) : expr;
  const code = withStagedUtf16(watPolicy, prefix, (len) => watPolicy.watStackTypeCode(0, len));
  return WAT_VALTYPE_BY_CODE[code] || "i32";
}

export const I32_TRAP_REASON = Object.freeze({
  NONE: 0,
  I32_ADD_OVERFLOW: 1,
  I32_SUB_OVERFLOW: 2,
  I32_MUL_OVERFLOW: 3,
  I32_NEG_OVERFLOW: 4,
});

const TRAP_REASON_NAMES = Object.freeze([
  "none",
  "i32_add_overflow",
  "i32_sub_overflow",
  "i32_mul_overflow",
  "i32_neg_overflow",
]);

export function decodeI32TrapReason(code) {
  if (typeof code !== "number" || !Number.isInteger(code)) {
    return "unknown_trap_" + String(code);
  }
  const id = watPolicy.decodeI32TrapReasonCode(code);
  if (id >= 0 && id < TRAP_REASON_NAMES.length) return TRAP_REASON_NAMES[id];
  return "unknown_trap_" + String(code);
}

export const I32_TRAP_HELPERS = setSnapshot([
  "$fungi_checked_add_i32",
  "$fungi_checked_sub_i32",
  "$fungi_checked_mul_i32",
  "$fungi_checked_neg_i32",
]);

export function emitNarrowRound(width, expr) {
  if (watPolicy.isValidNarrowWidthK3(width) !== 1) {
    throw new RangeError(`emitNarrowRound: invalid narrow float width ${String(width)} (expected 16 or 32)`);
  }
  return `(call $fungi_round_f${width} ${expr})`;
}

export const STDLIB_HOST_MAP = frozenNullProto([
  ["charAt", "$host___str_char_at_option_v2"],
  ["charCount", "$host___str_count"],
  ["length", "$host___str_length"],
  ["toInt", "$host___str_to_int_option_v2"],
  ["toStr", "$host___int_to_str"],
  ["toString", "$host___int_to_str"],
  ["concat", "$host___str_concat"],
  ["startsWith", "$host___str_starts_with"],
  ["endsWith", "$host___str_ends_with"],
  ["trim", "$host___str_trim"],
  ["indexOf", "$host___str_index_of"],
  ["slice", "$host___str_slice"],
  ["isLetter", "$host___char_is_letter"],
  ["isDigit", "$host___char_is_digit"],
  ["isUpper", "$host___char_is_upper"],
  ["isLower", "$host___char_is_lower"],
  ["isWhitespace", "$host___char_is_whitespace"],
  ["append", "$host___array_append"],
  ["get", "$host___array_get_option_v2"],
  ["count", "$host___array_length"],
  ["contains", "$host___array_contains"],
  ["includes", "$host___array_contains"],
  ["first", "$host___array_first_option_v2"],
  ["last", "$host___array_last_option_v2"],
  ["unwrapOr", "$host___unwrap_or_v2"],
  ["isSome", "$host___option_is_some_v2"],
  ["isNone", "$host___option_is_none_v2"],
]);

export const STDLIB_HOST_CALL_MAP = frozenNullProto([
  ["Some", "$host___option_some_v2"],
  ["Ok", "$host___result_ok"],
  ["Err", "$host___result_err"],
  ["gbp", "$host___money_gbp"],
  ["eur", "$host___money_eur"],
  ["usd", "$host___money_usd"],
  ["chf", "$host___money_chf"],
  ["jpy", "$host___money_jpy"],
  ["cad", "$host___money_cad"],
  ["aud", "$host___money_aud"],
  ["nzd", "$host___money_nzd"],
  ["sgd", "$host___money_sgd"],
  ["hkd", "$host___money_hkd"],
  ["print", "$host___print"],
  ["println", "$host___println"],
  ["redact", "$host___redact"],
  ["range", "$host___range"],
  ["Decimal", "$host___decimal_from_str"],
]);

export function isSyntheticParamName(name) {
  if (typeof name !== "string" || name.length < 2 || name.length > 256) return false;
  return withStagedUtf16(watPolicy, name, (len) => watPolicy.isSyntheticParamName(0, len)) === 1;
}

export function deriveArenaPages(mb, defaultMax = DEFAULT_WAT_MEMORY.maxPages) {
  if (typeof mb !== "number" || !Number.isFinite(mb) || mb <= 0) return -1;
  const mbMilli = Math.ceil(mb * 1000);
  if (!Number.isSafeInteger(mbMilli) || mbMilli > 4096000) return defaultMax;
  return watPolicy.deriveArenaPages(mbMilli, defaultMax);
}

export function verifyLoweredExitK3({
  hasSingleExitBlock,
  hasReturnOrBr,
  hasParamCollision,
  hasUnadmittedWhere,
  schemaVerdictK3,
}) {
  return watPolicy.verifyLoweredExitK3(
    b(hasSingleExitBlock),
    b(hasReturnOrBr),
    b(hasParamCollision),
    b(hasUnadmittedWhere),
    typeof schemaVerdictK3 === "number" ? schemaVerdictK3 : 0,
  );
}

export function checkAlignedArenaOffsetK3(byteOffset, heapBase = WAT_HEAP_BASE) {
  if (typeof byteOffset !== "number" || !Number.isSafeInteger(byteOffset)) return -1;
  return watPolicy.checkAlignedArenaOffsetK3(byteOffset, heapBase);
}

export function wipeSecretHeapAfterHostCopy(instance) {
  const wipe = instance && instance.exports ? instance.exports["__fungi_wipe_owned"] : undefined;
  if (typeof wipe !== "function") {
    throw new TypeError("wipeSecretHeapAfterHostCopy: __fungi_wipe_owned export is missing");
  }
  wipe();
}

export function copyI32ThenWipeSecretHeap(instance, byteOffset) {
  const memory = instance && instance.exports ? instance.exports["memory"] : undefined;
  if (!(memory instanceof WebAssembly.Memory)) {
    throw new TypeError("copyI32ThenWipeSecretHeap: memory export is missing");
  }
  if (checkAlignedArenaOffsetK3(byteOffset, WAT_HEAP_BASE) !== 1) {
    throw new RangeError("copyI32ThenWipeSecretHeap: byteOffset is not an aligned arena field");
  }
  const view = new DataView(memory.buffer);
  const value = view.getInt32(byteOffset, true);
  wipeSecretHeapAfterHostCopy(instance);
  return value;
}

export const GOVERNANCE_VERDICT_DENY_SENTINEL = -1;

export function emitVerdictSlotInitWAT(localName) {
  return `(local.set $${localName} (i32.const ${GOVERNANCE_VERDICT_DENY_SENTINEL}))` +
    ` ;; S2/B deny-sentinel — an unwritten verdict slot reads DENY (fail-open unwritable)`;
}

export function wrapInSingleExit(bodyLines, postConditionLines, _resultType) {
  if (!Array.isArray(postConditionLines) || postConditionLines.length === 0) {
    return bodyLines;
  }
  return bodyLines;
}

export function extractPostConditionEnsures(invariantNode, _paramNames) {
  if (invariantNode === undefined) return [];
  return [];
}

// --- Refusals (fail-closed WAT emission diagnostics) ---

export function refuseMoneyWat(form) {
  throw new Error(
    `FUNGI-WAT-MONEY-001: Money ${form} is not in the WASM host ABI (only the per-currency constructors such as ` +
    `Money.gbp("1.00") are lowered). WAT emission refuses rather than operate on the opaque Money handle ` +
    `(fail-closed); run the flow through the governed interpreter.`,
  );
}

export function refuseDecimalWat(detail) {
  throw new Error(
    `FUNGI-WAT-DECIMAL-001: ${detail}. WAT emission refuses rather than emit an (unreachable) stub or guess a ` +
    `conversion or rounding policy (fail-closed).`,
  );
}

export function refuseUnknownMethodWat(method, detail) {
  const extra = detail === undefined || detail === "" ? "" : ` ${detail}`;
  throw new Error(
    `FUNGI-WAT-METHOD-001: method '${method}' is not lowered to WASM.${extra} WAT emission refuses rather ` +
    `than emit an (unreachable) stub or an undefined callee (fail-closed).`,
  );
}

export function refuseMixed64BitWat(op, detail) {
  throw new Error(
    `FUNGI-WAT-INT64-001: 64-bit op '${op}' is not lowered to WASM (${detail}). WAT emission refuses rather ` +
    `than emit an (unreachable) stub or a standalone trap (fail-closed).`,
  );
}

export function refuseNarrowFloatWat(detail) {
  throw new Error(
    `FUNGI-WAT-FLOAT32-001: Float32/Float16 form is not lowered to WASM (${detail}). WAT emission refuses rather ` +
    `than emit a value that could differ from the interpreter's binary32/binary16 rounding (fail-closed).`,
  );
}

export function refusePatternWat(method, kind = "literal", detail) {
  const identity = kind === "dynamic"
    ? "C20: dynamic matchesPattern refused"
    : detail !== undefined
      ? `C20: ${method} literal is not lowered to the bounded in-Wasm matcher; ${detail}`
      : `C20: ${method} WAT ABI is not admitted; compile-time PatternCapability is interpreter-only`;
  throw new Error(
    `FUNGI-WAT-PATTERN-001: method '${method}' is not lowered to WASM (${identity}). WAT emission refuses rather ` +
    `than emit an (unreachable) stub or an undefined callee (fail-closed).`,
  );
}

export function refuseGovernedOrClosureStmtWat(kind) {
  const identity = kind === "fnDecl"
    ? "D7: local fnDecl WAT ABI is not admitted; closure lowering is interpreter-only"
    : `D7: ${kind} WAT ABI is not admitted; governed statement lowering is interpreter-only`;
  throw new Error(
    `FUNGI-WAT-STMT-001: statement '${kind}' is not lowered to WASM (${identity}). WAT emission refuses rather ` +
    `than emit an (unreachable) stub or an apparently executable export (fail-closed).`,
  );
}

export function refuseEffectfulEntryWat(flowName) {
  throw new Error(
    `FUNGI-WAT-EFFECT-001: effectful flow '${flowName}' is named in gir.entryPoints and is not WASM-exportable ` +
    `(D8: EFFECTFUL_ENTRY_NOT_LOWERED). WAT emission refuses rather than export an (unreachable) stub ` +
    `(fail-closed).`,
  );
}

export function refuseHofCapture(method, fnName) {
  throw new Error(
    `FUNGI-WAT-HOF-001: ${method} named flow '${fnName}' is an undeclared identifier. ` +
    `Required form: a capture-free named ${method === "reduce" ? "binary" : "unary"} flow identifier. ` +
    `WAT emission refuses rather than lower a capturing callback (fail-closed).`,
  );
}

export function refuseHofShadowed(method, fnName) {
  throw new Error(
    `FUNGI-WAT-HOF-001: ${method} callback '${fnName}' names a local value, not a flow. ` +
    `Required form: a capture-free named ${method === "reduce" ? "binary" : "unary"} flow identifier. ` +
    `WAT emission refuses rather than resolve a shadowed name to a same-named top-level flow (fail-closed).`,
  );
}

export function refusePureFlowRequiresAstBody(flowName) {
  throw new Error(
    `FUNGI-WAT-BODY-001: pure flow '${flowName}' has no usable AST body to lower. ` +
    `Required form: a Phase-25-lowerable AST body. ` +
    `WAT emission refuses rather than emit a guessed Phase-24A identity (local.get $p0) or default (i32.const 0) body (fail-closed).`,
  );
}

export function astHasParamAdmission(node) {
  if (node == undefined) return false;
  if (node.kind === "paramAdmissionDecl") return true;
  const children = node.children;
  if (Array.isArray(children)) {
    for (let i = 0; i < children.length; i++) {
      if (astHasParamAdmission(children[i])) return true;
    }
  }
  return false;
}

export function refuseUnadmittedPublicWAT(schemaVersion, ast, caller) {
  if (validateGirSchemaVersionK3(schemaVersion) !== 1) {
    throw new Error(
      `${caller}: ${schemaVersion === undefined ? "MISSING" : "unsupported"} GIR schemaVersion ` +
      `${JSON.stringify(schemaVersion)} — expected "fungi.gir.v1" (BK-4/A4 fail-closed; an absent or ` +
      `unrecognised GIR version is refused, never best-effort lowered).`,
    );
  }
  if (astHasParamAdmission(ast)) {
    throw new Error(
      `${caller}: refusing to lower a flow carrying a parameter admission (\`where <predicate>\`) ` +
      `to WASM — the admission entry gate is NOT lowered to WAT, so a raw WASM run (--invoke / build+wasmtime) ` +
      `would BYPASS it and run a denied/unknown admission to completion (fail-closed, bridge 0155). Run the ` +
      `flow via the governed interpreter until admission lowering lands.`,
    );
  }
}

// --- Zero-Map String Interning Table (null-prototype) ---

let _stringTable = Object.create(null);
let _stringOrder = [];
let _nextStringId = 1;

export function internString(value) {
  if (value === "") return 0;
  if (value in _stringTable) return _stringTable[value];
  const id = _nextStringId++;
  _stringTable[value] = id;
  _stringOrder.push(value);
  return id;
}

export function renderStringTableComments() {
  if (_stringOrder.length === 0) return "";
  const lines = ["  ;; string_table (host-interned handles)"];
  for (let i = 0; i < _stringOrder.length; i++) {
    const str = _stringOrder[i];
    lines.push(`  ;;   handle ${_stringTable[str]} = ${JSON.stringify(str)}`);
  }
  return lines.join("\n");
}

export function resetStringTable() {
  _stringTable = Object.create(null);
  _stringOrder = [];
  _nextStringId = 1;
}

export function getInternedStrings() {
  const out = [{ handle: 0, value: "" }];
  for (let i = 0; i < _stringOrder.length; i++) {
    const str = _stringOrder[i];
    out.push({ handle: _stringTable[str], value: str });
  }
  return out;
}
