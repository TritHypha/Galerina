// passive-dispatch-and-crypto-callback.test.mjs — Comprehensive tests and live-compiled
// WASM fail-closed mutation suite for passive-dispatch admission in
// createGovernedRuntimeExecutor and the worker-compatible cancellable crypto callback contract.

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import * as L from "../../../../../packages-ts/galerina-core-compiler/dist/index.js";
import * as fungiRt from "../host/index.mjs";
import { verifyWasmPin } from "../host/_k3.mjs";

const SRC_PATH = new URL("../src/passive_dispatch_crypto_policy.fungi", import.meta.url);
const WASM_PATH = new URL("../wasm/passive_dispatch_crypto_policy.wasm", import.meta.url);

function makeBaseExecutorDeps(overrides = {}) {
  const sha = "b".repeat(64);
  const bytes = new Uint8Array([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00]);
  let vmCalls = 0;
  let capturedLowLevelBytes = null;
  const deps = {
    artifactSource: {
      seamVersion: fungiRt.GOVERNED_RUNTIME_SEAM_VERSION,
      artifactBytesFor: (h) => (h === sha ? bytes : undefined),
    },
    admissionVerifier: {
      seamVersion: fungiRt.GOVERNED_RUNTIME_SEAM_VERSION,
      verifyAttestation: () => true,
    },
    lowLevel: {
      seamVersion: fungiRt.GOVERNED_RUNTIME_SEAM_VERSION,
      admitInstantiation: () => true,
      instantiateAndCall: (input) => {
        vmCalls += 1;
        capturedLowLevelBytes = input.artifactBytes;
        return { ok: true, result: 42 };
      },
    },
    hashArtifact: () => sha,
    passiveSupervisor: {
      observe: () => ({ verdict: 1, ageMs: 15, loadPct: 20, fresh: true }),
    },
    ...overrides,
  };
  const request = {
    seamVersion: fungiRt.GOVERNED_RUNTIME_SEAM_VERSION,
    artifactSha256: sha,
    attestation: "signed-attestation",
    exportName: "run",
    args: [1],
  };
  return {
    deps,
    request,
    getVmCalls: () => vmCalls,
    getCapturedLowLevelBytes: () => capturedLowLevelBytes,
  };
}

async function compileMutantWasm(mutatedSource, label) {
  const parsed = L.parseProgram(mutatedSource, `${label}.fungi`, { requireVersionHeader: true });
  assert.equal((parsed.diagnostics ?? []).filter((d) => d.severity === "error").length, 0, `${label} parse error`);
  const tc = L.checkTypes(parsed.ast);
  assert.equal((tc.diagnostics ?? []).filter((d) => d.severity === "error").length, 0, `${label} type error`);
  const fx = L.checkEffects(parsed.flows, parsed.ast, "production", true);
  const { gir } = L.emitGIR(parsed.ast, parsed.flows, fx);
  const watMod = L.buildWATModuleFromGIR(gir, undefined, "wasm-standalone", parsed.ast, true);
  const wat = L.renderWAT(watMod);
  const asm = await L.assembleWAT(wat);
  assert.equal(asm.valid, true, `${label} WAT assemble failed`);
  const mod = new WebAssembly.Module(Buffer.from(asm.wasm));
  assert.equal(WebAssembly.Module.imports(mod).length, 0, `${label} must have 0 imports`);
  return new WebAssembly.Instance(mod).exports;
}

test("Passive-dispatch admission: valid fresh evidence admits, updates lifecycle, and scrubs owned bytes", () => {
  const { deps, request, getVmCalls, getCapturedLowLevelBytes } = makeBaseExecutorDeps();
  const exec = fungiRt.createPassiveGovernedRuntimeExecutor(deps);
  assert.equal(exec.getLifecycleState(), fungiRt.PASSIVE_EXECUTOR_STATE.IDLE);

  const verdict = exec.admitAndExecute(request);
  assert.deepEqual(verdict, { outcome: "admit", k3: 1, result: 42 });
  assert.equal(getVmCalls(), 1);
  assert.equal(exec.getLifecycleState(), fungiRt.PASSIVE_EXECUTOR_STATE.IDLE);

  const lowBytes = getCapturedLowLevelBytes();
  assert.ok(lowBytes instanceof Uint8Array);
  assert.equal(lowBytes.every((b) => b === 0), true, "owned artifact bytes must be zero-scrubbed in finally");
});

