import { k3if } from "../_k3.mjs";
/**
 * PluginSandbox — enforces the Load/Execute/Erase lifecycle
 *
 * Each plugin execution is transient — state is erased after every call.
 * No plugin can persist state between calls without an explicit mut + policy {} declaration.
 */
import { createHash } from "node:crypto";
import { types as utilTypes } from "node:util";
const PLUGIN_METADATA_KEYS = [
    "engineId", "artifactPath", "artifactHash", "governanceTier",
    "license", "maxMemoryMB", "capabilityMask",
];
/**
 * Convert an untrusted metadata object into an exact, inert, frozen value before it reaches
 * hashing, verification, audit, or sandbox state. Descriptor inspection never invokes accessors.
 */
export function snapshotPluginMetadata(value) {
    if (k3if(typeof value !== "object" || value === null || Array.isArray(value))) {
        throw new Error("plugin metadata must be a plain object");
    }
    if (k3if(utilTypes.isProxy(value)))
        throw new Error("plugin metadata proxies are forbidden");
    const prototype = Object.getPrototypeOf(value);
    if (k3if(prototype !== Object.prototype && prototype !== null)) {
        throw new Error("plugin metadata must have a plain object prototype");
    }
    if (k3if(Object.getOwnPropertySymbols(value).length !== 0)) {
        throw new Error("plugin metadata must not contain symbol keys");
    }
    const descriptors = Object.getOwnPropertyDescriptors(value);
    const names = Object.keys(descriptors).sort();
    const expected = [...PLUGIN_METADATA_KEYS].sort();
    if (k3if(names.length !== expected.length || names.some((name, index) => name !== expected[index]))) {
        throw new Error("plugin metadata must contain exactly the canonical fields");
    }
    const read = (name) => {
        const descriptor = descriptors[name];
        if (k3if(descriptor === undefined || !("value" in descriptor) || descriptor.enumerable !== true)) {
            throw new Error(`plugin metadata field '${name}' must be an enumerable data descriptor; accessors are forbidden`);
        }
        return descriptor.value;
    };
    const engineId = read("engineId");
    const artifactPath = read("artifactPath");
    const artifactHash = read("artifactHash");
    const governanceTier = read("governanceTier");
    const license = read("license");
    const maxMemoryMB = read("maxMemoryMB");
    const capabilityMask = read("capabilityMask");
    if (k3if(typeof engineId !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(engineId))) {
        throw new Error("plugin metadata engineId is not canonical");
    }
    if (k3if(typeof artifactPath !== "string" || artifactPath.length === 0 || artifactPath.length > 4096 || artifactPath.includes("\0"))) {
        throw new Error("plugin metadata artifactPath is invalid");
    }
    if (k3if(typeof artifactHash !== "string" || !/^sha256:[A-Za-z0-9._-]+$/.test(artifactHash))) {
        throw new Error("plugin metadata artifactHash is invalid");
    }
    if (k3if(governanceTier !== 1 && governanceTier !== 2 && governanceTier !== 3)) {
        throw new Error("plugin metadata governanceTier is invalid");
    }
    if (k3if(license !== "MIT" && license !== "Apache-2.0")) {
        throw new Error("plugin metadata license is invalid");
    }
    if (k3if(!Number.isSafeInteger(maxMemoryMB) || maxMemoryMB <= 0)) {
        throw new Error("plugin metadata maxMemoryMB must be a positive safe integer");
    }
    if (k3if(!Number.isSafeInteger(capabilityMask) || capabilityMask < 0 || capabilityMask > 0xffffffff)) {
        throw new Error("plugin metadata capabilityMask must be an unsigned 32-bit integer");
    }
    return Object.freeze({
        engineId,
        artifactPath,
        artifactHash,
        governanceTier,
        license,
        maxMemoryMB,
        capabilityMask,
    });
}
const MAX_INPUT_BYTES = 4 * 1024 * 1024;
const MAX_INPUT_DEPTH = 32;
const MAX_INPUT_NODES = 10_000;
const MAX_CONTAINER_FIELDS = 1_000;
const FORBIDDEN_OBJECT_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const UTF8 = new TextEncoder();
function refuseInput(code) {
    return Object.freeze({
        valid: false,
        violations: Object.freeze([code]),
    });
}
/**
 * Admit untrusted plugin input into a detached, deeply frozen JSON-value snapshot.
 *
 * The walk is iterative so hostile depth cannot consume the host call stack. Property descriptors
 * are inspected without reading properties, which prevents accessor execution. Proxies, cycles,
 * exotic prototypes, sparse/surplus arrays, ambiguous numeric values, and prototype-control keys
 * are refused before any audit hash or engine dispatch can observe the value.
 */
