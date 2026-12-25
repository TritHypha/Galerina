// syntax-safety.mjs - Zero-import .fungi/WASM-backed Core Syntax-Safety host adapter (Stage 2 Slice 3).
// All policy K3 gates, Tri-match exhaustiveness, implicit Tri/Bool/Decision conversion checks,
// risky Tri->Bool policy checks, flow-scope classification, content-block type validation,
// secret/placeholder/dynamic-code classification, and brace-delta scanning execute in
// compiler_syntax_safety.wasm with linear-memory zero-scrubbing in finally.
// Pure zero-trust host adapter: no regexes, no internal Set/Map, no legacy TS imports.
import { syntaxSafety, withStagedUtf16 } from "./_k3.mjs";

export const FUNGI_SYNTAX_001 = Object.freeze({
  code: "FUNGI-SYNTAX-001",
  name: "VAR_NOT_SUPPORTED",
  severity: "error",
  message: "Galerina does not support var. Use let for immutable bindings or mut for mutable bindings.",
});

export const FUNGI_SYNTAX_002 = Object.freeze({
  code: "FUNGI-SYNTAX-002",
  name: "CONST_NOT_SUPPORTED",
  severity: "error",
  message: "Galerina does not support const. Use let for immutable bindings or readonly for read-only values.",
});

export const FUNGI_BINDING_001 = Object.freeze({
  code: "FUNGI-BINDING-001",
  name: "IMMUTABLE_LET_REASSIGNMENT",
  severity: "error",
  message: "Cannot reassign immutable let binding. Use mut only if reassignment is required.",
});

export const FUNGI_BINDING_002 = Object.freeze({
  code: "FUNGI-BINDING-002",
  name: "READONLY_REASSIGNMENT",
  severity: "error",
  message: "Cannot reassign readonly binding.",
});

export const FUNGI_BINDING_003 = Object.freeze({
  code: "FUNGI-BINDING-003",
  name: "READONLY_PROPERTY_MUTATION",
  severity: "error",
  message: "Cannot mutate a value through a readonly binding.",
});

export const FUNGI_BINDING_004 = Object.freeze({
  code: "FUNGI-BINDING-004",
  name: "MUT_IN_PURE_CONTEXT",
  severity: "error",
  message: "mut binding used where mutation is forbidden. Use let or a functional accumulator (fold, count, filter).",
});

export const FUNGI_RAWPTR_001 = Object.freeze({
  code: "FUNGI-RAWPTR-001",
  name: "RAW_POINTER_OUTSIDE_UNSAFE",
  severity: "error",
  message: "Raw pointer access is not allowed in normal Galerina code. Move this into an approved unsafe block with declared reason and fallback.",
});

export const FUNGI_BLOCK_001 = Object.freeze({
  code: "FUNGI-BLOCK-001",
  name: "UNKNOWN_CONTENT_BLOCK_TYPE",
  severity: "error",
  message: "Unknown typed content block type. Valid types are: html, dom, script, css.",
});

export const FUNGI_BLOCK_002 = Object.freeze({
  code: "FUNGI-BLOCK-002",
  name: "UNCLOSED_CONTENT_BLOCK",
  severity: "error",
  message: "Typed content block is never closed. The closing marker must appear alone at the start of a line.",
});

export const FUNGI_BLOCK_003 = Object.freeze({
  code: "FUNGI-BLOCK-003",
  name: "MISMATCHED_CONTENT_BLOCK_MARKER",
  severity: "error",
  message: "Typed content block closing marker does not match the opening marker.",
});

export const FUNGI_BLOCK_004 = Object.freeze({
  code: "FUNGI-BLOCK-004",
  name: "SECRET_IN_CONTENT_BLOCK",
  severity: "error",
  message: "ProtectedSecret cannot be emitted into a typed content block.",
});

export const FUNGI_BLOCK_005 = Object.freeze({
  code: "FUNGI-BLOCK-005",
  name: "INVALID_CONTENT_INTERPOLATION",
  severity: "error",
  message: "Typed content interpolation must be a closed {{ identifier }} bound in the type environment.",
});

export const FUNGI_BLOCK_006 = Object.freeze({
  code: "FUNGI-BLOCK-006",
  name: "UNSAFE_CONTENT_CONSTRUCT",
  severity: "error",
  message: "Typed content block contains a refused injection construct. HTML/JS/CSS grammar beyond this closed list remains unspecified.",
});

