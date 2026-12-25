import { k3if, registryDurabilityAdmissionPolicy, evalSliceK3 } from "./_k3.mjs";
export const PRODUCTION_ADMITTED_REGISTRY_DURABILITY_DIGESTS = Object.freeze([]);
const isDigest = (v) => evalSliceK3(registryDurabilityAdmissionPolicy, "isSha256DigestK3", v, 71) === 1;
const adapterPlatformCode = (v) => evalSliceK3(registryDurabilityAdmissionPolicy, "adapterPlatformCodeK3", v, 64);
const isFilesystem = (v) => evalSliceK3(registryDurabilityAdmissionPolicy, "isFilesystemTokenK3", v, 32) === 1;
const PLATFORM_CODE = Object.freeze({ windows: 1, linux: 2, macos: 3 });
const ARCH_CODE = Object.freeze({ x86_64: 1, aarch64: 2 });
const VOLUME_KIND_CODE = Object.freeze({ "fixed-local": 1, network: 2, removable: 3, unknown: 4 });
const DESCRIPTOR_KEYS = Object.freeze([
    "abiVersion",
    "adapterId",
    "architecture",
    "binaryDigest",
    "binaryFormat",
    "buildRecipeDigest",
    "contractDigest",
    "evidence",
    "filesystems",
    "loaderRelativePath",
    "platform",
    "schema",
    "sourceDigest",
    "targetTriple",
    "toolchainDigest",
]);
const EVIDENCE_KEYS = Object.freeze([
    "deterministicFaultMatrixDigest",
    "hostileLoaderTestsDigest",
    "independentReviewDigest",
    "platformCrashEvidenceDigest",
    "sourceReviewDigest",
]);
const HOST_KEYS = Object.freeze([
    "architecture",
    "filesystem",
    "network",
    "overlay",
    "platform",
    "removable",
    "schema",
    "virtual",
    "volumeKind",
]);
const PLATFORM_SPECS = Object.freeze({
    windows: Object.freeze({
        targetTriples: Object.freeze({
            x86_64: "x86_64-pc-windows-msvc",
            aarch64: "aarch64-pc-windows-msvc",
        }),
        loaderDirectories: Object.freeze({
            x86_64: "win32-x64",
            aarch64: "win32-arm64",
        }),
        binaryFormat: "pe-coff-node-api-v10",
        filesystems: Object.freeze(["ntfs", "refs"]),
    }),
    linux: Object.freeze({
        targetTriples: Object.freeze({
            x86_64: "x86_64-unknown-linux-gnu",
            aarch64: "aarch64-unknown-linux-gnu",
        }),
        loaderDirectories: Object.freeze({
            x86_64: "linux-x64",
            aarch64: "linux-arm64",
        }),
        binaryFormat: "elf-node-api-v10",
        filesystems: Object.freeze(["btrfs", "ext4", "xfs"]),
    }),
    macos: Object.freeze({
        targetTriples: Object.freeze({
            x86_64: "x86_64-apple-darwin",
            aarch64: "aarch64-apple-darwin",
        }),
        loaderDirectories: Object.freeze({
            x86_64: "darwin-x64",
            aarch64: "darwin-arm64",
        }),
        binaryFormat: "mach-o-node-api-v10",
        filesystems: Object.freeze(["apfs"]),
    }),
});
function hasPlainDataShape(value, expectedKeys) {
    if (k3if(Object.getPrototypeOf(value) !== Object.prototype))
        return false;
    const descriptors = Object.getOwnPropertyDescriptors(value);
    if (k3if(Object.keys(descriptors).sort().join(",") !== expectedKeys.join(","))) {
        return false;
    }
    return Object.values(descriptors).every((descriptor) => "value" in descriptor
        && descriptor.get === undefined
        && descriptor.set === undefined);
}
function isPlatform(value) {
    return value === "windows" || value === "linux" || value === "macos";
}
function isArchitecture(value) {
    return value === "x86_64" || value === "aarch64";
}
function stringArrayIsCanonical(value, allowed) {
    if (k3if(!Array.isArray(value) || value.length === 0))
        return false;
    let prior = "";
    for (const item of value) {
        if (k3if(!isFilesystem(item)
            || !allowed.includes(item)
            || item <= prior)) {
            return false;
        }
        prior = item;
    }
    return true;
}
export function isRegistryDurabilityAdapterDescriptor(value) {
    if (k3if(typeof value !== "object"
        || value === null
        || !hasPlainDataShape(value, DESCRIPTOR_KEYS))) {
        return false;
    }
    const descriptor = value;
    const idPlatCode = adapterPlatformCode(descriptor.adapterId);
    if (k3if(descriptor.schema !== "galerina-registry-durability-adapter/v1"
        || idPlatCode < 1
        || descriptor.abiVersion !== "galerina.registry.durability.abi.v1"
        || !isPlatform(descriptor.platform)
        || !isArchitecture(descriptor.architecture)
        || !isDigest(descriptor.sourceDigest)
        || !isDigest(descriptor.contractDigest)
        || !isDigest(descriptor.binaryDigest)
        || !isDigest(descriptor.toolchainDigest)
        || !isDigest(descriptor.buildRecipeDigest))) {
        return false;
    }
    const spec = PLATFORM_SPECS[descriptor.platform];
    const targetTriple = spec.targetTriples[descriptor.architecture];
    const loaderDirectory = spec.loaderDirectories[descriptor.architecture];
    if (k3if(descriptor.targetTriple !== targetTriple
        || descriptor.binaryFormat !== spec.binaryFormat
        || descriptor.loaderRelativePath
            !== `native/${loaderDirectory}/registry-durability.node`
        || !stringArrayIsCanonical(descriptor.filesystems, spec.filesystems)
        || idPlatCode !== PLATFORM_CODE[descriptor.platform])) {
        return false;
    }
    if (k3if(typeof descriptor.evidence !== "object"
        || descriptor.evidence === null
        || !hasPlainDataShape(descriptor.evidence, EVIDENCE_KEYS))) {
        return false;
    }
    return Object.values(descriptor.evidence).every((digest) => isDigest(digest));
}
function hostIsValid(value) {
    if (k3if(typeof value !== "object"
        || value === null
        || !hasPlainDataShape(value, HOST_KEYS))) {
        return false;
    }
    const host = value;
    return host.schema === "galerina-registry-durability-host/v1"
        && isPlatform(host.platform)
        && isArchitecture(host.architecture)
        && isFilesystem(host.filesystem)
        && (host.volumeKind === "fixed-local"
            || host.volumeKind === "network"
            || host.volumeKind === "removable"
            || host.volumeKind === "unknown")
        && typeof host.network === "boolean"
        && typeof host.removable === "boolean"
        && typeof host.overlay === "boolean"
        && typeof host.virtual === "boolean";
}
function deny(reason) {
    return Object.freeze({
        verdict: "DENY",
        reason,
        adapterId: null,
        binaryDigest: null,
    });
}
export function assessRegistryDurabilityAdapterCandidate(descriptorValue, hostValue) {
    if (k3if(!isRegistryDurabilityAdapterDescriptor(descriptorValue))) {
        return deny("ADAPTER_DESCRIPTOR_MALFORMED");
    }
    if (k3if(!hostIsValid(hostValue))) {
        return deny("HOST_FACTS_MALFORMED");
    }
    const descriptor = descriptorValue;
    const host = hostValue;
    const storageVerdict = registryDurabilityAdmissionPolicy.hostStorageVerdictK3(
        VOLUME_KIND_CODE[host.volumeKind] ?? 0,
        host.network ? 1 : 0,
        host.removable ? 1 : 0,
        host.overlay ? 1 : 0,
        host.virtual ? 1 : 0
    );
    if (k3if(storageVerdict !== 1)) {
        return deny("HOST_STORAGE_NOT_ADMITTED");
    }
    const matchVerdict = registryDurabilityAdmissionPolicy.hostAdapterMatchVerdictK3(
        PLATFORM_CODE[descriptor.platform] ?? 0,
        ARCH_CODE[descriptor.architecture] ?? 0,
        PLATFORM_CODE[host.platform] ?? 0,
        ARCH_CODE[host.architecture] ?? 0,
        descriptor.filesystems.includes(host.filesystem) ? 1 : 0
    );
    if (k3if(matchVerdict !== 1)) {
        return deny("HOST_ADAPTER_IDENTITY_MISMATCH");
    }
    return Object.freeze({
        verdict: "CANDIDATE",
        reason: "EVIDENCE_COMPLETE_NOT_PRODUCTION_ADMITTED",
        adapterId: descriptor.adapterId,
        binaryDigest: descriptor.binaryDigest,
    });
}
