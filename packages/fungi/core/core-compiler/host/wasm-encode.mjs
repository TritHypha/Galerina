// wasm-encode.mjs - Zero-import .fungi/WASM-backed WASM binary encoding, unsigned/signed LEB128,
// header/section/valtype validation, structural & zero-import binary verification, zero-regex
// WAT callee/comment scanning, loop-fuel injection, and assembleWAT host adapter (Stage 2 Slice 6).
// Pure zero-trust host adapter: no regexes, no internal Set/Map, no legacy TS imports.
import { wasmEncode, watPolicy, withStagedUtf16, withStagedBytes } from "./_k3.mjs";

export const WASM_FLOW_DEADLINE_MS = 5_000;
export const WASM_FLOW_MAX_LOOP_BACKEDGES = 1_000_000;

export const WASM_VALTYPE_BYTE = Object.freeze(Object.assign(Object.create(null), {
  i32: 0x7f,
  i64: 0x7e,
  f32: 0x7d,
  f64: 0x7c,
  externref: 0x6f,
  funcref: 0x70,
}));

export const WASM_SECTION_ID = Object.freeze(Object.assign(Object.create(null), {
  CUSTOM: 0,
  TYPE: 1,
  IMPORT: 2,
  FUNCTION: 3,
  TABLE: 4,
  MEMORY: 5,
  GLOBAL: 6,
  EXPORT: 7,
  START: 8,
  ELEMENT: 9,
  CODE: 10,
  DATA: 11,
  DATACOUNT: 12,
}));

export function watTypeToByteStrict(t) {
  if (typeof t !== "string") return -1;
  const trimmed = t.trim();
  if (trimmed.length === 0 || trimmed.length > 128) return -1;
  return withStagedUtf16(wasmEncode, trimmed, (len) => wasmEncode.watValTypeByte(0, len));
}

export function watTypeToByte(t) {
  const byte = watTypeToByteStrict(t);
  return byte >= 0 ? byte : 0x7f;
}

export function wasmSectionIdValidK3(secId) {
  if (typeof secId !== "number" || !Number.isInteger(secId)) return -1;
  return wasmEncode.wasmSectionIdValidK3(secId);
}

export function wasmExportKindValidK3(kind) {
  if (typeof kind !== "number" || !Number.isInteger(kind)) return -1;
  return wasmEncode.wasmExportKindValidK3(kind);
}

export function encodeUleb128(value) {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > 2147483647) {
    throw new RangeError(`encodeUleb128: value out of non-negative i32 range: ${String(value)}`);
  }
  const count = wasmEncode.uleb128ByteCount(value);
  const out = [];
  for (let i = 0; i < count; i++) {
    out.push(wasmEncode.uleb128ByteAt(value, i));
  }
  return out;
}

export function encodeSleb128(value) {
  if (typeof value !== "number" || !Number.isInteger(value) || value < -2147483648 || value > 2147483647) {
    throw new RangeError(`encodeSleb128: value out of signed i32 range: ${String(value)}`);
  }
  const count = wasmEncode.sleb128ByteCount(value);
  const out = [];
  for (let i = 0; i < count; i++) {
    out.push(wasmEncode.sleb128ByteAt(value, i));
  }
  return out;
}

const _utf8Encoder = new TextEncoder();

export function encodeWasmString(s) {
  const enc = _utf8Encoder.encode(s);
  const lenBytes = encodeUleb128(enc.length);
  const out = new Array(lenBytes.length + enc.length);
  for (let i = 0; i < lenBytes.length; i++) out[i] = lenBytes[i];
  for (let i = 0; i < enc.length; i++) out[lenBytes.length + i] = enc[i];
  return out;
}

export function encodeWasmHeader() {
  const out = new Array(8);
  for (let i = 0; i < 8; i++) out[i] = wasmEncode.wasmHeaderByte(i);
  return out;
}

export function validateWasmHeaderK3(bytes) {
  if (!(bytes instanceof Uint8Array)) return 0;
  if (bytes.length < 8) return wasmEncode.wasmHeaderValidK3(0, 0, 0, 0, 0, 0, 0, 0, bytes.length);
  return wasmEncode.wasmHeaderValidK3(
    bytes[0], bytes[1], bytes[2], bytes[3],
    bytes[4], bytes[5], bytes[6], bytes[7],
    bytes.length,
  );
}