export const FUNGI_MEMORY_008 = Object.freeze({
  code: "FUNGI-MEMORY-008",
  name: "UNSAFE_MEMORY_REQUIRES_FALLBACK",
  severity: "error",
  message: "Unsafe memory operation must declare a safe fallback. Every unsafe block requires a fallback flow.",
});

export const FUNGI_SAFETY_001 = Object.freeze({
  code: "FUNGI-SAFETY-001",
  name: "TRI_BRANCH_CONDITION",
  severity: "error",
  message: "Tri values must not be used directly as branch conditions. Use exhaustive match or an explicit conversion policy.",
});

export const FUNGI_SAFETY_002 = Object.freeze({
  code: "FUNGI-SAFETY-002",
  name: "UNSAFE_LOGIC_ASSIGNMENT",
  severity: "error",
  message: "Implicit conversion between Tri, Bool, and Decision is not allowed. Use an explicit policy-bearing conversion flow.",
});

export const FUNGI_SAFETY_003 = Object.freeze({
  code: "FUNGI-SAFETY-003",
  name: "TRI_UNKNOWN_AS_TRUE",
  severity: "error",
  message: "Converting Tri unknown to true requires explicit policy justification. In secure flows, this is always an error.",
});

export const FUNGI_SAFETY_004 = Object.freeze({
  code: "FUNGI-SAFETY-004",
  name: "SECRET_LITERAL",
  severity: "error",
  message: "Source must not contain raw secret literals. Use SecureString or an environment reference.",
});

export const FUNGI_SAFETY_005 = Object.freeze({
  code: "FUNGI-SAFETY-005",
  name: "UNSAFE_DYNAMIC_CODE",
  severity: "error",
  message: "Unsafe dynamic code execution must not appear in Galerina source. Declare intent and use a governed flow.",
});

export const FUNGI_SAFETY_006 = Object.freeze({
  code: "FUNGI-SAFETY-006",
  name: "TRI_MATCH_NOT_EXHAUSTIVE",
  severity: "error",
  message: "Tri match must handle all three cases: Positive, Neutral, and Negative.",
});

const CORE_TYPE_NAMES = Object.freeze(["", "Bool", "Tri", "Decision"]);
const CONTENT_BLOCK_NAMES = Object.freeze(["", "html", "dom", "script", "css"]);
const FLOW_SCOPE_NAMES = Object.freeze([
  "",
  "flow",
  "secure flow",
  "pure flow",
  "guarded flow",
  "privileged flow",
  "unsafe flow",
  "experimental flow",
  "unsafe block",
]);

function isWsCode(c) {
  return c === 32 || c === 9 || c === 13 || c === 11 || c === 12;
}

function isAlphaCode(c) {
  return (c >= 65 && c <= 90) || (c >= 97 && c <= 122);
}

function isIdentStart(c) {
  return isAlphaCode(c) || c === 95;
}

function isIdentCont(c) {
  return isIdentStart(c) || (c >= 48 && c <= 57);
}

function isUpperMarkerStart(c) {
  return (c >= 65 && c <= 90) || c === 95;
}

function isUpperMarkerCont(c) {
  return isUpperMarkerStart(c) || (c >= 48 && c <= 57);
}

function isWordBoundary(str, idx) {
  if (idx < 0 || idx >= str.length) return true;
  return !isIdentCont(str.charCodeAt(idx));
}

function skipWs(str, pos) {
  let i = pos;
  while (i < str.length && isWsCode(str.charCodeAt(i))) i++;
  return i;
}

function readIdent(str, pos) {
  if (pos >= str.length || !isIdentStart(str.charCodeAt(pos))) return null;
  let end = pos + 1;
  while (end < str.length && isIdentCont(str.charCodeAt(end))) end++;
  return { text: str.slice(pos, end), start: pos, end };
}

function splitLines(text) {
  const out = [];
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c === 10) {
      const end = i > start && text.charCodeAt(i - 1) === 13 ? i - 1 : i;
      out.push(text.slice(start, end));
      start = i + 1;
    }
  }
  out.push(text.slice(start));
  return out;
}

function wasmCoreTypeId(text) {
  if (text.length < 3 || text.length > 8) return 0;
  return withStagedUtf16(syntaxSafety, text, (n) => syntaxSafety.coreTypeIdUtf16(0, n));
}

function wasmFlowPrefixId(text) {
  if (text.length < 4 || text.length > 12) return 0;
  return withStagedUtf16(syntaxSafety, text, (n) => syntaxSafety.flowPrefixIdUtf16(0, n));
}

