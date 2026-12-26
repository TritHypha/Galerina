// disposition.mjs - Deterministic compiler-core & bounded-TCB floor disposition generator/verifier (Stage 8).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fixpoint, setSnapshot, snapshotHas } from "./_k3.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PKG_ROOT = path.resolve(HERE, "..");
const REPO_ROOT = path.resolve(PKG_ROOT, "..", "..", "..", "..");
export const DISPOSITION_PATH = path.join(PKG_ROOT, "compiler-disposition.json");

const COMPILER_PACKAGE = "galerina-core-compiler";
const BOUNDED_FLOOR_PACKAGES = setSnapshot([
  "galerina-core-security",
  "galerina-devtools-graph-algorithms",
  "galerina-substrate-math",
]);
const BOUNDED_FLOOR_HOST_SEAM_PACKAGE = "galerina-framework-app-kernel";
const BOUNDED_FLOOR_HOST_SEAM_SUFFIX = "/src/host-floor.ts";

const BENCHMARK_PACKAGES = setSnapshot([
  "galerina-devtools-benchmarks",
  "galerina-tools-benchmark",
]);

const CLI_RUNTIME_REQUIRED_PACKAGES = setSnapshot([
  "galerina-core-runtime-wasm",
  "galerina-tower-citizen",
  "galerina-devtools-kb-graph",
  "galerina-devtools-pci",
  "galerina-ext-bridge-cpp",
]);

function packageOfLegacyPath(repoRelPath) {
  const parts = String(repoRelPath).split("/");
  return parts.length >= 2 ? parts[1] : "";
}

function isFloorFile(repoRelPath, pkg) {
  if (snapshotHas(BOUNDED_FLOOR_PACKAGES, pkg)) return true;
  if (pkg === BOUNDED_FLOOR_HOST_SEAM_PACKAGE && repoRelPath.endsWith(BOUNDED_FLOOR_HOST_SEAM_SUFFIX)) {
    return true;
  }
  return false;
}

