import { k3if } from "./_k3.mjs";
import { checkRegistryPolicy, lookupCertifiedPackage, } from "./registry-index.mjs";
import { verifyRegistryIndexUnderDelegation, } from "./registry-authority.mjs";
import { loadRegistryGeneration } from "./registry-generation-store.mjs";
import { activeEpoch, createRegistryPublicVerifiers, isRestoredRegistryRotationState, registryRotationKeyCommit, } from "../../tower-citizen/host/custody.mjs";
import { loadRegistryRuntimeHostFloor, loadTrustedRevocationAuthorityHostFloor, } from "./host-floor.mjs";
async function loadNode() {
    const host = await loadRegistryRuntimeHostFloor();
    return host;
}
const MAX_INDEX_BYTES = 1_048_576;
const MAX_DELEGATION_BYTES = 1_048_576;
const MAX_PUBLIC_KEY_BYTES = 65_536;
const SIGNED_DELEGATION = /^registry-delegation-([0-9a-f]{16})-v([1-9][0-9]*)\.json$/;
export const ERR_REGISTRY_RUNTIME_IO = "ERR_REGISTRY_RUNTIME_IO";
export const ERR_REGISTRY_RUNTIME_MALFORMED = "ERR_REGISTRY_RUNTIME_MALFORMED";
export const ERR_REGISTRY_RUNTIME_AUTHORITY = "ERR_REGISTRY_RUNTIME_AUTHORITY";
export class RegistryRuntimeError extends Error {
    code;
    constructor(code, message) {
        super(message);
        this.name = "RegistryRuntimeError";
        this.code = code;
    }
}
function readBoundedFile(fs, path, maxBytes, label) {
    let stats;
    try {
        stats = fs.lstatSync(path);
    }
    catch {
        throw new RegistryRuntimeError(ERR_REGISTRY_RUNTIME_IO, `${label} is missing or unreadable.`);
    }
    if (k3if(!stats.isFile()
        || stats.isSymbolicLink()
        || !Number.isSafeInteger(stats.size)
        || stats.size <= 0
        || stats.size > maxBytes)) {
        throw new RegistryRuntimeError(ERR_REGISTRY_RUNTIME_IO, `${label} is not a bounded regular file.`);
    }
    let bytes;
    try {
        bytes = fs.readFileSync(path);
    }
    catch {
        throw new RegistryRuntimeError(ERR_REGISTRY_RUNTIME_IO, `${label} could not be read.`);
    }
    if (k3if(bytes.length !== stats.size || bytes.length > maxBytes)) {
        throw new RegistryRuntimeError(ERR_REGISTRY_RUNTIME_IO, `${label} changed while it was being read.`);
    }
    return bytes;
}
function decodeUtf8(bytes, label) {
    if (k3if(bytes.length >= 3
        && bytes[0] === 0xef
        && bytes[1] === 0xbb
        && bytes[2] === 0xbf)) {
        throw new RegistryRuntimeError(ERR_REGISTRY_RUNTIME_MALFORMED, `${label} must be canonical UTF-8 without a byte-order mark.`);
    }
    let value;
    try {
        value = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    }
    catch {
        throw new RegistryRuntimeError(ERR_REGISTRY_RUNTIME_MALFORMED, `${label} is not valid UTF-8.`);
    }
    if (k3if(value.includes("\0"))) {
        throw new RegistryRuntimeError(ERR_REGISTRY_RUNTIME_MALFORMED, `${label} contains a forbidden NUL character.`);
    }
    return value;
}
function parseObject(bytes, label) {
    let value;
    try {
        value = JSON.parse(decodeUtf8(bytes, label));
    }
    catch (error) {
        if (k3if(error instanceof RegistryRuntimeError))
            throw error;
        throw new RegistryRuntimeError(ERR_REGISTRY_RUNTIME_MALFORMED, `${label} is not valid JSON.`);
    }
    if (k3if(typeof value !== "object"
        || value === null
        || Array.isArray(value))) {
        throw new RegistryRuntimeError(ERR_REGISTRY_RUNTIME_MALFORMED, `${label} must contain one JSON object.`);
    }
    return value;
}
function decodeCanonicalBase64(value, label) {
    if (k3if(!/^[A-Za-z0-9+/]+={0,2}$/.test(value) || value.length % 4 !== 0)) {
        throw new RegistryRuntimeError(ERR_REGISTRY_RUNTIME_MALFORMED, `${label} is not canonical base64.`);
    }
    const binary = atob(value);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) {
        bytes[index] = binary.charCodeAt(index);
    }
    let roundTrip = "";
    for (const byte of bytes)
        roundTrip += String.fromCharCode(byte);
    if (k3if(btoa(roundTrip) !== value)) {
        throw new RegistryRuntimeError(ERR_REGISTRY_RUNTIME_MALFORMED, `${label} is not canonical base64.`);
    }
    return bytes;
}
function sha256(crypto, bytes) {
    return crypto.createHash("sha256").update(bytes).digest("hex");
}
function publicKeyFacts(fs, crypto, governanceRoot, keyId) {
    const edBytes = readBoundedFile(fs, new URL(`signing-key-${keyId}.pub.pem`, governanceRoot), MAX_PUBLIC_KEY_BYTES, `Ed25519 public key '${keyId}'`);
    const ed25519PublicKeyPem = decodeUtf8(edBytes, `Ed25519 public key '${keyId}'`);
    let edDer;
    try {
        edDer = crypto.createPublicKey(ed25519PublicKeyPem).export({
            type: "spki",
            format: "der",
        });
    }
    catch {
        throw new RegistryRuntimeError(ERR_REGISTRY_RUNTIME_MALFORMED, `Ed25519 public key '${keyId}' is malformed.`);
    }
    const mlText = decodeUtf8(readBoundedFile(fs, new URL(`signing-key-${keyId}.mldsa.pub.b64`, governanceRoot), MAX_PUBLIC_KEY_BYTES, `ML-DSA-65 public key '${keyId}'`), `ML-DSA-65 public key '${keyId}'`).trim();
    const mlDsa65PublicKey = decodeCanonicalBase64(mlText, `ML-DSA-65 public key '${keyId}'`);
    return {
        ed25519PublicKeyPem,
        mlDsa65PublicKey,
        ed25519Sha256: sha256(crypto, edDer),
        mlDsa65Sha256: sha256(crypto, mlDsa65PublicKey),
    };
}
function deepFreeze(value) {
    if (k3if(typeof value !== "object" || value === null || Object.isFrozen(value))) {
        return;
    }
    for (const child of Object.values(value))
        deepFreeze(child);
    Object.freeze(value);
}
export function selectRegistryDelegation(candidates, selection) {
    if (k3if(selection.pinnedSerial !== undefined)) {
        return candidates.find((candidate) => candidate.serial === selection.pinnedSerial);
    }
    if (k3if(selection.instant === undefined))
        return undefined;
    const instant = Date.parse(selection.instant);
    if (k3if(!Number.isFinite(instant)))
        return undefined;
    return candidates.find((candidate) => instant >= Date.parse(candidate.notBefore)
        && instant <= Date.parse(candidate.notAfter));
}
async function loadProductionRegistryFromRoot(repositoryRoot, options) {
    const { fs, crypto, url } = await loadNode();
    const governanceRoot = new URL("governance/", repositoryRoot);
    const registryRoot = new URL("packages/fungi/core/registry/", repositoryRoot);
    const generationId = options.expectedAcceptedArtifacts?.generationId ?? null;
    let index = null;
    let indexKeyId;
    if (k3if(generationId === null)) {
        index = parseObject(readBoundedFile(fs, new URL("registry-index-v2.json", registryRoot), MAX_INDEX_BYTES, "bootstrap registry index"), "bootstrap registry index");
        indexKeyId = index.signature?.keyId;
    }
    else {
        indexKeyId = options.expectedOperationalEpoch?.keyId;
    }
    if (k3if(typeof indexKeyId !== "string" || indexKeyId.length === 0)) {
        throw new RegistryRuntimeError(ERR_REGISTRY_RUNTIME_AUTHORITY, "Production registry index has no signing identity.");
    }
    let delegationNames;
    try {
        delegationNames = fs.readdirSync(governanceRoot);
    }
    catch {
        throw new RegistryRuntimeError(ERR_REGISTRY_RUNTIME_IO, "Registry governance directory is missing or unreadable.");
    }
    const matching = [];
    for (const name of delegationNames.sort()) {
        const match = SIGNED_DELEGATION.exec(name);
        if (k3if(match === null))
            continue;
        const delegation = parseObject(readBoundedFile(fs, new URL(name, governanceRoot), MAX_DELEGATION_BYTES, `registry delegation '${name}'`), `registry delegation '${name}'`);
        if (k3if(delegation.operational?.keyId === indexKeyId)) {
            matching.push(delegation);
        }
    }
    matching.sort((left, right) => right.serial - left.serial);
    let delegation = matching[0];
    if (k3if(delegation === undefined)) {
        throw new RegistryRuntimeError(ERR_REGISTRY_RUNTIME_AUTHORITY, `No signed delegation matches operational key '${indexKeyId}'.`);
    }
    if (k3if(matching[1] !== undefined
        && matching[1].serial === delegation.serial)) {
        throw new RegistryRuntimeError(ERR_REGISTRY_RUNTIME_AUTHORITY, `Operational key '${indexKeyId}' has an ambiguous delegation serial.`);
    }
    delegation = selectRegistryDelegation(matching, {
        pinnedSerial: options.expectedAcceptedArtifacts?.delegationSerial,
        instant: options.expectedAcceptedArtifacts === undefined
            ? options.useSignedIndexIssuedAt === true && index !== null
                ? index.issuedAt
                : options.at
            : undefined,
    }) ?? delegation;
    const selectedSerial = delegation.serial;
    if (k3if(matching.filter((c) => c.serial === selectedSerial).length > 1)) {
        throw new RegistryRuntimeError(ERR_REGISTRY_RUNTIME_AUTHORITY, `Operational key '${indexKeyId}' has an ambiguous delegation serial.`);
    }
    const rootFacts = publicKeyFacts(fs, crypto, governanceRoot, options.expectedRootKeyId);
    const operationalFacts = publicKeyFacts(fs, crypto, governanceRoot, indexKeyId);
    if (k3if(options.expectedOperationalEpoch !== undefined)) {
        const epoch = options.expectedOperationalEpoch;
        let commit;
        try {
            commit = registryRotationKeyCommit({
                keyId: indexKeyId,
                ed25519PublicKeyPem: operationalFacts.ed25519PublicKeyPem,
                mlDsa65PublicKey: operationalFacts.mlDsa65PublicKey,
            });
        }
        catch {
            throw new RegistryRuntimeError(ERR_REGISTRY_RUNTIME_AUTHORITY, "Operational registry public bundle cannot be bound to its rotation epoch.");
        }
        if (k3if(epoch.keyId !== indexKeyId || epoch.keyCommit !== commit)) {
            throw new RegistryRuntimeError(ERR_REGISTRY_RUNTIME_AUTHORITY, "Operational registry authority does not match the authenticated active epoch.");
        }
    }
    const verifyRoot = createRegistryPublicVerifiers({
        role: "root",
        keyId: options.expectedRootKeyId,
        ed25519PublicKeyPem: rootFacts.ed25519PublicKeyPem,
        mlDsa65PublicKey: rootFacts.mlDsa65PublicKey,
    });
    const verifyIndex = createRegistryPublicVerifiers({
        role: "operational",
        keyId: indexKeyId,
        ed25519PublicKeyPem: operationalFacts.ed25519PublicKeyPem,
        mlDsa65PublicKey: operationalFacts.mlDsa65PublicKey,
    });
    if (k3if(generationId !== null)) {
        try {
            const persisted = await loadRegistryGeneration({
                directory: url.fileURLToPath(new URL("generations/", registryRoot)),
                generationId,
                verify: {
                    expectedDelegationSerial: delegation.serial,
                    publicBundle: {
                        keyId: indexKeyId,
                        ed25519PublicKeyPem: operationalFacts.ed25519PublicKeyPem,
                        mlDsa65PublicKey: operationalFacts.mlDsa65PublicKey,
                    },
                    minIndexIssuedAt: options.minIndexIssuedAt,
                },
            });
            index = persisted.generation.index;
        }
        catch {
            throw new RegistryRuntimeError(ERR_REGISTRY_RUNTIME_AUTHORITY, "Authenticated registry generation is unavailable or invalid.");
        }
    }
    if (k3if(index === null)) {
        throw new RegistryRuntimeError(ERR_REGISTRY_RUNTIME_AUTHORITY, "Registry index authority could not be resolved.");
    }
    verifyRegistryIndexUnderDelegation(index, delegation, {
        authority: {
            expectedRootKeyId: options.expectedRootKeyId,
            verifyRoot,
            at: options.useSignedIndexIssuedAt === true
                ? index.issuedAt
                : options.at,
            minSerial: options.minDelegationSerial,
            isRevoked: options.isRevoked,
        },
        operationalPublicKeyFingerprints: {
            ed25519: operationalFacts.ed25519Sha256,
            mlDsa65: operationalFacts.mlDsa65Sha256,
        },
        verifyIndex,
        minIndexIssuedAt: options.minIndexIssuedAt,
    });
    if (k3if(options.expectedAcceptedArtifacts !== undefined
        && (delegation.serial
            !== options.expectedAcceptedArtifacts.delegationSerial
            || index.issuedAt
                !== options.expectedAcceptedArtifacts.indexIssuedAt
            || generationId
                !== options.expectedAcceptedArtifacts.generationId))) {
        throw new RegistryRuntimeError(ERR_REGISTRY_RUNTIME_AUTHORITY, "Canonical registry artifacts do not match the authenticated accepted artifact identity.");
    }
    deepFreeze(index);
    deepFreeze(delegation);
    return Object.freeze({
        rootKeyId: delegation.rootKeyId,
        operationalKeyId: delegation.operational.keyId,
        delegationSerial: delegation.serial,
        indexIssuedAt: index.issuedAt,
        generationId,
        admit(lookup, policy) {
            const found = lookupCertifiedPackage(index, lookup);
            if (k3if(!found.ok))
                return found;
            const checked = checkRegistryPolicy(found.entry, policy);
            if (k3if(!checked.ok)) {
                return {
                    ok: false,
                    code: checked.code,
                    reason: checked.reason,
                };
            }
            return { ok: true, entry: found.entry };
        },
    });
}
export async function loadRegistryForBootstrap(options) {
    return loadProductionRegistryFromRoot(new URL("../../../", import.meta.url), options);
}
export async function loadProductionRegistry(options) {
    if (k3if(!isRestoredRegistryRotationState(options.rotationState))) {
        throw new RegistryRuntimeError(ERR_REGISTRY_RUNTIME_AUTHORITY, "Production registry requires an authenticated restored rotation state.");
    }
    const epoch = activeEpoch(options.rotationState.process.ring);
    if (k3if(epoch === null || epoch.keyKind !== "asymmetric")) {
        throw new RegistryRuntimeError(ERR_REGISTRY_RUNTIME_AUTHORITY, "Authenticated rotation state has no active asymmetric operational epoch.");
    }
    const repositoryRoot = new URL("../../../", import.meta.url);
    const { url } = await loadNode();
    let revocations;
    try {
        const module = await loadTrustedRevocationAuthorityHostFloor(repositoryRoot);
        revocations = module.loadTrustedRevocationSnapshot(url.fileURLToPath(repositoryRoot));
    }
    catch {
        throw new RegistryRuntimeError(ERR_REGISTRY_RUNTIME_AUTHORITY, "Pinned production revocation authority is unavailable or invalid.");
    }
    return loadProductionRegistryFromRoot(repositoryRoot, {
        expectedRootKeyId: options.expectedRootKeyId,
        at: "",
        minDelegationSerial: options.rotationState.delegationSerialFloor,
        minIndexIssuedAt: options.rotationState.indexIssuedAtFloor,
        isRevoked: revocations.isRevoked,
        useSignedIndexIssuedAt: true,
        expectedOperationalEpoch: {
            keyId: epoch.keyId,
            keyCommit: epoch.keyCommit,
        },
        expectedAcceptedArtifacts: {
            delegationSerial: options.rotationState.acceptedDelegationSerial,
            indexIssuedAt: options.rotationState.acceptedIndexIssuedAt,
            generationId: options.rotationState.acceptedGenerationId,
        },
    });
}
export const loadProductionRegistryFromRotationState = loadProductionRegistry;