test("Passive-dispatch bypass prevention: missing supervisor, stale/cached/overloaded/denied evidence, cached auth, unpinned WASM, and quarantined/terminated lifecycle", () => {
  // 1. Missing passiveSupervisor on createPassiveGovernedRuntimeExecutor -> UNKNOWN (0)
  {
    const { deps, request, getVmCalls } = makeBaseExecutorDeps({ passiveSupervisor: undefined });
    const exec = fungiRt.createPassiveGovernedRuntimeExecutor(deps);
    const res = exec.admitAndExecute(request);
    assert.equal(res.outcome, "unknown");
    assert.equal(res.k3, 0);
    assert.equal(getVmCalls(), 0);
  }

  // 2. Stale evidence -> UNKNOWN (0)
  {
    const { deps, request, getVmCalls } = makeBaseExecutorDeps({
      passiveSupervisor: { observe: () => ({ verdict: 1, ageMs: 2500, loadPct: 10, fresh: true }) },
    });
    const res = fungiRt.createGovernedRuntimeExecutor(deps).admitAndExecute(request);
    assert.equal(res.outcome, "unknown");
    assert.equal(res.k3, 0);
    assert.equal(getVmCalls(), 0);
  }

  // 3. Cached / non-fresh evidence -> UNKNOWN (0)
  {
    const { deps, request, getVmCalls } = makeBaseExecutorDeps({
      passiveSupervisor: { observe: () => ({ verdict: 1, ageMs: 10, loadPct: 10, fresh: false, cached: true }) },
    });
    const res = fungiRt.createGovernedRuntimeExecutor(deps).admitAndExecute(request);
    assert.equal(res.outcome, "unknown");
    assert.equal(res.k3, 0);
    assert.equal(getVmCalls(), 0);
  }

  // 4. Overloaded passive budget -> DENY (-1)
  {
    const { deps, request, getVmCalls } = makeBaseExecutorDeps({
      passiveSupervisor: { observe: () => ({ verdict: 1, ageMs: 10, loadPct: 85, fresh: true }) },
    });
    const res = fungiRt.createGovernedRuntimeExecutor(deps).admitAndExecute(request);
    assert.equal(res.outcome, "deny");
    assert.equal(res.k3, -1);
    assert.equal(getVmCalls(), 0);
  }

  // 5. Denied evidence dominates stale/UNKNOWN -> DENY (-1)
  {
    const { deps, request, getVmCalls } = makeBaseExecutorDeps({
      passiveSupervisor: { observe: () => ({ verdict: -1, ageMs: 99999, loadPct: 10, fresh: false }) },
    });
    const res = fungiRt.createGovernedRuntimeExecutor(deps).admitAndExecute(request);
    assert.equal(res.outcome, "deny");
    assert.equal(res.k3, -1);
    assert.equal(getVmCalls(), 0);
  }

  // 6. Cached authorization / skipPassiveDispatch rejected -> DENY (-1)
  {
    const { deps, request, getVmCalls } = makeBaseExecutorDeps();
    const exec = fungiRt.createPassiveGovernedRuntimeExecutor(deps);
    const res1 = exec.admitAndExecute({ ...request, cachedAuthorization: { admitted: true } });
    const res2 = exec.admitAndExecute({ ...request, skipPassiveDispatch: true });
    assert.equal(res1.outcome, "deny");
    assert.equal(res1.k3, -1);
    assert.equal(res2.outcome, "deny");
    assert.equal(res2.k3, -1);
    assert.equal(getVmCalls(), 0);
  }

  // 7. Unpinned WASM rejected -> DENY (-1) and verifyWasmPin detects tampered bytes
  {
    const realBytes = fs.readFileSync(WASM_PATH);
    assert.equal(verifyWasmPin("passive_dispatch_crypto_policy", realBytes), true);
    const tampered = Uint8Array.from(realBytes);
    tampered[tampered.length - 1] ^= 0xff;
    assert.equal(verifyWasmPin("passive_dispatch_crypto_policy", tampered), false);

    const { deps, request, getVmCalls } = makeBaseExecutorDeps({ wasmPinned: false });
    const res = fungiRt.createPassiveGovernedRuntimeExecutor(deps).admitAndExecute(request);
    assert.equal(res.outcome, "deny");
    assert.equal(res.k3, -1);
    assert.equal(getVmCalls(), 0);
  }

  // 8. Quarantined and terminated lifecycle states rejected -> DENY (-1)
  {
    const { deps, request, getVmCalls } = makeBaseExecutorDeps();
    const exec = fungiRt.createPassiveGovernedRuntimeExecutor(deps);
    exec.quarantine();
    const resQ = exec.admitAndExecute(request);
    assert.equal(resQ.outcome, "deny");
    assert.equal(resQ.k3, -1);
    exec.terminate();
    const resT = exec.admitAndExecute(request);
    assert.equal(resT.outcome, "deny");
    assert.equal(resT.k3, -1);
    assert.equal(getVmCalls(), 0);
  }

  // 9. Throwing passiveSupervisor.observe() fails closed to UNKNOWN (0)
  {
    const { deps, request, getVmCalls } = makeBaseExecutorDeps({
      passiveSupervisor: { observe: () => { throw new Error("sensor offline"); } },
    });
    const res = fungiRt.createPassiveGovernedRuntimeExecutor(deps).admitAndExecute(request);
    assert.equal(res.outcome, "unknown");
    assert.equal(res.k3, 0);
    assert.equal(getVmCalls(), 0);
  }
});

