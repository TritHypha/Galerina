// Zero-import .fungi WASM unified method resolver and post-link call ABI verifier.
// Slice 84 (Blood Recommendation #2 under zero-trust Kleene K3).
// Pure zero-trust host adapter: zero JS regexes, zero Set/Map, pinned SHA-256 WASM.

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const WASM_URL = new URL("../wasm/method_call_abi.wasm", import.meta.url);
const MANIFEST_URL = new URL("../wasm/build-manifest.json", import.meta.url);

export const CONVENTION = Object.freeze({
  UNKNOWN: 0,
  READ: 1,
  WRITE: 2,
  MOVE: 3,
});

export const METHOD_TIER = Object.freeze({
  INTRINSIC: 1,
  COMPANION: 2,
  TRAIT_HELPER: 3,
  TRAIT_METHOD: 4,
});

const TIER_NAMES = Object.freeze({
  1: "Intrinsic",
  2: "Companion",
  3: "TraitHelper",
  4: "TraitMethod",
});

const MAX_PARAMS = 64;
const MAX_AST_NODES = 100000;
const FLOW_KINDS = Object.freeze(["flowDecl", "pureFlowDecl", "fnDecl"]);

let cachedPolicy = undefined;

function fail(reason) {
  throw new Error("method-call-abi: " + reason);
}

