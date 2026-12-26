// RD-3579: Fresh final authority verification for the real memory callers.
import {
  K3_ACL_CALLER_PINS,
  loadPinnedZeroImportWasm,
  createMemoryAclCaller,
  scrubBytes,
} from "./k3-acl-caller.mjs";

const ACL_URL = new URL("../../core/k3-acl/wasm/k3_acl.wasm", import.meta.url);
const CALLER_URL = new URL("../wasm/k3_acl_caller_gate.wasm", import.meta.url);
const FINAL_URL = new URL("../wasm/k3_acl_final_authority.wasm", import.meta.url);

export const K3_ACL_FINAL_AUTHORITY_PIN = Object.freeze({
  bytes: 467,
  sha256: "ce67a9117cdb89d80b71abc45795986cada113675958691060991015b1809c5c",
  imports: 0,
});

const REASONS = Object.freeze({
  0: "WASM_UNVERIFIED_UNKNOWN",
  1: "ADMITTED",
  2: "CACHED_AUTH_DENY",
  3: "ACL_UNAVAILABLE_UNKNOWN",
  4: "ACL_ABSENT_GRANT_DENY",
  5: "ACL_AMBIGUOUS_GRANT_UNKNOWN",
  6: "EFFECT_AUTH_DENY",
  7: "EFFECT_AUTH_UNKNOWN",
  8: "MEMORY_CUSTODY_DENY",
  9: "MEMORY_CUSTODY_UNKNOWN",
  10: "AUTHORITY_INCONSISTENT_UNKNOWN",
});

function k3(v) {
  if (v === 1 || v === 0 || v === -1) return v;
  return 99;
}

function scrubPolicy(policy) {
  if (policy && policy.memory instanceof WebAssembly.Memory) {
    new Uint8Array(policy.memory.buffer).fill(0);
  }
}

function loadFreshPolicies() {
  return [
    loadPinnedZeroImportWasm(ACL_URL, K3_ACL_CALLER_PINS.k3Acl.bytes, K3_ACL_CALLER_PINS.k3Acl.sha256),
    loadPinnedZeroImportWasm(CALLER_URL, K3_ACL_CALLER_PINS.callerGate.bytes, K3_ACL_CALLER_PINS.callerGate.sha256),
    loadPinnedZeroImportWasm(FINAL_URL, K3_ACL_FINAL_AUTHORITY_PIN.bytes, K3_ACL_FINAL_AUTHORITY_PIN.sha256),
  ];
}

function release(policies) {
  for (const policy of policies) scrubPolicy(policy);
}

export function verifyFreshCustodyWasm(url, size, sha256) {
  const policy = loadPinnedZeroImportWasm(url, size, sha256);
  if (!policy) return 0;
  scrubPolicy(policy);
  return 1;
}

function withheld(code) {
  return Object.freeze({
    verdict: 0,
    exit: 0,
    admitted: false,
    entitlement: 0,
    permission: 0,
    aclSourceVerdict: 0,
    custodyVerdict: 0,
    effectCount: 0,
    reasonCode: code,
    reason: REASONS[code],
  });
}

// Returns a decision only. The real caller owns execution of the effect.
export function evaluateFreshMemoryAclAuthority(request, custodyCheck) {
  let scratch;
  let policies = [];
  let rechecked = [];
  try {
    if (!request || typeof request !== "object") return withheld(3);
    scratch = request.scratchBuffer;
    const principal = request.principal;
    const resource = request.resource;
    const action = request.action;
    const aclSource = request.aclSource;
    const effectAuth = request.effectAuth;
    const cachedAuth = request.cachedAuth;
    const memoryCustodyVerdict = request.memoryCustodyVerdict;

    policies = loadFreshPolicies();
    if (!policies[0] || !policies[1] || !policies[2]) return withheld(0);
    if (typeof custodyCheck !== "function" || custodyCheck() !== 1) return withheld(0);

    let conflictingEvidence = false;
    const observedSource = typeof aclSource === "function"
      ? (p, r, a) => {
          const raw = aclSource(p, r, a);
          if (!raw || typeof raw !== "object") return raw;
          // Two representations of the grant are ambiguous; never choose one.
          if (Object.hasOwn(raw, "entries") && Object.hasOwn(raw, "grant")) {
            conflictingEvidence = true;
            return undefined;
          }
          return raw;
        }
      : aclSource;

    const decision = createMemoryAclCaller({
      k3AclGate: policies[0],
      callerGate: policies[1],
    }).evaluateMemoryAclAccess({
      principal,
      resource,
      action,
      aclSource: observedSource,
      effectAuth,
      cachedAuth,
      memoryCustodyVerdict,
    });

    // The ACL provider may have changed policy files during this call.
    rechecked = loadFreshPolicies();
    if (!rechecked[0] || !rechecked[1] || !rechecked[2]) return withheld(0);
    if (custodyCheck() !== 1) return withheld(0);

    const cachedFlag = cachedAuth === 0 || cachedAuth === false || cachedAuth === undefined ? 0 : 1;
    const finalPolicy = rechecked[2];
    const code = finalPolicy.k3FinalAuthorityReason(
      1,
      cachedFlag,
      conflictingEvidence ? 0 : k3(decision.aclSourceVerdict),
      k3(decision.entitlement),
      k3(effectAuth),
      k3(decision.permission),
      k3(memoryCustodyVerdict),
      k3(decision.verdict),
      Number.isInteger(decision.reasonCode) ? decision.reasonCode : 0,
    );
    const verdict = finalPolicy.k3FinalAuthorityVerdict(code);
    if (!Object.hasOwn(REASONS, code)) return withheld(0);
    if (verdict !== 1 && verdict !== 0 && verdict !== -1) return withheld(0);
    if (code === 0) return withheld(0);
    const admitted = verdict === 1 && code === 1 && decision.admitted === true;
    if (verdict === 1 && !admitted) return withheld(10);
    return Object.freeze({
      ...decision,
      verdict,
      exit: verdict,
      admitted,
      effectCount: 0,
      reasonCode: code,
      reason: REASONS[code],
    });
  } catch {
    return withheld(3);
  } finally {
    scrubBytes(scratch);
    release(policies);
    release(rechecked);
  }
}

export function isFreshMemoryAclAdmission(decision) {
  return Boolean(decision) &&
    decision.verdict === 1 &&
    decision.exit === 1 &&
    decision.admitted === true &&
    decision.reasonCode === 1 &&
    decision.entitlement === 1 &&
    decision.permission === 1 &&
    decision.aclSourceVerdict === 1 &&
    decision.custodyVerdict === 1;
}

export function recordFreshMemoryAclEffect(decision) {
  return Object.freeze({...decision, effectCount: 1});
}
