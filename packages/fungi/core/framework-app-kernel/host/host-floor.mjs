import { k3if } from "./_k3.mjs";
const importHostModule = (specifier) => Function("specifier", "return import(specifier)")(specifier);
function requireHostRecord(value, label) {
    if (k3if((typeof value !== "object" && typeof value !== "function") || value === null)) {
        throw new TypeError(`${label} host module is unavailable`);
    }
    return value;
}
function callableSlice(value, label, names) {
    const source = requireHostRecord(value, label);
    const slice = {};
    for (const name of names) {
        const callable = source[name];
        if (k3if(typeof callable !== "function")) {
            throw new TypeError(`${label}.${name} host primitive is unavailable`);
        }
        slice[name] = (...args) => Reflect.apply(callable, source, args);
    }
    return Object.freeze(slice);
}
function dataField(value, label, name) {
    const source = requireHostRecord(value, label);
    const descriptor = Object.getOwnPropertyDescriptor(source, name);
    if (k3if(descriptor === undefined || !("value" in descriptor))) {
        throw new TypeError(`${label}.${name} host data is unavailable`);
    }
    return descriptor.value;
}
export async function loadFuseHostFloor() {
    const [crypto, fs, path] = await Promise.all([
        importHostModule("node:crypto"),
        importHostModule("node:fs"),
        importHostModule("node:path"),
    ]);
    return Object.freeze({
        crypto: callableSlice(crypto, "crypto", ["createHash", "createPublicKey", "verify"]),
        fs: callableSlice(fs, "fs", ["readFileSync", "existsSync", "readdirSync"]),
        path: callableSlice(path, "path", ["join", "basename"]),
    });
}
export async function loadDurabilityArtifactHostFloor() {
    const [crypto, fs, path] = await Promise.all([
        importHostModule("node:crypto"),
        importHostModule("node:fs"),
        importHostModule("node:path"),
    ]);
    const constants = dataField(fs, "fs", "constants");
    const constantSource = requireHostRecord(constants, "fs.constants");
    const narrowedConstants = Object.freeze({
        O_RDONLY: constantSource.O_RDONLY,
        O_NOFOLLOW: constantSource.O_NOFOLLOW,
    });
    return Object.freeze({
        crypto: callableSlice(crypto, "crypto", ["createHash"]),
        fs: Object.freeze({
            ...callableSlice(fs, "fs", [
                "closeSync",
                "fstatSync",
                "lstatSync",
                "openSync",
                "readFileSync",
            ]),
            constants: narrowedConstants,
        }),
        path: Object.freeze({
            ...callableSlice(path, "path", ["dirname", "isAbsolute", "resolve"]),
            sep: dataField(path, "path", "sep"),
        }),
    });
}
export async function loadRegistryGenerationHostFloor() {
    const [fs, fsSync, path, processModule] = await Promise.all([
        importHostModule("node:fs/promises"),
        importHostModule("node:fs"),
        importHostModule("node:path"),
        importHostModule("node:process"),
    ]);
    const hostProcess = processModule.default;
    const processSource = requireHostRecord(hostProcess, "process");
    const processSlice = {
        execPath: dataField(processSource, "process", "execPath"),
    };
    const linkedBinding = Object.getOwnPropertyDescriptor(processSource, "_galerinaLinkedBinding");
    if (k3if(linkedBinding !== undefined && "value" in linkedBinding)) {
        Object.defineProperty(processSlice, "_galerinaLinkedBinding", {
            configurable: false,
            enumerable: false,
            writable: false,
            value: linkedBinding.value,
        });
    }
    const constantSource = requireHostRecord(dataField(fsSync, "fs", "constants"), "fs.constants");
    const calls = callableSlice(fs, "fs/promises", ["chmod", "link", "lstat", "open", "realpath", "unlink"]);
    return Object.freeze({
        fs: Object.freeze({
            chmod: calls.chmod,
            link: calls.link,
            lstat: calls.lstat,
            open: calls.open,
            realpath: calls.realpath,
            unlink: calls.unlink,
            constants: Object.freeze({
                O_RDONLY: constantSource.O_RDONLY,
                O_NONBLOCK: constantSource.O_NONBLOCK,
            }),
        }),
        path: callableSlice(path, "path", ["isAbsolute", "join", "resolve"]),
        process: Object.freeze(processSlice),
    });
}
export async function loadRegistryRuntimeHostFloor() {
    const [fs, crypto, url] = await Promise.all([
        importHostModule("node:fs"),
        importHostModule("node:crypto"),
        importHostModule("node:url"),
    ]);
    return Object.freeze({
        fs: callableSlice(fs, "fs", ["lstatSync", "readFileSync", "readdirSync"]),
        crypto: callableSlice(crypto, "crypto", ["createHash", "createPublicKey"]),
        url: callableSlice(url, "url", ["fileURLToPath"]),
    });
}
export function instantiateWasmHostFloor(bytes, imports) {
    return WebAssembly.instantiate(bytes, imports);
}
export function loadTrustedRevocationAuthorityHostFloor(repositoryRoot) {
    const moduleUrl = new URL("governance/revocation-registry.mjs", repositoryRoot);
    return importHostModule(moduleUrl.href);
}
