// slide-compat-backend.mjs - Restricted bridge to the pinned SLIDE compatibility runtime.
// Does not export the raw interpreter. SLIDE is read only.
import fs from "node:fs";
import crypto from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, "..", "..", "..", "..", "..");
const COMPILER = path.join(REPO, "packages-ts", "galerina-core-compiler");
const SLIDE = path.resolve(REPO, "..", "SLIDE");

export const RUNTIME_PINS = Object.freeze([
  Object.freeze({ file: "slide-v2a-logical-model.fungi", bytes: 9161, sha256: "4723c81f468b2ed6f4279f3d93d3bfbceecd173a3796047552bc7a9ff9c87178" }),
  Object.freeze({ file: "slide-v2a-validator.fungi", bytes: 27390, sha256: "42bf90d2687551abbcc815c253839949aea75c91706706b7c446df30075f2f82" }),
  Object.freeze({ file: "slide-v2a-cbor-importer.fungi", bytes: 27139, sha256: "b4c2910e289407627ac84395847bc9ed2eb94ef2d1acde2ffb5d0a65782e3b9f" }),
  Object.freeze({ file: "slide-v2a-runtime.fungi", bytes: 19640, sha256: "79eab4eed5cbb2e059af0894b206aabed2f60dd1ed6ad31fb5eb0a15338cc3e1" }),
  Object.freeze({ file: "slide-v2c-aggregate-model.fungi", bytes: 5035, sha256: "bc877a0062d1815640d1af327c17ad8cb53fc806f8334e80479454079b51c28b" }),
  Object.freeze({ file: "slide-v2c-aggregate-validator.fungi", bytes: 19962, sha256: "3b7863778a09f656a39aa67fcd2dff3b38e8da0198c50edaa953157803002eb5" }),
  Object.freeze({ file: "slide-v2c-runtime.fungi", bytes: 16584, sha256: "0b812d4ec56245ddeb56266be04a6569b2bbfe95c5e7309e60d93f9cb606f83c" }),
  Object.freeze({ file: "slide-v2c-executable-model.fungi", bytes: 4693, sha256: "891c5fcf77d343882c16a4b35e1b6a35a571c5a2678492cf0fe1f2f09e1e345b" }),
  Object.freeze({ file: "slide-v2c-executable-validator.fungi", bytes: 16636, sha256: "b0272d34135cad25960bb8508449cec200bbb68f026dc2d94f1425fcc99f1727" }),
  Object.freeze({ file: "slide-v2c-cbor-importer.fungi", bytes: 19749, sha256: "2048edd8f740f69ad65b0aa8376e6409fd1f072e70c349940fcef75edb488c2e" }),
  Object.freeze({ file: "slide-v2d-memory-model.fungi", bytes: 5273, sha256: "094f4337e577b746fe3cb85ea0a838be3d92da65c66c27bf74704334f90c6ca9" }),
  Object.freeze({ file: "slide-v2d-memory-validator.fungi", bytes: 18670, sha256: "0e6703052cb40776ac36b0d065fb40223a2303c3d8e007fa490636817a1c2ffc" }),
  Object.freeze({ file: "slide-v2d-executable-model.fungi", bytes: 3323, sha256: "330bd76feb752111dee4c7a0e168b1faaa783cd7daeff9cb35bd70c539996cd7" }),
  Object.freeze({ file: "slide-v2d-executable-validator.fungi", bytes: 11826, sha256: "08a13576f18134ef4a3c176c99115be746f962b05bb415a8669fbf34537427cb" }),
  Object.freeze({ file: "slide-v2d-cbor-validator.fungi", bytes: 4968, sha256: "d82d9c77351bf1796e771af0b482aa41066c88b65500955ad6ce63aa92ae5286" }),
  Object.freeze({ file: "slide-v2d-cbor-importer.fungi", bytes: 20446, sha256: "4869e335f66c0c87922b13bf1a1ffa6fe498e0dc24efa0d3198ebd36dfd50c8b" }),
  Object.freeze({ file: "slide-v2d-runtime.fungi", bytes: 19886, sha256: "f3ce8f7ee4a4f37cf633f8210078d61ff03339e08fd0ee017eb42cf533873a2a" }),
]);

const ALLOWED = Object.freeze([
  "emptySLIDEV2AValueStore", "slideV2AStoreValue", "slideV2AStoreRead", "malformedV2AStoreForTest",
  "emptySLIDEV2CRuntimeStore", "slideV2CRuntimeStoreValue", "slideV2CRuntimeRead", "malformedV2CStoreForTest",
  "emptySLIDEV2DRuntimeStore", "slideV2DRuntimeStoreValue", "slideV2DRuntimeRead", "malformedV2DStoreForTest",
  "decodeSLIDEV2CProgram", "executeSLIDEV2CBytes", "executeSLIDEV2CWithAllBudgets",
  "decodeSLIDEV2DProgram", "executeSLIDEV2DWithAllBudgets",
]);