function sha256Hex(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

function dict() {
  return Object.create(null);
}

function allowed(verdict) {
  return verdict === 1;
}

export function loadMethodCallAbiPolicy() {
  if (cachedPolicy !== undefined) return cachedPolicy;
  const manifestRaw = readFileSync(MANIFEST_URL, "utf8");
  const manifest = JSON.parse(manifestRaw);
  const pin = manifest?.artifacts?.["wasm/method_call_abi.wasm"];
  if (!pin || typeof pin.sha256 !== "string" || typeof pin.bytes !== "number") {
    fail("build manifest is missing wasm pin");
  }
  const wasmBytes = readFileSync(WASM_URL);
  if (wasmBytes.length !== pin.bytes || sha256Hex(wasmBytes) !== pin.sha256) {
    fail("wasm bytes do not match pinned manifest digest");
  }
  const mod = new WebAssembly.Module(wasmBytes);
  if (WebAssembly.Module.imports(mod).length !== 0) {
    fail("policy wasm must have zero imports");
  }
  const inst = new WebAssembly.Instance(mod, {});
  const ex = inst.exports;
  const required = [
    "mcaExitK3",
    "mcaAndK3",
    "mcaMethodTierPickK3",
    "mcaSelectedMethodTier",
    "mcaCallArityK3",
    "mcaParamConventionK3",
    "mcaReturnTypeK3",
    "mcaCallSiteAbiK3",
    "mcaProductionLinkGateK3",
  ];
  for (let i = 0; i < required.length; i++) {
    if (typeof ex[required[i]] !== "function") {
      fail("missing required wasm export: " + required[i]);
    }
  }
  cachedPolicy = Object.freeze({
    mcaExitK3: ex.mcaExitK3,
    mcaAndK3: ex.mcaAndK3,
    mcaMethodTierPickK3: ex.mcaMethodTierPickK3,
    mcaSelectedMethodTier: ex.mcaSelectedMethodTier,
    mcaCallArityK3: ex.mcaCallArityK3,
    mcaParamConventionK3: ex.mcaParamConventionK3,
    mcaReturnTypeK3: ex.mcaReturnTypeK3,
    mcaCallSiteAbiK3: ex.mcaCallSiteAbiK3,
    mcaProductionLinkGateK3: ex.mcaProductionLinkGateK3,
    wasmSha256: pin.sha256,
    wasmBytes: pin.bytes,
  });
  return cachedPolicy;
}

export function parseConvention(raw) {
  if (typeof raw === "number") {
    if (!Number.isInteger(raw)) return -1;
    if (raw >= 0 && raw <= 3) return raw;
    return -1;
  }
  if (raw === undefined || raw === null) return CONVENTION.UNKNOWN;
  if (typeof raw !== "string") return -1;
  const s = raw.trim().toLowerCase();
  if (s === "" || s === "unknown" || s === "unspecified") return CONVENTION.UNKNOWN;
  if (s === "read" || s === "view" || s === "borrow" || s === "readonly" || s === "shared" || s === "const") {
    return CONVENTION.READ;
  }
  if (s === "write" || s === "mut" || s === "inout" || s === "mut_borrow" || s === "mutable") {
    return CONVENTION.WRITE;
  }
  if (s === "move" || s === "own" || s === "owned" || s === "consume" || s === "by_move") {
    return CONVENTION.MOVE;
  }
  return -1;
}

export function parseMethodTier(raw) {
  if (typeof raw === "number") {
    if (Number.isInteger(raw) && raw >= 1 && raw <= 4) return raw;
    return -1;
  }
  if (typeof raw !== "string") return -1;
  const s = raw.trim().toLowerCase();
  if (s === "intrinsic") return METHOD_TIER.INTRINSIC;
  if (s === "companion") return METHOD_TIER.COMPANION;
  if (s === "traithelper" || s === "trait_helper" || s === "trait-helper") return METHOD_TIER.TRAIT_HELPER;
  if (s === "traitmethod" || s === "trait_method" || s === "trait-method") return METHOD_TIER.TRAIT_METHOD;
  return -1;
}

function normalizeHead(raw) {
  if (typeof raw !== "string") return "";
  let s = raw.trim();
  // Strip outer view/read/mut/ref wrappers (e.g. "view Key" -> "Key")
  let changed = true;
  while (changed) {
    changed = false;
    const prefixes = ["view ", "read ", "mut ", "write ", "move ", "own ", "protected ", "safe ", "secret ", "redacted "];
    for (let i = 0; i < prefixes.length; i++) {
      if (s.toLowerCase().startsWith(prefixes[i])) {
        s = s.slice(prefixes[i].length).trim();
        changed = true;
        break;
      }
    }
  }
  const lt = s.indexOf("<");
  if (lt > 0) s = s.slice(0, lt).trim();
  if (s === "" || s === "UNKNOWN" || s === "Unknown" || s === "?") return "";
  return s;
}

function normalizeType(raw) {
  if (typeof raw !== "string") return "";
  const s = raw.trim();
  if (s === "" || s === "UNKNOWN" || s === "Unknown" || s === "?") return "";
  return s;
}

/**
 * Unified single-point method resolver (Blood dot.blood adapted to Kleene K3).
 * Strict precedence: Intrinsic (1) > Companion (2) > TraitHelper (3) > TraitMethod (4).
 * First nonempty tier wins: count == 1 => +1 ALLOW, count >= 2 => -1 DENY (AMBIGUOUS).
 * Unknown receiver => 0 UNKNOWN (withhold until inference resolves).
 */
export function resolveMethodK3(request) {
  const policy = loadMethodCallAbiPolicy();
  if (!request || typeof request !== "object") {
    return Object.freeze({
      verdict: -1,
      exitVerdict: -1,
      tier: -1,
      tierName: "",
      chosen: undefined,
      ambiguousTargets: Object.freeze([]),
      reason: "INVALID_REQUEST",
    });
  }

  const member = typeof request.member === "string" ? request.member.trim() : "";
  if (member.length === 0) {
    return Object.freeze({
      verdict: -1,
      exitVerdict: -1,
      tier: -1,
      tierName: "",
      chosen: undefined,
      ambiguousTargets: Object.freeze([]),
      reason: "MISSING_MEMBER",
    });
  }

  const head = normalizeHead(request.receiverHead);
  const receiverKnown = request.receiverHead === undefined || request.receiverHead === "" || head === ""
    ? 0
    : (typeof request.receiverHead === "string" ? 1 : -1);

  const candidates = Array.isArray(request.candidates) ? request.candidates : [];
  const buckets = { 1: [], 2: [], 3: [], 4: [] };

  for (let i = 0; i < candidates.length; i++) {
    const cand = candidates[i];
    if (!cand || typeof cand !== "object") continue;
    const cMember = typeof cand.member === "string" ? cand.member.trim() : "";
    if (cMember !== member) continue;
    const cTier = parseMethodTier(cand.tier);
    if (cTier < 1 || cTier > 4) {
      return Object.freeze({
        verdict: -1,
        exitVerdict: -1,
        tier: -1,
        tierName: "",
        chosen: undefined,
        ambiguousTargets: Object.freeze([]),
        reason: "INVALID_CANDIDATE_TIER",
      });
    }
    const cOwner = normalizeHead(cand.owner);
    // Intrinsic tier may match "*" (universal reserved intrinsic like .copy()) or exact head
    const ownerMatches = (cTier === METHOD_TIER.INTRINSIC && cand.owner === "*") || (head !== "" && cOwner === head);
    if (ownerMatches) {
      buckets[cTier].push(cand);
    }
  }

  const c1 = buckets[1].length;
  const c2 = buckets[2].length;
  const c3 = buckets[3].length;
  const c4 = buckets[4].length;

  const verdict = policy.mcaMethodTierPickK3(receiverKnown, c1, c2, c3, c4);
  const exitVerdict = policy.mcaExitK3(verdict);
  const tier = policy.mcaSelectedMethodTier(receiverKnown, c1, c2, c3, c4);

  if (verdict === 0) {
    return Object.freeze({
      verdict: 0,
      exitVerdict,
      tier: 0,
      tierName: "",
      chosen: undefined,
      ambiguousTargets: Object.freeze([]),
      reason: "PENDING_RECEIVER",
    });
  }

  if (verdict === 1 && tier >= 1 && tier <= 4) {
    return Object.freeze({
      verdict: 1,
      exitVerdict,
      tier,
      tierName: TIER_NAMES[tier],
      chosen: Object.freeze({ ...buckets[tier][0] }),
      ambiguousTargets: Object.freeze([]),
      reason: "RESOLVED",
    });
  }

  // Determine whether refusal was ambiguity or missing
  let firstNonEmpty = 0;
  if (c1 > 0) firstNonEmpty = 1;
  else if (c2 > 0) firstNonEmpty = 2;
  else if (c3 > 0) firstNonEmpty = 3;
  else if (c4 > 0) firstNonEmpty = 4;

  if (firstNonEmpty > 0 && buckets[firstNonEmpty].length >= 2) {
    const targets = buckets[firstNonEmpty].map((b, idx) => String(b.target ?? b.id ?? ("candidate_" + idx)));
    return Object.freeze({
      verdict: -1,
      exitVerdict: -1,
      tier: -1,
      tierName: TIER_NAMES[firstNonEmpty],
      chosen: undefined,
      ambiguousTargets: Object.freeze(targets),
      reason: "AMBIGUOUS_METHOD",
    });
  }

  return Object.freeze({
    verdict: -1,
    exitVerdict: -1,
    tier: -1,
    tierName: "",
    chosen: undefined,
    ambiguousTargets: Object.freeze([]),
    reason: "MISSING_METHOD",
  });
}

function calleeKey(entry) {
  if (!entry || typeof entry !== "object") return "";
  if (typeof entry.id === "string" && entry.id.trim().length > 0) return entry.id.trim();
  const mod = typeof entry.module === "string" ? entry.module.trim() : "";
  const exp = typeof entry.exportName === "string" ? entry.exportName.trim() : "";
  if (mod.length > 0 && exp.length > 0) return mod + "." + exp;
  if (exp.length > 0) return exp;
  return "";
}

/**
 * Post-link call ABI verifier (Blood call_abi.blood adapted to Kleene K3).
 * After linking, rechecks every call site against its callee:
 *  - unique callee resolution (missing or duplicate => -1 DENY)
 *  - exact argument count (argCount === paramCount)
 *  - exact read/write/move ownership convention per argument
 *  - return type agreement
 * Refuses production link on any non-+1 verdict.
 */
export function verifyPostLinkCallAbiK3(linkedModule) {
  const policy = loadMethodCallAbiPolicy();
  if (!linkedModule || typeof linkedModule !== "object") {
    return Object.freeze({
      verdict: -1,
      exitVerdict: -1,
      callCount: 0,
      callResults: Object.freeze([]),
      failures: Object.freeze(["INVALID_LINKED_MODULE"]),
    });
  }

  const linkTableVerdict = linkedModule.linkTableVerdict === undefined ? 1 : (linkedModule.linkTableVerdict | 0);
  const calleesList = Array.isArray(linkedModule.callees) ? linkedModule.callees : [];
  const callsList = Array.isArray(linkedModule.calls) ? linkedModule.calls : [];
  const methodResolutions = Array.isArray(linkedModule.methodResolutions) ? linkedModule.methodResolutions : [];

  // Index callees with duplicate detection (zero Set/Map)
  const calleeMap = dict();
  const calleeCounts = dict();
  for (let i = 0; i < calleesList.length; i++) {
    const c = calleesList[i];
    const key = calleeKey(c);
    if (key.length === 0) continue;
    calleeCounts[key] = (calleeCounts[key] || 0) + 1;
    calleeMap[key] = c;
  }

  // Fold any pre-computed method resolutions
  let methodVerdict = 1;
  const failures = [];
  for (let i = 0; i < methodResolutions.length; i++) {
    const mr = methodResolutions[i];
    const mv = mr && typeof mr.verdict === "number" ? (mr.verdict | 0) : -1;
    methodVerdict = policy.mcaAndK3(methodVerdict, mv);
    if (mv !== 1) {
      failures.push("METHOD_RESOLUTION_FAILED:" + String(mr?.reason ?? "UNKNOWN"));
    }
  }

  let allCallsVerdict = 1;
  const callResults = [];

  for (let i = 0; i < callsList.length; i++) {
    const call = callsList[i];
    if (!call || typeof call !== "object") {
      allCallsVerdict = policy.mcaAndK3(allCallsVerdict, -1);
      failures.push("CALL_" + i + ":INVALID_CALL_RECORD");
      callResults.push(Object.freeze({ index: i, callee: "", verdict: -1, reason: "INVALID_CALL_RECORD" }));
      continue;
    }

    const target = typeof call.callee === "string" ? call.callee.trim() : "";
    const count = target.length > 0 ? (calleeCounts[target] || 0) : 0;
    const calleeResolved = count === 1 ? 1 : -1;

    if (calleeResolved !== 1) {
      const reason = count > 1 ? "AMBIGUOUS_CALLEE" : "MISSING_CALLEE";
      const cv = policy.mcaCallSiteAbiK3(-1, -1, -1, -1);
      allCallsVerdict = policy.mcaAndK3(allCallsVerdict, cv);
      failures.push("CALL_" + i + ":" + reason + ":" + target);
      callResults.push(Object.freeze({
        index: i,
        caller: String(call.caller ?? ""),
        callee: target,
        verdict: cv,
        arityVerdict: -1,
        convVerdict: -1,
        retVerdict: -1,
        reason,
      }));
      continue;
    }

    const callee = calleeMap[target];
    const params = Array.isArray(callee.params) ? callee.params : [];
    const args = Array.isArray(call.args) ? call.args : [];

    const arityVerdict = policy.mcaCallArityK3(args.length, params.length, MAX_PARAMS);

    let convVerdict = 1;
    let firstConvMismatch = "";
    const pairCount = args.length < params.length ? args.length : params.length;
    for (let j = 0; j < pairCount; j++) {
      const a = args[j];
      const p = params[j];
      const callerConv = parseConvention(typeof a === "object" && a !== null ? a.convention : a);
      const calleeConv = parseConvention(typeof p === "object" && p !== null ? p.convention : p);
      const pv = policy.mcaParamConventionK3(callerConv, calleeConv);
      convVerdict = policy.mcaAndK3(convVerdict, pv);
      if (pv !== 1 && firstConvMismatch === "") {
        firstConvMismatch = "arg[" + j + "]:caller=" + callerConv + ",callee=" + calleeConv;
      }
    }

    const callerExpect = normalizeType(call.expectedReturnType);
    const calleeReturn = normalizeType(callee.returnType);
    const callerExpectKnown = callerExpect.length > 0 ? 1 : 0;
    const calleeReturnKnown = calleeReturn.length > 0 ? 1 : 0;
    let typesMatch = 0;
    if (callerExpectKnown === 1 && calleeReturnKnown === 1) {
      typesMatch = callerExpect === calleeReturn ? 1 : -1;
    }
    const retVerdict = policy.mcaReturnTypeK3(callerExpectKnown, calleeReturnKnown, typesMatch);

    const siteVerdict = policy.mcaCallSiteAbiK3(calleeResolved, arityVerdict, convVerdict, retVerdict);
    allCallsVerdict = policy.mcaAndK3(allCallsVerdict, siteVerdict);

    let reason = "VERIFIED";
    if (arityVerdict !== 1) {
      reason = "ARITY_MISMATCH";
      failures.push("CALL_" + i + ":ARITY_MISMATCH:" + target + "(args=" + args.length + ",params=" + params.length + ")");
    } else if (convVerdict !== 1) {
      reason = convVerdict === 0 ? "CONVENTION_UNKNOWN" : "CONVENTION_MISMATCH";
      failures.push("CALL_" + i + ":" + reason + ":" + target + "(" + firstConvMismatch + ")");
    } else if (retVerdict !== 1) {
      reason = retVerdict === 0 ? "RETURN_TYPE_UNKNOWN" : "RETURN_TYPE_MISMATCH";
      failures.push("CALL_" + i + ":" + reason + ":" + target + "(expected=" + callerExpect + ",callee=" + calleeReturn + ")");
    }

    callResults.push(Object.freeze({
      index: i,
      caller: String(call.caller ?? ""),
      callee: target,
      verdict: siteVerdict,
      arityVerdict,
      convVerdict,
      retVerdict,
      reason,
    }));
  }

  const verdict = policy.mcaProductionLinkGateK3(linkTableVerdict, callsList.length, allCallsVerdict, methodVerdict);
  const exitVerdict = policy.mcaExitK3(verdict);

  return Object.freeze({
    verdict,
    exitVerdict,
    callCount: callsList.length,
    callResults: Object.freeze(callResults),
    failures: Object.freeze(failures),
  });
}

// --- AST Compiler Pass Helpers (zero regexes, zero Set/Map) ---

function astChildren(node) {
  return Array.isArray(node?.children) ? node.children : [];
}

function extractFlowName(node) {
  if (!node || typeof node !== "object") return "";
  if (typeof node.name === "string" && node.name.trim().length > 0) return node.name.trim();
  if (typeof node.value !== "string") return "";
  let s = node.value.trim();
  if (s.startsWith("pure ")) s = s.slice(5).trim();
  if (s.startsWith("flow ")) s = s.slice(5).trim();
  if (s.startsWith("fn ")) s = s.slice(3).trim();
  // Cut at '(' or '<' or whitespace
  let end = s.length;
  for (let i = 0; i < s.length; i++) {
    const ch = s.charAt(i);
    if (ch === "(" || ch === "<" || ch === " " || ch === "\t" || ch === ":") {
      end = i;
      break;
    }
  }
  return s.slice(0, end).trim();
}

function extractParamSpec(paramNode) {
  const raw = typeof paramNode?.value === "string" ? paramNode.value.trim() : "";
  const colon = raw.indexOf(":");
  const left = (colon >= 0 ? raw.slice(0, colon) : raw).trim();
  const right = (colon >= 0 ? raw.slice(colon + 1) : (typeof paramNode?.type === "string" ? paramNode.type : "")).trim();

  let convention = CONVENTION.READ;
  let name = left;
  if (typeof paramNode?.convention === "string" || typeof paramNode?.convention === "number") {
    convention = parseConvention(paramNode.convention);
  } else {
    const sp = left.indexOf(" ");
    if (sp > 0) {
      const prefix = left.slice(0, sp).trim();
      const parsed = parseConvention(prefix);
      if (parsed > 0) {
        convention = parsed;
        name = left.slice(sp + 1).trim();
      }
    }
  }
  return { name, type: right, convention };
}

function extractBindingType(node) {
  const raw = typeof node?.value === "string" ? node.value.trim() : "";
  const colon = raw.indexOf(":");
  if (colon >= 0) {
    const name = raw.slice(0, colon).trim();
    const ty = raw.slice(colon + 1).trim();
    return { name, type: ty };
  }
  return { name: raw, type: typeof node?.type === "string" ? node.type.trim() : "" };
}

function extractArgConvention(argNode) {
  if (!argNode || typeof argNode !== "object") return CONVENTION.READ;
  if (argNode.convention !== undefined) return parseConvention(argNode.convention);
  if (typeof argNode.value === "string") {
    const s = argNode.value.trim();
    if (s.startsWith("mut ")) return CONVENTION.WRITE;
    if (s.startsWith("write ")) return CONVENTION.WRITE;
    if (s.startsWith("move ")) return CONVENTION.MOVE;
    if (s.startsWith("own ")) return CONVENTION.MOVE;
    if (s.startsWith("read ")) return CONVENTION.READ;
    if (s.startsWith("view ")) return CONVENTION.READ;
  }
  return CONVENTION.READ;
}

function makeDiag(code, name, node, file, message, suggestedFix) {
  return {
    code,
    name,
    severity: "error",
    message,
    location: node?.location ?? { file, line: 1, column: 1 },
    suggestedFix,
  };
}

/**
 * Compiler AST pass wired into pipeline.mjs and direct-gir-provenance/host/index.mjs.
 * Checks:
 *  1. Unified tiered method resolution (refusing same-tier ambiguity).
 *  2. Call ABI arity & read/write/move convention checks for resolved local/method calls.
 *  3. Optional post-link call ABI verification when options.postLink is supplied.
 */
export function checkMethodResolutionAndCallAbi(ast, file = "input.fungi", options = {}) {
  const policy = loadMethodCallAbiPolicy();
  const diagnostics = [];

  if (!ast || typeof ast !== "object") {
    return diagnostics;
  }

  const extraCandidates = Array.isArray(options?.methodTable) ? options.methodTable : [];
  const requireMethodResolution = options?.requireMethodResolution === true;
  const declaredFlows = dict();
  const declaredFlowCounts = dict();
  const localMethodCandidates = [];

  // Pass 1: collect top-level flow declarations and Owner.member companion declarations
  const topStack = [ast];
  const seen1 = new WeakSet();
  let steps1 = 0;
  while (topStack.length > 0 && steps1 < MAX_AST_NODES) {
    steps1 += 1;
    const node = topStack.pop();
    if (!node || typeof node !== "object" || seen1.has(node)) continue;
    seen1.add(node);
    const kids = astChildren(node);

    if (FLOW_KINDS.includes(node.kind)) {
      const name = extractFlowName(node);
      if (name.length > 0) {
        const params = [];
        for (let i = 0; i < kids.length; i++) {
          if (kids[i]?.kind === "paramDecl") {
            params.push(extractParamSpec(kids[i]));
          }
        }
        const returnType = typeof node.returnType === "string" ? node.returnType.trim() : "";
        const dot = name.indexOf(".");
        if (dot > 0 && dot < name.length - 1) {
          const owner = name.slice(0, dot).trim();
          const member = name.slice(dot + 1).trim();
          localMethodCandidates.push({
            tier: METHOD_TIER.COMPANION,
            owner,
            member,
            target: name,
            params,
            returnType,
          });
        } else {
          declaredFlowCounts[name] = (declaredFlowCounts[name] || 0) + 1;
          declaredFlows[name] = { name, params, returnType, node };
        }
      }
      // Do not descend into nested fnDecl for top-level module flow table
      continue;
    }

    for (let i = kids.length - 1; i >= 0; i--) {
      topStack.push(kids[i]);
    }
  }

  const allMethodCandidates = localMethodCandidates.concat(extraCandidates);

  // Pass 2: walk AST with lexical receiver-type tracking and verify calls
  const rootEnv = { parent: undefined, types: dict() };
  const walkStack = [{ node: ast, env: rootEnv }];
  const seen2 = new WeakSet();
  let steps2 = 0;

  while (walkStack.length > 0 && steps2 < MAX_AST_NODES) {
    steps2 += 1;
    const item = walkStack.pop();
    const node = item.node;
    if (!node || typeof node !== "object" || seen2.has(node)) continue;
    seen2.add(node);

    let env = item.env;
    const kids = astChildren(node);

    if (FLOW_KINDS.includes(node.kind) || node.kind === "block" || node.kind === "matchArm") {
      env = { parent: env, types: dict() };
    }

    if (node.kind === "paramDecl") {
      const p = extractParamSpec(node);
      if (p.name.length > 0 && p.type.length > 0) env.types[p.name] = p.type;
    } else if (node.kind === "letDecl" || node.kind === "mutDecl" || node.kind === "readonlyDecl") {
      const b = extractBindingType(node);
      if (b.name.length > 0 && b.type.length > 0) env.types[b.name] = b.type;
    }

    const lookupType = name => {
      for (let e = env; e !== undefined; e = e.parent) {
        if (Object.hasOwn(e.types, name)) return e.types[name];
      }
      return "";
    };

    if (node.kind === "callExpr" && typeof node.value === "string" && !node.value.startsWith("#")) {
      if (node.callStyle === "method") {
        const receiverNode = kids[0];
        const member = node.value.trim();
        let receiverHead = "";
        if (receiverNode?.kind === "identifier" && typeof receiverNode.value === "string") {
          const id = receiverNode.value.trim();
          const boundTy = lookupType(id);
          if (boundTy.length > 0) {
            receiverHead = boundTy;
          } else if (id.length > 0 && id.charAt(0) >= "A" && id.charAt(0) <= "Z") {
            receiverHead = id;
          }
        }

        if (allMethodCandidates.length > 0 || requireMethodResolution) {
          const res = resolveMethodK3({
            receiverHead,
            member,
            candidates: allMethodCandidates,
          });
          if (res.reason === "AMBIGUOUS_METHOD") {
            diagnostics.push(makeDiag(
              "FUNGI-METHOD-001",
              "AMBIGUOUS_METHOD",
              node,
              file,
              "Method call '." + member + "' on '" + (normalizeHead(receiverHead) || "unknown") + "' is ambiguous in tier " + res.tierName + " (" + res.ambiguousTargets.join(", ") + ").",
              "Disambiguate the receiver or remove duplicate same-tier method candidates."
            ));
          } else if (res.reason === "PENDING_RECEIVER" && requireMethodResolution) {
            diagnostics.push(makeDiag(
              "FUNGI-METHOD-002",
              "UNRESOLVED_METHOD_RECEIVER",
              node,
              file,
              "Method call '." + member + "' has an unresolved receiver head (K3 UNKNOWN); production emission withheld.",
              "Annotate the receiver type before calling '." + member + "'."
            ));
          } else if (res.reason === "MISSING_METHOD" && requireMethodResolution) {
            diagnostics.push(makeDiag(
              "FUNGI-METHOD-003",
              "UNRESOLVED_METHOD",
              node,
              file,
              "Method '." + member + "' is not resolved in any precedence tier for receiver '" + normalizeHead(receiverHead) + "'.",
              "Declare or import a unique method implementation for this receiver."
            ));
          } else if (res.verdict === 1 && res.chosen && Array.isArray(res.chosen.params)) {
            const callArgs = kids.slice(1);
            const arityV = policy.mcaCallArityK3(callArgs.length, res.chosen.params.length, MAX_PARAMS);
            if (!allowed(arityV)) {
              diagnostics.push(makeDiag(
                "FUNGI-LINK-001",
                "CALL_ABI_ARITY_MISMATCH",
                node,
                file,
                "Method call '." + member + "' passes " + callArgs.length + " argument(s), but callee '" + String(res.chosen.target ?? member) + "' expects " + res.chosen.params.length + ".",
                "Pass the exact parameter count declared by the callee."
              ));
            } else {
              for (let j = 0; j < callArgs.length; j++) {
                const callerConv = extractArgConvention(callArgs[j]);
                const calleeConv = parseConvention(res.chosen.params[j]?.convention ?? CONVENTION.READ);
                const cv = policy.mcaParamConventionK3(callerConv, calleeConv);
                if (!allowed(cv)) {
                  diagnostics.push(makeDiag(
                    "FUNGI-LINK-002",
                    "CALL_ABI_CONVENTION_MISMATCH",
                    callArgs[j] ?? node,
                    file,
                    "Method call '." + member + "' argument " + j + " violates callee ownership convention (caller=" + callerConv + ", callee=" + calleeConv + ").",
                    "Match the callee's read/write/move ownership convention."
                  ));
                }
              }
            }
          }
        }
      } else {
        // Direct call against uniquely declared module flow
        const rawName = node.value.startsWith("step:") ? node.value.slice(5) : node.value;
        const name = rawName.trim();
        if (declaredFlowCounts[name] === 1) {
          const callee = declaredFlows[name];
          const arityV = policy.mcaCallArityK3(kids.length, callee.params.length, MAX_PARAMS);
          if (!allowed(arityV)) {
            diagnostics.push(makeDiag(
              "FUNGI-LINK-001",
              "CALL_ABI_ARITY_MISMATCH",
              node,
              file,
              "Call to '" + name + "' passes " + kids.length + " argument(s), but callee expects " + callee.params.length + ".",
              "Pass the exact parameter count declared by '" + name + "'."
            ));
          } else {
            for (let j = 0; j < kids.length; j++) {
              const callerConv = extractArgConvention(kids[j]);
              const calleeConv = parseConvention(callee.params[j]?.convention ?? CONVENTION.READ);
              const cv = policy.mcaParamConventionK3(callerConv, calleeConv);
              if (!allowed(cv)) {
                diagnostics.push(makeDiag(
                  "FUNGI-LINK-002",
                  "CALL_ABI_CONVENTION_MISMATCH",
                  kids[j] ?? node,
                  file,
                  "Call to '" + name + "' argument " + j + " violates callee ownership convention (caller=" + callerConv + ", callee=" + calleeConv + ").",
                  "Match the callee's read/write/move ownership convention."
                ));
              }
            }
          }
        }
      }
    }

    for (let i = kids.length - 1; i >= 0; i--) {
      walkStack.push({ node: kids[i], env });
    }
  }

  // Optional post-link call ABI check when caller supplies linked module metadata
  if (options?.postLink && typeof options.postLink === "object") {
    const postLinkRes = verifyPostLinkCallAbiK3(options.postLink);
    if (!allowed(postLinkRes.exitVerdict)) {
      diagnostics.push(makeDiag(
        "FUNGI-LINK-004",
        "POST_LINK_CALL_ABI_REFUSED",
        ast,
        file,
        "Post-link call ABI verification refused production link (verdict=" + postLinkRes.verdict + "): " + postLinkRes.failures.join("; "),
        "Ensure every linked call matches its callee's arity, read/write/move ownership convention, and return type."
      ));
    }
  }

  return diagnostics;
}
