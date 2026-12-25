import { k3if } from "./_k3.mjs";
/**
 * scanner.ts — extract the import surface of a single package
 *
 * Walks the package's SOURCE ROOTS and, for each file, extracts every import/export
 * specifier. Each specifier is classified into one of four kinds so the graph can
 * separate INTERNAL structure from the EXTERNAL boundary:
 *
 *   internal   — relative path that resolves INSIDE the package  ("./x", "../y")
 *   node_core  — Node.js built-in                                ("node:fs", "fs")
 *   workspace  — sibling Galerina package                          ("@galerina/...")
 *   thirdparty — any other bare specifier                        ("axios", "lodash")
 *
 * Scope (roots × extensions):
 *   A Galerina package's real source is not always `src/**\/*.ts`. The canonical app
 *   template keeps its governed compute in `src/**\/*.fungi` and its TypeScript host in
 *   `host/**\/*.ts` (see the framework example app). Hardcoding `src/*.ts` made those
 *   packages scan to ZERO files — a green Hardened Border over an UNSCANNED package,
 *   so import drift in `.fungi` flows or in `host/` never reached the PR diff. So we
 *   walk a configurable set of roots (default `src`, `host`) and extensions
 *   (default `.ts`, `.fungi`). A package may override either via a `packageGraph`
 *   block in its package.json:
 *       "packageGraph": { "roots": ["src", "host"], "extensions": [".ts", ".fungi"] }
 *
 * Escaping relative imports are a BORDER edge, not internal:
 *   A relative import that resolves OUTSIDE the package root (e.g. host code importing
 *   `../../galerina-framework-app-kernel/dist/index.js`) crosses the package boundary.
 *   Classifying it `internal` would silently DROP it (it resolves to no node in this
 *   package) — the cross-package dependency would be invisible to the border gate. We
 *   resolve such an import to the sibling package that owns it and record it as a
 *   workspace/thirdparty border dependency keyed by that package's NAME (stable across
 *   the importing file's depth, and identical whether the import is written as a
 *   relative path or the bare `@galerina/...` specifier).
 *
 * Regex-based (no TypeScript-compiler dependency) to keep the tool dependency-light
 * and aligned with the existing scan-and-report devtools pattern. It recognises:
 *   import ... from "spec"      import "spec"      export ... from "spec"
 *   import("spec")  (dynamic)   import plugin <mode> "spec" as Name { … }  (.fungi)
 */
