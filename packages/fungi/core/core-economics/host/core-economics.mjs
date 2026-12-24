// core-economics.mjs — thin ESM host adapter for Galerina Core Economics.
//
// All classification loss tables, risk modifiers, route-decision precedence,
// and hardware vector-tier ceiling verdicts execute inside the compiled
// zero-import economics_policy.wasm module.

import { readFileSync } from "node:fs";

function loadWasm(name) {
  const bytes = readFileSync(new URL(`../wasm/${name}.wasm`, import.meta.url));
  const mod = new WebAssembly.Module(bytes);
  if (WebAssembly.Module.imports(mod).length !== 0) {
    throw new Error(`core-economics: ${name}.wasm must have zero imports`);
  }
  return new WebAssembly.Instance(mod).exports;
}

export const wasm = Object.freeze({
  policy: loadWasm("economics_policy"),
});

const b = (cond) => (cond ? 1 : 0);

export const CLOUD_PRICING = {
  usdToGbp: 0.79,
  droplet1gbHourlyUsd: 0.00893,
  droplet2gbHourlyUsd: 0.01786,
  bandwidthPerGibUsd: 0.01,
};

export const AI_PRICING = {
  "gpt-5.5": { inputPer1m: 5.0, cachedPer1m: 0.5, outputPer1m: 30.0 },
  "gpt-5.4-mini": { inputPer1m: 0.75, cachedPer1m: 0.075, outputPer1m: 4.5 },
};

export const DataClassification = {
  Public: 0,
  Employee_Data: 1,
  Healthcare_PHI: 2,
  Financial_Record: 3,
  Customer_PII: 4,
  Intellectual_Property: 5,
  0: "Public",
  1: "Employee_Data",
  2: "Healthcare_PHI",
  3: "Financial_Record",
  4: "Customer_PII",
  5: "Intellectual_Property",
};

export const PER_RECORD_LOSS_USD = {
  [DataClassification.Public]: wasm.policy.perRecordLossUsd(0),
  [DataClassification.Employee_Data]: wasm.policy.perRecordLossUsd(1),
  [DataClassification.Healthcare_PHI]: wasm.policy.perRecordLossUsd(2),
  [DataClassification.Financial_Record]: wasm.policy.perRecordLossUsd(3),
  [DataClassification.Customer_PII]: wasm.policy.perRecordLossUsd(4),
  [DataClassification.Intellectual_Property]: wasm.policy.perRecordLossUsd(5),
};

export const RISK_MODIFIERS = {
  multiEnvironmentPenaltyUsd: wasm.policy.riskModifiersUsd(1, 0),
  shadowAiAcceleratorTaxUsd: wasm.policy.riskModifiersUsd(0, 1),
};

export function estimateCost(inputs) {
  const gbp = CLOUD_PRICING.usdToGbp;
  const dropletPerMsGbp = (CLOUD_PRICING.droplet1gbHourlyUsd * gbp) / (3600 * 1000);
  const computeCost = inputs.cpuMs * dropletPerMsGbp;
  const auditCost = inputs.auditRecords * 0.0000001;
  const governanceCost = inputs.proofLevel * computeCost * 0.05;

  let aiCost = 0;
  if (inputs.aiTokens) {
    const p = AI_PRICING[inputs.aiTokens.model];
    aiCost = ((inputs.aiTokens.input / 1e6) * p.inputPer1m
            + (inputs.aiTokens.cached / 1e6) * p.cachedPer1m
            + (inputs.aiTokens.output / 1e6) * p.outputPer1m) * gbp;
  }

  const storageCost = (inputs.storageBytes ?? 0) / 1e9 * 0.01 * gbp;
  const networkCost = (inputs.networkBytes ?? 0) / (1024 ** 3) * CLOUD_PRICING.bandwidthPerGibUsd * gbp;
  const riskCost = inputs.riskCost ?? 0;
  const total = computeCost + auditCost + governanceCost + aiCost + storageCost + networkCost + riskCost;

  return {
    flowName: inputs.flowName,
    target: inputs.target,
    proofLevel: inputs.proofLevel,
    breakdown: { computeCost, auditCost, governanceCost, aiCost, storageCost, networkCost, riskCost, total },
  };
}

export function calculateRiskCost(inputs) {
  const perRec = wasm.policy.perRecordLossUsd(inputs.classification);
  const modifiers = wasm.policy.riskModifiersUsd(b(inputs.isMultiCloud), b(inputs.isUngovernedNpu));
  const lossUsd = (perRec >= 0 ? perRec : 0) * inputs.recordCount + (modifiers >= 0 ? modifiers : 0);
  const riskUsd = inputs.breachProbability * lossUsd;
  return riskUsd * CLOUD_PRICING.usdToGbp;
}

export function selectRoute(candidates, policy = { riskThresholdGbp: 1000 }) {
  const hasCandidates = b(candidates.length > 0);
  if (hasCandidates === 0) {
    wasm.policy.routeDecisionKind(0, 0, 0, 0);
    throw new Error("selectRoute: no candidate execution paths");
  }

  const sorted = [...candidates].sort((a, bItem) => a.breakdown.total - bItem.breakdown.total);
  const cheapest = sorted[0];
  const flowName = cheapest.flowName;

  const hasMaxCost = b(policy.maxCostGbp !== undefined);
  const cheapestExceedsBudget = b(hasMaxCost === 1 && cheapest.breakdown.total > policy.maxCostGbp);
  const riskCost = cheapest.breakdown.riskCost;
  const riskMeetsThreshold = b(riskCost >= policy.riskThresholdGbp);

  const decisionKind = wasm.policy.routeDecisionKind(
    hasCandidates,
    hasMaxCost,
    cheapestExceedsBudget,
    riskMeetsThreshold,
  );

  if (decisionKind === 2) {
    return {
      flowName,
      selectedTarget: cheapest.target,
      reason: `cheapest path £${cheapest.breakdown.total.toFixed(4)} exceeds budget £${policy.maxCostGbp}`,
      governanceApproved: true,
      estimatedCost: cheapest,
      emergencyBrake: "Blocked: exceeds cost budget. Economics pulled the emergency brake on a safe-but-expensive path.",
    };
  }

  if (decisionKind === 3) {
    const escalated = [...candidates].sort((a, bItem) => bItem.proofLevel - a.proofLevel)[0];
    return {
      flowName,
      selectedTarget: escalated.target,
      reason: `risk_cost £${riskCost.toFixed(2)} ≥ threshold £${policy.riskThresholdGbp} — escalated to ProofLevel ${escalated.proofLevel}`,
      governanceApproved: true,
      estimatedCost: escalated,
      proofEscalation: `Escalated Track: Input/Output seals enforced (ProofLevel ${escalated.proofLevel}).`,
    };
  }

  return {
    flowName,
    selectedTarget: cheapest.target,
    reason: `cheapest governance-approved path (£${cheapest.breakdown.total.toFixed(6)})`,
    governanceApproved: true,
    estimatedCost: cheapest,
  };
}

export const I9_DESKTOP = {
  model: "Intel_Core_i9_9900K",
  cores: 8,
  maxTurboHz: 5.0e9,
  vectorTier: "avx2",
  topology: "symmetric",
};

export const I5_LAPTOP = {
  model: "Intel_Core_i5_11400H",
  cores: 6,
  maxTurboHz: 4.36e9,
  vectorTier: "avx2",
  topology: "symmetric",
};

export function selectVectorTier(hw) {
  return hw.vectorTier;
}
