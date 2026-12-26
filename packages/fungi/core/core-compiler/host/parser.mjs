// =============================================================================
// Galerina Phase 4 — Recursive Descent Parser
//
// Parses Galerina .fungi source text into an AstNode tree.
// Grammar: ../ZTF-Knowledge-Bases/phase-4-parser-ast-plan.md
//
// Entry point: parseProgram(source, file)
//
// AstNodeKind values mirror @galerina/core — structurally compatible.
// FlowDeclarationMetadata mirrors @galerina/core FlowDeclarationMetadata.
// =============================================================================
// parser.mjs - Zero-import .fungi/WASM-backed Galerina Recursive Descent Parser (Stage 2 Slice 3).
// All @version header validation, Pratt operator precedence/associativity, NodeFlags bitmask algebra,
// safety ceilings (expr depth, record fields, requirement constraints, typeRef bounds),
// builtin generic arity/argument-kind classification, and grammar vocabulary tables execute in
// compiler_parser_policy.wasm with linear-memory zero-scrubbing in finally.
// Lexing is delegated to Slice 1 WASM-backed ./lexer.mjs.
// Pure zero-trust host adapter: no regexes, no internal Set/Map, no legacy TS imports.
import { lex } from "./lexer.mjs";
import { createContractRequirementReader } from "../../contract-requirements/host/index.mjs";
import { createRequestParameterReader } from "../../request-parameters/host/index.mjs";
import { createResponseContractReader } from "../../response-contract/host/index.mjs";
import { createNestedContractReader } from "../../nested-contract/host/index.mjs";
import { createContractSectionContentReader } from "../../contract-section-content/host/index.mjs";
import { createAccessSecretsContractReader } from "../../access-secrets-contract/host/index.mjs";
import { findUnscopedAccess } from "../../module-access-scope/host/index.mjs";
import { createContractDeclarationReader } from "../../contract-declaration/host/index.mjs";
import { createContractSubblockIntegrityReader } from "../../contract-subblock-integrity/host/index.mjs";
import { createTypeAssumptionIntegrityReader, isTypeComment } from "../../type-assumption-integrity/host/index.mjs";
import { createRecordEnumIntegrityReader } from "../../record-enum-integrity/host/index.mjs";
import { findGenericArityErrors } from "../../type-assumption-integrity/host/index.mjs";
import { readApiDeclaration, refuseGovernanceDeclaration } from "../../api-declaration-integrity/host/index.mjs";
import { parserPolicy, withStagedUtf16 } from "./_k3.mjs";

export const FUNGI_REQUIREMENT_001 = Object.freeze({
  code: "FUNGI-REQUIREMENT-001",
  name: "EMPTY_REQUIREMENT",
  severity: "error",
  message: "requirement must contain at least one constraint.",
  suggestedFix: "Add at least one Bool or Verdict constraint.",
});
export const FUNGI_REQUIREMENT_005 = Object.freeze({
  code: "FUNGI-REQUIREMENT-005",
  name: "CONSTRAINT_CEILING",
  severity: "error",
  message: "requirement exceeds the maximum of 64 constraints.",
  suggestedFix: "Split the policy into bounded requirement expressions of at most 64 constraints.",
});
export const FUNGI_REQUIREMENT_006 = Object.freeze({
  code: "FUNGI-REQUIREMENT-006",
  name: "NON_EXHAUSTIVE_REQUIRE",
  severity: "error",
  message: "require must contain exactly one deny handler and exactly one ambig handler.",
  suggestedFix: "Add one deny handler and one ambig handler; remove duplicates.",
});
export const FUNGI_REQUIREMENT_008 = Object.freeze({
  code: "FUNGI-REQUIREMENT-008",
  name: "NESTED_REQUIREMENT",
  severity: "error",
  message: "version 1 does not permit nested requirement expressions.",
  suggestedFix: "Flatten the nested constraints into one bounded requirement expression.",
});

const GENERIC_ARG_KIND_NAMES = Object.freeze([undefined, "type", "tag", "shape", "dim"]);

export function genericArgumentKind(base, index) {
  if (typeof base !== "string" || !Number.isInteger(index) || index < 0) return undefined;
  const genericId = base.length >= 3 && base.length <= 12
    ? withStagedUtf16(parserPolicy, base, (n) => parserPolicy.builtinGenericIdUtf16(0, n))
    : 0;
  const kindId = parserPolicy.builtinGenericArgKind(genericId, index);
  return GENERIC_ARG_KIND_NAMES[kindId];
}

function wasmInfixEntry(op) {
  if (typeof op !== "string" || op.length < 1 || op.length > 2) return undefined;
  const precedence = withStagedUtf16(parserPolicy, op, (n) => parserPolicy.infixOperatorPrecedenceUtf16(0, n));
  if (precedence <= 0) return undefined;
  const assoc = parserPolicy.infixOperatorAssociativity(precedence);
  return { precedence, associativity: assoc === 1 ? "left" : "right" };
}

function wasmClassifySecureFloor(name) {
  if (typeof name !== "string" || name.length < 7 || name.length > 13) return 0;
  return withStagedUtf16(parserPolicy, name, (n) => parserPolicy.classifySecureFloorUtf16(0, n));
}

function wasmIsDurationSuffix(text) {
  if (typeof text !== "string" || text.length < 1 || text.length > 4) return false;
  return withStagedUtf16(parserPolicy, text, (n) => parserPolicy.isDurationSuffixUtf16(0, n)) === 1;
}

function wasmClassifyHintDirective(text) {
  if (typeof text !== "string" || text.length < 4 || text.length > 8) return 0;
  return withStagedUtf16(parserPolicy, text, (n) => parserPolicy.classifyHintDirectiveUtf16(0, n));
}

function wasmIsPostfixValueState(text) {
  if (typeof text !== "string" || text.length < 4 || text.length > 11) return false;
  return withStagedUtf16(parserPolicy, text, (n) => parserPolicy.isPostfixValueStateUtf16(0, n)) === 1;
}

function wasmIsContractSection(text) {
  if (typeof text !== "string" || text.length < 2 || text.length > 13) return false;
  return withStagedUtf16(parserPolicy, text, (n) => parserPolicy.isContractSectionUtf16(0, n)) === 1;
}

function wasmTopLevelBoundaryMask(text) {
  if (typeof text !== "string" || text.length < 2 || text.length > 10) return 0;
  return withStagedUtf16(parserPolicy, text, (n) => parserPolicy.classifyTopLevelBoundaryUtf16(0, n));
}

function wasmScanVersionHeader(firstLineSlice) {
  if (typeof firstLineSlice !== "string" || firstLineSlice.length === 0) return 0;
  return withStagedUtf16(parserPolicy, firstLineSlice, (n) => parserPolicy.scanVersionHeaderLine(n));
}

function stripEdgeQuotes(v) {
  let out = v;
  if (out.length > 0 && out.charCodeAt(0) === 34) out = out.slice(1);
  if (out.length > 0 && out.charCodeAt(out.length - 1) === 34) out = out.slice(0, -1);
  return out;
}

function createPlainSet() {
  const table = Object.create(null);
  return {
    has(k) { return Object.prototype.hasOwnProperty.call(table, k); },
    add(k) { table[k] = true; return this; },
  };
}

function createPlainMap() {
  const table = Object.create(null);
  return {
    has(k) { return Object.prototype.hasOwnProperty.call(table, k); },
    get(k) { return Object.prototype.hasOwnProperty.call(table, k) ? table[k] : undefined; },
    set(k, v) { table[k] = v; return this; },
  };
}
/** Oldest `.fungi` language version this compiler still accepts (anti-downgrade floor, A4). */
export const FUNGI_MIN_SUPPORTED_VERSION = parserPolicy.fungiMinSupportedVersion();
/** Newest `.fungi` language version this compiler understands (unknown-future ⇒ reject, BK-4). */
export const FUNGI_CURRENT_VERSION = parserPolicy.fungiCurrentVersion();
// INFIX_OPERATOR_TABLE lives in compiler_parser_policy.wasm (wasmInfixEntry)
// ---------------------------------------------------------------------------
// NodeFlags — structural bitmask attached to flow/fn AST nodes
//
// Purpose: let downstream passes (SemanticGraph, ExecutionPlanner, Backend)
//   skip costly re-analysis. Flags are structural-only and hardware-neutral:
//   the backend decides what TensorCandidate means for GPU vs NPU vs Photonic.
//
// Rule: parser sets flags; compiler/SemanticGraph validates compatibility.
//   FUNGI-COMPUTE-001 (incompatible pattern for compute target) is a compiler
//   diagnostic, NOT a parser diagnostic.
// ---------------------------------------------------------------------------
export const NodeFlags = {
    None: 0,
    HasContract: 1 << 0, // flow declares a contract { } block
    HasEffects: 1 << 1, // flow declares at least one effect
    HasCompute: 1 << 2, // flow declares a compute { } or prefer [...] block
    TensorCandidate: 1 << 3, // flow has Tensor<> in params or return type
    ReadonlyInputs: 1 << 4, // all parameters are readonly-qualified
    IsPure: 1 << 5, // flow qualifier is "pure"
    IsSecure: 1 << 6, // flow qualifier is "secure"
    HasPrivacy: 1 << 7, // flow contract declares a privacy block
};
// ---------------------------------------------------------------------------
// AST node factory
//
// Creates AstNode objects with a consistent property layout (kind, location,
// value, children, readableForm, flags) so all instances share the same V8
// hidden class. Use for all new node construction; retrofit existing inline
// literals opportunistically.
//
// flags defaults to 0 (NodeFlags.None) and is omitted from the object when 0,
// preserving the existing shape for nodes that carry no flags.
// ---------------------------------------------------------------------------
function makeNode(kind, location, value = "", children = [], readableForm = "", flags = 0) {
    if (flags !== 0) {
        return { kind, location, value, children, readableForm, flags };
    }
    return { kind, location, value, children, readableForm };
}
// ---------------------------------------------------------------------------
// Parser
// ---------------------------------------------------------------------------
/** FUNGI-PARSE-DEPTH-001: the maximum recursive-descent expression-nesting depth. Real code never approaches
 *  this (deeply-nested expressions are rare beyond ~20); the guard exists so an adversarial deeply-nested .fungi
 *  (e.g. ~1600 nested parens / arrays, ~3 KB) cannot overflow the host JS stack and crash the compiler with an
 *  uncaught RangeError BEFORE any governance/admission runs. Mirrors the lexer's FUNGI-LEX-001 generic-nesting
 *  guard. 256 leaves wide headroom for legit code while staying far under the host stack ceiling for the parser
 *  AND every downstream AST walker (type-checker / verifier / interpreter), which then recurse over an AST whose
 *  depth this bounds. */
const MAX_EXPR_DEPTH = parserPolicy.maxExprDepth();
/** Maximum number of fields retained by one record declaration or literal.
 *
 * The tracked corpus currently peaks at 32 fields. A ceiling of 64 preserves
 * 2x measured headroom while bounding declaration harvest and literal
 * admission to O(d + c). The independent SLIDE record ABI remains the narrower
 * eight-field profile; this parser ceiling does not widen that authority. */
export const MAX_RECORD_FIELDS = parserPolicy.maxRecordFields();
export const MAX_REQUIREMENT_CONSTRAINTS = parserPolicy.maxRequirementConstraints();
/** Thrown by the depth guard to unwind the recursion to parseProgram's per-declaration catch — fail-closed,
 *  never a host crash. The FUNGI-PARSE-DEPTH-001 diagnostic is recorded before the throw. */