function wasmTriMatchCaseBit(text) {
  if (text.length < 7 || text.length > 8) return 0;
  return withStagedUtf16(syntaxSafety, text, (n) => syntaxSafety.triMatchCaseBitUtf16(0, n));
}

function wasmContentBlockTypeId(text) {
  if (text.length < 3 || text.length > 6) return 0;
  return withStagedUtf16(syntaxSafety, text, (n) => syntaxSafety.contentBlockTypeIdUtf16(0, n));
}

function wasmUnsupportedBindingKw(text) {
  if (text.length < 3 || text.length > 5) return 0;
  return withStagedUtf16(syntaxSafety, text, (n) => syntaxSafety.unsupportedBindingKwUtf16(0, n));
}

function wasmIsUnsafeDynamicCall(text) {
  if (text.length < 4 || text.length > 11) return 0;
  return withStagedUtf16(syntaxSafety, text, (n) => syntaxSafety.isUnsafeDynamicCallUtf16(0, n));
}

function wasmIsSecretKeyName(text) {
  if (text.length < 5 || text.length > 8) return 0;
  return withStagedUtf16(syntaxSafety, text, (n) => syntaxSafety.isSecretKeyNameUtf16(0, n));
}

function wasmIsPlaceholderSecret(text) {
  if (text.length < 4 || text.length > 22) return 0;
  return withStagedUtf16(syntaxSafety, text, (n) => syntaxSafety.isPlaceholderSecretUtf16(0, n));
}

function wasmCountBraceDelta(line) {
  if (line.length === 0) return 0;
  return withStagedUtf16(syntaxSafety, line, (n) => syntaxSafety.countBraceDeltaUtf16(n));
}

function createCompilerDiagnostic(code, name, severity, message, location, suggestedFix) {
  return {
    code,
    name,
    severity,
    message,
    ...(location === undefined ? {} : { location }),
    ...(suggestedFix === undefined ? {} : { suggestedFix }),
  };
}

function findWordIndex(line, word) {
  let from = 0;
  while (from <= line.length - word.length) {
    const idx = line.indexOf(word, from);
    if (idx === -1) return -1;
    if (isWordBoundary(line, idx - 1) && isWordBoundary(line, idx + word.length)) {
      return idx;
    }
    from = idx + 1;
  }
  return -1;
}

function parseContentBlockOpen(file, line, lineNumber) {
  let pos = skipWs(line, 0);
  const first = readIdent(line, pos);
  if (first === null) return undefined;
  let typeTok = first;
  if (first.text === "print") {
    const afterPrint = skipWs(line, first.end);
    if (afterPrint > first.end) {
      const second = readIdent(line, afterPrint);
      if (second !== null) {
        typeTok = second;
      }
    }
  }
  // Must start with ASCII letter
  if (!isAlphaCode(typeTok.text.charCodeAt(0))) return undefined;
  const afterType = skipWs(line, typeTok.end);
  if (afterType === typeTok.end) return undefined;
  if (line.charCodeAt(afterType) !== 60 || line.charCodeAt(afterType + 1) !== 60) return undefined;
  const mStart = afterType + 2;
  if (mStart >= line.length || !isUpperMarkerStart(line.charCodeAt(mStart))) return undefined;
  let mEnd = mStart + 1;
  while (mEnd < line.length && isUpperMarkerCont(line.charCodeAt(mEnd))) mEnd++;
  const trailing = skipWs(line, mEnd);
  if (trailing !== line.length) return undefined;

  const marker = line.slice(mStart, mEnd);
  const typeId = wasmContentBlockTypeId(typeTok.text);
  if (typeId === 0) {
    const rawType = typeTok.text.toLowerCase();
    const col = findWordIndex(line, typeTok.text);
    return {
      kind: "unknown_type",
      diagnostics: [
        createCompilerDiagnostic(
          FUNGI_BLOCK_001.code,
          FUNGI_BLOCK_001.name,
          FUNGI_BLOCK_001.severity,
          `Unknown typed content block type "${rawType}". Valid types are: html, dom, script, css.`,
          { file, line: lineNumber, column: (col >= 0 ? col : typeTok.start) + 1 },
        ),
      ],
    };
  }
  return {
    kind: "entered",
    scope: {
      blockType: CONTENT_BLOCK_NAMES[typeId],
      marker,
      startLine: lineNumber,
    },
  };
}