test("K3 composition truth table in passive_dispatch_crypto_policy.wasm: DENY > UNKNOWN > ALLOW", () => {
  const w = fungiRt.wasm.passiveDispatch;
  assert.equal(w.composeK3And(1, 1), 1);
  assert.equal(w.composeK3And(1, 0), 0);
  assert.equal(w.composeK3And(0, 1), 0);
  assert.equal(w.composeK3And(0, 0), 0);
  assert.equal(w.composeK3And(1, -1), -1);
  assert.equal(w.composeK3And(-1, 1), -1);
  assert.equal(w.composeK3And(0, -1), -1);
  assert.equal(w.composeK3And(-1, 0), -1);
  assert.equal(w.composeK3And(-1, -1), -1);
  assert.equal(w.composeK3And(1, 99), 0);
  assert.equal(w.passiveDispatchAdmissionVerdictK3(1, 1, 1, 0, -1), -1);
  assert.equal(w.passiveDispatchAdmissionVerdictK3(1, 1, 1, 0, 1), 0);
  assert.equal(w.passiveDispatchAdmissionVerdictK3(1, 1, 1, 1, 1), 1);
});

test("Cancellable crypto callback contract: clean execution + guaranteed buffer zero-scrubbing in finally", async () => {
  const contract = fungiRt.createCancellableCryptoCallbackContract({
    passiveSupervisor: { observe: () => ({ verdict: 1, ageMs: 5, loadPct: 12, fresh: true }) },
  });

  const token = fungiRt.createCancellationToken(1);
  const callerKey = new Uint8Array([0xde, 0xad, 0xbe, 0xef, 0x11, 0x22, 0x33, 0x44]);
  const callerScratch = new Uint8Array([0xaa, 0xbb, 0xcc, 0xdd]);
  const payload = new Uint8Array([1, 2, 3, 4]);
  let innerPayload = null;
  let innerKey = null;
  let innerScratch = null;

  const res = await fungiRt.invokeCancellableCryptoCallback(contract, {
    token,
    deadlineMs: 500,
    payload,
    keyBytes: callerKey,
    scratchBytes: callerScratch,
    scrubCallerBuffers: true,
    callback: ({ payload: p, keyBytes: k, scratchBytes: s }) => {
      innerPayload = p;
      innerKey = k;
      innerScratch = s;
      const out = new Uint8Array(p.length);
      for (let i = 0; i < p.length; i += 1) out[i] = p[i] ^ k[i];
      return out;
    },
  });

  assert.equal(res.outcome, "admit");
  assert.equal(res.k3, 1);
  assert.equal(res.quarantined, false);
  assert.equal(res.quarantineAction, fungiRt.CRYPTO_QUARANTINE_ACTION.RELEASE_OK);
  assert.equal(res.scratchScrubbed, true);
  assert.deepEqual(Array.from(res.output), [1 ^ 0xde, 2 ^ 0xad, 3 ^ 0xbe, 4 ^ 0xef]);

  // Verify every owned & caller secret/scratch buffer was scrubbed to 0 in finally
  assert.equal(innerPayload.every((b) => b === 0), true);
  assert.equal(innerKey.every((b) => b === 0), true);
  assert.equal(innerScratch.every((b) => b === 0), true);
  assert.equal(callerKey.every((b) => b === 0), true);
  assert.equal(callerScratch.every((b) => b === 0), true);

  // Replayed / non-monotonic epoch is denied
  const replayToken = fungiRt.createCancellationToken(1);
  const replayRes = await contract.invoke({
    token: replayToken,
    deadlineMs: 500,
    payload: new Uint8Array([9]),
    callback: () => new Uint8Array([9]),
  });
  assert.equal(replayRes.outcome, "deny");
  assert.equal(replayRes.k3, -1);
  assert.equal(replayRes.output, null);
});

