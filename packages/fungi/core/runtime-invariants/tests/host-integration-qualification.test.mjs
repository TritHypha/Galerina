// Independent host-integration qualification & live-compiled WASM mutation suite
// for @galerina/runtime-invariants.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  MODULE_NAMES,
  verifyWasmPin,
  loadPinnedWasm,
  scrubWasmMemory,
  sampleHostRuntimeObservations,
  composeK3,
  qualifyRuntimeInvariantsHost,
  wasm,
} from "../host/runtime-invariants-host.mjs";
import { compile } from "../../tensor-plugin/wasm/build.mjs";

const HOST_SRC = readFileSync(new URL("../host/runtime-invariants-host.mjs", import.meta.url), "utf8");
const MANIFEST = JSON.parse(readFileSync(new URL("../wasm/build-manifest.json", import.meta.url), "utf8"));

describe("runtime-invariants host-integration static zero-trust & WASM pin hygiene", () => {
  it("host adapter has zero packages-ts imports, zero JS regexes, zero Set/Map, and all 7 WASM modules have 0 imports", () => {
    assert.equal(HOST_SRC.includes("packages-ts"), false);
    assert.equal(HOST_SRC.includes("new RegExp"), false);
    assert.equal(HOST_SRC.includes("new Set"), false);
    assert.equal(HOST_SRC.includes("new Map"), false);
    assert.equal(HOST_SRC.includes("finally"), true);

    for (const name of MODULE_NAMES) {
      assert.equal(verifyWasmPin(name), true, name + " pin must verify");
      const bytes = readFileSync(new URL("../wasm/" + name + ".wasm", import.meta.url));
      const mod = new WebAssembly.Module(bytes);
      assert.equal(WebAssembly.Module.imports(mod).length, 0, name + " must have 0 WASM imports");
      assert.equal(bytes.length, MANIFEST.artifacts["wasm/" + name + ".wasm"].bytes);
    }
  });

  it("refuses tampered WASM bytes or length mismatch (negative control)", () => {
    const raw = Uint8Array.from(readFileSync(new URL("../wasm/hardware_supervisor.wasm", import.meta.url)));
    raw[raw.length - 1] ^= 0xff;
    assert.equal(verifyWasmPin("hardware_supervisor", raw), false);
    assert.throws(() => loadPinnedWasm("hardware_supervisor", raw), /manifest pin/);
  });

  it("scrubWasmMemory zeroes linear memory cleanly", () => {
    const mem = new WebAssembly.Memory({ initial: 1 });
    const view = new Uint8Array(mem.buffer);
    view[7] = 0xde;
    scrubWasmMemory({ memory: mem });
    assert.equal(view[7], 0);
  });
});

describe("runtime-invariants real host clock/memory/process qualification", () => {
  it("routes live host clock, memory, and process observations through all 7 pinned zero-import WASM gates", () => {
    const obs = sampleHostRuntimeObservations();
    assert.equal(obs.ok, true);
    assert.ok(obs.totalMemMiB > 0 && obs.freeMemMiB > 0);
    assert.ok(obs.wallElapsedMs >= 1);
    assert.ok(obs.logicalThreads >= 1);

    const res = qualifyRuntimeInvariantsHost(obs);
    console.log("LIVE_RUNTIME_INVARIANTS_QUALIFICATION", JSON.stringify({
      pid: obs.pid,
      logicalThreads: obs.logicalThreads,
      totalMemMiB: obs.totalMemMiB,
      freeMemMiB: obs.freeMemMiB,
      rssMiB: obs.rssMiB,
      wallElapsedMs: obs.wallElapsedMs,
      workerActiveMs: obs.workerActiveMs,
      workerDutyPct: res.workerDutyPct,
      overallVerdict: res.overallVerdict,
    }));

    assert.equal(res.supervisorVerdict, 1);
    assert.equal(res.latchState, 0);
    assert.equal(res.workerTokenVerdict, 1);
    assert.equal(res.clockBindingVerdict, 1);
    assert.ok(res.workerDutyPct >= 0 && res.workerDutyPct <= 100);
    assert.equal(res.snapshotVerdict, 1);
    assert.equal(res.effectVerdict, 1);
    assert.equal(res.receiptVerdict, 1);
    assert.equal(res.scopeDispatchVerdict, 1);
    assert.equal(res.attestationVerdict, 1);
    assert.equal(res.privilegedGateVerdict, 1);
    assert.equal(res.overallVerdict, 1);
  });

  it("enforces K3 dominance (DENY > UNKNOWN > ALLOW), monotonic latch, out-of-domain rejection, and missing-evidence withholding", () => {
    const obs = sampleHostRuntimeObservations();

    // Missing host observation -> UNKNOWN (0), latch fails closed to 1
    const missingRes = qualifyRuntimeInvariantsHost(null);
    assert.equal(missingRes.overallVerdict, 0);
    assert.equal(missingRes.latchState, 1);

    // K3 composition dominance
    assert.equal(composeK3([1, 1, 1]), 1);
    assert.equal(composeK3([1, 0, 1]), 0);
    assert.equal(composeK3([1, 0, -1]), -1);
    assert.equal(composeK3([-1, 0, 1]), -1);

    // Transient UNKNOWN sensor -> UNKNOWN (0), not latched yet
    const unknownSensor = qualifyRuntimeInvariantsHost(obs, { cpuSensorK3: 0, consecutiveUnknowns: 1 });
    assert.equal(unknownSensor.supervisorVerdict, 0);
    assert.equal(unknownSensor.latchState, 0);
    assert.equal(unknownSensor.overallVerdict, 0);

    // Escalated consecutive UNKNOWNs reaching threshold -> DENY (-1) + monotonic latch (1)
    const escalated = qualifyRuntimeInvariantsHost(obs, { cpuSensorK3: 0, consecutiveUnknowns: 3, maxAllowedUnknowns: 3 });
    assert.equal(escalated.supervisorVerdict, -1);
    assert.equal(escalated.latchState, 1);
    assert.equal(escalated.workerTokenVerdict, -1);
    assert.equal(escalated.overallVerdict, -1);

    // Prior latched fault stays DENY (-1) even when sensors recover to +1
    const stickyLatch = qualifyRuntimeInvariantsHost(obs, { priorLatchedFault: 1, cpuSensorK3: 1, gpuTelemetryK3: 1, ioHealthK3: 1 });
    assert.equal(stickyLatch.supervisorVerdict, -1);
    assert.equal(stickyLatch.latchState, 1);
    assert.equal(stickyLatch.overallVerdict, -1);

    // Out-of-domain workerKind -> UNKNOWN (0)
    assert.equal(wasm.hardwareSupervisor.admitWorkerTokenK3(0, 1, 99), 0);

    // Privileged submit with missing attestation -> DENY (-1)
    const unattested = qualifyRuntimeInvariantsHost(obs, { allowSubmit: 1, attestationPresent: 0 });
    assert.equal(unattested.attestationVerdict, -1);
    assert.equal(unattested.privilegedGateVerdict, -1);
    assert.equal(unattested.overallVerdict, -1);
  });
});

