import {createHash} from "node:crypto";
import {lstatSync, readFileSync} from "node:fs";
import {fileURLToPath} from "node:url";

export function digest(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}
function readPinned(path, expected) {
  const file = new URL(path, import.meta.url);
  const stat = lstatSync(file);
  if (!stat.isFile() || stat.size > 2 ** 20) throw Error("invalid artifact " + path);
  const bytes = readFileSync(file);
  if (digest(bytes) !== expected) throw Error("artifact mismatch " + path);
  return bytes;
}

const manifest = JSON.parse(readPinned("manifest.json",
  "4a3e0064d62e1417382eed2276b553560491b94dba3fef518ced411a3a045136"));
export function loadModule(name) {
  if (!["tensor","matmul","matrix","memory_envelope","gpu_governance","exact"].includes(name)) throw Error("unknown module");
  const path = "wasm/" + name + ".wasm";
  const bytes = readPinned(path, manifest.artifacts[path].sha256);
  const mod = new WebAssembly.Module(bytes);
  if (WebAssembly.Module.imports(mod).length) throw Error("unexpected WASM import");
  return new WebAssembly.Instance(mod).exports;
}
export const gate = loadModule("tensor");
export const gateId = manifest.artifacts["wasm/tensor.wasm"].sha256;
export const workerId = "4febba0ac1fcc0b8aab4226b44d7079e59f5155ee53f8fbe1b8a81e8926fa689";
export const matrixId = "46f828b200609526f446494ae9b8a097a179df1e716b4968d0128686506a2e03";
export const observerId = "5df9bd00e3747dd3d4b2b8b8162cd2e0bf027eef10e493e2f5ce205e7a1047da";
export const matrixGateId = manifest.artifacts["wasm/matrix.wasm"].sha256;
export const verifierId = manifest.artifacts["wasm/exact.wasm"].sha256;
export function checkedWorker(name="worker.exe") {
  const pinned = JSON.parse(readPinned("native/manifest.json",
    "f031c809152366775068a79f2c50992d7218ac8740cade9b91a7499a4a5796cc"));
  const expected = name==="worker.exe" ? workerId : name==="matrix.exe" ? matrixId :
    name==="observer.node" ? observerId : null;
  if (!expected || pinned.artifacts[name] !== expected) throw Error("inconsistent native pin");
  const file = "native/"+name;
  readPinned(file, expected);
  return fileURLToPath(new URL(file, import.meta.url));
}
