#!/usr/bin/env node
/**
 * Refusing folder-content guard for packages/fungi/memory/.
 * Outcomes: FOLDER_ADMITTED | FOLDER_UNGOVERNED | FOLDER_REFUSED.
 * Unlisted name refuses. No null or NaN. Every switch has a default arm.
 */
import { existsSync, lstatSync, readdirSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";

const DEFAULT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DEFAULT_REL = "packages/fungi/memory";

const CLOSED_OUTCOMES = Object.freeze([
  "FOLDER_ADMITTED",
  "FOLDER_UNGOVERNED",
  "FOLDER_REFUSED",
]);

const ALLOWED_FILES = Object.freeze([
  "README.md",
  "src/README.md",
  "tests/README.md",
  "memory-fungi.manifest.json",
  "src/c-boundary.fungi",
  "src/body-reader.fungi",
  "src/adapter-profile.fungi",
  "src/auth-verify-e2e.fungi",
  "src/auth-verify-route.fungi",
  "src/cleanup-evidence.fungi",
  "src/composed-route.fungi",
  "src/durable-store.fungi",
  "src/fuse-signature-gate.fungi",
  "src/env-anchor-beta.fungi",
  "src/kernel-ports.fungi",
  "src/int-narrowing.fungi",
  "src/kernel.fungi",
  "src/monotonic-time.fungi",
  "src/query-custody.fungi",
  "src/region-keys.fungi",
  "src/release-commit-point.fungi",
  "src/release-idempotency.fungi",
  "src/secret-arena-custodian-port.fungi",
  "src/secret-arena.fungi",
  "src/secret-gate.fungi",
  "src/secrets-provider-port.fungi",
  "src/serve-gate.fungi",
  "src/signet-grant-seal.fungi",
]);

const ALLOWED_PREFIXES = Object.freeze([
  "tests/31-body-reader/",
  "tests/d2-fuse-signature/",
  "evidence/31-body-reader/",
  "evidence/32-release-commit-point/",
  "evidence/33-u2-serve-gate/",
  "evidence/34-secret-gate/",
  "evidence/35-auth-verify-route/",
  "evidence/36-app-kernel/",
  "evidence/37-u3-secret-arena/",
  "evidence/38-signet-gate1/",
  "evidence/43-cleanup-evidence/",
  "evidence/44-adapter-profile/",
  "evidence/45-host-adapter-audit/",
  "evidence/46-monotonic-time/",
  "evidence/47-auth-verify-e2e/",
  "evidence/48-env-anchor-beta/",
  "evidence/closure/",
  "evidence/kg01/",
  "evidence/kg05/",
  "evidence/kg06/",
  "evidence/mr1-memory-research/",
  "evidence/s5-all-sites-mutants/",
  "evidence/s5-app-kernel-census/",
  "evidence/s5-arena-flake/",
  "evidence/s5-m11-equivalence/",
  "evidence/s6-1-lane-d/",
  "host/",
  "tests/32-release-commit-point/",
  "tests/33-u2-serve-gate/",
  "tests/34-secret-gate/",
  "tests/35-auth-verify-route/",
  "tests/36-app-kernel/",
  "tests/37-u3-secret-arena/",
  "tests/38-signet-gate1/",
  "tests/43-cleanup-evidence/",
  "tests/44-adapter-profile/",
  "tests/45-host-adapter-audit/",
  "tests/46-monotonic-time/",
  "tests/47-auth-verify-e2e/",
  "tests/env-anchor-beta/",
  "tests/k3u2-unknown-not-zero/",
  "tests/kg01/",
  "tests/kg05/",
  "tests/kg06/",
  "tests/mr1-memory-research/",
  "tests/mr2-memory-research/",
  "tests/mr20-fungi-canary/",
  "tests/mr22-fungi-receipt/",
  "tests/mr23-child-death/",
  "tests/mr27-raw-invoke-i32/",
  "tests/mr30-int-width-k3/",
  "tests/mr30b-int-narrowing/",
  "tests/mr30d-int-narrowing-fungi/",
  "tests/mr28-clock-trust/",
  "tests/mr3-fungi-arena/",
  "tests/mr4-arena-steps/",
  "tests/mr5-release-realloc/",
  "tests/mr6-release-steps/",
  "tests/mr7-release-malformed/",
  "tests/s10-composed/",
  "tests/s2-harness/",
  "tests/s5-secret-authority/",
  "tests/s6-loaded-ingress/",
  "tests/s7-product-custody/",
  "tests/s8-release/",
  "tests/t8-durable-storage/",
  "tests/t8k-region-keys/",
  "tests/_harness/",
]);

const REFUSED_BASENAMES = Object.freeze([
  "package.json",
  "package.fungi.json",
  "node_modules",
]);

const FOLDER_AUDIT_SHA256 = "7cb38b51fbae79838fb0440b5ffaf12fda76481f07a639b5f734477cc61cf2c6";
function loadFolderAudit() {
  try {
    const bytes = readFileSync(new URL("../packages/fungi/memory/wasm/memory_folder_audit.wasm", import.meta.url));
    if (bytes.length !== 237) return false;
    if (createHash("sha256").update(bytes).digest("hex") !== FOLDER_AUDIT_SHA256) return false;
    if (!WebAssembly.validate(bytes)) return false;
    const module = new WebAssembly.Module(bytes);
    if (WebAssembly.Module.imports(module).length !== 0) return false;
    return new WebAssembly.Instance(module).exports;
  } catch {
    return false;
  }
}
const folderAuditGate = loadFolderAudit();
const FOLDER_ALLOWLIST_SHA256 = "39bf8151317c7c7a6063138a03f93e9f4dd1c36a7eda0c86691fcde8080a63c2";
const ALLOWLIST_CAND_BASE = 0;
const ALLOWLIST_FILES_BASE = 4096;
const ALLOWLIST_PREFIXES_BASE = 16384;
const ALLOWLIST_REFUSED_BASE = 32768;
function loadFolderAllowlist() {
  try {
    const bytes = readFileSync(new URL("../packages/fungi/memory/wasm/memory_folder_allowlist.wasm", import.meta.url));
    if (bytes.length !== 2636) return false;
    if (createHash("sha256").update(bytes).digest("hex") !== FOLDER_ALLOWLIST_SHA256) return false;
    if (!WebAssembly.validate(bytes)) return false;
    const module = new WebAssembly.Module(bytes);
    if (WebAssembly.Module.imports(module).length !== 0) return false;
    const gate = new WebAssembly.Instance(module).exports;
    const mem = new Uint8Array(gate.memory.buffer);
    const filesBuf = Buffer.from(ALLOWED_FILES.join("\n"), "utf8");
    const prefixesBuf = Buffer.from(ALLOWED_PREFIXES.join("\n"), "utf8");
    const refusedBuf = Buffer.from(REFUSED_BASENAMES.join("\n"), "utf8");
    if (ALLOWLIST_FILES_BASE + filesBuf.length > ALLOWLIST_PREFIXES_BASE) return false;
    if (ALLOWLIST_PREFIXES_BASE + prefixesBuf.length > ALLOWLIST_REFUSED_BASE) return false;
    if (ALLOWLIST_REFUSED_BASE + refusedBuf.length > mem.length) return false;
    mem.set(filesBuf, ALLOWLIST_FILES_BASE);
    mem.set(prefixesBuf, ALLOWLIST_PREFIXES_BASE);
    mem.set(refusedBuf, ALLOWLIST_REFUSED_BASE);
    return Object.freeze({ gate, mem, filesLen: filesBuf.length, prefixesLen: prefixesBuf.length, refusedLen: refusedBuf.length });
  } catch {
    return false;
  }
}
const folderAllowlist = loadFolderAllowlist();

function slash(p) {
  return p.split(sep).join("/");
}

function isAllowedRel(rel) {
  if (!folderAllowlist || typeof rel !== "string") {
    return false;
  }
  const buf = Buffer.from(rel, "utf8");
  if (buf.length < 1 || buf.length > 4096) {
    return false;
  }
  folderAllowlist.mem.set(buf, ALLOWLIST_CAND_BASE);
  const verdict = folderAllowlist.gate.matchAllowedRelInTablesK3(
    ALLOWLIST_CAND_BASE,
    buf.length,
    ALLOWLIST_FILES_BASE,
    folderAllowlist.filesLen,
    ALLOWLIST_PREFIXES_BASE,
    folderAllowlist.prefixesLen,
  );
  return verdict === 1;
}

function classifyEntry(name, isDir) {
  if (!folderAuditGate || !folderAllowlist) {
    return "UNLISTED";
  }
  const nameBuf = Buffer.from(name, "utf8");
  let refused = 0;
  if (nameBuf.length >= 1 && nameBuf.length <= 4096) {
    folderAllowlist.mem.set(nameBuf, ALLOWLIST_CAND_BASE);
    refused = folderAllowlist.gate.matchExactInTableK3(
      ALLOWLIST_CAND_BASE,
      nameBuf.length,
      ALLOWLIST_REFUSED_BASE,
      folderAllowlist.refusedLen,
    ) === 1 ? 1 : 0;
  }
  const dirFlag = isDir === true ? 1 : 0;
  const fileFlag = isDir === false ? 1 : 0;
  const code = folderAuditGate.folderEntryClass(refused, 0, dirFlag, fileFlag);
  if (code === 1) {
    return "REFUSED_BASENAME";
  }
  if (code === 3) {
    return "DIR";
  }
  if (code === 4) {
    return "FILE";
  }
  return "UNLISTED";
}

export function auditFungiMemoryFolder(folderAbs) {
  const rootExists = existsSync(folderAbs) === true ? 1 : 0;
  const rootIsDirectory = rootExists === 1 && lstatSync(folderAbs).isDirectory() === true ? 1 : 0;
  const rootVerdict = folderAuditGate ? folderAuditGate.folderRootOutcome(rootExists, rootIsDirectory) : 0;
  if (rootVerdict === 0) {
    return {
      outcome: "FOLDER_UNGOVERNED",
      reasons: [rootExists === 1 ? "FOLDER_AUDIT_UNAVAILABLE" : "FOLDER_MISSING"],
    };
  }
  if (rootVerdict !== 1) {
    return {
      outcome: "FOLDER_REFUSED",
      reasons: ["FOLDER_NOT_DIRECTORY"],
    };
  }
  const reasons = [];
  const walk = (abs, rel) => {
    let entries;
    try {
      entries = readdirSync(abs, { withFileTypes: true });
    } catch {
      reasons.push("READ_FAILED:" + (rel === "" ? "." : rel));
      return;
    }
    let i = 0;
    while (i < entries.length) {
      const ent = entries[i];
      const childRel = rel === "" ? ent.name : rel + "/" + ent.name;
      const childAbs = join(abs, ent.name);
      if (ent.isSymbolicLink() === true) {
        reasons.push("SYMLINK:" + childRel);
        i = i + 1;
        continue;
      }
      const kind = classifyEntry(ent.name, ent.isDirectory());
      switch (kind) {
        case "REFUSED_BASENAME":
          reasons.push("REFUSED_BASENAME:" + childRel);
          break;
        case "DIR":
          if (isAllowedRel(childRel) === true || isAllowedRel(childRel + "/")) {
            walk(childAbs, childRel);
          } else {
            reasons.push("UNLISTED_DIR:" + childRel);
          }
          break;
        case "FILE":
          if (isAllowedRel(childRel) === true) {
            break;
          }
          reasons.push("UNLISTED_FILE:" + childRel);
          break;
        default:
          reasons.push("UNLISTED_ENTRY:" + childRel);
          break;
      }
      i = i + 1;
    }
  };
  walk(folderAbs, "");
  const walkVerdict = folderAuditGate ? folderAuditGate.folderWalkOutcome(1, reasons.length) : -1;
  if (walkVerdict === 1) {
    return { outcome: "FOLDER_ADMITTED", reasons: [] };
  }
  return { outcome: "FOLDER_REFUSED", reasons };
}

function parseArgs(argv) {
  let root = DEFAULT_ROOT;
  let rel = DEFAULT_REL;
  let i = 0;
  while (i < argv.length) {
    const a = argv[i];
    switch (a) {
      case "--root":
        if (i + 1 >= argv.length) {
          return { ok: false, code: "MISSING_ROOT" };
        }
        root = resolve(argv[i + 1]);
        i = i + 2;
        break;
      case "--dir":
        if (i + 1 >= argv.length) {
          return { ok: false, code: "MISSING_DIR" };
        }
        rel = slash(argv[i + 1]);
        i = i + 2;
        break;
      default:
        return { ok: false, code: "UNLISTED_FLAG" };
    }
  }
  const relBuf = Buffer.from(rel, "utf8");
  let dotDotVerdict = 0;
  if (folderAllowlist && relBuf.length <= 4096) {
    folderAllowlist.mem.set(relBuf, ALLOWLIST_CAND_BASE);
    dotDotVerdict = folderAllowlist.gate.hasDotDotK3(ALLOWLIST_CAND_BASE, relBuf.length);
  }
  if (dotDotVerdict !== -1) {
    return { ok: false, code: "DIR_ESCAPES" };
  }
  return { ok: true, root, rel };
}

function main(argv) {
  const parsed = parseArgs(argv);
  if (parsed.ok !== true) {
    const report = { outcome: "FOLDER_REFUSED", reasons: [parsed.code] };
    process.stdout.write(JSON.stringify(report) + "\n");
    process.exitCode = 2;
    return;
  }
  const folderAbs = resolve(parsed.root, parsed.rel);
  const contained = relative(parsed.root, folderAbs);
  if (contained.startsWith("..") === true) {
    const report = { outcome: "FOLDER_REFUSED", reasons: ["DIR_ESCAPES"] };
    process.stdout.write(JSON.stringify(report) + "\n");
    process.exitCode = 2;
    return;
  }
  const report = auditFungiMemoryFolder(folderAbs);
  let listed = false;
  let i = 0;
  while (i < CLOSED_OUTCOMES.length) {
    if (CLOSED_OUTCOMES[i] === report.outcome) {
      listed = true;
    }
    i = i + 1;
  }
  if (listed !== true) {
    const refused = { outcome: "FOLDER_REFUSED", reasons: ["UNLISTED_OUTCOME"] };
    process.stdout.write(JSON.stringify(refused) + "\n");
    process.exitCode = 2;
    return;
  }
  process.stdout.write(JSON.stringify(report) + "\n");
  switch (report.outcome) {
    case "FOLDER_ADMITTED":
      process.exitCode = 0;
      break;
    case "FOLDER_UNGOVERNED":
      process.exitCode = 3;
      break;
    case "FOLDER_REFUSED":
      process.exitCode = 2;
      break;
    default:
      process.exitCode = 2;
      break;
  }
}

const invoked = process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url;
if (invoked === true) {
  main(process.argv.slice(2));
}