export function validateWasmBinaryStructureK3(bytes) {
  if (!(bytes instanceof Uint8Array)) return 0;
  if (bytes.length > 65536) return 0;
  return withStagedBytes(wasmEncode, bytes, (len) => wasmEncode.validateWasmBinaryStructureK3(0, len));
}

export function countWasmImports(bytes) {
  if (!(bytes instanceof Uint8Array)) return -1;
  if (bytes.length > 65536) return -1;
  return withStagedBytes(wasmEncode, bytes, (len) => wasmEncode.countWasmImports(0, len));
}

export function admitPositiveBoundK3(raw, maxBound) {
  if (typeof maxBound !== "number" || !Number.isSafeInteger(maxBound) || maxBound <= 0) return 0;
  if (typeof raw !== "number" || !Number.isFinite(raw) || !Number.isInteger(raw)) return -1;
  if (raw < -2147483648 || raw > 2147483647) return -1;
  return watPolicy.admitPositiveBoundK3(raw, maxBound);
}

// --- Zero-regex WAT Comment Stripper & A2 Undefined-Callee Detector ---

function isAsciiWsCode(cu) {
  return cu === 32 || cu === 9 || cu === 10 || cu === 13;
}

function isIdentCharCode(cu) {
  return wasmEncode.isWatIdentChar(cu) === 1;
}

function isWordCharCode(cu) {
  return (cu >= 65 && cu <= 90) || (cu >= 97 && cu <= 122) || (cu >= 48 && cu <= 57) || cu === 95;
}

export function stripWatComments(watSource) {
  if (typeof watSource !== "string") return "";
  const n = watSource.length;
  let out = "";
  let i = 0;
  let blockDepth = 0;
  let inString = false;
  while (i < n) {
    const ch = watSource.charCodeAt(i);
    if (blockDepth > 0) {
      if (ch === 40 && i + 1 < n && watSource.charCodeAt(i + 1) === 59) {
        blockDepth++;
        i += 2;
      } else if (ch === 59 && i + 1 < n && watSource.charCodeAt(i + 1) === 41) {
        blockDepth--;
        if (blockDepth === 0) out += " ";
        i += 2;
      } else {
        i++;
      }
      continue;
    }
    if (inString) {
      out += watSource[i];
      if (ch === 92 && i + 1 < n) {
        out += watSource[i + 1];
        i += 2;
      } else {
        if (ch === 34) inString = false;
        i++;
      }
      continue;
    }
    if (ch === 34) {
      inString = true;
      out += watSource[i];
      i++;
      continue;
    }
    if (ch === 40 && i + 1 < n && watSource.charCodeAt(i + 1) === 59) {
      blockDepth = 1;
      i += 2;
      continue;
    }
    if (ch === 59 && i + 1 < n && watSource.charCodeAt(i + 1) === 59) {
      while (i < n && watSource.charCodeAt(i) !== 10) i++;
      out += " ";
      continue;
    }
    out += watSource[i];
    i++;
  }
  return out;
}

function scanDollarIdentAfterKeyword(code, keyword) {
  const results = [];
  const kLen = keyword.length;
  const n = code.length;
  let pos = 0;
  while (pos < n) {
    const idx = code.indexOf(keyword, pos);
    if (idx === -1) break;
    let j = idx + kLen;
    if (j < n && isAsciiWsCode(code.charCodeAt(j))) {
      while (j < n && isAsciiWsCode(code.charCodeAt(j))) j++;
      if (j < n && code.charCodeAt(j) === 36) {
        const start = j + 1;
        let k = start;
        while (k < n && isIdentCharCode(code.charCodeAt(k))) k++;
        if (k > start) {
          results.push(code.slice(start, k));
        }
        pos = k;
        continue;
      }
    }
    pos = idx + 1;
  }
  return results;
}

