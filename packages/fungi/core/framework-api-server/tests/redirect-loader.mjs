// Redirects a legacy package's dist imports to the fungi host adapter so the
// legacy test suite runs unchanged against the migrated implementation.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const PKG = process.env.FUNGI_PARITY_PKG;
const HOST = process.env.FUNGI_PARITY_HOST;
const HOST_DIR = HOST ? path.dirname(HOST) : "";
const REPO_ROOT = HOST ? path.resolve(HOST_DIR, "../../../../..") : "";

export async function resolve(specifier, context, nextResolve) {
  if (PKG && HOST && context.parentURL && (specifier.startsWith("./") || specifier.startsWith("../"))) {
    const parent = fileURLToPath(context.parentURL);
    const target = path.resolve(path.dirname(parent), specifier);
    const marker = path.sep + "archive-ts-packages" + path.sep + "galerina-" + PKG + path.sep + "dist" + path.sep;
    const idx = target.indexOf(marker);
    if (idx !== -1 && target.endsWith(".js")) {
      const rel = target.slice(idx + marker.length);
      if (rel === "index.js") {
        return { url: pathToFileURL(HOST).href, shortCircuit: true };
      }
      const candidate = path.join(HOST_DIR, rel.slice(0, -3) + ".mjs");
      if (fs.existsSync(candidate)) {
        return { url: pathToFileURL(candidate).href, shortCircuit: true };
      }
      return { url: pathToFileURL(HOST).href, shortCircuit: true };
    }
  }
  try {
    return await nextResolve(specifier, context);
  } catch (err) {
    if (REPO_ROOT && specifier === "@noble/post-quantum/ml-dsa.js") {
      const fallback = path.join(REPO_ROOT, "packages-ts/galerina-tower-citizen/node_modules/@noble/post-quantum/ml-dsa.js");
      if (fs.existsSync(fallback)) {
        return { url: pathToFileURL(fallback).href, shortCircuit: true };
      }
    }
    throw err;
  }
}
