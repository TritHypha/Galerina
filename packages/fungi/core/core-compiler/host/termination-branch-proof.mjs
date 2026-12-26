// termination-branch-proof.mjs - Zero-import .fungi/WASM-backed 2a Termination & Branch-Exit Proofs adapter.
// Covers:
//   1. Total branch-exit proofs (if/else, match terminal _ => return, K3 check 3-arm exhaustiveness,
//      forbidden constructs: elseif/else if/elif, try/catch/throw, NULL/NaN, cached auth).
//   2. Bounded loop termination (static positive bound <= cap, strictly decreasing variant, exhaustion exit).
//   3. Recursion termination (acyclic call graph OR strictly decreasing measure + base-case exit).
//   4. Bounded waits & retries (deadline/retry/backoff ceilings + timeout/exhaustion exits).
//   5. Bounded cleanup & recovery (non-reentrant, bounded steps, guaranteed scrub/release exit).
//   6. Strict lowering coverage (parseProgram + emitGIR + Golden 011 canonical record field order).
// Zero legacy-ts imports, zero JS regexes, zero internal JS Set/Map instances,
// SHA-256 WASM manifest pinning, and finally-guarded linear-memory zero-scrubbing.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isProxy as lpIsProxy } from "node:util/types";
import { terminationBranchPolicy, withStagedUtf16, b } from "./_k3.mjs";
import { lex } from "./lexer.mjs";
import { parseProgram } from "./parser.mjs";
import { emitGIR } from "./gir.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_WASM_PATH = path.resolve(HERE, "../wasm/compiler_termination_branch_policy.wasm");
const DEFAULT_MANIFEST_PATH = path.resolve(HERE, "../wasm/build-manifest.json");
const MANIFEST_ARTIFACT_KEY = "wasm/compiler_termination_branch_policy.wasm";

export const TERMINATION_PROOF_SCHEMA = "galerina.core-compiler.termination-branch-proof.v1";
export const DEFAULT_MAX_LOOP_CAP = 1048576;
export const DEFAULT_MAX_DEADLINE_MS = 60000;
export const DEFAULT_MAX_RETRIES_CAP = 32;
export const DEFAULT_MAX_BACKOFF_MS = 60000;
export const DEFAULT_MAX_CLEANUP_STEPS = 4096;

const BUILTIN_CALL_NAMES = Object.freeze([
  "#record",
  "Ok",
  "Err",
  "Some",
  "None",
  "Allow",
  "Deny",
  "Ambig",
  "Slice.readU8",
  "Slice.writeU8",
  "Slice.len",
  "Slice.equals",
  "Array.len",
  "Array.get",
  "Int.abs",
  "Int.min",
  "Int.max",
]);

function isBuiltinCallName(name) {
  for (let i = 0; i < BUILTIN_CALL_NAMES.length; i += 1) {
    if (BUILTIN_CALL_NAMES[i] === name) return true;
  }
  if (typeof name === "string" && (name.startsWith("Slice.") || name.startsWith("Array.") || name.startsWith("Int.") || name.startsWith("BitOps32."))) return true;
  return false;
}

function resolveCallName(callNode) {
  const base = typeof callNode?.value === "string" ? callNode.value : "";
  if (callNode?.callStyle === "method" && Array.isArray(callNode.children) && callNode.children[0]?.kind === "identifier") {
    return callNode.children[0].value + "." + base;
  }
  return base;
}

function sha256Hex(buf) {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

function isSafeI32(v) {
  return typeof v === "number" && Number.isInteger(v) && v >= -2147483648 && v <= 2147483647;
}

function parseIntLiteralStrict(text) {
  if (typeof text !== "string" || text.length === 0) return undefined;
  let start = 0;
  let neg = false;
  if (text.charCodeAt(0) === 45) {
    neg = true;
    start = 1;
    if (text.length === 1) return undefined;
  }
  let acc = 0;
  for (let i = start; i < text.length; i += 1) {
    const ch = text.charCodeAt(i);
    if (ch < 48 || ch > 57) return undefined;
    acc = acc * 10 + (ch - 48);
    if (acc > 2147483647) return undefined;
  }
  return neg ? -acc : acc;
}

function extractBindingName(rawValue) {
  if (typeof rawValue !== "string" || rawValue.length === 0) return "";
  const colonIdx = rawValue.indexOf(":");
  const head = colonIdx >= 0 ? rawValue.slice(0, colonIdx) : rawValue;
  return head.trim();
}

// --- SHA-256 WASM Manifest Pinning ---

export function verifyTerminationWasmPin({
  wasmPath = DEFAULT_WASM_PATH,
  manifestPath = DEFAULT_MANIFEST_PATH,
  wasmBytes = undefined,
} = {}) {
  try {
    if (!fs.existsSync(manifestPath)) {
      return Object.freeze({ ok: false, verdict: -1, reason: "manifest_missing" });
    }
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const expected = manifest?.artifacts?.[MANIFEST_ARTIFACT_KEY];
    if (!expected || typeof expected.sha256 !== "string" || typeof expected.bytes !== "number") {
      return Object.freeze({ ok: false, verdict: -1, reason: "manifest_entry_missing" });
    }
    let bytes;
    if (wasmBytes instanceof Uint8Array || Buffer.isBuffer(wasmBytes)) {
      bytes = Buffer.from(wasmBytes);
    } else {
      if (!fs.existsSync(wasmPath)) {
        return Object.freeze({ ok: false, verdict: -1, reason: "wasm_missing" });
      }
      bytes = fs.readFileSync(wasmPath);
    }
    const actualSha = sha256Hex(bytes);
    if (bytes.length !== expected.bytes || actualSha !== expected.sha256) {
      return Object.freeze({
        ok: false,
        verdict: -1,
        reason: "wasm_sha256_mismatch",
        expectedSha256: expected.sha256,
        actualSha256: actualSha,
        expectedBytes: expected.bytes,
        actualBytes: bytes.length,
      });
    }
    const mod = new WebAssembly.Module(bytes);
    const importCount = WebAssembly.Module.imports(mod).length;
    if (importCount !== 0) {
      return Object.freeze({ ok: false, verdict: -1, reason: "wasm_nonzero_imports", importCount });
    }
    return Object.freeze({
      ok: true,
      verdict: 1,
      sha256: actualSha,
      bytes: bytes.length,
      importCount: 0,
    });
  } catch {
    return Object.freeze({ ok: false, verdict: -1, reason: "wasm_pin_verification_error" });
  }
}

// --- Direct WASM-backed K3 Policy Evaluators ---

export function k3AndTermination(a, c) {
  return terminationBranchPolicy.k3And(isSafeI32(a) ? a : 99, isSafeI32(c) ? c : 99);
}

export function k3OrTermination(a, c) {
  return terminationBranchPolicy.k3Or(isSafeI32(a) ? a : 99, isSafeI32(c) ? c : 99);
}

export function enforceTerminationFailClosedK3(verdict) {
  return terminationBranchPolicy.k3EnforceFailClosed(isSafeI32(verdict) ? verdict : -1);
}

export function classifyForbiddenKeywordK3(tokenText) {
  if (typeof tokenText !== "string") return 0;
  if (tokenText.length === 0 || tokenText.length > 64) return 1;
  return withStagedUtf16(terminationBranchPolicy, tokenText, (n) =>
    terminationBranchPolicy.classifyForbiddenKeywordUtf16(0, n)
  );
}

export function evaluateForbiddenConstructGateK3({
  hasElseIf = false,
  hasExceptionSyntax = false,
  hasNullOrNan = false,
  hasCachedAuth = false,
} = {}) {
  const f1 = typeof hasElseIf === "number" ? hasElseIf : b(hasElseIf === true);
  const f2 = typeof hasExceptionSyntax === "number" ? hasExceptionSyntax : b(hasExceptionSyntax === true);
  const f3 = typeof hasNullOrNan === "number" ? hasNullOrNan : b(hasNullOrNan === true);
  const f4 = typeof hasCachedAuth === "number" ? hasCachedAuth : b(hasCachedAuth === true);
  return terminationBranchPolicy.forbiddenConstructGateK3(f1, f2, f3, f4);
}

export function evaluateBranchIfExitK3({
  thenExitsK3 = 0,
  elseExitsK3 = 0,
  hasForbiddenConstruct = false,
} = {}) {
  const forb = typeof hasForbiddenConstruct === "number" ? hasForbiddenConstruct : b(hasForbiddenConstruct === true);
  return terminationBranchPolicy.branchIfExitK3(
    isSafeI32(thenExitsK3) ? thenExitsK3 : 99,
    isSafeI32(elseExitsK3) ? elseExitsK3 : 99,
    forb
  );
}

export function evaluateBranchMatchExitK3({
  armCount = 0,
  allArmsExitK3 = 0,
  hasTerminalWildcardReturnK3 = 0,
  hasForbiddenConstruct = false,
} = {}) {
  const forb = typeof hasForbiddenConstruct === "number" ? hasForbiddenConstruct : b(hasForbiddenConstruct === true);
  return terminationBranchPolicy.branchMatchExitK3(
    isSafeI32(armCount) ? armCount : -1,
    isSafeI32(allArmsExitK3) ? allArmsExitK3 : 99,
    isSafeI32(hasTerminalWildcardReturnK3) ? hasTerminalWildcardReturnK3 : 99,
    forb
  );
}

export function evaluateBranchCheckK3ArmsK3({
  hasDenyArm = false,
  hasAmbigArm = false,
  hasIfArm = false,
  allArmsExitK3 = 0,
} = {}) {
  const d = typeof hasDenyArm === "number" ? hasDenyArm : b(hasDenyArm === true);
  const a = typeof hasAmbigArm === "number" ? hasAmbigArm : b(hasAmbigArm === true);
  const i = typeof hasIfArm === "number" ? hasIfArm : b(hasIfArm === true);
  return terminationBranchPolicy.branchCheckK3ArmsK3(d, a, i, isSafeI32(allArmsExitK3) ? allArmsExitK3 : 99);
}

export function evaluateBoundedLoopK3({
  hasPositiveBoundK3 = 0,
  boundValue = 0,
  maxCap = DEFAULT_MAX_LOOP_CAP,
  variantDecreasesK3 = 0,
  hasExhaustionExitK3 = 0,
} = {}) {
  return terminationBranchPolicy.boundedLoopTerminationK3(
    isSafeI32(hasPositiveBoundK3) ? hasPositiveBoundK3 : 99,
    isSafeI32(boundValue) ? boundValue : -1,
    isSafeI32(maxCap) ? maxCap : -1,
    isSafeI32(variantDecreasesK3) ? variantDecreasesK3 : 99,
    isSafeI32(hasExhaustionExitK3) ? hasExhaustionExitK3 : 99
  );
}

export function evaluateRecursionTerminationK3({
  isAcyclicCallGraphK3 = 0,
  hasStrictlyDecreasingMeasureK3 = 0,
  hasBaseCaseExitK3 = 0,
  hasUnknownCallTarget = false,
} = {}) {
  const unk = typeof hasUnknownCallTarget === "number" ? hasUnknownCallTarget : b(hasUnknownCallTarget === true);
  return terminationBranchPolicy.recursionTerminationK3(
    isSafeI32(isAcyclicCallGraphK3) ? isAcyclicCallGraphK3 : 99,
    isSafeI32(hasStrictlyDecreasingMeasureK3) ? hasStrictlyDecreasingMeasureK3 : 99,
    isSafeI32(hasBaseCaseExitK3) ? hasBaseCaseExitK3 : 99,
    unk
  );
}

export function evaluateBoundedWaitK3({
  hasDeadlineK3 = 0,
  deadlineMs = 0,
  maxDeadlineMs = DEFAULT_MAX_DEADLINE_MS,
  hasTimeoutExitK3 = 0,
} = {}) {
  return terminationBranchPolicy.boundedWaitTerminationK3(
    isSafeI32(hasDeadlineK3) ? hasDeadlineK3 : 99,
    isSafeI32(deadlineMs) ? deadlineMs : -1,
    isSafeI32(maxDeadlineMs) ? maxDeadlineMs : -1,
    isSafeI32(hasTimeoutExitK3) ? hasTimeoutExitK3 : 99
  );
}

export function evaluateBoundedRetryK3({
  hasRetryBoundK3 = 0,
  maxRetries = 0,
  maxRetriesCap = DEFAULT_MAX_RETRIES_CAP,
  backoffCeilingMs = 0,
  maxBackoffMs = DEFAULT_MAX_BACKOFF_MS,
  hasExhaustionExitK3 = 0,
} = {}) {
  return terminationBranchPolicy.boundedRetryTerminationK3(
    isSafeI32(hasRetryBoundK3) ? hasRetryBoundK3 : 99,
    isSafeI32(maxRetries) ? maxRetries : -1,
    isSafeI32(maxRetriesCap) ? maxRetriesCap : -1,
    isSafeI32(backoffCeilingMs) ? backoffCeilingMs : -1,
    isSafeI32(maxBackoffMs) ? maxBackoffMs : -1,
    isSafeI32(hasExhaustionExitK3) ? hasExhaustionExitK3 : 99
  );
}

export function evaluateBoundedCleanupRecoveryK3({
  isNonReentrantK3 = 0,
  hasStepBoundK3 = 0,
  cleanupSteps = 0,
  maxCleanupSteps = DEFAULT_MAX_CLEANUP_STEPS,
  hasScrubReleaseExitK3 = 0,
} = {}) {
  return terminationBranchPolicy.boundedCleanupRecoveryK3(
    isSafeI32(isNonReentrantK3) ? isNonReentrantK3 : 99,
    isSafeI32(hasStepBoundK3) ? hasStepBoundK3 : 99,
    isSafeI32(cleanupSteps) ? cleanupSteps : -1,
    isSafeI32(maxCleanupSteps) ? maxCleanupSteps : -1,
    isSafeI32(hasScrubReleaseExitK3) ? hasScrubReleaseExitK3 : 99
  );
}

export function evaluateStrictLoweringCoverageK3({
  sourceParseOkK3 = 0,
  girLoweringOkK3 = 0,
  recordFieldOrderCanonicalK3 = 0,
  singleTerminalOutcomeK3 = 0,
  responsibleCallerBoundK3 = 0,
} = {}) {
  return terminationBranchPolicy.strictLoweringCoverageK3(
    isSafeI32(sourceParseOkK3) ? sourceParseOkK3 : 99,
    isSafeI32(girLoweringOkK3) ? girLoweringOkK3 : 99,
    isSafeI32(recordFieldOrderCanonicalK3) ? recordFieldOrderCanonicalK3 : 99,
    isSafeI32(singleTerminalOutcomeK3) ? singleTerminalOutcomeK3 : 99,
    isSafeI32(responsibleCallerBoundK3) ? responsibleCallerBoundK3 : 99
  );
}

export function composeTerminationProofK3({
  branchExitK3 = 0,
  loopK3 = 0,
  recursionK3 = 0,
  waitRetryK3 = 0,
  cleanupK3 = 0,
  loweringK3 = 0,
} = {}) {
  return terminationBranchPolicy.composeTerminationProofK3(
    isSafeI32(branchExitK3) ? branchExitK3 : 99,
    isSafeI32(loopK3) ? loopK3 : 99,
    isSafeI32(recursionK3) ? recursionK3 : 99,
    isSafeI32(waitRetryK3) ? waitRetryK3 : 99,
    isSafeI32(cleanupK3) ? cleanupK3 : 99,
    isSafeI32(loweringK3) ? loweringK3 : 99
  );
}

// --- Real .fungi Source / AST / GIR Termination & Branch-Exit Analyzer ---

function scanForbiddenTokensInSource(sourceText, hasCachedAuth) {
  const lexRes = lex(sourceText);
  const tokens = Array.isArray(lexRes?.tokens) ? lexRes.tokens : [];
  let hasElseIf = false;
  let hasExceptionSyntax = false;
  let hasNullOrNan = false;
  const findings = [];

  let prevNonWs = "";
  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i];
    const text = typeof tok?.value === "string" ? tok.value : "";
    const kind = tok?.kind ?? "";
    if (kind === "whitespace" || kind === "newline" || kind === "comment" || kind === "docComment") {
      continue;
    }
    if (text.length > 0 && kind !== "string" && kind !== "stringLiteral") {
      if (prevNonWs === "else" && text === "if") {
        hasElseIf = true;
        findings.push("forbidden_else_if");
      }
      const cls = classifyForbiddenKeywordK3(text);
      if (cls === -1) {
        if (text === "elseif" || text === "elif") {
          hasElseIf = true;
          findings.push("forbidden_" + text);
        } else if (text === "try" || text === "catch" || text === "throw") {
          hasExceptionSyntax = true;
          findings.push("forbidden_" + text);
        } else if (text === "NULL" || text === "null" || text === "NaN") {
          hasNullOrNan = true;
          findings.push("forbidden_" + text);
        }
      }
    }
    prevNonWs = text;
  }

  const verdict = evaluateForbiddenConstructGateK3({
    hasElseIf,
    hasExceptionSyntax,
    hasNullOrNan,
    hasCachedAuth: hasCachedAuth === true,
  });

  return Object.freeze({
    verdict,
    hasElseIf,
    hasExceptionSyntax,
    hasNullOrNan,
    hasCachedAuth: hasCachedAuth === true,
    findings: Object.freeze(findings),
  });
}