function collectFlowSymbols(file, line, lineNumber, symbols) {
  let pos = skipWs(line, 0);
  const w1 = readIdent(line, pos);
  if (w1 === null) return;
  let flowTok = w1;
  if (w1.text === "secure" || w1.text === "pure") {
    const p2 = skipWs(line, w1.end);
    if (p2 === w1.end) return;
    const w2 = readIdent(line, p2);
    if (w2 === null) return;
    flowTok = w2;
  }
  if (flowTok.text !== "flow") return;
  const pName = skipWs(line, flowTok.end);
  if (pName === flowTok.end) return;
  const nameTok = readIdent(line, pName);
  if (nameTok === null) return;
  const pLParen = skipWs(line, nameTok.end);
  if (line.charCodeAt(pLParen) !== 40) return;
  const pRParen = line.indexOf(")", pLParen + 1);
  if (pRParen === -1) return;

  const paramsText = line.slice(pLParen + 1, pRParen);
  const parts = paramsText.split(",");
  for (let i = 0; i < parts.length; i++) {
    const seg = parts[i];
    let p = 0;
    while (p < seg.length) {
      if (isIdentStart(seg.charCodeAt(p)) && isWordBoundary(seg, p - 1)) {
        const id = readIdent(seg, p);
        if (id !== null) {
          const afterId = skipWs(seg, id.end);
          if (seg.charCodeAt(afterId) === 58) {
            const afterColon = skipWs(seg, afterId + 1);
            const ty = readIdent(seg, afterColon);
            if (ty !== null) {
              const typeId = wasmCoreTypeId(ty.text);
              if (typeId !== 0) {
                symbols[id.text] = {
                  name: id.text,
                  typeId,
                  type: CORE_TYPE_NAMES[typeId],
                  location: { file, line: lineNumber, column: line.indexOf(id.text) + 1 },
                };
                break;
              }
            }
          }
          p = id.end;
          continue;
        }
      }
      p++;
    }
  }
}

function collectVariableSymbol(file, line, lineNumber, symbols) {
  let pos = skipWs(line, 0);
  const kw = readIdent(line, pos);
  if (kw === null || (kw.text !== "let" && kw.text !== "const")) return;
  const pName = skipWs(line, kw.end);
  if (pName === kw.end) return;
  const nameTok = readIdent(line, pName);
  if (nameTok === null) return;
  const pColon = skipWs(line, nameTok.end);
  if (line.charCodeAt(pColon) !== 58) return;
  const pTy = skipWs(line, pColon + 1);
  const tyTok = readIdent(line, pTy);
  if (tyTok === null) return;
  const typeId = wasmCoreTypeId(tyTok.text);
  if (typeId === 0) return;
  symbols[nameTok.text] = {
    name: nameTok.text,
    typeId,
    type: CORE_TYPE_NAMES[typeId],
    location: { file, line: lineNumber, column: line.indexOf(nameTok.text) + 1 },
  };
}

function parseFlowStart(line, lineNumber, braceDepth) {
  let pos = skipWs(line, 0);
  const w1 = readIdent(line, pos);
  if (w1 === null) return undefined;
  let prefixId = 0;
  let target = w1;
  const pId = wasmFlowPrefixId(w1.text);
  if (pId !== 0) {
    const p2 = skipWs(line, w1.end);
    if (p2 === w1.end) return undefined;
    const w2 = readIdent(line, p2);
    if (w2 === null) return undefined;
    prefixId = pId;
    target = w2;
  }
  const isBlock = target.text === "block" ? 1 : 0;
  if (target.text !== "flow" && isBlock === 0) return undefined;
  const kindId = syntaxSafety.resolveFlowScopeKind(prefixId, isBlock);
  if (kindId <= 0) return undefined;
  const delta = wasmCountBraceDelta(line);
  return {
    kindId,
    kind: FLOW_SCOPE_NAMES[kindId],
    startLine: lineNumber,
    braceDepth: braceDepth + (delta > 1 ? delta : 1),
  };
}

function parseTriMatchStart(file, line, lineNumber, braceDepth, symbols) {
  let pos = skipWs(line, 0);
  const kw = readIdent(line, pos);
  if (kw === null || kw.text !== "match") return undefined;
  const pName = skipWs(line, kw.end);
  if (pName === kw.end) return undefined;
  const nameTok = readIdent(line, pName);
  if (nameTok === null) return undefined;
  const pBrace = skipWs(line, nameTok.end);
  if (line.charCodeAt(pBrace) !== 123) return undefined;
  const symbol = symbols[nameTok.text];
  if (symbol === undefined || symbol.typeId !== 2) return undefined;
  return {
    symbol: {
      ...symbol,
      location: { file, line: lineNumber, column: line.indexOf(nameTok.text) + 1 },
    },
    startLine: lineNumber,
    braceDepth: braceDepth + 1,
    caseMask: 0,
  };
}