test("Cancellable crypto callback contract: pre-aborted token refuses before invocation", async () => {
  const contract = fungiRt.createCancellableCryptoCallbackContract({
    passiveSupervisor: { observe: () => ({ verdict: 1, ageMs: 5, loadPct: 10, fresh: true }) },
  });
  const token = fungiRt.createCancellationToken(1);
  token.abort("user-cancelled");

  let invoked = 0;
  const res = await contract.invoke({
    token,
    deadlineMs: 500,
    payload: new Uint8Array([7, 8, 9]),
    keyBytes: new Uint8Array([1, 2, 3, 4]),
    callback: () => {
      invoked += 1;
      return new Uint8Array([1]);
    },
  });

  assert.equal(invoked, 0);
  assert.equal(res.outcome, "deny");
  assert.equal(res.k3, -1);
  assert.equal(res.output, null);
  assert.equal(res.scratchScrubbed, true);
});

test("Cancellable crypto callback contract: mid-flight cancellation withholds output, quarantines worker (UNKNOWN), and scrubs secrets", async () => {
  const contract = fungiRt.createCancellableCryptoCallbackContract({
    passiveSupervisor: { observe: () => ({ verdict: 1, ageMs: 5, loadPct: 10, fresh: true }) },
  });
  const token = fungiRt.createCancellationToken(1);
  let innerKey = null;

  const res = await contract.invoke({
    token,
    deadlineMs: 2000,
    payload: new Uint8Array([10, 20]),
    keyBytes: new Uint8Array([0xfe, 0xed, 0xfa, 0xce]),
    callback: ({ keyBytes }) => new Promise((resolve) => {
      innerKey = keyBytes;
      setTimeout(() => token.abort("mid-flight"), 15);
      setTimeout(() => resolve(new Uint8Array([99, 99])), 100);
    }),
  });

  assert.equal(res.outcome, "unknown");
  assert.equal(res.k3, 0);
  assert.equal(res.output, null);
  assert.equal(res.quarantined, true);
  assert.equal(res.quarantineAction, fungiRt.CRYPTO_QUARANTINE_ACTION.QUARANTINE_UNKNOWN);
  assert.equal(res.scratchScrubbed, true);
  assert.equal(innerKey.every((b) => b === 0), true);
  assert.equal(contract.getState().quarantined, true);

  // Subsequent invocation on quarantined contract must be DENIED (-1)
  const nextRes = await contract.invoke({
    token: fungiRt.createCancellationToken(2),
    deadlineMs: 500,
    payload: new Uint8Array([1]),
    callback: () => new Uint8Array([1]),
  });
  assert.equal(nextRes.outcome, "deny");
  assert.equal(nextRes.k3, -1);
  assert.equal(nextRes.output, null);
});