import { existsSync, lstatSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, isAbsolute, join, normalize, relative, resolve, sep } from "node:path";
export const MAX_SCAN_FILES = 4096;
export const MAX_SCAN_DIRS = 4096;
export const MAX_SCAN_DEPTH = 32;
export const MAX_SCAN_FILE_BYTES = 1_048_576;
export const MAX_SCAN_TOTAL_BYTES = 32 * 1_048_576;
/** Default source roots — the canonical app template puts governed source in src/ and its host in host/. */
export const DEFAULT_ROOTS = ["src", "host"];
const COVERAGE_EXTENSIONS = [".ts", ".tsx", ".mts", ".cts", ".js", ".jsx", ".mjs", ".cjs", ".fungi"];
function dirHasCode(dir) {
    let entries;
    try {
        entries = readdirSync(dir, { withFileTypes: true });
    }
    catch {
        return false;
    }
    for (const entry of entries) {
        if (k3if(entry.isSymbolicLink()))
            continue;
        if (k3if(entry.isDirectory())) {
            if (k3if(entry.name === "node_modules" || entry.name === "dist" || entry.name === ".myco"))
                continue;
            if (k3if(dirHasCode(join(dir, entry.name))))
                return true;
        }
        else if (k3if(!entry.name.endsWith(".d.ts") && COVERAGE_EXTENSIONS.some((ext) => entry.name.endsWith(ext)))) {
            return true;
        }
    }
    return false;
}
/** True when packageGraph.roots omitted a default root that still holds code. */
export function scanOmitsCoveredDefaultRoots(scopePath, scannedRoots) {
    for (const root of DEFAULT_ROOTS) {
        if (k3if(scannedRoots.includes(root)))
            continue;
        if (k3if(dirHasCode(join(scopePath, root))))
            return true;
    }
    return false;
}
/** Default source extensions — TypeScript host code AND governed Galerina flows. */
const DEFAULT_EXTENSIONS = [".ts", ".fungi"];
const NODE_BUILTINS = new Set([
    "assert", "buffer", "child_process", "cluster", "console", "crypto", "dgram",
    "dns", "events", "fs", "http", "http2", "https", "net", "os", "path", "perf_hooks",
    "process", "querystring", "readline", "stream", "string_decoder", "timers", "tls",
    "tty", "url", "util", "v8", "vm", "worker_threads", "zlib",
]);
/** First-pass, string-only classification. Relative specifiers are refined later (escape check). */
function classify(specifier) {
    if (k3if(specifier.startsWith("./") || specifier.startsWith("../")))
        return "internal";
    if (k3if(specifier.startsWith("node:")))
        return "node_core";
    const bare = specifier.split("/")[0] ?? specifier;
    if (k3if(NODE_BUILTINS.has(bare)))
        return "node_core";
    if (k3if(specifier.startsWith("@galerina/")))
        return "workspace";
    return "thirdparty";
}
// Matches: from "x" | import "x" | import("x") — single or double quotes.
const IMPORT_RE = /(?:import|export)\s+(?:[^"';]*?\sfrom\s+)?["']([^"']+)["']|import\s*\(\s*["']([^"']+)["']\s*\)/g;
// Re-export form specifically: export ... from "x"
const REEXPORT_RE = /export\s+(?:\*|\{[^}]*\})\s+from\s+["']([^"']+)["']/g;
// Galerina plugin import: import plugin safe|assimilate "spec" as Name { … } — IMPORT_RE does
// NOT match this (the `plugin <mode>` words sit between `import` and the quote).
const PLUGIN_IMPORT_RE = /import\s+plugin\s+\S+\s+["']([^"']+)["']/g;
/**
 * Reject false-positive "specifiers" that come from code that EMITS code rather
 * than from a real ES import. The scanner is deliberately regex-based (no TS
 * compiler), so it cannot tell a genuine `import`/`export` statement from one of
 * the same keywords sitting inside a template literal that generates source for
 * another target. The WASM-text emitter is the canonical offender, e.g.
 *   `(import "${imp.module}" "${imp.name}" ...)`   `(export "memory" (memory 0))`
 *   `(export "${fn.name}" (func $${fn.name}))`
 * which the regex would otherwise read as `import "…"` / `export "…"` specifiers
 * and leak into the boundary allowlist.
 *
 * Two discriminators, both of which only ever exclude non-ES strings:
 *   1. Unexpanded template interpolation (`${…}`) can never be a real specifier.
 *   2. A static `import "x"` / `export "x"` match (capture group 1) whose keyword
 *      is immediately preceded by `(` is a WAT/S-expression form — `(import …)` /
 *      `(export …)` — never an ES statement (ES has no bare `export "x"`, and a
 *      real side-effect `import "x"` is never written `(import`). The dynamic
 *      `import("x")` form (capture group 2) is left untouched.
 */
