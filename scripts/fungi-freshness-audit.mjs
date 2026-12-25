#!/usr/bin/env node
// fungi-freshness-audit.mjs — Closing Stage 1 deterministic timestamp freshness audit.
// Compares every .ts source file under packages-ts/ (excluding .myco, dist, node_modules, *.d.ts)
// and examples/auth-service/ against its converted .fungi counterpart(s) using BOTH:
//   1. Git last-updated commit timestamp (git log -1 --format=%ct -- <path>)
//   2. Filesystem mtime (statSync(path).mtimeMs)
// Writes deterministic machine-readable report to build/retirement/freshness-audit.json.

import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, extname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const REPO_ROOT = resolve(__dirname, "..");
const REPORT_PATH = join(REPO_ROOT, "build", "retirement", "freshness-audit.json");
const DISPOSITIONS_PATH = join(REPO_ROOT, "scripts", "fungi-freshness-dispositions.json");

function toPosix(p) {
  return p.split("\\").join("/");
}

function walkFiles(dir, predicate, results = []) {
  if (!existsSync(dir)) return results;
  const entries = readdirSync(dir, { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    if (
      entry.name === "node_modules" ||
      entry.name === "dist" ||
      entry.name === ".myco" ||
      entry.name === ".git"
    ) {
      continue;
    }
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, predicate, results);
    } else if (entry.isFile() && predicate(full, entry.name)) {
      results.push(full);
    }
  }
  return results;
}

function buildGitTimestampMap() {
  const map = new Map();
  const out = execFileSync(
    "git",
    [
      "-C",
      REPO_ROOT,
      "log",
      "--no-renames",
      "--format=__COMMIT__%ct %H",
      "--name-only",
      "--",
      "packages-ts",
      "packages/fungi",
      "examples/auth-service",
    ],
    { encoding: "utf8", maxBuffer: 128 * 1024 * 1024 }
  );
  let curTs = null;
  let curHash = null;
  for (const rawLine of out.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    if (line.startsWith("__COMMIT__")) {
      const rest = line.slice("__COMMIT__".length).split(" ");
      curTs = Number.parseInt(rest[0], 10);
      curHash = rest[1] || "";
    } else if (curTs !== null) {
      const norm = toPosix(line);
      if (!map.has(norm)) {
        map.set(norm, { ts: curTs, commit: curHash });
      }
    }
  }
  return map;
}

function mapPackageToFungiCore(pkgName) {
  if (pkgName === "galerina-core") return "packages/fungi/core/core-root";
  if (pkgName.startsWith("galerina-core-sentinel-")) {
    return "packages/fungi/core/" + pkgName.slice("galerina-core-".length);
  }
  if (pkgName.startsWith("galerina-")) {
    return "packages/fungi/core/" + pkgName.slice("galerina-".length);
  }
  return "packages/fungi/core/" + pkgName;
}

function normalizeStem(name) {
  return name
    .replace(/\.(ts|fungi)$/i, "")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase();
}

function loadDispositions() {
  if (!existsSync(DISPOSITIONS_PATH)) return {};
  return JSON.parse(readFileSync(DISPOSITIONS_PATH, "utf8"));
}