function collectCallsInNode(node, outCalls) {
  if (!node || typeof node !== "object") return;
  if (node.kind === "callExpr" && typeof node.value === "string") {
    outCalls.push(node);
  }
  const kids = node.children;
  if (Array.isArray(kids)) {
    for (let i = 0; i < kids.length; i += 1) {
      collectCallsInNode(kids[i], outCalls);
    }
  }
}

function collectAssignsInNode(node, outAssigns) {
  if (!node || typeof node !== "object") return;
  if (node.kind === "assignStmt") {
    outAssigns.push(node);
  }
  const kids = node.children;
  if (Array.isArray(kids)) {
    for (let i = 0; i < kids.length; i += 1) {
      collectAssignsInNode(kids[i], outAssigns);
    }
  }
}

function collectStaticUpperBounds(stmts, upperBounds) {
  if (!Array.isArray(stmts)) return;
  for (let i = 0; i < stmts.length; i += 1) {
    const st = stmts[i];
    if (!st || typeof st !== "object") continue;
    // Pattern: let maxX: Int = 128
    if ((st.kind === "letDecl" || st.kind === "mutDecl") && Array.isArray(st.children) && st.children.length >= 1) {
      const name = extractBindingName(st.value);
      const init = st.children[0];
      if (name && init?.kind === "numberLiteral") {
        const val = parseIntLiteralStrict(init.value);
        if (val !== undefined && val > 0) {
          upperBounds[name] = val;
        }
      }
    }
    // Pattern: if len > 128 { return ... } or if len >= 129 { return ... }
    if (st.kind === "ifStmt" && Array.isArray(st.children) && st.children.length >= 2) {
      const cond = st.children[0];
      const thenBlk = st.children[1];
      const thenKids = Array.isArray(thenBlk?.children) ? thenBlk.children : [];
      const thenReturns = thenKids.length > 0 && thenKids[thenKids.length - 1]?.kind === "returnStmt";
      if (thenReturns && cond?.kind === "binaryExpr" && Array.isArray(cond.children) && cond.children.length === 2) {
        const lhs = cond.children[0];
        const rhs = cond.children[1];
        if ((cond.value === ">" || cond.value === ">=") && lhs?.kind === "identifier" && rhs?.kind === "numberLiteral") {
          const v = parseIntLiteralStrict(rhs.value);
          if (v !== undefined && v > 0) {
            const cap = cond.value === ">=" ? v - 1 : v;
            if (cap > 0) {
              if (upperBounds[lhs.value] === undefined || cap < upperBounds[lhs.value]) {
                upperBounds[lhs.value] = cap;
              }
            }
          }
        }
        if ((cond.value === "<" || cond.value === "<=") && rhs?.kind === "identifier" && lhs?.kind === "numberLiteral") {
          const v = parseIntLiteralStrict(lhs.value);
          if (v !== undefined && v > 0) {
            const cap = cond.value === "<=" ? v - 1 : v;
            if (cap > 0) {
              if (upperBounds[rhs.value] === undefined || cap < upperBounds[rhs.value]) {
                upperBounds[rhs.value] = cap;
              }
            }
          }
        }
      }
    }
  }
}

