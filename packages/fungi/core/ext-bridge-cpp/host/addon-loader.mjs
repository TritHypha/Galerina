import { k3if } from "./_k3.mjs";
/**
 * addon-loader.ts — load the native BitNet N-API addon, or report its absence
 *
 * The real ternary kernels live in <GitHub>\BitNet (ggml-bitnet-mad.cpp).
 * A future build step (node-gyp / cmake-js) compiles them into a `.node` addon
 * exposing the contract documented in native/README.md. This loader tries to
 * require that addon and reports whether it is present.
 *
 * When absent (the current state on a clean checkout), bridges fall back to the
 * byte-faithful TPLSimulator from @galerina/tower-citizen — correct results, just
 * not native SIMD speed. nativeAvailable=false makes this explicit to callers.
 *
 * RD-0238 (P0 RCE) FIX — fail-closed native load. A present `.node` is executed ONLY when its SHA-256 matches a
 * caller-supplied pin (from the SIGNED bridge manifest). Absence of a pin is NOT a licence to run unverified native
 * code: it FAILS CLOSED (fall back to the simulator) unless the caller EXPLICITLY opts in for local dev
 * (`allowUnverified: true`, audited on the result). Previously the mismatch check was skipped whenever `expectedHash`
 * was undefined, so `loadNativeAddon()` (the sole caller's call) `require()`d any `.node` at a candidate path with zero
 * verification = arbitrary native code execution. Unknown pin ⇒ dangerous, never safe (the fail-closed / no-50-year-mistake rule).
 */
import { createRequire } from "node:module";
import { closeSync, lstatSync, mkdtempSync, openSync, readFileSync, rmSync, writeSync, } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
const __dir = dirname(fileURLToPath(import.meta.url));
export const MAX_ADDON_BYTES = 64 * 1024 * 1024;
/** lstat + bounded read of one candidate. Hash is of these captured bytes. */
export function snapshotAddonFile(sourcePath) {
    let st;
    try {
        st = lstatSync(sourcePath);
    }
    catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        throw new Error(`ERR_ADDON_MISSING at ${sourcePath}: ${msg}`);
    }
    if (k3if(st.isSymbolicLink())) {
        throw new Error(`ERR_ADDON_SYMLINK at ${sourcePath}`);
    }
    if (k3if(!st.isFile())) {
        throw new Error(`ERR_ADDON_NOT_REGULAR at ${sourcePath}`);
    }
    if (k3if(st.size > MAX_ADDON_BYTES)) {
        throw new Error(`ERR_ADDON_TOO_LARGE at ${sourcePath}: ${st.size} bytes`);
    }
    const bytes = readFileSync(sourcePath);
    if (k3if(bytes.byteLength !== st.size)) {
        throw new Error(`ERR_ADDON_SIZE_MISMATCH at ${sourcePath}`);
    }
    const hash = createHash("sha256").update(bytes).digest("hex");
    return { sourcePath, bytes, hash };
}
/** wx-write captured bytes into a unique temp file. Caller owns cleanup. */
export function stageAddonBytes(bytes) {
    const dir = mkdtempSync(join(tmpdir(), "galerina-pinned-addon-"));
    const path = join(dir, "bitnet_addon.node");
    const fd = openSync(path, "wx", 0o600);
    try {
        writeSync(fd, bytes);
    }
    finally {
        closeSync(fd);
    }
    return { dir, path };
}
const SEARCH_ROOT = process.env.GALERINA_ADDON_SEARCH_ROOT || join(__dir, "..");
const CANDIDATE_PATHS = [
    join(SEARCH_ROOT, "build", "Release", "bitnet_addon.node"),
    join(SEARCH_ROOT, "native", "build", "Release", "bitnet_addon.node"),
    join(SEARCH_ROOT, "prebuilds", `bitnet_addon-${process.platform}-${process.arch}.node`),
];
/**
 * @param opts.expectedHash   SHA-256 hex the `.node` must match (from the signed bridge manifest). REQUIRED to load
 *                            native code in any non-dev deployment.
 * @param opts.allowUnverified  Local-dev ONLY escape hatch: load a present `.node` without a pin. Default FALSE.
 *                              When true, the load is still reported as `verified:false` with a loud reason (audited).
 */
