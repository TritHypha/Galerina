// lexer.mjs - Zero-import .fungi/WASM-backed Galerina Lexer host adapter (Stage 2 Slice 1).
// All character tables, keyword vocabulary, operator/symbol classification, safety-limit K3 gates,
// and UTF-16 linear-memory scanning execute in compiler_lexer_vocab.wasm and compiler_lexer_scan.wasm.
// Pure zero-trust host adapter: no regexes, no internal Set/Map, no legacy TS imports.
import {
  lexerVocab,
  lexerScan,
  setSnapshot,
  withStagedUtf16,
  classifyIdentifierWasm,
} from "./_k3.mjs";

export const TokenKindId = Object.freeze({
  Identifier: 0,
  Keyword: 1,
  String: 2,
  Char: 3,
  Number: 4,
  Boolean: 5,
  Operator: 6,
  Symbol: 7,
  Comment: 8,
  DocComment: 9,
  GovComment: 10,
  Newline: 11,
  Eof: 12,
  GenComment: 13,
  ContentBlock: 14,
});

const TOKEN_KIND_ID_MAP = Object.freeze({
  identifier: TokenKindId.Identifier,
  keyword: TokenKindId.Keyword,
  string: TokenKindId.String,
  char: TokenKindId.Char,
  number: TokenKindId.Number,
  boolean: TokenKindId.Boolean,
  operator: TokenKindId.Operator,
  symbol: TokenKindId.Symbol,
  comment: TokenKindId.Comment,
  docComment: TokenKindId.DocComment,
  govComment: TokenKindId.GovComment,
  genComment: TokenKindId.GenComment,
  newline: TokenKindId.Newline,
  eof: TokenKindId.Eof,
  contentBlock: TokenKindId.ContentBlock,
});

const TWO_CHAR_OP_TABLE = Object.freeze([
  "",
  "->",
  "=>",
  "==",
  "!=",
  "<=",
  ">=",
  "&&",
  "||",
  "..",
]);

const CONTENT_BLOCK_TYPE_TABLE = Object.freeze([
  "",
  "html",
  "dom",
  "script",
  "css",
]);

function createReadonlyKeywordSet(items) {
  const snap = setSnapshot(items);
  const table = Object.create(null);
  for (let i = 0; i < snap.length; i++) {
    table[snap[i]] = true;
  }
  const api = {
    get size() {
      return snap.length;
    },
    has(value) {
      return typeof value === "string" && Object.prototype.hasOwnProperty.call(table, value);
    },
    forEach(cb, thisArg) {
      for (let i = 0; i < snap.length; i++) {
        cb.call(thisArg, snap[i], snap[i], api);
      }
    },
    values() {
      return snap[Symbol.iterator]();
    },
    keys() {
      return snap[Symbol.iterator]();
    },
    *entries() {
      for (let i = 0; i < snap.length; i++) {
        yield [snap[i], snap[i]];
      }
    },
    [Symbol.iterator]() {
      return snap[Symbol.iterator]();
    },
  };
  return Object.freeze(api);
}

export const V1_ACTIVE_KEYWORDS = createReadonlyKeywordSet([
  "flow", "secure", "pure", "guarded", "privileged", "unsafe", "experimental",
  "fn", "route",
  "effects", "with", "intent", "governance", "api", "package",
  "authority", "policy", "guard",
  "access", "gate", "static", "bitfield",
  "let", "mut", "readonly",
  "match", "if", "else", "return", "while", "for", "where",
  "type", "record", "enum", "import", "use",
  "true", "false",
  "borrow", "move", "pinned",
  "block", "fallback", "reason",
  "safe", "validated", "unvalidated",
  "tainted", "secret", "protected", "redacted",
  "compute", "target", "prefer",
  "contract", "emit", "emits", "event", "types",
  "resource",
  "hallmark",
  "const",
  "and", "or", "unless", "is",
  "flip", "all", "any",
  "when",
  "trap",
  "governed",
  "assimilate",
  "check", "fault",
  "vault",
  "prefilter",
  "requirement", "require",
]);

export const V1_FUTURE_RESERVED = createReadonlyKeywordSet([
  "shared", "transfer", "atomic", "barrier",
  "async", "await", "yield", "comptime", "macro",
  "trait", "impl", "loop",
  "break", "continue",
  "until",
]);

export const V1_DEPRECATED_RESERVED = createReadonlyKeywordSet([
  "hot_reload",
  "global_mutation",
  "spill",
  "checkpoint",
  "map_manifest",
]);

