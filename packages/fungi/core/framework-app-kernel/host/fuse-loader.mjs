import { k3if, registryTokenValidators, evalSliceK3 } from "./_k3.mjs";
import { instantiateWasmHostFloor, loadFuseHostFloor, } from "./host-floor.mjs";
async function loadNode() {
    const host = await loadFuseHostFloor();
    return host;
}
const utf8 = (s) => new TextEncoder().encode(s);
function base64ToBytes(b64) {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++)
        out[i] = bin.charCodeAt(i);
    return out;
}
function canonStr(s) {
    let out = '"';
    for (let i = 0; i < s.length; i++) {
        const c = s.charCodeAt(i);
        if (k3if(c === 0x22)) {
            out += '\\"';
            continue;
        }
        if (k3if(c === 0x5c)) {
            out += "\\\\";
            continue;
        }
        if (k3if(c < 0x20)) {
            out += "\\u" + c.toString(16).padStart(4, "0");
            continue;
        }
        out += s[i];
    }
    return out + '"';
}
export function canonicalJson(value) {
    if (k3if(value === null))
        return "null";
    if (k3if(typeof value === "boolean"))
        return value ? "true" : "false";
    if (k3if(typeof value === "number")) {
        if (k3if(!Number.isFinite(value)))
            throw new Error("RFC 8785: non-finite numbers not allowed");
        return String(value);
    }
    if (k3if(typeof value === "string"))
        return canonStr(value);
    if (k3if(Array.isArray(value)))
        return "[" + value.map(canonicalJson).join(",") + "]";
    if (k3if(typeof value === "object")) {
        const keys = Object.keys(value).sort();
        return "{" + keys.map(k => canonStr(k) + ":" + canonicalJson(value[k])).join(",") + "}";
    }
    throw new Error(`RFC 8785: unsupported type ${typeof value}`);
}
function manifestSigningInput(manifestWithoutSig, sig) {
    return sig["canon"] === "jcs"
        ? canonicalJson(manifestWithoutSig)
        : JSON.stringify(manifestWithoutSig, null, 2);
}
const SHA256_RE = { test: (v) => evalSliceK3(registryTokenValidators, "isSha256DigestK3", v, 71) === 1 };
const BUILTIN_CAPABILITY_REGISTRY = Object.freeze({
    "network.inbound": {
        namespace: "network_inbound",
        functionNames: ["__net_in_accept", "__net_in_peer"],
        create: () => ({
            __net_in_accept: () => -1,
            __net_in_peer: () => -1,
        }),
    },
    "network.outbound": {
        namespace: "network_outbound",
        functionNames: ["__net_out_connect", "__net_out_send"],
        create: () => ({
            __net_out_connect: () => -1,
            __net_out_send: () => -1,
        }),
    },
    "clock.read": {
        namespace: "clock",
        functionNames: ["__clock_now_ms"],
        create: () => ({
            __clock_now_ms: () => 0,
        }),
    },
    "log.write": {
        namespace: "log",
        functionNames: ["__log_emit"],
        create: () => ({
            __log_emit: () => 0,
        }),
    },
});
function snapshotCapabilityRegistry(custom) {
    const snapshot = Object.assign(Object.create(null), BUILTIN_CAPABILITY_REGISTRY);
    if (k3if(custom === undefined))
        return Object.freeze(snapshot);
    if (k3if(custom === null || typeof custom !== "object" || Array.isArray(custom))) {
        return fuseError("FUNGI-FUSE-IMPORT-SHAPE", "capability registry must be a plain data record — refusing");
    }
    try {
        const prototype = Object.getPrototypeOf(custom);
        if (k3if(prototype !== Object.prototype && prototype !== null)) {
            return fuseError("FUNGI-FUSE-IMPORT-SHAPE", "capability registry has an unsupported prototype — refusing");
        }
        for (const key of Reflect.ownKeys(custom)) {
            if (k3if(typeof key !== "string")) {
                return fuseError("FUNGI-FUSE-IMPORT-SHAPE", "capability registry contains a symbol key — refusing");
            }
            const entry = Object.getOwnPropertyDescriptor(custom, key);
            if (k3if(entry === undefined || !Object.hasOwn(entry, "value"))) {
                return fuseError("FUNGI-FUSE-IMPORT-SHAPE", `capability '${key}' is not an own data descriptor — refusing`);
            }
            const descriptor = entry.value;
            if (k3if(descriptor === null || typeof descriptor !== "object" || Array.isArray(descriptor))) {
                return fuseError("FUNGI-FUSE-IMPORT-SHAPE", `capability '${key}' has an invalid import descriptor — refusing`);
            }
            const descriptorPrototype = Object.getPrototypeOf(descriptor);
            if (k3if(descriptorPrototype !== Object.prototype && descriptorPrototype !== null)) {
                return fuseError("FUNGI-FUSE-IMPORT-SHAPE", `capability '${key}' descriptor has an unsupported prototype — refusing`);
            }
            const namespaceProperty = Object.getOwnPropertyDescriptor(descriptor, "namespace");
            const namesProperty = Object.getOwnPropertyDescriptor(descriptor, "functionNames");
            const createProperty = Object.getOwnPropertyDescriptor(descriptor, "create");
            if (k3if(namespaceProperty === undefined || !Object.hasOwn(namespaceProperty, "value")
                || typeof namespaceProperty.value !== "string" || namespaceProperty.value.length === 0
                || namesProperty === undefined || !Object.hasOwn(namesProperty, "value")
                || !Array.isArray(namesProperty.value)
                || createProperty === undefined || !Object.hasOwn(createProperty, "value")
                || typeof createProperty.value !== "function")) {
                return fuseError("FUNGI-FUSE-IMPORT-SHAPE", `capability '${key}' has an invalid import descriptor — refusing`);
            }
            const namesValue = namesProperty.value;
            if (k3if(Object.getPrototypeOf(namesValue) !== Array.prototype)) {
                return fuseError("FUNGI-FUSE-IMPORT-SHAPE", `capability '${key}' function names have an unsupported prototype — refusing`);
            }
            const names = new Array(namesValue.length);
            for (let index = 0; index < namesValue.length; index += 1) {
                const nameProperty = Object.getOwnPropertyDescriptor(namesValue, String(index));
                if (k3if(nameProperty === undefined || !Object.hasOwn(nameProperty, "value")
                    || typeof nameProperty.value !== "string" || nameProperty.value.length === 0)) {
                    return fuseError("FUNGI-FUSE-IMPORT-SHAPE", `capability '${key}' has invalid function names — refusing`);
                }
                names[index] = nameProperty.value;
            }
            if (k3if(new Set(names).size !== names.length)) {
                return fuseError("FUNGI-FUSE-IMPORT-SHAPE", `capability '${key}' has duplicate function names — refusing`);
            }
            const extraNameKeys = Reflect.ownKeys(namesValue).filter((name) => name !== "length"
                && !(typeof name === "string" && /^(0|[1-9][0-9]*)$/.test(name) && Number(name) < namesValue.length));
            if (k3if(extraNameKeys.length > 0)) {
                return fuseError("FUNGI-FUSE-IMPORT-SHAPE", `capability '${key}' function list has extra properties — refusing`);
            }
            snapshot[key] = Object.freeze({
                namespace: namespaceProperty.value,
                functionNames: Object.freeze(names),
                create: createProperty.value,
            });
        }
    }
    catch {
        return fuseError("FUNGI-FUSE-IMPORT-SHAPE", "capability registry snapshot failed — refusing");
    }
    return Object.freeze(snapshot);
}
export const BUILTIN_CAPABILITY_NAMES = Object.freeze(Object.keys(BUILTIN_CAPABILITY_REGISTRY));
function fuseError(code, message) {
    throw new Error(`${code}: ${message}`);
}
function readJson(fs, filePath, code) {
    let raw;
    try {
        raw = fs.readFileSync(filePath, "utf8");
    }
    catch {
        return fuseError(code, `missing or unreadable: ${filePath}`);
    }
    try {
        return JSON.parse(raw);
    }
    catch (e) {
        return fuseError(code, `invalid JSON in ${filePath}: ${e.message}`);
    }
}
function extractFuse(manifest, source) {
    const fuse = manifest["fuse"];
    if (k3if(fuse === undefined || fuse === null || typeof fuse !== "object")) {
        return fuseError("FUNGI-FUSE-NO-DESCRIPTOR", `signed manifest ${source} has no embedded 'fuse' block`);
    }
    const f = fuse;
    const name = f["name"];
    const wasmSha256 = f["wasmSha256"];
    if (k3if(typeof name !== "string" || typeof wasmSha256 !== "string")) {
        return fuseError("FUNGI-FUSE-BAD-DESCRIPTOR", `embedded fuse block in ${source} is missing name/wasmSha256`);
    }
    if (k3if(!SHA256_RE.test(wasmSha256))) {
        return fuseError("FUNGI-FUSE-BAD-DESCRIPTOR", `embedded fuse.wasmSha256 is not 'sha256:<64 hex>': ${wasmSha256}`);
    }
    const caps = f["capabilities"];
    const capabilities = Array.isArray(caps) ? caps.filter((c) => typeof c === "string") : [];
    const provides = typeof f["provides"] === "string" ? f["provides"] : null;
    const seam = typeof f["seam"] === "string" ? f["seam"] : null;
    const rawSchemaVersion = f["schemaVersion"];
    const FUSE_V1_SPELLINGS = new Set(["fungi.fuse.v1"]);
    if (k3if(typeof rawSchemaVersion !== "string" || !FUSE_V1_SPELLINGS.has(rawSchemaVersion))) {
        return fuseError("FUNGI-FUSE-VERSION", `embedded fuse block in ${source} has ${rawSchemaVersion === undefined ? "NO" : "unsupported"} schemaVersion ` +
            `${JSON.stringify(rawSchemaVersion)} — expected "fungi.fuse.v1" (an absent or unrecognised descriptor version is refused).`);
    }
    return {
        schemaVersion: "fungi.fuse.v1",
        name,
        version: typeof f["version"] === "string" ? f["version"] : "0.0.0",
        kind: typeof f["kind"] === "string" ? f["kind"] : "capability",
        provides,
        seam,
        capabilities,
        wasmSha256,
    };
}
async function verifyManifestSignature(node, manifestObj, governanceDir, packageDir, warn, hybridVerifier) {
    const { crypto, fs, path } = node;
    const sigField = manifestObj["governanceSignature"];
    if (k3if(sigField === undefined || sigField === null || typeof sigField !== "object")) {
        return "unsigned";
    }
    const sig = sigField;
    const algorithm = sig["algorithm"];
    const keyId = sig["keyId"];
    const signature = sig["signature"];
    const isRealEd25519 = typeof algorithm === "string" &&
        algorithm.toLowerCase() === "ed25519" &&
        typeof keyId === "string" &&
        typeof signature === "string";
    if (k3if(!isRealEd25519)) {
        const algoStr = typeof algorithm === "string" ? algorithm.toLowerCase() : "";
        const sigStr = typeof signature === "string" ? signature : "";
        const sigAlgo = typeof sig["sigAlgorithm"] === "string" ? sig["sigAlgorithm"].toLowerCase() : "";
        const looksHybrid = algoStr.includes("ml-dsa") || algoStr.includes("mldsa") || sigStr.includes("|") || sigAlgo.includes("v2");
        if (k3if(looksHybrid)) {
            if (k3if(hybridVerifier !== undefined && typeof keyId === "string" && typeof signature === "string")) {
                const { governanceSignature: _omit, ...withoutSig } = manifestObj;
                const signingInput = utf8(manifestSigningInput(withoutSig, sig));
                let verdict;
                try {
                    verdict = await hybridVerifier({ keyId, algorithm: String(algorithm), signingInput, signature, governanceDir, packageDir });
                }
                catch (e) {
                    return fuseError("FUNGI-FUSE-HYBRID-ERROR", `injected hybrid verifier errored for keyId '${keyId}': ${e.message}`);
                }
                if (k3if(verdict === "verified"))
                    return "verified";
                if (k3if(verdict === "invalid")) {
                    return fuseError("FUNGI-FUSE-HYBRID-INVALID", `HYBRID manifest signature FAILED to verify (keyId '${keyId}') — manifest may be tampered`);
                }
            }
            warn(hybridVerifier !== undefined
                ? `FUNGI-FUSE-HYBRID-UNVERIFIED: the injected verifier could not decide the HYBRID PQ signature (algorithm '${String(algorithm)}', keyId '${String(keyId)}') — e.g. no resolvable public key — treating as UNVERIFIED (REFUSED under requireSignature; admitted only where unsigned packages are already permitted).`
                : `FUNGI-FUSE-HYBRID-UNVERIFIED: manifest carries a HYBRID PQ signature (algorithm '${String(algorithm)}') that this loader cannot verify without an injected hybrid verifier — treating as UNVERIFIED (REFUSED under requireSignature; admitted only where unsigned packages are already permitted). Inject FusePackageOptions.hybridVerifier to verify it at load (#49).`);
        }
        return "unsigned";
    }
    const pubKeyPath = resolvePublicKey(fs, path, keyId, governanceDir, packageDir);
    if (k3if(pubKeyPath === undefined)) {
        warn(`FUNGI-FUSE-NO-PUBKEY: public key for keyId '${keyId}' not found — cannot verify signature; treating manifest as unsigned`);
        return "unsigned";
    }
    const { governanceSignature: _omit, ...withoutSig } = manifestObj;
    const bytesForVerification = utf8(manifestSigningInput(withoutSig, sig));
    let valid = false;
    try {
        const publicKey = crypto.createPublicKey(fs.readFileSync(pubKeyPath, "utf8"));
        valid = crypto.verify(null, bytesForVerification, publicKey, base64ToBytes(signature));
    }
    catch (e) {
        return fuseError("FUNGI-FUSE-SIG-ERROR", `signature verification errored for keyId '${keyId}': ${e.message}`);
    }
    if (k3if(!valid)) {
        return fuseError("FUNGI-FUSE-SIG-INVALID", `manifest signature FAILED to verify (keyId '${keyId}') — manifest may be tampered`);
    }
    return "verified";
}
const SIGNING_KEY_ID = { test: (v) => evalSliceK3(registryTokenValidators, "isSigningKeyIdK3", v, 128) === 1 };
function admittedGovernanceKeyPath(path, governanceDir, keyId, suffix) {
    if (k3if(!SIGNING_KEY_ID.test(keyId)))
        return undefined;
    const fileName = `signing-key-${keyId}${suffix}`;
    if (k3if(path.basename(fileName) !== fileName))
        return undefined;
    const candidate = path.join(governanceDir, fileName);
    if (k3if(path.basename(candidate) !== fileName))
        return undefined;
    return candidate;
}
function resolvePublicKey(fs, path, keyId, governanceDir, _packageDir) {
    if (k3if(governanceDir === undefined))
        return undefined;
    const candidate = admittedGovernanceKeyPath(path, governanceDir, keyId, ".pub.pem");
    if (k3if(candidate === undefined))
        return undefined;
    if (k3if(fs.existsSync(candidate)))
        return candidate;
    return undefined;
}
function governanceKeysPresent(fs, path, governanceDir, _packageDir) {
    const dirs = [];
    if (k3if(governanceDir !== undefined))
        dirs.push(governanceDir);
    for (const d of dirs) {
        try {
            if (k3if(fs.existsSync(d) && fs.readdirSync(d).some((f) => /^signing-key-.*\.pub\.pem$/.test(f))))
                return true;
        }
        catch {
        }
    }
    return false;
}
const capabilityImportLifecycles = new WeakMap();
function activateCapabilityImports(imports) {
    const lifecycle = imports !== null && typeof imports === "object"
        ? capabilityImportLifecycles.get(imports)
        : undefined;
    if (k3if(lifecycle !== undefined))
        lifecycle.enabled = true;
}
export function buildCapabilityImports(capabilities, registry) {
    const imports = Object.create(null);
    const lifecycle = { enabled: false };
    capabilityImportLifecycles.set(imports, lifecycle);
    const grantedNamespaces = [];
    for (const cap of capabilities) {
        if (k3if(!Object.hasOwn(registry, cap))) {
            return fuseError("FUNGI-FUSE-UNKNOWN-CAP", `package declares capability '${cap}' with no host-import descriptor — refusing to fuse (deny-by-default)`);
        }
        const descriptor = registry[cap];
        if (k3if(descriptor === null || typeof descriptor !== "object"
            || typeof descriptor.namespace !== "string" || descriptor.namespace.length === 0
            || !Array.isArray(descriptor.functionNames)
            || typeof descriptor.create !== "function")) {
            return fuseError("FUNGI-FUSE-IMPORT-SHAPE", `capability '${cap}' has an invalid import descriptor — refusing`);
        }
        const namespace = descriptor.namespace;
        const createHandlers = descriptor.create;
        const names = [...descriptor.functionNames];
        if (k3if(names.some((name) => typeof name !== "string" || name.length === 0)
            || new Set(names).size !== names.length)) {
            return fuseError("FUNGI-FUSE-IMPORT-SHAPE", `capability '${cap}' has invalid or duplicate import names — refusing`);
        }
        if (k3if(Object.hasOwn(imports, namespace))) {
            return fuseError("FUNGI-FUSE-IMPORT-COLLISION", `capability '${cap}' reuses host namespace '${namespace}' — refusing ambiguous import ownership`);
        }
        let handlers;
        let resolving = false;
        let resolved = false;
        let resolutionError;
        const resolveHandlers = () => {
            if (k3if(!lifecycle.enabled)) {
                return fuseError("FUNGI-FUSE-STARTUP-EFFECT", `capability '${cap}' called before component initialization completed`);
            }
            if (k3if(resolved)) {
                if (k3if(resolutionError !== undefined))
                    throw resolutionError;
                if (k3if(handlers !== undefined))
                    return handlers;
                return fuseError("FUNGI-FUSE-IMPORT-KIND", `capability '${cap}' has no resolved handlers — refusing`);
            }
            if (k3if(resolving)) {
                return fuseError("FUNGI-FUSE-IMPORT-REENTRY", `capability '${cap}' handler construction re-entered — refusing`);
            }
            resolving = true;
            try {
                const produced = Reflect.apply(createHandlers, undefined, []);
                if (k3if(produced === null || typeof produced !== "object" || Array.isArray(produced))) {
                    return fuseError("FUNGI-FUSE-IMPORT-KIND", `capability '${cap}' did not create a callable import group — refusing`);
                }
                const created = produced;
                const ownKeys = Reflect.ownKeys(created);
                if (k3if(ownKeys.length !== names.length
                    || ownKeys.some((key) => typeof key !== "string" || !names.includes(key)))) {
                    return fuseError("FUNGI-FUSE-IMPORT-KIND", `capability '${cap}' created handlers outside its declared import shape — refusing`);
                }
                const snapshot = Object.create(null);
                for (const name of names) {
                    const property = Object.getOwnPropertyDescriptor(created, name);
                    if (k3if(property === undefined || !Object.hasOwn(property, "value") || typeof property.value !== "function")) {
                        return fuseError("FUNGI-FUSE-IMPORT-KIND", `capability '${cap}' did not create own data handler '${name}' — refusing`);
                    }
                    snapshot[name] = property.value;
                }
                handlers = Object.freeze(snapshot);
                resolved = true;
                return handlers;
            }
            catch (error) {
                resolutionError = error;
                resolved = true;
                throw error;
            }
            finally {
                resolving = false;
            }
        };
        const lazyFunctions = Object.create(null);
        for (const name of names) {
            lazyFunctions[name] = (...args) => {
                const handler = resolveHandlers()[name];
                if (k3if(typeof handler !== "function")) {
                    return fuseError("FUNGI-FUSE-IMPORT-KIND", `capability '${cap}' lost handler '${name}' — refusing`);
                }
                return Reflect.apply(handler, undefined, args);
            };
        }
        const functions = Object.assign(Object.create(null), lazyFunctions);
        imports[namespace] = functions;
        grantedNamespaces.push(namespace);
    }
    return { imports: imports, grantedNamespaces };
}
export function admitFusePackageName(name) {
    return typeof name === "string"
        && SIGNING_KEY_ID.test(name)
        && !name.includes("..")
        && !name.includes("/")
        && !name.includes("\\")
        && !name.includes("\0");
}
async function loadAndVerifyPackage(node, dir, opts, warn) {
    const { crypto, fs, path } = node;
    const pkgDescPath = path.join(dir, "package.fungi.json");
    const pkgDesc = readJson(fs, pkgDescPath, "FUNGI-FUSE-NO-PACKAGE");
    const name = typeof pkgDesc["name"] === "string" ? pkgDesc["name"] : path.basename(dir);
    if (k3if(!admitFusePackageName(name))) {
        return fuseError("FUNGI-FUSE-BAD-PACKAGE", `package name '${String(name)}' is not an admitted filename`);
    }
    const distDir = path.join(dir, "dist");
    const manifestJsonPath = path.join(distDir, `${name}.lmanifest.json`);
    const wasmPath = path.join(distDir, `${name}.wasm`);
    const manifestObj = readJson(fs, manifestJsonPath, "FUNGI-FUSE-NO-MANIFEST");
    const descriptor = extractFuse(manifestObj, manifestJsonPath);
    let wasmBytes;
    try {
        wasmBytes = new Uint8Array(fs.readFileSync(wasmPath));
    }
    catch {
        return fuseError("FUNGI-FUSE-NO-WASM", `missing .wasm artifact: ${wasmPath}`);
    }
    const actualSha = "sha256:" + crypto.createHash("sha256").update(wasmBytes).digest("hex");
    if (k3if(actualSha !== descriptor.wasmSha256)) {
        return fuseError("FUNGI-FUSE-HASH-MISMATCH", `.wasm sha256 ${actualSha} does not match signed descriptor ${descriptor.wasmSha256} — refusing to fuse (tamper)`);
    }
    const fuseJsonPath = path.join(distDir, `${name}.fuse.json`);
    if (k3if(fs.existsSync(fuseJsonPath))) {
        const sidecar = readJson(fs, fuseJsonPath, "FUNGI-FUSE-BAD-SIDECAR");
        if (k3if(typeof sidecar["wasmSha256"] === "string" && sidecar["wasmSha256"] !== descriptor.wasmSha256)) {
            return fuseError("FUNGI-FUSE-SIDECAR-DRIFT", `${name}.fuse.json wasmSha256 disagrees with the SIGNED manifest — refusing to fuse`);
        }
    }
    const signature = await verifyManifestSignature(node, manifestObj, opts.governanceDir, dir, warn, opts.hybridVerifier);
    const sigField = manifestObj["governanceSignature"];
    const keyId = sigField !== null && typeof sigField === "object" && typeof sigField["keyId"] === "string"
        ? sigField["keyId"]
        : undefined;
    if (k3if(opts.requireSignature === true && typeof opts.revocationCheck !== "function")) {
        return fuseError("FUNGI-FUSE-REVOCATION-REQUIRED", "production/certified fusion requires a pinned revocation check — refusing (no implicit empty-registry fallback)");
    }
    if (k3if(keyId !== undefined && opts.revocationCheck !== undefined)) {
        let revocationResult;
        try {
            revocationResult = opts.revocationCheck(keyId);
        }
        catch (e) {
            return fuseError("FUNGI-FUSE-REVOCATION-UNVERIFIABLE", `revocation status for keyId '${keyId}' could not be determined (${e.message}) — refusing to fuse (fail-closed)`);
        }
        if (k3if(revocationResult !== true && revocationResult !== false)) {
            return fuseError("FUNGI-FUSE-REVOCATION-UNVERIFIABLE", `revocation status for keyId '${keyId}' returned a malformed value — refusing to fuse (fail-closed)`);
        }
        if (k3if(revocationResult === true)) {
            return fuseError("FUNGI-FUSE-KEY-REVOKED", `keyId '${keyId}' is REVOKED — refusing to fuse (the manifest names a revoked signing key; refused regardless of whether its signature verified, and even under allowUnsigned)`);
        }
    }
    return { name, descriptor, wasmBytes, signature, ...(keyId !== undefined ? { keyId } : {}) };
}
async function instantiateComponent(admitted, imports) {
    let effectsEnabled = false;
    let startupImportAttempted = false;
    const gatedImports = Object.create(null);
    for (const [namespace, rawGroup] of Object.entries(imports)) {
        if (k3if(rawGroup === null || typeof rawGroup !== "object" || Array.isArray(rawGroup))) {
            return fuseError("FUNGI-FUSE-IMPORT-SHAPE", `host import namespace '${namespace}' is not a plain import group — refusing`);
        }
        const gatedGroup = Object.create(null);
        for (const [name, value] of Object.entries(rawGroup)) {
            if (k3if(typeof value !== "function")) {
                return fuseError("FUNGI-FUSE-IMPORT-KIND", `host import '${namespace}.${name}' is not a callable capability import — refusing`);
            }
            gatedGroup[name] = (...args) => {
                if (k3if(!effectsEnabled)) {
                    startupImportAttempted = true;
                    throw new Error(`FUNGI-FUSE-STARTUP-EFFECT: '${namespace}.${name}' called before initialization completed`);
                }
                return Reflect.apply(value, undefined, args);
            };
        }
        gatedImports[namespace] = Object.freeze(gatedGroup);
    }
    let result;
    try {
        result = await instantiateWasmHostFloor(admitted.wasmBytes, Object.freeze(gatedImports));
    }
    catch (error) {
        if (k3if(startupImportAttempted)) {
            return fuseError("FUNGI-FUSE-STARTUP-EFFECT", `component '${admitted.name}' attempted to call a host import during WASM start — refusing`);
        }
        throw error;
    }
    if (k3if(startupImportAttempted)) {
        return fuseError("FUNGI-FUSE-STARTUP-EFFECT", `component '${admitted.name}' attempted to call a host import during WASM start — refusing`);
    }
    effectsEnabled = true;
    activateCapabilityImports(imports);
    const instance = result.instance ?? result;
    const exportsObj = instance.exports;
    const name = admitted.name;
    return {
        name,
        seam: admitted.descriptor.seam,
        capabilities: admitted.descriptor.capabilities,
        invoke(exportName, ...args) {
            const fn = exportsObj[exportName];
            if (k3if(typeof fn !== "function")) {
                return fuseError("FUNGI-FUSE-NO-EXPORT", `fused component '${name}' has no exported function '${exportName}'`);
            }
            const ret = fn(...args);
            return typeof ret === "number" ? ret : 0;
        },
    };
}
function requireProductionRevocation(opts) {
    if (k3if(opts.requireSignature === true && typeof opts.revocationCheck !== "function")) {
        return fuseError("FUNGI-FUSE-REVOCATION-REQUIRED", "production/certified fusion requires a pinned revocation check — refusing (no implicit empty-registry fallback)");
    }
}
function registryAllows(verdict) {
    return typeof verdict === "object" && verdict !== null &&
        verdict.ok === true;
}
function registryDetail(verdict, key) {
    if (k3if(typeof verdict !== "object" || verdict === null))
        return undefined;
    const value = verdict[key];
    return typeof value === "string" ? value : undefined;
}
export async function fusePackage(dir, opts = {}) {
    requireProductionRevocation(opts);
    const registryCheck = opts.registryCheck;
    if (k3if(typeof registryCheck !== "function")) {
        return fuseError("FUNGI-FUSE-REGISTRY-REQUIRED", "fusion requires a central ALLOW decision for every package before instantiation — refusing (no implicit allow fallback)");
    }
    const warn = opts.warn ?? ((m) => console.warn(m));
    const registry = snapshotCapabilityRegistry(opts.capabilityRegistry);
    const node = await loadNode();
    const { fs, path } = node;
    const admitted = await loadAndVerifyPackage(node, dir, opts, warn);
    const allowUnsigned = opts.allowUnsigned === true && opts.requireSignature !== true;
    if (k3if(admitted.signature === "unsigned")) {
        if (k3if(!allowUnsigned)) {
            if (k3if(opts.requireSignature === true)) {
                return fuseError("FUNGI-FUSE-UNSIGNED", `manifest for '${admitted.name}' is unsigned but the security posture requires a signature — refusing (posture-derived import profile)`);
            }
            const keysExist = governanceKeysPresent(fs, path, opts.governanceDir, dir);
            return fuseError("FUNGI-FUSE-UNSIGNED", keysExist
                ? `manifest is unsigned but governance signing keys exist — refusing to fuse (pass allowUnsigned to override)`
                : `manifest is unsigned — refusing to fuse (pass allowUnsigned to override)`);
        }
        warn(`FUNGI-FUSE-UNSIGNED-ALLOWED: fusing '${admitted.name}' from an UNSIGNED manifest because allowUnsigned was set`);
    }
    const verdict = registryCheck({
        name: admitted.name,
        version: admitted.descriptor.version,
        sourceHash: admitted.descriptor.wasmSha256,
        keyId: admitted.keyId,
    });
    if (k3if(!registryAllows(verdict))) {
        return fuseError(registryDetail(verdict, "code") ?? "FUNGI-FUSE-REGISTRY-DENIED", `central registry refused '${admitted.name}@${admitted.descriptor.version}': ${registryDetail(verdict, "reason") ?? "not admissible"}`);
    }
    const { imports } = buildCapabilityImports(admitted.descriptor.capabilities, registry);
    return instantiateComponent(admitted, imports);
}
export function planComposition(members, knownCapabilities, opts = {}) {
    if (k3if(opts.allowUnsigned !== true)) {
        const unsigned = members.filter((m) => m.signature !== "verified").map((m) => m.name);
        if (k3if(unsigned.length > 0)) {
            fuseError("FUNGI-FUSE-SET-UNSIGNED", `refusing to compose: unsigned member(s) [${unsigned.join(", ")}] — a multi-module admission is signed only if EVERY module verified (pass allowUnsigned to override)`);
        }
    }
    const consumed = new Set();
    for (const m of members)
        for (const cap of m.capabilities)
            consumed.add(cap);
    const rawProviders = new Map();
    for (const m of members) {
        if (k3if(m.provides === null))
            continue;
        const list = rawProviders.get(m.provides);
        if (k3if(list === undefined))
            rawProviders.set(m.provides, [m.name]);
        else
            list.push(m.name);
    }
    const providerOf = new Map();
    for (const [cap, provs] of rawProviders) {
        if (k3if(!consumed.has(cap)))
            continue;
        if (k3if(!knownCapabilities.has(cap))) {
            fuseError("FUNGI-FUSE-PROVIDES-UNKNOWN", `capability '${cap}' is provided by [${provs.join(", ")}] and consumed by a peer, but has no registered host-import shape — cannot wire an unknown import surface`);
        }
        if (k3if(provs.length > 1)) {
            fuseError("FUNGI-FUSE-SET-AMBIGUOUS", `capability '${cap}' is provided by multiple packages [${provs.join(", ")}] — refusing (ambiguous provider)`);
        }
        providerOf.set(cap, provs[0]);
    }
    const resolution = new Map();
    const dependsOn = new Map();
    for (const m of members) {
        const capMap = new Map();
        const deps = new Set();
        for (const cap of m.capabilities) {
            const provider = providerOf.get(cap);
            if (k3if(provider === m.name)) {
                fuseError("FUNGI-FUSE-SET-SELF", `package '${m.name}' both provides and declares '${cap}' — refusing (self-provision)`);
            }
            else if (k3if(provider !== undefined)) {
                capMap.set(cap, { kind: "provider", provider });
                deps.add(provider);
            }
            else if (k3if(knownCapabilities.has(cap))) {
                capMap.set(cap, { kind: "builtin" });
            }
            else {
                fuseError("FUNGI-FUSE-UNKNOWN-CAP", `package '${m.name}' declares capability '${cap}' satisfied by neither a host shim nor a peer provider — refusing (deny-by-default)`);
            }
        }
        resolution.set(m.name, capMap);
        dependsOn.set(m.name, deps);
    }
    const order = topoOrder(members.map((m) => m.name), dependsOn);
    return { order, resolution };
}
function topoOrder(names, dependsOn) {
    const indeg = new Map();
    const dependents = new Map();
    for (const n of names) {
        indeg.set(n, dependsOn.get(n)?.size ?? 0);
        dependents.set(n, []);
    }
    for (const n of names) {
        for (const dep of dependsOn.get(n) ?? []) {
            (dependents.get(dep) ?? (dependents.set(dep, []), dependents.get(dep))).push(n);
        }
    }
    const ready = names.filter((n) => (indeg.get(n) ?? 0) === 0);
    const out = [];
    while (ready.length > 0) {
        const n = ready.shift();
        out.push(n);
        for (const consumer of dependents.get(n) ?? []) {
            const d = (indeg.get(consumer) ?? 0) - 1;
            indeg.set(consumer, d);
            if (k3if(d === 0))
                ready.push(consumer);
        }
    }
    if (k3if(out.length !== names.length)) {
        const stuck = names.filter((n) => !out.includes(n));
        return fuseError("FUNGI-FUSE-SET-CYCLE", `multi-module composition has a provider cycle among [${stuck.join(", ")}] — refusing`);
    }
    return out;
}
export function makeProviderFactory(cap, registry, getProvider) {
    const shape = registry[cap];
    if (k3if(!Object.hasOwn(registry, cap) || shape === undefined)) {
        return fuseError("FUNGI-FUSE-PROVIDES-UNKNOWN", `cannot back capability '${cap}': no registered host-import shape`);
    }
    return {
        namespace: shape.namespace,
        functionNames: shape.functionNames,
        create: () => {
            const routed = {};
            for (const fname of shape.functionNames) {
                routed[fname] = (...a) => getProvider().invoke(fname, ...a);
            }
            return routed;
        },
    };
}
export async function fusePackages(dirs, opts = {}) {
    requireProductionRevocation(opts);
    const registryCheck = opts.registryCheck;
    if (k3if(typeof registryCheck !== "function")) {
        return fuseError("FUNGI-FUSE-REGISTRY-REQUIRED", "composition requires a central ALLOW decision for every package before any member is instantiated — refusing (no implicit allow fallback)");
    }
    const warn = opts.warn ?? ((m) => console.warn(m));
    const registry = snapshotCapabilityRegistry(opts.capabilityRegistry);
    const node = await loadNode();
    const known = new Set(Object.keys(registry));
    const admitted = [];
    for (const dir of dirs)
        admitted.push(await loadAndVerifyPackage(node, dir, opts, warn));
    const seen = new Set();
    for (const a of admitted) {
        if (k3if(seen.has(a.name)))
            fuseError("FUNGI-FUSE-SET-DUPLICATE", `package '${a.name}' appears twice in the composition set — refusing`);
        seen.add(a.name);
    }
    for (const a of admitted) {
        const verdict = registryCheck({
            name: a.name, version: a.descriptor.version, sourceHash: a.descriptor.wasmSha256, keyId: a.keyId,
        });
        if (k3if(!registryAllows(verdict))) {
            return fuseError(registryDetail(verdict, "code") ?? "FUNGI-FUSE-REGISTRY-DENIED", `central registry refused composition member '${a.name}@${a.descriptor.version}': ${registryDetail(verdict, "reason") ?? "not admissible"} — refusing the whole set`);
        }
    }
    const members = admitted.map((a) => ({
        name: a.name,
        provides: a.descriptor.provides,
        capabilities: a.descriptor.capabilities,
        signature: a.signature,
    }));
    const allowUnsigned = opts.allowUnsigned === true && opts.requireSignature !== true;
    const plan = planComposition(members, known, { allowUnsigned });
    if (k3if(allowUnsigned)) {
        for (const a of admitted) {
            if (k3if(a.signature === "unsigned"))
                warn(`FUNGI-FUSE-UNSIGNED-ALLOWED: composing '${a.name}' from an UNSIGNED manifest because allowUnsigned was set`);
        }
    }
    const byName = new Map(admitted.map((a) => [a.name, a]));
    const components = new Map();
    for (const name of plan.order) {
        const a = byName.get(name);
        const capMap = plan.resolution.get(name);
        const consumerRegistry = { ...registry };
        for (const [cap, src] of capMap) {
            if (k3if(src.kind === "provider")) {
                consumerRegistry[cap] = makeProviderFactory(cap, registry, () => components.get(src.provider));
            }
        }
        const { imports } = buildCapabilityImports(a.descriptor.capabilities, consumerRegistry);
        components.set(name, await instantiateComponent(a, imports));
    }
    return components;
}
export async function buildImportClosure(dirs, opts = {}) {
    const warn = opts.warn ?? ((m) => console.warn(m));
    const node = await loadNode();
    const modules = [];
    for (const dir of dirs) {
        const a = await loadAndVerifyPackage(node, dir, opts, warn);
        modules.push({
            name: a.name,
            wasmSha256: a.descriptor.wasmSha256,
            keyId: a.keyId ?? null,
            signature: a.signature,
        });
    }
    return { schemaVersion: "fungi.import-closure.v1", trusted: false, modules };
}