class ParseAborted extends Error {
}
/** Read only the tokens already consumed by parseTypeRef, never its cooked value. */
function typeStructureFromTokens(input) {
    const invalid = { kind: "invalid" };
    if (parserPolicy.typeRefTokenLengthGateK3(input.length) !== 1)
        return invalid;
    const tokens = input.filter(t => t.kind !== "newline");
    const isSymbol = (i, value) => (tokens[i]?.kind === "operator" || tokens[i]?.kind === "symbol") && tokens[i]?.value === value;
    const read = (start, end, depth) => {
        if (parserPolicy.typeRefDepthGateK3(depth) !== 1 || start >= end)
            return invalid;
        let pos = start;
        let name = tokens[pos];
        if (name?.kind !== "identifier" && name?.kind !== "keyword")
            return invalid;
        if (name.value === "protected" || name.value === "redacted")
            name = tokens[++pos];
        if (name?.kind !== "identifier" && name?.kind !== "keyword")
            return invalid;
        pos++;
        if (pos === end)
            return { kind: "type", name: name.value, generic: false, args: [] };
        if (!isSymbol(pos, "<") || !isSymbol(end - 1, ">"))
            return invalid;
        const args = [];
        const brackets = [];
        let argStart = ++pos;
        const append = (argEnd) => {
            if (argStart === argEnd) {
                args.push(invalid);
                return;
            }
            const role = genericArgumentKind(name.value, args.length);
            args.push(role !== undefined && role !== "type"
                ? { kind: "payload" }
                : read(argStart, argEnd, depth + 1));
        };
        for (; pos < end - 1; pos++) {
            // Strings/chars/numbers are indivisible, even if their cooked value is a delimiter.
            const token = tokens[pos];
            if (token?.kind !== "operator" && token?.kind !== "symbol")
                continue;
            if (token.value === "<" || token.value === "[")
                brackets.push(token.value);
            else if (token.value === ">" || token.value === "]") {
                if (brackets.pop() !== (token.value === ">" ? "<" : "["))
                    return invalid;
            }
            else if (token.value === "," && brackets.length === 0) {
                append(pos);
                argStart = pos + 1;
            }
        }
        if (brackets.length !== 0)
            return invalid;
        append(end - 1);
        if (args.some(arg => arg.kind === "invalid"))
            return invalid;
        return { kind: "type", name: name.value, generic: true, args };
    };
    return read(0, tokens.length, 0);
}
class Parser {
    tokens;
    file;
    pos = 0;
    /** Current recursive-descent expression-nesting depth (FUNGI-PARSE-DEPTH-001 stack-exhaustion guard). */
    exprDepth = 0;
    /** Nested requirement blocks are refused and never become authorizing requirementExpr nodes. */
    requirementDepth = 0;
    /** Prevent the following require-handler block from being consumed as a named record constructor. */
    parsingRequireSubject = false;
    diagnostics = [];
    /** One diagnostic per over-ceiling field array; surplus fields are parsed
     * for recovery but never retained in the authorizing AST. */
    recordFieldCeilingReported = new WeakSet();
    flows = [];
    /** Flagship (0119 item 2): `where <k3-expr>` three-valued admission predicates parsed on parameters
     *  are stashed here by parseParam and DRAINED by the enclosing parseParamList caller into a flow-level
     *  `paramAdmissionDecl` sibling clause (carry B′), so `paramDecl` stays byte-identical for its many
     *  consumers. Reset at the start of every parseParamList, so no admission leaks between declarations. */
    pendingParamAdmissions = [];
    constructor(tokens, file) {
        this.tokens = tokens;
        this.file = file;
    }
    appendRecordField(fields, field, subject) {
        if (parserPolicy.recordFieldCountGateK3(fields.length + 1) === 1) {
            fields.push(field);
            return;
        }
        if (this.recordFieldCeilingReported.has(fields))
            return;
        this.recordFieldCeilingReported.add(fields);
        this.emit("FUNGI-PARSE-008", "RECORD_FIELD_CEILING", `${subject} exceeds the maximum of ${MAX_RECORD_FIELDS} fields; surplus fields are non-authorizing.`, field.location ?? this.loc(), `Split the record into bounded components of at most ${MAX_RECORD_FIELDS} fields.`);
    }
    parse() {
        const program = this.parseProgram();
        return {
            ast: program,
            diagnostics: [...this.diagnostics],
            flows: [...this.flows],
        };
    }
    // ── Top-level ─────────────────────────────────────────────────────────────
    parseProgram() {
        const children = [];
        const loc = this.loc();
        while (!this.isEof()) {
            this.skipNewlines();
            if (this.isEof())
                break;
            let decl;
            try {
                decl = this.parseDeclaration();
            }
            catch (e) {
                // The FUNGI-PARSE-DEPTH-001 guard (or a similar fail-closed abort) unwound this declaration's parse to
                // avoid a host-stack overflow; the diagnostic is already recorded. Stop parsing — the file has already
                // failed, so emit the partial (valid) program collected so far and let check/build reject on the error.
                if (e instanceof ParseAborted)
                    break;
                throw e;
            }
            if (decl !== undefined) {
                children.push(decl);
            }
        }
        const program = { kind: "program", location: loc, children };
        for (const node of findUnscopedAccess(program)) {
            this.emit("FUNGI-CONTRACT-028", "ACCESS_SCOPE_REFUSED",
                "Access declarations are only documented for flows and plugin import contracts; module-level or otherwise unscoped access is refused.",
                node.location ?? loc,
                "Move the access block to the flow whose capabilities it restricts.");
        }
        return program;
    }
    parseDeclaration() {
        const tok = this.current();
        // S7-R2: contextual `linear type Name` (closure item 1414-LEASE). `linear` stays an ordinary identifier elsewhere.
        if (tok.kind === "identifier" && tok.value === "linear" && this.peek(1).kind === "keyword" && this.peek(1).value === "type") {
            return this.parseLinearTypeDecl();
        }
        if (tok.kind === "keyword") {
            switch (tok.value) {
                case "import": return this.parseImportStatement();
                case "type": return this.parseTypeDecl();
                case "record": return this.parseRecordDecl();
                case "enum": return this.parseEnumDecl();
                case "flow": return this.parseFlowDecl("flow");
                case "secure": return this.parseSecureOrPureFlow();
                case "pure": return this.parsePureFlow();
                case "guarded": return this.parseGuardedFlow();
                case "governed": return this.parseGovernedFlow();
                case "intent": return this.parseIntentDecl();
                case "governance": return this.parseGenericBlock("governanceDecl");
                case "api": return this.parseGenericBlock("apiDecl");
                case "authority": return this.parseAuthorityBlock();
                case "access": return this.parseAccessBlock();
                case "policy": return this.parsePolicyBlock();
                case "static": return this.parseStaticDecl();
                case "bitfield": return this.parseBitfieldDecl();
                case "gate": return this.parseGateBlock();
                case "compute": return this.parseComputeTarget();
                case "prefer": return this.parsePreferHint();
                case "route": return this.parseRouteDecl();
                case "contract": {
                    // contract set Name { } — reusable contract template (peek at next token)
                    // contract { } — flow-attached contract block
                    const nextTok = this.peek(1);
                    if ((nextTok.kind === "identifier" || nextTok.kind === "keyword") && nextTok.value === "set") {
                        return this.parseContractSetDecl();
                    }
                    return this.parseContractDecl();
                }
                case "event": return this.parseEventDecl();
                case "resource": return this.parseResourceDecl();
                case "hallmark": return this.parseHallmarkDecl();
                case "vault": return this.parseVaultDecl();
                case "let": {
                    // FUNGI-SYNTAX-006: let at top level is not allowed
                    this.emit("FUNGI-SYNTAX-006", "LET_AT_TOP_LEVEL", `Top-level 'let' bindings are not allowed — a binding lives inside a flow. Move it into a flow body.`, this.loc(), `Move into a flow: pure flow example() -> Void { let ... }`);
                    this.skipTopLevelStatement();
                    return undefined;
                }
                case "mut": {
                    // FUNGI-SYNTAX-007: mut at top level is not allowed
                    this.emit("FUNGI-SYNTAX-007", "MUT_AT_TOP_LEVEL", `Top-level 'mut' bindings are not allowed. Mutable state must be flow-local.`, this.loc(), `Move into a flow: guarded flow name(...) { mut ... }`);
                    this.skipTopLevelStatement();
                    return undefined;
                }
                case "readonly": {
                    // FUNGI-SYNTAX-006 variant: readonly at top level is not allowed as an executable binding
                    this.emit("FUNGI-SYNTAX-006", "LET_AT_TOP_LEVEL", `Top-level 'readonly' bindings are not allowed. Move inside a flow.`, this.loc());
                    this.skipTopLevelStatement();
                    return undefined;
                }
                // FUNGI-SYNTAX-LEGACY-002: deprecated flow qualifiers — emit advisory, fall through to flow parse
                case "safe": {
                    const legacyQual = tok.value;
                    const nextPeek = this.peek(1);
                    if (nextPeek.kind === "keyword" && nextPeek.value === "flow") {
                        // `safe flow` — emit advisory and parse as `flow`
                        this.emitWarning("FUNGI-SYNTAX-LEGACY-002", "LegacyFlowQualifier", `'${legacyQual} flow' is a legacy qualifier. Use 'guarded flow' (for '${legacyQual} flow'). This will become an error in a future version.`, this.loc(), `Replace '${legacyQual} flow' with 'guarded flow'.`);
                        this.advance(); // consume the legacy qualifier, leave "flow" for parseFlowDecl
                        return this.parseFlowDecl("flow");
                    }
                    // Not followed by "flow" — fall through to unsafe handling
                    this.emitUnexpected(`Unexpected '${legacyQual}' at top level.`);
                    this.skipTopLevelStatement();
                    return undefined;
                }
                // `guard Name { ... }` — v2.2 canonical domain ceiling declaration
                // `guard flow ...`     — legacy flow qualifier (emit advisory, fall through)
                case "guard": {
                    const nextPeek = this.peek(1);
                    if (nextPeek.kind === "keyword" && nextPeek.value === "flow") {
                        // `guard flow` — legacy qualifier; emit advisory and parse as `flow`
                        this.emitWarning("FUNGI-SYNTAX-LEGACY-002", "LegacyFlowQualifier", `'guard flow' is a legacy qualifier. Use 'guarded flow'. This will become an error in a future version.`, this.loc(), `Replace 'guard flow' with 'guarded flow'.`);
                        this.advance(); // consume "guard", leave "flow" for parseFlowDecl
                        return this.parseFlowDecl("flow");
                    }
                    // Otherwise: `guard Name { ... }` — domain ceiling declaration
                    return this.parseGuardDecl();
                }
                case "unsafe": {
                    // FUNGI-SYNTAX-008: unsafe let at top level — boundary data must be flow-owned
                    const peek = this.peek(1);
                    if (peek.kind === "keyword" && (peek.value === "let" || peek.value === "mut")) {
                        this.emit("FUNGI-SYNTAX-008", "UNSAFE_LET_AT_TOP_LEVEL", `'unsafe let' is only allowed inside a secure flow. Boundary data must be owned by a governed flow.`, this.loc(), `Move into a secure flow: secure flow name(readonly request: Request) { unsafe let ... }`);
                    }
                    else {
                        this.emitUnexpected(`Unexpected 'unsafe' at top level.`);
                    }
                    this.skipTopLevelStatement();
                    return undefined;
                }
                case "emit": {
                    // FUNGI-SYNTAX-009: emit at top level is not allowed
                    this.emit("FUNGI-SYNTAX-009", "EMIT_AT_TOP_LEVEL", `Events may only be emitted inside flows. Declare events globally, emit them inside governed execution.`, this.loc());
                    this.skipTopLevelStatement();
                    return undefined;
                }
                case "fn": {
                    // fn at top level is a compiler error — fn is only valid inside a flow body
                    this.emit("FUNGI-SYNTAX-005", "FN_AT_TOP_LEVEL", `Top-level fn declarations are not permitted. Use pure flow, guarded flow, or secure flow instead.`, this.loc(), `Replace with: pure flow ${this.peek(1)?.value ?? "name"}(...) -> ReturnType { ... }`);
                    // Skip fn body to recover
                    while (!this.isEof() && !this.currentIs("symbol", "{"))
                        this.advance();
                    if (this.currentIs("symbol", "{"))
                        this.skipBalancedBraces();
                    return undefined;
                }
                case "match":
                case "if":
                case "unless":
                case "while":
                case "for":
                case "return": {
                    // Statement keywords at top level — pedagogical snippets.
                    // Emit ONE error then skip the entire statement (including block body).
                    this.emitUnexpected(`Unexpected keyword "${tok.value}" at top level.`);
                    // Skip to the opening brace (if any), then skip the balanced block.
                    while (!this.isEof() && !this.currentIs("symbol", "{") && this.current().kind !== "newline") {
                        this.advance();
                    }
                    if (this.currentIs("symbol", "{"))
                        this.skipBalancedBraces();
                    return undefined;
                }
                // Skip unknown keywords at top level
                default:
                    this.emitUnexpected(`Unexpected keyword "${tok.value}" at top level.`);
                    this.skipToNextDeclaration();
                    return undefined;
            }
        }
        if (tok.kind === "newline") {
            this.advance();
            return undefined;
        }
        // Unknown token at top level — could be a top-level expression statement
        // (e.g. a bare function call like AuditLog.write({...}) in a pedagogical snippet).
        // Emit ONE error then skip the whole statement to avoid cascading PARSE-001s.
        this.emitUnexpected(`Unexpected token "${tok.value}" at top level.`);
        this.skipTopLevelStatement();
        return undefined;
    }
    // ── Flow declarations ─────────────────────────────────────────────────────
    /**
     * Parses a plain `flow name(params) -> ret [effects [...]] { body }`.
     * `qualifier` is "flow" | "secure" | "pure" | "guarded" (caller has consumed the qualifier).
     */
    parseFlowDecl(qualifier) {
        const loc = this.loc();
        const kind = qualifier === "secure" ? "secureFlowDecl"
            : qualifier === "pure" ? "pureFlowDecl"
                : qualifier === "guarded" ? "guardedFlowDecl"
                    : "flowDecl";
        // Consume "flow" keyword
        this.expect("keyword", "flow");
        // Flow name
        const nameTok = this.expect("identifier");
        const name = nameTok?.value ?? "<unknown>";
        // Parameters
        this.expect("symbol", "(");
        const params = this.parseParamList();
        // Flagship (0119 item 2): drain any `where` param admissions into a flow-level sibling clause
        // (carry B′) — hoisted off the params so paramDecl stays byte-identical for its consumers.
        const admissionEntries = this.pendingParamAdmissions.map((a) => ({
            kind: "admissionEntry",
            value: a.name,
            location: loc,
            children: [a.predicate],
        }));
        this.pendingParamAdmissions = [];
        this.expect("symbol", ")");
        // Return type — dual syntax (v1-current supports both):
        //   `->`  canonical form:      `pure flow add(a: Int, b: Int) -> Int`
        //   `:`   TS-readable proposal: `pure flow add(a: Int, b: Int): Int`
        // Allow the return type separator on the next line.
        this.skipNewlines();
        if (this.currentIs("symbol", ":")) {
            // proposal/vNext colon form — accepted, no diagnostic yet
            this.advance();
        }
        else {
            this.expect("operator", "->");
        }
        const retTypeNode = this.parseTypeRef();
        const returnType = retTypeNode.value ?? "";
        // Optional `decreases <metric>` termination annotation.
        // Appears on the same line immediately after the return type:
        //   pure flow countdown(n: Int) -> Int decreases n { ... }
        //   secure flow process(m: Int, n: Int) -> Bool decreases (m - n) { ... }
        let decreasesMetric;
        {
            // Peek at the next non-newline token without consuming newlines yet.
            // `decreases` is not a keyword — it is an identifier.
            // Only treat it as a decreases annotation when it appears on the same
            // logical line as the return type (i.e. before the first newline).
            const nextTok = this.current();
            if (nextTok.kind === "identifier" && nextTok.value === "decreases") {
                this.advance(); // consume "decreases"
                // Collect the metric: either a parenthesised expression or an identifier.
                if (this.currentIs("symbol", "(")) {
                    // Parenthesised metric: (m - n)
                    let depth = 0;
                    const metricParts = [];
                    while (!this.isEof()) {
                        const t = this.current();
                        if (t.kind === "symbol" && t.value === "(") {
                            depth++;
                            metricParts.push("(");
                            this.advance();
                        }
                        else if (t.kind === "symbol" && t.value === ")") {
                            depth--;
                            metricParts.push(")");
                            this.advance();
                            if (depth <= 0)
                                break;
                        }
                        else if (t.kind === "newline")
                            break;
                        else {
                            metricParts.push(t.value);
                            this.advance();
                        }
                    }
                    decreasesMetric = metricParts.join(" ").trim();
                }
                else {
                    // Simple identifier metric
                    const metTok = this.current();
                    if (metTok.kind === "identifier" || metTok.kind === "keyword") {
                        decreasesMetric = metTok.value;
                        this.advance();
                    }
                }
            }
        }
        // Optional effects declaration on the next line(s)
        this.skipNewlines();
        let effectsNode;
        let effectNames = [];
        if (this.currentIs("keyword", "with") && this.peek(1).kind === "keyword" && this.peek(1).value === "effects") {
            // FUNGI-SYNTAX-LEGACY-001: 'with effects [...]' was removed in v1-current.
            // Hard error: use 'contract { effects { ... } }' instead.
            this.emit("FUNGI-SYNTAX-LEGACY-001", "LEGACY_EFFECTS_SYNTAX", "'with effects [...]' was removed. Use 'contract { effects { ... } }' instead.", this.loc(), "Replace 'with effects [database.write]' with:\n  contract {\n    effects {\n      database.write\n    }\n  }");
            this.advance(); // consume "with"
            const result = this.parseEffectsDecl();
            effectsNode = result.node;
            effectNames = result.names;
        }
        else if (this.currentIs("keyword", "effects")) {
            const result = this.parseEffectsDecl();
            effectsNode = result.node;
            effectNames = result.names;
        }
        // Optional governance/runtime clauses before the body.
        const flowClauses = [];
        // Flagship: the drained param admissions become one sibling clause (peer of contractDecl). The
        // interpreter enforces each entry's predicate as a Verdict-ALLOW-only entry gate; a flow carrying
        // admissions is excluded from the fast execution tiers (like invariant-bearing flows) so the gate
        // is never bypassed.
        if (admissionEntries.length > 0) {
            flowClauses.push({ kind: "paramAdmissionDecl", location: loc, children: admissionEntries });
        }
        while (true) {
            this.skipNewlines();
            if (this.currentIs("keyword", "intent")) {
                flowClauses.push(this.parseIntentDecl());
                continue;
            }
            if (this.currentIs("keyword", "compute")) {
                flowClauses.push(this.parseComputeTarget());
                continue;
            }
            if (this.currentIs("keyword", "contract")) {
                flowClauses.push(this.parseContractDecl());
                continue;
            }
            if (this.currentIs("keyword", "prefer")) {
                flowClauses.push(this.parsePreferHint());
                continue;
            }
            // `with effects [...]` may also appear AFTER the contract block
            if (this.currentIs("keyword", "with") && this.peek(1).kind === "keyword" && this.peek(1).value === "effects") {
                if (effectsNode === undefined) {
                    this.emitWarning("FUNGI-SYNTAX-LEGACY-001", "LEGACY_EFFECTS_SYNTAX", "'with effects [...]' is legacy syntax. Use 'contract { effects { ... } }' instead.", this.loc(), "Replace 'with effects [database.write]' with:\n  contract {\n    effects {\n      database.write\n    }\n  }");
                    this.advance(); // consume "with"
                    const result = this.parseEffectsDecl();
                    effectsNode = result.node;
                    effectNames = result.names;
                }
                else {
                    // Duplicate effects clause — skip it gracefully
                    this.advance();
                    this.advance();
                    while (!this.currentIs("symbol", "]") && !this.isEof())
                        this.advance();
                    if (this.currentIs("symbol", "]"))
                        this.advance();
                }
                continue;
            }
            // `with compute target <kind> { ... }` — shorthand for inline compute hint
            if (this.currentIs("keyword", "with") &&
                this.peek(1).kind === "keyword" && this.peek(1).value === "compute") {
                this.advance(); // consume "with"
                flowClauses.push(this.parseComputeTarget());
                continue;
            }
            // `authority { ... }` — governance authority block (post-v1); parse structurally
            if (this.currentIs("keyword", "authority")) {
                flowClauses.push(this.parseAuthorityBlock());
                continue;
            }
            // `access { ... }` — capability negotiation block at the flow boundary (v2.1 spec)
            // Declares: purpose, allow X to "action", deny Y, require effect.name
            // Replaces the deprecated inline `policy {}` block between contract and body.
            // Represents the ACTIVE NEGOTIATION of rights at the call boundary —
            // distinct from `contract {}` (static governance declarations).
            if (this.currentIs("keyword", "access") || this.currentIs("identifier", "access")) {
                flowClauses.push(this.parseAccessBlock());
                continue;
            }
            // `policy { ... }` — DEPRECATED alias for `access {}` (v2.1: policy keyword reserved)
            // Will emit FUNGI-SYNTAX-LEGACY-003 advisory in a future version.
            // For now: silently accept and delegate to parsePolicyBlock().
            if (this.currentIs("keyword", "policy")) {
                flowClauses.push(this.parsePolicyBlock()); // existing handler, kept for compat
                continue;
            }
            // Bare `effects [...]` after contract block
            if (this.currentIs("keyword", "effects") && effectsNode === undefined) {
                const result = this.parseEffectsDecl();
                effectsNode = result.node;
                effectNames = result.names;
                continue;
            }
            break;
        }
        // Body block — supports TWO styles:
        //   Classic (external contract before body):  `flow f(): T  contract { ... }  { body }`
        //   Modern (inline contract first in body):   `flow f(): T { contract { ... }  body }`
        // Both produce identical AST. The inline style makes flows self-contained.
        this.skipNewlines();
        const body = this.parseBlock();
        // Hoist any contractDecl that appeared as the first statement in the body (inline style).
        // parseBlock() treats it as a statement — we lift it out to flowClauses so the rest of
        // the flow parsing pipeline (effects extraction, meta building) sees it normally.
        if (body.kind === "block") {
            const bodyChildren = body.children ?? [];
            const inlineIdx = bodyChildren.findIndex(c => c.kind === "contractDecl");
            if (inlineIdx >= 0) {
                const [inlineContract] = bodyChildren.splice(inlineIdx, 1);
                if (inlineContract !== undefined && !flowClauses.some(c => c.kind === "contractDecl")) {
                    flowClauses.push(inlineContract);
                }
            }
        }
        // If no inline effects were declared, check the contract block's effects sub-section.
        // (canonical contract style: `contract { effects { database.write audit.write } }`)
        // parseContractSubBlock("effects") returns:
        //   { kind: "identifier", value: "effects:block", children: [{ value: "effect:<name>" }...] }
        // when braces are present, or "effects:" (no-brace) when absent.
        if (effectNames.length === 0) {
            for (const clause of flowClauses) {
                if (clause.kind !== "contractDecl")
                    continue;
                const effectsSubBlock = (clause.children ?? []).find(// perf-allow: loop-array-find — bounded N over a contractDecl's children (effects sub-block lookup)
                (c) => c.kind === "identifier" && typeof c.value === "string" &&
                    (c.value === "effects:block" || c.value === "effects:"));
                if (effectsSubBlock !== undefined) {
                    for (const effectChild of effectsSubBlock.children ?? []) {
                        if (effectChild.kind === "identifier" && typeof effectChild.value === "string" && effectChild.value.startsWith("effect:")) {
                            effectNames.push(effectChild.value.slice("effect:".length));
                        }
                    }
                }
            }
        }
        // Extract metadata
        const meta = {
            name,
            qualifier,
            params: params.map((p) => p.value ?? ""),
            returnType,
            declaredEffects: effectNames,
            location: loc,
            ...(decreasesMetric !== undefined ? { decreasesMetric } : {}),
        };
        this.flows.push(meta);
        const children = [
            ...params,
            retTypeNode,
            ...(effectsNode !== undefined ? [effectsNode] : []),
            ...flowClauses,
            body,
        ];
        // Compute structural NodeFlags for downstream passes.
        // Flags are hardware-neutral: TensorCandidate does not imply a target —
        // the backend (SemanticGraph → ExecutionPlanner) maps that later.
        const contractNode = flowClauses.find((c) => c.kind === "contractDecl");
        const hasContractFlag = contractNode !== undefined;
        // HasCompute: explicit compute { } block OR prefer [...] hint
        const hasComputeFlag = flowClauses.some((c) => c.kind === "computeTargetBlock" || c.kind === "preferHint");
        const hasEffectsFlag = effectNames.length > 0;
        const tensorCandidate = returnType.includes("Tensor") ||
            params.some((p) => (p.value ?? "").includes("Tensor"));
        const readonlyInputs = params.length > 0 &&
            params.every((p) => (p.value ?? "").startsWith("readonly "));
        // HasPrivacy: contract block contains a privacy sub-block
        const hasPrivacyFlag = hasContractFlag && (contractNode?.children ?? []).some((c) => c.kind === "identifier" &&
            (typeof c.value === "string") &&
            (c.value === "privacy:block" || c.value.startsWith("privacy:")));
        const flags = parserPolicy.nodeFlagsCompute(
            hasContractFlag ? 1 : 0,
            hasEffectsFlag ? 1 : 0,
            hasComputeFlag ? 1 : 0,
            tensorCandidate ? 1 : 0,
            readonlyInputs ? 1 : 0,
            qualifier === "pure" ? 1 : 0,
            qualifier === "secure" ? 1 : 0,
            hasPrivacyFlag ? 1 : 0,
        );
        return { kind, value: name, location: loc, children, ...(flags !== 0 ? { flags } : {}) };
    }
    parseSecureOrPureFlow() {
        const loc = this.loc();
        this.advance(); // consume "secure"
        if (!this.currentIs("keyword", "flow")) {
            this.emit("FUNGI-PARSE-002", "EXPECTED_FLOW_KEYWORD", `Expected "flow" after "secure".`, loc, `Write: secure flow name(params) -> ReturnType { ... }`);
            // Try to recover by treating as plain flow if "flow" is next
        }
        return this.parseFlowDecl("secure");
    }
    parsePureFlow() {
        const loc = this.loc();
        this.advance(); // consume "pure"
        if (!this.currentIs("keyword", "flow")) {
            this.emit("FUNGI-PARSE-002", "EXPECTED_FLOW_KEYWORD", `Expected "flow" after "pure".`, loc, `Write: pure flow name(params) -> ReturnType { ... }`);
        }
        return this.parseFlowDecl("pure");
    }
    parseGuardedFlow() {
        const loc = this.loc();
        this.advance(); // consume "guarded"
        if (!this.currentIs("keyword", "flow")) {
            this.emit("FUNGI-PARSE-002", "EXPECTED_FLOW_KEYWORD", `Expected "flow" after "guarded".`, loc, `Write: guarded flow name(params) -> ReturnType with effects [...] { ... }`);
        }
        return this.parseFlowDecl("guarded");
    }
    /**
     * Parse: governed <floor_name> flow <name>(...) -> T contract { ... } { body }
     *
     * `governed` is a flow qualifier that declares which Tower floor this flow
     * is authorized to execute in. The compiler:
     *   1. Records the floor constraint in the manifest
     *   2. Emits a DAG_CHECK (bit 8 = dag_edge_valid) as a WAT comment placeholder
     *      (real enforcement is DRCM Phase 5 — DSS.wasm checks bit 8 at runtime)
     *
     * Valid floor names: floor_1, floor_2, floor_3, floor_4
     * Also accepts short names: execution, containment, proof, attestation
     *
     * Example:
     *   governed floor_3 flow verifyTransaction(tx: Transaction) -> Hash
     *   contract { intent "Verify tx in the Proof Zone" }
     *   { return tx.hash() }
     */
    parseGovernedFlow() {
        const loc = this.loc();
        this.advance(); // consume "governed"
        this.skipNewlines();
        // Parse floor name (optional — defaults to "floor_3" if omitted and "flow" follows).
        // The secure posture is deliberately a CLOSED extension: only the four
        // canonical floors admit `secure`; historical aliases and non-secure forms
        // retain their existing byte encoding and guarded posture.
        let floorName = "floor_3";
        let hasExplicitFloor = false;
        if (this.currentIs("keyword", "secure") || this.currentIs("identifier", "secure")
            || this.currentIs("keyword", "guarded") || this.currentIs("identifier", "guarded")
            || this.currentIs("keyword", "pure") || this.currentIs("identifier", "pure")) {
            return this.rejectMalformedGovernedFlow(loc, `A governed posture qualifier cannot appear before its floor.`);
        }
        if ((this.current().kind === "identifier" || this.current().kind === "keyword")
            && this.current().value !== "flow") {
            floorName = this.current().value;
            hasExplicitFloor = true;
            this.advance();
            this.skipNewlines();
        }
        if (wasmClassifySecureFloor(floorName) === 2) {
            return this.rejectMalformedGovernedFlow(loc, `The governed floor and secure posture must be separate tokens.`);
        }
        let qualifier = "guarded";
        if (this.currentIs("keyword", "secure") || this.currentIs("identifier", "secure")) {
            if (!hasExplicitFloor || wasmClassifySecureFloor(floorName) !== 1) {
                return this.rejectMalformedGovernedFlow(loc, `Secure governed flows require an explicit canonical floor_1, floor_2, floor_3, or floor_4.`);
            }
            qualifier = "secure";
            this.advance();
            this.skipNewlines();
        }
        // Expect exactly one "flow" keyword after the admitted prefix. This also
        // rejects repeated posture/floor tokens and concatenated secure forms
        // before parseFlowDecl can mint FlowMeta or an executable AST node.
        if (!this.currentIs("keyword", "flow") && !this.currentIs("identifier", "flow")) {
            return this.rejectMalformedGovernedFlow(loc, `Expected exactly "flow" after the governed floor and optional secure posture.`);
        }
        // Parse the actual flow only after the prefix is wholly admitted, then
        // attach floor metadata without changing the historical value encoding.
        const flowNode = this.parseFlowDecl(qualifier);
        // Re-tag as governedFlowDecl and encode floor in value:
        // value = "governed:<floorName>:<originalFlowName>"
        return {
            ...flowNode,
            kind: "governedFlowDecl",
            value: `governed:${floorName}:${flowNode.value ?? ""}`,
        };
    }
    /**
     * Refuse a malformed governed prefix and drain its declaration as recovery.
     * This helper never invokes parseFlowDecl, so malformed posture text cannot
     * create FlowMeta or a phantom executable flow. Balanced blocks are skipped
     * as opaque recovery units; once a full declaration block has been drained,
     * the next top-level declaration remains available to the outer parser.
     */
    rejectMalformedGovernedFlow(loc, detail) {
        this.emit("FUNGI-SYNTAX-012", "INVALID_GOVERNED_FLOW_POSTURE", `${detail} Governed secure syntax is: governed floor_1|floor_2|floor_3|floor_4 secure flow name(...).`, loc, `Write: governed floor_3 secure flow name(params) -> ReturnType { ... }`);
        let drainedBlock = false;
        // topLevelBoundaries lives in compiler_parser_policy.wasm
        while (!this.isEof()) {
            const tok = this.current();
            if (drainedBlock
                && tok.kind === "keyword"
                && (wasmTopLevelBoundaryMask(tok.value) & 2) !== 0
                && tok.column <= 1) {
                break;
            }
            if (tok.kind === "symbol" && tok.value === "{") {
                this.skipBalancedBraces();
                drainedBlock = true;
                continue;
            }
            this.advance();
        }
        return { kind: "identifier", value: "governed:error", location: loc };
    }
    // ── Parameters ────────────────────────────────────────────────────────────
    parseParamList() {
        const params = [];
        // Flagship: start each param-list clean so a `where` admission never leaks to a sibling declaration.
        // The enclosing parseFlowDecl / parseFnDecl DRAINS this.pendingParamAdmissions immediately after.
        this.pendingParamAdmissions = [];
        while (!this.currentIs("symbol", ")") && !this.isEof()) {
            this.skipNewlines();
            if (this.currentIs("symbol", ")"))
                break;
            const prevPos = this.pos;
            const param = this.parseParam();
            if (param !== undefined)
                params.push(param);
            // Safety guard: force progress if parseParam didn't consume any tokens
            // (prevents infinite loops when parseParam emits an error and returns undefined)
            if (this.pos === prevPos && !this.isEof()) {
                this.advance();
            }
            this.skipNewlines();
            if (this.currentIs("symbol", ",")) {
                this.advance(); // consume comma
            }
        }
        return params;
    }
    /**
     * Error recovery: after a malformed parameter, skip tokens up to the next ',' or ')'
     * (the parameter boundary), tracking `<>` generic depth so commas inside a generic type
     * don't end the skip early. Stops at a newline/EOF to avoid crossing the declaration.
     */
    skipMalformedParam() {
        let depth = 0;
        while (!this.isEof()) {
            const t = this.current();
            if (t.kind === "symbol" && t.value === "<")
                depth++;
            else if (t.kind === "symbol" && t.value === ">") {
                if (depth > 0)
                    depth--;
            }
            else if (depth === 0 && t.kind === "symbol" && (t.value === "," || t.value === ")"))
                break;
            else if (t.kind === "newline")
                break;
            this.advance();
        }
    }
    parseParam() {
        const loc = this.loc();
        // Optional leading qualifiers on parameters, in any order:
        //   readonly req: Request        — APU-shareable view
        //   tainted data: RequestPayload — untrusted input (34A): marks the param `unsafe` so the
        //                                  shipped FUNGI-VALUESTATE-003/004/005 governed-sink guards fire.
        // `tainted` closes the param-trusted-by-default fail-OPEN (0031) opt-in; bare params are unchanged.
        let isReadonly = false;
        let isTainted = false;
        for (;;) {
            if (this.currentIs("keyword", "readonly")) {
                isReadonly = true;
                this.advance();
                this.skipNewlines();
                continue;
            }
            if (this.currentIs("keyword", "tainted")) {
                isTainted = true;
                this.advance();
                this.skipNewlines();
                continue;
            }
            break;
        }
        const nameTok = this.current();
        if (nameTok.kind !== "identifier") {
            if (nameTok.kind === "keyword") {
                // DX: a reserved Galerina keyword (e.g. `governance`, `policy`, `authority`) in parameter
                // position would otherwise raise the generic "Expected parameter name" without saying WHY.
                this.emitUnexpected(`Expected a parameter name, but "${nameTok.value}" is a reserved Galerina keyword and ` +
                    `cannot be used as an identifier. Rename the parameter (e.g. "${nameTok.value}_").`);
            }
            else {
                this.emitUnexpected(`Expected parameter name, got "${nameTok.value}".`);
            }
            // Recovery: consume the rest of this malformed parameter up to the next ',' or ')'
            // so the parser resumes cleanly instead of re-parsing ':'/type as more params and
            // cascading follow-on errors (dogfooding GAP-1 polish).
            this.skipMalformedParam();
            return undefined;
        }
        this.advance(); // name
        this.expect("symbol", ":");
        const typeRef = this.parseTypeRef();
        const prefix = `${isReadonly ? "readonly " : ""}${isTainted ? "tainted " : ""}`;
        // Phase 4.4: optional `source_from Origin` annotation after the type.
        // `source_from` is an identifier token (not a keyword) so we peek at the
        // current token and consume the annotation when present.
        let sourceFromSuffix = "";
        if (this.current().kind === "identifier" && this.current().value === "source_from") {
            this.advance(); // consume "source_from"
            // Consume the origin: one or more identifier/dot tokens e.g. Network.ClientSocket
            let origin = "";
            while (!this.isEof() && (this.current().kind === "identifier" || (this.current().kind === "symbol" && this.current().value === "."))) {
                origin += this.current().value;
                this.advance();
            }
            if (origin !== "") {
                sourceFromSuffix = ` source_from ${origin}`;
            }
        }
        // Flagship (0119 item 2): optional `where <k3-expr>` three-valued admission predicate. Parsed here
        // (lexically on the param) but NOT attached to paramDecl — stashed and hoisted to a flow-level
        // paramAdmissionDecl clause by the parseParamList caller (carry B′), keeping paramDecl byte-identical.
        // The predicate is a Verdict (or Bool, auto-lifted) expression; the interpreter enforces a
        // Verdict-ALLOW-only gate at flow entry. `where` is a keyword (lexer V1_ACTIVE_KEYWORDS).
        if (this.currentIs("keyword", "where")) {
            this.advance(); // consume where
            const predicate = this.parseExpression();
            this.pendingParamAdmissions.push({ name: nameTok.value, predicate });
        }
        const paramText = `${prefix}${nameTok.value}: ${typeRef.value ?? ""}${sourceFromSuffix}`;
        return { kind: "paramDecl", value: paramText, location: loc, children: [typeRef] };
    }
    // ── Type references ────────────────────────────────────────────────────────
    /**
     * Parses a type reference such as `Int`, `String`, `Result<T, E>`,
     * `ApiResponse<OrderStatusResponse>`.
     *
     * Handles nested angle-bracket generics with a depth counter.
     */
    parseTypeRef() {
        const loc = this.loc();
        const typeStart = this.pos;
        let value = "";
        // view(cap1 | cap2) — MMCP capability-masked pointer type (task #78 foundation)
        // Parses: view(read | secret) → typeRef with value "view:read|secret"
        // The pipe | separates capability names inside view().
        const base = this.current();
        if ((base.kind === "identifier" || base.kind === "keyword") && base.value === "view") {
            this.advance(); // consume "view"
            let capMask = "read"; // default: read-only
            if (this.currentIs("symbol", "(")) {
                this.advance(); // consume (
                this.skipNewlines();
                const caps = [];
                while (!this.currentIs("symbol", ")") && !this.isEof()) {
                    const capTok = this.current();
                    if (capTok.kind === "identifier" || capTok.kind === "keyword") {
                        caps.push(capTok.value);
                        this.advance();
                    }
                    this.skipNewlines();
                    // consume | separator (may be operator or symbol depending on lexer)
                    if (this.currentIs("operator", "|") || this.currentIs("symbol", "|")) {
                        this.advance();
                        this.skipNewlines();
                    }
                    else {
                        break; // no more caps
                    }
                }
                if (this.currentIs("symbol", ")"))
                    this.advance(); // consume )
                if (caps.length > 0)
                    capMask = caps.join("|");
            }
            return { kind: "typeRef", value: `view:${capMask}`, location: loc };
        }
        // Base type name
        if (base.kind === "identifier" || base.kind === "keyword") {
            value += base.value;
            this.advance();
            if ((base.value === "protected" || base.value === "redacted") && (this.current().kind === "identifier" || this.current().kind === "keyword")) {
                value += " " + this.current().value;
                this.advance();
            }
        }
        else {
            this.emitUnexpected(`Expected type name, got "${base.value}".`);
            return { kind: "typeRef", value: "<unknown>", location: loc };
        }
        // Optional generic arguments
        if (this.currentIs("operator", "<")) {
            value += "<";
            this.advance();
            let depth = 1;
            while (!this.isEof() && depth > 0) {
                const t = this.current();
                if (t.kind === "operator" && t.value === "<") {
                    depth++;
                    value += "<";
                    this.advance();
                }
                else if (t.kind === "operator" && t.value === ">") {
                    depth--;
                    value += ">";
                    this.advance();
                }
                else if (t.kind === "newline") {
                    this.advance(); // allow newlines inside generics
                }
                else {
                    value += t.value;
                    this.advance();
                }
            }
        }
        return { kind: "typeRef", value, location: loc,
            typeStructure: typeStructureFromTokens(this.tokens.slice(typeStart, this.pos)) };
    }
    // ── Effects declaration ────────────────────────────────────────────────────
    parseEffectsDecl() {
        const loc = this.loc();
        const names = [];
        this.advance(); // consume "effects"
        this.expect("symbol", "[");
        while (!this.currentIs("symbol", "]") && !this.isEof()) {
            this.skipNewlines();
            if (this.currentIs("symbol", "]"))
                break;
            const prevPos = this.pos;
            const effectNode = this.parseEffectRef();
            if (effectNode !== undefined) {
                names.push(effectNode.value ?? "");
            }
            // Safety guard: force progress if parseEffectRef didn't consume any tokens
            if (this.pos === prevPos && !this.isEof()) {
                this.advance();
            }
            this.skipNewlines();
            if (this.currentIs("symbol", ",")) {
                this.advance();
            }
        }
        this.expect("symbol", "]");
        const children = names.map((n) => ({
            kind: "effectRef",
            value: n,
        }));
        return {
            node: { kind: "effectsDecl", location: loc, children, value: names.join(", ") },
            names,
        };
    }
    parseEffectRef() {
        const loc = this.loc();
        let value = "";
        const tok = this.current();
        if (tok.kind !== "identifier" && tok.kind !== "keyword") {
            this.emitUnexpected(`Expected effect name, got "${tok.value}".`);
            return undefined;
        }
        value += tok.value;
        this.advance();
        // Dot-path: database.read, audit.write, etc.
        // Also capture wildcards: network.* — preserved in the effect name so
        // the governance verifier can emit FUNGI-CAP-001 (wildcard ban, task #30).
        while (this.currentIs("symbol", ".")) {
            this.advance(); // consume dot
            const next = this.current();
            if (next.kind === "identifier" || next.kind === "keyword") {
                value += "." + next.value;
                this.advance();
            }
            else if (next.kind === "operator" && next.value === "*") {
                // Wildcard — include in name so governance verifier can detect and reject it
                value += ".*";
                this.advance();
            }
            else {
                break;
            }
        }
        // Standalone `*` as an effect name (e.g. `effects { * }`)
        // Also capture for wildcard detection in governance verifier.
        if (value === "" && this.current().kind === "operator" && this.current().value === "*") {
            value = "*";
            this.advance();
        }
        return { kind: "effectRef", value, location: loc };
    }
    // ── Block and statements ───────────────────────────────────────────────────
    parseBlock() {
        // FUNGI-PARSE-DEPTH-001 (statement-block half): the depth guard must also bound STATEMENT-BLOCK nesting
        // (if/unless/while/for/match → block → statement → ...), not only expression nesting — otherwise a
        // deeply-nested-block .fungi re-opens the same host-stack RangeError via a different syntactic vector
        // (DevSecOps pentest finding). Shares the SAME counter as parseExpression so the COMBINED block+expression
        // nesting depth is bounded however the two are interleaved. try/finally so a nested ParseAborted cannot
        // leak the counter (it unwinds to parseProgram's per-declaration catch, which stops parsing the file).
        if (parserPolicy.parseExprDepthGateK3(++this.exprDepth) !== 1) {
            this.exprDepth--;
            this.emit("FUNGI-PARSE-DEPTH-001", "EXCESSIVE_NESTING", `Block/statement nesting exceeds the maximum depth of ${MAX_EXPR_DEPTH} — refusing to parse (stack-exhaustion / denial-of-service guard).`, this.loc(), "Flatten the nesting: extract deeply-nested blocks into separate flows.");
            throw new ParseAborted();
        }
        try {
            const loc = this.loc();
            const children = [];
            this.expect("symbol", "{");
            this.skipNewlines();
            while (!this.currentIs("symbol", "}") && !this.isEof()) {
                const stmt = this.parseStatement();
                if (stmt !== undefined) {
                    children.push(stmt);
                }
                this.skipNewlines();
            }
            this.expect("symbol", "}");
            return { kind: "block", location: loc, children };
        }
        finally {
            this.exprDepth--;
        }
    }
    parseStatement() {
        this.skipNewlines();
        const tok = this.current();
        if (tok.kind === "contentBlock") {
            return this.parseTypedContentBlock();
        }
        // @attribute_name(key: "val", ...) { ... } — feature-gate directive (task #51)
        // First-class AST node; grammar validated; verification/emission skipped in --release.
        if (tok.kind === "symbol" && tok.value === "@") {
            return this.parseAttributeDirective();
        }
        if (tok.kind === "keyword") {
            switch (tok.value) {
                case "let": return this.parseLetDecl();
                case "mut": return this.parseMutDecl();
                case "readonly": return this.parseReadonlyDecl();
                case "return": return this.parseReturnStmt();
                case "if": return this.parseIfStmt();
                case "unless": return this.parseUnlessStmt();
                case "match": return this.parseMatchExpr();
                case "check": return this.parseCheckStmt();
                case "require": return this.parseRequireStmt();
                case "fault": return this.parseFaultStmt();
                case "prefilter": return this.parsePrefilterStmt();
                case "compute": return this.parseComputeTarget();
                case "fn": return this.parseFnDecl();
                case "emit": return this.parseEmitStmt();
                // Inline contract block (modern style: contract inside flow body)
                // `flow f(): T { contract { effects {} }  body... }`
                case "contract": return this.parseContractDecl();
                case "while": return this.parseWhileStmt();
                case "for": return this.parseForEachStmt();
                // Safety-prefix binding forms:
                //   unsafe let name: Type = expr
                //   unsafe mut name: Type = expr
                //   safe   let name: Type = expr
                //   safe   mut name       = gate(name)?
                case "unsafe":
                case "safe": {
                    const safetyPrefix = tok.value;
                    this.advance(); // consume "unsafe" / "safe"
                    this.skipNewlines();
                    const next = this.current();
                    if (next.kind === "keyword" && next.value === "let") {
                        return this.parseLetDecl(safetyPrefix);
                    }
                    if (next.kind === "keyword" && next.value === "mut") {
                        return this.parseMutDecl(safetyPrefix);
                    }
                    // Not a binding — fall through and emit diagnostic
                    this.emitUnexpected(`Expected 'let' or 'mut' after '${safetyPrefix}'.`);
                    return undefined;
                }
                // `trap CONDITION : ERROR_CODE` — hardware trap if condition is TRUE (task #76 foundation)
                case "trap": return this.parseTrapStmt();
                // `static NAME = EXPR` — compile-time constant (also valid inside flow bodies)
                case "static": return this.parseStaticDecl();
                // `fallback <target>` inside compute blocks — consume silently as a hint node.
                case "fallback": {
                    this.advance(); // consume "fallback"
                    this.skipNewlines();
                    // Consume the fallback target (e.g. "cpu", "gpu")
                    const targetTok = this.current();
                    const target = (targetTok.kind === "identifier" || targetTok.kind === "keyword") ? targetTok.value : "";
                    if (target)
                        this.advance();
                    return { kind: "identifier", value: `fallback:${target}`, location: this.loc() };
                }
                // `prefer [list]` inside compute blocks — consume the keyword and list.
                case "prefer":
                case "deny": {
                    const kw = tok.value;
                    const loc2 = this.loc();
                    this.advance(); // consume "prefer" / "deny"
                    this.skipNewlines();
                    // Consume optional [...] list
                    if (this.currentIs("symbol", "[")) {
                        this.advance(); // consume [
                        while (!this.isEof() && !this.currentIs("symbol", "]"))
                            this.advance();
                        if (this.currentIs("symbol", "]"))
                            this.advance();
                    }
                    return { kind: "identifier", value: `${kw}:hint`, location: loc2 };
                }
                // `runtime <mode>` or `runtime <mode> { ... }` inside flow bodies — consume as a hint node.
                case "runtime": {
                    const runtimeLoc = this.loc();
                    this.advance(); // consume "runtime"
                    this.skipNewlines();
                    const modeTok = this.current();
                    const mode = (modeTok.kind === "identifier" || modeTok.kind === "keyword") ? modeTok.value : "";
                    if (mode)
                        this.advance();
                    this.skipNewlines();
                    // Optional block body: runtime adaptive { ... }
                    if (this.currentIs("symbol", "{"))
                        this.skipBalancedBraces();
                    return { kind: "identifier", value: `runtime:${mode}`, location: runtimeLoc };
                }
                default: break;
            }
        }
        if (tok.kind === "identifier") {
            // Identifiers used as compute-block or runtime hint directives:
            //   prefer [npu, gpu, cpu]           — followed by [...]
            //   deny   [remote.execution]         — followed by [...]
            //   runtime adaptive { ... }          — followed by ident { }
            //   runtime deterministic              — single word
            //   learn from intent                  — multiple words (no block)
            //   optimise [batching, warmup]        — followed by [...]
            //   preserve [security, effects]       — followed by [...]
            // Consume them silently to avoid cascading PARSE-001 errors.
            // Hint directive classification lives in compiler_parser_policy.wasm
            if (wasmClassifyHintDirective(tok.value) === 1) {
                const hintLoc = this.loc();
                const hintName = tok.value;
                this.advance(); // consume directive name
                this.skipNewlines();
                if (this.currentIs("symbol", "[")) {
                    this.advance(); // consume [
                    // Consume everything until ] — may contain reserved keywords like "remote"
                    while (!this.isEof() && !this.currentIs("symbol", "]"))
                        this.advance();
                    if (this.currentIs("symbol", "]"))
                        this.advance();
                }
                return { kind: "identifier", value: `${hintName}:hint`, location: hintLoc };
            }
            if (wasmClassifyHintDirective(tok.value) === 2) {
                const hintLoc = this.loc();
                this.advance(); // consume "runtime"
                this.skipNewlines();
                // Consume optional mode word (e.g. "adaptive", "deterministic")
                if (this.current().kind === "identifier" || this.current().kind === "keyword") {
                    this.advance();
                }
                this.skipNewlines();
                // Consume optional block body
                if (this.currentIs("symbol", "{"))
                    this.skipBalancedBraces();
                return { kind: "identifier", value: "runtime:hint", location: hintLoc };
            }
            if (wasmClassifyHintDirective(tok.value) === 3) {
                const hintLoc = this.loc();
                this.advance(); // consume "learn"
                // Consume until end of line (e.g. "from intent")
                while (!this.isEof() && this.current().kind !== "newline")
                    this.advance();
                return { kind: "identifier", value: "learn:hint", location: hintLoc };
            }
            return this.parseExprStatement();
        }
        if (tok.kind === "number" ||
            tok.kind === "string" ||
            tok.kind === "char" ||
            tok.kind === "boolean") {
            return this.parseExprStatement();
        }
        if (tok.kind === "comment" || tok.kind === "docComment" || tok.kind === "genComment") {
            this.advance();
            return undefined;
        }
        if (tok.kind === "newline") {
            this.advance();
            return undefined;
        }
        // Unexpected token in statement position
        this.emitUnexpected(`Unexpected token "${tok.value}" in statement position.`);
        this.advance();
        return undefined;
    }
    parseTypedContentBlock() {
        const loc = this.loc();
        const tok = this.current();
        this.advance();
        const block = tok.contentBlock;
        if (block === undefined) {
            // This is an internal lexer/parser contract violation. Keep the AST
            // non-authorizing and surface a normal parser diagnostic instead of
            // fabricating content or throwing through the compiler boundary.
            this.emit("FUNGI-PARSE-001", "CONTENT_BLOCK_TOKEN_INVALID", "Typed content block token is missing its source-preserving payload.", loc, "Re-lex the source with the current compiler before parsing it.");
            return { kind: "identifier", value: "<invalid-content-block>", location: loc };
        }
        return {
            kind: "typedContentBlockExpr",
            value: block.blockType,
            blockType: block.blockType,
            marker: block.marker,
            content: block.content,
            location: loc,
        };
    }
    parseLetDecl(safetyPrefix) {
        const loc = this.loc();
        this.advance(); // consume "let"
        // Accept keywords as binding names (e.g. `let record = ...`) since
        // several common keywords are also valid variable names in context.
        const nameTokCur = this.current();
        let nameTok;
        if (nameTokCur.kind === "identifier") {
            nameTok = this.expect("identifier");
        }
        else if (nameTokCur.kind === "keyword") {
            nameTok = this.advance(); // consume the keyword used as a binding name
        }
        else {
            nameTok = this.expect("identifier"); // will emit diagnostic
        }
        const name = nameTok?.value ?? "<unknown>";
        // Optional type annotation
        let typeValue = "";
        if (this.currentIs("symbol", ":")) {
            this.advance();
            // Consume type ref with optional postfix value-state annotations
            const typeNode = this.parseTypeRefWithValueState();
            typeValue = typeNode.value ?? "";
        }
        this.expect("operator", "=");
        this.skipNewlines(); // allow initializer on next line: let x: T =\n  expr
        const init = this.parseExpression();
        // Encode safety prefix in the value field as a leading qualifier
        // e.g. "unsafe rawEmail: String" or just "rawEmail: String"
        const nameWithType = typeValue !== "" ? `${name}: ${typeValue}` : name;
        const value = safetyPrefix ? `${safetyPrefix} ${nameWithType}` : nameWithType;
        return { kind: "letDecl", value, location: loc, children: [init] };
    }
    parseMutDecl(safetyPrefix) {
        const loc = this.loc();
        this.advance(); // consume "mut"
        const mutNameCur = this.current();
        let nameTok;
        if (mutNameCur.kind === "identifier") {
            nameTok = this.expect("identifier");
        }
        else if (mutNameCur.kind === "keyword") {
            nameTok = this.advance();
        }
        else {
            nameTok = this.expect("identifier");
        }
        const name = nameTok?.value ?? "<unknown>";
        let typeValue = "";
        if (this.currentIs("symbol", ":")) {
            this.advance();
            const typeNode = this.parseTypeRefWithValueState();
            typeValue = typeNode.value ?? "";
        }
        this.expect("operator", "=");
        this.skipNewlines(); // allow initializer on next line: mut x: T =\n  expr
        const init = this.parseExpression();
        const nameWithType = typeValue !== "" ? `${name}: ${typeValue}` : name;
        const value = safetyPrefix ? `${safetyPrefix} ${nameWithType}` : nameWithType;
        return { kind: "mutDecl", value, location: loc, children: [init] };
    }
    /**
     * Parses a type reference that may include postfix value-state annotations.
     *
     * Primary syntax (v1):
     *   `unsafe let name: Type = expr`   — safety prefix before binding keyword
     *   `safe   mut name = gate(name)?`  — upgrade prefix before mut
     *
     * Postfix annotations (tainted, secret, protected, tainted) still supported
     * for secondary qualifiers after the type:
     *   `SecureString secret`
     *   `Bytes tainted`
     */
    parseTypeRefWithValueState() {
        const loc = this.loc();
        const typeRef = this.parseTypeRef();
        let value = typeRef.value ?? "";
        // Postfix secondary qualifiers: secret, protected, tainted
        // Note: safe/unsafe as prefixes are handled by parseStatement() before
        // reaching here. If they appear postfix (legacy/backward compat), still
        // consume them to avoid parser confusion.
        // postfixStates lives in compiler_parser_policy.wasm
        while (this.current().kind === "keyword" && wasmIsPostfixValueState(this.current().value)) {
            value += " " + this.current().value;
            this.advance();
        }
        return { ...typeRef, value, location: loc };
    }
    parseReturnStmt() {
        const loc = this.loc();
        this.advance(); // consume "return"
        const children = [];
        // Return with no value if followed by newline or }
        if (!this.currentIs("newline", "\n") && !this.currentIs("symbol", "}") && !this.isEof()) {
            children.push(this.parseExpression());
        }
        return { kind: "returnStmt", location: loc, children };
    }
    parseIfStmt() {
        const loc = this.loc();
        this.advance(); // consume "if"
        const condition = this.parseExpression();
        const thenBlock = this.parseBlock();
        const children = [condition, thenBlock];
        this.skipNewlines();
        if (this.currentIs("keyword", "else")) {
            this.advance();
            this.skipNewlines();
            // `else if` is NOT allowed in Galerina. Use `match` for multi-branch logic.
            // Rationale: `else if` is TypeScript/JavaScript baggage. Galerina uses `match`
            // which is exhaustive, readable, and explicit — no fallthrough, no hidden paths.
            if (this.currentIs("keyword", "if") || this.currentIs("keyword", "unless")) {
                this.emit("FUNGI-SYNTAX-010", "ElseIfNotAllowed", "'else if' is not allowed in Galerina. Use 'match' for multi-branch logic — it is exhaustive and has no hidden fallthrough.", this.loc(), "Replace:\n  if a { ... } else if b { ... } else { ... }\nWith:\n  match someValue {\n    CaseA => ...\n    CaseB => ...\n    _     => ...\n  }");
                // Still parse the branch to recover and continue — don't leave the parser stuck
                const branch = this.parseStatement();
                if (branch !== undefined)
                    children.push(branch);
            }
            else {
                const elseBlock = this.parseBlock();
                children.push(elseBlock);
            }
        }
        return { kind: "ifStmt", location: loc, children };
    }
    /**
     * Parse: trap CONDITION : ERROR_CODE
     *
     * Syntax: trap <condition_expr> : <ErrorIdentifier>
     *
     * Semantics: "If CONDITION is TRUE, fire a hardware trap immediately."
     * This is the INVERSE of `ensure` — trap fires when the condition holds (failure case).
     *
     * Differences from `ensure`:
     *  - `ensure X > 0`         → trap if X <= 0 (test the positive; fires on negative)
     *  - `trap X <= 0 : ERR_X`  → trap if X <= 0 (test the negative; fires on positive)
     * Both produce identical WAT, but `trap` carries a named error code for AuditEvent emission.
     *
     * The error code is stored in the trapDecl node and flows into:
     *  - ProofObligation record (CBOR Tag 403) as trapKind
     *  - AuditEvent (CBOR Tag 410) trapKind field when the trap fires at runtime
     *
     * Example:
     *   trap amount > balance : ERR_INSUFFICIENT_FUNDS
     *   trap userId == "" : ERR_EMPTY_USER_ID
     *   trap !isValid : ERR_VALIDATION_FAILURE
     */
    parseTrapStmt() {
        const loc = this.loc();
        this.advance(); // consume "trap"
        this.skipNewlines();
        // Parse the failure condition expression (same as any expression)
        const condition = this.parseExpression();
        this.skipNewlines();
        // Parse optional ": ERROR_CODE" suffix
        let errorCode = "ERR_TRAP";
        if (this.currentIs("symbol", ":")) {
            this.advance(); // consume ":"
            this.skipNewlines();
            const errTok = this.current();
            if (errTok.kind === "identifier" || errTok.kind === "keyword") {
                errorCode = errTok.value;
                this.advance();
                // Allow compound error codes: ERR_INSUFFICIENT_FUNDS (single identifier for now)
            }
        }
        return {
            kind: "trapDecl",
            value: errorCode,
            location: loc,
            children: [condition],
        };
    }
    parseUnlessStmt() {
        // unless CONDITION { } → semantically equivalent to if !CONDITION { }
        const loc = this.loc();
        this.advance(); // consume "unless"
        const condition = this.parseExpression();
        const thenBlock = this.parseBlock();
        const negated = { kind: "unaryExpr", value: "!", location: loc, children: [condition] };
        const children = [negated, thenBlock];
        this.skipNewlines();
        if (this.currentIs("keyword", "else")) {
            this.advance();
            this.skipNewlines();
            if (this.currentIs("keyword", "if") || this.currentIs("keyword", "unless")) {
                const branch = this.parseStatement();
                if (branch !== undefined)
                    children.push(branch);
            }
            else {
                children.push(this.parseBlock());
            }
        }
        return { kind: "ifStmt", value: "unless", location: loc, children, readableForm: "unless" };
    }
    parseMatchExpr() {
        const loc = this.loc();
        this.advance(); // consume "match"
        const subject = this.parseExpression();
        this.skipNewlines();
        this.expect("symbol", "{");
        const arms = [];
        this.skipNewlines();
        while (!this.currentIs("symbol", "}") && !this.isEof()) {
            const arm = this.parseMatchArm();
            if (arm !== undefined)
                arms.push(arm);
            this.skipNewlines();
        }
        this.expect("symbol", "}");
        return { kind: "matchExpr", location: loc, children: [subject, ...arms] };
    }
    /**
     * W5b T2.2: `check(subject) { if: <body> deny: <body> ambig: <body> }` — the
     * K3 tri-branch. `subject` is a Verdict; the arms dispatch on the lattice
     * DENY(-1)=`deny` / UNKNOWN(0)=`ambig` / ALLOW(+1)=`if`. Exhaustiveness over the
     * closed 3-value set (all three arms REQUIRED, no silent fallthrough) is enforced
     * by the governance verifier (FUNGI-CHECK-001, RD-0240 fail-closed). Structure
     * only here: `{ kind: "checkExpr", children: [subject, ...checkArm] }`.
     */
    parseCheckStmt() {
        const loc = this.loc();
        this.advance(); // consume "check"
        this.expect("symbol", "(");
        const subject = this.parseExpression();
        this.expect("symbol", ")");
        this.skipNewlines();
        this.expect("symbol", "{");
        this.skipNewlines();
        const arms = [];
        const seen = createPlainSet();
        while (!this.currentIs("symbol", "}") && !this.isEof()) {
            const arm = this.parseCheckArm(seen);
            if (arm !== undefined)
                arms.push(arm);
            this.skipNewlines();
        }
        this.expect("symbol", "}");
        // Exhaustiveness (RD-0240 fail-closed): all THREE K3 arms are required. A
        // missing arm is not a silent fallthrough — the verdict it would route has
        // nowhere to go, which for a governance branch is an unrouted fail-open.
        for (const required of ["if", "deny", "ambig"]) {
            if (!seen.has(required)) {
                this.emit("FUNGI-CHECK-001", "NON_EXHAUSTIVE_CHECK", `check(...) is missing the '${required}:' arm. All three K3 arms (if/deny/ambig) are required — a verdict with no arm is an unrouted fail-open (RD-0240).`, loc, `Add an '${required}:' arm.`);
            }
        }
        return { kind: "checkExpr", location: loc, children: [subject, ...arms] };
    }
    /**
     * One `check` arm: `<label>: <block | single-statement>` where label is
     * `if` (a keyword) or `deny`/`ambig` (accepted contextually as arm labels —
     * they are ordinary identifiers elsewhere; check-arm position is the only
     * place they are special, so no keyword reservation is needed for them).
     */
    parseCheckArm(seen) {
        const loc = this.loc();
        const labelTok = this.current();
        const label = labelTok.value;
        const isArmLabel = (labelTok.kind === "keyword" && label === "if") ||
            (labelTok.kind === "identifier" && (label === "deny" || label === "ambig"));
        if (!isArmLabel) {
            this.emitUnexpected(`Expected a check arm label (if:/deny:/ambig:), got "${label}".`);
            this.advance();
            return undefined;
        }
        if (seen.has(label)) {
            this.emitUnexpected(`Duplicate check arm "${label}:" — each of if/deny/ambig may appear at most once.`);
        }
        seen.add(label);
        this.advance(); // consume the label
        this.expect("symbol", ":");
        this.skipNewlines();
        const body = this.currentIs("symbol", "{")
            ? this.parseBlock()
            : (this.parseStatement() ?? { kind: "block", location: loc });
        return { kind: "checkArm", value: label, location: loc, children: [body] };
    }
    /** Parse the fail-closed `require subject { deny: ... ambig: ... }` gate. */
    parseRequireStmt() {
        const start = this.loc();
        this.advance(); // require
        this.parsingRequireSubject = true;
        let subject;
        try {
            subject = this.parseExpression();
        }
        finally {
            this.parsingRequireSubject = false;
        }
        this.skipNewlines();
        const open = this.expect("symbol", "{");
        if (open === undefined) {
            for (const required of ["deny", "ambig"]) {
                this.emit(FUNGI_REQUIREMENT_006.code, FUNGI_REQUIREMENT_006.name, `require is missing the '${required}:' handler. ${FUNGI_REQUIREMENT_006.message}`, start, FUNGI_REQUIREMENT_006.suggestedFix);
            }
            return {
                kind: "requireStmt",
                location: this.spanFrom(start, this.peek(-1)),
                children: [subject],
            };
        }
        this.skipNewlines();
        const seen = createPlainSet();
        const arms = createPlainMap();
        while (!this.currentIs("symbol", "}") && !this.isEof()) {
            const arm = this.parseRequireArm(seen);
            if (arm !== undefined)
                arms.set(arm.value ?? "", arm);
            this.skipNewlines();
        }
        const close = this.expect("symbol", "}") ?? this.peek(-1);
        for (const required of ["deny", "ambig"]) {
            if (seen.has(required))
                continue;
            this.emit(FUNGI_REQUIREMENT_006.code, FUNGI_REQUIREMENT_006.name, `require is missing the '${required}:' handler. ${FUNGI_REQUIREMENT_006.message}`, start, FUNGI_REQUIREMENT_006.suggestedFix);
        }
        const children = [subject];
        const deny = arms.get("deny");
        const ambig = arms.get("ambig");
        if (deny !== undefined)
            children.push(deny);
        if (ambig !== undefined)
            children.push(ambig);
        return {
            kind: "requireStmt",
            location: this.spanFrom(start, close),
            children,
        };
    }
    /** Parse one contextual deny/ambig handler and consume invalid bodies for recovery. */
    parseRequireArm(seen) {
        const start = this.loc();
        const labelTok = this.current();
        const label = labelTok.value;
        const validLabel = labelTok.kind === "identifier" && (label === "deny" || label === "ambig");
        if (!validLabel) {
            this.emit("FUNGI-PARSE-001", "UNEXPECTED_TOKEN", `Expected a require handler label (deny:/ambig:), got '${label}'.`, start, "Use exactly one deny: handler and one ambig: handler.");
            this.advance();
            if (this.currentIs("symbol", ":"))
                this.advance();
            this.skipNewlines();
            this.consumeRequireArmBody(start);
            return undefined;
        }
        const duplicate = seen.has(label);
        if (duplicate) {
            this.emit(FUNGI_REQUIREMENT_006.code, FUNGI_REQUIREMENT_006.name, `Duplicate '${label}:' require handler. ${FUNGI_REQUIREMENT_006.message}`, start, FUNGI_REQUIREMENT_006.suggestedFix);
        }
        else {
            seen.add(label);
        }
        this.advance();
        this.expect("symbol", ":");
        this.skipNewlines();
        const body = this.consumeRequireArmBody(start);
        const end = this.peek(-1);
        if (duplicate)
            return undefined;
        return {
            kind: "requireArm",
            value: label,
            location: this.spanFrom(start, end),
            children: [body],
        };
    }
    consumeRequireArmBody(fallbackLocation) {
        if (this.currentIs("symbol", "{"))
            return this.parseBlock();
        return this.parseStatement() ?? { kind: "block", location: fallbackLocation, children: [] };
    }
    /**
     * W5b T2.2: `fault <expr>` — raise an AUDITED fault. Semantics (RD-0266 A10):
     * a fault is terminal and fail-closed — it HALTS the flow, records the raise in
     * the audit trail (as a governed fault, FUNGI-FAULT-001, distinct from an
     * anonymous runtime crash), and DENIES (produces no value). It is never
     * auto-retried and never collapses into a Verdict arm. Handler syntax is
     * deferred (raise-only MVP, owner lock 2026-07-09): every fault today is
     * unhandled, so a fault can never be swallowed. `<expr>` is the reason/payload
     * (any type; a String reason is the common form). Structure:
     * `{ kind: "faultStmt", children: [reasonExpr?] }`.
     */
    parseFaultStmt() {
        const loc = this.loc();
        this.advance(); // consume "fault"
        const children = [];
        // `fault` MAY carry a reason expression; a bare `fault` (newline/`}` next) is
        // an unspecified-reason raise — still terminal + audited + deny (fail-closed).
        if (!this.currentIs("newline", "\n") && !this.currentIs("symbol", "}") && !this.isEof()) {
            children.push(this.parseExpression());
        }
        return { kind: "faultStmt", location: loc, children };
    }
    /**
     * W5b T2.4: `prefilter(subject) { deny: <body> maybe: <body> }` — the DENY-ONLY
     * gate. A prefilter is an early rejection stage that runs BEFORE the real
     * authorize. Its defining zero-trust property: it can only DENY or DEFER, NEVER
     * ALLOW (A8) — so there is no `if:`/allow arm, and at runtime an ALLOW subject
     * is DOWNGRADED to the `maybe` (defer) path (a prefilter refuses to honour an
     * early allow). Both arms are REQUIRED (FUNGI-PREFILTER-001); the subject must
     * be a Verdict (FUNGI-PREFILTER-002, enforced in the type-checker); an `if:` arm
     * is a hard error (FUNGI-PREFILTER-003). Structure:
     * `{ kind: "prefilterExpr", children: [subject, ...prefilterArm] }`.
     */
    parsePrefilterStmt() {
        const loc = this.loc();
        this.advance(); // consume "prefilter"
        this.expect("symbol", "(");
        const subject = this.parseExpression();
        this.expect("symbol", ")");
        this.skipNewlines();
        this.expect("symbol", "{");
        this.skipNewlines();
        const arms = [];
        const seen = createPlainSet();
        while (!this.currentIs("symbol", "}") && !this.isEof()) {
            const arm = this.parsePrefilterArm(seen);
            if (arm !== undefined)
                arms.push(arm);
            this.skipNewlines();
        }
        this.expect("symbol", "}");
        // Exhaustive over the deny-only lattice {deny, maybe}. A missing arm is an
        // unrouted verdict = fail-open, same rule as check (RD-0240).
        for (const required of ["deny", "maybe"]) {
            if (!seen.has(required)) {
                this.emit("FUNGI-PREFILTER-001", "NON_EXHAUSTIVE_PREFILTER", `prefilter(...) is missing the '${required}:' arm. Both deny/maybe arms are required — a verdict with no arm is an unrouted fail-open (RD-0240).`, loc, `Add a '${required}:' arm.`);
            }
        }
        return { kind: "prefilterExpr", location: loc, children: [subject, ...arms] };
    }
    /**
     * One `prefilter` arm: `deny:` or `maybe:` (both CONTEXTUAL identifiers, special
     * only here — never reserved). An `if:`/allow arm is rejected: a prefilter may
     * only deny or defer, never allow — the allow decision belongs to the authorize
     * that follows (FUNGI-PREFILTER-003, A8 zero-trust).
     */
    parsePrefilterArm(seen) {
        const loc = this.loc();
        const labelTok = this.current();
        const label = labelTok.value;
        // An explicit allow arm is the one thing a prefilter must never have.
        if (label === "if" || label === "allow") {
            this.emit("FUNGI-PREFILTER-003", "PREFILTER_CANNOT_ALLOW", `prefilter(...) may not have an '${label}:'/allow arm — a prefilter can only DENY or DEFER, never ALLOW (A8). Move the allow decision to the authorize that follows the prefilter.`, loc, `Remove the allow arm; use deny:/maybe: only.`);
            this.advance();
            // best-effort skip of the arm body so parsing can continue
            this.expect("symbol", ":");
            this.skipNewlines();
            if (this.currentIs("symbol", "{"))
                this.parseBlock();
            else
                this.parseStatement();
            return undefined;
        }
        const isArmLabel = labelTok.kind === "identifier" && (label === "deny" || label === "maybe");
        if (!isArmLabel) {
            this.emitUnexpected(`Expected a prefilter arm label (deny:/maybe:), got "${label}".`);
            this.advance();
            return undefined;
        }
        if (seen.has(label)) {
            this.emitUnexpected(`Duplicate prefilter arm "${label}:" — each of deny/maybe may appear at most once.`);
        }
        seen.add(label);
        this.advance(); // consume the label
        this.expect("symbol", ":");
        this.skipNewlines();
        const body = this.currentIs("symbol", "{")
            ? this.parseBlock()
            : (this.parseStatement() ?? { kind: "block", location: loc });
        return { kind: "prefilterArm", value: label, location: loc, children: [body] };
    }
    parseMatchArm() {
        const loc = this.loc();
        const pattern = this.current();
        // Guard arm: `when condition => body`
        // Used for ordered threshold matching — Galerina alternative to else-if chains.
        //   match score {
        //     when score >= 90 => return "critical"
        //     when score >= 70 => return "high"
        //     _                => return "low"
        //   }
        if (pattern.kind === "keyword" && pattern.value === "when") {
            this.advance(); // consume "when"
            const guard = this.parseExpression(); // the boolean guard condition
            this.expect("operator", "=>");
            this.skipNewlines();
            let guardBody;
            if (this.currentIs("symbol", "{")) {
                guardBody = this.parseBlock();
            }
            else {
                // parseStatement handles `return expr` as a one-liner arm body
                guardBody = this.parseStatement() ?? { kind: "block", location: loc };
            }
            return {
                kind: "matchArm",
                value: "__guard__", // sentinel: guard arm (not a named constructor pattern)
                location: loc,
                children: [guard, guardBody],
            };
        }
        // Wildcard arm: _ => body
        const isWildcard = pattern.kind === "identifier" && pattern.value === "_";
        if (pattern.kind !== "identifier" && pattern.kind !== "keyword" &&
            pattern.kind !== "string" && pattern.kind !== "number") {
            this.emitUnexpected(`Expected match arm pattern, got "${pattern.value}".`);
            this.advance();
            return undefined;
        }
        const patternValue = pattern.value;
        this.advance();
        // Multi-variant match arm: `Pattern1 | Pattern2 => body`
        // Collect additional | alternatives (no binding allowed on multi-variant arms).
        // Stored as value="Pattern1|Pattern2" — the interpreter splits on | to try each.
        const allPatterns = [patternValue];
        while (!isWildcard && this.currentIs("operator", "|")) {
            this.advance(); // consume |
            this.skipNewlines();
            const altTok = this.current();
            if (altTok.kind === "identifier" || altTok.kind === "keyword" ||
                altTok.kind === "number" || altTok.kind === "string") {
                allPatterns.push(altTok.value);
                this.advance();
            }
            else {
                break;
            }
        }
        const combinedPattern = allPatterns.join("|");
        // Capture optional binding variable: Some(user), Ok(value), Err(e)
        // The binding name is stored as an identifier child so downstream passes
        // can register it in scope.
        const bindingChildren = [];
        if (!isWildcard && allPatterns.length === 1 && this.currentIs("symbol", "(")) {
            this.advance(); // consume (
            this.skipNewlines();
            if (this.current().kind === "identifier") {
                const bindingLoc = this.loc();
                const bindingName = this.current().value;
                this.advance();
                bindingChildren.push({ kind: "identifier", value: bindingName, location: bindingLoc });
            }
            this.skipNewlines();
            this.expect("symbol", ")");
        }
        this.expect("operator", "=>");
        let body;
        this.skipNewlines();
        if (this.currentIs("symbol", "{")) {
            body = this.parseBlock();
        }
        else {
            // parseStatement handles `return expr`, assignments, etc. as one-liner arm bodies
            body = this.parseStatement() ?? { kind: "block", location: loc };
        }
        return {
            kind: "matchArm",
            value: combinedPattern, // "Pattern1" or "Pattern1|Pattern2" for multi-variant
            location: loc,
            children: [...bindingChildren, body],
        };
    }
    parseExprStatement() {
        const loc = this.loc();
        // Detect bare assignment: `name = expr` (no binding keyword).
        // This is the canonical mutation of a `mut` binding; `let` and `readonly`
        // bindings will be rejected by the binding checker (FUNGI-BINDING-005).
        if (this.current().kind === "identifier") {
            const peek1 = this.peek(1);
            if (peek1?.kind === "operator" && peek1.value === "=") {
                const nameTok = this.current();
                this.advance(); // consume identifier
                this.advance(); // consume "="
                this.skipNewlines(); // allow RHS on next line: x =\n  expr
                const rhs = this.parseExpression();
                return { kind: "assignStmt", value: nameTok.value, location: loc, children: [rhs] };
            }
        }
        // Detect `emit EventName` in expression-statement position (e.g. a match arm body).
        // Without this, `emit` is consumed as an identifier keyword and the event name
        // is left in the stream, causing cascading PARSE-001 errors.
        if (this.currentIs("keyword", "emit")) {
            return this.parseEmitStmt();
        }
        const expr = this.parseExpression();
        return { kind: "block", value: "(expr)", location: loc, children: [expr] };
    }
    // ── Expressions ────────────────────────────────────────────────────────────
    /**
     * Pratt expression parser (Phase 6).
     *
     * Replaces the Phase 4 ad-hoc `parseComparison → parseAdditive → parseUnary`
     * chain with a table-driven precedence-climbing loop.
     *
     * Precedence table: INFIX_OPERATOR_TABLE (module level)
     * Ref: ../ZTF-Knowledge-Bases/operator-precedence.md
     *
     * @param minPrecedence  Minimum precedence for the next infix operator.
     *                       Callers pass 0 (the default) to parse a full expression.
     */
    parseExpression(minPrecedence = 0) {
        // FUNGI-PARSE-DEPTH-001: fail-closed stack-exhaustion guard. An adversarial deeply-nested expression
        // (nested parens / arrays / records) would otherwise overflow the host JS stack with an uncaught
        // RangeError, crashing the compiler/embedder BEFORE any contract check runs. Emit a clean diagnostic and
        // abort the parse (the file fails check/build) instead of crashing the host.
        if (parserPolicy.parseExprDepthGateK3(++this.exprDepth) !== 1) {
            this.exprDepth--;
            this.emit("FUNGI-PARSE-DEPTH-001", "EXCESSIVE_NESTING", `Expression nesting exceeds the maximum depth of ${MAX_EXPR_DEPTH} — refusing to parse (stack-exhaustion / denial-of-service guard).`, this.loc(), "Flatten the expression: bind nested sub-expressions to intermediate `let` values instead of deeply nesting them.");
            throw new ParseAborted();
        }
        let left = this.parsePrefixExpression();
        while (true) {
            const tok = this.current();
            // Handle readable keyword operators (Phase 9C): and / or / is
            if (tok.kind === "keyword") {
                if (tok.value === "and" && 20 >= minPrecedence) {
                    const loc = this.loc();
                    this.advance();
                    const right = this.parseExpression(21);
                    left = { kind: "binaryExpr", value: "&&", location: loc, children: [left, right], readableForm: "and" };
                    continue;
                }
                if (tok.value === "or" && 10 >= minPrecedence) {
                    const loc = this.loc();
                    this.advance();
                    const right = this.parseExpression(11);
                    left = { kind: "binaryExpr", value: "||", location: loc, children: [left, right], readableForm: "or" };
                    continue;
                }
                if (tok.value === "is" && 30 >= minPrecedence) {
                    const loc = this.loc();
                    left = this.parseIsForm(left, loc);
                    continue;
                }
                break;
            }
            if (tok.kind !== "operator")
                break;
            // ── #126 — bitwise operators are intentionally NOT Galerina operators ──────
            // Bit-level math (AND/OR/shift) lives in the engine/extension layer, not in .fungi (the
            // crypto-on-core boundary). Emit the clear FUNGI-PARSE-001 hint HERE, where this is
            // unambiguously an infix/value position — vs. generics (`<<`/`>>` in TYPE position) and
            // `|` match-arm patterns, which are parsed by other paths and never reach this loop.
            {
                const next = this.peek(1);
                const doubled = (tok.value === "<" || tok.value === ">") && next.kind === "operator" && next.value === tok.value;
                if (tok.value === "&" || tok.value === "|" || doubled) {
                    const sym = doubled ? tok.value + tok.value : tok.value;
                    this.emit("FUNGI-PARSE-001", "UNEXPECTED_TOKEN", `Bitwise operator '${sym}' is not a Galerina operator — bit-level operations (AND/OR/shift) live in the engine/extension layer, not in .fungi (the crypto-on-core boundary).`, this.loc(), `.fungi has arithmetic (+ - * / %), comparison, and logical (and / or) operators only — move bit-twiddling into a governed engine extension.`);
                    // Recover: consume the operator + the rest of the expression so we don't ALSO emit a
                    // confusing "unexpected token in statement position" follow-on. The error already failed it.
                    this.advance();
                    if (doubled)
                        this.advance();
                    this.parseExpression(0);
                    break;
                }
            }
            const entry = wasmInfixEntry(tok.value);
            if (entry === undefined || entry.precedence < minPrecedence)
                break;
            const op = tok.value;
            const loc = this.loc();
            this.advance();
            // Left-associative: next call requires strictly higher precedence.
            // Right-associative: same precedence is allowed.
            const nextMin = entry.associativity === "left"
                ? entry.precedence + 1
                : entry.precedence;
            const right = this.parseExpression(nextMin);
            left = { kind: "binaryExpr", value: op, location: loc, children: [left, right] };
        }
        this.exprDepth--; // balance the FUNGI-PARSE-DEPTH-001 guard on the normal-return path
        return left;
    }
    /** Parse the bounded, expression-only `requirement { ... }` policy form. */
    parseRequirementExpr() {
        const start = this.loc();
        this.advance(); // requirement
        const open = this.expect("symbol", "{");
        if (open === undefined) {
            return { kind: "identifier", value: "<invalid-requirement>", location: start };
        }
        this.requirementDepth++;
        try {
            if (this.requirementDepth > 1) {
                this.emit(FUNGI_REQUIREMENT_008.code, FUNGI_REQUIREMENT_008.name, FUNGI_REQUIREMENT_008.message, start, FUNGI_REQUIREMENT_008.suggestedFix);
                const close = this.skipBalancedRequirementBlock();
                return {
                    kind: "identifier",
                    value: "<invalid-requirement>",
                    location: this.spanFrom(start, close),
                };
            }
            const constraints = [];
            let ceilingReported = false;
            this.skipNewlines();
            while (!this.currentIs("symbol", "}") && !this.isEof()) {
                if (this.currentIs("symbol", ";")) {
                    this.advance();
                    this.skipNewlines();
                    continue;
                }
                const constraintStart = this.loc();
                if (this.current().kind === "keyword" &&
                    (this.current().value === "let" || this.current().value === "mut" || this.current().value === "readonly")) {
                    this.emit("FUNGI-PARSE-001", "UNEXPECTED_TOKEN", `Declarations are not permitted inside requirement expressions; found '${this.current().value}'.`, constraintStart, "Bind the value before the requirement block and reference the immutable result from a constraint.");
                    this.recoverToStatement();
                }
                else {
                    const expression = this.parseExpression();
                    const constraintEnd = this.peek(-1);
                    if (!this.containsInvalidRequirement(expression)) {
                        const constraint = {
                            kind: "requirementConstraint",
                            location: this.spanFrom(constraintStart, constraintEnd),
                            children: [expression],
                        };
                        if (parserPolicy.requirementConstraintCountGateK3(constraints.length + 1) === 1) {
                            constraints.push(constraint);
                        }
                        else if (!ceilingReported) {
                            ceilingReported = true;
                            this.emit(FUNGI_REQUIREMENT_005.code, FUNGI_REQUIREMENT_005.name, FUNGI_REQUIREMENT_005.message, constraint.location ?? constraintStart, FUNGI_REQUIREMENT_005.suggestedFix);
                        }
                    }
                    if (!this.isEof() &&
                        this.current().kind !== "newline" &&
                        !this.currentIs("symbol", ";") &&
                        !this.currentIs("symbol", "}")) {
                        this.emitUnexpected("Expected a newline, ';', or '}' after a requirement constraint.");
                        this.recoverToStatement();
                    }
                }
                if (this.currentIs("symbol", ";"))
                    this.advance();
                this.skipNewlines();
            }
            const close = this.expect("symbol", "}") ?? this.peek(-1);
            if (constraints.length === 0) {
                this.emit(FUNGI_REQUIREMENT_001.code, FUNGI_REQUIREMENT_001.name, FUNGI_REQUIREMENT_001.message, start, FUNGI_REQUIREMENT_001.suggestedFix);
            }
            return {
                kind: "requirementExpr",
                location: this.spanFrom(start, close),
                children: constraints,
            };
        }
        finally {
            this.requirementDepth--;
        }
    }
    /** Consume an already-open nested requirement block, including nested braces. */
    skipBalancedRequirementBlock() {
        let depth = 1;
        let last = this.peek(-1);
        while (!this.isEof() && depth > 0) {
            const tok = this.advance();
            last = tok;
            if (tok.kind === "symbol" && tok.value === "{")
                depth++;
            if (tok.kind === "symbol" && tok.value === "}")
                depth--;
        }
        return last;
    }
    containsInvalidRequirement(node) {
        if (node.kind === "identifier" && node.value === "<invalid-requirement>")
            return true;
        return (node.children ?? []).some((child) => this.containsInvalidRequirement(child));
    }
    spanFrom(start, end) {
        const startOffset = start.offset ?? end.start;
        const endOffset = Math.max(startOffset + 1, end.end);
        return {
            ...start,
            offset: startOffset,
            endLine: end.endLine,
            endColumn: end.endColumn,
            endOffset,
            length: endOffset - startOffset,
        };
    }
    /**
     * Parses the `is` readable form: `a is X`, `a is not X`, `a is greater than X`, etc.
     * Called from parseExpression() after consuming the left-hand side.
     * The `is` keyword has not been consumed yet when this method is called.
     */
    parseIsForm(left, _outerLoc) {
        const loc = this.loc();
        this.advance(); // consume "is"
        const next = this.current();
        // "is not [greater/less/equal to] X"
        if (next.kind === "identifier" && next.value === "not") {
            this.advance(); // "not"
            const nn = this.current();
            if (nn.kind === "identifier") {
                if (nn.value === "greater") {
                    this.advance();
                    if (this.current().value === "than")
                        this.advance();
                    const right = this.parseExpression(41);
                    return { kind: "binaryExpr", value: "<=", location: loc, children: [left, right], readableForm: "is not greater than" };
                }
                if (nn.value === "less") {
                    this.advance();
                    if (this.current().value === "than")
                        this.advance();
                    const right = this.parseExpression(41);
                    return { kind: "binaryExpr", value: ">=", location: loc, children: [left, right], readableForm: "is not less than" };
                }
                if (nn.value === "equal") {
                    this.advance();
                    if (this.current().value === "to")
                        this.advance();
                    const right = this.parseExpression(31);
                    return { kind: "binaryExpr", value: "!=", location: loc, children: [left, right], readableForm: "is not equal to" };
                }
            }
            // "is not X" → != X
            const right = this.parseExpression(31);
            return { kind: "binaryExpr", value: "!=", location: loc, children: [left, right], readableForm: "is not" };
        }
        // "is greater than [or equal to]"
        if (next.kind === "identifier" && next.value === "greater") {
            this.advance(); // "greater"
            if (this.current().value === "than")
                this.advance(); // "than"
            if (this.current().kind === "keyword" && this.current().value === "or") {
                this.advance(); // "or"
                if (this.current().value === "equal")
                    this.advance();
                if (this.current().value === "to")
                    this.advance();
                const right = this.parseExpression(41);
                return { kind: "binaryExpr", value: ">=", location: loc, children: [left, right], readableForm: "is greater than or equal to" };
            }
            const right = this.parseExpression(41);
            return { kind: "binaryExpr", value: ">", location: loc, children: [left, right], readableForm: "is greater than" };
        }
        // "is less than [or equal to]"
        if (next.kind === "identifier" && next.value === "less") {
            this.advance(); // "less"
            if (this.current().value === "than")
                this.advance(); // "than"
            if (this.current().kind === "keyword" && this.current().value === "or") {
                this.advance(); // "or"
                if (this.current().value === "equal")
                    this.advance();
                if (this.current().value === "to")
                    this.advance();
                const right = this.parseExpression(41);
                return { kind: "binaryExpr", value: "<=", location: loc, children: [left, right], readableForm: "is less than or equal to" };
            }
            const right = this.parseExpression(41);
            return { kind: "binaryExpr", value: "<", location: loc, children: [left, right], readableForm: "is less than" };
        }
        // "is equal to"
        if (next.kind === "identifier" && next.value === "equal") {
            this.advance(); // "equal"
            if (this.current().value === "to")
                this.advance(); // "to"
            const right = this.parseExpression(31);
            return { kind: "binaryExpr", value: "==", location: loc, children: [left, right], readableForm: "is equal to" };
        }
        // "is X" → left == X (catch-all equality)
        const right = this.parseExpression(31);
        return { kind: "binaryExpr", value: "==", location: loc, children: [left, right], readableForm: "is" };
    }
    /**
     * Handles prefix operators (`!`, unary `-`) before delegating to postfix.
     * Right-associative: `!(!x)` and `-(-(x))` both parse correctly.
     */
    parsePrefixExpression() {
        if (this.currentIs("operator", "!") || this.currentIs("operator", "-")) {
            const loc = this.loc();
            const op = this.current().value;
            this.advance();
            // Recursive for chained prefix ops: !!x, --x — each prefix level counts
            // toward FUNGI-PARSE-DEPTH-001 so unary chains cannot bypass the guard.
            if (parserPolicy.parseExprDepthGateK3(++this.exprDepth) !== 1) {
                this.exprDepth--;
                this.emit("FUNGI-PARSE-DEPTH-001", "EXCESSIVE_NESTING", `Expression nesting exceeds the maximum depth of ${MAX_EXPR_DEPTH} — refusing to parse (stack-exhaustion / denial-of-service guard).`, loc, "Flatten the expression: bind nested sub-expressions to intermediate `let` values instead of deeply nesting them.");
                throw new ParseAborted();
            }
            try {
                const operand = this.parsePrefixExpression();
                return { kind: "unaryExpr", value: op, location: loc, children: [operand] };
            }
            finally {
                this.exprDepth--;
            }
        }
        // W5a K3 (2026-07-08): `flip(expr)` — K3 negation, Verdict-only (A9: `!` stays
        // Bool-only; the type-checker rejects cross-application). Parentheses REQUIRED —
        // flip is an operator with exactly one governed operand, never a bare prefix.
        if (this.currentIs("keyword", "flip")) {
            const loc = this.loc();
            this.advance(); // consume flip
            this.expect("symbol", "(");
            const operand = this.parseExpression();
            this.expect("symbol", ")");
            return { kind: "unaryExpr", value: "flip", location: loc, children: [operand] };
        }
        // W5a K3: `all { e1 e2 … }` (min-fold; empty ⇒ UNKNOWN, never the vacuous-ALLOW
        // min identity) and `any { e1 e2 … }` (max-fold; empty ⇒ DENY, the max identity —
        // zero-trust). Children are newline/whitespace-separated Verdict expressions.
        if ((this.currentIs("keyword", "all") || this.currentIs("keyword", "any")) &&
            this.peekNonNewline(1)?.value === "{") {
            const loc = this.loc();
            const fold = this.current().value; // "all" | "any"
            this.advance(); // consume all/any
            this.skipNewlines();
            this.expect("symbol", "{");
            this.skipNewlines();
            const operands = [];
            while (!this.currentIs("symbol", "}") && !this.isEof()) {
                operands.push(this.parseExpression());
                this.skipNewlines();
            }
            this.expect("symbol", "}");
            return { kind: "k3FoldExpr", value: fold, location: loc, children: operands };
        }
        return this.parsePostfix();
    }
    /** Peek past newline tokens (for `all {` / `any {` lookahead). */
    peekNonNewline(offset) {
        let i = this.pos + offset;
        while (this.tokens[i]?.kind === "newline")
            i++;
        return this.tokens[i];
    }
    /** Handles postfix `?` (error propagation) and method chains. */
    parsePostfix() {
        let expr = this.parsePrimary();
        while (true) {
            // `.` member access: `receiver.member` or `receiver.method(args)`
            // `::` path separator: `module::submodule::symbol` — canonical Galerina module path syntax.
            // `::` is lexed as two consecutive `:` symbol tokens. We detect and consume both here,
            // treating `::` as structurally identical to `.` for member access resolution.
            const isDot = this.currentIs("symbol", ".");
            const isColonColon = this.currentIs("symbol", ":") && this.peek(1).kind === "symbol" && this.peek(1).value === ":";
            if (isDot || isColonColon) {
                // Member access or method call
                const loc = this.loc();
                if (isDot) {
                    this.advance(); // consume .
                }
                else {
                    this.advance(); // consume first :
                    this.advance(); // consume second :
                }
                const memberTok = this.current();
                const member = memberTok.value;
                this.advance();
                if (this.currentIs("symbol", "(")) {
                    // Method/path call: receiver.method(args) or module::fn(args)
                    this.advance(); // (
                    const args = this.parseArgList();
                    this.expect("symbol", ")");
                    expr = {
                        kind: "callExpr",
                        value: member,
                        location: loc,
                        children: [expr, ...args],
                        callStyle: "method",
                    };
                }
                else {
                    expr = { kind: "memberExpr", value: member, location: loc, children: [expr] };
                }
            }
            else if (this.currentIs("operator", "?")) {
                // Error propagation: expr?
                const loc = this.loc();
                this.advance();
                expr = { kind: "errorPropagation", location: loc, children: [expr] };
            }
            else {
                break;
            }
        }
        return expr;
    }
    parsePrimary() {
        const loc = this.loc();
        const tok = this.current();
        if (tok.kind === "contentBlock") {
            return this.parseTypedContentBlock();
        }
        if (tok.kind === "keyword" && tok.value === "requirement") {
            return this.parseRequirementExpr();
        }
        // `match` is also a value-producing expression (for example, on the RHS
        // of a binding or directly after `return`).  The statement dispatcher
        // already handles standalone matches; admitting it here keeps the AST
        // shape shared by statement and expression consumers.
        if (tok.kind === "keyword" && tok.value === "match") {
            return this.parseMatchExpr();
        }
        // Grouped expression
        if (tok.kind === "symbol" && tok.value === "(") {
            this.advance();
            const inner = this.parseExpression();
            this.expect("symbol", ")");
            return inner;
        }
        // String literal
        if (tok.kind === "string") {
            this.advance();
            return { kind: "stringLiteral", value: tok.value, location: loc };
        }
        // Char literal 'A'
        if (tok.kind === "char") {
            this.advance();
            return { kind: "charLiteral", value: tok.value, location: loc };
        }
        // Number literal (decimal, hex 0xFF, binary 0b1010, octal 0o755)
        if (tok.kind === "number") {
            this.advance();
            return { kind: "numberLiteral", value: tok.value, location: loc };
        }
        // List / array literal: [a, b, c] or []
        if (tok.kind === "symbol" && tok.value === "[") {
            this.advance(); // consume [
            const elements = [];
            this.skipNewlines();
            while (!this.currentIs("symbol", "]") && !this.isEof()) {
                elements.push(this.parseExpression());
                this.skipNewlines();
                if (this.currentIs("symbol", ",")) {
                    this.advance();
                    this.skipNewlines();
                }
                else {
                    break;
                }
            }
            this.expect("symbol", "]");
            return { kind: "listLiteral", value: "", location: loc, children: elements };
        }
        // Boolean literal
        if (tok.kind === "keyword" && (tok.value === "true" || tok.value === "false")) {
            this.advance();
            return { kind: "boolLiteral", value: tok.value, location: loc };
        }
        // Object/record literal or block statement.
        // Disambiguate by lookahead: if after { (skipping newlines) we see
        // `identifier :` or `keyword :`, it is a record literal { field: value, ... }.
        // `... identifier` (spread) makes it a record-update { ...base, field: value }.
        // Otherwise it is a block statement { stmt; ... }.
        if (tok.kind === "symbol" && tok.value === "{") {
            // Look ahead past newlines to find the first real token after {
            let peekOff = 1;
            while (this.peek(peekOff).kind === "newline")
                peekOff++;
            const firstReal = this.peek(peekOff);
            const secondReal = this.peek(peekOff + 1);
            // Empty {} → empty record literal
            const isEmpty = firstReal.kind === "symbol" && firstReal.value === "}";
            const isRecord = !isEmpty &&
                (firstReal.kind === "identifier" || firstReal.kind === "keyword") &&
                secondReal.kind === "symbol" && secondReal.value === ":";
            // { ...identifier ... } → record update / spread syntax
            // The lexer produces ".." (operator) + "." (symbol) for "..."
            const isSpread = !isEmpty && (
            // lexer emits ".." then "." for "..."
            ((firstReal.kind === "operator" && firstReal.value === "..") &&
                (secondReal.kind === "symbol" && secondReal.value === ".")) ||
                // fallback: single "..." operator token
                (firstReal.kind === "operator" && firstReal.value === "..."));
            if (isEmpty || isRecord) {
                return this.parseRecordLiteral(loc);
            }
            if (isSpread) {
                return this.parseRecordUpdateLiteral(loc);
            }
            return this.parseBlock();
        }
        // Identifier or function call
        if (tok.kind === "identifier") {
            this.advance();
            const name = tok.value;
            // `step flowName(args)` — DWI isolate call (DRCM Phase 5, task #40).
            // `step` is an identifier (not a keyword) followed by a flow call.
            // Parsed as: { kind: "callExpr", value: "step:<flowName>", children: args }
            // The interpreter executes the inner call normally and returns its result.
            // Full DWI isolation (fuel, shared-nothing) is WASM-tier only (task #103/#104).
            if (name === "step") {
                this.skipNewlines();
                const targetTok = this.current();
                if (targetTok.kind === "identifier") {
                    const targetName = targetTok.value;
                    this.advance(); // consume flow name
                    if (this.currentIs("symbol", "(")) {
                        this.advance(); // consume (
                        const stepArgs = this.parseArgList();
                        this.expect("symbol", ")");
                        return { kind: "callExpr", value: `step:${targetName}`, location: loc, children: stepArgs };
                    }
                    // Not a call — put back by returning both as identifiers chained
                    // (fallback: just return step as identifier, next token re-parsed)
                    // This case is unusual; emit the target as a memberExpr of step.
                    return { kind: "identifier", value: "step", location: loc };
                }
                return { kind: "identifier", value: "step", location: loc };
            }
            if (this.currentIs("symbol", "(")) {
                // Function call
                this.advance(); // (
                const args = this.parseArgList();
                this.expect("symbol", ")");
                return { kind: "callExpr", value: name, location: loc, children: args };
            }
            // Named record constructor: TypeName { field: val, ... } or TypeName {}
            // Disambiguate by lookahead: only treat as constructor if contents look
            // like `field :` pairs (same heuristic as anonymous record literals above).
            // This allows `let x = TypeName { a: 1, b: 2 }` in any expression position.
            if (!this.parsingRequireSubject && this.currentIs("symbol", "{")) {
                let peekOff = 1;
                while (this.peek(peekOff).kind === "newline")
                    peekOff++;
                const firstInside = this.peek(peekOff);
                const secondInside = this.peek(peekOff + 1);
                const isEmptyCtor = firstInside.kind === "symbol" && firstInside.value === "}";
                const isNamedCtor = !isEmptyCtor &&
                    (firstInside.kind === "identifier" || firstInside.kind === "keyword") &&
                    secondInside.kind === "symbol" && secondInside.value === ":";
                if (isEmptyCtor || isNamedCtor) {
                    const ctorLoc = this.loc();
                    this.advance(); // consume {
                    this.skipNewlines();
                    const fields = [];
                    while (!this.currentIs("symbol", "}") && !this.isEof()) {
                        this.skipNewlines();
                        if (this.currentIs("symbol", "}"))
                            break;
                        const fieldLoc = this.loc();
                        const fieldTok = this.current();
                        const fieldName = (fieldTok.kind === "identifier" || fieldTok.kind === "keyword")
                            ? fieldTok.value : "<field>";
                        this.advance(); // field name
                        this.expect("symbol", ":");
                        this.skipNewlines();
                        const fieldValue = this.parseExpression();
                        this.appendRecordField(fields, { kind: "identifier", value: fieldName, location: fieldLoc, children: [fieldValue] }, `Named record literal '${name}'`);
                        this.skipNewlines();
                        if (this.currentIs("symbol", ",")) {
                            this.advance();
                            this.skipNewlines();
                        }
                    }
                    this.expect("symbol", "}");
                    // Emitted as a #record node — identical to anonymous record in the interpreter.
                    // typeName is stored as metadata for future type-checker use (task #57).
                    return { kind: "callExpr", value: "#record", typeName: name, location: ctorLoc, children: fields };
                }
            }
            return { kind: "identifier", value: name, location: loc };
        }
        // Fallback for keywords used in expression position (e.g. Ok, Err, enum variants)
        if (tok.kind === "keyword") {
            this.advance();
            return { kind: "identifier", value: tok.value, location: loc };
        }
        this.emitUnexpected(`Expected expression, got "${tok.value}".`);
        this.advance();
        return { kind: "identifier", value: "<error>", location: loc };
    }
    /**
     * Parses a record/object literal: `{ field: expr, field2: expr2 }`.
     *
     * Records are stored as a callExpr with value "#record" and field children.
     * Each field is an identifier node whose value is the field name and whose
     * first child is the field value expression.
     *
     * This mirrors how named arguments are stored in call expressions, letting
     * the interpreter evaluate both forms with the same logic.
     *
     * Called when parsePrimary() detects `{ identifier :` or `{ }`.
     */
    parseRecordLiteral(loc) {
        this.advance(); // consume {
        this.skipNewlines();
        const fields = [];
        while (!this.currentIs("symbol", "}") && !this.isEof()) {
            this.skipNewlines();
            if (this.currentIs("symbol", "}"))
                break;
            const fieldLoc = this.loc();
            const fieldTok = this.current();
            const fieldName = fieldTok.kind === "identifier" || fieldTok.kind === "keyword"
                ? fieldTok.value : "<field>";
            this.advance(); // consume field name
            this.expect("symbol", ":");
            this.skipNewlines();
            const fieldValue = this.parseExpression();
            this.appendRecordField(fields, { kind: "identifier", value: fieldName, location: fieldLoc, children: [fieldValue] }, "Anonymous record literal");
            this.skipNewlines();
            if (this.currentIs("symbol", ",")) {
                this.advance();
                this.skipNewlines();
            }
        }
        this.expect("symbol", "}");
        return { kind: "callExpr", value: "#record", location: loc, children: fields };
    }
    /**
     * Parses a record update / spread literal: `{ ...base, field: value, ... }`.
     *
     * Stored as a callExpr with value "#record-update".
     * The first child is the spread expression (the base record).
     * Subsequent children are field nodes, each an identifier whose value is
     * the field name and whose first child is the field value expression.
     *
     * This mirrors the "#record" handling in parseRecordLiteral().
     */
    /** Returns true and advances if current position has a spread operator `...`. */
    consumeSpreadIfPresent() {
        // The lexer emits ".." (operator) then "." (symbol) for "..."
        if (this.currentIs("operator", "..") && this.peek(1).kind === "symbol" && this.peek(1).value === ".") {
            this.advance(); // consume ".."
            this.advance(); // consume "."
            return true;
        }
        // Fallback: in case lexer ever emits "..." as a single token
        if (this.currentIs("operator", "...")) {
            this.advance();
            return true;
        }
        return false;
    }
    parseRecordUpdateLiteral(loc) {
        this.advance(); // consume {
        this.skipNewlines();
        const children = [];
        // Parse the leading spread: ...base
        if (this.consumeSpreadIfPresent()) {
            const spreadLoc = this.loc();
            const spreadExpr = this.parsePrimary();
            children.push({ kind: "identifier", value: "#spread", location: spreadLoc, children: [spreadExpr] });
            this.skipNewlines();
            if (this.currentIs("symbol", ",")) {
                this.advance();
                this.skipNewlines();
            }
        }
        // Parse remaining field assignments: field: value
        while (!this.currentIs("symbol", "}") && !this.isEof()) {
            this.skipNewlines();
            if (this.currentIs("symbol", "}"))
                break;
            // Additional spreads are allowed: { ...a, ...b, field: v }
            if (this.consumeSpreadIfPresent()) {
                const spreadLoc = this.loc();
                const spreadExpr = this.parsePrimary();
                children.push({ kind: "identifier", value: "#spread", location: spreadLoc, children: [spreadExpr] });
                this.skipNewlines();
                if (this.currentIs("symbol", ",")) {
                    this.advance();
                    this.skipNewlines();
                }
                continue;
            }
            const fieldLoc = this.loc();
            const fieldTok = this.current();
            const fieldName = fieldTok.kind === "identifier" || fieldTok.kind === "keyword"
                ? fieldTok.value : "<field>";
            this.advance(); // consume field name
            this.expect("symbol", ":");
            this.skipNewlines();
            const fieldValue = this.parseExpression();
            children.push({
                kind: "identifier",
                value: fieldName,
                location: fieldLoc,
                children: [fieldValue],
            });
            this.skipNewlines();
            if (this.currentIs("symbol", ",")) {
                this.advance();
                this.skipNewlines();
            }
        }
        this.expect("symbol", "}");
        return { kind: "callExpr", value: "#record-update", location: loc, children };
    }
    parseArgList() {
        const args = [];
        while (!this.currentIs("symbol", ")") && !this.isEof()) {
            this.skipNewlines();
            if (this.currentIs("symbol", ")"))
                break;
            // Named argument: name: value
            // Also accept keyword tokens as labels (e.g. AuditLog.write(event: "Test"))
            if ((this.current().kind === "identifier" || this.current().kind === "keyword") &&
                this.peek(1).kind === "symbol" &&
                this.peek(1).value === ":") {
                const loc = this.loc();
                const label = this.current().value;
                this.advance(); // name
                this.advance(); // :
                const val = this.parseExpression();
                args.push({ kind: "identifier", value: label, location: loc, children: [val] });
            }
            else {
                args.push(this.parseExpression());
            }
            this.skipNewlines();
            if (this.currentIs("symbol", ",")) {
                this.advance();
            }
        }
        return args;
    }
    // ── Generic block parser (for intent, governance, api) ────────────────────
    /**
     * Parses a named block declaration that is not yet fully specified.
     * Consumes until the matching closing `}`.
     */
    /**
     * Parses a feature-gate attribute directive:
     *   @experimental_profile(name: "drcm_core_v1", status: "planned_phase_5") { ... }
     *
     * First-class AST node (attributeDecl) — grammar is fully validated.
     * In --release mode: inner block is stored as children but verification/emission skipped.
     * In --enable-experimental-profile=X: full pipeline applies to inner block.
     *
     * AST: { kind: "attributeDecl", value: "experimental_profile",
     *        children: [arg1, arg2, ..., blockNode] }
     * Each arg: { kind: "identifier", value: "key", children: [stringLiteral("val")] }
     */
    parseAttributeDirective() {
        const loc = this.loc();
        this.advance(); // consume @
        // Read attribute name (e.g. "experimental_profile")
        const nameTok = this.current();
        const attrName = (nameTok.kind === "identifier" || nameTok.kind === "keyword")
            ? nameTok.value : "unknown";
        if (nameTok.kind === "identifier" || nameTok.kind === "keyword")
            this.advance();
        this.skipNewlines();
        // Parse attribute argument list: (key: "val", key: "val")
        const args = [];
        if (this.currentIs("symbol", "(")) {
            this.advance(); // consume (
            this.skipNewlines();
            while (!this.currentIs("symbol", ")") && !this.isEof()) {
                this.skipNewlines();
                if (this.currentIs("symbol", ")"))
                    break;
                const argLoc = this.loc();
                const keyTok = this.current();
                const key = (keyTok.kind === "identifier" || keyTok.kind === "keyword")
                    ? keyTok.value : "";
                if (keyTok.kind === "identifier" || keyTok.kind === "keyword")
                    this.advance();
                if (this.currentIs("symbol", ":"))
                    this.advance();
                this.skipNewlines();
                // Value: string literal
                const valTok = this.current();
                let val = "";
                if (valTok.kind === "string") {
                    val = valTok.value;
                    this.advance();
                }
                else if (valTok.kind === "identifier" || valTok.kind === "keyword") {
                    val = `"${valTok.value}"`;
                    this.advance();
                }
                if (key !== "") {
                    args.push({
                        kind: "identifier",
                        value: key,
                        location: argLoc,
                        children: [{ kind: "stringLiteral", value: val, location: argLoc }],
                    });
                }
                this.skipNewlines();
                if (this.currentIs("symbol", ","))
                    this.advance();
            }
            this.expect("symbol", ")");
            this.skipNewlines();
        }
        // Parse the body block { ... }.
        // The inner content may contain forward-looking DRCM keywords (step, invariant, etc.)
        // that aren't implemented yet. We skip the content with brace-counting and store it
        // as a raw "block" placeholder. When each DRCM phase ships, the inner block will be
        // fully parsed. Grammar errors in the outer structure (@, name, args, braces) ARE caught.
        let body = { kind: "block", location: loc };
        if (this.currentIs("symbol", "{")) {
            const blockLoc = this.loc();
            this.skipBalancedBraces(); // skip inner content — forward-looking syntax not yet parsed
            body = { kind: "block", value: "__experimental__", location: blockLoc };
        }
        return {
            kind: "attributeDecl",
            value: attrName,
            location: loc,
            children: [...args, body],
        };
    }
    parseGenericBlock(kind) {
        const loc = this.loc();
        const keyword = this.current().value;
        const start = this.pos;
        this.advance(); // consume keyword
        let name = "";
        if (this.current().kind === "identifier") {
            name = this.current().value;
            this.advance();
        }
        const marker = { kind: "identifier", value: "unsupported:api-declaration-integrity", location: loc };
        const headerValid = kind === "governanceDecl" || name !== "";
        let offset = 0;
        while (this.peek(offset).kind === "newline" || isTypeComment(this.peek(offset))) offset++;
        const opening = this.peek(offset);
        let closed = false;
        let opened = false;
        if (opening.kind === "symbol" && opening.value === "{") {
            this.skipNewlines();
            this.advance();
            opened = true;
            let depth = 1;
            while (!this.isEof()) {
                if (this.currentIs("symbol", "{")) depth++;
                if (this.currentIs("symbol", "}")) depth--;
                this.advance();
                if (depth === 0) {
                    closed = true;
                    break;
                }
            }
        }
        if (kind === "governanceDecl") {
            // GNG-03 doctrine (2026-07-08): a top-level governance block has no
            // consumers in the compiler. Never accept a security directive that does nothing.
            this.emit("FUNGI-SYNTAX-013", "INERT_GOVERNANCE_BLOCK", "Governance block 'governance { … }' is not an enforced construct — nothing in the compiler or verifier consumes it, so it would document governance that does not exist (the GNG-03 declarative-only fail-open). Use contract/authority/policy/guard blocks, which ARE verified.", loc, "Move the rules into a verified construct: contract { … } / authority { … } / policy { … }.");
            refuseGovernanceDeclaration();
            if (!opened) this.discardTypeAssumptionLine();
            return { kind, value: (keyword + " " + name).trim(), location: loc, children: [marker] };
        }
        const tokens = this.tokens.slice(start, this.pos)
            .filter(t => !isTypeComment(t))
            .map(t => ({ kind: t.kind, value: t.value }));
        const result = headerValid && opened
            ? readApiDeclaration(tokens, closed)
            : readApiDeclaration([], false);
        if (result.verdict !== 1) {
            if (!opened) this.discardTypeAssumptionLine();
            this.emit("FUNGI-CONTRACT-033", "API_DECLARATION_INVALID",
                "API declaration '" + (keyword + " " + name).trim() + "': " +
                (headerValid && opened ? result.message : "expected 'api Name { ... }' with no other header content."),
                loc, "Use a complete, documented API declaration.");
            return { kind, value: (keyword + " " + name).trim(), location: loc, children: [marker] };
        }
        while (isTypeComment(this.current())) this.advance();
        if (!this.isEof() && this.current().kind !== "newline") {
            this.discardTypeAssumptionLine();
            this.emit("FUNGI-CONTRACT-033", "API_DECLARATION_INVALID",
                "API declaration '" + result.node.value + "': unexpected content follows the closing brace.",
                loc, "Put the next declaration on a new line.");
            return { kind, value: result.node.value, location: loc, children: [marker] };
        }
        return { ...result.node, location: loc, apiTokens: tokens };
    }
    contractDeclarationPolicy() {
        if (this.contractDeclarationReader === undefined)
            this.contractDeclarationReader = createContractDeclarationReader();
        return this.contractDeclarationReader;
    }
    refuseContractDeclaration(loc, message) {
        this.emit("FUNGI-CONTRACT-029", "CONTRACT_DECLARATION_INVALID", message, loc,
            "Use documented contract clauses and a single string intent.");
        return { kind: "identifier", value: "unsupported:contract-declaration", location: loc };
    }
    parseIntentDecl(inContract = false) {
        const loc = this.loc();
        this.advance(); // consume "intent"
        const reader = this.contractDeclarationPolicy();
        const comments = ["comment", "docComment", "govComment", "genComment"];
        let form = 2;
        let terminated = false;
        let overflow = false;
        const tokens = [];
        const collect = () => {
            const t = this.advance();
            if (tokens.length < 2048) tokens.push(t);
            else overflow = true;
        };
        if (this.currentIs("symbol", "{")) {
            form = 1;
            this.advance();
            let depth = 1;
            while (!this.isEof()) {
                if (this.currentIs("symbol", "}")) {
                    depth--;
                    if (depth === 0) {
                        this.advance();
                        terminated = true;
                        break;
                    }
                } else if (this.currentIs("symbol", "{")) {
                    depth++;
                }
                collect();
            }
        } else {
            if (this.currentIs("operator", "=")) {
                form = 3;
                this.advance();
                this.skipNewlines();
            }
            if (this.current().kind === "string") collect();
            while (!this.isEof()) {
                if (comments.includes(this.current().kind)) {
                    this.advance();
                    continue;
                }
                if (reader.endsIntent(this.current(), inContract)) {
                    terminated = true;
                    break;
                }
                if (inContract !== true && this.currentIs("symbol", "{")) {
                    terminated = true;
                    break;
                }
                if (this.currentIs("symbol", "{")) {
                    let depth = 0;
                    while (!this.isEof()) {
                        if (this.currentIs("symbol", "{")) depth++;
                        if (this.currentIs("symbol", "}")) depth--;
                        collect();
                        if (depth === 0) break;
                    }
                    continue;
                }
                collect();
            }
            if (this.isEof()) terminated = true;
        }
        const verdict = overflow ? -1 : reader.intent(form, tokens, terminated);
        if (verdict !== 1) {
            const marker = this.refuseContractDeclaration(loc,
                "The intent declaration must contain exactly one non-empty string: intent { \"...\" }, intent \"...\" or intent = \"...\".");
            return { kind: "intentDecl", value: "", location: loc, children: [marker] };
        }
        const text = tokens.find(t => t.kind === "string").value;
        return { kind: "intentDecl", value: text.slice(1, -1), location: loc };
    }
    /**
     * Parses an `authority { kind target reason "..." audit required/optional require effect.name }` block.
     *
     * Syntax:
     *   authority share Payments.processor {
     *     reason "needed for processing"
     *     audit required
     *     require payment.write
     *   }
     *
     * Stored as: { kind: "authorityDecl", value: "<authority-kind>", children: [...clauses] }
     * where authority-kind is share | delegate | grant | <identifier>
     */
    parseAuthorityBlock() {
        const loc = this.loc();
        this.advance(); // consume "authority"
        this.skipNewlines();
        // Authority kind: share | delegate | grant | identifier
        let authorityKind = "";
        if (this.current().kind === "keyword" || this.current().kind === "identifier") {
            authorityKind = this.current().value;
            this.advance();
            this.skipNewlines();
        }
        // Optional authority target: qualified name (e.g. Payments.processor)
        let target = "";
        if (this.current().kind === "identifier") {
            target = this.current().value;
            this.advance();
            // Consume dot-path continuations
            while (this.currentIs("symbol", ".")) {
                this.advance();
                if (this.current().kind === "identifier" || this.current().kind === "keyword") {
                    target += "." + this.current().value;
                    this.advance();
                }
                else
                    break;
            }
            this.skipNewlines();
        }
        const children = [];
        if (target !== "") {
            children.push({ kind: "identifier", value: `target:${target}`, location: loc });
        }
        if (!this.currentIs("symbol", "{")) {
            return { kind: "authorityDecl", value: authorityKind || "authority", location: loc, children };
        }
        this.advance(); // consume {
        this.skipNewlines();
        while (!this.currentIs("symbol", "}") && !this.isEof()) {
            const tok = this.current();
            const clauseLoc = this.loc();
            // reason "string"
            if ((tok.kind === "keyword" || tok.kind === "identifier") && tok.value === "reason") {
                this.advance();
                this.skipNewlines();
                let reasonText = "";
                if (this.current().kind === "string") {
                    const raw = this.current().value;
                    reasonText = raw.startsWith('"') && raw.endsWith('"') ? raw.slice(1, -1) : raw;
                    this.advance();
                }
                children.push({ kind: "stringLiteral", value: reasonText, location: clauseLoc });
                this.skipNewlines();
                continue;
            }
            // audit required | optional
            if ((tok.kind === "keyword" || tok.kind === "identifier") && tok.value === "audit") {
                this.advance();
                this.skipNewlines();
                let auditLevel = "required";
                if (this.current().kind === "keyword" || this.current().kind === "identifier") {
                    auditLevel = this.current().value;
                    this.advance();
                }
                children.push({ kind: "identifier", value: `audit:${auditLevel}`, location: clauseLoc });
                this.skipNewlines();
                continue;
            }
            // require effect.name
            if ((tok.kind === "keyword" || tok.kind === "identifier") && tok.value === "require") {
                this.advance();
                this.skipNewlines();
                let req = "";
                // Consume a dot-path identifier (e.g. payment.write → "payment" "." "write")
                if (this.current().kind === "identifier" || this.current().kind === "keyword") {
                    req = this.current().value;
                    this.advance();
                    while (this.currentIs("symbol", ".")) {
                        this.advance(); // consume "."
                        if (this.current().kind === "identifier" || this.current().kind === "keyword") {
                            req += "." + this.current().value;
                            this.advance();
                        }
                        else
                            break;
                    }
                }
                children.push({ kind: "effectRef", value: req.trim(), location: clauseLoc });
                this.skipNewlines();
                continue;
            }
            // A23: an unknown BLOCK inside authority {} is rejected, never drained
            if (this.currentIs("symbol", "{")) {
                this.rejectUnknownBlockIn("authority { }");
            }
            else {
                this.advance();
            }
            this.skipNewlines();
        }
        this.expect("symbol", "}");
        return { kind: "authorityDecl", value: authorityKind || "authority", location: loc, children };
    }
    /**
     * Parses a `policy { purpose "tag" allow TypeRef to "action" deny TypeRef require effectName }` block.
     *
     * @deprecated Use `access {}` for inline capability negotiation blocks.
     *
     * NOTE: The `policy` keyword is RESERVED for future State Mutation Governance
     * (permitted transitions on `mut` variables — how state is allowed to change over time).
     * See: galerina-build-roadmap.md — Tower-Native Syntax v2.1 spec.
     *
     * For now: accepted silently as an alias for `access {}`. Will become FUNGI-SYNTAX-LEGACY-003
     * in a future version.
     *
     * Syntax:
     *   policy {
     *     purpose "data-processing"
     *     allow Payment to "process"
     *     deny RawCard
     *     require payment.write
     *   }
     *
     * Stored as: { kind: "policyDecl", value: "policy", children: [...clauses] }
     */
    parsePolicyBlock() {
        const loc = this.loc();
        this.advance(); // consume "policy"
        this.skipNewlines();
        const children = [];
        // Optional name after keyword
        let policyName = "policy";
        if (this.current().kind === "identifier") {
            policyName = this.current().value;
            this.advance();
            this.skipNewlines();
        }
        if (!this.currentIs("symbol", "{")) {
            return { kind: "policyDecl", value: policyName, location: loc, children };
        }
        this.advance(); // consume {
        this.skipNewlines();
        while (!this.currentIs("symbol", "}") && !this.isEof()) {
            const tok = this.current();
            const clauseLoc = this.loc();
            // purpose "machine-readable-tag"
            if ((tok.kind === "keyword" || tok.kind === "identifier") && tok.value === "purpose") {
                this.advance();
                this.skipNewlines();
                let purposeText = "";
                if (this.current().kind === "string") {
                    const raw = this.current().value;
                    purposeText = raw.startsWith('"') && raw.endsWith('"') ? raw.slice(1, -1) : raw;
                    this.advance();
                }
                else if (this.current().kind === "identifier" || this.current().kind === "keyword") {
                    purposeText = this.current().value;
                    this.advance();
                }
                children.push({ kind: "identifier", value: `purpose:${purposeText}`, location: clauseLoc });
                this.skipNewlines();
                continue;
            }
            // allow TypeRef [to "action"]
            if ((tok.kind === "keyword" || tok.kind === "identifier") && tok.value === "allow") {
                this.advance();
                this.skipNewlines();
                const typeRef = this.parseTypeRef();
                let action = "";
                this.skipNewlines();
                if ((this.current().kind === "keyword" || this.current().kind === "identifier") && this.current().value === "to") {
                    this.advance();
                    this.skipNewlines();
                    if (this.current().kind === "string") {
                        const raw = this.current().value;
                        action = raw.startsWith('"') && raw.endsWith('"') ? raw.slice(1, -1) : raw;
                        this.advance();
                    }
                }
                children.push({ kind: "typeRef", value: `allow:${typeRef.value ?? ""}${action !== "" ? ` to ${action}` : ""}`, location: clauseLoc });
                this.skipNewlines();
                continue;
            }
            // deny TypeRef
            if ((tok.kind === "keyword" || tok.kind === "identifier") && tok.value === "deny") {
                this.advance();
                this.skipNewlines();
                const typeRef = this.parseTypeRef();
                children.push({ kind: "typeRef", value: `deny:${typeRef.value ?? ""}`, location: clauseLoc });
                this.skipNewlines();
                continue;
            }
            // require effectName
            if ((tok.kind === "keyword" || tok.kind === "identifier") && tok.value === "require") {
                this.advance();
                this.skipNewlines();
                let req = "";
                // Consume a dot-path identifier (e.g. payment.write → "payment" "." "write")
                if (this.current().kind === "identifier" || this.current().kind === "keyword") {
                    req = this.current().value;
                    this.advance();
                    while (this.currentIs("symbol", ".")) {
                        this.advance(); // consume "."
                        if (this.current().kind === "identifier" || this.current().kind === "keyword") {
                            req += "." + this.current().value;
                            this.advance();
                        }
                        else
                            break;
                    }
                }
                children.push({ kind: "effectRef", value: req.trim(), location: clauseLoc });
                this.skipNewlines();
                continue;
            }
            // Hierarchical Policy Inheritance: parent_policy: ParentPolicyName (task #72)
            // Declares that this policy INHERITS from a parent policy ceiling.
            // The governance verifier enforces: child permitted_effects ⊆ parent permitted_effects.
            // This prevents privilege escalation through policy derivation.
            // Syntax: parent_policy: FinanceDomainGuard
            if ((tok.kind === "keyword" || tok.kind === "identifier") && tok.value === "parent_policy") {
                this.advance(); // consume "parent_policy"
                this.skipNewlines();
                // consume optional colon
                if (this.currentIs("symbol", ":")) {
                    this.advance();
                    this.skipNewlines();
                }
                let parentName = "";
                if (this.current().kind === "identifier") {
                    parentName = this.current().value;
                    this.advance();
                }
                children.push({ kind: "identifier", value: `parent_policy:${parentName}`, location: clauseLoc });
                this.skipNewlines();
                continue;
            }
            // Domain Guard Policy: permitted_effects { effect.name, ... }
            // Stores each effect name as an effectRef child of a "permitted_effects" sub-block.
            if ((tok.kind === "keyword" || tok.kind === "identifier") && tok.value === "permitted_effects") {
                children.push(this.parseDomainGuardList("permitted_effects"));
                this.skipNewlines();
                continue;
            }
            // Domain Guard Policy: permitted_capabilities { SystemCapability.X(...) }
            // Stored as a generic sub-block for now; full structured parsing in DRCM Phase 4.
            if ((tok.kind === "keyword" || tok.kind === "identifier") && tok.value === "permitted_capabilities") {
                children.push(this.parseContractSubBlock("permitted_capabilities"));
                this.skipNewlines();
                continue;
            }
            // Domain Guard Policy: enforced_limits { max_memory_ceiling: 4MB, ... }
            // Stores each limit as an identifier child: "max_memory_ceiling:4MB" etc.
            if ((tok.kind === "keyword" || tok.kind === "identifier") && tok.value === "enforced_limits") {
                children.push(this.parseDomainGuardLimits());
                this.skipNewlines();
                continue;
            }
            // Emergency overlay: emergency { on X { deny Y } }
            // DRCM Phase 4 (task #39): delegate to parseEmergencyBlock() for structured AST.
            if ((tok.kind === "keyword" || tok.kind === "identifier") && tok.value === "emergency") {
                children.push(this.parseEmergencyBlock());
                this.skipNewlines();
                continue;
            }
            // A23: an unknown BLOCK inside policy {} is rejected, never drained
            if (this.currentIs("symbol", "{")) {
                this.rejectUnknownBlockIn("policy { }");
            }
            else {
                this.advance();
            }
            this.skipNewlines();
        }
        this.expect("symbol", "}");
        return { kind: "policyDecl", value: policyName, location: loc, children };
    }
    /**
     * Parse: guard Name { permitted_effects {} enforced_limits {} parent_policy: X emergency {} }
     *
     * `guard` is the v2.2 canonical name for top-level domain ceiling declarations.
     * Replaces the `policy Name {}` form. The governance verifier performs the
     * Differential Proof: contract [conforms_to: Name] effects ⊆ guard.permitted_effects.
     *
     * Accepts all the same sub-blocks as parsePolicyBlock() for named policies.
     * Stored as: { kind: "guardDecl", value: guardName, children: [...clauses] }
     */
    parseGuardDecl() {
        const loc = this.loc();
        this.advance(); // consume "guard"
        this.skipNewlines();
        let guardName = "guard";
        if (this.current().kind === "identifier") {
            guardName = this.current().value;
            this.advance();
            this.skipNewlines();
        }
        // Delegate to the same sub-block parsing as parsePolicyBlock but produce guardDecl
        const children = [];
        if (!this.currentIs("symbol", "{")) {
            return { kind: "guardDecl", value: guardName, location: loc, children };
        }
        this.advance(); // consume {
        this.skipNewlines();
        while (!this.currentIs("symbol", "}") && !this.isEof()) {
            const tok = this.current();
            const clauseLoc = this.loc();
            if ((tok.kind === "keyword" || tok.kind === "identifier") && tok.value === "parent_policy") {
                this.advance();
                this.skipNewlines();
                if (this.currentIs("symbol", ":")) {
                    this.advance();
                    this.skipNewlines();
                }
                let parentName = "";
                if (this.current().kind === "identifier") {
                    parentName = this.current().value;
                    this.advance();
                }
                children.push({ kind: "identifier", value: `parent_policy:${parentName}`, location: clauseLoc });
                this.skipNewlines();
                continue;
            }
            if ((tok.kind === "keyword" || tok.kind === "identifier") && tok.value === "permitted_effects") {
                children.push(this.parseDomainGuardList("permitted_effects"));
                this.skipNewlines();
                continue;
            }
            if ((tok.kind === "keyword" || tok.kind === "identifier") && tok.value === "permitted_capabilities") {
                children.push(this.parseContractSubBlock("permitted_capabilities"));
                this.skipNewlines();
                continue;
            }
            if ((tok.kind === "keyword" || tok.kind === "identifier") && tok.value === "enforced_limits") {
                children.push(this.parseDomainGuardLimits());
                this.skipNewlines();
                continue;
            }
            if ((tok.kind === "keyword" || tok.kind === "identifier") && tok.value === "emergency") {
                children.push(this.parseEmergencyBlock());
                this.skipNewlines();
                continue;
            }
            // A23: an unknown BLOCK inside guard {} is rejected, never drained
            if (this.currentIs("symbol", "{"))
                this.rejectUnknownBlockIn("guard { }");
            else
                this.advance();
            this.skipNewlines();
        }
        this.expect("symbol", "}");
        return { kind: "guardDecl", value: guardName, location: loc, children };
    }
    /**
     * Parse `access { purpose allow deny require }` — capability negotiation at the flow boundary.
     *
     * This is the v2.1 replacement for inline `policy {}`. Position: between `contract {}` and `{ body }`.
     *
     * Syntax:
     *   access {
     *     purpose "data-processing"
     *     allow String to "process"
     *     deny RawInput
     *     require effect.name
     *   }
     *
     * Stored as: { kind: "accessDecl", value: "access", children: [...clauses] }
     *
     * Distinct from top-level named Domain Guard policies:
     *   - No `parent_policy:` clause (that's for named policies only)
     *   - No `emergency {}` sub-block (that's for named policies only)
     *   - Just: purpose, allow X to "action", deny Y, require effect.name
     */
    parseVerifiedAccessSecrets(mode) {
        const loc = this.loc();
        this.advance(); // consume "access" or "secrets"
        this.skipNewlines();
        const tokens = [];
        let closed = false;
        let malformed = false;
        if (this.currentIs("symbol", "{")) {
            this.advance();
            let depth = 0;
            while (!this.isEof()) {
                const t = this.current();
                if (this.currentIs("symbol", "}") && depth === 0) {
                    this.advance();
                    closed = true;
                    break;
                }
                if (this.currentIs("symbol", "{")) depth++;
                if (this.currentIs("symbol", "}")) depth--;
                if (tokens.length < 2048) {
                    tokens.push({
                        kind: t.kind,
                        value: t.value,
                        location: this.loc(),
                        duration: t.kind === "identifier" && wasmIsDurationSuffix(t.value),
                    });
                } else {
                    malformed = true;
                }
                this.advance();
            }
        }
        if (this.accessSecretsContractReader === undefined)
            this.accessSecretsContractReader = createAccessSecretsContractReader();
        const parsed = this.accessSecretsContractReader(mode, malformed ? [null] : tokens, closed);
        let children = parsed.entries;
        if (malformed || parsed.verdict !== 1) {
            this.emit("FUNGI-CONTRACT-027", "ACCESS_SECRETS_INVALID",
                "The " + (mode === 1 ? "access" : "secrets") + " block contains unsupported or malformed content" +
                (parsed.reason ? " (" + parsed.reason + ")" : "") + ".",
                loc,
                mode === 1 ? "Use purpose, allow, deny, require or grant inside access { }." :
                    "Use documented credential, rotation or bind declarations inside secrets { }.");
            children = [{ kind: "identifier", value: "unsupported:access-secrets-contract", location: loc }];
        }
        if (mode === 1) return { kind: "accessDecl", value: "access", location: loc, children };
        return { kind: "secretsBlock", location: loc, children };
    }
    parseAccessBlock() {
        return this.parseVerifiedAccessSecrets(1);
    }
    /**
     * Parse: static NAME = EXPR
     *
     * Defines a compile-time constant. The compiler substitutes the value everywhere
     * NAME appears — zero memory overhead, O(1) lookup.
     *
     * Used for: topology constants (MAX_NODES, FLOOR_PROOF), bitmask values (V_DPM bit positions).
     *
     * Syntax:
     *   static MAX_NODES = 2867
     *   static FLOOR_PROOF = 3
     */
    parseStaticDecl() {
        const loc = this.loc();
        this.advance(); // consume "static"
        this.skipNewlines();
        let name = "";
        if (this.current().kind === "identifier") {
            name = this.current().value;
            this.advance();
        }
        this.skipNewlines();
        // consume "="
        if (this.currentIs("operator", "=") || this.currentIs("symbol", "=")) {
            this.advance();
            this.skipNewlines();
        }
        const valueExpr = this.parseExpression();
        return {
            kind: "staticDecl",
            value: name,
            location: loc,
            children: [valueExpr],
        };
    }
    /**
     * Parse: bitfield NAME { field: BIT_POSITION, ... }
     *
     * Defines a type-safe V_DPM capability register. The compiler generates:
     *   NAME.field_name = (1 << BIT_POSITION)   for bitmask values
     *   NAME.BIT_field_name = BIT_POSITION        for bit positions
     *
     * Example:
     *   bitfield V_DPM {
     *     network_outbound: 0
     *     storage_write: 1
     *     secret_access: 2
     *   }
     *   // Usage: V_DPM.network_outbound = 1, V_DPM.storage_write = 2
     *
     * Used for: V_DPM governance registers, MMCP capability masks.
     * Replaces the verbose `pure flow VDPM_BIT_*() -> Int { return N }` pattern.
     */
    parseBitfieldDecl() {
        const loc = this.loc();
        this.advance(); // consume "bitfield"
        this.skipNewlines();
        let name = "";
        if (this.current().kind === "identifier") {
            name = this.current().value;
            this.advance();
            this.skipNewlines();
        }
        const fields = [];
        if (!this.currentIs("symbol", "{")) {
            return { kind: "bitfieldDecl", value: name, location: loc, children: fields };
        }
        this.advance(); // consume {
        this.skipNewlines();
        while (!this.currentIs("symbol", "}") && !this.isEof()) {
            const fieldLoc = this.loc();
            const tok = this.current();
            if (tok.kind === "identifier" || tok.kind === "keyword") {
                const fieldName = tok.value;
                this.advance();
                this.skipNewlines();
                // consume optional ":"
                if (this.currentIs("symbol", ":")) {
                    this.advance();
                    this.skipNewlines();
                }
                // bit position (integer literal)
                let bitPos = 0;
                if (this.current().kind === "number") {
                    bitPos = parseInt(this.current().value, 10);
                    this.advance();
                }
                fields.push({
                    kind: "identifier",
                    value: `${fieldName}:${bitPos}`,
                    location: fieldLoc,
                });
            }
            else {
                this.advance(); // skip unknown
            }
            // optional comma
            if (this.currentIs("symbol", ","))
                this.advance();
            this.skipNewlines();
        }
        if (this.currentIs("symbol", "}"))
            this.advance();
        return { kind: "bitfieldDecl", value: name, location: loc, children: fields };
    }
    /**
     * Parse: gate(condition) { flow ... }
     *
     * Wraps a flow with an admission guard. The compiler inserts a V_DPM capability
     * check (bit 8 = dag_edge_valid) at flow dispatch time. Only flows inside a gate
     * block are reachable from specific caller contexts.
     *
     * Syntax:
     *   gate(admin_only) {
     *     flow withdraw(amount: Int) -> Result
     *     contract { ... }
     *     { body }
     *   }
     *
     * The condition (e.g. admin_only) maps to a Domain Guard Policy name or a
     * V_DPM capability bit. Verified at compile time via the knownDomainGuards registry.
     *
     * Multiple flows may be wrapped in a single gate block.
     */
    parseGateBlock() {
        const loc = this.loc();
        this.advance(); // consume "gate"
        this.skipNewlines();
        // Optional (condition) — gate predicate / Domain Guard name
        let condition = "";
        if (this.currentIs("symbol", "(")) {
            this.advance(); // consume (
            this.skipNewlines();
            while (!this.currentIs("symbol", ")") && !this.isEof()) {
                if (this.current().kind === "identifier" || this.current().kind === "keyword") {
                    condition += this.current().value;
                    this.advance();
                }
                else {
                    this.advance();
                }
                this.skipNewlines();
            }
            if (this.currentIs("symbol", ")"))
                this.advance(); // consume )
            this.skipNewlines();
        }
        const children = [];
        if (!this.currentIs("symbol", "{")) {
            return { kind: "gateDecl", value: condition, location: loc, children };
        }
        this.advance(); // consume {
        this.skipNewlines();
        // Parse flows inside the gate block
        while (!this.currentIs("symbol", "}") && !this.isEof()) {
            this.skipNewlines();
            const tok = this.current();
            if ((tok.kind === "keyword" || tok.kind === "identifier") && tok.value === "flow") {
                // parseFlowDecl() expects to consume "flow" itself via this.expect("keyword", "flow")
                children.push(this.parseFlowDecl("flow"));
                this.skipNewlines();
                continue;
            }
            if ((tok.kind === "keyword" || tok.kind === "identifier") && tok.value === "secure") {
                children.push(this.parseSecureOrPureFlow());
                this.skipNewlines();
                continue;
            }
            if ((tok.kind === "keyword" || tok.kind === "identifier") && tok.value === "guarded") {
                children.push(this.parseGuardedFlow());
                this.skipNewlines();
                continue;
            }
            // A23: an unknown BLOCK inside gate(){} (admission guard) is rejected, never drained
            if (this.currentIs("symbol", "{"))
                this.rejectUnknownBlockIn("gate(…) { }");
            else
                this.advance();
            this.skipNewlines();
        }
        if (this.currentIs("symbol", "}"))
            this.advance(); // consume }
        return { kind: "gateDecl", value: condition, location: loc, children };
    }
    /**
     * Parse: emergency { on signalName { deny cap, quarantine, emergency } ... }
     *
     * Produces: { kind: "identifier", value: "emergency:block", children: [
     *   { kind: "emergencyTransitionDecl", value: "invariant_failure", children: [
     *     { kind: "identifier", value: "deny:network.outbound" },
     *     { kind: "identifier", value: "action:quarantine" },
     *   ] },
     *   ...
     * ]}
     *
     * Called from parsePolicyBlock() for the `emergency { }` sub-block.
     * The governance verifier (FUNGI-MONO-001/002) validates the transitions.
     *
     * DRCM Phase 4 (task #39).
     */
    parseEmergencyBlock() {
        const loc = this.loc();
        this.advance(); // consume "emergency"
        this.skipNewlines();
        const transitions = [];
        if (!this.currentIs("symbol", "{")) {
            return { kind: "identifier", value: "emergency:block", location: loc, children: transitions };
        }
        this.advance(); // consume {
        this.skipNewlines();
        while (!this.currentIs("symbol", "}") && !this.isEof()) {
            const tok = this.current();
            // on signalName { deny X, quarantine, emergency }
            if ((tok.kind === "keyword" || tok.kind === "identifier") && tok.value === "on") {
                const transLoc = this.loc();
                this.advance(); // consume "on"
                this.skipNewlines();
                // signal name
                let signal = "any_failure";
                if (this.current().kind === "identifier" || this.current().kind === "keyword") {
                    signal = this.current().value;
                    this.advance();
                    // Handle compound signals like "invariant_failure" (already single identifier)
                }
                this.skipNewlines();
                const actions = [];
                if (this.currentIs("symbol", "{")) {
                    this.advance(); // consume {
                    this.skipNewlines();
                    while (!this.currentIs("symbol", "}") && !this.isEof()) {
                        const actionTok = this.current();
                        const actionLoc = this.loc();
                        // deny effectName
                        if ((actionTok.kind === "keyword" || actionTok.kind === "identifier") && actionTok.value === "deny") {
                            this.advance(); // consume "deny"
                            this.skipNewlines();
                            let effName = "";
                            // dot-path effect name
                            if (this.current().kind === "identifier" || this.current().kind === "keyword") {
                                effName = this.current().value;
                                this.advance();
                                while (this.currentIs("symbol", ".")) {
                                    this.advance();
                                    if (this.current().kind === "identifier" || this.current().kind === "keyword") {
                                        effName += "." + this.current().value;
                                        this.advance();
                                    }
                                    else
                                        break;
                                }
                            }
                            actions.push({ kind: "identifier", value: `deny:${effName}`, location: actionLoc });
                            this.skipNewlines();
                            continue;
                        }
                        // quarantine — set quarantine_engaged flag
                        if ((actionTok.kind === "keyword" || actionTok.kind === "identifier") && actionTok.value === "quarantine") {
                            this.advance();
                            actions.push({ kind: "identifier", value: "action:quarantine", location: actionLoc });
                            this.skipNewlines();
                            continue;
                        }
                        // emergency — set emergency_mode flag
                        if ((actionTok.kind === "keyword" || actionTok.kind === "identifier") && actionTok.value === "emergency") {
                            this.advance();
                            actions.push({ kind: "identifier", value: "action:emergency_mode", location: actionLoc });
                            this.skipNewlines();
                            continue;
                        }
                        // halt — block all further execution
                        if ((actionTok.kind === "keyword" || actionTok.kind === "identifier") && actionTok.value === "halt") {
                            this.advance();
                            actions.push({ kind: "identifier", value: "action:halt", location: actionLoc });
                            this.skipNewlines();
                            continue;
                        }
                        // allow / grant — a capability EXPANSION. SURFACE it as an `allow:` action node
                        // (do NOT silently swallow it) so the governance verifier's FUNGI-MONO-001
                        // EMERGENCY_EXPANDS_CAPABILITY fires as a hard compile error: V_DPM is monotonically
                        // decreasing, so an emergency handler may only clear (deny) capabilities, never grant
                        // new ones. Before this, an unrecognised `allow X` fell through to the silent skip
                        // below, so the verifier never saw an `allow:` node — fail-silent permission widening.
                        if ((actionTok.kind === "keyword" || actionTok.kind === "identifier") &&
                            (actionTok.value === "allow" || actionTok.value === "grant")) {
                            this.advance(); // consume "allow"/"grant"
                            this.skipNewlines();
                            let effName = "";
                            // dot-path effect name (mirrors the `deny` branch above)
                            if (this.current().kind === "identifier" || this.current().kind === "keyword") {
                                effName = this.current().value;
                                this.advance();
                                while (this.currentIs("symbol", ".")) {
                                    this.advance();
                                    if (this.current().kind === "identifier" || this.current().kind === "keyword") {
                                        effName += "." + this.current().value;
                                        this.advance();
                                    }
                                    else
                                        break;
                                }
                            }
                            actions.push({ kind: "identifier", value: `allow:${effName}`, location: actionLoc });
                            this.skipNewlines();
                            continue;
                        }
                        // Unknown action — consume and skip
                        this.advance();
                        this.skipNewlines();
                    }
                    if (this.currentIs("symbol", "}"))
                        this.advance(); // consume }
                }
                transitions.push({
                    kind: "emergencyTransitionDecl",
                    value: signal,
                    location: transLoc,
                    children: actions,
                });
                this.skipNewlines();
                continue;
            }
            // A23: an unknown BLOCK inside emergency {} is rejected, never drained
            if (this.currentIs("symbol", "{"))
                this.rejectUnknownBlockIn("emergency { }");
            else
                this.advance();
            this.skipNewlines();
        }
        if (this.currentIs("symbol", "}"))
            this.advance(); // consume outer }
        return { kind: "identifier", value: "emergency:block", location: loc, children: transitions };
    }
    /**
     * Parses a Domain Guard list block: `permitted_effects { effect.name, effect2.name }`.
     * Returns a node with kind = the blockName and children = effectRef nodes (one per entry).
     */
    parseDomainGuardList(blockName) {
        const loc = this.loc();
        this.advance(); // consume block name
        this.skipNewlines();
        const entries = [];
        if (!this.currentIs("symbol", "{")) {
            return { kind: "identifier", value: blockName, location: loc, children: entries };
        }
        this.advance(); // consume {
        this.skipNewlines();
        while (!this.currentIs("symbol", "}") && !this.isEof()) {
            this.skipNewlines();
            if (this.currentIs("symbol", "}"))
                break;
            // Consume a dot-path effect name: e.g. gateway.charge, ledger.mutate
            const entryLoc = this.loc();
            let name = "";
            if (this.current().kind === "identifier" || this.current().kind === "keyword") {
                name = this.current().value;
                this.advance();
                while (this.currentIs("symbol", ".")) {
                    this.advance();
                    if (this.current().kind === "identifier" || this.current().kind === "keyword") {
                        name += "." + this.current().value;
                        this.advance();
                    }
                    else
                        break;
                }
            }
            if (name !== "") {
                entries.push({ kind: "effectRef", value: name, location: entryLoc });
            }
            this.skipNewlines();
            if (this.currentIs("symbol", ",")) {
                this.advance();
                this.skipNewlines();
            }
        }
        this.expect("symbol", "}");
        return { kind: "identifier", value: blockName, location: loc, children: entries };
    }
    /**
     * Parses `enforced_limits { max_memory_ceiling: 4MB, max_instructions_ceiling: 5_000_000 }`.
     * Each entry is stored as `identifier { value: "max_memory_ceiling", children: [stringLiteral("4MB")] }`.
     */
    parseDomainGuardLimits() {
        const loc = this.loc();
        this.advance(); // consume "enforced_limits"
        this.skipNewlines();
        const entries = [];
        if (!this.currentIs("symbol", "{")) {
            return { kind: "identifier", value: "enforced_limits", location: loc, children: entries };
        }
        this.advance(); // consume {
        this.skipNewlines();
        while (!this.currentIs("symbol", "}") && !this.isEof()) {
            this.skipNewlines();
            if (this.currentIs("symbol", "}"))
                break;
            const keyLoc = this.loc();
            // Key: identifier
            let key = "";
            if (this.current().kind === "identifier" || this.current().kind === "keyword") {
                key = this.current().value;
                this.advance();
            }
            this.skipNewlines();
            if (this.currentIs("symbol", ":")) {
                this.advance(); // consume :
                this.skipNewlines();
            }
            // Value: could be "4MB", an identifier, or a number
            let val = "";
            if (this.current().kind === "string") {
                const raw = this.current().value;
                val = raw.startsWith('"') && raw.endsWith('"') ? raw.slice(1, -1) : raw;
                this.advance();
            }
            else if (this.current().kind === "number") {
                val = this.current().value;
                this.advance();
                // Allow a suffix like MB, GB etc.
                if (this.current().kind === "identifier") {
                    val += this.current().value;
                    this.advance();
                }
            }
            else if (this.current().kind === "identifier") {
                val = this.current().value;
                this.advance();
            }
            if (key !== "") {
                entries.push({
                    kind: "identifier",
                    value: key,
                    location: keyLoc,
                    children: [{ kind: "stringLiteral", value: val, location: keyLoc }],
                });
            }
            this.skipNewlines();
            if (this.currentIs("symbol", ",")) {
                this.advance();
                this.skipNewlines();
            }
        }
        this.expect("symbol", "}");
        return { kind: "identifier", value: "enforced_limits", location: loc, children: entries };
    }
    /** Skips a balanced `{ ... }` block without parsing the interior. */
    skipBalancedBraces() {
        let depth = 0;
        while (!this.isEof()) {
            const tok = this.current();
            if (tok.kind === "symbol" && tok.value === "{") {
                depth++;
                this.advance();
            }
            else if (tok.kind === "symbol" && tok.value === "}") {
                depth--;
                this.advance();
                if (depth <= 0)
                    break;
            }
            else {
                this.advance();
            }
        }
    }
    /**
     * A23/M4 (2026-07-08, PROMPT-syntax-update §8): an unrecognized `{ … }` block
     * inside a governance-bearing context (contract / secrets / authority / policy /
     * guard / access / gate / emergency / contract-set / import-assimilate) is a
     * compile ERROR — then the block is skipped purely as RECOVERY so later
     * diagnostics still surface. The old behaviour silently DRAINED the block,
     * which made a future or mistyped governance directive invisible to every
     * verifier while the file still signed (CWE-693; RD-0234b Class-D shape, and
     * the version-skew trap: a v2 block inside a v1 parser must fail closed).
     *
     * Call this ONLY where the current token is the opening `{` of a block the
     * caller's grammar does not recognise. Plain unknown WORD tokens may still be
     * advanced over by callers (grammar breadth) — the deny-by-default boundary
     * here is the BLOCK, whose contents would otherwise vanish wholesale.
     */
    rejectUnknownBlockIn(context) {
        const prev = this.peek(-1);
        const blockName = prev.kind === "identifier" || prev.kind === "keyword" || prev.kind === "string"
            ? prev.value
            : "<anonymous>";
        this.emit("FUNGI-SYNTAX-011", "UNKNOWN_GOVERNANCE_BLOCK", `Unrecognized block '${blockName} { … }' inside ${context} — rejected (deny-by-default). ` +
            `Unknown governance content cannot be silently ignored: a drained block is invisible to ` +
            `every verifier, so a future or mistyped directive would be neutered while the build ` +
            `still signs. Remove the block, fix the spelling, or upgrade the compiler.`, this.loc(), `Check the spelling of '${blockName}' against the documented ${context} grammar, or remove the block.`);
        this.skipBalancedBraces(); // recovery only — the error above already fails the build
    }
    /**
     * Consume a balanced `{ … }` block and return its token text (space-joined).
     * Used inside KNOWN contract sub-blocks where a nested block is legitimate
     * structured content (`retries { network.outbound { attempts 3 } }`,
     * `types { PaymentResult { … } }`): the content is COLLECTED into the AST
     * value instead of being dropped, so verifiers and audits can still see it.
     * (A23 companion: reject at unknown-section boundaries, collect inside known
     * sections — never silently drop either way.)
     */
    collectBalancedText() {
        const parts = [];
        let depth = 0;
        while (!this.isEof()) {
            const tok = this.current();
            if (tok.kind === "symbol" && tok.value === "{") {
                depth++;
                parts.push("{");
                this.advance();
            }
            else if (tok.kind === "symbol" && tok.value === "}") {
                depth--;
                parts.push("}");
                this.advance();
                if (depth <= 0)
                    break;
            }
            else {
                if (tok.kind !== "newline")
                    parts.push(tok.value);
                this.advance();
            }
        }
        return parts.join(" ");
    }
    // ── Compute target block ──────────────────────────────────────────────────
    /**
     * Parses a `compute target <kind> { ... }` block.
     *
     * Syntax: compute target (cpu | gpu | npu | best) { body }
     *
     * This is a post-v1 runtime feature. The parser accepts the syntax now so
     * that Galerina source files with compute blocks can be parsed without errors.
     * Semantic enforcement (effect routing, tensor type checking) is Phase 7+.
     *
     * Ref: ../ZTF-Knowledge-Bases/governed-compute-chain.md
     */
    parseComputeTarget() {
        const loc = this.loc();
        this.advance(); // consume "compute"
        this.skipNewlines();
        // Expect "target" as a reserved keyword in v1.
        if ((this.current().kind === "identifier" || this.current().kind === "keyword") &&
            this.current().value === "target") {
            this.advance();
        }
        else {
            this.emitUnexpected(`Expected "target" after "compute", got "${this.current().value}".`);
        }
        this.skipNewlines();
        // Target kind: cpu | gpu | npu | best — identifiers or keywords
        let targetKind = "cpu";
        if (this.current().kind === "identifier" || this.current().kind === "keyword") {
            targetKind = this.current().value;
            this.advance();
        }
        else {
            this.emitUnexpected(`Expected compute target kind (cpu, gpu, npu, best), got "${this.current().value}".`);
        }
        this.skipNewlines();
        const body = this.parseBlock();
        return {
            kind: "computeTargetBlock",
            value: targetKind,
            location: loc,
            children: [body],
        };
    }
    // ── Hardware hint (prefer [...]) ─────────────────────────────────────────
    /**
     * Parses `prefer [gpu]`, `prefer [npu]`, `prefer [apu]`, `prefer [cpu]`,
     * or `prefer [npu, gpu, cpu]` (priority list).
     *
     * This is a hardware preference hint only. The parser preserves it as a
     * `preferHint` AST node. The SemanticGraph and ExecutionPlanner decide
     * what the hint means for each backend. The parser does NOT validate
     * hardware compatibility — that is a compiler/planner concern.
     *
     * Sets NodeFlags.HasCompute on the enclosing flow declaration.
     */
    parsePreferHint() {
        const loc = this.loc();
        this.advance(); // consume "prefer"
        this.skipNewlines();
        const targets = [];
        if (this.currentIs("symbol", "[")) {
            this.advance(); // consume [
            while (!this.currentIs("symbol", "]") && !this.isEof()) {
                this.skipNewlines();
                const tok = this.current();
                if (tok.kind === "identifier" || tok.kind === "keyword") {
                    targets.push(tok.value);
                    this.advance();
                }
                else if (this.currentIs("symbol", ",")) {
                    this.advance();
                }
                else {
                    this.advance(); // skip unexpected
                }
            }
            if (this.currentIs("symbol", "]"))
                this.advance(); // consume ]
        }
        else {
            // Bare `prefer gpu` (no brackets) — accept as shorthand
            const tok = this.current();
            if (tok.kind === "identifier" || tok.kind === "keyword") {
                targets.push(tok.value);
                this.advance();
            }
        }
        // Encode targets as value string: "npu,gpu,cpu"
        const value = targets.join(",") || "cpu";
        return { kind: "preferHint", value, location: loc };
    }
    // ── fn helper declaration (inside flow body only) ─────────────────────────
    /**
     * Parses `fn name(params) -> ReturnType { body }` inside a flow body.
     *
     * Rules:
     *   - fn cannot declare effects — emits FUNGI-SEC-014 if found
     *   - fn cannot request authority
     *   - fn is always synchronous
     *   - Binding variables from fn params are registered in the fn's own scope
     */
    parseFnDecl() {
        const loc = this.loc();
        this.advance(); // consume "fn"
        this.skipNewlines();
        const nameTok = this.expect("identifier");
        const name = nameTok?.value ?? "<unknown>";
        this.expect("symbol", "(");
        const params = this.parseParamList();
        // Flagship (0119 item 2): `where` admission is only valid on FLOW parameters — an fn helper is not a
        // governed entry point (no runFlow entry gate runs for it), so a `where` here would be silently
        // unenforced (fail-open). Refuse it, and drain so nothing leaks to a later declaration. FUNGI-ADMIT-004
        // — a PLACEMENT rule, distinct from the type-checker's FUNGI-ADMIT-003 predicate-TYPE rule. The two
        // shared 003 as a deliberately "broadened" code until RD-0532; one code, one meaning, so this one moved.
        if (this.pendingParamAdmissions.length > 0) {
            this.emit("FUNGI-ADMIT-004", "ADMISSION_ON_FN_PARAM", `Parameter admission ('where') is only valid on flow parameters, not fn helper '${name}' — ` +
                `an fn is not a governed entry point, so the admission gate would never run (fail-closed).`, loc, "Move the `where` predicate to the calling flow's parameter, or gate inside the fn body.");
            this.pendingParamAdmissions = [];
        }
        this.expect("symbol", ")");
        // Optional return type
        let retTypeNode;
        this.skipNewlines();
        if (this.currentIs("operator", "->")) {
            this.advance();
            retTypeNode = this.parseTypeRef();
        }
        // fn CANNOT declare effects — emit FUNGI-SEC-014 and skip the clause
        this.skipNewlines();
        const hasEffects = this.currentIs("keyword", "effects") ||
            (this.currentIs("keyword", "with") &&
                this.peek(1).kind === "keyword" &&
                this.peek(1).value === "effects");
        if (hasEffects) {
            this.emit("FUNGI-SEC-014", "FN_CANNOT_DECLARE_EFFECTS", `Local fn '${name}' cannot declare effects. Effects belong to the containing flow.`, this.loc(), `Remove the effects clause from fn '${name}' and declare the effect on the enclosing flow.`);
            // Skip the effects clause to recover
            while (!this.isEof() && !this.currentIs("symbol", "{"))
                this.advance();
        }
        this.skipNewlines();
        const body = this.parseBlock();
        const children = [
            ...params,
            ...(retTypeNode !== undefined ? [retTypeNode] : []),
            body,
        ];
        return { kind: "fnDecl", value: name, location: loc, children };
    }
    // ── Route declaration ─────────────────────────────────────────────────────
    /**
     * Parses `route METHOD "path" { request T response T flow name }`.
     *
     * Routes contain no business logic — they declare the contract and delegate
     * entirely to a named flow.
     */
    parseRouteDecl() {
        const loc = this.loc();
        this.advance(); // consume "route"
        this.skipNewlines();
        // HTTP method: GET POST PUT PATCH DELETE (identifier or keyword)
        let method = "";
        if (this.current().kind === "identifier" || this.current().kind === "keyword") {
            method = this.current().value.toUpperCase();
            this.advance();
        }
        this.skipNewlines();
        // Path string: "/orders" or "/users/{id}"
        let path = "";
        if (this.current().kind === "string") {
            path = stripEdgeQuotes(this.current().value);
            this.advance();
        }
        const value = `${method} ${path}`.trim();
        // Route body: { request T response T flow f [permission ...] }
        this.skipNewlines();
        let requestType = "";
        let responseType = "";
        let flowName = "";
        let flowClauseCount = 0;
        let unsupportedPermission = false;
        if (this.currentIs("symbol", "{")) {
            this.advance(); // consume {
            this.skipNewlines();
            while (!this.currentIs("symbol", "}") && !this.isEof()) {
                const tok = this.current();
                const clauseName = tok.value;
                const isClauseToken = tok.kind === "identifier" || tok.kind === "keyword";
                if (isClauseToken && clauseName === "request") {
                    this.advance();
                    this.skipNewlines();
                    if (this.current().kind === "identifier") {
                        requestType = this.current().value;
                        this.advance();
                    }
                }
                else if (isClauseToken && clauseName === "response") {
                    this.advance();
                    this.skipNewlines();
                    if (this.current().kind === "identifier") {
                        responseType = this.current().value;
                        this.advance();
                    }
                }
                else if (isClauseToken && clauseName === "flow") {
                    flowClauseCount += 1;
                    this.advance();
                    this.skipNewlines();
                    if (this.current().kind === "identifier") {
                        flowName = this.current().value;
                        this.advance();
                    }
                }
                else if (isClauseToken && clauseName === "permission") {
                    unsupportedPermission = true;
                    while (!this.currentIs("newline", "\n") && !this.currentIs("symbol", "}") && !this.isEof()) {
                        this.advance();
                    }
                }
                else {
                    this.advance();
                }
                this.skipNewlines();
            }
            this.expect("symbol", "}");
        }
        if (flowClauseCount !== 1 || flowName === "") {
            this.emit("FUNGI-PARSE-001", "ROUTE_FLOW_BINDING_INVALID", "A route must declare exactly one non-empty flow binding.", loc);
        }
        const children = [];
        if (flowName !== "") {
            children.push({ kind: "identifier", value: `flow:${flowName}`, location: loc });
        }
        if (requestType !== "") {
            children.push({ kind: "typeRef", value: requestType, location: loc });
        }
        if (responseType !== "") {
            children.push({ kind: "identifier", value: `response:${responseType}`, location: loc });
        }
        if (unsupportedPermission) {
            children.push({ kind: "identifier", value: "permission:unsupported", location: loc });
        }
        return { kind: "routeDecl", value, location: loc, children };
    }
    // ── readonly binding declaration ──────────────────────────────────────────
    /**
     * Parses `readonly name: Type = expr` — a binding that cannot be reassigned.
     */
    parseReadonlyDecl() {
        const loc = this.loc();
        this.advance(); // consume "readonly"
        const nameTok = this.expect("identifier");
        const name = nameTok?.value ?? "<unknown>";
        let typeValue = "";
        if (this.currentIs("symbol", ":")) {
            this.advance();
            const typeNode = this.parseTypeRefWithValueState();
            typeValue = typeNode.value ?? "";
        }
        this.expect("operator", "=");
        this.skipNewlines(); // allow initializer on next line: readonly x: T =\n  expr
        const init = this.parseExpression();
        const nameWithType = typeValue !== "" ? `${name}: ${typeValue}` : name;
        return { kind: "readonlyDecl", value: nameWithType, location: loc, children: [init] };
    }
    // ── Flow Contract (Pilot Candidate) ──────────────────────────────────────
    /**
     * Parses a `contract { types { } intent { } events { } }` block.
     *
     * In Stage 1 the body is stored as children of the contractDecl node.
     * Sub-blocks (types, intent, events) are parsed into identifier/intentDecl
     * children. Full semantic checking is Phase 9B+.
     *
     * The contract block may appear:
     *   - Attached to a flow (between signature and body)
     *   - As a top-level declaration (rare, for shared contract templates)
     */
    parseContractDecl() {
        const loc = this.loc();
        this.advance(); // consume "contract"
        this.skipNewlines();
        const children = [];
        // Optional [conforms_to: PolicyName] attribute on the contract block header.
        // Binds this contract to a domain guard policy (task #56 — Static Manifest Clamping).
        // The governance verifier performs a Differential Proof: contract ⊆ policy ceiling.
        let conformsTo;
        const declarationReader = this.contractDeclarationPolicy();
        if (this.currentIs("symbol", "[")) {
            const headerLoc = this.loc();
            const headerTokens = [];
            let overflow = false;
            while (!this.isEof() && !this.currentIs("symbol", "{") && !this.currentIs("symbol", "}")) {
                const t = this.advance();
                if (headerTokens.length < 2048) headerTokens.push(t);
                else overflow = true;
                if (t.kind === "symbol" && t.value === "]") break;
            }
            if (!overflow && declarationReader.header(headerTokens) === 1) {
                const significant = headerTokens.filter(t => !["newline", "comment", "docComment", "govComment", "genComment"].includes(t.kind));
                conformsTo = significant[3].value;
            } else {
                children.push(this.refuseContractDeclaration(headerLoc,
                    "The contract header must be [conforms_to: GuardName]."));
            }
            this.skipNewlines();
        }
        if (!this.currentIs("symbol", "{")) {
            declarationReader.body(false, false);
            children.push(this.refuseContractDeclaration(loc, "The contract declaration requires a body enclosed in braces."));
            return { kind: "contractDecl", location: loc, children, ...(conformsTo !== undefined && { conformsTo }) };
        }
        this.advance(); // consume {
        this.skipNewlines();
        while (!this.currentIs("symbol", "}") && !this.isEof()) {
            const tok = this.current();
            if ((tok.kind === "keyword" || tok.kind === "identifier") && tok.value === "types") {
                children.push(this.parseContractSubBlock("types"));
                this.skipNewlines();
                continue;
            }
            if (tok.kind === "keyword" && tok.value === "intent") {
                children.push(this.parseIntentDecl(true));
                this.skipNewlines();
                continue;
            }
            if ((tok.kind === "keyword" || tok.kind === "identifier") && tok.value === "events") {
                children.push(this.parseContractSubBlock("events"));
                this.skipNewlines();
                continue;
            }
            if ((tok.kind === "keyword" || tok.kind === "identifier") && tok.value === "governance") {
                children.push(this.parseGenericBlock("governanceDecl"));
                this.skipNewlines();
                continue;
            }
            if ((tok.kind === "keyword" || tok.kind === "identifier") && tok.value === "rules") {
                children.push(this.parseContractSubBlock("rules"));
                this.skipNewlines();
                continue;
            }
            if ((tok.kind === "keyword" || tok.kind === "identifier") && tok.value === "audit") {
                children.push(this.parseContractSubBlock("audit"));
                this.skipNewlines();
                continue;
            }
            if ((tok.kind === "keyword" || tok.kind === "identifier") && tok.value === "use") {
                // use ContractSetName — reference a contract set
                this.advance(); // consume "use"
                this.skipNewlines();
                const setName = this.current().kind === "identifier" ? this.current().value : "<unknown>";
                if (declarationReader.reference(this.current()) !== 1)
                    children.push(this.refuseContractDeclaration(this.loc(), "The contract use clause requires a contract set name."));
                if (this.current().kind === "identifier")
                    this.advance();
                children.push({ kind: "identifier", value: `use:${setName}`, location: this.loc() });
                this.skipNewlines();
                continue;
            }
            if ((tok.kind === "keyword" || tok.kind === "identifier") && tok.value === "targets") {
                children.push(this.parseContractSubBlock("targets"));
                this.skipNewlines();
                continue;
            }
            if ((tok.kind === "keyword" || tok.kind === "identifier") && tok.value === "examples") {
                children.push(this.parseContractSubBlock("examples"));
                this.skipNewlines();
                continue;
            }
            if ((tok.kind === "keyword" || tok.kind === "identifier") && tok.value === "request") {
                children.push(this.parseContractSubBlock("request"));
                this.skipNewlines();
                continue;
            }
            if ((tok.kind === "keyword" || tok.kind === "identifier") && tok.value === "response") {
                children.push(this.parseContractSubBlock("response"));
                this.skipNewlines();
                continue;
            }
            if ((tok.kind === "keyword" || tok.kind === "identifier") && tok.value === "model") {
                children.push(this.parseContractSubBlock("model"));
                this.skipNewlines();
                continue;
            }
            if ((tok.kind === "keyword" || tok.kind === "identifier") && tok.value === "context") {
                children.push(this.parseContractSubBlock("context"));
                this.skipNewlines();
                continue;
            }
            if ((tok.kind === "keyword" || tok.kind === "identifier") && tok.value === "effects") {
                children.push(this.parseContractSubBlock("effects"));
                this.skipNewlines();
                continue;
            }
            // `permissions { require <registered_permission> }` is an explicit
            // developer opt-in. It is retained as contract evidence; it never grants
            // execution authority without the owning verifier and runtime gate.
            if ((tok.kind === "keyword" || tok.kind === "identifier") && tok.value === "permissions") {
                children.push(this.parsePermissionsBlock());
                this.skipNewlines();
                continue;
            }
            if ((tok.kind === "keyword" || tok.kind === "identifier") && tok.value === "errors") {
                children.push(this.parseContractSubBlock("errors"));
                this.skipNewlines();
                continue;
            }
            if ((tok.kind === "keyword" || tok.kind === "identifier") && tok.value === "timeouts") {
                children.push(this.parseContractSubBlock("timeouts"));
                this.skipNewlines();
                continue;
            }
            if ((tok.kind === "keyword" || tok.kind === "identifier") && tok.value === "retries") {
                children.push(this.parseContractSubBlock("retries"));
                this.skipNewlines();
                continue;
            }
            if ((tok.kind === "keyword" || tok.kind === "identifier") && tok.value === "limits") {
                children.push(this.parseContractSubBlock("limits"));
                this.skipNewlines();
                continue;
            }
            if ((tok.kind === "keyword" || tok.kind === "identifier") && tok.value === "privacy") {
                children.push(this.parseContractSubBlock("privacy"));
                this.skipNewlines();
                continue;
            }
            if ((tok.kind === "keyword" || tok.kind === "identifier") && tok.value === "observability") {
                children.push(this.parseContractSubBlock("observability"));
                this.skipNewlines();
                continue;
            }
            // `resilience { retry N times with_backoff X fallback Y quarantine_after N ... }`
            // Auto-by-default (omitted = inferred from effects profile). Task #58.
            if ((tok.kind === "keyword" || tok.kind === "identifier") && tok.value === "resilience") {
                children.push(this.parseContractSubBlock("resilience"));
                this.skipNewlines();
                continue;
            }
            // `invariant { ensure expr; ensure expr; }` — DRCM Phase 2 (#36)
            // Parses each `ensure` as a structured ensureDecl node for static evaluation.
            if ((tok.kind === "keyword" || tok.kind === "identifier") && tok.value === "invariant") {
                children.push(this.parseContractSubBlock("invariant"));
                this.skipNewlines();
                continue;
            }
            // `substrate { lane: photonic; tolerance: 1e-6; redundancy: 3 }` — Direction B.
            // Optional, peer to resilience/observability. Read by substrate-inference.ts;
            // a flow without it (or lane: digital) is inert. (#58 inferred-block family.)
            if ((tok.kind === "keyword" || tok.kind === "identifier") && tok.value === "substrate") {
                children.push(this.parseContractSubBlock("substrate"));
                this.skipNewlines();
                continue;
            }
            // `contract.architecture { volatility: LOW|MED|HIGH  depends_on [FlowA, FlowB] }` (R&D 0045)
            // Volatility-based decomposition metadata. Parse-only here; the value check (volatility must be
            // LOW|MED|HIGH, fail-closed) is in the governance verifier, and the Stable-Dependencies
            // enforcement (a LOW flow may not depend on a HIGH one) is a later pass.
            if ((tok.kind === "keyword" || tok.kind === "identifier") && tok.value === "architecture") {
                children.push(this.parseContractSubBlock("architecture"));
                this.skipNewlines();
                continue;
            }
            // `@experimental_profile(name: "drcm_core_v1", status: "planned_phaseN") { ... }`
            // Feature-gate attribute — wraps forward-looking DRCM syntax inside contract {}.
            // Parsed as a first-class attributeDecl AST node (task #51).
            if (tok.kind === "symbol" && tok.value === "@") {
                children.push(this.parseAttributeDirective());
                this.skipNewlines();
                continue;
            }
            // `memory { arena <size> }` — explicit memory budget declaration.
            // Compiler infers arena lifetime automatically; developer declares the bound.
            // Feeds: PassiveExecutionPlan, WASM memory limits, Arena allocation decisions.
            if ((tok.kind === "keyword" || tok.kind === "identifier") && tok.value === "memory") {
                children.push(this.parseContractSubBlock("memory"));
                this.skipNewlines();
                continue;
            }
            // `economics { target_latency target_cost max_compute_budget preferred_execution ... }`
            // Cost-aware scheduling contract. Feeds: CostGraph (Phase 30), runtime scheduler.
            if ((tok.kind === "keyword" || tok.kind === "identifier") && tok.value === "economics") {
                children.push(this.parseContractSubBlock("economics"));
                this.skipNewlines();
                continue;
            }
            // `lineage { source owner retention }` — data lineage declaration.
            // Enables automated regulatory reporting (GDPR Article 30, CCPA).
            if ((tok.kind === "keyword" || tok.kind === "identifier") && tok.value === "lineage") {
                children.push(this.parseContractSubBlock("lineage"));
                this.skipNewlines();
                continue;
            }
            // `ai { max_token_cost max_model_calls approved_models }` — AI governance.
            // Governs which AI models may be called and at what cost ceiling.
            if ((tok.kind === "keyword" || tok.kind === "identifier") && tok.value === "ai") {
                children.push(this.parseContractSubBlock("ai"));
                this.skipNewlines();
                continue;
            }
            // `value { classification safety_critical domain aerospace estimated_loss_per_incident ... }`
            // Asset consequence classification for High Consequence Systems (aerospace, defence, space, etc.)
            // Governance scope extends beyond PII to any system where failure has significant consequence.
            if ((tok.kind === "keyword" || tok.kind === "identifier") && tok.value === "value") {
                children.push(this.parseContractSubBlock("value"));
                this.skipNewlines();
                continue;
            }
            // `safety { require deterministic_execution require bounded_runtime require fallback ... }`
            // Safety requirements for safety_critical and mission_critical systems.
            // Applies: aerospace, industrial control, medical devices, infrastructure.
            if ((tok.kind === "keyword" || tok.kind === "identifier") && tok.value === "safety") {
                children.push(this.parseContractSubBlock("safety"));
                this.skipNewlines();
                continue;
            }
            // `hardware { target arm.sve2 require mte require pac allow google.tpu.inference }`
            // Hardware execution target and security feature requirements.
            // CostGraph uses these hints to route execution to the appropriate hardware.
            // Hardware may NEVER grant authority — it only affects execution cost/path.
            // Applies: ARM SVE2/SME2/MTE/PAC, AMD Zen4/RDNA/CDNA, Google Axion/TPU, Intel AVX2/AVX-512.
            if ((tok.kind === "keyword" || tok.kind === "identifier") && tok.value === "hardware") {
                children.push(this.parseContractSubBlock("hardware"));
                this.skipNewlines();
                continue;
            }
            // `cyber_physical_hardening { enclosure_shielding active_mesh fault_mitigation lockstep
            //   side_channel_protection constant_row on_tamper_signal zeroize }` —
            // Physical ASIC shielding directives. AUTO-BY-DEFAULT: the runtime selects the
            // appropriate shielding tier from the ValueGraph risk classification. Only declare
            // explicitly for sovereign/defense-grade flows with high economics.max_risk_liability.
            // Both AI and human authors should omit this block unless operating on Tier 1
            // hardware (active shielding mesh) with proven physical-breach risk.
            if ((tok.kind === "keyword" || tok.kind === "identifier") && tok.value === "cyber_physical_hardening") {
                children.push(this.parseContractSubBlock("cyber_physical_hardening"));
                this.skipNewlines();
                continue;
            }
            // `hardening { residency no_swap  erase on_exit  timing constant  substrate binary
            //   host mlock_posix  audited_loosen }` — RD-0358 governed memory-residency ceiling.
            // AUTO-DERIVED for secrets (Secret/Tainted/secret.read): the developer writes NOTHING and
            // the compiler injects the strictest floor. This EXPLICIT block is only for the exceptions —
            // tighten a non-secret, or audibly loosen a derived default (governance may refuse the loosen).
            // Validated fail-closed by governance-verifier.ts::verifyResidencyHardeningBlock.
            if ((tok.kind === "keyword" || tok.kind === "identifier") && tok.value === "hardening") {
                children.push(this.parseContractSubBlock("hardening"));
                this.skipNewlines();
                continue;
            }
            // `liability {}` — auto-calculated max legal/financial exposure from the ValueGraph
            // breach-risk matrix. NEVER written in source — the governance verifier computes and
            // stores it in the ProofGraph. If a developer writes it manually a FUNGI-GOV warning fires.
            if ((tok.kind === "keyword" || tok.kind === "identifier") && tok.value === "liability") {
                children.push(this.parseContractSubBlock("liability"));
                this.skipNewlines();
                continue;
            }
            // `secrets { credential <name> { provider ... } rotation { ... } }` — sealed
            // credentials topology. Optional + AUTO-by-default: when omitted, the runtime
            // handles config via standard env mapping (no sealed block). When declared, the
            // core parses + retains the block and stamps secret taint; vault/KMS mechanics
            // live in a non-core `galerina-ext-*` driver. See galerina-design-secrets-epilogue-blocks.md.
            if ((tok.kind === "keyword" || tok.kind === "identifier") && tok.value === "secrets") {
                children.push(this.parseSecretsBlock());
                this.skipNewlines();
                continue;
            }
            // `epilogue { generate_proof <strategy> on_verification_failure <action> }` — post-
            // execution proof strategy. Optional + AUTO-by-default: when omitted, the runtime
            // selects the proof tier from the CostGraph/ValueGraph (sha256_seal vs zk_snark_receipt),
            // mirroring `economics`. When declared, the explicit strategy is enforced.
            if ((tok.kind === "keyword" || tok.kind === "identifier") && tok.value === "epilogue") {
                children.push(this.parseContractSubBlock("epilogue"));
                this.skipNewlines();
                continue;
            }
            // `assuming(flowRef, "claim") { ... }` — explicit proof-tracing assertion (#73).
            // Declares that a proof established in a parent/sibling flow is being borrowed.
            // The governance verifier (task #74) looks up the referenced flow's .lmanifest,
            // checks the proof obligation exists + is signed, then elides the WAT gate.
            // Syntax: assuming(flowName, "ensure condition") { optional_notes }
            if ((tok.kind === "keyword" || tok.kind === "identifier") && tok.value === "assuming") {
                children.push(this.parseAssumingDecl());
                this.skipNewlines();
                continue;
            }
            // `access { grant X grant Y ... }` — capability negotiation block inside contract.
            // Used by import plugin assimilate contracts to declare pre-warmed V_DPM bits.
            // Parsed as an accessDecl child so verifiers can locate grant declarations.
            if ((tok.kind === "keyword" || tok.kind === "identifier") && tok.value === "access") {
                children.push(this.parseAccessBlock());
                this.skipNewlines();
                continue;
            }
            // A23: an unknown BLOCK inside contract {} is rejected, never drained (the #1 M4 site)
            if (this.currentIs("symbol", "{")) {
                const unknownLoc = this.loc();
                this.rejectUnknownBlockIn("contract { }");
                children.push(this.refuseContractDeclaration(unknownLoc, "The contract contains an unrecognized block."));
            }
            else {
                const unknownLoc = this.loc();
                const unknown = this.advance();
                if (declarationReader.clause(unknown) === 1) throw new Error("contract clause dispatch mismatch");
                children.push(this.refuseContractDeclaration(unknownLoc, "The contract contains unrecognized content: " + String(unknown.value) + "."));
            }
            this.skipNewlines();
        }
        const closed = this.currentIs("symbol", "}");
        if (declarationReader.body(true, closed) !== 1)
            children.push(this.refuseContractDeclaration(loc, "The contract declaration is not closed."));
        this.expect("symbol", "}");
        const responses = children.filter(c => c.kind === "identifier" && c.value === "response:block");
        if (responses.length > 1) {
            const exposed = [];
            const denied = [];
            for (const response of responses) {
                for (const entry of response.children ?? []) {
                    if (entry.kind !== "identifier" || typeof entry.value !== "string") continue;
                    if (entry.value.startsWith("exposes:")) exposed.push(entry.value.slice(8));
                    if (entry.value.startsWith("denies:")) denied.push(entry.value.slice(7));
                }
            }
            if (exposed.length > 0 && denied.length > 0) {
                if (this.responseContractReader === undefined)
                    this.responseContractReader = createResponseContractReader();
                if (this.responseContractReader.conflicts(exposed, denied) !== 1) {
                    this.emit("FUNGI-CONTRACT-024", "RESPONSE_CONTRACT_INVALID", "A field cannot be both exposed and denied by the same response contract.", loc, "List each field in only one of exposes or denies.");
                }
            }
        }
        return { kind: "contractDecl", location: loc, children, ...(conformsTo !== undefined && { conformsTo }) };
    }
    /**
     * Parse: assuming(flowRef, "claim") { optional body }
     *
     * Produces: { kind: "assumingDecl", flowRef: string, claim: string, children: [] }
     *
     * flowRef  — the name of the flow whose .lmanifest we look up
     * claim    — the proof obligation claim string (must match ProofObligation in manifest)
     *
     * Used by governance verifier (task #74) to perform manifest-lookup proof verification.
     * On success: WAT gate is elided (zero overhead). On failure: FUNGI-ASSUME-001.
     */
    parseAssumingDecl() {
        const loc = this.loc();
        this.advance(); // consume "assuming"
        this.skipNewlines();
        const start = this.pos;
        let closed = true;
        if (this.currentIs("symbol", "(")) {
            this.advance();
            closed = false;
            while (!this.isEof()) {
                if (this.currentIs("symbol", ")")) {
                    this.advance();
                    closed = true;
                    break;
                }
                if (this.currentIs("symbol", "{") || this.currentIs("symbol", "}")) break;
                if (this.current().kind === "newline") {
                    let i = this.pos + 1;
                    while (i < this.tokens.length && (this.tokens[i].kind === "newline" || isTypeComment(this.tokens[i]))) i++;
                    const next = this.tokens[i];
                    const after = this.tokens[i + 1];
                    // Continue only when the next line can continue the argument list.
                    if (!next || !((next.kind === "symbol" && [",", ")"].includes(next.value)) ||
                        next.kind === "string" ||
                        (next.kind === "identifier" && next.value !== "assuming" &&
                         !(after && after.kind === "symbol" && after.value === "{")))) break;
                }
                this.advance();
            }
        }
        let offset = 0;
        while (this.peek(offset).kind === "newline" || isTypeComment(this.peek(offset))) offset++;
        const following = this.peek(offset);
        const previous = this.peek(-1);
        if (following.kind === "symbol" && following.value === "{" &&
            (offset === 0 || (previous.kind === "symbol" && previous.value === ")"))) {
            this.skipNewlines();
            this.advance();
            let bodyClosed = false;
            let depth = 0;
            while (!this.isEof()) {
                if (this.currentIs("symbol", "}")) {
                    if (depth === 0) {
                        this.advance();
                        bodyClosed = true;
                        break;
                    }
                    depth--;
                } else if (this.currentIs("symbol", "{")) {
                    depth++;
                }
                this.advance();
            }
            if (!bodyClosed) closed = false;
        }
        const tokens = this.tokens.slice(start, this.pos).filter(t => t.kind !== "newline" && !isTypeComment(t));
        if (this.typeAssumptionPolicy().assumption(tokens, closed) !== 1) {
            this.discardTypeAssumptionLine();
            return this.refuseTypeAssumption(loc, 'Assumption must use assuming(flowRef, "claim") with an optional body of names and strings.');
        }
        return {
            kind: "assumingDecl",
            flowRef: tokens[1].value,
            claim: tokens[3].value,
            location: loc,
            children: tokens.slice(6, tokens.length > 5 ? tokens.length - 1 : 6).map(token => ({
                kind: "identifier", value: token.value, location: {
                    file: this.file, line: token.line, column: token.column, offset: token.start,
                    endLine: token.endLine, endColumn: token.endColumn, endOffset: token.end,
                    length: token.end - token.start,
                },
            })),
        };
    }
    /**
     * BUILD #110 — parses `secrets { credential <name> { provider <P> [path <X>] } rotation { interval <I> [on_rotation_fault <H>] } }`.
     *
     * Dedicated handler (NOT the generic parseContractSubBlock) so the credential BODY and the
     * rotation policy are RETAINED in the AST rather than drained. The rotation ENGINE stays in
     * the non-core ext driver (galerina-ext-secrets-vault); core only retains the declared policy so
     * the manifest can bind it to a verifiable, signed ProofObligation (govern-don't-absorb).
     *
     * Produced node:
     *   { kind: "secretsBlock", children: [
     *       { kind: "credentialDecl", value: <name>, children: [ "provider:<P>", "path:<X>"? ] },
     *       { kind: "rotationDecl",   children: [ "interval:<I>", "on_rotation_fault:<H>"? ] }
     *   ]}
     * Documented credential-body keys (id/arn/region) and rotation keys (strategy/trigger) are retained.
     * Unknown or malformed content is refused.
     * Values are stored verbatim (opaque strings); core does NOT parse durations — the ext engine does.
     */
    parseSecretsBlock() {
        return this.parseVerifiedAccessSecrets(2);
    }
    /**
     * Parses a named sub-block inside a contract:
     *   types { ... } / events { ... } / targets { ... } / examples { ... }
     *
     * The content is stored as identifier children (names of types/events).
     * Full parsing of sub-block content is Phase 9B+.
     */
    parsePermissionsBlock() {
        const loc = this.loc();
        this.advance(); // consume permissions
        this.skipNewlines();
        const children = [];
        if (!this.currentIs("symbol", "{")) {
            this.emit("FUNGI-CONTRACT-017", "PERMISSIONS_BLOCK_REQUIRED", "A permissions declaration requires a block containing explicit 'require <permission>' entries.", loc, "Use: permissions { require registered_permission_name }");
            return { kind: "identifier", value: "permissions:block", location: loc, children };
        }
        this.advance(); // consume {
        this.skipNewlines();
        while (!this.currentIs("symbol", "}") && !this.isEof()) {
            const entryLoc = this.loc();
            const tok = this.current();
            if ((tok.kind === "identifier" || tok.kind === "keyword") && tok.value === "require") {
                this.advance();
                const permission = this.current();
                if (permission.kind !== "identifier") {
                    this.emit("FUNGI-CONTRACT-018", "PERMISSION_IDENTIFIER_REQUIRED", "A permissions entry requires one plain registered permission identifier.", entryLoc, "Use: require registered_permission_name");
                }
                else {
                    let entryValue = `require:${permission.value}`;
                    this.advance();
                    if ((this.current().kind === "identifier" || this.current().kind === "keyword")
                        && this.current().value === "on") {
                        this.advance();
                        const target = this.current();
                        if (target.kind !== "identifier") {
                            this.emit("FUNGI-CONTRACT-021", "PERMISSION_TARGET_REQUIRED", "A scoped permission requires one flow-local target identifier after 'on'.", entryLoc, "Use: require registered_permission_name on flow_local_value");
                        }
                        else {
                            entryValue += `:on:${target.value}`;
                            this.advance();
                        }
                    }
                    children.push({
                        kind: "identifier",
                        value: entryValue,
                        location: entryLoc,
                    });
                }
                if (this.current().kind !== "newline" && !this.currentIs("symbol", "}")) {
                    this.emit("FUNGI-CONTRACT-019", "PERMISSION_ENTRY_NOT_EXACT", "A permissions entry must contain 'require <permission>' with at most one 'on <flow-local-target>' scope.", this.loc(), "Put each permission on its own line as: require registered_permission_name on flow_local_value");
                    while (!this.isEof() && this.current().kind !== "newline" && !this.currentIs("symbol", "}")) {
                        this.advance();
                    }
                }
                this.skipNewlines();
                continue;
            }
            this.emit("FUNGI-CONTRACT-020", "UNKNOWN_PERMISSION_ENTRY", `Unknown permissions entry '${tok.value}'. Permissions are deny-by-default and must use 'require <permission>'.`, entryLoc, "Use: require registered_permission_name");
            if (this.currentIs("symbol", "{")) {
                this.skipBalancedBraces();
            }
            else {
                while (!this.isEof() && this.current().kind !== "newline" && !this.currentIs("symbol", "}")) {
                    this.advance();
                }
            }
            this.skipNewlines();
        }
        this.expect("symbol", "}");
        return { kind: "identifier", value: "permissions:block", location: loc, children };
    }
    parseContractRequirement(loc) {
        const tokens = [];
        while (!this.isEof() && this.current().kind !== "newline" && !this.currentIs("symbol", "}")) {
            const token = this.current();
            if (tokens.length <= 256)
                tokens.push({ kind: token.kind, value: token.value });
            this.advance();
        }
        if (this.contractRequirementReader === undefined)
            this.contractRequirementReader = createContractRequirementReader();
        const requirement = this.contractRequirementReader(tokens);
        if (requirement.verdict !== 1) {
            this.emit("FUNGI-CONTRACT-022", "CONTRACT_REQUIREMENT_INVALID", "A contract requirement must contain valid identifier names or dotted paths.", loc, "Use: require audit.write");
            return { kind: "identifier", value: "unsupported:contract-requirement", location: loc };
        }
        return { kind: "identifier", value: requirement.value, location: loc };
    }
    parseVerifiedNestedContract(mode, subBlockName, blockName, location) {
        const tokens = [];
        const braced = this.currentIs("symbol", "{");
        let closed = false;
        let malformed = false;
        if (braced) {
            this.advance(); // consume {
            let depth = 0;
            while (!this.isEof()) {
                const token = this.current();
                if (this.currentIs("symbol", "}") && depth === 0) {
                    this.advance();
                    closed = true;
                    break;
                }
                if (this.currentIs("symbol", "{")) depth++;
                else if (this.currentIs("symbol", "}")) depth--;
                if (tokens.length < 2048) tokens.push({ kind: token.kind, value: token.value, location: this.loc() });
                else malformed = true;
                this.advance();
            }
        }
        if (this.nestedContractReader === undefined)
            this.nestedContractReader = createNestedContractReader();
        const parsed = this.nestedContractReader(mode, subBlockName, malformed ? [null] : tokens, braced, closed);
        if (malformed || parsed.verdict !== 1) {
            this.emit("FUNGI-CONTRACT-025", "NESTED_CONTRACT_INVALID",
                "Contract block '" + subBlockName + "." + blockName + "' contains unsupported or malformed content" +
                (parsed.reason ? " (" + parsed.reason + ")" : "") + ".",
                location,
                mode === 1 ? "Use: model { constraints { active_only } }" : "Use identifier-led declarations with balanced delimiters inside the nested contract block.");
            return { kind: "identifier", value: blockName + ":block", location,
                children: [{ kind: "identifier", value: "unsupported:nested-contract", location }] };
        }
        return { kind: "identifier", value: blockName + ":block", location, children: parsed.entries };
    }

