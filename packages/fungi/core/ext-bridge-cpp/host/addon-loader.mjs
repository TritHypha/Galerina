/**
 * addon-loader.mjs — zero-trust native BitNet N-API addon loader.
 *
 * All security decisions (MAX_ADDON_BYTES, lstat/TOCTOU size checks, error prefix
 * classification, RD-0238 fail-closed pin admission, N-API contract check, staged
 * directory cleanup) execute in zero-import .fungi WASM (ext_bridge_cpp_addon_policy)
 * backed by @galerina/core-helpers.
 */
import { createRequire } from "node:module";
import { closeSync, lstatSync, mkdtempSync, openSync, readFileSync, rmSync, writeSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  addonPolicy,
  b,
  isSafeI64,
  toI64,
  stringsEqualK3,
  classifySnapshotErrorPrefix,
} from "./_k3.mjs";

const require = createRequire(import.meta.url);
const __dir = dirname(fileURLToPath(import.meta.url));

export const MAX_ADDON_BYTES = addonPolicy.maxAddonBytes();

function statSizeToI64(size) {
  if (typeof size !== "number" || !Number.isFinite(size) || size < 0) return -1n;
  if (size > MAX_ADDON_BYTES) return BigInt(MAX_ADDON_BYTES) + 1n;
  if (isSafeI64(size)) return toI64(size);
  return BigInt(MAX_ADDON_BYTES) + 1n;
}

/** lstat + bounded read of one candidate. Hash is of these captured bytes. */
export function snapshotAddonFile(sourcePath) {
  let st;
  try {
    st = lstatSync(sourcePath);
  } catch (err) {
    addonPolicy.snapshotStatPolicyCode(0, 0, 0, 0n);
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(`ERR_ADDON_MISSING at ${sourcePath}: ${msg}`);
  }
  const statCode = addonPolicy.snapshotStatPolicyCode(
    1,
    b(st.isSymbolicLink()),
    b(st.isFile()),
    statSizeToI64(st.size),
  );
  if (statCode === -2) {
    throw new Error(`ERR_ADDON_SYMLINK at ${sourcePath}`);
  }
  if (statCode === -3) {
    throw new Error(`ERR_ADDON_NOT_REGULAR at ${sourcePath}`);
  }
  if (statCode === -4) {
    throw new Error(`ERR_ADDON_TOO_LARGE at ${sourcePath}: ${st.size} bytes`);
  }
  if (statCode !== 1) {
    throw new Error(`ERR_ADDON_NOT_REGULAR at ${sourcePath}`);
  }
  const bytes = readFileSync(sourcePath);
  const sizeVerdict = addonPolicy.snapshotReadSizeVerdictK3(
    statSizeToI64(st.size),
    isSafeI64(bytes.byteLength) ? toI64(bytes.byteLength) : -1n,
  );
  if (sizeVerdict !== 1) {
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
  } finally {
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

export function loadNativeAddon(opts = {}) {
  const searched = [];
  for (const p of CANDIDATE_PATHS) {
    searched.push(p);
    let snap;
    try {
      snap = snapshotAddonFile(p);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const errKind = classifySnapshotErrorPrefix(msg);
      const disp = addonPolicy.snapshotErrorDispositionCode(errKind);
      if (disp === 1) continue;
      return {
        loaded: false,
        addon: null,
        searchedPaths: searched,
        addonPath: p,
        verified: false,
        reason: msg,
      };
    }
    const addonHash = snap.hash;
    // RD-0238 fail-closed pin gate evaluated in zero-import WASM.
    const hasExpectedHash = b(opts.expectedHash !== undefined);
    const allowUnverified = b(opts.allowUnverified === true);
    const hashMatchesK3 = hasExpectedHash === 1
      ? stringsEqualK3(opts.expectedHash, addonHash)
      : 0;
    const pinCode = addonPolicy.pinAdmissionPolicyCode(
      hasExpectedHash,
      allowUnverified,
      hashMatchesK3,
    );
    if (pinCode === -1) {
      return {
        loaded: false,
        addon: null,
        searchedPaths: searched,
        addonPath: p,
        addonHash,
        verified: false,
        reason: `ERR_ADDON_UNPINNED at ${p}: refusing to load UNVERIFIED native code — pass expectedHash from the ` +
          `signed bridge manifest, or set allowUnverified:true for local dev. Falling back to TPLSimulator.`,
      };
    }
    if (pinCode === -2) {
      return {
        loaded: false,
        addon: null,
        searchedPaths: searched,
        addonPath: p,
        addonHash,
        verified: false,
        reason: `ERR_ADDON_HASH_MISMATCH at ${p}: expected ${opts.expectedHash}, got ${addonHash}`,
      };
    }
    if (pinCode !== 1 && pinCode !== 2) {
      return {
        loaded: false,
        addon: null,
        searchedPaths: searched,
        addonPath: p,
        addonHash,
        verified: false,
        reason: `ERR_ADDON_UNPINNED at ${p}: refusing to load UNVERIFIED native code — pass expectedHash from the ` +
          `signed bridge manifest, or set allowUnverified:true for local dev. Falling back to TPLSimulator.`,
      };
    }
    const verified = pinCode === 1;
    let stagedDir;
    try {
      const staged = stageAddonBytes(snap.bytes);
      stagedDir = staged.dir;
      const addon = require(staged.path);
      const contractOk = addonPolicy.addonContractVerdictK3(
        b(addon !== null && addon !== undefined && typeof addon.tmac === "function"),
        b(addon !== null && addon !== undefined && typeof addon.init === "function"),
      );
      if (contractOk === 1) {
        return {
          loaded: true,
          addon,
          searchedPaths: searched,
          addonPath: p,
          loadedFrom: staged.path,
          addonHash,
          verified,
          reason: verified
            ? `loaded ${staged.path} (hash-verified)`
            : `loaded ${staged.path} (UNVERIFIED — allowUnverified dev opt-out)`,
        };
      }
      try {
        rmSync(stagedDir, { recursive: true, force: true });
      } catch { /* ignore */ }
      return {
        loaded: false,
        addon: null,
        searchedPaths: searched,
        addonPath: p,
        loadedFrom: staged.path,
        addonHash,
        verified,
        reason: `addon at ${staged.path} missing required exports`,
      };
    } catch (err) {
      if (addonPolicy.shouldCleanupStagedDirK3(b(stagedDir !== undefined)) === 1) {
        try {
          rmSync(stagedDir, { recursive: true, force: true });
        } catch { /* ignore */ }
      }
      const msg = err instanceof Error ? err.message : String(err);
      return {
        loaded: false,
        addon: null,
        searchedPaths: searched,
        addonPath: p,
        addonHash,
        verified,
        reason: `failed to load ${p}: ${msg}`,
      };
    }
  }
  return {
    loaded: false,
    addon: null,
    searchedPaths: searched,
    reason: "no compiled native addon found — falling back to TPLSimulator (build with cmake-js to enable native SIMD)",
  };
}
