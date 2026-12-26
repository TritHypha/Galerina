// fungi-schemas.mjs — Zero-trust Fungi-derived schema generator & validator for tracked .d.ts files.
// Stage 0 Decision 3: pure ESM zero-TS-import adapter, zero JS regexes, zero Set/Map,
// SHA-256 WASM manifest pinning, and try/finally linear-memory zero-scrubbing.

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  MANIFEST_SNAPSHOT,
  TOKEN_KIND,
  b,
  callPolicy,
  isValidSha256Hex,
  loadPinnedZeroImportWasm,
  sha256Hex,
  verifyPinnedWasmBytes,
} from "./_k3.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PKG_ROOT = path.resolve(HERE, "..");
const DEFAULT_REPO_ROOT = path.resolve(PKG_ROOT, "../../../..");
const SCHEMAS_DIR = path.join(PKG_ROOT, "schemas");

export const SCHEMA_VERSION = 1;
export const SCHEMA_FORMAT = "galerina.fungi-schema.v1";
export const MANIFEST_FORMAT = "galerina.fungi-schema-manifest.v1";

export {
  MANIFEST_SNAPSHOT,
  TOKEN_KIND,
  callPolicy,
  isValidSha256Hex,
  loadPinnedZeroImportWasm,
  sha256Hex,
  verifyPinnedWasmBytes,
};

// Closed allowlist of known TypeScript / Node / WebAssembly primitive & standard type names.
// Any identifier in a type position outside this list and outside the file's own declarations
// is classified as an unmapped external type (preserving K3 UNKNOWN = 0).
const KNOWN_BUILTIN_TYPES = Object.freeze([
  "Array",
  "ArrayBuffer",
  "ArrayBufferView",
  "BigInt",
  "Buffer",
  "BufferSource",
  "Date",
  "Error",
  "Function",
  "Int16Array",
  "Int32Array",
  "Int8Array",
  "Map",
  "Object",
  "Partial",
  "Promise",
  "Readonly",
  "ReadonlyArray",
  "Record",
  "RegExp",
  "Required",
  "Set",
  "SharedArrayBuffer",
  "Symbol",
  "URL",
  "Uint16Array",
  "Uint32Array",
  "Uint8Array",
  "Uint8ClampedArray",
  "WebAssembly",
  "any",
  "bigint",
  "boolean",
  "false",
  "keyof",
  "never",
  "null",
  "number",
  "object",
  "readonly",
  "string",
  "symbol",
  "true",
  "typeof",
  "undefined",
  "unknown",
  "void",
]);

function compareCodePoint(a, bStr) {
  if (a < bStr) return -1;
  if (a > bStr) return 1;
  return 0;
}

function isSortedUnique(arr) {
  for (let i = 1; i < arr.length; i++) {
    if (compareCodePoint(arr[i - 1], arr[i]) >= 0) {
      return false;
    }
  }
  return true;
}

function pushUniqueSorted(arr, value) {
  if (!arr.includes(value)) {
    arr.push(value);
  }
}

export function canonicalizeValue(value) {
  if (Array.isArray(value)) {
    return value.map((item) => canonicalizeValue(item));
  }
  if (value !== null && typeof value === "object") {
    const keys = Object.keys(value).sort(compareCodePoint);
    const out = {};
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      out[k] = canonicalizeValue(value[k]);
    }
    return out;
  }
  return value;
}

export function canonicalJson(value) {
  return JSON.stringify(canonicalizeValue(value), null, 2) + "\n";
}

function isIdentStart(code) {
  return (code >= 65 && code <= 90) || (code >= 97 && code <= 122) || code === 95 || code === 36;
}

function isIdentPart(code) {
  return isIdentStart(code) || (code >= 48 && code <= 57);
}

function isDigit(code) {
  return code >= 48 && code <= 57;
}

function isWhitespace(code) {
  return code === 32 || code === 9 || code === 10 || code === 13 || code === 12;
}