function runAudit({ write = true } = {}) {
  const gitMap = buildGitTimestampMap();
  const dispositions = loadDispositions();

  // Index packages/fungi/memory/src/*.fungi by normalized stem
  const memoryFungiDir = join(REPO_ROOT, "packages", "fungi", "memory", "src");
  const memoryFungiFiles = walkFiles(memoryFungiDir, (_full, name) =>
    name.endsWith(".fungi")
  ).map((abs) => {
    const rel = toPosix(relative(REPO_ROOT, abs));
    const git = gitMap.get(rel) || null;
    return {
      rel,
      stem: normalizeStem(basename(abs)),
      gitTs: git ? git.ts : null,
      gitCommit: git ? git.commit : null,
      mtimeMs: Math.floor(statSync(abs).mtimeMs),
    };
  });
  const memoryByStem = new Map();
  for (const mf of memoryFungiFiles) {
    if (!memoryByStem.has(mf.stem)) memoryByStem.set(mf.stem, []);
    memoryByStem.get(mf.stem).push(mf);
  }

  // Enumerate packages-ts/* and archive-ts-packages/* (deduped by package name, active wins)
  const pkgRootsByName = new Map();
  for (const baseName of ["packages-ts", "archive-ts-packages"]) {
    const baseDir = join(REPO_ROOT, baseName);
    if (!existsSync(baseDir)) continue;
    for (const d of readdirSync(baseDir, { withFileTypes: true })) {
      if (!d.isDirectory() || d.name === ".myco" || !existsSync(join(baseDir, d.name, "package.json"))) continue;
      if (!pkgRootsByName.has(d.name)) pkgRootsByName.set(d.name, join(baseDir, d.name));
    }
  }
  const pkgDirs = [...pkgRootsByName.keys()].sort((a, b) => a.localeCompare(b));

  const targets = pkgDirs.map((pkgName) => {
    const tsRoot = pkgRootsByName.get(pkgName);
    return {
      id: pkgName,
      tsRoot,
      fungiRootRel: mapPackageToFungiCore(pkgName),
      selfHostedRoot: join(tsRoot, "src", "self-hosted"),
    };
  });

  // Also include examples/auth-service/deno-adapter.ts -> examples/auth-service/fungi
  targets.push({
    id: "examples/auth-service",
    tsRoot: join(REPO_ROOT, "examples", "auth-service"),
    fungiRootRel: "examples/auth-service/fungi",
    selfHostedRoot: null,
  });

  const packageSummaries = [];
  const fileRecords = [];

  for (const target of targets) {
    const fungiRootAbs = join(REPO_ROOT, target.fungiRootRel);
    const pkgFungiFiles = walkFiles(fungiRootAbs, (_full, name) =>
      name.endsWith(".fungi")
    ).map((abs) => {
      const rel = toPosix(relative(REPO_ROOT, abs));
      const git = gitMap.get(rel) || null;
      return {
        rel,
        stem: normalizeStem(basename(abs)),
        gitTs: git ? git.ts : null,
        gitCommit: git ? git.commit : null,
        mtimeMs: Math.floor(statSync(abs).mtimeMs),
      };
    });

    let pkgMaxGitTs = null;
    let pkgMaxGitFile = null;
    let pkgMaxMtimeMs = null;
    let pkgMaxMtimeFile = null;
    const pkgFungiByStem = new Map();

    for (const ff of pkgFungiFiles) {
      if (!pkgFungiByStem.has(ff.stem)) pkgFungiByStem.set(ff.stem, []);
      pkgFungiByStem.get(ff.stem).push(ff);
      if (ff.gitTs !== null && (pkgMaxGitTs === null || ff.gitTs > pkgMaxGitTs)) {
        pkgMaxGitTs = ff.gitTs;
        pkgMaxGitFile = ff.rel;
      }
      if (pkgMaxMtimeMs === null || ff.mtimeMs > pkgMaxMtimeMs) {
        pkgMaxMtimeMs = ff.mtimeMs;
        pkgMaxMtimeFile = ff.rel;
      }
    }

    // Index tracked self-hosted .fungi twins inside packages-ts/<pkg>/src/self-hosted/
    const selfHostedFiles = target.selfHostedRoot
      ? walkFiles(target.selfHostedRoot, (_full, name) => name.endsWith(".fungi"))
          .map((abs) => {
            const rel = toPosix(relative(REPO_ROOT, abs));
            const git = gitMap.get(rel) || null;
            return {
              rel,
              base: basename(abs, ".fungi").toLowerCase(),
              stem: normalizeStem(basename(abs)),
              gitTs: git ? git.ts : null,
              gitCommit: git ? git.commit : null,
              mtimeMs: Math.floor(statSync(abs).mtimeMs),
            };
          })
          .filter((f) => f.gitTs !== null)
      : [];

    const tsFiles = walkFiles(
      target.tsRoot,
      (_full, name) => name.endsWith(".ts") && !name.endsWith(".d.ts")
    );

    let pkgGitNewer = 0;
    let pkgMtimeOnlyNewer = 0;
    let twinGitNewer = 0;
    let twinMtimeOnlyNewer = 0;

    for (const abs of tsFiles) {
      const rel = toPosix(relative(REPO_ROOT, abs));
      const git = gitMap.get(rel) || null;
      const tsGitTs = git ? git.ts : null;
      const tsGitCommit = git ? git.commit : null;
      const tsMtimeMs = Math.floor(statSync(abs).mtimeMs);

      // Find file-level tracked .fungi twins
      const stem = normalizeStem(basename(abs));
      const relInSrc = rel.includes("/src/")
        ? rel.split("/src/")[1].replace(/\.ts$/i, "")
        : basename(abs, ".ts");
      const doubleDash = relInSrc.replace(/\//g, "--").toLowerCase();
      const singleDash = relInSrc.replace(/\//g, "-").toLowerCase();
      const baseLower = basename(abs, ".ts").toLowerCase();

      const twins = [];
      // 1. self-hosted twins
      for (const sh of selfHostedFiles) {
        if (
          sh.base === baseLower ||
          sh.base === doubleDash ||
          sh.base === singleDash ||
          sh.base === baseLower + "-scalar-values" ||
          sh.base === doubleDash + "-scalar-values" ||
          sh.base === singleDash + "-scalar-values"
        ) {
          twins.push({ kind: "self-hosted", ...sh });
        }
      }
      // 2. same-stem in migrated fungi package
      for (const ff of pkgFungiByStem.get(stem) || []) {
        if (ff.gitTs !== null) {
          twins.push({ kind: "core-package", ...ff });
        }
      }
      // 3. same-stem in packages/fungi/memory/src
      for (const mf of memoryByStem.get(stem) || []) {
        if (mf.gitTs !== null) {
          twins.push({ kind: "memory-package", ...mf });
        }
      }

      // Evaluate package-level freshness
      const isPkgGitNewer =
        tsGitTs !== null && pkgMaxGitTs !== null && tsGitTs > pkgMaxGitTs;
      const isPkgMtimeOnlyNewer =
        !isPkgGitNewer &&
        pkgMaxMtimeMs !== null &&
        tsMtimeMs > pkgMaxMtimeMs;

      // Evaluate twin-level freshness (using newest tracked twin if multiple exist)
      const twinFindings = [];
      let isTwinGitNewer = false;
      let isTwinMtimeOnlyNewer = false;
      for (const tw of twins) {
        const tGitNewer = tsGitTs !== null && tw.gitTs !== null && tsGitTs > tw.gitTs;
        const tMtimeOnly = !tGitNewer && tsMtimeMs > tw.mtimeMs;
        if (tGitNewer) isTwinGitNewer = true;
        if (tMtimeOnly) isTwinMtimeOnlyNewer = true;
        if (tGitNewer || tMtimeOnly) {
          twinFindings.push({
            kind: tw.kind,
            fungiPath: tw.rel,
            fungiGitTs: tw.gitTs,
            fungiMtimeMs: tw.mtimeMs,
            gitNewer: tGitNewer,
            mtimeOnlyNewer: tMtimeOnly,
            gitDeltaSec: tGitNewer ? tsGitTs - tw.gitTs : 0,
            mtimeDeltaMs: tsMtimeMs - tw.mtimeMs,
          });
        }
      }

      if (isPkgGitNewer) pkgGitNewer++;
      if (isPkgMtimeOnlyNewer) pkgMtimeOnlyNewer++;
      if (isTwinGitNewer) twinGitNewer++;
      if (isTwinMtimeOnlyNewer && !isTwinGitNewer) twinMtimeOnlyNewer++;

      if (isPkgGitNewer || isPkgMtimeOnlyNewer || isTwinGitNewer || isTwinMtimeOnlyNewer) {
        const disp = dispositions[rel] || dispositions[rel.replace(/^archive-ts-packages\//, "packages-ts/")] || null;
        fileRecords.push({
          packageId: target.id,
          tsPath: rel,
          tsGitTs,
          tsGitCommit,
          tsMtimeMs,
          fungiPackage: target.fungiRootRel,
          pkgFungiMaxGitTs: pkgMaxGitTs,
          pkgFungiMaxGitFile: pkgMaxGitFile,
          pkgFungiMaxMtimeMs: pkgMaxMtimeMs,
          pkgFungiMaxMtimeFile: pkgMaxMtimeFile,
          pkgGitNewer: isPkgGitNewer,
          pkgMtimeOnlyNewer: isPkgMtimeOnlyNewer,
          twinGitNewer: isTwinGitNewer,
          twinMtimeOnlyNewer: isTwinMtimeOnlyNewer && !isTwinGitNewer,
          twinFindings,
          disposition: disp ? disp.status : "unresolved",
          notes: disp ? disp.notes : "",
        });
      }
    }

    packageSummaries.push({
      packageId: target.id,
      fungiPackage: target.fungiRootRel,
      tsFileCount: tsFiles.length,
      fungiFileCount: pkgFungiFiles.length,
      selfHostedTwinCount: selfHostedFiles.length,
      pkgFungiMaxGitTs: pkgMaxGitTs,
      pkgFungiMaxMtimeMs: pkgMaxMtimeMs,
      pkgGitNewer,
      pkgMtimeOnlyNewer,
      twinGitNewer,
      twinMtimeOnlyNewer,
    });
  }

  const totalTsFiles = packageSummaries.reduce((s, p) => s + p.tsFileCount, 0);
  const totalPkgGitNewer = fileRecords.filter((r) => r.pkgGitNewer).length;
  const totalPkgMtimeOnlyNewer = fileRecords.filter((r) => r.pkgMtimeOnlyNewer).length;
  const totalTwinGitNewer = fileRecords.filter((r) => r.twinGitNewer).length;
  const totalTwinMtimeOnlyNewer = fileRecords.filter((r) => r.twinMtimeOnlyNewer).length;
  const totalAnyGitNewer = fileRecords.filter((r) => r.pkgGitNewer || r.twinGitNewer).length;
  const totalMtimeOnlyOverall = fileRecords.filter(
    (r) => !r.pkgGitNewer && !r.twinGitNewer && (r.pkgMtimeOnlyNewer || r.twinMtimeOnlyNewer)
  ).length;
  const unresolvedGitNewer = fileRecords.filter(
    (r) => (r.pkgGitNewer || r.twinGitNewer) && r.disposition === "unresolved"
  ).length;
  const unresolvedAll = fileRecords.filter((r) => r.disposition === "unresolved").length;

  const report = {
    schemaVersion: 1,
    audit: "fungi-freshness-audit",
    summary: {
      packagesChecked: packageSummaries.length,
      totalTsFilesChecked: totalTsFiles,
      flaggedTotal: fileRecords.length,
      pkgGitNewer: totalPkgGitNewer,
      pkgMtimeOnlyNewer: totalPkgMtimeOnlyNewer,
      twinGitNewer: totalTwinGitNewer,
      twinMtimeOnlyNewer: totalTwinMtimeOnlyNewer,
      anyGitNewer: totalAnyGitNewer,
      mtimeOnlyOverall: totalMtimeOnlyOverall,
      unresolvedGitNewer,
      unresolvedAll,
      byDisposition: fileRecords.reduce((acc, r) => {
        acc[r.disposition] = (acc[r.disposition] || 0) + 1;
        return acc;
      }, {}),
    },
    packages: packageSummaries,
    flaggedFiles: fileRecords,
  };

  if (write) {
    mkdirSync(dirname(REPORT_PATH), { recursive: true });
    writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2) + "\n", "utf8");
  }

  return report;
}

if (process.argv[1] && resolve(process.argv[1]) === __filename) {
  const args = new Set(process.argv.slice(2));
  const checkOnly = args.has("--check");
  const report = runAudit({ write: !checkOnly });
  console.log("FUNGI FRESHNESS AUDIT SUMMARY:");
  console.log(JSON.stringify(report.summary, null, 2));
  if (checkOnly && report.summary.unresolvedGitNewer > 0) {
    process.exitCode = 1;
  }
}

export { runAudit, REPORT_PATH, DISPOSITIONS_PATH };
