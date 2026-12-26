/**
 * Core Galerina GPU Governance — Live WASM Verification & Anti-Vacuity Mutant Suite
 * Owner decisions 2026-12-19: t1203u (core GPU governance), t1204u (hardware-longevity
 * thermal cushion & early soft-taper), t1206u (operational 10 uJ/unit energy
 * budget, NVIDIA NVSentinel/DCGM Thermal Margin, and BOINC courteous compute).
 * Full ISO/IEC 21031 SCI is not claimed.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as L from "../../../../../packages-ts/galerina-core-compiler/dist/index.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FUNGI_PATH = path.join(HERE, "..", "gpu_governance.fungi");
const FUNGI_SRC = fs.readFileSync(FUNGI_PATH, "utf8");

async function compileToWasm(src, filename = "gpu_governance.fungi") {
  const p = L.parseProgram(src, filename, { requireVersionHeader: true });
  const parseErrs = (p.diagnostics ?? []).filter((d) => d.severity === "error");
  assert.equal(parseErrs.length, 0, "parse errors: " + parseErrs.map((e) => e.message).join("; "));
  const tc = L.checkTypes(p.ast);
  const tcErrs = (tc.diagnostics ?? []).filter((d) => d.severity === "error");
  assert.equal(tcErrs.length, 0, "type errors: " + tcErrs.map((e) => e.message).join("; "));
  const ovf = L.checkI32OverflowRanges(p.ast, { strictUnknownAsError: true });
  assert.equal(ovf.diagnostics.length, 0, "strict i32 overflow diagnostics: " + JSON.stringify(ovf.diagnostics));
  const fx = L.checkEffects(p.flows, p.ast);
  const { gir } = L.emitGIR(p.ast, p.flows, fx);
  const wat = L.renderWAT(L.buildWATModuleFromGIR(gir, undefined, "wasm-standalone", p.ast, true));
  const asm = await L.assembleWAT(wat);
  assert.ok(asm.valid && asm.diagnostics.length === 0, "WAT assembly failed: " + JSON.stringify(asm.diagnostics));
  const { instance } = await WebAssembly.instantiate(asm.wasm, {});
  return { exports: instance.exports, wasmBytes: asm.wasm.length, wat };
}

// Reference RTX 2060 hardware-longevity profile:
// 83 C SKU slowdown temp, 15 C thermal cushion -> 68 C hard cap, 60 C early soft-taper,
// 190 W board TDP -> 120 W cap (63.1% <= 65%), 60% util cap (<= 65%), 2000 ms freshness.
const RTX2060 = {
  tempC: 54,
  taperStartTempC: 60,
  maxTempC: 68,
  throttleTempC: 83,
  minThermalMarginC: 15,
  powerW: 95,
  maxPowerW: 120,
  boardPowerLimitW: 190,
  utilPct: 48,
  maxUtilPct: 60,
  throttleFlags: 0,
  telemetryAgeMs: 250,
  maxTelemetryAgeMs: 2000,
};

function callTelemetry(exp, overrides = {}) {
  const c = { ...RTX2060, ...overrides };
  return exp.evaluateGpuTelemetryK3(
    c.tempC,
    c.taperStartTempC,
    c.maxTempC,
    c.throttleTempC,
    c.minThermalMarginC,
    c.powerW,
    c.maxPowerW,
    c.boardPowerLimitW,
    c.utilPct,
    c.maxUtilPct,
    c.throttleFlags,
    c.telemetryAgeMs,
    c.maxTelemetryAgeMs,
  );
}

const COMPILED = await compileToWasm(FUNGI_SRC);
const E = COMPILED.exports;

describe("Core Galerina GPU Governance — Compiler & Strict i32 Safety", () => {
  it("compiles with 0 parse/type errors, 0 strict i32 overflow diagnostics, and valid WASM", () => {
    assert.ok(COMPILED.wasmBytes > 0, "WASM binary must be non-empty");
    assert.equal(typeof E.validateGpuThermalPolicyK3, "function");
    assert.equal(typeof E.evaluateGpuTelemetryK3, "function");
    assert.equal(typeof E.planGpuDispatchSlice, "function");
    assert.equal(typeof E.recommendGpuDutyGapMs, "function");
    assert.equal(typeof E.admitGpuVramBudget, "function");
    assert.equal(typeof E.admitGpuCandidateK3, "function");
    assert.equal(typeof E.auditCourteousComputeK3, "function");
    assert.equal(typeof E.computeEnergyIntensity10uJ, "function");
    assert.equal(typeof E.auditOperationalEnergyBudgetK3, "function");
    assert.equal(typeof E.computeSciEnergyMillijoulesPerUnit, "undefined");
    assert.equal(typeof E.auditIso21031ComplianceK3, "undefined");
    assert.equal(typeof E.__fungi_trap_reason_get, "function");
  });
});

describe("1. Hardware-Longevity Thermal Cushion & K3 Telemetry Gate", () => {
  it("ALLOWS cool, fresh, unthrottled RTX 2060 within longevity headroom", () => {
    assert.equal(E.validateGpuThermalPolicyK3(83, 15, 68, 60), 1);
    assert.equal(callTelemetry(E), 1);
  });

  it("DENIES configurations too close to hardware throttle (t1204u longevity invariant)", () => {
    // Margin < 15 C denied even if maxTempC is below throttleTempC
    assert.equal(E.validateGpuThermalPolicyK3(83, 10, 73, 65), -1);
    assert.equal(callTelemetry(E, { minThermalMarginC: 10, maxTempC: 73 }), -1);
    // maxTempC = 70 violates 83 - 15 = 68 safe ceiling
    assert.equal(E.validateGpuThermalPolicyK3(83, 15, 70, 60), -1);
    assert.equal(callTelemetry(E, { maxTempC: 70 }), -1);
    // Taper band < 4 C denied (e.g. 66..68)
    assert.equal(E.validateGpuThermalPolicyK3(83, 15, 68, 66), -1);
  });

  it("returns UNKNOWN (0) fail-closed on stale telemetry or invalid/negative ceilings", () => {
    assert.equal(callTelemetry(E, { telemetryAgeMs: 2001 }), 0);
    assert.equal(callTelemetry(E, { telemetryAgeMs: -1 }), 0);
    assert.equal(callTelemetry(E, { maxTelemetryAgeMs: 0 }), 0);
    assert.equal(callTelemetry(E, { tempC: -5 }), 0);
    assert.equal(callTelemetry(E, { powerW: -1 }), 0);
    assert.equal(callTelemetry(E, { maxPowerW: 0 }), 0);
    assert.equal(callTelemetry(E, { utilPct: 101 }), 0);
    assert.equal(callTelemetry(E, { throttleFlags: -1 }), 0);
  });

  it("DENIES (-1) on hardware throttle flags, over-temp, over-power, or excessive >65% caps", () => {
    assert.equal(callTelemetry(E, { throttleFlags: 1 }), -1);
    assert.equal(callTelemetry(E, { throttleFlags: 8 }), -1);
    assert.equal(callTelemetry(E, { tempC: 68 }), -1); // >= maxTempC
    assert.equal(callTelemetry(E, { powerW: 121 }), -1);
    assert.equal(callTelemetry(E, { utilPct: 61 }), -1);
    // Configured power cap > 65% of 190 W (124 W = 65.26%) -> DENY
    assert.equal(callTelemetry(E, { maxPowerW: 124 }), -1);
    // Configured util cap > 65% -> DENY
    assert.equal(callTelemetry(E, { maxUtilPct: 66 }), -1);
  });
});

describe("2. Early Soft-Taper, Bounded Dispatch Slice & Mandatory Duty-Cycle Gap", () => {
  it("clamps dispatch slice to <= 20 ms and monotonically shrinks across early soft-taper (60..67 C)", () => {
    // Cool below taperStartTempC=60: clamped to maxSliceMs=16
    assert.equal(E.planGpuDispatchSlice(1, 52, 60, 68, 90, 120, 40, 16), 16);
    assert.equal(E.planGpuDispatchSlice(1, 60, 60, 68, 90, 120, 16, 16), 16);

    const slices = [];
    for (let t = 60; t <= 67; t++) {
      const s = E.planGpuDispatchSlice(1, t, 60, 68, 90, 120, 16, 16);
      assert.ok(s >= 1 && s <= 16, `slice at ${t}C must stay in [1,16], got ${s}`);
      slices.push(s);
    }
    for (let i = 1; i < slices.length; i++) {
      assert.ok(slices[i] <= slices[i - 1], `monotonic shrink violated: ${slices}`);
    }
    assert.ok(slices[slices.length - 1] < slices[0], `early soft-taper must strictly shrink slice: ${slices}`);

    // At hard cap (68 C) or on UNKNOWN (0) / DENY (-1) -> pause (0)
    assert.equal(E.planGpuDispatchSlice(1, 68, 60, 68, 90, 120, 16, 16), 0);
    assert.equal(E.planGpuDispatchSlice(0, 52, 60, 68, 90, 120, 16, 16), 0);
    assert.equal(E.planGpuDispatchSlice(-1, 52, 60, 68, 90, 120, 16, 16), 0);
    // Rejects maxSliceMs > 20
    assert.equal(E.planGpuDispatchSlice(1, 52, 60, 68, 90, 120, 25, 25), 0);
  });

  it("tapers slice when power exceeds 80% of conservative maxPowerW", () => {
    const coolLowPow = E.planGpuDispatchSlice(1, 52, 60, 68, 90, 120, 20, 20);
    const coolHighPow = E.planGpuDispatchSlice(1, 52, 60, 68, 118, 120, 20, 20);
    assert.equal(coolLowPow, 20);
    assert.ok(coolHighPow < coolLowPow && coolHighPow >= 1, `expected power taper < 20, got ${coolHighPow}`);
  });

  it("monotonically widens duty-cycle gap across early soft-taper and backs off on UNKNOWN/DENY", () => {
    assert.equal(E.recommendGpuDutyGapMs(1, 52, 60, 68, 30, 60, 10, 500), 10);

    const gaps = [];
    for (let t = 60; t <= 67; t++) {
      const g = E.recommendGpuDutyGapMs(1, t, 60, 68, 30, 60, 10, 500);
      assert.ok(g >= 10 && g <= 500, `gap at ${t}C out of bounds: ${g}`);
      gaps.push(g);
    }
    for (let i = 1; i < gaps.length; i++) {
      assert.ok(gaps[i] >= gaps[i - 1], `monotonic gap widen violated: ${gaps}`);
    }
    assert.ok(gaps[gaps.length - 1] > gaps[0], `early soft-taper must strictly widen gap: ${gaps}`);

    assert.equal(E.recommendGpuDutyGapMs(0, 52, 60, 68, 30, 60, 10, 500), 500);
    assert.equal(E.recommendGpuDutyGapMs(-1, 52, 60, 68, 30, 60, 10, 500), 500);
    // Rejects minGapMs < 5 with fail-closed 5000 ms cooldown
    assert.equal(E.recommendGpuDutyGapMs(1, 52, 60, 68, 30, 60, 2, 500), 5000);
  });
});

describe("3. Fixed VRAM Committed-Arena Budget & Desktop Reserve", () => {
  it("ALLOWS within fixed budget & reserve, UNKNOWN on unreadable VRAM, DENY on overflow/reserve breach", () => {
    // MiB example on 6144 MiB RTX 2060: budget 1024, allocated 256, req 512, free 4096, reserve 1536
    assert.equal(E.admitGpuVramBudget(512, 256, 1024, 4096, 1536), 1);
    // UNKNOWN on unreadable/invalid free VRAM or reserve
    assert.equal(E.admitGpuVramBudget(512, 256, 1024, 0, 1536), 0);
    assert.equal(E.admitGpuVramBudget(512, 256, 1024, -1, 1536), 0);
    assert.equal(E.admitGpuVramBudget(512, 256, 1024, 4096, 0), 0);
    // DENY on dynamic growth beyond fixed budget
    assert.equal(E.admitGpuVramBudget(800, 256, 1024, 4096, 1536), -1);
    // DENY when encroaching on desktop/system reserve (free=2000, reserve=1536 -> avail=464 < 512)
    assert.equal(E.admitGpuVramBudget(512, 0, 1024, 2000, 1536), -1);
  });
});

describe("4. Untrusted GPU Candidate -> Independent CPU Verification Gate", () => {
  it("requires explicit (1,1,1); UNKNOWN on unverified; DENY on any failure", () => {
    assert.equal(E.admitGpuCandidateK3(1, 1, 1), 1);
    assert.equal(E.admitGpuCandidateK3(0, 1, 1), 0);
    assert.equal(E.admitGpuCandidateK3(1, 0, 1), 0);
    assert.equal(E.admitGpuCandidateK3(1, 1, 0), 0);
    assert.equal(E.admitGpuCandidateK3(-1, 1, 1), -1);
    assert.equal(E.admitGpuCandidateK3(1, -1, 1), -1);
    assert.equal(E.admitGpuCandidateK3(1, 1, -1), -1);
    // Strong Kleene: DENY dominates UNKNOWN
    assert.equal(E.admitGpuCandidateK3(-1, 0, 0), -1);
  });
});

describe("5. Operational 10 uJ energy budget & BOINC Courteous Compute (t1206u)", () => {
  it("verifies BOINC courteous compute headroom rules", () => {
    // Non-worker CPU 15% <= 25%, desktop idle, slice 16 <= 20, gap 10 >= 5, VRAM ALLOW
    assert.equal(E.auditCourteousComputeK3(15, 25, 0, 1, 16, 10, 1), 1);
    // Non-worker CPU > 25% -> DENY
    assert.equal(E.auditCourteousComputeK3(26, 25, 0, 1, 16, 10, 1), -1);
    // Desktop in use while suspendWhileDesktopInUse=1 -> DENY
    assert.equal(E.auditCourteousComputeK3(10, 25, 1, 1, 16, 10, 1), -1);
    // Desktop in use while suspendWhileDesktopInUse=0 -> ALLOW (still bounded)
    assert.equal(E.auditCourteousComputeK3(10, 25, 1, 0, 16, 10, 1), 1);
    // Slice > 20 ms or gap < 5 ms -> DENY
    assert.equal(E.auditCourteousComputeK3(10, 25, 0, 0, 25, 10, 1), -1);
    assert.equal(E.auditCourteousComputeK3(10, 25, 0, 0, 16, 4, 1), -1);
    // VRAM UNKNOWN -> UNKNOWN; VRAM DENY -> DENY
    assert.equal(E.auditCourteousComputeK3(10, 25, 0, 0, 16, 10, 0), 0);
    assert.equal(E.auditCourteousComputeK3(10, 25, 0, 0, 16, 10, -1), -1);
  });

  it("computes operational 10 uJ/unit intensity and audits the budget without an ISO claim", () => {
    // 100.0 W (1000 deciW) for 10000 ms (100000 tenth-ms) over 500 units
    // = 100,000,000 / 500 = 200,000 units of 10 uJ (= 2000 mJ, E/R only).
    const perUnit = E.computeEnergyIntensity10uJ(1000, 100000, 500);
    assert.equal(perUnit, 200000);
    assert.equal(E.computeEnergyIntensity10uJ(1000, 100000, 0), -1);
    assert.equal(E.computeEnergyIntensity10uJ(20001, 100000, 500), -1);
    // Positive power must not truncate to 0.
    assert.equal(E.computeEnergyIntensity10uJ(10, 1, 100000), 1);
    assert.equal(E.computeEnergyIntensity10uJ(0, 10, 100), 0);

    assert.equal(E.auditOperationalEnergyBudgetK3(1, 1, perUnit, 250000, 1), 1);
    assert.equal(E.auditOperationalEnergyBudgetK3(1, 1, perUnit, 150000, 1), -1);
    assert.equal(E.auditOperationalEnergyBudgetK3(1, 1, -1, 250000, 1), 0);
    assert.equal(E.auditOperationalEnergyBudgetK3(0, 1, perUnit, 250000, 1), 0);
    assert.equal(E.auditOperationalEnergyBudgetK3(-1, 1, perUnit, 250000, 1), -1);
    assert.equal(FUNGI_SRC.includes("auditIso21031ComplianceK3"), false);
    assert.equal(FUNGI_SRC.includes("computeSciEnergyMillijoulesPerUnit"), false);
  });
});

describe("6. Boundary & i32 Extremes (Zero Overflow Traps)", () => {
  it("handles i32 min/max inputs across every flow without trapping", () => {
    const I32_MAX = 2147483647;
    const I32_MIN = -2147483648;
    E.__fungi_trap_reason_clear();

    assert.equal(E.validateGpuThermalPolicyK3(I32_MAX, I32_MAX, I32_MAX, I32_MAX), 0);
    assert.equal(E.validateGpuThermalPolicyK3(I32_MIN, I32_MIN, I32_MIN, I32_MIN), 0);
    assert.equal(callTelemetry(E, { tempC: I32_MAX, powerW: I32_MAX, telemetryAgeMs: I32_MAX }), 0);
    assert.equal(callTelemetry(E, { tempC: I32_MIN, powerW: I32_MIN, telemetryAgeMs: I32_MIN }), 0);
    assert.equal(E.admitGpuVramBudget(I32_MAX, 0, I32_MAX, I32_MAX, 1), -1);
    assert.equal(E.admitGpuVramBudget(0, I32_MAX, I32_MAX, I32_MAX, 1), 1);
    assert.equal(E.admitGpuVramBudget(I32_MIN, I32_MIN, I32_MIN, I32_MIN, I32_MIN), 0);
    // Max legal 10 uJ input: 20000 * 100000 = 2,000,000,000 < 2,147,483,647
    assert.equal(E.computeEnergyIntensity10uJ(20000, 100000, 1), 2000000000);
    assert.equal(E.computeEnergyIntensity10uJ(I32_MAX, I32_MAX, 1), -1);
    assert.equal(E.__fungi_trap_reason_get(), 0, "no i32 overflow trap may fire on extreme inputs");
  });
});

describe("7. Anti-Vacuity Mutants (Every Core Guard Must Be Caught)", () => {
  const mutants = [
    {
      name: "M1: drop telemetry freshness check",
      find: "if telemetryAgeMs > maxTelemetryAgeMs { return 0 }",
      replace: "// MUTANT M1: freshness dropped",
      probe: (exp) => assert.equal(callTelemetry(exp, { telemetryAgeMs: 9999 }), 0),
    },
    {
      name: "M2: drop hardware throttle flag check",
      find: "if throttleFlags != 0 { return -1 }",
      replace: "// MUTANT M2: throttle dropped",
      probe: (exp) => assert.equal(callTelemetry(exp, { throttleFlags: 4 }), -1),
    },
    {
      name: "M3: drop thermal-margin-below-throttle invariant (t1204u)",
      find: "if minThermalMarginC < 15 { return -1 }",
      replace: "// MUTANT M3: minThermalMarginC dropped",
      probe: (exp) => assert.equal(E.validateGpuThermalPolicyK3(83, 5, 78, 70) === -1 && exp.validateGpuThermalPolicyK3(83, 5, 78, 70) === -1, true),
    },
    {
      name: "M4: drop early soft-taper thermal shrink (t1204u)",
      find: "if tempC <= taperStartTempC { return 100 }",
      replace: "if tempC <= maxTempC { return 100 } // MUTANT M4: early taper disabled",
      probe: (exp) => {
        const atStart = exp.planGpuDispatchSlice(1, 60, 60, 68, 90, 120, 16, 16);
        const nearCap = exp.planGpuDispatchSlice(1, 67, 60, 68, 90, 120, 16, 16);
        assert.ok(nearCap < atStart, "expected early soft-taper shrink");
      },
    },
    {
      name: "M5: drop 65% board power headroom cap",
      find: "if maxPowerScaled > boardCapScaled { return -1 }",
      replace: "// MUTANT M5: 65% power cap dropped",
      probe: (exp) => assert.equal(callTelemetry(exp, { maxPowerW: 180, powerW: 100 }), -1),
    },
    {
      name: "M6: drop VRAM desktop/system reserve check",
      find: "if requestedBytes > availableAboveReserve { return -1 }",
      replace: "// MUTANT M6: VRAM reserve dropped",
      probe: (exp) => assert.equal(exp.admitGpuVramBudget(512, 0, 1024, 2000, 1536), -1),
    },
    {
      name: "M7: drop independent CPU verification check",
      find: "if cpuVerified != 1 { return 0 }",
      replace: "// MUTANT M7: CPU verification dropped",
      probe: (exp) => assert.equal(exp.admitGpuCandidateK3(0, 1, 1), 0),
    },
    {
      name: "M8: drop BOINC non-worker CPU load reserve check (t1206u)",
      find: "if nonWorkerCpuLoadPct > maxNonWorkerCpuPct { return -1 }",
      replace: "// MUTANT M8: BOINC CPU reserve dropped",
      probe: (exp) => assert.equal(exp.auditCourteousComputeK3(40, 25, 0, 0, 16, 10, 1), -1),
    },
    {
      name: "M9: drop operational 10 uJ energy budget check (t1206u)",
      find: "if energy10uJPerUnit > maxEnergy10uJPerUnit { return -1 }",
      replace: "// MUTANT M9: energy budget dropped",
      probe: (exp) => assert.equal(exp.auditOperationalEnergyBudgetK3(1, 1, 5000, 2000, 1), -1),
    },
  ];

  for (const m of mutants) {
    it(`catches ${m.name}`, async () => {
      assert.ok(FUNGI_SRC.includes(m.find), `mutant anchor missing for ${m.name}`);
      const mutatedSrc = FUNGI_SRC.replace(m.find, m.replace);
      const mutated = await compileToWasm(mutatedSrc, "mutant.fungi");
      let caught = false;
      try {
        m.probe(mutated.exports);
      } catch {
        caught = true;
      }
      assert.equal(caught, true, `MUTANT ESCAPED: ${m.name}`);
    });
  }
});

describe("Audit #10: canonical K3 wire boundary conversion", () => {
  it("maps internal (1/0/-1) <-> canonical K3 wire (+1/-128/-1) and fails closed on out-of-domain values", () => {
    assert.equal(E.internalVerdictToK3Wire(1), 1);
    assert.equal(E.internalVerdictToK3Wire(-1), -1);
    assert.equal(E.internalVerdictToK3Wire(0), -128);
    assert.equal(E.internalVerdictToK3Wire(2), -128);
    assert.equal(E.internalVerdictToK3Wire(-2), -128);
    assert.equal(E.internalVerdictToK3Wire(-128), -128);
    assert.equal(E.k3WireToInternalVerdict(1), 1);
    assert.equal(E.k3WireToInternalVerdict(-1), -1);
    assert.equal(E.k3WireToInternalVerdict(-128), 0);
    assert.equal(E.k3WireToInternalVerdict(0), 0);
    assert.equal(E.k3WireToInternalVerdict(42), 0);
  });
});
