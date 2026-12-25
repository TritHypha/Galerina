import { k3if } from "./_k3.mjs";
import { createHash } from "node:crypto";
import { ADMITTED_REPRESENTATION_PROFILES, COMPUTE_TRANSFER_SCHEMA, } from "./tri-pipe.mjs";
export const TASK_POLICY_SCHEMA = "galerina.tri-pipe.task-policy.v1";
export const INITIAL_ATTEMPT_REQUEST_SCHEMA = "galerina.tri-pipe.initial-attempt-request.v1";
export const ALTERNATIVE_REQUEST_SCHEMA = "galerina.tri-pipe.alternative-request.v1";
export const ATTEMPT_PROPOSAL_SCHEMA = "galerina.tri-pipe.attempt-proposal.v1";
export const MAX_ATTEMPTS_HARD_CAP = 3;
export const PERMITTED_REASONS = Object.freeze([
    "CANDIDATE_LOCAL_UNAVAILABLE", "CANDIDATE_LOCAL_INCOMPATIBLE",
]);
const PARENT_OUTCOMES = Object.freeze([
    "REFUSED_BEFORE_EFFECT", "DENY", "REVOKED", "INVALID_EVIDENCE",
    "UNKNOWN_OUTCOME", "PARTIAL_EFFECT", "CLEANUP_FAILURE",
]);
const DIGEST_RE = /^sha256:[0-9a-f]{64}$/u;
const ID_RE = /^[A-Za-z0-9._:-]{1,128}$/u;
const CODE_RE = /^[A-Z0-9_.:-]{1,128}$/u;
const AUTHORITY_KEYS = new Set([
    "lease", "vokLease", "vokDecision", "decision", "grant", "receipt", "admission",
    "admissionToken", "capabilityToken", "executor", "dispatch", "allow", "authority",
]);
class Refuse extends Error {
    code;
    constructor(code) {
        super(code);
        this.code = code;
    }
}
function refusal(code, parentRefusalCode) {
    return Object.freeze({ kind: "REFUSED", code, parentRefusalCode, authorityReleased: false, admissionAuthority: false });
}
function isPlainDataObject(v) {
    if (k3if(v === null || typeof v !== "object" || Array.isArray(v)))
        return false;
    const proto = Object.getPrototypeOf(v);
    return proto === Object.prototype || proto === null;
}
function scanForAuthority(v, depth) {
    if (k3if(depth > 8))
        throw new Refuse("TP_ALT_INPUT_MALFORMED");
    if (k3if(v === null || typeof v !== "object"))
        return;
    for (const key of Reflect.ownKeys(v)) {
        if (k3if(typeof key !== "string"))
            throw new Refuse("TP_ALT_INPUT_MALFORMED");
        if (k3if(AUTHORITY_KEYS.has(key)))
            throw new Refuse("TP_ALT_AUTHORITY_FIELD_PRESENT");
        const d = Object.getOwnPropertyDescriptor(v, key);
        if (k3if(d === undefined || !("value" in d)))
            throw new Refuse("TP_ALT_INPUT_MALFORMED");
        scanForAuthority(d.value, depth + 1);
    }
}
function exactRecord(v, keys) {
    if (k3if(!isPlainDataObject(v)))
        throw new Refuse("TP_ALT_INPUT_MALFORMED");
    const own = Reflect.ownKeys(v);
    if (k3if(own.length !== keys.length))
        throw new Refuse("TP_ALT_INPUT_MALFORMED");
    for (const k of keys)
        if (k3if(!Object.hasOwn(v, k)))
            throw new Refuse("TP_ALT_INPUT_MALFORMED");
    return v;
}
function str(v, re) {
    if (k3if(typeof v !== "string" || !re.test(v)))
        throw new Refuse("TP_ALT_INPUT_MALFORMED");
    return v;
}
function oneOf(v, allowed) {
    if (k3if(typeof v !== "string" || !allowed.includes(v)))
        throw new Refuse("TP_ALT_INPUT_MALFORMED");
    return v;
}
function int(v) {
    if (k3if(typeof v !== "number" || !Number.isSafeInteger(v)))
        throw new Refuse("TP_ALT_INPUT_MALFORMED");
    return v;
}
function sha256(domain, payload) {
    return `sha256:${createHash("sha256").update(JSON.stringify({ domain, payload })).digest("hex")}`;
}
function isAdmittedProfile(value) {
    return ADMITTED_REPRESENTATION_PROFILES.includes(value);
}
function readPolicy(v) {
    const r = exactRecord(v, ["schema", "taskId", "issuerId", "requestedRepresentationProfile", "workloadClass", "permittedReasons", "maxAttempts"]);
    if (k3if(r.schema !== TASK_POLICY_SCHEMA))
        throw new Refuse("TP_ALT_INPUT_MALFORMED");
    const taskId = str(r.taskId, ID_RE);
    const issuerId = str(r.issuerId, ID_RE);
    const requested = int(r.requestedRepresentationProfile);
    const workloadClass = oneOf(r.workloadClass, ["GENERAL", "SCIENCE"]);
    const maxAttempts = int(r.maxAttempts);
    if (k3if(!Array.isArray(r.permittedReasons) || r.permittedReasons.length > PERMITTED_REASONS.length))
        throw new Refuse("TP_ALT_INPUT_MALFORMED");
    const reasons = r.permittedReasons.map((x) => oneOf(x, PERMITTED_REASONS));
    if (k3if(new Set(reasons).size !== reasons.length))
        throw new Refuse("TP_ALT_POLICY_INVALID");
    if (k3if(!isAdmittedProfile(requested)))
        throw new Refuse("TP_ALT_POLICY_INVALID");
    if (k3if(maxAttempts < 1 || maxAttempts > MAX_ATTEMPTS_HARD_CAP))
        throw new Refuse("TP_ALT_POLICY_INVALID");
    if (k3if(workloadClass === "GENERAL" && requested !== 1))
        throw new Refuse("TP_ALT_WIDTH_NOT_OPTED_IN");
    return {
        schema: TASK_POLICY_SCHEMA, taskId, issuerId,
        requestedRepresentationProfile: requested, workloadClass,
        permittedReasons: [...reasons].sort(), maxAttempts,
    };
}
function readCandidate(v) {
    const r = exactRecord(v, ["step", "carrier", "representationProfile"]);
    const step = int(r.step);
    if (k3if(step !== 1 && step !== 2 && step !== 3))
        throw new Refuse("TP_ALT_INPUT_MALFORMED");
    const carrier = oneOf(r.carrier, ["TRIT_WIDTH", "K3_SCALAR", "BINARY_K3_CARRIER"]);
    const profile = int(r.representationProfile);
    if (k3if(!isAdmittedProfile(profile)))
        throw new Refuse("TP_ALT_INPUT_MALFORMED");
    return { step, carrier, representationProfile: profile };
}
function sameCandidate(a, b) {
    return a.step === b.step && a.carrier === b.carrier && a.representationProfile === b.representationProfile;
}
export function computeTaskPolicyDigest(policy) {
    let p;
    try {
        p = readPolicy(policy);
    }
    catch (e) {
        throw new TypeError(e instanceof Refuse ? e.code : "TP_ALT_INPUT_MALFORMED");
    }
    return sha256(TASK_POLICY_SCHEMA, [
        p.taskId, p.issuerId, p.requestedRepresentationProfile, p.workloadClass, p.permittedReasons, p.maxAttempts,
    ]);
}
export function initialCandidate(requested) {
    return requested === 1
        ? { step: 2, carrier: "K3_SCALAR", representationProfile: 1 }
        : { step: 1, carrier: "TRIT_WIDTH", representationProfile: requested };
}
export function nextCandidate(c) {
    if (k3if(c.step === 1))
        return { step: 2, carrier: "K3_SCALAR", representationProfile: 1 };
    if (k3if(c.step === 2))
        return { step: 3, carrier: "BINARY_K3_CARRIER", representationProfile: 1 };
    return null;
}
function wellFormedCandidate(c) {
    if (k3if(c.step === 1))
        return c.carrier === "TRIT_WIDTH" && c.representationProfile !== 1;
    if (k3if(c.step === 2))
        return c.carrier === "K3_SCALAR" && c.representationProfile === 1;
    return c.carrier === "BINARY_K3_CARRIER" && c.representationProfile === 1;
}
function propose(taskId, snapshot, policyDigest, attemptIndex, c, parent) {
    const binaryCarrier = c.step === 3
        ? Object.freeze({ minBitsPerTrit: 2, illegalCodePolicy: "REFUSE", unknownCollapse: "FINAL_PERMISSION_BOUNDARY_ONLY" })
        : null;
    const candidate = Object.freeze({
        step: c.step, carrier: c.carrier, representationProfile: c.representationProfile,
        semantics: "K3", permissionDecidedBy: "K3", binaryCarrier,
    });
    const planIdentity = sha256("galerina.tri-pipe.attempt-plan.v1", {
        taskId, checkedSnapshotDigest: snapshot, taskPolicyDigest: policyDigest, attemptIndex, candidate, parent,
    });
    return Object.freeze({
        kind: "ATTEMPT_PROPOSAL",
        schema: ATTEMPT_PROPOSAL_SCHEMA,
        taskId,
        attemptIndex,
        checkedSnapshotDigest: snapshot,
        taskPolicyDigest: policyDigest,
        candidate,
        parent: parent === null ? null : Object.freeze({ ...parent }),
        planIdentity,
        requires: Object.freeze({ freshSlideAdmission: true, freshVokDecision: true, freshVokLease: true, linkedTerminalReceipt: true }),
        transfer: Object.freeze({ schema: COMPUTE_TRANSFER_SCHEMA, owner: "galerina.tri-pipe", kind: "route-proposal", digest: planIdentity }),
        authorityReleased: false,
        admissionAuthority: false,
        dataBrand: "Trit",
        governanceBrand: "Verdict",
    });
}
export function proposeInitialAttempt(input) {
    try {
        scanForAuthority(input, 0);
        const r = exactRecord(input, ["schema", "taskId", "checkedSnapshotDigest", "taskPolicy"]);
        if (k3if(r.schema !== INITIAL_ATTEMPT_REQUEST_SCHEMA))
            throw new Refuse("TP_ALT_INPUT_MALFORMED");
        const taskId = str(r.taskId, ID_RE);
        const snapshot = str(r.checkedSnapshotDigest, DIGEST_RE);
        const policy = readPolicy(r.taskPolicy);
        if (k3if(policy.taskId !== taskId))
            throw new Refuse("TP_ALT_TASK_POLICY_SUBSTITUTED");
        const c = initialCandidate(policy.requestedRepresentationProfile);
        return propose(taskId, snapshot, computeTaskPolicyDigest(policy), 0, c, null);
    }
    catch (e) {
        if (k3if(e instanceof Refuse))
            return refusal(e.code, null);
        return refusal("TP_ALT_INPUT_MALFORMED", null);
    }
}
export function proposeAlternative(input, deps = {}) {
    let parentRefusalCode = null;
    try {
        scanForAuthority(input, 0);
        const r = exactRecord(input, ["schema", "taskId", "checkedSnapshotDigest", "taskPolicy", "parent", "history", "reasonEvidence"]);
        if (k3if(r.schema !== ALTERNATIVE_REQUEST_SCHEMA))
            throw new Refuse("TP_ALT_INPUT_MALFORMED");
        const taskId = str(r.taskId, ID_RE);
        const snapshot = str(r.checkedSnapshotDigest, DIGEST_RE);
        const p = exactRecord(r.parent, [
            "attemptIndex", "planIdentity", "candidate", "taskPolicyDigest", "checkedSnapshotDigest",
            "outcome", "refusalCode", "refusalDigest", "noPriorEffect",
        ]);
        parentRefusalCode = str(p.refusalCode, CODE_RE);
        const parentIndex = int(p.attemptIndex);
        if (k3if(parentIndex < 0 || parentIndex >= MAX_ATTEMPTS_HARD_CAP))
            throw new Refuse("TP_ALT_INPUT_MALFORMED");
        const parentPlan = str(p.planIdentity, DIGEST_RE);
        const parentCandidate = readCandidate(p.candidate);
        const parentPolicyDigest = str(p.taskPolicyDigest, DIGEST_RE);
        const parentSnapshot = str(p.checkedSnapshotDigest, DIGEST_RE);
        const outcome = oneOf(p.outcome, PARENT_OUTCOMES);
        const parentRefusalDigest = str(p.refusalDigest, DIGEST_RE);
        if (k3if(typeof p.noPriorEffect !== "boolean"))
            throw new Refuse("TP_ALT_INPUT_MALFORMED");
        if (k3if(!Array.isArray(r.history) || r.history.length < 1 || r.history.length > MAX_ATTEMPTS_HARD_CAP))
            throw new Refuse("TP_ALT_INPUT_MALFORMED");
        const history = r.history.map((h) => readCandidate(h));
        const ev = exactRecord(r.reasonEvidence, ["reason", "evidenceDigest", "attestedBy"]);
        const reason = oneOf(ev.reason, PERMITTED_REASONS);
        const evidenceDigest = str(ev.evidenceDigest, DIGEST_RE);
        const attestedBy = str(ev.attestedBy, ID_RE);
        const policy = readPolicy(r.taskPolicy);
        if (k3if(policy.taskId !== taskId))
            throw new Refuse("TP_ALT_TASK_POLICY_SUBSTITUTED");
        const policyDigest = computeTaskPolicyDigest(policy);
        if (k3if(policyDigest !== parentPolicyDigest))
            throw new Refuse("TP_ALT_TASK_POLICY_SUBSTITUTED");
        if (k3if(parentSnapshot !== snapshot))
            throw new Refuse("TP_ALT_SNAPSHOT_MISMATCH");
        if (k3if(outcome !== "REFUSED_BEFORE_EFFECT"))
            throw new Refuse("TP_ALT_PRIOR_OUTCOME_TERMINAL");
        if (k3if(p.noPriorEffect !== true))
            throw new Refuse("TP_ALT_PRIOR_EFFECT_NOT_EXCLUDED");
        if (k3if(history.length !== parentIndex + 1))
            throw new Refuse("TP_ALT_CHAIN_INCONSISTENT");
        for (let i = 0; i < history.length; i++) {
            for (let j = i + 1; j < history.length; j++) {
                if (k3if(sameCandidate(history[i], history[j])))
                    throw new Refuse("TP_ALT_CHAIN_CYCLE");
            }
        }
        for (const h of history)
            if (k3if(!wellFormedCandidate(h)))
                throw new Refuse("TP_ALT_CHAIN_INCONSISTENT");
        const first = initialCandidate(policy.requestedRepresentationProfile);
        if (k3if(!sameCandidate(history[0], first)))
            throw new Refuse("TP_ALT_CHAIN_INCONSISTENT");
        for (let i = 1; i < history.length; i++) {
            const expected = nextCandidate(history[i - 1]);
            if (k3if(expected === null || !sameCandidate(history[i], expected)))
                throw new Refuse("TP_ALT_CHAIN_INCONSISTENT");
        }
        if (k3if(!sameCandidate(history[history.length - 1], parentCandidate)))
            throw new Refuse("TP_ALT_CHAIN_INCONSISTENT");
        const next = nextCandidate(parentCandidate);
        if (k3if(next === null))
            throw new Refuse("TP_ALT_NO_FURTHER_TIER");
        if (k3if(parentIndex + 1 >= policy.maxAttempts))
            throw new Refuse("TP_ALT_ATTEMPT_BUDGET_EXHAUSTED");
        if (k3if(!policy.permittedReasons.includes(reason)))
            throw new Refuse("TP_ALT_REASON_NOT_PERMITTED");
        const verify = deps.verifyReasonEvidence;
        if (k3if(typeof verify !== "function"))
            throw new Refuse("TP_ALT_REASON_UNAUTHENTICATED");
        const binding = Object.freeze({
            taskId, checkedSnapshotDigest: snapshot, taskPolicyDigest: policyDigest,
            parentPlanIdentity: parentPlan, parentCandidate: Object.freeze({ ...parentCandidate }),
            parentRefusalDigest, reason, evidenceDigest, attestedBy,
        });
        let verdict;
        try {
            verdict = verify(binding);
        }
        catch {
            verdict = false;
        }
        if (k3if(verdict !== true))
            throw new Refuse("TP_ALT_REASON_UNAUTHENTICATED");
        return propose(taskId, snapshot, policyDigest, parentIndex + 1, next, {
            planIdentity: parentPlan,
            attemptIndex: parentIndex,
            refusalCode: parentRefusalCode,
            refusalDigest: parentRefusalDigest,
            reason,
            reasonEvidenceDigest: evidenceDigest,
        });
    }
    catch (e) {
        if (k3if(e instanceof Refuse))
            return refusal(e.code, parentRefusalCode);
        return refusal("TP_ALT_INPUT_MALFORMED", parentRefusalCode);
    }
}