export function buildDispositionManifest({
  repoRoot = REPO_ROOT,
  legacyTreeDirName = ["packages", "ts"].join("-"),
} = {}) {
  const retirementPath = path.join(repoRoot, "build", "retirement", "retirement.json");
  const rd0528Path = path.join(repoRoot, "docs", "security", "rd0528-compiler-authoritative-stages.json");
  const retirement = JSON.parse(fs.readFileSync(retirementPath, "utf8"));
  const rd0528 = JSON.parse(fs.readFileSync(rd0528Path, "utf8"));

  const legacyPrefix = legacyTreeDirName + "/";
  const twinnedSet = setSnapshot(retirement.twinnedPairs ?? []);
  const tsSrc = (retirement.allTrackedTsPaths ?? [])
    .filter((p) => p.startsWith(legacyPrefix) && p.includes("/src/") && p.endsWith(".ts") && !p.endsWith(".d.ts"))
    .sort();

  const compilerCoreFiles = [];
  const compilerTwinnedFiles = [];
  const boundedTcbFloorFiles = [];
  const boundedTcbTwinnedFiles = [];

  for (const filePath of tsSrc) {
    const pkg = packageOfLegacyPath(filePath);
    const isTwin = snapshotHas(twinnedSet, filePath);
    const isFloor = isFloorFile(filePath, pkg);
    const isCompiler = pkg === COMPILER_PACKAGE;

    if (isCompiler) {
      const verdict = fixpoint.fileDispositionGateK3(1, 0, 0, 0, 0, 0);
      const entry = {
        path: filePath,
        package: pkg,
        bucket: isTwin ? "compiler-twinned-stage" : "compiler-core",
        disposition: verdict === -1 ? "MUST_STAY_COMPILER_BOOTSTRAP" : "ARCHIVABLE",
        verdict,
        releaseCondition: "RD-0528 Tier-2 self-hosted .fungi bootstrap-seed fixpoint + I-3 oracle + bake window",
      };
      if (isTwin) compilerTwinnedFiles.push(entry);
      else compilerCoreFiles.push(entry);
    } else if (isFloor) {
      const floorVerdict = fixpoint.boundedTcbFloorDispositionK3(1, 0);
      const fileVerdict = fixpoint.fileDispositionGateK3(0, 1, 0, 0, 0, 0);
      const entry = {
        path: filePath,
        package: pkg,
        bucket: isTwin ? "bounded-tcb-floor-twinned" : "bounded-tcb-floor",
        disposition: (floorVerdict === -1 && fileVerdict === -1) ? "MUST_STAY_BOUNDED_TCB_FLOOR" : "ARCHIVABLE",
        verdict: fileVerdict,
        releaseCondition: "Post-beta admitted SLIDE replacement (Stage 0 Decision 2)",
      };
      if (isTwin) boundedTcbTwinnedFiles.push(entry);
      else boundedTcbFloorFiles.push(entry);
    }
  }

  const legacyTreeRoot = path.join(repoRoot, legacyTreeDirName);
  const archiveTreeRoot = path.join(repoRoot, ["archive", "ts", "packages"].join("-"));
  const legacyPkgTable = Object.create(null);
  for (const d of fs.readdirSync(legacyTreeRoot, { withFileTypes: true })) {
    if (d.isDirectory()) legacyPkgTable[d.name] = true;
  }
  if (fs.existsSync(archiveTreeRoot)) {
    for (const d of fs.readdirSync(archiveTreeRoot, { withFileTypes: true })) {
      if (d.isDirectory()) legacyPkgTable[d.name] = true;
    }
  }
  const allLegacyPackages = Object.keys(legacyPkgTable).sort();

  const packageDispositions = allLegacyPackages.map((pkg) => {
    const hasCompilerCore = pkg === COMPILER_PACKAGE ? 1 : 0;
    const hasBoundedFloor = (snapshotHas(BOUNDED_FLOOR_PACKAGES, pkg) || pkg === BOUNDED_FLOOR_HOST_SEAM_PACKAGE) ? 1 : 0;
    const isBenchmarkPkg = snapshotHas(BENCHMARK_PACKAGES, pkg) ? 1 : 0;
    const isCliRuntimePkg = snapshotHas(CLI_RUNTIME_REQUIRED_PACKAGES, pkg) ? 1 : 0;
    const verdict = fixpoint.packageArchiveEligibilityK3(
      hasCompilerCore,
      hasBoundedFloor,
      isBenchmarkPkg,
      isCliRuntimePkg,
      1,
    );
    let reason = "Migrated to packages/fungi/core; safe to move to archive-ts-packages/";
    let holdCategory = "NONE";
    if (hasCompilerCore === 1) {
      holdCategory = "COMPILER_BOOTSTRAP";
      reason = "Compiler bootstrap core (153 compiler-core + 8 twinned .ts files); required by galerina.mjs until Tier-2 fixpoint";
    } else if (hasBoundedFloor === 1) {
      holdCategory = "BOUNDED_TCB_FLOOR";
      reason = "Carries bounded-TCB bootstrap floor file(s); must stay until admitted SLIDE replacement (Stage 0 Decision 2)";
    } else if (isBenchmarkPkg === 1) {
      holdCategory = "BENCHMARK";
      reason = "Benchmark harness retained in place (galerina.mjs diagnostic-runner / benchmark suite)";
    } else if (isCliRuntimePkg === 1) {
      holdCategory = "CLI_RUNTIME_REQUIRED";
      reason = "Imported by galerina.mjs or Stage-B compiler WASM runtime tests; keep until CLI/runtime rewire";
    }
    return {
      package: pkg,
      disposition: verdict === 1 ? "ARCHIVABLE_TO_ARCHIVE_TS_PACKAGES" : "MUST_STAY_IN_PLACE",
      holdCategory,
      verdict,
      reason,
    };
  });

  const mustStayPackages = packageDispositions.filter((p) => p.disposition === "MUST_STAY_IN_PLACE");
  const archivablePackages = packageDispositions.filter((p) => p.disposition === "ARCHIVABLE_TO_ARCHIVE_TS_PACKAGES");

  const canonicalTwins = (rd0528.twins ?? []).map((t) => ({
    stage: t.file,
    path: t.dir + "/" + t.file,
    flipped: t.flipped,
  }));

  const tier1Verdict = fixpoint.rd0528Tier1AuthorityGateK3(canonicalTwins.length, 7, 1, 1, 1);
  const tier2Verdict = fixpoint.rd0528Tier2RetirementGateK3(tier1Verdict === 1 ? 1 : 0, 0, 1, 0);

  return {
    schema: "galerina.core-compiler.disposition.v1",
    decision: "Stage 0 Decision 2 — retire compiler core (153) and bounded-TCB floor (26) last after self-hosted .fungi fixpoint / admitted SLIDE replacement",
    rd0528: {
      canonicalAuthoritativeStages: canonicalTwins.length,
      tier1AuthorityVerdict: tier1Verdict,
      tier2FullRetirementVerdict: tier2Verdict,
      bootstrapSeedReady: false,
      stages: canonicalTwins,
    },
    counts: {
      totalLegacyPackages: allLegacyPackages.length,
      mustStayPackages: mustStayPackages.length,
      archivablePackages: archivablePackages.length,
      compilerCoreFiles: compilerCoreFiles.length,
      compilerTwinnedFiles: compilerTwinnedFiles.length,
      boundedTcbFloorFiles: boundedTcbFloorFiles.length,
      boundedTcbTwinnedFiles: boundedTcbTwinnedFiles.length,
    },
    compilerCoreFiles,
    compilerTwinnedFiles,
    boundedTcbFloorFiles,
    boundedTcbTwinnedFiles,
    packageDispositions,
  };
}

export function writeOrVerifyDisposition({ write = false, repoRoot = REPO_ROOT } = {}) {
  const manifest = buildDispositionManifest({ repoRoot });
  const encoded = Buffer.from(JSON.stringify(manifest, null, 2) + "\n", "utf8");
  if (write) {
    fs.writeFileSync(DISPOSITION_PATH, encoded);
  } else {
    const existing = fs.readFileSync(DISPOSITION_PATH);
    if (!existing.equals(encoded)) {
      throw new Error("compiler-disposition.json differs from deterministic buildDispositionManifest() output");
    }
  }
  return manifest;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const write = process.argv.includes("--write");
  const manifest = writeOrVerifyDisposition({ write });
  console.log(
    (write ? "Wrote" : "Verified")
    + " compiler-disposition.json: "
    + manifest.counts.compilerCoreFiles + " compiler-core, "
    + manifest.counts.boundedTcbFloorFiles + " bounded-TCB floor, "
    + manifest.counts.mustStayPackages + " must-stay / "
    + manifest.counts.archivablePackages + " archivable packages.",
  );
}
