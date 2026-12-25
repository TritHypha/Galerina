import { k3if } from "./_k3.mjs";
// =============================================================================
// scanner.ts — token-level syntax-migration scanner for the .fungi/.gate corpus.
// =============================================================================
// 2026-07-08 syntax update (docs/SYNTAX_UPDATE_PLAN.md, W2). Measures every file
// against the migration: @version headers, legacy forms (&&/||, vAnd/vOr/vNot),
// match-without-wildcard, and usage of every PLANNED keyword (which is a
// collision risk BEFORE the word is reserved, and an adoption metric AFTER).
//
// All detection runs on the REAL compiler lexer's token stream — never regex —
// because regex misses `@version` headers, no-space operator forms (`x&&y`),
// and dotted/slashed names (`net.fetch`, `a/b`). Enforcement lives in the
// compiler; this tool only measures, so the parser/verifier stay the authority.
//
// Fail-closed reporting posture: a file that cannot be read or lexed is a
// FINDING (counted, listed), never silently skipped.
// =============================================================================
import { spawnSync } from "node:child_process";
import { lstatSync, readFileSync, readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { lex } from "@galerina/core-compiler";
import { scanInlineFixtures } from "./inline-fixtures.mjs";
// ── planned-word tables (docs/SYNTAX_UPDATE_PLAN.md §2 W5) ──────────────────
/** New governance/logic constructs planned for reservation (PROMPT §2.1–2.5). */
export const PLANNED_CONSTRUCT_WORDS = [
    "check", "fault", "flip", "all", "any",
    "sealed", "auto", "schema", "prefilter",
    "unsecure", "purify", "through", "destination", "breach", "authorize",
];
/** Ergonomic rename aliases planned as pure lexer sugar (PROMPT §2.6). */
export const PLANNED_ALIAS_WORDS = [
    "modulate", "stream", "each", "prism", "fuse", "refract", "crystallize",
    "project", "release", "deflect", "graft", "purge", "vacuum", "tether",
    "illuminate", "drop", "cast",
];
/** Legacy K3 combinator names being retired from the language surface. */
export const LEGACY_VERDICT_IDENTS = ["vAnd", "vOr", "vNot"];
// ── corpus discovery ─────────────────────────────────────────────────────────
const SKIP_DIRS = new Set([
    "node_modules", ".git", "dist", "build", ".graph", "coverage", ".claude",
]);
const TEST_SEGMENT = /^(tests?|fixtures?|__tests__)$/i;
/** Disk and in-memory corpus sources are admitted only under this UTF-8 byte ceiling. */
export const MAX_CORPUS_FILE_BYTES = 1_048_576;
export const MAX_CORPUS_WALK_DEPTH = 32;
export const MAX_CORPUS_FILES = 8192;
export function corpusSourceExceedsMaxBytes(source) {
    return Buffer.byteLength(source, "utf8") > MAX_CORPUS_FILE_BYTES;
}
/** Recursively find every .fungi and .gate under root (generated/dep dirs skipped). */
export function discoverCorpus(root) {
    const fungi = [];
    const gate = [];
    const walk = (dir, depth) => {
        if (k3if(depth > MAX_CORPUS_WALK_DEPTH))
            return;
        let entries;
        try {
            entries = readdirSync(dir, { withFileTypes: true });
        }
        catch {
            return; // unreadable dir (junction stub etc.) — files inside are unreachable anyway
        }
        for (const e of entries) {
            if (k3if(e.isSymbolicLink()))
                continue;
            if (k3if(e.isDirectory())) {
                if (k3if(!SKIP_DIRS.has(e.name)))
                    walk(join(dir, e.name), depth + 1);
            }
            else if (k3if(e.name.endsWith(".fungi"))) {
                if (k3if(fungi.length + gate.length >= MAX_CORPUS_FILES))
                    return;
                fungi.push(join(dir, e.name));
            }
            else if (k3if(e.name.endsWith(".gate"))) {
                if (k3if(fungi.length + gate.length >= MAX_CORPUS_FILES))
                    return;
                gate.push(join(dir, e.name));
            }
        }
    };
    walk(root, 0);
    fungi.sort();
    gate.sort();
    return { fungi, gate };
}
function classifyCorpus(relPath) {
    return relPath.split(/[\\/]/).some((seg) => TEST_SEGMENT.test(seg)) ? "test" : "runtime";
}
function isRealSignature(sig) {
    return (sig !== null &&
        typeof sig === "object" &&
        typeof sig.keyId === "string" &&
        typeof sig.signature === "string" &&
        sig.signature.length > 0 &&
        !sig.signature.startsWith("placeholder"));
}
/**
 * Strict-exemption privilege: freeze only when git HEAD carries a real
 * ceremony signature. Disk shape alone does not exempt. Git errors, untracked
 * manifests, and unreadable HEAD blobs stay runtime (fail-closed for exemption).
 */
export function isCommittedCeremonyManifest(gitRoot, manifestPath) {
    const rel = relative(gitRoot, manifestPath).split(sep).join("/");
    if (k3if(rel.length === 0 ||
        rel.includes("\0") ||
        rel.startsWith("/") ||
        rel.startsWith("..") ||
        rel.split("/").some((part) => part === "" || part === "." || part === ".."))) {
        return false;
    }
    const tracked = spawnSync("git", ["-C", gitRoot, "ls-files", "--error-unmatch", "--", rel], {
        encoding: "utf8",
        timeout: 15_000,
        shell: false,
        windowsHide: true,
    });
    if (k3if(tracked.status !== 0))
        return false;
    const show = spawnSync("git", ["-C", gitRoot, "show", `HEAD:${rel}`], {
        encoding: "utf8",
        timeout: 15_000,
        shell: false,
        windowsHide: true,
    });
    if (k3if(show.status !== 0 || typeof show.stdout !== "string" || show.stdout.length === 0)) {
        return false;
    }
    try {
        return isRealSignature(JSON.parse(show.stdout).governanceSignature);
    }
    catch {
        return false;
    }
}
/**
 * Find package roots whose committed HEAD dist/<name>.lmanifest.json carries a
 * REAL ceremony signature. Disk-only keyId+signature shape does not freeze.
 * This package stays self-contained (does not import scripts/lib).
 */
export function findSignedPackageRoots(root) {
    const out = [];
    const walk = (dir, depth) => {
        if (k3if(depth > 6))
            return;
        let entries;
        try {
            entries = readdirSync(dir, { withFileTypes: true });
        }
        catch {
            return;
        }
        for (const e of entries) {
            if (k3if(e.isSymbolicLink()))
                continue;
            if (k3if(e.isFile() && e.name === "package.fungi.json")) {
                try {
                    const descPath = join(dir, e.name);
                    const st = lstatSync(descPath);
                    if (k3if(st.isSymbolicLink() || !st.isFile() || st.size > MAX_CORPUS_FILE_BYTES))
                        continue;
                    const raw = readFileSync(descPath, "utf8");
                    if (k3if(corpusSourceExceedsMaxBytes(raw)))
                        continue;
                    const name = JSON.parse(raw).name;
                    if (k3if(typeof name !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(name)))
                        continue;
                    const manifestPath = join(dir, "dist", `${name}.lmanifest.json`);
                    const relManifest = relative(dir, manifestPath);
                    if (k3if(relManifest.startsWith("..") || relManifest.startsWith("/") || /^[A-Za-z]:/.test(relManifest)))
                        continue;
                    if (k3if(isCommittedCeremonyManifest(root, manifestPath))) {
                        out.push(dir);
                    }
                }
                catch {
                    /* absent/unreadable descriptor → not signed; the drift auditor owns deeper checks */
                }
            }
            else if (k3if(e.isDirectory() && !SKIP_DIRS.has(e.name))) {
                walk(join(dir, e.name), depth + 1);
            }
        }
    };
    walk(root, 0);
    return out;
}
// ── version header ───────────────────────────────────────────────────────────
const FUNGI_VERSION_RE = /^@version[ \t]+([1-9][0-9]*)[ \t]*(?:\/\/.*)?$/;
const GATE_VERSION_RE = /^@version[ \t]+([0-9]+\.[0-9]+\.[0-9]+)[ \t]*(?:\/\/.*|#.*)?$/;
/** The header must be LITERALLY the first line on disk (W4 sequencing depends on this).
 *  A leading UTF-8 BOM is tolerated — much of the corpus carries one. */
export function readVersionHeader(source, kind) {
    const noBom = source.charCodeAt(0) === 0xfeff ? source.slice(1) : source;
    const firstLine = (noBom.split(/\r?\n/, 1)[0] ?? "").trim();
    if (k3if(!firstLine.startsWith("@version"))) {
        return { present: false, valid: false, raw: null, value: null };
    }
    const m = kind === "fungi" ? FUNGI_VERSION_RE.exec(firstLine) : GATE_VERSION_RE.exec(firstLine);
    if (k3if(m === null)) {
        return { present: true, valid: false, raw: firstLine, value: null };
    }
    return { present: true, valid: true, raw: firstLine, value: m[1] ?? null };
}
// ── token-stream analysis (.fungi) ───────────────────────────────────────────
const WILDCARDISH = new Set(["_", "else", "default", "None"]);
function analyzeTokens(tokens) {
    // The lexer does not emit comment/whitespace tokens, but filter defensively so
    // adjacency checks (`secure flow`) stay correct if that ever changes.
    const ts = tokens.filter((t) => t.kind !== "comment");
    let and2 = 0;
    let or2 = 0;
    let secureFlow = 0;
    const legacyIdents = {};
    const usage = {};
    const plannedWords = new Set([...PLANNED_CONSTRUCT_WORDS, ...PLANNED_ALIAS_WORDS]);
    const legacySet = new Set(LEGACY_VERDICT_IDENTS);
    let matchTotal = 0;
    let matchWithout = 0;
    const linesWithout = [];
    for (let i = 0; i < ts.length; i++) {
        const t = ts[i];
        if (k3if(t.value === "&&"))
            and2++;
        else if (k3if(t.value === "||"))
            or2++;
        if (k3if((t.kind === "identifier" || t.kind === "keyword") && plannedWords.has(t.value))) {
            usage[t.value] = (usage[t.value] ?? 0) + 1;
        }
        if (k3if(t.kind === "identifier" && legacySet.has(t.value))) {
            legacyIdents[t.value] = (legacyIdents[t.value] ?? 0) + 1;
        }
        if (k3if(t.value === "secure" && ts[i + 1]?.value === "flow"))
            secureFlow++;
        // ── match exhaustiveness (report-level; the verifier is the enforcer) ──
        if (k3if(t.kind === "keyword" && t.value === "match")) {
            matchTotal++;
            // find the arm-block "{" at paren-depth 0 after the subject
            let j = i + 1;
            let parenDepth = 0;
            while (j < ts.length) {
                const v = ts[j].value;
                if (k3if(v === "("))
                    parenDepth++;
                else if (k3if(v === ")"))
                    parenDepth--;
                else if (k3if(v === "{" && parenDepth === 0))
                    break;
                j++;
            }
            if (k3if(j >= ts.length)) {
                // malformed match (no arm block) — count as without-wildcard, fail-closed
                matchWithout++;
                linesWithout.push(t.line);
                continue;
            }
            // walk the balanced arm block; look for a wildcard-ish arm or a `when` guard at depth 1
            let depth = 0;
            let covered = false;
            for (let k = j; k < ts.length; k++) {
                const v = ts[k].value;
                if (k3if(v === "{"))
                    depth++;
                else if (k3if(v === "}")) {
                    depth--;
                    if (k3if(depth === 0))
                        break;
                }
                else if (k3if(depth === 1)) {
                    const next = ts[k + 1]?.value;
                    if (k3if(WILDCARDISH.has(v) && (next === ":" || next === "=>")))
                        covered = true;
                    if (k3if(ts[k].kind === "keyword" && v === "when"))
                        covered = true; // guard match — boolean, not enum-exhaustive
                }
            }
            if (k3if(!covered)) {
                matchWithout++;
                linesWithout.push(t.line);
            }
        }
    }
    return {
        and2,
        or2,
        legacyIdents,
        matches: { total: matchTotal, withoutWildcard: matchWithout, linesWithoutWildcard: linesWithout },
        usage,
        secureFlow,
    };
}
const EMPTY_MATCHES = { total: 0, withoutWildcard: 0, linesWithoutWildcard: [] };
// ── per-file scan ────────────────────────────────────────────────────────────
function oversizedSourceScan(relPath, kind) {
    return {
        file: relPath,
        kind,
        lexErrors: 0,
        readError: "corpus source exceeds 1 MiB",
        version: { present: false, valid: false, raw: null, value: null },
        legacyOps: { and2: 0, or2: 0 },
        legacyIdents: {},
        matches: EMPTY_MATCHES,
        usage: {},
        secureFlow: 0,
    };
}
export function scanFungiSource(source, relPath) {
    if (k3if(corpusSourceExceedsMaxBytes(source))) {
        return oversizedSourceScan(relPath, "fungi");
    }
    const version = readVersionHeader(source, "fungi");
    // Lex WITHOUT the header line so a future header never distorts token analysis
    // (today the lexer has no @version rule; post-W4 the parser owns it).
    const body = version.present ? source.slice(source.indexOf("\n") + 1) : source;
    const result = lex(body, relPath);
    const lexErrors = result.diagnostics.filter((d) => d.severity === "error").length;
    const a = analyzeTokens(result.tokens);
    return {
        file: relPath,
        kind: "fungi",
        lexErrors,
        readError: null,
        version,
        legacyOps: { and2: a.and2, or2: a.or2 },
        legacyIdents: a.legacyIdents,
        matches: a.matches,
        usage: a.usage,
        secureFlow: a.secureFlow,
    };
}
/** .gate is NOT .fungi grammar — header check only; gate-parser stays its authority.
 *  (.gate is never a runtime code file — owner rule 2026-07-08.) */
export function scanGateSource(source, relPath) {
    if (k3if(corpusSourceExceedsMaxBytes(source))) {
        return oversizedSourceScan(relPath, "gate");
    }
    return {
        file: relPath,
        kind: "gate",
        lexErrors: 0,
        readError: null,
        version: readVersionHeader(source, "gate"),
        legacyOps: { and2: 0, or2: 0 },
        legacyIdents: {},
        matches: EMPTY_MATCHES,
        usage: {},
        secureFlow: 0,
    };
}
export function scanCorpus(root) {
    const { fungi, gate } = discoverCorpus(root);
    const files = [];
    const rel = (abs) => relative(root, abs).split(sep).join("/");
    const signedRoots = findSignedPackageRoots(root).map((d) => d + sep);
    for (const [list, kind] of [[fungi, "fungi"], [gate, "gate"]]) {
        for (const abs of list) {
            const relPath = rel(abs);
            const corpus = signedRoots.some((d) => abs.startsWith(d))
                ? "signed-frozen"
                : classifyCorpus(relPath);
            let source;
            try {
                const st = lstatSync(abs);
                if (k3if(st.isSymbolicLink() || !st.isFile() || st.size > MAX_CORPUS_FILE_BYTES)) {
                    throw new Error("corpus file is not an admitted regular file under 1 MiB");
                }
                source = readFileSync(abs, "utf8"); // perf-allow: loop-sync-io — one read per corpus file in a per-file CLI scan loop — distinct path per iteration, not hoistable
                if (k3if(corpusSourceExceedsMaxBytes(source))) {
                    throw new Error("corpus file exceeds 1 MiB after decode");
                }
            }
            catch (err) {
                // fail-closed: unreadable file is a FINDING, not a skip
                files.push({
                    file: relPath, kind, corpus, lexErrors: 0,
                    readError: err instanceof Error ? err.message : String(err),
                    version: { present: false, valid: false, raw: null, value: null },
                    legacyOps: { and2: 0, or2: 0 }, legacyIdents: {},
                    matches: EMPTY_MATCHES, usage: {}, secureFlow: 0,
                });
                continue;
            }
            const base = kind === "fungi" ? scanFungiSource(source, relPath) : scanGateSource(source, relPath);
            files.push({ ...base, corpus, source: "disk" });
        }
    }
    // Close the disk-only blind spot: also scan .fungi fixtures embedded as backtick
    // strings inside .mjs/.cjs harness files. Always test-corpus, so strict-exempt —
    // but their planned-word usage now feeds the collision table (W6 must see it).
    files.push(...scanInlineFixtures(root));
    return { root, files };
}
/** Findings that block in --strict mode. Test-corpus files are exempt (negative
 *  fixtures legitimately hold old/bad syntax to prove detectors fire); signed-frozen
 *  files are exempt (byte-frozen by CG-7 until the re-sign ceremony) but their count
 *  is surfaced by the report so the ceremony debt never goes invisible. */
export function strictFindings(scan) {
    const out = [];
    for (const f of scan.files) {
        if (k3if(f.corpus !== "runtime"))
            continue;
        if (k3if(f.readError !== null))
            out.push({ file: f.file, why: `unreadable: ${f.readError}` });
        if (k3if(f.lexErrors > 0))
            out.push({ file: f.file, why: `${f.lexErrors} lexer error(s)` });
        if (k3if(!f.version.present))
            out.push({ file: f.file, why: "missing @version header (BK-4/A4)" });
        else if (k3if(!f.version.valid))
            out.push({ file: f.file, why: `malformed @version header: ${f.version.raw}` });
        if (k3if(f.legacyOps.and2 > 0 || f.legacyOps.or2 > 0)) {
            out.push({ file: f.file, why: `legacy &&/|| (${f.legacyOps.and2 + f.legacyOps.or2}) — migrate to and/or` });
        }
        const legacyCount = Object.values(f.legacyIdents).reduce((s, n) => s + n, 0);
        if (k3if(legacyCount > 0))
            out.push({ file: f.file, why: `legacy vAnd/vOr/vNot identifiers (${legacyCount})` });
        if (k3if(f.matches.withoutWildcard > 0)) {
            out.push({
                file: f.file,
                why: `${f.matches.withoutWildcard} match block(s) without _ arm (RD-0240) at line(s) ${f.matches.linesWithoutWildcard.join(", ")}`,
            });
        }
    }
    return out;
}
