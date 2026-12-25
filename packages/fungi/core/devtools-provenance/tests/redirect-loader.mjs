// Redirects a legacy package's dist/src imports to the fungi host adapter so the
// legacy test suite runs unchanged against the migrated implementation.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const PKG = process.env.FUNGI_PARITY_PKG;
const HOST = process.env.FUNGI_PARITY_HOST;
const HOST_DIR = HOST ? path.dirname(HOST) : "";
const LOADER_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(LOADER_DIR, "../../../../..");

export async function resolve(specifier, context, nextResolve) {
  if (PKG && HOST && context.parentURL && (specifier.startsWith("./") || specifier.startsWith("../"))) {
    const parent = fileURLToPath(context.parentURL);
    const target = path.resolve(path.dirname(parent), specifier);
    const distMarker = path.sep + "archive-ts-packages" + path.sep + "galerina-" + PKG + path.sep + "dist" + path.sep;
    const srcMarker = path.sep + "packages-ts" + path.sep + "galerina-" + PKG + path.sep + "src" + path.sep;
    const dIdx = target.indexOf(distMarker);
    if (dIdx !== -1 && target.endsWith(".js")) {
      const rel = target.slice(dIdx + distMarker.length);
      if (rel === "index.js" && fs.existsSync(HOST)) {
        return { url: pathToFileURL(HOST).href, shortCircuit: true };
      }
      const candidate = path.join(HOST_DIR, rel.slice(0, -3) + ".mjs");
      if (fs.existsSync(candidate)) {
        return { url: pathToFileURL(candidate).href, shortCircuit: true };
      }
      if (fs.existsSync(HOST)) {
        return { url: pathToFileURL(HOST).href, shortCircuit: true };
      }
    }
    const sIdx = target.indexOf(srcMarker);
    if (sIdx !== -1 && (target.endsWith(".mjs") || target.endsWith(".ts") || target.endsWith(".js"))) {
      const rel = target.slice(sIdx + srcMarker.length);
      const base = rel.replace(/.(mjs|ts|js)$/, "");
      const candidate = path.join(HOST_DIR, base + ".mjs");
      if (fs.existsSync(candidate)) {
        return { url: pathToFileURL(candidate).href, shortCircuit: true };
      }
    }
  }
  try {
    return await nextResolve(specifier, context);
  } catch (err) {
    if (REPO_ROOT && specifier === "@galerina/devtools-project-graph") {
      const fb = path.join(REPO_ROOT, "archive-ts-packages/galerina-devtools-project-graph/dist/index.js");
      if (fs.existsSync(fb)) return { url: pathToFileURL(fb).href, shortCircuit: true };
    }
    if (REPO_ROOT && specifier === "@galerina/core-compiler") {
      const fallback = path.join(REPO_ROOT, "packages-ts/galerina-core-compiler/dist/index.js");
      if (fs.existsSync(fallback)) {
        return { url: pathToFileURL(fallback).href, shortCircuit: true };
      }
    }
    throw err;
  }
}