function collectMatchCases(line, matchBlock) {
  const pos = skipWs(line, 0);
  const id = readIdent(line, pos);
  if (id === null) return;
  const pArrow = skipWs(line, id.end);
  if (line.charCodeAt(pArrow) === 61 && line.charCodeAt(pArrow + 1) === 62) {
    const bit = wasmTriMatchCaseBit(id.text);
    if (bit !== 0) {
      matchBlock.caseMask = matchBlock.caseMask | bit;
    }
  }
}

function detectTriBranchCondition(file, line, lineNumber, symbols) {
  const pos = skipWs(line, 0);
  const kw = readIdent(line, pos);
  if (kw === null || kw.text !== "if") return [];
  const pName = skipWs(line, kw.end);
  if (pName === kw.end) return [];
  const nameTok = readIdent(line, pName);
  if (nameTok === null) return [];
  const pBrace = skipWs(line, nameTok.end);
  if (line.charCodeAt(pBrace) !== 123) return [];
  const symbol = symbols[nameTok.text];
  if (symbol === undefined) return [];
  if (syntaxSafety.triBranchConditionGateK3(symbol.typeId) !== -1) return [];
  return [
    createCompilerDiagnostic(
      FUNGI_SAFETY_001.code,
      FUNGI_SAFETY_001.name,
      FUNGI_SAFETY_001.severity,
      FUNGI_SAFETY_001.message,
      { file, line: lineNumber, column: line.indexOf(symbol.name) + 1 },
    ),
  ];
}

function detectUnsafeCoreAssignment(file, line, lineNumber, symbols) {
  let pos = skipWs(line, 0);
  const kw = readIdent(line, pos);
  if (kw === null || (kw.text !== "let" && kw.text !== "const")) return [];
  const pName = skipWs(line, kw.end);
  if (pName === kw.end) return [];
  const lhs = readIdent(line, pName);
  if (lhs === null) return [];
  const pColon = skipWs(line, lhs.end);
  if (line.charCodeAt(pColon) !== 58) return [];
  const pTy = skipWs(line, pColon + 1);
  const tyTok = readIdent(line, pTy);
  if (tyTok === null) return [];
  const targetTypeId = wasmCoreTypeId(tyTok.text);
  if (targetTypeId === 0) return [];
  const pEq = skipWs(line, tyTok.end);
  if (line.charCodeAt(pEq) !== 61) return [];
  const pRhs = skipWs(line, pEq + 1);
  const rhs = readIdent(line, pRhs);
  if (rhs === null) return [];
  const sourceSymbol = symbols[rhs.text];
  if (sourceSymbol === undefined) return [];
  if (syntaxSafety.implicitCoreConversionGateK3(sourceSymbol.typeId, targetTypeId) !== -1) {
    return [];
  }
  return [
    createCompilerDiagnostic(
      FUNGI_SAFETY_002.code,
      FUNGI_SAFETY_002.name,
      FUNGI_SAFETY_002.severity,
      `${sourceSymbol.type} must not implicitly convert to ${CORE_TYPE_NAMES[targetTypeId]}. Use an explicit policy-bearing conversion flow.`,
      { file, line: lineNumber, column: line.indexOf(sourceSymbol.name) + 1 },
    ),
  ];
}

function findUnknownAsTrueCol(line) {
  let from = 0;
  while (from < line.length) {
    const idx = line.indexOf("unknown_as", from);
    if (idx === -1) return -1;
    if (isWordBoundary(line, idx - 1)) {
      const after = idx + 10;
      if (line.startsWith("_true", after) && isWordBoundary(line, after + 5)) {
        return idx;
      }
      const pColon = skipWs(line, after);
      if (line.charCodeAt(pColon) === 58) {
        const pVal = skipWs(line, pColon + 1);
        if (line.startsWith("true", pVal) && isWordBoundary(line, pVal + 4)) {
          return idx;
        }
      }
    }
    from = idx + 1;
  }
  return -1;
}

