// passive-dispatch.mjs — Zero-trust passive-dispatch admission and worker-compatible
// cancellable caller crypto callback contract for @galerina/core-runtime.
//
// All K3 admission, lifecycle, pre-invoke, post-invoke, and quarantine verdicts
// execute inside the zero-import passive_dispatch_crypto_policy.wasm module.

import { Worker } from "node:worker_threads";
import { b, isNonNegativeInt, isPositiveInt, isRecord, isSafeI32, verifyWasmPin, wasm } from "./_k3.mjs";

export const PASSIVE_EXECUTOR_STATE = Object.freeze({
  IDLE: 0,
  ACTIVE_SUPERVISED: 1,
  QUARANTINED: 2,
  TERMINATED: 3,
});

export const CRYPTO_QUARANTINE_ACTION = Object.freeze({
  RELEASE_OK: 0,
  WITHHOLD_DENY: 1,
  QUARANTINE_UNKNOWN: 2,
});

export const DEFAULT_PASSIVE_DISPATCH_POLICY = Object.freeze({
  maxAgeMs: 1000,
  maxLoadPct: 50,
  maxDeadlineMs: 5000,
  maxInputBytes: 4 * 1024 * 1024,
  maxOutputBytes: 4 * 1024 * 1024,
});

export function zeroScrubBuffers(buffers) {
  if (!Array.isArray(buffers)) return false;
  let allZero = true;
  for (let i = 0; i < buffers.length; i += 1) {
    const buf = buffers[i];
    if (buf === undefined || buf === null) continue;
    if (!(buf instanceof Uint8Array)) {
      allZero = false;
      continue;
    }
    buf.fill(0);
    for (let j = 0; j < buf.length; j += 1) {
      if (buf[j] !== 0) {
        allZero = false;
        break;
      }
    }
  }
  return allZero;
}

function cloneOwnedBytes(value, fieldName) {
  if (value === undefined) return { ok: true, bytes: undefined };
  if (!(value instanceof Uint8Array)) {
    return { ok: false, reason: `${fieldName} must be a Uint8Array.` };
  }
  if (typeof SharedArrayBuffer !== "undefined" && value.buffer instanceof SharedArrayBuffer) {
    return { ok: false, reason: `${fieldName} must not be backed by SharedArrayBuffer.` };
  }
  return { ok: true, bytes: Uint8Array.from(value) };
}

function isWorkerSerializableOutput(value) {
  if (!(value instanceof Uint8Array)) return false;
  if (typeof SharedArrayBuffer !== "undefined" && value.buffer instanceof SharedArrayBuffer) {
    return false;
  }
  try {
    const cloned = structuredClone(value);
    if (!(cloned instanceof Uint8Array) || cloned.length !== value.length) return false;
    cloned.fill(0);
    return true;
  } catch {
    return false;
  }
}

export function evaluatePassiveEvidenceK3(
  evidence,
  policy = DEFAULT_PASSIVE_DISPATCH_POLICY,
  policyWasm = wasm.passiveDispatch,
) {
  const maxAgeMs = isRecord(policy) && isPositiveInt(policy.maxAgeMs)
    ? policy.maxAgeMs
    : DEFAULT_PASSIVE_DISPATCH_POLICY.maxAgeMs;
  const maxLoadPct = isRecord(policy) && isPositiveInt(policy.maxLoadPct)
    ? policy.maxLoadPct
    : DEFAULT_PASSIVE_DISPATCH_POLICY.maxLoadPct;

  if (!isRecord(evidence)) {
    return policyWasm.passiveEvidenceVerdictK3(0, 0, -1, maxAgeMs, -1, maxLoadPct, 0);
  }
  const verdict = isSafeI32(evidence.verdict) ? evidence.verdict : 99;
  const ageMs = isSafeI32(evidence.ageMs) ? evidence.ageMs : -1;
  const loadPct = isSafeI32(evidence.loadPct) ? evidence.loadPct : -1;
  const fresh = evidence.fresh === true && evidence.cached !== true;
  return policyWasm.passiveEvidenceVerdictK3(
    1,
    verdict,
    ageMs,
    maxAgeMs,
    loadPct,
    maxLoadPct,
    b(fresh),
  );
}