export function findUndefinedCallees(watSource) {
  const code = stripWatComments(watSource);
  const defined = Object.create(null);
  const funcNames = scanDollarIdentAfterKeyword(code, "(func");
  for (let i = 0; i < funcNames.length; i++) {
    defined[funcNames[i]] = 1;
  }
  const calledRaw = scanDollarIdentAfterKeyword(code, "(call");
  const seenCalled = Object.create(null);
  const missing = [];
  for (let i = 0; i < calledRaw.length; i++) {
    const c = calledRaw[i];
    if (c in seenCalled) continue;
    seenCalled[c] = 1;
    if (!(c in defined)) missing.push(c);
  }
  return missing;
}

// --- Zero-regex Loop Fuel Injector ---

function hasKeywordFollowedByBoundary(src, keyword) {
  const kLen = keyword.length;
  const n = src.length;
  let pos = 0;
  while (pos < n) {
    const idx = src.indexOf(keyword, pos);
    if (idx === -1) return false;
    const after = idx + kLen;
    if (after >= n || !isWordCharCode(src.charCodeAt(after))) return true;
    pos = idx + 1;
  }
  return false;
}

export function injectLoopFuel(watSource, fuel) {
  if (typeof fuel !== "number" || !Number.isSafeInteger(fuel) || fuel < 1) {
    throw new Error("maxLoopBackedges must be a positive safe integer");
  }
  if (watSource.includes("$__fungi_fuel") || !hasKeywordFollowedByBoundary(watSource, "(loop")) {
    return watSource;
  }
  const tick =
    "(global.set $__fungi_fuel (i32.sub (global.get $__fungi_fuel) (i32.const 1)))" +
    "(if (i32.le_s (global.get $__fungi_fuel) (i32.const 0)) (then (unreachable)))";

  let withGlobal = watSource;
  const modIdx = watSource.indexOf("(module");
  if (modIdx !== -1) {
    const afterMod = modIdx + 7;
    if (afterMod >= watSource.length || !isWordCharCode(watSource.charCodeAt(afterMod))) {
      withGlobal =
        watSource.slice(0, afterMod) +
        ` (global $__fungi_fuel (mut i32) (i32.const ${fuel}))` +
        watSource.slice(afterMod);
    }
  }

  let out = "";
  let pos = 0;
  const n = withGlobal.length;
  while (pos < n) {
    const idx = withGlobal.indexOf("(loop", pos);
    if (idx === -1) {
      out += withGlobal.slice(pos);
      break;
    }
    const after = idx + 5;
    if (after < n && isWordCharCode(withGlobal.charCodeAt(after))) {
      out += withGlobal.slice(pos, after);
      pos = after;
      continue;
    }
    out += withGlobal.slice(pos, after);
    let j = after;
    let wsStart = j;
    while (j < n && isAsciiWsCode(withGlobal.charCodeAt(j))) j++;
    let label = "";
    if (j > wsStart && j < n && withGlobal.charCodeAt(j) === 36) {
      let k = j + 1;
      while (k < n && isIdentCharCode(withGlobal.charCodeAt(k))) k++;
      if (k > j + 1) {
        label = withGlobal.slice(wsStart, k);
        pos = k;
      } else {
        pos = after;
      }
    } else {
      pos = after;
    }
    out += `${label} ${tick}`;
  }
  return out;
}

// --- Zero-regex Minimal WASM Binary Encoder (Phase 25 Fallback) ---