    contractSectionContentMode(subBlockName) {
        const tok = this.current();
        if (tok.kind !== "identifier" && tok.kind !== "keyword") return 0;
        const sym = (offset, value) => {
            const t = this.peek(offset);
            return (t.kind === "symbol" || t.kind === "operator") && t.value === value;
        };
        if (subBlockName === "model" && (tok.value === "reads" || tok.value === "writes") && sym(1, "[")) return 1;
        if (subBlockName === "events" && tok.value === "emits" && sym(1, ":")) {
            // Accept the documented list form; other colon forms are refused by the same reader.
            return 2;
        }
        if (subBlockName === "effects" && (tok.value === "audit" || tok.value === "reports") && sym(1, "{")) return 3;
        if (subBlockName === "privacy" && tok.value === "fields" && sym(1, ":") && sym(2, "[")) {
            let depth = 0;
            for (let offset = 2; offset <= 2048; offset++) {
                const t = this.peek(offset);
                if (t.kind === "eof") break;
                if (t.kind === "newline" && depth > 0) return 4;
                if (sym(offset, "[")) depth++;
                if (sym(offset, "]")) depth--;
                if (depth <= 0 || sym(offset, "}") || sym(offset, "{")) break;
            }
        }
        return 0;
    }
    parseContractSectionContent(mode, subBlockName) {
        const location = this.loc();
        const tokens = [];
        let malformed = false;
        let closed = true;
        let depth = 0;
        const capture = () => {
            const t = this.current();
            if (tokens.length < 2048) tokens.push({ kind: t.kind, value: t.value, location: this.loc() });
            else malformed = true;
            this.advance();
        };
        if (mode === 0) {
            // Consume the unrecognized line for recovery only.
            while (!this.isEof() && this.current().kind !== "newline" && !this.currentIs("symbol", "}")) {
                if (this.currentIs("symbol", "{")) {
                    let braces = 0;
                    while (!this.isEof()) {
                        if (this.currentIs("symbol", "{")) braces++;
                        if (this.currentIs("symbol", "}")) braces--;
                        capture();
                        if (braces === 0) break;
                    }
                    break;
                }
                capture();
            }
        } else {
            while (!this.isEof()) {
                const t = this.current();
                const punct = t.kind === "symbol" || t.kind === "operator";
                if (t.kind === "newline" && depth === 0) break;
                if (punct && t.value === "}" && depth === 0) break;
                if (mode === 3 && punct && t.value === "{") {
                    depth++;
                    capture();
                    continue;
                }
                if (mode === 3 && punct && t.value === "}") {
                    depth--;
                    capture();
                    if (depth === 0) {
                        // Preserve any trailing content on the same line so the reader refuses it.
                        while (!this.isEof() && this.current().kind !== "newline" && !this.currentIs("symbol", "}")) {
                            const next = this.current().kind;
                            if (["comment", "docComment", "govComment", "genComment"].includes(next)) break;
                            capture();
                        }
                        break;
                    }
                    continue;
                }
                if (punct && t.value === "[") depth++;
                if (punct && t.value === "]") {
                    depth--;
                    if (depth < 0) {
                        malformed = true;
                        capture();
                        break;
                    }
                }
                if (mode !== 3 && punct && t.value === "{") {
                    malformed = true;
                    break;
                }
                capture();
            }
            if (depth !== 0) closed = false;
        }
        if (this.contractSectionContentReader === undefined)
            this.contractSectionContentReader = createContractSectionContentReader();
        const parsed = this.contractSectionContentReader(mode, subBlockName, malformed ? [null] : tokens, closed);
        if (malformed || parsed.verdict !== 1) {
            this.emit("FUNGI-CONTRACT-026", "CONTRACT_SECTION_CONTENT_INVALID",
                "Contract section '" + subBlockName + "' contains unsupported or malformed content" +
                (parsed.reason ? " (" + parsed.reason + ")" : "") + ".",
                location,
                "Use documented declarations for this contract section.");
            return [{ kind: "identifier", value: "unsupported:contract-section-content", location }];
        }
        return parsed.entries;
    }

