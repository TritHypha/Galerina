// ESM resolve hook for post-archival parity tests.
// Bridges cross-package imports between archive-ts-packages/ and packages-ts/
// (both relative sibling paths and @galerina/* bare package specifiers).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const ARCHIVE_SEG = path.sep + "archive-ts-packages" + path.sep;
const ACTIVE_SEG = path.sep + "packages-ts" + path.sep;

function resolveGalerinaBare(specifier) {
  if (!specifier.startsWith("@galerina/")) return null;
  const rest = specifier.slice("@galerina/".length);
  const slash = rest.indexOf("/");
  const pkgShort = slash === -1 ? rest : rest.slice(0, slash);
  const sub = slash === -1 ? "." : "./" + rest.slice(slash + 1);
  for (const dir of ["packages-ts", "archive-ts-packages"]) {
    const pkgRoot = path.join(REPO_ROOT, dir, "galerina-" + pkgShort);
    const pkgJsonPath = path.join(pkgRoot, "package.json");
    if (!fs.existsSync(pkgJsonPath)) continue;
    const pkgJson = JSON.parse(fs.readFileSync(pkgJsonPath, "utf8"));
    let relTarget = null;
    if (pkgJson.exports && typeof pkgJson.exports === "object") {
      const entry = pkgJson.exports[sub];
      if (typeof entry === "string") relTarget = entry;
      else if (entry && typeof entry === "object") relTarget = entry.import || entry.default || null;
    }
    if (!relTarget && sub === ".") {
      relTarget = pkgJson.main || "./dist/index.js";
    }
    if (!relTarget && sub !== ".") {
      relTarget = sub.endsWith(".js") || sub.endsWith(".mjs") ? sub : sub + ".js";
    }
    if (relTarget) {
      const candidate = path.resolve(pkgRoot, relTarget);
      if (fs.existsSync(candidate)) return pathToFileURL(candidate).href;
    }
  }
  return null;
}

export async function resolve(specifier, context, nextResolve) {
  try {
    return await nextResolve(specifier, context);
  } catch (err) {
    if (context.parentURL && context.parentURL.startsWith("file:") && (specifier.startsWith("./") || specifier.startsWith("../"))) {
      const parent = fileURLToPath(context.parentURL);
      const target = path.resolve(path.dirname(parent), specifier);
      if (target.includes(ARCHIVE_SEG)) {
        const alt = target.replace(ARCHIVE_SEG, ACTIVE_SEG);
        if (fs.existsSync(alt)) return { url: pathToFileURL(alt).href, shortCircuit: true };
      } else if (target.includes(ACTIVE_SEG)) {
        const alt = target.replace(ACTIVE_SEG, ARCHIVE_SEG);
        if (fs.existsSync(alt)) return { url: pathToFileURL(alt).href, shortCircuit: true };
      }
    }
    const bare = resolveGalerinaBare(specifier);
    if (bare) return { url: bare, shortCircuit: true };
    if (specifier === "@noble/post-quantum/ml-dsa.js") {
      const fallback = path.join(REPO_ROOT, "packages-ts/galerina-tower-citizen/node_modules/@noble/post-quantum/ml-dsa.js");
      if (fs.existsSync(fallback)) return { url: pathToFileURL(fallback).href, shortCircuit: true };
    }
    throw err;
  }
}
