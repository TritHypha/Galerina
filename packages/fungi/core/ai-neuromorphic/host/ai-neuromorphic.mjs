// ai-neuromorphic.mjs - Thin ESM host adapter for Galerina ai-neuromorphic (Product Packages Wave, Batch 1).
//
// Pure decision policies live in .fungi modules compiled to zero-import WASM under ../wasm/.
// Every Boolean branch condition observed by this adapter is decided by the WASM
// conditionVerdictK3 policy (+1 holds, -1 does not hold, 0 UNKNOWN -> branch not taken,
// fail closed). Public API shapes, diagnostics, and edge-case semantics match
// packages-ts/galerina-ai-neuromorphic. This adapter has 0 imports from packages-ts/.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WASM_DIR = path.resolve(HERE, "..", "wasm");

function loadWasm(name) {
  const bytes = fs.readFileSync(path.join(WASM_DIR, name + ".wasm"));
  const mod = new WebAssembly.Module(bytes);
  if (WebAssembly.Module.imports(mod).length !== 0) {
    throw new Error(name + ".wasm must have 0 imports");
  }
  return new WebAssembly.Instance(mod).exports;
}

export const wasmModules = Object.freeze({
  neuromorphicPolicy: loadWasm("neuromorphic_policy"),
});

// Route a host-observed condition through the WASM K3 policy. Only +1 takes the branch.
function k3if(condition) {
  return wasmModules.neuromorphicPolicy.conditionVerdictK3(condition ? 1 : 0) === 1;
}