export function lex(source, file) {
  if (source.charCodeAt(0) === 0xFEFF) {
    source = source.slice(1);
  }

  const MAX_DIAGNOSTICS = 100;
  const tokens = [];
  const diagnostics = [];
  let tokenBudgetExceeded = false;

  if (lexerVocab.fileSizeLimitK3(source.length) !== 1) {
    const sizeError = {
      code: "FUNGI-LEX-004",
      name: "FILE_TOO_LARGE",
      severity: "error",
      message: "File exceeds maximum size (10MB). Split into smaller files.",
      location: { file, line: 1, column: 1 },
    };
    const eofToken = {
      kind: "eof",
      kindId: TokenKindId.Eof,
      value: "",
      line: 1,
      column: 1,
      endLine: 1,
      endColumn: 1,
      start: 0,
      end: 0,
    };
    return { tokens: [eofToken], diagnostics: [sizeError] };
  }

  function emitToken(token) {
    if (tokenBudgetExceeded) return false;
    if (lexerVocab.tokenBudgetK3(tokens.length) !== 1) {
      diagnostics.push({
        code: "FUNGI-LEX-004",
        name: "FILE_TOO_LARGE",
        severity: "error",
        message: "Token count exceeds maximum limit (1,000,000). Split into smaller files.",
        location: { file, line: token.line, column: token.column },
      });
      tokenBudgetExceeded = true;
      return false;
    }
    tokens.push(token);
    return true;
  }

  function emitLineTooLong(completedLine, length) {
    if (lexerVocab.lineLengthLimitK3(length) === -1) {
      diagnostics.push({
        code: "FUNGI-LEX-005",
        name: "LINE_TOO_LONG",
        severity: "warning",
        message: `Line ${completedLine} exceeds maximum length (10,000 characters).`,
        location: { file, line: completedLine, column: 1 },
      });
    }
  }

  function diag(code, name, message, diagLine, diagCol, suggestedFix) {
    const action = lexerVocab.diagnosticBudgetAction(diagnostics.length);
    if (action !== 1) {
      if (action === 2) {
        diagnostics.push({
          code: "FUNGI-LEX-006",
          name: "TOO_MANY_DIAGNOSTICS",
          severity: "error",
          message: `Lexer emitted ${MAX_DIAGNOSTICS} diagnostics. Further errors suppressed. Fix the first errors and re-compile.`,
          location: { file, line: diagLine, column: diagCol },
        });
      }
      return;
    }
    const d = {
      code,
      name,
      severity: "error",
      message,
      location: { file, line: diagLine, column: diagCol },
      ...(suggestedFix === undefined ? {} : { suggestedFix }),
    };
    diagnostics.push(d);
  }

  return withStagedUtf16(lexerScan, source, (srcLen) => {
    let pos = 0;
    let line = 1;
    let col = 1;
    let genericDepth = 0;
    let lineStartPos = 0;

    function peek(offset = 0) {
      return source[pos + offset] ?? "";
    }

    function peekCode(offset = 0) {
      const idx = pos + offset;
      if (idx < 0 || idx >= srcLen) return -1;
      return source.charCodeAt(idx);
    }

    function advance() {
      const ch = source[pos] ?? "";
      pos++;
      if (ch === "\n") {
        line++;
        col = 1;
        lineStartPos = pos;
      } else {
        col++;
      }
      return ch;
    }

    function advanceInlineTo(targetPos) {
      const delta = targetPos - pos;
      if (delta > 0) {
        pos = targetPos;
        col += delta;
      }
    }

    function tok(kind, value, startPos, startLine, startCol, contentBlock) {
      return {
        kind,
        kindId: TOKEN_KIND_ID_MAP[kind],
        value,
        line: startLine,
        column: startCol,
        endLine: line,
        endColumn: col,
        start: startPos,
        end: pos,
        ...(contentBlock === undefined ? {} : { contentBlock }),
      };
    }

    function scanContentBlock(startPos, startLine, startCol) {
      if (lexerScan.isLinePrefixJsWhitespace(srcLen, lineStartPos, startPos) !== 1) {
        return undefined;
      }
      const btCode = lexerScan.scanContentBlockOpenerField(srcLen, startPos, 1);
      if (btCode <= 0) return undefined;

      const contentStart = lexerScan.scanContentBlockOpenerField(srcLen, startPos, 0);
      const markerStart = lexerScan.scanContentBlockOpenerField(srcLen, startPos, 2);
      const markerEnd = lexerScan.scanContentBlockOpenerField(srcLen, startPos, 3);
      if (contentStart < 0 || markerStart < 0 || markerEnd <= markerStart) return undefined;

      const blockType = CONTENT_BLOCK_TYPE_TABLE[btCode];
      const marker = source.slice(markerStart, markerEnd);
      const closePos = lexerScan.findContentBlockCloser(srcLen, contentStart, markerStart, markerEnd);
      const closed = closePos >= 0;
      const closeStart = closed ? closePos : srcLen;
      const end = closed
        ? lexerScan.scanContentBlockCloserEnd(srcLen, closeStart, markerEnd - markerStart)
        : srcLen;
      const content = source.slice(contentStart, closeStart);

      while (pos < end) advance();

      if (!closed) {
        diag(
          "FUNGI-BLOCK-002",
          "UNCLOSED_CONTENT_BLOCK",
          `Typed content block '${blockType}' opened with marker ${marker} is never closed.`,
          startLine,
          startCol,
          `Close the block with ${marker} alone at the start of a line.`,
        );
      }

      return tok(
        "contentBlock",
        source.slice(startPos, end),
        startPos,
        startLine,
        startCol,
        { blockType, marker, content, closed },
      );
    }

    while (pos < srcLen) {
      if (tokenBudgetExceeded) break;
      const startPos = pos;
      const startLine = line;
      const startCol = col;
      const cu = source.charCodeAt(pos);

      // Whitespace (space, tab, carriage return)
      if (lexerVocab.isWhitespaceUnit(cu) === 1) {
        advanceInlineTo(lexerScan.scanWhitespaceEnd(srcLen, pos));
        continue;
      }

      // Typed content block opener (only possible when starting with p/h/d/s/c)
      if (cu === 112 || cu === 104 || cu === 100 || cu === 115 || cu === 99) {
        const contentBlockToken = scanContentBlock(startPos, startLine, startCol);
        if (contentBlockToken !== undefined) {
          emitToken(contentBlockToken);
          continue;
        }
      }

      // Newline
      if (cu === 10) {
        emitLineTooLong(startLine, startPos - lineStartPos);
        advance();
        genericDepth = lexerVocab.genericDepthStep(genericDepth, 10);
        if (!emitToken(tok("newline", "\n", startPos, startLine, startCol))) break;
        continue;
      }

      // Block comment /* ... */
      if (cu === 47 && peekCode(1) === 42) {
        const scanStart = pos;
        advanceInlineTo(pos + 2);
        while (pos < srcLen) {
          const stopPos = lexerScan.scanBlockCommentNextStop(srcLen, pos);
          advanceInlineTo(stopPos);
          if (pos >= srcLen) break;
          const sc = source.charCodeAt(pos);
          if (sc === 42 && peekCode(1) === 47) {
            advanceInlineTo(pos + 2);
            break;
          }
          if (sc === 10) {
            emitLineTooLong(line, pos - lineStartPos);
            advance();
            emitToken(tok("newline", "\n", pos - 1, line - 1, 0));
          } else {
            advance();
          }
        }
        emitToken(tok("comment", source.slice(scanStart, pos), startPos, startLine, startCol));
        continue;
      }

      // Doc comment ///
      if (cu === 47 && peekCode(1) === 47 && peekCode(2) === 47) {
        const scanStart = pos;
        advanceInlineTo(lexerScan.scanToNewlineEnd(srcLen, pos));
        emitToken(tok("docComment", source.slice(scanStart, pos), startPos, startLine, startCol));
        continue;
      }

      // Generated comment //fungi:
      if (cu === 47 && lexerScan.matchGenCommentPrefix(srcLen, pos) === 1) {
        const scanStart = pos;
        advanceInlineTo(lexerScan.scanToNewlineEnd(srcLen, pos));
        emitToken(tok("genComment", source.slice(scanStart, pos), startPos, startLine, startCol));
        continue;
      }

      // Line comment //
      if (cu === 47 && peekCode(1) === 47) {
        const scanStart = pos;
        advanceInlineTo(lexerScan.scanToNewlineEnd(srcLen, pos));
        emitToken(tok("comment", source.slice(scanStart, pos), startPos, startLine, startCol));
        continue;
      }

      // Char literal 'x'
      if (cu === 39) {
        advance(); // opening single quote
        let value = "";
        if (peek() === "\\" && pos < srcLen) {
          value += advance();
          if (pos < srcLen) value += advance();
        } else if (peek() !== "'" && peek() !== "\n") {
          value += advance();
        }
        if (peek() === "'") {
          if (value === "") {
            diag(
              "FUNGI-CHAR-003",
              "MULTI_CHAR_LITERAL",
              "Char literal must contain exactly one character unit.",
              startLine,
              startCol,
              `Provide one character, or use an empty string: ""`,
            );
          }
          advance(); // closing single quote
        } else {
          diag(
            "FUNGI-CHAR-003",
            "MULTI_CHAR_LITERAL",
            "Char literal must contain exactly one character unit.",
            startLine,
            startCol,
            `Use double quotes for strings: "${value}"`,
          );
        }
        emitToken(tok("char", value, startPos, startLine, startCol));
        continue;
      }

      // String literal "..."
      if (cu === 34) {
        advance(); // opening quote
        let value = '"';
        let oversized = false;
        while (pos < srcLen && peek() !== '"' && peek() !== "\n") {
          if (peek() === "\\") {
            const bslash = advance();
            if (peek() === "u" && pos < srcLen) {
              advance(); // consume 'u'
              if (peek() === "{") {
                advance(); // consume '{'
                const hexStart = pos;
                while (pos < srcLen && peek() !== "}" && peek() !== "\n") {
                  advance();
                }
                const hexEnd = pos;
                const hexStr = source.slice(hexStart, hexEnd);
                if (peek() === "}") {
                  advance(); // consume '}'
                  const codePoint = lexerScan.parseHexCodePoint(srcLen, hexStart, hexEnd);
                  if (codePoint < 0) {
                    diag(
                      "FUNGI-LEX-003",
                      "INVALID_UNICODE_ESCAPE",
                      "Invalid unicode escape sequence in string literal.",
                      startLine,
                      startCol,
                      "Use \\u{XXXXXX} with 1-6 hex digits, or \\uXXXX with exactly 4.",
                    );
                    value += bslash + "u{" + hexStr + "}";
                  } else {
                    value += String.fromCodePoint(codePoint);
                  }
                } else {
                  diag(
                    "FUNGI-LEX-003",
                    "INVALID_UNICODE_ESCAPE",
                    "Invalid unicode escape sequence in string literal.",
                    startLine,
                    startCol,
                    "Use \\u{XXXXXX} with 1-6 hex digits, or \\uXXXX with exactly 4.",
                  );
                  value += bslash + "u{" + hexStr;
                }
              } else {
                const hexStart = pos;
                const hexEnd = lexerScan.scanHexDigitsEnd(srcLen, hexStart, 4);
                advanceInlineTo(hexEnd);
                if (hexEnd - hexStart === 4) {
                  const codePoint = lexerScan.parseHexCodePoint(srcLen, hexStart, hexEnd);
                  value += String.fromCodePoint(codePoint);
                } else {
                  diag(
                    "FUNGI-LEX-003",
                    "INVALID_UNICODE_ESCAPE",
                    "Invalid unicode escape sequence in string literal.",
                    startLine,
                    startCol,
                    "Use \\u{XXXXXX} with 1-6 hex digits, or \\uXXXX with exactly 4.",
                  );
                  value += bslash + "u" + source.slice(hexStart, hexEnd);
                }
              }
            } else if (pos < srcLen) {
              value += bslash + advance();
            } else {
              value += bslash;
            }
          } else {
            value += advance();
          }
          if (!oversized && lexerVocab.tokenLengthLimitK3(value.length) === -1) {
            oversized = true;
            diag(
              "FUNGI-LEX-002",
              "OVERSIZED_TOKEN",
              "String literal or identifier exceeds maximum length (10,000 characters).",
              startLine,
              startCol,
              "Split large string literals or shorten identifier names.",
            );
          }
        }
        if (peek() === '"') {
          value += advance();
        } else {
          diag(
            "FUNGI-PARSE-003",
            "UNTERMINATED_STRING",
            "Unterminated string literal.",
            startLine,
            startCol,
            "Close the string with a double-quote character.",
          );
        }
        emitToken(tok("string", value, startPos, startLine, startCol));
        continue;
      }

      // Number literal
      if (lexerVocab.isAsciiDigit(cu) === 1) {
        advanceInlineTo(lexerScan.scanNumberEnd(srcLen, pos));
        emitToken(tok("number", source.slice(startPos, pos), startPos, startLine, startCol));
        continue;
      }

      // Two-character operators
      const twoOpCode = lexerVocab.classifyTwoCharOp(cu, peekCode(1));
      if (twoOpCode > 0) {
        advanceInlineTo(pos + 2);
        emitToken(tok("operator", TWO_CHAR_OP_TABLE[twoOpCode], startPos, startLine, startCol));
        continue;
      }

      // Single-character operators
      if (lexerVocab.isOneCharOp(cu) === 1) {
        const ch = advance();
        if (cu === 60 || cu === 62) {
          genericDepth = lexerVocab.genericDepthStep(genericDepth, cu);
          if (cu === 60 && lexerVocab.genericDepthLimitK3(genericDepth) === -1) {
            diag(
              "FUNGI-LEX-001",
              "EXCESSIVE_NESTING",
              "Generic type nesting exceeds maximum depth (8 levels). Simplify the type.",
              startLine,
              startCol,
              "Use a type alias to break up deeply nested generics.",
            );
          }
        }
        emitToken(tok("operator", ch, startPos, startLine, startCol));
        continue;
      }

      // Governance/system annotation ;;
      if (cu === 59 && peekCode(1) === 59) {
        const scanStart = pos;
        advanceInlineTo(lexerScan.scanToNewlineEnd(srcLen, pos));
        emitToken(tok("govComment", source.slice(scanStart, pos), startPos, startLine, startCol));
        continue;
      }

      // Punctuation / symbols
      if (lexerVocab.isSymbolUnit(cu) === 1) {
        const ch = advance();
        if (lexerVocab.resetsGenericDepth(cu) === 1) {
          genericDepth = lexerVocab.genericDepthStep(genericDepth, cu);
        }
        if (cu === 59) {
          emitToken(tok("newline", ";", startPos, startLine, startCol));
          continue;
        }
        emitToken(tok("symbol", ch, startPos, startLine, startCol));
        continue;
      }

      // Identifiers and keywords
      if (lexerVocab.isIdentStart(cu) === 1) {
        const identStart = pos;
        advanceInlineTo(lexerScan.scanIdentEnd(srcLen, pos));
        const value = source.slice(identStart, pos);

        if (lexerVocab.tokenLengthLimitK3(value.length) === -1) {
          diag(
            "FUNGI-LEX-002",
            "OVERSIZED_TOKEN",
            "String literal or identifier exceeds maximum length (10,000 characters).",
            startLine,
            startCol,
            "Split large string literals or shorten identifier names.",
          );
        }

        const kindCode = classifyIdentifierWasm(value);
        if (kindCode === 1) {
          emitToken(tok("keyword", value, startPos, startLine, startCol));
        } else if (kindCode === 2) {
          diag(
            "FUNGI-SYNTAX-003",
            "FUTURE_RESERVED_KEYWORD",
            `"${value}" is reserved for future use and cannot be used as an identifier.`,
            startLine,
            startCol,
            `Rename the identifier. "${value}" is reserved for a planned Galerina feature.`,
          );
          emitToken(tok("keyword", value, startPos, startLine, startCol));
        } else {
          emitToken(tok("identifier", value, startPos, startLine, startCol));
        }
        continue;
      }

      // Disallowed bitwise operators (^ and ~)
      const ch = source[pos];
      if (lexerVocab.isBitwiseDisallowed(cu) === 1) {
        diag(
          "FUNGI-PARSE-001",
          "UNEXPECTED_TOKEN",
          `Bitwise operator '${ch}' is not a Galerina operator — bit-level operations (XOR/shift/NOT) live in the engine/extension layer, not in .fungi (the crypto-on-core boundary).`,
          startLine,
          startCol,
          ".fungi has arithmetic (+ - * / %), comparison, and logical (and / or) operators only — move bit-twiddling into a governed engine extension.",
        );
        advance();
        continue;
      }

      // Unknown character
      diag(
        "FUNGI-PARSE-001",
        "UNEXPECTED_TOKEN",
        `Unexpected character: '${ch}' (U+${ch.codePointAt(0)?.toString(16).toUpperCase().padStart(4, "0")}).`,
        startLine,
        startCol,
      );
      advance();
    }

    // EOF sentinel
    emitLineTooLong(line, pos - lineStartPos);
    emitToken({
      kind: "eof",
      kindId: TokenKindId.Eof,
      value: "",
      line,
      column: col,
      endLine: line,
      endColumn: col,
      start: pos,
      end: pos,
    });

    return { tokens, diagnostics };
  });
}