    subblockIntegrityPolicy() {
        if (this.contractSubblockIntegrityReader === undefined)
            this.contractSubblockIntegrityReader = createContractSubblockIntegrityReader();
        return this.contractSubblockIntegrityReader;
    }
    refuseContractSubblock(loc, subBlockName, message) {
        this.emit("FUNGI-CONTRACT-030", "CONTRACT_SUBBLOCK_INVALID",
            "Contract section '" + subBlockName + "': " + message, loc,
            "Use a complete, documented declaration inside braces.");
        return { kind: "identifier", value: "unsupported:contract-subblock-integrity", location: loc };
    }
    subblockNextToken() {
        let offset = 0;
        while (["comment", "docComment", "govComment", "genComment"].includes(this.peek(offset).kind))
            offset++;
        return this.peek(offset);
    }
    discardContractSubblockLine() {
        let depth = 0;
        while (!this.isEof()) {
            const t = this.current();
            if (depth === 0 && (t.kind === "newline" || this.currentIs("symbol", "}"))) break;
            if (this.currentIs("symbol", "{")) depth++;
            if (this.currentIs("symbol", "}")) depth--;
            this.advance();
        }
    }
    parseContractNamedDirective(directive, subBlockName) {
        const loc = this.loc();
        this.advance();
        this.skipNewlines();
        const name = this.current();
        const valid = directive === "emits" ? name.kind === "identifier" :
            (name.kind === "identifier" || name.kind === "keyword");
        if (valid) this.advance();
        const verdict = this.subblockIntegrityPolicy().directive(subBlockName, directive, valid ? name : null, this.subblockNextToken());
        if (verdict !== 1) {
            this.discardContractSubblockLine();
            return this.refuseContractSubblock(loc, subBlockName, directive + " requires exactly one name.");
        }
        return { kind: "identifier", value: directive + ":" + name.value, location: this.loc() };
    }
    finishContractNestedDeclaration(parts, loc, subBlockName) {
        const last = this.peek(-1);
        const closed = last.kind === "symbol" && last.value === "}";
        const next = this.subblockNextToken();
        if (this.subblockIntegrityPolicy().nested(closed, next) !== 1) {
            this.discardContractSubblockLine();
            return this.refuseContractSubblock(loc, subBlockName,
                closed ? "unexpected content follows a nested block on the same line." : "the nested block is not closed.");
        }
        return { kind: "identifier", value: "decl:" + parts.join(" "), location: loc };
    }
    parseContractSubBlock(subBlockName) {
        const loc = this.loc();
        this.advance(); // consume the sub-block keyword
        this.skipNewlines();
        const children = [];
        if (!this.currentIs("symbol", "{")) {
            if (subBlockName === "limits") {
                this.emit("FUNGI-PARSE-001", "CONTRACT_LIMIT_INVALID", "A contract limits section must use braces and contain recognized limit declarations.", loc);
            }
            children.push(this.refuseContractSubblock(loc, subBlockName, "the section must be enclosed in braces."));
            return { kind: "identifier", value: `${subBlockName}:`, location: loc, children };
        }
        this.advance(); // consume {
        this.skipNewlines();
        while (!this.currentIs("symbol", "}") && !this.isEof()) {
            const tok = this.current();
            // `limits` is an executable policy section, so parse it before generic
            // handlers (emits/exposes/denies/etc.) can consume or discard its tokens.
            // Preserve identifier-led declarations for the shared runtime grammar;
            // diagnose every other content shape instead of silently erasing it.
            if (subBlockName === "limits") {
                const stmtLoc = this.loc();
                if (tok.kind !== "identifier" && tok.kind !== "keyword") {
                    const invalidParts = [];
                    while (!this.isEof() && this.current().kind !== "newline" && !this.currentIs("symbol", "}")) {
                        if (this.currentIs("symbol", "{")) {
                            invalidParts.push(this.collectBalancedText());
                            break;
                        }
                        invalidParts.push(this.current().value);
                        this.advance();
                    }
                    this.emit("FUNGI-PARSE-001", "CONTRACT_LIMIT_INVALID", `Unsupported content in contract limits: '${invalidParts.join(" ")}'.`, stmtLoc);
                    this.skipNewlines();
                    continue;
                }
                const parts = [];
                let nestedBlock = false;
                while (!this.isEof() && this.current().kind !== "newline" && !this.currentIs("symbol", "}")) {
                    if (this.currentIs("symbol", "{")) {
                        parts.push(this.collectBalancedText());
                        nestedBlock = true;
                        break;
                    }
                    parts.push(this.current().value);
                    this.advance();
                }
                if (nestedBlock) {
                    children.push(this.finishContractNestedDeclaration(parts, stmtLoc, subBlockName));
                } else if (parts.length > 0) {
                    children.push({ kind: "identifier", value: `decl:${parts.join(" ")}`, location: stmtLoc });
                }
                this.skipNewlines();
                continue;
            }
            const contentMode = this.contractSectionContentMode(subBlockName);
            if (contentMode !== 0) {
                children.push(...this.parseContractSectionContent(contentMode, subBlockName));
                this.skipNewlines();
                continue;
            }
            if (tok.kind === "keyword" && tok.value === "type") {
                // Type alias inside contract.types — parse like a normal typeDecl
                const typeNode = this.parseTypeDecl(true);
                children.push(typeNode);
                this.skipNewlines();
                continue;
            }
            if (tok.kind === "keyword" && tok.value === "emits") {
                children.push(this.parseContractNamedDirective("emits", subBlockName));
                this.skipNewlines();
                continue;
            }
            // `require effectName` inside audit/rules/context blocks (Phase 9B+)
            if ((tok.kind === "identifier" || tok.kind === "keyword") && tok.value === "require") {
                const loc = this.loc();
                this.advance(); // consume "require"
                children.push(this.parseContractRequirement(loc));
                this.skipNewlines();
                continue;
            }
            // `accepts TypeName` inside request blocks
            if ((tok.kind === "identifier" || tok.kind === "keyword") && tok.value === "accepts") {
                children.push(this.parseContractNamedDirective("accepts", subBlockName));
                this.skipNewlines();
                continue;
            }
            // `params { ... }` inside request blocks
            if ((tok.kind === "identifier" || tok.kind === "keyword") && tok.value === "params") {
                const subLoc = this.loc();
                this.advance(); // consume "params"
                this.skipNewlines();
                const paramChildren = [];
                if (subBlockName !== "request") {
                    this.emit("FUNGI-CONTRACT-023", "REQUEST_PARAMETER_INVALID", "A params block is only supported inside request { }.", subLoc, "Use: request { params { id: unsafe String } }");
                }
                if (this.currentIs("symbol", "{")) {
                    this.advance(); // consume {
                    this.skipNewlines();
                    while (!this.currentIs("symbol", "}") && !this.isEof()) {
                        const inner = this.current();
                        if ((inner.kind === "identifier" || inner.kind === "keyword") && inner.value === "require") {
                            const reqLoc = this.loc();
                            this.advance();
                            paramChildren.push(this.parseContractRequirement(reqLoc));
                        }
                        else {
                            const paramLoc = this.loc();
                            const declarations = [[]];
                            let depth = 0;
                            let braces = 0;
                            let count = 0;
                            let malformed = false;
                            while (!this.isEof() && this.current().kind !== "newline" &&
                                   (braces > 0 || !this.currentIs("symbol", "}"))) {
                                const token = this.current();
                                count++;
                                if (this.currentIs("symbol", "{")) {
                                    braces++;
                                    malformed = true;
                                } else if (this.currentIs("symbol", "}")) {
                                    braces--;
                                }
                                const punctuation = token.kind === "operator" || token.kind === "symbol";
                                if (punctuation && token.value === "<") depth++;
                                if (punctuation && token.value === ">") depth--;
                                if (punctuation && token.value === "," && depth === 0 && braces === 0) {
                                    declarations.push([]);
                                } else if (count <= 1024) {
                                    declarations[declarations.length - 1].push({ kind: token.kind, value: token.value });
                                } else {
                                    malformed = true;
                                }
                                this.advance();
                            }
                            if (this.requestParameterReader === undefined)
                                this.requestParameterReader = createRequestParameterReader();
                            for (const declaration of declarations) {
                                const names = [];
                                for (const section of [...children, { value: "params:block", children: paramChildren }]) {
                                    if (section.value === "params:block") {
                                        for (const existing of section.children ?? []) {
                                            if (existing.kind === "requestParamDecl") names.push(existing.name);
                                        }
                                    }
                                }
                                const parsed = this.requestParameterReader(declaration, names);
                                if (malformed || parsed.verdict !== 1) {
                                    this.emit("FUNGI-CONTRACT-023", "REQUEST_PARAMETER_INVALID", "A request params block accepts only require clauses and unique typed parameter declarations.", paramLoc, "Use: require patientId or id: unsafe String");
                                    paramChildren.push({ kind: "identifier", value: "unsupported:request-parameter", location: paramLoc });
                                    break;
                                }
                                paramChildren.push({ ...parsed.parameter, location: paramLoc });
                            }
                        }
                        this.skipNewlines();
                    }
                    this.expect("symbol", "}");
                }
                else {
                    this.emit("FUNGI-CONTRACT-023", "REQUEST_PARAMETER_INVALID", "A request params declaration requires a block.", subLoc, "Use: params { id: unsafe String }");
                }
                children.push({ kind: "identifier", value: "params:block", location: subLoc, children: paramChildren });
                this.skipNewlines();
                continue;
            }
            // `returns TypeName`, `returns { ... }`, `exposes { ... }` and `denies { ... }`
            if ((tok.kind === "identifier" || tok.kind === "keyword") &&
                (tok.value === "returns" || tok.value === "exposes" || tok.value === "denies")) {
                const directive = tok.value;
                const loc = this.loc();
                this.advance();
                this.skipNewlines();
                const tokens = [];
                let malformed = false;
                let mode = 1;
                const captureToken = () => {
                    const token = this.current();
                    if (tokens.length <= 1024)
                        tokens.push({ kind: token.kind, value: token.value, location: this.loc() });
                    else
                        malformed = true;
                    this.advance();
                };
                if (this.currentIs("symbol", "{")) {
                    this.advance();
                    let braces = 0;
                    while (!this.isEof() && (braces > 0 || !this.currentIs("symbol", "}"))) {
                        const token = this.current();
                        if (token.kind === "comment" || token.kind === "docComment" ||
                            token.kind === "govComment" || token.kind === "genComment") {
                            this.advance();
                            continue;
                        }
                        if (this.currentIs("symbol", "{")) {
                            braces++;
                            malformed = true;
                        } else if (this.currentIs("symbol", "}")) {
                            braces--;
                        }
                        captureToken();
                    }
                    if (this.isEof()) malformed = true;
                    this.expect("symbol", "}");
                } else if (directive === "returns") {
                    mode = 2;
                    while (!this.isEof() && this.current().kind !== "newline" && !this.currentIs("symbol", "}")) {
                        const kind = this.current().kind;
                        if (kind === "comment" || kind === "docComment" || kind === "govComment" || kind === "genComment") break;
                        captureToken();
                    }
                } else {
                    malformed = true;
                }
                const opposite = [];
                if (directive === "exposes" || directive === "denies") {
                    const prefix = directive === "exposes" ? "denies:" : "exposes:";
                    for (const existing of children) {
                        if (existing.kind === "identifier" && typeof existing.value === "string" && existing.value.startsWith(prefix))
                            opposite.push(existing.value.slice(prefix.length));
                    }
                }
                if (this.responseContractReader === undefined)
                    this.responseContractReader = createResponseContractReader();
                const parsed = this.responseContractReader(directive, subBlockName, malformed ? [null] : tokens, mode, opposite);
                if (malformed || parsed.verdict !== 1) {
                    this.emit("FUNGI-CONTRACT-024", "RESPONSE_CONTRACT_INVALID", "A response or error contract declaration contains unsupported, malformed or conflicting content.", loc, "Use: returns { ApiError.NotFound }, exposes { name } or denies { email } in the appropriate response or errors section.");
                    children.push({ kind: "identifier", value: "unsupported:response-contract", location: loc });
                } else if (directive === "exposes" && parsed.entries.length === 0) {
                    // An empty allowlist is still a restriction.
                    children.push({ kind: "identifier", value: "exposes:block", location: loc, children: [] });
                } else if (directive === "returns" && mode === 1) {
                    children.push({ kind: "identifier", value: "returns:block", location: loc, children: parsed.entries });
                } else {
                    children.push(...parsed.entries);
                }
                this.skipNewlines();
                continue;
            }
            // `uses TypeName` inside model blocks
            if ((tok.kind === "identifier" || tok.kind === "keyword") && (tok.value === "uses" || tok.value === "reads")) {
                children.push(this.parseContractNamedDirective(tok.value, subBlockName));
                this.skipNewlines();
                continue;
            }
            // `constraints { ... }` inside model blocks
            if ((tok.kind === "identifier" || tok.kind === "keyword") && tok.value === "constraints") {
                const subLoc = this.loc();
                this.advance(); // consume "constraints"
                this.skipNewlines();
                children.push(this.parseVerifiedNestedContract(1, subBlockName, "constraints", subLoc));
                this.skipNewlines();
                continue;
            }
            // For invariant sub-blocks: parse `ensure expr;` as structured nodes (DRCM Phase 2 — #36)
            // Each `ensure expr` becomes an { kind: "ensureDecl", children: [exprNode] } node.
            // The governance verifier attempts static constant-fold evaluation:
            //   - Provably true  → statically_verified in ProofGraph, no WAT gate
            //   - Provably false → FUNGI-INV-001 (error — invariant cannot be satisfied)
            //   - Unknown        → runtime-precheck in ProofGraph, WAT assertion gate injected
            if (subBlockName === "invariant" && (tok.kind === "keyword" || tok.kind === "identifier") && tok.value === "ensure") {
                const ensureLoc = this.loc();
                this.advance(); // consume "ensure"
                this.skipNewlines();
                const ensureExpr = this.parseExpression();
                // Consume trailing semicolon if present
                this.skipNewlines();
                if (this.currentIs("symbol", ";"))
                    this.advance();
                children.push({ kind: "ensureDecl", location: ensureLoc, children: [ensureExpr] });
                this.skipNewlines();
                continue;
            }
            // For effects sub-blocks: capture dot-path effect names
            // Wildcards (network.*) are preserved so FUNGI-CAP-001 can detect them (task #30).
            if (subBlockName === "effects" && (tok.kind === "identifier" || tok.kind === "keyword")) {
                const effectLoc = this.loc();
                let effectName = tok.value;
                let valid = true;
                let wildcard = false;
                const integrity = this.subblockIntegrityPolicy();
                this.advance();
                // Consume dot-path continuations (e.g. database.write) and wildcards (network.*)
                while (this.currentIs("symbol", ".")) {
                    this.advance(); // consume dot
                    const next = this.current();
                    if (integrity.effectStep(wildcard, next) !== 1) {
                        valid = false;
                        break;
                    }
                    effectName += "." + next.value;
                    wildcard = next.value === "*";
                    this.advance();
                }
                if (integrity.effect(valid, this.subblockNextToken()) !== 1) {
                    this.discardContractSubblockLine();
                    children.push(this.refuseContractSubblock(effectLoc, subBlockName, "malformed effect path."));
                    this.skipNewlines();
                    continue;
                }
                // Comma separator
                this.skipNewlines();
                if (this.currentIs("symbol", ","))
                    this.advance();
                children.push({ kind: "identifier", value: "effect:" + effectName, location: effectLoc });
                this.skipNewlines();
                continue;
            }
            // Standalone wildcard `*` in effects block (e.g. effects { * })
            if (subBlockName === "effects" && tok.kind === "operator" && tok.value === "*") {
                const effectLoc = this.loc();
                this.advance();
                children.push({ kind: "identifier", value: "effect:*", location: effectLoc });
                this.skipNewlines();
                continue;
            }
            // Limit declarations are security-relevant executable bounds. Preserve
            // the historical generic parsing for identifier-led phrases, but never
            // silently discard quoted/numeric/punctuation-led content from limits:
            // doing so can erase an authored request cap before runtime validation.
            if (subBlockName === "limits" && tok.kind !== "identifier" && tok.kind !== "keyword") {
                const invalidLoc = this.loc();
                const invalidParts = [];
                while (!this.isEof() && this.current().kind !== "newline" && !this.currentIs("symbol", "}")) {
                    if (this.currentIs("symbol", "{")) {
                        invalidParts.push(this.collectBalancedText());
                        break;
                    }
                    invalidParts.push(this.current().value);
                    this.advance();
                }
                this.emit("FUNGI-PARSE-001", "CONTRACT_LIMIT_INVALID", `Unsupported content in contract limits: '${invalidParts.join(" ")}'.`, invalidLoc);
                this.skipNewlines();
                continue;
            }
            // Generic declaration line: for errors, timeouts, retries, limits, privacy, observability, etc.
            // Recognise nested named sub-blocks (identifier followed by {}) or collect tokens on one line.
            if (tok.kind === "identifier" || tok.kind === "keyword") {
                const stmtLoc = this.loc();
                // Peek ahead — if an opening brace follows on the same or next "logical" token, parse as sub-block
                // Look ahead past one identifier to see if there is a {
                const afterIdent = this.peek(1);
                if (afterIdent.kind === "symbol" && afterIdent.value === "{") {
                    // Named nested block: keyword/ident { ... }
                    const blockName = tok.value;
                    this.advance(); // consume the block name
                    children.push(this.parseVerifiedNestedContract(2, subBlockName, blockName, stmtLoc));
                    this.skipNewlines();
                    continue;
                }
                // No brace follows — collect all tokens on this line as a single decl node
                const parts = [];
                let nestedBlock = false;
                while (!this.isEof() && this.current().kind !== "newline" && !this.currentIs("symbol", "}")) {
                    if (this.currentIs("symbol", "{")) {
                        // A23: nested content inside a KNOWN sub-block is COLLECTED (visible), never dropped
                        parts.push(this.collectBalancedText());
                        nestedBlock = true;
                        break;
                    }
                    parts.push(this.current().value);
                    this.advance();
                }
                if (nestedBlock) {
                    children.push(this.finishContractNestedDeclaration(parts, stmtLoc, subBlockName));
                } else if (parts.length > 0) {
                    children.push({ kind: "identifier", value: `decl:${parts.join(" ")}`, location: stmtLoc });
                }
                this.skipNewlines();
                continue;
            }
            // Unrecognised content is refused, never silently skipped.
            children.push(...this.parseContractSectionContent(0, subBlockName));
            this.skipNewlines();
        }
        if (this.isEof()) {
            children.push(this.refuseContractSubblock(loc, subBlockName, "the section is not closed."));
        }
        this.expect("symbol", "}");
        return { kind: "identifier", value: `${subBlockName}:block`, location: loc, children };
    }
    /**
     * Parses a `contract set Name { rules { } events { } audit { } }` declaration.
     * Contract sets are reusable governance templates that flows apply with `use Name`.
     *
     * Key rule: a contract set may REQUIRE behaviour (e.g. audit.write) but may NOT
     * silently grant authority or add effects. Flows must still declare effects explicitly.
     */
    parseContractSetDecl() {
        const loc = this.loc();
        this.advance(); // consume "contract"
        this.skipNewlines();
        // consume "set"
        if ((this.current().kind === "identifier" || this.current().kind === "keyword") && this.current().value === "set") {
            this.advance();
        }
        this.skipNewlines();
        // Contract set name
        const name = this.current().kind === "identifier" ? this.current().value : "<unknown>";
        if (this.current().kind === "identifier")
            this.advance();
        else
            this.emit("FUNGI-PARSE-001", "CONTRACT_SET_NAME_REQUIRED", "A contract set declaration requires a name.", this.loc());
        this.skipNewlines();
        // Parse body — same sub-block structure as contractDecl
        const children = [];
        if (this.currentIs("symbol", "{")) {
            this.advance(); // consume {
            this.skipNewlines();
            while (!this.currentIs("symbol", "}") && !this.isEof()) {
                const tok = this.current();
                const v = tok.value;
                if ((tok.kind === "keyword" || tok.kind === "identifier") &&
                    (v === "rules" || v === "events" || v === "audit" || v === "types")) {
                    const section = this.parseContractSubBlock(v);
                    children.push(section);
                    if (section.value !== v + ":block") {
                        this.emit("FUNGI-PARSE-001", "CONTRACT_SET_SECTION_INVALID", "A contract set section must use braces.", section.location);
                    }
                }
                else if (this.currentIs("symbol", "{")) {
                    // A23: an unknown BLOCK inside a contract set {} is rejected, never drained
                    children.push({ kind: "identifier", value: "unsupported:contract-set-content", location: this.loc(), children: [] });
                    this.rejectUnknownBlockIn("contract set { }");
                }
                else {
                    // Preserve unsupported content so a referenced set is also refused by GIR resolution.
                    this.emit("FUNGI-SYNTAX-011", "UNKNOWN_GOVERNANCE_CONTENT", "Unrecognized content inside contract set { } — rejected (deny-by-default).", this.loc(), "Use only rules, events, audit or types sections inside a contract set.");
                    children.push({ kind: "identifier", value: "unsupported:contract-set-content", location: this.loc(), children: [] });
                    this.advance();
                }
                this.skipNewlines();
            }
            this.expect("symbol", "}");
        }
        else {
            this.emit("FUNGI-PARSE-001", "CONTRACT_SET_BODY_REQUIRED", "A contract set declaration requires a body enclosed in braces.", this.loc());
            children.push({ kind: "identifier", value: "unsupported:contract-set-content", location: this.loc(), children: [] });
        }
        return { kind: "contractSetDecl", value: name, location: loc, children };
    }
    // ── Hallmark open-type declaration (RD-0353) ─────────────────────────────
    /**
     * Parses a hallmark declaration — a developer-minted nominal type over a
     * carrier, constructed only through a mandatory assay gate:
     *
     *   hallmark CustomerRef of String {
     *     gate: flow assayCustomerRef
     *   }
     *
     *   hallmark LoyaltyPoints of Decimal {
     *     decimals: 0
     *     sign:     non-negative
     *     ops:      { add, subtract, scale, compare }
     *     gate:     flow assayPoints
     *   }
     *
     * Node shape (structured fields carried in child identifier values, mirroring
     * resourceDecl):
     *   { kind: "hallmarkDecl", value: Name, location, children: [
     *       { kind: "typeRef",    value: Carrier },
     *       { kind: "identifier", value: "gate:parseFn" }?,
     *       { kind: "identifier", value: "decimals:N" }?,
     *       { kind: "identifier", value: "sign:non-negative" }?,
     *       { kind: "identifier", value: "ops:add,subtract,scale,compare" }?,
     *   ]}
     *
     * The parser only captures structure. The mint-time gates (reserved name,
     * ASCII-only, gate-mandatory, closed ops vocabulary) and use-site gates
     * (construction-only, cross-type non-unification, ops deny-by-default) are all
     * enforced by the type checker (FUNGI-HALLMARK-* / FUNGI-TYPE-003 / -004).
     */
    parseHallmarkDecl() {
        const loc = this.loc();
        this.advance(); // consume "hallmark"
        this.skipNewlines();
        // Minted name
        const nameTok = this.current();
        const name = nameTok.kind === "identifier" ? nameTok.value : "<unknown>";
        if (nameTok.kind === "identifier")
            this.advance();
        this.skipNewlines();
        const children = [];
        // `of Carrier`
        if ((this.current().kind === "keyword" || this.current().kind === "identifier") &&
            this.current().value === "of") {
            this.advance(); // consume "of"
            this.skipNewlines();
            const carTok = this.current();
            if (carTok.kind === "identifier" || carTok.kind === "keyword") {
                const carLoc = this.loc();
                let carrier = carTok.value;
                this.advance();
                // Capture a simple generic tail if present (rare for carriers), e.g. of List<Int>.
                if (this.currentIs("symbol", "<")) {
                    carrier += "<";
                    this.advance();
                    let depth = 1;
                    while (depth > 0 && !this.isEof()) {
                        if (this.currentIs("symbol", "<"))
                            depth++;
                        else if (this.currentIs("symbol", ">"))
                            depth--;
                        if (depth > 0)
                            carrier += this.current().value;
                        this.advance();
                    }
                    carrier += ">";
                }
                children.push({ kind: "typeRef", value: carrier, location: carLoc });
            }
        }
        this.skipNewlines();
        if (!this.currentIs("symbol", "{")) {
            return { kind: "hallmarkDecl", value: name, location: loc, children };
        }
        this.advance(); // consume {
        this.skipNewlines();
        while (!this.currentIs("symbol", "}") && !this.isEof()) {
            const tok = this.current();
            if (tok.kind === "identifier" || tok.kind === "keyword") {
                const field = tok.value;
                if (field === "gate") {
                    this.advance(); // consume "gate"
                    if (this.currentIs("symbol", ":"))
                        this.advance();
                    this.skipNewlines();
                    // optional "flow" keyword before the gate-flow name
                    if ((this.current().kind === "keyword" || this.current().kind === "identifier") &&
                        this.current().value === "flow") {
                        this.advance();
                    }
                    const fnTok = this.current();
                    const fn = (fnTok.kind === "identifier" || fnTok.kind === "keyword") ? fnTok.value : "";
                    const fnLoc = this.loc();
                    if (fn !== "")
                        this.advance();
                    children.push({ kind: "identifier", value: `gate:${fn}`, location: fnLoc });
                }
                else if (field === "ops") {
                    this.advance(); // consume "ops"
                    if (this.currentIs("symbol", ":"))
                        this.advance();
                    this.skipNewlines();
                    const opLoc = this.loc();
                    const parts = [];
                    if (this.currentIs("symbol", "{")) {
                        this.advance(); // consume {
                        while (!this.currentIs("symbol", "}") && !this.isEof()) {
                            const ot = this.current();
                            if (ot.kind === "identifier" || ot.kind === "keyword")
                                parts.push(ot.value);
                            this.advance();
                        }
                        if (this.currentIs("symbol", "}"))
                            this.advance(); // consume }
                    }
                    children.push({ kind: "identifier", value: `ops:${parts.join(",")}`, location: opLoc });
                }
                else if (field === "decimals") {
                    this.advance(); // consume "decimals"
                    if (this.currentIs("symbol", ":"))
                        this.advance();
                    const vTok = this.current();
                    const v = vTok.value;
                    const vLoc = this.loc();
                    this.advance();
                    children.push({ kind: "identifier", value: `decimals:${v}`, location: vLoc });
                }
                else if (field === "sign") {
                    this.advance(); // consume "sign"
                    if (this.currentIs("symbol", ":"))
                        this.advance();
                    const sLoc = this.loc();
                    const parts = [];
                    while (!this.isEof() && this.current().kind !== "newline" &&
                        !this.currentIs("symbol", "}") && !this.currentIs("symbol", ",")) {
                        parts.push(this.current().value);
                        this.advance();
                    }
                    children.push({ kind: "identifier", value: `sign:${parts.join("")}`, location: sLoc });
                }
                else {
                    // Unknown schema field — skip its token (defensive; the checker ignores it).
                    this.advance();
                }
            }
            else {
                // commas, stray symbols — skip one token (guarantees loop progress)
                this.advance();
            }
            this.skipNewlines();
        }
        if (this.currentIs("symbol", "}"))
            this.advance(); // consume }
        return { kind: "hallmarkDecl", value: name, location: loc, children };
    }
    // ── Resource declaration (Phase 17) ──────────────────────────────────────
    /**
     * Parses a `resource Name { fields operations { } policy { } }` declaration.
     *
     * Syntax:
     *   resource UserProfile {
     *     id: UserId
     *     email: protected Email
     *     name: String
     *
     *     operations {
     *       create effects [database.write, audit.write]
     *       read   effects [database.read]
     *     }
     *
     *     policy {
     *       require audit on create, update, delete
     *       deny delete unless role.admin
     *     }
     *   }
     *
     * Phase 17 semantics (enforcement) are deferred; this parser captures all
     * sections structurally.
     *
     * Returns: { kind: "resourceDecl", value: name, location, children: [...fields, operationsBlock?, policyBlock?] }
     */
    parseResourceDecl() {
        const loc = this.loc();
        this.advance(); // consume "resource"
        this.skipNewlines();
        // Resource name
        const nameTok = this.current();
        const name = nameTok.kind === "identifier" ? nameTok.value : "<unknown>";
        if (nameTok.kind === "identifier")
            this.advance();
        this.skipNewlines();
        const children = [];
        if (!this.currentIs("symbol", "{")) {
            return { kind: "resourceDecl", value: name, location: loc, children };
        }
        this.advance(); // consume {
        this.skipNewlines();
        while (!this.currentIs("symbol", "}") && !this.isEof()) {
            const tok = this.current();
            // operations { ... }
            if ((tok.kind === "identifier" || tok.kind === "keyword") && tok.value === "operations") {
                const opLoc = this.loc();
                this.advance(); // consume "operations"
                this.skipNewlines();
                const opChildren = [];
                if (this.currentIs("symbol", "{")) {
                    this.advance(); // consume {
                    this.skipNewlines();
                    while (!this.currentIs("symbol", "}") && !this.isEof()) {
                        const opTok = this.current();
                        if (opTok.kind === "identifier" || opTok.kind === "keyword") {
                            const opName = opTok.value;
                            const opChildLoc = this.loc();
                            this.advance(); // consume operation name (create, read, update, delete)
                            this.skipNewlines();
                            // effects [a, b, ...]
                            let effectsList = "";
                            if ((this.current().kind === "keyword" || this.current().kind === "identifier") &&
                                this.current().value === "effects") {
                                this.advance(); // consume "effects"
                                this.skipNewlines();
                                if (this.currentIs("symbol", "[")) {
                                    this.advance(); // consume [
                                    const parts = [];
                                    while (!this.currentIs("symbol", "]") && !this.isEof()) {
                                        const et = this.current();
                                        if (et.kind === "identifier" || et.kind === "keyword") {
                                            let effectName = et.value;
                                            this.advance();
                                            // Consume dot-path
                                            while (this.currentIs("symbol", ".")) {
                                                this.advance();
                                                const next = this.current();
                                                if (next.kind === "identifier" || next.kind === "keyword") {
                                                    effectName += "." + next.value;
                                                    this.advance();
                                                }
                                                else
                                                    break;
                                            }
                                            parts.push(effectName);
                                        }
                                        else if (this.currentIs("symbol", ",")) {
                                            this.advance();
                                        }
                                        else {
                                            this.advance();
                                        }
                                        this.skipNewlines();
                                    }
                                    if (this.currentIs("symbol", "]"))
                                        this.advance(); // consume ]
                                    effectsList = parts.join(",");
                                }
                            }
                            opChildren.push({
                                kind: "identifier",
                                value: `op:${opName}${effectsList !== "" ? `:${effectsList}` : ""}`,
                                location: opChildLoc,
                            });
                        }
                        else {
                            this.advance();
                        }
                        this.skipNewlines();
                    }
                    if (this.currentIs("symbol", "}"))
                        this.advance(); // consume }
                }
                children.push({ kind: "identifier", value: "operations:block", location: opLoc, children: opChildren });
                this.skipNewlines();
                continue;
            }
            // policy { ... } — resource-specific policy (separate from top-level policy keyword)
            if ((tok.kind === "identifier" || tok.kind === "keyword") && tok.value === "policy") {
                const polLoc = this.loc();
                this.advance(); // consume "policy"
                this.skipNewlines();
                const polChildren = [];
                if (this.currentIs("symbol", "{")) {
                    this.advance(); // consume {
                    this.skipNewlines();
                    while (!this.currentIs("symbol", "}") && !this.isEof()) {
                        const polTok = this.current();
                        // require | deny clause — consume the rest of the line
                        if ((polTok.kind === "identifier" || polTok.kind === "keyword") &&
                            (polTok.value === "require" || polTok.value === "deny")) {
                            const clauseKind = polTok.value;
                            const clauseLoc = this.loc();
                            this.advance(); // consume "require" / "deny"
                            const parts = [];
                            while (!this.isEof() && this.current().kind !== "newline" && !this.currentIs("symbol", "}")) {
                                parts.push(this.current().value);
                                this.advance();
                            }
                            polChildren.push({
                                kind: "identifier",
                                value: `policy:${clauseKind} ${parts.join(" ")}`.trimEnd(),
                                location: clauseLoc,
                            });
                        }
                        else {
                            this.advance();
                        }
                        this.skipNewlines();
                    }
                    if (this.currentIs("symbol", "}"))
                        this.advance(); // consume }
                }
                children.push({ kind: "identifier", value: "policy:block", location: polLoc, children: polChildren });
                this.skipNewlines();
                continue;
            }
            // Field declaration: name: [qualifier] TypeRef
            // A field line starts with an identifier followed by ":"
            if ((tok.kind === "identifier" || tok.kind === "keyword") &&
                this.peek(1).kind === "symbol" && this.peek(1).value === ":") {
                const fieldLoc = this.loc();
                const fieldName = tok.value;
                this.advance(); // consume field name
                this.advance(); // consume ":"
                this.skipNewlines();
                const typeRef = this.parseTypeRef();
                children.push({
                    kind: "paramDecl",
                    value: `${fieldName}: ${typeRef.value ?? ""}`,
                    location: fieldLoc,
                });
                this.skipNewlines();
                continue;
            }
            // Skip anything else (newlines already handled by skipNewlines)
            if (this.currentIs("symbol", "{")) {
                this.skipBalancedBraces();
            }
            else {
                this.advance();
            }
            this.skipNewlines();
        }
        this.expect("symbol", "}");
        return { kind: "resourceDecl", value: name, location: loc, children };
    }
    /**
     * Parses a top-level `event EventName` declaration.
     * Global event declarations are referenced in contract.events blocks.
     */
    parseEventDecl() {
        const loc = this.loc();
        this.advance(); // consume "event"
        this.skipNewlines();
        const name = this.current().kind === "identifier" ? this.current().value : "<unknown>";
        if (this.current().kind === "identifier")
            this.advance();
        return { kind: "intentDecl", value: `event:${name}`, location: loc };
    }
    /**
     * Parses a top-level GlobalVault declaration:
     *
     *   vault {
     *     entryName: Type {
     *       allow flowName read|write
     *       audit required|optional
     *     }
     *     entryName: Type keyed by KeyType {
     *       allow flowName read
     *       allow flowName write
     *       audit required
     *     }
     *     entryName: readonly Type {
     *       allow flowName read
     *       audit optional
     *     }
     *   }
     *
     * Produces: { kind: "vaultDecl", children: [vaultEntryDecl, ...] }
     *
     * Each vaultEntryDecl:
     *   { kind: "vaultEntryDecl", value: "entryName",
     *     children: [identifier("type:<T>"), identifier("allow:<flow>:read"), ...] }
     */
    parseVaultDecl() {
        const loc = this.loc();
        this.advance(); // consume "vault"
        this.skipNewlines();
        // RD-0531 step 1 — the SCOPE WORD IS MANDATORY: `vault secure|global|session { … }`.
        //
        // `vault` is one family with three scopes, and the declaration lost its scope word while the
        // ACCESS namespace kept it: `vault { … }` declares what `secure.*` reads (the verifier gates
        // those reads via FUNGI-VAULT-003), and the curriculum tells authors to "use `vault.secure`".
        // Declaration and access disagreeing is the defect — not the keyword. Requiring the word makes
        // the confusion UNREPRESENTABLE rather than merely diagnosed: a bare `vault {` cannot parse, so
        // no program can silently get the wrong vault.
        //
        // `secure` lexes as a KEYWORD (it is in the keyword table); `global`/`session` lex as
        // identifiers — both kinds are accepted here so the scope word is recognised either way.
        const SCOPES = ["secure", "global", "session"];
        const scopeTok = this.current();
        const scope = SCOPES.includes(scopeTok.value) && (scopeTok.kind === "keyword" || scopeTok.kind === "identifier")
            ? scopeTok.value
            : null;
        if (scope === null) {
            this.emit("FUNGI-VAULT-008", "VAULT_MISSING_SCOPE", "A vault declaration must name its scope: 'vault secure', 'vault global' or 'vault session'.", this.loc(), "vault secure { entryName: Type { allow flowName read } }");
            this.skipToNextDeclaration();
            return { kind: "vaultDecl", location: loc, children: [] };
        }
        this.advance(); // consume the scope word
        this.skipNewlines();
        // Only `secure` has a grammar today — it reproduces the previous `vault { … }` body EXACTLY, so
        // this step is a pure rename with zero semantic change. `global` (typed config: dotted keys, `=`
        // defaults) is a separate increment that must land WITH its secret-pattern detector, and
        // `session` has no TTL/owner-check semantics defined at all. Both are REFUSED rather than
        // half-parsed: a scope the compiler cannot enforce must not silently accept a program.
        if (scope !== "secure") {
            this.emit("FUNGI-VAULT-008", "VAULT_MISSING_SCOPE", `The '${scope}' vault scope is not implemented yet — only 'vault secure' has a grammar today.`, this.loc(), "vault secure { entryName: Type { allow flowName read } }");
            this.skipToNextDeclaration();
            return { kind: "vaultDecl", location: loc, children: [] };
        }
        if (!this.currentIs("symbol", "{")) {
            this.emit("FUNGI-VAULT-001", "VAULT_MISSING_OPEN_BRACE", "Expected '{' after 'vault secure'.", this.loc(), "vault secure { entryName: Type { allow flowName read } }");
            this.skipToNextDeclaration();
            return { kind: "vaultDecl", location: loc, children: [] };
        }
        this.advance(); // consume "{"
        const entries = [];
        while (!this.isEof() && !this.currentIs("symbol", "}")) {
            this.skipNewlines();
            if (this.currentIs("symbol", "}"))
                break;
            // govComment lines (;; ...) — skip silently
            if (this.current().kind === "govComment") {
                this.advance();
                continue;
            }
            const entryLoc = this.loc();
            // entry name
            const entryTok = this.current();
            const isReadonly = entryTok.kind === "keyword" && entryTok.value === "readonly";
            if (isReadonly)
                this.advance(); // consume "readonly"
            this.skipNewlines();
            if (this.current().kind !== "identifier" && this.current().kind !== "keyword") {
                this.skipNewlines();
                if (this.currentIs("symbol", "}"))
                    break;
                this.advance();
                continue;
            }
            const entryName = this.current().value ?? "<unknown>";
            this.advance(); // consume entry name
            // colon
            if (this.currentIs("symbol", ":"))
                this.advance();
            // type — may be prefixed with `readonly`: `appId: readonly UUID { ... }`
            this.skipNewlines();
            let typeIsReadonly = false;
            if (this.current().kind === "keyword" && this.current().value === "readonly") {
                typeIsReadonly = true;
                this.advance(); // consume "readonly" type prefix
                this.skipNewlines();
            }
            const typeTok = this.current();
            const typeName = (typeTok.kind === "identifier" || typeTok.kind === "keyword") ? typeTok.value : "Unknown";
            if (typeTok.kind === "identifier" || typeTok.kind === "keyword")
                this.advance();
            // optional "keyed by KeyType"
            let keyedBy;
            this.skipNewlines();
            if (this.current().kind === "identifier" && this.current().value === "keyed") {
                this.advance(); // "keyed"
                this.skipNewlines();
                if (this.current().kind === "identifier" && this.current().value === "by")
                    this.advance(); // "by"
                this.skipNewlines();
                keyedBy = (this.current().kind === "identifier" || this.current().kind === "keyword")
                    ? this.current().value : undefined;
                if (keyedBy !== undefined)
                    this.advance();
            }
            // entry body { allow ... ; audit ... }
            const entryChildren = [];
            entryChildren.push({ kind: "identifier", value: `type:${typeName}`, location: entryLoc });
            if (isReadonly || typeIsReadonly)
                entryChildren.push({ kind: "identifier", value: "readonly:true", location: entryLoc });
            if (keyedBy !== undefined)
                entryChildren.push({ kind: "identifier", value: `keyed_by:${keyedBy}`, location: entryLoc });
            this.skipNewlines();
            if (this.currentIs("symbol", "{")) {
                this.advance(); // consume "{"
                while (!this.isEof() && !this.currentIs("symbol", "}")) {
                    this.skipNewlines();
                    if (this.currentIs("symbol", "}"))
                        break;
                    if (this.current().kind === "govComment") {
                        this.advance();
                        continue;
                    }
                    const subLoc = this.loc();
                    const subTok = this.current();
                    // allow flowName read|write
                    if ((subTok.kind === "identifier" || subTok.kind === "keyword") && subTok.value === "allow") {
                        this.advance(); // "allow"
                        this.skipNewlines();
                        const flowTok = this.current();
                        const allowedFlow = (flowTok.kind === "identifier" || flowTok.kind === "keyword") ? flowTok.value : "<unknown>";
                        if (flowTok.kind === "identifier" || flowTok.kind === "keyword")
                            this.advance();
                        this.skipNewlines();
                        const permTok = this.current();
                        const perm = (permTok.kind === "identifier" || permTok.kind === "keyword") ? permTok.value : "read";
                        if (permTok.kind === "identifier" || permTok.kind === "keyword")
                            this.advance();
                        entryChildren.push({ kind: "identifier", value: `allow:${allowedFlow}:${perm}`, location: subLoc });
                    }
                    // audit required|optional
                    else if ((subTok.kind === "identifier" || subTok.kind === "keyword") && subTok.value === "audit") {
                        this.advance(); // "audit"
                        this.skipNewlines();
                        const auditTok = this.current();
                        const auditLevel = (auditTok.kind === "identifier" || auditTok.kind === "keyword") ? auditTok.value : "required";
                        if (auditTok.kind === "identifier" || auditTok.kind === "keyword")
                            this.advance();
                        entryChildren.push({ kind: "identifier", value: `audit:${auditLevel}`, location: subLoc });
                    }
                    // skip unknown tokens inside entry body
                    else {
                        this.advance();
                    }
                }
                if (this.currentIs("symbol", "}"))
                    this.advance(); // consume "}"
            }
            else {
                // no body block — entry without permissions (emit diagnostic)
                this.emit("FUNGI-VAULT-002", "VAULT_ENTRY_MISSING_PERMISSIONS", `Vault entry '${entryName}' has no permission block. Add { allow flowName read|write; audit required }.`, entryLoc, 
                // `vault secure` — the scope word is mandatory (RD-0531). A fix-it is read by someone who
                // is ALREADY stuck, so it is the worst possible place to print a form that no longer parses.
                `vault secure { ${entryName}: ${typeName} { allow yourFlow read } }`);
            }
            entries.push({ kind: "vaultEntryDecl", value: entryName, location: entryLoc, children: entryChildren });
            this.skipNewlines();
        }
        if (this.currentIs("symbol", "}"))
            this.advance(); // consume closing "}"
        return { kind: "vaultDecl", location: loc, children: entries };
    }
    /**
     * Parses an `emit EventName` statement inside a flow body.
     * In Stage 1 this is a no-op at runtime but recorded in the AST.
     */
    parseEmitStmt() {
        const loc = this.loc();
        this.advance(); // consume "emit"
        this.skipNewlines();
        const name = this.current().kind === "identifier" ? this.current().value : "<unknown>";
        if (this.current().kind === "identifier")
            this.advance();
        return { kind: "identifier", value: `emit:${name}`, location: loc };
    }
    parseWhileStmt() {
        const loc = this.loc();
        this.advance(); // consume "while"
        const condition = this.parseExpression();
        const body = this.parseBlock();
        return { kind: "whileStmt", location: loc, children: [condition, body] };
    }
    parseForEachStmt() {
        // for name in expr { }
        const loc = this.loc();
        this.advance(); // consume "for"
        this.skipNewlines();
        const varName = this.current().kind === "identifier" ? this.current().value : "<item>";
        if (this.current().kind === "identifier")
            this.advance();
        this.skipNewlines();
        // consume "in" (identifier, not keyword)
        if (this.current().kind === "identifier" && this.current().value === "in")
            this.advance();
        this.skipNewlines();
        const collection = this.parseExpression();
        this.skipNewlines();
        // Optional `where <guard>` filter (#filtered iteration): the body runs only for items where the
        // guard is truthy — `for x in xs where x > 0 { ... }`. Emitted as the optional 3rd child so the
        // existing [collection, body] shape (and its consumers) stay backward-compatible.
        let whereGuard;
        if (this.currentIs("keyword", "where")) {
            this.advance(); // consume "where"
            this.skipNewlines();
            whereGuard = this.parseExpression();
            this.skipNewlines();
        }
        const body = this.parseBlock();
        const children = whereGuard !== undefined ? [collection, body, whereGuard] : [collection, body];
        return { kind: "forEachStmt", value: varName, location: loc, children };
    }
    // ── Import / type / enum stubs ────────────────────────────────────────────
    /**
     * Parse all import forms:
     *
     *   import "./path.fungi"
     *     → DAG merge (app file, same security context as boot.fungi)
     *     → importDecl node (existing)
     *
     *   import plugin safe "./path.fungi" as Alias { contract { access { grant X } } }
     *     → Standard bridged plugin (isolated, demand-loaded, transient)
     *     → importPluginDecl node
     *
     *   import plugin assimilate "./path.fungi" as Alias { contract { ... } }
     *     → Hot-Code Residency (pre-compiled, always-hot, stateless data)
     *     → assimilatedPluginDecl node
     *     → assimilate implies safe — deep DAG audit performed automatically
     *     → governed by boot.fungi assimilation_memory_budget
     *
     * The `as Alias` name is stored in node.value.
     * The plugin path is stored as the first child (identifier node).
     * The contract block is parsed as a contractDecl child.
     */
    parseImportStatement() {
        const loc = this.loc();
        this.advance(); // consume "import"
        this.skipNewlines();
        // Check for "plugin" modifier
        const tok = this.current();
        if (!((tok.kind === "keyword" || tok.kind === "identifier") && tok.value === "plugin")) {
            // Plain import "./path" — existing DAG merge form
            let value = "";
            while (!this.isEof() && this.current().kind !== "newline") {
                value += this.current().value + " ";
                this.advance();
            }
            return { kind: "importDecl", value: value.trim(), location: loc };
        }
        this.advance(); // consume "plugin"
        this.skipNewlines();
        // Determine plugin kind: safe | assimilate
        let pluginKind = "importPluginDecl";
        const modTok = this.current();
        if ((modTok.kind === "keyword" || modTok.kind === "identifier") && modTok.value === "assimilate") {
            pluginKind = "assimilatedPluginDecl";
            this.advance(); // consume "assimilate"
            this.skipNewlines();
        }
        else if ((modTok.kind === "keyword" || modTok.kind === "identifier") && modTok.value === "safe") {
            pluginKind = "importPluginDecl";
            this.advance(); // consume "safe"
            this.skipNewlines();
        }
        // Plugin file path (string literal)
        let pluginPath = "";
        if (this.current().kind === "string") {
            const raw = this.current().value;
            pluginPath = raw.startsWith('"') && raw.endsWith('"') ? raw.slice(1, -1) : raw;
            this.advance();
            this.skipNewlines();
        }
        // `as Alias` name
        let alias = "";
        if ((this.current().kind === "keyword" || this.current().kind === "identifier") && this.current().value === "as") {
            this.advance(); // consume "as"
            this.skipNewlines();
            if (this.current().kind === "identifier") {
                alias = this.current().value;
                this.advance();
                this.skipNewlines();
            }
        }
        const children = [];
        // Store path as first child
        children.push({ kind: "identifier", value: `path:${pluginPath}`, location: loc });
        // Parse optional contract block { contract { ... } }
        if (this.currentIs("symbol", "{")) {
            this.advance(); // consume {
            this.skipNewlines();
            while (!this.currentIs("symbol", "}") && !this.isEof()) {
                if ((this.current().kind === "keyword" || this.current().kind === "identifier") && this.current().value === "contract") {
                    children.push(this.parseContractDecl());
                    this.skipNewlines();
                    continue;
                }
                // A23: an unknown BLOCK inside import { } (assimilate-contract wrapper) is rejected, never drained
                if (this.currentIs("symbol", "{"))
                    this.rejectUnknownBlockIn("import { }");
                else
                    this.advance();
                this.skipNewlines();
            }
            if (this.currentIs("symbol", "}"))
                this.advance();
        }
        return { kind: pluginKind, value: alias, location: loc, children };
    }
    parseImportDecl() {
        const loc = this.loc();
        this.advance(); // consume "import"
        let value = "";
        while (!this.isEof() && this.current().kind !== "newline") {
            value += this.current().value + " ";
            this.advance();
        }
        return { kind: "importDecl", value: value.trim(), location: loc };
    }
    /**
     * S7-R2: `linear type Name` declares a bodyless, opaque, must-close type. Zero trust: an alias
     * (`= T`) or a body would let ordinary data construct or copy the value, so any trailing shape is
     * refused (FUNGI-LINEAR-004) and returns a non-authorizing node instead of a usable typeDecl.
     */
    parseLinearTypeDecl() {
        const loc = this.loc();
        this.advance(); // consume contextual "linear"
        this.advance(); // consume "type"
        const named = this.current().kind === "identifier";
        const name = named ? this.current().value : "<unknown>";
        if (named)
            this.advance();
        if (!named || !(this.isEof() || this.current().kind === "newline")) {
            this.emit("FUNGI-LINEAR-004", "LINEAR_TYPE_SHAPE_REFUSED", `Linear type '${name}' must be bodyless and opaque: write 'linear type ${name}'.`, loc, `Write 'linear type ${name}' with no '=' alias and no body.`);
            if (this.currentIs("symbol", "{"))
                this.skipBalancedBraces();
            while (!this.isEof() && this.current().kind !== "newline")
                this.advance();
            return { kind: "identifier", value: `invalid:linear-type:${name}`, location: loc };
        }
        return { kind: "typeDecl", value: name, location: loc, linear: true };
    }
    typeAssumptionPolicy() {
        if (this.typeAssumptionIntegrityReader === undefined)
            this.typeAssumptionIntegrityReader = createTypeAssumptionIntegrityReader();
        return this.typeAssumptionIntegrityReader;
    }
    refuseTypeAssumption(loc, message) {
        this.emit("FUNGI-CONTRACT-031", "TYPE_ASSUMPTION_INVALID", message, loc,
            "Use a complete type alias or assuming(flowRef, \"claim\") declaration.");
        return { kind: "identifier", value: "unsupported:type-assumption-integrity", location: loc };
    }
    discardTypeAssumptionLine() {
        let depth = 0;
        while (!this.isEof()) {
            const t = this.current();
            if (depth === 0 && (t.kind === "newline" || this.currentIs("symbol", "}"))) break;
            if (this.currentIs("symbol", "{")) depth++;
            if (this.currentIs("symbol", "}")) depth--;
            this.advance();
        }
    }
    nextLineStartsDeclaration(index) {
        let i = index + 1;
        while (i < this.tokens.length && (this.tokens[i].kind === "newline" || isTypeComment(this.tokens[i]))) i++;
        const t = this.tokens[i];
        const after = this.tokens[i + 1];
        // A record field may use a keyword as its name, for example type: String.
        if (after && after.kind === "symbol" && after.value === ":") return false;
        return !!t && t.kind === "keyword" &&
            ["type", "record", "enum", "flow", "pure", "secure", "guarded", "import", "export"].includes(t.value);
    }
    parseBoundedAliasType() {
        const saved = this.tokens;
        let angles = 0;
        let parens = 0;
        let limit = saved.length;
        const first = this.current();
        const isView = (first.kind === "identifier" || first.kind === "keyword") && first.value === "view";
        for (let i = this.pos; i < saved.length; i++) {
            const t = saved[i];
            if (t.kind === "eof" || (t.kind === "symbol" && (t.value === "{" || t.value === "}"))) {
                limit = i;
                break;
            }
            if (t.kind === "newline") {
                if (angles <= 0 && parens <= 0) {
                    limit = i;
                    break;
                }
                if (this.nextLineStartsDeclaration(i)) {
                    limit = i;
                    break;
                }
            }
            if (t.kind === "operator" && t.value === "<") angles++;
            if (t.kind === "operator" && t.value === ">") angles--;
            if (isView && t.kind === "symbol" && t.value === "(") parens++;
            if (isView && t.kind === "symbol" && t.value === ")") parens--;
        }
        const end = saved[limit] ?? { kind: "eof", value: "", line: 0, column: 0, endLine: 0, endColumn: 0, start: 0, end: 0 };
        try {
            this.tokens = saved.slice(0, limit);
            this.tokens.push({ ...end, kind: "eof" });
            return this.parseTypeRef();
        } finally {
            this.tokens = saved;
        }
    }
    parseTypeDecl(nested = false) {
        const loc = this.loc();
        this.advance(); // consume "type"
        const nameToken = this.current().kind === "identifier" ? this.current() : undefined;
        const name = nameToken !== undefined ? nameToken.value : "<unknown>";
        if (nameToken !== undefined)
            this.advance();
        // Block-bodied product types are declared with `record`, never `type`.
        if (this.currentIs("symbol", "{")) {
            this.emit("FUNGI-PARSE-007", "BLOCK_TYPE_REQUIRES_RECORD", "Block-bodied type '" + name + "' is not a type alias. Write 'record " + name + " { ... }' for a product type.", loc, "Replace 'type " + name + " { ... }' with 'record " + name + " { ... }', or write 'type " + name + " = TypeRef'.");
            this.skipBalancedBraces();
            return { kind: "identifier", value: "invalid:type:" + name, location: loc,
                children: [{ kind: "identifier", value: "unsupported:type-assumption-integrity", location: loc }] };
        }
        // `type Name = TypeRef` — alias form; capture the RHS as a child typeRef
        // This is critical for Phase 9A-2 branded type detection:
        //   type CustomerId = Brand<String, "CustomerId">
        if (this.currentIs("operator", "=")) {
            this.advance(); // consume "="
            this.skipNewlines();
            const start = this.pos;
            const aliasType = this.parseBoundedAliasType();
            const input = this.tokens.slice(start, this.pos);
            let verdict;
            let arityBody = [];
            let arityBodyClosed = true;
            if ((aliasType.value === "enum" || aliasType.value === "record") && this.currentIs("symbol", "{")) {
                this.advance();
                const bodyStart = this.pos;
                let depth = 0;
                let closed = false;
                while (!this.isEof()) {
                    if (this.currentIs("symbol", "}")) {
                        if (depth === 0) {
                            closed = true;
                            break;
                        }
                        depth--;
                    } else if (this.currentIs("symbol", "{")) {
                        depth++;
                    } else if (this.current().kind === "newline" && this.nextLineStartsDeclaration(this.pos)) {
                        break;
                    }
                    this.advance();
                }
                const body = this.tokens.slice(bodyStart, this.pos);
                arityBody = body;
                arityBodyClosed = closed;
                if (closed) this.advance();
                const result = this.typeAssumptionPolicy().inline(aliasType.value, nameToken, body, this.subblockNextToken(), nested, closed);
                verdict = result.verdict;
                if (verdict === 1) {
                    aliasType.children = result.members.map(member => {
                        const { token, ...rest } = member;
                        return { ...rest, location: {
                            file: this.file, line: token.line, column: token.column, offset: token.start,
                            endLine: token.endLine, endColumn: token.endColumn, endOffset: token.end,
                            length: token.end - token.start,
                        } };
                    });
                }
                if (aliasType.value === "record" && body.length > 0) {
                    let fields = 0;
                    for (const t of body) if (t.kind === "symbol" && t.value === ":") fields++;
                    if (fields > MAX_RECORD_FIELDS)
                        this.emit("FUNGI-PARSE-008", "RECORD_FIELD_CEILING",
                            "Type declaration '" + name + "' exceeds the maximum of " + MAX_RECORD_FIELDS + " fields; surplus fields are non-authorizing.",
                            loc, "Split the record into bounded components of at most 64 fields.");
                }
            } else {
                verdict = this.typeAssumptionPolicy().alias(nameToken, input, this.subblockNextToken(), nested);
            }
            if (verdict !== 1) {
                const next = this.subblockNextToken();
                const terminated = next.kind === "newline" || next.kind === "eof" ||
                    (nested && next.kind === "symbol" && next.value === "}");
                let arity = [];
                let onlyArity = false;
                if (aliasType.value === "record" || aliasType.value === "enum") {
                    if (aliasType.value === "record") {
                        const diagnostic = this.typeAssumptionPolicy().inline("record", nameToken, arityBody, next, nested, arityBodyClosed, arity);
                        onlyArity = diagnostic.verdict === 1;
                    }
                } else {
                    arity = findGenericArityErrors(input);
                    onlyArity = arity.length > 0;
                }
                this.discardTypeAssumptionLine();
                for (const error of arity) this.emitGenericArity(loc, error);
                if (arity.length > 0 && terminated && nameToken !== undefined && onlyArity) {
                    return { kind: "identifier", value: "unsupported:type-assumption-integrity", location: loc };
                }
                return this.refuseTypeAssumption(loc, "Type declaration '" + name + "' must define one complete type alias without unrecognized or trailing content.");
            }
            while (isTypeComment(this.current())) this.advance();
            return { kind: "typeDecl", value: name, location: loc, children: [aliasType] };
        }
        this.discardTypeAssumptionLine();
        return this.refuseTypeAssumption(loc, "Type declaration '" + name + "' must use 'type Name = TypeRef'.");
    }
    parseStandaloneDataDecl(kind) {
        const loc = this.loc();
        this.advance(); // consume "record" or "enum"
        if (kind === "record") this.skipNewlines();
        const nameToken = this.current().kind === "identifier" ? this.current() : undefined;
        const name = nameToken !== undefined ? nameToken.value : "<unknown>";
        if (nameToken !== undefined) this.advance();
        if (kind === "record") this.skipNewlines();
        let body = [];
        let closed = false;
        if (this.currentIs("symbol", "{")) {
            this.advance();
            const start = this.pos;
            let depth = 0;
            while (!this.isEof()) {
                if (this.currentIs("symbol", "}")) {
                    if (depth === 0) {
                        closed = true;
                        break;
                    }
                    depth--;
                } else if (this.currentIs("symbol", "{")) {
                    depth++;
                } else if (this.current().kind === "newline" && this.nextLineStartsDeclaration(this.pos)) {
                    break;
                }
                this.advance();
            }
            body = this.tokens.slice(start, this.pos);
            if (closed) this.advance();
        }
        if (this.recordEnumIntegrityReader === undefined)
            this.recordEnumIntegrityReader = createRecordEnumIntegrityReader();
        const result = this.recordEnumIntegrityReader.declaration(kind, nameToken, body, this.subblockNextToken(), closed);
        if (kind === "record") {
            let fields = 0;
            for (const t of body) if (t.kind === "symbol" && t.value === ":") fields++;
            if (fields > MAX_RECORD_FIELDS)
                this.emit("FUNGI-PARSE-008", "RECORD_FIELD_CEILING",
                    "Record declaration '" + name + "' exceeds the maximum of " + MAX_RECORD_FIELDS + " fields; surplus fields are non-authorizing.",
                    loc, "Split the record into bounded components of at most 64 fields.");
        }
        if (result.verdict !== 1) {
            this.discardTypeAssumptionLine();
            for (const error of result.arity) this.emitGenericArity(loc, error);
            if (result.onlyArity) return { kind: "identifier", value: "unsupported:record-enum-integrity", location: loc };
            this.emit("FUNGI-CONTRACT-032", "RECORD_ENUM_INVALID",
                (kind === "record" ? "Record" : "Enum") + " declaration '" + name + "' must be complete and contain only recognized, unique members.",
                loc, "Write '" + kind + " Name { ... }' with complete members.");
            return { kind: "identifier", value: "unsupported:record-enum-integrity", location: loc };
        }
        while (isTypeComment(this.current())) this.advance();
        const children = result.members.map(member => {
            const { token, ...rest } = member;
            return { ...rest, location: {
                file: this.file, line: token.line, column: token.column, offset: token.start,
                endLine: token.endLine, endColumn: token.endColumn, endOffset: token.end,
                length: token.end - token.start,
            } };
        });
        return { kind: kind === "record" ? "recordDecl" : "enumDecl", value: name, location: loc, children };
    }
    parseRecordDecl() {
        return this.parseStandaloneDataDecl("record");
    }
    parseEnumDecl() {
        return this.parseStandaloneDataDecl("enum");
    }
    emitGenericArity(loc, error) {
        this.emit("FUNGI-TYPE-009", "INVALID_GENERIC_INSTANTIATION",
            "Generic type '" + error.name + "' expects " + error.expected + " type argument(s), got " + error.actual + ".",
            loc, "Provide the required number of type arguments.");
    }
    // ── Diagnostic helpers ────────────────────────────────────────────────────
    emit(code, name, message, location, suggestedFix, suggestedCode) {
        const byteSpan = location.offset !== undefined && location.endOffset !== undefined
            ? [location.offset, location.endOffset]
            : undefined;
        const d = {
            code, name, severity: "error", message, location,
            ...(suggestedFix === undefined ? {} : { suggestedFix }),
            ...(suggestedCode === undefined ? {} : { suggestedCode }),
            ...(byteSpan === undefined ? {} : { byteSpan }),
        };
        this.diagnostics.push(d);
    }
    emitWarning(code, name, message, location, suggestedFix) {
        const byteSpan = location.offset !== undefined && location.endOffset !== undefined
            ? [location.offset, location.endOffset]
            : undefined;
        this.diagnostics.push({
            code, name, severity: "warning", message, location,
            ...(suggestedFix === undefined ? {} : { suggestedFix }),
            ...(byteSpan === undefined ? {} : { byteSpan }),
        });
    }
    emitUnexpected(message) {
        this.emit("FUNGI-PARSE-001", "UNEXPECTED_TOKEN", message, this.loc());
    }
    // ── Token stream helpers ───────────────────────────────────────────────────
    current() {
        return this.tokens[this.pos] ?? { kind: "eof", kindId: 11, value: "", line: 0, column: 0, endLine: 0, endColumn: 0, start: 0, end: 0 };
    }
    peek(offset) {
        return this.tokens[this.pos + offset] ?? { kind: "eof", kindId: 11, value: "", line: 0, column: 0, endLine: 0, endColumn: 0, start: 0, end: 0 };
    }
    advance() {
        const tok = this.current();
        if (!this.isEof())
            this.pos++;
        return tok;
    }
    isEof() {
        return this.current().kind === "eof";
    }
    currentIs(kind, value) {
        const tok = this.current();
        return tok.kind === kind && tok.value === value;
    }
    currentIsOneOf(kind, values) {
        const tok = this.current();
        return tok.kind === kind && values.includes(tok.value);
    }
    skipNewlines() {
        while (this.current().kind === "newline" ||
            this.current().kind === "comment" ||
            this.current().kind === "docComment" ||
            this.current().kind === "govComment" || // ;; governance annotations — skip during parse, preserved in token stream for manifest
            this.current().kind === "genComment" // //fungi: generated metadata — skip during parse, preserved in the token stream for tooling
        ) {
            this.pos++;
        }
    }
    // ── Panic-mode recovery helpers ───────────────────────────────────────────
    //
    // One syntax error must not cascade into many FUNGI-PARSE-001 diagnostics.
    // Each helper advances to a safe resynchronisation point:
    //
    //   recoverToStatement()       — newline, ";", or "}"  (within a block)
    //   recoverToBlock()           — opening "{"           (before a body)
    //   recoverToContractSection() — next known contract section keyword
    //   skipToNextDeclaration()    — next top-level keyword (existing)
    //   skipTopLevelStatement()    — skip past continuation lines (existing)
    //
    // These are NOT wired to every parse site yet — they are added as tools
    // for new parser code and progressive retrofit.
    /**
     * Advances past tokens until a statement boundary: newline, ";", or "}".
     * Does not consume the boundary token. Safe to call inside a flow body.
     */
    recoverToStatement() {
        while (!this.isEof()) {
            const tok = this.current();
            if (tok.kind === "newline" || this.currentIs("symbol", ";") || this.currentIs("symbol", "}")) {
                break;
            }
            this.advance();
        }
    }
    /**
     * Advances past tokens until the opening "{" of the next block.
     * Use when the parser expected a block but got something else.
     */
    recoverToBlock() {
        while (!this.isEof()) {
            if (this.currentIs("symbol", "{"))
                break;
            // Also stop at top-level flow keywords so we don't consume the next flow
            const tok = this.current();
            if (tok.kind === "keyword" && (tok.value === "flow" || tok.value === "pure" || tok.value === "secure" ||
                tok.value === "guarded" || tok.value === "contract"))
                break;
            this.advance();
        }
    }
    /**
     * Advances to the next known contract section keyword or closing "}" of the
     * contract block. Use when an unknown token is encountered inside a contract.
     *
     * Known sections: intent, effects, request, response, context, model,
     * timeouts, retries, limits, privacy, errors, rules, observability,
     * events, audit, types, targets, governance, use.
     */
    recoverToContractSection() {
        // CONTRACT_SECTIONS lives in compiler_parser_policy.wasm
        while (!this.isEof()) {
            if (this.currentIs("symbol", "}"))
                break;
            const tok = this.current();
            if ((tok.kind === "keyword" || tok.kind === "identifier") && wasmIsContractSection(tok.value))
                break;
            this.advance();
        }
    }
    /**
     * Advances the token stream forward until a top-level declaration keyword is
     * found (or EOF), preventing cascading FUNGI-PARSE-001 errors from one bad
     * declaration.
     *
     * Top-level boundary keywords: flow, secure, pure, guarded, type, record,
     * enum, import, route, contract, event, authority, policy, intent,
     * governance, api, compute.
     */
    skipToNextDeclaration() {
        // TOP_LEVEL_BOUNDARIES lives in compiler_parser_policy.wasm
        while (!this.isEof()) {
            const tok = this.current();
            // Stop when we reach a top-level keyword at column 1 (not indented)
            if (tok.kind === "keyword" && (wasmTopLevelBoundaryMask(tok.value) & 1) !== 0 && tok.column <= 1) {
                break;
            }
            // Also stop if we're at a top-level keyword regardless of column (robustness)
            if (tok.kind === "keyword" && (wasmTopLevelBoundaryMask(tok.value) & 1) !== 0) {
                break;
            }
            // Skip balanced braces so we don't mistake inner keywords for boundaries
            if (tok.kind === "symbol" && tok.value === "{") {
                this.skipBalancedBraces();
                continue;
            }
            this.advance();
        }
    }
    /**
     * Skips a disallowed top-level statement including any multi-line continuation.
     *
     * After emitting the diagnostic, we skip:
     *   1. The current line (up to the first newline).
     *   2. Any subsequent continuation lines whose first real token is NOT a
     *      top-level keyword (flow, pure, guarded, secure, type, record, enum,
     *      import, intent, governance, api, compute, route, contract, event).
     *
     * This avoids spurious FUNGI-PARSE-001 cascades when a binding initializer
     * is written on the next line:
     *     let email: protected Email =
     *       validate.email(rawEmail)?      ← without this fix: PARSE-001 here
     */
    skipTopLevelStatement() {
        // Step 1: skip to end of current line
        while (!this.isEof() && this.current().kind !== "newline")
            this.advance();
        // Step 2: peek ahead — if the next non-newline token is a top-level keyword,
        // stop here. Otherwise consume the continuation line(s).
        // TOP_LEVEL_KW lives in compiler_parser_policy.wasm
        while (!this.isEof()) {
            // Save position so we can revert if we hit a top-level keyword
            const savedPos = this.pos;
            // Skip blank lines / comments
            while (!this.isEof() &&
                (this.current().kind === "newline" ||
                    this.current().kind === "comment" ||
                    this.current().kind === "docComment")) {
                this.pos++;
            }
            if (this.isEof())
                break;
            const tok = this.current();
            // If the first real token is a top-level keyword or a { at column 0
            // (which starts a block for a flow), stop consuming.
            if (tok.kind === "keyword" && (wasmTopLevelBoundaryMask(tok.value) & 4) !== 0) {
                this.pos = savedPos; // revert so the outer loop sees the keyword
                break;
            }
            // If the token is at column 1 (not indented), it's a new statement — stop.
            if (tok.column <= 1) {
                this.pos = savedPos;
                break;
            }
            // The line is a continuation — consume it
            while (!this.isEof() && this.current().kind !== "newline")
                this.advance();
        }
    }
    loc() {
        const tok = this.current();
        return {
            file: this.file,
            line: tok.line,
            column: tok.column,
            offset: tok.start,
            endLine: tok.endLine,
            endColumn: tok.endColumn,
            endOffset: tok.end,
            length: tok.end - tok.start,
        };
    }
    /**
     * Expects a specific token. Returns the token if found, emits a diagnostic
     * and returns undefined otherwise. Advances past the token.
     */
    expect(kind, value) {
        const tok = this.current();
        if (tok.kind !== kind || (value !== undefined && tok.value !== value)) {
            const expected = value !== undefined ? `"${value}"` : kind;
            this.emit("FUNGI-PARSE-001", "UNEXPECTED_TOKEN", `Expected ${expected}, got "${tok.value}" (${tok.kind}).`, this.loc());
            return undefined;
        }
        this.advance();
        return tok;
    }
}
// ---------------------------------------------------------------------------
// Public entry point
// ---------------------------------------------------------------------------
/**
 * Parses a Galerina source file.
 *
 * @param source  Full source text of the .fungi file.
 * @param file    File path used in diagnostic locations.
 * @returns       ParseResult containing the AST, diagnostics, and flow metadata.
 */
