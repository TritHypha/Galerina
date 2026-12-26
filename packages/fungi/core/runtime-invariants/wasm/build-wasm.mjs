// Deterministic zero-import WASM builder & byte-identity verifier for @galerina/runtime-invariants.
// Default mode verifies byte-identity against committed wasm/*.wasm and build-manifest.json.
// Pass --write to regenerate artifacts and manifest.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as L from "../../../../../packages-ts/galerina-core-compiler/dist/index.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
const MANIFEST_PATH = path.join(HERE, "build-manifest.json");

const MODULES = [
  {
    "name": "hardware_supervisor",
    "relSrc": "hardware_supervisor.fungi"
  },
  {
    "name": "job_snapshot_epoch",
    "relSrc": "job_snapshot_epoch.fungi"
  },
  {
    "name": "k3_external_effect",
    "relSrc": "k3_external_effect.fungi"
  },
  {
    "name": "receipt_ledger",
    "relSrc": "receipt_ledger.fungi"
  },
  {
    "name": "scoped_worker_group",
    "relSrc": "scoped_worker_group.fungi"
  },
  {
    "name": "tagged_metric_clocks",
    "relSrc": "tagged_metric_clocks.fungi"
  },
  {
    "name": "test_attestation_gate",
    "relSrc": "test_attestation_gate.fungi"
  }
];

function sha256(buf) {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

function assertClean(label, diagnostics) {
  const bad = (diagnostics ?? []).filter((d) => d.severity === "error" || d.severity === "warning");
  if (bad.length > 0) {
    throw new Error(`${label}: ${JSON.stringify(bad, (_, v) => typeof v === "bigint" ? v.toString() : v)}`);
  }
}

export async function compileModule(entry) {
  const srcPath = path.join(ROOT, entry.relSrc);
  const src = fs.readFileSync(srcPath, "utf8").replaceAll("\r\n", "\n");
  const filename = path.basename(entry.relSrc);

  const parsed = L.parseProgram(src, filename, { requireVersionHeader: true });
  assertClean(`${entry.name} parse`, parsed.diagnostics);

  const tc = L.checkTypes(parsed.ast);
  assertClean(`${entry.name} types`, tc.diagnostics);

  const ovf = L.checkI32OverflowRanges(parsed.ast, { strictUnknownAsError: true });
  if ((ovf.diagnostics ?? []).length > 0) {
    throw new Error(`${entry.name} overflow: ${JSON.stringify(ovf.diagnostics, (_, v) => typeof v === "bigint" ? v.toString() : v)}`);
  }

  const fx = L.checkEffects(parsed.flows, parsed.ast, "production", true);
  for (const row of fx) {
    assertClean(`${entry.name} effects`, row.diagnostics);
    if (row.qualifier !== "pure" || (row.observedEffects ?? []).length !== 0) {
      throw new Error(`${entry.name} non-pure flow: ${JSON.stringify(row)}`);
    }
  }

  const gov = L.verifyGovernance(parsed.ast, parsed.flows, fx, "production", filename);
  assertClean(`${entry.name} governance`, gov.diagnostics);

  const { gir } = L.emitGIR(parsed.ast, parsed.flows, fx);
  const watMod = L.buildWATModuleFromGIR(gir, undefined, "wasm-standalone", parsed.ast, true);
  const wat = L.renderWAT(watMod);
  const asm = await L.assembleWAT(wat);
  if (!asm.valid || (asm.diagnostics ?? []).length > 0) {
    throw new Error(`${entry.name} WAT assembly failed: ${JSON.stringify(asm.diagnostics)}`);
  }

  const wasmBytes = Buffer.from(asm.wasm);
  const wasmMod = new WebAssembly.Module(wasmBytes);
  const importCount = WebAssembly.Module.imports(wasmMod).length;
  if (importCount !== 0) {
    throw new Error(`${entry.name}.wasm has ${importCount} imports (must be 0)`);
  }
  const exportsList = WebAssembly.Module.exports(wasmMod)
    .filter((e) => e.kind === "function")
    .map((e) => e.name)
    .sort();

  return {
    name: entry.name,
    relSrc: entry.relSrc,
    srcBytes: Buffer.from(src, "utf8"),
    wasmBytes,
    importCount,
    exportsList,
  };
}

async function main() {
  const writeMode = process.argv.includes("--write");
  const manifest = {
    schema: "galerina.wasm-manifest.v1",
    package: "@galerina/runtime-invariants",
    compilerFlags: {
      requireVersionHeader: true,
      strictUnknownAsError: true,
      effectsMode: "production",
      target: "wasm-standalone",
    },
    artifacts: {},
    modules: {},
  };

  for (const entry of MODULES) {
    const built = await compileModule(entry);
    const wasmPath = path.join(HERE, `${entry.name}.wasm`);

    if (writeMode) {
      fs.writeFileSync(wasmPath, built.wasmBytes);
    } else {
      const existingWasm = fs.readFileSync(wasmPath);
      if (!existingWasm.equals(built.wasmBytes)) {
        throw new Error(`${entry.name}.wasm is NOT byte-identical to rebuilt output`);
      }
    }

    const artifactKey = `wasm/${entry.name}.wasm`;
    manifest.artifacts[artifactKey] = {
      bytes: built.wasmBytes.length,
      sha256: sha256(built.wasmBytes),
      imports: built.importCount,
      source: entry.relSrc,
      sourceSha256: sha256(built.srcBytes),
    };
    manifest.modules[entry.name] = built.exportsList;
  }

  const json = JSON.stringify(manifest, null, 2) + "\n";
  if (writeMode) {
    fs.writeFileSync(MANIFEST_PATH, json, "utf8");
  } else {
    const existingManifest = fs.readFileSync(MANIFEST_PATH, "utf8").replaceAll("\r\n", "\n");
    if (existingManifest !== json) {
      throw new Error("build-manifest.json is NOT identical to rebuilt manifest");
    }
  }

  console.log(`${writeMode ? "Wrote" : "Verified"} ${MODULES.length} zero-import WASM module(s) for @galerina/runtime-invariants`);
  for (const entry of MODULES) {
    const a = manifest.artifacts[`wasm/${entry.name}.wasm`];
    console.log(`  ${entry.name}.wasm: ${a.bytes} B, imports=${a.imports}, sha256=${a.sha256}`);
  }
}

if (import.meta.url === `file:///${path.resolve(process.argv[1]).replaceAll("\\", "/")}` ||
    import.meta.url === `file://${path.resolve(process.argv[1])}`) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
