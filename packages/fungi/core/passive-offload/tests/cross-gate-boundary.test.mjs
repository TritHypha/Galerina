import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import * as L from "../../../../../packages-ts/galerina-core-compiler/dist/index.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PASSIVE_ROOT = path.resolve(HERE, "..");
const GOV_FUNGI = path.resolve(HERE, "..", "..", "gpu-governance", "gpu_governance.fungi");

const wasmBytes = fs.readFileSync(path.join(PASSIVE_ROOT, "wasm", "passive_offload.wasm"));
const { instance } = await WebAssembly.instantiate(wasmBytes, {});
const router = instance.exports;

async function compileGovernance(src) {
  const p = L.parseProgram(src, "gpu_governance.fungi", { requireVersionHeader: true });
  const parseErrs = (p.diagnostics ?? []).filter((d) => d.severity === "error");
  assert.equal(parseErrs.length, 0, parseErrs.map((e) => e.message).join("; "));
  const tc = L.checkTypes(p.ast);
  const tcErrs = (tc.diagnostics ?? []).filter((d) => d.severity === "error");
  assert.equal(tcErrs.length, 0, tcErrs.map((e) => e.message).join("; "));
  const ovf = L.checkI32OverflowRanges(p.ast, { strictUnknownAsError: true });
  assert.equal(ovf.diagnostics.length, 0, JSON.stringify(ovf.diagnostics));
  const fx = L.checkEffects(p.flows, p.ast);
  const { gir } = L.emitGIR(p.ast, p.flows, fx);
  const wat = L.renderWAT(L.buildWATModuleFromGIR(gir, undefined, "wasm-standalone", p.ast, true));
  const asm = await L.assembleWAT(wat);
  assert.ok(asm.valid && asm.diagnostics.length === 0, JSON.stringify(asm.diagnostics));
  const { instance: gov } = await WebAssembly.instantiate(asm.wasm, {});
  return gov.exports;
}

const gov = await compileGovernance(fs.readFileSync(GOV_FUNGI, "utf8"));

function legalGovernorTaper(slowdown) {
  return slowdown - 15 - 4 >= 30;
}

function expectRouterGpu(row) {
  if (row.gpuPresent !== 1) return false;
  if (row.ageMs > 2000) return false;
  if (!legalGovernorTaper(row.slowdown)) return false;
  if (row.tempC >= 75) return false;
  if (row.tempC >= row.slowdown - 15) return false;
  if (row.powerW * 100 > row.boardW * 65) return false;
  if (row.utilPct > 65) return false;
  if (row.throttleFlags !== 0) return false;
  return true;
}

function expectGovernorAllow(row) {
  if (row.gpuPresent !== 1) return false;
  if (row.ageMs > 2000) return false;
  if (!legalGovernorTaper(row.slowdown)) return false;
  const maxTempC = Math.min(75, row.slowdown - 15);
  if (row.tempC >= maxTempC) return false;
  if (row.powerW > 123) return false;
  if (row.utilPct > 65) return false;
  if (row.throttleFlags !== 0) return false;
  if (123 * 100 > row.boardW * 65) return false;
  return true;
}

function expectVerifierAllow(row) {
  if (!expectGovernorAllow(row)) return false;
  if (row.exactMode === 0 && row.maxAllowedErrorMicros < 1) return false;
  if (row.authorityMode !== 1 || row.exactMode !== 1) return false;
  if (row.maxAbsErrorMicros !== 0) return false;
  if (row.compared !== row.total || row.total < 1) return false;
  if (row.spotCount !== row.compared) return false;
  return true;
}

function callRouter(row) {
  const present = row.gpuPresent === 1;
  return router.selectComputeTier(
    1,
    5000,
    50000,
    2000,
    1,
    1,
    0,
    present ? row.tempC : 0,
    present ? row.slowdown : 0,
    present ? row.powerW : 0,
    present ? row.boardW : 0,
    present ? row.utilPct : 0,
    present ? row.throttleFlags : 0,
    52,
    row.ageMs,
    row.gpuPresent,
    1,
  );
}

function callGovernor(row) {
  if (row.gpuPresent !== 1) {
    return gov.evaluateGpuTelemetryK3(0, 60, 68, 83, 15, 0, 120, 0, 0, 60, 0, row.ageMs, 2000);
  }
  const maxTempC = Math.min(75, row.slowdown - 15);
  return gov.evaluateGpuTelemetryK3(
    row.tempC,
    30,
    maxTempC,
    row.slowdown,
    15,
    row.powerW,
    123,
    row.boardW,
    row.utilPct,
    65,
    row.throttleFlags,
    row.ageMs,
    2000,
  );
}

function callVerifier(row) {
  const present = row.gpuPresent === 1;
  return router.verifyOffloadResult(
    1,
    row.exactMode,
    row.spotCount,
    row.maxAbsErrorMicros,
    row.maxAllowedErrorMicros,
    present ? row.tempC : 0,
    present ? row.slowdown : 0,
    present ? row.powerW : 0,
    present ? row.boardW : 0,
    present ? row.utilPct : 0,
    present ? row.throttleFlags : 0,
    row.ageMs,
    row.authorityMode,
    row.compared,
    row.total,
  );
}

