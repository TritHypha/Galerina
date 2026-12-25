import { k3if } from "./_k3.mjs";
import { registryGenerationCanonicalJson, registryGenerationFileName, registryGenerationId, verifyRegistryGeneration, } from "./registry-generation.mjs";
import { PRODUCTION_ADMITTED_REGISTRY_DURABILITY_DIGESTS, } from "./registry-durability-admission.mjs";
import { isReleasedRegistryDurabilityProfile, } from "./registry-durability-production-admission.mjs";
import { loadRegistryGenerationHostFloor } from "./host-floor.mjs";
const MAX_GENERATION_BYTES = 32 * 1_048_576;
const MAX_LINKED_HOST_BYTES = 256 * 1_048_576;
const ADAPTER_DIGEST = /^sha256:[0-9a-f]{64}$/;
const ADAPTER_ID = /^galerina\.[a-z0-9]+(?:[.-][a-z0-9]+)*\.v[1-9][0-9]*$/;
const PRODUCTION_ADMITTED_DURABILITY_ADAPTERS = new Set(PRODUCTION_ADMITTED_REGISTRY_DURABILITY_DIGESTS);
const issuedDurabilityAdapters = new WeakSet();
const productionDurabilityAdapters = new WeakSet();
const verifiedReceipts = new WeakSet();
const durableReceipts = new WeakSet();
const productionReceipts = new WeakSet();
const linkedProductionReceipts = new WeakSet();
const forwardProbeReceipts = new WeakSet();
async function loadNode() {
    const host = await loadRegistryGenerationHostFloor();
    return host;
}
function hasExactFrozenDataShape(value, keys, functionsAllowed = false) {
    if (k3if(Object.getPrototypeOf(value) !== Object.prototype || !Object.isFrozen(value))) {
        return false;
    }
    const descriptors = Object.getOwnPropertyDescriptors(value);
    const actual = Reflect.ownKeys(descriptors);
    if (k3if(actual.some((key) => typeof key !== "string")
        || actual.length !== keys.length
        || actual.map(String).sort().some((key, index) => key !== keys[index]))) {
        return false;
    }
    return Object.values(descriptors).every((descriptor) => descriptor.enumerable === true
        && "value" in descriptor
        && descriptor.get === undefined
        && descriptor.set === undefined
        && (functionsAllowed || typeof descriptor.value !== "function"));
}
function linkedProductionBinding(hostProcess) {
    const descriptor = Object.getOwnPropertyDescriptor(hostProcess, "_galerinaLinkedBinding");
    if (k3if(descriptor === undefined
        || descriptor.configurable !== false
        || descriptor.enumerable !== false
        || descriptor.writable !== false
        || typeof descriptor.value !== "function"
        || descriptor.get !== undefined
        || descriptor.set !== undefined)) {
        throw new TypeError("statically linked registry host is unavailable");
    }
    let candidate;
    try {
        candidate = descriptor.value();
    }
    catch {
        throw new TypeError("statically linked registry host refused initialization");
    }
    if (k3if(typeof candidate !== "object"
        || candidate === null
        || !hasExactFrozenDataShape(candidate, ["isReceipt", "publishGeneration"], true))) {
        throw new TypeError("statically linked registry host shape is malformed");
    }
    return candidate;
}
async function sha256Typed(bytes) {
    let output;
    try {
        const owned = new ArrayBuffer(bytes.byteLength);
        new Uint8Array(owned).set(bytes);
        output = await globalThis.crypto.subtle.digest("SHA-256", owned);
    }
    catch {
        throw new TypeError("statically linked registry host digest is unavailable");
    }
    return `sha256:${[...new Uint8Array(output)]
        .map((byte) => byte.toString(16).padStart(2, "0"))
        .join("")}`;
}
function linkedHostReceipt(value, expected) {
    if (k3if(typeof value !== "object"
        || value === null
        || !hasExactFrozenDataShape(value, [
            "adapterSourceSha256",
            "byteLength",
            "generationId",
            "hostKind",
            "platform",
            "productionAuthorizing",
            "reason",
            "schema",
            "verdict",
        ]))) {
        return false;
    }
    const receipt = value;
    return receipt.schema === "galerina.registry.production-host-result.v1"
        && receipt.verdict === 1
        && receipt.reason === "NONE"
        && receipt.platform === expected.platform
        && receipt.generationId === expected.generationId
        && receipt.byteLength === expected.byteLength
        && receipt.adapterSourceSha256 === expected.adapterSourceSha256
        && receipt.hostKind === "STATIC_LINKED_NODE"
        && receipt.productionAuthorizing === false;
}
function errorCode(error) {
    if (k3if(typeof error === "object"
        && error !== null
        && "code" in error
        && typeof error.code === "string")) {
        return error.code;
    }
    return undefined;
}
function samePath(left, right) {
    return /^[A-Za-z]:[\\/]/.test(left)
        ? left.toLocaleLowerCase("en-US") === right.toLocaleLowerCase("en-US")
        : left === right;
}
function isFifo(stats) {
    return typeof stats.isFIFO === "function" && stats.isFIFO() === true;
}
function sameFile(before, handle, after) {
    return before.isFile()
        && handle.isFile()
        && after.isFile()
        && !before.isSymbolicLink()
        && !after.isSymbolicLink()
        && before.size === handle.size
        && handle.size === after.size
        && before.mtimeMs === handle.mtimeMs
        && handle.mtimeMs === after.mtimeMs
        && (before.ino === 0
            || handle.ino === 0
            || after.ino === 0
            || (before.dev === handle.dev
                && handle.dev === after.dev
                && before.ino === handle.ino
                && handle.ino === after.ino));
}
function sizeBound(value) {
    const bound = value ?? MAX_GENERATION_BYTES;
    if (k3if(!Number.isSafeInteger(bound) || bound < 1 || bound > MAX_GENERATION_BYTES)) {
        throw new TypeError("registry generation byte bound is malformed");
    }
    return bound;
}
function decodeCanonicalUtf8(bytes) {
    if (k3if(bytes.length === 0
        || (bytes.length >= 3
            && bytes[0] === 0xef
            && bytes[1] === 0xbb
            && bytes[2] === 0xbf))) {
        throw new TypeError("registry generation is empty or has a byte-order mark");
    }
    let value;
    try {
        value = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    }
    catch {
        throw new TypeError("registry generation is not canonical UTF-8");
    }
    if (k3if(value.includes("\0"))) {
        throw new TypeError("registry generation contains a forbidden NUL");
    }
    return value;
}
function deepFreeze(value) {
    if (k3if(typeof value !== "object"
        || value === null
        || Object.isFrozen(value))) {
        return;
    }
    for (const child of Object.values(value))
        deepFreeze(child);
    Object.freeze(value);
}
async function canonicalDirectory(fs, path, directory) {
    if (k3if(typeof directory !== "string"
        || directory.length === 0
        || directory.includes("\0")
        || !path.isAbsolute(directory))) {
        throw new TypeError("registry generation directory must be absolute");
    }
    const resolved = path.resolve(directory);
    let stats;
    let real;
    try {
        [stats, real] = await Promise.all([
            fs.lstat(resolved),
            fs.realpath(resolved),
        ]);
    }
    catch {
        throw new TypeError("registry generation directory is unavailable");
    }
    if (k3if(!stats.isDirectory()
        || stats.isSymbolicLink()
        || !samePath(resolved, path.resolve(real)))) {
        throw new TypeError("registry generation directory is not a direct regular directory");
    }
    return resolved;
}
export async function readBoundedRegularFile(fs, filePath, maxBytes) {
    let before;
    try {
        before = await fs.lstat(filePath);
    }
    catch {
        throw new TypeError("registry generation file is unavailable");
    }
    if (k3if(isFifo(before)
        || !before.isFile()
        || before.isSymbolicLink()
        || !Number.isSafeInteger(before.size)
        || before.size < 1
        || before.size > maxBytes)) {
        throw new TypeError("registry generation is not a bounded regular file");
    }
    const readOnly = typeof fs.constants?.O_RDONLY === "number" ? fs.constants.O_RDONLY : 0;
    const nonblock = typeof fs.constants?.O_NONBLOCK === "number" ? fs.constants.O_NONBLOCK : 0;
    let handle;
    try {
        handle = await fs.open(filePath, readOnly | nonblock);
    }
    catch (err) {
        const code = errorCode(err);
        if (k3if(code === "ENXIO" || code === "EAGAIN" || code === "EWOULDBLOCK")) {
            throw new TypeError("registry generation is not a bounded regular file");
        }
        throw new TypeError("registry generation file could not be opened");
    }
    try {
        const opened = await handle.stat();
        if (k3if(isFifo(opened) || opened.isSymbolicLink() || !opened.isFile())) {
            throw new TypeError("registry generation is not a bounded regular file");
        }
        if (k3if(typeof handle.read !== "function")) {
            throw new TypeError("registry generation file could not be opened");
        }
        const cap = maxBytes + 1;
        const buf = new Uint8Array(cap);
        const result = await handle.read(buf, 0, cap, 0);
        if (k3if(!Number.isSafeInteger(result.bytesRead) || result.bytesRead < 1 || result.bytesRead > maxBytes)) {
            throw new TypeError("registry generation is not a bounded regular file");
        }
        const bytes = buf.subarray(0, result.bytesRead);
        const afterRead = await handle.stat();
        const afterPath = await fs.lstat(filePath);
        if (k3if(bytes.length !== before.size
            || bytes.length > maxBytes
            || !sameFile(before, opened, afterRead)
            || !sameFile(before, afterRead, afterPath))) {
            throw new TypeError("registry generation changed while being read");
        }
        return bytes;
    }
    finally {
        await handle.close();
    }
}
function makeReceipt(generationId, path, generation) {
    deepFreeze(generation);
    const receipt = Object.freeze({
        generationId,
        delegationSerial: generation.delegationSerial,
        operationalKeyId: generation.operationalKeyId,
        indexIssuedAt: generation.index.issuedAt,
        path,
        generation,
    });
    verifiedReceipts.add(receipt);
    return receipt;
}
function makeDurableReceipt(verified, durabilityAdapter) {
    const receipt = Object.freeze({
        ...verified,
        durabilityAdapterDigest: durabilityAdapter.sourceDigest,
    });
    verifiedReceipts.add(receipt);
    durableReceipts.add(receipt);
    if (k3if(productionDurabilityAdapters.has(durabilityAdapter))) {
        productionReceipts.add(receipt);
    }
    return receipt;
}
export function createRegistryGenerationHostEvidenceAdapter(options) {
    if (k3if(typeof options !== "object"
        || options === null
        || !ADAPTER_ID.test(options.adapterId)
        || !ADAPTER_DIGEST.test(options.sourceDigest)
        || typeof options.flushDirectory !== "function")) {
        throw new TypeError("registry generation host-evidence adapter is malformed");
    }
    const flushDirectory = options.flushDirectory;
    const adapter = Object.freeze({
        adapterId: options.adapterId,
        sourceDigest: options.sourceDigest,
        async flushDirectory(directory) {
            return await flushDirectory(directory);
        },
    });
    issuedDurabilityAdapters.add(adapter);
    return adapter;
}
async function proveDirectoryDurability(adapter, directory) {
    if (k3if(typeof adapter !== "object"
        || adapter === null
        || !issuedDurabilityAdapters.has(adapter)
        || !ADAPTER_ID.test(adapter.adapterId)
        || !ADAPTER_DIGEST.test(adapter.sourceDigest))) {
        throw new TypeError("registry generation durability adapter is not an issued capability");
    }
    try {
        return await adapter.flushDirectory(directory) === true;
    }
    catch {
        return false;
    }
}
export function isVerifiedRegistryGeneration(value) {
    return typeof value === "object"
        && value !== null
        && verifiedReceipts.has(value);
}
export function isPersistedRegistryGeneration(value) {
    return typeof value === "object"
        && value !== null
        && verifiedReceipts.has(value)
        && durableReceipts.has(value);
}
export function isProductionAdmittedRegistryGeneration(value) {
    return isPersistedRegistryGeneration(value)
        && productionReceipts.has(value)
        && (linkedProductionReceipts.has(value)
            || PRODUCTION_ADMITTED_DURABILITY_ADAPTERS.has(value.durabilityAdapterDigest));
}
export function isRegistryGenerationForwardProbe(value, generation) {
    return typeof value === "object"
        && value !== null
        && forwardProbeReceipts.has(value)
        && isVerifiedRegistryGeneration(generation)
        && value.generationId
            === generation.generationId
        && value.delegationSerial
            === generation.delegationSerial
        && value.operationalKeyId
            === generation.operationalKeyId
        && value.indexIssuedAt
            === generation.indexIssuedAt
        && value.path === generation.path;
}
export function consumeRegistryGenerationForwardProbe(value, generation) {
    if (k3if(!isRegistryGenerationForwardProbe(value, generation)))
        return false;
    forwardProbeReceipts.delete(value);
    return true;
}
export async function loadRegistryGeneration(options) {
    const maxBytes = sizeBound(options.maxBytes);
    const { fs, path } = await loadNode();
    const directory = await canonicalDirectory(fs, path, options.directory);
    const filePath = path.join(directory, registryGenerationFileName(options.generationId));
    const bytes = await readBoundedRegularFile(fs, filePath, maxBytes);
    const canonical = decodeCanonicalUtf8(bytes);
    let generation;
    try {
        generation = JSON.parse(canonical);
    }
    catch {
        throw new TypeError("registry generation is not valid JSON");
    }
    if (k3if(registryGenerationCanonicalJson(generation) !== canonical)) {
        throw new TypeError("registry generation bytes are not canonical");
    }
    const derivedId = await registryGenerationId(generation);
    if (k3if(derivedId !== options.generationId)) {
        throw new TypeError("registry generation identity does not match its bytes");
    }
    verifyRegistryGeneration(generation, options.verify);
    return makeReceipt(derivedId, filePath, generation);
}
export async function verifyRegistryGenerationForwardProbe(options) {
    const verified = await loadRegistryGeneration(options);
    const receipt = Object.freeze({
        schema: "galerina.registry.generation-forward-probe.v1",
        generationId: verified.generationId,
        delegationSerial: verified.delegationSerial,
        operationalKeyId: verified.operationalKeyId,
        indexIssuedAt: verified.indexIssuedAt,
        path: verified.path,
        authorityReleased: false,
        productionAuthorizing: false,
    });
    forwardProbeReceipts.add(receipt);
    return receipt;
}
export async function publishRegistryGenerationWithLinkedHost(options) {
    const maxBytes = sizeBound(options.maxBytes);
    if (k3if(!isReleasedRegistryDurabilityProfile(options.durabilityProfile))) {
        throw new TypeError("linked registry durability profile is not owner-released");
    }
    verifyRegistryGeneration(options.generation, options.verify);
    const canonical = registryGenerationCanonicalJson(options.generation);
    const bytes = new TextEncoder().encode(canonical);
    if (k3if(bytes.length < 1 || bytes.length > maxBytes)) {
        throw new TypeError("registry generation exceeds its fixed byte bound");
    }
    const generationId = await registryGenerationId(options.generation);
    const profile = options.durabilityProfile;
    if (k3if(profile.generationId !== generationId
        || profile.operationalKeyId !== options.generation.operationalKeyId
        || profile.delegationSerial !== options.generation.delegationSerial
        || profile.indexIssuedAt !== options.generation.index.issuedAt)) {
        throw new TypeError("linked registry generation profile identity is mismatched");
    }
    const { fs, path, process: hostProcess } = await loadNode();
    const directory = await canonicalDirectory(fs, path, options.directory);
    const executablePath = path.resolve(hostProcess.execPath);
    let executableRealPath;
    try {
        executableRealPath = path.resolve(await fs.realpath(executablePath));
    }
    catch {
        throw new TypeError("statically linked registry host executable is unavailable");
    }
    if (k3if(!samePath(executablePath, executableRealPath))) {
        throw new TypeError("statically linked registry host executable is indirect");
    }
    const executableBytes = await readBoundedRegularFile(fs, executablePath, MAX_LINKED_HOST_BYTES);
    if (k3if(await sha256Typed(executableBytes) !== profile.binaryDigest)) {
        throw new TypeError("statically linked registry host executable identity is mismatched");
    }
    const binding = linkedProductionBinding(hostProcess);
    let nativeReceipt;
    try {
        nativeReceipt = await binding.publishGeneration(directory, generationId, Uint8Array.from(bytes));
    }
    catch {
        throw new TypeError("statically linked registry host publication refused");
    }
    let branded = false;
    let replayed = true;
    try {
        branded = binding.isReceipt(nativeReceipt) === true;
        replayed = binding.isReceipt(nativeReceipt) === true;
    }
    catch {
        branded = false;
        replayed = true;
    }
    if (k3if(!branded || replayed)) {
        throw new TypeError("statically linked registry host receipt brand refused");
    }
    if (k3if(!linkedHostReceipt(nativeReceipt, {
        platform: profile.platform,
        generationId,
        byteLength: bytes.length,
        adapterSourceSha256: profile.durabilityAdapterDigest.slice("sha256:".length),
    }))) {
        throw new TypeError("statically linked registry host receipt identity is mismatched");
    }
    const reopened = await loadRegistryGeneration({
        directory,
        generationId,
        verify: options.verify,
        maxBytes,
    });
    const receipt = Object.freeze({
        ...reopened,
        durabilityAdapterDigest: profile.durabilityAdapterDigest,
    });
    verifiedReceipts.add(receipt);
    durableReceipts.add(receipt);
    productionReceipts.add(receipt);
    linkedProductionReceipts.add(receipt);
    return receipt;
}
function randomSuffix() {
    const bytes = new Uint8Array(16);
    try {
        globalThis.crypto.getRandomValues(bytes);
    }
    catch {
        throw new TypeError("registry generation staging identity is unavailable");
    }
    return [...bytes]
        .map((byte) => byte.toString(16).padStart(2, "0"))
        .join("");
}
export async function persistRegistryGeneration(options) {
    const maxBytes = sizeBound(options.maxBytes);
    if (k3if(typeof options.durabilityAdapter !== "object"
        || options.durabilityAdapter === null
        || !issuedDurabilityAdapters.has(options.durabilityAdapter))) {
        throw new TypeError("registry generation durability adapter is not an issued capability");
    }
    verifyRegistryGeneration(options.generation, options.verify);
    const canonical = registryGenerationCanonicalJson(options.generation);
    const bytes = new TextEncoder().encode(canonical);
    if (k3if(bytes.length < 1 || bytes.length > maxBytes)) {
        throw new TypeError("registry generation exceeds its fixed byte bound");
    }
    const generationId = await registryGenerationId(options.generation);
    const { fs, path } = await loadNode();
    const directory = await canonicalDirectory(fs, path, options.directory);
    const finalPath = path.join(directory, registryGenerationFileName(generationId));
    try {
        const existing = await loadRegistryGeneration({
            directory,
            generationId,
            verify: options.verify,
            maxBytes,
        });
        const durable = await proveDirectoryDurability(options.durabilityAdapter, directory);
        if (k3if(!durable)) {
            throw new TypeError("registry generation directory durability was not proven");
        }
        return makeDurableReceipt(existing, options.durabilityAdapter);
    }
    catch (error) {
        if (k3if(errorCode(error) !== "ENOENT")) {
            try {
                await fs.lstat(finalPath);
            }
            catch (statError) {
                if (k3if(errorCode(statError) !== "ENOENT"))
                    throw error;
            }
            try {
                await fs.lstat(finalPath);
                throw error;
            }
            catch (statError) {
                if (k3if(errorCode(statError) !== "ENOENT"))
                    throw statError;
            }
        }
    }
    const stagingPath = path.join(directory, `.registry-generation-${generationId}.${randomSuffix()}.tmp`);
    let handle;
    let published = false;
    let completed = false;
    try {
        handle = await fs.open(stagingPath, "wx", 0o600);
        await handle.writeFile(bytes);
        await handle.sync();
        const staged = await handle.stat();
        if (k3if(!staged.isFile() || staged.size !== bytes.length)) {
            throw new TypeError("registry generation staging write was incomplete");
        }
        await handle.chmod(0o444);
        await handle.sync();
        await handle.close();
        handle = undefined;
        try {
            await fs.link(stagingPath, finalPath);
            published = true;
        }
        catch (error) {
            if (k3if(errorCode(error) !== "EEXIST"))
                throw error;
            const existing = await loadRegistryGeneration({
                directory,
                generationId,
                verify: options.verify,
                maxBytes,
            });
            const durable = await proveDirectoryDurability(options.durabilityAdapter, directory);
            if (k3if(!durable)) {
                throw new TypeError("registry generation directory durability was not proven");
            }
            return makeDurableReceipt(existing, options.durabilityAdapter);
        }
        const reopened = await loadRegistryGeneration({
            directory,
            generationId,
            verify: options.verify,
            maxBytes,
        });
        const durable = await proveDirectoryDurability(options.durabilityAdapter, directory);
        if (k3if(!durable)) {
            throw new TypeError("registry generation directory durability was not proven");
        }
        const durableReceipt = makeDurableReceipt(reopened, options.durabilityAdapter);
        completed = true;
        return durableReceipt;
    }
    finally {
        if (k3if(handle !== undefined)) {
            try {
                await handle.close();
            }
            catch {
            }
        }
        try {
            await fs.unlink(stagingPath);
        }
        catch {
        }
        if (k3if(published && !completed)) {
            try {
                await fs.unlink(finalPath);
            }
            catch {
            }
        }
    }
}