// Pure character-by-character .d.ts tokenizer (zero regexes, strips // and /* */ comments).
export function tokenizeDts(sourceText) {
  const src = String(sourceText).replaceAll("\r\n", "\n");
  const tokens = [];
  const n = src.length;
  let i = 0;

  while (i < n) {
    const c = src.charCodeAt(i);
    if (isWhitespace(c)) {
      i += 1;
      continue;
    }
    // Line comment
    if (c === 47 && i + 1 < n && src.charCodeAt(i + 1) === 47) {
      i += 2;
      while (i < n && src.charCodeAt(i) !== 10) {
        i += 1;
      }
      continue;
    }
    // Block comment
    if (c === 47 && i + 1 < n && src.charCodeAt(i + 1) === 42) {
      i += 2;
      while (i + 1 < n && !(src.charCodeAt(i) === 42 && src.charCodeAt(i + 1) === 47)) {
        i += 1;
      }
      i += 2;
      continue;
    }
    // String literal
    if (c === 34 || c === 39) {
      const quote = c;
      let j = i + 1;
      let val = "";
      while (j < n && src.charCodeAt(j) !== quote) {
        if (src.charCodeAt(j) === 92 && j + 1 < n) {
          val += src[j + 1];
          j += 2;
        } else {
          val += src[j];
          j += 1;
        }
      }
      tokens.push({ kind: "string", value: val, raw: src.slice(i, j + 1) });
      i = j + 1;
      continue;
    }
    // Identifier
    if (isIdentStart(c)) {
      let j = i + 1;
      while (j < n && isIdentPart(src.charCodeAt(j))) {
        j += 1;
      }
      tokens.push({ kind: "ident", value: src.slice(i, j) });
      i = j;
      continue;
    }
    // Number literal
    if (isDigit(c)) {
      let j = i + 1;
      while (j < n && (isDigit(src.charCodeAt(j)) || src.charCodeAt(j) === 46)) {
        j += 1;
      }
      tokens.push({ kind: "number", value: src.slice(i, j) });
      i = j;
      continue;
    }
    // Multi-char punctuators
    if (c === 61 && i + 1 < n && src.charCodeAt(i + 1) === 62) {
      tokens.push({ kind: "punct", value: "=>" });
      i += 2;
      continue;
    }
    if (c === 46 && i + 2 < n && src.charCodeAt(i + 1) === 46 && src.charCodeAt(i + 2) === 46) {
      tokens.push({ kind: "punct", value: "..." });
      i += 3;
      continue;
    }
    tokens.push({ kind: "punct", value: src[i] });
    i += 1;
  }

  return tokens;
}

function findMatchingBrace(tokens, openIdx) {
  let depth = 0;
  for (let i = openIdx; i < tokens.length; i++) {
    if (tokens[i].kind === "punct" && tokens[i].value === "{") {
      depth += 1;
    } else if (tokens[i].kind === "punct" && tokens[i].value === "}") {
      depth -= 1;
      if (depth === 0) {
        return i;
      }
    }
  }
  return tokens.length - 1;
}

function findStatementEnd(tokens, startIdx, endLimit) {
  let braceDepth = 0;
  let parenDepth = 0;
  let bracketDepth = 0;
  for (let i = startIdx; i < endLimit; i++) {
    const t = tokens[i];
    if (t.kind === "punct") {
      if (t.value === "{") braceDepth += 1;
      else if (t.value === "}") {
        if (braceDepth > 0) braceDepth -= 1;
        if (braceDepth === 0 && parenDepth === 0 && bracketDepth === 0) {
          if (i + 1 < endLimit && tokens[i + 1].kind === "punct" && tokens[i + 1].value === ";") {
            return i + 1;
          }
          return i;
        }
      } else if (t.value === "(") parenDepth += 1;
      else if (t.value === ")" && parenDepth > 0) parenDepth -= 1;
      else if (t.value === "[") bracketDepth += 1;
      else if (t.value === "]" && bracketDepth > 0) bracketDepth -= 1;
      else if (t.value === ";" && braceDepth === 0 && parenDepth === 0 && bracketDepth === 0) {
        return i;
      }
    }
  }
  return endLimit - 1;
}