function findTriConversion(line) {
  for (let i = 0; i < line.length; i++) {
    const c = line.charCodeAt(i);
    if ((c === 84 || c === 116) && isWordBoundary(line, i - 1)) {
      if (line.charCodeAt(i + 1) === 114 && line.charCodeAt(i + 2) === 105 && line.charCodeAt(i + 3) === 46) {
        let method = "";
        let mEnd = 0;
        if (line.startsWith("toBool", i + 4)) {
          method = "toBool";
          mEnd = i + 10;
        } else if (line.startsWith("toDecision", i + 4)) {
          method = "toDecision";
          mEnd = i + 14;
        }
        if (method !== "") {
          const pLParen = skipWs(line, mEnd);
          if (line.charCodeAt(pLParen) === 40) {
            return { method, col: i };
          }
        }
      }
    }
  }
  return null;
}

function detectRiskyTriBoolPolicy(file, line, lineNumber, flowScope) {
  const isSecure = flowScope !== undefined && flowScope.kindId === 2 ? 1 : 0;
  const unknownTrueCol = findUnknownAsTrueCol(line);
  const conv = findTriConversion(line);
  const hasUnknownAs = findWordIndex(line, "unknown_as") >= 0 ? 1 : 0;
  const diagKind = syntaxSafety.riskyTriPolicyDiagnosticKind(
    isSecure,
    unknownTrueCol >= 0 ? 1 : 0,
    conv !== null ? 1 : 0,
    hasUnknownAs,
  );
  if (diagKind === 0) return [];
  if (diagKind === 1 || diagKind === 2) {
    const col = line.indexOf("unknown_as");
    return [
      createCompilerDiagnostic(
        FUNGI_SAFETY_003.code,
        FUNGI_SAFETY_003.name,
        diagKind === 2 ? "error" : "warning",
        diagKind === 2
          ? "secure flow must not convert Tri unknown to true."
          : "Converting Tri unknown to true is risky and must be justified by policy.",
        { file, line: lineNumber, column: (col >= 0 ? col : 0) + 1 },
      ),
    ];
  }
  const method = conv !== null ? conv.method : "toBool";
  const col = conv !== null ? conv.col : -1;
  return [
    createCompilerDiagnostic(
      FUNGI_SAFETY_003.code,
      FUNGI_SAFETY_003.name,
      diagKind === 4 ? "error" : "warning",
      diagKind === 4
        ? `secure flow must not call Tri.${method} without an explicit unknown-state policy (e.g. unknown_as: Negative). The Neutral/HOLD state must never silently coerce to a truthy default.`
        : `Tri.${method} without an explicit unknown-state policy is risky: the Neutral/HOLD state may silently coerce to a default. Declare unknown_as: to make the conversion fail-closed.`,
      { file, line: lineNumber, column: col >= 0 ? col + 1 : 1 },
    ),
  ];
}

function detectSecretLiteral(file, line, lineNumber) {
  for (let i = 0; i < line.length; i++) {
    if (!isIdentStart(line.charCodeAt(i)) || !isWordBoundary(line, i - 1)) continue;
    // Allow hyphen inside api-key
    let end = i + 1;
    while (end < line.length && (isIdentCont(line.charCodeAt(end)) || line.charCodeAt(end) === 45)) {
      end++;
    }
    const key = line.slice(i, end);
    if (isWordBoundary(line, end) && wasmIsSecretKeyName(key) === 1) {
      const pSep = skipWs(line, end);
      const sep = line.charCodeAt(pSep);
      if (sep === 58 || sep === 61) {
        const pQuote = skipWs(line, pSep + 1);
        if (line.charCodeAt(pQuote) === 34) {
          const pClose = line.indexOf('"', pQuote + 1);
          if (pClose > pQuote + 1) {
            const val = line.slice(pQuote + 1, pClose);
            if (wasmIsPlaceholderSecret(val) === 0) {
              return [
                createCompilerDiagnostic(
                  FUNGI_SAFETY_004.code,
                  FUNGI_SAFETY_004.name,
                  FUNGI_SAFETY_004.severity,
                  FUNGI_SAFETY_004.message,
                  { file, line: lineNumber, column: line.indexOf(val) + 1 },
                ),
              ];
            }
          }
        }
      }
    }
    i = end - 1;
  }
  return [];
}

