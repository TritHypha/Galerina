// Independent host-integration qualification & live-compiled WASM mutation suite
// for @galerina/gpu-governance. Strictly read-only on GPU hardware.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  DEFAULT_RTX2060_POLICY,
  verifyWasmPin,
  loadPinnedWasm,
  scrubWasmMemory,
  parseNvidiaSmiCsvLine,
  readLiveNvidiaSmiTelemetry,
  qualifyGpuTelemetryHost,
  qualifyLiveHostGpu,
  wasm,
} from "../host/gpu-governance-host.mjs";
import { compile } from "../../tensor-plugin/wasm/build.mjs";

const HOST_SRC = readFileSync(new URL("../host/gpu-governance-host.mjs", import.meta.url), "utf8");
const FUNGI_SRC = readFileSync(new URL("../gpu_governance.fungi", import.meta.url), "utf8").replaceAll("\r\n", "\n");
const MANIFEST = JSON.parse(readFileSync(new URL("../wasm/build-manifest.json", import.meta.url), "utf8"));

describe("gpu-governance host-integration static zero-trust & WASM pin hygiene", () => {
  it("host adapter has zero packages-ts imports, zero JS regexes, zero Set/Map, and zero WASM imports", () => {
    assert.equal(HOST_SRC.includes("packages-ts"), false, "no packages-ts import allowed");
    assert.equal(HOST_SRC.includes("new RegExp"), false, "no new RegExp allowed");
    assert.equal(HOST_SRC.includes("new Set"), false, "no new Set allowed");
    assert.equal(HOST_SRC.includes("new Map"), false, "no new Map allowed");
    assert.equal(HOST_SRC.includes("finally"), true, "must scrub in finally");

    for (const name of ["gpu_governance", "operational_energy"]) {
      assert.equal(verifyWasmPin(name), true, name + " pin must verify");
      const bytes = readFileSync(new URL("../wasm/" + name + ".wasm", import.meta.url));
      const mod = new WebAssembly.Module(bytes);
      assert.equal(WebAssembly.Module.imports(mod).length, 0, name + " must have 0 WASM imports");
      assert.equal(bytes.length, MANIFEST.artifacts["wasm/" + name + ".wasm"].bytes);
    }
  });

  it("refuses tampered WASM bytes or wrong byte length (negative control)", () => {
    const raw = Uint8Array.from(readFileSync(new URL("../wasm/gpu_governance.wasm", import.meta.url)));
    raw[raw.length - 1] ^= 0x01;
    assert.equal(verifyWasmPin("gpu_governance", raw), false);
    assert.throws(() => loadPinnedWasm("gpu_governance", raw), /manifest pin/);
    const truncated = raw.slice(0, raw.length - 1);
    assert.equal(verifyWasmPin("gpu_governance", truncated), false);
    assert.throws(() => loadPinnedWasm("gpu_governance", truncated), /manifest pin/);
  });

  it("scrubWasmMemory zeroes linear memory when present without throwing", () => {
    const mem = new WebAssembly.Memory({ initial: 1 });
    const view = new Uint8Array(mem.buffer);
    view[0] = 0xaa;
    view[42] = 0x55;
    scrubWasmMemory({ memory: mem });
    assert.equal(view[0], 0);
    assert.equal(view[42], 0);
  });
});

