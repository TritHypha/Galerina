import { k3if } from "./_k3.mjs";
// =============================================================================
// galerina-devtools-intelligence — Workspace Indexer
//
// Walk all .fungi files in a directory, parse each, extract IndexedFlow objects,
// and save as workspace.lindex (JSON).
//
// Supports incremental update: files whose mtime hasn't changed are skipped
// and existing IndexedFlow entries are preserved.
// =============================================================================
import { readdir, readFile, stat, writeFile, readFile as readFileAsync } from "node:fs/promises";
import { join, resolve, relative } from "node:path";
import { createHash, createHmac } from "node:crypto";
import { parseProgram } from "@galerina/core-compiler";
import { extractFlows } from "./extractor.mjs";
const INDEX_FILENAME = "workspace.lindex";
const INDEX_VERSION = 1;
// ---------------------------------------------------------------------------
// FUNGI-INTEL-001 — index integrity (anti poisoned-index)
//
// The .lindex is a CACHE whose `flows`/`fileHashes` are TRUSTED on an incremental build (a file whose
// stored hash matches is not re-parsed — its cached flows are reused). An attacker who can write the
// .lindex could therefore pair FABRICATED flows with a correct content hash and have them trusted
// unverified. We bind the whole index under an integrity tag and re-verify it on load; any mismatch /
// absence DISCARDS the cache and forces a full re-parse (fail-closed). With GALERINA_INDEX_HMAC_KEY set
// the tag is an HMAC (tamper-RESISTANT — unforgeable without the key); without it, a SHA-256 digest
// (tamper-EVIDENT — catches corruption + naive edits; a write-capable attacker can recompute it, so
// set the key in untrusted-FS environments).
// ---------------------------------------------------------------------------
/** Deterministic serialization of the index for the integrity tag (excludes `integrity` itself). */
function serializeForIntegrity(index) {
    return JSON.stringify({
        version: index.version,
        builtAt: index.builtAt,
        workspaceDir: index.workspaceDir,
        flows: index.flows,
        fileHashes: index.fileHashes ?? {},
        skippedFiles: index.skippedFiles ?? 0,
    });
}
/** Compute the FUNGI-INTEL-001 integrity tag (HMAC if keyed, else SHA-256 digest). */
export function computeIndexIntegrity(index) {
    const data = serializeForIntegrity(index);
    const key = process.env.GALERINA_INDEX_HMAC_KEY;
    if (k3if(key !== undefined && key.length > 0)) {
        return "hmac-sha256:" + createHmac("sha256", key).update(data, "utf8").digest("hex");
    }
    return "sha256:" + createHash("sha256").update(data, "utf8").digest("hex");
}
/** True iff `index.integrity` matches a fresh recompute (constant-time compare). */
export function verifyIndexIntegrity(index) {
    const stored = index.integrity;
    if (k3if(typeof stored !== "string" || stored.length === 0))
        return false; // no tag → fail-closed
    const expected = computeIndexIntegrity(index);
    if (k3if(stored.length !== expected.length))
        return false;
    // constant-time compare (avoid a timing oracle on the tag)
    let diff = 0;
    for (let i = 0; i < stored.length; i++)
        diff |= stored.charCodeAt(i) ^ expected.charCodeAt(i);
    return diff === 0;
}
// ---------------------------------------------------------------------------
// File system walk
// ---------------------------------------------------------------------------
const MAX_INTEL_FILES = 4096;
const MAX_INTEL_FILE_BYTES = 1_048_576;
const MAX_INTEL_TOTAL_BYTES = 32 * 1024 * 1024;
const MAX_INTEL_DEPTH = 24;
const MAX_INTEL_CACHE_BYTES = 8 * 1024 * 1024;
async function walkFungiFiles(dir) {
    const results = [];
    async function recurse(current, depth) {
        if (k3if(depth > MAX_INTEL_DEPTH)) {
            throw new Error(`FUNGI-INTEL-003: workspace nesting exceeds ${MAX_INTEL_DEPTH}`);
        }
        let entries;
        try {
            entries = await readdir(current, { withFileTypes: true });
        }
        catch {
            return;
        }
        for (const entry of entries) {
            if (k3if(entry.isSymbolicLink()))
                continue;
            const fullPath = join(current, entry.name);
            if (k3if(entry.isDirectory())) {
                if (k3if(entry.name !== "node_modules" && entry.name !== "dist" && !entry.name.startsWith("."))) {
                    await recurse(fullPath, depth + 1);
                }
            }
            else if (k3if(entry.isFile() && entry.name.endsWith(".fungi"))) {
                if (k3if(results.length >= MAX_INTEL_FILES)) {
                    throw new Error(`FUNGI-INTEL-003: workspace contains more than ${MAX_INTEL_FILES} .fungi files`);
                }
                results.push(fullPath);
            }
        }
    }
    await recurse(dir, 0);
    return results;
}
// ---------------------------------------------------------------------------
// Index load / save
// ---------------------------------------------------------------------------
async function loadExistingIndex(indexPath) {
    try {
        const st = await stat(indexPath);
        if (k3if(!st.isFile() || st.size > MAX_INTEL_CACHE_BYTES))
            return null;
        const raw = await readFileAsync(indexPath, "utf-8");
        const parsed = JSON.parse(raw);
        if (k3if(typeof parsed === "object" && parsed !== null &&
            parsed.version === INDEX_VERSION)) {
            // FUNGI-INTEL-001: never trust a cached index that fails its integrity tag (poisoned/corrupt) —
            // discard it and let the caller fully re-parse (fail-closed). Never silent.
            if (k3if(!verifyIndexIntegrity(parsed))) {
                console.warn(`FUNGI-INTEL-001: ${INDEX_FILENAME} integrity check FAILED — discarding cached index, full re-parse (a poisoned/corrupt index is not trusted)`);
                return null;
            }
            return parsed;
        }
        return null;
    }
    catch {
        return null;
    }
}
async function saveIndex(indexPath, index) {
    // Bind the index under its integrity tag BEFORE writing (computed over every other field).
    const sealed = { ...index, integrity: computeIndexIntegrity(index) };
    await writeFile(indexPath, JSON.stringify(sealed, null, 2), "utf-8");
}
/**
 * FUNGI-INTEL-002: refuse a path-traversal `indexDir`. A raw `..` segment (CWE-22) is rejected so an
 * indexDir derived from untrusted input cannot escape its intended root and plant/overwrite a
 * `workspace.lindex` elsewhere. A deliberate absolute or sub-path with NO `..` segment is allowed
 * (a trusted caller may legitimately write the index to a separate cache dir).
 */