function parseMinimalFuncSignatures(wat) {
  const signatures = [];
  const lines = wat.split("\n");
  let current = undefined;

  function finalise(f) {
    let usesLocalGet = false;
    for (let i = 0; i < f.bodyLines.length; i++) {
      const l = f.bodyLines[i];
      if (!l.startsWith(";;") && l.includes("local.get")) {
        usesLocalGet = true;
        break;
      }
    }
    return {
      name: f.name,
      paramTypes: f.paramTypes,
      resultTypes: f.resultTypes,
      usesLocalGet,
    };
  }

  for (let li = 0; li < lines.length; li++) {
    const trimmed = lines[li].trim();
    if (trimmed.startsWith("(func $") && !trimmed.includes("(export")) {
      if (current !== undefined) signatures.push(finalise(current));
      let k = 7;
      while (k < trimmed.length && isWordCharCode(trimmed.charCodeAt(k))) k++;
      const name = k > 7 ? trimmed.slice(7, k) : "unknown";
      const rest = trimmed.slice(k);

      const paramTypes = [];
      let pPos = 0;
      while (pPos < rest.length) {
        const pIdx = rest.indexOf("(param", pPos);
        if (pIdx === -1) break;
        const closeIdx = rest.indexOf(")", pIdx);
        if (closeIdx === -1) break;
        const inner = rest.slice(pIdx + 6, closeIdx).trim();
        const parts = inner.split(" ").filter((s) => s.length > 0);
        if (parts.length >= 2 && parts[0].startsWith("$")) {
          paramTypes.push(watTypeToByte(parts[1]));
        }
        pPos = closeIdx + 1;
      }

      const resultTypes = [];
      const rIdx = rest.indexOf("(result");
      if (rIdx !== -1) {
        const closeIdx = rest.indexOf(")", rIdx);
        if (closeIdx !== -1) {
          const rType = rest.slice(rIdx + 7, closeIdx).trim();
          if (rType.length > 0) resultTypes.push(watTypeToByte(rType));
        }
      }
      if (resultTypes.length === 0) resultTypes.push(0x7f);

      current = { name, paramTypes, resultTypes, bodyLines: [] };
      continue;
    }

    if (current !== undefined) {
      if (trimmed === ")") {
        signatures.push(finalise(current));
        current = undefined;
      } else {
        current.bodyLines.push(trimmed);
      }
    }
  }

  if (current !== undefined) signatures.push(finalise(current));
  return signatures;
}

function pushSection(bytes, secId, payload) {
  if (wasmSectionIdValidK3(secId) !== 1) {
    throw new RangeError(`Invalid WASM section ID: ${secId}`);
  }
  bytes.push(secId);
  const lenBytes = encodeUleb128(payload.length);
  for (let i = 0; i < lenBytes.length; i++) bytes.push(lenBytes[i]);
  for (let i = 0; i < payload.length; i++) bytes.push(payload[i]);
}

export function encodeMinimalWASM(wat) {
  const bytes = encodeWasmHeader();
  const funcs = parseMinimalFuncSignatures(wat);
  if (funcs.length === 0) return new Uint8Array(bytes);

  const typeEntries = [];
  const funcTypeIndices = [];
  const typeIdxByKey = Object.create(null);

  for (let i = 0; i < funcs.length; i++) {
    const f = funcs[i];
    const key = `${f.paramTypes.join(",")}| ${f.resultTypes.join(",")}`;
    let typeIdx = typeIdxByKey[key];
    if (typeIdx === undefined) {
      typeIdx = typeEntries.length;
      typeEntries.push({ paramTypes: f.paramTypes, resultTypes: f.resultTypes });
      typeIdxByKey[key] = typeIdx;
    }
    funcTypeIndices.push(typeIdx);
  }

  // Type section (id 1)
  const typeSection = [...encodeUleb128(typeEntries.length)];
  for (let i = 0; i < typeEntries.length; i++) {
    const t = typeEntries[i];
    typeSection.push(0x60);
    typeSection.push(...encodeUleb128(t.paramTypes.length), ...t.paramTypes);
    typeSection.push(...encodeUleb128(t.resultTypes.length), ...t.resultTypes);
  }
  pushSection(bytes, WASM_SECTION_ID.TYPE, typeSection);

  // Function section (id 3)
  const funcSection = [...encodeUleb128(funcs.length)];
  for (let i = 0; i < funcTypeIndices.length; i++) {
    funcSection.push(...encodeUleb128(funcTypeIndices[i]));
  }
  pushSection(bytes, WASM_SECTION_ID.FUNCTION, funcSection);

  // Memory section (id 5): 1 memory, min=2, max=2048
  const memSection = [0x01, 0x01, 0x02, ...encodeUleb128(2048)];
  pushSection(bytes, WASM_SECTION_ID.MEMORY, memSection);

  // Export section (id 7): memory + each function
  const exportBytes = [...encodeUleb128(1 + funcs.length)];
  exportBytes.push(...encodeWasmString("memory"), 0x02, 0x00);
  for (let i = 0; i < funcs.length; i++) {
    exportBytes.push(...encodeWasmString(funcs[i].name), 0x00, ...encodeUleb128(i));
  }
  pushSection(bytes, WASM_SECTION_ID.EXPORT, exportBytes);

  // Code section (id 10)
  const codeEntries = [...encodeUleb128(funcs.length)];
  for (let i = 0; i < funcs.length; i++) {
    const instructions = funcs[i].usesLocalGet ? [0x20, 0x00] : [0x41, 0x00];
    const bodyContent = [0x00, ...instructions, 0x0b];
    codeEntries.push(...encodeUleb128(bodyContent.length), ...bodyContent);
  }
  pushSection(bytes, WASM_SECTION_ID.CODE, codeEntries);

  return new Uint8Array(bytes);
}

