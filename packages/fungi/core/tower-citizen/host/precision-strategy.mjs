import { k3if, precisionRouting } from "./_k3.mjs";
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
const OP_CODE = {
    embedding: 1,
    attention: 2,
    feedforward: 3,
    normalization: 4,
    output_head: 5,
    kv_cache: 6,
};
const CODE_TO_PRECISION = { 1: "ternary", 2: "fp4_block", 3: "fp8", 4: "fp16" };
export function routePrecision(opClass, ctx) {
    const opCode = Object.prototype.hasOwnProperty.call(OP_CODE, opClass) ? OP_CODE[opClass] : 0;
    if (k3if(opCode === 0)) {
        const prec = CODE_TO_PRECISION[precisionRouting.routePrecisionCode(0, 0, 0, 0, 0)] ?? "fp16";
        return {
            opClass,
            precision: prec,
            scheduling: "dynamic",
            sourceEngine: TECHNIQUE_SOURCE[prec].engine,
            reason: `unrecognized op class '${opClass}' — denied to the fp16 full-precision floor (deny-by-default)`,
        };
    }
    const sensitivity = OP_SENSITIVITY[opClass];
    const airGapped = ctx.airGapped ? 1 : 0;
    const tier1 = ctx.governanceTier === 1 ? 1 : 0;
    const fp4Hw = ctx.fp4HardwareAvailable ? 1 : 0;
    const looseTol = ctx.tolerance !== undefined && ctx.tolerance >= LOOSE_TOLERANCE ? 1 : 0;
    const precCode = precisionRouting.routePrecisionCode(opCode, airGapped, tier1, fp4Hw, looseTol);
    const branchCode = precisionRouting.routePrecisionBranchCode(opCode, airGapped, tier1, fp4Hw, looseTol);
    const precision = CODE_TO_PRECISION[precCode] ?? "fp16";
    let reason;
    switch (branchCode) {
        case 1:
            reason = `op '${opClass}' sensitivity ${sensitivity} ≥ 0.85 — full precision required`;
            break;
        case 2:
            reason = `air-gapped, but op '${opClass}' sensitivity ${sensitivity} → fp8 over ternary`;
            break;
        case 3:
            reason = `air-gapped/tier-1 + op '${opClass}' tolerant (sensitivity ${sensitivity}) → BitNet ternary`;
            break;
        case 4:
            reason = `Blackwell present + op '${opClass}' bandwidth-bound → NVFP4 block-scaled`;
            break;
        case 5:
            reason = `Blackwell present + op '${opClass}' tolerant → NVFP4 throughput path`;
            break;
        case 6:
            reason = `weight-heavy op '${opClass}' (sensitivity ${sensitivity}) → BitNet ternary`;
            break;
        case 8:
            reason = `op '${opClass}' (sensitivity ${sensitivity}) + declared tolerance ${ctx.tolerance} ≥ ${LOOSE_TOLERANCE} → low-bit ternary lane`;
            break;
        default:
            reason = `op '${opClass}' moderate sensitivity ${sensitivity} → fp8 balance`;
            break;
    }
    const staticSched = precisionRouting.schedulingStaticK3(
        ctx.maxLatencyMs !== undefined ? 1 : 0,
        ctx.maxLatencyMs !== undefined && ctx.maxLatencyMs > 0 ? 1 : 0,
    ) === 1;
    const scheduling = staticSched ? "deterministic_static" : "dynamic";
    if (k3if(staticSched)) {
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