export function parseProgram(source, file, options) {
    // ── `@version` first-line header (BK-4/A4, 2026-07-08) ─────────────────────
    // Validated BEFORE lexing: the header is a FILE-FORMAT gate, not a language
    // token (an `@version` reaching the attribute machinery would be rejected as
    // an unknown attribute). The header line is blanked — not removed — so every
    // downstream line number and byte offset stays exact. A leading UTF-8 BOM is
    // tolerated (much of the corpus carries one).
    const headerDiagnostics = [];
    const bomLen = source.charCodeAt(0) === 0xfeff ? 1 : 0;
    const noBom = bomLen === 1 ? source.slice(1) : source;
    const nlIdx = noBom.indexOf("\n");
    const rawFirstLine = nlIdx === -1 ? noBom : noBom.slice(0, nlIdx);
    const firstLine = rawFirstLine.trim();
    let versionHeader = { present: false, value: null };
    let lexSource = source;
    const headerLoc = { file, line: 1, column: 1 };
    if (firstLine.startsWith("@version")) {
        const rawScan = wasmScanVersionHeader(rawFirstLine);
        const parsedVal = rawScan === -2 ? 0 : (rawScan >= 1 ? rawScan : null);
        let value = parsedVal;
        if (rawScan === 1000000000) {
            let p = 8;
            while (p < firstLine.length && (firstLine.charCodeAt(p) === 32 || firstLine.charCodeAt(p) === 9)) p++;
            let q = p;
            while (q < firstLine.length && firstLine.charCodeAt(q) >= 48 && firstLine.charCodeAt(q) <= 57) q++;
            value = Number(firstLine.slice(p, q));
        }
        const gateVerdict = parserPolicy.versionHeaderGateK3(rawScan, options?.requireVersionHeader === true ? 1 : 0);
        if (rawScan === -1 || value === null || !Number.isSafeInteger(value)) {
            versionHeader = { present: true, value: null };
            headerDiagnostics.push({
                code: "FUNGI-SYNTAX-014",
                name: "VERSION_HEADER_INVALID",
                severity: "error",
                message: `${file}: malformed @version header ${JSON.stringify(firstLine)} — expected \`@version <integer>\` ` +
                    `as the first line. A version that cannot be read is rejected, never best-effort parsed (BK-4).`,
                location: headerLoc,
                suggestedFix: `Use: @version ${FUNGI_CURRENT_VERSION}`,
            });
        }
        else if (gateVerdict !== 1 || value < FUNGI_MIN_SUPPORTED_VERSION || value > FUNGI_CURRENT_VERSION) {
            versionHeader = { present: true, value };
            const tooOld = value < FUNGI_MIN_SUPPORTED_VERSION;
            headerDiagnostics.push({
                code: "FUNGI-SYNTAX-014",
                name: "VERSION_HEADER_INVALID",
                severity: "error",
                message: `${file}: @version ${value} is ${tooOld ? "below the minimum-supported floor" : "newer than this compiler understands"} ` +
                    `(supported: ${FUNGI_MIN_SUPPORTED_VERSION}..${FUNGI_CURRENT_VERSION}). ` +
                    (tooOld
                        ? `Rejecting old versions is the anti-downgrade gate (A4).`
                        : `An unknown future version is rejected, never best-effort parsed (BK-4 — the "old tool eats new format" trap).`),
                location: headerLoc,
                suggestedFix: tooOld ? `Migrate the file forward (scripts/migrate-fungi.mjs).` : `Upgrade the compiler.`,
            });
        }
        else {
            versionHeader = { present: true, value };
        }
        // Blank the header (keep its newline) — line numbers + offsets preserved.
        const headerEnd = bomLen + rawFirstLine.length;
        lexSource = source.slice(0, bomLen) + " ".repeat(rawFirstLine.length) + source.slice(headerEnd);
    }
    else if (options?.requireVersionHeader === true) {
        headerDiagnostics.push({
            code: "FUNGI-SYNTAX-015",
            name: "VERSION_HEADER_MISSING",
            severity: "error",
            message: `${file}: missing @version header — every on-disk .fungi artifact must carry ` +
                `\`@version <integer>\` as its first line, and every consumer rejects an absent version ` +
                `(BK-4: writing the tag without the read-gate is itself a fail-open).`,
            location: headerLoc,
            suggestedFix: `Add \`@version ${FUNGI_CURRENT_VERSION}\` as line 1 (scripts/migrate-fungi.mjs --stamp).`,
        });
    }
    const lexResult = lex(lexSource, file);
    // Convert lexer diagnostics to parser diagnostics (structurally compatible)
    const lexDiagnostics = lexResult.diagnostics.map((d) => ({
        code: d.code,
        name: d.name,
        severity: d.severity,
        message: d.message,
        ...(d.location !== undefined ? { location: d.location } : {}),
        ...(d.suggestedFix !== undefined ? { suggestedFix: d.suggestedFix } : {}),
    }));
    // Filter out newline tokens for simpler parsing (tracked via line numbers)
    const tokens = lexResult.tokens;
    const parser = new Parser(tokens, file);
    const result = parser.parse();
    return {
        ast: result.ast,
        diagnostics: [...headerDiagnostics, ...lexDiagnostics, ...result.diagnostics],
        flows: result.flows,
        versionHeader,
    };
}
