// Local read-only diagnostic command. Its output never authorizes compilation or deployment.
import fs from "node:fs";
import path from "node:path";
import { parseClosedJson } from "../../mutation-testing/host/passive-runner.mjs";
import { checkWitnessDiagnostics } from "./index.mjs";

const usage = "usage: node host/cli.mjs <problem.json> --only <flow-prefix>";

function main(args) {
  if (args.length !== 3 || args[1] !== "--only") {
    console.error(usage);
    return 2;
  }
  const file = path.resolve(args[0]);
  const base = path.basename(file).toLowerCase();
  if (!base.endsWith(".json") || base.startsWith(".env") || base === "receiving.local") {
    console.error("input must be a JSON problem file");
    return 2;
  }
  let fd;
  let problem;
  try {
    const before = fs.lstatSync(file);
    if (!before.isFile() || before.isSymbolicLink() || before.size > 262144) throw new Error("invalid input");
    fd = fs.openSync(file, "r");
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || stat.size > 262144 || stat.ino !== before.ino || stat.dev !== before.dev) throw new Error("invalid input");
    const buffer = Buffer.alloc(262145);
    let size = 0;
    while (size < buffer.length) {
      const n = fs.readSync(fd, buffer, size, buffer.length - size, null);
      if (n === 0) break;
      size += n;
    }
    if (size > 262144) throw new Error("invalid input");
    const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(buffer.subarray(0, size));
    if (text.charCodeAt(0) === 0xfeff) throw new Error("invalid input");
    problem = parseClosedJson(text);
  } catch {
    console.error("unable to read a bounded, valid JSON problem file");
    return 2;
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
  const r = checkWitnessDiagnostics({
    problem,
    only: args[2],
    authorize: action => action === "witness-diagnostics-start" || action === "witness-diagnostics-release" ? 1 : -1,
  });
  console.log(JSON.stringify(r, null, 2));
  return r.exit === 1 ? 0 : 1;
}

process.exitCode = main(process.argv.slice(2));