function renderTokensCompact(slice) {
  const parts = [];
  for (let i = 0; i < slice.length; i++) {
    const t = slice[i];
    parts.push(t.kind === "string" ? t.raw : t.value);
  }
  return parts.join(" ");
}

function mapTokenToFungiType(tok) {
  if (tok.kind === "string") return "StrLit(" + tok.raw + ")";
  if (tok.kind !== "ident") return tok.value;
  switch (tok.value) {
    case "string": return "Str";
    case "number": return "Int";
    case "boolean": return "K3Bool";
    case "void": return "Unit";
    case "never": return "Bottom";
    case "Uint8Array":
    case "ArrayBuffer":
    case "Buffer":
    case "BufferSource":
      return "Bytes";
    case "unknown": return "K3Unknown";
    case "null":
    case "undefined":
      return "K3Optional";
    case "any": return "K3OpaqueHandle";
    default:
      return tok.value;
  }
}

function renderFungiMappedSignature(slice) {
  const parts = [];
  for (let i = 0; i < slice.length; i++) {
    parts.push(mapTokenToFungiType(slice[i]));
  }
  return parts.join(" ");
}

function collectDeclaredNames(tokens, startIdx, endIdx, outNames) {
  let i = startIdx;
  while (i < endIdx) {
    const t = tokens[i];
    if (t.kind === "ident") {
      if (t.value === "interface" || t.value === "type" || t.value === "class" || t.value === "namespace" || t.value === "const" || t.value === "function") {
        if (i + 1 < endIdx && tokens[i + 1].kind === "ident") {
          pushUniqueSorted(outNames, tokens[i + 1].value);
        }
      }
    }
    i += 1;
  }
}

function scanUnmappedExternalTypes(slice, localDeclaredNames) {
  const unmapped = [];
  for (let i = 0; i < slice.length; i++) {
    const t = slice[i];
    if (t.kind !== "ident") continue;
    const prev = i > 0 ? slice[i - 1] : null;
    const next = i + 1 < slice.length ? slice[i + 1] : null;
    // Detect type references after ':', '|', '&', '<', '=>', 'extends', 'Readonly<'
    // while skipping property names ('foo:'), parameter names ('foo:'), and member access ('.foo').
    const isPropOrParamName = next !== null && next.kind === "punct" && (next.value === ":" || next.value === "?" || next.value === "(");
    const isMemberAccess = prev !== null && prev.kind === "punct" && prev.value === ".";
    const isTypeContext = prev !== null && (
      (prev.kind === "punct" && (prev.value === ":" || prev.value === "|" || prev.value === "&" || prev.value === "<" || prev.value === "=>" || prev.value === "=")) ||
      (prev.kind === "ident" && (prev.value === "readonly" || prev.value === "extends" || prev.value === "typeof"))
    );
    if (!isTypeContext || isPropOrParamName || isMemberAccess) {
      continue;
    }
    const name = t.value;
    const firstChar = name.charCodeAt(0);
    const isUpper = firstChar >= 65 && firstChar <= 90;
    if (!isUpper && KNOWN_BUILTIN_TYPES.includes(name)) {
      continue;
    }
    if (KNOWN_BUILTIN_TYPES.includes(name) || localDeclaredNames.includes(name)) {
      continue;
    }
    if (isUpper) {
      pushUniqueSorted(unmapped, name);
    }
  }
  unmapped.sort(compareCodePoint);
  return unmapped;
}