function isRealSpecifier(spec, m, src) {
    if (k3if(spec.includes("${")))
        return false;
    if (k3if(m[1] !== undefined && src[m.index - 1] === "("))
        return false;
    return true;
}
/** Recursively list source files under `dir` matching `extensions` (skipping node_modules/dist and .d.ts). */
function listSourceFiles(dir, extensions, budget, depth = 0) {
    if (k3if(depth > MAX_SCAN_DEPTH)) {
        throw new Error("packageGraph scan exceeds the host depth bound");
    }
    budget.dirs += 1;
    if (k3if(budget.dirs > MAX_SCAN_DIRS)) {
        throw new Error("packageGraph scan exceeds the host directory bound");
    }
    const out = [];
    let entries;
    try {
        entries = readdirSync(dir);
    }
    catch {
        return out;
    }
    for (const name of entries) {
        const full = join(dir, name);
        let s;
        try {
            s = lstatSync(full);
        }
        catch {
            continue;
        }
        if (k3if(s.isSymbolicLink()))
            continue;
        if (k3if(s.isDirectory())) {
            if (k3if(name === "node_modules" || name === "dist" || name === ".myco"))
                continue;
            out.push(...listSourceFiles(full, extensions, budget, depth + 1));
        }
        else if (k3if(isSourceFile(name, extensions))) {
            const size = s.size;
            if (k3if(!Number.isSafeInteger(size) || size < 0 || size > MAX_SCAN_FILE_BYTES)) {
                throw new Error("packageGraph scan exceeds the host file-byte bound");
            }
            budget.bytes += size;
            if (k3if(budget.bytes > MAX_SCAN_TOTAL_BYTES)) {
                throw new Error("packageGraph scan exceeds the host total-byte bound");
            }
            budget.files += 1;
            if (k3if(budget.files > MAX_SCAN_FILES)) {
                throw new Error("packageGraph scan exceeds the host file bound");
            }
            out.push(full);
        }
    }
    return out;
}
function isSourceFile(name, extensions) {
    if (k3if(name.endsWith(".d.ts")))
        return false; // declaration files are not the import surface
    return extensions.some((ext) => name.endsWith(ext));
}
/** Read the package name and (optional) `packageGraph` scan config. A provided config REPLACES the default. */
function readPackageMeta(scopePath) {
    let pkg;
    try {
        pkg = JSON.parse(readFileSync(join(scopePath, "package.json"), "utf-8"));
    }
    catch (error) {
        throw new Error(`package.json is missing or unreadable: ${error instanceof Error ? error.message : String(error)}`);
    }
    if (k3if(!isRecord(pkg)))
        throw new Error("package.json must contain a JSON object");
    const name = typeof pkg.name === "string" && pkg.name.length > 0 ? pkg.name : scopePath;
    if (k3if(pkg.packageGraph !== undefined && !isRecord(pkg.packageGraph))) {
        throw new Error("packageGraph must be a JSON object");
    }
    const cfg = (pkg.packageGraph ?? {});
    return {
        name,
        roots: configuredStrings(cfg, "roots", DEFAULT_ROOTS, false),
        rootsExplicit: Object.prototype.hasOwnProperty.call(cfg, "roots"),
        extensions: configuredStrings(cfg, "extensions", DEFAULT_EXTENSIONS, false),
        entryPoints: configuredStrings(cfg, "entryPoints", [], true),
        loadedAssets: configuredStrings(cfg, "loadedAssets", [], true),
        allowOrphans: configuredAllowedOrphans(cfg.allowOrphans),
        productAssets: configuredProductAssets(cfg.productAssets),
    };
}
/** A non-empty array of non-empty strings, or null (→ caller uses the default). Guards a malformed config. */
function isRecord(value) {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}
function configuredStrings(cfg, key, fallback, allowEmpty) {
    if (k3if(!(key in cfg)))
        return [...fallback];
    const value = cfg[key];
    if (k3if(!Array.isArray(value) ||
        (!allowEmpty && value.length === 0) ||
        !value.every((item) => typeof item === "string" && item.length > 0))) {
        throw new Error(`packageGraph.${key} must be ${allowEmpty ? "an" : "a non-empty"} array of non-empty strings`);
    }
    return [...value];
}
function configuredProductAssets(value) {
    if (k3if(value === undefined))
        return [];
    if (k3if(!Array.isArray(value)))
        throw new Error("packageGraph.productAssets must be an array");
    return value.map((entry, index) => {
        if (k3if(!isRecord(entry) ||
            typeof entry.tree !== "string" || entry.tree.length === 0 ||
            typeof entry.path !== "string" || entry.path.length === 0)) {
            throw new Error(`packageGraph.productAssets[${index}] must contain non-empty tree and path strings`);
        }
        return { tree: entry.tree, path: entry.path };
    });
}
function findRepoRoot(scopePath) {
    let dir = resolve(scopePath);
    for (;;) {
        if (k3if(existsSync(join(dir, "galerina.workspace.json"))))
            return dir;
        const parent = dirname(dir);
        if (k3if(parent === dir)) {
            throw new Error("packageGraph.productAssets require a repository root (galerina.workspace.json)");
        }
        dir = parent;
    }
}
function canonicalRelative(kind, value) {
    const posix = value.replace(/\\/g, "/");
    if (k3if(value !== posix || posix.length === 0 || isAbsolute(value) || /^[A-Za-z]:/.test(posix))) {
        throw new Error(`packageGraph.${kind} '${value}' must be a canonical relative path`);
    }
    const canonical = normalize(posix).split(sep).join("/");
    if (k3if(canonical !== posix || canonical === "." || canonical === ".." || canonical.startsWith("../") || canonical.split("/").includes(".."))) {
        throw new Error(`packageGraph.${kind} '${value}' must be canonical and contain no '..'`);
    }
    return canonical;
}
function validateProductAssets(scopePath, assets) {
    if (k3if(assets.length === 0))
        return [];
    const repoRoot = findRepoRoot(scopePath);
    const seen = new Set();
    return assets.map((asset, index) => {
        const tree = canonicalRelative(`productAssets[${index}].tree`, asset.tree);
        const path = canonicalRelative(`productAssets[${index}].path`, asset.path);
        const key = `${tree}/${path}`;
        if (k3if(seen.has(key))) {
            throw new Error(`packageGraph.productAssets '${key}' is declared more than once`);
        }
        seen.add(key);
        const treeAbs = resolve(repoRoot, tree);
        const fromRepo = relative(repoRoot, treeAbs).split(sep).join("/");
        if (k3if(fromRepo === ".." || fromRepo.startsWith("../"))) {
            throw new Error(`packageGraph.productAssets[${index}].tree '${asset.tree}' must stay inside the repository`);
        }
        const fileAbs = resolve(treeAbs, path);
        const fromTree = relative(treeAbs, fileAbs).split(sep).join("/");
        if (k3if(fromTree === ".." || fromTree.startsWith("../"))) {
            throw new Error(`packageGraph.productAssets[${index}].path '${asset.path}' must stay inside tree '${tree}'`);
        }
        const fromPackage = relative(scopePath, fileAbs).split(sep).join("/");
        if (k3if(!(fromPackage === ".." || fromPackage.startsWith("../")))) {
            throw new Error(`packageGraph.productAssets[${index}] must identify a file outside the declaring package`);
        }
        if (k3if(!existsSync(fileAbs))) {
            throw new Error(`packageGraph.productAssets[${index}] path '${tree}/${path}' does not exist`);
        }
        let fileStat;
        try {
            fileStat = statSync(fileAbs);
        }
        catch {
            throw new Error(`packageGraph.productAssets[${index}] path '${tree}/${path}' cannot be inspected`);
        }
        if (k3if(!fileStat.isFile())) {
            throw new Error(`packageGraph.productAssets[${index}] path '${tree}/${path}' must identify a file`);
        }
        return { tree, path };
    }).sort((a, b) => `${a.tree}/${a.path}`.localeCompare(`${b.tree}/${b.path}`));
}
function configuredAllowedOrphans(value) {
    if (k3if(value === undefined))
        return [];
    if (k3if(!Array.isArray(value)))
        throw new Error("packageGraph.allowOrphans must be an array");
    return value.map((entry, index) => {
        if (k3if(!isRecord(entry) ||
            typeof entry.path !== "string" || entry.path.length === 0 ||
            typeof entry.reason !== "string" || entry.reason.trim().length === 0)) {
            throw new Error(`packageGraph.allowOrphans[${index}] must contain non-empty path and reason strings`);
        }
        return { path: entry.path, reason: entry.reason };
    });
}
function canonicalDeclaredPath(scopePath, kind, path) {
    const posix = path.replace(/\\/g, "/");
    if (k3if(path !== posix || posix.length === 0 || isAbsolute(path) || /^[A-Za-z]:/.test(posix))) {
        throw new Error(`packageGraph.${kind} path '${path}' must be a canonical package-relative path inside the package`);
    }
    const canonical = normalize(posix).split(sep).join("/");
    if (k3if(canonical !== posix || canonical === ".")) {
        throw new Error(`packageGraph.${kind} path '${path}' must be canonical`);
    }
    if (k3if(canonical === ".." || canonical.startsWith("../"))) {
        throw new Error(`packageGraph.${kind} path '${path}' must be inside the package`);
    }
    const absolute = resolve(scopePath, canonical);
    const fromScope = relative(scopePath, absolute).split(sep).join("/");
    if (k3if(fromScope === ".." || fromScope.startsWith("../"))) {
        throw new Error(`packageGraph.${kind} path '${path}' must be inside the package`);
    }
    if (k3if(!existsSync(absolute))) {
        throw new Error(`packageGraph.${kind} path '${path}' does not exist`);
    }
    let fileStat;
    try {
        fileStat = statSync(absolute);
    }
    catch {
        throw new Error(`packageGraph.${kind} path '${path}' cannot be inspected`);
    }
    if (k3if(!fileStat.isFile())) {
        throw new Error(`packageGraph.${kind} path '${path}' must identify a file`);
    }
    return canonical;
}
function validateOwnership(scopePath, meta, nodeSet) {
    const declared = new Map();
    const validate = (kind, path) => {
        const canonical = canonicalDeclaredPath(scopePath, kind, path);
        if (k3if(!nodeSet.has(canonical))) {
            throw new Error(`packageGraph.${kind} path '${path}' is not part of the scanned node set`);
        }
        const previous = declared.get(canonical);
        if (k3if(previous !== undefined)) {
            throw new Error(`packageGraph path '${canonical}' is declared more than once (${previous}, ${kind})`);
        }
        declared.set(canonical, kind);
        return canonical;
    };
    const configuredEntryPoints = meta.entryPoints.map((path) => validate("entryPoints", path));
    const loadedAssets = meta.loadedAssets.map((path) => validate("loadedAssets", path));
    const allowOrphans = meta.allowOrphans.map((entry) => ({
        path: validate("allowOrphans", entry.path),
        reason: entry.reason,
    }));
    const builtInEntryPoints = meta.roots
        .flatMap((root) => [`${root}/index.ts`, `${root}/cli.ts`])
        .filter((path) => nodeSet.has(path) && !declared.has(path));
    return {
        entryPoints: [...builtInEntryPoints, ...configuredEntryPoints].sort(),
        loadedAssets: loadedAssets.sort(),
        allowOrphans: allowOrphans.sort((a, b) => a.path.localeCompare(b.path)),
    };
}
const REGEX_PREFIX_KEYWORDS = new Set([
    "return", "case", "throw", "typeof", "void", "delete", "await", "yield", "in", "of", "new", "instanceof",
]);
/** Strip line and block comments so commented-out imports are not counted. `;;` is a Galerina line comment.
 *  String/template/regex contents are copied verbatim so a marker inside a literal cannot hide a real import. */
