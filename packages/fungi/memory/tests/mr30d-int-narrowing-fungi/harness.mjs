// MEM-R30d shared harness: build int-narrowing.fungi once into a temp dir and invoke its flows through
// `galerina.mjs run --invoke`, a few at a time. Synthetic integers only; nothing secret is ever passed.
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { spawn, spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import { uniqueFungiFile } from "../_harness/unique-build-name.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const MEM = join(HERE, "..", "..");
export const REPO = join(MEM, "..", "..", "..");
export const FUNGI_PATH = join(MEM, "src", "int-narrowing.fungi");
export const GALERINA = join(REPO, "galerina.mjs");

/** The closed width-id table of int-narrowing.fungi. */
export const WIDTH_NAMES = new Map([
  [1, "Int"], [2, "Int32"], [3, "Int8"], [4, "Int16"], [5, "UInt8"],
  [6, "Byte"], [7, "UInt16"], [8, "UInt32"], [9, "Int64"], [10, "UInt64"],
]);
/** Ids outside the table. On the reference side they stand for a non-integer type name. */
export const UNKNOWN_IDS = Object.freeze([0, -1, 11, 99]);
export const nameOf = (id) => WIDTH_NAMES.get(id) ?? "Float";

const LOC = Object.freeze({ file: "synthetic.fungi", line: 3, column: 1 });
/** A checker diagnostic in one of the pinned shapes (2 assignment, 5 argument, 8 return); 3 / 0 are off-shape. */
export function diag(sourceCode, severity, fromId, toId) {
  const from = nameOf(fromId);
  const to = nameOf(toId);
  if (sourceCode === 2) return { code: "FUNGI-TYPE-002", severity, location: LOC, message: `Cannot assign '${from}' to '${to}'. Add an explicit conversion.` };
  if (sourceCode === 5) return { code: "FUNGI-TYPE-005", severity, location: LOC, message: `Argument 1 to 'f' expects '${to}' but received '${from}'.` };
  if (sourceCode === 8) return { code: "FUNGI-TYPE-008", severity, location: LOC, message: `Flow declares return type '${to}' but this return expression has type '${from}'.` };
  return { code: sourceCode === 3 ? "FUNGI-TYPE-003" : "FUNGI-OTHER-000", severity, location: LOC, message: `Flow declares return type '${to}' but this return expression has type '${from}'.` };
}

/** Run fn on at most `limit` items at once, keeping order. */
export async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next;
      next += 1;
      out[i] = await fn(items[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

/** Copy source text into a fresh temp dir, build it once, hand the path to fn, then remove the dir. */
export async function withBuilt(fn, sourceText = readFileSync(FUNGI_PATH, "utf8")) {
  const dir = mkdtempSync(join(tmpdir(), "mr30d-"));
  const file = uniqueFungiFile(dir);
  try {
    writeFileSync(file, sourceText);
    const built = spawnSync(process.execPath, [GALERINA, "build", file], { encoding: "utf8", cwd: dir });
    if (built.status !== 0) throw new Error(`build status ${built.status}`);
    return await fn(file);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function runOnce(file, flow, args) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [GALERINA, "run", file, "--invoke", flow, ...args.map(String)],
      { cwd: dirname(file) });
    let text = "";
    child.stdout.on("data", (b) => { text += b; });
    child.stderr.on("data", (b) => { text += b; });
    child.on("close", (status) => resolve({ status, text }));
  });
}

/** Invoke [flow, args] pairs; numbers come back as safe integers, strings (opts.text) unquoted. */
export async function invokeMany(file, calls, opts = {}) {
  const limit = Number(process.env.MR30D_JOBS ?? 6);
  return mapLimit(calls, limit, async ([flow, args]) => {
    const ran = await runOnce(file, flow, args);
    if (ran.status !== 0) throw new Error(`${flow}(${args.join(",")}) exit ${ran.status}`);
    const lines = ran.text.trim().split(/\r?\n/u);
    const last = lines[lines.length - 1].trim();
    if (opts.text === true) {
      const m = last.match(/^"([^"\\]*)"$/u);
      if (m === null) throw new Error(`${flow}: no string result`);
      return m[1];
    }
    const m = last.match(/(?:=>\s*)?(-?\d+)$/u);
    if (m === null) throw new Error(`${flow}(${args.join(",")}): no integer result`);
    const v = Number(m[1]);
    if (!Number.isSafeInteger(v)) throw new Error(`${flow}: unsafe integer`);
    return v;
  });
}