// --- Phase 27 wabt integration (fresh toolkit instance per build) ---

let _wabtFactory = null;

async function loadWabt() {
  try {
    if (_wabtFactory === null) {
      _wabtFactory = (await import("wabt")).default;
    }
    return await _wabtFactory();
  } catch {
    return null;
  }
}

function assembleWithWabt(watSource, wabtMod) {
  const parsed = wabtMod.parseWat("galerina.wat", watSource, {});
  try {
    parsed.validate();
    const { buffer } = parsed.toBinary({});
    const wasm = new Uint8Array(buffer);
    const valid = validateWasmHeaderK3(wasm) === 1;
    return { wasm, sourceWAT: watSource, valid, diagnostics: [] };
  } finally {
    parsed.destroy();
  }
}

function hasHostImportDecl(watSource) {
  let pos = 0;
  while (pos < watSource.length) {
    const idx = watSource.indexOf("(import", pos);
    if (idx === -1) return false;
    const after = idx + 7;
    if (after < watSource.length && isAsciiWsCode(watSource.charCodeAt(after))) return true;
    pos = idx + 1;
  }
  return false;
}

export async function assembleWAT(watSource, _config) {
  const undefinedCallees = findUndefinedCallees(watSource);
  if (undefinedCallees.length > 0) {
    return {
      wasm: new Uint8Array(0),
      sourceWAT: watSource,
      valid: false,
      diagnostics: [{
        message: `WAT module calls function(s) that are neither defined nor imported: ` +
          `${undefinedCallees.map((c) => `$${c}`).join(", ")} — ` +
          `this is an A2 emitter defect (the callee was not lowered to a host import or a local function). ` +
          `Fix: define/import the callee, or emit (unreachable) at the call site.`,
      }],
    };
  }

  let wabtModule = null;
  try { wabtModule = await loadWabt(); } catch { wabtModule = null; }
  let wabtError = null;
  if (wabtModule !== null) {
    try {
      return assembleWithWabt(watSource, wabtModule);
    } catch (e) {
      wabtError = e;
    }
  }

  if (wabtError !== null) {
    return {
      wasm: new Uint8Array(0),
      sourceWAT: watSource,
      valid: false,
      diagnostics: [{ message: `wabt rejected this WAT: ${String(wabtError?.message ?? wabtError).slice(0, 300)}` }],
    };
  }

  if (hasHostImportDecl(watSource)) {
    return {
      wasm: new Uint8Array(0),
      sourceWAT: watSource,
      valid: false,
      diagnostics: [{ message: "wabt not available and this module declares host imports — the minimal encoder cannot encode imports, so it refuses rather than emit a stub (fail-closed; install the wabt npm package)" }],
    };
  }

  try {
    const binary = encodeMinimalWASM(watSource);
    const valid = binary.length > 8 && validateWasmHeaderK3(binary) === 1;
    return {
      wasm: binary,
      sourceWAT: watSource,
      valid,
      diagnostics: valid
        ? [{ message: "wabt not available — using minimal encoder (limited WAT support; install wabt npm package for full WAT)" }]
        : [{ message: "Minimal encoder: complex WAT patterns not yet supported; install wabt npm package" }],
    };
  } catch (err) {
    return {
      wasm: new Uint8Array(0),
      sourceWAT: watSource,
      valid: false,
      diagnostics: [{ message: String(err) }],
    };
  }
}