function detectUnsafeDynamicCode(file, line, lineNumber) {
  for (let i = 0; i < line.length; i++) {
    if (!isIdentStart(line.charCodeAt(i)) || !isWordBoundary(line, i - 1)) continue;
    const id = readIdent(line, i);
    if (id !== null) {
      if (wasmIsUnsafeDynamicCall(id.text) === 1) {
        const pLParen = skipWs(line, id.end);
        if (line.charCodeAt(pLParen) === 40) {
          return [
            createCompilerDiagnostic(
              FUNGI_SAFETY_005.code,
              FUNGI_SAFETY_005.name,
              FUNGI_SAFETY_005.severity,
              FUNGI_SAFETY_005.message,
              { file, line: lineNumber, column: id.start + 1 },
            ),
          ];
        }
      }
      i = id.end - 1;
    }
  }
  return [];
}

function validateTriMatchExhaustive(file, matchBlock) {
  if (syntaxSafety.triMatchExhaustiveGateK3(matchBlock.caseMask) === 1) {
    return [];
  }
  const missing = [];
  if ((matchBlock.caseMask & 1) === 0) missing.push("Positive");
  if ((matchBlock.caseMask & 2) === 0) missing.push("Neutral");
  if ((matchBlock.caseMask & 4) === 0) missing.push("Negative");
  return [
    createCompilerDiagnostic(
      FUNGI_SAFETY_006.code,
      FUNGI_SAFETY_006.name,
      FUNGI_SAFETY_006.severity,
      `Tri match is missing cases: ${missing.join(", ")}.`,
      { file, line: matchBlock.startLine, column: matchBlock.symbol.location.column },
    ),
  ];
}

function detectUnsupportedBindingKeyword(file, line, lineNumber) {
  const trimmed = line.trim();
  if (trimmed.startsWith("//") || trimmed.startsWith("///")) return [];
  const pos = skipWs(line, 0);
  const kw = readIdent(line, pos);
  if (kw === null) return [];
  const kwKind = wasmUnsupportedBindingKw(kw.text);
  if (kwKind === 0) return [];
  const pNext = skipWs(line, kw.end);
  if (pNext === kw.end || pNext >= line.length || !isIdentStart(line.charCodeAt(pNext))) {
    return [];
  }
  const def = kwKind === 1 ? FUNGI_SYNTAX_001 : FUNGI_SYNTAX_002;
  return [
    createCompilerDiagnostic(
      def.code,
      def.name,
      def.severity,
      def.message,
      { file, line: lineNumber, column: kw.start + 1 },
    ),
  ];
}

function detectMutInPureFlow(file, line, lineNumber, flowScope) {
  if (flowScope === undefined || syntaxSafety.mutInPureFlowGateK3(flowScope.kindId) !== -1) {
    return [];
  }
  const trimmed = line.trim();
  if (trimmed.startsWith("//") || trimmed.startsWith("///")) return [];
  const pos = skipWs(line, 0);
  const kw = readIdent(line, pos);
  if (kw === null || kw.text !== "mut") return [];
  const pName = skipWs(line, kw.end);
  if (pName === kw.end) return [];
  const nameTok = readIdent(line, pName);
  if (nameTok === null) return [];
  return [
    createCompilerDiagnostic(
      FUNGI_BINDING_004.code,
      FUNGI_BINDING_004.name,
      FUNGI_BINDING_004.severity,
      `mut binding "${nameTok.text}" is not allowed in a pure flow. Use let or a functional accumulator (fold, count, filter).`,
      { file, line: lineNumber, column: kw.start + 1 },
    ),
  ];
}

function detectUnsafeBlockWithoutReason(file, line, lineNumber) {
  const pos = skipWs(line, 0);
  const w1 = readIdent(line, pos);
  if (w1 === null || w1.text !== "unsafe") return [];
  const p2 = skipWs(line, w1.end);
  if (p2 === w1.end) return [];
  const w2 = readIdent(line, p2);
  if (w2 === null || w2.text !== "block") return [];
  if (findWordIndex(line, "reason") >= 0) return [];
  return [
    createCompilerDiagnostic(
      FUNGI_MEMORY_008.code,
      FUNGI_MEMORY_008.name,
      FUNGI_MEMORY_008.severity,
      `unsafe block must declare a reason on the opening line. Expected: unsafe block <name> reason "<justification>" fallback <safeFlow> { ... }`,
      { file, line: lineNumber, column: w1.start + 1 },
    ),
  ];
}

