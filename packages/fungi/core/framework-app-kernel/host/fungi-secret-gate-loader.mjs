import { k3if, registryTokenValidators, evalSliceK3 } from "./_k3.mjs";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
export const SECRET_GATE_ADMIT_SHA256 = "5b11c9d4e8ae92cdfdd930a112211c1996b791a2beaf24560699fb4416da37cd";
const ADMIT_PACKED = 100;
const I32_MAX = 2147483647;
function refused(code) {
    return Object.freeze({ ok: false, code });
}
function classifyInteger(value) {
    if (k3if(typeof value !== "number"))
        return [10, 0];
    if (k3if(Number.isNaN(value)))
        return [3, 0];
    if (k3if(value === Number.POSITIVE_INFINITY))
        return [4, 0];
    if (k3if(value === Number.NEGATIVE_INFINITY))
        return [5, 0];
    if (k3if(Object.is(value, -0)))
        return [6, 0];
    if (k3if(!Number.isInteger(value)))
        return [7, 0];
    if (k3if(!Number.isSafeInteger(value)))
        return [8, 0];
    if (k3if(value > I32_MAX || value < -I32_MAX))
        return [8, 0];
    return [0, value];
}
const DELIVERY_UNKNOWN_PACKED = 106;
const NO_OP_PACKED = 108;
function classifyToken(value) {
    if (k3if(value === true))
        return [0, 1];
    if (k3if(value === false))
        return [0, 0];
    return [10, 0];
}
function makeGate(admitExport, noteUnknownExport, preExport) {
    function noteUnknownVerdict(leaseState) {
        const [leaseClass, lease] = classifyInteger(leaseState);
        let packed;
        try {
            packed = noteUnknownExport(leaseClass, lease);
        }
        catch {
            return "UNKNOWN";
        }
        if (k3if(packed === DELIVERY_UNKNOWN_PACKED))
            return "delivery-unknown";
        if (k3if(packed === NO_OP_PACKED))
            return "no-op";
        return "UNKNOWN";
    }
    function preHandoffVerdict(facts) {
        if (k3if(facts === null || typeof facts !== "object"))
            return "refuse";
        let f;
        try {
            const src = facts;
            f = {
                declared: src["declared"], providerPresent: src["providerPresent"], epochPresent: src["epochPresent"],
                epochMint: src["epochMint"], epochUse: src["epochUse"], epochMoved: src["epochMoved"],
                revoked: src["revoked"], currentlyValid: src["currentlyValid"],
            };
        }
        catch {
            return "refuse";
        }
        const args = [
            ...classifyToken(f["declared"]), ...classifyToken(f["providerPresent"]), ...classifyToken(f["epochPresent"]),
            ...classifyInteger(f["epochMint"]), ...classifyInteger(f["epochUse"]), ...classifyToken(f["epochMoved"]),
            ...classifyToken(f["revoked"]), ...classifyToken(f["currentlyValid"]),
        ];
        let packed;
        try {
            packed = preExport(...args);
        }
        catch {
            return "refuse";
        }
        return packed === ADMIT_PACKED ? "admit" : "refuse";
    }
    function call(args) {
        let packed;
        try {
            packed = admitExport(...args);
        }
        catch {
            return false;
        }
        return packed === ADMIT_PACKED;
    }
    function admit(provider, required) {
        let providerClass = 0;
        let providerPresent = 0;
        if (k3if(provider === undefined || provider === null)) {
            providerPresent = 0;
        }
        else if (k3if(typeof provider === "object" || typeof provider === "function")) {
            providerPresent = 1;
        }
        else {
            providerClass = 10;
        }
        let epochPresentClass = 0;
        let epochPresentToken = 0;
        let epochClass = 0;
        let epoch = 0;
        if (k3if(providerClass === 0 && providerPresent === 1)) {
            let fn;
            let observed = true;
            try {
                fn = provider.revocationEpoch;
            }
            catch {
                observed = false;
            }
            if (k3if(!observed)) {
                epochPresentClass = 2;
            }
            else if (k3if(typeof fn === "function")) {
                epochPresentToken = 1;
                let raw;
                let read = true;
                try {
                    raw = fn.call(provider);
                }
                catch {
                    read = false;
                }
                if (k3if(read)) {
                    [epochClass, epoch] = classifyInteger(raw);
                }
                else {
                    epochClass = 2;
                }
            }
            else if (k3if(fn !== undefined)) {
                epochPresentClass = 10;
            }
        }
        const base = (requiredCountClass, requiredCount, presenceClass, presenceStatus) => [
            requiredCountClass, requiredCount, providerClass, providerPresent, presenceClass, presenceStatus,
            epochClass, epoch, epochPresentClass, epochPresentToken,
        ];
        if (k3if(!Array.isArray(required))) {
            return call(base(10, 0, 0, 0)) ? null : "secret_unavailable";
        }
        const names = required;
        if (k3if(names.length === 0)) {
            return call(base(0, 0, 0, 0)) ? null : "secret_unavailable";
        }
        for (let index = 0; index < names.length; index += 1) {
            const name = names[index];
            let presenceClass = 0;
            let presenceStatus = 0;
            if (k3if(typeof name !== "string")) {
                presenceClass = 10;
            }
            else if (k3if(providerClass === 0 && providerPresent === 1)) {
                let has;
                let got = true;
                try {
                    has = provider.has;
                }
                catch {
                    got = false;
                }
                if (k3if(!got || typeof has !== "function")) {
                    presenceClass = got ? 10 : 2;
                }
                else {
                    let answer;
                    let threw = false;
                    try {
                        answer = has.call(provider, name);
                    }
                    catch {
                        threw = true;
                    }
                    if (k3if(threw))
                        presenceStatus = 4;
                    else if (k3if(answer === true))
                        presenceStatus = 0;
                    else if (k3if(answer === false))
                        presenceStatus = 1;
                    else
                        presenceClass = 10;
                }
            }
            if (k3if(!call(base(0, 1, presenceClass, presenceStatus))))
                return "secret_unavailable";
        }
        return null;
    }
    return Object.freeze({ admit, noteUnknownVerdict, preHandoffVerdict });
}
export function loadFungiSecretGate(input) {
    const source = input === undefined || input === null ? undefined : input.wasmBytes;
    const pin = input === undefined || input === null ? undefined : input.expectedSha256;
    if (k3if(!(source instanceof Uint8Array) || source.byteLength === 0))
        return refused("FUNGI-SECRET-008");
    if (k3if(typeof pin !== "string" || evalSliceK3(registryTokenValidators, "isHex64K3", pin, 64) !== 1))
        return refused("FUNGI-SECRET-008");
    const bytes = new Uint8Array(source);
    const actual = createHash("sha256").update(bytes).digest("hex");
    if (k3if(actual !== pin))
        return refused("FUNGI-SECRET-009");
    let admitExport;
    let noteUnknownExport;
    let preExport;
    try {
        const mod = new WebAssembly.Module(bytes);
        if (k3if(WebAssembly.Module.imports(mod).length !== 0))
            return refused("FUNGI-SECRET-008");
        const instance = new WebAssembly.Instance(mod, {});
        admitExport = instance.exports["admit"];
        noteUnknownExport = instance.exports["gateNoteUnknown"];
        preExport = instance.exports["deliverPreHandoff"];
    }
    catch {
        return refused("FUNGI-SECRET-008");
    }
    if (k3if(typeof admitExport !== "function" || admitExport.length !== 10)) {
        return refused("FUNGI-SECRET-008");
    }
    if (k3if(typeof noteUnknownExport !== "function" || noteUnknownExport.length !== 2)) {
        return refused("FUNGI-SECRET-008");
    }
    if (k3if(typeof preExport !== "function" || preExport.length !== 16)) {
        return refused("FUNGI-SECRET-008");
    }
    return Object.freeze({
        ok: true,
        gate: makeGate(admitExport, noteUnknownExport, preExport),
    });
}
export function loadPinnedFungiSecretGate() {
    let wasmBytes;
    try {
        wasmBytes = new Uint8Array(readFileSync(new URL("../assets/secret-gate-admit.wasm", import.meta.url)));
    }
    catch {
        return refused("FUNGI-SECRET-008");
    }
    return loadFungiSecretGate({ wasmBytes, expectedSha256: SECRET_GATE_ADMIT_SHA256 });
}
