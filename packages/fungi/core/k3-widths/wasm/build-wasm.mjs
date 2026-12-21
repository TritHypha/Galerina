import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as L from "../../../../../packages-ts/galerina-core-compiler/dist/index.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
const SRC_PATH = path.join(ROOT, "src", "k3_widths.fungi");
const WAT_PATH = path.join(HERE, "k3_widths.wat");
const WASM_PATH = path.join(HERE, "k3_widths.wasm");
const MANIFEST_PATH = path.join(HERE, "build-manifest.json");

function sha256(buf) {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

const src = fs.readFileSync(SRC_PATH, "utf8");
const parsed = L.parseProgram(src, "k3_widths.fungi", { requireVersionHeader: true });
const parseErrs = (parsed.diagnostics ?? []).filter((d) => d.severity === "error");
if (parseErrs.length > 0) {
  throw new Error("Parse errors: " + parseErrs.map((e) => e.message).join("; "));
}

const tc = L.checkTypes(parsed.ast);
const tcErrs = (tc.diagnostics ?? []).filter((d) => d.severity === "error");
if (tcErrs.length > 0) {
  throw new Error("Type errors: " + tcErrs.map((e) => e.message).join("; "));
}

const ovf = L.checkI32OverflowRanges(parsed.ast, { strictUnknownAsError: true });
if ((ovf.diagnostics ?? []).length > 0) {
  throw new Error("Strict i32 overflow diagnostics: " + JSON.stringify(ovf.diagnostics));
}

const fx = L.checkEffects(parsed.flows, parsed.ast, "production", true);
const fxErrs = (fx.diagnostics ?? []).filter((d) => d.severity === "error");
if (fxErrs.length > 0) {
  throw new Error("Effect errors: " + fxErrs.map((e) => e.message).join("; "));
}

const { gir } = L.emitGIR(parsed.ast, parsed.flows, fx);
const watMod = L.buildWATModuleFromGIR(gir, undefined, "wasm-standalone", parsed.ast, true);
const wat = L.renderWAT(watMod);
const asm = await L.assembleWAT(wat);
if (!asm.valid || (asm.diagnostics ?? []).length > 0) {
  throw new Error("WAT assembly failed: " + JSON.stringify(asm.diagnostics));
}

fs.writeFileSync(WAT_PATH, wat, "utf8");
fs.writeFileSync(WASM_PATH, Buffer.from(asm.wasm));

const exports = [
  "k3wDomainOk",
  "k3wEvidenceOk",
  "k3wNot",
  "k3wAnd",
  "k3wOr",
  "k3wImplies",
  "k3wXnor",
  "k3wXor",
  "k3wExactlyOne2",
  "k3wExactlyOne3",
  "k3wImpliesGated",
  "k3wNegMin",
  "k3wNegMin64",
  "k3wStore",
  "k3wReadVerdict",
  "k3wReadInt",
  "k3wNarrow",
  "k3wNumber",
  "k3wAdmit",
];

const manifest = {
  module: "packages/fungi/core/k3-widths/src/k3_widths.fungi",
  builtAt: new Date().toISOString(),
  compilerFlags: {
    requireVersionHeader: true,
    strictUnknownAsError: true,
    effectsMode: "production",
    target: "wasm-standalone",
  },
  exports,
  artifacts: {
    "src/k3_widths.fungi": {
      bytes: Buffer.byteLength(src, "utf8"),
      sha256: sha256(Buffer.from(src, "utf8")),
    },
    "wasm/k3_widths.wat": {
      bytes: Buffer.byteLength(wat, "utf8"),
      sha256: sha256(Buffer.from(wat, "utf8")),
    },
    "wasm/k3_widths.wasm": {
      bytes: asm.wasm.length,
      sha256: sha256(Buffer.from(asm.wasm)),
    },
  },
};

fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2) + "\n", "utf8");
console.log(JSON.stringify({ wasmBytes: asm.wasm.length, wasmSha256: manifest.artifacts["wasm/k3_widths.wasm"].sha256 }, null, 2));