function extractDeclarationsInRange(tokens, startIdx, endIdx, scope, localDeclaredNames, outDecls, outModules, outNamespaces) {
  let i = startIdx;
  while (i < endIdx) {
    const t = tokens[i];
    if (t.kind === "punct" && t.value === ";") {
      i += 1;
      continue;
    }
    let exported = false;
    let ambient = false;
    let cursor = i;
    while (cursor < endIdx && tokens[cursor].kind === "ident" && (tokens[cursor].value === "export" || tokens[cursor].value === "declare")) {
      if (tokens[cursor].value === "export") exported = true;
      if (tokens[cursor].value === "declare") ambient = true;
      cursor += 1;
    }
    if (cursor >= endIdx) break;
    const kw = tokens[cursor];
    // declare module "..." { ... }
    if (kw.kind === "ident" && kw.value === "module" && cursor + 1 < endIdx && tokens[cursor + 1].kind === "string") {
      const modName = tokens[cursor + 1].value;
      pushUniqueSorted(outModules, modName);
      let openIdx = cursor + 2;
      while (openIdx < endIdx && !(tokens[openIdx].kind === "punct" && tokens[openIdx].value === "{")) {
        openIdx += 1;
      }
      if (openIdx < endIdx) {
        const closeIdx = findMatchingBrace(tokens, openIdx);
        extractDeclarationsInRange(tokens, openIdx + 1, closeIdx, "module:" + modName, localDeclaredNames, outDecls, outModules, outNamespaces);
        i = closeIdx + 1;
        continue;
      }
      i = cursor + 2;
      continue;
    }
    // declare namespace Name { ... }
    if (kw.kind === "ident" && kw.value === "namespace" && cursor + 1 < endIdx && tokens[cursor + 1].kind === "ident") {
      const nsName = tokens[cursor + 1].value;
      pushUniqueSorted(outNamespaces, nsName);
      let openIdx = cursor + 2;
      while (openIdx < endIdx && !(tokens[openIdx].kind === "punct" && tokens[openIdx].value === "{")) {
        openIdx += 1;
      }
      if (openIdx < endIdx) {
        const closeIdx = findMatchingBrace(tokens, openIdx);
        extractDeclarationsInRange(tokens, openIdx + 1, closeIdx, "namespace:" + nsName, localDeclaredNames, outDecls, outModules, outNamespaces);
        i = closeIdx + 1;
        continue;
      }
      i = cursor + 2;
      continue;
    }
    // declare global { ... }
    if (kw.kind === "ident" && kw.value === "global") {
      let openIdx = cursor + 1;
      while (openIdx < endIdx && !(tokens[openIdx].kind === "punct" && tokens[openIdx].value === "{")) {
        openIdx += 1;
      }
      if (openIdx < endIdx) {
        const closeIdx = findMatchingBrace(tokens, openIdx);
        extractDeclarationsInRange(tokens, openIdx + 1, closeIdx, "ambient:global", localDeclaredNames, outDecls, outModules, outNamespaces);
        i = closeIdx + 1;
        continue;
      }
    }
    // interface / type / function / const / class
    if (
      kw.kind === "ident" &&
      (kw.value === "interface" || kw.value === "type" || kw.value === "function" || kw.value === "const" || kw.value === "class") &&
      cursor + 1 < endIdx &&
      tokens[cursor + 1].kind === "ident"
    ) {
      const declKind = kw.value;
      const declName = tokens[cursor + 1].value;
      const stmtEnd = findStatementEnd(tokens, cursor, endIdx);
      const slice = tokens.slice(cursor, stmtEnd + 1);
      const unmappedExt = scanUnmappedExternalTypes(slice, localDeclaredNames);
      outDecls.push({
        ambient,
        exported: exported || scope !== "global",
        fungiSignature: renderFungiMappedSignature(slice),
        kind: declKind,
        name: declName,
        scope,
        sourceSignature: renderTokensCompact(slice),
        unmappedExternalTypes: unmappedExt,
      });
      i = stmtEnd + 1;
      continue;
    }
    const nextEnd = findStatementEnd(tokens, i, endIdx);
    i = nextEnd + 1;
  }
}

export function deriveSchemaId(sourcePath) {
  const normalized = String(sourcePath).replaceAll("\\", "/");
  let out = "";
  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i];
    if (ch === "/" || ch === ".") {
      out += "__";
    } else {
      out += ch;
    }
  }
  return out;
}

