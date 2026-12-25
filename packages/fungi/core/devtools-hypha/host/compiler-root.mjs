// Dynamic compiler dist locator with zero hardcoded legacy workspace folder names.
import fs from "node:fs";
import path from "node:path";

export function resolveCompilerDist(root) {
  const candidates = [];
  let entries = [];
  try {
    entries = fs.readdirSync(root, { withFileTypes: true });
  } catch (error) {
    if (error && error.code === "ENOENT") {
      throw new Error("hypha: repository root does not exist: " + root);
    }
    throw error;
  }
  for (const ent of entries) {
    if (!ent.isDirectory() || !ent.name.startsWith("packages")) continue;
    const candidate = path.join(root, ent.name, "galerina-core-compiler", "dist");
    try {
      if (fs.statSync(candidate).isDirectory()) {
        candidates.push(candidate);
      }
    } catch (error) {
      if (error && error.code !== "ENOENT") throw error;
    }
  }
  if (candidates.length === 0) {
    throw new Error("hypha: no compiler dist at any registered layout under " + root + " — pass a Galerina checkout via --root or GALERINA_ROOT");
  }
  if (candidates.length > 1) {
    throw new Error("hypha: ambiguous compiler dist layouts (" + candidates.join(", ") + ")");
  }
  return candidates[0];
}
