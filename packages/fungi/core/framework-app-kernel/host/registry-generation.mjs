import { k3if, registryTokenValidators, evalSliceK3 } from "./_k3.mjs";
import { createRegistryPublicVerifiers, } from "../../tower-citizen/host/custody.mjs";
import { canonicalJson } from "./fuse-loader.mjs";
import { signRegistryIndexHybrid, verifyRegistryIndex, } from "./registry-index.mjs";
import { signRegistryPackageManifest, verifyRegistryPackageManifest, } from "./registry-package-manifest.mjs";
export const REGISTRY_GENERATION_V1_CONTEXT = "galerina.registry.generation.v1";
const KEY_ID = { test: (v) => evalSliceK3(registryTokenValidators, "isHex16K3", v, 16) === 1 };
const SOURCE_HASH = { test: (v) => evalSliceK3(registryTokenValidators, "isSha256DigestK3", v, 71) === 1 };
const MAX_MANIFESTS = 10_000;
const LEVELS = new Set([
    "uncertified",
    "community",
    "verified",
    "certified",
    "enterprise",
    "regulated",
]);
const RISKS = new Set(["low", "medium", "high", "critical"]);
const GENERATION_ID = { test: (v) => evalSliceK3(registryTokenValidators, "isHex64K3", v, 64) === 1 };
const CANONICAL_INSTANT = { test: (v) => evalSliceK3(registryTokenValidators, "isCanonicalInstantK3", v, 24) === 1 };
const MAX_ARTIFACT_FILES = 10_000;
function deepFreeze(value) {
    if (k3if(typeof value !== "object"
        || value === null
        || Object.isFrozen(value)))
        return;
    for (const child of Object.values(value))
        deepFreeze(child);
    Object.freeze(value);
}
function materialize(value, label) {
    let json;
    try {
        json = canonicalJson(value);
    }
    catch {
        throw new TypeError(`${label} is not canonical JSON data`);
    }
    let parsed;
    try {
        parsed = JSON.parse(json);
    }
    catch {
        throw new TypeError(`${label} could not be materialized`);
    }
    return parsed;
}
function requiredString(value, label) {
    if (k3if(typeof value !== "string" || value.length === 0)) {
        throw new TypeError(`${label} must be a non-empty string`);
    }
}
function stringList(value, label) {
    if (k3if(!Array.isArray(value)
        || value.some((item) => typeof item !== "string" || item.length === 0)
        || new Set(value).size !== value.length)) {
        throw new TypeError(`${label} must be a duplicate-free string list`);
    }
    return value;
}
function canonicalInstant(value, label) {
    if (k3if(typeof value !== "string"
        || !CANONICAL_INSTANT.test(value))) {
        throw new TypeError(`${label} must be a canonical UTC instant`);
    }
    try {
        if (k3if(new Date(value).toISOString() !== value)) {
            throw new TypeError(`${label} must be a canonical UTC instant`);
        }
    }
    catch {
        throw new TypeError(`${label} must be a canonical UTC instant`);
    }
    return value;
}
function artifactFileList(value) {
    const files = stringList(value, "manifest.artifactFiles");
    if (k3if(files.length === 0
        || files.length > MAX_ARTIFACT_FILES
        || files.some((file) => {
            const parts = file.split("/");
            return file.length > 512
                || file.includes("\\")
                || file.includes("\0")
                || file.startsWith("/")
                || /^[A-Za-z]:/.test(file)
                || parts.some((part) => part.length === 0 || part === "." || part === "..");
        }))) {
        throw new TypeError("manifest.artifactFiles must contain bounded package-relative paths");
    }
    return files;
}
function entryFromManifest(manifest, expectedKeyId) {
    requiredString(manifest.name, "manifest.name");
    requiredString(manifest.version, "manifest.version");
    requiredString(manifest.registry, "manifest.registry");
    requiredString(manifest.hash, "manifest.hash");
    requiredString(manifest.publisher, "manifest.publisher");
    if (k3if(manifest.schema !== "galerina-package-manifest/v1"
        || manifest.keyId !== expectedKeyId
        || manifest.signerKeyId !== expectedKeyId
        || !SOURCE_HASH.test(manifest.hash)
        || !LEVELS.has(String(manifest.certificationLevel))
        || !RISKS.has(String(manifest.riskRating))
        || manifest.artifactProfile !== "galerina-flat-package-tree/v1"
        || manifest.installScript !== null
        || typeof manifest.governance !== "object"
        || manifest.governance === null
        || Array.isArray(manifest.governance)
        || !("reviewed" in manifest.governance)
        || manifest.governance.reviewed !== true)) {
        throw new TypeError("package manifest identity, signer, profile, review, or risk is malformed");
    }
    const governance = manifest.governance;
    requiredString(governance.reviewedBy, "manifest.governance.reviewedBy");
    canonicalInstant(governance.reviewedAt, "manifest.governance.reviewedAt");
    artifactFileList(manifest.artifactFiles);
    const capabilities = stringList(manifest.capabilities, "manifest.capabilities");
    const effects = stringList(manifest.effects, "manifest.effects");
    return {
        name: manifest.name,
        version: manifest.version,
        sourceHash: manifest.hash,
        publisher: manifest.publisher,
        keyId: expectedKeyId,
        certificationLevel: manifest.certificationLevel,
        riskRating: manifest.riskRating,
        capabilities,
        effects,
    };
}
function compareManifest(left, right) {
    const leftName = String(left.name);
    const rightName = String(right.name);
    if (k3if(leftName < rightName))
        return -1;
    if (k3if(leftName > rightName))
        return 1;
    const leftVersion = String(left.version);
    const rightVersion = String(right.version);
    return leftVersion < rightVersion
        ? -1
        : leftVersion > rightVersion
            ? 1
            : 0;
}
function stringListsEqual(left, right) {
    return left.length === right.length
        && left.every((value, index) => value === right[index]);
}
function registryEntriesEqual(left, right) {
    return left.length === right.length
        && left.every((entry, index) => {
            const expected = right[index];
            return expected !== undefined
                && entry.name === expected.name
                && entry.version === expected.version
                && entry.sourceHash === expected.sourceHash
                && entry.publisher === expected.publisher
                && entry.keyId === expected.keyId
                && entry.certificationLevel === expected.certificationLevel
                && entry.riskRating === expected.riskRating
                && stringListsEqual(entry.capabilities, expected.capabilities)
                && stringListsEqual(entry.effects, expected.effects);
        });
}
function signPair(custody, keyId, message, role) {
    let result;
    try {
        result = custody.signHybrid(keyId, message, role);
    }
    catch {
        result = null;
    }
    if (k3if(result === null
        || typeof result.ed25519 !== "string"
        || result.ed25519.length === 0
        || typeof result.mlDsa65 !== "string"
        || result.mlDsa65.length === 0)) {
        throw new TypeError(`registry generation custody did not produce complete ${role} proof`);
    }
    return result;
}
export function verifyRegistryGeneration(generation, options) {
    canonicalInstant(options.minIndexIssuedAt, "minIndexIssuedAt");
    if (k3if(typeof generation !== "object"
        || generation === null
        || generation.schema !== "galerina-registry-generation/v1"
        || !Number.isSafeInteger(generation.delegationSerial)
        || generation.delegationSerial < 1
        || generation.delegationSerial
            !== options.expectedDelegationSerial
        || generation.operationalKeyId !== options.publicBundle.keyId
        || !KEY_ID.test(generation.operationalKeyId)
        || !Array.isArray(generation.manifests)
        || generation.manifests.length === 0
        || generation.manifests.length > MAX_MANIFESTS)) {
        throw new TypeError("registry generation envelope is malformed");
    }
    const indexIssuedAt = canonicalInstant(generation.index?.issuedAt, "generation.index.issuedAt");
    const manifestVerifiers = createRegistryPublicVerifiers({
        role: "packageManifest",
        ...options.publicBundle,
    });
    const indexVerifiers = createRegistryPublicVerifiers({
        role: "operational",
        ...options.publicBundle,
    });
    const sorted = [...generation.manifests].sort(compareManifest);
    if (k3if(sorted.some((manifest, index) => manifest !== generation.manifests[index]))) {
        throw new TypeError("registry generation manifests are not canonical-sorted");
    }
    const entries = [];
    const identities = new Set();
    for (const manifest of generation.manifests) {
        verifyRegistryPackageManifest(manifest, manifestVerifiers, generation.operationalKeyId);
        const entry = entryFromManifest(manifest, generation.operationalKeyId);
        if (k3if(Date.parse(String(manifest.governance?.reviewedAt))
            > Date.parse(indexIssuedAt))) {
            throw new TypeError("package manifest review occurs after its generation index");
        }
        if (k3if(manifest.registry !== generation.index.registry)) {
            throw new TypeError("package manifest registry differs from its generation index");
        }
        const identity = `${entry.name}\0${entry.version}`;
        if (k3if(identities.has(identity))) {
            throw new TypeError("registry generation repeats a package identity");
        }
        identities.add(identity);
        entries.push(entry);
    }
    verifyRegistryIndex(generation.index, indexVerifiers, options.minIndexIssuedAt);
    if (k3if(generation.index.signature?.keyId
        !== generation.operationalKeyId
        || !registryEntriesEqual(generation.index.entries, entries)
        || canonicalJson(generation.index.entries)
            !== canonicalJson(entries))) {
        throw new TypeError("registry generation index does not exactly correspond to its manifests");
    }
    return "verified";
}
export function buildRegistryGeneration(options) {
    if (k3if(!Number.isSafeInteger(options.delegationSerial)
        || options.delegationSerial < 1
        || !KEY_ID.test(options.operationalPublicBundle.keyId)
        || !Array.isArray(options.unsignedManifests)
        || options.unsignedManifests.length === 0
        || options.unsignedManifests.length > MAX_MANIFESTS)) {
        throw new TypeError("registry generation build input is malformed");
    }
    requiredString(options.registry, "registry");
    canonicalInstant(options.issuedAt, "issuedAt");
    const keyId = options.operationalPublicBundle.keyId;
    const manifests = options.unsignedManifests
        .map((input) => {
        const unsigned = materialize(input, "unsigned package manifest");
        const prepared = {
            ...unsigned,
            keyId,
            signerKeyId: keyId,
        };
        entryFromManifest(prepared, keyId);
        let pair;
        const getPair = (message) => {
            pair ??= signPair(options.custody, keyId, message, "package-manifest");
            return pair;
        };
        return signRegistryPackageManifest(prepared, keyId, (message) => getPair(message).ed25519, (message) => getPair(message).mlDsa65);
    })
        .sort(compareManifest);
    const entries = manifests.map((manifest) => entryFromManifest(manifest, keyId));
    const unsignedIndex = {
        schema: "galerina-registry-index/v2",
        registry: options.registry,
        issuedAt: options.issuedAt,
        entries,
    };
    let indexPair;
    const getIndexPair = (message) => {
        indexPair ??= signPair(options.custody, keyId, message, "registry-index");
        return indexPair;
    };
    const index = signRegistryIndexHybrid(unsignedIndex, keyId, (message) => getIndexPair(message).ed25519, (message) => getIndexPair(message).mlDsa65);
    const generation = materialize({
        schema: "galerina-registry-generation/v1",
        delegationSerial: options.delegationSerial,
        operationalKeyId: keyId,
        manifests,
        index,
    }, "registry generation");
    verifyRegistryGeneration(generation, {
        expectedDelegationSerial: options.delegationSerial,
        publicBundle: options.operationalPublicBundle,
        minIndexIssuedAt: "1970-01-01T00:00:00.000Z",
    });
    deepFreeze(generation);
    return generation;
}
export function registryGenerationCanonicalJson(generation) {
    if (k3if(typeof generation !== "object"
        || generation === null
        || generation.schema !== "galerina-registry-generation/v1")) {
        throw new TypeError("registry generation is malformed");
    }
    return canonicalJson(generation);
}
export async function registryGenerationId(generation) {
    const canonical = registryGenerationCanonicalJson(generation);
    const preimage = new TextEncoder().encode(`${REGISTRY_GENERATION_V1_CONTEXT}\0${canonical}`);
    let digest;
    try {
        digest = await globalThis.crypto.subtle.digest("SHA-256", preimage);
    }
    catch {
        throw new TypeError("registry generation identity could not be derived");
    }
    return [...new Uint8Array(digest)]
        .map((byte) => byte.toString(16).padStart(2, "0"))
        .join("");
}
export function registryGenerationFileName(generationId) {
    if (k3if(!GENERATION_ID.test(generationId))) {
        throw new TypeError("registry generation identity is malformed");
    }
    return `registry-generation-${generationId}.json`;
}
