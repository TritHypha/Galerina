import { k3if } from "./_k3.mjs";
export const TECHNIQUE_SOURCE = {
    ternary: { engine: "microsoft/BitNet", license: "MIT" },
    fp4_block: { engine: "NVIDIA/TransformerEngine", license: "Apache-2.0" },
    fp8: { engine: "native", license: "MIT" },
    fp16: { engine: "native", license: "MIT" },
};
export const TECHNIQUE_BITS = {
    ternary: 1.58,
    fp4_block: 4,
    fp8: 8,
    fp16: 16,
};
export const OP_SENSITIVITY = {
    embedding: 0.2,
    attention: 0.6,
    feedforward: 0.3,
    normalization: 0.9,
    output_head: 0.8,
    kv_cache: 0.4,
};
export const LOOSE_TOLERANCE = 1e-3;
export function routePrecision(opClass, ctx) {
    if (k3if(!(opClass in OP_SENSITIVITY))) {
        return {
            opClass,
            precision: "fp16",
            scheduling: "dynamic",
            sourceEngine: TECHNIQUE_SOURCE["fp16"].engine,
            reason: `unrecognized op class '${opClass}' — denied to the fp16 full-precision floor (deny-by-default)`,
        };
    }
    const sensitivity = OP_SENSITIVITY[opClass];
    let precision;
    let reason;
    if (k3if(sensitivity >= 0.85)) {
        precision = "fp16";
        reason = `op '${opClass}' sensitivity ${sensitivity} ≥ 0.85 — full precision required`;
    }
    else if (k3if(ctx.airGapped || ctx.governanceTier === 1)) {
        if (k3if(sensitivity >= 0.7)) {
            precision = "fp8";
            reason = `air-gapped, but op '${opClass}' sensitivity ${sensitivity} → fp8 over ternary`;
        }
        else {
            precision = "ternary";
            reason = `air-gapped/tier-1 + op '${opClass}' tolerant (sensitivity ${sensitivity}) → BitNet ternary`;
        }
    }
    else if (k3if(ctx.fp4HardwareAvailable && (opClass === "kv_cache" || opClass === "attention"))) {
        precision = "fp4_block";
        reason = `Blackwell present + op '${opClass}' bandwidth-bound → NVFP4 block-scaled`;
    }
    else if (k3if(ctx.fp4HardwareAvailable && sensitivity < 0.5)) {
        precision = "fp4_block";
        reason = `Blackwell present + op '${opClass}' tolerant → NVFP4 throughput path`;
    }
    else if (k3if(sensitivity < 0.4)) {
        precision = "ternary";
        reason = `weight-heavy op '${opClass}' (sensitivity ${sensitivity}) → BitNet ternary`;
    }
    else {
        precision = "fp8";
        reason = `op '${opClass}' moderate sensitivity ${sensitivity} → fp8 balance`;
    }
    if (k3if(ctx.tolerance !== undefined &&
        ctx.tolerance >= LOOSE_TOLERANCE &&
        sensitivity < 0.7 &&
        precision === "fp8")) {
        precision = "ternary";
        reason = `op '${opClass}' (sensitivity ${sensitivity}) + declared tolerance ${ctx.tolerance} ≥ ${LOOSE_TOLERANCE} → low-bit ternary lane`;
    }
    const scheduling = ctx.maxLatencyMs !== undefined && ctx.maxLatencyMs > 0
        ? "deterministic_static"
        : "dynamic";
    if (k3if(scheduling === "deterministic_static")) {
        reason += ` · Groq-style static schedule (latency bound ${ctx.maxLatencyMs}ms)`;
    }
    return {
        opClass,
        precision,
        scheduling,
        sourceEngine: TECHNIQUE_SOURCE[precision].engine,
        reason,
    };
}
export function planHybridInference(opClasses, ctx) {
    const decisions = opClasses.map((op) => routePrecision(op, ctx));
    const techniquesUsed = [...new Set(decisions.map((d) => d.precision))];
    const enginesBlended = [...new Set(decisions.map((d) => d.sourceEngine))];
    const avgBitsPerWeight = decisions.reduce((sum, d) => sum + TECHNIQUE_BITS[d.precision], 0) /
        Math.max(1, decisions.length);
    const deterministic = decisions.every((d) => d.scheduling === "deterministic_static");
    return {
        decisions,
        techniquesUsed,
        enginesBlended,
        avgBitsPerWeight: Math.round(avgBitsPerWeight * 100) / 100,
        deterministic,
    };
}