export function deriveFungiSchemaForSource(sourcePath, sourceText, options = {}) {
  const normalizedPath = String(sourcePath).replaceAll("\\", "/");
  const normalizedText = String(sourceText).replaceAll("\r\n", "\n");
  const sourceSha256 = sha256Hex(Buffer.from(normalizedText, "utf8"));
  const tokens = tokenizeDts(normalizedText);

  let anyCount = 0;
  let nullCount = 0;
  let undefinedCount = 0;
  let nanCount = 0;
  let unknownCount = 0;
  let ambientGlobalOrSideEffectCount = 0;

  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.kind !== "ident") continue;
    if (t.value === "any") anyCount += 1;
    else if (t.value === "null") nullCount += 1;
    else if (t.value === "undefined") undefinedCount += 1;
    else if (t.value === "NaN") nanCount += 1;
    else if (t.value === "unknown") unknownCount += 1;
    else if (t.value === "declare" && i + 1 < tokens.length && tokens[i + 1].kind === "ident" && tokens[i + 1].value === "global") {
      ambientGlobalOrSideEffectCount += 1;
    } else if (t.value === "import" && i + 1 < tokens.length && tokens[i + 1].kind === "string") {
      ambientGlobalOrSideEffectCount += 1;
    }
  }

  const localDeclaredNames = [];
  collectDeclaredNames(tokens, 0, tokens.length, localDeclaredNames);
  localDeclaredNames.sort(compareCodePoint);

  const declarations = [];
  const modules = [];
  const namespaces = [];
  extractDeclarationsInRange(tokens, 0, tokens.length, "global", localDeclaredNames, declarations, modules, namespaces);

  modules.sort(compareCodePoint);
  namespaces.sort(compareCodePoint);
  declarations.sort((a, bItem) => {
    const s = compareCodePoint(a.scope, bItem.scope);
    if (s !== 0) return s;
    const k = compareCodePoint(a.kind, bItem.kind);
    if (k !== 0) return k;
    const nCmp = compareCodePoint(a.name, bItem.name);
    if (nCmp !== 0) return nCmp;
    return compareCodePoint(a.sourceSignature, bItem.sourceSignature);
  });

  const unmappedExternalTypes = [];
  for (let i = 0; i < declarations.length; i++) {
    const list = declarations[i].unmappedExternalTypes;
    for (let j = 0; j < list.length; j++) {
      pushUniqueSorted(unmappedExternalTypes, list[j]);
    }
  }
  unmappedExternalTypes.sort(compareCodePoint);

  const wasmPinValid = options.wasmPinValid !== undefined ? Boolean(options.wasmPinValid) : verifyPinnedWasmBytes("schema_policy").ok;

  const sourceUnmappedNullUndefinedCount = nullCount + undefinedCount;
  const sourceSurfaceVerdictK3 = callPolicy(
    "typeSurfaceAdmissionK3",
    anyCount,
    sourceUnmappedNullUndefinedCount,
    nanCount,
    ambientGlobalOrSideEffectCount,
    unmappedExternalTypes.length,
  );

  const derivedAnyCount = options.preserveSourceAny === true ? anyCount : 0;
  const derivedUnmappedNullUndefinedCount = options.unmappedNullUndefined === true ? sourceUnmappedNullUndefinedCount : 0;
  const derivedSurfaceVerdictK3 = callPolicy(
    "typeSurfaceAdmissionK3",
    derivedAnyCount,
    derivedUnmappedNullUndefinedCount,
    nanCount,
    ambientGlobalOrSideEffectCount,
    unmappedExternalTypes.length,
  );

  const isCanonicalSorted = isSortedUnique(modules) && isSortedUnique(namespaces);
  const exportCount = declarations.length;

  const basePayload = {
    declarations,
    derivedSurface: {
      ambientGlobalOrSideEffectCount,
      anyCount: derivedAnyCount,
      derivedSurfaceVerdictK3,
      k3OpaqueBoundaryCount: anyCount,
      k3OptionalMappedCount: nullCount + undefinedCount,
      nanCount,
      unmappedExternalTypeCount: unmappedExternalTypes.length,
      unmappedExternalTypes,
      unmappedNullUndefinedCount: derivedUnmappedNullUndefinedCount,
    },
    modules,
    namespaces,
    schemaFormat: SCHEMA_FORMAT,
    schemaId: deriveSchemaId(normalizedPath),
    schemaVersion: SCHEMA_VERSION,
    sourceAudit: {
      ambientGlobalOrSideEffectCount,
      anyCount,
      nanCount,
      nullCount,
      sourceSurfaceVerdictK3,
      undefinedCount,
      unknownCount,
      unmappedExternalTypeCount: unmappedExternalTypes.length,
    },
    sourcePath: normalizedPath,
    sourceSha256,
  };

  const schemaSha256 = sha256Hex(Buffer.from(canonicalJson(basePayload), "utf8"));
  const integrityVerdictK3 = callPolicy(
    "schemaIntegrityK3",
    SCHEMA_VERSION,
    b(isCanonicalSorted),
    exportCount,
    b(isValidSha256Hex(sourceSha256)),
    b(isValidSha256Hex(schemaSha256)),
    b(wasmPinValid),
  );
  const fileVerdictK3 = callPolicy("schemaFileVerdictK3", derivedSurfaceVerdictK3, integrityVerdictK3);

  return canonicalizeValue({
    ...basePayload,
    fileVerdictK3,
    integrity: {
      exportCount,
      integrityVerdictK3,
      isCanonicalSorted,
      schemaShaValid: isValidSha256Hex(schemaSha256),
      schemaVersion: SCHEMA_VERSION,
      sourceShaValid: isValidSha256Hex(sourceSha256),
      wasmPinValid,
    },
    schemaSha256,
  });
}