test("Cancellable crypto callback contract: deadline timeout quarantines worker (UNKNOWN) and withholds output", async () => {
  const contract = fungiRt.createCancellableCryptoCallbackContract({
    passiveSupervisor: { observe: () => ({ verdict: 1, ageMs: 5, loadPct: 10, fresh: true }) },
  });
  const token = fungiRt.createCancellationToken(1);
  let innerScratch = null;

  const res = await contract.invoke({
    token,
    deadlineMs: 25,
    payload: new Uint8Array([1, 2, 3]),
    scratchBytes: new Uint8Array([0x55, 0x66]),
    callback: ({ scratchBytes }) => new Promise((resolve) => {
      innerScratch = scratchBytes;
      setTimeout(() => resolve(new Uint8Array([4, 5, 6])), 150);
    }),
  });

  assert.equal(res.outcome, "unknown");
  assert.equal(res.k3, 0);
  assert.equal(res.output, null);
  assert.equal(res.quarantined, true);
  assert.equal(res.quarantineAction, fungiRt.CRYPTO_QUARANTINE_ACTION.QUARANTINE_UNKNOWN);
  assert.equal(innerScratch.every((b) => b === 0), true);
});

test("Cancellable crypto callback contract: callback throw & non-serializable output containment", async () => {
  const contract = fungiRt.createCancellableCryptoCallbackContract({
    passiveSupervisor: { observe: () => ({ verdict: 1, ageMs: 5, loadPct: 10, fresh: true }) },
  });

  // Sync throw
  const throwRes = await contract.invoke({
    token: fungiRt.createCancellationToken(1),
    deadlineMs: 500,
    payload: new Uint8Array([1, 2]),
    keyBytes: new Uint8Array([9, 9]),
    callback: () => { throw new Error("crypto boom"); },
  });
  assert.equal(throwRes.outcome, "deny");
  assert.equal(throwRes.k3, -1);
  assert.equal(throwRes.output, null);
  assert.equal(throwRes.scratchScrubbed, true);

  // Async rejection
  const rejRes = await contract.invoke({
    token: fungiRt.createCancellationToken(2),
    deadlineMs: 500,
    payload: new Uint8Array([1, 2]),
    callback: async () => { throw new Error("async crypto boom"); },
  });
  assert.equal(rejRes.outcome, "deny");
  assert.equal(rejRes.k3, -1);
  assert.equal(rejRes.output, null);

  // Non-serializable output (function / plain object)
  const nonSerRes = await contract.invoke({
    token: fungiRt.createCancellationToken(3),
    deadlineMs: 500,
    payload: new Uint8Array([1, 2]),
    callback: () => ({ secretFn: () => 1 }),
  });
  assert.equal(nonSerRes.outcome, "deny");
  assert.equal(nonSerRes.k3, -1);
  assert.equal(nonSerRes.output, null);

  // SharedArrayBuffer-backed input refused
  const sab = new SharedArrayBuffer(4);
  const sabRes = await contract.invoke({
    token: fungiRt.createCancellationToken(4),
    deadlineMs: 500,
    payload: new Uint8Array(sab),
    callback: () => new Uint8Array([1]),
  });
  assert.equal(sabRes.outcome, "deny");
  assert.equal(sabRes.k3, -1);
  assert.equal(sabRes.output, null);
});