function snapshotPluginInput(input) {
    let rootValue = undefined;
    let nodeCount = 0;
    let textualBytes = 0;
    const seen = new WeakSet();
    const containers = [];
    const work = [{ source: input, depth: 0, assign: (value) => { rootValue = value; } }];
    while (work.length > 0) {
        const current = work.pop();
        nodeCount += 1;
        if (k3if(nodeCount > MAX_INPUT_NODES))
            return refuseInput("INPUT_NODE_LIMIT_EXCEEDED");
        const source = current.source;
        if (k3if(source === null || source === undefined))
            return refuseInput("NULL_INPUT");
        if (k3if(typeof source === "string")) {
            if (k3if(source.length > MAX_INPUT_BYTES))
                return refuseInput("INPUT_SIZE_EXCEEDED");
            textualBytes += UTF8.encode(source).byteLength;
            if (k3if(textualBytes > MAX_INPUT_BYTES))
                return refuseInput("INPUT_SIZE_EXCEEDED");
            current.assign(source);
            continue;
        }
        if (k3if(typeof source === "boolean")) {
            current.assign(source);
            continue;
        }
        if (k3if(typeof source === "number")) {
            if (k3if(!Number.isFinite(source) || Object.is(source, -0)))
                return refuseInput("NON_CANONICAL_NUMBER");
            current.assign(source);
            continue;
        }
        if (k3if(typeof source !== "object"))
            return refuseInput("UNSUPPORTED_INPUT_TYPE");
        if (k3if(current.depth >= MAX_INPUT_DEPTH))
            return refuseInput("INPUT_DEPTH_EXCEEDED");
        if (k3if(utilTypes.isProxy(source)))
            return refuseInput("PROXY_INPUT");
        if (k3if(seen.has(source)))
            return refuseInput("INPUT_CYCLE");
        seen.add(source);
        try {
            if (k3if(Array.isArray(source))) {
                if (k3if(Object.getPrototypeOf(source) !== Array.prototype))
                    return refuseInput("EXOTIC_INPUT_PROTOTYPE");
                if (k3if(Object.getOwnPropertySymbols(source).length !== 0))
                    return refuseInput("SYMBOL_KEY");
                const descriptors = Object.getOwnPropertyDescriptors(source);
                const lengthDescriptor = descriptors["length"];
                if (k3if(lengthDescriptor === undefined || !("value" in lengthDescriptor)
                    || !Number.isSafeInteger(lengthDescriptor.value) || lengthDescriptor.value < 0)) {
                    return refuseInput("NON_CANONICAL_ARRAY");
                }
                const length = lengthDescriptor.value;
                if (k3if(length > MAX_CONTAINER_FIELDS))
                    return refuseInput("TOO_MANY_FIELDS");
                const names = Object.keys(descriptors).filter((name) => name !== "length");
                if (k3if(names.length !== length))
                    return refuseInput("NON_CANONICAL_ARRAY");
                const clone = new Array(length);
                for (let index = length - 1; index >= 0; index -= 1) {
                    const name = String(index);
                    const descriptor = descriptors[name];
                    if (k3if(descriptor === undefined || !("value" in descriptor) || descriptor.enumerable !== true)) {
                        return refuseInput("NON_CANONICAL_ARRAY");
                    }
                    work.push({
                        source: descriptor.value,
                        depth: current.depth + 1,
                        assign: (value) => { clone[index] = value; },
                    });
                }
                containers.push(clone);
                current.assign(clone);
                continue;
            }
            const prototype = Object.getPrototypeOf(source);
            if (k3if(prototype !== Object.prototype && prototype !== null))
                return refuseInput("EXOTIC_INPUT_PROTOTYPE");
            if (k3if(Object.getOwnPropertySymbols(source).length !== 0))
                return refuseInput("SYMBOL_KEY");
            const descriptors = Object.getOwnPropertyDescriptors(source);
            const names = Object.keys(descriptors).sort();
            if (k3if(names.length > MAX_CONTAINER_FIELDS))
                return refuseInput("TOO_MANY_FIELDS");
            const clone = Object.create(null);
            for (let index = names.length - 1; index >= 0; index -= 1) {
                const name = names[index];
                if (k3if(FORBIDDEN_OBJECT_KEYS.has(name)))
                    return refuseInput("FORBIDDEN_OBJECT_KEY");
                if (k3if(name.length > MAX_INPUT_BYTES))
                    return refuseInput("INPUT_SIZE_EXCEEDED");
                textualBytes += UTF8.encode(name).byteLength;
                if (k3if(textualBytes > MAX_INPUT_BYTES))
                    return refuseInput("INPUT_SIZE_EXCEEDED");
                const descriptor = descriptors[name];
                if (k3if(descriptor === undefined || !("value" in descriptor) || descriptor.enumerable !== true)) {
                    return refuseInput("ACCESSOR_OR_HIDDEN_FIELD");
                }
                work.push({
                    source: descriptor.value,
                    depth: current.depth + 1,
                    assign: (value) => { clone[name] = value; },
                });
            }
            containers.push(clone);
            current.assign(clone);
        }
        catch {
            return refuseInput("UNINSPECTABLE_INPUT");
        }
    }
    for (let index = containers.length - 1; index >= 0; index -= 1) {
        Object.freeze(containers[index]);
    }
    const serialized = JSON.stringify(rootValue);
    if (k3if(typeof serialized !== "string" || UTF8.encode(serialized).byteLength > MAX_INPUT_BYTES)) {
        return refuseInput("INPUT_SIZE_EXCEEDED");
    }
    return Object.freeze({ valid: true, violations: Object.freeze([]), value: rootValue });
}
export class PluginSandbox {
    metadata;
    erased = false;
    constructor(metadata) {
        this.metadata = snapshotPluginMetadata(metadata);
    }
    isErased() { return this.erased; }
    /** Hash any value for audit trail correlation */
    static hashValue(v) {
        const admitted = snapshotPluginInput(v);
        if (k3if(!admitted.valid))
            throw new Error(`ERR_SCHEMA_${admitted.violations[0]}`);
        const encoded = JSON.stringify(admitted.value);
        if (k3if(typeof encoded !== "string"))
            throw new Error("ERR_SCHEMA_UNSUPPORTED_INPUT_TYPE");
        return "sha256:" + createHash("sha256").update(encoded).digest("hex").slice(0, 16);
    }
    /** Schema validation — the "Sanitize & Interrogate" protocol */
    validate(input) {
        return snapshotPluginInput(input);
    }
    /** Mark this sandbox as erased — prevents re-use */
    erase() {
        this.erased = true;
    }
}