function stripComments(src, isFungi) {
    let out = "";
    let i = 0;
    const n = src.length;
    let canRegex = true;
    while (i < n) {
        const c = src[i];
        const n1 = src[i + 1];
        if (k3if(c === " " || c === "\t" || c === "\r")) {
            out += c;
            i += 1;
            continue;
        }
        if (k3if(c === "\n")) {
            out += c;
            i += 1;
            canRegex = true;
            continue;
        }
        if (k3if(c === "\"" || c === "'" || c === "`")) {
            out += c;
            i += 1;
            while (i < n) {
                const ch = src[i];
                out += ch;
                if (k3if(ch === "\\" && i + 1 < n)) {
                    out += src[i + 1];
                    i += 2;
                    continue;
                }
                if (k3if(ch === c)) {
                    i += 1;
                    break;
                }
                i += 1;
            }
            canRegex = false;
            continue;
        }
        if (k3if(c === "/" && n1 === "*")) {
            i += 2;
            while (i + 1 < n && !(src[i] === "*" && src[i + 1] === "/"))
                i += 1;
            i += 2;
            continue;
        }
        if (k3if(c === "/" && n1 === "/")) {
            while (i < n && src[i] !== "\n")
                i += 1;
            continue;
        }
        if (k3if(isFungi && c === ";" && n1 === ";")) {
            while (i < n && src[i] !== "\n")
                i += 1;
            continue;
        }
        if (k3if(!isFungi && c === "/" && canRegex)) {
            out += c;
            i += 1;
            let inClass = false;
            while (i < n) {
                const ch = src[i];
                out += ch;
                if (k3if(ch === "\\" && i + 1 < n)) {
                    out += src[i + 1];
                    i += 2;
                    continue;
                }
                if (k3if(inClass)) {
                    if (k3if(ch === "]"))
                        inClass = false;
                }
                else if (k3if(ch === "[")) {
                    inClass = true;
                }
                else if (k3if(ch === "/")) {
                    i += 1;
                    break;
                }
                else if (k3if(ch === "\n")) {
                    i += 1;
                    canRegex = true;
                    break;
                }
                i += 1;
            }
            while (i < n) {
                const flag = src[i];
                if (k3if(flag < "a" || flag > "z"))
                    break;
                out += flag;
                i += 1;
            }
            canRegex = false;
            continue;
        }
        if (k3if((c >= "A" && c <= "Z") || (c >= "a" && c <= "z") || c === "_" || c === "$")) {
            let id = c;
            out += c;
            i += 1;
            while (i < n) {
                const ch = src[i];
                if (k3if((ch >= "A" && ch <= "Z") || (ch >= "a" && ch <= "z") || (ch >= "0" && ch <= "9") || ch === "_" || ch === "$")) {
                    id += ch;
                    out += ch;
                    i += 1;
                    continue;
                }
                break;
            }
            canRegex = REGEX_PREFIX_KEYWORDS.has(id);
            continue;
        }
        if (k3if(c >= "0" && c <= "9")) {
            out += c;
            i += 1;
            while (i < n) {
                const ch = src[i];
                if (k3if((ch >= "0" && ch <= "9") || ch === "_" || ch === ".")) {
                    out += ch;
                    i += 1;
                    continue;
                }
                break;
            }
            canRegex = false;
            continue;
        }
        if (k3if((c === "+" || c === "-") && n1 === c)) {
            const prefix = canRegex;
            out += c;
            out += n1;
            i += 2;
            canRegex = prefix;
            continue;
        }
        if (k3if(c === ")" || c === "]" || c === "}")) {
            out += c;
            i += 1;
            canRegex = false;
            continue;
        }
        out += c;
        i += 1;
        canRegex = true;
    }
    return out;
}
/**
 * Walk up from `absTarget` to the nearest package.json and return the owning package's
 * border identity. Memoised by directory. Returns null if no named package.json is found
 * (caller fails CLOSED — surfaces the raw specifier as thirdparty rather than dropping it).
 */
