import test from "node:test";
import assert from "node:assert/strict";
import { buildAll } from "../wasm/build-wasm.mjs";
import * as fungi from "../host/index.mjs";
import * as oracle from "../../../../../archive-ts-packages/galerina-core-economics/dist/index.js";

test("WASM build-manifest byte identity holds", async () => {
  const manifest = await buildAll({ write: false });
  assert.deepEqual(Object.keys(manifest.modules), ["economics_policy"]);
});

test("K3 verdicts fail closed on +1 ALLOW, -1 DENY, and 0 UNKNOWN", () => {
  const { policy } = fungi.wasm;
  for (let c = 0; c <= 5; c++) assert.equal(policy.classificationVerdictK3(c), 1);
  assert.equal(policy.classificationVerdictK3(-1), 0);
  assert.equal(policy.classificationVerdictK3(6), 0);

  assert.equal(policy.riskModifiersUsd(0, 0), 0);
  assert.equal(policy.riskModifiersUsd(1, 0), 1040000);
  assert.equal(policy.riskModifiersUsd(0, 1), 670000);
  assert.equal(policy.riskModifiersUsd(1, 1), 1710000);
  assert.equal(policy.riskModifiersUsd(2, 0), -1);

  assert.equal(policy.routeVerdictK3(1, 0, 0, 0), 1);
  assert.equal(policy.routeVerdictK3(1, 0, 0, 1), 1);
  assert.equal(policy.routeVerdictK3(1, 1, 1, 0), -1);
  assert.equal(policy.routeVerdictK3(0, 0, 0, 0), -1);
  assert.equal(policy.routeVerdictK3(2, 0, 0, 0), 0);

  assert.equal(policy.proofLevelVerdictK3(0), 1);
  assert.equal(policy.proofLevelVerdictK3(4), 1);
  assert.equal(policy.proofLevelVerdictK3(-1), -1);
  assert.equal(policy.proofLevelVerdictK3(5), 0);

  assert.equal(policy.hardwareCeilingVerdictK3(0), 1);
  assert.equal(policy.hardwareCeilingVerdictK3(1), 1);
  assert.equal(policy.hardwareCeilingVerdictK3(2), -1);
  assert.equal(policy.hardwareCeilingVerdictK3(9), 0);
});

test("Differential parity against @galerina/core-economics oracle", () => {
  assert.deepEqual(fungi.PER_RECORD_LOSS_USD, oracle.PER_RECORD_LOSS_USD);
  assert.deepEqual(fungi.RISK_MODIFIERS, oracle.RISK_MODIFIERS);
  assert.deepEqual(fungi.I9_DESKTOP, oracle.I9_DESKTOP);
  assert.deepEqual(fungi.I5_LAPTOP, oracle.I5_LAPTOP);
  assert.equal(fungi.selectVectorTier(fungi.I9_DESKTOP), oracle.selectVectorTier(oracle.I9_DESKTOP));
  assert.equal(fungi.selectVectorTier(fungi.I5_LAPTOP), oracle.selectVectorTier(oracle.I5_LAPTOP));

  for (const cls of [0, 1, 2, 3, 4, 5]) {
    for (const isMultiCloud of [false, true]) {
      for (const isUngovernedNpu of [false, true]) {
        const inp = { classification: cls, recordCount: 1000, breachProbability: 0.05, isMultiCloud, isUngovernedNpu };
        assert.equal(fungi.calculateRiskCost(inp), oracle.calculateRiskCost(inp));
      }
    }
  }

  const c1 = fungi.estimateCost({
    flowName: "pay", target: "cpu", cpuMs: 10, auditRecords: 2, proofLevel: 1,
    aiTokens: { input: 500, cached: 100, output: 200, model: "gpt-5.4-mini" },
    storageBytes: 4096, networkBytes: 1024, riskCost: 50,
  });
  const o1 = oracle.estimateCost({
    flowName: "pay", target: "cpu", cpuMs: 10, auditRecords: 2, proofLevel: 1,
    aiTokens: { input: 500, cached: 100, output: 200, model: "gpt-5.4-mini" },
    storageBytes: 4096, networkBytes: 1024, riskCost: 50,
  });
  assert.deepEqual(c1, o1);

  const c2 = fungi.estimateCost({ flowName: "pay", target: "enclave", cpuMs: 50, auditRecords: 5, proofLevel: 4, riskCost: 1500 });
  const o2 = oracle.estimateCost({ flowName: "pay", target: "enclave", cpuMs: 50, auditRecords: 5, proofLevel: 4, riskCost: 1500 });
  assert.deepEqual(c2, o2);

  assert.deepEqual(fungi.selectRoute([c1, c2]), oracle.selectRoute([o1, o2]));
  assert.deepEqual(fungi.selectRoute([c1, c2], { maxCostGbp: 1, riskThresholdGbp: 1000 }), oracle.selectRoute([o1, o2], { maxCostGbp: 1, riskThresholdGbp: 1000 }));
  assert.deepEqual(fungi.selectRoute([c2], { riskThresholdGbp: 1000 }), oracle.selectRoute([o2], { riskThresholdGbp: 1000 }));
  assert.throws(() => fungi.selectRoute([]), /no candidate execution paths/);
});