const HELPERS = `
pure flow malformedV2AStoreForTest() -> SLIDEV2AValueStore {
  return { values: Array.empty() defined: Array.of(1) }
}
pure flow malformedV2CStoreForTest() -> SLIDEV2CRuntimeStore {
  return { values: Array.empty() failures: Array.empty() defined: Array.of(1) }
}
pure flow malformedV2DStoreForTest() -> SLIDEV2DRuntimeStore {
  return { values: Array.empty() failures: Array.empty() defined: Array.of(1) }
}
`;

const sha = (b) => crypto.createHash("sha256").update(b).digest("hex");

export async function publicCompiler() {
  return import(pathToFileURL(path.join(COMPILER, "dist", "index.js")).href);
}

export function readRuntimeSources() {
  return RUNTIME_PINS.map((pin) => {
    const raw = fs.readFileSync(path.join(COMPILER, "src", "self-hosted", pin.file));
    const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(raw);
    return Object.freeze({ file: pin.file, text: text.split("\r\n").join("\n") });
  });
}

export function readFixtures() {
  return fs.readFileSync(path.join(HERE, "..", "fixtures", "slide-compat-fixtures.json"));
}

export async function independentReference() {
  if (!fs.existsSync(SLIDE)) return undefined;
  const frontend = await import(pathToFileURL(path.join(SLIDE, "src", "v2c-reference-frontend.mjs")).href);
  const validator = await import(pathToFileURL(path.join(SLIDE, "src", "v2d-reference-validator.mjs")).href);
  const source = fs.readFileSync(path.join(SLIDE, "fixtures", "v2c-aggregate.slide-ref"), "utf8");
  const c = frontend.compileV2CReferenceSource(source);
  const d = Buffer.from(fs.readFileSync(path.join(SLIDE, "fixtures", "v2d-memory.cbor.hex"), "utf8").trim(), "hex");
  return Object.freeze({
    v2c: c.verdict === 1 && c.authorityReleased === false ? Buffer.from(c.bytes) : Buffer.alloc(0),
    v2d: d,
    executeV2D(body, index, budgets) {
      return validator.executeV2DReference(Uint8Array.from(body), index, { ...budgets });
    },
  });
}

export async function prepareRuntime(sources) {
  if (!Array.isArray(sources) || sources.length !== RUNTIME_PINS.length) throw new Error("SLIDE_COMPAT_SOURCE");
  const texts = [];
  for (let i = 0; i < RUNTIME_PINS.length; i++) {
    const pin = RUNTIME_PINS[i];
    const item = sources[i];
    if (!item || item.file !== pin.file || typeof item.text !== "string") throw new Error("SLIDE_COMPAT_SOURCE");
    const bytes = Buffer.from(item.text, "utf8");
    if (bytes.length !== pin.bytes || sha(bytes) !== pin.sha256) throw new Error("SLIDE_COMPAT_SOURCE");
    let text = item.text;
    if (i > 0 && text.startsWith("@version 1\n")) text = text.slice("@version 1\n".length);
    texts.push(text);
  }
  const compiler = await publicCompiler();
  const parsed = compiler.parseProgram(texts.join("\n") + "\n" + HELPERS, "slide-compat.fungi", { requireVersionHeader: true });
  const errors = (ds) => (ds ?? []).filter((d) => d.severity === "error");
  if (errors(parsed.diagnostics).length || errors(compiler.checkTypes(parsed.ast).diagnostics).length) {
    throw new Error("SLIDE_COMPAT_CHECK");
  }
  const interpreter = await import(pathToFileURL(path.join(COMPILER, "dist", "interpreter.js")).href);
  let closed = false;
  return Object.freeze({
    async execute(name, entries) {
      if (closed || !ALLOWED.includes(name)) throw new Error("SLIDE_COMPAT_FLOW");
      const result = await interpreter.executeFlow(
        name, new Map(entries), parsed.ast, parsed.flows, undefined, undefined,
        { pureFastPath: false, maxSteps: 2000000, maxCallDepth: 200, deadlineMs: 15000 },
      );
      if (!result || result.audit?.result !== "ok") throw new Error("SLIDE_COMPAT_EXECUTION");
      if (!Array.isArray(result.audit.effectsObserved) || result.audit.effectsObserved.length !== 0) {
        throw new Error("SLIDE_COMPAT_EFFECT");
      }
      return result.value;
    },
    close() { closed = true; },
  });
}