export function evaluatePassiveExecutorAdmissionK3(
  params,
  policyWasm = wasm.passiveDispatch,
) {
  if (!isRecord(params)) return 0;
  const evidenceK3 = isSafeI32(params.evidenceVerdictK3) ? params.evidenceVerdictK3 : 0;
  const lifecycleState = isSafeI32(params.lifecycleState) ? params.lifecycleState : 99;
  const cachedAuthPresent = params.cachedAuthPresent === true ? 1 : 0;
  const wasmPinned = params.wasmPinned === true ? 1 : 0;
  const supervisorBound = params.supervisorBound === true ? 1 : 0;
  const artifactK3 = isSafeI32(params.artifactVerdictK3) ? params.artifactVerdictK3 : 0;
  const attestationK3 = isSafeI32(params.attestationVerdictK3) ? params.attestationVerdictK3 : 0;
  const lowLevelK3 = isSafeI32(params.lowLevelVerdictK3) ? params.lowLevelVerdictK3 : 0;

  const lifecycleK3 = policyWasm.executorLifecycleStateVerdictK3(
    lifecycleState,
    cachedAuthPresent,
    wasmPinned,
    supervisorBound,
  );
  return policyWasm.passiveDispatchAdmissionVerdictK3(
    evidenceK3,
    lifecycleK3,
    artifactK3,
    attestationK3,
    lowLevelK3,
  );
}

export function createCancellationToken(epoch = 1) {
  if (!isPositiveInt(epoch) || !isSafeI32(epoch)) {
    throw new Error("cancellation token epoch must be a positive 32-bit integer.");
  }
  const controller = new AbortController();
  return {
    epoch,
    signal: controller.signal,
    get aborted() {
      return controller.signal.aborted;
    },
    abort(reason) {
      if (!controller.signal.aborted) {
        controller.abort(reason === undefined ? "cancelled" : reason);
      }
    },
  };
}

function observePassiveSyncOrAsync(supervisor) {
  if (!isRecord(supervisor) || typeof supervisor.observe !== "function") {
    return Promise.resolve({ ok: false, evidence: null });
  }
  try {
    return Promise.resolve(supervisor.observe()).then(
      (evidence) => ({ ok: true, evidence }),
      () => ({ ok: false, evidence: null }),
    );
  } catch {
    return Promise.resolve({ ok: false, evidence: null });
  }
}

function runWorkerCryptoCallback(workerEntry, workerData, signal, deadlineMs) {
  return new Promise((resolve) => {
    let settled = false;
    let abortedDuringRun = false;
    let timedOut = false;
    let callbackThrew = false;
    let completed = false;
    let outputValue;
    let worker;

    const finish = (workerTerminatedCleanly) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal.removeEventListener("abort", onAbort);
      resolve({
        completed,
        abortedDuringRun,
        timedOut,
        workerTerminatedCleanly,
        callbackThrew,
        outputValue,
      });
    };

    const terminateWorker = () => {
      if (!worker) {
        finish(false);
        return;
      }
      worker.terminate().then(
        () => finish(true),
        () => finish(false),
      );
    };

    const onAbort = () => {
      abortedDuringRun = true;
      terminateWorker();
    };

    const timer = setTimeout(() => {
      timedOut = true;
      terminateWorker();
    }, deadlineMs);
    if (typeof timer.unref === "function") timer.unref();

    signal.addEventListener("abort", onAbort, { once: true });

    try {
      worker = new Worker(workerEntry, { workerData });
    } catch {
      callbackThrew = true;
      finish(true);
      return;
    }

    worker.once("message", (msg) => {
      if (abortedDuringRun || timedOut) return;
      completed = true;
      outputValue = msg;
      terminateWorker();
    });

    worker.once("error", () => {
      callbackThrew = true;
      terminateWorker();
    });

    worker.once("exit", () => {
      if (!settled) {
        finish(!abortedDuringRun && !timedOut);
      }
    });
  });
}