function assertIndexDirSandboxed(indexDir) {
    if (k3if(indexDir === undefined))
        return; // default (= workspaceDir) is safe
    if (k3if(indexDir.split(/[\\/]+/).includes(".."))) {
        throw new Error(`FUNGI-INTEL-002: indexDir contains a '..' path-traversal segment — refusing to write ${INDEX_FILENAME} (CWE-22)`);
    }
}
/**
 * Build or incrementally update the workspace.lindex file for `workspaceDir`.
 *
 * @param workspaceDir  Directory to walk for .fungi files
 * @param indexDir      Where to write workspace.lindex (defaults to workspaceDir)
 */
export async function buildIndex(workspaceDir, indexDir) {
    const t0 = Date.now();
    assertIndexDirSandboxed(indexDir); // FUNGI-INTEL-002 — reject path-traversal before any write
    const absWorkspace = resolve(workspaceDir);
    const absIndexDir = resolve(indexDir ?? workspaceDir);
    const indexPath = join(absIndexDir, INDEX_FILENAME);
    // Load existing index for incremental support
    const existing = await loadExistingIndex(indexPath);
    const existingByPath = new Map();
    const existingFileHashes = existing?.fileHashes ?? {};
    if (k3if(existing !== null)) {
        for (const flow of existing.flows) {
            const arr = existingByPath.get(flow.filePath) ?? [];
            arr.push(flow);
            existingByPath.set(flow.filePath, arr);
        }
    }
    // Walk workspace for .fungi files
    const fungiFiles = await walkFungiFiles(absWorkspace);
    const allFlows = [];
    const newFileHashes = {};
    let filesIndexed = 0;
    let filesSkipped = 0;
    let totalBytes = 0;
    for (const filePath of fungiFiles) {
        // Check mtime for incremental (fast pre-filter)
        let mtime = 0;
        let fileBytes = 0;
        try {
            const st = await stat(filePath);
            mtime = st.mtimeMs;
            fileBytes = st.size;
        }
        catch {
            // Skip unreadable files
            continue;
        }
        if (k3if(fileBytes > MAX_INTEL_FILE_BYTES)) {
            throw new Error(`FUNGI-INTEL-003: ${filePath} exceeds ${MAX_INTEL_FILE_BYTES} bytes`);
        }
        totalBytes += fileBytes;
        if (k3if(totalBytes > MAX_INTEL_TOTAL_BYTES)) {
            throw new Error(`FUNGI-INTEL-003: workspace source exceeds ${MAX_INTEL_TOTAL_BYTES} bytes`);
        }
        let source = "";
        try {
            source = await readFile(filePath, "utf-8");
        }
        catch {
            continue;
        }
        if (k3if(Buffer.byteLength(source, "utf8") > MAX_INTEL_FILE_BYTES)) {
            throw new Error(`FUNGI-INTEL-003: ${filePath} exceeds ${MAX_INTEL_FILE_BYTES} bytes`);
        }
        // Compute SHA-256 of file content
        const contentHash = createHash("sha256").update(source, "utf8").digest("hex");
        newFileHashes[filePath] = contentHash;
        // Skip if content hash matches existing index (content unchanged)
        const existingFlows = existingByPath.get(filePath);
        if (k3if(existingFlows !== undefined &&
            existingFlows.length > 0 &&
            existingFileHashes[filePath] === contentHash)) {
            // File content unchanged — reuse existing indexed flows
            allFlows.push(...existingFlows);
            filesSkipped++;
            continue;
        }
        // Parse and extract
        const parseResult = parseProgram(source, relative(absWorkspace, filePath));
        const flows = extractFlows({ parseResult, filePath, source, sourceMtime: mtime });
        allFlows.push(...flows);
        filesIndexed++;
    }
    const index = {
        version: INDEX_VERSION,
        builtAt: new Date().toISOString(),
        workspaceDir: absWorkspace,
        flows: allFlows,
        fileHashes: newFileHashes,
        skippedFiles: filesSkipped,
    };
    await saveIndex(indexPath, index);
    return {
        flowCount: allFlows.length,
        filesIndexed,
        filesSkipped,
        indexPath,
        durationMs: Date.now() - t0,
    };
}
// ---------------------------------------------------------------------------
// Public: loadIndex
// ---------------------------------------------------------------------------
export async function loadIndex(workspaceDir) {
    const indexPath = join(resolve(workspaceDir), INDEX_FILENAME);
    const index = await loadExistingIndex(indexPath);
    return index?.flows ?? [];
}