function analyzeBlockBranchExits(blockNode, findings, inLoopContext) {
  const stmts = Array.isArray(blockNode?.children) ? blockNode.children : [];
  if (stmts.length === 0) {
    findings.push("empty_block_missing_exit");
    return -1;
  }

  let blockVerdict = 1;
  let guaranteedExit = false;

  for (let i = 0; i < stmts.length; i += 1) {
    const st = stmts[i];
    if (!st || typeof st !== "object") continue;

    if (st.kind === "returnStmt") {
      guaranteedExit = true;
      continue;
    }

    if (st.kind === "continueStmt" && inLoopContext) {
      guaranteedExit = true;
      continue;
    }

    if (st.kind === "ifStmt") {
      const kids = Array.isArray(st.children) ? st.children : [];
      const thenNode = kids[1];
      const elseNode = kids[2];
      const hasElse = elseNode !== undefined;

      if (hasElse) {
        const thenV = analyzeBlockBranchExits(thenNode, findings, inLoopContext);
        const elseV = elseNode.kind === "ifStmt"
          ? -1
          : analyzeBlockBranchExits(elseNode, findings, inLoopContext);
        if (elseNode.kind === "ifStmt") {
          findings.push("forbidden_else_if_ast");
        }
        const ifV = evaluateBranchIfExitK3({
          thenExitsK3: thenV,
          elseExitsK3: elseV,
          hasForbiddenConstruct: elseNode.kind === "ifStmt",
        });
        blockVerdict = k3AndTermination(blockVerdict, ifV);
        if (ifV === 1) {
          guaranteedExit = true;
        }
      } else {
        // Guard-and-return pattern (Golden 001): if cond { return ... } <subsequent exit>
        const thenV = analyzeBlockBranchExits(thenNode, findings, inLoopContext);
        const hasRemaining = i + 1 < stmts.length;
        if (!hasRemaining) {
          // Terminal if without else leaves false branch without explicit exit
          findings.push("if_missing_else_exit");
          const ifV = evaluateBranchIfExitK3({
            thenExitsK3: thenV,
            elseExitsK3: -1,
            hasForbiddenConstruct: false,
          });
          blockVerdict = k3AndTermination(blockVerdict, ifV);
        } else {
          // False path continues to remaining statements in this block; then path must exit explicitly
          if (thenV !== 1) {
            findings.push("if_then_missing_explicit_exit");
          }
          const ifV = evaluateBranchIfExitK3({
            thenExitsK3: thenV,
            elseExitsK3: 1,
            hasForbiddenConstruct: false,
          });
          blockVerdict = k3AndTermination(blockVerdict, ifV);
        }
      }
      continue;
    }

    if (st.kind === "matchExpr") {
      const kids = Array.isArray(st.children) ? st.children : [];
      const arms = [];
      for (let k = 0; k < kids.length; k += 1) {
        if (kids[k]?.kind === "matchArm") arms.push(kids[k]);
      }
      let allArmsExitK3 = arms.length > 0 ? 1 : -1;
      for (let k = 0; k < arms.length; k += 1) {
        const arm = arms[k];
        const armKids = Array.isArray(arm.children) ? arm.children : [];
        let armExits = -1;
        for (let m = 0; m < armKids.length; m += 1) {
          if (armKids[m]?.kind === "returnStmt") {
            armExits = 1;
          } else if (armKids[m]?.kind === "block") {
            armExits = analyzeBlockBranchExits(armKids[m], findings, inLoopContext);
          }
        }
        if (armExits !== 1) {
          findings.push("match_arm_missing_return");
        }
        allArmsExitK3 = k3AndTermination(allArmsExitK3, armExits);
      }
      const lastArm = arms.length > 0 ? arms[arms.length - 1] : undefined;
      const lastArmIsWildcard = lastArm?.value === "_";
      let lastArmReturns = false;
      if (lastArmIsWildcard && Array.isArray(lastArm.children)) {
        for (let m = 0; m < lastArm.children.length; m += 1) {
          const ch = lastArm.children[m];
          if (ch?.kind === "returnStmt") lastArmReturns = true;
          if (ch?.kind === "block") {
            const subV = analyzeBlockBranchExits(ch, findings, inLoopContext);
            if (subV === 1) lastArmReturns = true;
          }
        }
      }
      const hasTerminalWildcardReturnK3 = lastArmIsWildcard && lastArmReturns ? 1 : -1;
      if (hasTerminalWildcardReturnK3 !== 1) {
        findings.push("match_missing_terminal_wildcard_return");
      }
      const matchV = evaluateBranchMatchExitK3({
        armCount: arms.length,
        allArmsExitK3,
        hasTerminalWildcardReturnK3,
        hasForbiddenConstruct: false,
      });
      blockVerdict = k3AndTermination(blockVerdict, matchV);
      if (matchV === 1) {
        guaranteedExit = true;
      }
      continue;
    }

    if (st.kind === "checkExpr") {
      const kids = Array.isArray(st.children) ? st.children : [];
      let hasDeny = false;
      let hasAmbig = false;
      let hasIf = false;
      let allArmsExitK3 = 1;
      for (let k = 0; k < kids.length; k += 1) {
        const arm = kids[k];
        if (arm?.kind !== "checkArm") continue;
        if (arm.value === "deny") hasDeny = true;
        if (arm.value === "ambig") hasAmbig = true;
        if (arm.value === "if") hasIf = true;
        const armKids = Array.isArray(arm.children) ? arm.children : [];
        const bodyBlk = armKids.find((c) => c?.kind === "block");
        const armV = bodyBlk ? analyzeBlockBranchExits(bodyBlk, findings, inLoopContext) : -1;
        allArmsExitK3 = k3AndTermination(allArmsExitK3, armV);
      }
      if (!hasDeny || !hasAmbig || !hasIf) {
        findings.push("check_missing_k3_arm");
      }
      const checkV = evaluateBranchCheckK3ArmsK3({
        hasDenyArm: hasDeny,
        hasAmbigArm: hasAmbig,
        hasIfArm: hasIf,
        allArmsExitK3,
      });
      blockVerdict = k3AndTermination(blockVerdict, checkV);
      if (checkV === 1) {
        guaranteedExit = true;
      }
      continue;
    }
  }

  if (!guaranteedExit) {
    findings.push("block_missing_terminal_exit");
    blockVerdict = k3AndTermination(blockVerdict, -1);
  }
  return blockVerdict;
}

function analyzeLoopsInBlock(blockNode, upperBounds, options, loopReceipts, stepHelperDir) {
  const stmts = Array.isArray(blockNode?.children) ? blockNode.children : [];
  let verdict = 1;
  const maxCap = isSafeI32(options.maxLoopCap) ? options.maxLoopCap : DEFAULT_MAX_LOOP_CAP;

  for (let i = 0; i < stmts.length; i += 1) {
    const st = stmts[i];
    if (!st || typeof st !== "object") continue;

    if (st.kind === "whileStmt") {
      const cond = Array.isArray(st.children) ? st.children[0] : undefined;
      const body = Array.isArray(st.children) ? st.children[1] : undefined;
      const remainingExit = i + 1 < stmts.length && stmts.slice(i + 1).some((s) => s?.kind === "returnStmt");
      const hasExhaustionExitK3 = remainingExit ? 1 : -1;

      let hasPositiveBoundK3 = 0;
      let boundValue = 0;
      let variantDecreasesK3 = 0;
      let loopVar = "";
      let direction = "";

      if (cond?.kind === "boolLiteral" && cond.value === "true") {
        hasPositiveBoundK3 = -1;
        variantDecreasesK3 = -1;
      } else if (cond?.kind === "binaryExpr" && Array.isArray(cond.children) && cond.children.length === 2) {
        const op = cond.value;
        const lhs = cond.children[0];
        const rhs = cond.children[1];

        if ((op === "<" || op === "<=") && lhs?.kind === "identifier") {
          loopVar = lhs.value;
          direction = "up";
          if (rhs?.kind === "numberLiteral") {
            const lit = parseIntLiteralStrict(rhs.value);
            if (lit !== undefined && lit > 0) {
              hasPositiveBoundK3 = 1;
              boundValue = lit;
            } else {
              hasPositiveBoundK3 = -1;
            }
          } else if (rhs?.kind === "identifier") {
            if (upperBounds[rhs.value] !== undefined) {
              hasPositiveBoundK3 = 1;
              boundValue = upperBounds[rhs.value];
            } else if (isSafeI32(options.loopBoundCeiling) && options.loopBoundCeiling > 0) {
              hasPositiveBoundK3 = 1;
              boundValue = options.loopBoundCeiling;
            } else {
              hasPositiveBoundK3 = 0;
            }
          } else {
            hasPositiveBoundK3 = 0;
          }
        } else if ((op === ">" || op === ">=") && lhs?.kind === "identifier") {
          loopVar = lhs.value;
          direction = "down";
          if (upperBounds[lhs.value] !== undefined) {
            hasPositiveBoundK3 = 1;
            boundValue = upperBounds[lhs.value];
          } else if (isSafeI32(options.loopBoundCeiling) && options.loopBoundCeiling > 0) {
            hasPositiveBoundK3 = 1;
            boundValue = options.loopBoundCeiling;
          } else {
            hasPositiveBoundK3 = 0;
          }
        } else if (op === "==" && lhs?.kind === "numberLiteral" && rhs?.kind === "numberLiteral" && lhs.value === rhs.value) {
          hasPositiveBoundK3 = -1;
          variantDecreasesK3 = -1;
        }
      }

      if (loopVar && variantDecreasesK3 === 0) {
        const assigns = [];
        collectAssignsInNode(body, assigns);
        let foundProgress = false;
        let foundRegressOrZero = false;
        let foundOpaqueAssign = false;
        for (let a = 0; a < assigns.length; a += 1) {
          if (assigns[a]?.value !== loopVar) continue;
          const expr = Array.isArray(assigns[a].children) ? assigns[a].children[0] : undefined;
          if (expr?.kind === "binaryExpr" && Array.isArray(expr.children) && expr.children.length === 2) {
            const eLhs = expr.children[0];
            const eRhs = expr.children[1];
            const step = eRhs?.kind === "numberLiteral" ? parseIntLiteralStrict(eRhs.value) : undefined;
            if (eLhs?.kind === "identifier" && eLhs.value === loopVar && step !== undefined) {
              if (direction === "up") {
                if (expr.value === "+" && step > 0) foundProgress = true;
                else foundRegressOrZero = true;
              } else if (direction === "down") {
                if ((expr.value === "-" && step > 0) || (expr.value === "/" && step >= 2)) foundProgress = true;
                else foundRegressOrZero = true;
              }
            } else {
              foundOpaqueAssign = true;
            }
          } else if (expr?.kind === "callExpr" && Array.isArray(expr.children) && expr.children.length >= 1) {
            const callee = resolveCallName(expr);
            const dir = stepHelperDir?.[callee];
            if (dir === direction) {
              foundProgress = true;
            } else if (dir && dir !== direction) {
              foundRegressOrZero = true;
            } else {
              foundOpaqueAssign = true;
            }
          } else {
            foundOpaqueAssign = true;
          }
        }
        if (foundRegressOrZero || (!foundProgress && !foundOpaqueAssign)) {
          variantDecreasesK3 = -1;
        } else if (foundProgress) {
          variantDecreasesK3 = 1;
        } else {
          variantDecreasesK3 = 0;
        }
      }

      const loopV = evaluateBoundedLoopK3({
        hasPositiveBoundK3,
        boundValue,
        maxCap,
        variantDecreasesK3,
        hasExhaustionExitK3,
      });
      loopReceipts.push(Object.freeze({
        loopVar: loopVar || "<unknown>",
        direction: direction || "<unknown>",
        hasPositiveBoundK3,
        boundValue,
        maxCap,
        variantDecreasesK3,
        hasExhaustionExitK3,
        verdict: loopV,
      }));
      verdict = k3AndTermination(verdict, loopV);
    }

    // Recurse into nested blocks inside if/check/match
    if (st.kind === "ifStmt" && Array.isArray(st.children)) {
      for (let k = 1; k < st.children.length; k += 1) {
        if (st.children[k]?.kind === "block") {
          verdict = k3AndTermination(verdict, analyzeLoopsInBlock(st.children[k], upperBounds, options, loopReceipts, stepHelperDir));
        }
      }
    }
  }

  return verdict;
}

function detectCallCycle(startFlow, callGraph) {
  // Iterative DFS from startFlow to see if startFlow is reachable from itself (>= 1 edge)
  const visited = Object.create(null);
  const stack = [];
  const firstNeighbors = callGraph[startFlow] ?? [];
  for (let i = 0; i < firstNeighbors.length; i += 1) {
    stack.push(firstNeighbors[i]);
  }
  while (stack.length > 0) {
    const cur = stack.pop();
    if (cur === startFlow) return true;
    if (visited[cur]) continue;
    visited[cur] = true;
    const nexts = callGraph[cur] ?? [];
    for (let i = 0; i < nexts.length; i += 1) {
      if (!visited[nexts[i]] || nexts[i] === startFlow) {
        stack.push(nexts[i]);
      }
    }
  }
  return false;
}