test("Cancellable crypto callback contract: real worker_threads clean run and timeout termination quarantine", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "galerina-crypto-worker-"));
  const cleanWorkerPath = path.join(tmpDir, "clean-worker.mjs");
  const slowWorkerPath = path.join(tmpDir, "slow-worker.mjs");
  try {
    fs.writeFileSync(
      cleanWorkerPath,
      [
        'import { parentPort, workerData } from "node:worker_threads";',
        "const out = new Uint8Array(workerData.payload.length);",
        "for (let i = 0; i < workerData.payload.length; i += 1) out[i] = workerData.payload[i] ^ workerData.keyBytes[i];",
        "parentPort.postMessage(out);",
      ].join("\n"),
      "utf8",
    );
    fs.writeFileSync(
      slowWorkerPath,
      [
        'import { parentPort } from "node:worker_threads";',
        "setTimeout(() => parentPort.postMessage(new Uint8Array([1, 2, 3])), 5000);",
      ].join("\n"),
      "utf8",
    );

    const contract = fungiRt.createCancellableCryptoCallbackContract({
      passiveSupervisor: { observe: () => ({ verdict: 1, ageMs: 4, loadPct: 15, fresh: true }) },
    });

    const cleanRes = await contract.invoke({
      token: fungiRt.createCancellationToken(1),
      deadlineMs: 3000,
      payload: new Uint8Array([0x10, 0x20, 0x30]),
      keyBytes: new Uint8Array([0x01, 0x02, 0x03]),
      workerEntry: pathToFileURL(cleanWorkerPath),
    });
    assert.equal(cleanRes.outcome, "admit");
    assert.equal(cleanRes.k3, 1);
    assert.deepEqual(Array.from(cleanRes.output), [0x11, 0x22, 0x33]);

    const slowRes = await contract.invoke({
      token: fungiRt.createCancellationToken(2),
      deadlineMs: 80,
      payload: new Uint8Array([0x10, 0x20]),
      keyBytes: new Uint8Array([0x01, 0x02]),
      workerEntry: pathToFileURL(slowWorkerPath),
    });
    assert.equal(slowRes.outcome, "unknown");
    assert.equal(slowRes.k3, 0);
    assert.equal(slowRes.output, null);
    assert.equal(slowRes.quarantined, true);
    assert.equal(slowRes.quarantineAction, fungiRt.CRYPTO_QUARANTINE_ACTION.QUARANTINE_UNKNOWN);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("Live-compiled WASM fail-closed mutation suite: all 8 passive-dispatch & crypto-callback mutants are killed behaviorally", async () => {
  const originalSrc = fs.readFileSync(SRC_PATH, "utf8").replaceAll("\r\n", "\n");

  const mutants = [
    {
      id: "M1-drop-cached-auth-denial",
      find: "if cachedAuthPresent == 1 { return -1 }",
      replace: "if cachedAuthPresent == 1 { return 1 }",
      check: (mWasm) => {
        const { deps, request } = makeBaseExecutorDeps({ wasmPassiveDispatch: mWasm });
        const res = fungiRt.createPassiveGovernedRuntimeExecutor(deps).admitAndExecute({
          ...request,
          cachedAuthorization: { admitted: true },
        });
        assert.equal(res.k3, -1);
      },
    },
    {
      id: "M2-drop-unpinned-wasm-denial",
      find: "if wasmPinned == 0 { return -1 }",
      replace: "if wasmPinned == 0 { return 1 }",
      check: (mWasm) => {
        const { deps, request } = makeBaseExecutorDeps({ wasmPassiveDispatch: mWasm, wasmPinned: false });
        const res = fungiRt.createPassiveGovernedRuntimeExecutor(deps).admitAndExecute(request);
        assert.equal(res.k3, -1);
      },
    },
    {
      id: "M3-allow-stale-passive-evidence",
      find: "if ageMs > maxAgeMs { return 0 }",
      replace: "if ageMs > maxAgeMs { return 1 }",
      check: (mWasm) => {
        const { deps, request } = makeBaseExecutorDeps({
          wasmPassiveDispatch: mWasm,
          passiveSupervisor: { observe: () => ({ verdict: 1, ageMs: 5000, loadPct: 10, fresh: true }) },
        });
        const res = fungiRt.createPassiveGovernedRuntimeExecutor(deps).admitAndExecute(request);
        assert.equal(res.k3, 0);
      },
    },
    {
      id: "M4-break-k3-deny-dominance",
      find: "if a == -1 || b == -1 { return -1 }",
      replace: "if a == -1 && b == -1 { return -1 }",
      check: (mWasm) => {
        assert.equal(mWasm.passiveDispatchAdmissionVerdictK3(1, 1, 1, 0, -1), -1);
      },
    },
    {
      id: "M5-allow-uncertain-cancel-or-timeout",
      find: "if abortedDuringRun == 1 || timedOut == 1 { return 0 }",
      replace: "if abortedDuringRun == 1 || timedOut == 1 { return 1 }",
      check: (mWasm) => {
        assert.equal(mWasm.cryptoCallbackPostInvokeVerdictK3(1, 1, 0, 1, 0, 1, 4, 1024, 1, 1), 0);
        assert.equal(mWasm.cryptoCallbackPostInvokeVerdictK3(1, 0, 1, 1, 0, 1, 4, 1024, 1, 1), 0);
      },
    },
    {
      id: "M6-skip-quarantine-on-uncertain-cancel",
      find: "if scratchScrubbed == 0 || abortedDuringRun == 1 || timedOut == 1 { return 2 }",
      replace: "if scratchScrubbed == 0 { return 2 }",
      check: (mWasm) => {
        assert.equal(mWasm.cryptoCallbackQuarantineAction(1, 1, 0, 1, 1), 2);
        assert.equal(mWasm.cryptoCallbackQuarantineAction(1, 0, 1, 1, 1), 2);
      },
    },
    {
      id: "M7-drop-unscrubbed-scratch-denial",
      find: "if scratchScrubbed == 0 { return -1 }",
      replace: "if scratchScrubbed == 0 { return 1 }",
      check: (mWasm) => {
        assert.equal(mWasm.cryptoCallbackPostInvokeVerdictK3(1, 0, 0, 1, 0, 1, 4, 1024, 0, 1), -1);
      },
    },
    {
      id: "M8-drop-pre-aborted-token-denial",
      find: "if abortedBeforeStart == 1 { return -1 }",
      replace: "if abortedBeforeStart == 1 { return 1 }",
      check: (mWasm) => {
        assert.equal(mWasm.cryptoCallbackPreInvokeVerdictK3(1, 1, 1, 1, 100, 5000, 16, 4096, 0, 1), -1);
      },
    },
  ];

  // Control: original unmutated WASM passes every behavioral check
  for (const m of mutants) {
    assert.ok(originalSrc.includes(m.find), `mutant pattern not found for ${m.id}`);
    m.check(fungiRt.wasm.passiveDispatch);
  }

  let killed = 0;
  for (const m of mutants) {
    const mutatedSrc = originalSrc.replace(m.find, m.replace);
    assert.notEqual(mutatedSrc, originalSrc, `${m.id} did not change source`);
    const mWasm = await compileMutantWasm(mutatedSrc, m.id);
    let survived = false;
    try {
      m.check(mWasm);
      survived = true;
    } catch {
      killed += 1;
    }
    assert.equal(survived, false, `mutant ${m.id} SURVIVED behavioral suite`);
  }
  assert.equal(killed, mutants.length, `expected all ${mutants.length} mutants killed, got ${killed}`);
});
