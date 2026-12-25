import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { SCHEMA_CATEGORIES, validateSchemaEntry } from "./host/index.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, "..", "..", "..");
const OUT_PATH = path.join(HERE, "dts-schemas.manifest.json");

export function classifyDtsCategory(relPath) {
  if (relPath.includes("webassembly-shim")) return "webassembly-host-shim";
  if (relPath.includes("write-build-evidence")) return "compiler-build-evidence";
  if (relPath.includes("secret-gate") || relPath.includes("secret-arena")) return "secret-boundary-shim";
  return "node-host-shim";
}

export function parseDtsContract(relPath, rawText) {
  const text = rawText.replaceAll("\r\n", "\n");
  const lines = text.split("\n");
  const ambientModules = new Set();
  const ambientNamespaces = new Set();
  const ambientGlobals = new Set();
  const exportedSymbols = new Set();

  for (const line of lines) {
    let m;
    if ((m = line.match(/^\s*declare\s+module\s+["']([^"']+)["']/))) {
      ambientModules.add(m[1]);
      continue;
    }
    if ((m = line.match(/^\s*declare\s+namespace\s+([A-Za-z0-9_$]+)/))) {
      ambientNamespaces.add(m[1]);
      continue;
    }
    if ((m = line.match(/^\s*declare\s+(?:const|var|let|function|class|interface|type)\s+([A-Za-z0-9_$]+)/))) {
      ambientGlobals.add(m[1]);
      continue;
    }
    if ((m = line.match(/^\s*export\s+(?:declare\s+)?(?:const|var|let|function|class|interface|type)\s+([A-Za-z0-9_$]+)/))) {
      exportedSymbols.add(m[1]);
      continue;
    }
    if ((m = line.match(/^\s*(?:interface|type)\s+([A-Za-z0-9_$]+)/))) {
      ambientGlobals.add(m[1]);
    }
  }

  const category = classifyDtsCategory(relPath);
  const categoryCode = SCHEMA_CATEGORIES[category];
  const parts = relPath.split("/");
  const packageName = parts.length >= 2 ? parts[1] : "root";
  const sortedModules = [...ambientModules].sort();
  const sortedNamespaces = [...ambientNamespaces].sort();
  const sortedGlobals = [...ambientGlobals].sort();
  const sortedExports = [...exportedSymbols].sort();
  const declarationCount =
    sortedModules.length +
    sortedNamespaces.length +
    sortedGlobals.length +
    sortedExports.length;

  return {
    sourcePath: relPath,
    packageName,
    sourceSha256: crypto.createHash("sha256").update(Buffer.from(text, "utf8")).digest("hex"),
    category,
    categoryCode,
    ambientModules: sortedModules,
    ambientNamespaces: sortedNamespaces,
    ambientGlobals: sortedGlobals,
    exportedSymbols: sortedExports,
    declarationCount,
  };
}

export function generateManifest() {
  const git = spawnSync("git", ["ls-files", "*.d.ts"], {
    cwd: REPO_ROOT,
    encoding: "utf8",
  });
  if (git.status !== 0) {
    throw new Error("git ls-files *.d.ts failed: " + git.stderr);
  }
  const files = git.stdout
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean)
    .sort();

  const schemas = [];
  for (const relPath of files) {
    const abs = path.join(REPO_ROOT, ...relPath.split("/"));
    const raw = fs.readFileSync(abs, "utf8");
    const entry = parseDtsContract(relPath, raw);
    const check = validateSchemaEntry(entry, true);
    if (!check.admitted) {
      throw new Error("Schema entry refused by WASM K3 policy: " + relPath + " (" + check.status + ")");
    }
    schemas.push(entry);
  }

  const manifest = {
    schemaVersion: 1,
    format: "fungi.dts-derived-schemas.v1",
    policyWasm: "wasm/dts_schema_policy.wasm",
    totalTrackedDts: schemas.length,
    schemas,
  };

  fs.writeFileSync(OUT_PATH, JSON.stringify(manifest, null, 2) + "\n", "utf8");
  return manifest;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const m = generateManifest();
  console.log("Generated Fungi-derived schema manifest covering " + m.totalTrackedDts + " tracked .d.ts file(s)");
}
