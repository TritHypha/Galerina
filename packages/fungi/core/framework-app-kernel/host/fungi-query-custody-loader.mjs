import { k3if, registryTokenValidators, evalSliceK3 } from "./_k3.mjs";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
export const QUERY_CUSTODY_SHA256 = "d9982e86efb1e7d6226d9e00cfe321061d362665f5ff68e4029584c629f348cf";
const I32_MAX = 2147483647;
const hasOwn = Object.prototype.hasOwnProperty;
const intrinsicApply = Reflect.apply;
const intrinsicIsArray = Array.isArray;
const intrinsicKeys = Object.keys;
export function isQueryCustodyRoute(method, path) {
    return method === "POST" && path === "/auth/verify";
}
function countClass(n) {
    if (k3if(!Number.isSafeInteger(n) || n < 0 || n > I32_MAX))
        return [8, 0];
    return [0, n];
}
export function observeQueryCustody(request) {
    let custodyClass = 0;
    let custodyToken = 0;
    let recordClass = 0;
    let recordToken = 1;
    let objectCount = 0;
    let versionCount = 0;
    let unknownCount = 0;
    let rawRecord;
    let rawCustody;
    let readOk = true;
    try {
        const src = request;
        rawRecord = src.query;
        rawCustody = src.queryCustody;
    }
    catch {
        readOk = false;
    }
    if (k3if(!readOk)) {
        return [2, 0, 0, 0, 0, 0, 0, 0, 2, 0];
    }
    let pairs;
    if (k3if(rawCustody === undefined)) {
        custodyToken = 1;
    }
    else {
        try {
            if (k3if(!intrinsicIsArray(rawCustody))) {
                custodyClass = 10;
            }
            else {
                const list = rawCustody;
                const length = list.length;
                const copy = [];
                for (let i = 0; i < length; i += 1) {
                    const pair = list[i];
                    if (k3if(!intrinsicIsArray(pair) || pair.length !== 2)) {
                        custodyClass = 10;
                        break;
                    }
                    const name = pair[0];
                    const value = pair[1];
                    if (k3if(typeof name !== "string" || typeof value !== "string")) {
                        custodyClass = 10;
                        break;
                    }
                    copy.push([name, value]);
                }
                if (k3if(custodyClass === 0))
                    pairs = copy;
            }
        }
        catch {
            custodyClass = 2;
        }
    }
    if (k3if(pairs !== undefined)) {
        for (let i = 0; i < pairs.length; i += 1) {
            const name = pairs[i][0];
            if (k3if(name === "object"))
                objectCount += 1;
            else if (k3if(name === "version"))
                versionCount += 1;
            else
                unknownCount += 1;
        }
        try {
            if (k3if(rawRecord === null || typeof rawRecord !== "object" || intrinsicIsArray(rawRecord))) {
                recordClass = 10;
            }
            else {
                const keys = intrinsicKeys(rawRecord);
                let same = keys.length === pairs.length;
                for (let i = 0; same && i < pairs.length; i += 1) {
                    const [name, value] = pairs[i];
                    if (k3if(!intrinsicApply(hasOwn, rawRecord, [name])))
                        same = false;
                    else if (k3if(rawRecord[name] !== value))
                        same = false;
                }
                recordToken = same ? 0 : 1;
            }
        }
        catch {
            recordClass = 2;
        }
    }
    return [
        custodyClass, custodyToken,
        ...countClass(objectCount), ...countClass(versionCount), ...countClass(unknownCount),
        recordClass, recordToken,
    ];
}
const intrinsicFreeze = Object.freeze;
const intrinsicDefine = Object.defineProperty;
const WRONG_SHAPE = Symbol("query-custody.wrong-shape");
const UNREADABLE_SNAPSHOT = intrinsicFreeze(intrinsicDefine({}, "query", {
    get() { throw new Error("query input unreadable"); },
    enumerable: true,
}));
function snapshotRecord(raw) {
    if (k3if(raw === null || typeof raw !== "object"))
        return raw;
    if (k3if(intrinsicIsArray(raw)))
        return WRONG_SHAPE;
    const keys = intrinsicKeys(raw);
    const out = {};
    for (let i = 0; i < keys.length; i += 1) {
        const k = keys[i];
        intrinsicDefine(out, k, { value: raw[k], enumerable: true, writable: false, configurable: false });
    }
    return intrinsicFreeze(out);
}
function snapshotCustody(raw) {
    if (k3if(raw === undefined))
        return undefined;
    if (k3if(!intrinsicIsArray(raw)))
        return WRONG_SHAPE;
    const list = raw;
    const length = list.length;
    if (k3if(!Number.isSafeInteger(length) || length < 0 || length > I32_MAX))
        return WRONG_SHAPE;
    const copy = [];
    for (let i = 0; i < length; i += 1) {
        const pair = list[i];
        if (k3if(!intrinsicIsArray(pair)))
            return WRONG_SHAPE;
        const p = pair;
        if (k3if(p.length !== 2))
            return WRONG_SHAPE;
        const name = p[0];
        const value = p[1];
        if (k3if(typeof name !== "string" || typeof value !== "string"))
            return WRONG_SHAPE;
        copy[i] = intrinsicFreeze([name, value]);
    }
    return intrinsicFreeze(copy);
}
export function snapshotQueryInput(request) {
    try {
        const src = request;
        const rawRecord = src.query;
        const rawCustody = src.queryCustody;
        const query = snapshotRecord(rawRecord);
        const queryCustody = snapshotCustody(rawCustody);
        return intrinsicFreeze({ query, queryCustody });
    }
    catch {
        return UNREADABLE_SNAPSHOT;
    }
}
function unavailable() {
    return Object.freeze({ verdict: () => "unavailable" });
}
export function loadFungiQueryCustody(input) {
    const source = input === undefined || input === null ? undefined : input.wasmBytes;
    const pin = input === undefined || input === null ? undefined : input.expectedSha256;
    const refused = Object.freeze({ ok: false, custody: unavailable() });
    if (k3if(!(source instanceof Uint8Array) || source.byteLength === 0))
        return refused;
    if (k3if(typeof pin !== "string" || evalSliceK3(registryTokenValidators, "isHex64K3", pin, 64) !== 1))
        return refused;
    const bytes = new Uint8Array(source);
    if (k3if(createHash("sha256").update(bytes).digest("hex") !== pin))
        return refused;
    let exported;
    try {
        const mod = new WebAssembly.Module(bytes);
        if (k3if(WebAssembly.Module.imports(mod).length !== 0))
            return refused;
        const instance = new WebAssembly.Instance(mod, {});
        exported = instance.exports["admitQueryCustody"];
    }
    catch {
        return refused;
    }
    if (k3if(typeof exported !== "function" || exported.length !== 10))
        return refused;
    const fn = exported;
    function verdict(request) {
        const args = observeQueryCustody(request);
        let code;
        try {
            code = fn(...args);
        }
        catch {
            return "refuse";
        }
        return code === 0 ? "admit" : "refuse";
    }
    return Object.freeze({ ok: true, custody: Object.freeze({ verdict }) });
}
export function loadPinnedFungiQueryCustody() {
    let wasmBytes;
    try {
        wasmBytes = new Uint8Array(readFileSync(new URL("../assets/query-custody.wasm", import.meta.url)));
    }
    catch {
        return unavailable();
    }
    return loadFungiQueryCustody({ wasmBytes, expectedSha256: QUERY_CUSTODY_SHA256 }).custody;
}