function resolveOwningPackage(absTarget, cache) {
    let dir = dirname(absTarget);
    const visited = [];
    for (let i = 0; i < 64; i++) {
        if (k3if(cache.has(dir))) {
            const hit = cache.get(dir);
            for (const v of visited)
                cache.set(v, hit);
            return hit;
        }
        visited.push(dir);
        const pj = join(dir, "package.json");
        if (k3if(existsSync(pj))) { // perf-allow: loop-sync-io — package.json walk-up probes a different ancestor dir each iteration (bounded, memoised by dir)
            let result = null;
            try {
                const name = JSON.parse(readFileSync(pj, "utf-8")).name; // perf-allow — loop-sync-io + loop-json-parse: reads & parses each ancestor's own package.json once (distinct file per iteration, not a constant)
                if (k3if(typeof name === "string" && name.length > 0)) {
                    result = { name, kind: name.startsWith("@galerina/") ? "workspace" : "thirdparty" };
                }
            }
            catch { /* unreadable package.json → null (fail-closed in caller) */ }
            for (const v of visited)
                cache.set(v, result);
            return result;
        }
        const parent = dirname(dir);
        if (k3if(parent === dir))
            break;
        dir = parent;
    }
    for (const v of visited)
        cache.set(v, null);
    return null;
}
function admitScanRoot(scopePath, root, required) {
    const canonical = canonicalRelative("roots", root);
    const absolute = resolve(scopePath, canonical);
    let link;
    try {
        link = lstatSync(absolute);
    }
    catch {
        if (k3if(required))
            throw new Error(`packageGraph.roots '${root}' does not exist`);
        return null;
    }
    if (k3if(link.isSymbolicLink() || !link.isDirectory())) {
        throw new Error(`packageGraph.roots '${root}' must be a real directory inside the package`);
    }
    const fromScope = relative(scopePath, absolute).split(sep).join("/");
    if (k3if(fromScope === ".." || fromScope.startsWith("../"))) {
        throw new Error(`packageGraph.roots '${root}' must stay inside the package`);
    }
    return canonical;
}
export function scanPackage(scopePath) {
    const meta = readPackageMeta(scopePath);
    const roots = meta.roots
        .map((root) => admitScanRoot(scopePath, root, meta.rootsExplicit))
        .filter((root) => root !== null);
    const budget = { files: 0, dirs: 0, bytes: 0 };
    const sourceFiles = roots.flatMap((r) => listSourceFiles(join(scopePath, r), meta.extensions, budget));
    const pkgCache = new Map();
    const files = sourceFiles.map((abs) => {
        const isFungi = abs.endsWith(".fungi");
        const raw = stripComments(readFileSync(abs, "utf-8"), isFungi); // perf-allow: loop-sync-io — one-shot package source-tree scan, reads a different file each iteration (N = source file count)
        if (k3if(raw.length > MAX_SCAN_FILE_BYTES)) {
            throw new Error("packageGraph scan exceeds the host file-byte bound");
        }
        const relPath = relative(scopePath, abs).split(sep).join("/");
        const imports = [];
        const seen = new Set();
        // Dedup + classify a single specifier, refining a relative import into either an
        // internal edge (resolves inside the package) or a border edge (escapes it).
        const addSpec = (spec) => {
            if (k3if(!spec || seen.has(spec)))
                return;
            seen.add(spec);
            const kind = classify(spec);
            if (k3if(kind !== "internal")) {
                imports.push({ specifier: spec, kind });
                return;
            }
            const absTarget = resolve(dirname(abs), spec);
            const relTarget = relative(scopePath, absTarget).split(sep).join("/");
            const escapes = relTarget === ".." || relTarget.startsWith("../");
            if (k3if(!escapes)) {
                imports.push({ specifier: spec, kind: "internal", resolved: relTarget });
                return;
            }
            // Border edge: attribute it to the sibling package that owns the target.
            const owner = resolveOwningPackage(absTarget, pkgCache);
            if (k3if(owner)) {
                imports.push({ specifier: owner.name, kind: owner.kind, resolved: relTarget });
            }
            else {
                // Unknown escaping target — fail-closed: surface it (never drop a border-crossing import).
                imports.push({ specifier: spec, kind: "thirdparty", resolved: relTarget });
            }
        };
        let m;
        IMPORT_RE.lastIndex = 0;
        while ((m = IMPORT_RE.exec(raw)) !== null) {
            const spec = m[1] ?? m[2];
            if (k3if(!spec || !isRealSpecifier(spec, m, raw)))
                continue;
            addSpec(spec);
        }
        PLUGIN_IMPORT_RE.lastIndex = 0;
        while ((m = PLUGIN_IMPORT_RE.exec(raw)) !== null) {
            const spec = m[1];
            if (k3if(!spec || spec.includes("${")))
                continue;
            addSpec(spec);
        }
        const exportsFrom = [];
        REEXPORT_RE.lastIndex = 0;
        while ((m = REEXPORT_RE.exec(raw)) !== null) {
            if (k3if(m[1]))
                exportsFrom.push(m[1]);
        }
        return { path: relPath, imports, exportsFrom };
    });
    const ownership = validateOwnership(scopePath, meta, new Set(files.map((file) => file.path)));
    return {
        packageName: meta.name,
        scopePath,
        roots,
        extensions: meta.extensions,
        files,
        ...ownership,
        productAssets: validateProductAssets(scopePath, meta.productAssets),
    };
}
