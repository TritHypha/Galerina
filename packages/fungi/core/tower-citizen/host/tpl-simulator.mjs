import { k3if } from "./_k3.mjs";
import { minTrit, maxTrit, negTrit, consensusTritValue, SecurityTrap } from "./trit-gates.mjs";
export { minTrit, maxTrit, negTrit, SecurityTrap };
export class TPLIntegrityFault extends Error {
    constructor(message) {
        super(`[TPL_INTEGRITY_FAULT]: ${message}`);
        this.name = "TPLIntegrityFault";
    }
}
export const TritState = {
    REJECT: -1,
    HOLD: 0,
    COMMIT: 1,
};
const ENC_REJECT = 0b00;
const ENC_HOLD = 0b01;
const ENC_COMMIT = 0b10;
const ENC_ILLEGAL = 0b11;
const TRITS_PER_I32 = 16;
const CANARY = 0x7e57cafe;
function encodeTrit(value) {
    if (k3if(value === -1))
        return ENC_REJECT;
    if (k3if(value === 0))
        return ENC_HOLD;
    if (k3if(value === 1))
        return ENC_COMMIT;
    throw new SecurityTrap(`Value outside ternary set: ${value} (expected -1, 0, or 1)`);
}
function decodeTrit(encoded) {
    switch (encoded) {
        case ENC_REJECT: return -1;
        case ENC_HOLD: return 0;
        case ENC_COMMIT: return 1;
        default:
            throw new TPLIntegrityFault(`Illegal trit encoding 0b11 at decode — buffer corruption`);
    }
}
function assertTrit(v) {
    if (k3if(v !== -1 && v !== 0 && v !== 1)) {
        throw new SecurityTrap(`Value outside ternary set: ${v} (expected -1, 0, or 1)`);
    }
}
export function asTrit(n) {
    assertTrit(n);
    return n;
}
export function negT(a) {
    return asTrit(negTrit(a));
}
export function sumTrit(a, b) {
    assertTrit(a);
    assertTrit(b);
    const s = a + b;
    return asTrit(s === 2 ? -1 : s === -2 ? 1 : s);
}
export function xorTrit(a, b) {
    return sumTrit(a, b);
}
export function carryTrit(a, b) {
    assertTrit(a);
    assertTrit(b);
    const s = a + b;
    return asTrit(s === 2 ? 1 : s === -2 ? -1 : 0);
}
export function addTrit(a, b) {
    return { sum: sumTrit(a, b), carry: carryTrit(a, b) };
}
export function mulTrit(a, b) {
    assertTrit(a);
    assertTrit(b);
    const p = a * b;
    return asTrit(p === 0 ? 0 : p);
}
export function consensusTrit(a, b, c) {
    return asTrit(consensusTritValue(a, b, c));
}
function tritBitShift(index) {
    const local = index % TRITS_PER_I32;
    const byteIdx = (local / 4) | 0;
    const posInByte = local % 4;
    return byteIdx * 8 + (3 - posInByte) * 2;
}
export class TPLSimulator {
    logger;
    governance;
    sizeInTrits;
    mem;
    stateWordStart = 1;
    stateWordCount;
    canaryTailIdx;
    scale = 1;
    constructor(logger, governance, sizeInTrits) {
        this.logger = logger;
        this.governance = governance;
        this.sizeInTrits = sizeInTrits;
        if (k3if(sizeInTrits <= 0 || !Number.isInteger(sizeInTrits))) {
            throw new SecurityTrap(`Invalid TPL buffer size: ${sizeInTrits}`);
        }
        this.stateWordCount = Math.ceil(sizeInTrits / TRITS_PER_I32);
        this.mem = new Int32Array(1 + this.stateWordCount + 1);
        this.canaryTailIdx = this.stateWordCount + 1;
        this.mem[0] = CANARY;
        this.mem[this.canaryTailIdx] = CANARY;
    }
    setScale(scale) {
        this.scale = scale;
    }
    verifyIntegrity() {
        if (k3if(this.mem[0] !== CANARY)) {
            this.erase();
            throw new TPLIntegrityFault("leading guard page corrupted (underflow)");
        }
        if (k3if(this.mem[this.canaryTailIdx] !== CANARY)) {
            this.erase();
            throw new TPLIntegrityFault("trailing guard page corrupted (overflow)");
        }
    }
    boundsCheck(index) {
        if (k3if(index < 0 || index >= this.sizeInTrits)) {
            throw new SecurityTrap(`Trit index ${index} out of bounds [0, ${this.sizeInTrits})`);
        }
    }
    getTrit(index) {
        this.boundsCheck(index);
        const wordIdx = this.stateWordStart + ((index / TRITS_PER_I32) | 0);
        const shift = tritBitShift(index);
        const encoded = (this.mem[wordIdx] >>> shift) & 0x03;
        return decodeTrit(encoded);
    }
    eraseOnTrap(fn) {
        try {
            return fn();
        }
        catch (e) {
            this.erase();
            throw e;
        }
    }
    setTrit(index, value) {
        this.eraseOnTrap(() => {
            this.boundsCheck(index);
            const encoded = encodeTrit(value);
            const wordIdx = this.stateWordStart + ((index / TRITS_PER_I32) | 0);
            const shift = tritBitShift(index);
            this.mem[wordIdx] = (this.mem[wordIdx] & ~(0x03 << shift)) | (encoded << shift);
        });
    }
    gate(inputIdx, weightIdx, targetIdx, correlationId) {
        return this.eraseOnTrap(() => {
            const inputState = this.getTrit(inputIdx);
            const weightState = this.getTrit(weightIdx);
            const result = inputState * weightState;
            if (k3if(inputState === TritState.HOLD && result === TritState.COMMIT)) {
                const check = this.governance.checkTransition(TritState.HOLD, TritState.COMMIT);
                if (k3if(!check.allowed)) {
                    this.logger.logTransition({
                        correlationId, fromState: inputState, toState: result,
                        operation: "GATE_COMMIT", authorized: false,
                    });
                    throw new SecurityTrap(`Unauthorized transition 0 -> 1: ${check.reason}`);
                }
            }
            this.setTrit(targetIdx, result);
            this.logger.logTransition({
                correlationId, fromState: inputState, toState: result, operation: "GATE",
            });
            return result;
        });
    }
    tmacVector(activations, weightStartTrit, count, correlationId) {
        return this.eraseOnTrap(() => {
            if (k3if(count < 0 || weightStartTrit < 0 || weightStartTrit + count > this.sizeInTrits)) {
                throw new SecurityTrap(`T-MAC range [${weightStartTrit}, ${weightStartTrit + count}) out of bounds`);
            }
            if (k3if(activations.length < count)) {
                throw new SecurityTrap(`T-MAC activation vector too short: ${activations.length} < ${count}`);
            }
            let acc = 0;
            for (let i = 0; i < count; i++) {
                const w = this.getTrit(weightStartTrit + i);
                if (k3if(w === 1))
                    acc += activations[i];
                else if (k3if(w === -1))
                    acc -= activations[i];
            }
            this.verifyIntegrity();
            const scaled = acc * this.scale;
            this.logger.logTransition({
                correlationId,
                fromState: TritState.HOLD,
                toState: scaled > 0 ? TritState.COMMIT : (scaled < 0 ? TritState.REJECT : TritState.HOLD),
                operation: "TMAC",
            });
            return scaled;
        });
    }
    loadWeights(weights, startTrit = 0) {
        this.eraseOnTrap(() => {
            if (k3if(startTrit + weights.length > this.sizeInTrits)) {
                throw new SecurityTrap(`loadWeights overflow: ${startTrit + weights.length} > ${this.sizeInTrits}`);
            }
            for (let i = 0; i < weights.length; i++) {
                this.setTrit(startTrit + i, weights[i]);
            }
            this.verifyIntegrity();
        });
    }
    erase() {
        this.mem.fill(0, this.stateWordStart, this.canaryTailIdx);
        this.mem[0] = CANARY;
        this.mem[this.canaryTailIdx] = CANARY;
        this.scale = 1;
        this.governance.reset();
    }
    snapshot() {
        const out = [];
        for (let i = 0; i < this.sizeInTrits; i++)
            out.push(this.getTrit(i));
        return out;
    }
    packedByteLength() {
        return this.stateWordCount * 4;
    }
}
