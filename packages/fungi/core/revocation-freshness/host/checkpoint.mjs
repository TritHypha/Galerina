#!/usr/bin/env node
// Explicit one-time initialization of protected external revocation checkpoint storage.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { initializeRevocationCheckpoint } from "../../../../../governance/revocation-registry.mjs";
import { revocationCheckpointLocation } from "./index.mjs";

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const args = process.argv.slice(2);
    if (!(args.length === 1 && args[0] === "init") &&
        !(args.length === 3 && args[0] === "init" && args[1] === "--root")) {
      throw new Error("usage: checkpoint.mjs init [--root <dir>]");
    }
    const root = args[2] ?? ".";
    const result = initializeRevocationCheckpoint(root);
    console.log("Initialized " + revocationCheckpointLocation(root).file + " at sequence " + result.sequence);
  } catch (e) {
    console.error("REFUSED: " + e.message);
    process.exitCode = 1;
  }
}
