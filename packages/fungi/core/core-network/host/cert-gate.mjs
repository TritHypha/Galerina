// cert-gate.mjs — K3 certificate admission, revocation cadence, and telemetry side-signal feedback.

import { Verdict, decideAtBoundary } from "../../tower-citizen/host/governance.mjs";
import { wasm, b, isSafeI64 } from "./_k3.mjs";

export { Verdict };

export const DEFAULT_REVOCATION_CADENCE = Object.freeze({ mode: "chunk_boundary" });

function verdictToInt(v) {
  if (v === Verdict.ALLOW || v === 1) return 1;
  if (v === Verdict.DENY || v === -1) return -1;
  return 0;
}

function intToVerdict(v) {
  if (v === 1) return Verdict.ALLOW;
  if (v === -1) return Verdict.DENY;
  return Verdict.INDETERMINATE;
}

function pinMatchVerdict(pinned, presented) {
  const hasPins = pinned !== undefined && pinned.length > 0;
  const hasPresented = presented !== undefined && presented.length > 0;
  const matched = hasPins && hasPresented && pinned.some((d) => d.toLowerCase() === presented.toLowerCase());
  return intToVerdict(wasm.certAdmission.pinMatchVerdictK3(b(hasPins), b(hasPresented), b(matched)));
}

function chainValidVerdict(outcome) {
  const code = outcome === "valid" ? 1 : outcome === "invalid" ? 2 : 0;
  return intToVerdict(wasm.certAdmission.chainValidVerdictK3(code));
}

function notExpiredVerdict(notBefore, notAfter, now) {
  const hasFinite =
    typeof notBefore === "number" && Number.isFinite(notBefore) &&
    typeof notAfter === "number" && Number.isFinite(notAfter) &&
    typeof now === "number" && Number.isFinite(now);
  if (!hasFinite) return Verdict.INDETERMINATE;
  if (isSafeI64(notBefore) && isSafeI64(notAfter) && isSafeI64(now)) {
    return intToVerdict(
      wasm.runtimePolicy.certNotExpiredVerdictI64(1, BigInt(notBefore), BigInt(notAfter), BigInt(now)),
    );
  }
  return intToVerdict(wasm.certAdmission.notExpiredVerdictK3(1, b(now < notBefore), b(now > notAfter)));
}

function revocationVerdict(outcome, producedAt, now, freshnessMs, check) {
  let resolved = outcome;
  if (check !== undefined) {
    try {
      resolved = check();
    } catch {
      return Verdict.INDETERMINATE;
    }
  }
  const outcomeCode = resolved === "revoked" ? 2 : resolved === "good" ? 1 : 0;
  const hasFreshData =
    typeof producedAt === "number" && Number.isFinite(producedAt) &&
    typeof now === "number" && Number.isFinite(now) &&
    typeof freshnessMs === "number" && Number.isFinite(freshnessMs);
  if (hasFreshData && isSafeI64(producedAt) && isSafeI64(now) && isSafeI64(freshnessMs)) {
    return intToVerdict(
      wasm.runtimePolicy.revocationFreshnessVerdictI64(
        outcomeCode,
        1,
        BigInt(producedAt),
        BigInt(now),
        BigInt(freshnessMs),
      ),
    );
  }
  const age = hasFreshData ? now - producedAt : -1;
  const withinWindow = hasFreshData && age >= 0 && age <= freshnessMs;
  return intToVerdict(wasm.certAdmission.revocationVerdictK3(outcomeCode, b(hasFreshData), b(!withinWindow), 0));
}

export function toSubVerdicts(input) {
  return {
    pinMatch: pinMatchVerdict(input.pinnedDigests, input.presentedDigest),
    chainValid: chainValidVerdict(input.chainOutcome),
    notExpired: notExpiredVerdict(input.notBefore, input.notAfter, input.now),
    revocationFresh: revocationVerdict(
      input.revocationOutcome,
      input.revocationProducedAt,
      input.now,
      input.revocationFreshnessMs,
      input.revocationCheck,
    ),
  };
}

export function certVerdict(sub) {
  const r = wasm.certAdmission.certVerdictK3(
    verdictToInt(sub.pinMatch),
    verdictToInt(sub.chainValid),
    verdictToInt(sub.notExpired),
    verdictToInt(sub.revocationFresh),
  );
  return intToVerdict(r);
}

export function withSideSignal(base, side) {
  return intToVerdict(wasm.certAdmission.withSideSignalK3(verdictToInt(base), verdictToInt(side)));
}

export function certGate(input, onDiagnostic) {
  let v = certVerdict(toSubVerdicts(input));
  if (input.sideSignals !== undefined) {
    for (const s of input.sideSignals) {
      v = withSideSignal(v, s);
    }
  }
  return decideAtBoundary(v, onDiagnostic);
}

export function revocationRecheckDue(cadence, state) {
  const atBoundary = state?.atChunkBoundary === true;
  const isPoll = cadence !== undefined && cadence !== null && typeof cadence === "object" && cadence.mode === "poll";
  const intervalValid = isPoll && typeof cadence.everyMs === "number" && Number.isFinite(cadence.everyMs) && cadence.everyMs > 0;
  const intervalElapsed = isPoll && intervalValid && (!Number.isFinite(state?.msSinceLastCheck) || state.msSinceLastCheck >= cadence.everyMs);
  return wasm.certAdmission.revocationRecheckDue(
    b(isPoll),
    b(intervalValid),
    b(intervalElapsed),
    b(atBoundary),
  ) === 1;
}

export function telemetryToSideSignal(input) {
  const healthCode =
    input?.health === undefined ? 0 :
    input.health === "UP" ? 1 :
    input.health === "DOWN" ? 2 : 3;

  const hasScore = input?.anomalyScore !== undefined;
  const t = input?.throttleThreshold;
  const throttle = typeof t === "number" && Number.isFinite(t) && t >= 0 && t <= 1 ? t : 0.5;
  const d = input?.denyThreshold;
  const hasDeny = typeof d === "number" && Number.isFinite(d) && d >= throttle && d <= 1;
  const s = input?.anomalyScore;
  const scoreValid = hasScore && typeof s === "number" && Number.isFinite(s) && s >= 0 && s <= 1;
  const scoreBps = scoreValid ? Math.round(s * 10000) : 0;
  const throttleBps = Math.round(throttle * 10000);
  const denyBps = hasDeny ? Math.round(d * 10000) : 10000;

  return intToVerdict(
    wasm.certAdmission.telemetryToSideSignalK3(
      healthCode,
      b(hasScore),
      b(scoreValid),
      scoreBps,
      throttleBps,
      b(hasDeny),
      denyBps,
    ),
  );
}

export function withTelemetryFeedback(base, input) {
  return withSideSignal(base, telemetryToSideSignal(input));
}

export function certGateWithTelemetry(input, telemetry, onDiagnostic) {
  const signal = telemetryToSideSignal(telemetry);
  return certGate({ ...input, sideSignals: [...(input.sideSignals ?? []), signal] }, onDiagnostic);
}