function runDirectCryptoCallback(callback, invocationInput, signal, deadlineMs) {
  return new Promise((resolve) => {
    let settled = false;
    let abortedDuringRun = false;
    let timedOut = false;
    let callbackThrew = false;
    let completed = false;
    let outputValue;

    const finish = (workerTerminatedCleanly) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal.removeEventListener("abort", onAbort);
      resolve({
        completed,
        abortedDuringRun,
        timedOut,
        workerTerminatedCleanly,
        callbackThrew,
        outputValue,
      });
    };

    const onAbort = () => {
      abortedDuringRun = true;
      finish(false);
    };

    const timer = setTimeout(() => {
      timedOut = true;
      finish(false);
    }, deadlineMs);
    if (typeof timer.unref === "function") timer.unref();

    signal.addEventListener("abort", onAbort, { once: true });

    try {
      const maybePromise = callback(invocationInput);
      Promise.resolve(maybePromise).then(
        (val) => {
          if (settled) return;
          if (signal.aborted) {
            abortedDuringRun = true;
            finish(false);
            return;
          }
          completed = true;
          outputValue = val;
          finish(true);
        },
        () => {
          if (settled) return;
          callbackThrew = true;
          finish(true);
        },
      );
    } catch {
      callbackThrew = true;
      finish(true);
    }
  });
}

export function createCancellableCryptoCallbackContract(options = {}) {
  const policy = {
    maxAgeMs: isRecord(options.policy) && isPositiveInt(options.policy.maxAgeMs)
      ? options.policy.maxAgeMs
      : DEFAULT_PASSIVE_DISPATCH_POLICY.maxAgeMs,
    maxLoadPct: isRecord(options.policy) && isPositiveInt(options.policy.maxLoadPct)
      ? options.policy.maxLoadPct
      : DEFAULT_PASSIVE_DISPATCH_POLICY.maxLoadPct,
    maxDeadlineMs: isRecord(options.policy) && isPositiveInt(options.policy.maxDeadlineMs)
      ? options.policy.maxDeadlineMs
      : DEFAULT_PASSIVE_DISPATCH_POLICY.maxDeadlineMs,
    maxInputBytes: isRecord(options.policy) && isPositiveInt(options.policy.maxInputBytes)
      ? options.policy.maxInputBytes
      : DEFAULT_PASSIVE_DISPATCH_POLICY.maxInputBytes,
    maxOutputBytes: isRecord(options.policy) && isPositiveInt(options.policy.maxOutputBytes)
      ? options.policy.maxOutputBytes
      : DEFAULT_PASSIVE_DISPATCH_POLICY.maxOutputBytes,
  };
  const policyWasm = options.wasmPassiveDispatch || wasm.passiveDispatch;
  const wasmPinned = options.wasmPinned !== undefined
    ? options.wasmPinned === true
    : verifyWasmPin("passive_dispatch_crypto_policy");
  const passiveSupervisor = options.passiveSupervisor;

  let lifecycleState = PASSIVE_EXECUTOR_STATE.IDLE;
  let lastEpoch = 0;
  let quarantineReason = null;

  const contract = {
    policy: Object.freeze(policy),
    getState() {
      return Object.freeze({
        lifecycleState,
        quarantined: lifecycleState === PASSIVE_EXECUTOR_STATE.QUARANTINED,
        terminated: lifecycleState === PASSIVE_EXECUTOR_STATE.TERMINATED,
        lastEpoch,
        quarantineReason,
      });
    },
    quarantine(reason = "quarantined by host") {
      if (lifecycleState !== PASSIVE_EXECUTOR_STATE.TERMINATED) {
        lifecycleState = PASSIVE_EXECUTOR_STATE.QUARANTINED;
        quarantineReason = String(reason);
      }
    },
    terminate() {
      lifecycleState = PASSIVE_EXECUTOR_STATE.TERMINATED;
    },
    async invoke(request) {
      return invokeCancellableCryptoCallback(contract, request, {
        policy,
        policyWasm,
        wasmPinned,
        passiveSupervisor,
        getLifecycleState: () => lifecycleState,
        setLifecycleState: (next) => { lifecycleState = next; },
        getLastEpoch: () => lastEpoch,
        setLastEpoch: (next) => { lastEpoch = next; },
        setQuarantineReason: (reason) => { quarantineReason = reason; },
      });
    },
  };
  return contract;
}

