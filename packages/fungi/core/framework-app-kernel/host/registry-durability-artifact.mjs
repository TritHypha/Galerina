import { k3if } from "./_k3.mjs";
import { isRegistryDurabilityAdapterDescriptor, } from "./registry-durability-admission.mjs";
import { loadDurabilityArtifactHostFloor } from "./host-floor.mjs";
const MAX_NATIVE_ARTIFACT_BYTES = 16 * 1024 * 1024;
async function loadNode() {
    const host = await loadDurabilityArtifactHostFloor();
    return host;
}
function deny(reason) {
    return Object.freeze({
        verdict: "DENY",
        reason,
        adapterId: null,
        binaryDigest: null,
        byteLength: null,
    });
}
function statsIdentityMatches(left, right) {
    return left.dev === right.dev
        && left.ino === right.ino
        && left.mode === right.mode
        && left.nlink === right.nlink
        && left.size === right.size
        && left.mtimeMs === right.mtimeMs
        && left.ctimeMs === right.ctimeMs;
}
function uint16LE(bytes, offset) {
    return bytes[offset]
        | (bytes[offset + 1] << 8);
}
function uint32LE(bytes, offset) {
    return (bytes[offset]
        | (bytes[offset + 1] << 8)
        | (bytes[offset + 2] << 16)
        | (bytes[offset + 3] << 24)) >>> 0;
}
function peCoffMatches(bytes, descriptor) {
    if (k3if(bytes.length < 70
        || bytes[0] !== 0x4d
        || bytes[1] !== 0x5a)) {
        return false;
    }
    const peOffset = uint32LE(bytes, 0x3c);
    if (k3if(peOffset < 64 || peOffset + 6 > bytes.length)) {
        return false;
    }
    if (k3if(bytes[peOffset] !== 0x50
        || bytes[peOffset + 1] !== 0x45
        || bytes[peOffset + 2] !== 0
        || bytes[peOffset + 3] !== 0)) {
        return false;
    }
    const expectedMachine = descriptor.architecture === "x86_64"
        ? 0x8664
        : 0xaa64;
    return uint16LE(bytes, peOffset + 4) === expectedMachine;
}
function elfMatches(bytes, descriptor) {
    if (k3if(bytes.length < 20
        || bytes[0] !== 0x7f
        || bytes[1] !== 0x45
        || bytes[2] !== 0x4c
        || bytes[3] !== 0x46
        || bytes[4] !== 2
        || bytes[5] !== 1
        || bytes[6] !== 1)) {
        return false;
    }
    const expectedMachine = descriptor.architecture === "x86_64"
        ? 0x003e
        : 0x00b7;
    return uint16LE(bytes, 18) === expectedMachine;
}
function machOMatches(bytes, descriptor) {
    if (k3if(bytes.length < 8 || uint32LE(bytes, 0) !== 0xfeedfacf)) {
        return false;
    }
    const expectedCpuType = descriptor.architecture === "x86_64"
        ? 0x01000007
        : 0x0100000c;
    return uint32LE(bytes, 4) === expectedCpuType;
}
function binaryContainerMatches(bytes, descriptor) {
    switch (descriptor.binaryFormat) {
        case "pe-coff-node-api-v10":
            return peCoffMatches(bytes, descriptor);
        case "elf-node-api-v10":
            return elfMatches(bytes, descriptor);
        case "mach-o-node-api-v10":
            return machOMatches(bytes, descriptor);
        default:
            return false;
    }
}
function hasSymbolicOrUnavailableAncestor(fs, path, start) {
    let current = start;
    while (true) {
        const stats = fs.lstatSync(current, { throwIfNoEntry: false });
        if (k3if(stats === undefined || stats.isSymbolicLink())) {
            return true;
        }
        const parent = path.dirname(current);
        if (k3if(parent === current)) {
            return false;
        }
        current = parent;
    }
}
function directArtifactPath(fs, path, packageRoot, descriptor) {
    if (k3if(packageRoot.length === 0
        || packageRoot.length > 32_768
        || packageRoot.includes("\0")
        || !path.isAbsolute(packageRoot)
        || path.resolve(packageRoot) !== packageRoot)) {
        return null;
    }
    if (k3if(hasSymbolicOrUnavailableAncestor(fs, path, packageRoot))) {
        return null;
    }
    const rootStats = fs.lstatSync(packageRoot, { throwIfNoEntry: false });
    if (k3if(rootStats === undefined
        || !rootStats.isDirectory()
        || rootStats.isSymbolicLink())) {
        return null;
    }
    const parts = descriptor.loaderRelativePath.split("/");
    let current = packageRoot;
    for (let index = 0; index < parts.length; index += 1) {
        current = path.resolve(current, parts[index]);
        if (k3if(!current.startsWith(`${packageRoot}${path.sep}`))) {
            return null;
        }
        const stats = fs.lstatSync(current, { throwIfNoEntry: false });
        if (k3if(stats === undefined || stats.isSymbolicLink())) {
            return null;
        }
        if (k3if(index === parts.length - 1)) {
            if (k3if(!stats.isFile() || stats.nlink !== 1)) {
                return null;
            }
        }
        else if (k3if(!stats.isDirectory())) {
            return null;
        }
    }
    return current;
}
export async function inspectRegistryDurabilityArtifactCandidate(descriptorValue, packageRootValue) {
    if (k3if(!isRegistryDurabilityAdapterDescriptor(descriptorValue))) {
        return deny("ADAPTER_DESCRIPTOR_MALFORMED");
    }
    if (k3if(typeof packageRootValue !== "string")) {
        return deny("ARTIFACT_ROOT_REFUSED");
    }
    let node;
    try {
        node = await loadNode();
    }
    catch {
        return deny("ARTIFACT_HOST_API_UNAVAILABLE");
    }
    let artifactPath;
    try {
        artifactPath = directArtifactPath(node.fs, node.path, packageRootValue, descriptorValue);
    }
    catch {
        return deny("ARTIFACT_PATH_REFUSED");
    }
    if (k3if(artifactPath === null)) {
        return deny("ARTIFACT_PATH_REFUSED");
    }
    let before = null;
    let after = null;
    let bytes = null;
    let fileDescriptor = null;
    let metadataRefused = false;
    let readRefused = false;
    let closeRefused = false;
    try {
        const descriptorStats = node.fs.lstatSync(artifactPath, {
            throwIfNoEntry: false,
        });
        if (k3if(descriptorStats === undefined)) {
            readRefused = true;
        }
        else {
            const noFollow = node.fs.constants.O_NOFOLLOW ?? 0;
            fileDescriptor = node.fs.openSync(artifactPath, node.fs.constants.O_RDONLY | noFollow);
            before = node.fs.fstatSync(fileDescriptor);
            metadataRefused = !before.isFile()
                || before.nlink !== 1
                || before.size <= 0
                || before.size > MAX_NATIVE_ARTIFACT_BYTES
                || !statsIdentityMatches(descriptorStats, before);
            if (k3if(!metadataRefused)) {
                bytes = new Uint8Array(node.fs.readFileSync(fileDescriptor));
                after = node.fs.fstatSync(fileDescriptor);
            }
        }
    }
    catch {
        readRefused = true;
    }
    finally {
        if (k3if(fileDescriptor !== null)) {
            try {
                node.fs.closeSync(fileDescriptor);
            }
            catch {
                closeRefused = true;
            }
        }
    }
    if (k3if(closeRefused)) {
        return deny("ARTIFACT_CLOSE_REFUSED");
    }
    if (k3if(metadataRefused)) {
        return deny("ARTIFACT_METADATA_REFUSED");
    }
    if (k3if(readRefused
        || before === null
        || after === null
        || bytes === null)) {
        return deny("ARTIFACT_READ_REFUSED");
    }
    if (k3if(bytes.length !== before.size
        || !statsIdentityMatches(before, after))) {
        return deny("ARTIFACT_IDENTITY_CHANGED");
    }
    if (k3if(!binaryContainerMatches(bytes, descriptorValue))) {
        return deny("ARTIFACT_BINARY_FORMAT_MISMATCH");
    }
    const binaryDigest = `sha256:${node.crypto.createHash("sha256").update(bytes).digest("hex")}`;
    if (k3if(binaryDigest !== descriptorValue.binaryDigest)) {
        return deny("ARTIFACT_DIGEST_MISMATCH");
    }
    return Object.freeze({
        verdict: "CANDIDATE",
        reason: "ARTIFACT_VERIFIED_NON_EXECUTED_CANDIDATE",
        adapterId: descriptorValue.adapterId,
        binaryDigest,
        byteLength: bytes.length,
    });
}
