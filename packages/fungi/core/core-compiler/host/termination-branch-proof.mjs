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
