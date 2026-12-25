// Redirects a legacy package's dist imports to the fungi host adapter so the
// legacy test suite runs unchanged against the migrated implementation.
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { resolve as bridgeResolve } from "../../../../../scripts/lib/archive-bridge-loader.mjs";

const PKG = process.env.FUNGI_PARITY_PKG;
const HOST = process.env.FUNGI_PARITY_HOST;

export async function resolve(specifier, context, nextResolve) {
  if (PKG && HOST && context.parentURL && (specifier.startsWith("./") || specifier.startsWith("../"))) {
    const parent = fileURLToPath(context.parentURL);
    const target = path.resolve(path.dirname(parent), specifier);
    const marker = path.sep + "archive-ts-packages" + path.sep + "galerina-" + PKG + path.sep + "dist" + path.sep;
    if (target.includes(marker) && target.endsWith(".js")) {
      return { url: pathToFileURL(HOST).href, shortCircuit: true };
    }
  }
  return bridgeResolve(specifier, context, nextResolve);
}