function checkRecursiveFlowMeasure(flowNode, flowName, cycleMembers) {
  const block = Array.isArray(flowNode?.children) ? flowNode.children.find((c) => c?.kind === "block") : undefined;
  const stmts = Array.isArray(block?.children) ? block.children : [];
  const paramNames = [];
  if (Array.isArray(flowNode?.children)) {
    for (let i = 0; i < flowNode.children.length; i += 1) {
      if (flowNode.children[i]?.kind === "paramDecl") {
        paramNames.push(extractBindingName(flowNode.children[i].value));
      }
    }
  }

  // Check explicit base-case exit before recursive call
  let hasBaseCaseExit = false;
  for (let i = 0; i < stmts.length; i += 1) {
    const st = stmts[i];
    if (st?.kind === "ifStmt" && Array.isArray(st.children) && st.children.length >= 2) {
      const thenCalls = [];
      collectCallsInNode(st.children[1], thenCalls);
      const callsCycle = thenCalls.some((c) => cycleMembers[c.value] === true);
      const thenKids = Array.isArray(st.children[1]?.children) ? st.children[1].children : [];
      if (!callsCycle && thenKids.some((k) => k?.kind === "returnStmt")) {
        hasBaseCaseExit = true;
      }
    }
  }

  // Check strictly decreasing argument in recursive calls (e.g., param - 1 or param / 2)
  const calls = [];
  collectCallsInNode(block, calls);
  let allRecCallsDecrease = true;
  let sawRecCall = false;
  for (let i = 0; i < calls.length; i += 1) {
    const c = calls[i];
    if (c.value !== flowName && cycleMembers[c.value] !== true) continue;
    sawRecCall = true;
    const args = Array.isArray(c.children) ? c.children : [];
    let callDecreases = false;
    for (let a = 0; a < args.length; a += 1) {
      const arg = args[a];
      if (arg?.kind === "binaryExpr" && Array.isArray(arg.children) && arg.children.length === 2) {
        const lhs = arg.children[0];
        const rhs = arg.children[1];
        const step = rhs?.kind === "numberLiteral" ? parseIntLiteralStrict(rhs.value) : undefined;
        if (lhs?.kind === "identifier" && paramNames.includes(lhs.value) && step !== undefined) {
          if ((arg.value === "-" && step > 0) || (arg.value === "/" && step >= 2)) {
            callDecreases = true;
          }
        }
      }
    }
    if (!callDecreases) {
      allRecCallsDecrease = false;
    }
  }

  return Object.freeze({
    hasBaseCaseExitK3: hasBaseCaseExit ? 1 : -1,
    hasStrictlyDecreasingMeasureK3: sawRecCall && allRecCallsDecrease ? 1 : -1,
  });
}

function analyzeCanonicalRecordLowering(ast) {
  const children = Array.isArray(ast?.children) ? ast.children : [];
  const recordFields = Object.create(null);
  const recordNames = [];

  for (let i = 0; i < children.length; i += 1) {
    const node = children[i];
    if (node?.kind !== "recordDecl" || typeof node.value !== "string") continue;
    const fields = [];
    const kids = Array.isArray(node.children) ? node.children : [];
    for (let k = 0; k < kids.length; k += 1) {
      if (kids[k]?.kind === "paramDecl") {
        fields.push(extractBindingName(kids[k].value));
      }
    }
    recordFields[node.value] = Object.freeze(fields);
    recordNames.push(node.value);
  }

  if (recordNames.length === 0) {
    return Object.freeze({
      hasRecords: false,
      recordCount: 0,
      constructionsChecked: 0,
      canonicalFieldOrderK3: 1,
      records: Object.freeze([]),
    });
  }

  const allCalls = [];
  collectCallsInNode(ast, allCalls);
  let constructionsChecked = 0;
  let canonicalFieldOrderK3 = 1;
  const recordDetails = [];

  for (let i = 0; i < allCalls.length; i += 1) {
    const call = allCalls[i];
    if (call.value !== "#record") continue;
    const typeName = call.typeName;
    const declared = recordFields[typeName];
    constellationsCheck: {
      if (!declared) {
        canonicalFieldOrderK3 = -1;
        recordDetails.push(Object.freeze({ typeName: typeName || "<unknown>", ok: false, reason: "undeclared_record" }));
        break constellationsCheck;
      }
      const provided = Array.isArray(call.children) ? call.children.map((c) => c?.value ?? "") : [];
      const seen = Object.create(null);
      let ok = provided.length === declared.length;
      for (let p = 0; p < provided.length; p += 1) {
        const fname = provided[p];
        if (!declared.includes(fname) || seen[fname]) {
          ok = false;
        }
        seen[fname] = true;
      }
      for (let d = 0; d < declared.length; d += 1) {
        if (!seen[declared[d]]) ok = false;
      }
      constructionsChecked += 1;
      if (!ok) canonicalFieldOrderK3 = -1;
      recordDetails.push(Object.freeze({
        typeName,
        declaredOrder: declared,
        providedOrder: Object.freeze(provided),
        canonicalLoweredOrder: declared,
        ok,
      }));
    }
  }

  return Object.freeze({
    hasRecords: true,
    recordCount: recordNames.length,
    constructionsChecked,
    canonicalFieldOrderK3,
    records: Object.freeze(recordDetails),
  });
}

export function proveSourceTerminationAndBranchExits(sourceText, options = {}) {
  const fileName = typeof options.fileName === "string" ? options.fileName : "<memory.fungi>";
  const responsibleCaller = typeof options.responsibleCaller === "string" && options.responsibleCaller.length > 0
    ? options.responsibleCaller
    : "core-compiler";

  // 1. Verify SHA-256 WASM manifest pin first (fail-closed)
  const wasmPin = verifyTerminationWasmPin({
    wasmPath: options.wasmPath,
    manifestPath: options.manifestPath,
    wasmBytes: options.wasmBytes,
  });
  if (!wasmPin.ok) {
    return Object.freeze({
      schema: TERMINATION_PROOF_SCHEMA,
      fileName,
      responsibleCaller,
      verdict: -1,
      admit: false,
      enforcementVerdict: -1,
      wasmPin,
      reason: wasmPin.reason,
    });
  }

  if (typeof sourceText !== "string" || sourceText.length === 0) {
    return Object.freeze({
      schema: TERMINATION_PROOF_SCHEMA,
      fileName,
      responsibleCaller,
      verdict: -1,
      admit: false,
      enforcementVerdict: -1,
      wasmPin,
      reason: "empty_or_non_string_source",
    });
  }

  // 2. Scan forbidden constructs via WASM linear memory (zero-scrubbed in finally)
  const forbidden = scanForbiddenTokensInSource(sourceText, options.hasCachedAuth === true);

  // 3. Parse source via zero-import WASM-backed parser
  const parsed = parseProgram(sourceText, fileName, { requireVersionHeader: true });
  const parseErrors = (parsed.diagnostics ?? []).filter((d) => d.severity === "error");
  const sourceParseOkK3 = parseErrors.length === 0 ? 1 : -1;

  // 4. Emit GIR for strict lowering coverage
  let girLoweringOkK3 = -1;
  let girFlowCount = 0;
  if (sourceParseOkK3 === 1) {
    try {
      const emitted = emitGIR(parsed.ast, parsed.flows, []);
      const girErrors = (emitted.diagnostics ?? []).filter((d) => d.severity === "error");
      girFlowCount = Array.isArray(emitted.gir?.flows) ? emitted.gir.flows.length : 0;
      girLoweringOkK3 = girErrors.length === 0 ? 1 : -1;
    } catch {
      girLoweringOkK3 = -1;
    }
  }

  // 5. Canonical record lowering check (Golden 011)
  const recordLowering = analyzeCanonicalRecordLowering(parsed.ast);

  // 6. Collect all flows and build call graph (no JS Map/Set)
  const astChildren = Array.isArray(parsed.ast?.children) ? parsed.ast.children : [];
  const flowNodes = [];
  const declaredFlows = Object.create(null);
  const callGraph = Object.create(null);

  for (let i = 0; i < astChildren.length; i += 1) {
    const n = astChildren[i];
    if ((n?.kind === "pureFlowDecl" || n?.kind === "flowDecl") && typeof n.value === "string") {
      flowNodes.push(n);
      declaredFlows[n.value] = true;
      callGraph[n.value] = [];
    }
  }

  const unknownTargets = [];
  for (let i = 0; i < flowNodes.length; i += 1) {
    const fn = flowNodes[i];
    const calls = [];
    collectCallsInNode(fn, calls);
    const edges = callGraph[fn.value];
    for (let c = 0; c < calls.length; c += 1) {
      const target = resolveCallName(calls[c]);
      if (isBuiltinCallName(target)) continue;
      if (declaredFlows[target]) {
        if (!edges.includes(target)) edges.push(target);
      } else {
        if (!unknownTargets.includes(target)) unknownTargets.push(target);
      }
    }
  }

  // 6b. Identify simple same-file monotone step helpers (e.g. return a + 1 / return a - 1)
  const stepHelperDir = Object.create(null);
  for (let i = 0; i < flowNodes.length; i += 1) {
    const fn = flowNodes[i];
    const blk = Array.isArray(fn.children) ? fn.children.find((c) => c?.kind === "block") : undefined;
    const p0 = Array.isArray(fn.children) ? fn.children.find((c) => c?.kind === "paramDecl") : undefined;
    const p0Name = p0 ? extractBindingName(p0.value) : "";
    const sts = Array.isArray(blk?.children) ? blk.children : [];
    const last = sts.length > 0 ? sts[sts.length - 1] : undefined;
    if (p0Name && last?.kind === "returnStmt" && Array.isArray(last.children) && last.children[0]?.kind === "binaryExpr") {
      const ex = last.children[0];
      const lhs = ex.children?.[0];
      const rhs = ex.children?.[1];
      const step = rhs?.kind === "numberLiteral" ? parseIntLiteralStrict(rhs.value) : undefined;
      if (lhs?.kind === "identifier" && lhs.value === p0Name && step !== undefined && step > 0) {
        if (ex.value === "+") stepHelperDir[fn.value] = "up";
        if (ex.value === "-") stepHelperDir[fn.value] = "down";
      }
    }
  }

  // 7. Per-flow branch-exit, loop, and recursion proofs
  let overallBranchExitK3 = forbidden.verdict;
  let overallLoopK3 = 1;
  let overallRecursionK3 = 1;
  let overallSingleTerminalOutcomeK3 = flowNodes.length > 0 ? 1 : -1;
  const flowReceipts = [];

  for (let i = 0; i < flowNodes.length; i += 1) {
    const fn = flowNodes[i];
    const fname = fn.value;
    const block = Array.isArray(fn.children) ? fn.children.find((c) => c?.kind === "block") : undefined;
    const flowFindings = [];

    // 7a. Branch-exit proof
    const branchV = block ? analyzeBlockBranchExits(block, flowFindings, false) : -1;
    const flowBranchK3 = k3AndTermination(forbidden.verdict, branchV);
    overallBranchExitK3 = k3AndTermination(overallBranchExitK3, flowBranchK3);
    if (branchV !== 1) {
      overallSingleTerminalOutcomeK3 = k3AndTermination(overallSingleTerminalOutcomeK3, branchV);
    }

    // 7b. Loop termination proof
    const upperBounds = Object.create(null);
    if (block) collectStaticUpperBounds(block.children, upperBounds);
    const loopReceipts = [];
    const flowLoopK3 = block ? analyzeLoopsInBlock(block, upperBounds, options, loopReceipts, stepHelperDir) : 1;
    overallLoopK3 = k3AndTermination(overallLoopK3, flowLoopK3);

    // 7c. Recursion termination proof
    const inCycle = detectCallCycle(fname, callGraph);
    let flowRecK3;
    if (!inCycle) {
      flowRecK3 = evaluateRecursionTerminationK3({
        isAcyclicCallGraphK3: 1,
        hasStrictlyDecreasingMeasureK3: 0,
        hasBaseCaseExitK3: 0,
        hasUnknownCallTarget: unknownTargets.length > 0,
      });
    } else {
      const cycleMembers = Object.create(null);
      for (let j = 0; j < flowNodes.length; j += 1) {
        if (detectCallCycle(flowNodes[j].value, callGraph)) {
          cycleMembers[flowNodes[j].value] = true;
        }
      }
      const measure = checkRecursiveFlowMeasure(fn, fname, cycleMembers);
      flowRecK3 = evaluateRecursionTerminationK3({
        isAcyclicCallGraphK3: -1,
        hasStrictlyDecreasingMeasureK3: measure.hasStrictlyDecreasingMeasureK3,
        hasBaseCaseExitK3: measure.hasBaseCaseExitK3,
        hasUnknownCallTarget: unknownTargets.length > 0,
      });
    }
    overallRecursionK3 = k3AndTermination(overallRecursionK3, flowRecK3);

    const flowVerdict = composeTerminationProofK3({
      branchExitK3: flowBranchK3,
      loopK3: flowLoopK3,
      recursionK3: flowRecK3,
      waitRetryK3: 1,
      cleanupK3: 1,
      loweringK3: 1,
    });

    flowReceipts.push(Object.freeze({
      name: fname,
      responsibleCaller,
      branchExitK3: flowBranchK3,
      loopK3: flowLoopK3,
      recursionK3: flowRecK3,
      inCycle,
      loops: Object.freeze(loopReceipts),
      findings: Object.freeze(flowFindings),
      verdict: flowVerdict,
    }));
  }

  // 8. Waits & Retries domain
  let waitRetryK3 = 1;
  const waitSpecs = Array.isArray(options.waits) ? options.waits : [];
  for (let i = 0; i < waitSpecs.length; i += 1) {
    waitRetryK3 = k3AndTermination(waitRetryK3, evaluateBoundedWaitK3(waitSpecs[i]));
  }
  const retrySpecs = Array.isArray(options.retries) ? options.retries : [];
  for (let i = 0; i < retrySpecs.length; i += 1) {
    waitRetryK3 = k3AndTermination(waitRetryK3, evaluateBoundedRetryK3(retrySpecs[i]));
  }

  // 9. Cleanup & Recovery domain
  let cleanupK3 = 1;
  const cleanupSpecs = Array.isArray(options.cleanups) ? options.cleanups : [];
  for (let i = 0; i < cleanupSpecs.length; i += 1) {
    cleanupK3 = k3AndTermination(cleanupK3, evaluateBoundedCleanupRecoveryK3(cleanupSpecs[i]));
  }

  // 10. Strict Lowering Coverage domain
  const responsibleCallerBoundK3 = responsibleCaller.length > 0 ? 1 : -1;
  const loweringK3 = evaluateStrictLoweringCoverageK3({
    sourceParseOkK3,
    girLoweringOkK3,
    recordFieldOrderCanonicalK3: recordLowering.canonicalFieldOrderK3,
    singleTerminalOutcomeK3: overallSingleTerminalOutcomeK3,
    responsibleCallerBoundK3,
  });

  // 11. Final Strong Kleene K3 composition in WASM
  const verdict = composeTerminationProofK3({
    branchExitK3: overallBranchExitK3,
    loopK3: overallLoopK3,
    recursionK3: overallRecursionK3,
    waitRetryK3,
    cleanupK3,
    loweringK3,
  });
  const enforcementVerdict = enforceTerminationFailClosedK3(verdict);

  return Object.freeze({
    schema: TERMINATION_PROOF_SCHEMA,
    fileName,
    responsibleCaller,
    verdict,
    admit: verdict === 1,
    enforcementVerdict,
    wasmPin,
    domains: Object.freeze({
      branchExitK3: overallBranchExitK3,
      loopK3: overallLoopK3,
      recursionK3: overallRecursionK3,
      waitRetryK3,
      cleanupK3,
      loweringK3,
    }),
    forbidden,
    recordLowering,
    girFlowCount,
    unknownTargets: Object.freeze(unknownTargets),
    flows: Object.freeze(flowReceipts),
  });
}