export function listTrackedDtsFiles(repoRoot = DEFAULT_REPO_ROOT) {
  const out = execFileSync("git", ["-C", repoRoot, "ls-files", "*.d.ts"], { encoding: "utf8" });
  const list = out
    .replaceAll("\r\n", "\n")
    .split("\n")
    .filter((line) => line.length > 0)
    .map((line) => line.replaceAll("\\", "/"));
  list.sort(compareCodePoint);
  return list;
}

export function buildManifestForRepo(repoRoot = DEFAULT_REPO_ROOT, options = {}) {
  const tracked = options.trackedFiles ? [...options.trackedFiles].sort(compareCodePoint) : listTrackedDtsFiles(repoRoot);
  const wasmCheck = verifyPinnedWasmBytes("schema_policy");
  const schemasByPath = {};
  const entries = [];

  let combinedSurfaceK3 = 1;
  let combinedIntegrityK3 = 1;
  let legacyAnyFileCount = 0;
  let legacyNullUndefinedFileCount = 0;

  for (let i = 0; i < tracked.length; i++) {
    const relPath = tracked[i];
    const absPath = path.join(repoRoot, relPath);
    const srcText = fs.readFileSync(absPath, "utf8");
    const schema = deriveFungiSchemaForSource(relPath, srcText, { wasmPinValid: wasmCheck.ok });
    schemasByPath[relPath] = schema;

    combinedSurfaceK3 = callPolicy("k3And", combinedSurfaceK3, schema.derivedSurface.derivedSurfaceVerdictK3);
    combinedIntegrityK3 = callPolicy("k3And", combinedIntegrityK3, schema.integrity.integrityVerdictK3);
    if (schema.sourceAudit.anyCount > 0) legacyAnyFileCount += 1;
    if (schema.sourceAudit.nullCount + schema.sourceAudit.undefinedCount > 0) legacyNullUndefinedFileCount += 1;

    entries.push({
      declarationCount: schema.declarations.length,
      derivedSurfaceVerdictK3: schema.derivedSurface.derivedSurfaceVerdictK3,
      fileVerdictK3: schema.fileVerdictK3,
      integrityVerdictK3: schema.integrity.integrityVerdictK3,
      schemaFile: "schemas/" + schema.schemaId + ".schema.json",
      schemaId: schema.schemaId,
      schemaSha256: schema.schemaSha256,
      sourceAnyCount: schema.sourceAudit.anyCount,
      sourceNullUndefinedCount: schema.sourceAudit.nullCount + schema.sourceAudit.undefinedCount,
      sourcePath: relPath,
      sourceSha256: schema.sourceSha256,
      sourceSurfaceVerdictK3: schema.sourceAudit.sourceSurfaceVerdictK3,
    });
  }

  const coverageK3 = callPolicy("inventoryCoverageK3", tracked.length, entries.length, 0, 0, 0);
  const retirementReadinessK3 = callPolicy(
    "retirementReadinessK3",
    coverageK3,
    combinedIntegrityK3,
    combinedSurfaceK3,
    b(wasmCheck.ok),
  );
  const deletionAuthorizationK3 = callPolicy("deletionAuthorizationK3", retirementReadinessK3, 0);

  const manifest = canonicalizeValue({
    coverage: {
      coverageK3,
      coveredCount: entries.length,
      driftedCount: 0,
      extraCount: 0,
      trackedCount: tracked.length,
      uncoveredCount: 0,
    },
    deletionAuthorizationK3,
    entries,
    integrityVerdictK3: combinedIntegrityK3,
    legacyDiagnostics: {
      legacyAnyFileCount,
      legacyNullUndefinedFileCount,
    },
    manifestFormat: MANIFEST_FORMAT,
    policyWasmSha256: wasmCheck.actualSha256,
    retirementReadinessK3,
    schemaVersion: SCHEMA_VERSION,
    surfaceVerdictK3: combinedSurfaceK3,
  });

  return { manifest, schemasByPath };
}