const base = {
  gpuPresent: 1,
  tempC: 50,
  slowdown: 90,
  powerW: 50,
  boardW: 190,
  utilPct: 10,
  throttleFlags: 0,
  ageMs: 250,
  exactMode: 1,
  maxAbsErrorMicros: 0,
  maxAllowedErrorMicros: 0,
  authorityMode: 1,
  spotCount: 64,
  compared: 64,
  total: 64,
};

const rows = [
  { name: "74 C full exact", ...base, tempC: 74 },
  { name: "75 C", ...base, tempC: 75 },
  { name: "76 C", ...base, tempC: 76 },
  { name: "stale 2001 ms", ...base, ageMs: 2001 },
  { name: "66 percent util", ...base, utilPct: 66 },
  { name: "throttle flags", ...base, throttleFlags: 4 },
  { name: "zero tolerance", ...base, exactMode: 0, maxAllowedErrorMicros: 0, maxAbsErrorMicros: 0 },
  { name: "missing GPU", ...base, gpuPresent: 0, tempC: 0, slowdown: 0, powerW: 0, boardW: 0, utilPct: 0 },
  {
    name: "partial spot-check",
    ...base,
    authorityMode: 0,
    exactMode: 1,
    spotCount: 64,
    compared: 64,
    total: 1048576,
  },
];

describe("cross-gate boundary matrix", () => {
  it("has 0 router/governor/verifier disagreements on the required boundaries", () => {
    const evidence = [];
    let disagreements = 0;
    for (const row of rows) {
      const tier = callRouter(row);
      const governor = callGovernor(row);
      const verifier = callVerifier(row);
      const routerGpu = tier === 2 || tier === 3;
      const governorAllow = governor === 1;
      const verifierAllow = verifier === 1;
      const wantRouter = expectRouterGpu(row);
      const wantGovernor = expectGovernorAllow(row);
      const wantVerifier = expectVerifierAllow(row);
      const rowHits = [];
      if (wantRouter !== wantGovernor) rowHits.push("expected-router-governor");
      if (routerGpu !== wantRouter) rowHits.push("router");
      if (governorAllow !== wantGovernor) rowHits.push("governor");
      if (verifierAllow !== wantVerifier) rowHits.push("verifier");
      if (routerGpu && !governorAllow) rowHits.push("router-admits-governor-refuses");
      if (verifierAllow && !governorAllow) rowHits.push("verifier-admits-governor-refuses");
      if (verifierAllow && !wantVerifier) rowHits.push("verifier-partial-authority");
      if (row.name === "missing GPU" && tier === -11) rowHits.push("missing-gpu-faulted");
      if (row.name === "partial spot-check" && verifierAllow) rowHits.push("partial-allow");
      disagreements += rowHits.length;
      evidence.push({
        name: row.name,
        tier,
        governor,
        verifier,
        routerGpu,
        governorAllow,
        verifierAllow,
        hits: rowHits,
      });
    }
    assert.equal(disagreements, 0, JSON.stringify(evidence, null, 2));
    const partial = evidence.find((e) => e.name === "partial spot-check");
    assert.equal(partial.verifier, 0);
    assert.equal(partial.verifierAllow, false);
  });

  it("sweeps slowdown 40..115 C against every temp 0..115 C with 0 disagreements", () => {
    let checked = 0;
    let disagreements = 0;
    const samples = [];
    for (let slowdown = 40; slowdown <= 115; slowdown++) {
      for (let temp = 0; temp <= 115; temp++) {
        const row = { ...base, gpuPresent: 1, slowdown, tempC: temp };
        const tier = callRouter(row);
        const governor = callGovernor(row);
        const verifier = callVerifier(row);
        const routerGpu = tier === 2 || tier === 3;
        const governorAllow = governor === 1;
        const verifierAllow = verifier === 1;
        checked += 1;
        if (routerGpu !== governorAllow || verifierAllow !== governorAllow) {
          disagreements += 1;
          if (samples.length < 8) {
            samples.push({ slowdown, temp, tier, governor, verifier });
          }
        }
      }
    }
    assert.equal(checked, 76 * 116);
    assert.equal(disagreements, 0, JSON.stringify(samples));
    const atCeiling = { ...base, gpuPresent: 1, slowdown: 84, tempC: 69 };
    const belowCeiling = { ...base, gpuPresent: 1, slowdown: 84, tempC: 68 };
    const illegal = { ...base, gpuPresent: 1, slowdown: 48, tempC: 20 };
    const firstLegal = { ...base, gpuPresent: 1, slowdown: 49, tempC: 33 };
    assert.equal(callRouter(atCeiling) === 2 || callRouter(atCeiling) === 3, false);
    assert.notEqual(callGovernor(atCeiling), 1);
    assert.notEqual(callVerifier(atCeiling), 1);
    assert.equal(callRouter(belowCeiling), 2);
    assert.equal(callGovernor(belowCeiling), 1);
    assert.equal(callVerifier(belowCeiling), 1);
    assert.equal(callRouter(illegal) === 2 || callRouter(illegal) === 3, false);
    assert.notEqual(callGovernor(illegal), 1);
    assert.notEqual(callVerifier(illegal), 1);
    assert.equal(callRouter(firstLegal), 2);
    assert.equal(callGovernor(firstLegal), 1);
    assert.equal(callVerifier(firstLegal), 1);
  });
});