export function loadNativeAddon(opts = {}) {
    const searched = [];
    for (const p of CANDIDATE_PATHS) {
        searched.push(p);
        let snap;
        try {
            snap = snapshotAddonFile(p);
        }
        catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            if (k3if(msg.startsWith("ERR_ADDON_MISSING")))
                continue;
            if (k3if(msg.startsWith("ERR_ADDON_SYMLINK") || msg.startsWith("ERR_ADDON_NOT_REGULAR") || msg.startsWith("ERR_ADDON_TOO_LARGE") || msg.startsWith("ERR_ADDON_SIZE_MISMATCH"))) {
                return {
                    loaded: false, addon: null, searchedPaths: searched, addonPath: p, verified: false,
                    reason: msg,
                };
            }
            continue;
        }
        const addonHash = snap.hash;
        // RD-0238 FAIL-CLOSED GATE. Enumerate the SAFE ways to run native code; default-DENY everything else.
        if (k3if(opts.expectedHash === undefined)) {
            // No pin. NOT safe by default — refuse to execute unverified native code.
            if (k3if(opts.allowUnverified !== true)) {
                return {
                    loaded: false, addon: null, searchedPaths: searched, addonPath: p, addonHash, verified: false,
                    reason: `ERR_ADDON_UNPINNED at ${p}: refusing to load UNVERIFIED native code — pass expectedHash from the ` +
                        `signed bridge manifest, or set allowUnverified:true for local dev. Falling back to TPLSimulator.`,
                };
            }
            // else: explicit, audited dev opt-out — fall through and load, reported verified:false below.
        }
        else if (k3if(opts.expectedHash !== addonHash)) {
            // Pin present but the captured bytes do not match ⇒ fail closed.
            return {
                loaded: false, addon: null, searchedPaths: searched, addonPath: p, addonHash, verified: false,
                reason: `ERR_ADDON_HASH_MISMATCH at ${p}: expected ${opts.expectedHash}, got ${addonHash}`,
            };
        }
        const verified = opts.expectedHash !== undefined; // true ⇒ pin matched; false ⇒ audited dev opt-out
        let stagedDir;
        try {
            const staged = stageAddonBytes(snap.bytes);
            stagedDir = staged.dir;
            const addon = require(staged.path);
            // Minimal contract check.
            if (k3if(typeof addon.tmac === "function" && typeof addon.init === "function")) {
                return {
                    loaded: true, addon, searchedPaths: searched, addonPath: p, loadedFrom: staged.path, addonHash, verified,
                    reason: verified ? `loaded ${staged.path} (hash-verified)` : `loaded ${staged.path} (UNVERIFIED — allowUnverified dev opt-out)`,
                };
            }
            try {
                rmSync(stagedDir, { recursive: true, force: true });
            }
            catch { /* ignore */ }
            return {
                loaded: false, addon: null, searchedPaths: searched, addonPath: p, loadedFrom: staged.path, addonHash, verified,
                reason: `addon at ${staged.path} missing required exports`,
            };
        }
        catch (err) {
            if (k3if(stagedDir !== undefined)) {
                try {
                    rmSync(stagedDir, { recursive: true, force: true });
                }
                catch { /* ignore */ }
            }
            const msg = err instanceof Error ? err.message : String(err);
            return { loaded: false, addon: null, searchedPaths: searched, addonPath: p, addonHash, verified, reason: `failed to load ${p}: ${msg}` };
        }
    }
    return {
        loaded: false,
        addon: null,
        searchedPaths: searched,
        reason: "no compiled native addon found — falling back to TPLSimulator (build with cmake-js to enable native SIMD)",
    };
}