export function generateAllSchemas(repoRoot = DEFAULT_REPO_ROOT, schemasDir = SCHEMAS_DIR) {
  const { manifest, schemasByPath } = buildManifestForRepo(repoRoot);
  fs.mkdirSync(schemasDir, { recursive: true });

  const existing = fs.readdirSync(schemasDir);
  const expectedFiles = ["schema-manifest.json"];
  for (let i = 0; i < manifest.entries.length; i++) {
    expectedFiles.push(manifest.entries[i].schemaId + ".schema.json");
  }
  for (let i = 0; i < existing.length; i++) {
    const name = existing[i];
    if (name.endsWith(".schema.json") && !expectedFiles.includes(name)) {
      fs.unlinkSync(path.join(schemasDir, name));
    }
  }

  for (let i = 0; i < manifest.entries.length; i++) {
    const entry = manifest.entries[i];
    const schema = schemasByPath[entry.sourcePath];
    const outPath = path.join(schemasDir, entry.schemaId + ".schema.json");
    fs.writeFileSync(outPath, canonicalJson(schema), "utf8");
  }

  const manifestPath = path.join(schemasDir, "schema-manifest.json");
  fs.writeFileSync(manifestPath, canonicalJson(manifest), "utf8");
  return { manifest, manifestPath, schemasDir };
}