const NEUROMORPHIC_FALLBACKS = ["cpu", "gpu", "reject"];
function createNeuromorphicDiagnostic(code, severity, message, path) {
    return {
        code,
        severity,
        message,
        ...(path === undefined ? {} : { path }),
    };
}
// A spike train must name its source and carry only physically-meaningful spikes:
// a named neuron, a finite non-negative time, and — when present — a positive
// amplitude. Spikes are expected in non-decreasing time order; an out-of-order
// train is a warning, not a hard error, because a caller may sort downstream.
export function validateSpikeTrain(train, path = "spikeTrain") {
    const diagnostics = [];
    if (k3if(train.source.trim().length === 0)) {
        diagnostics.push(createNeuromorphicDiagnostic("Galerina_NEUROMORPHIC_SPIKE_SOURCE_REQUIRED", "error", "Spike train requires a source.", `${path}.source`));
    }
    let previousTimeMs = -Infinity;
    let reportedOrder = false;
    train.spikes.forEach((spike, index) => {
        const spikePath = `${path}.spikes.${index}`;
        if (k3if(spike.neuron.trim().length === 0)) {
            diagnostics.push(createNeuromorphicDiagnostic("Galerina_NEUROMORPHIC_SPIKE_NEURON_REQUIRED", "error", "Spike requires a neuron identifier.", `${spikePath}.neuron`));
        }
        if (k3if(!Number.isFinite(spike.timeMs) || spike.timeMs < 0)) {
            diagnostics.push(createNeuromorphicDiagnostic("Galerina_NEUROMORPHIC_SPIKE_TIME_INVALID", "error", "Spike time must be a finite, non-negative number of milliseconds.", `${spikePath}.timeMs`));
        }
        else {
            if (k3if(spike.timeMs < previousTimeMs && !reportedOrder)) {
                diagnostics.push(createNeuromorphicDiagnostic("Galerina_NEUROMORPHIC_SPIKE_ORDER_WARNING", "warning", "Spike train is not in non-decreasing time order.", `${spikePath}.timeMs`));
                reportedOrder = true;
            }
            previousTimeMs = spike.timeMs;
        }
        if (k3if(spike.amplitude !== undefined && (!Number.isFinite(spike.amplitude) || spike.amplitude <= 0))) {
            diagnostics.push(createNeuromorphicDiagnostic("Galerina_NEUROMORPHIC_SPIKE_AMPLITUDE_INVALID", "error", "Spike amplitude, when present, must be a finite positive number.", `${spikePath}.amplitude`));
        }
    });
    return diagnostics;
}
// A spiking model must be named, have at least one input and one output channel,
// a positive integer neuron count, and a non-negative integer synapse count. A
// model with neurons but zero synapses cannot propagate any signal — flagged as a
// warning so the caller can confirm the topology is intentional.
export function validateSpikingModel(model, path = "model") {
    const diagnostics = [];
    if (k3if(model.name.trim().length === 0)) {
        diagnostics.push(createNeuromorphicDiagnostic("Galerina_NEUROMORPHIC_MODEL_NAME_REQUIRED", "error", "Spiking model requires a name.", `${path}.name`));
    }
    if (k3if(model.inputs.length === 0)) {
        diagnostics.push(createNeuromorphicDiagnostic("Galerina_NEUROMORPHIC_MODEL_INPUTS_REQUIRED", "error", "Spiking model requires at least one input channel.", `${path}.inputs`));
    }
    if (k3if(model.outputs.length === 0)) {
        diagnostics.push(createNeuromorphicDiagnostic("Galerina_NEUROMORPHIC_MODEL_OUTPUTS_REQUIRED", "error", "Spiking model requires at least one output channel.", `${path}.outputs`));
    }
    if (k3if(!Number.isSafeInteger(model.neurons) || model.neurons <= 0)) {
        diagnostics.push(createNeuromorphicDiagnostic("Galerina_NEUROMORPHIC_MODEL_NEURONS_INVALID", "error", "Spiking model neuron count must be a positive safe integer.", `${path}.neurons`));
    }
    if (k3if(!Number.isSafeInteger(model.synapses) || model.synapses < 0)) {
        diagnostics.push(createNeuromorphicDiagnostic("Galerina_NEUROMORPHIC_MODEL_SYNAPSES_INVALID", "error", "Spiking model synapse count must be a non-negative safe integer.", `${path}.synapses`));
    }
    else if (k3if(model.synapses === 0)) {
        diagnostics.push(createNeuromorphicDiagnostic("Galerina_NEUROMORPHIC_MODEL_NO_SYNAPSES", "warning", "Spiking model declares no synapses; neurons cannot propagate signal.", `${path}.synapses`));
    }
    return diagnostics;
}
// A neuromorphic plan must name its flow + model, declare a bounded event ceiling
// and timeout (unbounded event streams are unsafe), and use a known fallback. A
// plan with no target preference AND a "reject" fallback can never execute — that
// is a hard error, not a warning.
export function validateNeuromorphicPlan(plan, path = "plan") {
    const diagnostics = [];
    if (k3if(plan.flow.trim().length === 0)) {
        diagnostics.push(createNeuromorphicDiagnostic("Galerina_NEUROMORPHIC_PLAN_FLOW_REQUIRED", "error", "Neuromorphic plan requires a flow.", `${path}.flow`));
    }
    if (k3if(plan.model.trim().length === 0)) {
        diagnostics.push(createNeuromorphicDiagnostic("Galerina_NEUROMORPHIC_PLAN_MODEL_REQUIRED", "error", "Neuromorphic plan requires a model.", `${path}.model`));
    }
    if (k3if(!Number.isSafeInteger(plan.maxEvents) || plan.maxEvents <= 0)) {
        diagnostics.push(createNeuromorphicDiagnostic("Galerina_NEUROMORPHIC_PLAN_MAX_EVENTS_REQUIRED", "error", "Neuromorphic plan requires a positive event ceiling (unbounded streams are unsafe).", `${path}.maxEvents`));
    }
    if (k3if(!(plan.timeoutMs > 0))) {
        diagnostics.push(createNeuromorphicDiagnostic("Galerina_NEUROMORPHIC_PLAN_TIMEOUT_REQUIRED", "error", "Neuromorphic plan requires a positive timeout.", `${path}.timeoutMs`));
    }
    if (k3if(!NEUROMORPHIC_FALLBACKS.includes(plan.fallback))) {
        diagnostics.push(createNeuromorphicDiagnostic("Galerina_NEUROMORPHIC_PLAN_FALLBACK_INVALID", "error", `Neuromorphic plan fallback must be one of: ${NEUROMORPHIC_FALLBACKS.join(", ")}.`, `${path}.fallback`));
    }
    if (k3if(plan.targetPreference.length === 0)) {
        if (k3if(plan.fallback === "reject")) {
            diagnostics.push(createNeuromorphicDiagnostic("Galerina_NEUROMORPHIC_PLAN_UNSATISFIABLE", "error", "Neuromorphic plan has no target preference and rejects fallback; it can never execute.", `${path}.targetPreference`));
        }
        else {
            diagnostics.push(createNeuromorphicDiagnostic("Galerina_NEUROMORPHIC_PLAN_NO_TARGET_PREFERENCE", "warning", `Neuromorphic plan has no target preference; it will always use the "${plan.fallback}" fallback.`, `${path}.targetPreference`));
        }
    }
    return diagnostics;
}
// Build a neuromorphic report over a set of plans, surfacing every plan's
// diagnostics and lifting warnings to the report level.
export function createNeuromorphicReport(input) {
    const warnings = [];
    input.plans.forEach((plan, index) => {
        for (const diagnostic of validateNeuromorphicPlan(plan, `plans.${index}`)) {
            if (k3if(diagnostic.severity === "warning"))
                warnings.push(diagnostic.message);
        }
    });
    return {
        plans: input.plans,
        warnings,
    };
}
