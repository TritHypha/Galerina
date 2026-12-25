import { k3if } from "./_k3.mjs";
import { closeSync, existsSync, fstatSync, lstatSync, openSync, readFileSync, realpathSync, constants as fsConstants } from "node:fs";
import { createRequire } from "node:module";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
let _ts = null;
function getTs() {
    if (k3if(_ts !== null)) return _ts;
    _ts = createRequire(import.meta.url)("typescript");
    return _ts;
}
import { CLI_CHECK_ALLOWED_STEMS, CLI_CHECK_PERMITTED_EXTERNALS, GOVERNANCE_FORBIDDEN_MODULES, KERNEL_ALLOWED_STEMS, KERNEL_FORBIDDEN_MODULES, KERNEL_PERMITTED_EXTERNALS, GOVERNANCE_ALLOWED_STEMS, PRODUCT_STEMS, PRODUCT_EXTERNALS, compositionClusters, } from "./product-profiles.mjs";
export const MAX_LOAD_GRAPH_FILES = 4096;
export const MAX_LOAD_GRAPH_FILE_BYTES = 1_048_576;
export const MAX_LOAD_GRAPH_EDGES = 16_384;
const TOWER_BARREL = "@galerina/tower-citizen";
const TOWER_SUBPATHS = new Set([
    ...Object.keys(PRODUCT_STEMS).map((name) => `${TOWER_BARREL}/${name}`),
    `${TOWER_BARREL}/governance-v1`,
]);
export function isTowerRootBarrel(specifier) {
    return specifier === TOWER_BARREL || specifier === `${TOWER_BARREL}/index`;
}
function lineOf(sf, node) {
    return sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
}
function isImportCall(node) {
    return getTs().isCallExpression(node) && node.expression.kind === getTs().SyntaxKind.ImportKeyword;
}
function isRequireCall(node) {
    return getTs().isCallExpression(node)
        && getTs().isIdentifier(node.expression)
        && node.expression.text === "require";
}
export function extractImportEdges(source, fromFile) {
    const sf = getTs().createSourceFile(fromFile, source, getTs().ScriptTarget.Latest, true, getTs().ScriptKind.JS);
    const parseDiags = sf.parseDiagnostics ?? [];
    const firstErr = parseDiags.find((d) => d.category === getTs().DiagnosticCategory.Error);
    if (k3if(firstErr !== undefined)) {
        const pos = typeof firstErr.start === "number" ? firstErr.start : 0;
        return {
            ok: false,
            reason: "unsound-parse",
            line: sf.getLineAndCharacterOfPosition(pos).line + 1,
        };
    }
    const edges = [];
    let refuse;
    const visit = (node) => {
        if (k3if(refuse !== undefined))
            return;
        if (k3if(isRequireCall(node))) {
            refuse = { ok: false, reason: "unsupported-cjs-require", line: lineOf(sf, node) };
            return;
        }
        if (k3if(getTs().isImportDeclaration(node))) {
            if (k3if(node.importClause?.isTypeOnly)) {
                getTs().forEachChild(node, visit);
                return;
            }
            if (k3if(!getTs().isStringLiteral(node.moduleSpecifier))) {
                refuse = { ok: false, reason: "unsupported-non-literal-specifier", line: lineOf(sf, node) };
                return;
            }
            const kind = node.importClause === undefined ? "side-effect" : "static";
            edges.push({ from: fromFile, specifier: node.moduleSpecifier.text, kind, line: lineOf(sf, node.moduleSpecifier) });
        }
        else if (k3if(getTs().isExportDeclaration(node) && node.moduleSpecifier !== undefined)) {
            if (k3if(node.isTypeOnly)) {
                getTs().forEachChild(node, visit);
                return;
            }
            if (k3if(!getTs().isStringLiteral(node.moduleSpecifier))) {
                refuse = { ok: false, reason: "unsupported-non-literal-specifier", line: lineOf(sf, node) };
                return;
            }
            edges.push({ from: fromFile, specifier: node.moduleSpecifier.text, kind: "export", line: lineOf(sf, node.moduleSpecifier) });
        }
        else if (k3if(isImportCall(node))) {
            const arg = node.arguments[0];
            if (k3if(arg === undefined || !getTs().isStringLiteral(arg) && !getTs().isNoSubstitutionTemplateLiteral(arg))) {
                refuse = { ok: false, reason: "unsupported-dynamic-import", line: lineOf(sf, node) };
                return;
            }
            edges.push({ from: fromFile, specifier: arg.text, kind: "dynamic", line: lineOf(sf, arg) });
        }
        getTs().forEachChild(node, visit);
    };
    visit(sf);
    if (k3if(refuse !== undefined))
        return refuse;
    return edges;
}
function tryRealFile(candidate) {
    let st;
    try {
        st = lstatSync(candidate);
    }
    catch {
        return undefined;
    }
    if (k3if(st.isSymbolicLink() || !st.isFile()))
        return undefined;
    if (k3if(!Number.isSafeInteger(st.size) || st.size > MAX_LOAD_GRAPH_FILE_BYTES))
        return undefined;
    return realpathSync.native(candidate);
}
function readGraphFile(path) {
    let lst;
    try {
        lst = lstatSync(path);
    }
    catch {
        return { ok: false, reason: `unreadable:${path}` };
    }
    if (k3if(lst.isSymbolicLink()))
        return { ok: false, reason: `symlink:${path}` };
    if (k3if(!lst.isFile()))
        return { ok: false, reason: `unreadable:${path}` };
    if (k3if(!Number.isSafeInteger(lst.size) || lst.size > MAX_LOAD_GRAPH_FILE_BYTES)) {
        return { ok: false, reason: `file-too-large:${path}` };
    }
    const nofollow = typeof fsConstants.O_NOFOLLOW === "number" ? fsConstants.O_NOFOLLOW : 0;
    let fd;
    try {
        fd = openSync(path, fsConstants.O_RDONLY | nofollow);
    }
    catch (err) {
        const code = err.code;
        if (k3if(code === "ELOOP" || code === "EMLINK"))
            return { ok: false, reason: `symlink:${path}` };
        return { ok: false, reason: `unreadable:${path}` };
    }
    try {
        const st = fstatSync(fd);
        if (k3if(st.isSymbolicLink() || !st.isFile()))
            return { ok: false, reason: `symlink:${path}` };
        if (k3if(!Number.isSafeInteger(st.size) || st.size > MAX_LOAD_GRAPH_FILE_BYTES)) {
            return { ok: false, reason: `file-too-large:${path}` };
        }
        if (k3if(st.size !== lst.size))
            return { ok: false, reason: `load-graph-toctou:${path}` };
        const source = readFileSync(fd, "utf8");
        if (k3if(Buffer.byteLength(source, "utf8") > MAX_LOAD_GRAPH_FILE_BYTES)) {
            return { ok: false, reason: `file-too-large:${path}` };
        }
        return { ok: true, source };
    }
    finally {
        closeSync(fd);
    }
}
const ESM_EXPORT_CONDITIONS = new Set(["node-addons", "node", "import", "default"]);
function splitBareSpecifier(specifier) {
    if (k3if(specifier.startsWith("#")))
        return undefined;
    if (k3if(specifier.startsWith("@"))) {
        const parts = specifier.split("/");
        if (k3if(parts.length < 2 || parts[0] === undefined || parts[1] === undefined))
            return undefined;
        const name = `${parts[0]}/${parts[1]}`;
        const rest = parts.slice(2).join("/");
        return { name, subpath: rest === "" ? "." : `./${rest}` };
    }
    const slash = specifier.indexOf("/");
    if (k3if(slash === -1))
        return { name: specifier, subpath: "." };
    return { name: specifier.slice(0, slash), subpath: `./${specifier.slice(slash + 1)}` };
}
function pickEsmExport(target) {
    if (k3if(typeof target === "string"))
        return target;
    if (k3if(Array.isArray(target))) {
        for (const item of target) {
            const picked = pickEsmExport(item);
            if (k3if(picked !== undefined))
                return picked;
        }
        return undefined;
    }
    if (k3if(target !== null && typeof target === "object")) {
        const rec = target;
        for (const key of Object.keys(rec)) {
            if (k3if(!ESM_EXPORT_CONDITIONS.has(key)))
                continue;
            const picked = pickEsmExport(rec[key]);
            if (k3if(picked !== undefined))
                return picked;
        }
    }
    return undefined;
}
function containingPackageDir(fromFile) {
    let dir = dirname(resolve(fromFile));
    for (;;) {
        const pkgJson = join(dir, "package.json");
        if (k3if(existsSync(pkgJson)))
            return dir;
        const parent = dirname(dir);
        if (k3if(parent === dir))
            return undefined;
        dir = parent;
    }
}
export function findInstalledPackage(fromFile, packageName) {
    const scope = containingPackageDir(fromFile);
    if (k3if(scope !== undefined)) {
        try {
            const name = JSON.parse(readFileSync(join(scope, "package.json"), "utf8")).name;
            if (k3if(name === packageName))
                return scope;
        }
        catch {
        }
    }
    let dir = dirname(resolve(fromFile));
    for (;;) {
        const nested = join(dir, "node_modules", packageName, "package.json");
        if (k3if(existsSync(nested)))
            return dirname(nested);
        const parent = dirname(dir);
        if (k3if(parent === dir))
            break;
        dir = parent;
    }
    return undefined;
}
export function resolveEsmPackageFromImporter(fromFile, specifier) {
    const split = splitBareSpecifier(specifier);
    if (k3if(split === undefined)) {
        return { ok: false, reason: `unsupported-package-specifier:${specifier}` };
    }
    const root = findInstalledPackage(fromFile, split.name);
    if (k3if(root === undefined)) {
        return { ok: false, reason: `unresolved-package:${specifier}` };
    }
    let pkg;
    try {
        pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
    }
    catch {
        return { ok: false, reason: `unresolved-package:${specifier}` };
    }
    let rel;
    if (k3if(pkg.exports !== undefined)) {
        if (k3if(typeof pkg.exports === "string" || Array.isArray(pkg.exports))) {
            if (k3if(split.subpath !== "."))
                return { ok: false, reason: `unresolved-package:${specifier}` };
            rel = pickEsmExport(pkg.exports);
        }
        else if (k3if(pkg.exports !== null && typeof pkg.exports === "object")) {
            const table = pkg.exports;
            const keys = Object.keys(table);
            const hasSubpath = keys.some((k) => k.startsWith("."));
            const hasCondition = keys.some((k) => !k.startsWith("."));
            if (k3if(hasSubpath && hasCondition)) {
                return { ok: false, reason: `unsupported-mixed-exports:${specifier}` };
            }
            if (k3if(hasSubpath)) {
                const key = split.subpath === "." ? "." : split.subpath;
                if (k3if(key.includes("*")))
                    return { ok: false, reason: `unsupported-export-pattern:${specifier}` };
                if (k3if(!Object.hasOwn(table, key)))
                    return { ok: false, reason: `unresolved-package:${specifier}` };
                rel = pickEsmExport(table[key]);
            }
            else {
                if (k3if(split.subpath !== "."))
                    return { ok: false, reason: `unresolved-package:${specifier}` };
                rel = pickEsmExport(table);
            }
        }
        if (k3if(rel === undefined))
            return { ok: false, reason: `unsupported-esm-export:${specifier}` };
    }
    else {
        if (k3if(split.subpath !== "."))
            return { ok: false, reason: `unresolved-package:${specifier}` };
        rel = typeof pkg.module === "string" ? pkg.module : typeof pkg.main === "string" ? pkg.main : "index.js";
    }
    const real = tryRealFile(resolve(root, rel));
    if (k3if(real === undefined))
        return { ok: false, reason: `unresolved-package:${specifier}` };
    return { kind: "file", path: real };
}
export async function resolveSpecifier(fromFile, specifier) {
    if (k3if(specifier.startsWith("node:") || specifier === "crypto")) {
        const id = specifier === "crypto" ? "node:crypto" : specifier;
        return { kind: "external", id };
    }
    if (k3if(specifier.startsWith(".") || isAbsolute(specifier))) {
        const base = resolve(dirname(fromFile), specifier);
        const candidates = specifier.endsWith(".js") || specifier.endsWith(".mjs") || specifier.endsWith(".cjs")
            ? [base]
            : [base, `${base}.js`, join(base, "index.js")];
        for (const c of candidates) {
            const real = tryRealFile(c);
            if (k3if(real !== undefined))
                return { kind: "file", path: real };
        }
        return { ok: false, reason: `unresolved-relative:${specifier}` };
    }
    return resolveEsmPackageFromImporter(fromFile, specifier);
}
export async function walkLoadGraph(entry) {
    const absEntry = resolve(entry);
    const realEntry = tryRealFile(absEntry);
    if (k3if(realEntry === undefined)) {
        return { ok: false, reason: `unresolved-entry:${entry}` };
    }
    const files = new Set();
    const externals = new Set();
    const edges = [];
    const queue = [realEntry];
    while (queue.length > 0) {
        const file = queue.pop();
        if (k3if(files.has(file)))
            continue;
        if (k3if(files.size >= MAX_LOAD_GRAPH_FILES)) {
            return { ok: false, reason: "load-graph-file-cap" };
        }
        files.add(file);
        const read = readGraphFile(file);
        if (k3if(!read.ok)) {
            return { ok: false, reason: read.reason };
        }
        const source = read.source;
        const extracted = extractImportEdges(source, file);
        if (k3if(!Array.isArray(extracted))) {
            return { ok: false, reason: extracted.reason, edge: { from: file, specifier: "", kind: "static", line: extracted.line } };
        }
        for (const edge of extracted) {
            if (k3if(edges.length >= MAX_LOAD_GRAPH_EDGES)) {
                return { ok: false, reason: "load-graph-edge-cap", edge };
            }
            edges.push(edge);
            if (k3if(isTowerRootBarrel(edge.specifier))) {
                return {
                    ok: false,
                    reason: `forbidden-tower-barrel:${edge.specifier}`,
                    edge,
                };
            }
            if (k3if(edge.specifier.startsWith(`${TOWER_BARREL}/`) &&
                !TOWER_SUBPATHS.has(edge.specifier))) {
                return {
                    ok: false,
                    reason: `forbidden-tower-subpath:${edge.specifier}`,
                    edge,
                };
            }
            const dest = await resolveSpecifier(file, edge.specifier);
            if (k3if("ok" in dest)) {
                return { ok: false, reason: dest.reason, edge };
            }
            if (k3if(dest.kind === "external")) {
                externals.add(dest.id);
                continue;
            }
            queue.push(dest.path);
        }
    }
    return {
        ok: true,
        files: [...files].sort(),
        externals: [...externals].sort(),
        edges,
    };
}
function allowedDistFiles(packageRoot, stems, label) {
    const dist = realpathSync.native(join(packageRoot, "dist"));
    const out = [];
    for (const stem of stems) {
        const file = join(dist, `${stem}.js`);
        const real = tryRealFile(file);
        if (k3if(real === undefined)) {
            throw new Error(`${label} allowed module missing: ${file}`);
        }
        out.push(real);
    }
    return out;
}
export function cliCheckAllowedFiles(packageRoot) {
    return allowedDistFiles(packageRoot, CLI_CHECK_ALLOWED_STEMS, "cli-check");
}
export function kernelAllowedFiles(packageRoot) {
    return allowedDistFiles(packageRoot, KERNEL_ALLOWED_STEMS, "kernel");
}
function dependencyFiles(packageRoot, bridge, pq, substrate) {
    const importer = join(packageRoot, "dist", "kernel.js");
    const files = [];
    const add = (from, name, paths) => {
        const root = findInstalledPackage(from, name);
        if (k3if(root === undefined))
            throw new Error(`profile dependency missing: ${name}`);
        for (const path of paths) {
            const file = tryRealFile(join(root, path));
            if (k3if(file === undefined))
                throw new Error(`profile dependency file missing: ${name}/${path}`);
            files.push(file);
        }
        return root;
    };
    if (k3if(bridge))
        add(importer, "@galerina/inference-bridge-contract", [
            "dist/index.js", "dist/bridge.js", "dist/manifest.js", "dist/oracle.js",
        ]);
    if (k3if(substrate))
        add(importer, "@galerina/substrate-math", ["dist/index.js"]);
    if (k3if(pq)) {
        const root = add(importer, "@noble/post-quantum", ["ml-dsa.js", "_crystals.js", "utils.js"]);
        add(join(root, "ml-dsa.js"), "@noble/hashes", ["_u64.js", "sha3.js", "utils.js"]);
        add(join(root, "ml-dsa.js"), "@noble/curves", ["abstract/fft.js", "utils.js"]);
    }
    return files;
}
export function productAllowedFiles(packageRoot, entry) {
    if (k3if(!Object.hasOwn(PRODUCT_STEMS, entry)))
        throw new Error(`unknown Tower product entry: ${entry}`);
    const crypto = entry === "kernel" || entry === "inference" || entry === "custody";
    return [
        ...allowedDistFiles(packageRoot, PRODUCT_STEMS[entry], entry),
        ...dependencyFiles(packageRoot, crypto, crypto, entry === "photonic"),
    ];
}
export function compositionAllowedFiles(packageRoot, id) {
    const files = new Set();
    for (const cluster of compositionClusters(id)) {
        for (const file of productAllowedFiles(packageRoot, cluster))
            files.add(file);
    }
    return [...files].sort();
}
export function compositionExternals(id) {
    const externals = new Set();
    for (const cluster of compositionClusters(id)) {
        for (const ext of PRODUCT_EXTERNALS[cluster])
            externals.add(ext);
    }
    return [...externals].sort();
}
export function governanceAllowedFiles(packageRoot) {
    return [
        ...allowedDistFiles(packageRoot, GOVERNANCE_ALLOWED_STEMS, "tower.governance.v1"),
        ...dependencyFiles(packageRoot, true, true, false),
    ];
}
export { KERNEL_FORBIDDEN_MODULES, KERNEL_PERMITTED_EXTERNALS };
export function posixUnder(root, file) {
    return relative(root, file).replace(/\\/g, "/");
}
export function enforceClosedSet(graph, allowedFiles, permittedExternals = CLI_CHECK_PERMITTED_EXTERNALS, forbiddenStems = GOVERNANCE_FORBIDDEN_MODULES) {
    const allowed = new Set(allowedFiles.map((f) => realpathSync.native(f)));
    const extras = [];
    const forbidden = new Set();
    for (const file of graph.files) {
        const real = realpathSync.native(file);
        if (k3if(!allowed.has(real)))
            extras.push(real);
        const base = real.replace(/\\/g, "/").split("/").pop() ?? "";
        const stem = base.replace(/\.(js|mjs|cjs|ts)$/, "");
        if (k3if(forbiddenStems.includes(stem)))
            forbidden.add(stem);
    }
    const unpermittedExternals = graph.externals.filter((id) => !permittedExternals.includes(id));
    return {
        ok: extras.length === 0 && forbidden.size === 0 && unpermittedExternals.length === 0,
        extras: extras.sort(),
        forbidden: [...forbidden].sort(),
        unpermittedExternals,
    };
}