describe("gpu-governance live read-only Windows RTX 2060 host qualification", () => {
  it("qualifies live read-only nvidia-smi telemetry through pinned zero-import WASM without fabricating ALLOW", () => {
    const sample = readLiveNvidiaSmiTelemetry({ timeoutMs: 3000 });
    const result = qualifyGpuTelemetryHost(sample);
    console.log("LIVE_GPU_QUALIFICATION", JSON.stringify({
      ok: sample.ok,
      name: sample.ok ? sample.name : null,
      tempC: sample.ok ? sample.tempC : null,
      vramUsedMiB: sample.ok ? sample.vramUsedMiB : null,
      vramTotalMiB: sample.ok ? sample.vramTotalMiB : null,
      powerW: sample.ok ? sample.powerW : null,
      boardPowerLimitW: sample.ok ? sample.boardPowerLimitW : null,
      utilPct: sample.ok ? sample.utilPct : null,
      telemetryAgeMs: sample.ok ? sample.telemetryAgeMs : null,
      policyVerdict: result.policyVerdict,
      telemetryVerdict: result.telemetryVerdict,
      vramVerdict: result.vramVerdict,
      courteousVerdict: result.courteousVerdict,
      plannedSliceMs: result.plannedSliceMs,
      dutyGapMs: result.dutyGapMs,
      overallVerdict: result.overallVerdict,
    }));

    if (sample.ok) {
      assert.equal(result.available, true);
      assert.equal(result.policyVerdict, 1);
      assert.ok([-1, 0, 1].includes(result.telemetryVerdict));
      assert.ok([-1, 0, 1].includes(result.vramVerdict));
      assert.ok([-1, 0, 1].includes(result.overallVerdict));
      if (result.telemetryVerdict === 1) {
        assert.ok(result.plannedSliceMs >= 1 && result.plannedSliceMs <= DEFAULT_RTX2060_POLICY.maxSliceMs);
        assert.ok(result.dutyGapMs >= DEFAULT_RTX2060_POLICY.minGapMs);
      } else {
        assert.equal(result.plannedSliceMs, 0);
        assert.equal(result.dutyGapMs, DEFAULT_RTX2060_POLICY.backoffGapMs);
      }
    } else {
      assert.equal(result.available, false);
      assert.equal(result.overallVerdict, 0, "unavailable telemetry must preserve UNKNOWN (0)");
    }

    const liveDirect = qualifyLiveHostGpu();
    assert.ok([-1, 0, 1].includes(liveDirect.overallVerdict));
  });
});

describe("gpu-governance boundary enforcement & negative controls", () => {
  it("preserves UNKNOWN (0) on missing, corrupt, or stale telemetry (never fabricates ALLOW)", () => {
    const emptyRes = qualifyGpuTelemetryHost(parseNvidiaSmiCsvLine("", 10));
    assert.equal(emptyRes.overallVerdict, 0);

    const nanRes = qualifyGpuTelemetryHost(parseNvidiaSmiCsvLine("RTX 2060, NaN, 1000, 6144, 30, 115, 10", 10));
    assert.equal(nanRes.overallVerdict, 0);

    const staleSample = parseNvidiaSmiCsvLine("NVIDIA GeForce RTX 2060, 45, 1024, 6144, 35, 115, 15", 2500);
    const staleRes = qualifyGpuTelemetryHost(staleSample);
    assert.equal(staleRes.telemetryVerdict, 0);
    assert.equal(staleRes.plannedSliceMs, 0);
    assert.equal(staleRes.overallVerdict, 0);
  });

  it("enforces thermal hard-stop, early soft-taper, longevity margin (<15 C), VRAM cap, and out-of-domain rejection", () => {
    // Cool green zone -> ALLOW
    const cool = parseNvidiaSmiCsvLine("NVIDIA GeForce RTX 2060, 46, 1024, 6144, 35, 115, 15", 50);
    const coolRes = qualifyGpuTelemetryHost(cool);
    assert.equal(coolRes.overallVerdict, 1);
    assert.equal(coolRes.plannedSliceMs, 16);
    assert.equal(coolRes.dutyGapMs, 5);

    // Early soft-taper zone (64 C between 60 C and 68 C) -> still ALLOW, smaller slice & wider duty gap
    const taper = parseNvidiaSmiCsvLine("NVIDIA GeForce RTX 2060, 64, 1024, 6144, 35, 115, 15", 50);
    const taperRes = qualifyGpuTelemetryHost(taper);
    assert.equal(taperRes.telemetryVerdict, 1);
    assert.ok(taperRes.plannedSliceMs < coolRes.plannedSliceMs);
    assert.ok(taperRes.dutyGapMs > coolRes.dutyGapMs);

    // Thermal hard-stop (>= maxTempC 68 C) -> DENY (-1), slice 0, backoff gap
    const hot = parseNvidiaSmiCsvLine("NVIDIA GeForce RTX 2060, 68, 1024, 6144, 35, 115, 15", 50);
    const hotRes = qualifyGpuTelemetryHost(hot);
    assert.equal(hotRes.telemetryVerdict, -1);
    assert.equal(hotRes.plannedSliceMs, 0);
    assert.equal(hotRes.dutyGapMs, DEFAULT_RTX2060_POLICY.backoffGapMs);
    assert.equal(hotRes.overallVerdict, -1);

    // Longevity margin violation (<15 C below 83 C throttle) -> DENY (-1)
    assert.equal(wasm.gpuGovernance.validateGpuThermalPolicyK3(83, 14, 69, 60), -1);

    // VRAM budget breach (allocated 2000 + req 512 > budget 2048) -> DENY (-1)
    const vramOver = parseNvidiaSmiCsvLine("NVIDIA GeForce RTX 2060, 46, 2000, 6144, 35, 115, 15", 50);
    const vramOverRes = qualifyGpuTelemetryHost(vramOver, { vramBudgetMiB: 2048, vramAllocatedMiB: 2000, vramRequestedMiB: 512 });
    assert.equal(vramOverRes.vramVerdict, -1);
    assert.equal(vramOverRes.overallVerdict, -1);

    // Out-of-domain negative temp -> UNKNOWN (0)
    assert.equal(wasm.gpuGovernance.evaluateGpuTelemetryK3(-5, 60, 68, 83, 15, 35, 74, 115, 15, 60, 0, 50, 2000), 0);
  });
});