export function proveFileTerminationAndBranchExits(filePath, options = {}) {
  const sourceText = fs.readFileSync(filePath, "utf8").replaceAll("\r\n", "\n");
  return proveSourceTerminationAndBranchExits(sourceText, {
    ...options,
    fileName: options.fileName ?? path.basename(filePath),
  });
}

// --- Slice 10: Full logic-path termination proofs and runtime enforcement ---

export const LOGIC_PATH_KINDS = Object.freeze([
  "straight-line", "short-circuit", "call", "loop", "recursion",
  "wait", "retry", "state-change", "cleanup", "recovery",
]);

export const LOGIC_PATH_WASM_PIN = Object.freeze({
  path: "wasm/compiler_termination_branch_policy.wasm",
  bytes: 5185,
  sha256: "cb3d28cfc3763d62fd836cda8bc1eaa3101136a6e85d853110862b692c978c61",
});

const LP_PINS = Object.freeze([
  Object.freeze({ path: "src/compiler_termination_branch_policy.fungi", bytes: 26430, sha256: "a937a6c9d7ab840ee724a1468c4706338830d46a78468590334debb8c2d89336" }),
  Object.freeze({ path: "wasm/compiler_termination_branch_policy.wat", bytes: 53613, sha256: "af408045998c24c115f77095f979a181c780648f3fcd2cfd7bee49e08e0e682b" }),
  LOGIC_PATH_WASM_PIN,
]);

const LP_SUCCESS = Object.freeze([
  "completed", "completed", "completed", "completed", "completed",
  "completed", "completed", "completed", "released", "recovered",
]);

const LP_FIELDS = Object.freeze([
  ["operations", "resultsConsumed"],
  ["operator", "operands", "skippedOperands"],
  ["callee", "callDepth", "calleeBound"],
  ["initialMeasure", "noProgressExit"],
  ["mode", "functions", "entry", "initialMeasure", "maxDepth", "measure"],
  ["lostReplyExit", "lateCompletion"],
  ["backoffMs", "indeterminateExit"],
  ["states", "initial", "transitions", "terminalStates"],
  ["resources", "failureExit"],
  ["attempts", "shutdownPreemption"],
]);

// Every public call reloads and verifies the artifacts. No authorization is cached.
function lpLoadPolicy() {
  try {
    const manifest = JSON.parse(fs.readFileSync(DEFAULT_MANIFEST_PATH, "utf8"));
    let wasm;
    for (const pin of LP_PINS) {
      const bytes = fs.readFileSync(path.resolve(HERE, "..", pin.path));
      if (bytes.length !== pin.bytes) return undefined; // lp-size
      if (sha256Hex(bytes) !== pin.sha256) return undefined; // lp-hash
      const entry = manifest?.artifacts?.[pin.path];
      if (!entry || entry.bytes !== pin.bytes || entry.sha256 !== pin.sha256) return undefined; // lp-manifest
      if (pin.path === LOGIC_PATH_WASM_PIN.path) wasm = bytes;
    }
    const mod = new WebAssembly.Module(wasm);
    if (WebAssembly.Module.imports(mod).length !== 0) return undefined;
    return new WebAssembly.Instance(mod).exports;
  } catch {
    return undefined;
  }
}

// Fresh, pinned policy instance for Slice 11 branch-exit verification.
export function loadBranchExitPolicy() {
  return lpLoadPolicy();
}

function lpCall(ex, name, args) {
  const fn = ex[name];
  if (typeof fn !== "function") throw new Error("logic-path policy export missing");
  const out = fn(...args);
  if (out !== -1 && out !== 0 && out !== 1) throw new Error("logic-path policy returned invalid K3");
  return out;
}

function lpInt(v) {
  return typeof v === "number" && Number.isInteger(v) && !Object.is(v, -0) && v >= -2147483648 && v <= 2147483647;
}

function lpName(v) {
  return typeof v === "string" && v.length > 0 && v.length <= 128 && v.trim() === v;
}

// Deep-copy inert data exactly once. Accessors, proxies and non-plain objects are refused.
function lpSnapshot(root) {
  let count = 0;
  const active = [];
  const visit = (v, depth) => {
    count += 1;
    if (count > 20000 || depth > 12) throw new Error("input limit");
    if (typeof v === "string" || typeof v === "boolean") return v;
    if (typeof v === "number") {
      if (!lpInt(v)) throw new Error("invalid number");
      return v;
    }
    if (v === null || typeof v !== "object" || lpIsProxy(v)) throw new Error("invalid input");
    if (active.includes(v)) throw new Error("cyclic input");
    active.push(v);
    let out;
    if (Array.isArray(v)) {
      if (Object.getPrototypeOf(v) !== Array.prototype) throw new Error("invalid array");
      const len = Object.getOwnPropertyDescriptor(v, "length").value;
      if (len > 4096) throw new Error("array limit");
      const keys = Reflect.ownKeys(v);
      if (keys.length !== len + 1) throw new Error("sparse or extended array");
      out = [];
      for (let i = 0; i < len; i += 1) {
        const d = Object.getOwnPropertyDescriptor(v, String(i));
        if (!d || !("value" in d) || !d.enumerable) throw new Error("invalid array element");
        out.push(visit(d.value, depth + 1));
      }
    } else {
      const proto = Object.getPrototypeOf(v);
      if (proto !== Object.prototype && proto !== null) throw new Error("invalid object");
      out = Object.create(null);
      for (const k of Reflect.ownKeys(v)) {
        if (typeof k !== "string" || k === "__proto__" || k === "constructor" || k === "prototype") throw new Error("invalid key");
        const d = Object.getOwnPropertyDescriptor(v, k);
        if (!d || !("value" in d) || !d.enumerable) throw new Error("invalid property");
        out[k] = visit(d.value, depth + 1);
      }
    }
    active.pop();
    return out;
  };
  try {
    if (root === undefined) return { state: 0, value: undefined };
    return { state: 1, value: visit(root, 0) };
  } catch {
    return { state: -1, value: undefined };
  }
}

function lpRecord(v) {
  return v !== undefined && v !== null && typeof v === "object" && !Array.isArray(v);
}

function lpNames(v) {
  if (!Array.isArray(v)) return false;
  for (let i = 0; i < v.length; i += 1) {
    if (!lpName(v[i])) return false;
    if (v.indexOf(v[i]) !== i) return false;
  }
  return true;
}

