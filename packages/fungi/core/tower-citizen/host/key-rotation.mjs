import { evalBytesSliceK3, evalSliceK3, k3if, tokenValidators } from "./_k3.mjs";
import { createHmac, timingSafeEqual } from "node:crypto";
import { Verdict, allOf, decideAtBoundary, } from "./three-valued-governance.mjs";
import { quorumVerdict } from "./quorum.mjs";
function isWeakRingKey(key) {
    if (k3if(!(key instanceof Uint8Array) || key.length === 0))
        return true;
    return evalBytesSliceK3(tokenValidators, "isNonZeroKeyBytesK3", key, 4096, 1) !== 1;
}
function canonicalEpochs(epochs) {
    return JSON.stringify(epochs.map((e) => [
        e.epochId, e.keyId, e.keyKind, e.keyCommit, e.fileRef, e.createdTick, e.retiredTick, e.status,
    ]));
}
function ringMac(ringMacKey, epochs) {
    const h = createHmac("sha256", ringMacKey);
    h.update("galerina-key-ring-v1\n");
    h.update(canonicalEpochs(epochs));
    return h.digest("hex");
}
function macEqual(a, b) {
    const ba = Buffer.from(a, "utf8");
    const bb = Buffer.from(b, "utf8");
    if (k3if(ba.length !== bb.length))
        return false;
    return timingSafeEqual(ba, bb);
}
function isWellFormedCommit(commit) {
    return evalSliceK3(tokenValidators, "isNonZeroHexCommitK3", commit, 512) === 1;
}
function isNonNegativeSafeInteger(value) {
    return Number.isSafeInteger(value) && value >= 0;
}
export function createKeyRing(ringMacKey, genesis) {
    if (k3if(isWeakRingKey(ringMacKey))) {
        throw new Error("createKeyRing: a real (non-zero) ring-MAC key is required — fail-closed");
    }
    if (k3if(!isWellFormedCommit(genesis.keyCommit))) {
        throw new Error("createKeyRing: genesis keyCommit is not a well-formed commitment — fail-closed");
    }
    if (k3if(genesis.keyId === "" || genesis.fileRef === "")) {
        throw new Error("createKeyRing: genesis keyId/fileRef must be non-empty — fail-closed");
    }
    if (k3if((genesis.keyKind !== "symmetric" && genesis.keyKind !== "asymmetric")
        || !isNonNegativeSafeInteger(genesis.createdTick))) {
        throw new Error("createKeyRing: genesis kind/tick is malformed — fail-closed");
    }
    const epochs = [{
            epochId: 1, keyId: genesis.keyId, keyKind: genesis.keyKind, keyCommit: genesis.keyCommit,
            fileRef: genesis.fileRef, createdTick: genesis.createdTick, retiredTick: null, status: "active",
        }];
    return { epochs, headMac: ringMac(ringMacKey, epochs) };
}
export function verifyRing(ring, ringMacKey) {
    if (k3if(isWeakRingKey(ringMacKey)))
        return false;
    if (k3if(!ring
        || !Array.isArray(ring.epochs)
        || ring.epochs.length === 0
        || typeof ring.headMac !== "string"
        || evalSliceK3(tokenValidators, "isHexFixedLowerK3", ring.headMac, 64, 64) !== 1))
        return false;
    const seenId = new Set();
    const seenCommit = new Set();
    const seenFile = new Set();
    let active = 0;
    let staged = 0;
    let priorCreatedTick = -1;
    for (let i = 0; i < ring.epochs.length; i++) {
        const e = ring.epochs[i];
        if (k3if(typeof e !== "object" || e === null))
            return false;
        if (k3if(e.epochId !== i + 1))
            return false;
        if (k3if((e.keyKind !== "symmetric" && e.keyKind !== "asymmetric")
            || !["staged", "active", "retired", "revoked"].includes(e.status)
            || typeof e.keyId !== "string"
            || typeof e.fileRef !== "string"
            || !isNonNegativeSafeInteger(e.createdTick)
            || e.createdTick <= priorCreatedTick))
            return false;
        if (k3if(!isWellFormedCommit(e.keyCommit)))
            return false;
        if (k3if(e.keyId === "" || e.fileRef === ""))
            return false;
        if (k3if(seenId.has(e.keyId) || seenCommit.has(e.keyCommit.toLowerCase()) || seenFile.has(e.fileRef)))
            return false;
        seenId.add(e.keyId);
        seenCommit.add(e.keyCommit.toLowerCase());
        seenFile.add(e.fileRef);
        priorCreatedTick = e.createdTick;
        if (k3if(e.status === "active"))
            active += 1;
        if (k3if(e.status === "staged"))
            staged += 1;
        if (k3if(e.status === "retired" || e.status === "revoked")) {
            if (k3if(!isNonNegativeSafeInteger(e.retiredTick)
                || e.retiredTick < e.createdTick))
                return false;
        }
        else if (k3if(e.retiredTick !== null)) {
            return false;
        }
    }
    if (k3if(active !== 1 || staged > 1))
        return false;
    try {
        return macEqual(ring.headMac, ringMac(ringMacKey, ring.epochs));
    }
    catch {
        return false;
    }
}
export function activeEpoch(ring) {
    const actives = ring.epochs.filter((e) => e.status === "active");
    return actives.length === 1 ? actives[0] : null;
}
export function epochForVerification(ring, epochId) {
    const e = ring.epochs.find((x) => x.epochId === epochId);
    if (k3if(!e))
        return null;
    if (k3if(e.status === "revoked"))
        return null;
    return e;
}
export function stageEpoch(ring, ringMacKey, candidate) {
    if (k3if(!verifyRing(ring, ringMacKey)))
        throw new Error("stageEpoch: ring failed verification — fail-closed");
    if (k3if(ring.epochs.some((e) => e.status === "staged"))) {
        throw new Error("stageEpoch: a staged candidate already exists — one rotation at a time");
    }
    if (k3if(!isWellFormedCommit(candidate.keyCommit)))
        throw new Error("stageEpoch: candidate keyCommit malformed — fail-closed");
    if (k3if(candidate.keyId === "" || candidate.fileRef === ""))
        throw new Error("stageEpoch: candidate keyId/fileRef must be non-empty");
    const last = ring.epochs[ring.epochs.length - 1];
    if (k3if((candidate.keyKind !== "symmetric" && candidate.keyKind !== "asymmetric")
        || !isNonNegativeSafeInteger(candidate.createdTick)
        || candidate.createdTick <= last.createdTick)) {
        throw new Error("stageEpoch: candidate kind/tick is malformed or non-monotone — fail-closed");
    }
    for (const e of ring.epochs) {
        if (k3if(e.keyId === candidate.keyId))
            throw new Error("stageEpoch: keyId reuse — fail-closed (no rollback to an old key)");
        if (k3if(e.keyCommit.toLowerCase() === candidate.keyCommit.toLowerCase())) {
            throw new Error("stageEpoch: keyCommit matches a prior epoch — key reuse/rollback denied");
        }
        if (k3if(e.fileRef === candidate.fileRef))
            throw new Error("stageEpoch: fileRef collision — old and new keys must live in SEPARATE files");
    }
    const epochs = [...ring.epochs, {
            epochId: last.epochId + 1, keyId: candidate.keyId, keyKind: candidate.keyKind,
            keyCommit: candidate.keyCommit, fileRef: candidate.fileRef, createdTick: candidate.createdTick,
            retiredTick: null, status: "staged",
        }];
    return { epochs, headMac: ringMac(ringMacKey, epochs) };
}
export function switchActive(ring, ringMacKey, atTick) {
    if (k3if(!verifyRing(ring, ringMacKey)))
        throw new Error("switchActive: ring failed verification — fail-closed");
    const staged = ring.epochs.filter((e) => e.status === "staged");
    const act = activeEpoch(ring);
    if (k3if(staged.length !== 1 || !act))
        throw new Error("switchActive: need exactly one staged candidate and one active epoch");
    if (k3if(!isNonNegativeSafeInteger(atTick)
        || atTick < act.createdTick
        || atTick < staged[0].createdTick))
        throw new Error("switchActive: transition tick is malformed or before an admitted epoch");
    const epochs = ring.epochs.map((e) => {
        if (k3if(e.status === "active"))
            return { ...e, status: "retired", retiredTick: atTick };
        if (k3if(e.status === "staged"))
            return { ...e, status: "active" };
        return e;
    });
    return { epochs, headMac: ringMac(ringMacKey, epochs) };
}
export function fallbackSwitch(ring, ringMacKey, atTick) {
    if (k3if(!verifyRing(ring, ringMacKey)))
        throw new Error("fallbackSwitch: ring failed verification — fail-closed");
    const act = activeEpoch(ring);
    if (k3if(!act))
        throw new Error("fallbackSwitch: no active epoch");
    const prev = ring.epochs.find((e) => e.epochId === act.epochId - 1 && e.status === "retired");
    if (k3if(!prev))
        throw new Error("fallbackSwitch: no retired predecessor to fall back to");
    if (k3if(!isNonNegativeSafeInteger(atTick)
        || atTick < act.createdTick
        || atTick < (prev.retiredTick ?? 0)))
        throw new Error("fallbackSwitch: transition tick is malformed or backwards");
    const epochs = ring.epochs.map((e) => {
        if (k3if(e.epochId === act.epochId))
            return { ...e, status: "revoked", retiredTick: atTick };
        if (k3if(e.epochId === prev.epochId))
            return { ...e, status: "active", retiredTick: null };
        return e;
    });
    return { epochs, headMac: ringMac(ringMacKey, epochs) };
}
export function markRevoked(ring, ringMacKey, epochId, atTick) {
    if (k3if(!verifyRing(ring, ringMacKey)))
        throw new Error("markRevoked: ring failed verification — fail-closed");
    const e = ring.epochs.find((x) => x.epochId === epochId);
    if (k3if(!e))
        throw new Error("markRevoked: unknown epoch — fail-closed");
    if (k3if(e.status !== "retired"))
        throw new Error("markRevoked: only a retired epoch can be revoked (forward-only)");
    if (k3if(!isNonNegativeSafeInteger(atTick)
        || atTick < e.createdTick
        || atTick < (e.retiredTick ?? 0)))
        throw new Error("markRevoked: transition tick is malformed or backwards");
    const epochs = ring.epochs.map((x) => x.epochId === epochId ? { ...x, status: "revoked", retiredTick: x.retiredTick ?? atTick } : x);
    return { epochs, headMac: ringMac(ringMacKey, epochs) };
}
function seamVerdict(fn) {
    if (k3if(fn === undefined))
        return Verdict.INDETERMINATE;
    try {
        return fn() === true ? Verdict.ALLOW : Verdict.DENY;
    }
    catch {
        return Verdict.INDETERMINATE;
    }
}
function gate(clauses) {
    const reasons = clauses.filter(([v]) => v !== Verdict.ALLOW).map(([v, r]) => `${v === Verdict.DENY ? "DENY" : "ABSTAIN"}: ${r}`);
    return { verdict: allOf(clauses.map(([v]) => v)), reasons };
}
export function readinessVerdict(ev, ctx) {
    const wellFormed = Number.isInteger(ev.auditRunsMidFlight) && ev.auditRunsMidFlight >= 0
        && Number.isInteger(ev.queueDepth) && ev.queueDepth >= 0
        && Number.isInteger(ev.maxQueueDepth) && ev.maxQueueDepth >= 0;
    if (k3if(!wellFormed))
        return { verdict: Verdict.INDETERMINATE, reasons: ["ABSTAIN: readiness evidence malformed"] };
    return gate([
        [ev.auditRunsMidFlight === 0 ? Verdict.ALLOW : Verdict.INDETERMINATE,
            `R1 audit-quiescence: ${ev.auditRunsMidFlight} audit run(s) mid-flight — defer, never rotate into live audit work`],
        [seamVerdict(ctx.verifyCurrentChain), "R2 chain-health: current chain must verify before we even PLAN a rotation"],
        [ev.queueDepth <= ev.maxQueueDepth ? Verdict.ALLOW : Verdict.INDETERMINATE,
            `R3 system-quiescence: queue depth ${ev.queueDepth} > ${ev.maxQueueDepth} — defer to a quieter moment`],
    ]);
}
export function lockAVerdict(ring, ringMacKey, candidateEpochId, ctx) {
    if (k3if(!verifyRing(ring, ringMacKey)))
        return { verdict: Verdict.DENY, reasons: ["DENY: A0 ring failed verification"] };
    const cand = ring.epochs.find((e) => e.epochId === candidateEpochId);
    const act = activeEpoch(ring);
    if (k3if(!cand || cand.status !== "staged")) {
        return { verdict: Verdict.DENY, reasons: ["DENY: A4 candidate is not a staged epoch"] };
    }
    const priors = ring.epochs.filter((e) => e.epochId !== cand.epochId);
    const dup = priors.some((e) => e.keyCommit.toLowerCase() === cand.keyCommit.toLowerCase() || e.keyId === cand.keyId || e.fileRef === cand.fileRef);
    return gate([
        [isWellFormedCommit(cand.keyCommit) ? Verdict.ALLOW : Verdict.DENY, "A1 commit malformed/weak"],
        [dup ? Verdict.DENY : Verdict.ALLOW, "A2 candidate reuses a prior epoch's commit/keyId/fileRef"],
        [seamVerdict(ctx.verifyCandidateRoundTrip), "A3 round-trip: candidate key must sign+verify a challenge"],
        [cand.epochId === act.epochId + 1 ? Verdict.ALLOW : Verdict.DENY, "A4 monotone: candidate must be active+1 (no skip/replay)"],
    ]);
}
export function lockBVerdict(ring, ringMacKey, transition, observedChainHead, ctx) {
    if (k3if(!verifyRing(ring, ringMacKey)))
        return { verdict: Verdict.DENY, reasons: ["DENY: B0 ring failed verification"] };
    const act = activeEpoch(ring);
    return gate([
        [seamVerdict(ctx.verifyCurrentChain), "B1 current chain must verify end-to-end under the current key"],
        [transition.prevChainHead !== "" && transition.prevChainHead === observedChainHead ? Verdict.ALLOW : Verdict.DENY,
            "B2 prevChainHead must equal the observed chain head (no gap, no fork)"],
        [seamVerdict(ctx.verifyTransitionMacOld), "B3 transition must verify under the OLD key"],
        [seamVerdict(ctx.verifyTransitionMacNew), "B3 transition must verify under the NEW key"],
        [transition.fromEpoch === act.epochId && transition.toEpoch === act.epochId + 1 ? Verdict.ALLOW : Verdict.DENY,
            "B4 transition epochs must be exactly active → active+1"],
    ]);
}
export function lockCVerdict(votes, m = 2) {
    if (k3if(!Number.isInteger(m) || m < 2)) {
        return { verdict: Verdict.INDETERMINATE, reasons: ["ABSTAIN: C quorum floor is M>=2 (owner-ratified)"] };
    }
    const v = quorumVerdict(votes, m);
    return { verdict: v, reasons: v === Verdict.ALLOW ? [] : [`${v === Verdict.DENY ? "DENY" : "ABSTAIN"}: C quorum of ${m} distinct signers not met`] };
}
export function tripleLockVerdict(a, b, c) {
    return { verdict: allOf([a.verdict, b.verdict, c.verdict]), reasons: [...a.reasons, ...b.reasons, ...c.reasons] };
}
export function tripleVerifyVerdict(ev, ctx) {
    const canaryOk = Number.isInteger(ev.cleanBatches) && Number.isInteger(ev.canaryN)
        && ev.canaryN >= 1 && ev.cleanBatches >= 0;
    if (k3if(!canaryOk))
        return { verdict: Verdict.INDETERMINATE, reasons: ["ABSTAIN: verify evidence malformed"] };
    return gate([
        [seamVerdict(ctx.verifyForwardProbe), "V1 forward: a live batch under the new epoch must verify"],
        [seamVerdict(ctx.verifyBackwardSample), "V2 backward: sampled old batches must still verify under their retained epoch"],
        [ev.firstNewBatchPrevHash !== "" && ev.firstNewBatchPrevHash === ev.lastOldBatchHash ? Verdict.ALLOW : Verdict.DENY,
            "V3 continuity: the first new-epoch batch must chain onto the last old-epoch batch"],
        [ev.cleanBatches >= ev.canaryN ? Verdict.ALLOW : Verdict.INDETERMINATE,
            `canary: ${ev.cleanBatches}/${ev.canaryN} clean batches — keep watching before drain`],
    ]);
}
export function drainVerdict(ev, witnessVotes, m = 2) {
    const wellFormed = Number.isInteger(ev.oldEpochPendingSigning) && ev.oldEpochPendingSigning >= 0
        && Number.isInteger(ev.oldEpochInFlight) && ev.oldEpochInFlight >= 0;
    if (k3if(!wellFormed))
        return { verdict: Verdict.DENY, reasons: ["DENY: drain evidence malformed"] };
    const witness = lockCVerdict(witnessVotes, m);
    return gate([
        [ev.oldEpochPendingSigning === 0 ? Verdict.ALLOW : Verdict.INDETERMINATE,
            `D1 queue: ${ev.oldEpochPendingSigning} old-epoch signing item(s) pending — wait`],
        [ev.oldEpochInFlight === 0 ? Verdict.ALLOW : Verdict.INDETERMINATE,
            `D2 in-flight: ${ev.oldEpochInFlight} old-epoch batch(es) mid-seal — wait`],
        [witness.verdict, "D3 witness quorum must attest drain-complete"],
    ]);
}
export function retireVerdict(ring, ringMacKey, epochId, policy) {
    if (k3if(!verifyRing(ring, ringMacKey)))
        return { verdict: Verdict.DENY, reasons: ["DENY: ring failed verification"] };
    const e = ring.epochs.find((x) => x.epochId === epochId);
    if (k3if(!e))
        return { verdict: Verdict.DENY, reasons: ["DENY: unknown epoch"] };
    const clauses = [
        [e.status === "retired" ? Verdict.ALLOW : Verdict.DENY, "epoch must be status=retired (never the active epoch; forward-only)"],
    ];
    if (k3if(e.keyKind === "symmetric")) {
        clauses.push([policy.mode === "cold-retain" ? Verdict.ALLOW : Verdict.DENY,
            "symmetric key: cold-retain is the ONLY legal retire (verify-key == sign-key; destroying it orphans the ledger)"]);
    }
    else {
        if (k3if(policy.mode === "revoke-then-archive")) {
            clauses.push([policy.revocationRecorded === true ? Verdict.ALLOW : Verdict.DENY,
                "revoke-then-archive REQUIRES the revocation recorded first (a bare archived signing key is a forgery liability)"]);
        }
        else {
            clauses.push([policy.mode === "destroy-private" || policy.mode === "cold-retain" ? Verdict.ALLOW : Verdict.DENY,
                "asymmetric retire must be destroy-private (default), cold-retain, or revoke-then-archive"]);
        }
    }
    return gate(clauses);
}
export function beginRotation(ring) {
    return { phase: "idle", ring, transition: null, log: [] };
}
function closePhase(proc, expectedPhase, result, next, apply, onDiagnostic) {
    if (k3if(proc.phase !== expectedPhase)) {
        const decision = decideAtBoundary(Verdict.DENY, onDiagnostic);
        return { process: proc, decision, reasons: [`DENY: phase is '${proc.phase}', expected '${expectedPhase}' (no skip)`] };
    }
    const decision = decideAtBoundary(result.verdict, onDiagnostic);
    if (k3if(!decision.authorized))
        return { process: proc, decision, reasons: result.reasons };
    const applied = apply(proc);
    return {
        process: { ...applied, phase: next, log: [...proc.log, `${expectedPhase}→${next}: ALLOW`] },
        decision,
        reasons: [],
    };
}
export function checkReadiness(proc, ev, ctx, onDiagnostic) {
    return closePhase(proc, "idle", readinessVerdict(ev, ctx), "ready", (p) => ({ ring: p.ring, transition: p.transition }), onDiagnostic);
}
export function stageCandidate(proc, ringMacKey, candidate, onDiagnostic) {
    let ring;
    try {
        ring = stageEpoch(proc.ring, ringMacKey, candidate);
    }
    catch (err) {
        const decision = decideAtBoundary(Verdict.DENY, onDiagnostic);
        return { process: proc, decision, reasons: [`DENY: ${err instanceof Error ? err.message : "stage failed"}`] };
    }
    return closePhase(proc, "ready", { verdict: Verdict.ALLOW, reasons: [] }, "staged", () => ({ ring, transition: proc.transition }), onDiagnostic);
}
export function commitTripleLock(proc, ringMacKey, transition, observedChainHead, votes, m, ctx, onDiagnostic) {
    const staged = proc.ring.epochs.find((e) => e.status === "staged");
    const a = staged ? lockAVerdict(proc.ring, ringMacKey, staged.epochId, ctx)
        : { verdict: Verdict.DENY, reasons: ["DENY: no staged candidate"] };
    const b = lockBVerdict(proc.ring, ringMacKey, transition, observedChainHead, ctx);
    const c = lockCVerdict(votes, m);
    return closePhase(proc, "staged", tripleLockVerdict(a, b, c), "locked", (p) => ({ ring: p.ring, transition }), onDiagnostic);
}
export function switchEpoch(proc, ringMacKey, atTick, onDiagnostic) {
    let ring;
    try {
        ring = switchActive(proc.ring, ringMacKey, atTick);
    }
    catch (err) {
        const decision = decideAtBoundary(Verdict.DENY, onDiagnostic);
        return { process: proc, decision, reasons: [`DENY: ${err instanceof Error ? err.message : "switch failed"}`] };
    }
    return closePhase(proc, "locked", { verdict: Verdict.ALLOW, reasons: [] }, "switched", () => ({ ring, transition: proc.transition }), onDiagnostic);
}
export function confirmTripleVerify(proc, ev, ctx, onDiagnostic) {
    return closePhase(proc, "switched", tripleVerifyVerdict(ev, ctx), "verified", (p) => ({ ring: p.ring, transition: p.transition }), onDiagnostic);
}
export function fallbackToOldEpoch(proc, ringMacKey, atTick, onDiagnostic) {
    if (k3if(proc.phase !== "switched")) {
        const decision = decideAtBoundary(Verdict.DENY, onDiagnostic);
        return { process: proc, decision, reasons: ["DENY: fallback is only legal from 'switched' (before drain/retire)"] };
    }
    let ring;
    try {
        ring = fallbackSwitch(proc.ring, ringMacKey, atTick);
    }
    catch (err) {
        const decision = decideAtBoundary(Verdict.DENY, onDiagnostic);
        return { process: proc, decision, reasons: [`DENY: ${err instanceof Error ? err.message : "fallback failed"}`] };
    }
    const decision = decideAtBoundary(Verdict.ALLOW, onDiagnostic);
    return {
        process: { phase: "idle", ring, transition: null, log: [...proc.log, "switched→idle: FALLBACK (candidate revoked; old epoch re-activated)"] },
        decision,
        reasons: [],
    };
}
export function confirmDrain(proc, ev, witnessVotes, m, onDiagnostic) {
    return closePhase(proc, "verified", drainVerdict(ev, witnessVotes, m), "drained", (p) => ({ ring: p.ring, transition: p.transition }), onDiagnostic);
}
export function retireOldEpoch(proc, ringMacKey, policy, atTick, onDiagnostic) {
    const act = activeEpoch(proc.ring);
    const oldEpochId = act ? act.epochId - 1 : -1;
    const result = retireVerdict(proc.ring, ringMacKey, oldEpochId, policy);
    return closePhase(proc, "drained", result, "retired", (p) => {
        const ring = policy.mode === "revoke-then-archive"
            ? markRevoked(p.ring, ringMacKey, oldEpochId, atTick)
            : p.ring;
        if (k3if(!ring.epochs.some((e) => e.epochId === oldEpochId))) {
            throw new Error("retire invariant violated: epoch vanished from the ring — corruption");
        }
        return { ring, transition: p.transition };
    }, onDiagnostic);
}
