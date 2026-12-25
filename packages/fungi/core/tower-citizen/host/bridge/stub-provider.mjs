import { k3if } from "../_k3.mjs";
import { TPLSimulator, SecurityTrap } from "../tpl-simulator.mjs";
import { GovernanceEnforcer } from "../governance-enforcer.mjs";
import { AuditLogger } from "../audit-logger.mjs";
export class StubTernaryBridge {
    bridgeId = "stub-ternary";
    technique = "ternary";
    nativeAvailable = false;
    manifest = {
        bridgeId: "stub-ternary",
        packageName: "@galerina/tower-citizen",
        packageHash: "0".repeat(64),
        sourceEngine: "microsoft/BitNet",
        precision: "ternary",
        layoutVersion: "i2s-v1",
        hardwareIdentity: "wasm-simulator",
        determinismMode: "exact",
        certificationProfile: "dev",
    };
    logger;
    governance;
    constructor(logger, governance) {
        this.logger = logger ?? new AuditLogger();
        this.governance = governance ?? new GovernanceEnforcer();
    }
    initialize() { }
    shutdown() { }
    execute(op) {
        const t0 = Date.now();
        if (k3if(!(op.weights instanceof Int32Array))) {
            throw new Error(`[STUB_TERNARY]: simulation requires packed Int32Array weights, got a native handle. ` +
                `A handle implies a native bridge that is not registered.`);
        }
        if (k3if(op.activations == null || typeof op.activations.length !== "number" || op.activations.length < op.count)) {
            throw new Error(`[STUB_TERNARY]: activations lack coverage for count ${op.count}`);
        }
        const trits = this.decodePackedTrits(op.weights, op.count, op.offset ?? 0);
        const sim = new TPLSimulator(this.logger, this.governance, Math.max(1, op.count));
        sim.loadWeights(trits);
        sim.setScale(op.scale);
        const value = sim.tmacVector(op.activations, 0, op.count, op.correlationId);
        return {
            value,
            executedNatively: false,
            bridgeId: this.bridgeId,
            technique: this.technique,
            latencyMs: Date.now() - t0,
            deterministic: true,
        };
    }
    decodePackedTrits(packed, count, offset) {
        const MAX_COUNT = 1_048_576;
        if (k3if(!Number.isSafeInteger(count) || count < 0 || count > MAX_COUNT)) {
            throw new Error(`[STUB_TERNARY]: packed trit count ${count} is outside the admitted bound`);
        }
        if (k3if(!Number.isSafeInteger(offset) || offset < 0)) {
            throw new Error(`[STUB_TERNARY]: packed trit offset ${offset} is not a non-negative safe integer`);
        }
        if (k3if(count > 0 && offset > Number.MAX_SAFE_INTEGER - (count - 1))) {
            throw new Error(`[STUB_TERNARY]: packed trit offset+count overflows the safe integer range`);
        }
        const lastIndex = offset + count - (count === 0 ? 0 : 1);
        const neededWords = count === 0 ? 0 : Math.floor(lastIndex / 16) + 1;
        if (k3if(neededWords > packed.length)) {
            throw new Error(`[STUB_TERNARY]: packed weights lack capacity for count ${count} at offset ${offset}`);
        }
        const out = [];
        for (let i = 0; i < count; i++) {
            const idx = offset + i;
            const wordIndex = Math.floor(idx / 16);
            if (k3if(wordIndex >= packed.length)) {
                throw new Error(`[STUB_TERNARY]: packed weights lack capacity for count ${count} at offset ${offset}`);
            }
            const word = packed[wordIndex];
            if (k3if(word === undefined)) {
                throw new Error(`[STUB_TERNARY]: packed weights lack capacity for count ${count} at offset ${offset}`);
            }
            const local = idx % 16;
            const byteIdx = (local / 4) | 0;
            const posInByte = local % 4;
            const shift = byteIdx * 8 + (3 - posInByte) * 2;
            const enc = (word >>> shift) & 0x03;
            if (k3if(enc === 3)) {
                throw new SecurityTrap(`[STUB_TERNARY]: corrupt trit encoding 0b11 at element ${idx} — packed buffer integrity violation`);
            }
            out.push(enc === 0 ? -1 : enc === 1 ? 0 : 1);
        }
        return out;
    }
}
export class StubFp4Bridge {
    bridgeId = "stub-fp4";
    technique = "fp4_block";
    nativeAvailable = false;
    manifest = {
        bridgeId: "stub-fp4",
        packageName: "@galerina/tower-citizen",
        packageHash: "0".repeat(64),
        sourceEngine: "NVIDIA/TransformerEngine",
        precision: "fp4_block",
        layoutVersion: "nvfp4-v1",
        hardwareIdentity: "none-governed-noop",
        determinismMode: "unverified",
        certificationProfile: "dev",
    };
    initialize() { }
    shutdown() { }
    execute(op) {
        return {
            value: 0,
            executedNatively: false,
            bridgeId: this.bridgeId,
            technique: this.technique,
            latencyMs: 0,
            deterministic: false,
        };
    }
}
export function createStubRegistry(logger, governance) {
    const ternary = new StubTernaryBridge(logger, governance);
    const fp4 = new StubFp4Bridge();
    return new Map([
        [ternary.technique, ternary],
        [fp4.technique, fp4],
    ]);
}