function lpStateGraph(p) {
  const { states, initial, transitions, terminalStates } = p;
  if (!lpNames(states) || states.length === 0 || !lpNames(terminalStates) || terminalStates.length === 0) {
    return { longest: 0, acyclic: -1, terminal: -1 };
  }
  if (!states.includes(initial)) return { longest: 0, acyclic: -1, terminal: -1 };
  for (const t of terminalStates) {
    if (!states.includes(t)) return { longest: 0, acyclic: -1, terminal: -1 };
  }
  if (!Array.isArray(transitions)) return { longest: 0, acyclic: -1, terminal: -1 };
  const edges = [];
  for (let i = 0; i < states.length; i += 1) edges.push([]);
  for (const e of transitions) {
    if (!lpRecord(e) || Object.keys(e).length !== 2 || !Object.hasOwn(e, "from") || !Object.hasOwn(e, "to")) {
      return { longest: 0, acyclic: -1, terminal: -1 };
    }
    const a = states.indexOf(e.from);
    const b = states.indexOf(e.to);
    if (a < 0 || b < 0) return { longest: 0, acyclic: -1, terminal: -1 };
    edges[a].push(b);
  }
  // Check the whole declared graph, including unreachable cycles.
  const indegree = states.map(() => 0);
  for (const list of edges) for (const b of list) indegree[b] += 1;
  const queue = [];
  for (let i = 0; i < states.length; i += 1) if (indegree[i] === 0) queue.push(i);
  const distance = states.map(() => -1);
  distance[states.indexOf(initial)] = 0;
  let terminal = 1;
  for (let q = 0; q < queue.length; q += 1) {
    const a = queue[q];
    for (const b of edges[a]) {
      if (distance[a] >= 0 && distance[a] + 1 > distance[b]) distance[b] = distance[a] + 1;
      indegree[b] -= 1;
      if (indegree[b] === 0) queue.push(b);
    }
  }
  let longest = 0;
  for (let i = 0; i < states.length; i += 1) {
    const isTerminal = terminalStates.includes(states[i]);
    if (isTerminal && edges[i].length !== 0) terminal = -1;
    if (!isTerminal && edges[i].length === 0) terminal = -1;
    if (distance[i] > longest) longest = distance[i];
  }
  return { longest, acyclic: queue.length === states.length ? 1 : -1, terminal };
}

function lpProof(verdict, reason, record = undefined) {
  return Object.freeze({
    verdict,
    admit: verdict === 1,
    enforcementVerdict: verdict === 1 ? 1 : -1,
    reason: verdict === 1 ? "admitted" : reason,
    record: record === undefined ? Object.freeze({}) : Object.freeze(record),
  });
}

function lpEvaluate(ex, input, context) {
  const ps = lpSnapshot(input);
  const cs = lpSnapshot(context);
  if (ps.state === -1 || cs.state === -1) return { proof: lpProof(-1, "invalid_input") };
  if (ps.state === 0) return { proof: lpProof(0, "missing_path") };

  const p = ps.value;
  const c = cs.value;
  if (!lpRecord(p)) return { proof: lpProof(-1, "invalid_path") };
  if (cs.state === 1 && !lpRecord(c)) return { proof: lpProof(-1, "invalid_context") };

  const kind = LOGIC_PATH_KINDS.indexOf(p.kind) + 1;
  if (kind === 0) {
    return { proof: lpProof(Object.hasOwn(p, "kind") ? -1 : 0, "unknown_or_missing_kind") };
  }

  const reasons = [];
  let firstDeny = "";
  let firstUnknown = "";
  const note = (v, reason) => {
    if (v === -1 && firstDeny === "") firstDeny = reason;
    if (v === 0 && firstUnknown === "") firstUnknown = reason;
    if (v !== 1) reasons.push(reason);
    return v;
  };
  const has = (k) => Object.hasOwn(p, k);
  const specific = LP_FIELDS[kind - 1];
  const allowed = ["kind", "bound", "deadlineMs", "responsibleCaller", "terminalOutcomes", "cleanupSteps", ...specific];

  let inputK3 = 1;
  for (const k of Object.keys(p)) {
    if (!allowed.includes(k)) inputK3 = note(-1, "unexpected_field");
  }
  if (cs.state === 1) {
    for (const k of Object.keys(c)) {
      if (k !== "responsibleCaller") inputK3 = note(-1, "unexpected_context_field");
    }
  }

  let boundK3 = 0;
  if (has("bound")) {
    boundK3 = lpInt(p.bound) ? lpCall(ex, "lpBoundK3", [kind, p.bound]) : -1;
  }
  note(boundK3, has("bound") ? "invalid_or_exceeded_bound" : "missing_bound");

  let deadlineK3 = 0;
  if (has("deadlineMs")) {
    deadlineK3 = lpInt(p.deadlineMs) ? lpCall(ex, "lpDeadlineK3", [p.deadlineMs]) : -1;
  }
  note(deadlineK3, has("deadlineMs") ? "invalid_deadline" : "missing_deadline");

  let callerK3 = 1;
  if (!has("responsibleCaller")) callerK3 = 0;
  else if (!lpName(p.responsibleCaller)) callerK3 = -1;
  if (cs.state === 0 || !Object.hasOwn(c, "responsibleCaller")) {
    if (callerK3 !== -1) callerK3 = 0;
  } else if (!lpName(c.responsibleCaller)) {
    callerK3 = -1;
  } else if (has("responsibleCaller") && p.responsibleCaller !== c.responsibleCaller) {
    callerK3 = -1; // lp-caller-binding
  }
  note(callerK3, "missing_or_mismatched_responsible_caller");

  let terminalK3 = 0;
  if (has("terminalOutcomes")) {
    if (!Array.isArray(p.terminalOutcomes)) terminalK3 = -1;
    else {
      terminalK3 = lpCall(ex, "lpTerminalK3", [p.terminalOutcomes.length]);
      if (terminalK3 === 1 && p.terminalOutcomes[0] !== LP_SUCCESS[kind - 1]) terminalK3 = -1;
    }
  }
  note(terminalK3, has("terminalOutcomes") ? "invalid_terminal_outcomes" : "missing_terminal_outcomes");

  let cleanupK3 = 1;
  if (has("cleanupSteps")) {
    if (kind === 9 || !lpInt(p.cleanupSteps)) cleanupK3 = -1;
    else cleanupK3 = lpCall(ex, "lpCleanupK3", [4096, p.cleanupSteps, 1]);
  }
  note(cleanupK3, "invalid_cleanup");

  let specificK3 = 1;
  for (const k of specific) {
    if (!has(k)) specificK3 = lpCall(ex, "lpAndK3", [specificK3, note(0, "missing_" + k)]);
  }

  // Validate the types of every present class-specific field before evaluating the class.
  const numeric = ["operations", "operands", "callDepth", "calleeBound", "initialMeasure", "maxDepth", "attempts"];
  for (const k of specific) {
    if (has(k) && numeric.includes(k) && !lpInt(p[k])) specificK3 = note(-1, "invalid_" + k);
  }

  const complete = specific.every((k) => has(k)) && specificK3 === 1;
  if (complete) {
    const flag = (k, expected) => (p[k] === expected ? 1 : -1);
    // A missing bound is already UNKNOWN; use the class cap only to check the remaining class evidence.
    const bound = has("bound") && lpInt(p.bound) ? p.bound : ex.lpCap(kind);
    let v = -1;
    switch (kind) {
      case 1:
        v = lpCall(ex, "lpStraightK3", [bound, p.operations, flag("resultsConsumed", true)]);
        break;
      case 2: {
        const op = p.operator === "and" ? 1 : p.operator === "or" ? 2 : 0;
        v = lpCall(ex, "lpShortCircuitK3", [bound, p.operands, op, flag("skippedOperands", "not-evaluated")]);
        break;
      }
      case 3:
        v = lpCall(ex, "lpCallK3", [bound, p.callDepth, p.calleeBound, lpName(p.callee) ? 1 : -1]);
        break;
      case 4:
        v = lpCall(ex, "lpLoopK3", [bound, p.initialMeasure, flag("noProgressExit", "stop")]);
        break;
      case 5: {
        const mode = p.mode === "direct" ? 1 : p.mode === "mutual" ? 2 : 0;
        const valid = lpNames(p.functions) && p.functions.includes(p.entry);
        v = lpCall(ex, "lpRecursionK3", [bound, p.initialMeasure, p.maxDepth, valid ? p.functions.length : 0, mode, flag("measure", "decreasing")]);
        break;
      }
      case 6:
        v = lpCall(ex, "lpWaitK3", [flag("lostReplyExit", "timeout"), flag("lateCompletion", "ignore")]);
        break;
      case 7: {
        if (!Array.isArray(p.backoffMs)) break;
        const retryBound = has("bound") ? bound : p.backoffMs.length + 1;
        v = lpCall(ex, "lpRetryK3", [retryBound, p.backoffMs.length, flag("indeterminateExit", "stop")]);
        let previous = 0;
        let elapsed = 0;
        for (const delay of p.backoffMs) {
          if (!lpInt(delay) || delay <= 0) {
            v = lpCall(ex, "lpAndK3", [v, -1]);
            break;
          }
          elapsed += delay;
          const deadline = has("deadlineMs") && lpInt(p.deadlineMs) ? p.deadlineMs : 60000;
          const checkElapsed = elapsed > 2147483647 ? 2147483647 : elapsed;
          v = lpCall(ex, "lpAndK3", [v, lpCall(ex, "lpBackoffK3", [previous, delay, checkElapsed, deadline])]);
          previous = delay;
        }
        break;
      }
      case 8: {
        const g = lpStateGraph(p);
        v = lpCall(ex, "lpStateK3", [bound, g.longest, g.acyclic, g.terminal]);
        break;
      }
      case 9:
        if (!lpNames(p.resources)) break;
        v = lpCall(ex, "lpCleanupK3", [bound, p.resources.length, flag("failureExit", "cleanup_failed")]);
        break;
      case 10:
        v = lpCall(ex, "lpRecoveryK3", [bound, p.attempts, flag("shutdownPreemption", "preempt")]);
        break;
      default:
        v = -1;
    }
    specificK3 = note(v, "invalid_" + p.kind + "_path");
  }

  const verdict = lpCall(ex, "lpAdmitK3", [inputK3, boundK3, deadlineK3, callerK3, terminalK3, specificK3, cleanupK3]);
  const record = {
    kind: p.kind,
    responsibleCaller: lpName(p.responsibleCaller) ? p.responsibleCaller : "",
    reasons: Object.freeze(reasons),
  };
  if (lpInt(p.bound)) record.bound = p.bound;
  if (lpInt(p.deadlineMs)) record.deadlineMs = p.deadlineMs;
  if (verdict === 1) record.terminalOutcome = p.terminalOutcomes[0];
  return {
    proof: lpProof(verdict, firstDeny || firstUnknown || "invalid_path", record),
    p,
    kind,
  };
}

export function proveLogicPath(input, context) {
  const ex = lpLoadPolicy();
  if (ex === undefined) return lpProof(-1, "wasm_integrity"); // lp-proof-integrity
  try {
    return lpEvaluate(ex, input, context).proof;
  } catch {
    return lpProof(-1, "policy_execution_error");
  }
}

// Verify a nonempty collection. requireAllKinds additionally requires every logic-path class.
export function proveLogicPaths(inputs, context, requireAllKinds = false) {
  const ex = lpLoadPolicy();
  if (ex === undefined) return Object.freeze({ ...lpProof(-1, "wasm_integrity"), paths: Object.freeze([]) });
  try {
    const s = lpSnapshot(inputs);
    const c = lpSnapshot(context);
    if (s.state !== 1 || c.state === -1) {
      return Object.freeze({ ...lpProof(s.state === -1 || c.state === -1 ? -1 : 0, "invalid_or_missing_paths"), paths: Object.freeze([]) });
    }
    if (!Array.isArray(s.value) || (requireAllKinds !== true && requireAllKinds !== false)) {
      return Object.freeze({ ...lpProof(-1, "invalid_paths"), paths: Object.freeze([]) });
    }
    let verdict = s.value.length > 0 ? 1 : 0;
    const paths = [];
    const seen = [];
    for (const item of s.value) {
      const r = lpEvaluate(ex, item, c.value).proof;
      paths.push(r);
      verdict = lpCall(ex, "lpAndK3", [verdict, r.verdict]);
      if (r.record.kind !== undefined && !seen.includes(r.record.kind)) seen.push(r.record.kind);
    }
    if (requireAllKinds) {
      for (const k of LOGIC_PATH_KINDS) {
        if (!seen.includes(k)) verdict = lpCall(ex, "lpAndK3", [verdict, 0]);
      }
    }
    return Object.freeze({ ...lpProof(verdict, "logic_paths_not_admitted"), paths: Object.freeze(paths) });
  } catch {
    return Object.freeze({ ...lpProof(-1, "policy_execution_error"), paths: Object.freeze([]) });
  }
}