export function verifySchemaManifest(repoRoot = DEFAULT_REPO_ROOT, schemasDir = SCHEMAS_DIR) {
  const manifestPath = path.join(schemasDir, "schema-manifest.json");
  const wasmCheck = verifyPinnedWasmBytes("schema_policy");
  if (!wasmCheck.ok) {
    return {
      ok: false,
      reason: wasmCheck.reason,
      retirementReadinessK3: -1,
      coverageK3: -1,
      integrityVerdictK3: -1,
      surfaceVerdictK3: -1,
      trackedCount: 0,
      coveredCount: 0,
      uncoveredCount: 0,
      driftedCount: 0,
      extraCount: 0,
    };
  }
  if (!fs.existsSync(manifestPath)) {
    return {
      ok: false,
      reason: "missing-schema-manifest",
      retirementReadinessK3: -1,
      coverageK3: -1,
      integrityVerdictK3: -1,
      surfaceVerdictK3: -1,
      trackedCount: 0,
      coveredCount: 0,
      uncoveredCount: 0,
      driftedCount: 0,
      extraCount: 0,
    };
  }

  const onDiskManifestText = fs.readFileSync(manifestPath, "utf8").replaceAll("\r\n", "\n");
  const onDiskManifest = JSON.parse(onDiskManifestText);
  const tracked = listTrackedDtsFiles(repoRoot);
  const entryByPath = {};
  const manifestEntries = Array.isArray(onDiskManifest.entries) ? onDiskManifest.entries : [];
  for (let i = 0; i < manifestEntries.length; i++) {
    const e = manifestEntries[i];
    if (e && typeof e.sourcePath === "string") {
      entryByPath[e.sourcePath] = e;
    }
  }

  let coveredCount = 0;
  let uncoveredCount = 0;
  let driftedCount = 0;
  let extraCount = 0;
  let combinedSurfaceK3 = 1;
  let combinedIntegrityK3 = 1;

  for (let i = 0; i < manifestEntries.length; i++) {
    const e = manifestEntries[i];
    if (!e || typeof e.sourcePath !== "string" || !tracked.includes(e.sourcePath)) {
      extraCount += 1;
    }
  }

  for (let i = 0; i < tracked.length; i++) {
    const relPath = tracked[i];
    const entry = entryByPath[relPath];
    if (!entry) {
      uncoveredCount += 1;
      continue;
    }
    const schemaPath = path.join(schemasDir, entry.schemaId + ".schema.json");
    if (!fs.existsSync(schemaPath)) {
      uncoveredCount += 1;
      continue;
    }
    const liveSrc = fs.readFileSync(path.join(repoRoot, relPath), "utf8");
    const recomputed = deriveFungiSchemaForSource(relPath, liveSrc, { wasmPinValid: wasmCheck.ok });
    const onDiskText = fs.readFileSync(schemaPath, "utf8").replaceAll("\r\n", "\n");
    const expectedText = canonicalJson(recomputed);

    if (onDiskText !== expectedText || entry.schemaSha256 !== recomputed.schemaSha256 || entry.sourceSha256 !== recomputed.sourceSha256) {
      driftedCount += 1;
    } else {
      coveredCount += 1;
    }

    combinedSurfaceK3 = callPolicy("k3And", combinedSurfaceK3, recomputed.derivedSurface.derivedSurfaceVerdictK3);
    combinedIntegrityK3 = callPolicy("k3And", combinedIntegrityK3, recomputed.integrity.integrityVerdictK3);
  }

  const coverageK3 = callPolicy(
    "inventoryCoverageK3",
    tracked.length,
    coveredCount,
    uncoveredCount,
    driftedCount,
    extraCount,
  );
  const retirementReadinessK3 = callPolicy(
    "retirementReadinessK3",
    coverageK3,
    combinedIntegrityK3,
    combinedSurfaceK3,
    b(wasmCheck.ok),
  );
  const deletionAuthorizationK3 = callPolicy("deletionAuthorizationK3", retirementReadinessK3, 0);

  const ok = retirementReadinessK3 === 1 && onDiskManifest.policyWasmSha256 === wasmCheck.actualSha256;
  return {
    ok,
    reason: ok ? "verified" : "verification-failed",
    trackedCount: tracked.length,
    coveredCount,
    uncoveredCount,
    driftedCount,
    extraCount,
    coverageK3,
    integrityVerdictK3: combinedIntegrityK3,
    surfaceVerdictK3: combinedSurfaceK3,
    retirementReadinessK3,
    deletionAuthorizationK3,
    policyWasmSha256: wasmCheck.actualSha256,
  };
}

// CLI entrypoint
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const writeMode = process.argv.includes("--write");
  const verifyMode = process.argv.includes("--verify") || !writeMode;

  if (writeMode) {
    const out = generateAllSchemas(DEFAULT_REPO_ROOT, SCHEMAS_DIR);
    console.log(
      "WROTE",
      out.manifest.coverage.coveredCount + "/" + out.manifest.coverage.trackedCount,
      "Fungi-derived schemas (retirementReadinessK3=" + out.manifest.retirementReadinessK3 + ", deletionAuthorizationK3=" + out.manifest.deletionAuthorizationK3 + ")",
    );
  }
  if (verifyMode) {
    const result = verifySchemaManifest(DEFAULT_REPO_ROOT, SCHEMAS_DIR);
    console.log(JSON.stringify(result, null, 2));
    if (!result.ok) {
      process.exitCode = 1;
    }
  }
}
