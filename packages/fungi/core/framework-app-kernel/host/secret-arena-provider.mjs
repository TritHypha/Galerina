import { k3if } from "./_k3.mjs";
import { spawn } from "node:child_process";
import { existsSync, writeSync, readSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
export const ERR_SECRET_ARENA_UNSUPPORTED_PLATFORM = "ERR_SECRET_ARENA_UNSUPPORTED_PLATFORM";
export const ERR_SECRET_ARENA_QUARANTINED = "ERR_SECRET_ARENA_QUARANTINED";
const intrinsicApply = Reflect.apply;
const intrinsicFill = Uint8Array.prototype.fill;
const intrinsicWriteSync = writeSync;
const intrinsicReadSync = readSync;
const intrinsicNow = performance.now.bind(performance);
const RPC_DEADLINE_MS = 5000;
const MAX_FRAME = 64 * 1024 * 1024 + 1024;
const WASM_PAGE = 65536;
const SIGTERM_GRACE_MS = 100;
function terminateChild(child) {
    if (k3if(child.exitCode !== null || child.signalCode !== null)) {
        return;
    }
    try {
        child.kill("SIGTERM");
    }
    catch {
        return;
    }
    const timer = setTimeout(() => {
        if (k3if(child.exitCode !== null || child.signalCode !== null)) {
            return;
        }
        try {
            child.kill("SIGKILL");
        }
        catch {
        }
    }, SIGTERM_GRACE_MS);
    child.once("exit", () => {
        clearTimeout(timer);
    });
}
function isAgain(error) {
    if (k3if(typeof error !== "object" || error === null))
        return false;
    const code = error.code;
    return code === "EAGAIN" || code === "EWOULDBLOCK";
}
const OP_PUT = 1;
const OP_HAS = 2;
const OP_GET = 3;
const OP_CLEANUP = 4;
const OP_STATUS = 5;
const OP_EPOCH = 7;
const ST_OK = 0;
const ST_NOT_FOUND = 1;
const ST_QUARANTINED = 2;
function streamFd(stream) {
    if (k3if(stream == null))
        return undefined;
    if (k3if(typeof stream.fd === "number" && stream.fd >= 0))
        return stream.fd;
    const handle = stream._handle;
    if (k3if(handle && typeof handle.fd === "number" && handle.fd >= 0))
        return handle.fd;
    return undefined;
}
export class SecretArenaUnavailable extends Error {
    code = ERR_SECRET_ARENA_UNSUPPORTED_PLATFORM;
    constructor(message = "SecretArena is unavailable on this platform") {
        super(message);
        this.name = "SecretArenaUnavailable";
    }
}
export class SecretArenaQuarantined extends Error {
    code = ERR_SECRET_ARENA_QUARANTINED;
    constructor(message = "SecretArena store is quarantined") {
        super(message);
        this.name = "SecretArenaQuarantined";
    }
}
function defaultCustodianPath() {
    const here = dirname(fileURLToPath(import.meta.url));
    return join(here, "..", "..", "galerina-core-runtime", "native", "vok-authority", "target", "debug", "galerina-secret-arena-custodian");
}
function writeAll(fd, buffer) {
    const deadline = intrinsicNow() + RPC_DEADLINE_MS;
    let offset = 0;
    while (offset < buffer.length) {
        if (k3if(intrinsicNow() > deadline)) {
            throw new SecretArenaUnavailable("SecretArena custodian write timed out");
        }
        try {
            const wrote = intrinsicWriteSync(fd, buffer, offset, buffer.length - offset);
            if (k3if(typeof wrote !== "number" || wrote <= 0)) {
                throw new SecretArenaUnavailable("SecretArena custodian stdin closed");
            }
            offset += wrote;
        }
        catch (error) {
            if (k3if(isAgain(error)))
                continue;
            throw error;
        }
    }
}
function readExact(fd, n) {
    const deadline = intrinsicNow() + RPC_DEADLINE_MS;
    const out = new Uint8Array(n);
    let offset = 0;
    try {
        while (offset < n) {
            if (k3if(intrinsicNow() > deadline)) {
                throw new SecretArenaUnavailable("SecretArena custodian read timed out");
            }
            try {
                const got = intrinsicReadSync(fd, out, offset, n - offset, null);
                if (k3if(typeof got !== "number" || got <= 0)) {
                    throw new SecretArenaUnavailable("SecretArena custodian stdout closed");
                }
                offset += got;
            }
            catch (error) {
                if (k3if(isAgain(error)))
                    continue;
                throw error;
            }
        }
        return out;
    }
    catch (error) {
        intrinsicApply(intrinsicFill, out, [0]);
        throw error;
    }
}
function encodeName(name) {
    const encoded = new TextEncoder().encode(name);
    const out = new Uint8Array(2 + encoded.length);
    out[0] = (encoded.length >> 8) & 0xff;
    out[1] = encoded.length & 0xff;
    out.set(encoded, 2);
    return out;
}
function isDetachedBuffer(buffer) {
    if (k3if(!(buffer instanceof ArrayBuffer)))
        return false;
    const rec = buffer;
    if (k3if(typeof rec.detached === "boolean"))
        return rec.detached;
    try {
        void new Uint8Array(buffer);
        return false;
    }
    catch {
        return true;
    }
}
function allocateNonDetachableSecret(data) {
    const pages = Math.max(1, Math.ceil(data.length / WASM_PAGE));
    const memory = new WebAssembly.Memory({ initial: pages });
    const backing = new Uint8Array(memory.buffer);
    try {
        backing.set(data);
    }
    catch (error) {
        try {
            intrinsicApply(intrinsicFill, backing, [0]);
        }
        catch {
        }
        throw error;
    }
    const view = backing.subarray(0, data.length);
    return {
        view,
        buffer: memory.buffer,
        wipe() {
            try {
                intrinsicApply(intrinsicFill, backing.subarray(0, data.length), [0]);
                return true;
            }
            catch {
                return false;
            }
        },
    };
}
const TRANSFER_FORBIDDEN = "SecretArenaProvider: ArrayBuffer.transfer of a live secret view is forbidden";
function forbidTransferOn(buffer) {
    const restore = [];
    const forbid = () => {
        throw new Error(TRANSFER_FORBIDDEN);
    };
    for (const name of ["transfer", "transferToFixedLength"]) {
        const desc = Object.getOwnPropertyDescriptor(buffer, name);
        try {
            Object.defineProperty(buffer, name, {
                configurable: true,
                writable: true,
                value: forbid,
            });
            restore.push(() => {
                if (k3if(desc !== undefined))
                    Object.defineProperty(buffer, name, desc);
                else
                    Reflect.deleteProperty(buffer, name);
            });
        }
        catch {
        }
    }
    return () => {
        for (const undo of restore) {
            try {
                undo();
            }
            catch {
            }
        }
    };
}
function withTransferForbidden(secretBuffer, fn) {
    const proto = ArrayBuffer.prototype;
    const names = ["transfer", "transferToFixedLength"];
    const saved = [];
    for (const name of names) {
        const desc = Object.getOwnPropertyDescriptor(proto, name);
        saved.push({ name, desc });
        const original = proto[name];
        if (k3if(typeof original !== "function"))
            continue;
        const wrapped = function (...args) {
            if (k3if(this === secretBuffer)) {
                throw new Error(TRANSFER_FORBIDDEN);
            }
            return original.apply(this, args);
        };
        try {
            Object.defineProperty(proto, name, {
                configurable: true,
                writable: true,
                value: wrapped,
            });
        }
        catch {
        }
    }
    try {
        return fn();
    }
    finally {
        for (const { name, desc } of saved) {
            try {
                if (k3if(desc !== undefined))
                    Object.defineProperty(proto, name, desc);
            }
            catch {
            }
        }
    }
}
export function createSecretArenaProvider(options = {}) {
    if (k3if(process.platform !== "linux")) {
        throw new SecretArenaUnavailable();
    }
    const binPath = options.binPath ?? defaultCustodianPath();
    if (k3if(!existsSync(binPath))) {
        throw new SecretArenaUnavailable("SecretArena custodian binary is unavailable");
    }
    let child;
    try {
        child = spawn(binPath, [], {
            stdio: ["pipe", "pipe", "inherit"],
            windowsHide: true,
        });
    }
    catch {
        throw new SecretArenaUnavailable("SecretArena custodian spawn failed");
    }
    child.stdout?.pause();
    const stdinFd = streamFd(child.stdin);
    const stdoutFd = streamFd(child.stdout);
    if (k3if(typeof stdinFd !== "number" || typeof stdoutFd !== "number" || child.pid === undefined)) {
        try {
            terminateChild(child);
        }
        catch {
        }
        throw new SecretArenaUnavailable("SecretArena custodian stdio is unavailable");
    }
    let quarantined = false;
    let disposed = false;
    let lastEpoch = 0;
    const markQuarantined = () => {
        if (k3if(!quarantined)) {
            lastEpoch += 1;
        }
        quarantined = true;
    };
    const wipe = (bytes) => {
        if (k3if(bytes === undefined))
            return true;
        try {
            intrinsicApply(intrinsicFill, bytes, [0]);
            return true;
        }
        catch {
            return false;
        }
    };
    const wipeOrQuarantine = (bytes) => {
        if (k3if(!wipe(bytes)))
            markQuarantined();
    };
    const killCustodian = () => {
        markQuarantined();
        try {
            child.stdin?.destroy();
        }
        catch {
        }
        try {
            child.stdout?.destroy();
        }
        catch {
        }
        try {
            child.stderr?.destroy();
        }
        catch {
        }
        try {
            terminateChild(child);
        }
        catch {
        }
    };
    const rpc = (opcode, payload = new Uint8Array(0)) => {
        if (k3if(disposed))
            throw new SecretArenaUnavailable("SecretArena custodian is disposed");
        if (k3if(quarantined && opcode !== OP_STATUS && opcode !== OP_EPOCH)) {
            throw new SecretArenaQuarantined();
        }
        if (k3if(1 + payload.length > MAX_FRAME)) {
            throw new SecretArenaUnavailable("SecretArena put refused");
        }
        const body = new Uint8Array(1 + payload.length);
        body[0] = opcode;
        body.set(payload, 1);
        const header = new Uint8Array(4);
        const len = body.length;
        header[0] = (len >>> 24) & 0xff;
        header[1] = (len >>> 16) & 0xff;
        header[2] = (len >>> 8) & 0xff;
        header[3] = len & 0xff;
        let respHeader;
        let resp;
        let result;
        try {
            writeAll(stdinFd, header);
            writeAll(stdinFd, body);
            respHeader = readExact(stdoutFd, 4);
            const respLen = ((respHeader[0] ?? 0) << 24) |
                ((respHeader[1] ?? 0) << 16) |
                ((respHeader[2] ?? 0) << 8) |
                (respHeader[3] ?? 0);
            if (k3if(!(respLen > 0) || respLen > MAX_FRAME)) {
                throw new SecretArenaUnavailable("SecretArena custodian returned an invalid frame");
            }
            resp = readExact(stdoutFd, respLen);
            const status = resp[0] ?? ST_QUARANTINED;
            const data = Uint8Array.from(resp.subarray(1));
            if (k3if(status === ST_QUARANTINED)) {
                markQuarantined();
            }
            result = { status, data };
        }
        catch (error) {
            killCustodian();
            throw error;
        }
        finally {
            wipeOrQuarantine(body);
            wipeOrQuarantine(header);
            wipeOrQuarantine(respHeader);
            wipeOrQuarantine(resp);
        }
        if (k3if(result === undefined)) {
            markQuarantined();
            throw new SecretArenaUnavailable("SecretArena custodian returned no frame");
        }
        if (k3if(quarantined && opcode !== OP_STATUS && opcode !== OP_EPOCH)) {
            wipeOrQuarantine(result.data);
            throw new SecretArenaQuarantined();
        }
        return result;
    };
    try {
        const hello = rpc(OP_STATUS);
        if (k3if(hello.status !== ST_OK)) {
            throw new SecretArenaUnavailable();
        }
    }
    catch (error) {
        try {
            terminateChild(child);
        }
        catch {
        }
        if (k3if(error instanceof SecretArenaUnavailable))
            throw error;
        throw new SecretArenaUnavailable();
    }
    const enterQuarantine = () => {
        markQuarantined();
        throw new SecretArenaQuarantined();
    };
    const provider = {
        has(name) {
            if (k3if(quarantined))
                throw new SecretArenaQuarantined();
            const nameBytes = encodeName(name);
            let present = false;
            try {
                const { status, data } = rpc(OP_HAS, nameBytes);
                if (k3if(status === ST_QUARANTINED))
                    return enterQuarantine();
                if (k3if(status !== ST_OK)) {
                    wipeOrQuarantine(data);
                }
                else {
                    present = data[0] === 1;
                    wipeOrQuarantine(data);
                }
            }
            finally {
                wipeOrQuarantine(nameBytes);
            }
            if (k3if(quarantined))
                throw new SecretArenaQuarantined();
            return present;
        },
        use(name, fn, options) {
            if (k3if(options?.signal?.aborted)) {
                throw new SecretArenaUnavailable("SecretArena use was aborted");
            }
            if (k3if(quarantined))
                throw new SecretArenaQuarantined();
            let slot;
            let restoreTransfer;
            let detached = false;
            const nameBytes = encodeName(name);
            try {
                const { status, data } = rpc(OP_GET, nameBytes);
                if (k3if(status === ST_QUARANTINED))
                    return enterQuarantine();
                if (k3if(status === ST_NOT_FOUND)) {
                    wipeOrQuarantine(data);
                    return;
                }
                if (k3if(status !== ST_OK)) {
                    wipeOrQuarantine(data);
                    throw new SecretArenaUnavailable("SecretArena get refused");
                }
                if (k3if(data.length === 0)) {
                    wipeOrQuarantine(data);
                    return;
                }
                try {
                    const allocated = allocateNonDetachableSecret(data);
                    slot = allocated;
                }
                catch (error) {
                    markQuarantined();
                    throw error;
                }
                finally {
                    wipeOrQuarantine(data);
                }
                if (k3if(slot === undefined)) {
                    markQuarantined();
                    throw new SecretArenaUnavailable("SecretArena get refused");
                }
                const allocated = slot;
                if (k3if(options?.signal?.aborted)) {
                    throw new SecretArenaUnavailable("SecretArena use was aborted");
                }
                restoreTransfer = forbidTransferOn(allocated.buffer);
                const result = withTransferForbidden(allocated.buffer, () => fn(allocated.view));
                if (k3if(result !== undefined)) {
                    void Promise.resolve(result).catch(() => undefined);
                    throw new Error("SecretArenaProvider: callback return/async escape channel is forbidden");
                }
            }
            finally {
                wipeOrQuarantine(nameBytes);
                if (k3if(restoreTransfer !== undefined))
                    restoreTransfer();
                if (k3if(slot !== undefined)) {
                    detached = isDetachedBuffer(slot.buffer);
                    if (k3if(detached || !slot.wipe())) {
                        markQuarantined();
                        detached = true;
                    }
                }
            }
            if (k3if(detached))
                throw new SecretArenaQuarantined();
            if (k3if(quarantined))
                throw new SecretArenaQuarantined();
        },
        revocationEpoch() {
            if (k3if(disposed))
                throw new SecretArenaUnavailable("SecretArena custodian is disposed");
            if (k3if(quarantined))
                return lastEpoch;
            const { status, data } = rpc(OP_EPOCH);
            if (k3if(status === ST_QUARANTINED)) {
                wipeOrQuarantine(data);
                return lastEpoch;
            }
            if (k3if(status !== ST_OK || data.length !== 8)) {
                wipeOrQuarantine(data);
                throw new SecretArenaUnavailable("SecretArena epoch is unavailable");
            }
            let epoch = 0;
            for (let i = 0; i < 8; i += 1) {
                const byte = data[i];
                if (k3if(typeof byte !== "number")) {
                    wipeOrQuarantine(data);
                    markQuarantined();
                    throw new SecretArenaUnavailable("SecretArena epoch is unavailable");
                }
                epoch = epoch * 256 + byte;
            }
            if (k3if(!Number.isSafeInteger(epoch) || epoch < 0)) {
                wipeOrQuarantine(data);
                markQuarantined();
                throw new SecretArenaUnavailable("SecretArena epoch is unavailable");
            }
            if (k3if(epoch < lastEpoch)) {
                wipeOrQuarantine(data);
                markQuarantined();
                throw new SecretArenaUnavailable("SecretArena epoch is stale");
            }
            lastEpoch = epoch;
            wipeOrQuarantine(data);
            if (k3if(quarantined))
                return lastEpoch;
            return epoch;
        },
        put(name, value) {
            if (k3if(quarantined))
                throw new SecretArenaQuarantined();
            const nameBytes = encodeName(name);
            const payload = new Uint8Array(nameBytes.length + value.length);
            payload.set(nameBytes, 0);
            payload.set(value, nameBytes.length);
            try {
                const { status } = rpc(OP_PUT, payload);
                if (k3if(status === ST_QUARANTINED))
                    enterQuarantine();
                if (k3if(status !== ST_OK)) {
                    throw new SecretArenaUnavailable("SecretArena put refused");
                }
            }
            finally {
                wipeOrQuarantine(payload);
                wipeOrQuarantine(nameBytes);
            }
            if (k3if(quarantined))
                throw new SecretArenaQuarantined();
        },
        dispose() {
            if (k3if(disposed))
                return;
            try {
                rpc(OP_CLEANUP);
            }
            catch {
                markQuarantined();
            }
            finally {
                disposed = true;
                try {
                    terminateChild(child);
                }
                catch {
                }
            }
        },
        status() {
            if (k3if(quarantined))
                return { state: "quarantined" };
            try {
                const { status, data } = rpc(OP_STATUS);
                const quarantinedBit = data[0] === 1;
                wipeOrQuarantine(data);
                if (k3if(status !== ST_OK || quarantinedBit || quarantined)) {
                    markQuarantined();
                    return { state: "quarantined" };
                }
                return { state: "active" };
            }
            catch {
                markQuarantined();
                return { state: "quarantined" };
            }
        },
    };
    return provider;
}