const lpAbortedGetter = Object.getOwnPropertyDescriptor(AbortSignal.prototype, "aborted").get;

function lpCaptureHooks(hooks) {
  const out = Object.create(null);
  if (hooks === undefined) return out;
  if (!lpRecord(hooks) || lpIsProxy(hooks)) return undefined;
  const proto = Object.getPrototypeOf(hooks);
  if (proto !== Object.prototype && proto !== null) return undefined;
  for (const k of Reflect.ownKeys(hooks)) {
    if (!["step", "cleanup", "signal", "onTerminal", "onLateCompletion"].includes(k)) return undefined;
    const d = Object.getOwnPropertyDescriptor(hooks, k);
    if (!d || !("value" in d)) return undefined;
    const v = d.value;
    if (k === "signal") {
      if (lpIsProxy(v)) return undefined;
      try {
        lpAbortedGetter.call(v);
      } catch {
        return undefined;
      }
    } else if (typeof v !== "function" || lpIsProxy(v)) {
      return undefined;
    }
    out[k] = v;
  }
  return out;
}

function lpRuntimeResult(p, verdict, outcome, steps, cleanup = "not-required", primaryOutcome = outcome, value = undefined) {
  const r = {
    verdict,
    enforcementVerdict: verdict === 1 ? 1 : -1,
    outcome,
    primaryOutcome,
    terminalOutcomes: Object.freeze([outcome]),
    kind: p && typeof p.kind === "string" ? p.kind : "",
    responsibleCaller: p && lpName(p.responsibleCaller) ? p.responsibleCaller : "",
    steps,
    cleanup,
  };
  if (p && lpInt(p.bound)) r.bound = p.bound;
  if (value !== undefined) r.value = value;
  return Object.freeze(r);
}

// Execute one admitted path. Asynchronous callbacks are preempted by the deadline or shutdown.
// Synchronous callbacks must return control; they cannot be interrupted by the JavaScript event loop.
export async function executeLogicPath(input, context, hooks = {}) {
  const ex = lpLoadPolicy();
  if (ex === undefined) return lpRuntimeResult(undefined, -1, "refused", 0); // lp-runtime-integrity
  let evaluated;
  let hk;
  try {
    evaluated = lpEvaluate(ex, input, context);
    hk = lpCaptureHooks(hooks);
  } catch {
    return lpRuntimeResult(undefined, -1, "refused", 0);
  }
  const proof = evaluated.proof;
  if (proof.verdict !== 1) { // lp-runtime-admission
    return lpRuntimeResult(evaluated.p, proof.verdict, "refused", 0);
  }
  const p = evaluated.p;
  const kind = evaluated.kind;
  const attachedCleanup = Object.hasOwn(p, "cleanupSteps") ? p.cleanupSteps : 0;
  if (hk === undefined || typeof hk.step !== "function" || (attachedCleanup > 0 && typeof hk.cleanup !== "function")) {
    return lpRuntimeResult(p, -1, "refused", 0);
  }

  const signal = hk.signal;
  const controller = new AbortController();
  const cleanupController = new AbortController();
  let steps = 0;

  const phase = () => {
    const start = performance.now();
    return { elapsed: () => Math.max(0, Math.min(2147483647, Math.floor(performance.now() - start))) };
  };
  const main = phase();

  const notifyLate = () => {
    if (hk.onLateCompletion) {
      try { hk.onLateCompletion(); } catch { /* Observer failures cannot change the terminal outcome. */ }
    }
  };

  const waitFor = (invoke, clock, interruptible) => new Promise((resolve) => {
    let closed = false;
    let timer;
    const close = (r) => {
      if (closed) return;
      closed = true;
      clearTimeout(timer);
      if (interruptible && signal) signal.removeEventListener("abort", onAbort);
      resolve(r);
    };
    const onAbort = () => close({ status: "shutdown" });
    const expired = () => lpCall(ex, "lpTimeK3", [clock.elapsed(), p.deadlineMs]) !== 1;

    if (interruptible && signal && lpAbortedGetter.call(signal)) {
      close({ status: "shutdown" });
      return;
    }
    if (expired()) {
      close({ status: "timeout" });
      return;
    }
    if (interruptible && signal) signal.addEventListener("abort", onAbort, { once: true });

    const arm = () => {
      const remaining = p.deadlineMs - clock.elapsed();
      timer = setTimeout(() => {
        if (closed) return;
        if (expired()) close({ status: "timeout" });
        else arm();
      }, Math.max(1, remaining));
    };
    arm();

    let returned;
    try {
      returned = invoke();
    } catch {
      close({ status: "failed" });
      return;
    }
    Promise.resolve(returned).then(
      (value) => {
        if (closed) {
          notifyLate();
          return;
        }
        if (lpCall(ex, "lpAcceptK3", [closed ? 1 : 0, clock.elapsed(), p.deadlineMs]) !== 1) { // lp-late-completion
          close({ status: "timeout" });
          notifyLate();
          return;
        }
        close({ status: "ok", value });
      },
      () => {
        if (closed) {
          notifyLate();
          return;
        }
        close({ status: "failed" });
      }
    );
  });

  const stop = (status) => {
    if (status === "shutdown") return { verdict: -1, outcome: "shutdown" };
    if (status === "timeout") return { verdict: -1, outcome: "timeout" };
    if (status === "unknown") return { verdict: 0, outcome: "unknown" };
    if (status === "no_progress") return { verdict: -1, outcome: "no_progress" };
    if (status === "bound_exhausted") return { verdict: -1, outcome: "bound_exhausted" };
    return { verdict: -1, outcome: "failed" };
  };
  const success = (outcome = LP_SUCCESS[kind - 1], value = undefined) => ({ verdict: 1, outcome, value });

  // Sentinel used only inside this execution to unwind to the single settlement point.
  const halt = (status) => { throw { lpHalt: stop(status) }; };

  const invoke = async (info, count = true) => {
    if (signal && lpAbortedGetter.call(signal)) halt("shutdown"); // lp-shutdown
    if (lpCall(ex, "lpTimeK3", [main.elapsed(), p.deadlineMs]) !== 1) halt("timeout");
    if (count) {
      if (lpCall(ex, "lpRuntimeK3", [steps, p.bound, lpCall(ex, "lpTimeK3", [main.elapsed(), p.deadlineMs]), 0]) !== 1) { // lp-runtime-bound
        halt("bound_exhausted");
      }
      steps += 1;
    }
    const r = await waitFor(() => hk.step(Object.freeze({ kind: p.kind, ...info, signal: controller.signal })), main, true);
    if (r.status !== "ok") halt(r.status);
    return r.value;
  };

  const k3Step = async (info) => {
    const v = await invoke(info);
    if (v !== -1 && v !== 0 && v !== 1) halt("failed");
    return v;
  };
  const requireSuccess = (v) => {
    if (v === -1) halt("failed");
    if (v === 0) halt("unknown");
  };

  const runCleanup = async (count, fn, clock, resources) => {
    let result = 1;
    for (let i = count - 1; i >= 0; i -= 1) {
      if (lpCall(ex, "lpTimeK3", [clock.elapsed(), p.deadlineMs]) !== 1) return -1;
      const info = Object.freeze({
        kind: "cleanup",
        index: i,
        resource: resources ? resources[i] : String(i),
        signal: cleanupController.signal,
      });
      const r = await waitFor(() => fn(info), clock, false);
      if (r.status === "timeout") {
        cleanupController.abort();
        return -1;
      }
      if (r.status !== "ok" || r.value !== 1) result = -1; // lp-cleanup-failure
    }
    return result;
  };

  let primary;
  try {
    switch (kind) {
      case 1: {
        for (let i = 0; i < p.operations; i += 1) requireSuccess(await k3Step({ index: i }));
        primary = success();
        break;
      }
      case 2: {
        const op = p.operator === "and" ? 1 : 2;
        let value = op === 1 ? 1 : -1;
        for (let i = 0; i < p.operands; i += 1) {
          const v = await k3Step({ index: i });
          value = op === 1 ? lpCall(ex, "lpAndK3", [value, v]) : lpCall(ex, "k3Or", [value, v]);
          const decided = lpCall(ex, "lpShortStopK3", [op, value]);
          if (decided === 1) break; // lp-short-circuit
          if (decided !== -1) halt("failed");
        }
        primary = success("completed", value);
        break;
      }
      case 3: {
        requireSuccess(await k3Step({ callee: p.callee, depth: p.callDepth, calleeBound: p.calleeBound }));
        primary = success();
        break;
      }
      case 4: {
        let measure = p.initialMeasure;
        if (measure === 0) {
          primary = success("zero_iterations");
          break;
        }
        while (measure > 0) {
          const next = await invoke({ index: steps, measure });
          if (!lpInt(next)) halt("failed");
          if (lpCall(ex, "lpProgressK3", [measure, next]) !== 1) halt("no_progress"); // lp-loop-progress
          measure = next;
        }
        primary = success();
        break;
      }
      case 5: {
        let measure = p.initialMeasure;
        let current = p.entry;
        let depth = 0;
        while (measure > 0) {
          if (depth >= p.maxDepth) halt("bound_exhausted"); // lp-recursion-depth
          const raw = await invoke({ function: current, measure, depth });
          const s = lpSnapshot(raw);
          if (s.state !== 1 || !lpRecord(s.value)) halt("failed");
          const next = s.value;
          if (Object.keys(next).length !== 2 || !Object.hasOwn(next, "next") || !Object.hasOwn(next, "measure")) halt("failed");
          if (!p.functions.includes(next.next)) halt("failed");
          if (p.mode === "direct" && next.next !== current) halt("failed");
          if (!lpInt(next.measure)) halt("failed");
          if (lpCall(ex, "lpProgressK3", [measure, next.measure]) !== 1) halt("no_progress"); // lp-recursion-progress
          current = next.next;
          measure = next.measure;
          depth += 1;
        }
        primary = success();
        break;
      }
      case 6: {
        requireSuccess(await k3Step({ index: 0 }));
        primary = success();
        break;
      }
      case 7: {
        primary = { verdict: -1, outcome: "retry_exhausted" };
        for (let attempt = 0; attempt < p.bound; attempt += 1) {
          const v = await k3Step({ attempt });
          if (v === 1) {
            primary = success();
            break;
          }
          if (lpCall(ex, "lpRetryAgainK3", [v]) !== 1) { // lp-retry-indeterminate
            primary = stop(v === 0 ? "unknown" : "failed");
            break;
          }
          if (attempt + 1 < p.bound) {
            const delay = p.backoffMs[attempt];
            let backoffTimer;
            const r = await waitFor(() => new Promise((resolve) => {
              backoffTimer = setTimeout(() => resolve(1), delay);
            }), main, true);
            clearTimeout(backoffTimer);
            if (r.status !== "ok") halt(r.status);
          }
        }
        break;
      }
      case 8: {
        let state = p.initial;
        while (!p.terminalStates.includes(state)) {
          const next = await invoke({ index: steps, state });
          const declared = p.transitions.some((e) => e.from === state && e.to === next);
          if (!declared) halt("failed"); // lp-state-transition
          state = next;
        }
        primary = success();
        break;
      }
      case 9: {
        const cleaned = await runCleanup(p.resources.length, (info) => {
          steps += 1;
          return hk.step(info);
        }, main, p.resources);
        primary = cleaned === 1 ? success("released") : { verdict: -1, outcome: "cleanup_failed" };
        break;
      }
      case 10: {
        primary = { verdict: -1, outcome: "recovery_exhausted" };
        for (let attempt = 0; attempt < p.attempts; attempt += 1) {
          const v = await k3Step({ attempt });
          if (v === 1) {
            primary = success("recovered");
            break;
          }
          if (v === 0) {
            primary = stop("unknown");
            break;
          }
        }
        break;
      }
      default:
        primary = stop("failed");
    }
    if (primary.verdict === 1 && kind !== 9) {
      if (signal && lpAbortedGetter.call(signal)) primary = stop("shutdown");
      else if (lpCall(ex, "lpTimeK3", [main.elapsed(), p.deadlineMs]) !== 1) primary = stop("timeout");
    }
  } catch (err) {
    primary = err && err.lpHalt ? err.lpHalt : stop("failed");
  }

  // Abort outstanding cooperative work before releasing resources.
  if (primary.verdict !== 1) controller.abort();

  let final = lpRuntimeResult(p, primary.verdict, primary.outcome, steps, kind === 9 ? (primary.verdict === 1 ? "released" : "failed") : "not-required", primary.outcome, primary.value);
  if (attachedCleanup > 0) {
    let cleaned = -1;
    try {
      cleaned = await runCleanup(attachedCleanup, hk.cleanup, phase(), undefined);
    } catch {
      cleaned = -1;
    }
    const verdict = lpCall(ex, "lpFinalK3", [primary.verdict, cleaned]);
    final = cleaned === 1
      ? lpRuntimeResult(p, verdict, primary.outcome, steps, "released", primary.outcome, primary.value)
      : lpRuntimeResult(p, verdict, "cleanup_failed", steps, "failed", primary.outcome);
  }

  if (hk.onTerminal) {
    try { hk.onTerminal(final); } catch { /* The returned terminal result remains authoritative. */ }
  }
  return final;
}