function detectRawPointerOutsideUnsafe(file, line, lineNumber, flowScope) {
  if (flowScope !== undefined && syntaxSafety.rawPointerInScopeGateK3(flowScope.kindId) === 1) {
    return [];
  }
  const trimmed = line.trim();
  if (trimmed.startsWith("//") || trimmed.startsWith("///")) return [];
  for (let i = 0; i < line.length; i++) {
    if (line.charCodeAt(i) !== 42) continue; // '*'
    const atStart = i === 0;
    const prev = atStart ? 0 : line.charCodeAt(i - 1);
    const validPrev = atStart || prev === 61 || prev === 40 || prev === 44 || isWsCode(prev);
    if (!validPrev) continue;
    if (i + 1 < line.length && isIdentStart(line.charCodeAt(i + 1))) {
      const col = atStart ? 1 : i; // matches /(?:^|[=(,s])*[A-Za-z_]/ search + 1
      return [
        createCompilerDiagnostic(
          FUNGI_RAWPTR_001.code,
          FUNGI_RAWPTR_001.name,
          FUNGI_RAWPTR_001.severity,
          FUNGI_RAWPTR_001.message,
          { file, line: lineNumber, column: col },
        ),
      ];
    }
  }
  return [];
}

export function validateCoreSyntaxSafety(source, options = {}) {
  const diagnostics = [];
  const symbols = Object.create(null);
  const lines = splitLines(source.text);
  let flowScope;
  let matchBlock;
  let contentBlockScope;
  let braceDepth = 0;

  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    const lineNumber = index + 1;
    const trimmed = line.trim();

    if (contentBlockScope !== undefined) {
      if (trimmed === contentBlockScope.marker) {
        contentBlockScope = undefined;
      }
      continue;
    }

    const blockOpen = parseContentBlockOpen(source.file, line, lineNumber);
    if (blockOpen !== undefined) {
      if (blockOpen.kind === "entered") {
        contentBlockScope = blockOpen.scope;
      } else {
        for (let d = 0; d < blockOpen.diagnostics.length; d++) {
          diagnostics.push(blockOpen.diagnostics[d]);
        }
      }
      continue;
    }

    collectFlowSymbols(source.file, line, lineNumber, symbols);
    collectVariableSymbol(source.file, line, lineNumber, symbols);

    const flowStart = parseFlowStart(line, lineNumber, braceDepth);
    if (flowStart !== undefined) {
      flowScope = flowStart;
    }

    if (matchBlock !== undefined) {
      collectMatchCases(line, matchBlock);
    }

    if (matchBlock === undefined) {
      matchBlock = parseTriMatchStart(source.file, line, lineNumber, braceDepth, symbols);
    }

    diagnostics.push(
      ...detectTriBranchCondition(source.file, line, lineNumber, symbols),
      ...detectUnsafeCoreAssignment(source.file, line, lineNumber, symbols),
      ...detectRiskyTriBoolPolicy(source.file, line, lineNumber, flowScope),
      ...detectUnsupportedBindingKeyword(source.file, line, lineNumber),
      ...detectMutInPureFlow(source.file, line, lineNumber, flowScope),
      ...detectUnsafeBlockWithoutReason(source.file, line, lineNumber),
      ...detectRawPointerOutsideUnsafe(source.file, line, lineNumber, flowScope),
    );

    if (options.scanSecrets ?? true) {
      diagnostics.push(...detectSecretLiteral(source.file, line, lineNumber));
    }

    if (options.scanUnsafeDynamicCode ?? true) {
      diagnostics.push(...detectUnsafeDynamicCode(source.file, line, lineNumber));
    }

    braceDepth += wasmCountBraceDelta(line);

    if (matchBlock !== undefined && braceDepth < matchBlock.braceDepth) {
      diagnostics.push(...validateTriMatchExhaustive(source.file, matchBlock));
      matchBlock = undefined;
    }

    if (flowScope !== undefined && braceDepth < flowScope.braceDepth) {
      flowScope = undefined;
    }
  }

  if (matchBlock !== undefined) {
    diagnostics.push(...validateTriMatchExhaustive(source.file, matchBlock));
  }

  if (contentBlockScope !== undefined) {
    diagnostics.push(
      createCompilerDiagnostic(
        FUNGI_BLOCK_002.code,
        FUNGI_BLOCK_002.name,
        FUNGI_BLOCK_002.severity,
        `${contentBlockScope.blockType} block opened with marker ${contentBlockScope.marker} is never closed.`,
        { file: source.file, line: contentBlockScope.startLine, column: 1 },
      ),
    );
  }

  let hasError = false;
  for (let i = 0; i < diagnostics.length; i++) {
    if (diagnostics[i].severity === "error") {
      hasError = true;
      break;
    }
  }

  return {
    ok: !hasError,
    diagnostics,
    reports: [],
  };
}