describe("runtime-invariants live-compiled WASM fail-closed mutation tests", () => {
  const mutants = [
    {
      id: "M1-clear-prior-latched-fault",
      file: "hardware_supervisor.fungi",
      base: wasm.hardwareSupervisor,
      find: "if priorLatchedFault == 1 { return -1 }",
      replace: "if priorLatchedFault == 1 { return 1 }",
      check: (e) => assert.equal(e.evaluateSupervisorTreeK3(1, 1, 1, 1, 0, 3), -1),
    },
    {
      id: "M2-drop-consecutive-unknown-escalation",
      file: "hardware_supervisor.fungi",
      base: wasm.hardwareSupervisor,
      find: "if consecutiveUnknowns >= maxAllowedUnknowns { return -1 }",
      replace: "if consecutiveUnknowns > 999 { return -1 }",
      check: (e) => assert.equal(e.evaluateSupervisorTreeK3(0, 0, 1, 1, 3, 3), -1),
    },
    {
      id: "M3-allow-stale-external-epoch-snapshot",
      file: "job_snapshot_epoch.fungi",
      base: wasm.jobSnapshotEpoch,
      find: "if activeExternalEpoch > snapshotExternalEpoch { return -1 }",
      replace: "if activeExternalEpoch > snapshotExternalEpoch { return 1 }",
      check: (e) => assert.equal(e.checkExternalEpochFreshnessK3(5, 6), -1),
    },
    {
      id: "M4-allow-post-call-error-as-confirmed",
      file: "k3_external_effect.fungi",
      base: wasm.k3ExternalEffect,
      find: "if postCallError == 1 { return 0 }",
      replace: "if postCallError == 1 { return 1 }",
      check: (e) => assert.equal(e.classifyExternalEffectOutcomeK3(1, 1, 1), 0),
    },
    {
      id: "M5-allow-unattested-live-submit",
      file: "test_attestation_gate.fungi",
      base: wasm.testAttestationGate,
      find: "if attestationPresent != 1 { return -1 }",
      replace: "if attestationPresent != 1 { return 1 }",
      check: (e) => assert.equal(e.verifyAttestationK3(1, 0, 1, 1, 10, 0, 5, 3600), -1),
    },
    {
      id: "M6-drop-receipt-dryrun-live-bucket-isolation",
      file: "receipt_ledger.fungi",
      base: wasm.receiptLedger,
      find: "if executionMode != targetBucket { return -1 }",
      replace: "if executionMode != targetBucket { return 1 }",
      check: (e) => assert.equal(e.routeReceiptStorageBucketK3(0, 1), -1),
    },
  ];

  for (const m of mutants) {
    it("kills live-compiled WASM mutant " + m.id, async () => {
      const src = readFileSync(new URL("../" + m.file, import.meta.url), "utf8").replaceAll("\r\n", "\n");
      assert.equal(src.includes(m.find), true, "mutant anchor must exist: " + m.id);
      m.check(m.base);
      const mutatedSrc = src.replace(m.find, m.replace);
      const compiled = await compile(mutatedSrc, m.file);
      assert.throws(() => m.check(compiled.exports), "mutant survived: " + m.id);
    });
  }
});