export async function invokeCancellableCryptoCallback(contract, request, internal) {
  if (!internal) {
    if (!isRecord(contract) || typeof contract.invoke !== "function") {
      return {
        outcome: "deny",
        k3: -1,
        output: null,
        quarantined: true,
        quarantineAction: CRYPTO_QUARANTINE_ACTION.QUARANTINE_UNKNOWN,
        scratchScrubbed: true,
        reason: "invalid cancellable crypto callback contract.",
      };
    }
    return contract.invoke(request);
  }

  const {
    policy,
    policyWasm,
    wasmPinned,
    passiveSupervisor,
    getLifecycleState,
    setLifecycleState,
    getLastEpoch,
    setLastEpoch,
    setQuarantineReason,
  } = internal;

  const ownedBuffers = [];
  let ownedOutput = null;

  try {
    if (!isRecord(request)) {
      return {
        outcome: "deny",
        k3: -1,
        output: null,
        quarantined: getLifecycleState() === PASSIVE_EXECUTOR_STATE.QUARANTINED,
        quarantineAction: CRYPTO_QUARANTINE_ACTION.WITHHOLD_DENY,
        scratchScrubbed: true,
        reason: "crypto callback request must be an object.",
      };
    }

    const payloadClone = cloneOwnedBytes(request.payload, "payload");
    const keyClone = cloneOwnedBytes(request.keyBytes, "keyBytes");
    const nonceClone = cloneOwnedBytes(request.nonceBytes, "nonceBytes");
    const aadClone = cloneOwnedBytes(request.aadBytes, "aadBytes");
    const scratchClone = cloneOwnedBytes(request.scratchBytes, "scratchBytes");

    if (payloadClone.bytes) ownedBuffers.push(payloadClone.bytes);
    if (keyClone.bytes) ownedBuffers.push(keyClone.bytes);
    if (nonceClone.bytes) ownedBuffers.push(nonceClone.bytes);
    if (aadClone.bytes) ownedBuffers.push(aadClone.bytes);
    if (scratchClone.bytes) ownedBuffers.push(scratchClone.bytes);

    if (!payloadClone.ok || !payloadClone.bytes) {
      return {
        outcome: "deny",
        k3: -1,
        output: null,
        quarantined: getLifecycleState() === PASSIVE_EXECUTOR_STATE.QUARANTINED,
        quarantineAction: CRYPTO_QUARANTINE_ACTION.WITHHOLD_DENY,
        scratchScrubbed: zeroScrubBuffers(ownedBuffers),
        reason: payloadClone.ok ? "payload is required." : payloadClone.reason,
      };
    }
    if (!keyClone.ok || !nonceClone.ok || !aadClone.ok || !scratchClone.ok) {
      const bad = !keyClone.ok ? keyClone.reason
        : !nonceClone.ok ? nonceClone.reason
          : !aadClone.ok ? aadClone.reason
            : scratchClone.reason;
      return {
        outcome: "deny",
        k3: -1,
        output: null,
        quarantined: getLifecycleState() === PASSIVE_EXECUTOR_STATE.QUARANTINED,
        quarantineAction: CRYPTO_QUARANTINE_ACTION.WITHHOLD_DENY,
        scratchScrubbed: zeroScrubBuffers(ownedBuffers),
        reason: bad,
      };
    }

    const hasWorkerEntry = request.workerEntry instanceof URL && request.workerEntry.protocol === "file:";
    const hasCallback = typeof request.callback === "function";
    if (!hasWorkerEntry && !hasCallback) {
      return {
        outcome: "deny",
        k3: -1,
        output: null,
        quarantined: getLifecycleState() === PASSIVE_EXECUTOR_STATE.QUARANTINED,
        quarantineAction: CRYPTO_QUARANTINE_ACTION.WITHHOLD_DENY,
        scratchScrubbed: zeroScrubBuffers(ownedBuffers),
        reason: "crypto callback requires a callable callback or file: workerEntry.",
      };
    }

    const startObs = await observePassiveSyncOrAsync(passiveSupervisor);
    const startEvidenceK3 = startObs.ok
      ? evaluatePassiveEvidenceK3(startObs.evidence, policy, policyWasm)
      : 0;
    const cachedAuthPresent = request.cachedAuthorization !== undefined || request.skipPassiveDispatch === true;
    const supervisorBound = isRecord(passiveSupervisor) && typeof passiveSupervisor.observe === "function";
    const passiveAdmissionK3 = evaluatePassiveExecutorAdmissionK3(
      {
        evidenceVerdictK3: startEvidenceK3,
        lifecycleState: getLifecycleState(),
        cachedAuthPresent,
        wasmPinned,
        supervisorBound,
        artifactVerdictK3: 1,
        attestationVerdictK3: 1,
        lowLevelVerdictK3: 1,
      },
      policyWasm,
    );

    const token = request.token;
    const tokenPresent = isRecord(token) && token.signal instanceof AbortSignal;
    const epochValid = tokenPresent && isPositiveInt(token.epoch) && isSafeI32(token.epoch);
    const epochMonotonic = epochValid && token.epoch > getLastEpoch();
    const abortedBeforeStart = tokenPresent && token.signal.aborted === true;
    const deadlineMs = isSafeI32(request.deadlineMs) ? request.deadlineMs : -1;
    const inputBytes = payloadClone.bytes.length
      + (keyClone.bytes ? keyClone.bytes.length : 0)
      + (nonceClone.bytes ? nonceClone.bytes.length : 0)
      + (aadClone.bytes ? aadClone.bytes.length : 0);
    const workerQuarantined = getLifecycleState() === PASSIVE_EXECUTOR_STATE.QUARANTINED
      || getLifecycleState() === PASSIVE_EXECUTOR_STATE.TERMINATED;

    const preK3 = policyWasm.cryptoCallbackPreInvokeVerdictK3(
      b(tokenPresent),
      b(epochValid),
      b(epochMonotonic),
      b(abortedBeforeStart),
      deadlineMs,
      policy.maxDeadlineMs,
      inputBytes,
      policy.maxInputBytes,
      b(workerQuarantined),
      passiveAdmissionK3,
    );

    if (preK3 !== 1) {
      const scrubbed = zeroScrubBuffers(ownedBuffers);
      return {
        outcome: preK3 === -1 ? "deny" : "unknown",
        k3: preK3,
        output: null,
        quarantined: getLifecycleState() === PASSIVE_EXECUTOR_STATE.QUARANTINED,
        quarantineAction: preK3 === -1
          ? CRYPTO_QUARANTINE_ACTION.WITHHOLD_DENY
          : CRYPTO_QUARANTINE_ACTION.QUARANTINE_UNKNOWN,
        scratchScrubbed: scrubbed,
        reason: abortedBeforeStart
          ? "cancellation token was already aborted before callback invocation."
          : workerQuarantined
            ? "crypto callback worker is quarantined or terminated."
            : !epochValid || !epochMonotonic
              ? "cancellation epoch is invalid or non-monotonic."
              : "pre-invocation passive/crypto K3 gate refused execution.",
      };
    }

    setLastEpoch(token.epoch);
    setLifecycleState(PASSIVE_EXECUTOR_STATE.ACTIVE_SUPERVISED);

    const runResult = hasWorkerEntry
      ? await runWorkerCryptoCallback(
        request.workerEntry,
        {
          payload: payloadClone.bytes,
          keyBytes: keyClone.bytes,
          nonceBytes: nonceClone.bytes,
          aadBytes: aadClone.bytes,
          scratchBytes: scratchClone.bytes,
          epoch: token.epoch,
          deadlineMs,
        },
        token.signal,
        deadlineMs,
      )
      : await runDirectCryptoCallback(
        request.callback,
        {
          payload: payloadClone.bytes,
          keyBytes: keyClone.bytes,
          nonceBytes: nonceClone.bytes,
          aadBytes: aadClone.bytes,
          scratchBytes: scratchClone.bytes,
          signal: token.signal,
          epoch: token.epoch,
          deadlineMs,
        },
        token.signal,
        deadlineMs,
      );

    // Scrub caller-secret and scratch buffers immediately before post-verdict evaluation.
    const callerSecretBuffers = [];
    if (request.scrubCallerBuffers === true) {
      if (request.keyBytes instanceof Uint8Array) callerSecretBuffers.push(request.keyBytes);
      if (request.scratchBytes instanceof Uint8Array) callerSecretBuffers.push(request.scratchBytes);
      if (request.plaintext instanceof Uint8Array) callerSecretBuffers.push(request.plaintext);
    }
    const scratchScrubbed = zeroScrubBuffers(ownedBuffers)
      && (callerSecretBuffers.length === 0 || zeroScrubBuffers(callerSecretBuffers));

    const outputSerializable = runResult.completed
      && !runResult.callbackThrew
      && isWorkerSerializableOutput(runResult.outputValue);
    const outputByteLength = outputSerializable ? runResult.outputValue.length : 0;

    if (outputSerializable) {
      ownedOutput = Uint8Array.from(runResult.outputValue);
      runResult.outputValue.fill(0);
    }

    const endObs = await observePassiveSyncOrAsync(passiveSupervisor);
    const endPassiveK3 = endObs.ok
      ? evaluatePassiveEvidenceK3(endObs.evidence, policy, policyWasm)
      : 0;

    const postK3 = policyWasm.cryptoCallbackPostInvokeVerdictK3(
      b(runResult.completed),
      b(runResult.abortedDuringRun),
      b(runResult.timedOut),
      b(runResult.workerTerminatedCleanly),
      b(runResult.callbackThrew),
      b(outputSerializable || !runResult.completed || runResult.callbackThrew),
      outputByteLength,
      policy.maxOutputBytes,
      b(scratchScrubbed),
      endPassiveK3,
    );

    const quarantineAction = policyWasm.cryptoCallbackQuarantineAction(
      postK3,
      b(runResult.abortedDuringRun),
      b(runResult.timedOut),
      b(runResult.workerTerminatedCleanly),
      b(scratchScrubbed),
    );

    if (quarantineAction === CRYPTO_QUARANTINE_ACTION.QUARANTINE_UNKNOWN) {
      if (ownedOutput) {
        ownedOutput.fill(0);
        ownedOutput = null;
      }
      setLifecycleState(PASSIVE_EXECUTOR_STATE.QUARANTINED);
      const reason = runResult.timedOut
        ? "crypto callback timed out; output withheld and worker quarantined (UNKNOWN)."
        : runResult.abortedDuringRun
          ? "crypto callback cancelled mid-flight; output withheld and worker quarantined (UNKNOWN)."
          : "uncertain crypto callback settlement; output withheld and worker quarantined (UNKNOWN).";
      setQuarantineReason(reason);
      return {
        outcome: "unknown",
        k3: 0,
        output: null,
        quarantined: true,
        quarantineAction,
        scratchScrubbed,
        reason,
      };
    }

    if (postK3 !== 1) {
      if (ownedOutput) {
        ownedOutput.fill(0);
        ownedOutput = null;
      }
      setLifecycleState(PASSIVE_EXECUTOR_STATE.IDLE);
      const reason = runResult.callbackThrew
        ? "crypto callback threw an error; contained and denied (fail-closed)."
        : !outputSerializable
          ? "crypto callback returned non-serializable or non-Uint8Array output; denied (fail-closed)."
          : !scratchScrubbed
            ? "secret/scratch buffer scrubbing failed; denied (fail-closed)."
            : "post-invocation passive/crypto K3 gate denied completion.";
      return {
        outcome: "deny",
        k3: -1,
        output: null,
        quarantined: false,
        quarantineAction,
        scratchScrubbed,
        reason,
      };
    }

    setLifecycleState(PASSIVE_EXECUTOR_STATE.IDLE);
    const resultBytes = ownedOutput;
    ownedOutput = null;
    return {
      outcome: "admit",
      k3: 1,
      output: resultBytes,
      quarantined: false,
      quarantineAction: CRYPTO_QUARANTINE_ACTION.RELEASE_OK,
      scratchScrubbed,
    };
  } finally {
    zeroScrubBuffers(ownedBuffers);
    if (ownedOutput) {
      ownedOutput.fill(0);
    }
  }
}