// Strict source-level proof: derive a record for every flow, loop, call and short circuit.
// Unlike the legacy analyzer, this entry point never supplies a default responsible caller.
export function proveSourceLogicPaths(sourceText, options = undefined) {
  const fail = (verdict, reason) => Object.freeze({ ...lpProof(verdict, reason), paths: Object.freeze([]) });
  const ex = lpLoadPolicy();
  if (ex === undefined) return fail(-1, "wasm_integrity");
  try {
    const os = lpSnapshot(options);
    if (os.state !== 1) return fail(os.state, "invalid_or_missing_options");
    const o = os.value;
    if (!lpRecord(o)) return fail(-1, "invalid_options");
    for (const k of Object.keys(o)) {
      if (!["responsibleCaller", "loopBoundCeiling", "deadlineMs", "recursionBound", "additionalPaths", "fileName"].includes(k)) {
        return fail(-1, "unexpected_options");
      }
    }
    if (typeof sourceText !== "string" || sourceText.length === 0) return fail(-1, "empty_or_non_string_source");

    let initial = 1;
    if (!Object.hasOwn(o, "responsibleCaller")) initial = 0;
    else if (!lpName(o.responsibleCaller)) initial = -1;
    if (!Object.hasOwn(o, "deadlineMs")) initial = lpCall(ex, "lpAndK3", [initial, 0]);
    else initial = lpCall(ex, "lpAndK3", [initial, lpInt(o.deadlineMs) ? lpCall(ex, "lpDeadlineK3", [o.deadlineMs]) : -1]);

    const legacyOptions = {};
    if (lpName(o.responsibleCaller)) legacyOptions.responsibleCaller = o.responsibleCaller;
    if (Object.hasOwn(o, "loopBoundCeiling")) {
      if (!lpInt(o.loopBoundCeiling) || o.loopBoundCeiling <= 0) return fail(-1, "invalid_loop_bound");
      legacyOptions.loopBoundCeiling = o.loopBoundCeiling;
    }
    if (Object.hasOwn(o, "fileName")) {
      if (!lpName(o.fileName)) return fail(-1, "invalid_file_name");
      legacyOptions.fileName = o.fileName;
    }
    const legacy = proveSourceTerminationAndBranchExits(sourceText, legacyOptions);
    let verdict = lpCall(ex, "lpAndK3", [initial, legacy.verdict]);
    if (legacy.reason !== undefined) return fail(verdict === 1 ? -1 : verdict, legacy.reason);

    const parsed = parseProgram(sourceText, legacyOptions.fileName ?? "<memory.fungi>", { requireVersionHeader: true });
    const nodes = Array.isArray(parsed.ast?.children) ? parsed.ast.children : [];
    const flows = nodes.filter((n) => (n?.kind === "pureFlowDecl" || n?.kind === "flowDecl") && typeof n.value === "string");
    const names = flows.map((n) => n.value);
    const derived = [];
    const caller = lpName(o.responsibleCaller) ? o.responsibleCaller : undefined;

    const add = (flowName, kind, bound, fields, evidence = 1) => {
      const item = { kind, deadlineMs: o.deadlineMs, terminalOutcomes: ["completed"], ...fields };
      if (bound !== undefined) item.bound = bound;
      if (caller !== undefined) item.responsibleCaller = caller;
      if (item.deadlineMs === undefined) delete item.deadlineMs;
      derived.push({ flow: flowName, item, evidence });
    };

    for (const fn of flows) {
      const receipt = legacy.flows.find((r) => r.name === fn.value);
      const block = Array.isArray(fn.children) ? fn.children.find((c) => c?.kind === "block") : undefined;
      if (!block || !receipt) {
        verdict = lpCall(ex, "lpAndK3", [verdict, -1]);
        continue;
      }
      let count = 0;
      const stack = [block];
      const shorts = [];
      const calls = [];
      const loops = [];
      while (stack.length > 0) {
        const n = stack.pop();
        if (!n || typeof n !== "object") continue;
        count += 1;
        if (count > 20000) return fail(-1, "source_analysis_limit");
        if (n.kind === "binaryExpr" && (n.value === "&&" || n.value === "||")) shorts.push(n);
        if (n.kind === "callExpr" && typeof n.value === "string") calls.push(n);
        if (n.kind === "whileStmt") loops.push(n);
        if (Array.isArray(n.children)) {
          for (let i = n.children.length - 1; i >= 0; i -= 1) stack.push(n.children[i]);
        }
      }

      add(fn.value, "straight-line", count, { operations: count, resultsConsumed: true }, receipt.branchExitK3);
      for (const s of shorts) {
        add(fn.value, "short-circuit", 2, {
          operator: s.value === "&&" ? "and" : "or",
          operands: Array.isArray(s.children) ? s.children.length : 0,
          skippedOperands: "not-evaluated",
        }, receipt.branchExitK3);
      }
      for (const c of calls) {
        const target = resolveCallName(c);
        const known = names.includes(target) || isBuiltinCallName(target);
        add(fn.value, "call", 1, { callee: target, callDepth: 1, calleeBound: 1 }, known ? receipt.recursionK3 : 0);
      }

      for (let i = 0; i < loops.length; i += 1) {
        // The legacy analyzer visits top-level loops and if branches in source order.
        // Any loop it did not record remains UNKNOWN.
        const lr = receipt.loops[i];
        if (!lr || loops.length !== receipt.loops.length) {
          add(fn.value, "loop", undefined, { initialMeasure: 0, noProgressExit: "stop" }, 0);
        } else {
          const bound = lr.hasPositiveBoundK3 === 1 && lr.boundValue > 0 ? lr.boundValue : undefined;
          add(fn.value, "loop", bound, { initialMeasure: bound ?? 0, noProgressExit: "stop" }, lr.verdict);
        }
      }

      if (receipt.inCycle) {
        const members = flows.filter((other) => detectCallCycle(other.value, lpCallGraph(flows)) &&
          (other.value === fn.value || (lpReaches(fn.value, other.value, lpCallGraph(flows)) && lpReaches(other.value, fn.value, lpCallGraph(flows)))))
          .map((other) => other.value);
        const rb = Object.hasOwn(o, "recursionBound") ? o.recursionBound : undefined;
        if (rb !== undefined && (!lpInt(rb) || rb <= 0)) return fail(-1, "invalid_recursion_bound");
        add(fn.value, "recursion", rb, {
          mode: members.length > 1 ? "mutual" : "direct",
          functions: members,
          entry: fn.value,
          initialMeasure: rb ?? 0,
          maxDepth: rb ?? 1,
          measure: "decreasing",
        }, receipt.recursionK3);
      }
    }

    const context = caller === undefined ? undefined : { responsibleCaller: caller };
    const paths = [];
    for (const d of derived) {
      const r = lpEvaluate(ex, d.item, context).proof;
      const v = lpCall(ex, "lpAndK3", [r.verdict, d.evidence]);
      verdict = lpCall(ex, "lpAndK3", [verdict, v]);
      paths.push(Object.freeze({ ...r, verdict: v, admit: v === 1, enforcementVerdict: v === 1 ? 1 : -1, flow: d.flow }));
    }
    if (Object.hasOwn(o, "additionalPaths")) {
      if (!Array.isArray(o.additionalPaths)) return fail(-1, "invalid_additional_paths");
      for (const item of o.additionalPaths) {
        const r = lpEvaluate(ex, item, context).proof;
        verdict = lpCall(ex, "lpAndK3", [verdict, r.verdict]);
        paths.push(r);
      }
    }
    if (paths.length === 0) verdict = lpCall(ex, "lpAndK3", [verdict, 0]);
    return Object.freeze({ ...lpProof(verdict, "source_logic_paths_not_admitted"), paths: Object.freeze(paths) });
  } catch {
    return fail(-1, "source_analysis_error");
  }
}

function lpCallGraph(flows) {
  const graph = Object.create(null);
  for (const f of flows) graph[f.value] = [];
  for (const f of flows) {
    const calls = [];
    collectCallsInNode(f, calls);
    for (const c of calls) {
      const target = resolveCallName(c);
      if (Object.hasOwn(graph, target) && !graph[f.value].includes(target)) graph[f.value].push(target);
    }
  }
  return graph;
}

function lpReaches(from, to, graph) {
  const seen = [];
  const stack = [from];
  while (stack.length > 0) {
    const cur = stack.pop();
    for (const next of graph[cur] ?? []) {
      if (next === to) return true;
      if (!seen.includes(next)) {
        seen.push(next);
        stack.push(next);
      }
    }
  }
  return false;
}

export function proveFileLogicPaths(filePath, options = undefined) {
  try {
    const sourceText = fs.readFileSync(filePath, "utf8").replaceAll("\r\n", "\n");
    return proveSourceLogicPaths(sourceText, options);
  } catch {
    return Object.freeze({ ...lpProof(-1, "source_file_error"), paths: Object.freeze([]) });
  }
}
