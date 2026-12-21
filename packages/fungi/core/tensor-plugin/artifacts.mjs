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
  "843a481b0a80e08870481054425c7676ece0e0bbc4627080a7d43e7b97d1b4dd"));
export function loadModule(name) {
  if (name !== "tensor" && name !== "matmul") throw Error("unknown module");
  const path = "wasm/" + name + ".wasm";
  const bytes = readPinned(path, manifest.artifacts[path].sha256);
  const mod = new WebAssembly.Module(bytes);
  if (WebAssembly.Module.imports(mod).length) throw Error("unexpected WASM import");
  return new WebAssembly.Instance(mod).exports;
}
export const gate = loadModule("tensor");
export const gateId = manifest.artifacts["wasm/tensor.wasm"].sha256;
export const workerId = "4febba0ac1fcc0b8aab4226b44d7079e59f5155ee53f8fbe1b8a81e8926fa689";
export function checkedWorker() {
  const pinned = JSON.parse(readPinned("native/manifest.json",
    "d6aee7e6ebe77d492719c2cf6d4b24aa6ba31f42e55b03b24c941c7b3d6f5bcd"));
  if (pinned.artifacts["worker.exe"] !== workerId) throw Error("inconsistent worker pin");
  const file = "native/worker.exe";
  readPinned(file, workerId);
  return fileURLToPath(new URL(file, import.meta.url));
}