describe("gpu-governance live-compiled WASM fail-closed mutation tests", () => {
  const mutants = [
    {
      id: "M1-drop-longevity-margin-15C",
      find: "if minThermalMarginC < 15 { return -1 }",
      replace: "if minThermalMarginC < 5 { return -1 }",
      check: (e) => assert.equal(e.validateGpuThermalPolicyK3(83, 10, 73, 60), -1),
    },
    {
      id: "M2-allow-stale-telemetry",
      find: "if telemetryAgeMs > maxTelemetryAgeMs { return 0 }",
      replace: "if telemetryAgeMs > maxTelemetryAgeMs { return 1 }",
      check: (e) => assert.equal(e.evaluateGpuTelemetryK3(46, 60, 68, 83, 15, 35, 74, 115, 15, 60, 0, 5000, 2000), 0),
    },
    {
      id: "M3-ignore-throttle-flags",
      find: "if throttleFlags != 0 { return -1 }",
      replace: "if throttleFlags == 999999 { return -1 }",
      check: (e) => assert.equal(e.evaluateGpuTelemetryK3(46, 60, 68, 83, 15, 35, 74, 115, 15, 60, 1, 50, 2000), -1),
    },
    {
      id: "M4-allow-hot-gpu-at-maxTempC",
      find: "if tempC >= maxTempC { return -1 }",
      replace: "if tempC > maxTempC { return -1 }",
      check: (e) => assert.equal(e.evaluateGpuTelemetryK3(68, 60, 68, 83, 15, 35, 74, 115, 15, 60, 0, 50, 2000), -1),
    },
    {
      id: "M5-allow-vram-over-budget",
      find: "if requestedBytes > remainingBudget { return -1 }",
      replace: "if requestedBytes > remainingBudget { return 1 }",
      check: (e) => assert.equal(e.admitGpuVramBudget(512, 2000, 2048, 4000, 1024), -1),
    },
    {
      id: "M6-drop-slice-20ms-cap-in-courteous-audit",
      find: "if sliceMs > 20 { return -1 }",
      replace: "if sliceMs > 200 { return -1 }",
      check: (e) => assert.equal(e.auditCourteousComputeK3(10, 50, 0, 0, 50, 10, 1), -1),
    },
  ];

  for (const m of mutants) {
    it("kills live-compiled WASM mutant " + m.id, async () => {
      assert.equal(FUNGI_SRC.includes(m.find), true, "mutant anchor must exist: " + m.id);
      // Baseline pinned WASM must pass the oracle
      m.check(wasm.gpuGovernance);
      // Mutated live-compiled WASM must fail the oracle
      const mutatedSrc = FUNGI_SRC.replace(m.find, m.replace);
      const compiled = await compile(mutatedSrc, "gpu_governance.fungi");
      assert.throws(() => m.check(compiled.exports), "mutant survived: " + m.id);
    });
  }
});
